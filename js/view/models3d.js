// 3D-modeller bygget fra katalogmålene. Lokalt: x = bredde, z = dybde (front mot +z), y = opp.
// Alle modeller holder seg innenfor fotavtrykket w × d (sentrert i origo), slik at 3D stemmer med 2D.
import * as THREE from 'three';
import { CATALOG, dims, figureBoard, variantKey, tintOf, GUN_PROFILES, PANEL_FEET, GLOCK, pistolOpts } from '../core/catalog.js';
import { FIGURES, FIG_COLORS, BOARD_T, BOARD_Z, stadium, ringLabels } from '../core/figures.js';
import { barricadeProfile, popperProfile, panelOpenings } from '../core/shapes.js';
import { segmentsOf } from '../core/stage.js';
import { trackParts, holderPositions, tapePosts, fencePosts, trackBerm, frontSign, offsetPolyline } from '../core/track.js';
import { photo, gravelMaterial } from './photo.js';

const DEG = Math.PI / 180;

// ---------- Materialer og teksturer ----------
const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts, (k, v) => (v && v.isTexture ? v.uuid : v));
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts }));
  return matCache.get(key);
}

const C = {
  wood: '#d9bf8f', woodDark: '#a5834f', ply: '#cdb183', film: '#4c403a', steel: '#e8b21c', iron: '#3b4249', red: '#d22b30',
  blue: '#2552a1', rubber: '#1f2326', sand: '#c6af7b', olive: '#56603f', orange: '#e36a27',
  paint: '#59634a', track: '#3f6b3a', concrete: '#b3b0a8', plastic: '#2f3236',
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

// Fotoflater (UV i meter): kryssfinér i hele plater, malte stående bord og betong.
const plyMat = (color = C.ply, opts = {}) => mat(color, { map: photo('finer.webp', { repeat: [1 / 1.22, 1 / 2.44], offset: [.5, 0] }), roughness: .82, ...opts });
const paintedBoards = (color) => mat(color, { map: photo('bord.webp', { repeat: [1 / 1.2, 1 / 1.2] }), normalMap: photo('bord-n.webp', { data: true, repeat: [1 / 1.2, 1 / 1.2] }), normalScale: new THREE.Vector2(.8, .8), roughness: .62 });
const concreteMat = (color = C.concrete) => mat(color, { map: photo('betong.webp', { repeat: [1 / 2.4, 1 / 2.4] }), roughness: .92 });
/** Tømmer: lekter og bord får ved med årer langs lengden (UV fra timberUV). */
const timber = (color, opts = {}) => { const m = mat(color, { map: photo('lekt.webp'), roughness: .8, ...opts }); m.userData.timber = true; return m; };
/** UV på en boks (bredde, høyde, dybde) i meter: årene følger den lengste siden. Utsnittet varierer med k, så lekter ikke blir like. */
let timberN = 0;
function timberUV(geo, w, h, d) {
  const uv = geo.attributes.uv, k = (timberN = (timberN + 1) % 97) * .37, dim = [w, h, d], long = dim.indexOf(Math.max(...dim));
  // Sidene i BoxGeometry: ±x (d × h), ±y (w × d), ±z (w × h), fire hjørner hver.
  const faces = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]];
  faces.forEach(([a, b], f) => {
    for (let i = f * 4; i < f * 4 + 4; i++) {
      const u = uv.getX(i) * dim[a], v = uv.getY(i) * dim[b];
      const along = b === long ? v : u, across = b === long ? u : v;
      uv.setXY(i, along / 2 + k, across / .16 + k * 1.7);
    }
  });
  return geo;
}
const WOODS = new Set();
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
WOODS.add(C.wood).add(C.woodDark);
function shade(m) { m.castShadow = true; m.receiveShadow = true; return m; }
function box(w, h, d, color, x = 0, y = 0, z = 0, m) {
  const geo = new THREE.BoxGeometry(Math.max(w, .002), Math.max(h, .002), Math.max(d, .002));
  const wood = m ? m.userData.timber : WOODS.has(color);
  if (wood) timberUV(geo, w, h, d);
  const mesh = new THREE.Mesh(geo, m || (wood ? timber(color) : mat(color)));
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
  const L = A.distanceTo(B), geo = new THREE.BoxGeometry(t, L, u), wood = m ? m.userData.timber : WOODS.has(color);
  if (wood) timberUV(geo, t, L, u);
  const mesh = new THREE.Mesh(geo, m || (wood ? timber(color) : mat(color)));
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
/**
 * Profil i (z, y)-planet ekstrudert langs x fra x0 til x1 (sideprofiler på bil o.l.).
 * bevel runder av kantene. opt.seg: antall ledd i avrundingen; opt.offset: flytter profilen (negativ = avrundingen gjør den ikke større).
 */
function sideExtrude(pts, x0, x1, m, bevel = 0, opt = {}) {
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const depth = Math.max(.001, x1 - x0 - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: opt.seg || 2, bevelOffset: opt.offset || 0, curveSegments: 10 });
  g.rotateY(-Math.PI / 2); // (z, y, d) → x = -d
  g.translate(x1 - bevel, 0, 0);
  return shade(new THREE.Mesh(g, m));
}
/** Rett strek (tynn boks) mellom to punkter i et vertikalt plan (x, y) ved gitt z. */
function stroke2(a, b, z, color, t = .018, dz = t) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + t, t, dz), mat(color));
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
  // ExtrudeGeometry legger bakside og forside i samme gruppe (bakside først). Forsiden får trykket som eget materiale,
  // i stedet for et ekstra lag oppå – to lag så tett gir blafring (z-fighting) på avstand.
  const [caps, walls] = geo.groups, half = caps.count / 2;
  geo.clearGroups();
  geo.addGroup(0, half, 0); geo.addGroup(half, half, 2); geo.addGroup(walls.start, walls.count, 1);
  // Litt egenlys på trykket, så hvit NS og papp får riktig farge også i skrått lys.
  const tex = figureTexture(kind, colorKey, cross);
  const back = mat(col.back, { roughness: .95 });
  const front = mat('#ffffff', { map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: colorKey === 'ns' ? .42 : .22, roughness: .92 });
  g.add(shade(new THREE.Mesh(geo, [back, back, front])));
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
/**
 * Gul sprøytemalt stålflate: ujevn tone der den er overmalt mellom skytterne, og blysprut (grå kjerne med stråler)
 * der kuler har truffet. Teksturen dekker hele flaten (UV 0–1); Wp × Hp følger flatens sideforhold.
 */
function steelPaintTexture(Wp = 256, Hp = 256, seed = 5, hits = 9) {
  return cachedTex(`steelpaint:${Wp}:${Hp}:${seed}:${hits}`, () => canvasTex(Wp, Hp, (x, W, H) => {
    x.fillStyle = C.steel; x.fillRect(0, 0, W, H);
    const r = rng(seed), M = Math.min(W, H);
    for (let i = 0; i < 6; i++) {
      const cx = r() * W, cy = r() * H, R = (.2 + r() * .3) * M, c = r() < .5 ? '255,216,80' : '206,152,18';
      const gr = x.createRadialGradient(cx, cy, 0, cx, cy, R);
      gr.addColorStop(0, `rgba(${c},.4)`); gr.addColorStop(1, `rgba(${c},0)`);
      x.fillStyle = gr; x.fillRect(0, 0, W, H);
    }
    speckle(x, W, H, Math.round(W * H / 60), seed + 1, .05, .07);
    x.lineCap = 'round';
    for (let i = 0; i < hits; i++) {
      const cx = W * (.14 + r() * .72), cy = H * (.14 + r() * .72), s = M * (.018 + r() * .02);
      x.strokeStyle = 'rgba(160,162,165,.85)';
      for (let j = 0, n = 9 + Math.floor(r() * 9); j < n; j++) {
        const a = r() * Math.PI * 2, L = s * (1.5 + r() * 2.8);
        x.lineWidth = .6 + r() * 1.8;
        x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * L, cy + Math.sin(a) * L); x.stroke();
      }
      x.fillStyle = '#a6a9ac'; x.beginPath(); x.ellipse(cx, cy, s, s * (.75 + r() * .3), r() * 3, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#5b5f63'; x.beginPath(); x.arc(cx, cy, s * .42, 0, Math.PI * 2); x.fill();
    }
  }));
}
const steelMat = (tex) => mat('#ffffff', { map: tex || steelPaintTexture(), roughness: .5, metalness: .15 });
/** Mørkt, umalt jern med litt overflaterust (stativ, føtter, hengsler). */
function ironMat() {
  const t = cachedTex('iron', () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = '#4b5157'; x.fillRect(0, 0, W, H);
    speckle(x, W, H, 520, 3, .2, .06);
    const r = rng(14);
    for (let i = 0; i < 16; i++) { x.fillStyle = `rgba(${120 + r() * 30},${66 + r() * 20},34,${.15 + r() * .25})`; x.beginPath(); x.ellipse(r() * W, r() * H, 2 + r() * 9, 1 + r() * 5, r() * 3, 0, Math.PI * 2); x.fill(); }
  }, true));
  return mat('#ffffff', { map: t, roughness: .62, metalness: .45 });
}
const ironBox = (w, h, d, x = 0, y = 0, z = 0) => box(w, h, d, null, x, y, z, ironMat());
/** Sekskantet boltehode (akse langs y). */
const boltHead = (x, y, z) => cyl(.011, .011, .008, null, x, y, z, 6, ironMat());
/** To føtter av vinkeljern langs skuddretningen og en tverrligger. */
function steelStand(g, w, d) {
  for (const s of [-1, 1]) {
    const fx = s * w * .36;
    g.add(ironBox(.045, .006, d * .95, fx, 0, 0), ironBox(.006, .04, d * .95, fx + s * .0195, 0, 0));
  }
  g.add(ironBox(w * .8, .035, .04, 0, 0, -.05));
}
/** Rund eller firkantet stålplate på stativ, vippet litt framover så blyspruten går ned i bakken. */
function steelPlate(o, round) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const face = Math.min(w, h * .85), low = h - face, mount = low + face * .3;
  steelStand(g, w, d);
  g.add(ironBox(.04, mount - .01, .04, 0, .035, -.05));
  for (const s of [-1, 1]) g.add(beam([0, .035, -.05 + s * .07], [0, .16, -.05 + s * .021], .008, .03, null, ironMat()));
  g.add(ironBox(.11, .05, .042, 0, mount - .025, -.027));
  for (const s of [-1, 1]) { const b = boltHead(s * .035, 0, 0); b.rotation.x = Math.PI / 2; b.position.set(s * .035, mount, -.052); g.add(b); }
  const p = new THREE.Group();
  p.position.set(0, mount, 0); p.rotation.x = 8 * DEG;
  if (round) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(face / 2, face / 2, .012, 48), steelMat(steelPaintTexture(256, 256, 5, 8)));
    m.rotation.x = Math.PI / 2; m.position.set(0, low + face / 2 - mount, 0);
    p.add(shade(m));
  } else p.add(box(face, face, .012, null, 0, low - mount, 0, steelMat(steelPaintTexture(256, 256, 11, 9))));
  g.add(p);
  return g;
}
function popper(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), face = h * .93;
  g.add(ironBox(w * .9, .02, d * .9));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(boltHead(sx * w * .37, .02, sz * d * .37));
  for (const sx of [-1, 1]) g.add(ironBox(.012, .085, .06, sx * w * .2, .02, 0));
  const hinge = cyl(.016, .016, w * .36, null, 0, 0, 0, 16, ironMat()); hinge.rotation.z = Math.PI / 2; hinge.position.set(0, .085, 0); g.add(hinge);
  const b = board(popperProfile, w, face, .012, null, [], steelMat(steelPaintTexture(128, 352, 8, 7)));
  const pos = b.geometry.attributes.position, uv = b.geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + .5, pos.getY(i) / face);
  b.position.y = h - face;
  g.add(b);
  g.add(beam([0, .02, -d * .42], [0, .32, -.012], .03, .03, null, ironMat()));
  return g;
}

function swinger(o, n, isSteel) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), pivot = h * .52;
  g.add(ironBox(w, .04, .06));
  for (const s of [-1, 1]) g.add(ironBox(.06, .04, d * .96, s * (w / 2 - .03), 0, 0));
  g.add(ironBox(.07, pivot, .07, 0, .04, 0));
  const axle = cyl(.025, .025, .14, null, 0, 0, 0, 16, ironMat()); axle.rotation.x = Math.PI / 2; axle.position.set(0, pivot, .05); g.add(axle);
  const xs = n === 2 ? [-w * .26, w * .26] : [0];
  const colorKey = o.color === 'green' ? 'green' : 'brown';
  for (const x of xs) {
    g.add(beam([0, pivot, .1], [x, h * (isSteel ? .74 : .6), .1], .035, .035, null, ironMat()));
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

/** Malte stålplater med treffmerker (Mikke Mus-svinger). */
function hitPaintTexture() {
  return cachedTex('hitpaint', () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = '#d22b30'; x.fillRect(0, 0, W, H);
    const r = rng(77);
    for (let i = 0; i < 26; i++) { x.fillStyle = r() < .6 ? 'rgba(40,32,34,.85)' : 'rgba(150,150,150,.8)'; x.beginPath(); x.ellipse(r() * W, r() * H, 3 + r() * 8, 2 + r() * 6, r() * 3, 0, Math.PI * 2); x.fill(); }
    speckle(x, W, H, 300, 9, .1, .06);
  }));
}
/**
 * Mikke Mus med popper (etter bilde). Grått stativ med fire bein og stolpe med lagerhus øverst. Svingarmen er symmetrisk:
 * et nav med to like armer til to like store runde stålplater («ørene»), og en vektstang med lodd rett motsatt.
 * Modellen står spent: loddet hviler på en trestolpe på +x-siden (mot popperen), platene henger ut på −x-siden.
 * Popperen drar trestolpen vekk med snoren, loddet faller og platene svinger opp. Speilvendes mot popperen (stage.pose).
 */
