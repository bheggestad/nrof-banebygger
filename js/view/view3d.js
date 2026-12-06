// 3D-visning. Banekoordinater (x, y, z-opp) ↔ Three.js (x, y-opp, z): three = (x, z, y).
// Rotasjon i planet (grader med klokka) ↔ rotation.y = -rot. Samme pose()/elevation() som 2D.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CATALOG, dims } from '../core/catalog.js';
import { pose, elevation, worldAnchors, center, moveItem, overlayOffset } from '../core/stage.js';
import { buildObject, buildLine } from './models3d.js';
import { DEG, dist, bounds } from '../core/geometry.js';
import { worldFootprint } from '../core/stage.js';

export class View3D {
  constructor(host, store, editor) {
    this.host = host;
    this.store = store;
    this.editor = editor;
    this.active = false;
    this.cache = new Map(); // id → { shapeKey, obj }
    this.mode = 'orbit';
    this.fp = { x: 0, y: 0, eye: 1.7, yaw: 0, pitch: 0, keys: new Set() };
    this.labelsOn = true;
    this.g = null;
    this.ready = false;
    try { this.#init(); this.ready = true; } catch (err) {
      host.append(Object.assign(document.createElement('p'), { className: 'pad warn', textContent: '3D er ikke tilgjengelig i denne nettleseren (WebGL mangler). 2D fungerer som normalt.' }));
      console.error(err);
    }
    store.addEventListener('change', () => this.active && this.sync());
    store.addEventListener('select', () => this.active && this.#highlight());
  }

  #init() {
    const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer = r;
    this.host.append(r.domElement);
    r.domElement.tabIndex = 0;
    r.domElement.className = 'view3d-canvas';
    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'labels3d';
    this.host.append(this.labels.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#bfd8ea');
    scene.fog = new THREE.Fog('#bfd8ea', 120, 400);
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 2000);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
    this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

    scene.add(new THREE.HemisphereLight('#e6f1ff', '#7d7a62', 1.1));
    const sun = new THREE.DirectionalLight('#ffffff', 1.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    this.sun = sun;
    scene.add(sun, sun.target);

    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#b9c0a4', roughness: 1 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    scene.add(this.ground);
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
    new ResizeObserver(() => this.#resize()).observe(this.host);
    this.#bind();
    const loop = (t) => { requestAnimationFrame(loop); if (!this.active) return; this.#tick(t); };
    requestAnimationFrame(loop);
  }

  setActive(on) {
    this.active = on && this.ready;
    if (this.active) { this.#resize(); this.sync(); if (!this.framed) { this.frame(); this.framed = true; } }
  }

  #resize() {
    if (!this.renderer) return;
    const w = this.host.clientWidth || 600, h = this.host.clientHeight || 400;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- Scene fra stage ----------
  sync() {
    const s = this.store.stage;
    const seen = new Set();
    for (const o of s.items) {
      seen.add(o.id);
      const { x, y, rot, labelDx, labelDy, label, note, locked, ...rest } = o;
      const parent = o.parent ? s.items.find((p) => p.id === o.parent) : null;
      const shapeKey = JSON.stringify(o.points ? o : rest) + (parent ? JSON.stringify([parent.type, parent.w, parent.d]) : '');
      let c = this.cache.get(o.id);
      if (!c || c.shapeKey !== shapeKey) {
        if (c) this.#dispose(c.obj);
        const obj = o.points ? buildLine(o) : buildObject(o);
        obj.traverse((m) => { m.userData.id = o.id; });
        this.world.add(obj);
        c = { shapeKey, obj, label: null };
        this.cache.set(o.id, c);
      }
      if (!o.points) {
        const p = pose(s, o);
        c.obj.position.set(p.x, elevation(s, o), p.y);
        c.obj.rotation.set(0, -(p.rot || 0) * DEG, 0);
        c.obj.scale.set(p.mirror ? -1 : 1, 1, 1);
      }
      this.#label(c, o);
    }
    for (const [id, c] of this.cache) if (!seen.has(id)) { this.#dispose(c.obj); if (c.label) c.label.removeFromParent(); this.cache.delete(id); }
    this.#site();
    this.#highlight();
    this.#drawPreview();
  }

  #label(c, o) {
    const cat = CATALOG[o.type];
    const want = this.labelsOn && o.label && !o.points && o.layer !== 'facility' && (cat.scoring || cat.noShoot || ['start', 'left', 'right', 'text', 'task'].includes(o.type));
    if (!want) { if (c.label) { c.label.removeFromParent(); c.label = null; } return; }
    if (!c.label) {
      const div = document.createElement('div');
      div.className = 'lbl3d';
      c.label = new CSS2DObject(div);
      this.scene.add(c.label);
    }
    c.label.element.textContent = o.label;
    const s = this.store.stage, p = pose(s, o);
    c.label.position.set(p.x, elevation(s, o) + dims(o).h + .15, p.y);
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
    const size = Math.max(W, D) + 120;
    this.ground.scale.set(size, size, 1);
    this.ground.position.set(W / 2, 0, D / 2);
    this.gridGroup.clear();
    if (s.site.showGrid) {
      const pts = [];
      const step = Math.max(gridStep, 1);
      for (let x = 0; x <= W + 1e-6; x += step) pts.push(x, .003, 0, x, .003, D);
      for (let y = 0; y <= D + 1e-6; y += step) pts.push(0, .003, y, W, .003, y);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      this.gridGroup.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#8e977c', transparent: true, opacity: .45 })));
    }
    const R = Math.max(W, D);
    this.sun.position.set(W / 2 - R * .6, R * 1.4, D / 2 + R * .9);
    this.sun.target.position.set(W / 2, 0, D / 2);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -R; sc.right = sc.top = R; sc.near = 1; sc.far = R * 5;
    sc.updateProjectionMatrix();
  }

  #highlight() {
    this.helpers.clear();
    for (const id of this.store.selection) {
      const c = this.cache.get(id);
      if (!c) continue;
      const b = new THREE.Box3().setFromObject(c.obj);
      if (!b.isEmpty()) this.helpers.add(new THREE.Box3Helper(b.expandByScalar(.03), '#0b7bd6'));
      const o = this.store.item(id);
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
  }

  #drawPreview() {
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
  frame() {
    const s = this.store.stage;
    const pts = [{ x: 0, y: 0 }, { x: s.site.width, y: s.site.depth }];
    for (const o of s.items) pts.push(...worldFootprint(s, o));
    const b = bounds(pts);
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, R = Math.max(b.maxX - b.minX, b.maxY - b.minY);
    this.setMode('orbit');
    this.controls.target.set(cx, 0, cy);
    this.camera.position.set(cx, R * .75, b.maxY + R * .65);
    this.controls.update();
  }

  topView() {
    const s = this.store.stage;
    this.setMode('orbit');
    const cx = s.site.width / 2, cy = s.site.depth / 2, R = Math.max(s.site.width, s.site.depth);
    this.controls.target.set(cx, 0, cy);
    this.camera.position.set(cx, R * 1.25, cy + .001);
    this.controls.update();
  }

  /** Skytterens øye: fra startposisjon (eller AO-sentrum), stående 1,7 m. */
  shooterView(height = 1.7) {
    const s = this.store.stage;
    const st = s.items.find((o) => o.type === 'start');
    const ao = s.items.find((o) => o.type === 'ao');
    const p = st ? pose(s, st) : ao ? center(s, ao) : { x: s.site.width / 2, y: s.site.depth };
    const yaw = st ? (st.rot || 0) * DEG : Math.PI;
    // Fronten (lokal +y) i banekoordinater: (-sin, cos).
    Object.assign(this.fp, { x: p.x, y: p.y, eye: height, yaw: Math.atan2(Math.cos(yaw), -Math.sin(yaw)), pitch: -0.05 });
    this.setMode('shooter');
  }

  setMode(m) {
    this.mode = m;
    this.controls.enabled = m === 'orbit';
    this.editor.onView3dMode?.(m);
  }

  // ---------- Interaksjon ----------
  /** Banepunkt → piksler i lerretet (for snapping). null hvis bak kamera. */
  project = (p) => {
    const v = new THREE.Vector3(p.x, p.z || 0, p.y).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    const r = this.renderer.domElement;
    return { x: (v.x + 1) / 2 * r.clientWidth, y: (1 - v.y) / 2 * r.clientHeight };
  };

  #ndc(e) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  #cursor(e) { const r = this.renderer.domElement.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

  /** Treffpunkt på bakken (y = høyde) i banekoordinater. */
  groundPoint(e, height = 0) {
    this.ray.setFromCamera(this.#ndc(e), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -height);
    const hit = new THREE.Vector3();
    if (!this.ray.ray.intersectPlane(plane, hit)) return null;
    return { x: hit.x, y: hit.z };
  }

  #pickId(e) {
    this.ray.setFromCamera(this.#ndc(e), this.camera);
    const hits = this.ray.intersectObjects([this.helpers, this.world], true);
    for (const h of hits) {
      if (h.object.userData.vertex !== undefined) return { vertex: h.object.userData.vertex, owner: h.object.userData.owner };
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

  #bind() {
    const el = this.renderer.domElement;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => this.#down(e));
    el.addEventListener('pointermove', (e) => this.#move(e));
    el.addEventListener('pointerup', (e) => this.#up(e));
    el.addEventListener('pointercancel', (e) => this.#up(e, true));
    el.addEventListener('dblclick', (e) => { if (this.editor.tool.kind === 'draw') { e.preventDefault(); this.editor.finishDrawing(); } });
    el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('application/x-nrof-type')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    el.addEventListener('drop', (e) => {
      const type = e.dataTransfer.getData('application/x-nrof-type');
      if (!CATALOG[type]) return;
      e.preventDefault();
      const r = this.#snap(e, this.groundPoint(e));
      if (r.p) this.editor.placeAt(type, r.p);
    });
    el.addEventListener('keydown', (e) => {
      if (this.mode !== 'shooter') return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { this.fp.keys.add(k); e.preventDefault(); e.stopPropagation(); }
      if (k === 'c') { this.fp.eye = this.fp.eye === 1.05 ? 1.7 : 1.05; e.stopPropagation(); }
      if (k === 'x') { this.fp.eye = this.fp.eye === 0.35 ? 1.7 : 0.35; e.stopPropagation(); }
      if (k === 'escape') { this.frame(); e.stopPropagation(); }
    });
    el.addEventListener('keyup', (e) => this.fp.keys.delete(e.key.toLowerCase()));
    el.addEventListener('blur', () => this.fp.keys.clear());
  }

  #capture(e) { try { this.renderer.domElement.setPointerCapture(e.pointerId); } catch { /* ugyldig peker-ID */ } }

  #down(e) {
    this.renderer.domElement.focus({ preventScroll: true });
    if (this.mode === 'shooter') {
      if (e.button === 0 || e.button === 2) { this.g = { kind: 'look', x: e.clientX, y: e.clientY, yaw: this.fp.yaw, pitch: this.fp.pitch }; this.#capture(e); }
      return;
    }
    if (e.button !== 0) return;
    const t = this.editor.tool, s = this.store.stage;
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
    const hit = this.#pickId(e);
    if (hit?.vertex !== undefined) {
      this.store.beginGesture();
      this.g = { kind: 'vertex', id: hit.owner, i: hit.vertex };
      this.#capture(e);
      return;
    }
    if (!hit) { this.store.clearSelection(); return; }
    // Låste anleggsobjekter velges bare når ingenting annet ligger under markøren.
    if (e.shiftKey || e.ctrlKey) { this.store.select([hit.id], true); return; }
    if (!this.store.selection.has(hit.id)) this.store.select([hit.id]);
    const movers = this.store.selected.filter((o) => !o.locked);
    if (!movers.length) return;
    const start = this.groundPoint(e);
    if (!start) return;
    this.store.beginGesture();
    this.g = { kind: 'move', id: hit.id, start, orig: movers.map((o) => JSON.parse(JSON.stringify(o))), primary: JSON.parse(JSON.stringify(this.store.item(hit.id))) };
    this.#capture(e);
  }

  #move(e) {
    const g = this.g, t = this.editor.tool, s = this.store.stage;
    if (this.mode === 'shooter') {
      if (g?.kind === 'look') { this.fp.yaw = g.yaw - (e.clientX - g.x) * .004; this.fp.pitch = Math.max(-1.4, Math.min(1.4, g.pitch - (e.clientY - g.y) * .004)); }
      return;
    }
    if (!g) {
      if (['draw', 'measure', 'place'].includes(t.kind)) {
        const from = t.kind === 'draw' ? t.points[t.points.length - 1] : t.kind === 'measure' && t.a && !t.b ? t.a : null;
        const r = this.#snap(e, this.groundPoint(e), { from });
        this.hoverPt = r.p;
        this.#marker(r.kind ? r.p : null);
        if (r.p) this.editor.cursorStatus(r.p, r.kind);
        this.#drawPreview();
      }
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

  #up(e, cancel = false) {
    const g = this.g;
    this.g = null;
    this.#marker(null);
    if (!g || g.kind === 'look') return;
    this.store.endGesture(!cancel);
  }

  #marker(p) {
    if (!this.snapMarker) return;
    this.snapMarker.visible = !!p;
    if (p) this.snapMarker.position.set(p.x, .02, p.y);
  }

  #tick(t) {
    const dt = Math.min(.05, (t - (this.last || t)) / 1000);
    this.last = t;
    if (this.mode === 'shooter') {
      const k = this.fp.keys, sp = 3.2 * dt;
      const f = (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
      const r = (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
      const fx = Math.cos(this.fp.yaw), fy = Math.sin(this.fp.yaw);
      this.fp.x += (fx * f - fy * r) * sp;
      this.fp.y += (fy * f + fx * r) * sp;
      const eye = new THREE.Vector3(this.fp.x, this.fp.eye, this.fp.y);
      const dir = new THREE.Vector3(Math.cos(this.fp.yaw) * Math.cos(this.fp.pitch), Math.sin(this.fp.pitch), Math.sin(this.fp.yaw) * Math.cos(this.fp.pitch));
      this.camera.position.copy(eye);
      this.camera.lookAt(eye.clone().add(dir));
    } else this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }

  snapshot(width = 1200, height = 800) {
    if (!this.ready) return null;
    const was = this.active;
    this.active = true;
    this.sync();
    const old = { w: this.renderer.domElement.width, h: this.renderer.domElement.height };
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/png');
    this.active = was;
    this.#resize();
    return url;
  }
}
