// Trekasse / blinkholder: geometri delt av 2D og 3D. Linjen er senterlinjen i trekassens forvegg.
// Forsiden (med numre) vender mot høyre for tegneretningen sett i skissen, eller motsatt med «flip».
// Bak forveggen kan det ligge en grøft (betonggulv) og en bakvegg, som på Ulven.
import { CATALOG, dims } from './catalog.js';
import { distToSegment } from './geometry.js';

export const BACK_T = 0.2; // bakveggens tykkelse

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
    parts.push({ kind: 'back', poly: band(pts, s * t1, s * b1), h: item.backH ?? h + 0.6 });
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

/** Blinkholderne: nummererte posisjoner langs forveggen. */
export function holderPositions(item) {
  const c = CATALOG[item.type];
  const spacing = item.numSpacing ?? c.numSpacing ?? 0;
  if (!(spacing > 0.2) || !item.points || item.points.length < 2) return [];
  const start = Math.round(item.numStart ?? c.numStart ?? 1);
  const first = item.numOffset ?? spacing / 2;
  const s = frontSign(item);
  const out = [];
  let acc = 0, k = 0;
  for (let i = 1; i < item.points.length && out.length < 400; i++) {
    const a = item.points[i - 1], b = item.points[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-9) continue;
    const nx = -(b.y - a.y) / L * s, ny = (b.x - a.x) / L * s;
    while (first + k * spacing <= acc + L + 1e-9 && out.length < 400) {
      const t = (first + k * spacing - acc) / L;
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, n: start + k, nx, ny, ang: Math.atan2(b.y - a.y, b.x - a.x) });
      k++;
    }
    acc += L;
  }
  return out;
}
