// Sidepaneler: palett, egenskaper, stage/brief, regelkontroll og måloversikt.
import { CATALOG, CATEGORIES, DEFINITIONS, DEF_FOR_TYPE, dims, isScored, isNoShoot, isPaper, defaultHits, iconOf, variantKey, tintOf } from '../core/catalog.js';
import { BRIEF_FIELDS, totals, targetSummaryText, pose, elevation, supportOf, labelShown } from '../core/stage.js';
import { checkStage, RULE_REFS, LIMITS, checkKey } from '../core/rules.js';
import { BARR_OPENINGS, BARR_SVG } from '../core/shapes.js';
import { FIG_COLORS } from '../core/figures.js';
import { LAYOUTS, applySite, hasTemplateLayer, bermSection } from '../core/site.js';
import { holderPositions, holderList, trackLength, spreadHolders, spreadBetween, trackBerm, BACK_H } from '../core/track.js';
import { normAngle, clamp, distToPolyline } from '../core/geometry.js';
import { h, esc, modal, toast, confirmBox, choiceBox } from './dom.js';
import { fmtLen, lowerName } from '../editor.js';

const WEAPONS = [['rifle', 'Rifle'], ['pistol', 'Pistol'], ['both', 'Rifle og pistol'], ['optional', 'Valgfritt våpen'], ['', 'Ikke valgt']];

// ======================= Palett =======================
// Lange sammensatte ord i paletten deles der det er naturlig (ikke «Venstrebegr-ensning»).
const SHY = { Startposisjon: 'Start­posisjon', Venstrebegrensning: 'Venstre­begrensning', Høyrebegrensning: 'Høyre­begrensning', Skytebukk: 'Skyte­bukk', Skytelinje: 'Skyte­linje', Sperrebånd: 'Sperre­bånd', Sperrelinje: 'Sperre­linje', Alpingjerdevegg: 'Alpin­gjerde­vegg', Øvingsgranatkast: 'Øvings­granat­kast', Øvingsgranat: 'Øvings­granat', Trafikkjegle: 'Trafikk­kjegle', Trekasse: 'Tre­kasse', Mikke: 'Mikke' };
const shy = (name) => name.replace(/[A-Za-zÆØÅæøå]{11,}/g, (w) => SHY[w] || w);
/** Ikoner som snus i skissen (f.eks. startposisjonens pil) vises i paletten og listene slik de står når de legges inn (pila peker oppover). */
const upright = (c, svg) => (c?.iconRotates && c.defaultRot ? `<g transform="rotate(${c.defaultRot})">${svg}</g>` : svg);

export function buildPalette(host, editor, opts = {}) {
  const search = h('input.search', { type: 'search', placeholder: 'Søk objekt …', 'aria-label': 'Søk i objekter' });
  const list = h('div.palette-list');
  host.replaceChildren(search, h('p.pal-hint', { text: opts.place ? 'Klikk: objektet legges midt i skissen – dra det på plass. Du kan også dra det rett inn.' : 'Klikk og plasser i skissen, eller dra inn. Hold musa over for tips.' }), list);
  const render = () => {
    const q = search.value.trim().toLowerCase();
    list.replaceChildren();
    for (const [cat, title] of CATEGORIES) {
      const types = Object.entries(CATALOG).filter(([, c]) => c.cat === cat && !c.hidden && (!q || c.name.toLowerCase().includes(q)));
      if (!types.length) continue;
      const det = h('details.pal-group', { open: cat !== 'anlegg' || !!q }, h('summary', { text: title }));
      const grid = h('div.pal-grid');
      for (const [type, c] of types) {
        const how = c.kind === 'line' ? 'Klikk, og klikk punkter i skissen. Dobbeltklikk eller Enter avslutter.' : opts.place ? 'Klikk: legges midt i skissen. Eller dra det inn.' : 'Klikk og plasser i skissen, eller dra inn.';
        const b = h('button.pal', { type: 'button', 'data-type': type, title: `${c.name}\n${how}${c.tip ? '\n' + c.tip : ''}`, html: `<svg viewBox="-50 -50 100 100" aria-hidden="true">${upright(c, c.icon)}</svg><span>${esc(shy(c.name))}</span>` });
        b.addEventListener('click', (e) => {
          if (b.dataset.dragged) { delete b.dataset.dragged; e.preventDefault(); return; } // var en dragning, ikke et klikk
          if (c.kind === 'line') editor.startDraw(type);
          else if (opts.place) opts.place(type);
          else editor.startPlace(type);
        });
        b.addEventListener('pointerdown', (e) => paletteDrag(e, b, type, c));
        grid.append(b);
      }
      det.append(grid);
      list.append(det);
    }
  };
  search.addEventListener('input', render);
  render();
}

/**
 * Dra et objekt fra paletten inn i skissen (2D eller 3D) med mus, berøring eller penn.
 * Bruker pekerhendelser i stedet for nettleserens dra-og-slipp, som noen nettlesere, berøringsskjermer
 * og sikkerhetsprogrammer stopper. Skissene tar imot hendelsen «paldrop» der objektet slippes.
 */
