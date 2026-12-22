// Datamodell for en stage. Én sannhet i meter; 2D og 3D leser de samme funksjonene her.
import { CATALOG, dims, defaultHits, isScored, isNoShoot, localAnchors, localFootprint, figureBoard, feetDepth } from './catalog.js';
import { toWorld, toLocal, uid, clamp, distToSegment, pointInPolygon, closestOnSegment, dist, normAngle } from './geometry.js';
import { OVERLAY_Y } from './figures.js';
import { holderPositions, trackZone, BOARD_CLEAR, bermHeightAt, trackExtent, trackParts } from './track.js';

export const FORMAT = 'nrof-stage-1';
export const MAX_ITEMS = 600;

/** [nøkkel, tittel, hjelpetekst, valgfritt] – felter uten «valgfritt» må fylles ut (regelkontroll 8.14). */
export const BRIEF_FIELDS = [
  ['angles', 'Sikkerhetsvinkler og andre begrensninger', 'H/V-side, peke over kulefang … osv.'],
  ['area', 'Operasjonsområde og spesielle begrensninger', 'Sperrebånd, vegger, lekter, skytelinje …', true],
  ['targets', 'Antall og typer mål, minimum antall skudd', 'Fylles ut automatisk fra målene. Legg til eventuelle tillegg her.'],
  ['signals', 'Start- og sluttsignal', 'Signal fra timer, siste skudd … osv.'],
  ['start', 'Startposisjon', 'Sittende, stående, våpen i svak/sterk hånd … osv.'],
  ['weapon', 'Utgangstilstand for våpenet', 'Ladd og sikret, tomt og nedspent, halvladd … osv.'],
];

export function newStage(overrides = {}) {
  return {
    format: FORMAT,
    meta: { title: '', stageNo: '', facility: '', range: '', rso: '', rsoAss: '', description: '', tags: [] }, // rso/rsoAss: skytebaneleder og assisterende
    mode: 'rifle',
    site: { width: 30, depth: 30, gridStep: 1, showGrid: true, layout: 'none', bermH: 3 },
    facility: null, // { id, name, revision } når stagen bygger på en banemal
    brief: {
      angles: 'Venstrebegrensning: rødt skilt.\nHøyrebegrensning: rødt skilt.\nAlle skudd skal gå i voll.',
      area: '',
      targets: '',
      signals: 'Start: pip fra timer.\nSlutt: siste skudd.',
      start: '',
      weapon: '',
      sequence: '',
      magazine: '',
      extra: '',
    },
    rules: { forcedMagChange: false, allMagsCarried: false, magsRifle: null, magsPistol: null },
    view: { symbolScale: 1, labelScale: 1 },
    ignored: [], // regelkontroll: advarsler/info som er vurdert og ignorert («ref|tekst»)
    items: [],
    ...overrides,
  };
}

/** Lager et nytt objekt med fornuftige standardverdier. */
export function makeItem(stage, type, at = { x: 0, y: 0 }, extra = {}) {
  const c = CATALOG[type];
  if (!c) throw new Error('Ukjent objekttype: ' + type);
  const base = { id: uid(), type, label: autoLabel(stage, type), note: '', locked: false, layer: 'stage' };
  if (c.kind === 'line') {
    return { ...base, points: extra.points || [at, { x: at.x + 2, y: at.y }], closed: c.mustClose ? true : !!extra.closed, ...extra };
  }
  // Startposisjonen settes inn med pila mot målene (opp i skissen), så skytterens øye ser mot banen.
  const o = { ...base, x: at.x, y: at.y, rot: c.defaultRot || 0, mirror: false, labelDx: 0, labelDy: 0 };
  if (isScored(type)) {
    const w = stage.mode === 'combined' ? 'optional' : stage.mode;
    const n = defaultHits(type);
    Object.assign(o, { weapon: w, rifleHits: n, pistolHits: n, optionalHits: n });
  }
  if (c.panel && c.opening && c.opening !== 'none') o.opening = c.opening;
  if (type === 'barricade') o.openings = [];
  if (c.stackable) o.stack = 1;
  return Object.assign(o, extra); // verdier som sendes inn vinner over standardverdiene
}

export function autoLabel(stage, type) {
  const c = CATALOG[type];
  const count = (pred) => stage.items.filter(pred).length + 1;
  if (c.prefix) return c.prefix + count((o) => CATALOG[o.type]?.prefix === c.prefix);
  if (isScored(type)) {
    if (c.steel || c.fragment) return 'S' + count((o) => CATALOG[o.type]?.steel || CATALOG[o.type]?.fragment);
    return 'T' + count((o) => isScored(o.type) && !CATALOG[o.type].steel && !CATALOG[o.type].fragment);
  }
  if (isNoShoot(type)) return 'NS' + count((o) => isNoShoot(o.type));
  if (type === 'text') return String(count((o) => o.type === 'text'));
  if (c.noLabel) return '';
  if (c.single || type === 'start') return c.name;
  return c.name + ' ' + count((o) => o.type === type);
}

