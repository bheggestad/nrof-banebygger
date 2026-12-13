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
        if (f.rotors) { // rotorsirkler på droneskiva (stiplet, bare pynt)
          x.setLineDash([0.02 * PX, 0.014 * PX]);
          for (const [u, v, r] of f.rotors) { x.beginPath(); x.arc(X(u), Y(v), r * .72 * PX, 0, Math.PI * 2); x.stroke(); }
          x.setLineDash([]);
        }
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
// Lokale akser: x på tvers (+x = førersiden), y opp, z langs bilen (+z = fronten).
const CAR = { L: 5.35, W: 1.95, H: 1.88, zf: 1.74, zr: -1.53, R: .39, track: .81 };
function plateTexture(text) {
  return cachedTex('plate:' + text, () => canvasTex(256, 56, (x, W, H) => {
    x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#151515'; x.lineWidth = 3; x.strokeRect(2, 2, W - 4, H - 4);
    x.fillStyle = '#1d3f9a'; x.fillRect(4, 4, 26, H - 8);
    x.fillStyle = '#ffffff'; x.font = '700 17px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('N', 17, H - 16);
    x.fillStyle = '#151515'; x.font = '700 40px Arial, sans-serif';
    x.fillText(text, (W + 30) / 2, H / 2 + 2);
  }));
}
function vwTexture() {
  return cachedTex('vw', () => canvasTex(128, 128, (x) => {
    x.strokeStyle = '#eef1f3'; x.lineCap = 'butt'; x.lineJoin = 'miter';
    x.lineWidth = 9; x.beginPath(); x.arc(64, 64, 57, 0, Math.PI * 2); x.stroke();
    x.save(); x.beginPath(); x.arc(64, 64, 55, 0, Math.PI * 2); x.clip();
    x.lineWidth = 8;
    x.beginPath(); x.moveTo(38, 10); x.lineTo(64, 66); x.lineTo(90, 10); x.stroke();
    x.beginPath(); x.moveTo(8, 42); x.lineTo(38, 110); x.lineTo(64, 66); x.lineTo(90, 110); x.lineTo(120, 42); x.stroke();
    x.restore();
  }));
}
function letterTexture(text, color) {
  return cachedTex(`letters:${text}:${color}`, () => canvasTex(512, 64, (x, W, H) => {
    x.fillStyle = color; x.textBaseline = 'middle'; x.font = '800 52px Arial, sans-serif';
    const gap = 22, widths = [...text].map((ch) => x.measureText(ch).width);
    let u = (W - widths.reduce((a, b) => a + b, 0) - gap * (text.length - 1)) / 2;
    [...text].forEach((ch, i) => { x.fillText(ch, u, H / 2 + 3); u += widths[i] + gap; });
  }));
}
/** Dekkmønster: lathe-UV går rundt dekket (u) og over profilen (v, slitebanen i midten). */
function treadTexture() {
  return cachedTex('tread', () => canvasTex(512, 64, (x, W, H) => {
    x.fillStyle = '#2b2e31'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#323538'; x.fillRect(0, H * .26, W, H * .48);
    x.fillStyle = '#141618';
    const n = 44, bw = W / n;
    for (let i = 0; i < n; i++) {
      const u = i * bw, o = i % 2 ? 0 : bw * .35;
      x.fillRect(u + o, H * .26, 2.5, H * .16);
      x.fillRect(u + bw * .5, H * .42, 2.5, H * .16);
      x.fillRect(u + bw - o, H * .58, 2.5, H * .16);
    }
    x.fillRect(0, H * .41, W, 2); x.fillRect(0, H * .58, W, 2);
  }));
}
function amarok(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const add = (...ms) => { for (const m of ms) g.add(m); return ms[0]; };
  const DS = THREE.DoubleSide;
  const paint = mat(C.paint, { roughness: .7, metalness: .15 });
  const paintD = mat(C.paint, { roughness: .7, metalness: .15, side: DS });
  const black = mat(C.plastic, { roughness: .82 });
  const gloss = mat('#141618', { roughness: .3, metalness: .25 });
  const glossD = mat('#141618', { roughness: .3, metalness: .25, side: DS });
  const seam = mat('#1a1d1f', { roughness: .9 });
  const inside = mat('#2b2e31', { roughness: .9 });
  const liner = mat('#1e2123', { roughness: .95 });
  const seatM = mat('#3a3d40', { roughness: .95 });
  const chrome = mat('#c9ced2', { roughness: .2, metalness: .9 });
  const alu = mat('#9ea5ac', { roughness: .3, metalness: .75 });
  const steel = mat('#33383d', { roughness: .6, metalness: .3 });
  const red = mat('#b3191e', { roughness: .25, emissive: '#3a0000' });
  const amber = mat('#e8962a', { roughness: .3, emissive: '#2a1400' });
  const lamp = mat('#e4ebee', { roughness: .1, metalness: .5, emissive: '#30363a' });
  const led = mat('#ffffff', { roughness: .3, emissive: '#dfe9ff', emissiveIntensity: .8 });
  const vwMat = mat('#ffffff', { map: vwTexture(), transparent: true, alphaTest: .35, roughness: .3, metalness: .6 });
  const glass = new THREE.MeshStandardMaterial({ color: '#9fb9c6', transparent: true, opacity: .26, roughness: .05, metalness: .1, side: DS, depthWrite: false });
  const tinted = new THREE.MeshStandardMaterial({ color: '#5a6a73', transparent: true, opacity: .42, roughness: .05, metalness: .1, side: DS, depthWrite: false });
  const lens = new THREE.MeshStandardMaterial({ color: '#e3ecf0', transparent: true, opacity: .2, roughness: .02, metalness: .2, side: DS, depthWrite: false });
  const { zf, zr, R } = CAR;

  // Små byggeklosser.
  const poly = (pts, m, ro = 0) => { // plan, konveks flate gjennom 3D-punkter
    const v = [];
    for (let i = 1; i < pts.length - 1; i++) v.push(...pts[0], ...pts[i], ...pts[i + 1]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, m); if (ro) mesh.renderOrder = ro; else shade(mesh); return mesh;
  };
  const rod = (a, b, r, m, seg = 12) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), seg), m);
    mesh.position.copy(A).add(B).multiplyScalar(.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    return shade(mesh);
  };
  const ball = (r, x, y, z, m) => { const b = shade(new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), m)); b.position.set(x, y, z); return b; };
  const cylX = (r, len, x, m, seg = 24) => { const c = shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2), m)); c.position.x = x; return c; };
  const cylZ = (r, len, x, y, z, m, seg = 20) => { const c = shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2), m)); c.position.set(x, y, z); return c; };
  const plane = (pw, ph, m, x, y, z, ry = 0) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), m); p.position.set(x, y, z); p.rotation.y = ry; return p; };
  const ext = (shape, depth, bevel) => new THREE.ExtrudeGeometry(shape, { depth: Math.max(.001, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8 });
  const fx = (pts, z0, z1, m, bevel = 0, holes = []) => { // profil i (x, y), trukket langs z
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const hole of holes) s.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
    const geo = ext(s, z1 - z0, bevel); geo.translate(0, 0, z0 + bevel); return shade(new THREE.Mesh(geo, m));
  };
  const topX = (pts, y0, y1, m, bevel = 0) => { // omriss sett ovenfra (x, z), trukket opp langs y
    const geo = ext(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), y1 - y0, bevel);
    geo.rotateX(-Math.PI / 2); geo.translate(0, y0 + bevel, 0); return shade(new THREE.Mesh(geo, m));
  };
  const logo = (r, x, y, z, ry) => {
    const lg = new THREE.Group();
    lg.add(new THREE.Mesh(new THREE.CircleGeometry(r, 28), gloss));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r), vwMat); f.position.z = .002; lg.add(f);
    lg.position.set(x, y, z); lg.rotation.y = ry; return lg;
  };
  const at = (m, x, y, z) => { m.position.set(x, y, z); return shade(m); };
  const sides = (fn) => { for (const s of [-1, 1]) fn(s); };
  const xs = (s, a, b) => (s > 0 ? [a, b] : [-b, -a]); // x-intervall speilet til riktig side

  // ---- Frontparti: panser og skjermer (sideprofil med hjulbue; profilen er krympet med avrundingen) ----
  const hood = [[1.25, .48], ...arcPts(zf, R, .5, 180, 0, 16), [2.45, .48], [2.57, .52], [2.62, .63], [2.625, 1.0], [2.6, 1.1], [2.49, 1.17], [1.3, 1.275], [1.25, 1.275]];
  add(sideExtrude(hood, -.93, .93, paint, .03));
  const hoodY = (z) => 1.305 - (z - 1.3) * .0902; // panseroverflaten
  sides((s) => {
    add(beam([s * .79, hoodY(1.34) + .003, 1.34], [s * .79, hoodY(2.47) + .003, 2.47], .008, .006, null, seam)); // skjøt panser/skjerm
    add(beam([s * .3, hoodY(1.45), 1.45], [s * .3, hoodY(2.42), 2.42], .11, .026, null, paint)); // preging i panseret
    add(box(.006, .03, .075, null, s * .932, .95, 2.36, amber)); // sideblink
  });
  add(box(1.7, .035, .1, null, 0, 1.285, 1.26, gloss)); // luftinntak under frontruta
  for (const x0 of [.64, -.1]) add(rod([x0, 1.335, 1.205], [x0 - .64, 1.345, 1.2], .007, gloss)); // vindusviskere

  // ---- Grill, VW-merke og lykter ----
  add(box(1.12, .28, .03, null, 0, .8, 2.66, gloss));
  for (const y of [.865, .945, 1.025]) add(box(1.1, .022, .02, null, 0, y, 2.68, chrome));
  add(box(1.14, .014, .022, null, 0, 1.075, 2.672, chrome), box(1.14, .014, .022, null, 0, .792, 2.672, chrome));
  add(logo(.088, 0, .945, 2.696, 0));
  sides((s) => {
    const hl = [[.58, .84], [.9, .875], [.912, 1.07], [.6, 1.085]].map(([x, y]) => [s * x, y]);
    add(fx(hl, 2.625, 2.672, gloss));
    for (const x of [.67, .8]) {
      add(cylZ(.046, .02, s * x, .985, 2.672, lamp));
      add(at(new THREE.Mesh(new THREE.TorusGeometry(.05, .007, 8, 24), chrome), s * x, .985, 2.676));
    }
    add(beam([s * .6, .878, 2.676], [s * .88, .9, 2.676], .012, .008, null, led)); // LED kjørelys
    add(box(.035, .1, .008, null, s * .885, .93, 2.674, amber));
    add(poly(hl.map(([x, y]) => [x, y, 2.684]), lens, 2));
  });

  // ---- Støtfanger foran med tåkelys, inntak, skilt og understellsbeskyttelse ----
  add(topX([[-.925, 2.5], [.925, 2.5], [.925, 2.62], [.86, 2.69], [.55, 2.715], [-.55, 2.715], [-.86, 2.69], [-.925, 2.62]], .52, .8, paint, .01));
  add(topX([[-.9, 2.5], [.9, 2.5], [.9, 2.6], [.84, 2.668], [.5, 2.7], [-.5, 2.7], [-.84, 2.668], [-.9, 2.6]], .29, .52, black, .01));
  add(box(.9, .13, .008, null, 0, .555, 2.727, gloss));
  for (const y of [.585, .625, .66]) add(box(.9, .006, .006, null, 0, y, 2.732, steel));
  add(plane(.52, .11, mat('#ffffff', { map: plateTexture('AB 12345'), roughness: .5 }), 0, .62, 2.737));
  sides((s) => {
    add(cylZ(.046, .02, s * .7, .41, 2.7, lamp));
    add(at(new THREE.Mesh(new THREE.TorusGeometry(.056, .012, 8, 24), gloss), s * .7, .41, 2.705));
  });
  add(beam([0, .31, 2.7], [0, .22, 2.38], .9, .015, null, alu)); // skjold

  // ---- Kabin under vinduslinjen: dører, skjøter, håndtak, stigtrinn ----
  const cabSide = [[1.205, .465], [1.205, 1.295], [-.405, 1.295], [-.405, .465]];
  sides((s) => {
    add(sideExtrude(cabSide, ...xs(s, .87, .93), paint, .015));
    for (const z of [1.17, .1, -.405]) add(box(.004, .81, .006, null, s * .932, .49, z, seam));
    add(box(.004, .006, 1.575, null, s * .932, .5, .383, seam));
    add(box(.01, .016, 5.0, null, s * .935, 1.065, -.07, paint)); // skulderlinje langs hele bilen
    add(box(.02, .022, 1.62, null, s * .915, 1.3, .39, gloss)); // vinduslist
    for (const z of [.3, -.24]) {
      add(box(.004, .06, .19, null, s * .932, 1.09, z, seam));
      add(box(.022, .034, .16, null, s * .942, 1.103, z, gloss));
    }
    add(box(.16, .035, 1.6, null, s * .885, .29, .4, black)); // stigtrinn
    add(box(.16, .006, 1.6, null, s * .885, .325, .4, alu));
    for (const z of [-.2, .4, 1.0]) add(box(.3, .03, .05, null, s * .68, .29, z, steel));
    add(box(.06, .07, .13, null, s * .935, 1.3, 1.1, gloss)); // speilfot
    add(beam([s * .95, 1.35, 1.1], [s * .99, 1.37, 1.12], .04, .06, null, gloss));
    add(box(.085, .17, .22, null, s * 1.015, 1.3, 1.12, paint)); // speilhus
    add(box(.087, .018, .07, null, s * 1.015, 1.295, 1.2, amber));
    add(plane(.07, .14, mat('#202428', { roughness: .1, metalness: .7 }), s * 1.015, 1.385, 1.008, Math.PI));
  });

  // ---- Glassparti: skrå sider (innoverheling), stolper, ruter, tak med takrails ----
  const sx = (y) => .905 - (y - 1.31) * .24;
  sides((s) => {
    const P = (z, y, out = 0) => [s * (sx(y) + out), y, z];
    add(poly([P(1.1, 1.34), P(.16, 1.34), P(.16, 1.775), P(.56, 1.775)], glass, 2));
    add(poly([P(.04, 1.34), P(-.33, 1.34), P(-.31, 1.775), P(.04, 1.775)], tinted, 2));
    add(poly([P(.16, 1.31, .004), P(.04, 1.31, .004), P(.04, 1.81, .004), P(.16, 1.81, .004)], glossD)); // B-stolpe
    add(poly([P(-.33, 1.31, .004), P(-.425, 1.31, .004), P(-.41, 1.81, .004), P(-.31, 1.81, .004)], paintD)); // C-stolpe
    add(poly([P(.585, 1.775, .004), P(-.32, 1.775, .004), P(-.33, 1.81, .004), P(.56, 1.81, .004)], glossD)); // list over rutene
    add(poly([P(1.2, 1.31, .003), P(1.09, 1.31, .003), P(.55, 1.785, .003), P(.62, 1.785, .003)], glossD));
    add(beam([s * .89, 1.3, 1.2], [s * .785, 1.81, .57], .06, .075, null, paint)); // A-stolpe
  });
  add(poly([[-.83, 1.32, 1.19], [.83, 1.32, 1.19], [.745, 1.795, .595], [-.745, 1.795, .595]], glass, 2));
  add(poly([[-.755, 1.77, .63], [.755, 1.77, .63], [.745, 1.795, .595], [-.745, 1.795, .595]], glossD));
  const roofProf = [[-.8, 1.775], [-.795, 1.8], [-.775, 1.83], [-.735, 1.85], [-.62, 1.858], [.62, 1.858], [.735, 1.85], [.775, 1.83], [.795, 1.8], [.8, 1.775]];
  add(fx(roofProf, -.43, .6, paint, .01));
  add(box(1.52, .01, .96, null, 0, 1.762, .08, mat('#7b7d7c', { roughness: 1 }))); // takhimling
  sides((s) => {
    add(box(.03, .014, .86, null, s * .64, 1.866, .05, gloss));
    for (const z of [.43, -.33]) add(box(.04, .01, .07, null, s * .64, 1.858, z, gloss));
  });
  const backHole = [[-.74, 1.36], [.74, 1.36], [.7, 1.76], [-.7, 1.76]];
  add(fx([[-.905, 1.3], [.905, 1.3], [sx(1.81), 1.81], [-sx(1.81), 1.81]], -.445, -.415, paintD, 0, [backHole]));
  add(poly(backHole.map(([x, y]) => [x, y, -.41]), tinted, 2));
  for (const x of [-.25, .25]) add(box(.02, .4, .008, null, x, 1.36, -.407, gloss)); // skyverute
  add(box(.3, .03, .02, null, 0, 1.775, -.455, red)); // bremselys
  add(box(1.8, .86, .03, null, 0, .45, -.43, paint));

  // ---- Interiør: dashbord, skjerm, ratt, midtkonsoll, seter, dørsider ----
  add(box(1.72, .1, 1.62, null, 0, .45, .4, inside));
  add(box(1.72, .4, .32, null, 0, .86, 1.06, inside));
  add(box(1.7, .05, .3, null, 0, 1.24, 1.02, mat('#1c1f22', { roughness: .6 })));
  add(box(.42, .09, .16, null, .42, 1.26, .96, inside)); // instrumenthus
  add(plane(.36, .075, mat('#0d1418', { emissive: '#1b3a4a', emissiveIntensity: .6 }), .42, 1.3, .879, Math.PI));
  for (const x of [.34, .5]) add(at(new THREE.Mesh(new THREE.TorusGeometry(.03, .004, 6, 20), chrome), x, 1.3, .877));
  const scr = box(.25, .15, .02, null, 0, 1.06, .905, mat('#0e1b26', { emissive: '#1c3a55', emissiveIntensity: .7 })); scr.rotation.x = -.15; add(scr);
  for (const x of [-.72, -.13, .13, .72]) add(box(.12, .05, .01, null, x, 1.16, .898, gloss));
  add(box(.22, .25, .75, null, 0, .55, .55, inside));
  add(rod([0, .8, .7], [0, .9, .68], .008, chrome), ball(.025, 0, .915, .68, gloss));
  add(box(.04, .03, .18, null, 0, .8, .4, gloss));
  for (const x of [-.42, .42]) {
    add(box(.5, .12, .5, null, x, .62, .55, seatM));
    for (const b of [-1, 1]) add(box(.07, .06, .48, null, x + b * .22, .74, .55, seatM));
    const back = new THREE.Group(); back.position.set(x, .74, .31); back.rotation.x = -.2;
    back.add(box(.5, .64, .11, null, 0, 0, 0, seatM));
    for (const b of [-1, 1]) back.add(box(.07, .56, .07, null, b * .22, .04, .06, seatM), rod([b * .07, .63, -.01], [b * .07, .77, -.01], .006, chrome));
    back.add(box(.26, .17, .09, null, 0, .76, -.01, seatM));
    add(back);
  }
  add(box(1.52, .12, .44, null, 0, .62, -.08, seatM));
  const rb = new THREE.Group(); rb.position.set(0, .74, -.32); rb.rotation.x = -.15;
  rb.add(box(1.52, .6, .1, null, 0, 0, 0, seatM));
  for (const x of [-.5, 0, .5]) rb.add(box(.24, .14, .08, null, x, .66, 0, seatM), rod([x - .06, .58, 0], [x - .06, .67, 0], .006, chrome), rod([x + .06, .58, 0], [x + .06, .67, 0], .006, chrome));
  add(rb);
  sides((s) => {
    add(box(.03, .42, 1.5, null, s * .855, .8, .4, inside));
    for (const z of [.5, -.12]) add(box(.06, .04, .3, null, s * .83, 1.0, z, seatM));
    add(box(.62, .012, .17, null, s * .4, 1.745, .55, mat('#6d6f6e', { roughness: 1 }))); // solskjerm
  });
  add(box(.22, .055, .02, null, 0, 1.655, .655, gloss), rod([0, 1.7, .655], [0, 1.765, .63], .008, gloss)); // innvendig speil
  // Ratt på førersiden (+x), med VW-merke på navet.
  const wheel = new THREE.Group();
  wheel.add(shade(new THREE.Mesh(new THREE.TorusGeometry(.185, .018, 10, 36), gloss)));
  wheel.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .05, 18).rotateX(Math.PI / 2), gloss)));
  for (const a of [0, 180, 270]) { const sp = box(.17, .03, .02, null, 0, -.015, 0, gloss); sp.rotation.z = a * DEG; sp.position.set(Math.cos(a * DEG) * .095, Math.sin(a * DEG) * .095, 0); wheel.add(sp); }
  wheel.add(logo(.03, 0, 0, -.027, Math.PI));
  wheel.position.set(.42, 1.2, .86); wheel.rotation.x = 25 * DEG;
  add(wheel, beam([.42, 1.19, .89], [.42, 1.05, 1.08], .05, .05, null, gloss));

  // ---- Lasteplan: sider, linet gulv, hjulhus, kantlister, bakluke, baklys ----
  const bedSide = [[-2.675, .5], [-2.62, .45], ...arcPts(zr, R, .47, 180, 0, 16), [-.45, .45], [-.45, 1.27], [-2.675, 1.27]];
  const hump = [[zr + .45, .8], ...arcPts(zr, .42, .58, 48, 132, 12), [zr - .45, .8]];
  add(box(1.62, .03, 2.18, null, 0, .78, -1.555, liner));
  for (let i = 0; i < 9; i++) add(box(.04, .012, 2.1, null, -.72 + i * .18, .81, -1.56, liner));
  sides((s) => {
    add(sideExtrude(bedSide, ...xs(s, .87, .93), paint, .012));
    add(box(.02, .47, 2.18, null, s * .865, .8, -1.555, liner));
    add(sideExtrude(hump, ...xs(s, .57, .865), liner, .02));
    add(box(.085, .025, 2.24, null, s * .885, 1.27, -1.555, gloss));
    for (const z of [-.55, -2.55]) add(box(.02, .05, .05, null, s * .85, .95, z, alu));
    add(box(.07, .65, .05, null, s * .835, .62, -2.645, paint)); // bakre stolpe
    add(box(.13, .4, .04, null, s * .865, .84, -2.665, red));
    add(box(.1, .07, .006, null, s * .865, .96, -2.688, lamp));
    add(box(.1, .06, .006, null, s * .865, 1.04, -2.688, amber));
    add(box(.012, .4, .09, null, s * .935, .84, -2.625, red));
    if (s > 0) add(box(.004, .12, .12, null, .932, .98, -.8, seam), box(.004, .11, .11, null, .934, .985, -.8, paint)); // tanklokk
  });
  add(box(1.74, .49, .05, null, 0, .78, -.47, paint));
  add(box(1.72, .45, .01, null, 0, .81, -.5, liner));
  add(box(1.6, .65, .05, null, 0, .62, -2.645, paint)); // bakluke
  add(box(1.58, .45, .01, null, 0, .8, -2.616, liner));
  add(box(1.6, .02, .06, null, 0, 1.265, -2.645, gloss));
  add(box(1.58, .004, .004, null, 0, 1.18, -2.671, seam), box(1.58, .004, .004, null, 0, .74, -2.671, seam));
  add(box(.24, .05, .02, null, 0, 1.12, -2.675, gloss)); // håndtak
  add(logo(.07, 0, 1.02, -2.672, Math.PI));
  add(plane(.9, .11, mat('#ffffff', { map: letterTexture('AMAROK', '#d4d9dc'), transparent: true, alphaTest: .3, roughness: .35, metalness: .5 }), 0, .89, -2.672, Math.PI));
  // Styling bar bak kabinen.
  sides((s) => {
    const xb = s * .8, xt = s * .76;
    add(rod([xb, 1.285, -.6], [xt, 1.62, -.66], .03, alu), rod([xb, 1.285, -1.12], [xt, 1.62, -.8], .03, alu), rod([xt, 1.62, -.66], [xt, 1.62, -.8], .03, alu));
    add(ball(.03, xt, 1.62, -.66, alu), ball(.03, xt, 1.62, -.8, alu));
    for (const z of [-.6, -1.12]) add(box(.08, .03, .1, null, xb, 1.27, z, gloss));
  });
  add(rod([-.76, 1.62, -.73], [.76, 1.62, -.73], .03, alu));

  // ---- Bak: trinnstøtfanger, skilt, hengerfeste, eksos, reservehjul ----
  add(topX([[-.92, -2.56], [.92, -2.56], [.92, -2.66], [.86, -2.715], [-.86, -2.715], [-.92, -2.66]], .4, .6, alu, .012));
  add(box(.7, .012, .09, null, 0, .6, -2.67, black));
  add(plane(.52, .11, mat('#ffffff', { map: plateTexture('AB 12345'), roughness: .5 }), 0, .5, -2.729, Math.PI));
  add(box(.06, .06, .08, null, 0, .3, -2.74, gloss), rod([0, .33, -2.76], [0, .4, -2.76], .012, steel), ball(.025, 0, .42, -2.76, chrome));
  add(rod([-.55, .27, -.9], [-.55, .27, -2.58], .03, steel), cylZ(.036, .08, -.55, .27, -2.6, alu));
  add(cyl(.36, .36, .2, null, 0, .2, -2.2, 24, mat(C.rubber, { roughness: .95 })));

  // ---- Understell: ramme, aksler, fjærer, tank, skvettlapper, hjulhuskapper ----
  sides((s) => add(box(.12, .14, 5.0, null, s * .5, .3, -.05, steel)));
  add(box(1.18, .45, 1.0, null, 0, .38, 1.8, steel));
  add(rod([-.7, .39, zr], [.7, .39, zr], .045, steel), ball(.13, .1, .39, zr, steel));
  add(rod([-.7, .39, zf], [.7, .39, zf], .04, steel));
  sides((s) => add(box(.07, .04, 1.3, null, s * .52, .42, zr, steel)));
  add(box(.6, .22, .7, null, -.45, .3, -.75, steel));
  for (const zc of [zf, zr]) sides((s) => {
    add(box(.2, .22, .012, null, s * .8, .14, zc - .47, black)); // skvettlapp
    add(sideExtrude([...arcPts(zc, R, .5, 180, 0, 14), ...arcPts(zc, R, .45, 0, 180, 14)], ...xs(s, .6, .9), liner));
    add(box(.02, .5, .96, null, s * .6, .39, zc, liner));
  });

  // ---- Hjul: dekk med mønster, 18" aluminiumsfelg med 5 doble eiker, 6 hjulbolter, bremseskive ----
  const tireProf = [[.245, -.12], [.33, -.132], [.37, -.128], [.386, -.105], [.39, -.06], [.39, .06], [.386, .105], [.37, .128], [.33, .132], [.245, .12]];
  const tireMat = mat('#ffffff', { roughness: .92, map: treadTexture(), bumpMap: treadTexture(), bumpScale: 1.5 });
  const barrel = mat('#5d636a', { roughness: .4, metalness: .7, side: DS });
  const rimDark = mat('#202326', { roughness: .7 });
  for (const zc of [zf, zr]) sides((s) => {
    const wg = new THREE.Group();
    const tire = lathe(tireProf, null, 44, tireMat); tire.rotation.z = Math.PI / 2; wg.add(tire);
    wg.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(.245, .245, .2, 32, 1, true).rotateZ(Math.PI / 2), barrel)), cylX(.232, .01, .02, rimDark, 32), cylX(.17, .018, -.01, steel, 28));
    wg.add(box(.05, .11, .09, null, -.01, .1, -.1, mat('#2a2d31', { roughness: .5 })));
    const lip = new THREE.Mesh(new THREE.TorusGeometry(.238, .011, 8, 40).rotateY(Math.PI / 2), alu); lip.position.x = .1; wg.add(shade(lip));
    for (let i = 0; i < 5; i++) for (const dA of [-7, 7]) {
      const a = (i * 72 + dA) * DEG, sp = box(.018, .18, .03, null, 0, 0, 0, alu);
      sp.position.set(.085, Math.cos(a) * .145, Math.sin(a) * .145); sp.rotation.x = a; wg.add(sp);
    }
    wg.add(cylX(.068, .03, .09, alu, 24));
    for (let i = 0; i < 6; i++) { const n = cylX(.009, .02, .108, chrome, 6), a = (i * 60 + 30) * DEG; n.position.y = Math.cos(a) * .046; n.position.z = Math.sin(a) * .046; wg.add(n); }
    wg.add(cylX(.03, .01, .11, gloss, 20), logo(.026, .116, 0, 0, Math.PI / 2));
    wg.position.set(s * CAR.track, R, zc);
    if (s < 0) wg.scale.x = -1;
    add(wg);
    // Kantete skjermbreddere i sort plast.
    const outer = [[zc + .57, .42], [zc + .53, .76], [zc + .32, .915], [zc - .32, .915], [zc - .53, .76], [zc - .57, .42]];
    add(sideExtrude([...outer, ...arcPts(zc, R, .47, 185, -5, 16)], ...xs(s, .925, .975), black, .008));
  });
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
/** Droneskive: pappskive formet som en drone, hengt i to liner fra en tregalge (stolpe bak, arm fram over midten). */
function droneTarget(o) {
  const { w, d } = dims(o);
  const f = FIGURES.drone, hang = o.hang ?? 1.6, g = new THREE.Group();
  const top = Math.max(1.0, hang + f.h / 2 + .3), pz = -d / 2 + .05;
  // Firkantet fotramme av lekter (stabil, og fyller fotavtrykket i 2D).
  const fw = w * .96, fd = d * .96, t = .06;
  g.add(box(fw, .03, t, C.woodDark, 0, 0, fd / 2 - t / 2), box(fw, .03, t, C.woodDark, 0, 0, -fd / 2 + t / 2));
  g.add(box(t, .03, fd - 2 * t, C.woodDark, fw / 2 - t / 2, 0, 0), box(t, .03, fd - 2 * t, C.woodDark, -fw / 2 + t / 2, 0, 0));
  g.add(box(fw - 2 * t, .03, t, C.woodDark, 0, .03, pz));
  g.add(box(.05, top, .05, C.wood, 0, 0, pz));
  g.add(box(.045, .045, -pz + .03, C.wood, 0, top - .045, pz / 2 + .015));
  g.add(beam([0, top - .35, pz], [0, top - .03, pz + .3], .03, .022, C.wood)); // skråstag
  // Tverrlekt ytterst på armen, og to liner ned til de øvre rotorene.
  const ly = top - .045;
  g.add(box(f.w * .8, .035, .04, C.wood, 0, ly - .035, 0));
  const plate = figurePlate('drone', o.color === 'green' ? 'green' : 'brown', false);
  plate.position.set(0, hang - f.center, .025); g.add(plate);
  for (const [u, v, r] of f.rotors.filter(([, v]) => v > f.center)) {
    const y0 = hang - f.center + v + r * .85;
    g.add(box(.004, ly - .035 - y0, .004, '#202326', u, y0, .025));
  }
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
// ---------- Våpen som utstyr (uten magasin, liggende på siden) ----------
// Bygges i millimeter sett fra høyre side: x = mot munningen, y = opp, z = mot høyre side.
// Deretter legges våpenet på venstre side (høyre side og utkastet opp) og skaleres til fotavtrykket.
const gunMats = () => ({
  alu: mat('#1d2023', { roughness: .42, metalness: .55 }),
  poly: mat('#222427', { roughness: .78, metalness: .04 }),
  steel: mat('#2a2d30', { roughness: .34, metalness: .72 }),
  light: mat('#45494d', { roughness: .3, metalness: .75 }),
  rubber: mat('#141516', { roughness: .95 }),
  hole: mat('#070808', { roughness: 1 }),
});
/** Profil (mm) ekstrudert med avfaset kant. holes: hull i profilen (f.eks. avtrekkerbøylen). */
function gx(pts, dz, m, bev = 1.2, zc = 0, holes = []) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const hp of holes) sh.holes.push(new THREE.Path(hp.map(([x, y]) => new THREE.Vector2(x, y))));
  const core = Math.max(.2, dz - 2 * bev);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: core, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev * .8, bevelSegments: 2, curveSegments: 6 });
  geo.translate(0, 0, zc - core / 2);
  return shade(new THREE.Mesh(geo, m));
}
/** Boks fra x0–x1, y0–y1 (mm), tykkelse dz sentrert i zc. */
const gb = (x0, x1, y0, y1, dz, m, zc = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, dz), m); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, zc); return shade(b); };
/** Sylinder langs x (løp, bufferrør) eller langs z (stifter, knapper). */
const gxc = (r, x0, x1, y, m, zc = 0, seg = 20) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, x1 - x0, seg), m); c.rotation.z = Math.PI / 2; c.position.set((x0 + x1) / 2, y, zc); return shade(c); };
const gzc = (r, x, y, z0, z1, m, seg = 14) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, z1 - z0, seg), m); c.rotation.x = Math.PI / 2; c.position.set(x, y, (z0 + z1) / 2); return shade(c); };
/** Picatinny-skinne: sokkel og tenner med 10 mm deling. */
function picatinny(g, x0, x1, y, m) {
  g.add(gb(x0, x1, y, y + 4, 21, m));
  for (let x = x0 + 3; x + 5.3 <= x1 - 2; x += 10) g.add(gb(x, x + 5.3, y + 4, y + 8, 21, m));
}
/** Legg våpenet på siden og skaler det til objektets mål (w langs løpet, d på tvers, h tykkelse). */
function layGun(gun, o) {
  const { w, d, h } = dims(o);
  gun.scale.setScalar(.001);
  gun.rotation.x = -Math.PI / 2; // høyre side (+z) opp, oversiden mot lokal −y
  gun.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(gun), size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  gun.position.set(-c.x, -bb.min.y, -c.z);
  const lay = new THREE.Group(); lay.add(gun);
  lay.scale.set(w / size.x, h / size.y, d / size.z);
  return new THREE.Group().add(lay);
}

