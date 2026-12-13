// Felles profiler (sett forfra) i normaliserte koordinater: u = -0.5..0.5 over bredden, v = 0..1 over høyden.
import { dims } from './catalog.js';

/** Enkel parser for SVG-stier med M/L/H/V/l/h/v/Z (bare rette linjer). */
export function pathPoints(d) {
  const tokens = d.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+)/g) || [];
  const out = [];
  let x = 0, y = 0, i = 0;
  while (i < tokens.length) {
    const c = tokens[i++];
    if (c === 'Z' || c === 'z') break;
    if (c === 'M' || c === 'L') { x = +tokens[i++]; y = +tokens[i++]; }
    else if (c === 'l') { x += +tokens[i++]; y += +tokens[i++]; }
    else if (c === 'H') x = +tokens[i++];
    else if (c === 'h') x += +tokens[i++];
    else if (c === 'V') y = +tokens[i++];
    else if (c === 'v') y += +tokens[i++];
    else throw new Error('Ukjent stisegment ' + c);
    out.push([x, y]);
  }
  return out;
}

// Barrikade (samme profil som i den gamle banebyggeren). SVG-koordinater x: -38..40, y: -43..40 (ned = +).
const BARR_OUTLINE = 'M-38 40V-43H-25V-30H-12V-17H1V-4H14V9H27V20H40V40H21L13 32L5 40H-5V32H-12V40H-19V27H-30V40Z';
export const BARR_OPENINGS = [
  { id: 'a', name: '1 · Øvre skrååpning', d: 'M-29 -30l7 7l-2.5 2.5l-7 -7Z', hole: true },
  { id: 'b', name: '2 · Øvre firkant', d: 'M-21 -16h9v9h-9Z', hole: true },
  { id: 'c', name: '3 · Nedre firkant', d: 'M-31 -2h9v9h-9Z', hole: true },
  { id: 'd', name: '4 · Midtre skrååpning', d: 'M-14 9l9 -9l2.5 2.5l-9 9Z', hole: true },
  { id: 'e', name: '5 · Venstre vannrette', d: 'M-29 15h17v3h-17Z', hole: true },
  { id: 'f', name: '6 · Høyre vannrette', d: 'M-3 25h18v3H-3Z', hole: true },
  { id: 'g', name: '7 · Nedre venstre', d: 'M-30 40V27h11v13' },
  { id: 'h', name: '8 · Nedre midtre', d: 'M-12 40V32h7v8' },
  { id: 'i', name: '9 · Nedre høyre', d: 'M5 40l8 -8l8 8' },
  { id: 'top', name: 'Over · Trappekant', d: 'M-38 -43H-25V-30H-12V-17H1V-4H14V9H27V20H40' },
];
export const BARR_SVG = { outline: BARR_OUTLINE, viewBox: '-44 -48 90 94' };

/** Barrikadesymbol (ikonboks -50..50) der markerte åpninger er tegnet med rød strek. */
export function barricadeIcon(openings = []) {
  const on = new Set(openings || []);
  return `<path d="${BARR_OUTLINE}" fill="#426347" stroke="#233d2a" stroke-width="2"/>` + BARR_OPENINGS.map((op) => (op.hole || on.has(op.id))
    ? `<path d="${op.d}" fill="${op.hole ? '#fafbf8' : 'none'}" stroke="${on.has(op.id) ? '#e3262e' : 'none'}" stroke-width="${on.has(op.id) ? 4 : 0}" stroke-linejoin="round"/>` : '').join('');
}

const barrNorm = ([x, y]) => [(x - 1) / 78, (40 - y) / 83];
export const barricadeProfile = {
  outline: pathPoints(BARR_OUTLINE).map(barrNorm),
  holes: BARR_OPENINGS.filter((o) => o.hole).map((o) => pathPoints(o.d).map(barrNorm)),
  marks: Object.fromEntries(BARR_OPENINGS.map((o) => [o.id, { closed: !!o.hole, pts: pathPoints(o.d).map(barrNorm) }])),
};

// Figursilhuetter (helfigur / halvfigur), normalisert.
const FIG_FULL = pathPoints('M-7 -39H7V-28H22V40H-22V-28H-7Z');
const FIG_HALF = pathPoints('M-7 -24H7V-14H21V20H-21V-14H-7Z');
const norm = (pts, top, bottom, span) => pts.map(([x, y]) => [x / span, (bottom - y) / (bottom - top)]);
export const figureProfile = {
  full: norm(FIG_FULL, -39, 40, 44),
  half: norm(FIG_HALF, -24, 20, 42),
};
export const popperProfile = [[-.23, 0], [.23, 0], [.14, .55], [.43, .64], [.5, .78], [.37, .93], [.14, 1], [-.14, 1], [-.37, .93], [-.5, .78], [-.43, .64], [-.14, .55]];
export const discProfile = Array.from({ length: 28 }, (_, i) => [Math.cos(i * Math.PI / 14) / 2, .5 + Math.sin(i * Math.PI / 14) / 2]);

/**
 * Åpninger i et veggpanel, i meter. x0/x1 langs bredden (senter = 0), z0/z1 fra bakken.
 * Brukes både til 2D-markering og 3D-hull.
 */
export function panelOpenings(item) {
  const { w, h } = dims(item);
  const kind = item.opening || 'none';
  const out = [];
  const win = () => {
    const ow = Math.min(item.openW ?? 0.5, w * 0.8), oh = Math.min(item.openH ?? 0.5, h * 0.8);
    const cx = clampN(item.openX ?? 0, -w / 2 + ow / 2 + 0.05, w / 2 - ow / 2 - 0.05);
    const z0 = clampN(item.openZ ?? 1.0, 0.05, h - oh - 0.05);
    return { x0: cx - ow / 2, x1: cx + ow / 2, z0, z1: z0 + oh, kind: 'window' };
  };
  const door = (cx) => {
    const ow = Math.min(item.doorW ?? 0.8, w * 0.8), oh = Math.min(item.doorH ?? 2.0, h - 0.05);
    const c = clampN(cx, -w / 2 + ow / 2 + 0.05, w / 2 - ow / 2 - 0.05);
    return { x0: c - ow / 2, x1: c + ow / 2, z0: 0, z1: oh, kind: 'door' };
  };
  if (kind === 'window') out.push(win());
  if (kind === 'door') out.push(door(item.openX ?? 0));
  if (kind === 'both' && w >= 1.2) {
    const d = door(w / 2 - 0.5);
    const ww = Math.min(item.openW ?? 0.45, d.x0 + w / 2 - 0.15);
    const z0 = clampN(item.openZ ?? 1.0, 0.05, h - (item.openH ?? 0.5) - 0.05);
    out.push({ x0: -w / 2 + 0.1, x1: -w / 2 + 0.1 + ww, z0, z1: z0 + Math.min(item.openH ?? 0.5, h * .8), kind: 'window' }, d);
  } else if (kind === 'both') out.push(door(0));
  return out.filter((o) => o.x1 > o.x0 && o.z1 > o.z0);
}

function clampN(n, lo, hi) { return lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, n)); }