// ---------- Navn i skissen ----------
// Hvilke navn som vises bestemmes i tre nivåer: objektet selv (vis/skjul), objekttypen (Visning → per type),
// og valget for hele stagen: 'auto' (mål, NS, start og skilt), 'all' (alle objekter) eller 'none' (ingen).
export const LABEL_MODES = [['auto', 'Mål, NS og skilt'], ['all', 'Alle objekter'], ['none', 'Ingen']];
const SIGN_TYPES = new Set(['start', 'left', 'right']);
/** Typer som har navn i skissen som standard: mål, NS, oppgaver, startposisjon og begrensningsskilt. */
export function labelByDefault(type) {
  const c = CATALOG[type];
  return !!c && !!(c.scoring || c.noShoot || c.taskPoint || SIGN_TYPES.has(type));
}
/** Trekasse og voll er terreng – de får aldri navn med mindre det velges uttrykkelig. */
const isTerrain = (type) => type === 'berm' || !!CATALOG[type]?.supports;
/** Vises navnet for denne objekttypen (før objektets eget valg)? */
export function typeLabelOn(stage, type) {
  const t = stage.view?.labelTypes?.[type];
  if (typeof t === 'boolean') return t;
  const m = stage.view?.labels || 'auto';
  if (m === 'none') return false;
  if (m === 'all') return !isTerrain(type);
  return labelByDefault(type);
}
/** Navn brukeren har skrevet selv (ikke det automatiske «Plasttønne (200 l) 3»). */
export function hasOwnName(o) {
  const c = CATALOG[o.type];
  if (!o.label || !c || labelByDefault(o.type)) return false;
  const esc = c.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return !new RegExp('^' + esc + '( \\d+)?$').test(o.label);
}
/** Skal navnet til objektet vises i skissen? selected: objektet er valgt. */
export function labelShown(stage, o, selected = false) {
  if (!o.label || o.type === 'text') return false;
  if (o.showLabel === true) return true;
  if (o.showLabel === false) return false;
  const t = stage.view?.labelTypes?.[o.type];
  if (typeof t === 'boolean') return t;
  const m = stage.view?.labels || 'auto';
  if (m === 'none') return false;
  if (typeLabelOn(stage, o.type)) return true;
  // Andre objekter: navnet vises når objektet er valgt, eller når det har fått et eget navn.
  return m === 'auto' && !isTerrain(o.type) && (selected || hasOwnName(o));
}

// ---------- Posisjon og geometri ----------

/** Faktisk plassering (håndterer NS-overlegg som følger målet sitt). */
export function pose(stage, item) {
  if (item.parent) {
    const p = stage.items.find((o) => o.id === item.parent);
    if (p && !p.parent) {
      // Overlegget stiftes rett på forsiden av figurplaten (andre mål: like foran fotavtrykket).
      const front = figureBoard(p) ? OVERLAY_Y : dims(p).d / 2 + 0.04;
      const at = toWorld({ ...p, mirror: false }, { x: item.ox || 0, y: front });
      return { x: at.x, y: at.y, rot: p.rot || 0, mirror: !!item.mirror, parent: p };
    }
  }
  return { x: item.x, y: item.y, rot: item.rot || 0, mirror: autoMirror(stage, item) ?? !!item.mirror };
}

/**
 * Mål med utløser på én side (catalog.release.x ≠ 0, f.eks. Mikke Mus med popper) speilvendes automatisk
 * slik at utløsersiden (loddet) vender mot utløseren den er koblet til. null = ingen automatikk.
 */
function autoMirror(stage, item) {
  const rel = item.link && CATALOG[item.type]?.release;
  if (!rel?.x) return null;
  const src = stage.items.find((x) => x.id === item.link && !x.points);
  if (!src) return null;
  const q = toLocal({ ...item, mirror: false }, src);
  return Math.abs(q.x) < 1e-6 ? null : (q.x < 0) === (rel.x > 0);
}

export function worldFootprint(stage, item) {
  if (item.points) return item.points.slice();
  const p = pose(stage, item);
  return localFootprint(item).map((q) => toWorld(p, q));
}

