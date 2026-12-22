// 3D-visning. Banekoordinater (x, y, z-opp) ↔ Three.js (x, y-opp, z): three = (x, z, y).
// Rotasjon i planet (grader med klokka) ↔ rotation.y = -rot. Samme pose()/elevation() som 2D.
//
// Navigasjon i oversikt (som i karttjenester med 3D-terreng):
//   klikk = velg · venstre dra = roter rundt punktet under musa · midtre dra = panorer (punktet følger musa)
//   rullehjul = flytt mot / bort fra punktet under musa · dra et valgt objekt = flytt det.
// Skytterens øye (som i FPS-spill): musa ser rundt (låst peker), WASD går, mellomrom hopper,
//   C huker, X ligger, Q/E lener, midtre knapp + dra flytter hodet litt (se gjennom åpninger).
import * as THREE from 'three';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CATALOG, dims, figureBoard, feetDepth } from '../core/catalog.js';
import { pose, elevation, worldAnchors, center, moveItem, overlayOffset, worldFootprint, supportOf, extentPoints, linkRopes, terrainAt, labelShown } from '../core/stage.js';
import { buildObject, buildLine } from './models3d.js';
import { mergeModel } from './merge3d.js';
import { Scenery } from './scenery.js';
import { photoEvents, photosReady } from './photo.js';
import { offsetPolyline, frontSign } from '../core/track.js';
import { DEG, dist, bounds, toWorld, normAngle } from '../core/geometry.js';

const UP = new THREE.Vector3(0, 1, 0);
const EYE = { stand: 1.7, crouch: 1.05, prone: 0.35 };
const DRAG_PX = 4;
const SCENERY_KEY = 'nrof-3d-skog';
/** Skog og himmel i 3D av/på (huskes i nettleseren). */
export const sceneryPref = () => localStorage.getItem(SCENERY_KEY) !== '0';
const NIGHT_KEY = 'nrof-3d-kveld';
/** Kveldsmodus i 3D av/på (huskes i nettleseren). */
export const nightPref = () => localStorage.getItem(NIGHT_KEY) === '1';

// Massive flater stopper sikten; nett, gjerder, glass og påmalte tall/bokstaver gjør det ikke.
function blocksSight(m) {
  if (!m.isMesh) return false;
  for (let o = m; o; o = o.parent) if (!o.visible) return false;
  return [].concat(m.material).some((x) => x && x.visible !== false && !(x.alphaTest > 0) && !(x.transparent && x.opacity < 0.9));
}

// Kan gjøres gjennomsiktige med knappen «Gjennomsiktig»: vegger, dører, barrikader, tønner, biler o.l.
// (dekning) og tegnede vegger/alpingjerder. Mål, skiver, voll og trekasse holdes massive.
export const seeThrough = (type) => CATALOG[type]?.cat === 'dekning' || type === 'wallLine' || type === 'alpineFence';

export class View3D {
  constructor(host, store, editor) {
    this.host = host;
    this.store = store;
    this.editor = editor;
    this.active = false;
    this.cache = new Map(); // id → { shapeKey, obj, label }
    this.mode = 'orbit';
    this.fp = { x: 0, y: 0, yaw: 0, pitch: 0, eye: EYE.stand, prone: false, vy: 0, jump: 0, lean: 0, head: { x: 0, y: 0 }, keys: new Set(), fov: 55 };
    this.labelsOn = true;
    this.ghost = { on: false, pct: 60 }; // gjennomsiktige vegger: av/på og prosent
    this.ghostMats = new WeakMap(); // original materiale → gjennomsiktig kopi (materialene deles mellom objekter)
    this.g = null;
    this.touches = new Map();
    this.locked = false;
    this.ready = false;
    try { this.#init(); this.ready = true; } catch (err) {
      host.append(Object.assign(document.createElement('p'), { className: 'pad warn', textContent: '3D er ikke tilgjengelig i denne nettleseren (WebGL mangler). 2D fungerer som normalt.' }));
      console.error(err);
    }
    store.addEventListener('change', () => this.active && this.sync());
    store.addEventListener('select', () => this.active && this.#highlight());
  }

  #init() {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true });
    const lite = matchMedia('(pointer: coarse)').matches; // mobil og nettbrett: lettere skog og skygger
    r.setPixelRatio(Math.min(lite ? 1.5 : 2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap; // med radius: myke skygger som i overskyet vær
    r.shadowMap.autoUpdate = false; // skyggene regnes bare på nytt når stagen endres (sync)
    this.renderer = r;
    this.host.append(r.domElement);
    r.domElement.tabIndex = 0;
    r.domElement.className = 'view3d-canvas';
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'labels3d';
    this.host.append(this.labels.domElement);
    this.#hudInit();

    const scene = new THREE.Scene();
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.03, 3000);
    this.camera.position.set(15, 25, 50);
    this.camera.lookAt(15, 0, 15);

    // Himmelen gir det meste av lyset (Scenery); sola bak skydekket gir retning og myke skygger.
    const sun = new THREE.DirectionalLight('#fff6e8', 1.75);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(Math.min(lite ? 2048 : 4096, r.capabilities.maxTextureSize));
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = lite ? 2 : 3.5;
    this.sun = sun;
    scene.add(sun, sun.target);

    this.scenery = new Scenery(scene, r, { lite });
    this.scenery.setOn(sceneryPref());
    this.#night(nightPref());
    this.scenery.onChange = () => this.redraw();
    this.ground = this.scenery.ground;
    photoEvents.addEventListener('load', () => this.redraw(true));
    this.contact = new THREE.Group(); // mørkning der ting står på bakken
    scene.add(this.contact);
    this.gridGroup = new THREE.Group();
    scene.add(this.gridGroup);
    this.world = new THREE.Group();
    scene.add(this.world);
    this.helpers = new THREE.Group();
    scene.add(this.helpers);
    this.snapMarker = new THREE.Mesh(new THREE.RingGeometry(.07, .11, 24), new THREE.MeshBasicMaterial({ color: '#ea7b0b', side: THREE.DoubleSide, depthTest: false }));
    this.snapMarker.rotation.x = -Math.PI / 2;
    this.snapMarker.renderOrder = 10;
    this.snapMarker.visible = false;
    scene.add(this.snapMarker);
    this.preview = new THREE.Group();
    scene.add(this.preview);

    this.ray = new THREE.Raycaster();
    this.sightRay = new THREE.Raycaster();
    new ResizeObserver(() => this.#resize()).observe(this.host);
    this.#bind();
    const loop = (t) => { requestAnimationFrame(loop); if (!this.active) return; this.#tick(t); };
    requestAnimationFrame(loop);
  }

  #hudInit() {
    const mk = (cls, html) => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; this.host.append(d); return d; };
    this.navHelp = mk('nav-help', '<b>Klikk</b> velg · <b>Venstre dra</b> roter rundt punktet · <b>Midtre dra</b> panorer · <b>Hjul</b> nærmere/lenger unna · <b>Dra valgt objekt</b> flytt');
    this.cross = mk('crosshair', '');
    this.fpStart = mk('fp-start', '<b>Klikk i bildet</b> for å styre med musa<br><span>Esc slipper musa · Esc en gang til: tilbake til oversikt</span>');
    this.zoomTag = mk('fp-zoom', '');
    this.#hud();
  }

  #hud() {
    if (!this.navHelp) return;
    const fp = this.mode === 'shooter';
    this.navHelp.hidden = fp;
    this.cross.hidden = !fp || !this.locked;
    this.fpStart.hidden = !fp || this.locked;
    const z = 55 / this.fp.fov;
    this.zoomTag.hidden = !fp || z < 1.05;
    this.zoomTag.textContent = 'Zoom ×' + z.toFixed(1);
  }

