// Trekasse / blinkholder: geometri delt av 2D og 3D. Linjen er senterlinjen i trekassens forvegg.
// Forsiden (med numre) vender mot høyre for tegneretningen sett i skissen, eller motsatt med «flip».
// Bak forveggen kan det ligge en grøft (betonggulv) og en bakvegg, som på Ulven.
import { CATALOG, dims } from './catalog.js';
import { distToSegment } from './geometry.js';

export const BACK_T = 0.2; // bakveggens tykkelse
export const BACK_H = 0.7; // bakveggens standardhøyde (lavere enn kassen, som på Ulven)
export const MOUNT_GAP = 0.03; // staken står rett bak forveggen (senter 3 cm bak bakkanten)
export const BOARD_CLEAR = 0; // underkant av pappskiva i høyde med overkanten av kassen

/** Mitret parallellforskyvning av en polylinje. Positiv avstand = mot forsiden. */
export function offsetPolyline(pts, off, closed = false) {
  const n = pts.length;
  if (n < 2 || !off) return pts.map((p) => ({ x: p.x, y: p.y }));
  const normal = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1; return { x: -dy / L, y: dx / L }; };
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = i > 0 ? pts[i - 1] : closed ? pts[n - 1] : null;
    const next = i < n - 1 ? pts[i + 1] : closed ? pts[0] : null;
    const n1 = prev ? normal(prev, pts[i]) : null, n2 = next ? normal(pts[i], next) : null;
    let m = n1 && n2 ? { x: n1.x + n2.x, y: n1.y + n2.y } : (n1 || n2);
    const ml = Math.hypot(m.x, m.y);
    if (ml < 1e-9) { out.push({ x: pts[i].x + (n1 || n2).x * off, y: pts[i].y + (n1 || n2).y * off }); continue; }
    m = { x: m.x / ml, y: m.y / ml };
    const cos = n1 && n2 ? Math.max(0.3, m.x * n1.x + m.y * n1.y) : 1; // begrens spisse hjørner
    out.push({ x: pts[i].x + m.x * off / cos, y: pts[i].y + m.y * off / cos });
  }
  return out;
}

/** Bånd mellom to forskyvninger som lukket polygon. */
export function band(pts, o1, o2, closed = false) {
  const a = offsetPolyline(pts, o1, closed), b = offsetPolyline(pts, o2, closed);
  return [...a, ...b.reverse()];
}

/** Fortegn for forsiden: +1 = normalen (−dy, dx), som i skissen (y nedover) ligger til høyre for tegneretningen; −1 når snudd. */
export const frontSign = (item) => (item.flip ? -1 : 1);

/** Delene av trekassen som polygoner i banekoordinater, med høyder. */
export function trackParts(item) {
  const { d, h } = dims(item);
  const s = frontSign(item), pts = item.points;
  const trench = Math.max(0, item.trench || 0);
  const parts = [{ kind: 'front', poly: band(pts, s * d / 2, -s * d / 2), h }];
  if (trench > 0.05) {
    const t0 = -d / 2, t1 = t0 - trench, b1 = t1 - BACK_T;
    parts.push({ kind: 'trench', poly: band(pts, s * t0, s * t1), h: 0.04 });
    parts.push({ kind: 'back', poly: band(pts, s * t1, s * b1), h: item.backH ?? BACK_H });
  }
  return parts;
}

/** Ytterkant (alle deler) – brukes til fotavtrykk og visning. */
export function trackOutline(item) {
  const { d } = dims(item);
  const s = frontSign(item), trench = Math.max(0, item.trench || 0);
  const back = trench > 0.05 ? -d / 2 - trench - BACK_T : -d / 2;
  return band(item.points, s * d / 2, s * back);
}

/**
 * Vollen bak trekassen (valgfritt): bygges langs samme linje som kassen, så hjørnene får samme form (ingen glipe).
 * bermMode 'wall' = vollen bygger mot bakveggen og starter i bakveggens høyde; 'ground' = går helt ned til bakken.
 * Først et flatt parti (bermShelf), så skråning 1:1 opp til bermH, en topp (bermTop) og skråning ned bak.
 * profile = [[off, y], …] der off er avstand fra senterlinjen (negativ = bakover, før flip).
 */
