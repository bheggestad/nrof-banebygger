// Felles tilstand for editoren: stage, utvalg, angre/gjør om og hendelser.
import { newStage, clone } from './stage.js';

export class Store extends EventTarget {
  constructor() {
    super();
    this.stage = newStage();
    this.selection = new Set();
    this.past = [];
    this.future = [];
    this.gesture = null;
    this.dirty = false;
    this.version = 0;
    this.doc = null; // { id, revision, ownerId, isTemplate, ... } fra biblioteket
    this.base = null; // stagen slik den ligger på serveren (doc.revision) – til sammenslåing når noen andre har lagret
  }

  emit(type = 'change', detail = {}) {
    this.version++;
    this.dispatchEvent(new CustomEvent(type, { detail }));
  }

  /** Laster en ny stage (nullstiller historikk). */
  load(stage, doc = null, base = undefined) {
    this.stage = stage;
    this.doc = doc;
    this.base = doc?.id ? clone(base === undefined ? stage : base) : null;
    this.selection.clear();
    this.past = [];
    this.future = [];
    this.gesture = null;
    this.dirty = false;
    this.emit('change', { reset: true });
    this.emit('select');
  }

  #snapshot() {
    this.past.push(JSON.stringify(this.stage));
    if (this.past.length > 150) this.past.shift();
    this.future = [];
  }

  /** Én enkel endring med angre-punkt. coalesce: samme nøkkel innen 1,2 s slås sammen (f.eks. tasting). */
  mutate(fn, coalesce = null) {
    const now = performance.now();
    if (!(coalesce && this.lastCoalesce?.key === coalesce && now - this.lastCoalesce.t < 1200)) this.#snapshot();
    this.lastCoalesce = coalesce ? { key: coalesce, t: now } : null;
    fn(this.stage);
    this.dirty = true;
    this.emit('change');
  }

  /** Dra-bevegelser: ett angre-punkt for hele bevegelsen. */
  beginGesture() {
    if (this.gesture) return;
    this.gesture = JSON.stringify(this.stage);
  }
  preview(fn) {
    fn(this.stage);
    this.emit('change', { preview: true });
  }
  endGesture(commit = true) {
    if (!this.gesture) return;
    const before = this.gesture;
    this.gesture = null;
    if (!commit) { this.stage = JSON.parse(before); this.emit('change'); return; }
    if (before !== JSON.stringify(this.stage)) {
      this.past.push(before);
      if (this.past.length > 150) this.past.shift();
      this.future = [];
      this.dirty = true;
    }
    this.lastCoalesce = null;
    this.emit('change');
  }

  undo() {
    if (!this.past.length) return;
    this.future.push(JSON.stringify(this.stage));
    this.stage = JSON.parse(this.past.pop());
    this.#fixSelection();
    this.dirty = true;
    this.emit('change');
  }
  redo() {
    if (!this.future.length) return;
    this.past.push(JSON.stringify(this.stage));
    this.stage = JSON.parse(this.future.pop());
    this.#fixSelection();
    this.dirty = true;
    this.emit('change');
  }
  #fixSelection() {
    for (const id of [...this.selection]) if (!this.stage.items.some((o) => o.id === id)) this.selection.delete(id);
    this.emit('select');
  }

  select(ids, additive = false) {
    if (!additive) this.selection.clear();
    for (const id of ids) {
      if (additive && this.selection.has(id) && ids.length === 1) this.selection.delete(id);
      else this.selection.add(id);
    }
    this.emit('select');
  }
  clearSelection() { if (this.selection.size) { this.selection.clear(); this.emit('select'); } }

  item(id) { return this.stage.items.find((o) => o.id === id); }
  get selected() { return this.stage.items.filter((o) => this.selection.has(o.id)); }
  get primary() { const ids = [...this.selection]; return ids.length ? this.item(ids[ids.length - 1]) : null; }

  /** Lagret: saved er stagen slik den nå ligger på serveren (basen for neste sammenslåing). dirty = fortsatt ulagrede endringer. */
  markSaved(doc, saved = this.stage, dirty = false) { this.doc = doc; this.base = doc?.id ? clone(saved) : null; this.dirty = dirty; this.emit('saved'); }
  /**
   * Tar inn endringer fra andre (hentet fra serveren) uten nytt angre-punkt. rebase(stage) legger de samme endringene
   * inn i hvert steg i angre-historikken, så «Angre» bare angrer dine egne endringer, ikke den andres.
   */
  absorb(stage, rebase) {
    const fix = (list) => list.map((j) => { try { return JSON.stringify(rebase(JSON.parse(j))); } catch { return j; } });
    this.past = fix(this.past);
    this.future = fix(this.future);
    this.stage = stage;
    this.lastCoalesce = null;
    this.#fixSelection();
    this.emit('change', { remote: true });
  }
  /** Tar inn en sammenslått stage (med endringer fra andre) uten å nullstille angre-historikken. */
  adopt(stage) {
    if (JSON.stringify(stage) === JSON.stringify(this.stage)) return false;
    this.#snapshot();
    this.stage = stage;
    this.lastCoalesce = null;
    this.#fixSelection();
    this.emit('change', { remote: true });
    return true;
  }
  snapshot() { return clone(this.stage); }
}

export const store = new Store();
