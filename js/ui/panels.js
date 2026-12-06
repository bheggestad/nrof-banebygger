// Sidepaneler: palett, egenskaper, stage/brief, regelkontroll og måloversikt.
import { CATALOG, CATEGORIES, DEFINITIONS, DEF_FOR_TYPE, dims, isScored, isNoShoot, isPaper, defaultHits } from '../core/catalog.js';
import { BRIEF_FIELDS, totals, targetSummaryText, pose, elevation, makeItem } from '../core/stage.js';
import { checkStage, RULE_REFS, LIMITS } from '../core/rules.js';
import { BARR_OPENINGS, BARR_SVG } from '../core/shapes.js';
import { normAngle } from '../core/geometry.js';
import { h, esc, $, modal, toast } from './dom.js';
import { fmtLen } from '../editor.js';

const WEAPONS = [['rifle', 'Rifle'], ['pistol', 'Pistol'], ['both', 'Rifle og pistol'], ['optional', 'Valgfritt våpen'], ['', 'Ikke valgt']];

// ======================= Palett =======================
export function buildPalette(host, editor) {
  const search = h('input.search', { type: 'search', placeholder: 'Søk objekt …', 'aria-label': 'Søk i objekter' });
  const list = h('div.palette-list');
  host.replaceChildren(search, list);
  const render = () => {
    const q = search.value.trim().toLowerCase();
    list.replaceChildren();
    for (const [cat, title] of CATEGORIES) {
      const types = Object.entries(CATALOG).filter(([k, c]) => c.cat === cat && (!q || c.name.toLowerCase().includes(q)));
      if (!types.length) continue;
      const det = h('details.pal-group', { open: !['anlegg', 'oppgave'].includes(cat) || !!q }, h('summary', { text: title }));
      const grid = h('div.pal-grid');
      for (const [type, c] of types) {
        const b = h('button.pal', { type: 'button', draggable: 'true', title: c.name + (c.kind === 'line' ? ' – klikk for å tegne' : ' – klikk og plasser, eller dra inn'), html: `<svg viewBox="-50 -50 100 100" aria-hidden="true">${c.icon}</svg><span>${esc(c.name)}</span>` });
        b.addEventListener('click', () => (c.kind === 'line' ? editor.startDraw(type) : editor.startPlace(type)));
        b.addEventListener('dragstart', (e) => { e.dataTransfer.setData('application/x-nrof-type', type); e.dataTransfer.effectAllowed = 'copy'; });
        grid.append(b);
      }
      det.append(grid);
      list.append(det);
    }
  };
  search.addEventListener('input', render);
  render();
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
    host.append(h('p.muted.pad', { text: 'Velg et objekt i skissen for å se og endre egenskapene. Tips: dra objekter inn fra paletten, eller klikk en linjetype for å tegne.' }));
    host.append(shortcutHelp());
    return;
  }
  if (items.length > 1) return multiProps(host, store, editor, items);
  const o = items[0];
  const c = CATALOG[o.type];
  const upd = (fn, key) => store.mutate((s) => fn(s.items.find((x) => x.id === o.id), s), key ? o.id + key : null);
  const defKey = DEF_FOR_TYPE[o.type];
  host.append(h('div.props-head', {}, h('div.pal-mini', { html: `<svg viewBox="-50 -50 100 100">${c.icon}</svg>` }), h('div', {}, h('strong', { text: c.name }), o.layer === 'facility' ? h('div.badge', { text: 'Fra anleggsmal' }) : null), defKey ? h('button.link', { type: 'button', text: 'ⓘ Definisjon', onclick: () => showDefinition(defKey) }) : null));
  if (o.locked) host.append(h('p.notice', { text: 'Objektet er låst. Lås opp for å endre plassering eller form.' }));
  host.append(field('Navn / nummer', text(o.label, (v) => upd((x) => (x.label = v.slice(0, 60)), 'label'), { max: 60 })));
  host.append(field('Forklaring (vises i briefen)', text(o.note, (v) => upd((x) => (x.note = v.slice(0, 300)), 'note'), { area: true, rows: 2, max: 300 })));

  if (c.scoring) host.append(targetBox(o, store, upd));

  if (o.points) {
    host.append(h('p.measure', { text: fmtLen(o) }));
    if (!c.mustClose && !c.noClose && o.points.length >= 3) host.append(check('Lukket figur', o.closed, (v) => upd((x) => (x.closed = v))));
    if (o.type === 'tape') host.append(field('Farge', select([['red', 'Rød/hvit'], ['yellow', 'Gul/svart']], o.tapeColor || 'red', (v) => upd((x) => (x.tapeColor = v)))));
    if (o.type === 'transport') {
      const opts = [['', 'Ingen kobling'], ...store.stage.items.filter((x) => ['ammo', 'sandbag', 'task', 'propRifle', 'propPistol', 'm72', 'drone', 'handGrenade', 'magPistol', 'magRifle'].includes(x.type)).map((x) => [x.id, x.label || CATALOG[x.type].name])];
      host.append(field('Gjenstand som flyttes fra A til B', select(opts, o.carried || '', (v) => upd((x) => (v ? (x.carried = v) : delete x.carried)))));
    }
    if (c.solid || o.type === 'tape' || c.resizable) host.append(dimsBox(o, c, upd));
    host.append(pointsBox(o, store));
  } else {
    host.append(poseBox(o, c, store, upd));
    if (c.panel) host.append(panelBox(o, upd));
    if (o.type === 'barricade') host.append(barricadeBox(o, upd));
    if (c.stackable) host.append(field('Antall i høyden', select([['1', '1'], ['2', '2'], ['3', '3'], ['4', '4']], String(o.stack || 1), (v) => upd((x) => (x.stack = +v)))));
    if (isNoShoot(o.type)) host.append(overlayBox(o, store, upd));
    if (c.moving) {
      const opts = [['', 'Ingen utløser'], ...store.stage.items.filter((x) => x.id !== o.id && !x.points && !CATALOG[x.type].moving).map((x) => [x.id, x.label || CATALOG[x.type].name])];
      host.append(field('Utløses av (vises i briefen)', select(opts, o.link || '', (v) => upd((x) => (v ? (x.link = v) : delete x.link)))));
    }
    host.append(dimsBox(o, c, upd));
  }
  host.append(h('div.actions', {},
    h('button', { type: 'button', text: o.locked ? '🔓 Lås opp' : '🔒 Lås', onclick: () => editor.toggleLock() }),
    !o.points ? h('button', { type: 'button', text: '⇋ Speilvend', disabled: o.locked, onclick: () => editor.mirrorSelected() }) : null,
    h('button', { type: 'button', text: '⧉ Dupliser', onclick: () => editor.duplicate() }),
    h('button.danger', { type: 'button', text: '🗑 Slett', disabled: o.locked, onclick: () => editor.deleteSelected() })));
}