  setActive(on) {
    this.active = on && this.ready;
    if (this.active) { this.#resize(); this.sync(); if (!this.framed) { this.frame(); this.framed = true; } }
    else if (this.locked) document.exitPointerLock?.();
  }

  #resize() {
    if (!this.renderer) return;
    const w = this.host.clientWidth || 600, h = this.host.clientHeight || 400;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.redraw();
  }

  // ---------- Scene fra stage ----------
  sync() {
    const s = this.store.stage;
    const seen = new Set();
    const cones = s.items.filter((o) => o.type === 'cone').map((o) => ({ x: o.x, y: o.y }));
    const terrainKey = JSON.stringify(s.items.filter((o) => CATALOG[o.type]?.supports && o.points).map((o) => [o.points, o.d, o.h, o.trench, o.backH, o.flip, o.bermMode, o.bermShelf, o.bermH, o.bermTop]));
    for (const o of s.items) {
      seen.add(o.id);
      const { x, y, rot, labelDx, labelDy, label, note, locked, showLabel, ...rest } = o;
      const parent = o.parent ? s.items.find((p) => p.id === o.parent) : null;
      const ctx = {};
      // I trekassen: staken går helt ned (i holderen bak kassen, til grøftebunnen).
      if (!o.points && figureBoard(o) && supportOf(s, o)) { ctx.onTrack = true; ctx.drop = Math.round(Math.max(0, elevation(s, o) - 0.04) * 1000) / 1000; }
      if (CATALOG[o.type]?.fence) { ctx.terrainKey = terrainKey; ctx.terrain = (p) => terrainAt(s, p); }
      if (o.type === 'tape') {
        ctx.cones = cones;
        // Terrenget (kasse, bakvegg, voll) bestemmer høyden på stolper og bånd. Nøkkelen bygger båndet på nytt når terrenget endres.
        ctx.terrainKey = terrainKey;
        ctx.terrain = (p) => terrainAt(s, p); // funksjon – tas ikke med i JSON-nøkkelen
      }
      const shapeKey = JSON.stringify(o.points ? o : rest) + (parent ? JSON.stringify([parent.type, parent.w, parent.d]) : '') + JSON.stringify(ctx);
      let c = this.cache.get(o.id);
      if (!c || c.shapeKey !== shapeKey) {
        if (c) this.#dispose(c.obj);
        const obj = mergeModel(o.points ? buildLine(o, ctx) : buildObject(o, ctx)); // færre tegnekall
        obj.traverse((m) => { m.userData.id = o.id; });
        this.world.add(obj);
        c = { shapeKey, obj, label: c?.label || null, ghostKey: 0 };
        this.cache.set(o.id, c);
      }
      if (!o.points) {
        const p = pose(s, o);
        c.obj.position.set(p.x, elevation(s, o), p.y);
        c.obj.rotation.set(0, -(p.rot || 0) * DEG, 0);
        c.obj.scale.set(p.mirror ? -1 : 1, 1, 1);
      }
      this.#label(c, o);
      this.#ghost(c, o);
    }
    for (const [id, c] of this.cache) if (!seen.has(id)) { this.#dispose(c.obj); if (c.label) c.label.removeFromParent(); this.cache.delete(id); }
    this.#site();
    if (!this.g) this.#surroundings(s); // ikke midt i en dra-bevegelse
    this.#contacts(s);
    this.#ropes(s);
    this.#highlight();
    this.#drawPreview();
    this.redraw(true);
  }

  /** Tegn bildet på nytt (ellers tegnes det sjeldnere når ingenting skjer). shadows: regn skyggene på nytt. */
  redraw(shadows = false) {
    this.drawUntil = performance.now() + 400;
    if (shadows && this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  /** Skog, åser og himmel av/på. */
  setScenery(on) {
    localStorage.setItem(SCENERY_KEY, on ? '1' : '0');
    if (!this.ready) return;
    this.scenery.setOn(on);
    if (this.active) this.sync();
  }

  /** Kveldsmodus i 3D: mørkt, svakt månelys og lyskastere langs banen. */
  setNight(on) {
    localStorage.setItem(NIGHT_KEY, on ? '1' : '0');
    if (!this.ready) return;
    this.#night(on);
    if (this.active) this.sync();
  }

  #night(on) {
    this.scenery.setNight(on);
    this.sun.intensity = on ? .16 : 1.75;
    this.sun.color.set(on ? '#9db3d9' : '#fff6e8');
    this.redraw(true);
  }

  /** Fototeksturene er lastet (brukes før utskrift). */
  texturesReady() { return photosReady(); }

  #surroundings(s) {
    const pts = [{ x: 0, y: 0 }, { x: s.site.width, y: s.site.depth }];
    for (const o of s.items) pts.push(...extentPoints(s, o));
    this.scenery.update(s, bounds(pts));
  }

  /** Myk mørkning under alt som står på bakken og langs trekassen – det som får ting til å «stå» i grusen. */
  #contacts(s) {
    if (!this.contactMat) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d'), im = x.createImageData(64, 64);
      for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) {
        const u = Math.abs(i - 31.5) / 32, v = Math.abs(j - 31.5) / 32, d = Math.min(1, (u ** 3 + v ** 3) ** (1 / 3)), k = 1 - d;
        im.data[4 * (j * 64 + i) + 3] = 255 * k * k * (3 - 2 * k);
      }
      x.putImageData(im, 0, 0);
      const map = new THREE.CanvasTexture(c);
      this.contactMat = new THREE.MeshBasicMaterial({ map, color: '#000000', transparent: true, opacity: .55, depthWrite: false });
      this.contactGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    }
    for (const m of this.contact.children) if (m.isInstancedMesh) m.dispose(); else m.geometry.dispose();
    this.contact.clear();
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), list = [];
    for (const o of s.items) {
      if (o.points) {
        // Langs foten av trekassen og tegnede vegger: smale striper på hver side.
        const t = o.type === 'holderTrack', wall = o.type === 'wallLine';
        if ((!t && !wall) || o.points.length < 2) continue;
        const d = dims(o).d / 2, pts = o.closed ? [...o.points, o.points[0]] : o.points;
        for (const side of t ? [frontSign(o)] : [1, -1]) {
          const A = offsetPolyline(pts, side * (d - .25)), B = offsetPolyline(pts, side * (d + .5)), pos = [], uv = [], idx = [];
          A.forEach((p, i) => { pos.push(p.x, .007, p.y, B[i].x, .007, B[i].y); uv.push(.5, .5, .5, 1); if (i) { const j = 2 * i; idx.push(j - 2, j - 1, j, j, j - 1, j + 1, j - 2, j, j - 1, j, j + 1, j - 1); } });
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
          this.contact.add(new THREE.Mesh(g, this.contactMat));
        }
        continue;
      }
      const { w, d, h } = dims(o);
      if (o.parent || h < .08 || ['text', 'start', 'ao'].includes(o.type) || elevation(s, o) > .03) continue;
      const p = pose(s, o), m = Math.min(.35, .1 + h * .2);
      list.push(M.compose(new THREE.Vector3(p.x, .006, p.y), Q.setFromAxisAngle(UP, -(p.rot || 0) * DEG), new THREE.Vector3(w + m, 1, Math.max(d, feetDepth(o)) + m)).clone());
    }
    if (!list.length) return;
    const im = new THREE.InstancedMesh(this.contactGeo, this.contactMat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.frustumCulled = false;
    this.contact.add(im);
  }

  /** Snorer fra utløser til bevegelige mål: ligger slakk på terrenget (kasse, bakvegg, voll) mellom festene. */
  #ropes(s) {
    if (!this.ropes) { this.ropes = new THREE.Group(); this.scene.add(this.ropes); }
    for (const m of this.ropes.children) m.geometry.dispose();
    this.ropes.clear();
    const m = this.ropeMat || (this.ropeMat = new THREE.MeshStandardMaterial({ color: '#efece2', roughness: .9 }));
    for (const r of linkRopes(s)) {
      const curve = new THREE.CatmullRomCurve3(r.path.map((p) => new THREE.Vector3(p.x, p.z, p.y)), false, 'centripetal');
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.min(400, r.path.length * 2), .005, 5, false), m);
      tube.castShadow = true;
      this.ropes.add(tube);
    }
  }

  #label(c, o) {
    // Samme regler som i 2D (Visning → Navn i skissen, per type og per objekt). Tekstskilt har alltid teksten sin.
    const want = this.labelsOn && o.label && !o.points && (o.type === 'text' || labelShown(this.store.stage, o, this.store.selection.has(o.id)));
    if (!want) { if (c.label) { c.label.removeFromParent(); c.label = null; } return; }
    if (!c.label) {
      const div = document.createElement('div');
      div.className = 'lbl3d';
      div.append(document.createElement('span'), document.createElement('i'));
      c.label = new CSS2DObject(div);
      c.label.userData = { lift: -1, w: 0 };
      this.scene.add(c.label);
    }
    const txt = c.label.element.firstChild;
    if (txt.textContent !== o.label) { txt.textContent = o.label; c.label.userData.w = 0; }
    c.label.element.classList.toggle('sel', this.store.selection.has(o.id));
    const s = this.store.stage, p = pose(s, o);
    c.label.position.set(p.x, elevation(s, o) + dims(o).h + .05, p.y);
  }

  /**
   * Navneskiltene skal ikke dekke hverandre: det nærmeste (lengst ned på skjermen) står nærmest objektet,
   * de andre løftes trinnvis til de står fritt. Streken ned viser hvilket objekt skiltet hører til.
   */
  #declutter() {
    const { width: W, height: H } = this.labels.getSize(), v = this.tmpV ||= new THREE.Vector3(), list = [];
    for (const c of this.cache.values()) {
      const l = c.label;
      if (!l || !l.visible || l.element.style.display === 'none') continue;
      v.copy(l.position).project(this.camera);
      if (v.z > 1) continue;
      if (!l.userData.w) l.userData.w = l.element.firstChild.offsetWidth || 40;
      list.push({ l, x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H });
    }
    list.sort((a, b) => b.y - a.y);
    const placed = [], LH = 17, BASE = 12;
    for (const q of list) {
      const hw = q.l.userData.w / 2 + 2;
      let lift = BASE;
      const free = (y1) => !placed.some((r) => q.x - hw < r[2] && q.x + hw > r[0] && y1 - LH < r[3] && y1 > r[1]);
      for (let i = 0; i < 8 && !free(q.y - lift); i++) lift += LH;
      placed.push([q.x - hw, q.y - lift - LH, q.x + hw, q.y - lift]);
      if (q.l.userData.lift !== lift) {
        q.l.userData.lift = lift;
        q.l.element.firstChild.style.bottom = lift + 'px';
        q.l.element.lastChild.style.height = lift + 'px';
      }
    }
  }

  /** Gjennomsiktige vegger av/på, og hvor gjennomsiktige (prosent). */
  setGhost(on, pct = this.ghost.pct) {
    this.ghost = { on: !!on, pct: Math.max(10, Math.min(95, Math.round(+pct || 60))) };
    if (this.active) this.sync();
  }

  #ghost(c, o) {
    const pct = this.ghost.on && seeThrough(o.type) ? this.ghost.pct : 0;
    if (c.ghostKey === pct) return;
    c.ghostKey = pct;
    const swap = (x) => {
      if (!pct || !x) return x;
      let g = this.ghostMats.get(x);
      if (!g) { g = x.clone(); g.transparent = true; g.depthWrite = false; this.ghostMats.set(x, g); }
      g.opacity = (x.opacity ?? 1) * (1 - pct / 100);
      return g;
    };
    c.obj.traverse((m) => {
      if (!m.isMesh) return;
      if (!m.userData.baseMat) m.userData.baseMat = m.material;
      const base = m.userData.baseMat;
      m.material = Array.isArray(base) ? base.map(swap) : swap(base);
    });
  }

  #dispose(obj) {
    obj.removeFromParent();
    obj.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
  }

  #site() {
    const s = this.store.stage;
    const key = JSON.stringify(s.site);
    if (key === this.siteKey) return;
    this.siteKey = key;
    const { width: W, depth: D, gridStep } = s.site;
    this.gridGroup.clear();
    if (s.site.showGrid) {
      const pts = [];
      const step = Math.max(gridStep, 1);
      for (let x = 0; x <= W + 1e-6; x += step) pts.push(x, .003, 0, x, .003, D);
      for (let y = 0; y <= D + 1e-6; y += step) pts.push(0, .003, y, W, .003, y);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      this.gridGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#3d3f3c', transparent: true, opacity: .2 })));
    }
    const R = Math.max(W, D) + 20;
    this.sun.position.set(W / 2 - R * .6, R * 1.4, D / 2 + R * .9);
    this.sun.target.position.set(W / 2, 0, D / 2);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 1; sc.far = R * 5;
    sc.updateProjectionMatrix();
  }

  #highlight() {
    this.redraw();
    this.helpers.clear();
    for (const id of this.store.selection) {
      const c = this.cache.get(id);
      if (!c) continue;
      const b = new THREE.Box3().setFromObject(c.obj, true); // nøyaktig: modellene er slått sammen, boksen rundt delene ville blitt for stor når de er rotert
      if (!b.isEmpty()) this.helpers.add(new THREE.Box3Helper(b.expandByScalar(.03), '#0b7bd6'));
      const o = this.store.item(id);
      // Roteringshåndtak: ring på bakken rundt objektet med et grep bak, som i 2D.
      if (o && !o.points && !o.parent && this.store.selection.size === 1 && !o.locked && this.mode !== 'shooter') {
        const ps = pose(this.store.stage, o), { w, d } = dims(o), R = Math.max(w, d) / 2 + .35, y = elevation(this.store.stage, o) + .03;
        const m = new THREE.MeshBasicMaterial({ color: '#217398', depthTest: false, transparent: true, opacity: .75 });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(R, .025, 6, 72).rotateX(Math.PI / 2), m);
        ring.position.set(ps.x, y, ps.y); ring.renderOrder = 9; ring.userData.rot = o.id;
        const hp = toWorld({ ...ps, mirror: false }, { x: 0, y: -R }), hx = hp.x, hz = hp.y; // lokal (0, −R) = bak, som i 2D
        const knob = new THREE.Mesh(new THREE.SphereGeometry(.13, 16, 10), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false }));
        knob.position.set(hx, y + .05, hz); knob.renderOrder = 10; knob.userData.rot = o.id;
        const rim = new THREE.Mesh(new THREE.TorusGeometry(.13, .03, 8, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#217398', depthTest: false }));
        rim.position.copy(knob.position); rim.renderOrder = 11; rim.userData.rot = o.id;
        this.helpers.add(ring, knob, rim);
      }
      if (o?.points && this.store.selection.size === 1 && !o.locked) {
        o.points.forEach((p, i) => {
          const m = new THREE.Mesh(new THREE.SphereGeometry(.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#0b7bd6', depthTest: false }));
          m.position.set(p.x, .05, p.y);
          m.renderOrder = 9;
          m.userData.vertex = i;
          m.userData.owner = o.id;
          this.helpers.add(m);
        });
      }
    }
    for (const [id, c] of this.cache) c.label?.element.classList.toggle('sel', this.store.selection.has(id));
  }

  #drawPreview() {
    this.redraw();
    this.preview.clear();
    const t = this.editor.tool;
    const pts = t.kind === 'draw' ? [...t.points, ...(this.hoverPt ? [this.hoverPt] : [])] : t.kind === 'measure' && t.a ? [t.a, t.b || this.hoverPt].filter(Boolean) : [];
    if (pts.length >= 1) {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x, .03, p.y)));
      const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: t.kind === 'measure' ? '#1451a7' : '#0084bc', depthTest: false }));
      line.renderOrder = 8;
      this.preview.add(line);
      for (const p of pts) { const m = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 6), new THREE.MeshBasicMaterial({ color: '#0084bc', depthTest: false })); m.position.set(p.x, .03, p.y); m.renderOrder = 9; this.preview.add(m); }
    }
  }

  // ---------- Kamera ----------
  #look(at, from) {
    this.camera.up.copy(UP);
    this.camera.position.copy(from);
    this.camera.lookAt(at);
    this.camera.updateMatrixWorld();
  }

  frame() {
    this.setMode('orbit');
    const f = this.#fit(this.camera.aspect || 1.5);
    this.#look(f.t, f.p);
  }

  /**
   * Oversikt skrått bakfra (fra skytterens side), så nær at det som er tegnet fyller bildet.
   * Vollene og vollen bak trekassen regnes ikke med; de får stikke ut av bildet.
   */
  #fit(aspect, fov = 55) {
    const s = this.store.stage, pts = [];
    for (const o of s.items) {
      if (o.type === 'berm') continue;
      if (o.type === 'holderTrack' && o.points?.length) { const r = (dims(o).d || 0.5) / 2 + 0.6; for (const q of o.points) pts.push({ x: q.x - r, y: q.y - r }, { x: q.x + r, y: q.y + r }); continue; }
      pts.push(...extentPoints(s, o));
    }
    if (pts.length < 2) pts.push({ x: 0, y: 0 }, { x: s.site.width, y: s.site.depth });
    const b = bounds(pts), cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    const corners = [];
    for (const x of [b.minX, b.maxX]) for (const y of [b.minY, b.maxY]) for (const z of [0, 1.8]) corners.push(new THREE.Vector3(x, z, y));
    const t = new THREE.Vector3(cx, 0, cy), pitch = 34 * DEG, dir = new THREE.Vector3(0, Math.sin(pitch), Math.cos(pitch));
    const cam = this.fitCam ||= new THREE.PerspectiveCamera();
    cam.fov = fov; cam.aspect = aspect; cam.near = 0.1; cam.far = 5000; cam.updateProjectionMatrix();
    const fits = (d) => {
      cam.position.copy(t).addScaledVector(dir, d); cam.up.copy(UP); cam.lookAt(t); cam.updateMatrixWorld();
      return corners.every((c) => { const q = c.clone().project(cam); return q.z < 1 && Math.abs(q.x) <= 0.9 && Math.abs(q.y) <= 0.86; });
    };
    let lo = 2, hi = 3000;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
    return { t, p: t.clone().addScaledVector(dir, hi) };
  }

  topView() {
    const s = this.store.stage;
    this.setMode('orbit');
    const cx = s.site.width / 2, cy = s.site.depth / 2, R = Math.max(s.site.width, s.site.depth);
    // Litt skrått (1 mm) så «opp» på skjermen blir mot vollen, som i 2D.
    this.#look(new THREE.Vector3(cx, 0, cy), new THREE.Vector3(cx, R * 1.25, cy + R * .0015));
  }

  /** Skytterens øye: fra startposisjon (eller AO-sentrum), stående 1,7 m, med låst musepeker. */
  shooterView(height = EYE.stand) {
    const s = this.store.stage;
    const st = s.items.find((o) => o.type === 'start');
    const ao = s.items.find((o) => o.type === 'ao');
    const p = st ? pose(s, st) : ao ? center(s, ao) : { x: s.site.width / 2, y: s.site.depth };
    const a = st ? (st.rot || 0) * DEG : Math.PI;
    // Fronten (lokal +y) i banekoordinater er (-sin a, cos a); yaw måles fra +x mot +z (bane-y).
    Object.assign(this.fp, { x: p.x, y: p.y, eye: height, prone: false, vy: 0, jump: 0, lean: 0, head: { x: 0, y: 0 }, yaw: Math.atan2(Math.cos(a), -Math.sin(a)), pitch: -0.04, fov: 55 });
    this.fp.keys.clear();
    this.camera.fov = 55; this.camera.updateProjectionMatrix();
    this.setMode('shooter');
    this.renderer.domElement.focus({ preventScroll: true });
    this.#lock();
  }

  /** Zoomknappene: i oversikt nærmere/lenger unna punktet midt i bildet, i skytterens øye kikkertzoom. */
  zoom(f) {
    if (this.mode === 'shooter') {
      this.fp.fov = Math.max(8, Math.min(70, this.fp.fov / f));
      this.camera.fov = this.fp.fov; this.camera.updateProjectionMatrix();
      this.#hud();
      return;
    }
    const r = this.renderer.domElement.getBoundingClientRect();
    this.#dolly(1 / f, this.#pointAt(r.left + r.width / 2, r.top + r.height / 2));
  }

  setMode(m) {
    if (m !== 'shooter' && this.mode === 'shooter') {
      if (this.locked) document.exitPointerLock?.();
      this.camera.fov = 55; this.camera.updateProjectionMatrix();
      this.fp.keys.clear();
    }
    this.mode = m;
    this.g = null;
    this.#hud();
    this.editor.onView3dMode?.(m);
  }

  #lock() {
    const el = this.renderer.domElement;
    if (!el.requestPointerLock || this.locked) return;
    try { const p = el.requestPointerLock(); if (p?.catch) p.catch(() => {}); } catch { /* ikke tillatt – dra for å se rundt */ }
  }

  // ---------- Hjelpere ----------
  /** Banepunkt → piksler i lerretet (for snapping). null hvis bak kamera. */
  project = (p) => {
    const v = new THREE.Vector3(p.x, p.z || 0, p.y).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const r = this.renderer.domElement;
    return { x: (v.x + 1) / 2 * r.clientWidth, y: (1 - v.y) / 2 * r.clientHeight };
  };

  #ndc(cx, cy) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  }
  #cursor(e) { const r = this.renderer.domElement.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  /** Treffpunkt på bakken (y = høyde) i banekoordinater. */
  groundPoint(e, height = 0) {
    this.ray.setFromCamera(this.#ndc(e.clientX, e.clientY), this.camera);
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(new THREE.Plane(UP, -height), hit)) return null;
    return { x: hit.x, y: hit.z };
  }

  /** Punktet under markøren (objekter eller bakken). Brukes som dreiepunkt, panoreringsgrep og zoommål. */
  #pointAt(cx, cy) {
    this.ray.setFromCamera(this.#ndc(cx, cy), this.camera);
    const hit = this.ray.intersectObjects([this.world, this.ground], true).find((h) => h.object.visible);
    if (hit) return hit.point.clone();
    const p = new THREE.Vector3();
    if (this.ray.ray.intersectPlane(new THREE.Plane(UP, 0), p) && p.distanceTo(this.camera.position) < 2500) return p;
    return this.ray.ray.at(40, new THREE.Vector3());
  }

  #pickId(e) {
    this.ray.setFromCamera(this.#ndc(e.clientX, e.clientY), this.camera);
    const hits = this.ray.intersectObjects([this.helpers, this.world], true);
    for (const h of hits) {
      if (h.object.userData.vertex !== undefined) return { vertex: h.object.userData.vertex, owner: h.object.userData.owner };
      if (h.object.userData.rot) return { rot: h.object.userData.rot };
      const id = h.object.userData.id;
      if (id) return { id, facility: this.store.item(id)?.layer === 'facility' };
    }
    return null;
  }

  #snap(e, raw, opt = {}) {
    if (!raw || e.altKey || !this.editor.snapOn) return { p: raw, kind: null };
    const sn = this.editor.snapper.build(this.store.stage, opt.ignore || new Set());
    if (opt.extraNodes) sn.nodes.push(...opt.extraNodes);
    return sn.point(raw, { project: this.project, cursor: this.#cursor(e), from: opt.from, shift: e.shiftKey && !!opt.from });
  }

  /** Roter kameraet rundt et punkt: dx om loddlinjen, dy om kameraets høyreakse. Horisonten holdes vannrett. */
  #orbit(dx, dy, pivot) {
    const cam = this.camera, k = 0.0055;
    const turn = (q) => ({ pos: cam.position.clone().sub(pivot).applyQuaternion(q).add(pivot), quat: cam.quaternion.clone().premultiply(q) });
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const r1 = turn(new THREE.Quaternion().setFromAxisAngle(right, -dy * k));
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(r1.quat), up = new THREE.Vector3(0, 1, 0).applyQuaternion(r1.quat);
    if (up.y > 0.02 && fwd.y < 0.4 && r1.pos.y > 0.12) { cam.position.copy(r1.pos); cam.quaternion.copy(r1.quat); }
    const r2 = turn(new THREE.Quaternion().setFromAxisAngle(UP, -dx * k));
    cam.position.copy(r2.pos); cam.quaternion.copy(r2.quat);
    this.#level();
  }

  #level() {
    const cam = this.camera;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    if (Math.abs(fwd.y) < 0.995) cam.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), fwd, UP));
    cam.updateMatrixWorld();
  }

  /** Flytt kameraet mot (factor < 1) eller bort fra (factor > 1) et punkt. */
  #dolly(factor, target) {
    const cam = this.camera.position;
    const off = cam.clone().sub(target);
    const d0 = off.length() || 1;
    const d1 = Math.min(900, Math.max(0.25, d0 * factor));
    cam.copy(target).add(off.multiplyScalar(d1 / d0));
    this.#clampCam();
  }

  #clampCam() {
    const p = this.camera.position;
    p.y = Math.max(0.12, Math.min(1500, p.y));
    p.x = Math.max(-3000, Math.min(3000, p.x)); p.z = Math.max(-3000, Math.min(3000, p.z));
    this.camera.updateMatrixWorld();
  }

  /** Panorering med «grep»: punktet under musa ved start følger musa. */
  #panStart(cx, cy) {
    const pivot = this.#pointAt(cx, cy);
    const fwd = new THREE.Vector3(); this.camera.getWorldDirection(fwd);
    const n = Math.abs(fwd.y) > 0.3 ? UP.clone() : fwd.clone().negate();
    return { pivot, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, pivot), cam0: this.camera.position.clone() };
  }
  #panMove(p, cx, cy) {
    this.camera.position.copy(p.cam0);
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(this.#ndc(cx, cy), this.camera);
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(p.plane, hit)) return;
    const delta = p.pivot.clone().sub(hit);
    if (delta.length() > 1500) return;
    this.camera.position.copy(p.cam0).add(delta);
    this.#clampCam();
  }

  // ---------- Hendelser ----------
  #bind() {
    const el = this.renderer.domElement;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); }); // ingen autorulling
    el.addEventListener('auxclick', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this.#down(e));
    el.addEventListener('pointermove', (e) => this.#move(e));
    el.addEventListener('pointerup', (e) => this.#up(e));
    el.addEventListener('pointercancel', (e) => this.#up(e, true));
    el.addEventListener('wheel', (e) => this.#wheel(e), { passive: false });
    el.addEventListener('dblclick', (e) => { if (this.mode === 'orbit' && this.editor.tool.kind === 'draw') { e.preventDefault(); this.editor.finishDrawing(); } });
    // Objekt dratt inn fra paletten (se paletteDrag i ui/panels.js).
    el.addEventListener('paldrop', (e) => {
      const d = e.detail;
      if (!CATALOG[d?.type]) return;
      const r = this.#snap(d, this.groundPoint(d));
      if (r.p) this.editor.placeAt(d.type, r.p);
    });
    el.addEventListener('keydown', (e) => this.#key(e, true));
    el.addEventListener('keyup', (e) => this.#key(e, false));
    el.addEventListener('blur', () => this.fp.keys.clear());
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === el;
      if (was && !this.locked) { this.unlockedAt = performance.now(); this.fp.keys.clear(); this.g = null; }
      this.#hud();
    });
  }

  #capture(e) { try { this.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* ugyldig peker-ID */ } }

  #key(e, down) {
    if (this.mode !== 'shooter' || e.ctrlKey || e.metaKey || e.altKey) return;
    const c = e.code, fp = this.fp;
    const keys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyX', 'KeyQ', 'KeyE', 'KeyV', 'Escape'];
    e.stopPropagation(); // editorens hurtigtaster (R, M, L, Delete …) skal ikke slå inn mens man går rundt
    if (!keys.includes(c)) return;
    e.preventDefault();
    if (!down) { fp.keys.delete(c); return; }
    if (c === 'Escape') {
      // Første Esc slipper musa (nettleseren); en ny Esc går tilbake til oversikten.
      if (this.locked) { document.exitPointerLock?.(); return; }
      if (performance.now() - (this.unlockedAt || 0) > 250) this.frame();
      return;
    }
    if (e.repeat) return;
    if (c === 'Space' && fp.jump === 0 && !fp.prone) { fp.vy = 3.4; fp.jump = 1e-4; }
    if (c === 'KeyX') fp.prone = !fp.prone;
    if (c === 'KeyV') { fp.head = { x: 0, y: 0 }; fp.fov = 55; this.camera.fov = 55; this.camera.updateProjectionMatrix(); this.#hud(); }
    fp.keys.add(c);
  }

  #wheel(e) {
    e.preventDefault();
    if (this.mode === 'shooter') {
      // Kikkert: rullehjulet zoomer (synsvinkel), nyttig for å se mål på avstand.
      this.fp.fov = Math.max(8, Math.min(70, this.fp.fov * Math.exp(e.deltaY * 0.0012)));
      this.camera.fov = this.fp.fov; this.camera.updateProjectionMatrix();
      this.#hud();
      return;
    }
    const k = e.ctrlKey ? 0.01 : 0.0013; // Ctrl + hjul = knipezoom på styreflate
    const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    this.#dolly(Math.exp(e.deltaY * unit * k), this.#pointAt(e.clientX, e.clientY));
  }

  #down(e) {
    const el = this.renderer.domElement;
    el.focus({ preventScroll: true });
    if (e.pointerType === 'touch' && this.mode === 'orbit') return this.#touchDown(e);
    if (this.mode === 'shooter') {
      if (e.button === 1) { e.preventDefault(); this.g = { kind: 'head', x: e.clientX, y: e.clientY }; this.#capture(e); return; }
      if (!this.locked) { this.#lock(); this.g = { kind: 'look', x: e.clientX, y: e.clientY }; this.#capture(e); }
      return;
    }
    if (e.button === 1) { e.preventDefault(); this.g = { kind: 'pan', pan: this.#panStart(e.clientX, e.clientY) }; this.#capture(e); return; }
    if (e.button === 2) { this.g = { kind: 'orbit', pivot: this.#pointAt(e.clientX, e.clientY), x: e.clientX, y: e.clientY }; this.#capture(e); return; }
    if (e.button !== 0) return;
    const t = this.editor.tool;
    this.#capture(e);
    const g = { kind: 'pending', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pivot: this.#pointAt(e.clientX, e.clientY) };
    if (t.kind === 'select') {
      const hit = this.#pickId(e);
      if (hit?.vertex !== undefined) {
        this.store.beginGesture();
        this.g = { kind: 'vertex', id: hit.owner, i: hit.vertex };
        return;
      }
      if (hit?.rot) {
        const it = this.store.item(hit.rot), ps = pose(this.store.stage, it), y = elevation(this.store.stage, it);
        const w = this.groundPoint(e, y);
        if (w) {
          this.store.beginGesture();
          this.g = { kind: 'rot', id: it.id, cx: ps.x, cy: ps.y, h: y, a0: Math.atan2(w.y - ps.y, w.x - ps.x), r0: it.rot || 0 };
          return;
        }
      }
      g.hit = hit;
      // Et valgt, ulåst objekt kan dras direkte. Ellers betyr dra «roter».
      const it = hit?.id ? this.store.item(hit.id) : null;
      if (it && this.store.selection.has(hit.id) && !it.locked && !(e.shiftKey || e.ctrlKey)) g.canMove = true;
    }
    this.g = g;
  }

  #startMove(e, g) {
    const movers = this.store.selected.filter((o) => !o.locked);
    const start = this.groundPoint({ clientX: g.x0, clientY: g.y0 });
    if (!movers.length || !start) return false;
    this.store.beginGesture();
    this.g = { kind: 'move', id: g.hit.id, start, orig: movers.map((o) => JSON.parse(JSON.stringify(o))), primary: JSON.parse(JSON.stringify(this.store.item(g.hit.id))) };
    return true;
  }

  #move(e) {
    if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) return this.#touchMove(e);
    const g = this.g, t = this.editor.tool, s = this.store.stage;
    if (this.mode === 'shooter') {
      if (this.locked) { if (g?.kind === 'head') this.#headBy(e.movementX || 0, e.movementY || 0); else this.#lookBy(e.movementX || 0, e.movementY || 0); return; }
      if (!g) return;
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      g.x = e.clientX; g.y = e.clientY;
      if (g.kind === 'head') this.#headBy(dx, dy); else this.#lookBy(dx, dy);
      return;
    }
    if (!g) { this.#hover(e); return; }
    if (g.kind === 'pending') {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < DRAG_PX) return;
      if (g.canMove && this.#startMove(e, g)) return this.#move(e);
      this.g = { kind: 'orbit', pivot: g.pivot, x: g.x, y: g.y };
      return this.#move(e);
    }
    if (g.kind === 'orbit') { this.#orbit(e.clientX - g.x, e.clientY - g.y, g.pivot); g.x = e.clientX; g.y = e.clientY; return; }
    if (g.kind === 'pan') { this.#panMove(g.pan, e.clientX, e.clientY); return; }
    if (g.kind === 'rot') {
      const w = this.groundPoint(e, g.h);
      if (!w) return;
      let a = g.r0 + (Math.atan2(w.y - g.cy, w.x - g.cx) - g.a0) / DEG;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      else if (this.editor.snapOn && !e.altKey) { const q = Math.round(a / 90) * 90; a = Math.abs(a - q) < 4 ? q : Math.round(a); }
      this.store.preview((st) => { st.items.find((x) => x.id === g.id).rot = normAngle(a); });
      this.editor.statusText(`Rotasjon ${normAngle(a)}° (Shift: trinn på 15°)`);
      return;
    }
    if (g.kind === 'vertex') {
      const o = s.items.find((x) => x.id === g.id);
      const extra = o.points.filter((_, j) => j !== g.i).map((q) => ({ x: q.x, y: q.y, k: 'node', owner: o.id }));
      const prev = o.points[g.i - 1] || (o.closed ? o.points[o.points.length - 1] : null);
      const r = this.#snap(e, this.groundPoint(e), { ignore: new Set([o.id]), extraNodes: extra, from: prev });
      if (!r.p) return;
      this.#marker(r.kind ? r.p : null);
      this.store.preview((st) => { st.items.find((x) => x.id === g.id).points[g.i] = { x: r.p.x, y: r.p.y }; });
      return;
    }
    if (g.kind === 'move') {
      const w = this.groundPoint(e);
      if (!w) return;
      let dx = w.x - g.start.x, dy = w.y - g.start.y;
      const prim = g.primary;
      if (prim.parent) {
        const target = s.items.find((x) => x.id === prim.parent);
        if (target) this.store.preview((st) => { st.items.find((x) => x.id === prim.id).ox = overlayOffset(st, prim, target, w); });
        return;
      }
      let at = null;
      if (this.editor.snapOn && !e.altKey) {
        const sn = this.editor.snapper.build(s, new Set(g.orig.map((o) => o.id)));
        const moved = JSON.parse(JSON.stringify(prim));
        moveItem(moved, dx, dy);
        const r = sn.move(worldAnchors(s, moved), center(s, moved), this.project);
        if (r.kind) { dx += r.dx; dy += r.dy; at = r.at; }
      }
      this.#marker(at);
      this.store.preview((st) => {
        for (const o0 of g.orig) {
          const it = st.items.find((x) => x.id === o0.id);
          if (o0.points) it.points = o0.points.map((q) => ({ x: q.x + dx, y: q.y + dy }));
          else if (!o0.parent) { it.x = o0.x + dx; it.y = o0.y + dy; }
        }
      });
    }
  }

  /** Forhåndsvisning for verktøy og riktig markør over objekter. */
  #hover(e) {
    const t = this.editor.tool;
    if (['draw', 'measure', 'place'].includes(t.kind)) {
      const from = t.kind === 'draw' ? t.points[t.points.length - 1] : t.kind === 'measure' && t.a && !t.b ? t.a : null;
      const r = this.#snap(e, this.groundPoint(e), { from });
      this.hoverPt = r.p;
      this.#marker(r.kind ? r.p : null);
      if (r.p) this.editor.cursorStatus(r.p, r.kind);
      this.#drawPreview();
      this.renderer.domElement.style.cursor = 'crosshair';
      return;
    }
    const now = performance.now();
    if (now - (this.hoverAt || 0) < 60) return;
    this.hoverAt = now;
    const hit = this.#pickId(e);
    const it = hit?.id ? this.store.item(hit.id) : null;
    this.renderer.domElement.style.cursor = hit?.vertex !== undefined || hit?.rot ? 'grab' : it && this.store.selection.has(it.id) && !it.locked ? 'move' : it ? 'pointer' : '';
    const gp = this.groundPoint(e);
    if (gp) this.editor.cursorStatus(gp, null);
  }

  #up(e, cancel = false) {
    if (e.pointerType === 'touch' && this.touches.has(e.pointerId)) return this.#touchUp(e);
    const g = this.g;
    this.g = null;
    this.#marker(null);
    if (!g || this.mode === 'shooter') return;
    if (g.kind === 'pending' && !cancel) return this.#click(e, g);
    if (g.kind === 'vertex' || g.kind === 'move' || g.kind === 'rot') this.store.endGesture(!cancel);
  }

  /** Klikk uten å dra: velg, eller bruk aktivt verktøy (plasser, tegn, mål). */
  #click(e, g) {
    const t = this.editor.tool;
    if (t.kind === 'draw') {
      const last = t.points[t.points.length - 1];
      const r = this.#snap(e, this.groundPoint(e), { from: last });
      if (r.p && (!last || dist(last, r.p) > .01)) t.points.push(r.p);
      this.editor.drawStatus();
      this.#drawPreview();
      return;
    }
    if (t.kind === 'place') { const r = this.#snap(e, this.groundPoint(e)); if (r.p) this.editor.placeAt(t.type, r.p, e.shiftKey); return; }
    if (t.kind === 'measure') {
      const r = this.#snap(e, this.groundPoint(e));
      if (!r.p) return;
      if (!t.a || t.b) { t.a = r.p; t.b = null; } else t.b = r.p;
      this.editor.measureStatus();
      this.#drawPreview();
      return;
    }
    const hit = g.hit;
    if (!hit?.id) { if (!(e.shiftKey || e.ctrlKey)) this.store.clearSelection(); return; }
    if (e.shiftKey || e.ctrlKey || e.metaKey) this.store.select([hit.id], true);
    else this.store.select([hit.id]);
  }

  // ---------- Berøring: én finger roterer (trykk velger), to fingre panorerer og zoomer ----------
  #touchDown(e) {
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.#capture(e);
    if (this.touches.size === 1) {
      const g = { kind: 'pending', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, pivot: this.#pointAt(e.clientX, e.clientY), touch: true };
      if (this.editor.tool.kind === 'select') g.hit = this.#pickId(e);
      this.g = g;
    } else if (this.touches.size === 2) {
      const [a, b] = [...this.touches.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const fwd = new THREE.Vector3(); this.camera.getWorldDirection(fwd);
      const pivot = this.#pointAt(mx, my);
      this.g = { kind: 'pinch', mx, my, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, pivot, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(Math.abs(fwd.y) > .3 ? UP.clone() : fwd.clone().negate(), pivot) };
    }
  }
  #touchMove(e) {
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = this.g;
    if (!g) return;
    if (g.kind === 'pinch' && this.touches.size >= 2) {
      const [a, b] = [...this.touches.values()];
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const hitAt = (x, y) => { this.ray.setFromCamera(this.#ndc(x, y), this.camera); const p = new THREE.Vector3(); return this.ray.ray.intersectPlane(g.plane, p) ? p : null; };
      const p0 = hitAt(g.mx, g.my), p1 = hitAt(mx, my);
      if (p0 && p1) { this.camera.position.add(p0.sub(p1)); this.#clampCam(); }
      this.#dolly(g.d / d, g.pivot);
      Object.assign(g, { mx, my, d });
      return;
    }
    if (g.kind === 'pending' && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) >= DRAG_PX * 2) this.g = { kind: 'orbit', pivot: g.pivot, x: g.x, y: g.y, touch: true };
    if (this.g.kind === 'orbit') { this.#orbit(e.clientX - this.g.x, e.clientY - this.g.y, this.g.pivot); this.g.x = e.clientX; this.g.y = e.clientY; }
  }
  #touchUp(e) {
    this.touches.delete(e.pointerId);
    const g = this.g;
    if (g?.kind === 'pending' && this.touches.size === 0) { this.g = null; return this.#click(e, g); }
    if (this.touches.size === 0) this.g = null;
    else if (g?.kind === 'pinch') this.g = null; // én finger igjen: vent på ny berøring
  }

  // ---------- Skytterens øye ----------
  #lookBy(dx, dy) {
    const k = 0.0022 * this.fp.fov / 55;
    this.fp.yaw += dx * k;
    this.fp.pitch = Math.max(-1.52, Math.min(1.52, this.fp.pitch - dy * k));
  }
  #headBy(dx, dy) {
    const h = this.fp.head;
    h.x = Math.max(-0.5, Math.min(0.5, h.x + dx * 0.0016));
    h.y = Math.max(-0.6, Math.min(0.35, h.y - dy * 0.0016));
  }

  #marker(p) {
    if (!this.snapMarker) return;
    this.redraw();
    this.snapMarker.visible = !!p;
    if (p) this.snapMarker.position.set(p.x, .02, p.y);
  }

  #tick(t) {
    const dt = Math.min(.05, (t - (this.last || t)) / 1000);
    this.last = t;
    if (this.mode === 'shooter') {
      const fp = this.fp, k = fp.keys;
      const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      const crouch = k.has('KeyC') && !fp.prone;
      const walk = k.has('ShiftLeft') || k.has('ShiftRight');
      const speed = fp.prone ? 0.6 : crouch ? 1.3 : walk ? 1.6 : 4.2;
      const n = Math.hypot(f, r) || 1, cy = Math.cos(fp.yaw), sy = Math.sin(fp.yaw);
      fp.x = Math.max(-1000, Math.min(1000, fp.x + (cy * f - sy * r) / n * speed * dt));
      fp.y = Math.max(-1000, Math.min(1000, fp.y + (sy * f + cy * r) / n * speed * dt));
      if (fp.jump > 0) { fp.vy -= 9.81 * dt; fp.jump += fp.vy * dt; if (fp.jump <= 0) { fp.jump = 0; fp.vy = 0; } }
      const target = fp.prone ? EYE.prone : crouch ? EYE.crouch : EYE.stand;
      fp.eye += (target - fp.eye) * Math.min(1, dt * 12);
      const lean = (k.has('KeyE') ? 1 : 0) - (k.has('KeyQ') ? 1 : 0);
      fp.lean += (lean - fp.lean) * Math.min(1, dt * 10);
      const side = fp.head.x + fp.lean * 0.3;
      const eye = new THREE.Vector3(fp.x - sy * side, this.scenery.heightAt(fp.x, fp.y) + Math.max(0.15, fp.eye + fp.jump + fp.head.y), fp.y + cy * side);
      const dir = new THREE.Vector3(cy * Math.cos(fp.pitch), Math.sin(fp.pitch), sy * Math.cos(fp.pitch));
      this.camera.up.copy(UP);
      this.camera.position.copy(eye);
      this.camera.lookAt(eye.clone().add(dir));
      if (Math.abs(fp.lean) > 0.01) this.camera.rotateZ(-fp.lean * 0.12);
    }
    if (this.mode === 'shooter' ? t - (this.sightT || 0) > 120 : this.sightT) this.updateSight(t);
    // Står alt stille, tegnes bildet bare noen ganger i sekundet (sparer batteri og vifte).
    const cam = this.camera, v = this.seen ||= { p: new THREE.Vector3(1e9, 0, 0), q: new THREE.Quaternion(), fov: 0 };
    if (!v.p.equals(cam.position) || !v.q.equals(cam.quaternion) || v.fov !== cam.fov || this.g) { v.p.copy(cam.position); v.q.copy(cam.quaternion); v.fov = cam.fov; this.redraw(); }
    if (t > (this.drawUntil || 0) && t - (this.drawnAt || 0) < 250) { this.slow = null; return; }
    this.#pace(t - (this.drawnAt || t));
    this.drawnAt = t;
    this.#render();
    this.labels.render(this.scene, this.camera);
    this.#declutter();
  }

  /** Treg maskin: går tegningen under ca. 22 bilder i sekundet over tid, senkes oppløsningen og detaljene trinnvis. */
  #pace(ms) {
    if (ms > 600 || ms <= 0) { this.slow = null; return; }
    const s = this.slow ||= { n: 0, sum: 0 };
    s.n++; s.sum += ms;
    if (s.n < 30) return;
    const avg = s.sum / s.n; this.slow = null;
    if (avg < 45 || (this.paceStep || 0) >= 3) return;
    this.paceStep = (this.paceStep || 0) + 1;
    const r = this.renderer;
    if (this.paceStep === 2) this.scenery.lighten();
    else { r.setPixelRatio(Math.min(r.getPixelRatio(), this.paceStep === 1 ? 1 : .75)); this.#resize(); }
  }

  #render() {
    this.scenery.tick(this.camera, this.mode !== 'shooter');
    this.renderer.render(this.scene, this.camera);
  }

  /** Skytterens øye: merker som skjules av vegger, voll o.l. vises ikke. I oversikt vises alle merker. */
  updateSight(t = 1) {
    const on = this.mode === 'shooter';
    this.sightT = on ? t : 0;
    const eye = this.camera.position, dir = new THREE.Vector3(), ray = this.sightRay;
    for (const [id, c] of this.cache) {
      if (!c.label) continue;
      if (!on) { c.label.visible = true; continue; }
      dir.subVectors(c.label.position, eye);
      const dist = dir.length();
      if (dist < 0.1) { c.label.visible = true; continue; }
      ray.set(eye, dir.divideScalar(dist));
      ray.far = dist - 0.05;
      c.label.visible = !ray.intersectObject(this.world, true).some((h) => h.object.userData.id !== id && blocksSight(h.object));
    }
  }

  /**
   * Kamera til utskrift, uavhengig av 3D-vinduet: { t: [x, y, z] (punktet det ses mot), yaw, pitch, dist, fov }.
   * preset: 'view' (som i 3D-vinduet nå), 'overview' (skrått bakfra), 'top' (rett ovenfra), 'shooter' (fra startposisjonen).
   */
  printCam(preset = 'view') {
    const s = this.store.stage;
    const pts = [{ x: 0, y: 0 }, { x: s.site.width, y: s.site.depth }];
    for (const o of s.items) pts.push(...extentPoints(s, o));
    const b = bounds(pts), cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, R = Math.max(b.maxX - b.minX, b.maxY - b.minY);
    const from = (t, p, fov = 55) => {
      const off = p.clone().sub(t), d = off.length() || 1;
      return { t: [t.x, t.y, t.z], yaw: Math.atan2(off.x, off.z), pitch: Math.asin(Math.max(-1, Math.min(1, off.y / d))), dist: d, fov };
    };
    if (preset === 'overview') { const f = this.#fit(1.6); return from(f.t, f.p); }
    if (preset === 'top') return { t: [cx, 0, cy], yaw: 0, pitch: 89.5 * DEG, dist: R * 1.25, fov: 55 };
    if (preset === 'shooter') {
      const st = s.items.find((o) => o.type === 'start'), ao = s.items.find((o) => o.type === 'ao');
      const p = st ? pose(s, st) : ao ? center(s, ao) : { x: s.site.width / 2, y: s.site.depth };
      const a = st ? (st.rot || 0) * DEG : Math.PI, fx = -Math.sin(a), fz = Math.cos(a);
      return from(new THREE.Vector3(p.x + fx * 15, 1.2, p.y + fz * 15), new THREE.Vector3(p.x, EYE.stand, p.y));
    }
    const fwd = new THREE.Vector3(); this.camera.getWorldDirection(fwd);
    const r = this.renderer.domElement.getBoundingClientRect();
    let t = r.width > 0 ? this.#pointAt(r.left + r.width / 2, r.top + r.height / 2) : null;
    if (!t || t.distanceTo(this.camera.position) > 2000 || t.distanceTo(this.camera.position) < 0.5) t = this.camera.position.clone().add(fwd.multiplyScalar(20));
    return from(t, this.camera.position, this.camera.fov || 55);
  }

  /** PNG av scenen. cam (fra printCam): eget utskriftskamera – 3D-vinduets kamera røres ikke. */
  snapshot(width = 1200, height = 800, cam = null) {
    if (!this.ready) return null;
    const was = this.active;
    this.active = true;
    this.sync();
    const c0 = cam && { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), up: this.camera.up.clone(), fov: this.camera.fov };
    if (cam) {
      const t = new THREE.Vector3(...cam.t), cp = Math.cos(cam.pitch);
      this.camera.up.copy(UP);
      this.camera.position.set(t.x + cam.dist * cp * Math.sin(cam.yaw), t.y + cam.dist * Math.sin(cam.pitch), t.z + cam.dist * cp * Math.cos(cam.yaw));
      this.camera.lookAt(t);
      this.camera.fov = cam.fov || 55;
    }
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.scenery.tick(this.camera, cam ? cam.pitch > .12 : this.mode !== 'shooter');
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    if (c0) { this.camera.position.copy(c0.p); this.camera.quaternion.copy(c0.q); this.camera.up.copy(c0.up); this.camera.fov = c0.fov; this.camera.updateMatrixWorld(); }
    this.active = was;
    this.#resize();
    return url;
  }
}
