-- =====================================================================
-- Ulveklubbens banebygger – oppdatering desember 2026:
--   * ny rolle «Banemester» (mellom redaktør og administrator): lager og
--     endrer banemaler og kan invitere nye medlemmer (som leser/redaktør)
--   * lokalavdeling på hvert medlem (velges ved første innlogging, bare
--     administrator kan endre den etterpå); redaktører og lesere ser bare
--     medlemmer i sin egen lokalavdeling
--   * banemaler knyttes til skyteanlegg og bane/banenummer
--   * stager kan lagres i klubbiblioteket eller i ditt private bibliotek
--   * «maler» (stager lagret som mal) blir vanlige stager – den eneste
--     maltypen er banemal
--
-- Kjør denne filen ÉN gang i Supabase (SQL Editor → New query → lim inn →
-- Run). Kjør oppdatering-2026-12-stevner.sql først hvis du ikke har gjort
-- det. Filen kan trygt kjøres flere ganger. (Nye installasjoner kjører bare
-- schema.sql, som har alt dette.)
-- =====================================================================

-- Stevne-oppdateringen må være kjørt først (denne filen bygger på den).
do $$ begin
  if to_regprocedure('public.is_match_member(uuid)') is null or to_regprocedure('public.stage_visible(uuid)') is null then
    raise exception 'Kjør oppdatering-2026-12-stevner.sql først, og deretter denne filen på nytt.';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Roller: banemester
-- ---------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'banemester', 'editor', 'viewer'));
alter table public.allowed_emails drop constraint if exists allowed_emails_role_check;
alter table public.allowed_emails add constraint allowed_emails_role_check check (role in ('admin', 'banemester', 'editor', 'viewer'));

create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when not pr.active then false
      when pr.role = 'admin' then true
      when jsonb_typeof(pr.perms -> p) = 'boolean' then (pr.perms ->> p)::boolean
      when pr.role = 'banemester' then p in ('create_stages', 'edit_own', 'delete_own', 'run_matches', 'manage_facilities', 'invite_members')
      when pr.role = 'editor' then p in ('create_stages', 'edit_own', 'delete_own', 'run_matches')
      else false
    end
    from public.profiles pr where pr.id = auth.uid()
  ), false);
$$;

-- ---------------------------------------------------------------------
-- Lokalavdeling
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists branch text check (branch is null or char_length(branch) between 1 and 60);

create or replace function public.my_branch() returns text
language sql stable security definer set search_path = public as $$
  select branch from public.profiles where id = auth.uid();
$$;

-- Administrator og banemester ser alle medlemmer; redaktører og lesere bare sin egen lokalavdeling.
create or replace function public.sees_all_members() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and role in ('admin', 'banemester') from public.profiles where id = auth.uid()), false);
$$;

-- Vern: roller/tilganger/aktiv bare for brukeradministratorer. Lokalavdeling velger medlemmet selv én gang
-- (første innlogging); deretter er det bare administrator som kan endre den.
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if; -- SQL Editor / serveren (eier) er betrodd
  new.id := old.id;
  new.email := old.email;
  new.created_at := old.created_at;
  if (new.role, new.perms, new.active) is distinct from (old.role, old.perms, old.active) then
    if not public.has_perm('manage_users') then
      raise exception 'Bare administratorer kan endre roller og tilganger.';
    end if;
    if (new.role = 'admin' or old.role = 'admin') and not public.is_admin() then
      raise exception 'Bare en administrator kan gi eller endre administratortilgang.';
    end if;
    if old.id = auth.uid() and (not new.active or new.role <> old.role) then
      raise exception 'Du kan ikke sperre deg selv eller endre din egen rolle.';
    end if;
  end if;
  if new.branch is distinct from old.branch then
    if not (public.has_perm('manage_users') or (old.id = auth.uid() and coalesce(old.branch, '') = '')) then
      raise exception 'Bare administrator kan endre lokalavdeling.';
    end if;
    if new.branch is null or char_length(trim(new.branch)) = 0 then
      raise exception 'Velg en lokalavdeling.';
    end if;
  end if;
  return new;
end $$;

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using (
  id = auth.uid() or public.sees_all_members() or (public.is_active() and branch is not null and branch = public.my_branch()));

