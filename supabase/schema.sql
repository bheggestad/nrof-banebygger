-- =====================================================================
-- Ulveklubbens banebygger – databaseskjema for Supabase
-- Kjør hele filen i Supabase: SQL Editor → New query → lim inn → Run.
-- Filen kan kjøres på nytt (idempotent) etter oppdateringer.
--
-- Sikkerhetsprinsipp: nettleseren bruker bare «anon»-nøkkelen. All tilgang
-- styres her med radnivåsikkerhet (RLS) og triggere. Appens egne sjekker er
-- bare for brukervennlighet – databasen har siste ord.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Brukere
-- ---------------------------------------------------------------------
-- Inviterte adresser. Bare disse kan opprette konto og få tilgang.
create table if not exists public.allowed_emails (
  email       text primary key check (email = lower(email) and position('@' in email) > 1),
  full_name   text not null default '' check (char_length(full_name) <= 80),
  role        text not null default 'editor' check (role in ('admin', 'editor', 'viewer')),
  perms       jsonb not null default '{}'::jsonb,
  invited_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  full_name   text not null default '' check (char_length(full_name) <= 80),
  role        text not null default 'viewer' check (role in ('admin', 'editor', 'viewer')),
  perms       jsonb not null default '{}'::jsonb,   -- egne brytere som overstyrer rollen, f.eks. {"delete_templates": true}
  active      boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Rettigheter. Speiler js/data/perms.js.
-- ---------------------------------------------------------------------
create or replace function public.has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when not pr.active then false
      when pr.role = 'admin' then true
      when jsonb_typeof(pr.perms -> p) = 'boolean' then (pr.perms ->> p)::boolean
      when pr.role = 'editor' then p in ('create_stages', 'edit_own', 'delete_own', 'run_matches')
      else false
    end
    from public.profiles pr where pr.id = auth.uid()
  ), false);
$$;

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and role = 'admin' from public.profiles where id = auth.uid()), false);
$$;

-- Ny konto → profil. Aktiv bare hvis adressen er invitert.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare a public.allowed_emails;
begin
  select * into a from public.allowed_emails where email = lower(new.email);
  insert into public.profiles (id, email, full_name, role, perms, active)
  values (new.id, lower(new.email), coalesce(a.full_name, ''), coalesce(a.role, 'viewer'), coalesce(a.perms, '{}'::jsonb), a.email is not null)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Invitasjon av en adresse som allerede har (inaktiv) konto aktiverer den.
create or replace function public.allowed_email_added() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set active = true, role = new.role, perms = new.perms,
         full_name = case when full_name = '' then new.full_name else full_name end
   where email = new.email and active = false;
  return new;
end $$;

drop trigger if exists allowed_email_added on public.allowed_emails;
create trigger allowed_email_added after insert on public.allowed_emails
  for each row execute function public.allowed_email_added();

-- Vern: bare brukeradministratorer kan endre rolle/tilganger/aktiv, og bare administrator kan gi eller endre administrator.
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
  return new;
end $$;

drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before update on public.profiles
  for each row execute function public.guard_profile();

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
    return new;
  end if;
  return old;
end $$;

drop trigger if exists guard_allowed on public.allowed_emails;
create trigger guard_allowed before insert or update on public.allowed_emails
  for each row execute function public.guard_allowed();

-- Valgfritt, men anbefalt: stopp kontoopprettelse for adresser som ikke er invitert.
-- Aktiveres i Supabase: Authentication → Hooks → «Before User Created» → Postgres → public.hook_before_user_created
create or replace function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.allowed_emails where email = lower(event -> 'user' ->> 'email')) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'E-postadressen er ikke invitert.'));
end $$;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_before_user_created(jsonb) from authenticated, anon, public;

-- ---------------------------------------------------------------------
-- Anlegg (voller, trekasser, faste vegger)
-- ---------------------------------------------------------------------
create table if not exists public.facilities (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 120),
  description  text not null default '' check (char_length(description) <= 400),
  data         jsonb not null check (pg_column_size(data) < 1000000),
  revision     int not null default 1,
  archived     boolean not null default false,
  created_by   uuid references auth.users(id) on delete set null,
  updated_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Stager og maler
