// Felles geometri i meter. Banekoordinater: x mot høyre, y fra bakre voll mot skytteren, z opp.
// Rotasjon i grader, med klokken sett ovenfra (samme som SVG). rot = 0 betyr at objektets front vender mot +y.

export const DEG = Math.PI / 180;

export const v = (x = 0, y = 0) => ({ x, y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const dot = (a, b) => a.x * b.x + a.y * b.y;
export const len = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export const round = (n, step = 0.01) => Number((Math.round(n / step) * step).toFixed(4));

export function rotate(p, deg) {
  const a = deg * DEG, c = Math.cos(a), s = Math.sin(a);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

/** Lokalt punkt (objektets koordinater) → banekoordinater. */
export function toWorld(item, p) {
  const q = rotate({ x: item.mirror ? -p.x : p.x, y: p.y }, item.rot || 0);
  return { x: item.x + q.x, y: item.y + q.y };
}

/** Banekoordinater → lokalt punkt. */
export function toLocal(item, p) {
  const q = rotate({ x: p.x - item.x, y: p.y - item.y }, -(item.rot || 0));
  return { x: item.mirror ? -q.x : q.x, y: q.y };
}

export function normAngle(deg) {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return Math.round(a * 100) / 100;
}

/** Nærmeste punkt på linjestykket ab til p. */
export function closestOnSegment(p, a, b) {
  const ab = sub(b, a), l2 = dot(ab, ab);
  const t = l2 ? clamp(dot(sub(p, a), ab) / l2, 0, 1) : 0;
  return { point: lerp(a, b, t), t };
}

export function distToSegment(p, a, b) {
  return dist(p, closestOnSegment(p, a, b).point);
}

export function pointInPolygon(p, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Korteste avstand fra punkt til polygon (0 hvis innenfor). */
export function distToPolygon(p, pts, closed = true) {
  if (closed && pts.length >= 3 && pointInPolygon(p, pts)) return 0;
  return distToPolyline(p, pts, closed);
}

export function distToPolyline(p, pts, closed = false) {
  let best = Infinity;
  const n = pts.length;
  for (let i = 0; i < n - (closed ? 0 : 1); i++) best = Math.min(best, distToSegment(p, pts[i], pts[(i + 1) % n]));
  if (n === 1) best = dist(p, pts[0]);
  return best;
}

export function polylineLength(pts, closed = false) {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) s += dist(pts[pts.length - 1], pts[0]);
  return s;
}

/** Punktet som ligger s meter langs polylinjen fra første punkt. */
export function pointAlong(pts, s) {
  for (let i = 1; i < pts.length; i++) {
    const L = dist(pts[i - 1], pts[i]);
    if (s <= L || i === pts.length - 1) return lerp(pts[i - 1], pts[i], L ? clamp(s / L, 0, 1) : 0);
    s -= L;
  }
  return { ...pts[0] };
}

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  return Math.abs(a / 2);
}

export function bounds(points) {
  if (!points.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function segmentsIntersect(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y));
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return o1 !== o2 && o3 !== o4;
}

/** Begrens ny retning til nærmeste 45° fra et startpunkt (Shift ved tegning). */
export function constrain45(from, to) {
  const d = sub(to, from), l = len(d);
  if (!l) return to;
  const a = Math.round(Math.atan2(d.y, d.x) / (Math.PI / 4)) * (Math.PI / 4);
  return { x: from.x + Math.cos(a) * l, y: from.y + Math.sin(a) * l };
}

/** Avrundede hjørner/bue tilnærmet med punkter, brukt for banemaler. */
export function arcPoints(cx, cy, r, a0, a1, steps = 8) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const a = (a0 + (a1 - a0) * (i / steps)) * DEG;
    out.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return out;
}

export const uid = (p = 'o') => p + '_' + (crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10));