-- ---------------------------------------------------------------------
-- Invitasjoner: banemester kan invitere lesere og redaktører
-- ---------------------------------------------------------------------
create or replace function public.guard_allowed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op <> 'DELETE' then
    new.email := lower(trim(new.email));
    if auth.uid() is null then return new; end if; -- SQL Editor (første administrator)
    new.invited_by := auth.uid();
    if new.role = 'admin' and not public.is_admin() then
      raise exception 'Bare en administrator kan invitere administratorer.';
    end if;
    if not public.has_perm('manage_users') and new.role not in ('editor', 'viewer') then
      raise exception 'Du kan bare invitere lesere og redaktører.';
    end if;
    return new;
  end if;
  return old;
end $$;

-- En invitasjon aktiverer en eksisterende, inaktiv konto bare når den kommer fra en administrator
-- (ellers kunne en banemester gjenåpne en sperret konto ved å invitere den på nytt).
create or replace function public.allowed_email_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.has_perm('manage_users') then return new; end if;
  update public.profiles set active = true, role = new.role, perms = new.perms,
         full_name = case when full_name = '' then new.full_name else full_name end
   where email = new.email and active = false;
  return new;
end $$;

drop policy if exists allowed_all on public.allowed_emails;
drop policy if exists allowed_admin on public.allowed_emails;
drop policy if exists allowed_invite_select on public.allowed_emails;
drop policy if exists allowed_invite_insert on public.allowed_emails;
drop policy if exists allowed_invite_update on public.allowed_emails;
drop policy if exists allowed_invite_delete on public.allowed_emails;
create policy allowed_admin on public.allowed_emails for all to authenticated
  using (public.has_perm('manage_users')) with check (public.has_perm('manage_users'));
create policy allowed_invite_select on public.allowed_emails for select to authenticated
  using (public.has_perm('invite_members') and invited_by = auth.uid());
create policy allowed_invite_insert on public.allowed_emails for insert to authenticated
  with check (public.has_perm('invite_members') and role in ('editor', 'viewer'));
create policy allowed_invite_update on public.allowed_emails for update to authenticated
  using (public.has_perm('invite_members') and invited_by = auth.uid())
  with check (public.has_perm('invite_members') and role in ('editor', 'viewer'));
create policy allowed_invite_delete on public.allowed_emails for delete to authenticated
  using (public.has_perm('invite_members') and invited_by = auth.uid());

-- ---------------------------------------------------------------------
-- Banemaler: skyteanlegg og bane/banenummer
-- ---------------------------------------------------------------------
alter table public.facilities add column if not exists site_name text not null default '' check (char_length(site_name) <= 100);
alter table public.facilities add column if not exists range_name text not null default '' check (char_length(range_name) <= 80);

create or replace function public.facility_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if (new.data, new.name, new.description, new.site_name, new.range_name) is distinct from (old.data, old.name, old.description, old.site_name, old.range_name) then
    new.revision := old.revision + 1;
  else
    new.revision := old.revision;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Stager: klubbibliotek eller privat bibliotek
-- ---------------------------------------------------------------------
alter table public.stages add column if not exists visibility text not null default 'club';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'stages_visibility_check') then
    alter table public.stages add constraint stages_visibility_check check (visibility in ('club', 'private'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'stages_private_no_match') then
    alter table public.stages add constraint stages_private_no_match check (visibility = 'club' or match_id is null);
  end if;
end $$;

-- Bare én maltype (banemal): gamle stagemaler blir vanlige stager i klubbiblioteket.
alter table public.stages disable trigger stages_update;
update public.stages set kind = 'stage' where kind = 'template';
alter table public.stages enable trigger stages_update;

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

-- Private stager ser bare eieren (heller ikke administrator).
drop policy if exists stages_select on public.stages;
drop policy if exists stages_insert on public.stages;
drop policy if exists stages_update on public.stages;
drop policy if exists stages_delete on public.stages;
create policy stages_select on public.stages for select to authenticated using (
  public.is_active() and public.stage_visible(match_id) and (visibility = 'club' or created_by = auth.uid()));
create policy stages_insert on public.stages for insert to authenticated with check (
  kind = 'stage' and public.has_perm('create_stages') and (match_id is null or public.is_match_member(match_id)));
create policy stages_update on public.stages for update to authenticated
  using (public.is_active() and public.stage_visible(match_id) and (visibility = 'club' or created_by = auth.uid()))
  with check (public.is_active());
create policy stages_delete on public.stages for delete to authenticated using (
  (visibility = 'club' and public.is_admin()) or (visibility = 'private' and created_by = auth.uid() and public.is_active()));

-- Be API-et lese inn de nye kolonnene med en gang.
notify pgrst, 'reload schema';
