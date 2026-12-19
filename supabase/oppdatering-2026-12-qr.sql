-- Oppdatering desember 2026: QR-koden på briefen (kjøres én gang i Supabase → SQL Editor). Trygg å kjøre flere ganger.
--
-- Stager i et stevne kan åpnes av alle som skanner QR-koden, også uten innlogging, fra og med stevnedagen
-- (Oslo-tid). Koden inneholder stagens id, som ikke kan gjettes – uten koden ser ingen noe. Funksjonen gir
-- bare navnet og selve stagen (ingen eier, historikk eller andre data), og bare for stager som ikke er arkivert.
-- I biblioteket er stagen fortsatt skjult for resten av klubben til dagen etter stevnet.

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

-- Be API-et lese inn den nye funksjonen med en gang.
notify pgrst, 'reload schema';