/** Ytterpunkter for «vis alt»: som fotavtrykket, men linjer (voll, vegg, trekasse) tar med bredden. */
export function extentPoints(stage, item) {
  if (!item.points) return worldFootprint(stage, item);
  if (item.type === 'holderTrack' && item.points.length >= 2) return trackExtent(item);
  const r = (dims(item).d || 0) / 2;
  return item.points.flatMap((p) => [{ x: p.x - r, y: p.y - r }, { x: p.x + r, y: p.y + r }]);
}

/** Festepunkter i banekoordinater: noder for linjer, hjørner/midtpunkter/ender for objekter. */
export function worldAnchors(stage, item) {
  if (item.points) {
    const pts = item.points.map((p, i) => ({ x: p.x, y: p.y, k: 'node', i }));
    const segs = segmentsOf(item);
    for (const [a, b] of segs) pts.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, k: 'mid' });
    // Blinkholderne i en trekasse: mål snapper med midten rett ned i holderen.
    if (CATALOG[item.type]?.supports) for (const q of holderPositions(item)) pts.push({ x: q.x, y: q.y, k: 'holder' });
    return pts;
  }
  const p = pose(stage, item);
  return localAnchors(item).map((q) => ({ ...toWorld(p, q), k: q.k }));
}

export function segmentsOf(item) {
  const pts = item.points || [];
  const out = [];
  for (let i = 1; i < pts.length; i++) out.push([pts[i - 1], pts[i]]);
  if (item.closed && pts.length > 2) out.push([pts[pts.length - 1], pts[0]]);
  return out;
}

/** Kanter for kantsnapping. Objekter gir fotavtrykkskanter (og senterlinje for paneler). */
export function worldEdges(stage, item) {
  if (item.points) return segmentsOf(item);
  const c = CATALOG[item.type];
  if (c?.noFootprint) return [];
  const f = worldFootprint(stage, item);
  const edges = f.map((p, i) => [p, f[(i + 1) % f.length]]);
  if (c?.panel) {
    const p = pose(stage, item), { w } = dims(item);
    edges.push([toWorld(p, { x: -w / 2, y: 0 }), toWorld(p, { x: w / 2, y: 0 })]);
  }
  return edges;
}

/** Trekassen et mål står i (eller null). */
export function supportOf(stage, item) {
  const c = CATALOG[item.type];
  if (!c || c.kind === 'line' || !(c.scoring || c.noShoot) || item.parent || typeof item.z === 'number') return null;
  const p = pose(stage, item), fig = !!figureBoard(item);
  for (const t of stage.items) {
    if (!CATALOG[t.type]?.supports || !t.points) continue;
    const z = trackZone(t, p);
    if (z === 'top' || (z === 'behind' && fig)) return t;
  }
  return null;
}

/**
 * Høyde på foten over bakken. Samme regel i 2D-tekst og 3D.
 * Pappfigurer i en trekasse står i holderen rett bak kassen, med underkant av skiva litt over kassen.
 * Annet (stål, svingere) står oppå. NS-overlegg følger målet sitt (+ oz).
 */
export function elevation(stage, item, depth = 0) {
  if (item.parent) {
    const p = stage.items.find((o) => o.id === item.parent);
    return (p && !p.parent ? elevation(stage, p) : 0) + (item.oz || 0);
  }
  if (typeof item.z === 'number') return item.z;
  const t = supportOf(stage, item);
  if (t) {
    const h = dims(t).h, b = figureBoard(item);
    return b ? Math.max(0, h - b.low + BOARD_CLEAR) : h;
  }
  // På vollen bak en trekasse (flatt parti eller skråning): foten står på vollens overflate.
  const ground = CATALOG[item.type] && CATALOG[item.type].kind !== 'line' ? bermUnder(stage, pose(stage, item)) : 0;
  // Løst utstyr (våpen, magasiner, ammokasse …) legges oppå bord, tønner, skytebukk o.l. under midtpunktet.
  if (CATALOG[item.type]?.loose && depth < 4) {
    const p = pose(stage, item);
    let best = ground;
    for (const s of stage.items) {
      if (s.id === item.id) continue;
      const top = surfaceTop(stage, s, p);
      if (top != null) best = Math.max(best, elevation(stage, s, depth + 1) + top);
    }
    return best;
  }
  return ground;
}

/** Høyden på en voll bak trekasse i punktet p (0 hvis ingen). */
export function bermUnder(stage, p) {
  let best = 0;
  for (const t of stage.items) {
    if (!CATALOG[t.type]?.supports || !t.points) continue;
    const hgt = bermHeightAt(t, p);
    if (hgt != null && hgt > best) best = hgt;
  }
  return best;
}