function mickeySwinger(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), m = new THREE.Group(); // m bygges i nominelle mål (1,45 × 0,58 × 1,2 m) og skaleres til fotavtrykket
  const grey = mat('#b4b9be', { roughness: .55, metalness: .35 });
  const dark = mat('#7d8388', { roughness: .5, metalness: .4 });
  const paint = mat('#ffffff', { map: hitPaintTexture(), roughness: .6, metalness: .2 });
  const edge = mat('#8f1d1d', { roughness: .6 });
  const wood = mat('#c9a34a', { roughness: .8 });
  const rodM = (a, b, r, mt) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b); const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, A.distanceTo(B), 10), mt); c.position.copy(A).add(B).multiplyScalar(.5); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()); return shade(c); };
  const alongZ = (geo) => geo.rotateX(Math.PI / 2);
  const at = (mm, x, y, z) => { mm.position.set(x, y, z); return shade(mm); };
  // Stativ: fire bein i X ut mot hjørnene av fotavtrykket, stolpe og lagerhus.
  for (const a of [45, 135, 225, 315]) {
    const r = a * DEG, ex = Math.sign(Math.cos(r)) * .58, ez = Math.sign(Math.sin(r)) * .26;
    m.add(beam([0, .03, 0], [ex, .02, ez], .045, .03, null, grey), box(.07, .015, .07, null, ex, 0, ez, grey));
  }
  m.add(box(.065, .84, .065, null, 0, .02, 0, grey), box(.16, .14, .16, null, 0, .84, 0, grey));
  const PY = .91, PZ = .1; // akselen stikker fram foran lagerhuset
  const axle = shade(new THREE.Mesh(alongZ(new THREE.CylinderGeometry(.025, .025, .06, 14)), dark)); axle.position.set(0, PY, .11); m.add(axle);
  // Svingarmen i spent stilling: loddet peker mot +x (litt opp), ørene ligger symmetrisk om motsatt retning.
  const arm = new THREE.Group(); arm.position.set(0, PY, PZ + .05);
  const WA = 12, HALF = 28, L = .55, R = .15; // vinkel til loddet, halv vinkel mellom ørene, armlengde, plateradius
  const dir = (deg) => [Math.cos(deg * DEG), Math.sin(deg * DEG)];
  const hub = shade(new THREE.Mesh(alongZ(new THREE.CylinderGeometry(.085, .085, .016, 28)), grey)); arm.add(hub);
  arm.add(at(new THREE.Mesh(new THREE.SphereGeometry(.02, 10, 8), dark), 0, 0, .01));
  for (const s of [-1, 1]) {
    const [cx, cy] = dir(180 + WA + s * HALF);
    arm.add(beam([cx * .04, cy * .04, 0], [cx * (L - R * .5), cy * (L - R * .5), 0], .075, .016, null, grey)); // flat arm
    for (const k of [.15, .3]) arm.add(at(new THREE.Mesh(new THREE.SphereGeometry(.016, 8, 6), dark), cx * k, cy * k, .01));
    // Rund stålplate, malt forside med treffmerker (begge like store).
    const disc = new THREE.Mesh(alongZ(new THREE.CylinderGeometry(R, R, .012, 40)), [edge, paint, paint]);
    arm.add(at(disc, cx * L, cy * L, .016));
  }
  // Vektstang bakover/ut til trestolpen, med loddet (hvit hylse med oransje ende) som hviler oppå stolpen.
  const PX = .66, [wx, wy] = dir(WA), end = [PX, PX * wy / wx, -(PZ + .05)];
  arm.add(rodM([0, 0, 0], end, .016, grey));
  const v = new THREE.Vector3(...end).normalize();
  const weight = shade(new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .11, 20), mat('#eeeeea', { roughness: .5 })));
  weight.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v); weight.position.set(...end); arm.add(weight);
  const cap = new THREE.Mesh(new THREE.CircleGeometry(.05, 18), mat('#e36a27', { roughness: .5 }));
  cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v); cap.position.copy(v.clone().multiplyScalar(.0565).add(new THREE.Vector3(...end))); arm.add(cap);
  m.add(arm);
  // Trestolpen under loddet, med snorfeste (mot popperen).
  const postTop = PY + end[1] - .055;
  m.add(box(.045, postTop, .045, null, PX, 0, 0, wood), box(.025, .05, .03, null, PX + .034, .27, 0, dark));
  m.scale.set(w / 1.45, h / 1.2, d / .58);
  g.add(m);
  return g;
}
// ---------- Oppsett ----------
function limit(o) {
  const { w, d, h } = dims(o);
  // Stort, kvadratisk skilt (bredden w, 0,9 × 0,9 m), så V og H synes godt på avstand. Ramme som fot under stolpen.
  const g = new THREE.Group(), s = Math.min(w, h * .7);
  const zf = d / 2 - .045;
  g.add(box(w * .95, .04, .09, C.woodDark, 0, 0, -zf), box(w * .95, .04, .09, C.woodDark, 0, 0, zf), box(.09, .04, d * .95, C.woodDark, 0, .04, 0));
  g.add(box(.06, h - .02, .06, C.wood, 0, 0, -.045));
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
/** Støttebein på frittstående paneler (2D tegner samme flate, PANEL_FEET dyp). */
function panelFeet(g, w, d) {
  for (const s of [-1, 1]) {
    const x = s * w * .4;
    g.add(box(.07, .05, PANEL_FEET, C.woodDark, x, 0, 0));
    g.add(beam([x, .05, -.18], [x, .55, -d / 2 - .012], .045, .03, C.woodDark));
  }
}

function barricade(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  // Brun, filmbelagt kryssfinér med lyse kanter der platen er skåret (som på Ulven).
  const plate = board(barricadeProfile.outline, w, h, d, null, barricadeProfile.holes, plyMat(C.film, { roughness: .55 }));
  plate.material = [plate.material, mat('#a98a5f', { roughness: .9 })];
  g.add(plate);
  panelFeet(g, w, d);
  for (const id of o.openings || []) {
    const mark = barricadeProfile.marks[id];
    if (!mark) continue;
    const pts = mark.pts.map(([u, v]) => [u * w, v * h]);
    if (mark.closed) pts.push(pts[0]);
    // Rød maling på begge sider av platen (tynt lag rett utenpå finéren).
    for (const z of [d / 2 + .0025, -d / 2 - .0025]) for (let i = 1; i < pts.length; i++) g.add(stroke2(pts[i - 1], pts[i], z, C.red, .03, .004));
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
    g.add(shade(new THREE.Mesh(geo, plyMat())));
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

/**
 * Grønnmalt skytebukk som på Ulven: A-bukk i hver ende (bena spriker forover/bakover), topplanke med høy
 * forkant, hylle i halv høyde og to brede bord derfra og ned til bakken. Tverrlekt mellom de bakre bena.
 */
function bench(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const painted = (c) => mat(c, { map: photo('betong.webp', { repeat: [.6, .6] }), roughness: .6 }); // dekkende maling, litt slitt
  const top3 = painted('#2b6a52'), leg = painted('#235843'), board = painted('#27634c');
  const top = .035, legW = .045, legD = .07, lx = w / 2 - .07, hTop = h - top;
  const foot = Math.max(.08, d / 2 - legD / 2), head = .03;
  const zf = (y) => foot + (head - foot) * (y / hTop); // senterlinjen i forbena ved høyde y (bakbena speilvendt)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(beam([sx * lx, 0, sz * foot], [sx * lx, hTop, sz * head], legW, legD, null, leg));
  // Topplanke og skjørt rett under forkanten.
  g.add(box(w + .06, top, .15, null, 0, hTop, 0, top3));
  const apron = Math.max(.08, h * .2);
  g.add(box(w - .02, apron, .022, null, 0, hTop - apron - .002, .075 - .016, board));
  // Hylle i halv høyde, båret av en tverrlekt i hver A-bukk (utenpå bena).
  const ys = h * .5, zs = zf(ys) + legD / 2;
  g.add(box(w + .02, .025, .15, null, 0, ys, zs + .045, board));
  for (const sx of [-1, 1]) {
    const yb = ys - .047, zb = zf(yb) + legD / 2;
    g.add(box(.035, .045, 2 * zb + .1, null, sx * (lx + legW / 2 + .0195), yb, .05, leg));
  }
  // To brede bord nederst på forsiden, lagt på skrå langs forbena.
  const off = legD / 2 + .011 + .002;
  const yTop = ys - .012, yMid = (.04 + yTop) / 2;
  for (const [y0, y1] of [[.04, yMid - .003], [yMid + .003, yTop]]) {
    if (y1 - y0 < .05) continue;
    g.add(beam([0, y0, zf(y0) + off], [0, y1, zf(y1) + off], w - .02, .022, null, board));
  }
  // Tverrlekt mellom bakbena.
  g.add(box(2 * lx + .01, .07, .03, null, 0, .12, -zf(.155), leg));
  return g;
}
// Bord og stol i heltre (furu/bjørk) med årer. Delene som møtes er felt inn i hverandre, så ingen flater ligger oppå hverandre.
const FURN = { top: '#c9a372', frame: '#a8784a', seat: '#b98d5e', legs: '#8f6640' };
Object.values(FURN).forEach((c) => WOODS.add(c));
function furniture(o, chair) { return chair ? chairModel(o) : tableModel(o); }
/** Bord: plate av planker med smale fuger, zarge (ramme) 12 mm inn fra beina, fire bein og sprosser nede (H-form). */
function tableModel(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const t = Math.min(.032, h * .1), n = Math.max(3, Math.round(d / .14)), gap = .004, pw = (d - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) g.add(box(w, t, pw, FURN.top, 0, h - t, -d / 2 + pw / 2 + i * (pw + gap)));
  const hl = h - t, ins = Math.min(.05, w * .08, d * .08), leg = Math.min(.055, w * .12, d * .12);
  const lx = w / 2 - ins - leg / 2, lz = d / 2 - ins - leg / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(leg, hl, leg, FURN.frame, sx * lx, 0, sz * lz));
  const ah = Math.min(.08, hl * .15), at = .022, rec = .012;
  for (const sz of [-1, 1]) g.add(box(2 * lx, ah, at, FURN.frame, 0, hl - ah, sz * (lz + leg / 2 - rec - at / 2)));
  for (const sx of [-1, 1]) g.add(box(at, ah, 2 * lz, FURN.frame, sx * (lx + leg / 2 - rec - at / 2), hl - ah, 0));
  const sy = Math.min(.14, hl * .2), sh = .04, st = .026;
  for (const sx of [-1, 1]) g.add(box(st, sh, 2 * lz, FURN.frame, sx * lx, sy, 0));
  g.add(box(2 * lx, sh * .8, st * .85, FURN.frame, 0, sy + sh * .1, 0));
  return g;
}
/** Stol: fire setefjøler, forbein til setet og bakbein som går opp i ryggen, to ryggspiler, sarg under setet og sprosser nede. */
function chairModel(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const seatY = Math.min(.46, h * .54), t = .022, leg = Math.min(.038, w * .1);
  const lx = w / 2 - leg / 2 - .01, lzF = d / 2 - leg / 2 - .02, lzB = -(d / 2 - leg / 2 - .01);
  for (const sx of [-1, 1]) {
    g.add(box(leg, seatY - t, leg, FURN.legs, sx * lx, 0, lzF));
    g.add(box(leg, h, leg, FURN.legs, sx * lx, 0, lzB));
  }
  const n = 4, gap = .006, z0 = -d / 2 + .004, pd = (d - .004 - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) g.add(box(w - .004, t, pd, FURN.seat, 0, seatY - t, z0 + pd / 2 + i * (pd + gap)));
  const ah = .05, at = .018, sy = seatY - t - ah;
  for (const z of [lzF, lzB]) g.add(box(2 * lx, ah, at, FURN.legs, 0, sy, z));
  for (const sx of [-1, 1]) g.add(box(at, ah, lzF - lzB, FURN.legs, sx * lx, sy, (lzF + lzB) / 2));
  for (const sx of [-1, 1]) g.add(box(at * .9, .028, lzF - lzB, FURN.legs, sx * lx, .16, (lzF + lzB) / 2));
  g.add(box(2 * lx, .028, at * .9, FURN.legs, 0, .2, lzF));
  const back = h - seatY;
  g.add(box(2 * lx, Math.min(.08, back * .22), .02, FURN.seat, 0, h - .03 - Math.min(.08, back * .22), lzB));
  g.add(box(2 * lx, Math.min(.055, back * .15), .02, FURN.seat, 0, seatY + back * .4, lzB));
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
  const white = tintOf(o) === CATALOG.barrel.tints.white;
  // Bruksspor: jord og støv nederst, riper og flekker (teksturen følger profilen: v = 0 i bunnen).
  const dirt = cachedTex('barreldirt', () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    const gr = x.createLinearGradient(0, H, 0, H * .5);
    gr.addColorStop(0, 'rgba(92,78,58,.45)'); gr.addColorStop(1, 'rgba(92,78,58,0)');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
    speckle(x, W, H, 500, 31, .06, .1);
    const r = rng(8);
    for (let i = 0; i < 40; i++) {
      x.strokeStyle = `rgba(255,255,255,${.12 + r() * .2})`; x.lineWidth = .7;
      const u = r() * W, v = H * (.3 + r() * .6), L = 3 + r() * 10, a = (r() - .5) * .6;
      x.beginPath(); x.moveTo(u, v); x.lineTo(u + Math.cos(a) * L, v + Math.sin(a) * L); x.stroke();
    }
  }, true));
  const bodyMat = white ? mat('#eef0ec', { roughness: .5, map: dirt }) : mat(C.blue, { roughness: .45, map: dirt });
  g.add(lathe(prof, null, 40, bodyMat));
  // Hevet kant rundt lokket og to skrukorker (2" og 3/4") med riller.
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r - .022, .011, 8, 48), bodyMat);
  rim.rotation.x = Math.PI / 2; rim.position.y = H - .004; g.add(shade(rim));
  const capC = white ? '#d5d8d2' : '#1d4282';
  for (const [x, rr] of [[-.14, .032], [.15, .021]]) {
    g.add(cyl(rr + .008, rr + .008, .008, null, x, H - .004, -.05, 20, bodyMat));
    g.add(cyl(rr, rr, .018, capC, x, H + .002, -.05, 12));
  }
  g.scale.set(w / .58, h / H, d / .58);
  return g;
}
/** Bildekk uten felg: slitebane med mønster, avrundede skuldre og en ribbe på sideveggen. */
function tireUnit(o) {
  const { w, d, h } = dims(o);
  const R = .325, ri = .205, H = .25;
  const prof = [[ri, .02], [ri + .02, 0], [R - .05, 0], [R - .012, .012], [R, .05], [R, H - .05], [R - .012, H - .012], [R - .05, H], [ri + .02, H], [ri, H - .02], [ri, .02]];
  const g = new THREE.Group(), rubber = mat(C.rubber, { roughness: .95 });
  g.add(lathe(prof, null, 48, rubber));
  const band = new THREE.Mesh(new THREE.CylinderGeometry(R + .004, R + .004, H - .1, 72, 1, true), mat('#ffffff', { roughness: .93, map: treadTexture(), bumpMap: treadTexture(), bumpScale: 1.6 }));
  band.position.y = H / 2; g.add(shade(band));
  for (const [rr, y] of [[(R + ri) / 2 + .015, H], [ri + .035, H]]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(rr, .005, 6, 64), mat('#2a2e31', { roughness: .9 }));
    t.rotation.x = Math.PI / 2; t.position.y = y; g.add(shade(t));
  }
  g.scale.set(w / (2 * R), h / H, d / (2 * R));
  return g;
}
/** Vevd polypropylen (sandsekk): garn på ca. 3 mm i kryss, med litt støv. */
function weaveTexture() {
  return cachedTex('weave', () => {
    const t = canvasTex(128, 128, (x, W, H) => {
      x.fillStyle = '#c9b386'; x.fillRect(0, 0, W, H);
      const s = 4;
      for (let i = 0; i < W / s; i++) for (let j = 0; j < H / s; j++) {
        x.fillStyle = (i + j) % 2 ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.1)';
        x.fillRect(i * s, j * s, s, s);
      }
      x.fillStyle = 'rgba(0,0,0,.1)';
      for (let i = 0; i < W; i += s) { x.fillRect(i, 0, 1, H); x.fillRect(0, i, W, 1); }
      speckle(x, W, H, 220, 12, .05, .04);
    }, true);
    t.repeat.set(5, 3);
    return t;
  });
}
function sandbagUnit(o) {
  const { w, d, h } = dims(o);
  const geo = new THREE.BoxGeometry(w, h, d, 12, 5, 8);
  const p = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const nx = v.x / (w / 2), ny = v.y / (h / 2), nz = v.z / (d / 2);
    const k = 1 - .22 * (nx * nx * ny * ny + nz * nz * ny * ny) - .12 * nx * nx * nz * nz;
    const lump = ny > 0 ? 1 + .05 * Math.sin(nx * 4.1 + 1.3) * Math.cos(nz * 2.6) * ny : 1; // sanden ligger ujevnt
    p.setXYZ(i, v.x * (1 - .06 * ny * ny), v.y * k * lump, v.z * (1 - .08 * ny * ny));
  }
  geo.computeVertexNormals();
  geo.translate(0, h / 2, 0);
  return shade(new THREE.Mesh(geo, mat('#ffffff', { roughness: 1, map: weaveTexture() })));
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
// ---------- Bilmaterialer: lakk med klarlakk, glass som speiler, myk skygge under bilen ----------
const physCache = new Map();
const physMat = (key, make) => { if (!physCache.has(key)) physCache.set(key, make()); return physCache.get(key); };
/** Billakk med klarlakk som speiler himmelen. gloss 0–1 (militær kamuflasje er nesten matt). */
function carPaint(color, { gloss = 1, map = null, rough = .36, side = THREE.FrontSide } = {}) {
  return physMat(['lakk', color, gloss, map?.uuid || '', rough, side].join('|'), () => new THREE.MeshPhysicalMaterial({ color, map, roughness: rough, metalness: .04, clearcoat: gloss, clearcoatRoughness: .07, envMapIntensity: 1.15, side }));
}
/** Bilglass: tonet, med tydelig gjenskinn av himmelen. */
function carGlass(color = '#4f6672', opacity = .42) {
  return physMat(['glass', color, opacity].join('|'), () => new THREE.MeshPhysicalMaterial({ color, transparent: true, opacity, roughness: .02, metalness: .25, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 2.4, side: THREE.DoubleSide, depthWrite: false }));
}
/** Myk, mørk skygge rett under bilen (der sola ikke når inn), så bilen står på bakken. */
function contactShadow(w, d) {
  const tex = cachedTex('bilskygge', () => canvasTex(128, 128, (x, W, H) => {
    const gr = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2);
    gr.addColorStop(0, 'rgba(0,0,0,.62)'); gr.addColorStop(.55, 'rgba(0,0,0,.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, W, H);
  }));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), physMat('bilskygge', () => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
  m.position.y = .006; m.renderOrder = 1;
  return m;
}

/** Felles byggeklosser for bilmodellene. Alt legges i gruppen g (lokale bilakser). */
function carKit(g) {
  const add = (...ms) => { for (const m of ms) g.add(m); return ms[0]; };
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
  const ext = (shape, depth, bevel, opt = {}) => new THREE.ExtrudeGeometry(shape, { depth: Math.max(.001, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: opt.seg || 2, bevelOffset: opt.offset || 0, curveSegments: 8 });
  const fx = (pts, z0, z1, m, bevel = 0, holes = [], opt = {}) => { // profil i (x, y), trukket langs z
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const hole of holes) s.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
    const geo = ext(s, z1 - z0, bevel, opt); geo.translate(0, 0, z0 + bevel); return shade(new THREE.Mesh(geo, m));
  };
  const topX = (pts, y0, y1, m, bevel = 0, opt = {}) => { // omriss sett ovenfra (x, z), trukket opp langs y
    const geo = ext(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))), y1 - y0, bevel, opt);
    geo.rotateX(-Math.PI / 2); geo.translate(0, y0 + bevel, 0); return shade(new THREE.Mesh(geo, m));
  };
  const at = (m, x, y, z) => { m.position.set(x, y, z); return shade(m); };
  const sides = (fn) => { for (const s of [-1, 1]) fn(s); };
  const xs = (s, a, b) => (s > 0 ? [a, b] : [-b, -a]); // x-intervall speilet til riktig side
  return { add, poly, rod, ball, cylX, cylZ, plane, ext, fx, topX, at, sides, xs };
}

/** Bikubegitter (sekskanter) for luftinntak; bredde og høyde i piksler følger flatens mål. */
function honeycombTexture(W, H) {
  return cachedTex(`comb:${W}x${H}`, () => canvasTex(W, H, (x) => {
    x.fillStyle = '#141618'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#4a4f53'; x.lineWidth = 2;
    const r = 6.5;
    for (let j = -1; j * r * 1.5 < H + r; j++) for (let i = -1; i * r * 1.75 < W + r; i++) {
      const cx = i * r * 1.75 + (j % 2 ? r * .875 : 0), cy = j * r * 1.5;
      x.beginPath();
      for (let k = 0; k < 6; k++) { const a = (k * 60 + 30) * Math.PI / 180; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
      x.closePath(); x.stroke();
    }
  }));
}

function amarok(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const DS = THREE.DoubleSide;
  const HV = '#56663f'; // Forsvarets matte grønne, uten mønster (som Heimevernets Amarok)
  const paint = carPaint(HV, { gloss: 0, rough: .8 });
  const paintD = carPaint(HV, { gloss: 0, rough: .8, side: DS });
  const black = mat(C.plastic, { roughness: .82 });
  const gloss = mat('#141618', { roughness: .3, metalness: .25 });
  const glossD = mat('#141618', { roughness: .3, metalness: .25, side: DS });
  const seam = mat('#1a1d1f', { roughness: .9 });
  const inside = mat('#2b2e31', { roughness: .9 });
  const liner = mat('#1e2123', { roughness: .95 });
  const seatM = mat('#3a3d40', { roughness: .95 });
  const trim = mat('#2a2e31', { roughness: .5, metalness: .25 }); // ingen krom
  const alu = mat('#3b4044', { roughness: .55, metalness: .35 }); // mørkt stål der sivile biler har aluminium
  const bumperM = mat('#45494c', { roughness: .82 }); // umalt grå plast
  const rackM = mat('#1b1d1f', { roughness: .6, metalness: .3 });
  const wheelM = mat('#17191b', { roughness: .55, metalness: .3 }); // sorte stålfelger
  const plate = mat('#ffffff', { map: plateTexture('NROF'), roughness: .5 });
  const steel = mat('#33383d', { roughness: .6, metalness: .3 });
  const red = mat('#b3191e', { roughness: .25, emissive: '#3a0000' });
  const amber = mat('#e8962a', { roughness: .3, emissive: '#2a1400' });
  const lamp = mat('#e4ebee', { roughness: .1, metalness: .5, emissive: '#30363a' });
  const led = mat('#ffffff', { roughness: .3, emissive: '#dfe9ff', emissiveIntensity: .8 });
  const vwMat = mat('#8a9095', { map: vwTexture(), transparent: true, alphaTest: .35, roughness: .5, metalness: .2 }); // mattgrått merke
  const glass = carGlass('#566b76', .4);
  const tinted = carGlass('#2c363c', .62);
  const lens = new THREE.MeshStandardMaterial({ color: '#e3ecf0', transparent: true, opacity: .2, roughness: .02, metalness: .2, side: DS, depthWrite: false });
  const { zf, zr, R } = CAR;

  const { add, poly, rod, ball, cylX, cylZ, plane, fx, topX, at, sides, xs } = carKit(g);
  const logo = (r, x, y, z, ry) => {
    const lg = new THREE.Group();
    lg.add(new THREE.Mesh(new THREE.CircleGeometry(r, 28), gloss));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2 * r, 2 * r), vwMat); f.position.z = .002; lg.add(f);
    lg.position.set(x, y, z); lg.rotation.y = ry; return lg;
  };

  // ---- Frontparti: panser og skjermer (sideprofil med hjulbue; profilen er krympet med avrundingen) ----
  const hood = [[1.25, .48], ...arcPts(zf, R, .5, 180, 0, 16), [2.45, .48], [2.57, .52], [2.62, .63], [2.625, 1.0], [2.6, 1.1], [2.49, 1.17], [1.3, 1.275], [1.25, 1.275]];
  add(sideExtrude(hood, -.93, .93, paint, .065, { seg: 4, offset: -.035 })); // runde kanter på panser og skjermer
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
  for (const y of [.865, .945, 1.025]) add(box(1.1, .022, .02, null, 0, y, 2.68, trim));
  add(box(1.14, .014, .022, null, 0, 1.075, 2.672, trim), box(1.14, .014, .022, null, 0, .792, 2.672, trim));
  add(logo(.088, 0, .945, 2.696, 0));
  sides((s) => {
    const hl = [[.58, .84], [.9, .875], [.912, 1.07], [.6, 1.085]].map(([x, y]) => [s * x, y]);
    add(fx(hl, 2.625, 2.672, gloss));
    for (const x of [.67, .8]) {
      add(cylZ(.046, .02, s * x, .985, 2.672, lamp));
      add(at(new THREE.Mesh(new THREE.TorusGeometry(.05, .007, 8, 24), trim), s * x, .985, 2.676));
    }
    add(beam([s * .6, .878, 2.676], [s * .88, .9, 2.676], .012, .008, null, led)); // LED kjørelys
    add(box(.035, .1, .008, null, s * .885, .93, 2.674, amber));
    add(poly(hl.map(([x, y]) => [x, y, 2.684]), lens, 2));
  });

  // ---- Støtfanger foran i umalt grå plast: hvitt NROF-skilt, bikubegitter, slepeløkker, understellsbeskyttelse ----
  add(topX([[-.925, 2.5], [.925, 2.5], [.925, 2.62], [.86, 2.69], [.55, 2.715], [-.55, 2.715], [-.86, 2.69], [-.925, 2.62]], .52, .8, bumperM, .035, { seg: 3, offset: -.025 }));
  add(topX([[-.9, 2.5], [.9, 2.5], [.9, 2.6], [.84, 2.668], [.5, 2.7], [-.5, 2.7], [-.84, 2.668], [-.9, 2.6]], .29, .52, bumperM, .01));
  add(box(.56, .15, .008, null, 0, .615, 2.73, gloss)); // skiltholder
  add(plane(.52, .11, plate, 0, .69, 2.737));
  add(plane(1.0, .15, mat('#ffffff', { map: honeycombTexture(512, 76), roughness: .85 }), 0, .415, 2.714)); // bikubegitter
  sides((s) => {
    add(plane(.2, .12, mat('#ffffff', { map: honeycombTexture(110, 66), roughness: .85 }), s * .7, .415, 2.696, s * .094));
    add(box(.06, .05, .05, null, s * .42, .3, 2.7, alu)); // slepepunkt (samme stål som skjoldet)
    add(at(new THREE.Mesh(new THREE.TorusGeometry(.04, .011, 8, 20), mat('#8fb878', { roughness: .9 })), s * .42, .29, 2.728)); // myk sjakkel
  });
  add(beam([0, .31, 2.7], [0, .22, 2.38], .9, .015, null, alu)); // skjold

  // ---- Kabin under vinduslinjen: dører, skjøter, håndtak (bakdøra 0,85 m, som på dobbeltkabinen) ----
  const CR = -.755; // bakkant kabin
  const cabSide = [[1.205, .465], [1.205, 1.295], [CR, 1.295], [CR, .465]];
  sides((s) => {
    add(sideExtrude(cabSide, ...xs(s, .87, .93), paint, .028, { seg: 3, offset: -.013 }));
    for (const z of [1.17, .1, CR]) add(box(.004, .81, .006, null, s * .933, .49, z, seam));
    add(box(.004, .006, 1.17 - CR, null, s * .932, .5, (1.17 + CR) / 2, seam));
    add(box(.01, .016, 5.0, null, s * .935, 1.065, -.07, paint)); // skulderlinje langs hele bilen
    add(box(.02, .022, 1.2 - CR, null, s * .915, 1.3, (1.2 + CR) / 2, gloss)); // vinduslist
    for (const z of [.3, -.6]) {
      add(box(.004, .06, .19, null, s * .932, 1.09, z, seam));
      add(box(.022, .034, .16, null, s * .942, 1.103, z, gloss));
    }
    add(box(.06, .07, .13, null, s * .935, 1.3, 1.1, gloss)); // speilfot
    add(beam([s * .95, 1.35, 1.1], [s * .99, 1.37, 1.12], .04, .06, null, gloss));
    add(box(.085, .17, .22, null, s * 1.015, 1.3, 1.12, gloss)); // sort speilhus
    add(plane(.07, .14, mat('#202428', { roughness: .1, metalness: .7 }), s * 1.015, 1.385, 1.008, Math.PI));
  });

  // ---- Glassparti: skrå sider (innoverheling), stolper, ruter, tak med takrails ----
  const sx = (y) => .905 - (y - 1.31) * .24;
  sides((s) => {
    const P = (z, y, out = 0) => [s * (sx(y) + out), y, z];
    add(poly([P(1.1, 1.34), P(.16, 1.34), P(.16, 1.775), P(.56, 1.775)], glass, 2));
    add(poly([P(.04, 1.34), P(-.68, 1.34), P(-.62, 1.775), P(.04, 1.775)], tinted, 2));
    add(poly([P(.16, 1.31, .004), P(.04, 1.31, .004), P(.04, 1.81, .004), P(.16, 1.81, .004)], glossD)); // B-stolpe
    add(poly([P(-.68, 1.31, .004), P(CR - .02, 1.31, .004), P(CR - .005, 1.81, .004), P(-.62, 1.81, .004)], paintD)); // C-stolpe
    add(poly([P(.585, 1.775, .004), P(-.615, 1.775, .004), P(-.615, 1.81, .004), P(.56, 1.81, .004)], glossD)); // list over rutene (slutter ved C-stolpen)
    add(poly([P(1.2, 1.31, .003), P(1.09, 1.31, .003), P(.55, 1.785, .003), P(.62, 1.785, .003)], glossD));
    add(beam([s * .89, 1.3, 1.2], [s * .785, 1.81, .57], .06, .075, null, paint)); // A-stolpe
  });
  add(poly([[-.83, 1.32, 1.19], [.83, 1.32, 1.19], [.745, 1.795, .595], [-.745, 1.795, .595]], glass, 2));
  add(poly([[-.755, 1.77, .63], [.755, 1.77, .63], [.745, 1.795, .595], [-.745, 1.795, .595]], glossD));
  const roofProf = [[-.8, 1.775], [-.795, 1.8], [-.775, 1.83], [-.735, 1.85], [-.62, 1.858], [.62, 1.858], [.735, 1.85], [.775, 1.83], [.795, 1.8], [.8, 1.775]];
  add(fx(roofProf, CR - .025, .6, paint, .01));
  add(box(1.52, .01, .6 - CR - .1, null, 0, 1.762, (.6 + CR) / 2 - .02, mat('#7b7d7c', { roughness: 1 }))); // takhimling
  // Takplattform i sort stål med vindavviser foran, som på Heimevernets biler.
  sides((s) => {
    for (const z of [-.33, .43]) add(box(.05, .06, .07, null, s * .64, 1.85, z, rackM)); // føtter
    add(box(.04, .05, 1.02, null, s * .7, 1.905, .07, rackM)); // siderør
  });
  for (const z of [-.42, .56]) add(box(1.44, .05, .04, null, 0, 1.905, z, rackM));
  for (let i = 0; i < 8; i++) add(box(1.36, .015, .045, null, 0, 1.925, -.31 + i * .11, rackM)); // tverrlekter
  add(beam([0, 1.93, .585], [0, 1.985, .65], 1.44, .012, null, rackM)); // vindavviser
  const backHole = [[-.74, 1.36], [.74, 1.36], [.7, 1.76], [-.7, 1.76]];
  add(fx([[-.905, 1.3], [.905, 1.3], [sx(1.81), 1.81], [-sx(1.81), 1.81]], CR - .04, CR - .01, paintD, 0, [backHole]));
  add(poly(backHole.map(([x, y]) => [x, y, CR - .005]), tinted, 2));
  for (const x of [-.25, .25]) add(box(.02, .4, .008, null, x, 1.36, CR - .002, gloss)); // skyverute
  add(box(.3, .03, .02, null, 0, 1.775, CR - .05, red)); // bremselys
  add(box(1.8, .86, .03, null, 0, .45, CR - .025, paint));

  // ---- Interiør: dashbord, skjerm, ratt, midtkonsoll, seter, dørsider ----
  add(box(1.72, .1, 1.21 - CR, null, 0, .45, (1.21 + CR) / 2, inside));
  add(box(1.72, .4, .32, null, 0, .86, 1.06, inside));
  add(box(1.7, .05, .3, null, 0, 1.24, 1.02, mat('#1c1f22', { roughness: .6 })));
  add(box(.42, .09, .16, null, .42, 1.26, .96, inside)); // instrumenthus
  add(plane(.36, .075, mat('#0d1418', { emissive: '#1b3a4a', emissiveIntensity: .6 }), .42, 1.3, .879, Math.PI));
  for (const x of [.34, .5]) add(at(new THREE.Mesh(new THREE.TorusGeometry(.03, .004, 6, 20), trim), x, 1.3, .877));
  const scr = box(.25, .15, .02, null, 0, 1.06, .905, mat('#0e1b26', { emissive: '#1c3a55', emissiveIntensity: .7 })); scr.rotation.x = -.15; add(scr);
  for (const x of [-.72, -.13, .13, .72]) add(box(.12, .05, .01, null, x, 1.16, .898, gloss));
  add(box(.22, .25, .75, null, 0, .55, .55, inside));
  add(rod([0, .8, .7], [0, .9, .68], .008, trim), ball(.025, 0, .915, .68, gloss));
  add(box(.04, .03, .18, null, 0, .8, .4, gloss));
  for (const x of [-.42, .42]) {
    add(box(.5, .12, .5, null, x, .62, .55, seatM));
    for (const b of [-1, 1]) add(box(.07, .06, .48, null, x + b * .22, .74, .55, seatM));
    const back = new THREE.Group(); back.position.set(x, .74, .31); back.rotation.x = -.2;
    back.add(box(.5, .64, .11, null, 0, 0, 0, seatM));
    for (const b of [-1, 1]) back.add(box(.07, .56, .07, null, b * .22, .04, .06, seatM), rod([b * .07, .63, -.01], [b * .07, .77, -.01], .006, trim));
    back.add(box(.26, .17, .09, null, 0, .76, -.01, seatM));
    add(back);
  }
  add(box(1.52, .12, .44, null, 0, .62, -.36, seatM));
  const rb = new THREE.Group(); rb.position.set(0, .74, -.6); rb.rotation.x = -.15;
  rb.add(box(1.52, .6, .1, null, 0, 0, 0, seatM));
  for (const x of [-.5, 0, .5]) rb.add(box(.24, .14, .08, null, x, .66, 0, seatM), rod([x - .06, .58, 0], [x - .06, .67, 0], .006, trim), rod([x + .06, .58, 0], [x + .06, .67, 0], .006, trim));
  add(rb);
  sides((s) => {
    add(box(.03, .42, 1.15 - CR - .05, null, s * .855, .8, (1.15 + CR) / 2 + .025, inside));
    for (const z of [.5, -.42]) add(box(.06, .04, .3, null, s * .83, 1.0, z, seatM));
    add(box(.62, .012, .17, null, s * .4, 1.745, .55, mat('#6d6f6e', { roughness: 1 }))); // solskjerm
  });
  add(box(.22, .055, .02, null, 0, 1.655, .655, gloss), rod([0, 1.7, .655], [0, 1.765, .63], .008, gloss)); // innvendig speil
  // Ratt på førersiden (+x), med VW-merke på navet.
  const wheel = new THREE.Group();
  wheel.add(shade(new THREE.Mesh(new THREE.TorusGeometry(.185, .018, 10, 36), gloss)));
  wheel.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(.055, .055, .05, 18).rotateX(Math.PI / 2), gloss)));
  for (const a of [0, 180, 270]) { const sp = box(.17, .03, .02, null, 0, -.015, 0, gloss); sp.rotation.z = a * DEG; sp.position.set(Math.cos(a * DEG) * .095, Math.sin(a * DEG) * .095, 0); wheel.add(sp); }
  wheel.add(logo(.03, 0, 0, -.027, Math.PI));
  wheel.position.set(.42, 1.19, .72); wheel.rotation.x = 25 * DEG; // godt bak dashbordet (bakkant z 0,9)
  add(wheel, beam([.42, 1.17, .76], [.42, 1.05, .98], .05, .05, null, gloss)); // rattstamme

  // ---- Lasteplan: sider, linet gulv, hjulhus, kantlister, bakluke, baklys ----
  const BF = CR - .045; // forkant lasteplan
  const bedSide = [[-2.675, .5], [-2.62, .45], ...arcPts(zr, R, .47, 180, 0, 16), [BF, .45], [BF, 1.27], [-2.675, 1.27]];
  const hump = [[zr + .45, .8], ...arcPts(zr, .42, .58, 48, 132, 12), [zr - .45, .8]];
  const BL = (BF - .02) - (-2.645); // lengde lasteplan
  add(box(1.62, .03, BL, null, 0, .78, -2.645 + BL / 2, liner));
  for (let i = 0; i < 9; i++) add(box(.04, .012, BL - .08, null, -.72 + i * .18, .81, -2.645 + BL / 2, liner));
  sides((s) => {
    add(sideExtrude(bedSide, ...xs(s, .87, .93), paint, .026, { seg: 3, offset: -.014 }));
    add(box(.02, .47, BL, null, s * .865, .8, -2.645 + BL / 2, liner));
    add(sideExtrude(hump, ...xs(s, .57, .865), liner, .02));
    add(box(.085, .025, BL + .06, null, s * .885, 1.27, -2.645 + BL / 2, gloss));
    for (const z of [BF - .1, -2.55]) add(box(.02, .05, .05, null, s * .85, .95, z, alu));
    add(box(.07, .65, .05, null, s * .835, .62, -2.645, paint)); // bakre stolpe
    add(box(.124, .4, .04, null, s * .865, .84, -2.665, red));
    add(box(.1, .07, .006, null, s * .865, .96, -2.688, lamp));
    add(box(.1, .06, .006, null, s * .865, 1.04, -2.688, amber));
    add(box(.012, .4, .09, null, s * .935, .84, -2.625, red));
    if (s > 0) add(box(.004, .12, .12, null, .932, .98, BF - .14, seam), box(.004, .11, .11, null, .934, .985, BF - .14, paint)); // tanklokk
  });
  add(box(1.74, .49, .05, null, 0, .78, BF - .02, paint));
  add(box(1.72, .45, .01, null, 0, .81, BF - .05, liner));
  add(box(1.6, .65, .05, null, 0, .62, -2.645, paint)); // bakluke
  add(box(1.58, .45, .01, null, 0, .8, -2.616, liner));
  add(box(1.594, .02, .06, null, 0, 1.265, -2.645, gloss));
  add(box(1.58, .004, .004, null, 0, 1.18, -2.671, seam), box(1.58, .004, .004, null, 0, .74, -2.671, seam));
  add(box(.24, .05, .02, null, 0, 1.12, -2.675, gloss)); // håndtak
  add(logo(.07, 0, 1.02, -2.672, Math.PI));
  add(plane(.9, .11, mat('#ffffff', { map: letterTexture('AMAROK', '#3e4a2d'), transparent: true, alphaTest: .3, roughness: .8 }), 0, .89, -2.672, Math.PI));
  // Hardtop (plantopp) i bilens farge, valgfri: tette sider, taket heller svakt bakover, avrundet overgang til skrå bakluke med mørk rute.
  if (!o.noCanopy) {
    const C0 = BF - .045, ZE = -2.64, k = .08 / .375; // forkant, bakkant nederst, helning på bakluka (z per y)
    add(sideExtrude([[C0, 1.285], [C0, 1.81], [C0 - .03, 1.84], [-1.3, 1.845], [-2.2, 1.815], [-2.38, 1.8], [-2.47, 1.775], [-2.53, 1.725], [-2.56, 1.66], [ZE, 1.285]], -.915, .915, paint, .04, { seg: 4, offset: -.03 }));
    sides((s) => add(box(.012, .02, C0 - ZE, null, s * .926, 1.28, (C0 + ZE) / 2, gloss))); // tetningslist
    const zS = (y, out) => ZE + (y - 1.285) * k - .01 - out; // på bakluka
    add(poly([[-.75, 1.355, zS(1.355, .003)], [.75, 1.355, zS(1.355, .003)], [.75, 1.645, zS(1.645, .003)], [-.75, 1.645, zS(1.645, .003)]], glossD)); // ramme rundt bakruta
    add(poly([[-.72, 1.38, zS(1.38, .006)], [.72, 1.38, zS(1.38, .006)], [.72, 1.62, zS(1.62, .006)], [-.72, 1.62, zS(1.62, .006)]], tinted, 2));
    add(box(.22, .04, .025, null, 0, 1.3, zS(1.32, .012), gloss)); // håndtak
    add(box(.36, .03, .03, null, 0, 1.745, -2.505, red)); // bremselys oppe i bakkant
    add(cyl(.03, .035, .05, null, -.76, 1.82, -1.1, 12, rackM), rod([-.76, 1.86, -1.1], [-.76, 3.0, -1.1], .005, rackM)); // antenne
  }

  // ---- Bak: trinnstøtfanger, skilt, hengerfeste, eksos, reservehjul ----
  add(topX([[-.92, -2.56], [.92, -2.56], [.92, -2.66], [.86, -2.715], [-.86, -2.715], [-.92, -2.66]], .4, .6, black, .012));
  add(box(.7, .012, .09, null, 0, .6, -2.67, black));
  add(plane(.52, .11, plate, 0, .5, -2.729, Math.PI));
  add(box(.06, .06, .08, null, 0, .3, -2.74, gloss), rod([0, .33, -2.76], [0, .4, -2.76], .012, steel), ball(.025, 0, .42, -2.76, trim));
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

  // ---- Hjul: terrengdekk på sorte 16" stålfelger med hull og stor navkapsel (som Forsvarets biler) ----
  const tireProf = [[.2, -.122], [.3, -.134], [.364, -.131], [.386, -.11], [.393, -.06], [.393, .06], [.386, .11], [.364, .131], [.3, .134], [.2, .122]];
  const tireMat = mat('#ffffff', { roughness: .92, map: treadTexture(), bumpMap: treadTexture(), bumpScale: 1.5 });
  const barrel = mat('#5d636a', { roughness: .4, metalness: .7, side: DS });
  const rimDark = mat('#060707', { roughness: .9 }); // hull i felgen
  for (const zc of [zf, zr]) sides((s) => {
    const wg = new THREE.Group();
    const tire = lathe(tireProf, null, 44, tireMat); tire.rotation.z = Math.PI / 2; wg.add(tire);
    wg.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .2, 32, 1, true).rotateZ(Math.PI / 2), barrel)), cylX(.17, .018, -.01, steel, 28));
    wg.add(box(.05, .11, .09, null, -.01, .08, -.09, mat('#2a2d31', { roughness: .5 })));
    const lip = new THREE.Mesh(new THREE.TorusGeometry(.196, .01, 8, 40).rotateY(Math.PI / 2), wheelM); lip.position.x = .1; wg.add(shade(lip));
    wg.add(cylX(.198, .012, .045, wheelM, 36)); // felgskive
    wg.add(cylX(.13, .03, .06, wheelM, 32)); // opphøyd midtparti
    for (let i = 0; i < 8; i++) { const hole = cylX(.024, .004, .0525, rimDark, 14), a = (i * 45 + 22.5) * DEG; hole.position.y = Math.cos(a) * .162; hole.position.z = Math.sin(a) * .162; wg.add(hole); }
    wg.add(cylX(.085, .025, .085, wheelM, 28), logo(.05, .1, 0, 0, Math.PI / 2)); // navkapsel med VW-merke
    wg.position.set(s * CAR.track, R, zc);
    if (s < 0) wg.scale.x = -1;
    add(wg);
    // Kantete skjermbreddere i sort plast.
    const outer = [[zc + .57, .42], [zc + .53, .76], [zc + .32, .915], [zc - .32, .915], [zc - .53, .76], [zc - .57, .42]];
    add(sideExtrude([...outer, ...arcPts(zc, R, .47, 185, -5, 16)], ...xs(s, .925, .975), paint, .008)); // skjermbreddere i bilens farge
  });
  add(contactShadow(CAR.W * .97, CAR.L * .96));
  g.scale.set(w / CAR.W, h / CAR.H, d / CAR.L);
  return g;
}

