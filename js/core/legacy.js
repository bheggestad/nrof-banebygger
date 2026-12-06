// Import av prosjekter fra den gamle banebyggeren (Copilot-versjonen, format «stagebygger-*»).
// Den gamle 2D-visningen skalerte x og y ulikt og tegnet symboler i SVG-enheter. Her regnes alt om til meter
// med de samme formlene som den gamle 3D-visningen brukte, slik at plasseringene blir som i gammel 3D.
import { newStage, normalizeStage, FORMAT } from './stage.js';
import { CATALOG, defaultHits } from './catalog.js';
import { uid } from './geometry.js';

const TYPE_MAP = {
  full: 'full', half: 'half', third: 'third', quarter: 'quarter', ns: 'ns', pop: 'pop', plate: 'plate', square: 'square', clay: 'clay',
  swingsteelSingle: 'swingSteelSingle', swingsteel: 'swingSteelDouble', swingfull: 'swingFigSingle', swingfullDouble: 'swingFigDouble',
  start: 'start', barr: 'barricade', wall: 'wall', window: 'wallWindow', door: 'wallDoor', both: 'wall', net: 'net', bench: 'bench',
  barrel: 'barrel', amarok: 'car', tire: 'tire', grenade: 'grenadeArea', left: 'left', right: 'right', line: 'shootLine', ao: 'ao',
  boundary: 'boundary', ammo: 'ammo', sandbag: 'sandbag', task: 'task', transport: 'transport', text: 'text', holderTrack18: 'holderTrack',
  tape20: 'tape', magPistol22: 'magPistol', magRifle22: 'magRifle', handGrenade22: 'handGrenade', pistol23: 'propPistol', rifle23: 'propRifle',
  m7223: 'm72', drone23: 'drone', table3d: 'table', chair3d: 'chair', holder: 'full',
};
const LINE_TYPES = new Set(['ao', 'line', 'boundary', 'wall', 'tape20', 'holderTrack18', 'transport']);
const WALLS = new Set(['wall', 'window', 'door', 'both', 'barr', 'net']);
const FOOT = { full: 40, half: 20, third: 16, quarter: 13, ns: 40, swingfull: 39, swingfullDouble: 39, swingsteel: 39, swingsteelSingle: 39 };

export function isLegacy(data) {
  const d = data?.format === 'stagebygger-revision-1' ? data.project : data;
  return !!d && typeof d.format === 'string' && /^stagebygg(er|jar)-\d+$/.test(d.format) && Array.isArray(d.state?.items);
}