/**
 * Terrenghøyden i p: overkant av trekasse, grøftebunn, bakvegg og voll (0 = bakken).
 * Brukes for snorer og sperrebånd, så de ligger oppå i stedet for å gå gjennom.
 */
export function terrainAt(stage, p) {
  let best = bermUnder(stage, p);
  for (const t of stage.items) {
    if (!CATALOG[t.type]?.supports || !t.points) continue;
    for (const part of trackParts(t)) if (part.h > best && pointInPolygon(p, part.poly)) best = part.h;
  }
  return best;
}

/**
 * Forløpet til en slakk snor fra a til b ({x, y, z}, z = høyde): den ligger på terrenget (over kasse, bakvegg
 * og voll) og stiger jevnt opp til festene i endene. Gir punkter omtrent hver 5. cm.
 */
export function ropeProfile(stage, a, b) {
  const L = Math.hypot(b.x - a.x, b.y - a.y), n = Math.max(8, Math.min(240, Math.ceil(L / .05)));
  const R = Math.max(.05, Math.min(.45, L / 3));
  const rise = (z, d) => { const t = Math.min(1, d / R); return z * (1 - t * t * (3 - 2 * t)); };
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const z = i === 0 ? a.z : i === n ? b.z : Math.max(terrainAt(stage, p) + .012, rise(a.z, t * L), rise(b.z, (1 - t) * L));
    pts.push({ ...p, z });
  }
  return pts;
}

/** Høyden på oversiden av et objekt i punktet p (banekoordinater), eller null hvis p ikke er på flaten. */
export function surfaceTop(stage, s, p) {
  const c = CATALOG[s.type];
  if (!c?.surface || s.points || s.parent) return null;
  const { w, d, h } = dims(s), n = s.stack || 1;
  const q = toLocal(pose(stage, s), p);
  const inRect = (hw, hd) => Math.abs(q.x) <= hw && Math.abs(q.y) <= hd;
  switch (c.surface) {
    case 'top': return inRect(w / 2, d / 2) ? h * n : null;
    case 'seat': return inRect(w / 2, d / 2) ? h * .53 : null;
    case 'beam': return inRect(w / 2, .12) ? h : null; // skytebukken: bare toppbjelken
    case 'round': return (q.x / (w / 2)) ** 2 + (q.y / (d / 2)) ** 2 <= 1 ? h * n : null;
    default: return null;
  }
}

export function center(stage, item) {
  if (item.points) {
    const pts = item.points;
    return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  }
  const p = pose(stage, item);
  return { x: p.x, y: p.y };
}

/** Treffsjekk i banekoordinater. tol = toleranse i meter. Linjer og områder treffes bare på streken. */
export function hitTest(stage, item, p, tol) {
  if (item.points) {
    const segs = segmentsOf(item);
    const halfW = Math.max(tol, (dims(item).d || 0) / 2);
    return segs.some(([a, b]) => distToSegment(p, a, b) <= halfW);
  }
  const f = worldFootprint(stage, item);
  if (pointInPolygon(p, f)) return true;
  // Frittstående paneler: hele flaten ut til støttebeina kan klikkes.
  const fd = feetDepth(item);
  if (fd) { const q = toLocal(pose(stage, item), p); if (Math.abs(q.x) <= dims(item).w / 2 && Math.abs(q.y) <= fd / 2) return true; }
  // Tynne plater (barrikade i 20 mm kryssfiner): treff også like ved platen.
  if (CATALOG[item.type]?.panel && f.some((a, i) => distToSegment(p, a, f[(i + 1) % f.length]) <= tol)) return true;
  const ctr = pose(stage, item);
  return dist(p, ctr) <= tol;
}

export function moveItem(item, dx, dy) {
  if (item.points) item.points = item.points.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  else if (!item.parent) { item.x += dx; item.y += dy; }
}

/** Plasser NS-overlegg langs målet ut fra et ønsket punkt. */
export function overlayOffset(stage, nsItem, target, p) {
  const { w } = dims(target);
  const t = toWorld({ ...target, mirror: false }, { x: -w / 2, y: 0 }), u = toWorld({ ...target, mirror: false }, { x: w / 2, y: 0 });
  const r = closestOnSegment(p, t, u);
  return clamp((r.t - 0.5) * w, -w / 2, w / 2);
}

// ---------- Skudd og mål ----------

export function requiredHits(item) {
  const w = item.weapon;
  if (w === 'rifle') return { rifle: item.rifleHits || 0, pistol: 0, optional: 0 };
  if (w === 'pistol') return { rifle: 0, pistol: item.pistolHits || 0, optional: 0 };
  if (w === 'both') return { rifle: item.rifleHits || 0, pistol: item.pistolHits || 0, optional: 0 };
  if (w === 'optional') return { rifle: 0, pistol: 0, optional: item.optionalHits || 0 };
  return { rifle: 0, pistol: 0, optional: 0 };
}

