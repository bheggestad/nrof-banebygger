// Omgivelsene i 3D: himmel og lys fra et fotografert skydekke, grusplass, skogbunn, åser og granskog rundt banen.
// Bare til pynt: kan ikke velges, påvirker ingen mål og slås av med «Skog og himmel i 3D» (Visning ▾).
import * as THREE from 'three';
import { photo, photoEvents, gravelMaterial } from './photo.js';
import { trackBerm, offsetPolyline, frontSign, bermHeightAt } from '../core/track.js';

const FAR = 900; // så langt ut går terrenget (m)
export const HAZE = '#b4b9be'; // himmelen ved horisonten; fjerne åser tones mot denne
const PLAIN = '#c6dcec'; // enkel bakgrunn uten omgivelser
const NIGHT = '#1a202b'; // kveldshimmelen ved horisonten (kveldsmodus)

/** Kveldshimmel: mørk blå mot toppen, litt lysere ved horisonten (lys fra byen), og noen stjerner. */
let nightSky = null;
function nightSkyTexture() {
  if (nightSky) return nightSky;
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#05070d'); g.addColorStop(.55, '#0d1320'); g.addColorStop(.9, '#1a202b'); g.addColorStop(1, '#262a31');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  const r = rng(9);
  for (let i = 0; i < 260; i++) { const y = r() ** 1.6 * 190; x.fillStyle = `rgba(235,240,255,${.25 + r() * .6})`; x.fillRect(r() * 512, y, r() < .1 ? 1.6 : 1, r() < .1 ? 1.6 : 1); }
  nightSky = new THREE.CanvasTexture(c);
  nightSky.colorSpace = THREE.SRGBColorSpace;
  return nightSky;
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
const fbm = (x, y) => noise(x, y) * .55 + noise(x * 2.1 + 5, y * 2.1 + 9) * .3 + noise(x * 4.3 + 1, y * 4.3 + 2) * .15;

/** Trekort: normalene peker mest opp/ut, så trærne lyses jevnt som en rund krone i stedet for som flate plater. */
function cards(list) {
  const pos = [], nor = [], uv = [], idx = [];
  for (const { p, n, t } of list) {
    const k = pos.length / 3;
    p.forEach((v, i) => { pos.push(...v); nor.push(...n[i]); uv.push(...t[i]); });
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const unit = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
/** Hel gran (høyde 1) som kryssede bilder. */
function treeCards(planes) {
  const W = .27; // halv bredde
  return cards(Array.from({ length: planes }, (_, i) => {
    const a = i / planes * Math.PI, c = Math.cos(a), s = Math.sin(a);
    return { p: [[-W * c, 0, -W * s], [W * c, 0, W * s], [W * c, 1, W * s], [-W * c, 1, -W * s]], n: [unit(-c, .7, -s), unit(c, .7, s), unit(c * .5, 1, s * .5), unit(-c * .5, 1, -s * .5)], t: [[0, 0], [1, 0], [1, 1], [0, 1]] };
  }));
}
/** Greiner ut fra stammen: gir dybde på nært hold og når man ser trærne ovenfra. */
function frondCards(n) {
  const r = rng(5), out = [];
  for (let i = 0; i < n; i++) {
    const t = (i + r()) / n, y = .95 - .87 * t, L = .03 + .24 * t ** .85 * (.8 + r() * .4), a = i * 2.39996 + r() * .5, droop = -.15 - .35 * t + r() * .1, roll = (r() - .5) * 1.1, hw = L * .27;
    const d = unit(Math.cos(a), droop, Math.sin(a)), sx = -Math.sin(a), sz = Math.cos(a), cr = Math.cos(roll), sr = Math.sin(roll);
    const side = [sx * cr, sr, sz * cr], at = (u, v) => [d[0] * L * u + side[0] * hw * v, y + d[1] * L * u + side[1] * hw * v, d[2] * L * u + side[2] * hw * v];
    const n0 = unit(d[0] * .4, 1, d[2] * .4), n1 = unit(d[0], .8, d[2]);
    out.push({ p: [at(0, -1), at(1, -1), at(1, 1), at(0, 1)], n: [n0, n1, n1, n0], t: [[.05, 0], [1, 0], [1, 1], [.05, 1]] });
  }
  return cards(out);
}

export class Scenery {
  /** lite = mobil/nettbrett: færre trær. */
  constructor(scene, renderer, { lite = false } = {}) {
    this.scene = scene; this.renderer = renderer; this.lite = lite;
    this.on = true;
    this.fade = { uCam: { value: new THREE.Vector3() }, uMid: { value: new THREE.Vector4(0, 0, 30, 0) } };
    this.group = new THREE.Group();
    scene.add(this.group);
    // Bakken (ett nett: helt flat rundt banen, åser lenger ut). Treffes av musa som før.
    this.ground = new THREE.Mesh(new THREE.BufferGeometry(), gravelMaterial('#a9aaa6'));
    this.ground.receiveShadow = true;
    scene.add(this.ground);
    // Himmelen følger kameraet.
    this.daySky = photo('himmel.webp', { fill: '#c9cdd1', clamp: true });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: this.daySky, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false }));
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    scene.add(this.sky);
    this.fog = new THREE.Fog(HAZE, 140, 760);
    scene.fog = this.fog;
    this.night = false;
    this.lamps = new THREE.Group(); // lyskastere (kveldsmodus): vises også uten skog og himmel
    scene.add(this.lamps);
    this.treeMat = this.#treeMaterial('gran.webp', 3);
    this.frondMat = this.#treeMaterial('granbar.webp', 1);
    this.#environment();
    photoEvents.addEventListener('load', () => { clearTimeout(this.envTimer); this.envTimer = setTimeout(() => this.#environment(), 60); });
    this.setOn(true);
  }

  /** Himmelen lyser opp scenen (myke skygger og gjenskinn i stål, lakk og glass). */
  #environment() {
    const img = this.daySky.image;
    if (this.envFrom === img) return;
    this.envFrom = img;
    const pm = new THREE.PMREMGenerator(this.renderer), s = new THREE.Scene();
    const dome = new THREE.Mesh(this.sky.geometry, new THREE.MeshBasicMaterial({ map: this.daySky, side: THREE.BackSide, toneMapped: false }));
    const floor = new THREE.Mesh(new THREE.SphereGeometry(1990, 24, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#6d6e69', side: THREE.BackSide, toneMapped: false }));
    s.add(dome, floor);
    const old = this.env;
    this.env = pm.fromScene(s, 0, 1, 4000);
    this.scene.environment = this.env.texture;
    old?.dispose(); pm.dispose(); dome.material.dispose(); floor.material.dispose(); floor.geometry.dispose();
    this.onChange?.();
  }

  #treeMaterial(file, variants) {
    const m = new THREE.MeshStandardMaterial({ map: photo(file, { fill: '#2c3a1c', clamp: true }), roughness: 1, side: THREE.DoubleSide, alphaTest: .38, envMapIntensity: .9 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.fade);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uCam;\nuniform vec4 uMid;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_INSTANCING\nvMapUv.x = (vMapUv.x + floor(fract(instanceMatrix[3].x * 7.13 + instanceMatrix[3].z * 3.7) * ${variants}.)) / ${variants}.;\n#endif`)
        // Trær som står mellom kameraet og banen i oversikten, krymper bort, så de aldri skjuler stagen.
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec2 bbA = uCam.xz - uMid.xy, bbT = instanceMatrix[3].xz - uMid.xy;
            float bbL = max(length(bbA), .01), bbS = dot(bbT, bbA) / bbL, bbD = abs(bbT.x * bbA.y - bbT.y * bbA.x) / bbL;
            transformed *= 1. - uMid.w * smoothstep(0., uMid.z * .4, bbS) * (1. - smoothstep(uMid.z * 1.1, uMid.z * 1.5 + 8., bbD)) * (1. - smoothstep(bbL + 20., bbL + 40., bbS));
          #endif`);
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
    };
    m.customProgramCacheKey = () => 'bb-tre' + variants;
    return m;
  }

  setOn(on) {
    this.on = !!on;
    this.group.visible = this.sky.visible = this.on;
    this.#colors();
    this.key = null; // bakken bygges på nytt (åser av/på)
  }

  /** Kveldsmodus: mørk himmel og dis, lite lys fra himmelen og lyskastere på master langs banen (plasseres i update). */
  setNight(on) {
    this.night = !!on;
    this.sky.material.map = this.night ? nightSkyTexture() : this.daySky;
    this.sky.material.needsUpdate = true;
    this.scene.environmentIntensity = this.night ? .06 : 1;
    this.#colors();
    this.key = null;
  }

  #colors() {
    const c = this.night ? NIGHT : this.on ? HAZE : PLAIN;
    this.scene.background = new THREE.Color(c);
    this.fog.color.set(c);
  }

  /** Terrenghøyde utenfor banen (bilineært i nettet, så trær og skytteren står på bakken). */
  heightAt(x, z) {
    if (!this.grid) return 0;
    const { xs, zs, hs } = this.grid, nx = xs.length;
    const find = (a, v) => { let lo = 0, hi = a.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (a[m] <= v) lo = m; else hi = m - 1; } return lo; };
    const i = find(xs, x), j = find(zs, z), u = clamp01((x - xs[i]) / (xs[i + 1] - xs[i])), v = clamp01((z - zs[j]) / (zs[j + 1] - zs[j]));
    return (hs[j * nx + i] * (1 - u) + hs[j * nx + i + 1] * u) * (1 - v) + (hs[(j + 1) * nx + i] * (1 - u) + hs[(j + 1) * nx + i + 1] * u) * v;
  }

  /** b = området som skal være flatt (banen med voller og alt utstyr), i banekoordinater. */
  update(stage, b) {
    const R = 10, q = { x0: Math.floor(b.minX / R) * R, z0: Math.floor(b.minY / R) * R, x1: Math.ceil(b.maxX / R) * R, z1: Math.ceil(b.maxY / R) * R };
    const bermed = stage.items.filter((o) => o.type === 'holderTrack' && trackBerm(o));
    const key = JSON.stringify([this.on, this.night, q, bermed.map((o) => [o.points, o.d, o.h, o.trench, o.backH, o.flip, o.bermMode, o.bermShelf, o.bermH, o.bermTop])]);
    if (key === this.key) return;
    this.key = key;
    this.fade.uMid.value.set((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2, Math.hypot(q.x1 - q.x0, q.z1 - q.z0) / 2, 1);
    this.#terrain(q);
    this.#forest(q, bermed);
    this.#floodlights(q);
  }

  /**
   * Lyskastere (kveldsmodus): fire master, to på hver side av banen, som lyser på skrå inn over banen mot målene.
   * Mobil og nettbrett: lys fra de to fremste mastene, uten skygger. Ellers lys fra alle fire, skygger fra de to fremste.
   */
  #floodlights(q) {
    for (const o of [...this.lamps.children]) { o.removeFromParent(); o.traverse((m) => { m.geometry?.dispose(); if (m.isLight) m.dispose(); }); }
    this.spots = [];
    if (!this.night) return;
    const W = q.x1 - q.x0, L = q.z1 - q.z0, cx = (q.x0 + q.x1) / 2, H = 10, off = 4;
    const steel = new THREE.MeshStandardMaterial({ color: '#8d9194', roughness: .45, metalness: .6 });
    const head = new THREE.MeshStandardMaterial({ color: '#2b2e31', roughness: .6, metalness: .3 });
    const glow = new THREE.MeshBasicMaterial({ color: '#fff3d6', toneMapped: false });
    const masts = [[q.x0 - off, q.z0 + L * .28], [q.x1 + off, q.z0 + L * .28], [q.x0 - off, q.z0 + L * .78], [q.x1 + off, q.z0 + L * .78]];
    masts.forEach(([x, z], i) => {
      const left = x < cx, aim = new THREE.Vector3(cx + (left ? 1 : -1) * W * .12, 0, z - L * (i < 2 ? .14 : .3));
      const m = new THREE.Group();
      m.position.set(x, this.heightAt(x, z), z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(.07, .12, H, 12), steel);
      pole.position.y = H / 2; pole.castShadow = true; m.add(pole);
      // Tverrbjelke og to lamper som peker mot banen.
      const top = new THREE.Group(); top.position.y = H; m.add(top);
      const dir = new THREE.Vector3(aim.x - x, 0, aim.z - z).normalize(), yaw = Math.atan2(dir.x, dir.z);
      top.rotation.y = yaw;
      const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, .08, .08), steel); top.add(bar);
      for (const s of [-.5, .5]) {
        const lamp = new THREE.Group(); lamp.position.set(s, -.05, .12); top.add(lamp);
        const local = aim.clone().sub(m.position).sub(new THREE.Vector3(0, H, 0)).applyAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
        lamp.rotation.x = Math.atan2(-local.y, Math.hypot(local.x, local.z)); // vippet ned mot siktepunktet
        const box = new THREE.Mesh(new THREE.BoxGeometry(.6, .42, .16), head); lamp.add(box);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(.52, .34), glow); face.position.z = .081; lamp.add(face);
      }
      this.lamps.add(m);
      if (this.lite && i > 1) return;
      const from = new THREE.Vector3(x, m.position.y + H - .1, z), d = from.distanceTo(aim);
      const spot = new THREE.SpotLight('#fff1d8', (this.lite ? 1.5 : 1) * .95 * d, 0, Math.min(1, Math.max(.45, Math.atan2(Math.max(W, L * .7) * (this.lite ? .7 : .55), d))), .6, 1);
      spot.position.copy(from); spot.target.position.copy(aim);
      if (!this.lite && i < 2) {
        spot.castShadow = true;
        spot.shadow.mapSize.setScalar(1024);
        spot.shadow.bias = -.0006; spot.shadow.normalBias = .03;
        spot.shadow.camera.near = 2; spot.shadow.camera.far = d * 2.5;
      }
      this.lamps.add(spot, spot.target);
      this.spots.push(spot);
    });
  }

  /** Avstand ut fra området, og hvor mye punktet ligger «bak vollen» (−z). */
  static #out(q, x, z) {
    const dx = x < q.x0 ? x - q.x0 : x > q.x1 ? x - q.x1 : 0, dz = z < q.z0 ? z - q.z0 : z > q.z1 ? z - q.z1 : 0, d = Math.hypot(dx, dz);
    return { d, back: d ? -dz / d : 0, right: d ? dx / d : 0 };
  }

  #terrain(q) {
    const axis = (a, b) => {
      const out = [], n = Math.ceil((b - a + 48) / 4);
      for (let i = 0; i <= n; i++) out.push(a - 24 + (b - a + 48) * i / n);
      let s = 4, lo = out[0], hi = out[out.length - 1];
      while (hi < b + FAR) { s *= 1.13; lo -= s; hi += s; out.unshift(lo); out.push(hi); }
      return out;
    };
    const xs = axis(q.x0, q.x1), zs = axis(q.z0, q.z1), nx = xs.length, hs = new Float32Array(nx * zs.length);
    const pos = [], veg = [], idx = [];
    zs.forEach((z, j) => xs.forEach((x, i) => {
      const { d, back, right } = Scenery.#out(q, x, z);
      let h = 0, v = 0;
      if (this.on) {
        const side = clamp01(back * .8 + .35 + right * .12), open = 1 - smooth(.25, .6, side); // åpent bak skytterne, åser ellers
        const A = (8 + 105 * smooth(.3, 1, side)) * (.45 + 1.1 * fbm(x / 190 + 3.2, z / 190 + 8.1));
        h = A * smooth(18, 340, d) + (fbm(x / 23, z / 23) - .35) * 3.2 * smooth(12, 60, d);
        v = smooth(5 + 34 * open, 11 + 52 * open, d) + smooth(45, 150, d);
      }
      hs[j * nx + i] = Math.max(0, h);
      pos.push(x, hs[j * nx + i], z); veg.push(v);
      if (i && j) { const k = j * nx + i; idx.push(k - nx - 1, k - 1, k, k - nx - 1, k, k - nx); }
    }));
    this.grid = { xs, zs, hs };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('veg', new THREE.Float32BufferAttribute(veg, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.ground.geometry.dispose();
    this.ground.geometry = g;
  }

  #forest(q, bermed) {
    for (const m of [...this.group.children]) { m.removeFromParent(); m.dispose?.(); }
    if (!this.on) return;
    this.treeGeo ||= [treeCards(3), treeCards(2), frondCards(54)];
    const r = rng(41), near = [], far = [], k = this.lite ? 1.7 : 1;
    const plant = (x, y, z, h, list) => list.push([x, y, z, h, r() * Math.PI, .72 + r() * .5, r()]);
    // Skogen: ringer utover med økende avstand mellom trærne. Glenner etter støy, åpent bak skytterne.
    for (let d = 16; d < 560;) {
      const step = 3.1 * k * (1 + d / 75), w = q.x1 - q.x0, l = q.z1 - q.z0, P = 2 * (w + l) + 2 * Math.PI * d, n = Math.floor(P / step);
      for (let i = 0; i < n; i++) {
        let s = (i + r() * .9) / n * P, x, z; const e = d + (r() - .5) * step * 1.3, c = Math.PI / 2 * d;
        const arc = (cx, cz, a0) => { const a = a0 + s / d; x = cx + Math.cos(a) * e; z = cz + Math.sin(a) * e; };
        // Rundt rektangelet: bak, høyre hjørne, høyre side osv.
        if (s < w) { x = q.x0 + s; z = q.z0 - e; } else if ((s -= w) < c) arc(q.x1, q.z0, -Math.PI / 2);
        else if ((s -= c) < l) { x = q.x1 + e; z = q.z0 + s; } else if ((s -= l) < c) arc(q.x1, q.z1, 0);
        else if ((s -= c) < w) { x = q.x1 - s; z = q.z1 + e; } else if ((s -= w) < c) arc(q.x0, q.z1, Math.PI / 2);
        else if ((s -= c) < l) { x = q.x0 - e; z = q.z1 - s; } else { s -= l; arc(q.x0, q.z0, Math.PI); }
        const o = Scenery.#out(q, x, z), front = clamp01(-o.back);
        if (o.d < 13 || o.d < 85 * smooth(.1, .5, front)) continue;
        if (fbm(x / 31, z / 31) < .30 + .16 * front - .1 * smooth(60, 200, o.d)) continue;
        const h = (o.d < 24 ? 3 + r() * 8 : 8 + r() * 11) * (.8 + .4 * fbm(x / 60, z / 60));
        plant(x, this.heightAt(x, z) - .25, z, h, o.d < 95 ? near : far);
      }
      d += step * .95;
    }
    // Småtrær på toppen av vollen og ned bak den, som på Ulven.
    for (const o of bermed) {
      const B = trackBerm(o), sg = frontSign(o), crest = B.profile[4][0];
      for (const [off, gap, lo, hi] of [[crest + .5, 5.5, .5, 1.7], [crest - 1.4, 3.6, 1, 3.4]]) {
        const pts = offsetPolyline(o.points, sg * off);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
          for (let s = r() * gap; s < L; s += gap * (.4 + r() * 1.3)) {
            const p = { x: a.x + (b.x - a.x) * s / L, y: a.y + (b.y - a.y) * s / L }, y = bermHeightAt(o, p);
            if (y > 1) plant(p.x, y - .1, p.y, lo + r() * (hi - lo), near);
          }
        }
      }
    }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const make = (geo, mat, list, shrink = 1) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(([x, y, z, h, a, w, t], i) => {
        M.compose(new THREE.Vector3(x, y, z), Q.setFromAxisAngle(Y, a), new THREE.Vector3(h * w * shrink, h, h * w * shrink));
        im.setMatrixAt(i, M);
        im.setColorAt(i, col.setRGB(.60 + t * .30, .78 + t * .14, .98 - t * .18).multiplyScalar(.78 + ((t * 7.3) % 1) * .4));
      });
      im.frustumCulled = false;
      im.raycast = () => {}; // kan ikke treffes av musa
      this.group.add(im);
    };
    make(this.treeGeo[0], this.treeMat, near);
    make(this.treeGeo[1], this.treeMat, far, 1.25);
    if (!this.lite) make(this.treeGeo[2], this.frondMat, near);
    this.fronds = this.lite ? null : this.group.children.at(-1);
    this.counts = { near: near.length, far: far.length };
  }

  /** Kalles før hver tegning. orbit = oversikt (trær foran kameraet viker). */
  tick(camera, orbit) {
    this.sky.position.copy(camera.position);
    this.sky.position.y -= 25;
    this.fade.uCam.value.copy(camera.position);
    const m = this.fade.uMid.value;
    m.w = orbit ? smooth(m.z * .45, m.z * .8, Math.hypot(camera.position.x - m.x, camera.position.z - m.y)) : 0;
    const away = Math.hypot(camera.position.x - m.x, camera.position.y, camera.position.z - m.y);
    // Disen begynner alltid bortenfor banen, også når man zoomer langt ut.
    this.fog.near = Math.max(110, away + 20); this.fog.far = this.fog.near + (this.on ? 620 : 380);
  }

  /** Treg maskin: uten løse greiner på de nærmeste trærne. */
  lighten() { this.lite = true; if (this.fronds) this.fronds.visible = false; }

  dispose() { this.env?.dispose(); }
}