// ---------- Bil: Volvo 240 stasjonsvogn (245), hvit ----------
// Nominelle mål (m): lengde 4,79, bredde 1,71, høyde 1,46, akselavstand 2,64. Venstrestyrt (+x = førersiden).
const VOLVO = { L: 4.79, W: 1.71, H: 1.46, zf: 1.465, zr: -1.175, R: .31, track: .715 };
function volvo240(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const { add, poly, rod, ball, cylX, cylZ, plane, fx, topX, at, sides, xs } = carKit(g);
  const DS = THREE.DoubleSide;
  const { zf, zr, R } = VOLVO;
  const paint = carPaint('#f1f0e9', { rough: .3 });
  const paintD = carPaint('#f1f0e9', { rough: .3, side: DS });
  const black = mat('#1c1e20', { roughness: .78 });
  const blackD = mat('#1c1e20', { roughness: .78, side: DS });
  const gloss = mat('#121416', { roughness: .3, metalness: .2 });
  const seam = mat('#8f908a', { roughness: .9 });
  const chrome = mat('#d6dadd', { roughness: .1, metalness: 1 });
  const steel = mat('#34393e', { roughness: .6, metalness: .3 });
  const liner = mat('#1e2123', { roughness: .95 });
  const inside = mat('#39404c', { roughness: .9 });
  const seatM = mat('#4b5465', { roughness: .95 });
  const red = mat('#b3191e', { roughness: .25, emissive: '#3a0000' });
  const amber = mat('#e8962a', { roughness: .3, emissive: '#2a1400' });
  const clear = mat('#eef2f4', { roughness: .15, metalness: .3, emissive: '#202428' });
  const lamp = mat('#e4ebee', { roughness: .1, metalness: .5, emissive: '#30363a' });
  const glass = carGlass('#5d7480', .4);
  const lens = new THREE.MeshStandardMaterial({ color: '#e3ecf0', transparent: true, opacity: .22, roughness: .02, metalness: .2, side: DS, depthWrite: false });
  const plate = mat('#ffffff', { map: plateTexture('AB 24024'), roughness: .5 });

  // ---- Karosseri under vinduslinjen: én profil med hjulbuer, trukket over hele bredden ----
  const lower = [[2.30, .32], [2.33, .40], [2.33, .78], [2.29, .80], [.78, .87], [.70, .88], [-2.27, .88], [-2.31, .86], [-2.31, .40], [-2.28, .32],
    [-1.56, .32], ...arcPts(zr, R, .36, 180, 0, 16), [-.78, .30], [1.07, .30], ...arcPts(zf, R, .36, 180, 0, 16), [1.86, .32]];
  sides((s) => add(sideExtrude(lower, ...xs(s, .785, .835), paint, .024, { seg: 3, offset: -.012 }))); // ytterhud (dører, skjermer) med runde kanter
  // Innenfor huden: motorrom og bagasjeromsvegg er tette, kupeen er hul med gulv. Kjernen ligger innenfor hjulhusene.
  const cab = [[.60, .88], [.60, .38]], tail = [[-2.24, .53], [-2.24, .88], [-2.27, .88], [-2.31, .86], [-2.31, .40], [-2.28, .32]];
  const nose = [[2.30, .32], [2.33, .40], [2.33, .78], [2.29, .80], [.78, .87], [.70, .88]];
  add(sideExtrude([...nose, ...cab, [-1.27, .38], [-1.27, .53], ...tail, [-1.56, .32], [-.78, .30], [1.07, .30], [1.86, .32]], -.56, .56, paint));
  // Hjulhusbåndet: hjulbuer nedenfra og en kasse over bakhjulet inne i bilen.
  const band = [...nose, ...cab, [-.79, .38], [-.79, .72], [-1.62, .72], [-1.62, .53], ...tail, [-1.56, .32], ...arcPts(zr, R, .36, 180, 0, 16), [-.78, .30], [1.07, .30], ...arcPts(zf, R, .36, 180, 0, 16), [1.86, .32]];
  sides((s) => add(sideExtrude(band, ...xs(s, .56, .787), paint)));
  const hoodY = (z) => .89 - (z - .78) * .0464; // panseroverflaten
  for (const zc of [zf, zr]) sides((s) => { // hjulhus
    add(sideExtrude([...arcPts(zc, R, .38, 180, 0, 14), ...arcPts(zc, R, .335, 0, 180, 14)], ...xs(s, .565, .826), liner)); // hjulbuen er lakkert ytterst
    add(box(.02, .38, .76, null, s * .56, .3, zc, liner));
  });
  // Panser: skjøter mot skjermene og forkanten.
  sides((s) => add(beam([s * .72, hoodY(.8) + .003, .8], [s * .72, hoodY(2.27) + .003, 2.27], .008, .006, null, seam)));
  add(box(1.44, .006, .008, null, 0, hoodY(2.28), 2.28, seam));
  add(box(1.66, .03, .07, null, 0, .885, .74, gloss)); // luftinntak foran frontruta
  for (const x0 of [.62, -.12]) add(rod([x0, .915, .71], [x0 - .6, .92, .7], .007, gloss)); // vindusviskere

  // ---- Sider: dørskjøter, håndtak, gummilist, blinklys, tanklokk ----
  sides((s) => {
    const X = s * .857;
    for (const [z, y0] of [[.76, .32], [-.37, .32], [-1.19, .71]]) add(box(.004, .88 - y0, .006, null, X, y0, z, seam));
    for (const [z0, z1] of [[2.26, 1.86], [1.07, -.78], [-1.56, -2.27]]) {
      add(box(.016, .05, z0 - z1, null, s * .858, .52, (z0 + z1) / 2, black));
      add(box(.018, .008, z0 - z1 - .004, null, s * .8605, .562, (z0 + z1) / 2, chrome));
    }
    for (const z of [-.24, -1.07]) {
      add(box(.004, .05, .19, null, X, .775, z, seam));
      add(box(.02, .032, .15, null, s * .867, .785, z, black));
      add(cylX(.008, .01, s * .868, chrome, 10)).position.set(s * .868, .79, z - .09);
    }
    add(box(.008, .022, .05, null, s * .859, .63, 1.98, amber)); // sideblink
    add(box(.024, .02, 1.0, null, s * .845, .9, .18, chrome), box(.024, .02, .82, null, s * .825, .9, -.8, chrome), box(.024, .02, .9, null, s * .825, .9, -1.73, chrome)); // vinduslist
    // Speil på døren.
    add(box(.05, .06, .1, null, s * .87, .93, .66, black));
    add(box(.07, .1, .15, null, s * .915, .975, .66, black));
    add(plane(.055, .085, mat('#202428', { roughness: .1, metalness: .7 }), s * .915, .975, .584, Math.PI));
  });
  add(cylX(.045, .006, -.858, seam, 20)).position.set(-.858, .74, -1.86); // tanklokk (høyre side)
  add(rod([-.83, .82, 2.05], [-.86, 1.6, 2.0], .004, chrome)); // antenne

  // ---- Glassparti: ruter, stolper, tak med takgrind ----
  const sx = (y) => .825 - (y - .88) * .1;
  sides((s) => {
    const P = (z, y, out = 0) => [s * (sx(y) + out), y, z];
    add(poly([P(.66, .91), P(-.33, .91), P(-.33, 1.355), P(.24, 1.355)], glass, 2));
    add(poly([P(-.43, .91), P(-1.19, .91), P(-1.19, 1.355), P(-.43, 1.355)], glass, 2));
    add(poly([P(-1.29, .91), P(-2.19, .91), P(-2.19, 1.355), P(-1.29, 1.355)], glass, 2));
    add(poly([P(-.33, .88, .004), P(-.43, .88, .004), P(-.43, 1.37, .004), P(-.33, 1.37, .004)], blackD)); // B-stolpe
    add(poly([P(-1.19, .88, .004), P(-1.29, .88, .004), P(-1.29, 1.37, .004), P(-1.19, 1.37, .004)], blackD)); // C-stolpe
    add(poly([P(-2.19, .88, .004), P(-2.31, .88, .004), P(-2.31, 1.37, .004), P(-2.19, 1.37, .004)], paintD)); // D-stolpe
    add(poly([P(.3, 1.355, .004), P(-2.19, 1.355, .004), P(-2.19, 1.37, .004), P(.26, 1.37, .004)], blackD)); // list over rutene (slutter ved D-stolpen)
    add(beam([s * .835, .89, .74], [s * .777, 1.37, .2], .05, .06, null, paint)); // A-stolpe
    add(box(.014, .016, 2.55, null, s * .79, 1.362, -1.04, chrome)); // takrenne
    // Takgrind (sort) med tre føtter.
    for (const z of [-.2, -1.15, -2.1]) add(box(.04, .03, .07, null, s * .63, 1.43, z, black));
    add(box(.03, .02, 2.0, null, s * .63, 1.455, -1.15, black));
  });
  add(poly([[-.8, .9, .75], [.8, .9, .75], [.75, 1.365, .21], [-.75, 1.365, .21]], glass, 2));
  add(beam([-.75, 1.37, .2], [.75, 1.37, .2], .04, .03, null, black), beam([-.8, .895, .755], [.8, .895, .755], .03, .03, null, black)); // gummilister
  const roofProf = [[-.79, 1.36], [-.785, 1.39], [-.765, 1.41], [-.72, 1.425], [-.6, 1.432], [.6, 1.432], [.72, 1.425], [.765, 1.41], [.785, 1.39], [.79, 1.36]];
  add(fx(roofProf, -2.3, .22, paint, .01));
  add(box(1.5, .01, 2.4, null, 0, 1.35, -1.04, mat('#aeb0b0', { roughness: 1 }))); // takhimling
  // Bakluke: ramme med stor rute, lykter oppover D-stolpene.
  const backHole = [[-.6, .93], [.6, .93], [.6, 1.34], [-.6, 1.34]];
  add(fx([[-sx(.88), .88], [sx(.88), .88], [sx(1.37), 1.37], [-sx(1.37), 1.37]], -2.325, -2.295, paintD, 0, [backHole]));
  add(poly(backHole.map(([x, y]) => [x, y, -2.31]), glass, 2));
  add(rod([0, .96, -2.33], [.42, 1.18, -2.33], .007, gloss), box(.05, .04, .03, null, 0, .94, -2.33, gloss)); // bakvisker
  sides((s) => {
    const x0 = s * .755;
    for (const [y0, y1, m] of [[.98, 1.3, red], [.86, .98, amber], [.78, .86, clear], [.6, .78, red]]) {
      add(box(.15, y1 - y0 - .006, .02, null, x0, y0, -2.333, m));
      add(box(.012, y1 - y0 - .006, .08, null, s * .846, y0, -2.29, m)); // rundt hjørnet
    }
    add(box(.004, .76, .006, null, s * .665, .6, -2.342, seam)); // skjøt bakluke/lykt
  });
  add(box(1.33, .004, .006, null, 0, .6, -2.342, seam));
  add(box(.56, .15, .012, null, 0, .62, -2.336, black)); // skiltnisje
  add(plane(.52, .11, plate, 0, .69, -2.344, Math.PI));
  add(box(.22, .03, .03, null, 0, .8, -2.345, chrome)); // håndtak
  add(plane(.42, .055, mat('#ffffff', { map: letterTexture('VOLVO', '#c9ced2'), transparent: true, alphaTest: .3, roughness: .35, metalness: .5 }), 0, .87, -2.343, Math.PI));
  add(plane(.16, .03, mat('#ffffff', { map: letterTexture('240', '#c9ced2'), transparent: true, alphaTest: .3, roughness: .35, metalness: .5 }), -.5, .55, -2.343, Math.PI));

  // ---- Front: grill med skråstripe og merke, firkantede lykter, hjørnelys ----
  add(fx([[-.37, .585], [.37, .585], [.37, .79], [-.37, .79]], 2.33, 2.36, chrome, .006));
  add(box(.7, .18, .012, null, 0, .597, 2.362, gloss));
  for (let i = 0; i < 6; i++) add(box(.69, .006, .012, null, 0, .615 + i * .028, 2.372, steel));
  for (let i = 0; i < 11; i++) add(box(.006, .17, .012, null, -.3 + i * .06, .6, 2.371, steel));
  const diag = beam([-.355, .775, 2.38], [.355, .6, 2.38], .014, .014, null, chrome); diag.castShadow = false; add(diag); // Volvos skråstripe
  const badge = cylZ(.07, .012, 0, .688, 2.384, chrome, 28); badge.scale.y = .55; add(badge);
  add(plane(.11, .028, mat('#ffffff', { map: letterTexture('VOLVO', '#1d2d63'), transparent: true, alphaTest: .3 }), 0, .688, 2.392));
  sides((s) => {
    const hl = [[.39, .6], [.69, .6], [.69, .775], [.39, .775]].map(([x, y]) => [s * x, y]);
    add(fx(hl, 2.33, 2.355, gloss));
    add(box(.29, .16, .006, null, s * .54, .607, 2.356, lamp));
    for (let i = 1; i < 5; i++) add(box(.004, .15, .004, null, s * (.39 + i * .06), .612, 2.36, mat('#c8d1d6', { roughness: .1 })));
    add(poly(hl.map(([x, y]) => [x, y, 2.362]), lens, 2));
    add(box(.14, .17, .02, null, s * .765, .603, 2.343, amber)); // hjørnelys
    add(box(.012, .17, .12, null, s * .842, .603, 2.27, amber));
  });

  // ---- Støtfangere (sorte sikkerhetsstøtfangere med list), spoiler, skilt ----
  for (const f of [1, -1]) {
    const Z = (z) => f * z;
    add(topX([[-.85, Z(2.27)], [.85, Z(2.27)], [.85, Z(2.34)], [.82, Z(2.385)], [.74, Z(2.395)], [-.74, Z(2.395)], [-.82, Z(2.385)], [-.85, Z(2.34)]].map(([x, z]) => (f > 0 ? [x, z] : [-x, z])), .36, .55, black, .03, { seg: 3, offset: -.02 }));
    add(box(1.46, .012, .012, null, 0, .53, Z(2.404), chrome));
    add(box(1.4, .05, .01, null, 0, .41, Z(2.404), gloss));
    sides((s) => add(box(.05, .16, .13, null, s * .845, .38, Z(2.2), black)));
    for (const x of [-.5, .5]) add(box(.08, .08, .14, null, x, .4, Z(2.2), steel)); // støtdempere
  }
  add(plane(.52, .11, plate, 0, .45, 2.41));
  add(topX([[-.78, 2.24], [.78, 2.24], [.76, 2.35], [-.76, 2.35]], .24, .36, black, .01)); // frontspoiler
  add(box(.03, .03, .06, null, -.6, .27, 2.36, steel)); // slepeøye

  // ---- Interiør: teppe, dørkledning, dashbord, ratt (venstre), seter, bagasjerom ----
  const carpet = mat('#2a2d31', { roughness: 1 });
  const dash = mat('#24272b', { roughness: .75 });
  add(box(1.56, .012, 1.39, null, 0, .383, -.095, carpet), box(1.11, .012, .49, null, 0, .383, -1.03, carpet)); // litt over gulvet (ingen blafring)
  add(box(1.5, .03, .95, null, 0, .533, -1.75, carpet)); // bagasjeromsgulv
  sides((s) => { // dørkledning og kledning over hjulhuset
    for (const [z0, z1, y0] of [[.6, -.79, .397], [-.79, -1.62, .723], [-1.62, -2.24, .565]]) add(box(.03, .87 - y0, z0 - z1, null, s * .77, y0, (z0 + z1) / 2, inside));
    add(box(.2, .012, .82, null, s * .66, .723, -1.205, inside));
    add(box(.025, .03, 1.2, null, s * .758, .66, -.1, dash)); // armlene
  });
  add(sideExtrude([[.75, .62], [.75, .89], [.66, .935], [.5, .915], [.44, .8], [.47, .62]], -.77, .77, dash, .015)); // dashbord
  add(box(.42, .07, .14, null, .38, .9, .5, dash)); // instrumenthus
  add(plane(.36, .07, mat('#0d1418', { emissive: '#283a2a', emissiveIntensity: .5 }), .38, .91, .429, Math.PI));
  add(box(.24, .18, .02, null, 0, .64, .44, mat('#1a1c20', { roughness: .5 }))); // radio/klima
  add(box(.2, .15, .62, null, 0, .397, .08, dash)); // midtkonsoll
  add(rod([0, .55, .16], [0, .66, .1], .012, gloss), ball(.025, 0, .67, .095, gloss)); // girspak
  const cushion = (x, z, wd, dp) => add(fx([[x - wd / 2, .4], [x + wd / 2, .4], [x + wd / 2, .5], [x - wd / 2, .52]], z - dp / 2, z + dp / 2, seatM, .03));
  const backrest = (x, z, wd, ht, tilt, head) => {
    const b = new THREE.Group(); b.position.set(x, .5, z); b.rotation.x = -tilt;
    b.add(fx([[-wd / 2, 0], [wd / 2, 0], [wd / 2 - .015, ht], [-wd / 2 + .015, ht]], -.06, .06, seatM, .03));
    if (head) { b.add(fx([[-.13, ht + .05], [.13, ht + .05], [.12, ht + .2], [-.12, ht + .2]], -.05, .05, seatM, .025)); for (const dx of [-.07, .07]) b.add(rod([dx, ht - .02, 0], [dx, ht + .06, 0], .008, chrome, 6)); }
    add(b);
  };
  for (const x of [-.38, .38]) { cushion(x, -.04, .5, .5); backrest(x, -.32, .5, .58, .2, true); }
  cushion(0, -.97, 1.1, .46); backrest(0, -1.22, 1.1, .5, .14, false);
  const wheel = new THREE.Group();
  wheel.add(shade(new THREE.Mesh(new THREE.TorusGeometry(.19, .016, 10, 36), gloss)));
  wheel.add(box(.2, .05, .05, null, 0, -.025, 0, gloss), box(.04, .13, .04, null, 0, -.15, 0, gloss));
  wheel.position.set(.38, .87, .3); wheel.rotation.x = 22 * DEG;
  add(wheel, beam([.38, .86, .33], [.38, .8, .5], .045, .045, null, gloss));

  // ---- Understell: aksel, tank, eksos ----
  add(rod([-.62, R, zr], [.62, R, zr], .04, steel), ball(.11, 0, R, zr, steel));
  add(rod([-.62, R, zf], [.62, R, zf], .03, steel), box(1.1, .08, .3, null, 0, .22, zf + .1, steel));
  add(box(.7, .2, .5, null, .1, .2, -1.85, steel));
  add(rod([-.42, .22, .8], [-.42, .22, -2.3], .025, steel), cylZ(.03, .12, -.42, .22, -2.36, mat('#8c9197', { roughness: .4, metalness: .7 })));
  sides((s) => add(cyl(.05, .05, .3, null, s * .5, R, zr, 12, steel)));

  // ---- Hjul: 185/65 R14 med aluminiumsfelg (sølv, seks runde hull) ----
  const tireProf = [[.19, -.09], [.255, -.098], [.29, -.095], [.303, -.08], [.31, -.045], [.31, .045], [.303, .08], [.29, .095], [.255, .098], [.19, .09]];
  const tireMat = mat('#ffffff', { roughness: .92, map: treadTexture(), bumpMap: treadTexture(), bumpScale: 1.2 });
  const alu = mat('#b9bec3', { roughness: .32, metalness: .7 });
  const aluD = mat('#9aa0a6', { roughness: .4, metalness: .7, side: DS });
  const hole = mat('#1d2023', { roughness: .8 });
  for (const zc of [zf, zr]) sides((s) => {
    const wg = new THREE.Group();
    const tire = lathe(tireProf, null, 40, tireMat); tire.rotation.z = Math.PI / 2; wg.add(tire);
    wg.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(.19, .19, .16, 28, 1, true).rotateZ(Math.PI / 2), aluD)));
    wg.add(cylX(.182, .015, .065, alu, 32), cylX(.17, .01, -.02, steel, 24));
    for (let i = 0; i < 6; i++) { const a = (i * 60 + 30) * DEG, c = cylX(.04, .006, .074, hole, 16); c.position.set(.074, Math.cos(a) * .115, Math.sin(a) * .115); wg.add(c); }
    wg.add(cylX(.05, .02, .08, chrome, 20));
    for (let i = 0; i < 5; i++) { const a = i * 72 * DEG, n = cylX(.008, .012, .09, chrome, 6); n.position.set(.09, Math.cos(a) * .032, Math.sin(a) * .032); wg.add(n); }
    wg.position.set(s * VOLVO.track, R, zc);
    if (s < 0) wg.scale.x = -1;
    add(wg);
  });
  add(contactShadow(VOLVO.W * .97, VOLVO.L * .96));
  g.scale.set(w / VOLVO.W, h / VOLVO.H, d / VOLVO.L);
  return g;
}

