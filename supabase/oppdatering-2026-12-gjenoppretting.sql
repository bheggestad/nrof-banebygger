-- =====================================================================
-- Ulveklubbens banebygger – oppdatering desember 2026: gjenoppretting
--   * administrator kan legge inn igjen stager, banemaler og stevner fra en
--     sikkerhetskopi (Admin → «Gjenopprett fra sikkerhetskopi»).
--
-- Endrer ingen data når den kjøres: den legger bare til funksjonene appen
-- bruker. Kjør filen ÉN gang i Supabase (SQL Editor → New query → lim inn →
-- Run), etter de andre oppdateringsfilene. Trygg å kjøre flere ganger.
-- (Nye installasjoner kjører bare schema.sql, som har alt dette.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Gjenoppretting fra sikkerhetskopi (bare administrator).
-- Det som mangler, legges inn med opprinnelig eier, dato og historikk.
-- Det som finnes fra før, endres bare når raden er merket «_replace» (valgt i appen).
-- Eieren finnes igjen på id eller e-postadresse; er medlemmet borte, blir administratoren eier.
-- ---------------------------------------------------------------------
create or replace function public.restoring() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(current_setting('nrof.gjenoppretting', true), '') = 'on' and public.is_admin();
$$;

create or replace function public.stamp_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.restoring() then return new; end if; -- gjenoppretting: behold eier, dato og versjon
  new.created_by := auth.uid();
  new.updated_by := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  if tg_table_name in ('stages', 'facilities') then new.revision := 1; new.archived := false; end if;
  return new;
end $$;

create or replace function public.touch_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.restoring() then return new; end if; -- gjenoppretting: behold eier og dato
  if tg_table_name = 'match_entries' then new.entered_by := auth.uid();
  else
    if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at;
    else new.created_by := auth.uid(); new.created_at := now(); end if;
    new.updated_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace function public.match_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner_id uuid := case when tg_op = 'UPDATE' then old.created_by when public.restoring() then new.created_by else auth.uid() end;
begin
  new.organizers := coalesce(array(select distinct x from unnest(new.organizers) x where x is not null and x is distinct from owner_id order by x), '{}');
  if auth.uid() is null then return new; end if; -- SQL Editor (eier) er betrodd
  if tg_op = 'UPDATE' and new.organizers is distinct from old.organizers and old.created_by is distinct from auth.uid() then
    raise exception 'Bare den som opprettet stevnet kan endre hvem som har tilgang.';
  end if;
  return new;
end $$;

create or replace function public.restore_backup(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_me   uuid := auth.uid();
  v_map  jsonb;          -- gammel bruker-id → dagens bruker-id
  v_row  jsonb;
  v_id   uuid;
  v_mid  uuid;
  v_fid  uuid;
  v_n    int;
  v_new  int := 0;
  v_upd  int := 0;
  v_res  int := 0;
  v_skip int := 0;
begin
  if not public.is_admin() then
    raise exception 'Bare administrator kan gjenopprette fra en sikkerhetskopi.';
  end if;

  -- Dagens medlemmer slås opp på sin egen id. Brukerne i kopien slås opp på id, ellers på e-post.
  select coalesce(jsonb_object_agg(id::text, id), '{}'::jsonb) into v_map from public.profiles;
  select coalesce(jsonb_object_agg(x.old_id, x.new_id), '{}'::jsonb) || v_map into v_map
    from (select distinct u.value ->> 'id' as old_id, pr.id as new_id
            from jsonb_array_elements(coalesce(p -> 'users', '[]'::jsonb)) u
            join public.profiles pr on lower(pr.email) = lower(u.value ->> 'email')
           where u.value ->> 'id' is not null) x;

  -- Banemaler
  for v_row in select value from jsonb_array_elements(coalesce(p -> 'facilities', '[]'::jsonb)) loop
    v_id := (v_row ->> 'id')::uuid;
    if not exists (select 1 from public.facilities where id = v_id) then
      perform set_config('nrof.gjenoppretting', 'on', true);
      insert into public.facilities (id, name, description, site_name, range_name, data, revision, archived, created_by, updated_by, created_at, updated_at)
      values (v_id, v_row ->> 'name', coalesce(v_row ->> 'description', ''), coalesce(v_row ->> 'site_name', ''), coalesce(v_row ->> 'range_name', ''),
              v_row -> 'data', coalesce((v_row ->> 'revision')::int, 1), coalesce((v_row ->> 'archived')::boolean, false),
              coalesce((v_map ->> (v_row ->> 'created_by'))::uuid, v_me), (v_map ->> (v_row ->> 'updated_by'))::uuid,
              coalesce((v_row ->> 'created_at')::timestamptz, now()), coalesce((v_row ->> 'updated_at')::timestamptz, now()));
      perform set_config('nrof.gjenoppretting', 'off', true);
      v_new := v_new + 1;
    elsif coalesce((v_row ->> '_replace')::boolean, false) then
      update public.facilities set name = v_row ->> 'name', description = coalesce(v_row ->> 'description', ''),
             site_name = coalesce(v_row ->> 'site_name', ''), range_name = coalesce(v_row ->> 'range_name', ''),
             data = v_row -> 'data', archived = coalesce((v_row ->> 'archived')::boolean, false)
       where id = v_id;
      v_upd := v_upd + 1;
    else v_skip := v_skip + 1;
    end if;
  end loop;

  -- Stevner
  for v_row in select value from jsonb_array_elements(coalesce(p -> 'matches', '[]'::jsonb)) loop
    v_id := (v_row ->> 'id')::uuid;
    if not exists (select 1 from public.matches where id = v_id) then
      perform set_config('nrof.gjenoppretting', 'on', true);
      insert into public.matches (id, name, match_date, stages, competitors, settings, organizers, archived, created_by, updated_by, created_at, updated_at)
      values (v_id, coalesce(v_row ->> 'name', 'Stevne'), nullif(v_row ->> 'match_date', '')::date,
              coalesce(v_row -> 'stages', '[]'::jsonb), coalesce(v_row -> 'competitors', '[]'::jsonb), coalesce(v_row -> 'settings', '{}'::jsonb),
              array(select (v_map ->> x.value)::uuid
                      from jsonb_array_elements_text(case when jsonb_typeof(v_row -> 'organizers') = 'array' then v_row -> 'organizers' else '[]'::jsonb end) x
                     where v_map ? x.value),
              coalesce((v_row ->> 'archived')::boolean, false),
              coalesce((v_map ->> (v_row ->> 'created_by'))::uuid, v_me), (v_map ->> (v_row ->> 'updated_by'))::uuid,
              coalesce((v_row ->> 'created_at')::timestamptz, now()), coalesce((v_row ->> 'updated_at')::timestamptz, now()));
      perform set_config('nrof.gjenoppretting', 'off', true);
      v_new := v_new + 1;
    elsif coalesce((v_row ->> '_replace')::boolean, false) and public.stage_visible(v_id) then
      -- Hvem som har tilgang til stevnet, endres ikke.
      update public.matches set name = coalesce(v_row ->> 'name', 'Stevne'), match_date = nullif(v_row ->> 'match_date', '')::date,
             stages = coalesce(v_row -> 'stages', '[]'::jsonb), competitors = coalesce(v_row -> 'competitors', '[]'::jsonb),
             settings = coalesce(v_row -> 'settings', '{}'::jsonb), archived = coalesce((v_row ->> 'archived')::boolean, false)
       where id = v_id;
      v_upd := v_upd + 1;
    else v_skip := v_skip + 1;
    end if;
  end loop;

  -- Resultater
  for v_row in select value from jsonb_array_elements(coalesce(p -> 'match_entries', '[]'::jsonb)) loop
    v_mid := (v_row ->> 'match_id')::uuid;
    continue when not exists (select 1 from public.matches where id = v_mid);
    perform set_config('nrof.gjenoppretting', 'on', true);
    insert into public.match_entries (match_id, competitor_id, stage_id, data, entered_by, updated_at)
    values (v_mid, v_row ->> 'competitor_id', v_row ->> 'stage_id', v_row -> 'data', (v_map ->> (v_row ->> 'entered_by'))::uuid,
            coalesce((v_row ->> 'updated_at')::timestamptz, now()))
    on conflict (match_id, competitor_id, stage_id) do nothing;
    get diagnostics v_n = row_count;
    perform set_config('nrof.gjenoppretting', 'off', true);
    if v_n = 0 and coalesce((v_row ->> '_replace')::boolean, false) and public.stage_visible(v_mid) then
      update public.match_entries set data = v_row -> 'data'
       where match_id = v_mid and competitor_id = v_row ->> 'competitor_id' and stage_id = v_row ->> 'stage_id' and data is distinct from v_row -> 'data';
      get diagnostics v_n = row_count;
    end if;
    v_res := v_res + v_n;
  end loop;

  -- Stager
  for v_row in select value from jsonb_array_elements(coalesce(p -> 'stages', '[]'::jsonb)) loop
    v_id := (v_row ->> 'id')::uuid;
    if not exists (select 1 from public.stages where id = v_id) then
      v_mid := (v_row ->> 'match_id')::uuid;
      -- Uten stevnet ville en hemmelig stage blitt synlig for alle.
      if v_mid is not null and not exists (select 1 from public.matches where id = v_mid) then
        raise exception 'Stagen «%» hører til et stevne som ikke finnes. Gjenopprett stevnet samtidig.', v_row ->> 'title';
      end if;
      select f.id into v_fid from public.facilities f where f.id = (v_row ->> 'facility_id')::uuid;
      perform set_config('nrof.gjenoppretting', 'on', true);
      insert into public.stages (id, kind, title, summary, tags, data, facility_id, match_id, visibility, revision, archived, created_by, updated_by, created_at, updated_at)
      values (v_id, 'stage', coalesce(v_row ->> 'title', ''), coalesce(v_row -> 'summary', '{}'::jsonb),
              array(select x.value from jsonb_array_elements_text(case when jsonb_typeof(v_row -> 'tags') = 'array' then v_row -> 'tags' else '[]'::jsonb end) x),
              v_row -> 'data', v_fid, v_mid, case when v_row ->> 'visibility' = 'private' and v_mid is null then 'private' else 'club' end,
              coalesce((v_row ->> 'revision')::int, 1), coalesce((v_row ->> 'archived')::boolean, false),
              coalesce((v_map ->> (v_row ->> 'created_by'))::uuid, v_me), (v_map ->> (v_row ->> 'updated_by'))::uuid,
              coalesce((v_row ->> 'created_at')::timestamptz, now()), coalesce((v_row ->> 'updated_at')::timestamptz, now()));
      perform set_config('nrof.gjenoppretting', 'off', true);
      v_new := v_new + 1;
    elsif coalesce((v_row ->> '_replace')::boolean, false)
      and exists (select 1 from public.stages s where s.id = v_id and public.stage_visible(s.match_id) and (s.visibility = 'club' or s.created_by = v_me)) then
      -- Vanlig lagring: dagens utgave blir liggende i historikken.
      update public.stages set title = coalesce(v_row ->> 'title', ''), summary = coalesce(v_row -> 'summary', '{}'::jsonb),
             tags = array(select x.value from jsonb_array_elements_text(case when jsonb_typeof(v_row -> 'tags') = 'array' then v_row -> 'tags' else '[]'::jsonb end) x),
             data = v_row -> 'data', archived = coalesce((v_row ->> 'archived')::boolean, false)
       where id = v_id;
      v_upd := v_upd + 1;
    else v_skip := v_skip + 1;
    end if;
  end loop;

  -- Historikk (bare versjoner som mangler, og som er eldre enn dagens)
  insert into public.stage_revisions (stage_id, revision, data, title, saved_at, saved_by)
  select s.id, (r.value ->> 'revision')::int, r.value -> 'data', coalesce(r.value ->> 'title', ''),
         coalesce((r.value ->> 'saved_at')::timestamptz, now()), (v_map ->> (r.value ->> 'saved_by'))::uuid
    from jsonb_array_elements(coalesce(p -> 'stage_revisions', '[]'::jsonb)) r
    join public.stages s on s.id = (r.value ->> 'stage_id')::uuid and (r.value ->> 'revision')::int < s.revision
  on conflict do nothing;

  -- Medlemslisten: adresser som verken er invitert eller har konto. Det sendes ingen e-post.
  insert into public.allowed_emails (email, full_name, role, perms)
  select distinct on (lower(a.value ->> 'email')) lower(a.value ->> 'email'), coalesce(a.value ->> 'full_name', ''), coalesce(a.value ->> 'role', 'viewer'), coalesce(a.value -> 'perms', '{}'::jsonb)
    from jsonb_array_elements(coalesce(p -> 'allowed_emails', '[]'::jsonb)) a
   where a.value ->> 'email' is not null
     and not exists (select 1 from public.profiles pr where lower(pr.email) = lower(a.value ->> 'email'))
  on conflict (email) do nothing;
  get diagnostics v_n = row_count;

  return jsonb_build_object('added', v_new, 'replaced', v_upd, 'results', v_res, 'members', v_n, 'skipped', v_skip);
end $$;
revoke all on function public.restoring() from public, anon;
revoke all on function public.restore_backup(jsonb) from public, anon;
grant execute on function public.restoring() to authenticated;
grant execute on function public.restore_backup(jsonb) to authenticated;

-- Be API-et lese inn den nye funksjonen med en gang.
notify pgrst, 'reload schema';