const dropTargetAt = (x, y) => { const el = document.elementFromPoint(x, y); return el?.closest('.plan2d, .view3d-canvas') ? el : null; };
function paletteDrag(e, b, type, c) {
  if (e.button !== 0 || !e.isPrimary) return;
  const id = e.pointerId, x0 = e.clientX, y0 = e.clientY;
  let ghost = null;
  try { b.setPointerCapture(id); } catch { /* ugyldig peker-ID */ }
  const stop = () => {
    b.removeEventListener('pointermove', move); b.removeEventListener('pointerup', up);
    b.removeEventListener('pointercancel', cancel); b.removeEventListener('lostpointercapture', cancel);
    window.removeEventListener('keydown', esc);
    if (ghost) { ghost.remove(); document.body.classList.remove('pal-dragging'); }
  };
  const move = (ev) => {
    if (ev.pointerId !== id) return;
    if (!ghost) {
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      ghost = h('div.pal-ghost', { html: `<svg viewBox="-50 -50 100 100" aria-hidden="true">${c.icon}</svg><span>${esc(c.name)}</span>` });
      document.body.append(ghost);
      document.body.classList.add('pal-dragging');
    }
    ev.preventDefault();
    ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px)`;
    ghost.classList.toggle('ok', !!dropTargetAt(ev.clientX, ev.clientY));
  };
  const up = (ev) => {
    if (ev.pointerId !== id) return;
    const dragged = !!ghost;
    stop();
    if (!dragged) return; // vanlig klikk
    noClick();
    const t = dropTargetAt(ev.clientX, ev.clientY);
    if (t) t.dispatchEvent(new CustomEvent('paldrop', { bubbles: true, detail: { type, clientX: ev.clientX, clientY: ev.clientY, altKey: ev.altKey, shiftKey: ev.shiftKey } }));
  };
  // Klikket som kommer etter en dragning skal ikke også velge plasseringsverktøyet.
  const noClick = () => { b.dataset.dragged = '1'; setTimeout(() => delete b.dataset.dragged, 400); };
  const cancel = (ev) => { if (ev.pointerId === id) stop(); };
  const esc = (ev) => { if (ev.key === 'Escape') { if (ghost) noClick(); stop(); } };
  b.addEventListener('pointermove', move); b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', cancel); b.addEventListener('lostpointercapture', cancel);
  window.addEventListener('keydown', esc);
}

// ======================= Felles skjemahjelpere =======================
function field(label, input, hint) {
  const id = input.id || (input.id = 'f' + Math.random().toString(36).slice(2, 8));
  return h('div.field', {}, h('label', { for: id, text: label }), input, hint ? h('small.hint', { text: hint }) : null);
}
function num(value, { min, max, step = 0.01, onchange }) {
  const i = h('input', { type: 'number', step: String(step), value: value ?? '' });
  if (min != null) i.min = min; if (max != null) i.max = max;
  i.addEventListener('change', () => { const n = parseFloat(i.value.replace(',', '.')); if (Number.isFinite(n)) onchange(n); else if (i.value === '') onchange(null); });
  return i;
}
function text(value, onchange, { area = false, rows = 3, max = 3000, placeholder = '' } = {}) {
  const i = area ? h('textarea', { rows, maxlength: max, placeholder }) : h('input', { type: 'text', maxlength: max, placeholder });
  i.value = value || '';
  i.addEventListener('input', () => onchange(i.value));
  return i;
}
function select(options, value, onchange) {
  const s = h('select', {}, ...options.map(([v, l]) => h('option', { value: v, text: l })));
  s.value = value ?? '';
  s.addEventListener('change', () => onchange(s.value));
  return s;
}
function check(label, value, onchange) {
  const i = h('input', { type: 'checkbox' });
  i.checked = !!value;
  i.addEventListener('change', () => onchange(i.checked));
  return h('label.check', {}, i, ' ' + label);
}

export function showDefinition(key) {
  const d = DEFINITIONS[key];
  if (!d) return;
  modal(d.title, h('div.pad', {}, h('p', { text: d.text }), h('p.muted', { text: 'Kilde: Skytereglement for NROF, gjeldende fra 1. januar 2026, del II nivå 3.' })));
}

// ======================= Egenskaper =======================
export function renderProps(host, store, editor) {
  const items = store.selected;
  host.replaceChildren();
  if (!items.length) {
    host.append(objectList(store, editor));
    host.append(shortcutHelp());
    return;
  }
  if (items.length > 1) return multiProps(host, store, editor, items);
  const o = items[0];
  const c = CATALOG[o.type];
  const upd = (fn, key) => store.mutate((s) => fn(s.items.find((x) => x.id === o.id), s), key ? o.id + key : null);
  const defKey = DEF_FOR_TYPE[o.type];
  // Trekasse og voll: navn, forklaring og «lukket figur» brukes nesten aldri og er skjult.
  const terrain = o.type === 'berm' || !!c.supports;
  host.append(h('div.props-head', {}, h('div.pal-mini', { html: `<svg viewBox="-50 -50 100 100">${upright(c, iconOf(o))}</svg>` }), h('div', {}, h('strong', { text: c.name }), o.layer === 'facility' ? h('div.badge', { text: o.gen === 'site' ? 'Fra banetypen (Stage-fanen)' : 'Fra banemal' }) : null), defKey ? h('button.link', { type: 'button', text: 'ⓘ Definisjon', onclick: () => showDefinition(defKey) }) : null));
  if (o.locked) host.append(h('p.notice', { text: o.gen === 'site' ? 'Vollen lages fra banetypen. Endre størrelse og type under Stage-fanen → Bane.' : 'Objektet er låst. Lås opp for å endre plassering eller form.' }));
  if (c.tip) host.append(h('p.tip', { text: c.tip }));
  if (!terrain) {
    host.append(field('Navn / nummer', text(o.label, (v) => upd((x) => (x.label = v.slice(0, 60)), 'label'), { max: 60 })));
    if (o.type !== 'text' && !c.noLabel) host.append(labelBox(o, store, upd));
    host.append(field(c.taskPoint ? 'Hva skal gjøres (vises i briefen)' : 'Forklaring (vises i briefen)', text(o.note, (v) => upd((x) => (x.note = v.slice(0, 300)), 'note'), { area: true, rows: 2, max: 300, placeholder: o.type === 'm72' ? 'F.eks. Ta M72 fra kassen, simuler avfyring mot kjøretøyet.' : c.taskPoint ? 'F.eks. Observer dronen og meld retning.' : '' })));
  }

  if (c.taskPoint) host.append(taskBox(o, upd));
  if (c.scoring) host.append(targetBox(o, store, upd));
  if (c.colors) host.append(colorField(o, upd));
  if (c.variants) host.append(field(c.variantLabel || 'Modell', select(Object.entries(c.variants).map(([k, v]) => [k, v.name]), variantKey(o), (v) => upd((x) => { x.model = v; delete x.w; delete x.d; delete x.h; })), c.variantHint === undefined ? 'Målene følger modellen.' : c.variantHint || undefined));
  if (c.tints) host.append(tintField(o, c, upd));
  if (o.type === 'car' && variantKey(o) === 'amarok') host.append(check('Hardtop (plantopp) over lasteplanet', !o.noCanopy, (v) => upd((x) => (v ? delete x.noCanopy : (x.noCanopy = true)))));
  if (o.type === 'propPistol') { // målene og 2D-symbolet følger valgene
    host.append(field('Sikte', select([['rds', 'Rødpunktsikte'], ['irons', 'Jernsikter']], o.irons ? 'irons' : 'rds', (v) => upd((x) => (v === 'irons' ? (x.irons = true) : delete x.irons)))));
    host.append(check('Lykt under løpet', !o.noLight, (v) => upd((x) => (v ? delete x.noLight : (x.noLight = true)))));
    host.append(check('Sleiden i bakre stilling (låst åpen)', !!o.slideBack, (v) => upd((x) => (v ? (x.slideBack = true) : delete x.slideBack))));
  }
  if (!o.points && (c.scoring || c.noShoot)) { const hold = holderOf(store.stage, o); if (hold) host.append(h('p.measure', { text: `Står i holder ${hold.n} på ${hold.track}.` })); }

  if (o.points) {
    host.append(h('p.measure', { text: fmtLen(o) }));
    if (!terrain && !c.mustClose && !c.noClose && o.points.length >= 3) host.append(check('Lukket figur', o.closed, (v) => upd((x) => (x.closed = v))));
    if (o.type === 'tape') {
      const row = h('div.row');
      row.append(field('Farge', select([['red', 'Rød/hvit'], ['yellow', 'Gul/svart']], o.tapeColor || 'red', (v) => upd((x) => (x.tapeColor = v)))),
        field('Stolper', select([['cone', 'Kjegler (trafikkstolper)'], ['pole', 'Tynne staker'], ['none', 'Ingen']], o.posts || 'cone', (v) => upd((x) => (v === 'cone' ? delete x.posts : (x.posts = v))))));
      host.append(row, h('small.hint', { text: 'Stolper settes i hvert knekkpunkt og på lange strekk. Der det allerede står en kjegle, brukes den.' }));
    }
    if (c.fence) host.append(field('Farge', select([['orange', 'Oransje'], ['black', 'Sort']], o.fenceColor || 'orange', (v) => upd((x) => (x.fenceColor = v)))));
    if (o.type === 'shootLine' || o.type === 'boundary') {
      const linked = store.stage.items.filter((x) => x.guardLine === o.id);
      host.append(h('small.hint', { text: linked.length ? `Gjelder stålmål: ${linked.map((x) => x.label || CATALOG[x.type].name).join(', ')}. Avstanden fra linjen til målene kontrolleres (9.2).` : 'Knytt stålmål til linjen i målets egenskaper («Sikkerhetsavstand»), så kontrolleres 9.2-avstanden fra linjen.' }));
    }
    if (o.type === 'transport') {
      const opts = [['', 'Ingen kobling'], ...store.stage.items.filter((x) => ['ammo', 'sandbag', 'task', 'm72', 'propRifle', 'propPistol', 'drone', 'handGrenade', 'magPistol', 'magRifle'].includes(x.type)).map((x) => [x.id, x.label || CATALOG[x.type].name])];
      host.append(field('Gjenstand som flyttes fra A til B', select(opts, o.carried || '', (v) => upd((x) => (v ? (x.carried = v) : delete x.carried)))));
      host.append(symSizeField(o, upd));
    }
    if (c.supports) host.append(trackBox(o, c, upd));
    if (c.solid || o.type === 'tape' || c.resizable) host.append(dimsBox(o, c, upd));
    host.append(pointsBox(o));
  } else {
    host.append(poseBox(o, c, store, upd));
    if (c.steel) host.append(steelBox(o, c, upd));
    if (c.steel && c.scoring) host.append(guardBox(o, store, upd));
    if (o.type === 'grenadeArea') host.append(grenadeBox(o, upd));
    if (c.panel && o.type !== 'barricade') host.append(panelBox(o, upd));
    if (o.type === 'barricade') host.append(barricadeBox(o, upd));
    if (c.stackable) host.append(field('Antall i høyden', select([['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], String(o.stack || 1), (v) => upd((x) => (x.stack = +v)))));
    if (isNoShoot(o.type)) host.append(nsBox(o, store, upd));
    if (c.moving) {
      const opts = [['', 'Ingen utløser'], ...store.stage.items.filter((x) => x.id !== o.id && !x.points && !CATALOG[x.type].moving).map((x) => [x.id, x.label || CATALOG[x.type].name])];
      host.append(field('Utløses av (vises i briefen)', select(opts, o.link || '', (v) => upd((x) => (v ? (x.link = v) : delete x.link)))));
    }
    if (o.type !== 'grenadeArea') host.append(dimsBox(o, c, upd, store));
    else if (!o.parent) host.append(h('details.box', { open: typeof o.z === 'number' || null }, h('summary', { text: 'Høyde over bakken' }), elevField(o, store, upd)));
  }
  // Knappene for valgt objekt står fast nederst i panelet, også når du ruller.
  host.append(h('div.actions.sticky-actions', {},
    h('button', { type: 'button', text: o.locked ? '🔓 Lås opp' : '🔒 Lås', onclick: () => editor.toggleLock() }),
    !o.points ? h('button', { type: 'button', text: '⇋ Speilvend', disabled: o.locked, onclick: () => editor.mirrorSelected() }) : null,
    h('button', { type: 'button', text: '⧉ Dupliser', onclick: () => editor.duplicate() }),
    h('button.danger', { type: 'button', text: '🗑 Slett', disabled: o.locked, onclick: () => editor.deleteSelected() })));
}

/** Øvelsestypen endres: rifle- og pistolstager låser alle mål til det våpenet. */
function setMode(st, v) {
  st.mode = v;
  for (const o of st.items) if (isScored(o.type)) o.weapon = v === 'combined' ? (o.weapon || 'optional') : v;
}

const MODE_NAME = { rifle: 'riflestage', pistol: 'pistolstage', combined: 'kombinert stage' };

/**
 * Våpen for ett eller flere mål. I en rifle- eller pistolstage er målene låst til det våpenet:
 * velges noe annet, spør vi om øvelsestypen skal endres (til kombinert, eller til det andre våpenet).
 * Gir true når våpenet ble satt.
 */
export async function chooseWeapon(store, ids, v) {
  const mode = store.stage.mode;
  const apply = (st) => { for (const id of ids) { const x = st.items.find((y) => y.id === id); if (x && isScored(x.type)) x.weapon = v; } };
  if (mode === 'combined' || v === mode) { store.mutate(apply); return true; }
  const name = WEAPONS.find(([k]) => k === v)?.[1].toLowerCase() || 'ikke valgt';
  const choices = [['combined', 'Endre til kombinert']];
  // Alle målene til det andre våpenet: da kan stagen like gjerne bli en pistol- eller riflestage.
  const other = (v === 'rifle' || v === 'pistol') && v !== mode ? v : null;
  if (other) choices.push([other, `Endre til ${other}stage (alle mål ${other})`]);
  const pick = await choiceBox(`Dette er en ${MODE_NAME[mode]}, så alle mål skytes med ${mode}. For å velge «${name}» på ${ids.length > 1 ? 'disse målene' : 'dette målet'} må øvelsestypen endres.`, choices, 'Endre øvelsestype?');
  if (!pick) { store.emit('change'); return false; }
  store.mutate((st) => { setMode(st, pick); if (pick === 'combined') apply(st); });
  toast(pick === 'combined' ? 'Øvelsestypen er endret til kombinert.' : `Øvelsestypen er endret til ${pick}. Alle mål skytes med ${pick}.`);
  return true;
}

function targetBox(o, store, upd) {
  const mode = store.stage.mode;
  const box = h('fieldset.box', {}, h('legend', { text: 'Våpen og treffkrav' }));
  box.append(field('Våpen', select(WEAPONS, o.weapon || '', (v) => chooseWeapon(store, [o.id], v))));
  if (mode !== 'combined') box.append(h('small.hint', { text: `Stagen er en ${MODE_NAME[mode]}. Velger du et annet våpen, kan du endre øvelsestypen.` }));
  const row = h('div.row');
  const w = o.weapon;
  const n = (k, l) => field(l, num(o[k], { min: 0, max: 100, step: 1, onchange: (v) => upd((x) => (x[k] = Math.max(0, Math.round(v ?? 0))), k) }));
  if (w === 'rifle' || w === 'both') row.append(n('rifleHits', 'Treff rifle'));
  if (w === 'pistol' || w === 'both') row.append(n('pistolHits', 'Treff pistol'));
  if (w === 'optional') row.append(n('optionalHits', 'Treff (valgfritt våpen)'));
  box.append(row);
  const c = CATALOG[o.type];
  box.append(h('small.hint', { text: c.scoring === 'self' ? 'Stål og selvanvisere må falle for å telle (normalt 1 treff per mål).' : `Papp: minimum ${LIMITS.minPaperHits} treff per figur (5.3). Standard ${defaultHits(o.type)}.` }));
  return box;
}

function poseBox(o, c, store, upd) {
  const box = h('fieldset.box', {}, h('legend', { text: 'Plassering' }));
  if (o.parent) { box.append(h('p.muted', { text: 'Overlegg som følger målet sitt. Dra det sideveis i skissen.' })); return box; }
  const dis = o.locked;
  // Rotasjon: tallfelt og glidebryter som følger hverandre (−180° … 180°, 0 = rett mot skytteren).
  const rot = Math.round(normAngle(o.rot || 0));
  const ri = num(rot, { min: -180, max: 180, step: 1, onchange: (v) => { const a = normAngle(v ?? 0); rs.value = String(Math.round(a)); upd((x) => (x.rot = a)); } });
  const rs = h('input', { type: 'range', min: '-180', max: '180', step: '1' });
  rs.value = String(rot);
  rs.setAttribute('aria-label', 'Rotasjon (glidebryter)');
  rs.addEventListener('input', () => { ri.value = rs.value; upd((x) => (x.rot = normAngle(+rs.value)), 'rotSlider'); });
  ri.disabled = rs.disabled = dis;
  const rid = ri.id = 'f' + Math.random().toString(36).slice(2, 8);
  box.append(h('div.field', {}, h('label', { for: rid, text: 'Rotasjon (°)' }), h('div.rotrow', {}, ri, rs)));
  return box;
}

/** Visningsstørrelsen på sirklene A og B (forflytning) i 2D, i prosent av vanlig størrelse. */
function symSizeField(o, upd) {
  const set = (x, pct) => { const k = Math.min(4, Math.max(.5, pct / 100)); if (k === 1) delete x.symSize; else x.symSize = k; };
  const now = String(Math.round((o.symSize || 1) * 100));
  const ni = num(now, { min: 50, max: 400, step: 10, onchange: (v) => { const p = Math.min(400, Math.max(50, v ?? 100)); ni.value = rs.value = String(p); upd((x) => set(x, p)); } });
  const rs = h('input', { type: 'range', min: '50', max: '400', step: '10', 'aria-label': 'Størrelse på sirklene (glidebryter)' });
  rs.value = now;
  rs.addEventListener('input', () => { ni.value = rs.value; upd((x) => set(x, +rs.value), 'symSize'); });
  ni.id = 'f' + Math.random().toString(36).slice(2, 8);
  return h('div.field', {}, h('label', { for: ni.id, text: 'Størrelse på sirklene A og B (%)' }), h('div.rotrow', {}, ni, rs), h('small.hint', { text: 'Gjelder skissen og utskriften. 100 % er vanlig størrelse.' }));
}

/** Høyde over bakken (underkant). Tomt = automatisk. Står under «Fysiske mål». */
function elevField(o, store, upd) {
  const z = elevation(store.stage, o);
  const zi = num(typeof o.z === 'number' ? o.z : '', { min: 0, max: 30, step: 0.05, onchange: (v) => upd((x) => (v == null ? delete x.z : (x.z = Math.max(0, v)))) });
  zi.placeholder = 'auto (' + z.toFixed(2) + ')';
  zi.disabled = o.locked;
  return field('Høyde over bakken, underkant (m)', zi, 'Tomt = automatisk. Mål på en trekasse løftes opp på den. Utstyr (våpen, magasiner o.l.) legges oppå bord, tønne, skytebukk eller stol.');
}

/** Navnet i skissen: vis eller skjul for dette objektet, og flytt det tilbake etter at det er dratt. */
function labelBox(o, store, upd) {
  const auto = labelShown(store.stage, { ...o, showLabel: undefined }, false);
  const sel = select([['', `Som for typen (${auto ? 'vises' : 'skjult'}) – se Visning ▾`], ['show', 'Vis alltid'], ['hide', 'Skjul']], o.showLabel === true ? 'show' : o.showLabel === false ? 'hide' : '', (v) => upd((x) => { if (v === 'show') x.showLabel = true; else if (v === 'hide') x.showLabel = false; else delete x.showLabel; }));
  const moved = !!(o.labelDx || o.labelDy);
  const wrap = field('Navn i skissen', sel);
  wrap.append(h('small.hint', {}, 'Dra navnet i skissen for å flytte det (objektet blir stående). ',
    moved ? h('button.link', { type: 'button', text: 'Flytt navnet tilbake', onclick: () => upd((x) => { delete x.labelDx; delete x.labelDy; }) }) : null));
  return wrap;
}

/** Liste over alle objektene i stagen (når ingenting er valgt). Klikk velger og viser objektet. */
let listQuery = '';
function objectList(store, editor) {
  const s = store.stage;
  const box = h('div.obj-list');
  const search = h('input', { type: 'search', placeholder: 'Søk i objektene …', 'aria-label': 'Søk i objektene', value: listQuery });
  const body = h('div');
  const render = () => {
    const q = listQuery.trim().toLowerCase();
    body.replaceChildren();
    let n = 0;
    for (const [cat, title] of CATEGORIES) {
      const its = s.items.filter((o) => CATALOG[o.type]?.cat === cat && (!q || [o.label, CATALOG[o.type].name, o.note].join(' ').toLowerCase().includes(q)));
      if (!its.length) continue;
      n += its.length;
      body.append(h('h4', { text: `${title} (${its.length})` }));
      for (const o of its) {
        const c = CATALOG[o.type];
        const name = o.label || c.name;
        const extra = [o.label && o.label !== c.name && !o.label.startsWith(c.name) ? c.name : '', o.layer === 'facility' ? 'banemal' : ''].filter(Boolean).join(' · ');
        const row = h('button.obj-row', { type: 'button', title: 'Velg og vis ' + name, onclick: () => { store.select([o.id]); editor.reveal?.(o.id); } },
          h('span.ic', { html: `<svg viewBox="-50 -50 100 100" aria-hidden="true">${upright(CATALOG[o.type], iconOf(o))}</svg>` }), h('span.nm', { text: (o.locked ? '🔒 ' : '') + name }), extra ? h('small', { text: extra }) : null);
        body.append(row);
      }
    }
    if (!n) body.append(h('p.muted.small', { text: s.items.length ? 'Ingen treff.' : 'Stagen er tom. Klikk eller dra objekter inn fra paletten til venstre.' }));
  };
  search.addEventListener('input', () => { listQuery = search.value; render(); });
  render();
  box.append(h('p.muted.small', { text: 'Velg et objekt i skissen eller i lista. Klikk i lista velger objektet og viser det i skissen.' }), search, body);
  return box;
}

function dimsBox(o, c, upd, store) {
  const d = dims(o);
  const box = h('details.box', { open: (!o.points && !o.parent && typeof o.z === 'number') || null }, h('summary', { text: o.points ? 'Fysiske mål (gjelder både 2D og 3D)' : 'Fysiske mål og høyde over bakken' }));
  if (!o.points && !o.parent && store) box.append(elevField(o, store, upd));
  const row = h('div.row3');
  const mk = (k, l) => { const i = num(+d[k].toFixed(3), { min: 0.01, max: 200, step: 0.01, onchange: (v) => upd((x) => (v == null ? delete x[k] : (x[k] = Math.max(0.01, v)))) }); i.disabled = o.locked; return field(l, i); };
  if (o.points) {
    row.append(mk('d', o.type === 'berm' ? 'Bunnbredde (m)' : o.type === 'holderTrack' ? 'Kassens dybde (m)' : 'Bredde/tykkelse (m)'), mk('h', 'Høyde (m)'));
    if (o.type === 'berm') row.append(mk('top', 'Toppbredde (m)'));
  } else row.append(mk('w', 'Bredde (m)'), mk('d', 'Dybde (m)'), mk('h', 'Høyde (m)'));
  box.append(row, h('button.link', { type: 'button', text: 'Tilbakestill til standardmål', disabled: o.locked, onclick: () => upd((x) => { delete x.w; delete x.d; delete x.h; delete x.top; }) }));
  return box;
}

/** Stålmål: målets egen høyde (stativ/stolpe), og platestørrelse for runde/firkantede plater. */
function steelBox(o, c, upd) {
  const d = dims(o), plate = o.type === 'plate' || o.type === 'square';
  const box = h('fieldset.box', {}, h('legend', { text: 'Stålmålets høyde' }));
  const row = h('div.row');
  const face = Math.min(d.w, d.h * .85);
  const hi = num(+d.h.toFixed(2), { min: 0.2, max: 5, step: 0.05, onchange: (v) => upd((x) => (v == null ? delete x.h : (x.h = Math.max(0.2, Math.min(5, v)))), 'steelH') });
  hi.setAttribute('aria-label', 'Høyde til overkant av målet (m)');
  row.append(field(plate ? 'Overkant plate (m)' : 'Høyde (m)', hi));
  if (plate) {
    const wi = num(+d.w.toFixed(2), { min: 0.1, max: 1.5, step: 0.01, onchange: (v) => upd((x) => { if (v == null) { delete x.w; delete x.d; } else { x.w = Math.max(0.1, Math.min(1.5, v)); x.d = Math.max(x.w, c.d); } }, 'steelW') });
    wi.setAttribute('aria-label', 'Platens størrelse (m)');
    row.append(field(o.type === 'plate' ? 'Diameter (m)' : 'Side (m)', wi));
  }
  for (const el of row.querySelectorAll('input')) el.disabled = o.locked;
  box.append(row);
  const mid = d.h - face / 2;
  box.append(h('small.hint', { text: plate
    ? `Midt på platen: ${mid.toFixed(2)} m over foten. Stolpen blir lengre eller kortere; platen beholder størrelsen. «Høyde over bakken» (under «Fysiske mål») løfter hele målet, f.eks. oppå en voll.`
    : 'Målets egen høyde. «Høyde over bakken» (under «Fysiske mål») løfter hele målet.' }));
  return box;
}

function panelBox(o, upd) {
  const box = h('fieldset.box', {}, h('legend', { text: 'Åpninger' }));
  box.append(field('Type', select([['none', 'Ingen (tett vegg)'], ['window', 'Vindu / luke'], ['door', 'Dør'], ['both', 'Vindu og dør']], o.opening || 'none', (v) => upd((x) => (x.opening = v)))));
  if (o.opening && o.opening !== 'none') {
    const row = h('div.row');
    const mk = (k, l, d) => field(l, num(o[k] ?? d, { step: 0.05, onchange: (v) => upd((x) => (v == null ? delete x[k] : (x[k] = v)), k) }));
    if (o.opening !== 'door') row.append(mk('openW', 'Vindu bredde (m)', 0.5), mk('openH', 'Vindu høyde (m)', 0.5), mk('openZ', 'Vindu underkant (m)', 1.0));
    if (o.opening !== 'both') row.append(mk('openX', 'Sideforskyvning (m)', 0));
    if (o.opening !== 'window') row.append(mk('doorW', 'Dør bredde (m)', 0.8), mk('doorH', 'Dør høyde (m)', 2.0));
    box.append(row);
  }
  box.append(check('«Sky High»: over-/underkant kan ikke brukes (8.7)', o.skyHigh, (v) => upd((x) => (v ? (x.skyHigh = true) : delete x.skyHigh))));
  return box;
}

function barricadeBox(o, upd) {
  const box = h('fieldset.box', {}, h('legend', { text: 'Pålagte åpninger (rød markering)' }));
  const active = new Set(o.openings || []);
  const svg = `<svg viewBox="${BARR_SVG.viewBox}" class="barr-pick"><path d="${BARR_SVG.outline}" fill="#426347" stroke="#233d2a"/>${BARR_OPENINGS.map((op) => `<path data-op="${op.id}" d="${op.d}" fill="${op.hole ? '#fafbf8' : 'none'}" stroke="${active.has(op.id) ? '#e3262e' : '#9fb39f'}" stroke-width="${active.has(op.id) ? 3 : 1.5}"/><path data-op="${op.id}" d="${op.d}" fill="none" stroke="transparent" stroke-width="8"/>`).join('')}</svg>`;
  const pic = h('div', { html: svg });
  pic.addEventListener('click', (e) => { const id = e.target.closest('[data-op]')?.dataset.op; if (id && !o.locked) upd((x) => { const s = new Set(x.openings || []); s.has(id) ? s.delete(id) : s.add(id); x.openings = [...s]; }); });
  box.append(pic, h('div.chips', {}, ...BARR_OPENINGS.map((op) => h('button.chip' + (active.has(op.id) ? '.on' : ''), { type: 'button', text: op.name, disabled: o.locked, onclick: () => upd((x) => { const s = new Set(x.openings || []); s.has(op.id) ? s.delete(op.id) : s.add(op.id); x.openings = [...s]; }) }))));
  box.append(check('«Sky High»: over-/underkant kan ikke brukes (8.7)', o.skyHigh, (v) => upd((x) => (v ? (x.skyHigh = true) : delete x.skyHigh))));
  return box;
}

/** 9.2: stålmålet kan knyttes til en skytelinje/sperrelinje. Da måles minsteavstanden fra linjen. */
function guardBox(o, store, upd) {
  const lines = store.stage.items.filter((x) => x.type === 'shootLine' || x.type === 'boundary');
  const box = h('fieldset.box', {}, h('legend', { text: 'Sikkerhetsavstand (9.2)' }));
  const sel = select([['', 'Fra AO / startposisjon'], ...lines.map((l) => [l.id, 'Fra ' + (l.label || CATALOG[l.type].name)])], lines.some((l) => l.id === o.guardLine) ? o.guardLine : '', (v) => upd((x) => (v ? (x.guardLine = v) : delete x.guardLine)));
  sel.disabled = o.locked;
  box.append(field('Avstanden måles', sel, lines.length ? 'Velg skytelinjen eller sperrelinjen skytteren ikke skal forbi. Kravet er minst 10 m (pistol) og 50 m (rifle) fra linjen til målet.' : 'Tegn en skytelinje eller sperrelinje først, så kan den velges her.'));
  const l = lines.find((x) => x.id === o.guardLine);
  if (l) box.append(h('p.measure', { text: `Avstand fra ${l.label || CATALOG[l.type].name}: ${distToPolyline(pose(store.stage, o), l.points, l.closed).toFixed(1)} m` }));
  return box;
}

/** Øvingsgranatkast: form (rund/oval eller firkantet) og størrelse. */
function grenadeBox(o, upd) {
  const d = dims(o);
  const box = h('fieldset.box', {}, h('legend', { text: 'Målområde' }));
  const shape = select([['round', 'Rund / oval'], ['rect', 'Firkantet']], o.shape === 'rect' ? 'rect' : 'round', (v) => upd((x) => (v === 'rect' ? (x.shape = 'rect') : delete x.shape)));
  shape.disabled = o.locked;
  box.append(field('Form', shape));
  const row = h('div.row');
  const mk = (k, l) => { const i = num(+d[k].toFixed(2), { min: 0.2, max: 30, step: 0.1, onchange: (v) => upd((x) => (v == null ? delete x[k] : (x[k] = clamp(v, 0.2, 30))), k) }); i.disabled = o.locked; return field(l, i); };
  row.append(mk('w', 'Bredde (m)'), mk('d', 'Dybde (m)'));
  box.append(row, h('small.hint', { text: 'Lik bredde og dybde gir sirkel eller kvadrat. Størrelsen kan også dras i hjørnene i skissen.' }));
  return box;
}

/** No Shoot: kryss, tilt, montering (frittstående, uten stativ eller stiftet foran et mål). */
function nsBox(o, store, upd) {
  const box = h('fieldset.box', {}, h('legend', { text: 'No Shoot' }));
  box.append(check('Rødt kryss over figuren', o.cross, (v) => upd((x) => (v ? (x.cross = true) : delete x.cross))));
  box.append(tiltField(o, store, upd));
  const opts = [['', 'Frittstående'], ...store.stage.items.filter((x) => isPaper(x.type) && !x.parent).map((x) => [x.id, 'Stiftet foran ' + (x.label || CATALOG[x.type].name)])];
  const mount = select(opts, o.parent || '', (v) => upd((x, s) => {
    if (v) { x.parent = v; x.ox = 0; delete x.z; }
    else { const p = pose(s, x); x.x = p.x; x.y = p.y; x.rot = p.rot; delete x.parent; delete x.ox; delete x.oz; }
  }));
  mount.disabled = o.locked;
  box.append(field('Montering', mount));
  if (o.parent) {
    const oz = num(o.oz || 0, { min: -1.5, max: 1.5, step: 0.05, onchange: (v) => upd((x) => (v ? (x.oz = clamp(v, -1.5, 1.5)) : delete x.oz)) });
    oz.disabled = o.locked;
    box.append(field('Høyde i forhold til målet (m)', oz, 'Dra NS sideveis i skissen. 0 = samme høyde som målet, + er høyere.'));
  } else {
    box.append(check('Uten stativ (stiftet på en annen figur, vegg e.l.)', o.noStand, (v) => upd((x) => (v ? (x.noStand = true) : delete x.noStand))));
  }
  box.append(h('small.hint', { text: 'NS monteres alltid foran målet (9.5). Minimum 50 % av innersonen bør være synlig.' }));
  return box;
}

const fmtTilt = (v) => (v === 0 ? 'rett' : (v > 0 ? 'mot høyre ' : 'mot venstre ') + Math.abs(v) + '°');

/** Tilt med glidebryter (forhåndsvisning mens man drar, ett angresteg) og hurtigknapper. */
function tiltField(o, store, upd) {
  const t = Math.round(o.tilt || 0);
  const set = (x, v) => (v ? (x.tilt = v) : delete x.tilt);
  const out = h('output', { text: fmtTilt(t) });
  const range = h('input', { type: 'range', min: '-60', max: '60', step: '1', 'aria-label': 'Tilt i grader', disabled: o.locked });
  range.value = String(t);
  range.addEventListener('input', () => {
    const v = +range.value;
    out.textContent = fmtTilt(v);
    store.beginGesture();
    store.preview((s) => set(s.items.find((x) => x.id === o.id), v));
  });
  range.addEventListener('change', () => store.endGesture(true));
  const chips = h('div.chips.tilt', {}, ...[-30, -15, 0, 15, 30].map((v) => h('button.chip' + (v === t ? '.on' : ''), { type: 'button', disabled: o.locked, text: v === 0 ? 'Rett' : (v > 0 ? '↻ ' : '↺ ') + Math.abs(v) + '°', onclick: () => upd((x) => set(x, v)) })));
  return h('div.field', {}, h('label', { text: 'Tilt – skrå figur, sett fra skytteren' }), h('div.range-row', {}, range, out), chips);
}

/** Figurfarge: brun papp (standard) eller grønn. */
/** Oppgavepunkt: valgfritt tidstillegg hvis oppgaven ikke utføres (føres på skåringsskjemaet). */
function taskBox(o, upd) {
  const box = h('fieldset.box', {}, h('legend', { text: 'Oppgave' }));
  const c = CATALOG[o.type];
  if (c.signs) {
    const cur = c.signs.includes(o.sign) ? o.sign : c.sign;
    box.append(field('Tegn på skiltet', h('div.seg', { role: 'group' }, ...c.signs.map((sg) => h('button' + (cur === sg ? '.on' : ''), { type: 'button', 'aria-pressed': String(cur === sg), text: sg === '!' ? '! Utropstegn' : '? Spørsmålstegn', disabled: o.locked, onclick: () => upd((x) => (sg === c.sign ? delete x.sign : (x.sign = sg))) })))));
  }
  const pi = num(o.penalty || '', { min: 0, max: 120, step: 1, onchange: (v) => upd((x) => (v ? (x.penalty = Math.round(clamp(v, 0, 120))) : delete x.penalty), 'penalty') });
  pi.placeholder = 'ingen';
  box.append(field('Tidstillegg hvis ikke utført (s)', pi, o.penalty > 0 ? 'Får egen kolonne på skåringsskjemaet og i skåringen.' : 'Tomt = ingen tillegg. Skriv oppgaven i feltet «Hva skal gjøres» over.'));
  return box;
}

/** Fargevalg for objekter med faste farger (tønne: blå eller hvit). */
function tintField(o, c, upd) {
  const cur = tintOf(o);
  const first = Object.keys(c.tints)[0];
  const seg = h('div.seg', { role: 'group' }, ...Object.entries(c.tints).map(([k, t]) => h('button' + (cur === t ? '.on' : ''), {
    type: 'button', 'aria-pressed': String(cur === t),
    html: `<span class="swatch" style="background:${t.fill}"></span>${esc(t.name)}`,
    onclick: () => upd((x) => (k === first ? delete x.tint : (x.tint = k))),
  })));
  return h('div.field', {}, h('label', { text: 'Farge' }), seg);
}

function colorField(o, upd) {
  const cur = o.color === 'green' ? 'green' : 'brown';
  const seg = h('div.seg', { role: 'group' }, ...[['brown', 'Brun papp'], ['green', 'Grønn']].map(([v, l]) => h('button' + (cur === v ? '.on' : ''), {
    type: 'button', 'aria-pressed': String(cur === v),
    html: `<span class="swatch" style="background:${FIG_COLORS[v].fill}"></span>${l}`,
    onclick: () => upd((x) => (v === 'green' ? (x.color = 'green') : delete x.color)),
  })));
  return h('div.field', {}, h('label', { text: 'Farge på figuren' }), seg);
}

/** Holderen et mål står i (nærmeste blinkholder på trekassen det står på). */
function holderOf(s, o) {
  const t = supportOf(s, o);
  if (!t) return null;
  const p = pose(s, o);
  let best = null, bd = Infinity;
  for (const q of holderPositions(t)) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
  return best && bd < 0.6 ? { n: best.n, track: t.label || CATALOG[t.type].name } : null;
}

/** Trekasse: nummerering, grøft/bakvegg og hvilken side som er forsiden. */
function trackBox(o, c, upd) {
  const box = h('fieldset.box', {}, h('legend', { text: 'Trekasse og blinkholdere' }));
  const mk = (k, l, def, opt, round = false) => {
    const i = num(+(o[k] ?? def).toFixed(2), { ...opt, onchange: (v) => upd((x) => (v == null ? delete x[k] : (x[k] = round ? Math.round(v) : v)), k) });
    i.disabled = o.locked;
    return field(l, i);
  };
  const spacing = o.numSpacing ?? c.numSpacing;
  const custom = Array.isArray(o.holders) && o.holders.length > 0;
  // Jevn fordeling: endring her lager numrene på nytt (egne plasseringer forkastes).
  const even = (k, l, def, opt, round = false) => {
    const i = num(+(o[k] ?? def).toFixed(2), { ...opt, onchange: (v) => upd((x) => { delete x.holders; if (v == null) delete x[k]; else x[k] = round ? Math.round(v) : v; }, k) });
    i.disabled = o.locked;
    return field(l, i);
  };
  const r = h('div.row3');
  r.append(even('numStart', 'Første nummer', c.numStart, { min: 0, max: 9999, step: 1 }, true), even('numSpacing', 'Avstand (m)', spacing, { min: 0, max: 50, step: 0.1 }), even('numOffset', 'Første fra start (m)', spacing / 2, { min: 0, max: 100, step: 0.1 }));
  box.append(r);
  box.append(holderListBox(o, upd, spacing, custom));
  const trench = o.trench || 0;
  const r2 = h('div.row');
  r2.append(mk('trench', 'Grøft bak kassen (m)', 0, { min: 0, max: 10, step: 0.05 }));
  if (trench > 0.05) r2.append(mk('backH', 'Bakveggens høyde (m)', BACK_H, { min: 0.2, max: 10, step: 0.05 }));
  box.append(r2);
  // Vollen bak: bygges langs kassens linje (samme hjørner), mot bakveggen eller helt ned til bakken.
  const modes = [['none', 'Ingen voll (eller egen voll)'], ['wall', trench > 0.05 ? 'Bygger mot bakveggen' : 'Bygger mot kassen'], ['ground', 'Går helt ned til bakken']];
  const ms = select(modes, o.bermMode || 'none', (v) => upd((x) => { if (v === 'none') delete x.bermMode; else x.bermMode = v; }));
  ms.disabled = o.locked;
  box.append(field('Voll bak kassen', ms));
  const B = trackBerm(o);
  if (B) {
    const r3 = h('div.row3');
    r3.append(mk('bermShelf', 'Flatt parti (m)', 2, { min: 0, max: 30, step: 0.1 }), mk('bermH', 'Vollens høyde (m)', 4, { min: 0.3, max: 30, step: 0.1 }), mk('bermTop', 'Toppbredde (m)', 1.6, { min: 0, max: 30, step: 0.1 }));
    box.append(r3, h('small.hint', { text: `Det flate partiet ligger ${B.base.toFixed(2)} m over bakken. Stål og andre mål som settes der (eller i skråningen), får riktig høyde automatisk.` }));
  }
  box.append(check('Snu forsiden (numrene på den andre siden)', o.flip, (v) => upd((x) => (v ? (x.flip = true) : delete x.flip))));
  box.append(h('small.hint', { text: 'Pappfigurer som slippes på trekassen eller i grøfta, settes i holderen rett bak kassen (nærmeste nummer hvis det er innen 0,6 m), med underkant av skiva i høyde med kassen. Bakveggen er 0,7 m høy hvis ikke annet er satt. Avstand 0 = ingen numre.' }));
  return box;
}

// «Fordel jevnt fra nr til nr»: det som er tastet inn (og siste melding) beholdes når panelet tegnes på nytt.
const spreadMemo = new Map();

/** Numrene på kassen, ett og ett: nummer og plassering langs kassen. Kan også dras i skissen. */
function holderListBox(o, upd, spacing, custom) {
  const list = holderList(o), L = trackLength(o);
  const box = h('details.box', { open: custom || null }, h('summary', { text: `Numre og plassering (${list.length})${custom ? ' – tilpasset' : ''}` }));
  // Etter hver endring: sorter etter nummer og fordel ulåste numre jevnt mellom låste.
  const edit = (fn) => upd((x) => { x.holders = holderList(x); fn(x.holders); spreadHolders(x.holders); });
  const locks = list.filter((q) => q.lock).length;
  // Snarvei: fordel jevnt fra nummer x til nummer y (låser endene).
  if (!spreadMemo.has(o.id)) spreadMemo.set(o.id, {});
  const memo = spreadMemo.get(o.id);
  const fx = num(memo.x ?? list[0]?.n ?? 1, { min: 0, max: 9999, step: 1, onchange: () => {} }), fy = num(memo.y ?? list[list.length - 1]?.n ?? 1, { min: 0, max: 9999, step: 1, onchange: () => {} });
  fx.setAttribute('aria-label', 'Fordel fra nummer'); fy.setAttribute('aria-label', 'Fordel til nummer');
  fx.disabled = fy.disabled = o.locked;
  fx.addEventListener('input', () => { memo.x = fx.value; });
  fy.addEventListener('input', () => { memo.y = fy.value; });
  const msg = h('small.hint.spread-msg', { text: memo.msg || '' });
  memo.msg = '';
  const run = () => {
    const x = Math.round(+fx.value), y = Math.round(+fy.value);
    const hs = holderList(o);
    if (!spreadBetween(hs, x, y)) { msg.textContent = `Fant ikke både nummer ${x} og ${y} på kassen.`; return; }
    Object.assign(memo, { x, y, msg: `Nr ${Math.min(x, y)}–${Math.max(x, y)} er fordelt jevnt. ${x} og ${y} er låst (🔒).` });
    edit((cur) => { spreadBetween(cur, x, y); });
  };
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } };
  fx.addEventListener('keydown', enter); fy.addEventListener('keydown', enter);
  const spreadBtn = h('button', { type: 'button', text: 'Fordel jevnt', disabled: o.locked, onclick: run });
  box.append(h('div.spread', {}, h('span', { text: 'Fra nr' }), fx, h('span', { text: 'til nr' }), fy, spreadBtn), msg);
  const tbl = h('div.holders');
  list.forEach((q, i) => {
    const ni = num(q.n, { min: 0, max: 9999, step: 1, onchange: (v) => v != null && edit((hs) => { hs[i].n = Math.round(v); }) });
    // Et nummer som flyttes for hånd, låses (som når det dras i skissen).
    const si = num(+q.s.toFixed(2), { min: 0, max: +L.toFixed(2), step: 0.05, onchange: (v) => v != null && edit((hs) => { Object.assign(hs[i], { s: Math.round(clamp(v, 0, L) * 1000) / 1000, lock: true }); }) });
    ni.disabled = si.disabled = o.locked;
    ni.setAttribute('aria-label', `Nummer ${i + 1}`); si.setAttribute('aria-label', `Plassering for nummer ${q.n} (m)`);
    const lk = h('button.lock' + (q.lock ? '.on' : ''), { type: 'button', text: q.lock ? '🔒' : '🔓', title: q.lock ? `Nummer ${q.n} står fast. Klikk for å låse opp.` : `Lås nummer ${q.n} der det står`, 'aria-pressed': String(!!q.lock), disabled: o.locked,
      onclick: () => edit((hs) => { if (hs[i].lock) delete hs[i].lock; else hs[i].lock = true; }) });
    tbl.append(h('span', { text: 'Nr' }), ni, h('span', { text: 'm' }), si, lk,
      h('button.link', { type: 'button', text: '✕', title: `Fjern nummer ${q.n}`, disabled: o.locked, onclick: () => edit((hs) => { hs.splice(i, 1); }) }));
  });
  box.append(tbl);
  box.append(h('div.row', {},
    h('button', { type: 'button', text: '+ Nummer', disabled: o.locked, onclick: () => edit((hs) => {
      const last = hs[hs.length - 1], step = spacing > 0.2 ? spacing : 2;
      hs.push({ s: Math.round(clamp(last ? last.s + step : step / 2, 0, L) * 1000) / 1000, n: last ? last.n + 1 : 1 });
    }) }),
    locks ? h('button', { type: 'button', text: 'Lås opp alle', disabled: o.locked, onclick: () => edit((hs) => { for (const q of hs) delete q.lock; }) }) : null,
    custom ? h('button', { type: 'button', text: 'Fordel jevnt på nytt', title: 'Hele kassen etter avstand og første nummer (låser og egne plasseringer forkastes)', disabled: o.locked, onclick: () => upd((x) => { delete x.holders; }) }) : null));
  box.append(h('small.hint', { text: 'Låste numre (🔒) står fast, og numrene mellom to låste fordeles jevnt mellom dem. Eksempel: fordel 1–10, så 11–18, så 19–25. Et nummer du drar i skissen eller flytter her, låses. Plassering = meter langs kassen fra første hjørnepunkt. Numrene står på forsiden av kassen i 3D.' }));
  return box;
}

function pointsBox(o) {
  return h('small.hint', { text: `${o.points.length} hjørnepunkter. Dra de blå punktene i skissen. De små firkantene midt på linjene legger til et nytt punkt. Delete fjerner valgt punkt.` });
}

// ---------- Flere objekter valgt ----------
// Små ikoner for justering og fordeling (som i PowerPoint). Strek = linjen objektene justeres mot.
const ALIGN = [
  ['left', 'Juster venstre', '<path d="M3 2V18" stroke="currentColor" stroke-width="1.6"/><rect x="5" y="4" width="11" height="4" rx="1"/><rect x="5" y="11" width="7" height="4" rx="1"/>'],
  ['cx', 'Juster midt (vannrett)', '<path d="M10 1V19" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 1.5"/><rect x="3.5" y="4" width="13" height="4" rx="1"/><rect x="6" y="11" width="8" height="4" rx="1"/>'],
  ['right', 'Juster høyre', '<path d="M17 2V18" stroke="currentColor" stroke-width="1.6"/><rect x="4" y="4" width="11" height="4" rx="1"/><rect x="8" y="11" width="7" height="4" rx="1"/>'],
  ['top', 'Juster topp', '<path d="M2 3H18" stroke="currentColor" stroke-width="1.6"/><rect x="4" y="5" width="4" height="11" rx="1"/><rect x="11" y="5" width="4" height="7" rx="1"/>'],
  ['cy', 'Juster midt (loddrett)', '<path d="M1 10H19" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 1.5"/><rect x="4" y="3.5" width="4" height="13" rx="1"/><rect x="11" y="6" width="4" height="8" rx="1"/>'],
  ['bottom', 'Juster bunn', '<path d="M2 17H18" stroke="currentColor" stroke-width="1.6"/><rect x="4" y="4" width="4" height="11" rx="1"/><rect x="11" y="8" width="4" height="7" rx="1"/>'],
  ['distX', 'Fordel jevnt vannrett', '<rect x="1.5" y="5" width="3.5" height="10" rx="1"/><rect x="8.25" y="5" width="3.5" height="10" rx="1"/><rect x="15" y="5" width="3.5" height="10" rx="1"/><path d="M5.5 18H8M12 18H14.5" stroke="currentColor" stroke-width="1.4"/>'],
  ['distY', 'Fordel jevnt loddrett', '<rect x="5" y="1.5" width="10" height="3.5" rx="1"/><rect x="5" y="8.25" width="10" height="3.5" rx="1"/><rect x="5" y="15" width="10" height="3.5" rx="1"/><path d="M18 5.5V8M18 12V14.5" stroke="currentColor" stroke-width="1.4"/>'],
];
let multiRotMode = 'each';
const MIX = '*';

/**
 * Felles egenskaper for flervalg: en egenskap vises når minst ett av de valgte objektene har den,
 * og endringen gjelder bare objektene som har den. Viser «— ulike —» når verdiene er forskjellige.
 */
function sharedProps(store, items) {
  const s = store.stage, out = [];
  const add = (label, applies, options, get, set) => {
    const its = items.filter(applies);
    if (!its.length) return;
    const vals = new Set(its.map(get));
    const cur = vals.size === 1 ? [...vals][0] : MIX;
    const opts = cur === MIX ? [[MIX, '— ulike —'], ...options] : options;
    const sel = select(opts, cur, (v) => { if (v !== MIX) store.mutate((st) => { for (const o of its) { const x = st.items.find((y) => y.id === o.id); if (x) set(x, v); } }); });
    out.push(field(its.length < items.length ? `${label} (${its.length} av ${items.length})` : label, sel));
  };
  const c = (o) => CATALOG[o.type];
  {
    const its = items.filter((o) => isScored(o.type));
    if (its.length) {
      const vals = new Set(its.map((o) => o.weapon || ''));
      const cur = vals.size === 1 ? [...vals][0] : MIX;
      const sel = select(cur === MIX ? [[MIX, '— ulike —'], ...WEAPONS] : WEAPONS, cur, (v) => { if (v !== MIX) chooseWeapon(store, its.map((o) => o.id), v); });
      out.push(field(its.length < items.length ? `Våpen (${its.length} av ${items.length})` : 'Våpen', sel));
    }
  }
  // Treffkrav per våpen (gjelder målene som skytes med det våpenet).
  const hits = (key, label, ws) => {
    const its = items.filter((o) => isScored(o.type) && ws.includes(o.weapon));
    if (!its.length) return;
    const vals = new Set(its.map((o) => o[key]));
    const i = num(vals.size === 1 ? [...vals][0] : '', { min: 0, max: 100, step: 1, onchange: (v) => { if (v != null) store.mutate((st) => { for (const o of its) { const x = st.items.find((y) => y.id === o.id); if (x) x[key] = Math.max(0, Math.round(v)); } }); } });
    if (vals.size > 1) i.placeholder = 'ulike';
    out.push(field(`${label} (${its.length} mål)`, i));
  };
  hits('rifleHits', 'Treff rifle', ['rifle', 'both']);
  hits('pistolHits', 'Treff pistol', ['pistol', 'both']);
  hits('optionalHits', 'Treff (valgfritt våpen)', ['optional']);
  add('Farge på figuren', (o) => !!c(o).colors, [['brown', 'Brun papp'], ['green', 'Grønn']], (o) => (o.color === 'green' ? 'green' : 'brown'), (x, v) => (v === 'green' ? (x.color = 'green') : delete x.color));
  // Farge, modell og skilt er per objekttype (valgene er forskjellige fra type til type).
  const types = [...new Set(items.map((o) => o.type))];
  for (const t of types) {
    const ct = CATALOG[t];
    if (ct.tints) {
      const first = Object.keys(ct.tints)[0];
      add(`Farge – ${ct.name}`, (o) => o.type === t, Object.entries(ct.tints).map(([k, v]) => [k, v.name]), (o) => Object.keys(ct.tints).find((k) => ct.tints[k] === tintOf(o)) || first, (x, v) => (v === first ? delete x.tint : (x.tint = v)));
    }
    if (ct.variants) add(`${ct.variantLabel || 'Modell'} – ${ct.name}`, (o) => o.type === t, Object.entries(ct.variants).map(([k, v]) => [k, v.name]), (o) => variantKey(o), (x, v) => { x.model = v; delete x.w; delete x.d; delete x.h; });
    if (ct.signs) add(`Tegn på skiltet – ${ct.name}`, (o) => o.type === t, ct.signs.map((sg) => [sg, sg === '!' ? '! Utropstegn' : '? Spørsmålstegn']), (o) => (ct.signs.includes(o.sign) ? o.sign : ct.sign), (x, v) => (v === ct.sign ? delete x.sign : (x.sign = v)));
  }
  add('Pistol: sikte', (o) => o.type === 'propPistol', [['rds', 'Rødpunktsikte'], ['irons', 'Jernsikter']], (o) => (o.irons ? 'irons' : 'rds'), (x, v) => (v === 'irons' ? (x.irons = true) : delete x.irons));
  add('Pistol: lykt', (o) => o.type === 'propPistol', [['1', 'Med lykt'], ['', 'Uten lykt']], (o) => (o.noLight ? '' : '1'), (x, v) => (v ? delete x.noLight : (x.noLight = true)));
  add('Pistol: sleide', (o) => o.type === 'propPistol', [['', 'Fremre stilling'], ['1', 'Bakre stilling (låst åpen)']], (o) => (o.slideBack ? '1' : ''), (x, v) => (v ? (x.slideBack = true) : delete x.slideBack));
  add('No Shoot: rødt kryss', (o) => isNoShoot(o.type), [['', 'Uten kryss'], ['1', 'Med rødt kryss']], (o) => (o.cross ? '1' : ''), (x, v) => (v ? (x.cross = true) : delete x.cross));
  add('Antall i høyden', (o) => !!c(o).stackable, [['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], (o) => String(o.stack || 1), (x, v) => (x.stack = +v));
  add('Sperrebånd: farge', (o) => o.type === 'tape', [['red', 'Rød/hvit'], ['yellow', 'Gul/svart']], (o) => o.tapeColor || 'red', (x, v) => (x.tapeColor = v));
  add('Alpingjerdevegg: farge', (o) => !!c(o).fence, [['orange', 'Oransje'], ['black', 'Sort']], (o) => o.fenceColor || 'orange', (x, v) => (x.fenceColor = v));
  add('Navn i skissen', (o) => o.type !== 'text' && !c(o).noLabel && !(o.type === 'berm' || c(o).supports), [['', 'Som for typen – se Visning ▾'], ['show', 'Vis alltid'], ['hide', 'Skjul']], (o) => (o.showLabel === true ? 'show' : o.showLabel === false ? 'hide' : ''), (x, v) => { if (v === 'show') x.showLabel = true; else if (v === 'hide') x.showLabel = false; else delete x.showLabel; });
  return out;
}

/** Rotasjon for flervalg: hvert objekt for seg (samme vinkel på alle) eller hele utvalget som en gruppe. */
function multiRotBox(store, editor, items, rerender) {
  const box = h('fieldset.box', {}, h('legend', { text: 'Rotasjon' }));
  const free = items.filter((o) => !o.locked && !o.parent);
  const each = free.filter((o) => !o.points);
  const group = multiRotMode === 'group';
  const rots = new Set(each.map((o) => Math.round(normAngle(o.rot || 0))));
  const start = group ? 0 : rots.size === 1 ? [...rots][0] : 0;
  const seg = h('div.seg', { role: 'group' }, ...[['each', 'Hver for seg'], ['group', 'Som gruppe']].map(([k, l]) => h('button' + (multiRotMode === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(multiRotMode === k), text: l, onclick: () => { multiRotMode = k; rerender(); } })));
  const ri = num(start, { min: -180, max: 180, step: 1, onchange: (v) => { if (v == null) return; rs.value = String(Math.round(v)); editor.setRotation(free, v, group); if (group) { ri.value = '0'; rs.value = '0'; } } });
  const rs = h('input', { type: 'range', min: '-180', max: '180', step: '1', 'aria-label': 'Rotasjon for de valgte (glidebryter)' });
  rs.value = String(start);
  if (!group && rots.size > 1) ri.placeholder = 'ulike';
  if (!group && rots.size > 1) ri.value = '';
  let orig = null;
  rs.addEventListener('input', () => {
    if (!orig) orig = JSON.parse(JSON.stringify(store.selected.filter((o) => !o.locked && !o.parent)));
    ri.value = rs.value;
    editor.setRotation(orig, +rs.value, group, true);
  });
  rs.addEventListener('change', () => { store.endGesture(true); orig = null; if (group) { rs.value = '0'; ri.value = '0'; } });
  ri.disabled = rs.disabled = !(group ? free.length : each.length);
  const rid = ri.id = 'f' + Math.random().toString(36).slice(2, 8);
  box.append(seg, h('div.field', {}, h('label', { for: rid, text: group ? 'Roter gruppen (°)' : 'Rotasjon for alle (°)' }), h('div.rotrow', {}, ri, rs)),
    h('small.hint', { text: group ? 'Hele utvalget dreies rundt midten, også linjer. Glidebryteren går tilbake til 0 når du slipper.' : 'Alle de valgte objektene får samme rotasjon (0 = rett mot skytteren). Linjer og låste objekter endres ikke.' }));
  return box;
}

function multiProps(host, store, editor, items) {
  // Oversikt: antall av hver type.
  const counts = new Map();
  for (const o of items) counts.set(o.type, (counts.get(o.type) || 0) + 1);
  const summary = [...counts].map(([t, n]) => `${n} ${lowerName(CATALOG[t].name)}`).join(', ');
  host.append(h('div.multi-head', {}, h('strong', { text: items.length + ' objekter valgt' }), h('small.muted', { text: summary })));
  const locked = items.filter((o) => o.locked).length;
  if (locked) host.append(h('p.notice', { text: `${locked} av dem er låst og flyttes eller roteres ikke.` }));
  // Justering og fordeling som små ikoner.
  host.append(h('div.field', {}, h('label', { text: 'Juster og fordel' }), h('div.icon-row', { role: 'group', 'aria-label': 'Juster og fordel' },
    ...ALIGN.map(([k, l, svg], i) => h('button.icon-btn' + (i === 3 || i === 6 ? '.gap' : ''), { type: 'button', title: l, 'aria-label': l, disabled: (k.startsWith('dist') ? items.length < 3 : false) || null, html: `<svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true">${svg}</svg>`, onclick: () => editor.align(k) })))));
  host.append(multiRotBox(store, editor, items, () => renderProps(host, store, editor)));
  const shared = sharedProps(store, items);
  if (shared.length) host.append(h('fieldset.box', {}, h('legend', { text: 'Felles egenskaper' }), ...shared,
    h('small.hint', { text: 'Endringen gjelder alle de valgte objektene som har egenskapen.' })));
  host.append(h('div.actions.sticky-actions', {},
    h('button', { type: 'button', text: '⇋ Speilvend', onclick: () => editor.mirrorSelected() }),
    h('button', { type: 'button', text: '🔒 Lås/lås opp', onclick: () => editor.toggleLock() }), h('button', { type: 'button', text: '⧉ Dupliser', onclick: () => editor.duplicate() }),
    h('button.danger', { type: 'button', text: '🗑 Slett', onclick: () => editor.deleteSelected() })));
}