// ---------- Bil: Mercedes G-Wagen (W460 lang), Forsvarets feltvogn med kalesje, norsk kamuflasje ----------
// Nominelle mål (m): lengde 4,55 med reservehjul, bredde 1,72 over skjermbreddere, høyde 2,12 med takgrind, akselavstand 2,85.
// Proporsjonene er målt fra sidebilde: frontruta og døra sitter godt bak forhjulet, og kalesjen stiger fra frontruta til B-stolpen.
const GWAGEN = { L: 4.55, W: 1.72, H: 2.12, zf: 1.55, zr: -1.30, R: .41, track: .72 };
const CAMO_NO = { base: '#5d6a3e', light: '#8f915c', sand: '#8c6c45', dark: '#35373a' };
/**
 * Norsk kamuflasje for kjøretøy: store, kantete felt i lys oliven, brunt og nesten svart på grønn bunn.
 * Flisbar: hvert felt tegnes også forskjøvet en hel flis.
 */
function drawCamo(x, W, H, C, seed) {
    x.fillStyle = C.base; x.fillRect(0, 0, W, H);
    const r = rng(seed);
    // Kantete felt: 4–6 hjørner, rette kanter, gjerne skrå og avlange (som malt med maske).
    const patch = (cx, cy, rad, col) => {
      const n = 4 + Math.floor(r() * 3), tilt = r() * Math.PI, stretch = 1.3 + r() * .9;
      const pts = Array.from({ length: n }, (_, i) => {
        const a = (i + r() * .5) / n * Math.PI * 2, k = rad * (.65 + r() * .45);
        const u = Math.cos(a) * k * stretch, v = Math.sin(a) * k / stretch;
        return [u * Math.cos(tilt) - v * Math.sin(tilt), u * Math.sin(tilt) + v * Math.cos(tilt)];
      });
      x.fillStyle = col;
      for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) {
        x.beginPath();
        pts.forEach(([u, v], i) => (i ? x.lineTo(u + cx + ox, v + cy + oy) : x.moveTo(u + cx + ox, v + cy + oy)));
        x.closePath(); x.fill();
      }
    };
    for (let i = 0; i < 7; i++) patch(r() * W, r() * H, 70 + r() * 50, C.light);
    for (let i = 0; i < 4; i++) patch(r() * W, r() * H, 48 + r() * 30, C.sand);
    for (let i = 0; i < 7; i++) patch(r() * W, r() * H, 60 + r() * 45, C.dark);
    return r;
}
function camoTexture() {
  return cachedTex('camo-no', () => canvasTex(512, 512, (x, W, H) => {
    const r = drawCamo(x, W, H, CAMO_NO, 19992);
    speckle(x, W, H, 2400, 5, .05, .04);
    // Litt støv og slitasje nederst i flisa gir liv uten å bryte mønsteret.
    x.fillStyle = 'rgba(120,104,78,.07)';
    for (let i = 0; i < 60; i++) { x.beginPath(); x.arc(r() * W, r() * H, 6 + r() * 18, 0, Math.PI * 2); x.fill(); }
  }, true));
}
/** Kalesjestoff: kamuflasjetrykket lerret (dempede farger) med fin vev. */
function canvasClothTexture() {
  return cachedTex('kalesje-camo', () => canvasTex(512, 512, (x, W, H) => {
    drawCamo(x, W, H, { base: '#5f6943', light: '#868a5a', sand: '#86704f', dark: '#3d4038' }, 23090);
    for (let i = 0; i < W; i += 2) { x.fillStyle = `rgba(0,0,0,${i % 4 ? .03 : .055})`; x.fillRect(i, 0, 1, H); x.fillRect(0, i, W, 1); }
    speckle(x, W, H, 3000, 31, .06, .05);
  }, true));
}
/** Skilt: hvit plate med svart skrift. */
function militaryPlateTexture(text) {
  return cachedTex('milplate:' + text, () => canvasTex(512, 150, (x, W, H) => {
    x.fillStyle = '#f6f6f2'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#141414'; x.lineWidth = 7; x.strokeRect(7, 7, W - 14, H - 14);
    x.fillStyle = '#111111'; x.font = '700 112px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(text, W / 2, H / 2 + 7);
  }));
}
/** UV fra boksprojeksjon i bilens egne akser, så kamuflasjen ligger likt over alle deler. */
function boxProjectUV(root, mats, k = 1 / 2.2) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  root.traverse((m) => {
    if (!m.isMesh || !mats.includes(m.material)) return;
    const geo = m.geometry;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = new Float32Array(pos.count * 2);
    M.multiplyMatrices(inv, m.matrixWorld); N.getNormalMatrix(M);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(M); n.fromBufferAttribute(nor, i).applyMatrix3(N);
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      if (ax >= ay && ax >= az) { uv[2 * i] = p.z * k + (n.x > 0 ? 0 : .41); uv[2 * i + 1] = p.y * k; }
      else if (az >= ay) { uv[2 * i] = p.x * k + (n.z > 0 ? .17 : .63); uv[2 * i + 1] = p.y * k; }
      else { uv[2 * i] = p.x * k + .29; uv[2 * i + 1] = p.z * k; }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  });
}
function gwagen(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const { add, poly, rod, ball, cylX, cylZ, plane, fx, topX, at, sides, xs } = carKit(g);
  const DS = THREE.DoubleSide;
  const { zf, zr, R } = GWAGEN;
  const camo = carPaint('#ffffff', { map: camoTexture(), gloss: 0, rough: .82 }); // matt militærlakk
  const cloth = mat('#ffffff', { map: canvasClothTexture(), roughness: 1 });
  const clothDS = mat('#ffffff', { map: canvasClothTexture(), roughness: 1, side: DS });
  const clothDark = mat('#4f5738', { roughness: 1 });
  const black = mat('#1c1e1b', { roughness: .8 });
  const gloss = mat('#151714', { roughness: .45, metalness: .2 });
  const seam = mat('#1d201a', { roughness: .95 });
  const steel = mat('#2f3430', { roughness: .65, metalness: .3 });
  const olive = mat('#4d5636', { roughness: .85 });
  const bumperM = mat('#3d4532', { roughness: .8, metalness: .1 }); // støtfangerne er lakkert mørk grønn
  const rimM = mat('#5b6640', { roughness: .7, metalness: .15 });
  const tireProf = [[.21, -.105], [.31, -.115], [.37, -.113], [.398, -.098], [.41, -.06], [.41, .06], [.398, .098], [.37, .113], [.31, .115], [.21, .105]];
  const tireMat = mat('#ffffff', { roughness: .93, map: treadTexture(), bumpMap: treadTexture(), bumpScale: 2 });
  const liner = mat('#1c1e1b', { roughness: .95 });
  const inside = mat('#2d3129', { roughness: .9 });
  const seatM = mat('#3b4233', { roughness: .95 });
  const red = mat('#a8181d', { roughness: .3, emissive: '#300000' });
  const amber = mat('#e0771e', { roughness: .3, emissive: '#2a1000' });
  const lamp = mat('#e4ebee', { roughness: .1, metalness: .5, emissive: '#30363a' });
  const plateM = mat('#ffffff', { map: militaryPlateTexture('NROF'), roughness: .5 });
  const glass = carGlass('#5a6d76', .4);
  const vinyl = new THREE.MeshStandardMaterial({ color: '#b8bfae', transparent: true, opacity: .45, roughness: .25, metalness: .05, side: DS, depthWrite: false }); // plastvindu i kalesjen
  const lens = new THREE.MeshStandardMaterial({ color: '#e3ecf0', transparent: true, opacity: .22, roughness: .02, metalness: .2, side: DS, depthWrite: false });
  const BW = .83; // halv bredde på karosseriet (uten skjermbreddere)
  const BELT = 1.14; // overkant dører og bakre sidevegger (underkant kalesje)
  const HOOD = 1.185; // panseret ligger litt over vinduslinja
  const FZ = 2.12; // frontplata (grill og lyktehus)
  const DZ = -2.025; // bakkant
  const WS = { z0: .79, y0: 1.2, z1: .68, y1: 1.79 }; // frontruta: står nesten loddrett, langt bak forhjulet
  const DOOR = [.63, -.11]; // døra (forkant, bakkant)

  // ---- Karosseri under vinduslinjen: kantete profil med hjulbuer ----
  // Motorrommet er massivt fram til frontruta; bak er karosseriet et hult skall (sider, bakvegg og gulv), så hytta er åpen innvendig.
  add(sideExtrude([[FZ, .58], [FZ, 1.12], [FZ - .04, HOOD - .02], [FZ - .12, HOOD - .01], [.8, HOOD], [.76, HOOD], [.76, .55], ...arcPts(zf, R, .5, 170, 10, 16), [FZ - .02, .55]], -BW, BW, camo, .035, { seg: 3, offset: -.023 }));
  const SK = .04; // tykkelse på dører og sidevegger
  sides((s) => add(sideExtrude([[.78, BELT], [DZ + .025, BELT], [DZ, BELT - .02], [DZ, .6], [DZ + .025, .56], ...arcPts(zr, R, .5, 170, 10, 16), [.78, .55]], ...xs(s, BW - SK, BW), camo, .017, { seg: 3, offset: -.009 })));
  add(box(2 * (BW - SK), BELT - .58, .02, null, 0, .57, DZ + .017, camo)); // bakvegg under døra
  for (const zc of [zf, zr]) sides((s) => {
    add(sideExtrude([...arcPts(zc, R, .51, 180, 0, 14), ...arcPts(zc, R, .47, 0, 180, 14)], ...xs(s, .56, BW + .005), liner));
    add(box(.02, .5, .94, null, s * .56, .4, zc, liner));
    // Smale, kantete skjermbreddere i bilens lakk.
    const outer = [[zc + .56, .5], [zc + .53, .77], [zc + .4, .93], [zc - .4, .93], [zc - .53, .77], [zc - .56, .5]];
    add(sideExtrude([...outer, ...arcPts(zc, R, .5, 170, 10, 16)], ...xs(s, BW - .005, .86), camo, .006));
    if (zc < 0) add(box(.2, .22, .012, null, s * .72, .18, zc - .52, black)); // skvettlapp bak
  });

  // ---- Panser og skjermer: flatt panser, skjermtoppene litt høyere, blinklys oppå skjermene, låser ----
  sides((s) => {
    add(box(.2, .03, FZ - .78, null, s * .735, HOOD - .025, (FZ + .78) / 2, camo)); // skjermtopp
    add(box(.006, .006, FZ - .8, null, s * .632, HOOD - .002, (FZ + .8) / 2, seam)); // skjøt panser/skjerm
    add(box(.1, .05, .1, null, s * .74, HOOD, FZ - .12, amber), box(.11, .012, .11, null, s * .74, HOOD - .005, FZ - .12, black)); // blinklys
    add(box(.03, .05, .06, null, s * (BW + .01), 1.06, FZ - .14, black)); // panserlås på siden
    add(box(.05, .04, .08, null, s * .58, HOOD - .005, .9, black)); // feste for nedfellbar frontrute
  });
  add(box(1.24, .006, .006, null, 0, HOOD - .002, FZ - .06, seam));
  add(box(1.5, .035, .05, null, 0, HOOD - .005, .83, black)); // luftinntak foran frontruta
  const wsZ = (y) => WS.z0 + (WS.z1 - WS.z0) * (y - WS.y0) / (WS.y1 - WS.y0);
  for (const x of [.42, -.28]) add(rod([x + .2, 1.25, wsZ(1.25) + .015], [x - .22, 1.255, wsZ(1.255) + .015], .007, gloss)); // vindusviskere

  // ---- Frontrute med egen ramme (kan felles ned), harde dører med vindusramme, hengsler, håndtak, speil ----
  add(poly([[-.75, WS.y0 + .04, wsZ(WS.y0 + .04)], [.75, WS.y0 + .04, wsZ(WS.y0 + .04)], [.75, WS.y1 - .04, wsZ(WS.y1 - .04)], [-.75, WS.y1 - .04, wsZ(WS.y1 - .04)]], glass, 2));
  sides((s) => add(beam([s * .79, WS.y0, WS.z0], [s * .79, WS.y1, WS.z1], .08, .07, null, camo))); // rutestolper
  add(beam([-.83, WS.y0 + .02, WS.z0], [.83, WS.y0 + .02, WS.z0], .05, .06, null, camo));
  add(beam([-.83, WS.y1 - .02, WS.z1], [.83, WS.y1 - .02, WS.z1], .06, .06, null, camo));
  add(box(1.7, .025, .05, null, 0, WS.y1 + .005, WS.z1 - .005, black)); // gummilist mot kalesjen
  for (let x = -.75; x <= .76; x += .1) add(cylZ(.009, .012, x, WS.y1 + .02, WS.z1 + .022, steel, 8)); // trykknapper i kalesjekanten
  sides((s) => {
    const X = s * (BW + .002);
    add(sideExtrude([[DOOR[0] - .01, HOOD - .01], [WS.z0 + .01, HOOD - .01], [WS.z1 + .01, WS.y1], [DOOR[0] - .01, WS.y1]], ...xs(s, BW - .03, BW), camo)); // sidestykket ved rutestolpen
    for (const z of DOOR) add(box(.004, .58, .006, null, X + s * .001, .56, z, seam)); // dørspalter
    add(box(.004, .006, DOOR[0] - DOOR[1], null, X, .565, (DOOR[0] + DOOR[1]) / 2, seam));
    add(box(.012, .014, FZ - .02 - (DZ + .02), null, s * (BW + .006), .97, (FZ - .02 + DZ + .02) / 2, camo)); // preget linje langs hele siden
    for (const y of [.68, 1.0]) add(box(.03, .08, .05, null, s * (BW + .012), y, DOOR[0] - .03, gloss)); // utvendige hengsler
    add(box(.022, .035, .14, null, s * (BW + .012), 1.02, DOOR[1] + .1, black)); // dørhåndtak
    add(cylX(.011, .012, s * (BW + .025), steel, 10)).position.set(s * (BW + .025), 1.04, DOOR[1] + .14);
    // Vindusramme på døra med glass og ventilasjonsstolpe.
    const P = (z, y, out = 0) => [s * (BW + out), y, z];
    const F0 = DOOR[0] - .01, F1 = DOOR[1] + .015, TOPY = 1.76;
    add(poly([P(F0 - .02, BELT + .03), P(F1 + .02, BELT + .03), P(F1 + .02, TOPY - .03), P(F0 - .02, TOPY - .03)], glass, 2));
    for (const [a, b, vent] of [[[F0, BELT], [F0 - .01, TOPY]], [[F1, BELT], [F1, TOPY]], [[F0, TOPY - .01], [F1, TOPY - .01]], [[F0, BELT + .015], [F1, BELT + .015]], [[F0 - .14, BELT], [F0 - .145, TOPY - .01], true]])
      add(beam(P(a[0], a[1], .004), P(b[0], b[1], .004), vent ? .02 : .025, vent ? .03 : .035, null, vent ? black : camo));
    // Speil: svart arm fra dørhengslet, stort rektangulært speil.
    add(rod([s * (BW + .02), 1.18, DOOR[0] - .03], [s * .94, 1.24, DOOR[0] - .03], .012, black));
    add(box(.035, .2, .13, null, s * .952, 1.16, DOOR[0] - .03, black));
    add(plane(.03, .17, mat('#202428', { roughness: .1, metalness: .7 }), s * .952, 1.255, DOOR[0] - .097, Math.PI));
    add(box(.13, .03, .6, null, s * .8, .42, (DOOR[0] + DOOR[1]) / 2, black)); // trinn under døra
    add(box(.03, .05, (zf - .52) - (zr + .52), null, s * (BW + .004), .52, (zf + zr) / 2, black)); // svart terskel mellom hjulene
  });
  add(cylX(.05, .012, -(BW + .006), black, 20)).position.set(-(BW + .006), .95, -.5); // tanklokk høyre side

  // ---- Kalesje: lav front som stiger fra frontruta til B-stolpen, høyere lasterom bak med plastvinduer ----
  const TOP = [[BW, 1.99], [.81, 2.025], [.72, 2.045], [0, 2.06], [-.72, 2.045], [-.81, 2.025], [-BW, 1.99]], TK = .018;
  const roof = (y0) => [[-BW, y0], [BW, y0], ...TOP];
  const ZB = -.08; // B-stolpen: her slutter skråtaket og lasteromsdelen begynner
  const FRONT = [WS.z1 - .005, WS.y1 + .01], BACK = [ZB, 1.92]; // takkanten (ytterst) foran og bak på skråtaket
  const edgeY = (z) => FRONT[1] + (BACK[1] - FRONT[1]) * (FRONT[0] - z) / (FRONT[0] - BACK[0]);
  // Skråtaket: profilen (bue på tvers) trukket rett fra toppen av frontruta og bakover/oppover.
  const loft = (prof, A, B, m) => {
    const v = [];
    for (let i = 0; i < prof.length - 1; i++) {
      const [x0, d0] = prof[i], [x1, d1] = prof[i + 1];
      v.push(x0, A[1] + d0, A[0], x0, B[1] + d0, B[0], x1, A[1] + d1, A[0], x1, A[1] + d1, A[0], x0, B[1] + d0, B[0], x1, B[1] + d1, B[0]);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.computeVertexNormals();
    return shade(new THREE.Mesh(geo, m));
  };
  const TOPF = TOP.map(([x, y]) => [x, y - TOP[0][1]]);
  add(loft(TOPF, FRONT, BACK, clothDS));
  add(fx([[-BW, WS.y1 - .01], [BW, WS.y1 - .01], ...TOPF.map(([x, dy]) => [x, FRONT[1] + dy])], FRONT[0] - .012, FRONT[0] + .006, cloth)); // forkanten over frontruta
  sides((s) => { // sidestykke over døra (lerret), og stropp ned til vindusramma
    const P = (z, y) => [s * (BW - .002), y, z];
    add(poly([P(DOOR[0] + .02, 1.755), P(ZB, 1.755), P(ZB, edgeY(ZB)), P(DOOR[0] + .02, edgeY(DOOR[0] + .02))], clothDS, 0));
    add(beam([s * (BW + .002), edgeY(DOOR[0] + .03) + .005, DOOR[0] + .03], [s * (BW + .002), edgeY(ZB + .01) + .005, ZB + .01], .012, .03, null, clothDark)); // fald langs skråkanten
  });
  // Lasteromsdelen er høyere enn skråtaket: forkant (trinnet over B-stolpen), tak, sider med to vinduer, bakstykke med åpning bak vinduet i døra.
  add(fx([...TOP, ...TOPF.map(([x, dy]) => [x, BACK[1] + dy - .01]).reverse()], ZB - .012, ZB + .004, cloth));
  add(fx([...TOP, ...TOP.map(([x, y]) => [x * (1 - TK / BW), y - TK]).reverse()], DZ + .003, ZB + .005, cloth));
  add(fx(roof(BELT), DZ - .015, DZ + .003, cloth, 0, [[[-.7, 1.36], [.28, 1.36], [.28, 1.78], [-.7, 1.78]]]));
  const WIN = [[-.38, -.95], [-1.29, -1.82]];
  sides((s) => {
    const wall = (z0, z1, y0, y1) => add(box(TK, y1 - y0, z0 - z1, null, s * (BW - TK / 2), y0, (z0 + z1) / 2, cloth));
    wall(ZB + .005, WIN[0][0], BELT, 1.99); wall(WIN[0][1], WIN[1][0], BELT, 1.99); wall(WIN[1][1], DZ + .003, BELT, 1.99);
    for (const [z0, z1] of WIN) { wall(z0, z1, BELT, 1.34); wall(z0, z1, 1.72, 1.99); }
  });
  // Spiler (bøyler) under lerretet: synes innvendig og som en svak rygg utvendig. Den fremste dekker overgangen fra skråtaket.
  for (const z of [ZB, -.72, -1.36, DZ + .02]) add(fx([[-BW - .004, BELT + .02], [-BW + .04, BELT + .02], [-BW + .04, 1.965], [-.78, 1.997], [0, 2.03], [.78, 1.997], [BW - .04, 1.965], [BW - .04, BELT + .02],
    [BW + .004, BELT + .02], [BW + .004, 1.992], [.81, 2.03], [0, 2.066], [-.81, 2.03], [-BW - .004, 1.992]], z - .015, z + .015, clothDark));
  sides((s) => {
    add(box(.012, .03, ZB - DZ, null, s * (BW + .004), 1.975, (ZB + DZ) / 2, clothDark)); // fald langs takkanten
    add(box(.01, .045, ZB - DZ, null, s * (BW + .004), BELT + .005, (ZB + DZ) / 2, clothDark)); // nedre fald
    // Plastvinduer med falset kant.
    for (const [z0, z1] of WIN) {
      const P = (z, y) => [s * (BW + .006), y, z];
      add(poly([P(z0, 1.34), P(z1, 1.34), P(z1, 1.72), P(z0, 1.72)], vinyl, 2));
      for (const [a, b] of [[[z0, 1.33], [z1, 1.33]], [[z0, 1.73], [z1, 1.73]], [[z0, 1.33], [z0, 1.73]], [[z1, 1.33], [z1, 1.73]]]) add(beam(P(...a), P(...b), .03, .012, null, clothDark));
    }
    // Trykknapper og snørekroker langs underkanten av kalesjen.
    for (let z = ZB - .05; z > DZ + .02; z -= .17) add(box(.018, .03, .03, null, s * (BW + .012), BELT - .03, z, steel));
  });
  add(box(1.66, .03, .012, null, 0, BELT + .005, DZ - .021, clothDark));
  for (const x of [-.82, .82]) add(box(.03, 1.99 - BELT - .04, .012, null, x, BELT + .02, DZ - .021, clothDark));

  // ---- Takgrind over lasterommet: rørramme med netting, antennefester foran, GPS-kuppel ----
  const rack = mat('#5a6540', { roughness: .6, metalness: .3 });
  const RZ = [ZB - .03, DZ + .05];
  sides((s) => {
    add(rod([s * .74, 2.12, RZ[0]], [s * .74, 2.12, RZ[1]], .016, rack));
    for (const z of [RZ[0], -.72, -1.36, RZ[1]]) add(rod([s * .78, 2.035, z], [s * .74, 2.12, z], .014, rack));
    // Antennefeste på hjørnet foran, med fjær og piskantenne.
    add(box(.12, .03, .1, null, s * .74, 2.105, RZ[0], rack), cyl(.03, .04, .09, null, s * .74, 2.135, RZ[0], 12, black));
    add(cyl(.016, .016, .1, null, s * .74, 2.225, RZ[0], 8, steel), rod([s * .74, 2.32, RZ[0]], [s * .74, 3.3, RZ[0] - .03], .006, gloss));
  });
  for (let i = 0; i <= 6; i++) add(rod([-.74, 2.12, RZ[0] + (RZ[1] - RZ[0]) * i / 6], [.74, 2.12, RZ[0] + (RZ[1] - RZ[0]) * i / 6], .013, rack));
  for (const x of [-.5, -.25, 0, .25, .5]) add(rod([x, 2.13, RZ[0]], [x, 2.13, RZ[1]], .006, rack)); // netting (langsgående)
  add(box(.3, .02, .3, null, -.25, 2.11, -.4, rack), at(new THREE.Mesh(new THREE.SphereGeometry(.12, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat('#8d9286', { roughness: .6 })), -.25, 2.13, -.4)); // GPS-kuppel

  // ---- Front: svart grill med vannrette ribber og stjerne i ring, runde lykter i svarte lyktehus, hvitt skilt ----
  add(fx([[-.43, .64], [.43, .64], [.43, 1.08], [-.43, 1.08]], FZ, FZ + .015, black, .004));
  for (let i = 0; i < 11; i++) add(box(.82, .016, .02, null, 0, .66 + i * .037, FZ + .018, gloss));
  const starM = mat('#2a2d29', { roughness: .6, metalness: .2 });
  const star = new THREE.Group();
  star.add(new THREE.Mesh(new THREE.TorusGeometry(.085, .009, 8, 32), starM));
  for (const a of [90, 210, 330]) { const sp = box(.014, .085, .008, null, 0, 0, 0, starM); sp.position.set(Math.cos(a * DEG) * .0425, Math.sin(a * DEG) * .0425, 0); sp.rotation.z = (a - 90) * DEG; star.add(sp); }
  star.position.set(0, .87, FZ + .042); add(star);
  add(plane(.34, .09, plateM, -.255, .87, FZ + .045)); // skiltet sitter til venstre i grillen (sett forfra)
  const rr = (x0, y0, x1, y1, r) => [...arcPts(x1 - r, y1 - r, r, 0, 90, 4), ...arcPts(x0 + r, y1 - r, r, 90, 180, 4), ...arcPts(x0 + r, y0 + r, r, 180, 270, 4), ...arcPts(x1 - r, y0 + r, r, 270, 360, 4)];
  sides((s) => {
    add(fx(rr(s * .62 - .15, .7, s * .62 + .15, 1.04, .05), FZ - .06, FZ + .04, black, .012)); // kantete, svart lyktehus
    add(cylZ(.1, .03, s * .62, .87, FZ + .05, gloss, 28)); // lyktesokkel
    add(cylZ(.085, .02, s * .62, .87, FZ + .065, lamp, 28));
    add(at(new THREE.Mesh(new THREE.TorusGeometry(.093, .013, 8, 28), gloss), s * .62, .87, FZ + .075));
    add(poly(Array.from({ length: 14 }, (_, i) => [s * .62 + Math.cos(i * Math.PI / 7) * .085, .87 + Math.sin(i * Math.PI / 7) * .085, FZ + .078]), lens, 2));
  });
  // Under grillen: styredemper og slepekroker. Støtfanger: kraftig stålprofil med slepeløkke i midten.
  add(box(1.0, .06, .06, null, 0, .6, FZ - .01, black));
  for (const x of [-.5, .5]) add(box(.07, .07, .07, null, x, .6, FZ + .04, black));
  add(topX([[-.87, FZ - .02], [.87, FZ - .02], [.87, FZ + .1], [.85, FZ + .12], [-.85, FZ + .12], [-.87, FZ + .1]], .42, .6, bumperM, .01));
  add(box(.3, .06, .006, null, 0, .47, FZ + .122, black)); // utsparing i støtfangeren
  add(at(new THREE.Mesh(new THREE.TorusGeometry(.045, .012, 8, 18).rotateY(Math.PI / 2), steel), 0, .655, FZ + .06)); // slepeløkke
  add(beam([0, .42, FZ - .02], [0, .3, 1.75], 1.1, .02, null, steel)); // understellsbeskyttelse

  // ---- Bak: sidehengslet bakdør (hengsler på høyre side) med vindu og reservehjul, runde baklys ----
  const DX0 = -.8, DX1 = .38; // døra: fra høyre hjørne (−x) til kannebraketten
  const door = (pts, m) => add(poly(pts.map(([x, y]) => [x, y, DZ - .032]), m, 2));
  add(box(DX1 - DX0, BELT - .6, .02, null, (DX0 + DX1) / 2, .6, DZ - .01, camo)); // nedre stålpanel
  for (const x of [DX0, DX1]) add(box(.008, 1.86 - .6, .008, null, x, .6, DZ - .025, seam)); // dørspalter
  add(box(DX1 - DX0 + .008, .008, .008, null, (DX0 + DX1) / 2, .6, DZ - .025, seam));
  for (const [a, b] of [[[DX0 + .03, BELT], [DX0 + .03, 1.84]], [[DX1 - .03, BELT], [DX1 - .03, 1.84]], [[DX0 + .03, 1.84], [DX1 - .03, 1.84]], [[DX0 + .03, BELT + .02], [DX1 - .03, BELT + .02]]])
    add(beam([a[0], a[1], DZ - .045], [b[0], b[1], DZ - .045], .05, .035, null, olive));
  door([[DX0 + .1, 1.36], [DX1 - .1, 1.36], [DX1 - .1, 1.78], [DX0 + .1, 1.78]], vinyl);
  for (const y of [.72, 1.62]) add(box(.05, .1, .04, null, DX0 - .02, y, DZ - .04, gloss)); // hengsler
  add(box(.14, .035, .03, null, DX1 - .13, 1.0, DZ - .04, black)); // dørhåndtak
  const spare = new THREE.Group();
  const sTire = lathe(tireProf, null, 44, tireMat); sTire.rotation.x = Math.PI / 2; spare.add(sTire);
  spare.add(cylZ(.21, .1, 0, 0, 0, rimM, 32), cylZ(.205, .012, 0, 0, -.07, rimM, 32), cylZ(.15, .012, 0, 0, -.08, rimM, 28), cylZ(.05, .05, 0, 0, -.1, steel, 16));
  for (let i = 0; i < 8; i++) { const a = (i * 45 + 22.5) * DEG; spare.add(cylZ(.018, .006, Math.cos(a) * .12, Math.sin(a) * .12, -.087, mat('#20241a', { roughness: .8 }), 12)); }
  spare.position.set((DX0 + DX1) / 2 - .02, 1.0, DZ - .16);
  add(spare, box(.12, .12, .05, null, (DX0 + DX1) / 2 - .02, .94, DZ - .06, steel));
  sides((s) => {
    const x0 = s * .7;
    add(box(.18, .2, .02, null, x0, .46, DZ - .077, black)); // lyktehus i støtfangerhjørnet
    add(cylZ(.068, .025, x0, .56, DZ - .09, red, 24), cylZ(.03, .02, x0 + s * .07, .63, DZ - .09, amber, 16));
  });
  add(topX([[-.86, DZ], [.86, DZ], [.86, DZ - .07], [.84, DZ - .09], [-.84, DZ - .09], [-.86, DZ - .07]], .44, .6, bumperM, .008));
  add(box(.12, .08, .08, null, 0, .4, DZ - .115, steel)); // slepekrok (militær)
  add(at(new THREE.Mesh(new THREE.TorusGeometry(.04, .012, 8, 18), steel), 0, .44, DZ - .155));
  // Kannebrakett med jerrykanne på venstre bakre hjørne; skiltet sitter på braketten.
  add(box(.38, .05, .2, null, .62, .64, DZ - .095, steel));
  add(box(.32, .46, .16, null, .62, .69, DZ - .085, olive), box(.2, .04, .05, null, .62, 1.15, DZ - .085, olive));
  for (const x of [.45, .79]) add(box(.02, .5, .2, null, x, .64, DZ - .095, steel));
  add(box(.38, .18, .02, null, .62, .66, DZ - .185, steel)); // skilteplate
  add(plane(.34, .1, plateM, .62, .7, DZ - .197, Math.PI));
  add(box(.08, .03, .04, null, .62, .83, DZ - .195, black)); // skiltlys

  // ---- Interiør: enkel militær hytte, åpen bak mot lasterommet med langsgående benker ----
  const mattM = mat('#23261f', { roughness: .97 }), dashM = mat('#24271f', { roughness: .75 }), metal = mat('#8b9094', { roughness: .4, metalness: .7 });
  const seatD = mat('#2f3529', { roughness: .95 }), dial = mat('#0e100d', { roughness: .3 }), ivory = mat('#d8d8c8', { roughness: .6 });
  add(box(2 * (BW - SK) - .01, .06, .88, null, 0, .56, .29, mattM)); // gummimatte foran (slutter før torpedoveggen)
  add(box(2 * (BW - SK) - .01, .06, 1.88, null, 0, .56, -1.09, olive)); // lakkert lasteromsgulv
  for (let x = -.5; x <= .51; x += .2) add(box(.03, .012, 1.84, null, x, .62, -1.09, olive)); // ribber i gulvet
  add(box(2 * (BW - SK) - .01, .56, .02, null, 0, .58, .745, inside)); // torpedovegg
  add(box(.3, .16, .8, null, 0, .62, .3, mattM)); // tunnel
  // Dashbord med skrå front, hylle, instrumenter, knapperad og håndtak på passasjersiden.
  add(sideExtrude([[.75, .88], [.75, 1.165], [.73, 1.18], [.5, 1.17], [.465, 1.14], [.49, .9], [.52, .88]], -BW + SK + .01, BW - SK - .01, dashM, .008));
  add(topX([[.16, .51], [.64, .51], [.64, .7], [.16, .7]], 1.165, 1.245, dashM, .015)); // instrumenthus
  for (const [x, r] of [[.3, .048], [.42, .048], [.52, .03]]) add(cylZ(r + .006, .012, x, 1.205, .508, metal, 24), cylZ(r, .014, x, 1.205, .506, dial, 24), box(.004, r * .8, .004, null, x, 1.205, .498, ivory));
  for (let i = 0; i < 6; i++) add(cylZ(.011, .02, .12 - i * .05, 1.08, .468, i % 3 ? gloss : metal, 12));
  add(box(.2, .06, .02, null, 0, .98, .472, gloss)); // varmeregulering
  for (const x of [-.64, .68]) add(cylZ(.04, .02, x, 1.1, .472, gloss, 20)); // luftdyser
  add(rod([-.56, 1.1, .44], [-.22, 1.1, .44], .012, gloss), rod([-.56, 1.1, .44], [-.56, 1.1, .48], .012, gloss), rod([-.22, 1.1, .44], [-.22, 1.1, .48], .012, gloss));
  // Samband på hylla: radio med håndsett.
  add(box(.26, .11, .2, null, -.12, 1.18, .62, olive), box(.22, .07, .01, null, -.12, 1.2, .514, dial), cylZ(.014, .02, -.05, 1.235, .506, metal, 12), cylZ(.014, .02, -.19, 1.235, .506, metal, 12));
  // Ratt på skrå søyle, girspak, fordelergir, håndbrekk og pedaler.
  const wheel = new THREE.Group();
  wheel.add(shade(new THREE.Mesh(new THREE.TorusGeometry(.2, .015, 12, 44), gloss)), cylZ(.055, .04, 0, 0, .012, gloss, 22));
  for (const a of [0, 180, 270]) wheel.add(beam([Math.cos(a * DEG) * .045, Math.sin(a * DEG) * .045, .01], [Math.cos(a * DEG) * .195, Math.sin(a * DEG) * .195, 0], .032, .014, null, gloss));
  wheel.position.set(.4, 1.13, .32); wheel.rotation.x = 32 * DEG;
  add(wheel, rod([.4, 1.12, .34], [.4, .93, .62], .028, gloss), rod([.4, 1.09, .39], [.58, 1.11, .37], .007, gloss), rod([.4, 1.09, .39], [.22, 1.11, .37], .007, gloss));
  const lever = (x, z, y, tz, m = gloss) => add(rod([x, .76, z], [x, y, z + tz], .009, metal), ball(.024, x, y, z + tz, m));
  lever(.03, .36, 1.03, -.05); lever(-.07, .28, .93, -.03); lever(-.07, .19, .9, -.02);
  add(cylZ(.07, .1, .03, .78, .36, mattM, 18), rod([.14, .74, -.16], [.14, .86, .08], .014, gloss));
  for (const x of [.27, .38, .5]) add(box(.06, .075, .012, null, x, .7, .64, gloss), rod([x, .77, .646], [x, .9, .7], .008, metal));
  // Seter: pute og rygg med runde kanter, nakkestøtte, ramme og sikkerhetsbelte.
  for (const x of [-.42, .42]) {
    const cushion = topX([[x - .24, -.22], [x + .24, -.22], [x + .24, .28], [x - .24, .28]], .7, .84, seatM, .035);
    add(cushion, box(.4, .07, .4, null, x, .62, .02, gloss));
    for (const k of [-.08, .08]) add(box(.006, .004, .42, null, x + k, .84, .03, seatD)); // sømmer
    const back = new THREE.Group(); back.position.set(x, .8, -.2); back.rotation.x = -.2;
    back.add(fx([[-.235, 0], [.235, 0], [.235, .5], [.2, .56], [-.2, .56], [-.235, .5]], -.055, .055, seatM, .03), fx([[-.12, .62], [.12, .62], [.12, .76], [-.12, .76]], -.04, .04, seatM, .025));
    for (const k of [-.06, .06]) back.add(rod([k, .54, 0], [k, .64, 0], .006, metal));
    for (const k of [-.08, .08]) back.add(box(.006, .46, .004, null, k, .05, .056, seatD));
    add(back);
    const bx = Math.sign(x) * (BW - .055); // belte ved B-stolpen
    add(beam([bx, 1.6, DOOR[1] - .02], [bx, .72, DOOR[1]], .045, .004, null, gloss), box(.05, .06, .03, null, bx, 1.58, DOOR[1] - .02, gloss));
  }
  // Dørene innvendig: plate, armlene, håndtak og vinduskrank. Benker i lasterommet.
  sides((s) => {
    const X = s * (BW - SK - .008), dc = (DOOR[0] + DOOR[1]) / 2;
    add(box(.014, .46, DOOR[0] - DOOR[1] - .06, null, X, .66, dc, inside), box(.05, .035, .3, null, s * (BW - SK - .03), .93, dc - .08, gloss), box(.02, .03, .09, null, s * (BW - SK - .025), 1.06, dc + .18, metal));
    add(cylX(.028, .016, 0, gloss, 18)).position.set(s * (BW - SK - .022), .83, dc + .16);
    add(rod([s * (BW - SK - .03), .83, dc + .16], [s * (BW - SK - .035), .76, dc + .1], .008, metal));
    for (const x of [.46, .56, .66]) add(box(.085, .022, 1.62, null, s * x, .98, -1.12, seatM));
    for (const z of [-.4, -.95, -1.5, -1.88]) add(box(.3, .02, .03, null, s * .57, .958, z, steel), rod([s * .44, .62, z], [s * .44, .96, z], .011, steel));
    for (const y of [1.2, 1.34]) add(box(.018, .07, 1.62, null, s * (BW - .06), y, -1.12, seatM));
    add(box(.34, .1, .012, null, s * .38, 1.72, .62, seatD)); // solskjerm
  });
  add(box(.2, .055, .02, null, 0, 1.64, .62, gloss), plane(.18, .042, mat('#9aa4a8', { roughness: .08, metalness: .9 }), 0, 1.6675, .609, Math.PI)); // innvendig speil

  // ---- Understell: stigeramme, stive aksler, skrufjærer, tank, eksos ----
  sides((s) => add(box(.1, .14, 4.0, null, s * .45, .34, -.05, steel)));
  for (const z of [1.85, .9, -.3, -1.7]) add(box(.8, .08, .08, null, 0, .36, z, steel));
  for (const zc of [zf, zr]) {
    add(rod([-.66, R, zc], [.66, R, zc], .045, steel));
    add(at(new THREE.Mesh(new THREE.SphereGeometry(.13, 14, 10), steel), .12, R, zc));
    sides((s) => {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(.08, .014, 6, 16), steel);
      for (let i = 0; i < 4; i++) { const c = coil.clone(); c.rotation.x = Math.PI / 2; c.position.set(s * .5, R + .06 + i * .045, zc + .1); add(shade(c)); }
    });
  }
  add(box(.32, .24, .5, null, .1, .34, .2, steel)); // fordelerkasse
  add(box(.7, .22, .45, null, .05, .36, -1.78, steel)); // tank
  add(rod([-.36, .3, .9], [-.36, .28, DZ + .02], .028, steel), cylZ(.035, .1, -.36, .28, DZ - .01, mat('#8c9197', { roughness: .4, metalness: .7 })));
  add(rod([-.6, .46, zf + .25], [.6, .46, zf + .25], .02, steel)); // styrestag

  // ---- Hjul: terrengdekk på grønne militære stålfelger ----
  const rimD = mat('#56603c', { roughness: .7, metalness: .15, side: DS });
  for (const zc of [zf, zr]) sides((s) => {
    const wg = new THREE.Group();
    const tire = lathe(tireProf, null, 44, tireMat); tire.rotation.z = Math.PI / 2; wg.add(tire);
    wg.add(shade(new THREE.Mesh(new THREE.CylinderGeometry(.21, .21, .18, 28, 1, true).rotateZ(Math.PI / 2), rimD)));
    wg.add(cylX(.205, .015, .045, rimM, 32), cylX(.15, .012, .052, rimM, 28));
    add(wg);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.155, .01, 6, 32).rotateY(Math.PI / 2), rimM); ring.position.x = .056; wg.add(ring);
    for (let i = 0; i < 8; i++) { const a = (i * 45 + 22.5) * DEG, c = cylX(.018, .006, .056, mat('#20241a', { roughness: .8 }), 12); c.position.set(.056, Math.cos(a) * .12, Math.sin(a) * .12); wg.add(c); }
    wg.add(cylX(.07, .05, .07, rimM, 22), cylX(.04, .03, .105, steel, 16));
    for (let i = 0; i < 5; i++) { const a = i * 72 * DEG, n = cylX(.012, .02, .095, steel, 6); n.position.set(.095, Math.cos(a) * .055, Math.sin(a) * .055); wg.add(n); }
    wg.position.set(s * GWAGEN.track, R, zc);
    if (s < 0) wg.scale.x = -1;
  });
  boxProjectUV(g, [camo], 1 / 3.3);
  boxProjectUV(g, [cloth, clothDS], 1 / 3.3);
  add(contactShadow(GWAGEN.W * .95, GWAGEN.L * .95));
  g.scale.set(w / GWAGEN.W, h / GWAGEN.H, d / GWAGEN.L);
  return g;
}