export function trackBerm(item) {
  const mode = item.bermMode;
  if (mode !== 'wall' && mode !== 'ground') return null;
  const { d, h } = dims(item), trench = Math.max(0, item.trench || 0), hasBack = trench > 0.05;
  const o0 = hasBack ? -d / 2 - trench - BACK_T : -d / 2;
  const base = mode === 'wall' ? (hasBack ? item.backH ?? BACK_H : h) : 0;
  const shelf = Math.max(0, item.bermShelf ?? 2), top = Math.max(0, item.bermTop ?? 1.6);
  const H = Math.max(base + 0.2, item.bermH ?? 4);
  const a = o0 - shelf, b = a - (H - base), c = b - top, e = c - H;
  return { mode, base, H, o0, shelfEnd: a, back: e, profile: [[o0, 0], [o0, base], [a, base], [b, H], [c, H], [e, 0]] };
}

/** Høyden på vollens overflate (flatt parti eller skråning) i punktet p, eller null hvis p ikke ligger på vollen. */
export function bermHeightAt(item, p) {
  const B = trackBerm(item);
  if (!B || !item.points || item.points.length < 2) return null;
  const pts = item.points, sg = frontSign(item), n = pts.length;
  let best = null;
  for (let i = 1; i < n; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    if (L2 < 1e-12) continue;
    const t0 = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, t = Math.max(0, Math.min(1, t0));
    const qx = a.x + dx * t, qy = a.y + dy * t, dist = Math.hypot(p.x - qx, p.y - qy);
    const atEnd = (i === 1 && t0 < -1e-9) || (i === n - 1 && t0 > 1 + 1e-9);
    if (!best || dist < best.dist) best = { dist, atEnd, off: ((p.x - qx) * -dy + (p.y - qy) * dx) / Math.sqrt(L2) * sg };
  }
  if (!best || best.atEnd || best.off >= 0) return null; // forbi endene av kassen eller foran den
  const off = -best.dist; // i hjørnene: avstand fra knekkpunktet
  const surf = B.profile.slice(1);
  if (off > B.o0 + 1e-6 || off < B.back) return null;
  for (let i = 1; i < surf.length; i++) {
    const [x0, y0] = surf[i - 1], [x1, y1] = surf[i];
    if (off <= x0 + 1e-9 && off >= x1 - 1e-9) return x0 === x1 ? Math.max(y0, y1) : y0 + (y1 - y0) * (x0 - off) / (x0 - x1);
  }
  return null;
}

/** Ytterkant inkludert grøft, bakvegg og voll (til «vis alt»). */
export function trackExtent(item) {
  const { d } = dims(item), B = trackBerm(item), s = frontSign(item), trench = Math.max(0, item.trench || 0);
  const back = B ? B.back : trench > 0.05 ? -d / 2 - trench - BACK_T : -d / 2;
  return band(item.points, s * d / 2, s * back);
}

/**
 * Kjegler/staker langs et sperrebånd: i hvert knekkpunkt og jevnt fordelt på lange strekk.
 * Der det allerede står en frittstående kjegle (cones), settes ingen ny. Brukes likt i 2D og 3D.
 */
export function tapePosts(item, cones = []) {
  const kind = item.posts || 'cone';
  if (kind === 'none' || !item.points || item.points.length < 2) return [];
  const pts = item.points, segs = [];
  for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]);
  if (item.closed && pts.length > 2) segs.push([pts[pts.length - 1], pts[0]]);
  const spots = [];
  const near = (p) => cones.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.3) || spots.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.3);
  const maxGap = kind === 'pole' ? 2.5 : 6;
  for (const [p, q] of segs) {
    const L = Math.hypot(q.x - p.x, q.y - p.y), n = Math.max(1, Math.ceil(L / maxGap));
    for (let i = 0; i <= n && spots.length < 300; i++) {
      const t = i / n, s = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t };
      if (!near(s)) spots.push(s);
    }
  }
  return spots;
}