export function importLegacy(data) {
  const project = data.format === 'stagebygger-revision-1' ? data.project : data;
  const s0 = project.state;
  const bw = num(s0.bw, 30), bd = num(s0.bd, 30);
  const portrait = !!s0.portrait23;
  const spanX = portrait ? 550 : 860, spanY = portrait ? 860 : 550;
  const mx = bw / spanX, my = bd / spanY;
  const symbolScale = s0.symbolAuto19 ? Math.min(1, Math.max(.25, 30 / Math.max(bw, bd))) : (num(s0.symbolFactor19, 1) || 1);
  const notes = [];

  const s = newStage();
  s.meta.title = str(s0.title);
  s.meta.facility = str(s0.libraryMeta?.facility);
  s.meta.range = str(s0.libraryMeta?.range) || str(s0.meta);
  s.meta.description = str(s0.libraryMeta?.description);
  s.meta.tags = (s0.libraryMeta?.tags || []).filter((t) => typeof t === 'string' && t !== 'banemal-system').slice(0, 20);
  s.mode = ['rifle', 'pistol', 'combined'].includes(s0.stageMode) ? s0.stageMode : 'rifle';
  s.site.width = bw; s.site.depth = bd;
  const b = s0.brief && typeof s0.brief === 'object' ? s0.brief : {};
  Object.assign(s.brief, {
    angles: str(b.angles), area: str(b.area), signals: str(b.signals), start: str(b.start), weapon: str(b.weapon),
    targets: str(s0.targetNotes), sequence: str(s0.sequence), magazine: str(s0.magazine), extra: str(s0.extraText) || (typeof s0.brief === 'string' ? s0.brief : ''),
  });

  // Voll og trekasse.
  const items = [];
  if (s0.layout11b) {
    const strip = num(s0.layout11b.strip, 2.25), pad = strip + 1.55, r = Math.min(3, bw / 7, bd / 7);
    items.push(berm([{ x: -pad, y: bd }, { x: -pad, y: -pad }, { x: bw + pad, y: -pad }, { x: bw + pad, y: bd * .67 }]));
    const q = (p0, c, p1) => Array.from({ length: 7 }, (_, i) => { const t = i / 6; return { x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x, y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y }; });
    const track = [{ x: 0, y: bd }, ...q({ x: 0, y: r }, { x: 0, y: 0 }, { x: r, y: 0 }), ...q({ x: bw - r, y: 0 }, { x: bw, y: 0 }, { x: bw, y: r }), { x: bw, y: bd * .67 }];
    items.push({ id: uid(), type: 'holderTrack', label: 'Trekasse', note: '', locked: true, layer: 'facility', points: track, closed: false, d: .5, h: .5 });
    notes.push('Ulven 11B-bakgrunnen er gjort om til voll og trekasse. Vurder å bruke anleggsmalen i stedet.');
  } else if (s0.bank && s0.bank !== 'open') {
    const pad = 1.55, L = ['left', 'u'].includes(s0.bank), R = ['right', 'u'].includes(s0.bank);
    const pts = [];
    if (L) pts.push({ x: -pad, y: bd });
    pts.push({ x: L ? -pad : 0, y: -pad }, { x: R ? bw + pad : bw, y: -pad });
    if (R) pts.push({ x: bw + pad, y: bd });
    items.push(berm(pts));
  }

  const scaleOf = (o) => (o.size ?? 1) * (o.points ? 1 : symbolScale * (o.compactSymbol22 ? .6 : 1));
  const rotOf = (o) => { const a = (o.rot || 0) * Math.PI / 180; return Math.atan2(Math.sin(a) * my, Math.cos(a) * mx) * 180 / Math.PI; };
  const old = new Map((s0.items || []).map((o) => [o.id, o]));

  for (const o of s0.items || []) {
    if (!o || typeof o !== 'object') continue;
    const type = (WALLS.has(o.type) && o.type === 'wall' && o.points?.length >= 2) ? 'wallLine' : TYPE_MAP[o.type];
    if (!type || !CATALOG[type]) { notes.push('Ukjent objekttype hoppet over: ' + o.type); continue; }
    const base = { id: safeId(o.id), type, label: str(o.label).slice(0, 60), note: str(o.note).slice(0, 300), locked: !!o.locked, layer: 'stage' };
    if (o.layout3d) { base.w = o.layout3d.w; base.d = o.layout3d.d; base.h = o.layout3d.h; if (o.layout3d.base > 0) base.z = o.layout3d.base; }

    if (LINE_TYPES.has(o.type) && Array.isArray(o.points) && o.points.length >= 2) {
      const a = (o.rot || 0) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), sc = o.size ?? 1, m = (o.mirror ? -1 : 1) * (o.stretch ?? 1);
      const pts = o.points.map((t) => ({ x: o.x + sc * (t.x * m * cs - t.y * mx / my * sn), y: o.y + sc * (t.x * m * my / mx * sn + t.y * cs) }));
      const it = { ...base, points: pts, closed: !!o.closed && pts.length >= 3 };
      if (type === 'tape') it.tapeColor = o.tapeColor20 === 'yellow' ? 'yellow' : 'red';
      if (type === 'transport' && o.carriedId) it.carried = safeId(o.carriedId);
      if (type === 'ao' && pts.length >= 3) it.closed = true;
      if (type === 'ao' && pts.length < 3) { it.type = 'boundary'; notes.push('En åpen AO-linje er importert som sperrelinje.'); }
      items.push(it);
      continue;
    }

    // Posisjon: NS-overlegg følger målet; vegger og figurer flyttes til foten slik gammel 3D gjorde.
    let x = num(o.x, 0), y = num(o.y, 0);
    const parent = o.parent ? old.get(o.parent) : null;
    if (parent) { x += num(parent.x, 0); y += num(parent.y, 0); }
    const a = (o.rot || 0) * Math.PI / 180, sc = scaleOf(o);
    if (WALLS.has(o.type)) {
      const bottom = o.type === 'barr' ? 40 : 39, mid = o.type === 'barr' ? (o.mirror ? -1 : 1) * (o.stretch ?? 1) : 0;
      x += (Math.cos(a) * mid - Math.sin(a) * bottom) * sc * mx;
      y += (Math.sin(a) * mid + Math.cos(a) * bottom) * sc * my;
    } else if (FOOT[o.type] && !parent) {
      const t = (o.tilt || 0) * Math.PI / 180, bottom = FOOT[o.type];
      const u = -Math.sin(t) * bottom * (o.mirror ? -1 : 1) * (o.stretch ?? 1), v = Math.cos(t) * bottom;
      x += (u * Math.cos(a) - v * Math.sin(a)) * sc * mx;
      y += (u * Math.sin(a) + v * Math.cos(a)) * sc * my;
    }
    const it = { ...base, x, y, rot: round(rotOf(o)), mirror: !!o.mirror, labelDx: 0, labelDy: 0 };
    if (CATALOG[type].scoring) {
      it.weapon = ['rifle', 'pistol', 'both', 'optional', ''].includes(o.weapon) ? o.weapon : (s.mode === 'combined' ? '' : s.mode);
      const n = defaultHits(type);
      for (const k of ['rifleHits', 'pistolHits', 'optionalHits']) it[k] = Number.isFinite(+o[k]) ? Math.round(+o[k]) : n;
    }
    if (o.type === 'ns' && parent) {
      it.parent = safeId(parent.id);
      const pa = (parent.rot || 0) * Math.PI / 180;
      it.ox = round(num(o.x, 0) * Math.cos(pa) + num(o.y, 0) * Math.sin(pa));
    }
    if (o.type === 'both') it.opening = 'both';
    if (['window', 'net'].includes(o.type) || (o.type === 'wall' && o.opening && o.opening !== 'none')) it.opening = o.opening && o.opening !== 'none' ? o.opening : 'window';
    if (o.type === 'barr') it.openings = Array.isArray(o.active) ? o.active.filter((v) => typeof v === 'string') : [];
    if (o.type === 'barrel' && o.barrelStack18 === 2) it.stack = 2;
    if (o.link16) it.link = safeId(o.link16);
    items.push(it);
  }
  s.items = items;
  const stage = normalizeStage({ ...s, format: FORMAT });
  notes.push('Kontroller plasseringen. Gamle symboler var ikke målestokkriktige, så små avvik kan forekomme.');
  return { stage, notes };
}

function berm(points) {
  return { id: uid(), type: 'berm', label: 'Voll', note: '', locked: true, layer: 'facility', points, closed: false, d: 1.9, h: 1.6, top: .48 };
}
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const str = (v) => (typeof v === 'string' ? v : '');
const round = (n) => Math.round(n * 100) / 100;
const safeId = (id) => String(id || uid()).replace(/[^\w-]/g, '_').slice(0, 80);
