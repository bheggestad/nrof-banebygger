// Felles kontroller for 2D og 3D: verktøy, plassering, tegning, utklippstavle og hurtigtaster.
import { CATALOG, dims, isNoShoot, isPaper, isScored, figureBoard } from './core/catalog.js';
import { makeItem, pose, hitTest, moveItem, overlayOffset, center, MAX_ITEMS, normalizeItem, supportOf } from './core/stage.js';
import { holderPositions, trackNormalAt, mountPoint } from './core/track.js';
import { Snapper } from './core/snap.js';
import { uid, normAngle, polylineLength, polygonArea, toWorld } from './core/geometry.js';
import { toast } from './ui/dom.js';
import { snapLabel } from './core/snap.js';

export class Editor extends EventTarget {
  constructor(store, statusEl) {
    super();
    this.store = store;
    this.statusEl = statusEl;
    this.snapper = new Snapper();
    this.snapOn = true;
    this.tool = { kind: 'select' };
    this.views = [];
    this.clipboard = [];
  }

  emitTool() { this.dispatchEvent(new CustomEvent('tool')); for (const v of this.views) v.renderOverlay?.(); }

  setTool(t) {
    this.tool = t;
    if (t.kind === 'select') this.statusText('');
    this.emitTool();
  }
  cancelTool() { if (this.tool.kind !== 'select') { this.setTool({ kind: 'select' }); return true; } return false; }

  startDraw(type) {
    const c = CATALOG[type];
    this.store.clearSelection();
    this.setTool({ kind: 'draw', type, points: [], closed: !!c.mustClose });
    this.drawStatus();
  }
  startPlace(type) { this.store.clearSelection(); this.setTool({ kind: 'place', type }); this.statusText(`Klikk i skissen for å plassere ${lowerName(CATALOG[type].name)}. Shift: plasser flere. Esc: avbryt.`); }
  startMeasure() { this.setTool({ kind: 'measure', a: null, b: null }); this.statusText('Målebånd: klikk startpunkt og sluttpunkt. Snapping hjelper deg treffe hjørner og kanter.'); }

  finishDrawing() {
    const t = this.tool;
    if (t.kind !== 'draw') return;
    const c = CATALOG[t.type];
    const min = t.closed ? 3 : 2;
    // Dobbeltklikk legger ofte inn samme punkt to ganger.
    const pts = t.points.filter((p, i, a) => i === 0 || Math.hypot(p.x - a[i - 1].x, p.y - a[i - 1].y) > 0.01);
    if (pts.length < min) { this.statusText(`Legg til minst ${min} punkter.`); return; }
    if (this.store.stage.items.length >= MAX_ITEMS) { toast('Maks ' + MAX_ITEMS + ' objekter per stage.', 'warn'); return; }
    const item = makeItem(this.store.stage, t.type, pts[0], { points: pts, closed: t.closed && !c.noClose });
    if (t.type === 'tape') item.tapeColor = this.tapeColor || 'red';
    this.store.mutate((s) => s.items.push(item));
    this.setTool({ kind: 'select' });
    this.store.select([item.id]);
    this.statusText(`${c.name} lagt inn: ${fmtLen(item)}.`);
  }