function shortcutHelp() {
  const rows = [['Dra', 'Flytt (snapper til hjørner, kanter og rutenett)'], ['Alt + dra', 'Flytt uten snapping'], ['Midtre/høyre mus', 'Panorer (2D)'], ['Rullehjul', 'Zoom (2D) · nærmere/lenger unna (3D)'], ['3D: venstre dra', 'Roter rundt punktet under musa'], ['R / Shift+R', 'Roter ±15°'], ['M', 'Speilvend'], ['L', 'Lås/lås opp'], ['Piltaster', 'Flytt 0,1 m (Shift: 1 m)'], ['Ctrl+C / V / D', 'Kopier / lim inn / dupliser'], ['Ctrl+Z / Y', 'Angre / gjør om'], ['Delete', 'Slett (eller valgt hjørnepunkt)'], ['D', 'Målebånd'], ['S', 'Snapping av/på'], ['Enter / Esc', 'Fullfør / avbryt tegning']];
  return h('details.box', {}, h('summary', { text: 'Hurtigtaster' }), h('table.keys', {}, ...rows.map(([k, v]) => h('tr', {}, h('th', { text: k }), h('td', { text: v })))));
}

// ======================= Stage og brief =======================
export function renderStagePanel(host, store, ctx) {
  const s = store.stage;
  const upd = (fn, key) => store.mutate(fn, key);
  host.replaceChildren();
  const meta = h('fieldset.box', {}, h('legend', { text: 'Stage' }));
  meta.append(field('Navn *', text(s.meta.title, (v) => upd((st) => (st.meta.title = v.slice(0, 120)), 'title'), { max: 120, placeholder: 'Gi stagen et eget navn' })));
  const row2 = h('div.row');
  row2.append(field('Skyteanlegg', text(s.meta.facility, (v) => upd((st) => (st.meta.facility = v.slice(0, 100)), 'fac'), { max: 100 })), field('Bane', text(s.meta.range, (v) => upd((st) => (st.meta.range = v.slice(0, 80)), 'range'), { max: 80 })));
  meta.append(row2);
  // Skytebaneleder (SBL) og assisterende: skrives på briefen og skåringsskjemaet. Forslag fra medlemslisten, eller fritekst.
  const people = h('datalist#sblList');
  ctx?.fillPeople?.(people);
  const sbl = (k, max, ph) => { const i = text(s.meta[k], (v) => upd((st) => (st.meta[k] = v.slice(0, max)), k), { max, placeholder: ph }); i.setAttribute('list', 'sblList'); return i; };
  meta.append(people, h('div.row', {}, field('Skytebaneleder (SBL)', sbl('rso', 80, 'Velg eller skriv navn')), field('Assisterende SBL', sbl('rsoAss', 120, 'Flere skilles med komma'))),
    h('small.hint', { text: 'Skrives på briefen og skåringsskjemaet. Den som tegner en ny stage, står som SBL til du skriver noe annet. Tomme felt tas ikke med.' }));
  const modeSel = select([['rifle', 'Rifle'], ['pistol', 'Pistol'], ['combined', 'Kombinert']], s.mode, (v) => upd((st) => setMode(st, v)));
  meta.append(field('Øvelsestype', modeSel));
  host.append(meta);

  const brief = h('fieldset.box', {}, h('legend', { text: 'Beskrivelse av øvelsen (8.14)' }));
  for (const [k, label, hint, optional] of BRIEF_FIELDS) {
    if (k === 'targets') {
      brief.append(h('div.field', {}, h('label', { text: label }), h('p.auto', { text: targetSummaryText(s) }), text(s.brief.targets, (v) => upd((st) => (st.brief.targets = v), 'b' + k), { area: true, rows: 2, placeholder: 'Tillegg (valgfritt)' })));
      continue;
    }
    brief.append(field(label + (optional ? '' : ' *'), text(s.brief[k], (v) => upd((st) => (st.brief[k] = v), 'b' + k), { area: true, rows: k === 'angles' ? 4 : 2, placeholder: hint })));
  }
  brief.append(field('Rekkefølgekrav', text(s.brief.sequence, (v) => upd((st) => (st.brief.sequence = v), 'bseq'), { area: true, rows: 2, placeholder: 'Oppgaver eller mål som skal skytes i bestemt rekkefølge, f.eks. T1–T3 før T4.' })));
  brief.append(field('Gjennomføring / stagebrief', text(s.brief.extra, (v) => upd((st) => (st.brief.extra = v), 'bext'), { area: true, rows: 4, placeholder: 'Beskrivelse av hendelse og brief til gjennomføring av stagen' })));
  brief.append(h('button.link', { type: 'button', text: 'Sett inn eksempelbrief fra reglementet', onclick: () => insertExample(store) }));
  host.append(brief);

  const rules = h('fieldset.box', {}, h('legend', { text: 'Magasiner (8.12 / 2.3)' }));
  host.insertBefore(laneBox(s, store, ctx), brief);
  const r2 = h('div.row');
  r2.append(field('Magasiner rifle', num(s.rules.magsRifle ?? '', { min: 0, max: 20, step: 1, onchange: (v) => upd((st) => (st.rules.magsRifle = v)) })), field('Magasiner pistol', num(s.rules.magsPistol ?? '', { min: 0, max: 20, step: 1, onchange: (v) => upd((st) => (st.rules.magsPistol = v)) })));
  rules.append(r2, check('Tvungent magasinbytte', s.rules.forcedMagChange, (v) => upd((st) => (st.rules.forcedMagChange = v))), check('Alle magasiner skal medbringes', s.rules.allMagsCarried, (v) => upd((st) => (st.rules.allMagsCarried = v))));
  // Teksten om magasinbytte står sammen med avkrysningene (den skrives i briefen).
  rules.append(field('Magasinbytte / begrensninger (tekst i briefen)', text(s.brief.magazine, (v) => upd((st) => (st.brief.magazine = v), 'bmag'), { area: true, rows: 2, placeholder: 'F.eks. Minst ett magasinbytte før T5. Maks 10 skudd i hvert magasin.' })));
  host.append(rules);
  // Rutenett, navn i skissen, symbol- og tekststørrelse ligger i verktøylinja: «Visning ▾».
}