export function totals(stage) {
  let rifle = 0, pistol = 0, optional = 0;
  const unresolved = [];
  const counts = {};
  for (const o of stage.items) {
    const c = CATALOG[o.type];
    if (c?.scoring || c?.noShoot) counts[o.type] = (counts[o.type] || 0) + (c.figures || 1);
    if (!c?.scoring) continue;
    const h = requiredHits(o);
    rifle += h.rifle; pistol += h.pistol; optional += h.optional;
    if (!o.weapon) unresolved.push(o.label || c.name);
  }
  return { rifle, pistol, optional, total: rifle + pistol + optional, unresolved, counts };
}

/**
 * Sammendrag per måltype (papp, stål, NS …): antall blinker og minimum antall skudd per våpen.
 * No Shoot gir ingen skudd. Sortert som i katalogen.
 */
export function targetBreakdown(stage) {
  const rows = new Map(), order = Object.keys(CATALOG);
  for (const o of stage.items) {
    const c = CATALOG[o.type];
    if (!c?.scoring && !c?.noShoot) continue;
    const r = rows.get(o.type) || { type: o.type, name: c.name, ns: !!c.noShoot, count: 0, rifle: 0, pistol: 0, optional: 0 };
    r.count += c.figures || 1;
    if (c.scoring) { const h = requiredHits(o); r.rifle += h.rifle; r.pistol += h.pistol; r.optional += h.optional; }
    rows.set(o.type, r);
  }
  return [...rows.values()].sort((a, b) => a.ns - b.ns || order.indexOf(a.type) - order.indexOf(b.type));
}

export function targetSummaryText(stage) {
  const t = totals(stage);
  const parts = Object.entries(t.counts).map(([type, n]) => n + ' × ' + CATALOG[type].name);
  const min = [];
  if (t.rifle) min.push('rifle ' + t.rifle);
  if (t.pistol) min.push('pistol ' + t.pistol);
  if (t.optional) min.push('valgfritt våpen ' + t.optional);
  let s = parts.length ? parts.join(', ') : 'Ingen mål satt inn';
  s += '. Minimum ' + t.total + ' skudd' + (min.length ? ' (' + min.join(', ') + ')' : '') + '.';
  if (stage.items.some((o) => CATALOG[o.type]?.scoring && !CATALOG[o.type].scoring.startsWith('self'))) s += ' Papp skal ha minimum 2 treff';
  const self = stage.items.filter((o) => CATALOG[o.type]?.scoring === 'self');
  const what = self.length ? 'stål' : '';
  if (what) s += (s.endsWith('treff') ? ', ' + what : ' ' + what[0].toUpperCase() + what.slice(1)) + ' må falle for å telle';
  if (!s.endsWith('.')) s += '.';
  return s;
}

/** Liste over enkeltfigurer for skåring (en dobbel svinger gir to kolonner). */
export function scoringTargets(stage) {
  const out = [];
  for (const o of stage.items) {
    const c = CATALOG[o.type];
    if (!c?.scoring && !c?.noShoot) continue;
    const n = c.figures || 1;
    for (let i = 0; i < n; i++) {
      const suffix = n > 1 ? String.fromCharCode(97 + i) : '';
      const req = c.scoring ? Math.round(sumHits(o) / n) : 0;
      out.push({ key: o.id + (suffix ? ':' + suffix : ''), itemId: o.id, label: (o.label || c.name) + suffix, type: o.type, scoring: c.noShoot ? 'ns' : c.scoring, required: req, weapon: o.weapon || '' });
    }
  }
  // Oppgaver med tidstillegg får egen kolonne («ikke utført»).
  for (const o of stage.items) {
    const c = CATALOG[o.type];
    if (c?.taskPoint && o.penalty > 0) out.push({ key: o.id, itemId: o.id, label: o.label || c.name, type: o.type, scoring: 'task', required: 0, penalty: o.penalty, weapon: '' });
  }
  return out;
}

function sumHits(o) { const h = requiredHits(o); return h.rifle + h.pistol + h.optional; }