  drawStatus() {
    const t = this.tool;
    if (t.kind !== 'draw') return;
    const c = CATALOG[t.type];
    this.statusText(`Tegner ${lowerName(c.name)}: ${t.points.length} punkt. Klikk for hvert hjørne, dobbeltklikk eller Enter for å fullføre. Shift: 45°-trinn. Backspace: angre punkt. Esc: avbryt.`);
    this.dispatchEvent(new CustomEvent('draw'));
  }
  /** Fjern siste punkt i linjen som tegnes. */
  undoPoint() {
    const t = this.tool;
    if (t.kind !== 'draw' || !t.points.length) return;
    t.points.pop();
    this.drawStatus();
    this.emitTool();
  }
  cancelDraw() {
    if (this.tool.kind !== 'draw') return;
    this.setTool({ kind: 'select' });
    this.statusText('Tegning avbrutt.');
  }
  measureStatus() {
    const t = this.tool;
    if (t.a && t.b) this.statusText(`Avstand: ${(Math.hypot(t.b.x - t.a.x, t.b.y - t.a.y)).toFixed(2)} m. Klikk for ny måling.`);
  }
  cursorStatus(p, snap) {
    if (!this.coordEl) return;
    this.coordEl.textContent = `x ${p.x.toFixed(2)} · y ${p.y.toFixed(2)} m` + (snap ? ' · ' + snapLabel[snap] : '');
  }
  statusText(text) { if (this.statusEl) this.statusEl.textContent = text; }

  /** Plasserer et objekt. NS sluppet på en papirfigur blir automatisk overlegg på figuren. */
  placeAt(type, p, keep = false) {
    const s = this.store.stage;
    const c = CATALOG[type];
    if (c.kind === 'line') { this.startDraw(type); this.tool.points.push(p); this.drawStatus(); return; }
    if (s.items.length >= MAX_ITEMS) { toast('Maks ' + MAX_ITEMS + ' objekter per stage.', 'warn'); return; }
    if (c.single) {
      const existing = s.items.find((o) => o.type === type);
      if (existing?.locked) {
        // Fast skilt fra banemalen: flyttes ikke uten at det låses opp.
        this.store.select([existing.id]);
        this.reveal?.(existing.id);
        toast(`${c.name} ${existing.layer === 'facility' ? 'er fast i banemalen og ' : ''}er låst. Lås den opp for å flytte den.`, 'warn', 5000);
        if (!keep) this.setTool({ kind: 'select' });
        return;
      }
      if (existing) {
        this.store.mutate((st) => { const o = st.items.find((x) => x.id === existing.id); o.x = p.x; o.y = p.y; });
        this.store.select([existing.id]);
        toast(`Det kan bare være én ${c.name.toLowerCase()}. Den er flyttet hit.`);
        if (!keep) this.setTool({ kind: 'select' });
        return;
      }
    }
    const extra = {};
    if (type === 'start') extra.rot = 180; // skytteren ser mot vollen
    if (isNoShoot(type)) {
      const target = s.items.find((o) => isPaper(o.type) && !o.parent && hitTest(s, o, p, 0.15));
      if (target) { extra.parent = target.id; extra.ox = overlayOffset(s, null, target, p); }
    }
    let holder = null;
    if ((c.scoring || c.noShoot) && !extra.parent) {
      const track = supportOf(s, { type, x: p.x, y: p.y });
      if (track) {
        // På en trekasse: pappfigurer i nærmeste blinkholder (rett bak kassen), annet oppå kassen.
        // Forsiden vender samme vei som kassen.
        const fig = !!figureBoard({ type });
        const q = holderPositions(track).reduce((b, h) => (!b || Math.hypot(h.wx - p.x, h.wy - p.y) < Math.hypot(b.wx - p.x, b.wy - p.y) ? h : b), null);
        const mp = fig ? mountPoint(track, p) : null;
        if (q && Math.hypot(q.wx - p.x, q.wy - p.y) < 0.6) { p = fig ? { x: q.x, y: q.y } : { x: q.wx, y: q.wy }; holder = q.n; }
        else if (mp) p = { x: Math.round(mp.x * 1000) / 1000, y: Math.round(mp.y * 1000) / 1000 }; // mellom numrene: rett bak forveggen der den slippes
        const n = q && holder != null ? q : (mp || trackNormalAt(track, p));
        if (n) extra.rot = normAngle(Math.atan2(-n.nx, n.ny) * 180 / Math.PI);
      }
      // På bakken: rett (rotasjon 0), ikke på skrå.
    }
    const item = makeItem(s, type, p, extra);
    // Følgeobjekt (f.eks. popperen som utløser en Mikke Mus-svinger): plasseres ved siden av og kobles som utløser.
    let mate = null;
    if (c.companion && !extra.parent && s.items.length + 1 < MAX_ITEMS) {
      const at = toWorld({ x: item.x, y: item.y, rot: item.rot || 0 }, c.companion);
      mate = makeItem({ ...s, items: [...s.items, item] }, c.companion.type, { x: Math.round(at.x * 1000) / 1000, y: Math.round(at.y * 1000) / 1000 }, { rot: item.rot || 0 });
      if (isScored(c.companion.type) && isScored(type)) Object.assign(mate, { weapon: item.weapon });
      item.link = mate.id;
    }
    this.store.mutate((st) => { st.items.push(item); if (mate) st.items.push(mate); });
    this.store.select([item.id]);
    if (!keep) this.setTool({ kind: 'select' });
    if (mate) toast(`${item.label} utløses av ${mate.label} (snoren vises i skissen). Flytt popperen dit du vil.`);
    if (extra.parent) toast(`${item.label} er stiftet foran ${s.items.find((o) => o.id === extra.parent).label}. Tilt og høyde stilles under «No Shoot» til høyre.`);
    else if (holder != null) this.statusText(`${item.label || c.name} står i holder ${holder}.`);
  }

