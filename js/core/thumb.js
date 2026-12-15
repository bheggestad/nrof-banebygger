// Miniskisse av en stage til biblioteket. Lagres som tall (desimeter) i stagens sammendrag og tegnes
// som SVG av appen selv – det lagres aldri SVG-kode, så innholdet fra databasen kan ikke bli kode på siden.
import { CATALOG } from './catalog.js';
import { worldFootprint } from './stage.js';

// Fargene per type figur: [fyll, strek]. Indeksen lagres i miniskissen.
const KINDS = [
  ['#f3f5ef', '#b7c3bd'], // 0 baneområdet
  ['#a9a59b', '#8d8a82'], // 1 voll
  ['#5b7d52', '#3f6b3a'], // 2 trekasse
  ['#9c8461', '#6b5537'], // 3 vegg, barrikade og andre hindringer
  ['#d9b98a', '#8a6a3c'], // 4 pappmål
  ['#7a858e', '#3e474e'], // 5 stålmål
  ['#ffffff', '#b3261e'], // 6 No Shoot
  ['none', '#248b65'], // 7 AO
  ['none', '#c52d34'], // 8 sperrebånd, begrensninger, skytelinje
  ['#c3cbc4', '#8a978d'], // 9 annet
  ['#9fd8bf', '#187d61'], // 10 startposisjon
];
const MAX_NUMS = 3500; // holder sammendraget lite (ca. 15 kB)

function kindOf(o) {
  const c = CATALOG[o.type];
  if (!c) return 9;
  if (o.points) {
    if (o.type === 'berm') return 1;
    if (c.supports) return 2;
    if (o.type === 'ao') return 7;
    if (['tape', 'boundary', 'shootLine'].includes(o.type) || c.fence) return 8;
    if (c.solid) return 3;
    return 9;
  }
  if (c.noShoot) return 6;
  if (c.scoring) return c.steel || c.scoring === 'self' ? 5 : 4;
  if (o.type === 'start') return 10;
  if (c.panel || c.solid) return 3;
  return 9;
}

/** Lager miniskissen av stagen (null hvis det ikke går). */
export function stageThumb(s) {
  try {
    const dm = (v) => Math.round(v * 10);
    const shapes = [];
    let nums = 0;
    const W = s.site.width, D = s.site.depth;
    let x0 = 0, y0 = 0, x1 = W, y1 = D;
    // Store ting først (voll, kasse, linjer), så hindringer, så mål – blir det for mye, er det små ting som faller bort.
    const order = (o) => (o.type === 'berm' ? 0 : o.points ? 1 : CATALOG[o.type]?.scoring || CATALOG[o.type]?.noShoot ? 3 : 2);
    for (const o of s.items.slice().sort((a, b) => order(a) - order(b))) {
      if (o.type === 'text' || !CATALOG[o.type]) continue;
      const k = kindOf(o);
      let pts, flag, w = 0;
      if (o.points) {
        pts = o.points;
        const c = CATALOG[o.type];
        flag = o.closed ? 2 : 1;
        if (k === 1) w = dm(o.d ?? c.d ?? 4);
        else if (k === 2 || k === 3) w = Math.max(1, dm(o.d ?? c.d ?? 0.3));
      } else {
        pts = worldFootprint(s, o);
        flag = 0;
      }
      const flat = [];
      let px = null, py = null;
      for (const p of pts) {
        const x = dm(p.x), y = dm(p.y);
        if (x === px && y === py) continue;
        flat.push(x, y); px = x; py = y;
        x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
      }
      if (flat.length < 4) continue;
      if (nums + flat.length > MAX_NUMS) break;
      nums += flat.length;
      shapes.push([k, flag, w, ...flat]);
    }
    const pad = 1;
    return { v: 1, b: [dm(x0 - pad), dm(y0 - pad), dm(x1 - x0 + 2 * pad), dm(y1 - y0 + 2 * pad)], s: [dm(W), dm(D)], p: shapes };
  } catch { return null; }
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6;

/** Tegner miniskissen som SVG. Alt kontrolleres som tall først. */
export function thumbSvg(t) {
  if (!t || t.v !== 1 || !Array.isArray(t.b) || t.b.length !== 4 || !t.b.every(isNum) || !(t.b[2] > 0) || !(t.b[3] > 0)) return '';
  const [bx, by, bw, bh] = t.b, hair = Math.max(bw, bh) / 160;
  let out = '';
  if (Array.isArray(t.s) && t.s.length === 2 && t.s.every(isNum)) out += `<rect x="0" y="0" width="${t.s[0]}" height="${t.s[1]}" fill="${KINDS[0][0]}" stroke="${KINDS[0][1]}" stroke-width="${hair}" stroke-dasharray="${hair * 3} ${hair * 2}"/>`;
  for (const sh of Array.isArray(t.p) ? t.p.slice(0, 500) : []) {
    if (!Array.isArray(sh) || sh.length < 7 || !sh.every(isNum)) continue;
    const [k, flag, w, ...xy] = sh;
    const col = KINDS[k] || KINDS[9];
    const pts = [];
    for (let i = 0; i + 1 < xy.length; i += 2) pts.push(xy[i] + ',' + xy[i + 1]);
    const p = pts.join(' ');
    if (flag === 0) out += `<polygon points="${p}" fill="${col[0]}" stroke="${col[1]}" stroke-width="${hair}"/>`;
    else {
      const tag = flag === 2 ? 'polygon' : 'polyline';
      const sw = w > 0 ? Math.max(w, hair * 2) : hair * 2;
      const dash = k === 7 ? ` stroke-dasharray="${hair * 4} ${hair * 3}"` : '';
      if (k === 1 || k === 2 || k === 3) out += `<${tag} points="${p}" fill="none" stroke="${col[0]}" stroke-width="${sw}" stroke-linejoin="round"/>`;
      out += `<${tag} points="${p}" fill="none" stroke="${col[1]}" stroke-width="${k === 1 || k === 2 || k === 3 ? hair : sw}"${dash} stroke-linejoin="round"/>`;
    }
  }
  return `<svg viewBox="${bx} ${by} ${bw} ${bh}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${out}</svg>`;
}
