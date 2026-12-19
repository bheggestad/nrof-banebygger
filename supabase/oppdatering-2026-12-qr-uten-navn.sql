-- =====================================================================
-- Ulveklubbens banebygger – oppdatering desember 2026: QR uten navn
--   * navnene på skytebaneleder og assisterende SBL sendes ikke med når
--     noen åpner en stage med QR-koden. De står bare på papiret.
--
-- Endrer ingen stager. Kjør filen ÉN gang i Supabase (SQL Editor →
-- New query → lim inn → Run). Trygg å kjøre flere ganger.
-- =====================================================================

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

-- Be API-et lese inn funksjonen på nytt med en gang.
notify pgrst, 'reload schema';