/** AR-15 (M4-type: sammenskjøvet kolbe, 16" løp, frittflytende M-LOK-handguard, sammenfelte sikter). Ingen magasin. */
function arRifle(o) {
  const M = gunMats(), g = new THREE.Group(), Y = 10; // løpets akse
  // Kolbe (polymer) med gummi-kolbeplate
  g.add(gx([[0, 26], [12, 28], [180, 20], [188, 14], [188, -12], [150, -22], [62, -70], [20, -110], [0, -112]], 38, M.poly, 2));
  g.add(gb(-6, 2, -114, 28, 40, M.rubber));
  g.add(gb(70, 120, -38, -30, 39, M.hole)); // utsparing i kolben
  g.add(gxc(15, 60, 222, Y, M.alu), gxc(17.5, 213, 222, Y, M.alu, 0, 10)); // bufferrør og låsemutter
  // Undre låskasse
  g.add(gx([[220, -2], [420, -2], [420, -9], [412, -17], [226, -17], [220, -10]], 22, M.alu, 1));
  for (const [x, y] of [[232, -8], [414, -8]]) g.add(gzc(3.2, x, y, -12.2, 12.2, M.alu));
  g.add(gzc(5.5, 262, -8, -12.8, -11, M.alu), gb(256, 278, -10, -6, 1.6, M.alu, -13.2)); // sikringsvelger
  g.add(gzc(4.2, 333, -11, 11, 13.6, M.alu)); // magasinutløser
  g.add(gb(316, 326, -13, 1, 3, M.alu, -12.4)); // bolt catch
  // Pistolgrep, avtrekkerbøyle og avtrekker
  g.add(gx([[252, -17], [296, -17], [292, -34], [285, -60], [275, -95], [266, -120], [246, -124], [236, -118], [244, -80], [250, -40], [246, -22]], 28, M.poly, 2));
  g.add(gb(286, 330, -47, -43, 10, M.alu));
  g.add(gx([[304, -17], [310, -17], [312, -28], [309, -38], [305, -40], [306, -30]], 5, M.steel, .5));
  // Tom magasinbrønn: vegger og utvidet kant, åpen nedover
  g.add(gb(326, 330, -80, -17, 26, M.alu), gb(400, 404, -80, -17, 26, M.alu));
  for (const s of [-1, 1]) g.add(gb(326, 404, -80, -17, 3, M.alu, s * 11.5), gb(323, 407, -83, -78, 3, M.alu, s * 13.5));
  g.add(gb(323, 330, -83, -78, 30, M.alu), gb(400, 407, -83, -78, 30, M.alu));
  g.add(gb(330, 400, -19, -17.5, 20, M.hole));
  // Øvre låskasse med utkastport (åpen, sluttstykket synlig), hylsedeflektor og forward assist
  g.add(gx([[220, -2], [410, -2], [410, 24], [226, 24], [220, 18]], 24, M.alu, 1));
  g.add(gb(298, 360, 3, 18, 1, M.hole, 12.3), gb(304, 352, 6, 15, 1, M.light, 12.7));
  g.add(gb(282, 294, 12, 22, 6, M.alu, 14));
  g.add(gxc(7, 238, 264, 14, M.alu, 14.5, 14), gxc(8, 232, 239, 14, M.alu, 14.5, 14));
  picatinny(g, 222, 410, 24, M.alu);
  g.add(gb(206, 222, 18, 26, 18, M.alu), gb(206, 213, 17, 27, 42, M.alu)); // ladehåndtak
  // Handguard (M-LOK) med skinne på toppen og spor på sidene
  g.add(gx([[410, -22], [716, -20], [720, -16], [720, 20], [716, 24], [410, 24]], 46, M.alu, 2));
  picatinny(g, 410, 718, 24, M.alu);
  for (const x of [440, 490, 540, 590, 640, 680]) for (const s of [-1, 1]) g.add(gb(x, x + 30, -4, 4, .6, M.hole, s * 23.3));
  for (const x of [450, 530, 610]) g.add(gb(x, x + 30, -22.4, -21.6, 9, M.hole));
  // Sammenfelte reservesikter
  g.add(gb(228, 250, 32, 40, 21, M.alu), gb(694, 714, 32, 40, 21, M.alu));
  // Løp, flammedemper (A2) og munning
  g.add(gxc(8.5, 716, 800, Y, M.steel));
  g.add(gxc(11, 800, 852, Y, M.steel));
  for (const z of [-5, 0, 5]) g.add(gb(810, 842, Y + 10.4, Y + 11.2, 2.2, M.hole, z));
  g.add(gxc(3.6, 851, 853.2, Y, M.hole, 0, 12));
  return layGun(g, o);
}

