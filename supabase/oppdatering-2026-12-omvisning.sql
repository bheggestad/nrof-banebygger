-- =====================================================================
-- Ulveklubbens banebygger – oppdatering desember 2026: omvisningen huskes per bruker
--   * profiles får kolonnen tour_seen_at: når brukeren fikk omvisningen
--     første gang. Da åpnes omvisningen av seg selv bare én gang per
--     person, uansett hvilken mobil eller PC vedkommende logger inn på.
--     (Før ble det bare husket på hver enhet.)
--   * Brukeren kan bare sette dette på sin egen profil (reglene for
--     profiles gjelder som før). Omvisningen finnes alltid under «? Hjelp».
--
-- Kjør denne filen ÉN gang i Supabase (SQL Editor → New query → lim inn →
-- Run). Filen kan trygt kjøres flere ganger. (Nye installasjoner kjører
-- bare schema.sql, som har dette.)
-- =====================================================================

alter table public.profiles add column if not exists tour_seen_at timestamptz;

notify pgrst, 'reload schema';
