// 3D-modeller bygget fra katalogmålene. Lokalt: x = bredde, z = dybde (front mot +z), y = opp.
// Alle modeller har nøyaktig fotavtrykk w × d sentrert i origo, slik at de dekker 2D-fotavtrykket.
import * as THREE from 'three';
import { CATALOG, dims } from '../core/catalog.js';
import { barricadeProfile, figureProfile, popperProfile, discProfile, panelOpenings } from '../core/shapes.js';
import { segmentsOf } from '../core/stage.js';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...opts }));
  return matCache.get(key);
}

const C = {
  card: '#c9a36a', cardDark: '#8a6a3c', white: '#f4f4f0', steel: '#e8b21c', dark: '#3a4148', wood: '#a87b4f', woodLight: '#c9a77a',
  wall: '#c4aa7c', barr: '#426347', red: '#d22b30', earth: '#8f8471', earthTop: '#a79c86', blue: '#2552a1', rubber: '#24292c',
  green: '#4c6b4f', glass: '#9cc3d6', sand: '#c6af7b', olive: '#586745', purple: '#66529a', orange: '#e36a27',
};

function box(w, h, d, color, x = 0, y = 0, z = 0, m) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, .002), Math.max(h, .002), Math.max(d, .002)), m || mat(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
function cyl(rt, rb, h, color, x = 0, y = 0, z = 0, seg = 20) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
/** Oppreist plate fra normalisert profil (u -0.5..0.5, v 0..1). */
function board(profile, w, h, depth, color, holes = []) {
  const shape = new THREE.Shape(profile.map(([u, v]) => new THREE.Vector2(u * w, v * h)));
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([u, v]) => new THREE.Vector2(u * w, v * h))));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -depth / 2);
  const m = new THREE.Mesh(g, mat(color));
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
/** Rett strek (som tynn boks) mellom to punkter i et vertikalt plan (x,y) ved gitt z. */
function stroke2(a, b, z, color, t = .018) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const m = new THREE.Mesh(new THREE.BoxGeometry(len + t, t, t), mat(color));
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z);
  m.rotation.z = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return m;
}

// ---------- Objekter ----------