/** Polymerpistol (slagstift): sleide med riller, sikter, skinne, avtrekkerbøyle og tom magasinbrønn. */
function pistolModel(o) {
  const M = gunMats(), g = new THREE.Group(), Y = 18;
  const slide = mat('#1a1c1e', { roughness: .4, metalness: .6 }), frame = mat('#25272a', { roughness: .82 });
  // Sleide med bakre griperiller, utkastport (kammeret synlig) og sikter
  g.add(gx([[0, 4], [186, 4], [186, 28], [181, 33], [5, 33], [0, 29]], 25.5, slide, 1));
  for (let i = 0; i < 8; i++) g.add(gb(8 + i * 4.5, 10 + i * 4.5, 8, 30, 26.3, M.hole));
  g.add(gb(92, 138, 26, 33.3, 11, M.light, 6));
  g.add(gb(14, 24, 33, 39, 7, slide, -6.5), gb(14, 24, 33, 39, 7, slide, 6.5), gb(174, 180, 33, 38.5, 3.5, slide));
  g.add(gxc(6.5, 185.4, 186.6, Y, M.light, 0, 16), gxc(4.5, 186.4, 187.2, Y, M.hole, 0, 12));
  // Ramme: skinne under løpet, ramme bak, grep (vinklet), avtrekkerbøyle
  g.add(gx([[66, 4], [184, 4], [184, -4], [178, -10], [118, -11], [110, -6], [66, -6]], 26, frame, 1));
  for (const x of [140, 156, 170]) g.add(gb(x, x + 6, -11.6, -10, 18, M.hole));
  g.add(gx([[-10, 3], [66, 3], [66, -6], [60, -8], [58, -20], [50, -44], [42, -70], [36, -92], [-20, -94], [-24, -88], [-12, -40], [-8, -26], [-16, -10], [-18, -4]], 30, frame, 1.5));
  g.add(gx([[-4, -32], [46, -36], [40, -62], [34, -84], [-14, -86], [-10, -54]], 30.8, mat('#1c1e20', { roughness: 1 }), .3)); // grepsflater
  g.add(gb(-16, 32, -95.2, -92.5, 20, M.hole)); // tom magasinbrønn i bunnen av grepet
  g.add(gx([[60, -8], [112, -6], [114, -10], [110, -30], [98, -38], [66, -40], [58, -30], [58, -20]], 14, frame, 1, 0,
    [[[66, -10], [106, -9], [103, -28], [95, -33], [70, -34], [64, -26]]]));
  g.add(gx([[80, -8], [86, -8], [87, -18], [84, -28], [80, -30], [81, -18]], 6, M.poly, .5));
  g.add(gb(81.6, 83.4, -26, -14, 7, M.hole)); // sikring i avtrekkeren
  g.add(gb(56, 76, -2, 2, 1.5, slide, -14.6)); // sleidestopp
  g.add(gb(60, 67, -14, -8, 31, frame)); // magasinutløser
  g.add(gb(80, 90, -1, 3, 30, slide)); // demonteringsspak
  return layGun(g, o);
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
  propRifle: arRifle, propPistol: pistolModel,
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
