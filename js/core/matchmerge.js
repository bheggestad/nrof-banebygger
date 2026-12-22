// Sammenslåing av stevner når flere endrer samtidig (f.eks. klasse satt på to nettbrett på hver sin øvelse).
// Tre versjoner: base = slik stevnet var på serveren da vi sist hentet/lagret, local = med våre endringer,
// remote = slik det er på serveren nå. Våre endringer (local ≠ base) legges oppå remote, felt for felt.
// Skyttere og øvelser slås sammen per id, så Karis klasse og Pers klasse begge blir stående.

const FIELDS = ['name', 'match_date', 'archived', 'sameOrder', 'organizers', 'scorers', 'results_code', 'stages', 'competitors'];
const LISTS = new Set(['stages', 'competitors']);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Bare feltene som lagres (det som sammenlignes og slås sammen). */
export function matchFields(m) {
  const out = {};
  for (const k of FIELDS) out[k] = clone(m?.[k] ?? (LISTS.has(k) || k === 'organizers' || k === 'scorers' ? [] : k === 'archived' || k === 'sameOrder' ? false : null));
  return out;
}

/** Har local endringer i forhold til base? */
export const hasLocalChanges = (base, local) => !same(matchFields(base), matchFields(local));

/** Ett objekt (skytter/øvelse): felt vi har endret, vinner; ellers gjelder serverens. */
function mergeObj(b, l, r) {
  const out = clone(r);
  for (const k of new Set([...Object.keys(b || {}), ...Object.keys(l || {})])) {
    if (same(b?.[k], l?.[k])) continue;
    if (l?.[k] === undefined) delete out[k];
    else out[k] = clone(l[k]);
  }
  return out;
}

/** Liste med id: slår sammen per id. Nye hos oss legges til, slettet hos oss fjernes, rekkefølgen vår gjelder hvis vi har endret den. */
function mergeList(base = [], local = [], remote = []) {
  const id = (x) => x?.id;
  const B = new Map(base.map((x) => [id(x), x])), L = new Map(local.map((x) => [id(x), x])), R = new Map(remote.map((x) => [id(x), x]));
  const keep = new Map();
  for (const [k, r] of R) {
    if (B.has(k) && !L.has(k)) continue; // slettet hos oss
    keep.set(k, B.has(k) && L.has(k) ? mergeObj(B.get(k), L.get(k), r) : clone(r));
  }
  for (const [k, l] of L) if (!B.has(k) && !R.has(k)) keep.set(k, clone(l)); // ny hos oss
  // Rekkefølge: vår, hvis vi har flyttet på noe; ellers serverens. Det som ikke finnes i den valgte rekkefølgen, havner sist.
  const ourOrder = !same(base.map(id), local.map(id).filter((k) => B.has(k)));
  const order = (ourOrder ? local : remote).map(id).filter((k) => keep.has(k));
  for (const k of [...(ourOrder ? remote : local).map(id)]) if (keep.has(k) && !order.includes(k)) order.push(k);
  for (const k of keep.keys()) if (!order.includes(k)) order.push(k);
  return order.map((k) => keep.get(k));
}

/** Gir det sammenslåtte stevnet (bare de lagrede feltene). */
export function merge3(base, local, remote) {
  const b = matchFields(base), l = matchFields(local), r = matchFields(remote), out = {};
  for (const k of FIELDS) {
    if (LISTS.has(k)) out[k] = mergeList(b[k], l[k], r[k]);
    else out[k] = same(b[k], l[k]) ? r[k] : l[k];
  }
  return out;
}