/** Stolper i alpingjerdevegg: i hvert knekkpunkt og høyst 2,5 m mellom. */
export function fencePosts(item, maxGap = 2.5) {
  if (!item.points || item.points.length < 2) return [];
  const pts = item.points, segs = [];
  for (let i = 1; i < pts.length; i++) segs.push([pts[i - 1], pts[i]]);
  if (item.closed && pts.length > 2) segs.push([pts[pts.length - 1], pts[0]]);
  const spots = [];
  for (const [p, q] of segs) {
    const L = Math.hypot(q.x - p.x, q.y - p.y), n = Math.max(1, Math.ceil(L / maxGap));
    for (let i = 0; i <= n && spots.length < 400; i++) {
      const s = { x: p.x + (q.x - p.x) * i / n, y: p.y + (q.y - p.y) * i / n };
      if (!spots.some((r) => Math.hypot(r.x - s.x, r.y - s.y) < 0.05)) spots.push(s);
    }
  }
  return spots;
}

/** Forsidens normal for segmentet nærmest p (brukes for å vende mål samme vei som kassen). */
export function trackNormalAt(item, p) {
  const s = frontSign(item);
  let best = null, bd = Infinity;
  for (let i = 1; i < item.points.length; i++) {
    const a = item.points[i - 1], b = item.points[i];
    const d = distToSegment(p, a, b), L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > 1e-9 && d < bd) { bd = d; best = { nx: -(b.y - a.y) / L * s, ny: (b.x - a.x) / L * s }; }
  }
  return best;
}

/** Lengden av kassens senterlinje (m). */
export function trackLength(item) {
  let L = 0;
  for (let i = 1; i < (item.points || []).length; i++) L += Math.hypot(item.points[i].x - item.points[i - 1].x, item.points[i].y - item.points[i - 1].y);
  return L;
}

/** Punkt s meter langs senterlinjen, med forsidens normal og retning. */
export function trackPointAt(item, s) {
  const pts = item.points, sg = frontSign(item);
  let acc = 0, last = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-9) continue;
    last = { a, b, L, acc };
    if (s <= acc + L + 1e-9) break;
    acc += L;
  }
  if (!last) return null;
  const { a, b, L } = last, t = Math.max(0, Math.min(1, (s - last.acc) / L));
  return { wx: a.x + (b.x - a.x) * t, wy: a.y + (b.y - a.y) * t, nx: -(b.y - a.y) / L * sg, ny: (b.x - a.x) / L * sg, ang: Math.atan2(b.y - a.y, b.x - a.x) };
}

/** Nærmeste punkt på senterlinjen: s langs linjen, avstand og fortegnet avstand (positiv = mot forsiden). */
export function trackProject(item, p) {
  const pts = item.points || [], sg = frontSign(item);
  let best = null, acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy, L = Math.sqrt(L2);
    if (L2 < 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
    const qx = a.x + dx * t, qy = a.y + dy * t, dist = Math.hypot(p.x - qx, p.y - qy);
    if (!best || dist < best.dist) best = { s: acc + t * L, dist, off: ((p.x - qx) * -dy + (p.y - qy) * dx) / L * sg };
    acc += L;
  }
  return best;
}

/**
 * Holderlisten [{ s, n }]: egne plasseringer (item.holders) eller jevnt fordelt etter avstand/første nummer.
 * s = meter langs kassen fra første punkt.
 */
export function holderList(item) {
  if (!item.points || item.points.length < 2) return [];
  if (Array.isArray(item.holders) && item.holders.length) return item.holders.map((q) => (q.lock ? { s: q.s, n: q.n, lock: true } : { s: q.s, n: q.n }));
  const c = CATALOG[item.type];
  const spacing = item.numSpacing ?? c.numSpacing ?? 0;
  if (!(spacing > 0.2)) return [];
  const start = Math.round(item.numStart ?? c.numStart ?? 1);
  const first = item.numOffset ?? spacing / 2, L = trackLength(item), out = [];
  for (let k = 0; first + k * spacing <= L + 1e-9 && k < 400; k++) out.push({ s: Math.round((first + k * spacing) * 1000) / 1000, n: start + k });
  return out;
}