const LAYOUT_SHORT = { none: 'Ingen voll', straight: 'Rett', 'L-left': 'L venstre', 'L-right': 'L høyre', U: 'Hestesko' };

/** Liten skisse av banetypen: baneområdet med voll bak og eventuelt på sidene. */
export function layoutThumb(v) {
  const L = v === 'L-left' || v === 'U', R = v === 'L-right' || v === 'U';
  const pts = [...(L ? ['9 42'] : []), '9 9', '51 9', ...(R ? ['51 42'] : [])];
  const berm = v === 'none' ? '' : `<path d="M${pts.join('L')}" fill="none" stroke="#8d8a82" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M${pts.join('L')}" fill="none" stroke="#a9a59b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg viewBox="0 0 60 50" aria-hidden="true"><rect x="9" y="9" width="42" height="34" fill="#f3f5ef" stroke="#b7c3bd" stroke-dasharray="3 2"/>${berm}<path d="M30 40l-4.5 7h9z" fill="#187d61"/></svg>`;
}

/** Bane: størrelse og type (rett, L, hestesko) – eller en banemal. */
function laneBox(s, store, ctx) {
  const box = h('fieldset.box.lane', {}, h('legend', { text: 'Bane' }));
  const change = (fn) => { store.mutate((st) => { fn(st); applySite(st); }); ctx?.onSiteChanged?.(); };
  const pick = h('div.layout-pick', { role: 'group', 'aria-label': 'Banetype' }, ...LAYOUTS.map(([v, l]) => h('button' + ((s.site.layout || 'none') === v ? '.on' : ''), {
    type: 'button', title: l, 'aria-pressed': String((s.site.layout || 'none') === v),
    html: layoutThumb(v) + `<span>${esc(LAYOUT_SHORT[v])}</span>`,
    onclick: async () => {
      if (v !== 'none' && hasTemplateLayer(s) && !(await confirmBox('Stagen bygger på en banemal som har egne voller. Vil du legge til en generert voll i tillegg?', 'Legg til voll'))) return;
      change((st) => (st.site.layout = v));
    },
  })));
  // Bygger stagen på en banemal, vises banemalen i stedet for banetypene (der ville «Ingen voll» stått markert).
  if (s.facility && (s.site.layout || 'none') === 'none' && !laneShowTypes.has(s.facility.id)) {
    box.append(h('div.field', {}, h('label', { text: 'Banemal' }), h('div.fac-note', {},
      h('span', {}, '🏗 Bygger på banemalen ', h('strong', { text: s.facility.name || 'banemal' }), '. Voll, trekasse og andre faste ting kommer fra banemalen og er låst. Bredde og dybde gjelder området foran.'),
      h('button.link', { type: 'button', text: 'Legg til en generert voll i tillegg …', onclick: () => { laneShowTypes.add(s.facility.id); store.emit('change'); } }))));
  } else box.append(h('div.field', {}, h('label', { text: 'Banetype' }), pick));
  const row = h('div.row3');
  row.append(
    field('Bredde (m)', num(s.site.width, { min: 5, max: 500, step: 1, onchange: (v) => change((st) => (st.site.width = clamp(v ?? 30, 5, 500))) })),
    field('Dybde (m)', num(s.site.depth, { min: 5, max: 500, step: 1, onchange: (v) => change((st) => (st.site.depth = clamp(v ?? 30, 5, 500))) })),
  );
  if ((s.site.layout || 'none') !== 'none') {
    const sec = bermSection(s.site.bermH || 3);
    row.append(field('Vollhøyde (m)', num(s.site.bermH || 3, { min: 1, max: 12, step: 0.5, onchange: (v) => change((st) => (st.site.bermH = clamp(v ?? 3, 1, 12))) }), `Bunn ${sec.d} m, topp ${sec.top} m`));
  }
  box.append(row);
  box.append(h('small.hint', { text: 'Bredde og dybde er baneområdet foran vollen. Skytteren står normalt nederst, vollen er bak målene.' }));
  if (s.facility && box.querySelector('.layout-pick')) box.append(h('p.muted', { text: `Bygger på banemal: ${s.facility.name}` }));
  return box;
}
// Banemaler der brukeren har bedt om å se banetypene likevel (for å legge til en generert voll).
const laneShowTypes = new Set();

