-- Oppdatering desember 2026: innstillinger for stevnet (kjøres én gang i Supabase → SQL Editor).
-- Lagrer valget «samme rekkefølge på alle øvelser», så alle nettbrett og telefoner bruker samme
-- skytterrekkefølge og valget huskes neste gang stevnet åpnes. Trygg å kjøre flere ganger.

alter table public.matches add column if not exists settings jsonb not null default '{}'::jsonb;

-- Be API-et lese inn den nye kolonnen med en gang.
notify pgrst, 'reload schema';
