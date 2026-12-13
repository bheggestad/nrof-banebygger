-- =====================================================================
-- NROF Banebygger – oppdatering desember 2026: stevner med medarrangører
-- og stager som er skjult for klubben til dagen etter stevnet.
--
-- Kjør denne filen ÉN gang i Supabase (SQL Editor → New query → lim inn → Run)
-- hvis du allerede har kjørt schema.sql tidligere. Den kan trygt kjøres flere
-- ganger. (Nye installasjoner kjører bare schema.sql, som har alt dette.)
-- =====================================================================

-- ---------------------------------------------------------------------
-- Stevnets tilgang: privat eller delt med valgte medarrangører.
-- Stager som hører til et stevne (stages.match_id) er skjult for resten
-- av klubben fram til dagen etter stevnet (norsk tid). Uten dato: skjult.
-- ---------------------------------------------------------------------
alter table public.matches add column if not exists organizers uuid[] not null default '{}';
-- restrict: et stevne med stager kan ikke slettes (stagene ville ellers blitt synlige for alle). Arkiver i stedet.
alter table public.stages add column if not exists match_id uuid references public.matches(id) on delete restrict;
create index if not exists stages_match_idx on public.stages (match_id);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'stages_match_kind') then
    alter table public.stages add constraint stages_match_kind check (match_id is null or kind = 'stage');
  end if;
end $$;

create or replace function public.oslo_today() returns date
language sql stable set search_path = public as $$
  select (now() at time zone 'Europe/Oslo')::date;
$$;