const builders = {
  full: (o) => figure(o, 'full'), half: (o) => figure(o, 'half'), third: (o) => figure(o, 'half'), quarter: (o) => figure(o, 'half'),
  ns: (o) => figure(o, 'full', true), nsHalf: (o) => figure(o, 'half', true),
  plate: (o) => steel(o, discProfile), square: (o) => steel(o, [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]]), pop: (o) => steel(o, popperProfile, true),
  clay: (o) => { const { w, d, h } = dims(o); const g = new THREE.Group(); g.add(cyl(w / 2, w / 2, h * .5, '#99531e'), cyl(w * .42, w / 2, h * .5, '#ec7a25', 0, h * .5)); g.children.forEach((c) => (c.scale.z = d / w)); return g; },
  swingSteelSingle: (o) => swinger(o, 1, true), swingSteelDouble: (o) => swinger(o, 2, true), swingFigSingle: (o) => swinger(o, 1, false), swingFigDouble: (o) => swinger(o, 2, false),
  start: (o) => {
    const { w, d } = dims(o);
    const s = new THREE.Shape([[0, .5], [.5, -.08], [.17, -.08], [.17, -.5], [-.17, -.5], [-.17, -.08], [-.5, -.08]].map(([x, y]) => new THREE.Vector2(x * w, -y * d)));
    // Pilspissen peker mot lokal +z (fronten), samme retning som fronttrekanten i 2D.
    const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat('#187d61'));
    m.rotation.x = -Math.PI / 2; m.position.y = .012; m.receiveShadow = true;
    const g = new THREE.Group(); g.add(m); return g;
  },
  left: (o) => limit(o), right: (o) => limit(o),
  barricade: (o) => {
    const { w, d, h } = dims(o);
    const g = new THREE.Group();
    g.add(board(barricadeProfile.outline, w, h, d, C.barr, barricadeProfile.holes));
    for (const x of [-.4, .41]) g.add(box(w * .05, .03, Math.max(.4, d), C.wood, x * w, 0, 0));
    for (const id of o.openings || []) {
      const mark = barricadeProfile.marks[id];
      if (!mark) continue;
      const pts = mark.pts.map(([u, v]) => [u * w, v * h]);
      if (mark.closed) pts.push(pts[0]);
      for (const z of [d / 2 + .006, -d / 2 - .006]) for (let i = 1; i < pts.length; i++) g.add(stroke2(pts[i - 1], pts[i], z, C.red, .022));
    }
    return g;
  },
  wall: (o) => panel(o), wallWindow: (o) => panel(o), wallDoor: (o) => panel(o), net: (o) => panel(o, true),
  bench: (o) => {
    const { w, d, h } = dims(o);
    const g = new THREE.Group(), t = Math.min(.07, w * .12);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = box(t, h * .95, t, '#8d6a3e', sx * (w / 2 - t / 2) * .85, 0, sz * (d / 2 - t / 2));
      leg.rotation.x = -sz * Math.atan2(d / 2 - .06, h); leg.position.z = sz * (d / 4);
      g.add(leg);
    }
    g.add(box(w, h * .08, d * .3, C.woodLight, 0, h * .92, 0));
    return g;
  },
  table: (o) => furniture(o, false), chair: (o) => furniture(o, true),
  barrel: (o) => stack(o, (y) => { const { w, d, h } = dims(o); const g = new THREE.Group(); const c = cyl(w * .46, w * .46, h, C.blue, 0, y); c.scale.z = d / w; g.add(c); for (const t of [.12, .45, .88]) { const r = cyl(w / 2, w / 2, h * .035, '#1f4687', 0, y + h * t); r.scale.z = d / w; g.add(r); } return g; }),
  tire: (o) => stack(o, (y) => { const { w, h } = dims(o); const m = new THREE.Mesh(new THREE.TorusGeometry(w * .36, Math.min(h / 2, w * .14), 12, 28), mat(C.rubber)); m.rotation.x = Math.PI / 2; m.position.y = y + h / 2; m.castShadow = true; return m; }),
  sandbag: (o) => stack(o, (y) => { const { w, d, h } = dims(o); const m = new THREE.Mesh(new THREE.SphereGeometry(.5, 16, 10), mat(C.sand)); m.scale.set(w, h, d); m.position.y = y + h / 2; m.castShadow = true; return m; }),
  car: (o) => {
    // Generisk pickup (dobbeltkabin), ikke en bestemt bilmodell.
    const { w, d, h } = dims(o);
    const g = new THREE.Group(), paint = '#46684c';
    g.add(box(w, h * .32, d * .98, paint, 0, h * .2, 0));
    g.add(box(w * .92, h * .34, d * .42, paint, 0, h * .52, -d * .05));
    g.add(box(w * .9, h * .26, d * .4, C.glass, 0, h * .55, -d * .05, mat(C.glass, { transparent: true, opacity: .55 })));
    g.add(box(w * .96, h * .14, d * .32, '#2f4b36', 0, h * .52, d * .33));
    for (const sx of [-1, 1]) for (const sz of [-.32, .3]) { const wh = cyl(h * .2, h * .2, w * .16, C.rubber, sx * w * .42, 0, sz * d, 18); wh.rotation.z = Math.PI / 2; wh.position.y = h * .2; g.add(wh); }
    g.add(box(w * .3, h * .06, .02, '#f4edba', -w * .3, h * .38, -d * .49), box(w * .3, h * .06, .02, '#f4edba', w * .3, h * .38, -d * .49));
    g.add(box(w * .2, h * .06, .02, '#b72c29', -w * .36, h * .38, d * .49), box(w * .2, h * .06, .02, '#b72c29', w * .36, h * .38, d * .49));
    return g;
  },
  ammo: (o) => { const { w, d, h } = dims(o); const g = new THREE.Group(); g.add(box(w * .96, h * .78, d * .92, C.olive), box(w, h * .14, d, '#72815a', 0, h * .78)); g.add(box(w * .4, h * .08, d * .1, C.olive, 0, h * .92)); return g; },
  task: (o) => { const { w, d, h } = dims(o); const g = new THREE.Group(); g.add(cyl(w / 2, w / 2, h * .15, C.purple), box(w * .12, h * .6, d * .12, C.purple, 0, h * .15), box(w * .7, h * .25, d * .1, C.purple, 0, h * .75)); return g; },
  grenadeArea: (o) => { const { w, d } = dims(o); const g = new THREE.Group(); const r = new THREE.Mesh(new THREE.RingGeometry(w * .42, w * .5, 40), mat('#947238', { side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.y = .01; r.scale.y = d / w; g.add(r); return g; },
  handGrenade: (o) => { const { w, d, h } = dims(o); const m = new THREE.Mesh(new THREE.SphereGeometry(.5, 14, 10), mat('#69764e')); m.scale.set(w, h, d); m.position.y = h / 2; const g = new THREE.Group(); g.add(m); return g; },
  propRifle: (o) => prop(o), propPistol: (o) => prop(o), m72: (o) => { const { w, d } = dims(o); const g = new THREE.Group(); const c = cyl(d / 2, d / 2, w, '#78835d'); c.rotation.z = Math.PI / 2; c.position.y = d / 2; g.add(c); return g; },
  drone: (o) => { const { w, d, h } = dims(o); const g = new THREE.Group(); g.add(box(w * .35, h * .6, d * .38, '#476a7d', 0, h * .2)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { g.add(cyl(w * .13, w * .13, h * .08, '#d9e7eb', sx * w * .37, h * .8, sz * d * .37)); g.add(box(w * .42, h * .1, .02, '#385466', sx * w * .2, h * .7, sz * d * .2)); } return g; },
  magPistol: (o) => prop(o, '#526075'), magRifle: (o) => prop(o, '#526075'),
  text: () => new THREE.Group(),
};

function figure(o, kind, noShoot = false) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const low = h * .42, bh = h - low, thick = .02;
  const isQuarter = o.type === 'quarter', isThird = o.type === 'third';
  const prof = figureProfile[kind];
  const b = board(prof, w, bh * (isQuarter ? .82 : isThird ? .9 : 1), thick, noShoot ? C.white : C.card);
  b.position.y = low;
  g.add(b);
  if (noShoot) {
    const H = bh * .8, W = w * .8, y0 = low + bh * .08;
    for (const z of [thick / 2 + .004, -thick / 2 - .004]) {
      g.add(stroke2([-W / 2, y0], [W / 2, y0 + H], z, '#1b1b1b', .03));
      g.add(stroke2([W / 2, y0], [-W / 2, y0 + H], z, '#1b1b1b', .03));
    }
  }
  // Lekt og fot. Fotavtrykket w × d er stativet.
  g.add(box(.04, low + bh * .25, .04, C.wood, 0, 0, -thick));
  g.add(box(w * .7, .045, d, C.wood));
  return g;
}

function steel(o, profile, popper = false) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const faceH = popper ? h * .95 : Math.min(w, h * .85), low = h - faceH;
  g.add(box(w * .8, .04, d, C.dark));
  g.add(box(.05, low + faceH * .2, .05, C.dark, 0, 0, -.04));
  const b = board(profile, popper ? w : faceH, faceH, .012, C.steel);
  b.position.y = low;
  g.add(b);
  return g;
}

function swinger(o, n, isSteel) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group(), pivot = h * .52;
  g.add(box(w, h * .045, d, C.dark), box(w * .075, pivot, d * .3, C.dark));
  const xs = n === 2 ? [-w * .26, w * .26] : [0];
  for (const x of xs) {
    g.add(stroke2([0, pivot], [x, h * (isSteel ? .74 : .6)], 0, C.dark, .035));
    const bw = isSteel ? h * .3 : w * (n === 2 ? .37 : .64), bh = isSteel ? h * .3 : h * .55;
    const b = board(isSteel ? discProfile : figureProfile.half, bw, bh, .015, isSteel ? C.steel : C.card);
    b.position.set(x, h - bh, .03);
    g.add(b);
  }
  return g;
}