function targetBox(o, store, upd) {
  const mode = store.stage.mode;
  const box = h('fieldset.box', {}, h('legend', { text: 'Våpen og treffkrav' }));
  if (mode === 'combined') box.append(field('Våpen', select(WEAPONS, o.weapon || '', (v) => upd((x) => (x.weapon = v)))));
  else box.append(h('p.muted', { text: 'Våpen: ' + (mode === 'rifle' ? 'rifle' : 'pistol') + ' (fra øvelsestypen).' }));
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
  const row = h('div.row3');
  const xi = num(+o.x.toFixed(3), { step: 0.05, onchange: (v) => upd((x) => (x.x = v ?? x.x)) }), yi = num(+o.y.toFixed(3), { step: 0.05, onchange: (v) => upd((x) => (x.y = v ?? x.y)) }), ri = num(o.rot || 0, { step: 1, onchange: (v) => upd((x) => (x.rot = normAngle(v ?? 0))) });
  for (const i of [xi, yi, ri]) i.disabled = dis;
  row.append(field('X (m)', xi), field('Y (m)', yi), field('Rotasjon (°)', ri));
  box.append(row);
  const z = elevation(store.stage, o);
  const zi = num(typeof o.z === 'number' ? o.z : '', { min: 0, max: 30, step: 0.05, onchange: (v) => upd((x) => (v == null ? delete x.z : (x.z = Math.max(0, v)))) });
  zi.placeholder = 'auto (' + z.toFixed(2) + ')';
  zi.disabled = dis;
  box.append(field('Høyde over bakken, underkant (m)', zi, 'Tomt = automatisk. Mål på en trekasse løftes opp på den.'));
  return box;
}