function insertExample(store) {
  store.mutate((st) => {
    const b = st.brief;
    b.angles ||= 'Sikkerhetsvinkel VENSTRE: rødt merke. HØYRE: rødt merke.\nAlle skudd skal gå i voll/kulefang.';
    b.area ||= 'Startposisjon er hvor som helst innenfor AO, som er avgrenset med lekter/merkebånd på bakken (skal demonstreres/vises).';
    b.signals ||= 'Start på signal – stopp ved siste skudd.';
    b.start ||= 'Stående ferdigstilling.';
    b.weapon ||= st.mode === 'combined' ? 'Rifle ladd og sikret, pistol halvladd i hylster.' : st.mode === 'rifle' ? 'Rifle ladd og sikret.' : 'Pistol ladd i hylster.';
  });
  toast('Tomme felt er fylt med eksempeltekst fra reglementet (12). Tilpass til stagen.');
}

// ======================= Regelkontroll =======================
export function renderChecks(host, store, badge) {
  // Advarsler og info kan ignoreres når de er vurdert (lagres i stagen). Feil kan ikke ignoreres.
  const all = checkStage(store.stage), ign = new Set(store.stage.ignored || []);
  const isIgnored = (r) => r.level !== 'error' && ign.has(checkKey(r));
  const res = all.filter((r) => !isIgnored(r)), hidden = all.filter(isIgnored);
  const errors = res.filter((r) => r.level === 'error').length, warns = res.filter((r) => r.level === 'warn').length;
  const setIgnored = (r, on) => store.mutate((s) => {
    const live = new Set(all.map(checkKey)); // rydd bort nøkler for funn som ikke finnes lenger
    const keep = (s.ignored || []).filter((k) => live.has(k) && k !== checkKey(r));
    s.ignored = on ? [...keep, checkKey(r)] : keep;
  });
  if (badge) { badge.textContent = errors + warns || '✓'; badge.className = 'badge ' + (errors ? 'err' : warns ? 'warn' : 'ok'); }
  host.replaceChildren();
  host.append(h('p.muted', { text: 'Kontroll mot Skytereglement for NROF 2026, del II nivå 3. Kontrollen er en hjelp – stevneleder godkjenner øvelsen (8.2).' }));
  const item = (r, ignored) => {
    const li = h('li.' + r.level, {}, h('span.lvl', { text: r.level === 'error' ? 'Feil' : r.level === 'warn' ? 'Sjekk' : 'Info' }), h('span.txt', { text: r.text }), h('span.ref', { text: r.ref + (RULE_REFS[r.ref] ? ' ' + RULE_REFS[r.ref] : '') }));
    if (r.level !== 'error') li.append(h('button.link.ign', { type: 'button', text: ignored ? 'Gjenopprett' : 'Ignorer', title: ignored ? 'Vis funnet som avvik igjen' : 'Vurdert og OK – skjul funnet', onclick: (e) => { e.stopPropagation(); setIgnored(r, !ignored); } }));
    if (r.ids.length) { li.classList.add('clickable'); li.addEventListener('click', () => store.select(r.ids)); }
    return li;
  };
  if (!res.length) host.append(h('p.ok', { text: hidden.length ? 'Ingen avvik utenom de ignorerte.' : 'Ingen avvik funnet.' }));
  else host.append(h('ul.checks', {}, ...res.map((r) => item(r, false))));
  if (hidden.length) host.append(h('details.box.ignored', {}, h('summary', { text: `Ignorerte (${hidden.length})` }), h('ul.checks', {}, ...hidden.map((r) => item(r, true)))));
}