-- Den som opprettet stevnet, eller en valgt medarrangør (og aktiv bruker).
create or replace function public.is_match_member(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active() and exists (
    select 1 from public.matches m where m.id = mid and (m.created_by = auth.uid() or auth.uid() = any(m.organizers)));
$$;

-- Stevnet er over: stagene (og resultatene) er delt med klubben.
create or replace function public.match_released(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.matches m where m.id = mid and m.match_date is not null and m.match_date < public.oslo_today());
$$;

create or replace function public.stage_visible(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mid is null or public.match_released(mid) or public.is_match_member(mid);
$$;

-- Bare den som opprettet stevnet kan endre hvem som har tilgang.
create or replace function public.match_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner_id uuid := case when tg_op = 'UPDATE' then old.created_by else auth.uid() end;
begin
  new.organizers := coalesce(array(select distinct x from unnest(new.organizers) x where x is not null and x is distinct from owner_id order by x), '{}');
  if auth.uid() is null then return new; end if; -- SQL Editor (eier) er betrodd
  if tg_op = 'UPDATE' and new.organizers is distinct from old.organizers and old.created_by is distinct from auth.uid() then
    raise exception 'Bare den som opprettet stevnet kan endre hvem som har tilgang.';
  end if;
  return new;
end $$;

drop trigger if exists match_guard on public.matches;
create trigger match_guard before insert or update on public.matches for each row execute function public.match_guard();

-- Stager: tilgangskontroll per handling, versjonsnummer og historikk.
-- Arrangørene av et stevne kan endre og arkivere hverandres stager i stevnet.
create or replace function public.stage_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  mine boolean := old.created_by = auth.uid();
  in_match boolean := old.match_id is not null and public.is_match_member(old.match_id);
  can_edit boolean;
  can_archive boolean;
  content_changed boolean;
begin
  can_edit := case when old.kind = 'template' then public.has_perm('edit_templates')
                   else (mine and public.has_perm('edit_own')) or public.has_perm('edit_others') or (in_match and public.has_perm('create_stages')) end;
  can_archive := case when old.kind = 'template' then public.has_perm('delete_templates')
                      else (mine and public.has_perm('delete_own')) or public.has_perm('delete_others') or (in_match and public.has_perm('create_stages')) end;
  content_changed := (new.data, new.title, new.kind, new.summary, new.tags, new.facility_id, new.match_id)
                     is distinct from (old.data, old.title, old.kind, old.summary, old.tags, old.facility_id, old.match_id);

  if new.archived is distinct from old.archived and not can_archive then
    raise exception 'Du har ikke tilgang til å arkivere eller gjenopprette denne.';
  end if;
  if content_changed and not can_edit then
    raise exception 'Du har ikke tilgang til å endre denne. Lagre som ny i stedet.';
  end if;
  if new.kind is distinct from old.kind and not public.has_perm('edit_templates') then
    raise exception 'Du har ikke tilgang til å gjøre om stager til maler.';
  end if;
  if new.match_id is distinct from old.match_id then
    if new.match_id is not null and not public.is_match_member(new.match_id) then
      raise exception 'Du er ikke arrangør av det stevnet.';
    end if;
    if old.match_id is not null and not in_match then
      raise exception 'Bare arrangørene kan flytte stagen ut av stevnet.';
    end if;
  end if;

  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if content_changed then
    insert into public.stage_revisions (stage_id, revision, data, title, saved_at, saved_by)
    values (old.id, old.revision, old.data, old.title, old.updated_at, old.updated_by)
    on conflict do nothing;
    new.revision := old.revision + 1;
    new.updated_at := now();
    new.updated_by := auth.uid();
  else
    new.revision := old.revision;
    new.updated_at := old.updated_at;
    new.updated_by := old.updated_by;
  end if;
  return new;
end $$;

-- Tilgangsregler som er endret.
drop policy if exists stages_select on public.stages;
drop policy if exists stages_insert on public.stages;
drop policy if exists stages_update on public.stages;
drop policy if exists stages_delete on public.stages;
drop policy if exists revisions_select on public.stage_revisions;
drop policy if exists matches_select on public.matches;
drop policy if exists matches_insert on public.matches;
drop policy if exists matches_update on public.matches;
drop policy if exists matches_delete on public.matches;
drop policy if exists entries_select on public.match_entries;
drop policy if exists entries_write on public.match_entries;

-- Stager: aktive ser stager utenfor stevner, og stevnets stager når de er arrangør eller stevnet er over.
-- Oppretting etter type (og bare i stevner man arrangerer). Endring/arkivering kontrolleres i triggeren.
create policy stages_select on public.stages for select to authenticated using (public.is_active() and public.stage_visible(match_id));
create policy stages_insert on public.stages for insert to authenticated with check (
  ((kind = 'stage' and public.has_perm('create_stages')) or (kind = 'template' and public.has_perm('edit_templates')))
  and (match_id is null or public.is_match_member(match_id)));
create policy stages_update on public.stages for update to authenticated using (public.is_active() and public.stage_visible(match_id)) with check (public.is_active());
create policy stages_delete on public.stages for delete to authenticated using (public.is_admin());
create policy revisions_select on public.stage_revisions for select to authenticated using (
  public.is_active() and exists (select 1 from public.stages s where s.id = stage_id));

-- Stevner: arrangørene ser og endrer; resten av klubben ser stevnet fra dagen etter.
create policy matches_select on public.matches for select to authenticated using (
  public.is_active() and (created_by = auth.uid() or auth.uid() = any(organizers) or (match_date is not null and match_date < public.oslo_today())));
create policy matches_insert on public.matches for insert to authenticated with check (public.has_perm('run_matches'));
create policy matches_update on public.matches for update to authenticated
  using (public.has_perm('run_matches') and (created_by = auth.uid() or auth.uid() = any(organizers)))
  with check (public.has_perm('run_matches') and (created_by = auth.uid() or auth.uid() = any(organizers)));
create policy matches_delete on public.matches for delete to authenticated using (created_by = auth.uid() or public.is_admin());
create policy entries_select on public.match_entries for select to authenticated using (
  public.is_active() and exists (select 1 from public.matches m where m.id = match_id));
create policy entries_write on public.match_entries for all to authenticated
  using (public.has_perm('run_matches') and public.is_match_member(match_id))
  with check (public.has_perm('run_matches') and public.is_match_member(match_id));

-- Be Data API (PostgREST) lese inn de nye kolonnene.
notify pgrst, 'reload schema';