function dimsBox(o, c, upd) {
  const d = dims(o);
  const box = h('details.box', {}, h('summary', { text: 'Fysiske mål (gjelder både 2D og 3D)' }));
  const row = h('div.row3');
  const mk = (k, l) => { const i = num(+d[k].toFixed(3), { min: 0.01, max: 200, step: 0.01, onchange: (v) => upd((x) => (v == null ? delete x[k] : (x[k] = Math.max(0.01, v)))) }); i.disabled = o.locked; return field(l, i); };
  if (o.points) {
    row.append(mk('d', c.type === 'berm' || o.type === 'berm' ? 'Bunnbredde (m)' : 'Bredde/tykkelse (m)'), mk('h', 'Høyde (m)'));
    if (o.type === 'berm') row.append(mk('top', 'Toppbredde (m)'));
  } else row.append(mk('w', 'Bredde (m)'), mk('d', 'Dybde (m)'), mk('h', 'Høyde (m)'));
  box.append(row, h('button.link', { type: 'button', text: 'Tilbakestill til standardmål', disabled: o.locked, onclick: () => upd((x) => { delete x.w; delete x.d; delete x.h; delete x.top; }) }));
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
  return box;
}

function overlayBox(o, store, upd) {
  const opts = [['', 'Frittstående'], ...store.stage.items.filter((x) => isPaper(x.type) && !x.parent).map((x) => [x.id, 'Foran ' + (x.label || CATALOG[x.type].name)])];
  const box = h('fieldset.box', {}, h('legend', { text: 'Overlegg' }));
  box.append(field('No Shoot delvis foran mål', select(opts, o.parent || '', (v) => upd((x, s) => {
    if (v) { x.parent = v; x.ox = 0; }
    else { const p = pose(s, x); x.x = p.x; x.y = p.y; x.rot = p.rot; delete x.parent; delete x.ox; }
  }))));
  box.append(h('small.hint', { text: 'NS monteres alltid foran målet (9.5). Minimum 50 % av innersonen bør være synlig.' }));
  return box;
}

function pointsBox(o, store) {
  const box = h('details.box', {}, h('summary', { text: `Hjørnepunkter (${o.points.length})` }));
  const tbl = h('div.points');
  o.points.forEach((p, i) => {
    const mk = (k) => num(+p[k].toFixed(3), { step: 0.05, onchange: (v) => store.mutate((s) => { s.items.find((x) => x.id === o.id).points[i][k] = v ?? p[k]; }) });
    const xi = mk('x'), yi = mk('y');
    xi.disabled = yi.disabled = o.locked;
    tbl.append(h('span', { text: String(i + 1) }), xi, yi, h('button.icon', { type: 'button', title: 'Fjern punkt', text: '✕', disabled: o.locked || o.points.length <= (o.closed ? 3 : 2), onclick: () => store.mutate((s) => s.items.find((x) => x.id === o.id).points.splice(i, 1)) }));
  });
  box.append(tbl, h('small.hint', { text: 'Dra de blå punktene i skissen. De små firkantene midt på linjene legger til et nytt punkt. Delete fjerner valgt punkt.' }));
  return box;
}