  // ---------- Handlinger på utvalget ----------
  deleteSelected() {
    const ids = new Set(this.store.selected.filter((o) => !o.locked).map((o) => o.id));
    if (!ids.size) { if (this.store.selection.size) toast('Låste objekter kan ikke slettes. Lås opp først.', 'warn'); return; }
    this.store.mutate((s) => {
      for (const o of s.items) {
        if (o.parent && ids.has(o.parent)) { const p = pose(s, o); o.x = p.x; o.y = p.y; o.rot = p.rot; delete o.parent; delete o.ox; }
        if (o.link && ids.has(o.link)) delete o.link;
        if (o.carried && ids.has(o.carried)) delete o.carried;
      }
      s.items = s.items.filter((o) => !ids.has(o.id));
    });
    this.store.clearSelection();
  }

  rotateSelected(deg) {
    const items = this.store.selected.filter((o) => !o.locked);
    if (!items.length) return;
    const s = this.store.stage;
    if (items.length === 1 && !items[0].points) {
      this.store.mutate((st) => { const o = st.items.find((x) => x.id === items[0].id); if (!o.parent) o.rot = normAngle((o.rot || 0) + deg); }, 'rot');
      return;
    }
    // Flere objekter / linjer: roter rundt felles sentrum.
    const cs = items.map((o) => center(s, o));
    const c = { x: cs.reduce((a, p) => a + p.x, 0) / cs.length, y: cs.reduce((a, p) => a + p.y, 0) / cs.length };
    const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
    const rot = (p) => ({ x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos });
    this.store.mutate((st) => {
      for (const it of items) {
        const o = st.items.find((x) => x.id === it.id);
        if (o.points) o.points = o.points.map(rot);
        else if (!o.parent) { const q = rot(o); o.x = q.x; o.y = q.y; o.rot = normAngle((o.rot || 0) + deg); }
      }
    }, 'rot');
  }