const CAR_MODELS = { amarok: (o) => amarok(o), volvo240, gwagen };
function carModel(o) { return (CAR_MODELS[variantKey(o)] || amarok)(o); }

// ---------- Oppgaver ----------
/** Olivengrønn militærmaling, litt slitt (riper og blankt metall der den er skrapt av). */
function wornOlive(color = '#ffffff', opts = {}) {
  const t = cachedTex('wornolive', () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = '#5b6646'; x.fillRect(0, 0, W, H);
    speckle(x, W, H, 600, 41, .08, .06);
    const r = rng(19);
    for (let i = 0; i < 26; i++) {
      x.strokeStyle = r() < .7 ? `rgba(150,150,140,${.25 + r() * .3})` : 'rgba(30,34,24,.35)'; x.lineWidth = .6 + r();
      const u = r() * W, v = r() * H, a = r() * Math.PI, L = 2 + r() * 8;
      x.beginPath(); x.moveTo(u, v); x.lineTo(u + Math.cos(a) * L, v + Math.sin(a) * L); x.stroke();
    }
  }, true));
  return mat(color, { map: t, roughness: .68, metalness: .2, ...opts });
}
/**
 * Ammokasse av stål (som M2A1): kasse med pregede felt på langsidene, bunnkant, lokk som går utenpå med hevet midtfelt,
 * hengsel bak, låsebøyle på kortenden og nedfelt bærehåndtak på lokket.
 */