function multiProps(host, store, editor, items) {
  host.append(h('p', {}, h('strong', { text: items.length + ' objekter valgt' })));
  const scored = items.filter((o) => isScored(o.type));
  if (scored.length && store.stage.mode === 'combined') {
    host.append(field('Sett våpen på alle valgte mål', select([['-', '—'], ...WEAPONS], '-', (v) => { if (v !== '-') store.mutate((s) => { for (const o of scored) s.items.find((x) => x.id === o.id).weapon = v; }); })));
  }
  host.append(h('div.actions', {},
    h('button', { type: 'button', text: 'Juster venstre', onclick: () => editor.align('left') }), h('button', { type: 'button', text: 'Juster midt (x)', onclick: () => editor.align('cx') }), h('button', { type: 'button', text: 'Juster høyre', onclick: () => editor.align('right') }),
    h('button', { type: 'button', text: 'Juster topp', onclick: () => editor.align('top') }), h('button', { type: 'button', text: 'Juster midt (y)', onclick: () => editor.align('cy') }), h('button', { type: 'button', text: 'Juster bunn', onclick: () => editor.align('bottom') }),
    h('button', { type: 'button', text: 'Fordel jevnt (x)', onclick: () => editor.align('distX') }), h('button', { type: 'button', text: 'Fordel jevnt (y)', onclick: () => editor.align('distY') })));
  host.append(h('div.actions', {},
    h('button', { type: 'button', text: '↻ Roter 15°', onclick: () => editor.rotateSelected(15) }), h('button', { type: 'button', text: '⇋ Speilvend', onclick: () => editor.mirrorSelected() }),
    h('button', { type: 'button', text: '🔒 Lås/lås opp', onclick: () => editor.toggleLock() }), h('button', { type: 'button', text: '⧉ Dupliser', onclick: () => editor.duplicate() }),
    h('button.danger', { type: 'button', text: '🗑 Slett', onclick: () => editor.deleteSelected() })));
}

function shortcutHelp() {
  const rows = [['Dra', 'Flytt (snapper til hjørner, kanter og rutenett)'], ['Alt + dra', 'Flytt uten snapping'], ['Høyre/midtre museknapp', 'Panorer'], ['Rullehjul', 'Zoom'], ['R / Shift+R', 'Roter ±15°'], ['M', 'Speilvend'], ['L', 'Lås/lås opp'], ['Piltaster', 'Flytt 0,1 m (Shift: 1 m)'], ['Ctrl+C / V / D', 'Kopier / lim inn / dupliser'], ['Ctrl+Z / Y', 'Angre / gjør om'], ['Delete', 'Slett (eller valgt hjørnepunkt)'], ['D', 'Målebånd'], ['S', 'Snapping av/på'], ['Enter / Esc', 'Fullfør / avbryt tegning']];
  return h('details.box', {}, h('summary', { text: 'Hurtigtaster' }), h('table.keys', {}, ...rows.map(([k, v]) => h('tr', {}, h('th', { text: k }), h('td', { text: v })))));
}