  /**
   * Flervalg (glidebryter/tallfelt). group = false: hvert objekt får rotasjonen deg (linjer endres ikke).
   * group = true: hele utvalget dreies deg grader rundt felles sentrum, regnet fra orig (utvalget før dragningen).
   * preview = true: forhåndsvisning under dragning (ett angresteg når glidebryteren slippes).
   */
  setRotation(orig, deg, group, preview = false) {
    const s = this.store.stage;
    const items = orig.filter((o) => !o.locked && !o.parent && (group || !o.points));
    if (!items.length) return;
    let rot = null;
    if (group) {
      const cs = items.map((o) => center(s, o));
      const c = { x: cs.reduce((a, p) => a + p.x, 0) / cs.length, y: cs.reduce((a, p) => a + p.y, 0) / cs.length };
      const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
      const r3 = (v) => Math.round(v * 1000) / 1000;
      rot = (p) => ({ x: r3(c.x + (p.x - c.x) * cos - (p.y - c.y) * sin), y: r3(c.y + (p.x - c.x) * sin + (p.y - c.y) * cos) });
    }
    const fn = (st) => {
      for (const o0 of items) {
        const o = st.items.find((x) => x.id === o0.id);
        if (!o) continue;
        if (!group) o.rot = normAngle(deg);
        else if (o0.points) o.points = o0.points.map(rot);
        else { const q = rot(o0); o.x = q.x; o.y = q.y; o.rot = normAngle((o0.rot || 0) + deg); }
      }
    };
    if (preview) { this.store.beginGesture(); this.store.preview(fn); } else this.store.mutate(fn);
  }

  mirrorSelected() {
    const items = this.store.selected.filter((o) => !o.locked && !o.points);
    if (!items.length) return;
    this.store.mutate((st) => { for (const it of items) { const o = st.items.find((x) => x.id === it.id); o.mirror = !o.mirror; } });
  }

  copy(cut = false) {
    const items = this.store.selected;
    if (!items.length) return false;
    const ids = new Set(items.map((o) => o.id));
    // Ta med overlegg som hører til kopierte mål.
    for (const o of this.store.stage.items) if (o.parent && ids.has(o.parent)) ids.add(o.id);
    this.clipboard = this.store.stage.items.filter((o) => ids.has(o.id)).map((o) => JSON.parse(JSON.stringify(o)));
    if (cut) this.deleteSelected();
    toast(this.clipboard.length + (cut ? ' objekt(er) klippet ut.' : ' objekt(er) kopiert.'));
    return true;
  }

  paste(offset = 1) {
    if (!this.clipboard.length) return false;
    const s = this.store.stage;
    const src = this.clipboard.filter((o) => !CATALOG[o.type].single || !s.items.some((x) => x.type === o.type));
    if (!src.length) { toast('Det finnes allerede et begrensningsskilt av denne typen.', 'warn'); return true; }
    if (s.items.length + src.length > MAX_ITEMS) { toast('Maks ' + MAX_ITEMS + ' objekter per stage.', 'warn'); return true; }
    const ids = new Map(src.map((o) => [o.id, uid()]));
    const added = src.map((o0) => {
      const o = normalizeItem({ ...JSON.parse(JSON.stringify(o0)), id: ids.get(o0.id) });
      o.locked = false; o.layer = 'stage';
      if (o.parent) { if (ids.has(o.parent)) o.parent = ids.get(o.parent); else delete o.parent; }
      if (!o.parent) moveItem(o, offset, offset);
      if (o.link) o.link = ids.get(o.link) || '';
      return o;
    });
    this.store.mutate((st) => st.items.push(...added));
    this.store.select(added.map((o) => o.id));
    return true;
  }
  duplicate() { if (this.copy()) this.paste(); }

  toggleLock() {
    const items = this.store.selected;
    if (!items.length) return;
    const lock = !items.every((o) => o.locked);
    this.store.mutate((st) => { for (const it of items) st.items.find((x) => x.id === it.id).locked = lock; });
    toast(lock ? 'Låst.' : 'Låst opp.');
  }

