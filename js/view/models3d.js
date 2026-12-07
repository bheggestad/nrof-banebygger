// 3D-modeller bygget fra katalogmålene. Lokalt: x = bredde, z = dybde (front mot +z), y = opp.
// Alle modeller holder seg innenfor fotavtrykket w × d (sentrert i origo), slik at 3D stemmer med 2D.
import * as THREE from 'three';
import { CATALOG, dims, figureBoard } from '../core/catalog.js';
import { FIGURES, FIG_COLORS, BOARD_T, BOARD_Z, stadium, ringLabels } from '../core/figures.js';
import { barricadeProfile, popperProfile, panelOpenings } from '../core/shapes.js';
import { segmentsOf } from '../core/stage.js';
import { trackParts, holderPositions, tapePosts } from '../core/track.js';

const DEG = Math.PI / 180;

// ---------- Materialer og teksturer ----------
const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts, (k, v) => (v && v.isTexture ? v.uuid : v));
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts }));
  return matCache.get(key);
}

const C = {
  wood: '#d9bf8f', woodDark: '#a5834f', ply: '#cdb183', barr: '#426347', steel: '#e8b21c', iron: '#3b4249', red: '#d22b30',
  blue: '#2552a1', rubber: '#1f2326', sand: '#c6af7b', olive: '#56603f', purple: '#66529a', orange: '#e36a27',
  paint: '#59634a', track: '#3f6b3a', concrete: '#b3b0a8', earth: '#76726a', plastic: '#2f3236',
};

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const texCache = new Map();
function cachedTex(key, make) { if (!texCache.has(key)) texCache.set(key, make()); return texCache.get(key); }
function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function speckle(x, W, H, n, seed, dark = .12, light = .1) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    x.fillStyle = r() < .5 ? `rgba(0,0,0,${.03 + r() * dark})` : `rgba(255,255,255,${.03 + r() * light})`;
    const s = .6 + r() * 2.4;
    x.beginPath(); x.arc(r() * W, r() * H, s, 0, Math.PI * 2); x.fill();
  }
}

/** Grus (bakke og voll). Ny instans per bruk, så hver kan ha sin egen repetisjon. */
export function gravelTexture(base, repeat = 1, seed = 11) {
  const t = canvasTex(256, 256, (x, W, H) => { x.fillStyle = base; x.fillRect(0, 0, W, H); speckle(x, W, H, 5200, seed, .16, .12); }, true);
  t.repeat.set(repeat, repeat);
  return t;
}
function plankTexture(base) {
  return cachedTex('plank' + base, () => {
    const t = canvasTex(256, 256, (x, W, H) => {
      x.fillStyle = base; x.fillRect(0, 0, W, H);
      const r = rng(5);
      for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(0,0,0,${r() * .07})`; x.fillRect(r() * W, r() * H, 6 + r() * 34, 1); }
      x.fillStyle = 'rgba(0,0,0,.3)';
      for (let y = 0; y < H; y += 64) x.fillRect(0, y, W, 3);
    }, true);
    t.repeat.set(0.5, 1 / 0.6); // planker på 15 cm
    return t;
  });
}
function plywoodTexture() {
  return cachedTex('ply', () => {
    const t = canvasTex(256, 512, (x, W, H) => {
      x.fillStyle = C.ply; x.fillRect(0, 0, W, H);
      const r = rng(9);
      for (let i = 0; i < 140; i++) {
        x.strokeStyle = `rgba(120,84,40,${.05 + r() * .09})`; x.lineWidth = .6 + r() * 1.6;
        const y0 = r() * H; x.beginPath(); x.moveTo(0, y0);
        for (let px = 0; px <= W; px += 16) x.lineTo(px, y0 + Math.sin(px / (30 + r() * 40) + i) * (2 + r() * 5));
        x.stroke();
      }
      x.strokeStyle = 'rgba(90,64,30,.45)'; x.lineWidth = 2; x.strokeRect(1, 1, W - 2, H - 2); // platekant
    }, true);
    t.repeat.set(1 / 1.22, 1 / 2.44); // standard plate 122 × 244 cm
    return t;
  });
}
function signTexture(text, bg, fg = '#ffffff', border = true) {
  return cachedTex(`sign:${text}:${bg}`, () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    if (border) { x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(9, 9, W - 18, H - 18); }
    x.fillStyle = fg; x.font = '700 84px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const fit = Math.min(84, Math.floor(84 * (W - 26) / Math.max(1, x.measureText(text).width)));
    x.font = `700 ${fit}px Arial, sans-serif`;
    x.fillText(text, W / 2, H / 2 + 5);
  }));
}
/** Oppgaveskilt med drone-piktogram (hvitt på lilla). */
function droneSignTexture() {
  return cachedTex('sign:drone', () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = C.purple; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
    x.lineWidth = 9; x.beginPath(); x.moveTo(30, 34); x.lineTo(98, 94); x.moveTo(98, 34); x.lineTo(30, 94); x.stroke();
    x.lineWidth = 6;
    for (const [cx, cy] of [[30, 34], [98, 34], [30, 94], [98, 94]]) { x.beginPath(); x.arc(cx, cy, 15, 0, Math.PI * 2); x.stroke(); }
    x.beginPath(); x.roundRect(50, 46, 28, 36, 9); x.fill();
  }));
}
function numberTexture(n) {
  return cachedTex('num:' + n, () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = '#ffffff'; x.font = `700 ${String(n).length > 2 ? 64 : 88}px Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(String(n), W / 2, H / 2 + 4);
  }));
}
function stripeTexture(a, b) {
  return cachedTex(`stripe:${a}:${b}`, () => canvasTex(64, 16, (x, W, H) => {
    x.fillStyle = a; x.fillRect(0, 0, W, H);
    x.fillStyle = b;
    for (let i = -1; i < 3; i++) { x.beginPath(); x.moveTo(i * 32, H); x.lineTo(i * 32 + 16, 0); x.lineTo(i * 32 + 32, 0); x.lineTo(i * 32 + 16, H); x.fill(); }
  }, true));
}

// ---------- Byggeklosser ----------
function shade(m) { m.castShadow = true; m.receiveShadow = true; return m; }
function box(w, h, d, color, x = 0, y = 0, z = 0, m) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, .002), Math.max(h, .002), Math.max(d, .002)), m || mat(color));
  mesh.position.set(x, y + h / 2, z);
  return shade(mesh);
}
function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 20, m) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m || mat(color));
  mesh.position.set(x, y + h / 2, z);
  return shade(mesh);
}
/** Bjelke/lekt mellom to punkter med tverrsnitt t × u. */
function beam(a, b, t, u, color, m) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(t, A.distanceTo(B), u), m || mat(color));
  mesh.position.copy(A).add(B).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return shade(mesh);
}
function lathe(profile, color, seg = 32, m) {
  return shade(new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), m || mat(color)));
}
/** Oppreist plate fra normalisert profil (u -0.5..0.5, v 0..1). */
function board(profile, w, h, depth, color, holes = [], m) {
  const shape = new THREE.Shape(profile.map(([u, v]) => new THREE.Vector2(u * w, v * h)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([u, v]) => new THREE.Vector2(u * w, v * h))));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  return shade(new THREE.Mesh(g, m || mat(color)));
}
/** Profil i (z, y)-planet ekstrudert langs x fra x0 til x1 (sideprofiler på bil o.l.). */
function sideExtrude(pts, x0, x1, m, bevel = 0) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const depth = Math.max(.001, x1 - x0 - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10 });
  g.rotateY(-Math.PI / 2); // (z, y, d) → x = -d
  g.translate(x1 - bevel, 0, 0);
  return shade(new THREE.Mesh(g, m));
}
/** Rett strek (tynn boks) mellom to punkter i et vertikalt plan (x, y) ved gitt z. */
function stroke2(a, b, z, color, t = .018) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + t, t, t), mat(color));
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
  m.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return m;
}
const arcPts = (cz, cy, r, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * DEG; return [cz + Math.cos(a) * r, cy + Math.sin(a) * r]; });