// ---------- Normalisering av lagret data ----------

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? clamp(n, lo, hi) : d; };
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export function normalizeStage(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Ugyldig stage-fil.');
  if (raw.format !== FORMAT) throw new Error('Ukjent format: ' + String(raw.format || 'mangler') + '. Bruk «Importer gammel stage» for filer fra den gamle banebyggeren.');
  const s = newStage();
  s.meta = { title: str(raw.meta?.title, 120), stageNo: str(raw.meta?.stageNo, 20), facility: str(raw.meta?.facility, 100), range: str(raw.meta?.range, 80), rso: str(raw.meta?.rso, 80), rsoAss: str(raw.meta?.rsoAss, 120), description: str(raw.meta?.description, 1500), tags: Array.isArray(raw.meta?.tags) ? raw.meta.tags.map((t) => str(t, 40)).filter(Boolean).slice(0, 20) : [] };
  s.mode = ['rifle', 'pistol', 'combined'].includes(raw.mode) ? raw.mode : 'rifle';
  s.site = {
    width: num(raw.site?.width, 5, 500, 30), depth: num(raw.site?.depth, 5, 500, 30), gridStep: num(raw.site?.gridStep, 0.25, 50, 1), showGrid: raw.site?.showGrid !== false,
    layout: ['none', 'straight', 'L-left', 'L-right', 'U'].includes(raw.site?.layout) ? raw.site.layout : 'none', bermH: num(raw.site?.bermH, 1, 12, 3),
  };
  s.facility = raw.facility && typeof raw.facility === 'object' ? { id: str(raw.facility.id, 80), name: str(raw.facility.name, 120), revision: num(raw.facility.revision, 0, 1e7, 0) } : null;
  for (const k of Object.keys(s.brief)) s.brief[k] = str(raw.brief?.[k], 3000);
  s.rules = { forcedMagChange: !!raw.rules?.forcedMagChange, allMagsCarried: !!raw.rules?.allMagsCarried, magsRifle: raw.rules?.magsRifle == null ? null : num(raw.rules.magsRifle, 0, 20, null), magsPistol: raw.rules?.magsPistol == null ? null : num(raw.rules.magsPistol, 0, 20, null) };
  s.view = { symbolScale: num(raw.view?.symbolScale, 0.2, 5, 1), labelScale: num(raw.view?.labelScale, 0.4, 3, 1) };
  if (['all', 'none'].includes(raw.view?.labels)) s.view.labels = raw.view.labels;
  if (raw.view?.labelTypes && typeof raw.view.labelTypes === 'object') {
    const lt = Object.fromEntries(Object.entries(raw.view.labelTypes).filter(([k, v]) => CATALOG[k] && typeof v === 'boolean').slice(0, 200));
    if (Object.keys(lt).length) s.view.labelTypes = lt;
  }
  s.ignored = Array.isArray(raw.ignored) ? [...new Set(raw.ignored.filter((k) => typeof k === 'string').map((k) => k.slice(0, 600)))].slice(0, 300) : [];
  const ids = new Set();
  for (const r of (Array.isArray(raw.items) ? raw.items : []).slice(0, MAX_ITEMS)) {
    const o = normalizeItem(r);
    if (!o || ids.has(o.id)) continue;
    ids.add(o.id);
    s.items.push(o);
  }
  for (const o of s.items) if (o.parent && !s.items.some((p) => p.id === o.parent && !p.parent && CATALOG[p.type]?.scoring)) delete o.parent;
  // Ulven 11B fra før 14.12.2026: egen voll med annen hjørneradius enn kassen (glipe). Nå er vollen en del av kassen.
  const oldBerm = s.items.find((o) => o.id === 'f11b_berm' && o.layer === 'facility'), uTrack = s.items.find((o) => o.id === 'f11b_track' && o.layer === 'facility');
  if (oldBerm && uTrack && !uTrack.bermMode) {
    Object.assign(uTrack, { bermMode: 'wall', bermShelf: 2, bermH: oldBerm.h ?? 4, bermTop: oldBerm.top ?? 1.6 });
    s.items = s.items.filter((o) => o !== oldBerm);
  }
  return s;
}

// Typer som er tatt ut: droneskive og drone-/M72-oppgave. M72 med tidstillegg blir en vanlig oppgave, ellers M72-røret.
const RETIRED = { droneTarget: 'drone', droneTask: 'task' };