function ammoCan(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), od = wornOlive(), dark = wornOlive('#9aa08c');
  g.add(box(w * .94, h * .8, d * .9, null, 0, 0, 0, od));
  g.add(box(w * .96, .012, d * .92, null, 0, 0, 0, od));
  for (const s of [-1, 1]) g.add(box(w * .76, h * .5, .005, null, 0, h * .14, s * (d * .45 + .0024), od));
  g.add(box(w, h * .12, d, null, 0, h * .8, 0, od));
  g.add(box(w * .86, h * .03, d * .8, null, 0, h * .92, 0, od));
  const hinge = cyl(.008, .008, w * .82, null, 0, 0, 0, 10, dark); hinge.rotation.z = Math.PI / 2; hinge.position.set(0, h * .86, -d / 2 - .002); g.add(hinge);
  // Låsebøyle: plate som ligger an mot kortenden, med akse nede og krok over lokkanten.
  g.add(box(.008, h * .36, d * .5, null, w / 2 + .006, h * .54, 0, dark));
  g.add(box(.018, .012, d * .5, null, w / 2 - .001, h * .9, 0, dark));
  const pin = cyl(.006, .006, d * .56, null, 0, 0, 0, 10, dark); pin.rotation.x = Math.PI / 2; pin.position.set(w / 2 + .006, h * .54, 0); g.add(pin);
  // Bærehåndtak (nedfelt) med to fester.
  g.add(box(w * .4, .007, d * .13, null, 0, h * .95 + .003, 0, dark));
  for (const s of [-1, 1]) g.add(box(.02, .012, d * .2, null, s * w * .22, h * .95 - .002, 0, dark));
  return g;
}
/**
 * Oppgavepunkt: skilt (brunt eller grønt, «!» eller «?») på en stake. Store punkter står i en malt rute på bakken
 * med pil i skuddretningen (fronten), som startposisjonen.
 */
function task(o) {
  const c = CATALOG[o.type], { w, d, h } = dims(o);
  const g = new THREE.Group(), big = w >= .5;
  const col = tintOf(o)?.fill || '#7a5a36', sign = c.signs?.includes(o.sign) ? o.sign : c.sign || '?';
  const face = signTexture(sign, col, '#ffffff', false);
  const front = mat('#ffffff', { map: face }), side = mat(col);
  if (big) {
    const paint = mat(col, { roughness: .9 }), t = .04;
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
  g.add(box(w * .9, .02, d * .9, col));
  g.add(box(.03, h * .55, .03, C.wood, 0, .02, 0));
  const s = shade(new THREE.Mesh(new THREE.BoxGeometry(w * .8, h * .4, .02), [side, side, side, side, front, side]));
  s.position.set(0, h - h * .2, .01);
  g.add(s);
  return g;
}
/** Øvingsgranatkast, mål: rund/oval eller firkantet ring med midtfelt, flatt på bakken. */
function grenadeArea(o) {
  const { w, d } = dims(o);
  const g = new THREE.Group(), rect = o.shape === 'rect';
  const outline = (f, S = new THREE.Shape()) => {
    if (rect) { S.moveTo(-w * f / 2, -d * f / 2); S.lineTo(w * f / 2, -d * f / 2); S.lineTo(w * f / 2, d * f / 2); S.lineTo(-w * f / 2, d * f / 2); S.closePath(); }
    else S.absellipse(0, 0, w * f / 2, d * f / 2, 0, Math.PI * 2, false);
    return S;
  };
  const flat = (shape, color, y) => {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shape, 48), mat(color, { side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
    return m;
  };
  const ring = outline(1);
  ring.holes.push(outline(.88, new THREE.Path()));
  g.add(flat(ring, '#947238', .012), flat(outline(.32), '#d9d0ae', .013));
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
/** M72 (lukket rør) liggende: olivengrønt rør med gummilokk i begge ender, avtrekkerhus og siktedeksler på oversiden. */
function m72Tube(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), R = .034, L = .67;
  const olive = wornOlive('#e6ead9', { roughness: .72, metalness: .05 }), dark = mat('#2c331f', { roughness: .7 }), rubber = mat('#1f2326', { roughness: .9 });
  const tubeX = (r, len, x, m) => { const c = shade(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 28).rotateZ(Math.PI / 2), m)); c.position.set(x, R + .004, 0); return c; };
  g.add(tubeX(R, L - .07, 0, olive));
  for (const s of [-1, 1]) {
    g.add(tubeX(R + .004, .035, s * (L / 2 - .0175), rubber)); // endelokk
    g.add(tubeX(R + .006, .006, s * (L / 2 - .038), dark)); // klemring
    g.add(tubeX(R + .0015, .01, s * .17, dark)); // skjøt mellom yttre og indre rør
  }
  g.add(box(.115, .024, .052, null, .045, 2 * R + .002, 0, olive)); // avtrekkerhus
  g.add(box(.03, .014, .022, null, .075, 2 * R + .026, 0, rubber)); // avtrekkerdeksel
  g.add(box(.022, .01, .03, null, .0, 2 * R + .026, 0, dark)); // sikring
  g.add(box(.04, .018, .036, null, -.2, 2 * R + .002, 0, dark)); // bakre sikte (nedfelt)
  g.add(box(.03, .016, .03, null, .25, 2 * R + .002, 0, dark)); // fremre sikte (nedfelt)
  for (const x of [-.29, .29]) g.add(box(.012, .012, 2 * R + .012, null, x, R * 2 - .004, 0, dark)); // reimfester
  // Bærereim: flat stropp fra feste til feste som ligger løst i en bue ved siden av røret.
  const strap = mat('#3b412f', { roughness: .95 });
  const sp = Array.from({ length: 11 }, (_, i) => { const t = i / 10; return [-.29 + .58 * t, .003, -(R + .014 + .045 * Math.sin(Math.PI * t))]; });
  for (let i = 0; i < 10; i++) g.add(beam(sp[i], sp[i + 1], .003, .026, null, strap));
  for (const x of [-.29, .29]) g.add(beam([x, .003, -(R + .014)], [x, R * 2 - .004, -R - .004], .022, .003, null, strap));
  g.scale.set(w / L, h / (2 * R + .03), d / (2 * R + .01));
  return g;
}
/**
 * Quadkopter (sammenleggbar type, utfoldet): avrundet kropp med lysere topp, armer til fire børsteløse motorer med
 * tobladede propeller, kamera på gimbal foran (+z), lys under fremre armer og landingsbein.
 */
function drone(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const shell = mat('#3a4047', { roughness: .45, metalness: .1 }), top = mat('#5d666f', { roughness: .4 }), black = mat('#151719', { roughness: .35 });
  const metal = mat('#a3abb1', { roughness: .3, metalness: .7 }), propM = mat('#23272c', { roughness: .5 });
  const bw = w * .3, bd = d * .58, bh = h * .38, by = h * .3;
  const body = shade(new THREE.Mesh(new THREE.SphereGeometry(.5, 28, 16), shell)); body.scale.set(bw, bh, bd); body.position.y = by + bh / 2; g.add(body);
  const lid = shade(new THREE.Mesh(new THREE.SphereGeometry(.5, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), top)); lid.scale.set(bw * .84, bh * .82, bd * .88); lid.position.y = by + bh / 2 + .003; g.add(lid);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const mx = sx * (w / 2 - .075), mz = sz * (d / 2 - .07), my = by + bh * .55;
    g.add(beam([sx * bw * .3, my, sz * bd * .22], [mx, my, mz], .016, .012, null, shell));
    g.add(cyl(.016, .018, .022, null, mx, my - .012, mz, 18, shell));
    g.add(cyl(.0145, .0145, .01, null, mx, my + .01, mz, 18, metal));
    g.add(cyl(.0045, .0045, .008, null, mx, my + .02, mz, 8, metal));
    const pg = new THREE.Group(); pg.position.set(mx, my + .026, mz); pg.rotation.y = sx * sz * .7 + .3;
    for (const s of [-1, 1]) { const b = box(.07, .0025, .015, null, s * .039, 0, 0, propM); b.rotation.x = s * .14; pg.add(b); }
    g.add(pg);
    g.add(beam([mx * .92, my - .012, mz * .92], [mx * .97, 0, mz * .97], .007, .007, null, shell));
    if (sz > 0) { const led = shade(new THREE.Mesh(new THREE.SphereGeometry(.005, 8, 6), mat(sx > 0 ? '#3ddc6a' : '#ff4136', { emissive: sx > 0 ? '#1f9a3e' : '#c01818' }))); led.position.set(mx, my - .025, mz); g.add(led); }
  }
  const cz = bd / 2 - .006, cy = by + bh * .2;
  g.add(box(.032, .02, .022, null, 0, cy, cz, black));
  const cam = shade(new THREE.Mesh(new THREE.SphereGeometry(.018, 18, 12), black)); cam.position.set(0, cy - .006, cz + .017); g.add(cam);
  const lens = new THREE.Mesh(new THREE.CircleGeometry(.009, 18), mat('#0b1a2a', { roughness: .08, metalness: .6 })); lens.position.set(0, cy - .006, cz + .0352); g.add(lens);
  return g;
}
/**
 * Riflemagasin som Magpul PMAG 30 (5,56): svart polymer, kropp som er rett øverst og krummer forover nederst, hevet
 * grepsfelt med riller på begge sider, tre ribber foran og bak nederst, utvidet bunnplate med leppe foran, mater og
 * leppene på toppen. Ingen skrift. Bygges stående sett fra høyre (x = forover, y = opp, toppen i y = 0, mm) og legges
 * på venstre side som våpnene, så det ligger samme vei som riflen: toppen mot −z og bunnen krummer mot +x (munningen).
 * 2D-symbolet (icon.magRifle i catalog.js) er laget av det samme omrisset, så målene stemmer.
 */
const PMAG = { L: 190, HALF: 30.5, BEND: 30, STRAIGHT: 50 };
function pmagFrame(t) {
  const c = (u) => { const y = -PMAG.L * u, s = Math.max(0, (-y - PMAG.STRAIGHT) / (PMAG.L - PMAG.STRAIGHT)); return [PMAG.BEND * s * s, y]; };
  const a = c(Math.max(0, t - .002)), b = c(Math.min(1, t + .002)), n = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const T = [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
  return { p: c(t), T, N: [-T[1], T[0]] }; // N peker forover (fronten)
}
/** Punkt ved andel t av lengden, n mm forover fra midtlinjen og s mm videre langs magasinet. */
function pmagAt(t, n, s = 0) { const f = pmagFrame(t); return [f.p[0] + f.N[0] * n + f.T[0] * s, f.p[1] + f.N[1] * n + f.T[1] * s]; }
function pmag(o) {
  const g = new THREE.Group(), H = PMAG.HALF;
  const body = mat('#1d1f21', { roughness: .72 }), panel = mat('#303336', { roughness: .85 }), groove = mat('#111213', { roughness: 1 });
  const ts = Array.from({ length: 41 }, (_, i) => i / 40);
  const outline = [[-H, 0], [H - 5, 0], [H, -9], ...ts.filter((t) => t > .05).map((t) => pmagAt(t, H)), ...ts.slice(1).reverse().map((t) => pmagAt(t, -H))];
  g.add(gx(outline, 24, body, 3, 0, [], true));
  g.add(gx([[-36, -1], [34, -1], [37, 2], [38, 7], [35, 10.5], [-33, 10.5], [-37, 7]].map(([n, s]) => pmagAt(1, n, s)), 29, body, 3, 0, [], true));
  const seg = (t, n, ln, lt, dz, m, zc) => {
    const f = pmagFrame(t), p = pmagAt(t, n), b = new THREE.Mesh(new THREE.BoxGeometry(ln, lt, dz), m);
    b.position.set(p[0], p[1], zc); b.rotation.z = Math.atan2(f.N[1], f.N[0]); return shade(b);
  };
  // Grepsfelt med tverrgående riller på begge sider.
  const tp = Array.from({ length: 20 }, (_, i) => .18 + i * .02);
  const pan = [...tp.map((t) => pmagAt(t, 23)), ...tp.slice().reverse().map((t) => pmagAt(t, -23))];
  for (const s of [-1, 1]) {
    g.add(gx(pan, 1.4, panel, .3, s * 12.2));
    for (let t = .2; t <= .54; t += .016) g.add(seg(t, 0, 42, 1.1, .6, groove, s * 13));
  }
  // Grepsribber foran og bak nederst.
  for (const t of [.8, .845, .89]) for (const s of [-1, 1]) g.add(seg(t, s * (H + .3), 3, 3.5, 18, body, 0));
  // Mater (grå) og matelepper på toppen.
  g.add(gb(-24, 20, -2, .4, 14, mat('#55595d', { roughness: .6 })));
  for (const s of [-1, 1]) g.add(gb(-20, 16, 0, 2.5, 3, body, s * 8.5));
  return layGun(g, o);
}
function magazine(o, rifle) {
  return rifle ? pmag(o) : glockMag(o);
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
/**
 * Profil (mm) ekstrudert med avfaset kant. holes: hull i profilen (f.eks. avtrekkerbøylen).
 * round: avrundet tverrsnitt (kolber, grep, forskjefter) – kanten rundes innover, så omrisset blir som profilen.
 */
function gx(pts, dz, m, bev = 1.2, zc = 0, holes = [], round = false) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const hp of holes) sh.holes.push(new THREE.Path(hp.map(([x, y]) => new THREE.Vector2(x, y))));
  const core = Math.max(.2, dz - 2 * bev);
  const geo = new THREE.ExtrudeGeometry(sh, round
    ? { depth: core, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 5, curveSegments: 8 }
    : { depth: core, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev * .8, bevelSegments: 2, curveSegments: 6 });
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

/**
 * Rifle (AR-type, etter bilder av klubbens egen): 16" løp med A2-flammedemper, lang frittflytende M-LOK-handguard med
 * utfresinger og skinne over hele toppen, justerbar kolbe, polymergrep, utvidet avtrekkerbøyle og kort kikkertsikte
 * (1–6×) i utkraget montasje. Ingen magasin og ingen skrift.
 */
function arRifle(o) {
  const M = gunMats(), g = new THREE.Group(), Y = 10, SY = 74; // løpets og kikkertens akse (mm)
  const optic = mat('#17191b', { roughness: .5, metalness: .25 }), glass = mat('#1d3038', { roughness: .04, metalness: .9 });
  /** Avlangt hull med runde ender (mm). */
  const slot = (x0, x1, yc, hh, n = 5) => {
    const pts = [];
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; pts.push([x1 - hh + Math.cos(a) * hh, yc + Math.sin(a) * hh]); }
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + Math.PI * i / n; pts.push([x0 + hh + Math.cos(a) * hh, yc + Math.sin(a) * hh]); }
    return pts;
  };
  // Kolbe (justerbar, polymer) med kinnstøtte, innfelt felt, QD-feste og gummiplate.
  g.add(gx([[0, 26], [12, 30], [150, 26], [176, 22], [190, 14], [190, -10], [160, -18], [110, -28], [70, -50], [40, -80], [26, -108], [20, -116], [0, -118]], 40, M.poly, 8, 0, [], true));
  g.add(gb(-7, 1, -120, 30, 42, M.rubber));
  g.add(gx([[44, 8], [140, 8], [140, -6], [100, -18], [64, -38], [44, -60]], 1.2, mat('#1a1b1d', { roughness: .92 }), .3, 20.2));
  g.add(gzc(6.5, 172, 2, 19.5, 21.2, M.alu, 16), gzc(3.6, 172, 2, 20.9, 21.5, M.hole, 12));
  g.add(gxc(15, 60, 224, Y, M.alu), gxc(17.5, 213, 223, Y, M.alu, 0, 10), gb(219, 224, -8, 27, 30, M.alu)); // bufferrør, låsemutter, endeplate
  // Undre låskasse: pinner, sikring, magasinutløser, bolt catch.
  g.add(gx([[220, -2], [420, -2], [420, -9], [412, -17], [226, -17], [220, -10]], 22, M.alu, 1));
  for (const [x, y] of [[232, -8], [414, -8]]) g.add(gzc(3.2, x, y, -12.2, 12.2, M.alu));
  for (const x of [294, 314]) g.add(gzc(2.4, x, -9, -11.8, 11.8, M.light, 10)); // hane- og avtrekkerpinne
  g.add(gzc(5.5, 262, -8, -12.8, -11, M.alu), gb(256, 278, -10, -6, 1.6, M.alu, -13.2));
  g.add(gzc(5.5, 262, -8, 11, 12.8, M.alu), gb(262, 274, -9, -7, 1.6, M.alu, 13.2)); // sikringsvelger også på høyre side
  g.add(gzc(4.2, 333, -11, 11, 13.6, M.alu));
  g.add(gb(316, 326, -13, 1, 3, M.alu, -12.4));
  // Pistolgrep, utvidet avtrekkerbøyle i polymer og avtrekker.
  g.add(gx([[252, -17], [296, -17], [292, -34], [285, -60], [275, -95], [266, -120], [246, -124], [236, -118], [244, -80], [250, -40], [246, -22]], 28, M.poly, 6, 0, [], true));
  for (let y = -50; y > -112; y -= 7) g.add(gb(264 + (y + 50) * .25, 278 + (y + 50) * .25, y, y + 2.2, 1, mat('#1a1b1d', { roughness: 1 }), 13.6)); // grepsmønster
  g.add(gx([[288, -17], [330, -17], [330, -24], [326, -42], [318, -49], [296, -49], [289, -42]], 10, M.poly, 1, 0,
    [[[297, -21], [323, -21], [321, -39], [315, -44], [300, -44], [297, -38]]]));
  g.add(gx([[304, -17], [310, -17], [312, -28], [309, -38], [305, -40], [306, -30]], 5, M.steel, .5));
  // Tom magasinbrønn: vegger og utvidet kant, åpen nedover.
  g.add(gb(326, 330, -66, -17, 26, M.alu), gb(400, 404, -66, -17, 26, M.alu));
  for (const s of [-1, 1]) g.add(gb(326, 404, -66, -17, 3, M.alu, s * 11.5), gb(323, 407, -69, -64, 3, M.alu, s * 13.5));
  g.add(gb(323, 330, -69, -64, 30, M.alu), gb(400, 407, -69, -64, 30, M.alu));
  g.add(gb(330, 400, -19, -17.5, 20, M.hole));
  // Øvre låskasse: åpen utkastport med sluttstykket, nedfelt støvdeksel, hylsedeflektor, forward assist og ladehåndtak.
  g.add(gx([[220, -2], [410, -2], [410, 24], [226, 24], [220, 18]], 24, M.alu, 1));
  g.add(gb(298, 360, 3, 18, 1, M.hole, 12.3), gb(304, 352, 6, 15, 1, M.light, 12.7));
  g.add(gb(300, 358, -9, 1, 1.2, M.alu, 13.2));
  g.add(gb(282, 294, 12, 22, 6, M.alu, 14));
  g.add(gxc(7, 238, 264, 14, M.alu, 14.5, 14), gxc(8, 232, 239, 14, M.alu, 14.5, 14));
  g.add(gb(206, 222, 18, 26, 18, M.alu), gb(206, 213, 17, 27, 42, M.alu));
  // Skinne over hele toppen (låskasse og handguard).
  picatinny(g, 222, 756, 24, M.alu);
  // Handguard (M-LOK): én rad spor og en rad skrå utfresinger på hver side; løp, gassrør og gassblokk synes gjennom.
  const hgHoles = [];
  for (let x = 430; x + 32 <= 748; x += 46) hgHoles.push(slot(x, x + 32, -8, 4.2));
  for (let x = 440; x + 40 <= 750; x += 46) hgHoles.push([[x, 4], [x + 30, 4], [x + 38, 19], [x + 8, 19]]);
  g.add(gx([[410, -22], [756, -20], [762, -15], [762, 19], [756, 24], [410, 24]], 46, M.alu, 2, 0, hgHoles));
  g.add(gxc(8.5, 400, 806, Y, M.steel), gxc(2.4, 410, 602, Y + 12.5, M.steel, 0, 10), gb(586, 612, -1, 24, 24, M.steel));
  // Pakning, A2-flammedemper med spalter oppe og på siden, og munning.
  g.add(gxc(10.5, 800, 806, Y, M.steel, 0, 6));
  g.add(gxc(11, 806, 859, Y, M.steel));
  for (const z of [-5, 0, 5]) g.add(gb(814, 850, Y + 10.4, Y + 11.2, 2.2, M.hole, z));
  for (const y of [-5, 0, 5]) g.add(gb(814, 850, Y + y - 1.1, Y + y + 1.1, 1, M.hole, 10.7));
  g.add(gxc(3.6, 858, 859.2, Y, M.hole, 0, 12));
  // Utkraget montasje: fot med tverrbolter på skinnen, utfrest kropp og to ringer (delt).
  g.add(gx([[286, 32], [376, 32], [384, 38], [418, 54], [418, 60], [286, 60]], 20, M.alu, 1.2, 0, [slot(298, 320, 46, 4.5), slot(326, 348, 46, 4.5), slot(354, 374, 47, 4)]));
  for (const x of [300, 352]) g.add(gzc(5, x, 30, 10, 16, M.alu, 6));
  for (const x0 of [292, 404]) {
    g.add(gxc(19.5, x0, x0 + 13, SY, M.alu, 0, 36));
    for (const s of [-1, 1]) g.add(gb(x0 - .2, x0 + 13.2, SY - .5, SY + .5, 2, M.hole, s * 19.4));
  }
  // Kikkertsikte 1–6×: okular med vippelokk, riflet forstørrelsesring med spak, rør, tårnhus med høyde-, side- og lysknapp, objektiv.
  const sx = (r, x0, x1, m = optic, seg = 36) => g.add(gxc(r, x0, x1, SY, m, 0, seg));
  sx(22.6, 207, 214); g.add(gb(200, 208, SY + 14, SY + 26, 10, optic));
  sx(22, 214, 246); sx(20.5, 246, 250);
  sx(21.6, 250, 270); for (let x = 251; x < 269; x += 3) sx(22.4, x, x + 1.6, optic, 40);
  g.add(gb(256, 264, SY - 3, SY + 3, 20, optic, 31));
  sx(15, 270, 420);
  sx(19, 318, 356); g.add(gb(321, 353, SY - 18, SY + 18, 34, optic));
  const turret = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 18, 36), optic); turret.position.set(337, SY + 18 + 9, 0); g.add(shade(turret));
  for (let a = 0; a < 24; a++) { const t = gb(-.8, .8, SY + 30, SY + 37, 2, optic); t.position.set(337 + Math.cos(a * Math.PI / 12) * 14.2, SY + 33.5, Math.sin(a * Math.PI / 12) * 14.2); g.add(t); }
  g.add(gzc(14, 337, SY, 17, 35, optic, 36), gzc(14.6, 337, SY, 29, 35, optic, 48)); // sidetårn (høyre)
  g.add(gzc(12, 337, SY, -31, -17, optic, 28)); // lysknapp (venstre)
  const cone = new THREE.Mesh(new THREE.CylinderGeometry(15, 19, 14, 36), optic); cone.rotation.z = Math.PI / 2; cone.position.set(427, SY, 0); g.add(shade(cone));
  sx(19, 434, 466); sx(19.7, 464, 471);
  const lensF = new THREE.Mesh(new THREE.CircleGeometry(16, 32), glass); lensF.rotation.y = Math.PI / 2; lensF.position.set(472, SY, 0); g.add(lensF);
  const lensR = new THREE.Mesh(new THREE.CircleGeometry(18, 32), glass); lensR.rotation.y = -Math.PI / 2; lensR.position.set(206, SY, 0); g.add(lensR);
  return layGun(g, o);
}

