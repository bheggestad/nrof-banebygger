-- =====================================================================
-- Ulveklubbens banebygger – oppdatering desember 2026: bytte eier
--   * administrator kan gi en stage ny eier (knappen «Bytt eier» i
--     klubbiblioteket), f.eks. stager som er flyttet over fra den gamle
--     banebyggeren. Private stager kan ikke få ny eier.
--
-- Kjør denne filen ÉN gang i Supabase (SQL Editor → New query → lim inn →
-- Run), etter oppdatering-2026-12-stevner.sql og oppdatering-2026-12-banemaler.sql.
-- Filen kan trygt kjøres flere ganger. (Nye installasjoner kjører bare
-- schema.sql, som har alt dette.)
-- =====================================================================

create or replace function public.stage_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  mine boolean := old.created_by = auth.uid();
  in_match boolean := old.match_id is not null and public.is_match_member(old.match_id);
  can_edit boolean;
  can_archive boolean;
  content_changed boolean;
begin
  can_edit := case when old.visibility = 'private' then mine and public.has_perm('edit_own')
                   else (mine and public.has_perm('edit_own')) or public.has_perm('edit_others') or (in_match and public.has_perm('create_stages')) end;
  can_archive := case when old.visibility = 'private' then mine and public.has_perm('delete_own')
                      else (mine and public.has_perm('delete_own')) or public.has_perm('delete_others') or (in_match and public.has_perm('create_stages')) end;
  content_changed := (new.data, new.title, new.kind, new.summary, new.tags, new.facility_id, new.match_id)
                     is distinct from (old.data, old.title, old.kind, old.summary, old.tags, old.facility_id, old.match_id);

  if new.archived is distinct from old.archived and not can_archive then
    raise exception 'Du har ikke tilgang til å arkivere eller gjenopprette denne.';
  end if;
  if content_changed and not can_edit then
    raise exception 'Du har ikke tilgang til å endre denne. Lagre som ny i stedet.';
  end if;
  if new.kind is distinct from old.kind then
    raise exception 'Stager kan ikke gjøres om til maler. Den eneste maltypen er banemal.';
  end if;
  if new.visibility is distinct from old.visibility and not mine then
    raise exception 'Bare den som eier stagen kan endre hvem som ser den.';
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
  -- Eieren endres bare av administrator, via public.set_stage_owner().
  if not (coalesce(current_setting('nrof.eierbytte', true), '') = 'on' and public.is_admin()) then
    new.created_by := old.created_by;
  end if;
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

-- Administrator kan gi en stage ny eier (f.eks. stager flyttet over fra den gamle banebyggeren).
-- Private stager og stager i stevner man ikke ser, kan ikke få ny eier.
create or replace function public.set_stage_owner(p_stage uuid, p_owner uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then
    raise exception 'Bare administrator kan bytte eier.';
  end if;
  if not exists (select 1 from public.profiles where id = p_owner and active) then
    raise exception 'Fant ikke medlemmet, eller medlemmet er sperret.';
  end if;
  if exists (select 1 from public.stages where id = p_stage and visibility = 'private') then
    raise exception 'Private stager kan ikke få ny eier.';
  end if;
  perform set_config('nrof.eierbytte', 'on', true);
  update public.stages set created_by = p_owner where id = p_stage and public.stage_visible(match_id);
  get diagnostics n = row_count;
  perform set_config('nrof.eierbytte', 'off', true);
  if n = 0 then
    raise exception 'Finner ikke stagen.';
  end if;
end $$;
revoke all on function public.set_stage_owner(uuid, uuid) from public, anon;
grant execute on function public.set_stage_owner(uuid, uuid) to authenticated;

-- Be API-et lese inn den nye funksjonen med en gang.
notify pgrst, 'reload schema';