export function normalizeItem(r) {
  if (r && RETIRED[r.type]) r = { ...r, type: RETIRED[r.type], w: undefined, d: undefined, h: undefined };
  else if (r?.type === 'm72' && r.penalty > 0) r = { ...r, type: 'task', w: undefined, d: undefined, h: undefined };
  if (!r || !CATALOG[r.type]) return null;
  const c = CATALOG[r.type];
  const o = { id: /^[\w-]{1,80}$/.test(r.id) ? r.id : uid(), type: r.type, label: str(r.label, 60), note: str(r.note, 300), locked: !!r.locked, layer: r.layer === 'facility' ? 'facility' : 'stage' };
  if (r.gen === 'site') o.gen = 'site';
  if (typeof r.showLabel === 'boolean') o.showLabel = r.showLabel;
  // Navnet kan flyttes uavhengig av objektet (også for linjer).
  for (const k of ['labelDx', 'labelDy']) if (r[k]) o[k] = num(r[k], -100, 100, 0);
  for (const k of ['w', 'd', 'h', 'z', 'top']) if (r[k] != null && Number.isFinite(Number(r[k]))) o[k] = num(r[k], 0, 200, undefined);
  if (c.kind === 'line') {
    const pts = (Array.isArray(r.points) ? r.points : []).slice(0, 400).map((p) => ({ x: num(p?.x, -2000, 2000, 0), y: num(p?.y, -2000, 2000, 0) }));
    if (pts.length < 2) return null;
    o.points = pts;
    o.closed = c.noClose ? false : (c.mustClose ? pts.length >= 3 : !!r.closed && pts.length >= 3);
    if (r.type === 'tape') {
      o.tapeColor = r.tapeColor === 'yellow' ? 'yellow' : 'red';
      if (['pole', 'none'].includes(r.posts)) o.posts = r.posts; // standard: kjegler
    }
    if (r.type === 'transport') {
      if (r.carried) o.carried = str(r.carried, 80);
      const k = num(r.symSize, 0.5, 4, 1); // visningsstørrelsen på sirklene A og B og pilen i 2D
      if (k !== 1) o.symSize = k;
    }
    if (c.fence) o.fenceColor = r.fenceColor === 'black' ? 'black' : 'orange';
    if (c.supports) {
      if (r.trench != null) o.trench = num(r.trench, 0, 10, 0);
      if (r.backH != null) o.backH = num(r.backH, 0.2, 10, 0.7);
      if (r.bermMode === 'wall' || r.bermMode === 'ground') o.bermMode = r.bermMode;
      if (r.bermShelf != null) o.bermShelf = num(r.bermShelf, 0, 30, 2);
      if (r.bermH != null) o.bermH = num(r.bermH, 0.3, 30, 4);
      if (r.bermTop != null) o.bermTop = num(r.bermTop, 0, 30, 1.6);
      if (r.numStart != null) o.numStart = Math.round(num(r.numStart, 0, 9999, 1));
      if (r.numSpacing != null) o.numSpacing = num(r.numSpacing, 0, 50, 2);
      if (r.numOffset != null) o.numOffset = num(r.numOffset, 0, 100, 1);
      if (r.flip) o.flip = true;
      // Egne holderplasseringer: s = meter langs kassen fra første punkt, n = nummeret som står der, lock = står fast.
      if (Array.isArray(r.holders)) o.holders = r.holders.slice(0, 400).filter((q) => q && Number.isFinite(Number(q.s))).map((q) => {
        const h = { s: num(q.s, 0, 5000, 0), n: Math.round(num(q.n, 0, 9999, 1)) };
        if (q.lock) h.lock = true;
        return h;
      });
    }
    return o;
  }
  Object.assign(o, { x: num(r.x, -2000, 2000, 0), y: num(r.y, -2000, 2000, 0), rot: num(r.rot, -360, 360, 0), mirror: !!r.mirror, labelDx: num(r.labelDx, -100, 100, 0), labelDy: num(r.labelDy, -100, 100, 0) });
  if (c.scoring) {
    o.weapon = ['rifle', 'pistol', 'both', 'optional', ''].includes(r.weapon) ? r.weapon : '';
    const n = defaultHits(r.type);
    for (const k of ['rifleHits', 'pistolHits', 'optionalHits']) o[k] = Math.round(num(r[k], 0, 100, n));
  }
  if (c.colors && r.color === 'green') o.color = 'green';
  if (c.noShoot) {
    if (r.parent) { o.parent = str(r.parent, 80); o.ox = num(r.ox, -5, 5, 0); if (r.oz) o.oz = num(r.oz, -3, 3, 0); }
    if (r.cross) o.cross = true;
    if (r.tilt) o.tilt = num(r.tilt, -90, 90, 0);
    if (r.noStand) o.noStand = true;
  }
  if (c.panel) {
    o.opening = ['none', 'window', 'door', 'both'].includes(r.opening) ? r.opening : (c.opening || 'none');
    for (const k of ['openW', 'openH', 'openX', 'openZ']) if (r[k] != null) o[k] = num(r[k], -10, 10, undefined);
    if (r.skyHigh) o.skyHigh = true;
  }
  if (r.type === 'barricade') {
    // Barrikaden har faste åpninger (markeres med rødt); vindu/dør-valget for paneler brukes ikke.
    o.opening = 'none';
    for (const k of ['openW', 'openH', 'openX', 'openZ']) delete o[k];
    o.openings = Array.isArray(r.openings) ? [...new Set(r.openings.filter((x) => typeof x === 'string').slice(0, 12))] : [];
    if (o.d >= 0.1 && o.d <= 0.13) delete o.d; // gammel standardtykkelse (12 cm) → kryssfiner 20 mm
  }
  if (c.variants) {
    if (c.variants[r.model]) o.model = r.model;
    if (o.label && o.label.startsWith('Bil (VW Amarok)')) o.label = 'Bil' + o.label.slice(15); // gammelt automatisk navn
  }
  if (r.type === 'car' && r.noCanopy) o.noCanopy = true; // Amarok uten hardtop (standard er med)
  if (r.type === 'propPistol') { if (r.noLight) o.noLight = true; if (r.slideBack) o.slideBack = true; if (r.irons) o.irons = true; } // pistolvalg (standard: lykt, sleide fremme, rødpunkt)
  if (c.tints && c.tints[r.tint] && r.tint !== Object.keys(c.tints)[0]) o.tint = r.tint;
  if (c.stackable) o.stack = Math.round(num(r.stack, 1, 4, 1));
  if (r.link) o.link = str(r.link, 80);
  if (c.steel && r.guardLine) o.guardLine = str(r.guardLine, 80);
  if (r.type === 'grenadeArea' && r.shape === 'rect') o.shape = 'rect';
  if (c.taskPoint && r.penalty) o.penalty = Math.round(num(r.penalty, 0, 120, 0));
  if (c.signs && c.signs.includes(r.sign) && r.sign !== c.sign) o.sign = r.sign;
  return o;
}