/** Nummerrekkefølge: etter nummer, og langs kassen ved like numre. Endrer listen. */
export const sortHolders = (hs) => hs.sort((a, b) => a.n - b.n || a.s - b.s);

/**
 * Låste numre står fast; ulåste numre mellom to låste (i nummerrekkefølge) fordeles jevnt mellom dem.
 * Numre før første og etter siste låste flyttes ikke. Listen sorteres etter nummer. Endrer og returnerer listen.
 */
export function spreadHolders(hs) {
  sortHolders(hs);
  let prev = -1;
  hs.forEach((q, i) => {
    if (!q.lock) return;
    if (prev >= 0 && i - prev > 1) {
      const a = hs[prev].s, b = q.s, k = i - prev;
      for (let j = prev + 1; j < i; j++) hs[j].s = Math.round((a + (b - a) * (j - prev) / k) * 1000) / 1000;
    }
    prev = i;
  });
  return hs;
}

/** Lås nummer x og y og fordel numrene mellom dem jevnt. Returnerer false hvis et av numrene ikke finnes. */
export function spreadBetween(hs, x, y) {
  sortHolders(hs);
  const i = hs.findIndex((q) => q.n === x), j = hs.findIndex((q) => q.n === y);
  if (i < 0 || j < 0 || i === j) return false;
  const [a, b] = i < j ? [i, j] : [j, i];
  hs[a].lock = hs[b].lock = true;
  // Bare dette intervallet: låser innimellom oppheves, så hele strekket blir jevnt.
  for (let k = a + 1; k < b; k++) delete hs[k].lock;
  spreadHolders(hs);
  return true;
}

/**
 * Blinkholderne: nummererte posisjoner langs kassen.
 * x, y = der målet står (staken rett bak forveggen). wx, wy = midt i forveggen (nummer og holder).
 */
export function holderPositions(item) {
  const back = dims(item).d / 2 + MOUNT_GAP, out = [];
  holderList(item).forEach((h, i) => {
    const q = trackPointAt(item, h.s);
    if (q) out.push({ ...q, x: q.wx - q.nx * back, y: q.wy - q.ny * back, n: h.n, s: h.s, i, lock: !!h.lock });
  });
  return out;
}

/**
 * Pappfigur sluppet på kassen eller i grøfta bak: punktet rett bak forveggen der staken står i holderen.
 * null hvis p ikke er over kassen.
 */
export function mountPoint(item, p) {
  const { d } = dims(item), pr = trackProject(item, p);
  if (!pr) return null;
  const reach = d / 2 + MOUNT_GAP + Math.max(0.12, item.trench || 0);
  if (pr.off > d / 2 + 0.05 || pr.off < -reach || pr.dist > reach) return null;
  const q = trackPointAt(item, pr.s), back = d / 2 + MOUNT_GAP;
  return { x: q.wx - q.nx * back, y: q.wy - q.ny * back, nx: q.nx, ny: q.ny, s: pr.s };
}

/**
 * Hvor står p i forhold til kassen? 'top' = oppå forveggen, 'behind' = rett bak den (i holderne), ellers null.
 * Pappfigurer står i holderne bak kassen; annet (stål o.l.) kan stå oppå.
 */
export function trackZone(item, p) {
  const { d } = dims(item);
  const s = frontSign(item), pts = item.points || [];
  let best = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    if (L2 < 1e-12) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
    const qx = a.x + dx * t, qy = a.y + dy * t, L = Math.sqrt(L2);
    const dist = Math.hypot(p.x - qx, p.y - qy), off = ((p.x - qx) * -dy + (p.y - qy) * dx) / L * s;
    if (!best || dist < best.dist) best = { dist, off };
  }
  if (!best) return null;
  if (best.dist <= d / 2 + 1e-6) return 'top';
  if (best.off < 0 && best.dist <= d / 2 + MOUNT_GAP + Math.max(0.12, item.trench || 0)) return 'behind';
  return null;
}