function limit(o) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  g.add(box(w, h * .04, d, '#4f5552'), box(w * .14, h * .78, d * .14, C.wood, 0, h * .04));
  g.add(box(w * .95, h * .2, .02, C.red, 0, h * .78, d * .08));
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
    const geo = new THREE.ShapeGeometry(shape);
    const m = new THREE.Mesh(geo, netMaterial());
    g.add(m);
    for (const x of [-w / 2, w / 2]) g.add(box(.04, h, .04, C.orange, x, 0, 0));
    g.add(box(w, .04, .04, C.orange, 0, h - .04, 0));
  } else {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
    geo.translate(0, 0, -d / 2);
    const m = new THREE.Mesh(geo, mat(C.wall));
    m.castShadow = true; m.receiveShadow = true;
    g.add(m);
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
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d');
  x.strokeStyle = '#e36a27'; x.lineWidth = 4;
  x.strokeRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(9, 9);
  t.colorSpace = THREE.SRGBColorSpace;
  netMat = new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .9 });
  return netMat;
}

function furniture(o, chair) {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  const top = chair ? h * .53 : h, t = Math.min(.05, top * .2), leg = Math.min(.06, w * .2, d * .2);
  g.add(box(w, t, d, chair ? '#9c7658' : '#b88b61', 0, top - t));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(leg, top - t, leg, '#593d27', sx * (w - leg) / 2, 0, sz * (d - leg) / 2));
  if (chair) g.add(box(w, h - top, leg, '#7b5a3e', 0, top, -(d - leg) / 2));
  return g;
}

function stack(o, unit) {
  const { h } = dims(o);
  const g = new THREE.Group();
  for (let i = 0; i < (o.stack || 1); i++) g.add(unit(i * h));
  return g;
}

function prop(o, color = '#2d343c') {
  const { w, d, h } = dims(o);
  const g = new THREE.Group();
  g.add(box(w, h, d, color));
  g.add(box(w * .14, h * .05, d * .2, '#e98a26', w * .36, h, -d * .2));
  return g;
}