  /** Juster/fordel utvalget (bruker sentrum av objektene). */
  align(how) {
    const s = this.store.stage;
    const items = this.store.selected.filter((o) => !o.locked && !o.parent);
    if (items.length < 2) return;
    const cs = items.map((o) => ({ o, c: center(s, o) }));
    const xs = cs.map((v) => v.c.x), ys = cs.map((v) => v.c.y);
    const target = { left: Math.min(...xs), right: Math.max(...xs), cx: (Math.min(...xs) + Math.max(...xs)) / 2, top: Math.min(...ys), bottom: Math.max(...ys), cy: (Math.min(...ys) + Math.max(...ys)) / 2 };
    this.store.mutate((st) => {
      if (how === 'distX' || how === 'distY') {
        const k = how === 'distX' ? 'x' : 'y';
        const sorted = cs.slice().sort((a, b) => a.c[k] - b.c[k]);
        const a = sorted[0].c[k], b = sorted[sorted.length - 1].c[k];
        sorted.forEach((v, i) => { const want = a + (b - a) * i / (sorted.length - 1); const o = st.items.find((x) => x.id === v.o.id); moveItem(o, k === 'x' ? want - v.c.x : 0, k === 'y' ? want - v.c.y : 0); });
        return;
      }
      for (const v of cs) {
        const o = st.items.find((x) => x.id === v.o.id);
        if (['left', 'right', 'cx'].includes(how)) moveItem(o, target[how] - v.c.x, 0);
        else moveItem(o, 0, target[how] - v.c.y);
      }
    });
  }

  /** Global tastaturhåndtering. Returnerer true hvis tasten ble brukt. */
  key(e, plan) {
    const t = this.tool;
    const k = e.key;
    const mod = e.ctrlKey || e.metaKey;
    if (k === 'Escape') { if (t.kind === 'draw' && t.points.length) { this.cancelDraw(); return true; } if (this.cancelTool()) return true; this.store.clearSelection(); return true; }
    if (t.kind === 'draw') {
      if (k === 'Enter') { this.finishDrawing(); return true; }
      if (k === 'Backspace') { this.undoPoint(); return true; }
    }
    if (mod && k.toLowerCase() === 'z') { e.shiftKey ? this.store.redo() : this.store.undo(); return true; }
    if (mod && k.toLowerCase() === 'y') { this.store.redo(); return true; }
    if (mod && k.toLowerCase() === 'c') return this.copy();
    if (mod && k.toLowerCase() === 'x') return this.copy(true);
    if (mod && k.toLowerCase() === 'v') return this.paste();
    if (mod && k.toLowerCase() === 'd') { this.duplicate(); return true; }
    if (mod && k.toLowerCase() === 'a') { this.store.select(this.store.stage.items.filter((o) => o.layer !== 'facility').map((o) => o.id)); return true; }
    if (mod) return false;
    if (k === 'Delete' || k === 'Backspace') { if (plan?.deleteVertex()) return true; this.deleteSelected(); return true; }
    if (k === 'r' || k === 'R') { this.rotateSelected(e.shiftKey ? -15 : 15); return true; }
    if (k === 'm' || k === 'M') { this.mirrorSelected(); return true; }
    if (k === 'l' || k === 'L') { this.toggleLock(); return true; }
    if (k === 'v' || k === 'V') { this.setTool({ kind: 'select' }); return true; }
    if (k === 'd' || k === 'D') { this.startMeasure(); return true; }
    if (k === 's' || k === 'S') { this.snapOn = !this.snapOn; this.emitTool(); toast('Snapping ' + (this.snapOn ? 'på' : 'av') + '. Hold Alt for å slå av midlertidig.'); return true; }
    const step = e.shiftKey ? 1 : 0.1;
    const arrows = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[k] && plan) return plan.nudge(...arrows[k]);
    return false;
  }
}

/** Navn midt i en setning: «helfigur», men forkortelser som «AO» og «NS» beholdes. */
export function lowerName(name) {
  return /^[A-ZÆØÅ]{2,}\b/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

export function fmtLen(item) {
  if (!item.points) return '';
  const L = polylineLength(item.points, item.closed);
  return item.closed && item.points.length > 2 ? `omkrets ${L.toFixed(1)} m, areal ${polygonArea(item.points).toFixed(1)} m²` : `lengde ${L.toFixed(1)} m`;
}
export { dims };
