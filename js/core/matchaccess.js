// Tilgang til stevner og stevnets stager. Speiler SQL-funksjonene is_match_member() og
// match_released() i supabase/schema.sql – databasen har siste ord.
//
// Et stevne er privat (bare den som opprettet det) eller delt med valgte medarrangører.
// Stager som hører til stevnet er skjult for resten av klubben til dagen etter stevnet
// (norsk tid). Uten dato forblir stevnet skjult.
// Skårere kan bare føre skåring. De slipper inn fra og med stevnedagen (can_score() i databasen).

/** Dagens dato i Norge som «ÅÅÅÅ-MM-DD». */
export function osloToday(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Datoen stagene deles med klubben (dagen etter stevnet), eller null uten stevnedato. */
export function releaseDate(matchDate) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(matchDate || '')) return null;
  const [y, m, d] = matchDate.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return t.toISOString().slice(0, 10);
}

/** Er stevnet over, så stagene er delt med hele klubben? */
export function isReleased(match, now = new Date()) {
  return !!match?.match_date && match.match_date < osloToday(now);
}

/** Er brukeren den som opprettet stevnet, eller medarrangør? */
export function isMember(match, userId) {
  return !!match && !!userId && (match.created_by === userId || (match.organizers || []).includes(userId));
}

/** Er brukeren skårer på stevnet (kan bare føre skåring), og har stevnedagen kommet? */
export function isScorer(match, userId, now = new Date()) {
  return !!match && !!userId && !match.archived && (match.scorers || []).includes(userId) && !!match.match_date && match.match_date <= osloToday(now);
}

/** Kan brukeren se stevnet og stagene i det? */
export function canSeeMatch(match, userId, now = new Date()) {
  return isMember(match, userId) || isReleased(match, now);
}

/** Kan brukeren se en stage (med eventuelt stevne)? matches: Map id → stevne. */
export function canSeeStage(row, matches, userId, now = new Date()) {
  if (!row?.match_id) return true;
  const m = matches.get(row.match_id);
  return !!m && canSeeMatch(m, userId, now);
}

/** «14.12.2026» fra «2026-12-14». */
export const dmy = (iso) => (iso ? iso.split('-').reverse().join('.') : '');

/** «Skjult til 22.12.2026» for stager i et stevne som ikke er over (tom tekst når de er delt med klubben). */
export function hiddenLabel(match, now = new Date()) {
  if (isReleased(match, now)) return '';
  const rel = releaseDate(match?.match_date);
  return rel ? `Skjult til ${dmy(rel)}` : 'Skjult til dagen etter stevnet';
}

/** Kort tekst om hvem som ser stevnet. */
export function accessText(match, now = new Date()) {
  if (isReleased(match, now)) return 'Delt med klubben';
  const n = (match?.organizers || []).length;
  const who = n ? `Delt med ${n} medarrangør${n === 1 ? '' : 'er'}` : 'Privat';
  const rel = releaseDate(match?.match_date);
  return who + (rel ? ` · stagene deles med klubben ${dmy(rel)}` : ' · stagene deles dagen etter stevnet (sett dato)');
}