/**
 * Bytter type på et objekt og beholder id, plassering og forklaring.
 * Automatiske navn (T3, D1, «Drone 2» …) lages på nytt; egne navn beholdes.
 */
export function retype(stage, item, type) {
  const from = CATALOG[item.type], to = CATALOG[type];
  if (!from || !to || item.type === type) return item;
  const others = { ...stage, items: stage.items.filter((x) => x.id !== item.id) };
  const auto = !item.label || item.label === autoLabel(others, item.type) || /^(T|S|D|NS)\d+$/.test(item.label) || item.label.startsWith(from.name);
  for (const k of ['weapon', 'rifleHits', 'pistolHits', 'optionalHits', 'penalty', 'hang', 'w', 'd', 'h']) delete item[k];
  item.type = type;
  if (auto) item.label = autoLabel(others, type);
  if (to.scoring) {
    const n = defaultHits(type);
    Object.assign(item, { weapon: stage.mode === 'combined' ? 'optional' : stage.mode, rifleHits: n, pistolHits: n, optionalHits: n });
  }
  // Fra liggende utstyr til noe med front: vend mot startposisjonen, som nye mål.
  const st = to.facing && !from.facing && stage.items.find((x) => x.type === 'start');
  if (st) { const q = pose(stage, st); item.rot = normAngle(Math.atan2(-(q.x - item.x), q.y - item.y) * 180 / Math.PI); }
  // NS-overlegg som var festet på et mål blir stående fritt der de var.
  if (!to.scoring) for (const x of stage.items) if (x.parent === item.id) { const p = pose(stage, x); Object.assign(x, { x: p.x, y: p.y, rot: p.rot }); delete x.parent; delete x.ox; delete x.oz; }
  return item;
}

/** Ren kopi for lagring (fjerner udefinerte felter). */
export function serialize(stage) {
  return JSON.parse(JSON.stringify(stage));
}

export function clone(o) { return JSON.parse(JSON.stringify(o)); }

/**
 * Snorer fra utløser (f.eks. popper) til bevegelige mål som er koblet til den (item.link).
 * a = ved utløseren, b = utløsningspunktet på målet (catalog.release, ellers midten). z = høyde over bakken.
 */
export function linkRopes(stage) {
  const out = [];
  for (const o of stage.items) {
    if (!o.link || o.points || !CATALOG[o.type]?.moving) continue;
    const src = stage.items.find((x) => x.id === o.link && !x.points);
    if (!src) continue;
    const ps = pose(stage, src), pt = pose(stage, o), rel = CATALOG[o.type].release;
    const b = rel ? toWorld(pt, rel) : { x: pt.x, y: pt.y };
    const A = { x: ps.x, y: ps.y, z: elevation(stage, src) + .06 }, B = { x: b.x, y: b.y, z: elevation(stage, o) + (rel?.z ?? .3) };
    out.push({ id: o.id, a: A, b: B, path: ropeProfile(stage, A, B) });
  }
  return out;
}