// ---------- Papp-figurer og No Shoot ----------
const FRAME_TOP = { full: 1.22, half: 0.52, third: 0.3, quarter: 0.18 };
const shapeCache = new Map();
function figureShape(kind) {
  if (!shapeCache.has(kind)) shapeCache.set(kind, new THREE.Shape(FIGURES[kind].outline.map(([u, v]) => new THREE.Vector2(u, v))));
  return shapeCache.get(kind);
}

/** Trykket forside: papp med grå silhuettkant, ringer, hodeboks og tall (som skivene på bildet). */
function figureTexture(kind, colorKey, cross) {
  return cachedTex(`fig:${kind}:${colorKey}:${cross ? 1 : 0}`, () => {
    const f = FIGURES[kind], col = FIG_COLORS[colorKey], PX = 640;
    const W = Math.ceil(f.w * PX), H = Math.ceil(f.h * PX);
    const t = canvasTex(W, H, (x) => {
      const X = (u) => (u + f.w / 2) * PX, Y = (v) => (f.h - v) * PX;
      const path = (pts) => { x.beginPath(); pts.forEach(([u, v], i) => (i ? x.lineTo(X(u), Y(v)) : x.moveTo(X(u), Y(v)))); x.closePath(); };
      x.fillStyle = col.fill; x.fillRect(0, 0, W, H);
      speckle(x, W, H, Math.round(W * H / 90), 3, .05, .05);
      x.save(); path(f.outline); x.clip();
      x.strokeStyle = col.line; x.lineJoin = 'round';
      if (colorKey !== 'ns') {
        x.lineWidth = 0.0055 * PX;
        for (const [a, b] of f.rings) { path(stadium(0, f.center, a, b, 18)); x.stroke(); }
        if (f.head) {
          const [x0, y0, x1, y1] = f.head, top9 = f.center + f.rings[1][1];
          x.strokeRect(X(x0), Y(y1), (x1 - x0) * PX, (y1 - y0) * PX);
          x.beginPath();
          for (const s of [-1, 1]) { x.moveTo(X(s * f.vz), Y(top9 - 0.015)); x.lineTo(X(s * f.vz), Y(y0)); }
          x.stroke();
        }
        x.fillStyle = col.text; x.font = `700 ${Math.round(0.034 * PX)}px Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
        for (const [s, u, v] of ringLabels(kind)) x.fillText(s, X(u), Y(v));
      }
      x.lineWidth = 0.016 * PX; path(f.outline); x.stroke(); // kantstrek innenfor kanten
      if (cross) {
        x.strokeStyle = '#d22b2e'; x.lineCap = 'round'; x.lineWidth = 0.06 * PX;
        const u = f.w * 0.36, v0 = f.h * 0.1, v1 = f.h * 0.88;
        x.beginPath(); x.moveTo(X(-u), Y(v1)); x.lineTo(X(u), Y(v0)); x.moveTo(X(u), Y(v1)); x.lineTo(X(-u), Y(v0)); x.stroke();
      }
      x.restore();
    });
    t.repeat.set(1 / f.w, 1 / f.h);
    t.offset.set(0.5, 0);
    return t;
  });
}

/** Selve pappskiva: kropp (bakside/kant) og trykt forside. Underkant midt i origo. */
function figurePlate(kind, colorKey, cross) {
  const col = FIG_COLORS[colorKey];
  const g = new THREE.Group();
  const geo = new THREE.ExtrudeGeometry(figureShape(kind), { depth: BOARD_T, bevelEnabled: false });
  geo.translate(0, 0, -BOARD_T / 2);
  g.add(shade(new THREE.Mesh(geo, mat(col.back, { roughness: .95 }))));
  // Litt egenlys på trykket, så hvit NS og papp får riktig farge også i skrått lys.
  const tex = figureTexture(kind, colorKey, cross);
  const face = new THREE.Mesh(new THREE.ShapeGeometry(figureShape(kind)), mat('#ffffff', { map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: colorKey === 'ns' ? .42 : .22, roughness: .92 }));
  face.position.z = BOARD_T / 2 + 0.0006;
  face.receiveShadow = true;
  g.add(face);
  return g;
}

/**
 * Pappfigur (også NS): plate på lekteramme med stake i et lite trestativ (bildet).
 * I trekassen står staken nede i holderen (ingen fot). NS kan tiltes og stå uten stativ (stiftet fast).
 */
function paperFigure(o, ctx = {}) {
  const c = CATALOG[o.type], b = figureBoard(o), f = b.f, { w, d } = dims(o);
  const ns = !!c.noShoot, bare = !!o.parent || (ns && !!o.noStand);
  const colorKey = ns ? 'ns' : o.color === 'green' ? 'green' : 'brown';
  const g = new THREE.Group();
  const plate = new THREE.Group(); // dreies rundt platens midtpunkt (tilt)
  const inner = figurePlate(b.kind, colorKey, ns && !!o.cross);
  inner.scale.set(b.bw / f.w, b.bh / f.h, 1);
  inner.position.y = -b.bh / 2;
  plate.add(inner);
  if (!bare) {
    const sy = b.bh / f.h, fw = Math.min(0.42, b.bw * 0.82), lz = -BOARD_T / 2 - 0.011;
    const y0 = -b.bh / 2 + 0.04 * sy, y1 = -b.bh / 2 + FRAME_TOP[b.kind] * sy;
    for (const s of [-1, 1]) plate.add(box(0.045, y1 - y0, 0.022, C.wood, s * (fw / 2 - 0.0225), y0, lz));
    for (const y of [y0 + 0.0225, 0, y1 - 0.0225]) plate.add(box(fw, 0.045, 0.022, C.wood, 0, y - 0.0225, lz - 0.003));
    // Staken går til midten av platen, der rammen er festet (dreiepunkt ved tilt).
    // I trekassen går den ned i holderen bak kassen (ctx.drop under foten).
    const drop = ctx.drop || 0;
    g.add(box(0.045, b.low + b.bh / 2 + 0.03 + drop, 0.045, C.wood, 0, -drop, 0));
    if (!ctx.onTrack) {
      const fx = Math.min(b.bw, w) * 0.9, fz = d * 0.96;
      g.add(box(fx, 0.025, 0.07, C.woodDark, 0, 0, 0));
      g.add(box(0.07, 0.025, fz, C.woodDark, 0, 0.025, 0));
      g.add(box(0.1, 0.14, 0.1, C.woodDark, 0, 0.05, 0));
      for (const s of [-1, 1]) g.add(beam([0, 0.17, s * 0.05], [0, 0.05, s * (fz / 2 - 0.035)], 0.03, 0.022, C.woodDark));
    }
  }
  plate.position.set(0, b.low + b.bh / 2, bare ? 0 : BOARD_Z);
  plate.rotation.z = -(o.tilt || 0) * DEG;
  g.add(plate);
  return g;
}

// ---------- Stål ----------
const steelMat = () => mat(C.steel, { roughness: .55, metalness: .2 });
function steelStand(g, w, d) {
  g.add(box(w * .8, .03, .05, C.iron));
  for (const s of [-1, 1]) g.add(box(.05, .03, d * .95, C.iron, s * w * .36, 0, 0));
}
function steelPlate(o, round) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const face = Math.min(w, h * .85), low = h - face;
  steelStand(g, w, d);
  g.add(box(.05, low + face * .4, .05, C.iron, 0, .03, -.035));
  g.add(box(.12, .05, .03, C.iron, 0, low + face * .25, -.02));
  if (round) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(face / 2, face / 2, .012, 40), steelMat());
    m.rotation.x = Math.PI / 2; m.position.set(0, low + face / 2, .0);
    g.add(shade(m));
  } else g.add(box(face, face, .012, null, 0, low, 0, steelMat()));
  return g;
}
function popper(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), face = h * .93;
  g.add(box(w * .9, .025, d * .9, C.iron));
  g.add(box(w * .5, .05, .06, C.iron, 0, .025, 0));
  const hinge = cyl(.016, .016, w * .55, C.iron); hinge.rotation.z = Math.PI / 2; hinge.position.set(0, .085, 0); g.add(hinge);
  const b = board(popperProfile, w, face, .01, null, [], steelMat());
  b.position.y = h - face;
  g.add(b);
  g.add(beam([0, .03, -d * .42], [0, .32, -.012], .03, .03, C.iron));
  return g;
}

function swinger(o, n, isSteel) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), pivot = h * .52;
  g.add(box(w, .04, .06, C.iron));
  for (const s of [-1, 1]) g.add(box(.06, .04, d * .96, C.iron, s * (w / 2 - .03), 0, 0));
  g.add(box(.07, pivot, .07, C.iron, 0, .04, 0));
  const axle = cyl(.025, .025, .14, C.iron); axle.rotation.x = Math.PI / 2; axle.position.set(0, pivot, .05); g.add(axle);
  const xs = n === 2 ? [-w * .26, w * .26] : [0];
  const colorKey = o.color === 'green' ? 'green' : 'brown';
  for (const x of xs) {
    g.add(beam([0, pivot, .1], [x, h * (isSteel ? .74 : .6), .1], .035, .035, C.iron));
    if (isSteel) {
      const r = h * .15, m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, .012, 36), steelMat());
      m.rotation.x = Math.PI / 2; m.position.set(x, h - r, .12); g.add(shade(m));
    } else {
      const f = FIGURES.half, bw = Math.min(f.w, w * (n === 2 ? .37 : .64)), bh = Math.min(h * .55, f.h);
      const p = figurePlate('half', colorKey, false);
      p.scale.set(bw / f.w, bh / f.h, 1); p.position.set(x, h - bh, .12);
      g.add(p);
    }
  }
  return g;
}

// ---------- Oppsett ----------
function limit(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), s = Math.min(w, d) * .94;
  g.add(box(w * .95, .03, .05, C.woodDark), box(.05, .03, d * .95, C.woodDark, 0, .03, 0));
  g.add(box(.045, h - .02, .045, C.wood, 0, 0, -.03));
  const red = mat(C.red, { roughness: .6 });
  const front = mat('#ffffff', { map: signTexture(o.type === 'left' ? 'V' : 'H', '#c52d34'), roughness: .6 });
  const sign = shade(new THREE.Mesh(new THREE.BoxGeometry(s, s, .012), [red, red, red, red, front, red]));
  sign.position.set(0, h - s / 2 - .01, .0);
  g.add(sign);
  return g;
}

/** Trafikkstolpe/kjegle: svart gummifot, oransje stolpe med gule refleksbånd og ring i toppen. */
function coneModel(w, d, h) {
  const g = new THREE.Group();
  const rubber = mat('#1d1f21', { roughness: .95 });
  g.add(box(w, .045, d, null, 0, 0, 0, rubber), box(w * .7, .03, d * .7, null, 0, .045, 0, rubber));
  g.add(cyl(.05, .068, .06, null, 0, .075, 0, 18, rubber));
  const orange = mat('#e4492b', { roughness: .5 }), refl = mat('#f3d21b', { roughness: .25, emissive: '#2a2300' });
  const y0 = .13, y1 = h - .055, r0 = .045, r1 = .033;
  g.add(cyl(r1, r0, y1 - y0, null, 0, y0, 0, 18, orange));
  const rAt = (y) => r0 + (r1 - r0) * (y - y0) / (y1 - y0) + .0025;
  for (const t of [.6, .76]) { const y = y0 + (y1 - y0) * t; g.add(cyl(rAt(y + .07), rAt(y), .07, null, 0, y, 0, 18, refl)); }
  const ring = shade(new THREE.Mesh(new THREE.TorusGeometry(.026, .008, 8, 20), orange));
  ring.position.set(0, h - .034, 0);
  g.add(ring);
  return g;
}

// ---------- Dekning ----------
/** Føtter på frittstående paneler (i 2D tegnes de som korte streker). */
function panelFeet(g, w, d) {
  for (const s of [-1, 1]) {
    const x = s * w * .4;
    g.add(box(.07, .05, .4, C.woodDark, x, 0, 0));
    g.add(beam([x, .05, -.18], [x, .55, -d / 2 - .012], .045, .03, C.woodDark));
  }
}

function barricade(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  g.add(board(barricadeProfile.outline, w, h, d, C.barr, barricadeProfile.holes, mat(C.barr, { roughness: .8 })));
  panelFeet(g, w, d);
  for (const id of o.openings || []) {
    const mark = barricadeProfile.marks[id];
    if (!mark) continue;
    const pts = mark.pts.map(([u, v]) => [u * w, v * h]);
    if (mark.closed) pts.push(pts[0]);
    for (const z of [d / 2 + .006, -d / 2 - .006]) for (let i = 1; i < pts.length; i++) g.add(stroke2(pts[i - 1], pts[i], z, C.red, .022));
  }
  return g;
}

function panel(o, isNet = false) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const ops = panelOpenings(o);
  const doors = ops.filter((p) => p.z0 <= 0.001).sort((a, b) => a.x0 - b.x0);
  const outline = [[-w / 2, 0]];
  for (const dr of doors) outline.push([dr.x0, 0], [dr.x0, dr.z1], [dr.x1, dr.z1], [dr.x1, 0]);
  outline.push([w / 2, 0], [w / 2, h], [-w / 2, h]);
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const win of ops.filter((p) => p.z0 > 0.001)) shape.holes.push(new THREE.Path([[win.x0, win.z0], [win.x1, win.z0], [win.x1, win.z1], [win.x0, win.z1]].map(([x, y]) => new THREE.Vector2(x, y))));
  if (isNet) {
    g.add(new THREE.Mesh(new THREE.ShapeGeometry(shape), netMaterial()));
    for (const x of [-w / 2, w / 2]) g.add(box(.04, h, .04, C.orange, x, 0, 0));
    g.add(box(w, .04, .04, C.orange, 0, h - .04, 0));
  } else {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    g.add(shade(new THREE.Mesh(geo, mat('#ffffff', { map: plywoodTexture(), roughness: .9 }))));
    panelFeet(g, w, d);
  }
  // Lys treramme rundt åpninger (8.8 anbefaler markering for kanttreff).
  for (const p of ops) {
    const pts = p.z0 <= 0.001 ? [[p.x0, 0], [p.x0, p.z1], [p.x1, p.z1], [p.x1, 0]] : [[p.x0, p.z0], [p.x1, p.z0], [p.x1, p.z1], [p.x0, p.z1], [p.x0, p.z0]];
    for (const z of [d / 2 + .005, -d / 2 - .005]) for (let i = 1; i < pts.length; i++) g.add(stroke2(pts[i - 1], pts[i], z, '#efe4c4', .03));
  }
  if (o.skyHigh) g.add(box(w, .05, d + .02, '#2f6fb3', 0, h, 0));
  return g;
}

let netMat;
function netMaterial() {
  if (netMat) return netMat;
  const t = canvasTex(32, 32, (x) => { x.strokeStyle = '#e36a27'; x.lineWidth = 4; x.strokeRect(0, 0, 32, 32); }, true);
  t.repeat.set(9, 9);
  netMat = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .9 });
  return netMat;
}

function bench(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), t = .06;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(beam([sx * (w / 2 - .12), 0, sz * (d / 2 - t / 2)], [sx * (w / 2 - .16), h - .06, sz * .04], t, t, C.woodDark));
  for (const sx of [-1, 1]) g.add(box(.05, .05, d * .7, C.woodDark, sx * (w / 2 - .14), h * .35, 0));
  g.add(box(w, .07, .14, C.wood, 0, h - .07, 0));
  return g;
}
function furniture(o, chair) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const top = chair ? h * .53 : h, t = Math.min(.04, top * .2), leg = Math.min(.05, w * .2, d * .2);
  g.add(box(w, t, d, chair ? '#9c7658' : '#b88b61', 0, top - t));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(leg, top - t, leg, '#593d27', sx * (w - leg) / 2, 0, sz * (d - leg) / 2));
  if (chair) {
    for (const sx of [-1, 1]) g.add(box(leg, h - top, leg, '#593d27', sx * (w - leg) / 2, top, -(d - leg) / 2));
    g.add(box(w, (h - top) * .45, .025, '#7b5a3e', 0, h - (h - top) * .5, -(d - leg) / 2));
  } else g.add(box(w - leg * 2, .08, .02, '#7b5a3e', 0, top - t - .08, -(d - leg) / 2 + .01));
  return g;
}

function stack(o, unit) {
  const { h } = dims(o);
  const g = new THREE.Group();
  for (let i = 0; i < (o.stack || 1); i++) { const u = unit(); u.position.y = i * h; g.add(u); }
  return g;
}
/** 200-liters plasttønne med rulleringer og to tappehull. */
function barrelUnit(o) {
  const { w, d, h } = dims(o);
  const r = .282, H = .9, k = (y) => y * H;
  const prof = [[0, 0], [r - .03, 0], [r - .01, .01], [r, k(.04)], [r, k(.3)], [r + .008, k(.32)], [r + .008, k(.36)], [r, k(.38)], [r, k(.62)], [r + .008, k(.64)], [r + .008, k(.68)], [r, k(.7)], [r, k(.95)], [r - .012, H - .012], [r - .03, H], [0, H]];
  const g = new THREE.Group();
  const body = lathe(prof, null, 36, mat(C.blue, { roughness: .45 }));
  g.add(body);
  for (const x of [-.15, .15]) g.add(cyl(.028, .028, .012, '#1f4687', x, H, -.05, 14));
  g.scale.set(w / .58, h / H, d / .58);
  return g;
}
function tireUnit(o) {
  const { w, d, h } = dims(o);
  const R = .325, ri = .205, H = .25;
  const prof = [[ri, .02], [ri + .02, 0], [R - .05, 0], [R - .012, .012], [R, .05], [R, H - .05], [R - .012, H - .012], [R - .05, H], [ri + .02, H], [ri, H - .02], [ri, .02]];
  const m = lathe(prof, null, 40, mat(C.rubber, { roughness: .95 }));
  m.scale.set(w / (2 * R), h / H, d / (2 * R));
  return m;
}
function sandbagUnit(o) {
  const { w, d, h } = dims(o);
  const geo = new THREE.BoxGeometry(w, h, d, 8, 4, 6);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const nx = v.x / (w / 2), ny = v.y / (h / 2), nz = v.z / (d / 2);
    const k = 1 - .22 * (nx * nx * ny * ny + nz * nz * ny * ny) - .12 * nx * nx * nz * nz;
    p.setXYZ(i, v.x * (1 - .06 * ny * ny), v.y * k, v.z * (1 - .08 * ny * ny));
  }
  geo.computeVertexNormals();
  geo.translate(0, h / 2, 0);
  return shade(new THREE.Mesh(geo, mat(C.sand, { roughness: 1 })));
}

// ---------- Bil: VW Amarok dobbeltkabin, matt grønn ----------
// Nominelle mål (m): lengde 5,35, bredde 1,95 (over hjulbuer), høyde 1,88, akselavstand 3,27.
const CAR = { L: 5.35, W: 1.95, H: 1.88, zf: 1.74, zr: -1.53, R: .39, track: .81 };
function amarok(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const paint = mat(C.paint, { roughness: .78, metalness: .12 });
  const black = mat(C.plastic, { roughness: .8 });
  const trim = mat('#22262a', { roughness: .7 });
  const inside = mat('#2b2e31', { roughness: .9 });
  const seat = mat('#3a3d40', { roughness: .95 });
  const chrome = mat('#9aa0a6', { roughness: .35, metalness: .7 });
  const glass = new THREE.MeshStandardMaterial({ color: '#9fb9c6', transparent: true, opacity: .28, roughness: .05, metalness: .1, side: THREE.DoubleSide, depthWrite: false });
  const { zf, zr, R } = CAR;
  const arch = (zc) => arcPts(zc, R, .47, 180, 0, 14);

  // Panser og frontparti (ekstrudert sideprofil med hjulbue).
  const hood = [[1.22, .45], ...arch(zf), [2.48, .45], [2.6, .5], [2.645, .62], [2.65, 1.0], [2.6, 1.15], [2.42, 1.21], [1.3, 1.31], [1.22, 1.31]];
  g.add(sideExtrude(hood, -.93, .93, paint, .025));
  g.add(box(1.2, .5, 1.1, null, 0, .36, 1.8, trim)); // motor/ramme mellom forhjulene

  // Kabin: dører, gulv, dashbord, seter og ratt (synlig gjennom rutene).
  for (const s of [-1, 1]) {
    g.add(box(.06, .86, 1.64, null, s * .9, .45, .4, paint));
    g.add(box(.012, .8, .006, null, s * .932, .48, .11, trim)); // dørskille
    for (const z of [.02, .98]) g.add(box(.02, .03, .14, null, s * .936, 1.16, z, chrome)); // dørhåndtak
    g.add(box(.1, .04, 1.5, null, s * .91, .33, .4, black)); // stigtrinn
  }
  g.add(box(1.74, .13, 1.62, null, 0, .45, .4, inside));
  g.add(box(1.72, .45, .3, null, 0, .85, 1.07, inside)); // dashbord
  g.add(box(1.5, .04, .22, null, 0, 1.3, 1.08, mat('#1c1f22', { roughness: .6 })));
  g.add(box(.2, .27, .66, null, 0, .58, .62, inside)); // midtkonsoll
  for (const x of [-.42, .42]) {
    g.add(box(.5, .13, .48, null, x, .72, .54, seat));
    const back = box(.5, .62, .1, null, 0, 0, 0, seat); back.position.set(x, 1.15, .27); back.rotation.x = -.2; g.add(back);
    g.add(box(.26, .17, .08, null, x, 1.47, .21, seat));
  }
  g.add(box(1.52, .13, .42, null, 0, .72, -.09, seat));
  const rb = box(1.52, .58, .1, null, 0, 0, 0, seat); rb.position.set(0, 1.13, -.33); rb.rotation.x = -.15; g.add(rb);
  // Ratt på venstre side (føreren sitter til venstre i kjøreretningen = +x).
  const wheel = new THREE.Group();
  wheel.add(shade(new THREE.Mesh(new THREE.TorusGeometry(.185, .017, 10, 36), trim)));
  wheel.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(.05, .05, .05, 16).rotateX(Math.PI / 2), trim)));
  for (const a of [0, 180, 270]) { const sp = box(.17, .03, .02, null, 0, -.015, 0, trim); sp.rotation.z = a * DEG; sp.position.set(Math.cos(a * DEG) * .095, Math.sin(a * DEG) * .095, 0); wheel.add(sp); }
  wheel.position.set(.42, 1.2, .86); wheel.rotation.x = 25 * DEG;
  g.add(wheel);
  g.add(beam([.42, 1.19, .89], [.42, 1.05, 1.08], .05, .05, null, trim));

  // Glassparti: tak, stolper og ruter (gjennomsiktige).
  g.add(box(1.66, .06, 1.0, null, 0, 1.82, .1, paint));
  for (const s of [-1, 1]) {
    g.add(beam([s * .85, 1.3, 1.21], [s * .8, 1.85, .58], .07, .07, null, paint)); // A-stolpe
    g.add(beam([s * .88, 1.3, .1], [s * .82, 1.84, .1], .07, .1, null, paint)); // B-stolpe
    g.add(beam([s * .88, 1.3, -.39], [s * .82, 1.84, -.37], .07, .12, null, paint)); // C-stolpe
    for (const poly of [[[1.18, 1.33], [.14, 1.33], [.14, 1.8], [.62, 1.8]], [[.06, 1.33], [-.34, 1.33], [-.32, 1.8], [.06, 1.8]]]) {
      const geo = new THREE.ShapeGeometry(new THREE.Shape(poly.map(([z, y]) => new THREE.Vector2(z, y))));
      geo.rotateY(-Math.PI / 2);
      const m = new THREE.Mesh(geo, glass); m.position.x = s * .865; m.renderOrder = 2; g.add(m);
    }
  }
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .81), glass);
  ws.position.set(0, 1.57, .9); ws.rotation.x = -52 * DEG; ws.renderOrder = 2; g.add(ws);
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.6, .46), glass);
  rw.position.set(0, 1.57, -.41); rw.renderOrder = 2; g.add(rw);
  g.add(box(1.8, .75, .03, null, 0, .56, -.405, paint)); // kabinens bakvegg under ruta

  // Lasteplan: gulv, sider med hjulbue, hjulhus, front og bakluke.
  g.add(box(1.62, .06, 2.17, null, 0, .78, -1.545, inside));
  const bedSide = [[-2.675, .5], [-2.62, .45], ...arch(zr), [-.42, .45], [-.42, 1.27], [-2.675, 1.27]];
  for (const s of [-1, 1]) {
    g.add(sideExtrude(bedSide, s > 0 ? .87 : -.93, s > 0 ? .93 : -.87, paint));
    g.add(box(.1, .03, 2.24, null, s * .88, 1.27, -1.55, black)); // kantlist
    g.add(box(.25, .21, .86, null, s * .745, .84, -1.53, inside)); // hjulhus
    g.add(box(.1, .32, .03, null, s * .87, .92, -2.66, mat('#b3191e', { roughness: .4, emissive: '#3a0000' }))); // baklys
  }
  g.add(box(1.8, .49, .05, null, 0, .78, -.445, paint));
  g.add(box(1.76, .65, .06, null, 0, .6, -2.645, paint)); // bakluke
  g.add(box(.24, .04, .02, null, 0, 1.12, -2.68, trim));
  g.add(box(1.8, .18, .12, null, 0, .4, -2.615, mat('#3a3f44', { roughness: .6 }))); // støtfanger bak
  for (const s of [-1, 1]) g.add(box(.12, .14, 5.0, null, s * .5, .3, -.05, trim)); // ramme

  // Front: grill, lykter, støtfanger.
  g.add(box(1.24, .28, .04, null, 0, .8, 2.645, trim));
  for (const y of [.86, .94, 1.02]) g.add(box(1.2, .018, .02, null, 0, y, 2.665, chrome));
  for (const s of [-1, 1]) {
    g.add(box(.26, .14, .05, null, s * .75, .96, 2.62, mat('#dfe7ea', { roughness: .2, emissive: '#2c3236' })));
    g.add(box(.1, .05, .03, null, s * .78, .55, 2.66, mat('#e8a33a', { roughness: .4 })));
  }
  g.add(box(1.84, .36, .12, null, 0, .4, 2.6, mat('#3a3f44', { roughness: .6 })));
  g.add(box(.9, .05, .1, null, 0, .4, 2.6, chrome)); // understellsbeskyttelse

  // Speil (holdes innenfor 2D-fotavtrykket med god margin).
  for (const s of [-1, 1]) {
    g.add(beam([s * .92, 1.34, 1.15], [s * .99, 1.37, 1.15], .04, .06, null, black));
    g.add(box(.09, .15, .2, null, s * 1.015, 1.3, 1.15, paint));
    const mg = new THREE.Mesh(new THREE.PlaneGeometry(.075, .13), mat('#202428', { roughness: .1, metalness: .6 }));
    mg.position.set(s * 1.015, 1.375, 1.049); mg.rotation.y = Math.PI; g.add(mg);
  }

  // Hjul og skjermbreddere.
  const tireProf = [[.245, -.12], [.33, -.132], [.37, -.128], [.386, -.105], [.39, -.06], [.39, .06], [.386, .105], [.37, .128], [.33, .132], [.245, .12]];
  for (const zc of [zf, zr]) for (const s of [-1, 1]) {
    const wg = new THREE.Group();
    const tire = lathe(tireProf, null, 36, mat(C.rubber, { roughness: .95 }));
    tire.rotation.z = Math.PI / 2; wg.add(tire);
    const rim = cyl(.245, .245, .21, null, 0, 0, 0, 30, mat('#7d838a', { roughness: .4, metalness: .6 }));
    rim.rotation.z = Math.PI / 2; rim.position.set(0, 0, 0); wg.add(rim);
    const disc = cyl(.23, .23, .01, null, 0, 0, 0, 30, mat('#4a4f55', { roughness: .5, metalness: .4 }));
    disc.rotation.z = Math.PI / 2; disc.position.set(.1, 0, 0); wg.add(disc);
    for (let i = 0; i < 6; i++) { const a = i * 60 * DEG, sp = box(.012, .2, .045, null, 0, 0, 0, chrome); sp.position.set(.108, Math.cos(a) * .1, Math.sin(a) * .1); sp.rotation.x = a; wg.add(sp); }
    const hub = cyl(.045, .045, .02, null, 0, 0, 0, 16, trim);
    hub.rotation.z = Math.PI / 2; hub.position.set(.115, 0, 0); wg.add(hub);
    wg.position.set(s * CAR.track, R, zc);
    if (s < 0) wg.scale.x = -1;
    g.add(wg);
    const flare = new THREE.Shape([...arcPts(zc, R, .54, 185, -5, 16), ...arcPts(zc, R, .47, -5, 185, 16)].map(([z, y]) => new THREE.Vector2(z, y)));
    const fg = new THREE.ExtrudeGeometry(flare, { depth: .05, bevelEnabled: false });
    fg.rotateY(-Math.PI / 2); fg.translate(s > 0 ? .975 : -.925, 0, 0);
    g.add(shade(new THREE.Mesh(fg, black)));
  }
  g.scale.set(w / CAR.W, h / CAR.H, d / CAR.L);
  return g;
}

// ---------- Oppgaver ----------
function ammoCan(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), od = mat(C.olive, { roughness: .7, metalness: .25 });
  g.add(box(w * .96, h * .82, d * .92, null, 0, 0, 0, od));
  g.add(box(w, h * .1, d, null, 0, h * .82, 0, od));
  g.add(box(w * .45, h * .04, d * .14, null, 0, h * .92, 0, mat('#3f4630', { roughness: .6, metalness: .3 })));
  g.add(box(w * .05, h * .32, d * .5, null, w * .49, h * .55, 0, mat('#4a5238', { roughness: .6, metalness: .3 })));
  return g;
}
/**
 * Oppgavepunkt: lilla skilt på en stake. Store punkter (M72, drone) står i en malt rute på bakken
 * med pil i skuddretningen (fronten), som startposisjonen.
 */
function task(o) {
  const c = CATALOG[o.type], { w, d, h } = dims(o);
  const g = new THREE.Group(), big = w >= .5;
  const face = c.sign === 'drone' ? droneSignTexture() : signTexture(c.sign || '?', C.purple, '#ffffff', false);
  const front = mat('#ffffff', { map: face }), side = mat(C.purple);
  if (big) {
    const paint = mat('#7a63b8', { roughness: .9 }), t = .04;
    for (const [bw, bd, x, z] of [[w, t, 0, d / 2 - t / 2], [w, t, 0, -d / 2 + t / 2], [t, d, w / 2 - t / 2, 0], [t, d, -w / 2 + t / 2, 0]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(bw, bd), paint); m.rotation.x = -Math.PI / 2; m.position.set(x, .004, z); m.receiveShadow = true; g.add(m);
    }
    const s = new THREE.Shape([[0, .36], [.2, .12], [.07, .12], [.07, -.1], [-.07, -.1], [-.07, .12], [-.2, .12]].map(([x, y]) => new THREE.Vector2(x * w, -y * d)));
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(s), paint);
    arrow.rotation.x = -Math.PI / 2; arrow.position.y = .005; arrow.receiveShadow = true; g.add(arrow);
    // Staken står bakerst i ruta; skiltet har tekst på begge sider.
    g.add(box(.045, h - .02, .045, C.wood, 0, 0, -d / 2 + .06));
    const sw = Math.min(.36, w * .6), sign = shade(new THREE.Mesh(new THREE.BoxGeometry(sw, sw, .015), [side, side, side, side, front, front]));
    sign.position.set(0, h - sw / 2, -d / 2 + .06 - .03); g.add(sign);
    return g;
  }
  g.add(box(w * .9, .02, d * .9, '#5a4a80'));
  g.add(box(.03, h * .55, .03, C.wood, 0, .02, 0));
  const s = shade(new THREE.Mesh(new THREE.BoxGeometry(w * .8, h * .4, .02), [side, side, side, side, front, side]));
  s.position.set(0, h - h * .2, .01);
  g.add(s);
  return g;
}
function grenadeArea(o) {
  const { w, d } = dims(o);
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(w * .44, w * .5, 48), mat('#947238', { side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = .012; ring.scale.y = d / w; ring.receiveShadow = true; g.add(ring);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(w * .16, 32), mat('#d9d0ae', { side: THREE.DoubleSide }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = .013; disc.scale.y = d / w; g.add(disc);
  return g;
}
/** Blå øvingsgranat med tennrør, bøyle (skje) og sikringsring. */
function handGrenade(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const prof = [[0, 0], [.018, .002], [.028, .01], [.033, .026], [.033, .045], [.029, .062], [.02, .072], [.012, .076], [0, .077]];
  g.add(lathe(prof, null, 24, mat('#2f6fd0', { roughness: .5 })));
  const fuse = mat('#5c636a', { roughness: .45, metalness: .5 });
  g.add(cyl(.012, .013, .02, null, 0, .074, 0, 14, fuse));
  g.add(box(.022, .012, .022, null, 0, .092, 0, fuse));
  g.add(beam([.012, .1, 0], [.031, .045, 0], .012, .004, null, fuse)); // skje
  const ring = shade(new THREE.Mesh(new THREE.TorusGeometry(.011, .0018, 6, 16), fuse));
  ring.position.set(-.022, .088, 0); ring.rotation.y = Math.PI / 2; g.add(ring);
  g.scale.set(w / .08, h / .105, d / .08);
  return g;
}
/** Droneskive: drone som henger i en tynn line fra en tregalge (stolpe bak, arm fram over midten). */
function droneTarget(o) {
  const { w, d } = dims(o);
  const hang = o.hang ?? 1.6, g = new THREE.Group();
  const top = Math.max(1.0, hang + .55), pz = -d / 2 + .05;
  // Firkantet fotramme av lekter (stabil, og fyller fotavtrykket i 2D).
  const fw = w * .96, fd = d * .96, t = .06;
  g.add(box(fw, .03, t, C.woodDark, 0, 0, fd / 2 - t / 2), box(fw, .03, t, C.woodDark, 0, 0, -fd / 2 + t / 2));
  g.add(box(t, .03, fd - 2 * t, C.woodDark, fw / 2 - t / 2, 0, 0), box(t, .03, fd - 2 * t, C.woodDark, -fw / 2 + t / 2, 0, 0));
  g.add(box(fw - 2 * t, .03, t, C.woodDark, 0, .03, pz));
  g.add(box(.05, top, .05, C.wood, 0, 0, pz));
  g.add(box(.045, .045, -pz + .03, C.wood, 0, top - .045, pz / 2 + .015));
  g.add(beam([0, top - .35, pz], [0, top - .03, pz + .3], .03, .022, C.wood)); // skråstag
  const body = drone({ type: 'drone' });
  body.position.y = hang; g.add(body);
  g.add(box(.004, top - .045 - (hang + .09), .004, '#202326', 0, hang + .09, 0)); // line
  return g;
}
function drone(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), dark = mat('#3a4047', { roughness: .5 }), light = mat('#c9d2d6', { roughness: .4 });
  g.add(box(w * .32, h * .4, d * .42, null, 0, h * .3, 0, dark));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const mx = sx * w * .36, mz = sz * d * .36;
    g.add(beam([sx * w * .1, h * .5, sz * d * .12], [mx, h * .55, mz], .022, .015, null, dark));
    g.add(cyl(.02, .02, h * .2, null, mx, h * .5, mz, 12, dark));
    const prop = box(w * .26, .004, .02, null, 0, 0, 0, light); prop.position.set(mx, h * .72, mz); prop.rotation.y = (sx * sz) * .6; g.add(prop);
    g.add(box(.012, h * .3, .012, null, sx * w * .1, 0, sz * d * .15, dark));
  }
  g.add(box(.05, .04, .05, '#1c1f22', 0, h * .16, d * .16));
  return g;
}
function magazine(o, rifle) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), m = mat('#2f3338', { roughness: .55, metalness: .3 });
  if (rifle) {
    // Svakt buet riflemagasin liggende flatt: lengden langs z, buen i x.
    const n = 10, hw = w * .375, cx = (t) => w * .25 * (1 - 4 * (t - .5) ** 2) - w * .125;
    const left = Array.from({ length: n + 1 }, (_, i) => [cx(i / n) - hw, -d / 2 + d * i / n]);
    const right = Array.from({ length: n + 1 }, (_, i) => [cx(1 - i / n) + hw, d / 2 - d * i / n]);
    const shape = new THREE.Shape([...left, ...right].map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: h * .85, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    g.add(shade(new THREE.Mesh(geo, m)));
  } else g.add(box(w * .9, h * .85, d * .92, null, 0, 0, -d * .02, m));
  g.add(box(w, h * .95, d * .08, '#1c1f22', 0, 0, d * .46));
  return g;
}
function prop(o, color = '#2d343c') {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  g.add(box(w, h, d, color));
  return g;
}

// ---------- Oversikt ----------
const builders = {
  full: paperFigure, half: paperFigure, third: paperFigure, quarter: paperFigure, ns: paperFigure, nsHalf: paperFigure,
  plate: (o) => steelPlate(o, true), square: (o) => steelPlate(o, false), pop: popper,
  clay: (o) => { const { w, d, h } = dims(o); const r = w / 2; const m = lathe([[0, 0], [r * .96, 0], [r, h * .25], [r * .7, h * .85], [r * .45, h], [0, h]], null, 28, mat('#ec7a25', { roughness: .6 })); m.scale.z = d / w; const g = new THREE.Group(); g.add(m); return g; },
  swingSteelSingle: (o) => swinger(o, 1, true), swingSteelDouble: (o) => swinger(o, 2, true), swingFigSingle: (o) => swinger(o, 1, false), swingFigDouble: (o) => swinger(o, 2, false),
  start: (o) => {
    const { w, d, h } = dims(o);
    const g = new THREE.Group(), t = .05, lh = Math.max(.02, h);
    g.add(box(w, lh, t, C.wood, 0, 0, d / 2 - t / 2), box(w, lh, t, C.wood, 0, 0, -d / 2 + t / 2));
    g.add(box(t, lh, d - 2 * t, C.wood, w / 2 - t / 2, 0, 0), box(t, lh, d - 2 * t, C.wood, -w / 2 + t / 2, 0, 0));
    const iw = w - 2 * t, id = d - 2 * t;
    // Malt pil som peker mot fronten (lokal +z), samme retning som pilen i 2D.
    const s = new THREE.Shape([[0, .42], [.36, .04], [.13, .04], [.13, -.4], [-.13, -.4], [-.13, .04], [-.36, .04]].map(([x, y]) => new THREE.Vector2(x * iw, -y * id)));
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat('#187d61', { roughness: .9 }));
    m.rotation.x = -Math.PI / 2; m.position.y = .004; m.receiveShadow = true;
    g.add(m);
    return g;
  },
  left: limit, right: limit,
  cone: (o) => { const { w, d, h } = dims(o); return coneModel(w, d, h); },
  barricade,
  wall: (o) => panel(o), wallWindow: (o) => panel(o), wallDoor: (o) => panel(o), net: (o) => panel(o, true),
  bench, table: (o) => furniture(o, false), chair: (o) => furniture(o, true),
  barrel: (o) => stack(o, () => barrelUnit(o)), tire: (o) => stack(o, () => tireUnit(o)), sandbag: (o) => stack(o, () => sandbagUnit(o)),
  car: amarok,
  ammo: ammoCan, task, m72: task, droneTask: task, grenadeArea, handGrenade, drone, droneTarget,
  magPistol: (o) => magazine(o, false), magRifle: (o) => magazine(o, true),
  propRifle: (o) => prop(o), propPistol: (o) => prop(o),
  text: () => new THREE.Group(),
};

/** ctx.onTrack: målet står i en trekasse (staken går ned i holderen, ingen fot). */
export function buildObject(o, ctx = {}) {
  const b = builders[o.type];
  const g = b ? b(o, ctx) : box(dims(o).w, dims(o).h, dims(o).d, '#888');
  return g instanceof THREE.Group ? g : new THREE.Group().add(g);
}

// ---------- Linjer og områder (punkter i banekoordinater) ----------

/** Bygger linjeobjekter direkte i verdenskoordinater (x, z = bane-y). ctx.cones: frittstående kjegler. */
export function buildLine(o, ctx = {}) {
  const c = CATALOG[o.type];
  const g = new THREE.Group();
  const { d, h, top } = dims(o);
  const segs = segmentsOf(o);
  const joints = o.closed ? o.points : o.points.slice(1, -1);
  if (o.type === 'berm') {
    const m = bermMaterial(), t = top || d * .25;
    for (const [a, b] of segs) g.add(bermSegment(a, b, d, t, h, m));
    // Runde skjøter og ender (som i 2D).
    for (const p of o.points) g.add(cyl(t / 2, d / 2, h, null, p.x, 0, p.y, 28, m));
    return g;
  }
  if (o.type === 'holderTrack') return holderTrack(o, g);
  if (c.solid) {
    const m = o.type === 'lath' ? mat('#e9d6a8') : mat('#ffffff', { map: plywoodTexture(), roughness: .9 });
    for (const [a, b] of segs) g.add(segBox(a, b, d, h, null, m));
    for (const p of joints) g.add(cyl(d / 2, d / 2, h, null, p.x, 0, p.y, 16, m));
    return g;
  }
  if (o.type === 'ao') {
    dashed(g, segs, d, .012, ['#248b65', null], .5, .35);
    return g;
  }
  if (o.type === 'tape') return tapeLine(o, g, segs, h, ctx.cones || []);
  if (o.type === 'transport') {
    dashed(g, segs, d, .012, [c.stroke, null], .6, .3);
    const [p, q] = segs[segs.length - 1];
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    for (const s of [-1, 1]) g.add(segBox(q, { x: q.x - Math.cos(ang + s * .5) * .5, y: q.y - Math.sin(ang + s * .5) * .5 }, .06, .015, c.stroke));
    return g;
  }
  // Skytelinje og sperrelinje: flate striper på bakken.
  if (c.dash) dashed(g, segs, d, .012, [c.stroke, null], c.dash[0], c.dash[1]);
  else for (const [a, b] of segs) g.add(segBox(a, b, d, .012, c.stroke));
  return g;
}

let bermMat;
function bermMaterial() {
  if (!bermMat) bermMat = new THREE.MeshStandardMaterial({ color: '#ffffff', map: gravelTexture('#77746d', .5, 21), roughness: 1 });
  return bermMat;
}

/** Sperrebånd: kjegler (eller staker) i hjørnene og på lange strekk, rød/hvitt bånd mellom. */
function tapeLine(o, g, segs, h, cones) {
  const H = h || .9, posts = o.posts || 'cone';
  for (const s of tapePosts(o, cones)) {
    if (posts === 'pole') g.add(cyl(.02, .02, H + .05, '#6b6b6b', s.x, 0, s.y, 8));
    else { const k = coneModel(.38, .38, Math.max(.6, H + .1)); k.position.set(s.x, 0, s.y); g.add(k); }
  }
  const [ca, cb] = o.tapeColor === 'yellow' ? ['#ffdb25', '#232323'] : ['#d22b30', '#f4f4f0'];
  const m = new THREE.MeshStandardMaterial({ map: stripeTexture(ca, cb), side: THREE.DoubleSide, roughness: .7 });
  for (const [a, b] of segs) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) continue;
    const geo = new THREE.PlaneGeometry(L, .05);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / .4);
    const r = new THREE.Mesh(geo, m);
    r.position.set((a.x + b.x) / 2, H, (a.y + b.y) / 2);
    r.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
    r.castShadow = true;
    g.add(r);
  }
  return g;
}

/** Grønnmalt trekasse med hvite numre, ev. med betonggrøft og bakvegg bak (som på Ulven). */
function holderTrack(o, g) {
  const wood = mat('#ffffff', { map: plankTexture(C.track), roughness: .8 });
  for (const part of trackParts(o)) {
    const shape = new THREE.Shape(part.poly.map((p) => new THREE.Vector2(p.x, -p.y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: part.h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const m = shade(new THREE.Mesh(geo, part.kind === 'trench' ? mat(C.concrete, { roughness: .95 }) : wood));
    g.add(m);
  }
  const { d, h } = dims(o);
  const steel = mat('#3a3f42', { roughness: .55, metalness: .4 });
  for (const q of holderPositions(o)) {
    const ang = Math.atan2(q.nx, q.ny);
    const num = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(.3, d * .9), Math.min(.3, h * .5)), mat('#ffffff', { map: numberTexture(q.n), transparent: true, alphaTest: .4, roughness: .8 }));
    num.position.set(q.wx + q.nx * (d / 2 + .004), h * .55, q.wy + q.ny * (d / 2 + .004));
    num.rotation.y = ang;
    g.add(num);
    // Holder: stålbeslag på baksiden av forveggen som staken stikkes ned i.
    const bk = new THREE.Group();
    bk.add(box(.1, .14, .012, null, 0, 0, -.006, steel));
    for (const sx of [-1, 1]) bk.add(box(.012, .14, .06, null, sx * .033, 0, -.03, steel));
    bk.add(box(.078, .14, .012, null, 0, 0, -.066, steel));
    bk.position.set(q.wx - q.nx * d / 2, h - .2, q.wy - q.ny * d / 2); bk.rotation.y = ang;
    g.add(bk);
  }
  return g;
}

function segBox(a, b, d, h, color, m) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(L, .001), Math.max(h, .002), d), m || mat(color));
  mesh.position.set((a.x + b.x) / 2, h / 2, (a.y + b.y) / 2);
  mesh.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
  mesh.castShadow = h > .1; mesh.receiveShadow = true;
  return mesh;
}

function dashed(g, segs, d, h, colors, on, off) {
  for (const [a, b] of segs) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) continue;
    let t = 0, i = 0;
    while (t < L) {
      const len = Math.min(i % 2 === 0 ? on : off, L - t);
      const color = colors[i % 2];
      if (color) {
        const p = { x: a.x + (b.x - a.x) * t / L, y: a.y + (b.y - a.y) * t / L }, q = { x: a.x + (b.x - a.x) * (t + len) / L, y: a.y + (b.y - a.y) * (t + len) / L };
        g.add(segBox(p, q, d, h, color));
      }
      t += len; i++;
    }
  }
}

function bermSegment(a, b, base, top, h, m) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const s = new THREE.Shape([new THREE.Vector2(-base / 2, 0), new THREE.Vector2(base / 2, 0), new THREE.Vector2(top / 2, h), new THREE.Vector2(-top / 2, h)]);
  const geo = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
  geo.translate(0, 0, -L / 2);
  const mesh = new THREE.Mesh(geo, m);
  // Tverrsnittet ligger i x/y; ekstruderingen langs z roteres til segmentets retning.
  mesh.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
  mesh.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
  return shade(mesh);
}