-- ---------------------------------------------------------------------
create table if not exists public.stages (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null default 'stage' check (kind in ('stage', 'template')),
  title        text not null default '' check (char_length(title) <= 200),
  summary      jsonb not null default '{}'::jsonb,
  tags         text[] not null default '{}',
  data         jsonb not null check (pg_column_size(data) < 2000000),
  facility_id  uuid references public.facilities(id) on delete set null,
  revision     int not null default 1,
  archived     boolean not null default false,
  created_by   uuid references auth.users(id) on delete set null,
  updated_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists stages_updated_idx on public.stages (updated_at desc);

create table if not exists public.stage_revisions (
  stage_id  uuid not null references public.stages(id) on delete cascade,
  revision  int not null,
  data      jsonb not null,
  title     text not null default '',
  saved_at  timestamptz not null,
  saved_by  uuid references auth.users(id) on delete set null,
  primary key (stage_id, revision)
);

-- Felles: sett eier/tidspunkt ved innsetting.
create or replace function public.stamp_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.created_by := auth.uid();
  new.updated_by := auth.uid();
  new.created_at := now();
  new.updated_at := now();
  if tg_table_name in ('stages', 'facilities') then new.revision := 1; new.archived := false; end if;
  return new;
end $$;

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

drop trigger if exists stages_insert on public.stages;
create trigger stages_insert before insert on public.stages for each row execute function public.stamp_insert();
drop trigger if exists stages_update on public.stages;
create trigger stages_update before update on public.stages for each row execute function public.stage_before_update();

create or replace function public.facility_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.id := old.id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  if (new.data, new.name, new.description) is distinct from (old.data, old.name, old.description) then
    new.revision := old.revision + 1;
  else
    new.revision := old.revision;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

drop trigger if exists facilities_insert on public.facilities;
create trigger facilities_insert before insert on public.facilities for each row execute function public.stamp_insert();
drop trigger if exists facilities_update on public.facilities;
create trigger facilities_update before update on public.facilities for each row execute function public.facility_before_update();

-- ---------------------------------------------------------------------
-- Stevner og skåring
-- ---------------------------------------------------------------------
create table if not exists public.matches (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'Stevne' check (char_length(name) <= 120),
  match_date   date,
  stages       jsonb not null default '[]'::jsonb check (pg_column_size(stages) < 5000000),  -- låste kopier av stagene
  competitors  jsonb not null default '[]'::jsonb,
  archived     boolean not null default false,
  created_by   uuid references auth.users(id) on delete set null,
  updated_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.match_entries (
  id             uuid primary key default gen_random_uuid(),
  match_id       uuid not null references public.matches(id) on delete cascade,
  competitor_id  text not null,
  stage_id       text not null,
  data           jsonb not null,   -- { time, hits, pe, dnf, dq, note } – senere også rådata fra timer
  entered_by     uuid references auth.users(id) on delete set null,
  updated_at     timestamptz not null default now(),
  unique (match_id, competitor_id, stage_id)
);

-- ---------------------------------------------------------------------
-- Stevnets tilgang: privat eller delt med valgte medarrangører.
-- Stager som hører til et stevne (stages.match_id) er skjult for resten
-- av klubben fram til dagen etter stevnet (norsk tid). Uten dato: skjult.
-- ---------------------------------------------------------------------
alter table public.matches add column if not exists organizers uuid[] not null default '{}';
alter table public.matches add column if not exists settings jsonb not null default '{}'::jsonb; -- f.eks. samme rekkefølge på alle øvelser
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

create or replace function public.touch_row() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'match_entries' then new.entered_by := auth.uid();
  else
    if tg_op = 'UPDATE' then new.created_by := old.created_by; new.created_at := old.created_at;
    else new.created_by := auth.uid(); new.created_at := now(); end if;
    new.updated_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists matches_touch on public.matches;
create trigger matches_touch before insert or update on public.matches for each row execute function public.touch_row();
drop trigger if exists entries_touch on public.match_entries;
create trigger entries_touch before insert or update on public.match_entries for each row execute function public.touch_row();

-- ---------------------------------------------------------------------
-- Radnivåsikkerhet (RLS)
-- ---------------------------------------------------------------------
alter table public.allowed_emails  enable row level security;
alter table public.profiles        enable row level security;
alter table public.facilities      enable row level security;
alter table public.stages          enable row level security;
alter table public.stage_revisions enable row level security;
alter table public.matches         enable row level security;
alter table public.match_entries   enable row level security;

-- Ingenting for anonyme (ikke innloggede).
revoke all on all tables in schema public from anon;

-- Innloggede får tabelltilgang via Data API; hva de faktisk ser og kan endre
-- styres av RLS-reglene under. Gis eksplisitt, så oppsettet virker selv om
-- «Grant API access to new tables automatically» er slått av i prosjektet.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.allowed_emails, public.profiles, public.facilities, public.stages,
  public.stage_revisions, public.matches, public.match_entries
  to authenticated;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public'
    and tablename in ('allowed_emails','profiles','facilities','stages','stage_revisions','matches','match_entries') loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- Invitasjoner: bare brukeradministratorer.
create policy allowed_all on public.allowed_emails for all to authenticated
  using (public.has_perm('manage_users')) with check (public.has_perm('manage_users'));

-- Profiler: alle aktive ser navn og e-post; egen rad alltid. Endring av egen rad (navn) eller som administrator.
create policy profiles_select on public.profiles for select to authenticated using (id = auth.uid() or public.is_active());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_perm('manage_users')) with check (id = auth.uid() or public.has_perm('manage_users'));

-- Anlegg
create policy facilities_select on public.facilities for select to authenticated using (public.is_active());
create policy facilities_insert on public.facilities for insert to authenticated with check (public.has_perm('manage_facilities'));
create policy facilities_update on public.facilities for update to authenticated using (public.has_perm('manage_facilities')) with check (public.has_perm('manage_facilities'));
create policy facilities_delete on public.facilities for delete to authenticated using (public.is_admin());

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

-- =====================================================================
-- Desember 2026: banemester, lokalavdeling, banemaler (skyteanlegg/bane)
-- og privat bibliotek. Samme innhold som oppdatering-2026-12-banemaler.sql;
-- erstatter de tidligere definisjonene over der de overlapper.
-- =====================================================================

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
-- Når brukeren fikk omvisningen første gang (huskes på alle enheter).
alter table public.profiles add column if not exists tour_seen_at timestamptz;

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
  -- Eieren endres bare av administrator, via public.set_stage_owner().
  if not (coalesce(current_setting('nrof.eierbytte', true), '') = 'on' and public.is_admin()) then
    new.created_by := old.created_by;
  end if;
  new.created_at := old.created_at;
  if content_changed then
    -- Autolagring: historikken får høyst én versjon per 10 minutter fra samme person, og alltid en ny
    -- versjon når en annen person lagrer (versjonsnummeret øker likevel, så samtidige endringer oppdages).
    if old.updated_by is distinct from auth.uid()
       or not exists (select 1 from public.stage_revisions r where r.stage_id = old.id and r.saved_at > old.updated_at - interval '10 minutes') then
      insert into public.stage_revisions (stage_id, revision, data, title, saved_at, saved_by)
      values (old.id, old.revision, old.data, old.title, old.updated_at, old.updated_by)
      on conflict do nothing;
    end if;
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

-- QR-koden på briefen: stager i et stevne kan åpnes av alle som har koden (også uten innlogging) fra og med stevnedagen.
-- Gir bare navnet og selve stagen. I biblioteket er stagen skjult for klubben til dagen etter stevnet.
create or replace function public.stage_by_qr(p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('title', s.title, 'data', s.data #- '{meta,rso}' #- '{meta,rsoAss}') -- uten navn på skytebaneledere
  from public.stages s
  join public.matches m on m.id = s.match_id
  where s.id = p_id
    and not s.archived
    and m.match_date is not null
    and m.match_date <= public.oslo_today();
$$;
revoke all on function public.stage_by_qr(uuid) from public;
grant execute on function public.stage_by_qr(uuid) to anon, authenticated;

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

-- =====================================================================
-- Desember 2026: skårere, resultatliste på mobil og tilbakemeldinger. Samme innhold som oppdatering-2026-12-skaaring.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Skårere: medlemmer som bare kan føre skåring i ett stevne
-- ---------------------------------------------------------------------
alter table public.matches add column if not exists scorers uuid[] not null default '{}';

-- Kan brukeren føre skåring? Arrangørene (med tilgangen «føre skåring»), og stevnets skårere fra og med stevnedagen.
create or replace function public.can_score(mid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_active() and exists (
    select 1 from public.matches m where m.id = mid and (
      (public.has_perm('run_matches') and (m.created_by = auth.uid() or auth.uid() = any(m.organizers)))
      or (auth.uid() = any(m.scorers) and not m.archived and m.match_date is not null and m.match_date <= public.oslo_today())));
$$;

-- Skårerne ser stevnet fra og med stevnedagen (stagene er hemmelige til da), men kan ikke endre eller slette det.
drop policy if exists matches_select on public.matches;
create policy matches_select on public.matches for select to authenticated using (
  public.is_active() and (created_by = auth.uid() or auth.uid() = any(organizers)
    or (match_date is not null and match_date < public.oslo_today())
    or (auth.uid() = any(scorers) and not archived and match_date is not null and match_date <= public.oslo_today())));
drop policy if exists entries_write on public.match_entries;
create policy entries_write on public.match_entries for all to authenticated
  using (public.can_score(match_id)) with check (public.can_score(match_id));

-- Bare den som opprettet stevnet, endrer medarrangørene. Skårere kan også medarrangørene velge.
create or replace function public.match_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare owner_id uuid := case when tg_op = 'UPDATE' then old.created_by when public.restoring() then new.created_by else auth.uid() end;
begin
  new.organizers := coalesce(array(select distinct x from unnest(new.organizers) x where x is not null and x is distinct from owner_id order by x), '{}');
  new.scorers := coalesce(array(select distinct x from unnest(new.scorers) x where x is not null and x is distinct from owner_id and not x = any(new.organizers) order by x), '{}');
  if auth.uid() is null then return new; end if; -- SQL Editor (eier) er betrodd
  if tg_op = 'UPDATE' and new.organizers is distinct from old.organizers and old.created_by is distinct from auth.uid() then
    raise exception 'Bare den som opprettet stevnet kan endre hvem som har tilgang.';
  end if;
  return new;
end $$;

-- Klassen settes når skytteren møter. En skårer kan ikke endre selve stevnet, bare klassen (gjennom denne funksjonen).
create or replace function public.set_competitor_class(p_match uuid, p_competitor text, p_class text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare v timestamptz;
begin
  if not public.can_score(p_match) then raise exception 'Du har ikke tilgang til å føre skåring i dette stevnet.'; end if;
  if coalesce(p_class, '') not in ('', 'T1', 'T2', 'Åpen') then raise exception 'Ukjent klasse.'; end if;
  update public.matches m set competitors = (
      select coalesce(jsonb_agg(case when c.value ->> 'id' = p_competitor then jsonb_set(c.value, '{cls}', to_jsonb(coalesce(p_class, ''))) else c.value end order by c.ordinality), '[]'::jsonb)
        from jsonb_array_elements(m.competitors) with ordinality c)
   where m.id = p_match returning m.updated_at into v;
  return v;
end $$;
revoke all on function public.set_competitor_class(uuid, text, text) from public, anon;
grant execute on function public.set_competitor_class(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- Resultatliste på mobil (QR-kode): slås på av arrangøren. Alle som har koden, ser navn, klasse, tider og plassering
-- fra og med stevnedagen til og med 30 dager etter – også uten innlogging. Advarsler, merknader og hvem som har ført, sendes ikke.
-- ---------------------------------------------------------------------
alter table public.matches add column if not exists results_code uuid; -- null = slått av
create unique index if not exists matches_results_code_idx on public.matches (results_code) where results_code is not null;

create or replace function public.match_results(p_code uuid, p_version text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m public.matches; v text;
begin
  select * into m from public.matches x where x.results_code = p_code and not x.archived
    and x.match_date is not null and x.match_date <= public.oslo_today() and x.match_date >= public.oslo_today() - 30;
  if not found then return null; end if;
  select concat_ws('|', extract(epoch from m.updated_at), count(*), extract(epoch from max(e.updated_at))) into v from public.match_entries e where e.match_id = m.id;
  if v = p_version then return jsonb_build_object('version', v); end if; -- ikke noe nytt
  return jsonb_build_object('version', v, 'name', m.name, 'match_date', m.match_date,
    'stages', (select coalesce(jsonb_agg(jsonb_build_object('id', s.value ->> 'id', 'title', s.value ->> 'title', 'minShots', s.value -> 'minShots', 'targets', coalesce(s.value -> 'targets', '[]'::jsonb)) order by s.ordinality), '[]'::jsonb)
                 from jsonb_array_elements(m.stages) with ordinality s),
    'competitors', (select coalesce(jsonb_agg(jsonb_build_object('id', c.value ->> 'id', 'name', c.value ->> 'name', 'cls', c.value ->> 'cls') order by c.ordinality), '[]'::jsonb)
                      from jsonb_array_elements(m.competitors) with ordinality c where trim(coalesce(c.value ->> 'name', '')) <> ''),
    'entries', (select coalesce(jsonb_agg(jsonb_build_object('competitor_id', e.competitor_id, 'stage_id', e.stage_id, 'data', e.data - 'note' - 'warnings')), '[]'::jsonb)
                  from public.match_entries e where e.match_id = m.id));
end $$;
revoke all on function public.match_results(uuid, text) from public;
grant execute on function public.match_results(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Tilbakemeldinger til utvikleren (? Hjelp) og feil som appen melder selv
-- ---------------------------------------------------------------------
create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('feil', 'forslag', 'auto')),
  message     text not null check (char_length(message) between 1 and 4000),
  context     jsonb not null default '{}'::jsonb check (pg_column_size(context) < 20000), -- side, versjon, nettleser og skjermstørrelse
  done        boolean not null default false,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.feedback enable row level security;
revoke all on public.feedback from anon;
grant select, insert, update, delete on public.feedback to authenticated;

create or replace function public.feedback_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.created_by := auth.uid(); new.created_at := now(); new.done := false;
  select count(*) into n from public.feedback f where f.created_by = auth.uid() and (f.kind = 'auto') = (new.kind = 'auto') and f.created_at > now() - interval '1 day';
  if new.kind = 'auto' then
    delete from public.feedback f where f.kind = 'auto' and f.created_at < now() - interval '180 days';
    if n >= 20 then return null; end if; -- nok feilmeldinger fra samme person i dag
  elsif n >= 50 then raise exception 'Du har sendt mange meldinger i dag. Prøv igjen i morgen.';
  end if;
  return new;
end $$;
drop trigger if exists feedback_insert on public.feedback;
create trigger feedback_insert before insert on public.feedback for each row execute function public.feedback_before_insert();

drop policy if exists feedback_insert on public.feedback;
drop policy if exists feedback_select on public.feedback;
drop policy if exists feedback_update on public.feedback;
drop policy if exists feedback_delete on public.feedback;
create policy feedback_insert on public.feedback for insert to authenticated with check (public.is_active());
create policy feedback_select on public.feedback for select to authenticated using (public.is_admin());
create policy feedback_update on public.feedback for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy feedback_delete on public.feedback for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------
-- Når administratoren sist lastet ned en sikkerhetskopi (appen minner om det en gang i året)
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists backup_at timestamptz;

-- ---------------------------------------------------------------------
-- Første administrator.
-- BYTT UT adressen under med din egen før du kjører filen første gang.
-- Logg deretter inn i appen med den adressen (du får kode på e-post).
-- ---------------------------------------------------------------------
insert into public.allowed_emails (email, full_name, role)
values ('din.epost@example.com', 'Administrator', 'admin')
on conflict (email) do nothing;

notify pgrst, 'reload schema';
