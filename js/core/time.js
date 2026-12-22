// Tid fra timeren: måles i sekunder med hundredeler. En øvelse tar oftest fra 30 sekunder til 2 minutter.

/** Utenfor dette spør appen «Stemmer den?» før resultatet lagres (sekunder). */
export const USUAL_TIME = [15, 180];

const HELP = 'Skriv tiden som 45,32 eller 1:23,45.';

/**
 * Leser det som er skrevet i tidsfeltet. Gir { sec } (null når feltet er tomt) eller { error }.
 * 45,32 · 45.32 · 45 · 1:23,45 · 1:23 · 1,23,45 (talltastaturet på iPhone har ikke kolon).
 * Fire eller fem sifre uten komma er hundredeler: 4532 → 45,32.
 */
export function parseTime(text) {
  const s = String(text ?? '').trim().replace(/\s*(sekunder|sekund|sek|s)\.?$/i, '').trim();
  if (!s) return { sec: null };
  const hundredths = (t) => Number((t || '').padEnd(2, '0'));
  let m;
  if ((m = /^(\d{1,2})\s*[:.,]\s*(\d{2})[.,](\d{1,2})$/.exec(s)) || (m = /^(\d{1,2}):(\d{2})$/.exec(s))) {
    if (Number(m[2]) >= 60) return { error: 'Sekundene etter minuttene må være under 60. ' + HELP };
    return { sec: round2(Number(m[1]) * 60 + Number(m[2]) + hundredths(m[3]) / 100) };
  }
  if (/^\d{4,5}$/.test(s)) return { sec: round2(Number(s) / 100) };
  if ((m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(s))) return { sec: round2(Number(m[1]) + hundredths(m[2]) / 100) };
  return { error: HELP };
}

/** «45,32» – alltid to desimaler og komma. */
export const fmtSec = (n) => (n == null || !Number.isFinite(Number(n)) ? '' : Number(n).toFixed(2).replace('.', ','));

/** Slik appen har forstått tiden: «45,32 sekunder» eller «1 min 23,45 s = 83,45 sekunder». */
export function timeLabel(sec) {
  if (sec == null) return '';
  const min = Math.floor(sec / 60 + 1e-9);
  return min ? `${min} min ${fmtSec(sec - min * 60)} s = ${fmtSec(sec)} sekunder` : `${fmtSec(sec)} sekunder`;
}

/** Spørsmål når tiden er uvanlig kort eller lang (ellers tom tekst). */
export function timeDoubt(sec) {
  if (sec == null || (sec >= USUAL_TIME[0] && sec <= USUAL_TIME[1])) return '';
  return `Tiden er ${timeLabel(sec)}. Det er uvanlig ${sec < USUAL_TIME[0] ? 'kort' : 'langt'} for en øvelse. Stemmer den?`;
}

const round2 = (n) => Math.round(n * 100) / 100;