/** Stiplet grep (som på klubbens pistol): mørk, ru overflate med lyse prikker. UV i mm: én flis = 24 mm. */
function stippleMat() {
  const t = cachedTex('stipple', () => {
    const tx = canvasTex(128, 128, (x, W, H) => {
      x.fillStyle = '#202225'; x.fillRect(0, 0, W, H);
      const r = rng(77);
      for (let i = 0; i < 900; i++) {
        const v = r();
        x.fillStyle = v < .5 ? `rgba(0,0,0,${.25 + r() * .4})` : v < .97 ? `rgba(150,155,160,${.12 + r() * .25})` : `rgba(190,190,180,${.3 + r() * .3})`;
        x.beginPath(); x.arc(r() * W, r() * H, .5 + r() * 1.3, 0, Math.PI * 2); x.fill();
      }
    }, true);
    tx.repeat.set(1 / 24, 1 / 24);
    return tx;
  });
  return mat('#ffffff', { map: t, roughness: .95 });
}
/**
 * Pistol (Glock 19-type, etter bilder av klubbens egen): polymerramme med stiplet grep, sleide med griperiller bak og
 * foran, utkastport med kammeret synlig, korn og enten rødpunktsikte (lukket hus med glass) eller bakre sikte.
 * Valg: lykt på skinnen (med brytere og riflet lykthode) og sleiden i bakre stilling (løpet stikker fram).
 * Profilene står i GLOCK (catalog.js), samme som 2D-symbolet. Ingen skrift og uten magasin.
 */
function pistolModel(o) {
  const G = GLOCK, op = pistolOpts(o), dx = op.back ? -G.SB : 0, sh = (pts) => pts.map(([x, y]) => [x + dx, y]);
  const M = gunMats(), g = new THREE.Group(), Y = 9.5; // løpets akse
  const slide = mat('#1d2023', { roughness: .42, metalness: .55 }), frame = mat('#26292c', { roughness: .85 });
  const barrel = mat('#5d6266', { roughness: .3, metalness: .8 }), red = mat('#b3262a', { roughness: .5 });
  const housing = mat('#1b1d1f', { roughness: .55, metalness: .35 }), white = mat('#e8e6de', { roughness: .6 });
  // Ramme: overdel med skinne, grep (avrundet) med stiplede flater, avtrekkerbøyle og avtrekker.
  g.add(gx(G.upper, 26, frame, 1.5, 0, [], true));
  g.add(gx(G.grip, 30, frame, 5, 0, [], true));
  g.add(gx(G.gripPanel, 30.8, stippleMat(), .3));
  g.add(gx(G.guard, 12.5, frame, 1.2, 0, [G.guardHole]));
  g.add(gx(G.trigger, 6, red, .5), gb(98.4, 100.2, -30, -16, 6.6, M.hole)); // avtrekker med sikring
  g.add(gb(-7, 57, -94.6, -92.4, 21, M.hole)); // tom magasinbrønn
  for (const s of [-1, 1]) {
    g.add(gb(48, 62, -5, -1, 1.2, slide, s * 13.7)); // sleidestopp
    g.add(gb(91, 97, -5.5, -2, 1, M.steel, s * 13.6)); // demonteringsspak
    g.add(gb(53, 62, -36, -28, .8, frame, s * 15.4)); // magasinutløser
  }
  g.add(gzc(1.6, 84, -6.5, -13.4, 13.4, M.light, 10), gzc(1.6, 67, -9, -13.4, 13.4, M.light, 10)); // pinner
  if (!op.light) g.add(gb(146, 152, -11.1, -9.5, 22, M.hole)); // tverrspor i skinnen
  // Sleide: griperiller bak og foran, utkastport (høyre side og toppen), utdrager, bakplate og korn.
  g.add(gx(sh(G.slide), 25.5, slide, 1.2, 0, [], true));
  for (let x = 5; x <= 29; x += 3.4) g.add(gb(x + dx, x + 1.6 + dx, 2.5, 17.5, 26.2, M.hole));
  for (let x = 128; x <= 160; x += 3.4) g.add(gb(x + dx, x + 1.6 + dx, 3, 16.5, 26.2, M.hole));
  g.add(gb(75 + dx, 106 + dx, 11, 19.5, .7, M.hole, 12.75), gb(75 + dx, 106 + dx, 19.2, 19.85, 11.5, M.hole, 7)); // porten
  if (!op.back) g.add(gb(77, 104, 12.5, 20.3, 12.3, barrel, 7.6)); // kammeret (løpet) i porten
  else g.add(gb(74, 79.3, 12, 20.2, 12.3, barrel, 7.6)); // kammeret så vidt synlig foran i den åpne porten
  g.add(gb(68 + dx, 74 + dx, 12, 15.5, .9, M.light, 12.9)); // utdrager
  g.add(gb(-.5 + dx, .3 + dx, 3, 16, 17, M.light)); // bakplate
  g.add(gx(sh(G.front), 3.2, slide, .3));
  const dot = new THREE.Mesh(new THREE.CircleGeometry(1.1, 12), white); dot.rotation.y = -Math.PI / 2; dot.position.set(160.2 + dx, 22.6, 0); g.add(dot);
  // Løpet: munningen i fremre stilling, eller stikker fram foran sleiden i bakre stilling.
  const mz = op.back ? 171.6 : 174.6;
  g.add(gxc(6.2, op.back ? 100 : 150, mz, Y, barrel, 0, 20), gxc(4.3, mz - .1, mz + .3, Y, M.hole, 0, 16));
  if (op.rds) {
    // Lukket rødpunktsikte: plate, lav bakdel, hus med to sidevegger rundt glasset og avfaset tak.
    const glass = mat('#2a4a46', { roughness: .05, metalness: .9 });
    g.add(gb(12 + dx, 52 + dx, 19.5, 21.5, 22, housing));
    g.add(gx(sh([[13, 21.5], [24.5, 21.5], [24.5, 28], [14.5, 27], [13, 25.5]]), 23, housing, 1, 0, [], true));
    g.add(gb(24 + dx, 52 + dx, 21.5, 24.5, 23, housing));
    for (const s of [-1, 1]) g.add(gb(24 + dx, 52 + dx, 24.5, 35.5, 2.6, housing, s * 10.2));
    g.add(gx(sh([[24, 35.5], [52, 35.5], [52, 36], [47.5, 41], [27, 41], [24, 38]]), 23, housing, .8, 0, [], true));
    g.add(gb(37 + dx, 37.6 + dx, 24.5, 35.5, 17.8, glass));
    g.add(gzc(2.6, 19 + dx, 24, 11.5, 12.6, M.rubber, 12), gzc(2.6, 19 + dx, 24, -12.6, -11.5, M.rubber, 12)); // knapper
  } else {
    // Bakre sikte med hakk (to halvdeler) og hvite kanter.
    for (const s of [-1, 1]) g.add(gx(sh(G.rear), 9, slide, .4, s * 6.25));
  }
  if (op.light) {
    // Våpenlykt: feste på skinnen, kropp, brytere på begge sider foran avtrekkerbøylen, riflet lykthode og glass.
    const lt = mat('#1b1d1f', { roughness: .5, metalness: .4 });
    g.add(gx(G.lightClamp, 24, lt, 1), gx(G.light, 30, lt, 3, 0, [], true));
    for (const s of [-1, 1]) g.add(gx(G.lightSwitch, 1, lt, .2, s * 15.5));
    g.add(gxc(15.5, 183, 201, -29.5, lt, 0, 36));
    for (let x = 185; x <= 198; x += 3) g.add(gxc(16, x, x + 1.3, -29.5, lt, 0, 36));
    const lens = new THREE.Mesh(new THREE.CircleGeometry(13, 32), mat('#d6dde0', { roughness: .08, metalness: .5 })); lens.rotation.y = Math.PI / 2; lens.position.set(201.3, -29.5, 0); g.add(lens);
  }
  return layGun(g, o);
}
/** Pistolmagasin (Glock 17-type): svart polymer, utvidet bunnplate, oransje mater og hakk til magasinutløseren. Ligger som riflemagasinet. */
function glockMag(o) {
  const G = GLOCK.mag, g = new THREE.Group(), body = mat('#1f2124', { roughness: .7 });
  g.add(gx(G.body, 23.5, body, 2.5, 0, [], true));
  g.add(gx(G.floor, 25.5, body, 2, 0, [], true));
  g.add(gx(G.follower, 12, mat('#e0702a', { roughness: .6 }), .4));
  for (const s of [-1, 1]) g.add(gb(-14, 11, -1.5, 1.2, 3, body, s * 8.2)); // matelepper
  g.add(gb(15.6, 17, -42, -35, 10, mat('#0c0d0e', { roughness: 1 }))); // hakk til magasinutløseren
  return layGun(g, o);
}


// ---------- Ukjent våpen (våpenhåndtering) ----------
/** Valnøtt med årer langs stokken. UV er i mm fra profilen: én flis = 420 × 105 mm. */
function walnut() {
  const t = cachedTex('walnut', () => {
    const tx = canvasTex(512, 128, (x, W, H) => {
      x.fillStyle = '#6e4124'; x.fillRect(0, 0, W, H);
      const r = rng(23);
      for (let i = 0; i < 70; i++) {
        const y0 = r() * H, amp = 1.5 + r() * 6, fr = .004 + r() * .018, ph = r() * 6;
        x.strokeStyle = r() < .65 ? `rgba(38,18,6,${.14 + r() * .3})` : `rgba(255,214,170,${.05 + r() * .09})`;
        x.lineWidth = .5 + r() * 1.8;
        x.beginPath();
        for (let u = 0; u <= W; u += 8) { const v = y0 + Math.sin(u * fr + ph) * amp; if (u) x.lineTo(u, v); else x.moveTo(u, v); }
        x.stroke();
      }
      speckle(x, W, H, 300, 29, .08, .04);
    }, true);
    tx.repeat.set(1 / 420, 1 / 105);
    return tx;
  });
  return mat('#ffffff', { map: t, roughness: .5 });
}
const blued = () => mat('#23262a', { roughness: .38, metalness: .7 });
/** Tynn kant langs en lukket 2D-kontur (mm) i høyden z – f.eks. stålforingen rundt remhullet. */
function rim(g, pts, z, m, t = 2) {
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; g.add(beam([a[0], a[1], z], [b[0], b[1], z], t, 1.2, null, m)); }
}
/** Mauser M98 (K98k-type): trestokk med halvpistolgrep, gjennomgående remhull og kolbeskive, bøyd boltgrep, båndene og kornhette. */
function mauser98(o) {
  const M = gunMats(), P = GUN_PROFILES.boltRifle, g = new THREE.Group(), wood = walnut(), st = blued();
  g.add(gx(P.stock, 46, wood, 3, 0, [P.slot]));
  for (const s of [-1, 1]) rim(g, P.slot, s * 23.4, st); // remhullet går tvers gjennom kolben, med stålforing
  g.add(gx([[-5, 10], [.5, 10], [.5, -132], [-5, -131]], 44, st, 1)); // kolbeplate
  g.add(gzc(13, 120, -48, 22.6, 25, st), gzc(4, 120, -48, 24.8, 25.6, M.hole)); // kolbeskive med hull
  g.add(gxc(17, 330, 560, 0, st), gxc(15, 300, 330, 3, st), gb(298, 306, 14, 32, 4, st)); // låskasse, bakstykke, vingesikring
  g.add(beam([396, 8, 12], [402, -18, 48], 9, 9, null, st)); // bøyd boltgrep (høyre side)
  g.add(at3(new THREE.Mesh(new THREE.SphereGeometry(11, 14, 10), st), 404, -22, 54));
  g.add(gxc(11, 560, 700, 0, st), gxc(9.5, 700, 900, 0, st), gxc(8.5, 900, 1110, 0, st), gxc(4, 1109.4, 1110.6, 0, M.hole, 0, 10));
  g.add(gx(P.handguard, 34, wood, 7, 0, [], true));
  g.add(gb(760, 776, -25, 15, 48, st), gb(985, 1030, -17, 12, 40, st), gb(1000, 1060, -24, -15, 14, st)); // bånd, nesehette, bajonettfeste
  g.add(gxc(3.2, 1030, 1066, -9, M.light, 0, 10)); // pussestokk
  g.add(gb(1076, 1102, 8, 16, 20, st), gb(1078, 1100, 30, 33, 18, st), gb(1087, 1091, 16, 27, 3, st)); // korn med hette
  for (const s of [-1, 1]) g.add(gb(1078, 1100, 16, 30, 2.5, st, s * 8));
  g.add(gb(600, 662, 9, 22, 26, st), gb(610, 656, 22, 27, 20, st)); // siktet
  g.add(gx(P.guard, 14, st, 1, 0, [P.guardHole]), gb(380, 470, -41, -36, 30, st));
  g.add(gx([[420, -40], [426, -40], [428, -52], [421, -61], [418, -50]], 5, st, .5));
  return layGun(g, o);
}
/** Benelli M4-type hagle: pistolgrepskolbe, aluminiums låskasse med skinne og ghost ring, rørmagasin, korn med rød prikk. */
function benelliM4(o) {
  const M = gunMats(), P = GUN_PROFILES.shotgun, g = new THREE.Group();
  g.add(gx(P.stock, 40, M.poly, 8, 0, [], true), gb(-14, -.5, -112, 22, 42, M.rubber));
  g.add(gx(P.grip, 30, M.poly, 6, 0, [], true), gx(P.receiver, 34, M.alu, 1.5));
  g.add(gb(400, 470, 6, 22, 1, M.hole, 17.3), gb(410, 460, 10, 18, 1, M.light, 17.9), gzc(5, 440, 14, 17, 34, M.steel)); // utkastport, sluttstykke, ladehåndtak
  picatinny(g, 312, 520, 30, M.alu);
  g.add(gb(330, 362, 38, 44, 24, M.alu));
  for (const s of [-1, 1]) g.add(gb(332, 360, 44, 60, 3, M.alu, s * 10));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5, 1.6, 8, 16).rotateY(Math.PI / 2), M.alu); g.add(at3(ring, 346, 52, 0));
  g.add(gx(P.guard, 14, M.poly, 1, 0, [P.guardHole]), gx([[388, -12], [394, -12], [396, -24], [390, -32], [386, -24]], 5, M.steel, .5));
  g.add(gxc(10.5, 520, 1010, 18, M.steel), gxc(9, 1009.4, 1010.6, 18, M.hole, 0, 14));
  g.add(gxc(13, 520, 930, -14, M.steel), gxc(14.5, 930, 962, -14, M.steel), gb(932, 952, -28, 30, 28, M.steel));
  g.add(gx(P.forend, 46, M.poly, 9, 0, [], true));
  for (let x = 560; x < 780; x += 40) for (const s of [-1, 1]) g.add(gb(x, x + 24, -4, 4, .6, M.hole, s * 23.4));
  g.add(gb(980, 1004, 29, 34, 16, M.alu), gb(988, 994, 34, 46, 3, M.steel), gb(988, 994, 46, 48, 3.2, mat('#d0282c', { roughness: .4 })));
  for (const s of [-1, 1]) g.add(gb(980, 1004, 34, 52, 2.5, M.alu, s * 7));
  return layGun(g, o);
}
/** AG-3 (G3): fast kolbe, trommelsikte, ladehåndtaksrør, smalt håndvern med lufthull, flammedemper og 20-skudds magasin. */
function ag3(o) {
  const M = gunMats(), P = GUN_PROFILES.autoRifle, g = new THREE.Group(), grn = mat('#2d3329', { roughness: .8 });
  g.add(gx(P.stock, 44, grn, 9, 0, [], true), gb(-12, -.5, -128, 22, 44, M.rubber));
  g.add(gx(P.receiver, 40, M.steel, 1.5));
  g.add(gb(272, 300, 22, 30, 30, M.steel), gzc(14, 286, 40, -16, 16, M.steel)); // trommelsikte
  g.add(gxc(12, 570, 860, 30, M.steel), gxc(13, 860, 872, 30, M.steel), gzc(4, 700, 34, -40, -12, M.steel)); // ladehåndtaksrør og håndtak (venstre)
  g.add(gb(872, 900, 40, 46, 26, M.steel), gb(884, 890, 46, 55, 3, M.steel));
  for (const s of [-1, 1]) g.add(gb(874, 900, 46, 56, 3, M.steel, s * 11));
  g.add(gxc(9, 570, 940, 8, M.steel), gxc(12, 940, 1025, 8, M.steel), gxc(5, 1024.4, 1025.6, 8, M.hole, 0, 12));
  for (const z of [-5, 0, 5]) g.add(gb(950, 1015, 19.4, 20.2, 2.2, M.hole, z));
  g.add(gx(P.handguard, 52, grn, 10, 0, [], true));
  for (let x = 600; x < 780; x += 34) for (const s of [-1, 1]) g.add(gb(x, x + 18, 2, 14, .6, M.hole, s * 26.4));
  g.add(gx(P.lower, 34, grn, 6, 0, [], true), gx(P.guard, 14, grn, 1, 0, [P.guardHole]), gx([[432, -26], [438, -26], [440, -36], [434, -42], [430, -34]], 5, M.steel, .5));
  g.add(gb(452, 462, -36, -28, 20, M.steel), gb(460, 532, -30, -12, 38, M.steel)); // magasinutløser og brønn
  g.add(gx(P.mag, 28, M.steel, 1.5), gb(474, 540, -202, -192, 32, M.steel));
  for (const y of [-70, -120, -165]) g.add(gb(474, 532, y, y + 3, 29.2, M.light));
  return layGun(g, o);
}
/** Colt 1911-type: stålsleide med riller, rett grep med valnøttplater, hane, grepssikring og lang avtrekker. */
function colt1911(o) {
  const M = gunMats(), P = GUN_PROFILES.pistol, g = new THREE.Group(), st = mat('#2b2e31', { roughness: .45, metalness: .6 });
  g.add(gx(P.slide, 23, st, 1));
  for (let i = 0; i < 9; i++) g.add(gb(6 + i * 4, 8 + i * 4, 4, 28, 23.8, M.hole));
  g.add(gb(96, 134, 20, 30.2, 1, M.hole, 11.4), gb(100, 130, 21, 27, 1, M.light, 11.9)); // utkastport med løpet synlig
  g.add(gb(200, 210, 30, 36, 4, st), gb(8, 22, 30, 37, 16, st), gb(13, 17, 33, 37.4, 4.4, M.hole));
  g.add(gxc(9, 215.5, 218, 15, st), gxc(4.6, 217.6, 218.6, 15, M.hole, 0, 12));
  g.add(gx(P.frame, 21, st, 1), gx(P.panel, 28, walnut(), 1.5), gx(P.beaver, 19, st, 1), gx(P.hammer, 7, st, .5));
  for (const [x, y] of [[14, -36], [30, -90]]) g.add(gzc(2.5, x, y, -14.6, 14.6, M.light, 10));
  g.add(gx(P.guard, 12, st, 1, 0, [P.guardHole]), gb(74, 80, -28, -12, 8, M.light));
  g.add(gb(-4, 26, -4, 4, 3, st, -12.4), gb(60, 92, -2, 4, 2.5, st, -12.2)); // sikring og sleidestopp (venstre side)
  g.add(gb(2, 44, -116, -110, 22, M.steel));
  return layGun(g, o);
}
const at3 = (m, x, y, z) => { m.position.set(x, y, z); return shade(m); };
const GUN_MODELS = { boltRifle: mauser98, shotgun: benelliM4, autoRifle: ag3, pistol: colt1911 };