// ======================= Måloversikt =======================
export function renderTargets(host, store) {
  const s = store.stage;
  const t = totals(s);
  host.replaceChildren();
  host.append(h('div.totals', {}, ...[['Rifle', t.rifle, LIMITS.maxRifleShots], ['Pistol', t.pistol, LIMITS.maxPistolShots], ['Valgfritt', t.optional], ['Totalt', t.total]].filter(([l, v]) => l !== 'Valgfritt' || v).map(([l, v, max]) => h('div.tot' + (max && v > max ? '.over' : ''), {}, h('span', { text: l }), h('strong', { text: String(v) }), max ? h('small', { text: 'maks ' + max }) : null))));
  const rows = s.items.filter((o) => isScored(o.type) || isNoShoot(o.type));
  if (!rows.length) { host.append(h('p.muted', { text: 'Ingen mål ennå.' })); return; }
  const tbl = h('table.data', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Mål' }), h('th', { text: 'Type' }), h('th', { text: 'Våpen' }), h('th', { text: 'Treff' }))));
  const body = h('tbody');
  for (const o of rows) {
    const c = CATALOG[o.type];
    const tr = h('tr', { onclick: (e) => { if (!e.target.closest('select,input')) store.select([o.id]); } });
    tr.append(h('td', { text: o.label }), h('td', { text: c.name + (o.parent ? ' (overlegg)' : '') }));
    if (!c.scoring) { tr.append(h('td', { text: '—' }), h('td', { text: 'Ikke skyt' })); body.append(tr); continue; }
    const wsel = select(WEAPONS, o.weapon || '', (v) => chooseWeapon(store, [o.id], v));
    tr.append(h('td', {}, wsel));
    const key = o.weapon === 'pistol' ? 'pistolHits' : o.weapon === 'optional' ? 'optionalHits' : 'rifleHits';
    const hits = num(o[key], { min: 0, max: 100, step: 1, onchange: (v) => store.mutate((st) => { const it = st.items.find((x) => x.id === o.id); it[key] = Math.max(0, Math.round(v ?? 0)); }) });
    tr.append(h('td', {}, hits, o.weapon === 'both' ? h('small', { text: ` + pistol ${o.pistolHits}` }) : null));
    body.append(tr);
  }
  tbl.append(body);
  host.append(tbl);
}