export function buildObject(o) {
  const b = builders[o.type];
  const g = b ? b(o) : box(dims(o).w, dims(o).h, dims(o).d, '#888');
  return g instanceof THREE.Group ? g : new THREE.Group().add(g);
}

// ---------- Linjer og områder (punkter i banekoordinater) ----------

/** Bygger linjeobjekter direkte i verdenskoordinater (x, z = bane-y). */
export function buildLine(o) {
  const c = CATALOG[o.type];
  const g = new THREE.Group();
  const { d, h, top } = dims(o);
  const segs = segmentsOf(o);
  const joints = o.closed ? o.points : o.points.slice(1, -1);
  if (o.type === 'berm') {
    for (const [a, b] of segs) g.add(bermSegment(a, b, d, top || d * .25, h));
    for (const p of joints) { const j = cyl((top || d * .25) / 2, d / 2, h, C.earth, p.x, 0, p.y, 24); j.material = mat(C.earth); g.add(j); }
    return g;
  }
  if (c.solid) {
    const color = o.type === 'holderTrack' ? '#b49a74' : o.type === 'lath' ? '#e9d6a8' : C.wall;
    for (const [a, b] of segs) g.add(segBox(a, b, d, h, color));
    for (const p of joints) g.add(cyl(d / 2, d / 2, h, color, p.x, 0, p.y, 16));
    return g;
  }
  if (o.type === 'ao') {
    if (o.closed && o.points.length >= 3) {
      const s = new THREE.Shape(o.points.map((p) => new THREE.Vector2(p.x, -p.y)));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(s), mat('#3aa57d', { transparent: true, opacity: .22, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = .006;
      g.add(m);
    }
    dashed(g, segs, d, .012, ['#248b65', null], .5, .35);
    return g;
  }
  if (o.type === 'tape') {
    const [a, b] = o.tapeColor === 'yellow' ? ['#ffdb25', '#232323'] : ['#d22b30', '#f4f4f0'];
    const H = h || .9;
    for (const [p, q] of segs) {
      const L = Math.hypot(q.x - p.x, q.y - p.y), n = Math.max(1, Math.ceil(L / 2.5));
      for (let i = 0; i <= n; i++) { const t = i / n; g.add(cyl(.02, .02, H, '#6b6b6b', p.x + (q.x - p.x) * t, 0, p.y + (q.y - p.y) * t, 8)); }
    }
    dashed(g, segs, .05, H - .06, [a, b], .3, .3, .05);
    return g;
  }
  if (o.type === 'transport') {
    dashed(g, segs, d, .012, [c.stroke, null], .6, .3);
    const [p, q] = segs[segs.length - 1];
    const ang = Math.atan2(q.y - p.y, q.x - p.x);
    for (const s of [-1, 1]) g.add(segBox(q, { x: q.x - Math.cos(ang + s * .5) * .5, y: q.y - Math.sin(ang + s * .5) * .5 }, .06, .015, c.stroke));
    return g;
  }
  // Skytelinje og sperrelinje: flate striper på bakken.
  const color = c.stroke;
  if (c.dash) dashed(g, segs, d, .012, [color, null], c.dash[0], c.dash[1]);
  else for (const [a, b] of segs) g.add(segBox(a, b, d, .012, color));
  return g;
}

function segBox(a, b, d, h, color) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(L, .001), Math.max(h, .002), d), mat(color));
  m.position.set((a.x + b.x) / 2, h / 2, (a.y + b.y) / 2);
  m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
  m.castShadow = h > .1; m.receiveShadow = true;
  return m;
}

function dashed(g, segs, d, h, colors, on, off, lift = 0) {
  for (const [a, b] of segs) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-6) continue;
    let t = 0, i = 0;
    while (t < L) {
      const len = Math.min(i % 2 === 0 ? on : off, L - t);
      const color = colors[i % 2];
      if (color) {
        const p = { x: a.x + (b.x - a.x) * t / L, y: a.y + (b.y - a.y) * t / L }, q = { x: a.x + (b.x - a.x) * (t + len) / L, y: a.y + (b.y - a.y) * (t + len) / L };
        const m = segBox(p, q, d, lift ? d : h, color);
        if (lift) m.position.y = h;
        g.add(m);
      }
      t += len; i++;
    }
  }
}

function bermSegment(a, b, base, top, h) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  const s = new THREE.Shape([new THREE.Vector2(-base / 2, 0), new THREE.Vector2(base / 2, 0), new THREE.Vector2(top / 2, h), new THREE.Vector2(-top / 2, h)]);
  const geo = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false });
  geo.translate(0, 0, -L / 2);
  const m = new THREE.Mesh(geo, mat(C.earth));
  // Tverrsnittet ligger i x/y; ekstruderingen langs z roteres til segmentets retning.
  m.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
  m.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
  m.castShadow = true; m.receiveShadow = true;
  return m;
}