// ---------- Såret soldat ----------
/** Norsk skogskamuflasje på uniform: avrundede flekker i mørk grønn, brun og svart på lys grønn bunn. */
function uniformCamoTexture() {
  return cachedTex('camo-uniform', () => {
    const tex = canvasTex(256, 256, (x, W, H) => {
      x.fillStyle = '#76844d'; x.fillRect(0, 0, W, H);
      const r = rng(1998);
      const blob = (col, n, s) => {
        x.fillStyle = col;
        for (let i = 0; i < n; i++) {
          const cx = r() * W, cy = r() * H, rx = s * (.6 + r() * .8), ry = s * (.3 + r() * .5), a = r() * Math.PI;
          for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) { x.beginPath(); x.ellipse(cx + ox, cy + oy, rx, ry, a, 0, Math.PI * 2); x.fill(); }
        }
      };
      blob('#3f4b28', 14, 34); blob('#5e4630', 9, 24); blob('#1e211a', 11, 15);
      speckle(x, W, H, 1500, 7, .05, .04);
    }, true);
    tex.repeat.set(1, 1); // flisstørrelsen styres av UV-ene på hver kroppsdel
    return tex;
  });
}
/**
 * Soldat i full størrelse som ligger på ryggen: hjelm med trekk og ballistiske briller, uniform i skogskamuflasje,
 * platebærer med magasinlommer, belte, hansker og støvler. Venstre kne er bøyd opp, armene ligger oppe ved hodet,
 * høyre lår har trykkbandasje og tourniquet. Hodet mot lokal −z (samme som 2D), føttene mot +z.
 * Nominelt 0,74 × 1,88 × 0,34 m (1,8 m høy soldat med hjelm og støvler).
 */
function woundedSoldier(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), m = new THREE.Group();
  const camo = mat('#ffffff', { map: uniformCamoTexture(), roughness: .95 });
  const vest = mat('#454d33', { roughness: .92 }), vestDark = mat('#363d27', { roughness: .92 }), dark = mat('#1c1d1b', { roughness: .85 });
  const skin = mat('#c99a72', { roughness: .75 }), glove = mat('#2e3226', { roughness: .9 }), sole = mat('#141412', { roughness: .95 });
  const white = mat('#f2f0ea', { roughness: .9 }), blood = mat('#7d1c1c', { roughness: .8 }), metal = mat('#6d7073', { roughness: .4, metalness: .6 });
  const lens = mat('#111417', { roughness: .08, metalness: .4 });
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  // Kamuflasjen legges ut i virkelig størrelse på hver del (én flis = 30 cm), så mønsteret ikke strekkes langs armer og bein.
  // Rundt hver del går mønsteret et helt antall ganger, så skjøten ikke synes.
  const T = .3, uvScale = (geo, su, sv) => { su = Math.max(1, Math.round(su)); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return geo; };
  const limb = (a, b, r, mt) => {
    // Kapselens egne UV-er bruker nesten hele høyden på endene; her følger v den faktiske lengden langs aksen.
    const L = a.distanceTo(b), geo = new THREE.CapsuleGeometry(r, Math.max(.001, L), 6, 16), pos = geo.attributes.position, uv = geo.attributes.uv;
    const su = Math.max(1, Math.round(2 * Math.PI * r / T));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, (pos.getY(i) + L / 2 + r) / T);
    const c = new THREE.Mesh(geo, mt);
    c.position.copy(a).add(b).multiplyScalar(.5); c.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize()); return shade(c);
  };
  const ell = (rx, ry, rz, p, mt) => {
    const s = shade(new THREE.Mesh(uvScale(new THREE.SphereGeometry(1, 24, 16), 2 * Math.PI * Math.max(rx, rz) / T, Math.PI * (rx + ry + rz) / 3 / T), mt));
    s.position.copy(p); s.scale.set(rx, ry, rz); return s;
  };
  const ball = (r, p, mt) => ell(r, r, r, p, mt);
  // Overkropp (bryst og mage), hofter og skuldre.
  m.add(ell(.19, .12, .27, V(0, .12, -.38), camo), ell(.165, .1, .2, V(0, .1, -.13), camo));
  m.add(limb(V(-.1, .1, -.02), V(.1, .1, -.02), .1, camo));
  for (const s of [-1, 1]) m.add(ball(.07, V(s * .2, .13, -.5), camo));
  // Platebærer: vest over brystet, skulderstropper, tre magasinlommer med lokk, førstehjelpslomme og samband.
  m.add(ell(.2, .133, .215, V(0, .122, -.37), vest));
  for (const s of [-1, 1]) m.add(beam([s * .11, .2, -.52], [s * .13, .17, -.6], .055, .02, null, vestDark));
  for (const x of [-.08, 0, .08]) {
    m.add(box(.07, .055, .095, null, x, .222, -.29, vest));
    m.add(box(.074, .012, .05, null, x, .275, -.315, vestDark));
  }
  m.add(box(.16, .045, .07, null, 0, .23, -.41, vestDark));
  m.add(box(.07, .045, .1, null, .115, .228, -.47, dark), beam([.13, .25, -.49], [.17, .27, -.66], .006, .006, null, dark)); // samband med antenne (bøyd ned langs skulderen)
  // Belte med spenne.
  m.add(box(.36, .03, .055, null, 0, .175, -.04, vestDark), box(.05, .036, .045, null, 0, .178, -.04, metal));
  // Bein: høyre strakt (støvel peker opp), venstre bøyd (foten flatt i bakken).
  const hipR = V(.1, .1, 0), kneR = V(.15, .09, .44), ankR = V(.19, .075, .8);
  const hipL = V(-.1, .1, 0), kneL = V(-.17, .21, .36), ankL = V(-.21, .07, .68);
  m.add(limb(hipR, kneR, .085, camo), limb(kneR, ankR, .065, camo), limb(hipL, kneL, .085, camo), limb(kneL, ankL, .065, camo));
  // Benlommer på utsiden av lårene.
  const pocket = (hip, knee, s) => { const a = hip.clone().lerp(knee, .42).add(V(s * .082, 0, 0)), b = hip.clone().lerp(knee, .72).add(V(s * .078, 0, 0)); return beam([a.x, a.y, a.z], [b.x, b.y, b.z], .03, .1, null, camo); };
  m.add(pocket(hipR, kneR, 1), pocket(hipL, kneL, -1));
  // Støvler: skaft rundt ankelen, fot og såle. Høyre fot peker opp, venstre står flatt.
  const shaft = (k, a, r) => limb(k.clone().lerp(a, .72), a, r, dark);
  m.add(shaft(kneR, ankR, .07), limb(ankR, V(.21, .21, .86), .055, dark), beam([.22, .1, .89], [.22, .25, .89], .09, .03, null, sole));
  m.add(shaft(kneL, ankL, .07), limb(V(-.215, .05, .7), V(-.23, .055, .86), .052, dark), box(.1, .02, .26, null, -.225, 0, .76, sole));
  // Trykkbandasje og tourniquet på høyre lår.
  const thigh = (t) => hipR.clone().lerp(kneR, t);
  m.add(limb(thigh(.2), thigh(.27), .092, dark), limb(thigh(.5), thigh(.66), .093, white));
  m.add(ball(.03, thigh(.58).add(V(0, .088, 0)), blood));
  // Armene oppe ved hodet, med hansker (håndflate og tommel).
  const shR = V(.22, .14, -.5), elR = V(.31, .07, -.72), wrR = V(.27, .06, -.85);
  const shL = V(-.22, .14, -.5), elL = V(-.31, .07, -.72), wrL = V(-.27, .06, -.85);
  m.add(limb(shR, elR, .055, camo), limb(elR, wrR, .046, camo), limb(shL, elL, .055, camo), limb(elL, wrL, .046, camo));
  for (const [el, wr, s] of [[elR, wrR, 1], [elL, wrL, -1]]) {
    const dir = wr.clone().sub(el).normalize(), side = V(-s, 0, 0);
    m.add(limb(wr.clone().addScaledVector(dir, .01), wr.clone().addScaledVector(dir, .085), .03, glove));
    m.add(limb(wr.clone().addScaledVector(dir, .03).addScaledVector(side, .028), wr.clone().addScaledVector(dir, .07).addScaledVector(side, .04), .012, glove));
  }
  // Hals, hode med ansiktet opp, ører og ballistiske briller.
  m.add(limb(V(0, .13, -.6), V(0, .13, -.68), .05, skin));
  m.add(ball(.1, V(0, .13, -.78), skin), ball(.018, V(0, .23, -.79), skin));
  for (const s of [-1, 1]) m.add(ell(.012, .03, .022, V(s * .1, .13, -.78), skin));
  for (const s of [-1, 1]) m.add(ell(.03, .01, .02, V(s * .037, .222, -.812), lens));
  m.add(box(.016, .006, .008, null, 0, .222, -.814, lens));
  // Hjelm med kamuflasjetrekk, kant og hakestropp.
  const axis = V(0, -.45, -1).normalize(), hc = V(0, .13, -.79);
  const helmet = shade(new THREE.Mesh(uvScale(new THREE.SphereGeometry(.13, 24, 12, 0, Math.PI * 2, 0, Math.PI * .56), 2 * Math.PI * .13 / T, Math.PI * .13 / T), camo));
  helmet.position.copy(hc); helmet.quaternion.setFromUnitVectors(V(0, 1, 0), axis); m.add(helmet);
  const brim = shade(new THREE.Mesh(new THREE.TorusGeometry(.127, .009, 6, 40), vestDark));
  brim.position.copy(hc).addScaledVector(axis, .13 * Math.cos(Math.PI * .56)); brim.quaternion.setFromUnitVectors(V(0, 0, 1), axis); m.add(brim);
  for (const s of [-1, 1]) m.add(beam([s * .11, .1, -.73], [s * .07, .17, -.69], .008, .015, null, dark));
  // Modellen er laget for 0,74 m bredde (albuene ytterst), 0,34 m høyde og 1,88 m lengde.
  m.scale.set(w / .74, h / .34, d / 1.88);
  g.add(m);
  return g;
}

// ---------- Leirdue ----------
/** Leirdue: liggende på bakken, eller stående på høykant i en klype på en jernpinne (kuppelen mot skytteren). */
function clayModel(o) {
  const { w, d, h } = dims(o), g = new THREE.Group(), orange = mat('#ec7a25', { roughness: .6 });
  const r = w / 2;
  if (variantKey(o) !== 'standing') {
    const m = lathe([[0, 0], [r * .96, 0], [r, h * .25], [r * .7, h * .85], [r * .45, h], [0, h]], null, 28, orange);
    m.scale.z = d / w; g.add(m);
    return g;
  }
  const t = .028, cy = h - r, iron = mat('#5d6266', { roughness: .5, metalness: .5 });
  const disc = lathe([[0, 0], [r * .96, 0], [r, t * .25], [r * .7, t * .85], [r * .45, t], [0, t]], null, 28, orange);
  disc.rotation.x = Math.PI / 2; disc.position.set(0, cy, -t / 2); g.add(disc);
  g.add(cyl(.004, .004, cy - r * .7, null, 0, 0, -.022, 8, iron)); // pinne i bakken
  g.add(box(.035, .03, .006, null, 0, cy - r - .012, -.02, iron), box(.035, .03, .006, null, 0, cy - r - .012, .02, iron)); // klype
  g.add(box(.035, .006, .046, null, 0, cy - r - .018, 0, iron));
  return g;
}

// ---------- Oversikt ----------
const builders = {
  full: paperFigure, half: paperFigure, third: paperFigure, quarter: paperFigure, ns: paperFigure, nsHalf: paperFigure,
  plate: (o) => steelPlate(o, true), square: (o) => steelPlate(o, false), pop: popper,
  clay: clayModel,
  swingSteelSingle: (o) => swinger(o, 1, true), swingSteelDouble: (o) => swinger(o, 2, true), swingFigSingle: (o) => swinger(o, 1, false), swingFigDouble: (o) => swinger(o, 2, false), mickey: mickeySwinger,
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
  car: carModel,
  ammo: ammoCan, task, m72: m72Tube, grenadeArea, handGrenade, drone,
  magPistol: (o) => magazine(o, false), magRifle: (o) => magazine(o, true),
  propRifle: arRifle, propPistol: pistolModel,
  unknownWeapon: (o) => (GUN_MODELS[variantKey(o)] || mauser98)(o), woundedSoldier,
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
  if (c.fence) return alpineFence(o, g, segs, h, ctx.terrain || (() => 0));
  if (c.solid) {
    const m = o.type === 'lath' ? mat('#e9d6a8') : plyMat();
    for (const [a, b] of segs) g.add(segBox(a, b, d, h, null, m));
    for (const p of joints) g.add(cyl(d / 2, d / 2, h, null, p.x, 0, p.y, 16, m));
    return g;
  }
  if (o.type === 'ao') {
    dashed(g, segs, d, .012, ['#248b65', null], .5, .35);
    return g;
  }
  if (o.type === 'tape') return tapeLine(o, g, segs, h, ctx.cones || [], ctx.terrain || (() => 0));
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

/** Plastnett (alpingjerde): fargen med avlange masker i forskjøvne rader. Sort nett har tettere masker. */
function fenceTexture(black) {
  return cachedTex('fence:' + (black ? 'b' : 'o'), () => canvasTex(128, 128, (x, W, H) => {
    x.fillStyle = black ? '#1e1f20' : '#f26a1b'; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'destination-out';
    const rows = black ? 8 : 4, cols = black ? 4 : 2, rx = W / cols * (black ? .3 : .38), ry = H / rows * (black ? .26 : .3);
    for (let r = 0; r <= rows; r++) for (let c = -1; c <= cols; c++) {
      x.beginPath(); x.ellipse((c + .5 + (r % 2 ? .5 : 0)) * W / cols, (r + .5) * H / rows, rx, ry, 0, 0, Math.PI * 2); x.fill();
    }
  }, true));
}

/** Alpingjerdevegg: plastnett på stolper hver 2,5 m. Følger terrenget (kasse, bakvegg, voll). */
function alpineFence(o, g, segs, h, terrain) {
  const H = h || 1.2, tile = .25;
  for (const s of fencePosts(o)) g.add(cyl(.018, .018, H + .14, '#3a3d40', s.x, terrain(s) - .1, s.y, 8));
  const m = new THREE.MeshStandardMaterial({ map: fenceTexture(o.fenceColor === 'black'), alphaTest: .5, side: THREE.DoubleSide, roughness: .85 });
  let s0 = 0;
  for (const [a, b] of segs) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) continue;
    const n = Math.max(1, Math.min(400, Math.ceil(L / .2)));
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, y = terrain(p) + .03;
      pos.push(p.x, y, p.y, p.x, y + H - .03, p.y);
      const u = (s0 + t * L) / tile;
      uv.push(u, 0, u, (H - .03) / tile);
      if (i) { const j = 2 * i; idx.push(j - 2, j, j - 1, j - 1, j, j + 1); }
    }
    s0 += L;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true; // ikke kaste skygge: nettet ville gitt en tett skygge
    g.add(mesh);
  }
  return g;
}

const bermMaterial = (doubleSide = false) => gravelMaterial('#93958f', { doubleSide });

/**
 * Sperrebånd: kjegler (eller staker) i hjørnene og på lange strekk, rød/hvitt bånd mellom.
 * terrain(p) gir bakkehøyden (kasse, bakvegg, voll): stolpene står på terrenget, og båndet går fra stolpe til stolpe
 * og legger seg oppå det som er høyere imellom (f.eks. en bakvegg).
 */
function tapeLine(o, g, segs, h, cones, terrain) {
  const H = h || .9, posts = o.posts || 'cone';
  for (const s of tapePosts(o, cones)) {
    const z = terrain(s);
    if (posts === 'pole') g.add(cyl(.02, .02, H + .05, '#6b6b6b', s.x, z, s.y, 8));
    else { const k = coneModel(.38, .38, Math.max(.6, H + .1)); k.position.set(s.x, z, s.y); g.add(k); }
  }
  const [ca, cb] = o.tapeColor === 'yellow' ? ['#ffdb25', '#232323'] : ['#d22b30', '#f4f4f0'];
  const m = new THREE.MeshStandardMaterial({ map: stripeTexture(ca, cb), side: THREE.DoubleSide, roughness: .7 });
  const maxGap = posts === 'pole' ? 2.5 : 6; // samme deling som stolpene (tapePosts)
  for (const [a, b] of segs) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) continue;
    // Festepunkter i samme avstand som stolpene; mellom dem prøves terrenget hver 10. cm.
    const nPost = Math.max(1, Math.ceil(L / maxGap)), n = Math.max(nPost, Math.min(600, Math.ceil(L / .1)));
    const at = (t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const top = Array.from({ length: nPost + 1 }, (_, i) => terrain(at(i / nPost)) + H);
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = at(t), k = Math.min(nPost - 1, Math.floor(t * nPost)), f = t * nPost - k;
      const y = Math.max(top[k] + (top[k + 1] - top[k]) * f, terrain(p) + .04);
      pos.push(p.x, y - .025, p.y, p.x, y + .025, p.y);
      uv.push(t * L / .4, 0, t * L / .4, 1);
      if (i) { const j = 2 * i; idx.push(j - 2, j, j - 1, j - 1, j, j + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const r = new THREE.Mesh(geo, m);
    r.castShadow = true;
    g.add(r);
  }
  return g;
}

/**
 * Vollen bak trekassen som én flate langs kassens linje: hvert knekkpunkt i tverrsnittet blir en
 * parallellforskjøvet linje (samme gjæring som kassen), og båndene mellom dem trianguleres. Endene lukkes.
 */
function trackBermMesh(o) {
  const B = trackBerm(o);
  if (!B || !o.points || o.points.length < 2) return null;
  const s = frontSign(o), pts = o.points, n = pts.length;
  // Skråningene deles opp, så overgangene blir myke og toppen litt ujevn. Høydene ellers er nøyaktig som i trackBerm().
  const prof = [], P = B.profile;
  P.forEach((q, k) => {
    if (k > 2) { const a = P[k - 1], m = k === 4 ? 2 : 4; for (let i = 1; i < m; i++) prof.push([a[0] + (q[0] - a[0]) * i / m, a[1] + (q[1] - a[1]) * i / m, k]); }
    prof.push([q[0], q[1], k]);
  });
  const lines = prof.map(([off]) => offsetPolyline(pts, s * off));
  const wave = (x, y) => Math.sin(x * .9 + y * .55) * .5 + Math.sin(x * .37 - y * .71 + 2) * .7 + Math.sin(x * 2.3 + y * 1.9) * .2;
  const pos = [], veg = [], idx = [], cols = [0];
  for (let i = 1; i < n; i++) { const m = Math.max(1, Math.min(60, Math.ceil(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) / 1.5))); for (let j = 1; j <= m; j++) cols.push(i - 1 + j / m); }
  prof.forEach(([off, y, k], r) => {
    for (const c of cols) {
      const i = Math.min(n - 2, Math.floor(c)), f = c - i, a = lines[r][i], b = lines[r][i + 1], x = a.x + (b.x - a.x) * f, z = a.y + (b.y - a.y) * f;
      const crest = y > B.H - .01 ? 1 : k === 3 || k === 5 ? .35 : 0; // 0 på det flate partiet, der målene står
      pos.push(x, y + (y > .01 ? crest * Math.min(0, wave(x, z) - .2) * .12 : 0), z);
      veg.push(k === 5 ? 1 : k === 4 ? (off - P[3][0]) / (P[4][0] - P[3][0] || 1) * .75 : 0); // gress og kratt bakover fra toppen
    }
  });
  const w = cols.length, up = s > 0;
  for (let r = 1; r < prof.length; r++) for (let i = 1; i < w; i++) {
    const a = (r - 1) * w + i - 1, b = a + 1, c = r * w + i, d = c - 1;
    if (up) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  }
  // Endene: tverrsnittet som en (ikke-konveks) flate med egne hjørner.
  const faces = THREE.ShapeUtils.triangulateShape(prof.map(([off, y]) => new THREE.Vector2(off, y)), []);
  for (const c of [0, w - 1]) {
    const k0 = pos.length / 3;
    prof.forEach((_, r) => { const q = 3 * (r * w + c); pos.push(pos[q], pos[q + 1], pos[q + 2]); veg.push(0); });
    for (const [a, b, d] of faces) if ((c === 0) === up) idx.push(k0 + a, k0 + d, k0 + b); else idx.push(k0 + a, k0 + b, k0 + d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('veg', new THREE.Float32BufferAttribute(veg, 1));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, bermMaterial(true));
  mesh.receiveShadow = true; mesh.castShadow = true;
  return mesh;
}
/** Grønnmalt trekasse med hvite numre, ev. med betonggrøft og bakvegg bak (som på Ulven). */
function holderTrack(o, g) {
  const wood = paintedBoards(C.track), cap = mat(C.track, { map: photo('betong.webp', { repeat: [.8, .8] }), roughness: .6 }), conc = concreteMat();
  for (const part of trackParts(o)) {
    const shape = new THREE.Shape(part.poly.map((p) => new THREE.Vector2(p.x, -p.y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: part.h, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    const m = shade(new THREE.Mesh(geo, part.kind === 'trench' ? conc : [cap, wood]));
    g.add(m);
  }
  const berm = trackBermMesh(o);
  if (berm) g.add(berm);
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
