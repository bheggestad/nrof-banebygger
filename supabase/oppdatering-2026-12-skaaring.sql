-- =====================================================================
-- Ulveklubbens banebygger – oppdatering desember 2026: skårere, resultatliste på mobil og tilbakemeldinger
--   * Skårere: arrangøren velger medlemmer som bare kan føre skåring og sette klasse. De slipper inn fra og med
--     stevnedagen, og kan ikke endre eller slette stevnet.
--   * Resultatliste på mobil med QR-kode. Av til arrangøren slår den på for et stevne.
--   * Tilbakemeldinger fra «? Hjelp» og feil som appen melder selv. Bare administrator kan lese dem.
--   * Når sikkerhetskopien sist ble tatt, så appen kan minne om den en gang i året.
--
-- Ingenting slettes, og stevner, resultater og stager er som før.
-- Kjør denne filen ÉN gang i Supabase (SQL Editor → New query → lim inn → Run). Filen kan trygt kjøres flere ganger.
-- (Nye installasjoner kjører bare schema.sql, som har dette.)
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

notify pgrst, 'reload schema';
