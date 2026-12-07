// Militære figurskiver (papp) i meter: silhuett, ringer og tall. Origo midt på underkant, y opp.
// Brukes av 3D-teksturen, 2D-ikonene og fotavtrykket, slik at alle tegner samme figur.
// Målene er anslått fra bilder av skivene som brukes på Ulven og kan justeres her.

const arc = (cx, cy, r, a0, a1, n = 4) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180;
  return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
});

/** Papptykkelse og hvor platen sitter i forhold til staken (lekterammen er mellom stake og plate). */
export const BOARD_T = 0.004;
export const BOARD_Z = 0.047;
/** NS-overlegg stiftes rett på forsiden av målet. */
export const OVERLAY_Y = BOARD_Z + BOARD_T + 0.004;

/**
 * w/h: skivens bredde og høyde (m). outline: silhuett. center: ringsentrum (høyde over underkant).
 * rings: [halvbredde, halvhøyde] for ring 10, 9, 8 … (innerst først). Ringene klippes av silhuetten.
 * head/vz: hodeboks og vertikal sone (11.1: A-sonen går opp til og med hodeboksen).
 */
export const FIGURES = {
  full: {
    name: 'Helfigur', w: 0.5, h: 1.45, center: 1.0,
    outline: [[-0.17, 0], [-0.25, 0.66], ...arc(-0.19, 1.25, 0.06, 180, 90), [-0.08, 1.31], [-0.08, 1.45], [0.08, 1.45], [0.08, 1.31], ...arc(0.19, 1.25, 0.06, 90, 0), [0.25, 0.66], [0.17, 0]],
    rings: [[0.045, 0.075], [0.095, 0.145], [0.145, 0.215], [0.195, 0.285], [0.245, 0.36], [0.295, 0.435], [0.345, 0.51], [0.395, 0.585], [0.445, 0.66]],
    head: [-0.055, 1.33, 0.055, 1.43], vz: 0.045,
  },
  half: {
    name: '½-figur', w: 0.5, h: 0.75, center: 0.36,
    outline: [[-0.25, 0], ...arc(-0.19, 0.55, 0.06, 180, 90), [-0.08, 0.61], [-0.08, 0.75], [0.08, 0.75], [0.08, 0.61], ...arc(0.19, 0.55, 0.06, 90, 0), [0.25, 0]],
    rings: [[0.04, 0.06], [0.085, 0.11], [0.13, 0.16], [0.175, 0.21], [0.22, 0.265], [0.265, 0.32], [0.31, 0.38]],
  },
  third: {
    name: '⅓-figur', w: 0.45, h: 0.55, center: 0.24,
    outline: [[-0.225, 0], [-0.225, 0.33], [-0.075, 0.41], [-0.075, 0.55], [0.075, 0.55], [0.075, 0.41], [0.225, 0.33], [0.225, 0]],
    rings: [[0.035, 0.05], [0.075, 0.095], [0.115, 0.14], [0.155, 0.185], [0.195, 0.235]],
  },
  quarter: {
    name: '¼-figur', w: 0.35, h: 0.4, center: 0.17,
    outline: [[-0.175, 0], [-0.175, 0.2], [-0.07, 0.27], [-0.07, 0.4], [0.07, 0.4], [0.07, 0.27], [0.175, 0.2], [0.175, 0]],
    rings: [[0.03, 0.04], [0.06, 0.075], [0.09, 0.11], [0.12, 0.145]],
  },
};

/** Farger på papp og streker. «brown» er standard (som på bildet), «green» kan velges. */
export const FIG_COLORS = {
  brown: { fill: '#c7a47a', line: '#7e8995', back: '#b8936a', text: '#6f7a86' },
  green: { fill: '#6d8352', line: '#2f3d26', back: '#5f7447', text: '#26321f' },
  ns: { fill: '#f6f6f2', line: '#9aa1a8', back: '#ecebe5', text: '#9aa1a8' },
};

/** Stadion (avrundet rektangel med halvsirkel-ender) som punktliste. */
export function stadium(cx, cy, a, b, n = 10) {
  const r = Math.min(a, b), pts = [];
  if (b >= a) {
    const top = cy + b - r, bot = cy - b + r;
    pts.push(...arc(cx, top, r, 0, 180, n), ...arc(cx, bot, r, 180, 360, n));
  } else {
    const right = cx + a - r, left = cx - a + r;
    pts.push(...arc(right, cy, r, -90, 90, n), ...arc(left, cy, r, 90, 270, n));
  }
  return pts;
}

/** Plassering av tall: [tekst, x, y] i meter, midt i hvert ringbånd langs den loddrette midtlinjen. */
export function ringLabels(kind) {
  const f = FIGURES[kind];
  if (!f) return [];
  const R = f.rings, top = f.head ? f.head[1] : f.h;
  const out = [['10', 0, f.center]];
  for (let i = 1; i < R.length; i++) {
    const n = String(10 - i), mid = (R[i - 1][1] + R[i][1]) / 2;
    if (f.center - mid > 0.03) out.push([n, 0, f.center - mid]);
    if (f.center + mid < top - 0.03) out.push([n, 0, f.center + mid]);
  }
  const last = R[R.length - 1], n = 10 - R.length;
  if (n >= 1 && f.center - last[1] > 0.06) out.push([String(n), 0, (f.center - last[1]) / 2]);
  return out;
}

/** SVG for silhuetten i ikonboksen (-50..50). rings: hvilke ringer (indekser) som tegnes. */
export function figureIconSvg(kind, { fill, line, rings = [1, 3], ns = false, cross = false } = {}) {
  const f = FIGURES[kind];
  const s = Math.min(84 / f.h, 84 / f.w);
  const P = (x, y) => `${(x * s).toFixed(1)} ${(42 - y * s).toFixed(1)}`;
  const d = 'M' + f.outline.map(([x, y]) => P(x, y)).join('L') + 'Z';
  let svg = `<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="3" stroke-linejoin="round"/>`;
  if (!ns) for (const i of rings) {
    const r = f.rings[Math.min(i, f.rings.length - 1)];
    const pts = stadium(0, f.center, r[0], r[1], 6).map(([x, y]) => [Math.max(-f.w / 2, Math.min(f.w / 2, x)), y]);
    svg += `<path d="M${pts.map(([x, y]) => P(x, y)).join('L')}Z" fill="none" stroke="${line}" stroke-width="1.8"/>`;
  }
  if (cross) {
    const y0 = f.h * 0.1, y1 = f.h * 0.88, x = f.w * 0.36;
    svg += `<path d="M${P(-x, y1)}L${P(x, y0)}M${P(x, y1)}L${P(-x, y0)}" stroke="#d22b2e" stroke-width="7" stroke-linecap="round"/>`;
  } else if (ns) svg += `<text x="0" y="${(42 - f.center * s + 7).toFixed(1)}" font-size="20" font-weight="800" text-anchor="middle" fill="#8a929a">NS</text>`;
  return svg;
}