// ======================= Stage og brief =======================
export function renderStagePanel(host, store, ctx) {
  const s = store.stage;
  const upd = (fn, key) => store.mutate(fn, key);
  host.replaceChildren();
  const meta = h('fieldset.box', {}, h('legend', { text: 'Stage' }));
  const row = h('div.row');
  row.append(field('Navn *', text(s.meta.title, (v) => upd((st) => (st.meta.title = v.slice(0, 120)), 'title'), { max: 120, placeholder: 'Gi stagen et eget navn' })), field('Nr.', text(s.meta.stageNo, (v) => upd((st) => (st.meta.stageNo = v.slice(0, 20)), 'no'), { max: 20 })));
  meta.append(row);
  const row2 = h('div.row');
  row2.append(field('Skyteanlegg', text(s.meta.facility, (v) => upd((st) => (st.meta.facility = v.slice(0, 100)), 'fac'), { max: 100 })), field('Bane', text(s.meta.range, (v) => upd((st) => (st.meta.range = v.slice(0, 80)), 'range'), { max: 80 })));
  meta.append(row2);
  if (s.facility) meta.append(h('p.muted', { text: `Bygger på anleggsmal: ${s.facility.name}` }));
  meta.append(field('Kort beskrivelse', text(s.meta.description, (v) => upd((st) => (st.meta.description = v.slice(0, 1500)), 'desc'), { area: true, rows: 2, max: 1500 })));
  meta.append(field('Emneknagger (komma mellom)', text(s.meta.tags.join(', '), (v) => upd((st) => (st.meta.tags = v.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 20)), 'tags'), { max: 800 })));
  const modeSel = select([['rifle', 'Rifle'], ['pistol', 'Pistol'], ['combined', 'Kombinert (rifle før pistol)']], s.mode, (v) => upd((st) => {
    st.mode = v;
    for (const o of st.items) if (isScored(o.type)) o.weapon = v === 'combined' ? (o.weapon || 'optional') : v;
  }));
  meta.append(field('Øvelsestype', modeSel));
  host.append(meta);

  const brief = h('fieldset.box', {}, h('legend', { text: 'Beskrivelse av øvelsen (8.14)' }));
  for (const [k, label, hint] of BRIEF_FIELDS) {
    if (k === 'targets') {
      brief.append(h('div.field', {}, h('label', { text: label }), h('p.auto', { text: targetSummaryText(s) }), text(s.brief.targets, (v) => upd((st) => (st.brief.targets = v), 'b' + k), { area: true, rows: 2, placeholder: 'Tillegg (valgfritt)' })));
      continue;
    }
    brief.append(field(label + ' *', text(s.brief[k], (v) => upd((st) => (st.brief[k] = v), 'b' + k), { area: true, rows: k === 'angles' ? 4 : 2, placeholder: hint })));
  }
  brief.append(field('Rekkefølgekrav', text(s.brief.sequence, (v) => upd((st) => (st.brief.sequence = v), 'bseq'), { area: true, rows: 2, placeholder: s.mode === 'combined' ? 'Rifle før pistol. Angi eventuelt hvor overgangen skal skje.' : 'Fritekst' })));
  brief.append(field('Magasinbytte / begrensninger', text(s.brief.magazine, (v) => upd((st) => (st.brief.magazine = v), 'bmag'), { area: true, rows: 2 })));
  brief.append(field('Gjennomføring / øvrige opplysninger', text(s.brief.extra, (v) => upd((st) => (st.brief.extra = v), 'bext'), { area: true, rows: 4 })));
  brief.append(h('button.link', { type: 'button', text: 'Sett inn eksempelbrief fra reglementet', onclick: () => insertExample(store) }));
  host.append(brief);

  const rules = h('fieldset.box', {}, h('legend', { text: 'Magasiner (8.12 / 2.3)' }));
  const r2 = h('div.row');
  r2.append(field('Magasiner rifle', num(s.rules.magsRifle ?? '', { min: 0, max: 20, step: 1, onchange: (v) => upd((st) => (st.rules.magsRifle = v)) })), field('Magasiner pistol', num(s.rules.magsPistol ?? '', { min: 0, max: 20, step: 1, onchange: (v) => upd((st) => (st.rules.magsPistol = v)) })));
  rules.append(r2, check('Tvungent magasinbytte', s.rules.forcedMagChange, (v) => upd((st) => (st.rules.forcedMagChange = v))), check('Alle magasiner skal medbringes', s.rules.allMagsCarried, (v) => upd((st) => (st.rules.allMagsCarried = v))));
  host.append(rules);

  const site = h('details.box', {}, h('summary', { text: 'Baneområde og visning' }));
  const r3 = h('div.row3');
  r3.append(field('Bredde (m)', num(s.site.width, { min: 5, max: 500, step: 1, onchange: (v) => upd((st) => (st.site.width = Math.max(5, v ?? 30))) })), field('Dybde (m)', num(s.site.depth, { min: 5, max: 500, step: 1, onchange: (v) => upd((st) => (st.site.depth = Math.max(5, v ?? 30))) })), field('Rutenett (m)', num(s.site.gridStep, { min: 0.25, max: 50, step: 0.25, onchange: (v) => upd((st) => (st.site.gridStep = Math.max(0.25, v ?? 1))) })));
  site.append(r3, check('Vis rutenett', s.site.showGrid, (v) => upd((st) => (st.site.showGrid = v))));
  const r4 = h('div.row');
  r4.append(field('Symbolstørrelse', num(s.view.symbolScale, { min: 0.2, max: 4, step: 0.1, onchange: (v) => upd((st) => (st.view.symbolScale = v ?? 1)) })), field('Tekststørrelse', num(s.view.labelScale, { min: 0.4, max: 3, step: 0.1, onchange: (v) => upd((st) => (st.view.labelScale = v ?? 1)) })));
  site.append(r4, h('small.hint', { text: 'Symbolene er lesbare markører. Fotavtrykket under er alltid i riktig målestokk og stemmer med 3D.' }));
  if (ctx?.onFacility) site.append(h('div.actions', {}, h('button', { type: 'button', text: 'Bytt / last inn anleggsmal …', onclick: ctx.onFacility })));
  host.append(site);
}

