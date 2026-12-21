// Sammenslåing av en stage når to endrer den samtidig (f.eks. to arrangører i hver sin nettleser).
// Tre versjoner: base = slik stagen var på serveren da vi sist hentet/lagret, local = med våre endringer,
// remote = slik den er på serveren nå. Våre endringer legges oppå remote, felt for felt og objekt for objekt
// (objektene i skissen har egen id). Har begge endret det samme feltet ulikt, er det en konflikt:
// prefer avgjør hvem som vinner ('mine' eller 'theirs'), og konflikten listes, så brukeren kan velge.
import { CATALOG } from './catalog.js';
import { BRIEF_FIELDS } from './stage.js';

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const GONE = Symbol('slettet');

/** Gir { stage, conflicts: [{ path, label }] }. */
export function mergeStage(base, local, remote, prefer = 'mine') {
  const conflicts = [];
  const conflict = (path, l, r) => { conflicts.push({ path, label: labelOf(path, local, remote) }); return prefer === 'theirs' ? r : l; };

  function value(b, l, r, path) {
    if (same(l, b)) return clone(r);
    if (same(r, b) || same(l, r)) return clone(l);
    if (path === 'ignored' && [b, l, r].every(Array.isArray)) { // liste uten id: våre tillegg og fjerninger legges oppå
      const out = r.filter((x) => !(b.includes(x) && !l.includes(x)));
      for (const x of l) if (!b.includes(x) && !out.includes(x)) out.push(x);
      return out;
    }
    if (path === 'items') return items(b || [], l || [], r || []);
    if (isObj(b) && isObj(l) && isObj(r)) {
      const out = {};
      for (const k of new Set([...Object.keys(r), ...Object.keys(l), ...Object.keys(b)])) {
        const v = value(b[k], l[k], r[k], path ? path + '.' + k : k);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    return clone(conflict(path, l, r));
  }

  // Objektene i skissen: per id. Nye hos oss legges til, slettet hos oss fjernes; ellers felt for felt.
  function items(b, l, r) {
    const B = new Map(b.map((o) => [o.id, o])), L = new Map(l.map((o) => [o.id, o])), R = new Map(r.map((o) => [o.id, o]));
    const keep = new Map();
    for (const [id, ro] of R) {
      const bo = B.get(id), lo = L.get(id);
      if (!bo) { keep.set(id, clone(lo && !same(lo, ro) ? conflict('items.' + id, lo, ro) : ro)); continue; } // samme id lagt til hos begge (sjelden)
      if (!lo) { // slettet hos oss
        if (same(bo, ro)) continue;
        const v = conflict('items.' + id, GONE, ro); // de har endret noe vi har slettet
        if (v !== GONE) keep.set(id, clone(v));
        continue;
      }
      keep.set(id, value(bo, lo, ro, 'items.' + id));
    }
    for (const [id, lo] of L) {
      if (R.has(id)) continue;
      if (!B.has(id)) { keep.set(id, clone(lo)); continue; } // nytt hos oss
      if (!same(lo, B.get(id))) { const v = conflict('items.' + id, lo, GONE); if (v !== GONE) keep.set(id, clone(v)); } // de har slettet noe vi har endret
    }
    // Rekkefølgen (hva som tegnes øverst): vår hvis vi har endret den, ellers serverens. Nye objekter havner sist.
    const ourOrder = !same(b.map((o) => o.id).filter((id) => L.has(id)), l.map((o) => o.id).filter((id) => B.has(id)));
    const order = [...(ourOrder ? l : r).map((o) => o.id), ...(ourOrder ? r : l).map((o) => o.id)];
    return [...new Set(order)].filter((id) => keep.has(id)).map((id) => keep.get(id));
  }

  const stage = value(base, local, remote, '');
  return { stage, conflicts };
}

/** Ingen endringer hos oss i forhold til base? */
export const unchanged = (base, local) => same(base, local);

// ---------- Tekst til brukeren: hva er endret av begge? ----------
const META = { title: 'navnet', stageNo: 'nummeret', facility: 'skyteanlegget', range: 'banen', rso: 'skytebaneleder', rsoAss: 'assisterende SBL', description: 'beskrivelsen', tags: 'stikkordene' };
const BRIEF = Object.fromEntries([...BRIEF_FIELDS.map(([k, t]) => [k, t]), ['sequence', 'Gjennomføring'], ['magazine', 'Magasiner'], ['extra', 'Annet']]);
const FIELD = { x: 'plassering', y: 'plassering', rot: 'retning', points: 'formen', label: 'navnet', w: 'størrelsen', d: 'størrelsen', h: 'høyden' };

function labelOf(path, local, remote) {
  const p = path.split('.');
  if (p[0] === 'items') {
    const o = local?.items?.find((x) => x.id === p[1]) || remote?.items?.find((x) => x.id === p[1]);
    const name = o?.label || CATALOG[o?.type]?.name || 'et objekt';
    return p[2] ? `${name} (${FIELD[p[2]] || 'egenskaper'})` : `${name} (slettet hos én av dere)`;
  }
  if (p[0] === 'meta') return 'Stage: ' + (META[p[1]] || p[1]);
  if (p[0] === 'brief') return 'Brief: ' + (BRIEF[p[1]] || p[1]);
  if (p[0] === 'site') return 'Bane: størrelse eller voll';
  if (p[0] === 'rules') return 'Magasiner';
  if (p[0] === 'mode') return 'Øvelsestype';
  if (p[0] === 'facility') return 'Banemal';
  return 'Visning og andre innstillinger';
}