function insertExample(store) {
  store.mutate((st) => {
    const b = st.brief;
    b.angles ||= 'Sikkerhetsvinkel VENSTRE: rødt merke. HØYRE: rødt merke.\nAlle skudd skal gå i voll/kulefang.';
    b.area ||= 'Startposisjon er hvor som helst innenfor AO, som er avgrenset med lekter/merkebånd på bakken (skal demonstreres/vises).';
    b.signals ||= 'Start på signal – stopp ved siste skudd.';
    b.start ||= 'Stående ferdigstilling.';
    b.weapon ||= st.mode === 'combined' ? 'Rifle ladd og sikret, pistol halvladd i hylster.' : st.mode === 'rifle' ? 'Rifle ladd og sikret.' : 'Pistol ladd i hylster.';
    if (st.mode === 'combined' && !b.sequence) b.sequence = 'Rifle før pistol. Husk å sikre rifla ved våpenbytte!';
  });
  toast('Tomme felt er fylt med eksempeltekst fra reglementet (12). Tilpass til stagen.');
}

// ======================= Regelkontroll =======================
export function renderChecks(host, store, badge) {
  const res = checkStage(store.stage);
  const errors = res.filter((r) => r.level === 'error').length, warns = res.filter((r) => r.level === 'warn').length;
  if (badge) { badge.textContent = errors + warns || '✓'; badge.className = 'badge ' + (errors ? 'err' : warns ? 'warn' : 'ok'); }
  host.replaceChildren();
  host.append(h('p.muted', { text: 'Kontroll mot Skytereglement for NROF 2026, del II nivå 3. Kontrollen er en hjelp – stevneleder godkjenner øvelsen (8.2).' }));
  if (!res.length) { host.append(h('p.ok', { text: 'Ingen avvik funnet.' })); return; }
  const list = h('ul.checks');
  for (const r of res) {
    const li = h('li.' + r.level, {}, h('span.lvl', { text: r.level === 'error' ? 'Feil' : r.level === 'warn' ? 'Sjekk' : 'Info' }), h('span.txt', { text: r.text }), h('span.ref', { text: r.ref + (RULE_REFS[r.ref] ? ' ' + RULE_REFS[r.ref] : '') }));
    if (r.ids.length) { li.classList.add('clickable'); li.addEventListener('click', () => store.select(r.ids)); }
    list.append(li);
  }
  host.append(list);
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
    const wsel = select(WEAPONS, o.weapon || '', (v) => store.mutate((st) => (st.items.find((x) => x.id === o.id).weapon = v)));
    wsel.disabled = s.mode !== 'combined';
    tr.append(h('td', {}, wsel));
    const key = o.weapon === 'pistol' ? 'pistolHits' : o.weapon === 'optional' ? 'optionalHits' : 'rifleHits';
    const hits = num(o[key], { min: 0, max: 100, step: 1, onchange: (v) => store.mutate((st) => { const it = st.items.find((x) => x.id === o.id); it[key] = Math.max(0, Math.round(v ?? 0)); }) });
    tr.append(h('td', {}, hits, o.weapon === 'both' ? h('small', { text: ` + pistol ${o.pistolHits}` }) : null));
    body.append(tr);
  }
  tbl.append(body);
  host.append(tbl);
}
