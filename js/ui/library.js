// Bibliotek: stager, maler, arkiv og historikk. Anleggsmaler (voller, trekasser) med innebygd Ulven 11B.
import { h, modal, toast, confirmBox, dateFmt } from './dom.js';
import { can } from '../data/perms.js';
import { normalizeStage, clone } from '../core/stage.js';
import { uid } from '../core/geometry.js';

const MODE = { rifle: 'Rifle', pistol: 'Pistol', combined: 'Kombinert' };

/**
 * ctx: { api, open(row, stage, { asCopy, asNewFromTemplate }) }
 */
export async function openLibrary(ctx, startTab = 'stage') {
  const { api } = ctx;
  const user = api.user;
  let rows = [];
  let tab = startTab;
  const search = h('input.search', { type: 'search', placeholder: 'Søk i navn, anlegg, emneknagger, beskrivelse …', 'aria-label': 'Søk' });
  const mineOnly = h('input', { type: 'checkbox' });
  const tabs = h('div.tabs');
  const list = h('div.lib-list', {}, h('p.muted', { text: 'Laster …' }));
  const body = h('div.library', {}, h('div.lib-bar', {}, tabs, search, h('label.check', {}, mineOnly, ' Bare mine')), list);
  const m = modal('Bibliotek', body, { wide: true });

  const renderTabs = () => {
    tabs.replaceChildren(...[['stage', 'Stager'], ['template', 'Maler'], ['archive', 'Arkiv']].map(([k, l]) => h('button.tab' + (tab === k ? '.on' : ''), { type: 'button', text: l + ` (${count(k)})`, onclick: () => { tab = k; renderTabs(); render(); } })));
  };
  const count = (k) => rows.filter((r) => (k === 'archive' ? r.archived : !r.archived && r.kind === k)).length;

  const render = () => {
    const q = search.value.trim().toLowerCase();
    const shown = rows.filter((r) => (tab === 'archive' ? r.archived : !r.archived && r.kind === tab))
      .filter((r) => !mineOnly.checked || r.created_by === user.id)
      .filter((r) => !q || [r.title, r.summary?.facility, r.summary?.range, r.summary?.description, r.summary?.stageNo, (r.tags || []).join(' '), api.name(r.created_by)].join(' ').toLowerCase().includes(q));
    list.replaceChildren();
    if (!shown.length) { list.append(h('p.muted.pad', { text: tab === 'template' ? 'Ingen maler ennå. Lagre en stage som mal fra «Fil»-menyen.' : 'Ingen treff.' })); return; }
    for (const r of shown) list.append(card(r));
  };

  const card = (r) => {
    const s = r.summary || {};
    const actions = h('div.actions');
    const btn = (text, fn, cls = '') => actions.append(h('button' + cls, { type: 'button', text, onclick: fn }));
    if (!r.archived) {
      if (r.kind === 'template') {
        if (can(user, 'create_stages')) btn('Ny stage fra mal', () => go(r, { asNewFromTemplate: true }), '.primary');
        btn(can(user, 'edit', r) ? 'Rediger mal' : 'Vis', () => go(r));
      } else {
        btn(can(user, 'edit', r) ? 'Åpne' : 'Vis', () => go(r), '.primary');
        if (can(user, 'create_stages')) btn('Dupliser', () => go(r, { asCopy: true }));
      }
      btn('Historikk', () => history(r));
      if (can(user, 'archive', r)) btn('Arkiver', async () => { if (await confirmBox(`Arkivere «${r.title}»? Den kan gjenopprettes fra Arkiv.`, 'Arkiver')) { await act(() => api.archiveStage(r.id, true)); } }, '.danger');
    } else {
      if (can(user, 'archive', r)) btn('Gjenopprett', () => act(() => api.archiveStage(r.id, false)));
      if (can(user, 'deleteForever', r)) btn('Slett permanent', async () => { if (await confirmBox(`Slette «${r.title}» for godt, med all historikk? Dette kan ikke angres.`, 'Slett for godt')) await act(() => api.deleteStage(r.id)); }, '.danger');
    }
    const facts = [s.stageNo ? 'Nr. ' + s.stageNo : '', MODE[s.mode], s.facility, s.range ? 'Bane ' + s.range : '', s.minTotal != null ? `Min. ${s.minTotal} skudd` : '', s.targets ? s.targets + ' mål' : ''].filter(Boolean);
    return h('article.lib-card', {},
      h('div', {}, h('h3', { text: r.title || 'Uten navn' }), h('p.facts', { text: facts.join(' · ') }), s.description ? h('p.desc', { text: s.description }) : null,
        (r.tags || []).length ? h('div.chips', {}, ...r.tags.map((t) => h('span.chip', { text: t }))) : null,
        h('p.muted.small', { text: `${api.name(r.created_by)} · endret ${dateFmt(r.updated_at)}${r.updated_by && r.updated_by !== r.created_by ? ' av ' + api.name(r.updated_by) : ''} · versjon ${r.revision}` })),
      actions);
  };

  const act = async (fn) => { try { await fn(); await load(); } catch (e) { toast(e.message, 'err', 6000); } };
  const go = async (r, opts = {}) => {
    try {
      const full = await api.getStage(r.id);
      const stage = normalizeStage(full.data);
      m.close();
      ctx.open(full, stage, opts);
    } catch (e) { toast(e.message, 'err', 6000); }
  };
  const history = async (r) => {
    try {
      const revs = await api.revisions(r.id);
      const b = h('div.pad');
      if (!revs.length) b.append(h('p.muted', { text: 'Ingen tidligere versjoner. Hver lagring tar vare på forrige versjon.' }));
      else b.append(h('table.data', {}, h('tbody', {}, ...revs.map((v) => h('tr', {}, h('td', { text: 'Versjon ' + v.revision }), h('td', { text: dateFmt(v.saved_at) }), h('td', { text: api.name(v.saved_by) }),
        h('td', {}, h('button', { type: 'button', text: 'Åpne som kopi', onclick: async () => {
          try { const data = await api.getRevision(r.id, v.revision); const stage = normalizeStage(data); stage.meta.title = (stage.meta.title || r.title) + ` (versjon ${v.revision})`; hm.close(); m.close(); ctx.open(null, stage, { asCopy: true }); }
          catch (e) { toast(e.message, 'err'); }
        } })))))));
      const hm = modal('Historikk – ' + r.title, b);
    } catch (e) { toast(e.message, 'err'); }
  };

  const load = async () => {
    try { rows = await api.listStages(); } catch (e) { list.replaceChildren(h('p.warn.pad', { text: e.message })); return; }
    renderTabs(); render();
  };
  search.addEventListener('input', render);
  mineOnly.addEventListener('change', render);
  renderTabs();
  await load();
  search.focus();
}

// ======================= Anleggsmaler =======================

/** Innebygd skisse av Ulven bane 11B: voll bak og på sidene, trekasse langs vollfoten. Kontroller målene lokalt. */
export function ulven11B(width = 30, depth = 25) {
  const strip = 2.25, pad = strip + 1.55, r = Math.min(3, width / 7, depth / 7);
  const q = (p0, c, p1) => Array.from({ length: 7 }, (_, i) => { const t = i / 6; return { x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x, y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y }; });
  const round = (p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
  const track = [{ x: 0, y: depth }, ...q({ x: 0, y: r }, { x: 0, y: 0 }, { x: r, y: 0 }).slice(1), ...q({ x: width - r, y: 0 }, { x: width, y: 0 }, { x: width, y: r }), { x: width, y: depth * 0.67 }].map(round);
  return {
    site: { width, depth },
    items: [
      { id: 'f11b_berm', type: 'berm', label: 'Voll', note: '', locked: true, layer: 'facility', points: [{ x: -pad, y: depth }, { x: -pad, y: -pad }, { x: width + pad, y: -pad }, { x: width + pad, y: round({ x: 0, y: depth * 0.67 }).y }], closed: false, d: 1.9, h: 1.6, top: 0.48 },
      { id: 'f11b_track', type: 'holderTrack', label: 'Trekasse', note: '', locked: true, layer: 'facility', points: track, closed: false, d: 0.5, h: 0.5 },
    ],
  };
}
const BUILTIN = [{ id: 'builtin:ulven11b', name: 'Ulven 11B (innebygd skisse)', description: 'Voll bak og på sidene, trekasse (0,5 × 0,5 m) langs vollfoten. Kontroller mål mot banen.', builtin: true }];

/** Legger anleggslaget inn i stagen (erstatter eventuelt forrige anleggslag). */
export function applyFacility(store, fac) {
  const data = fac.data;
  store.mutate((s) => {
    s.items = s.items.filter((o) => o.layer !== 'facility');
    const items = clone(data.items || []).map((o) => ({ ...o, id: o.id && !s.items.some((x) => x.id === o.id) ? o.id : uid(), layer: 'facility', locked: true }));
    s.items.unshift(...items);
    if (data.site) { s.site.width = data.site.width || s.site.width; s.site.depth = data.site.depth || s.site.depth; }
    s.facility = { id: fac.id, name: fac.name, revision: fac.revision || 0 };
    if (!s.meta.facility) s.meta.facility = fac.name.replace(/\s*\(innebygd skisse\)/, '');
  });
}

export async function openFacilities(ctx) {
  const { api, store } = ctx;
  const user = api.user;
  SEL = new Set(store.selection);
  const list = h('div.lib-list', {}, h('p.muted', { text: 'Laster …' }));
  const body = h('div.library', {},
    h('p.muted', { text: 'En anleggsmal er de faste tingene på en bane: voller, trekasser, faste vegger. Når du bruker en mal, legges de inn som låste objekter i et eget lag. Selve stagen bygger du oppå.' }),
    list);
  const m = modal('Anleggsmaler', body, { wide: true });
  let rows = [];
  const load = async () => {
    try { rows = (await api.listFacilities()).filter((r) => !r.archived); } catch (e) { list.replaceChildren(h('p.warn', { text: e.message })); return; }
    render();
  };
  const render = () => {
    list.replaceChildren();
    for (const r of [...BUILTIN, ...rows]) {
      const actions = h('div.actions', {}, h('button.primary', { type: 'button', text: 'Bruk i stagen', onclick: () => use(r) }));
      if (!r.builtin && can(user, 'manage_facilities')) {
        actions.append(h('button', { type: 'button', text: 'Erstatt med anleggslaget i stagen', onclick: () => saveFrom(r) }));
        actions.append(h('button.danger', { type: 'button', text: 'Arkiver', onclick: async () => { if (await confirmBox(`Arkivere anleggsmalen «${r.name}»? Stager som bruker den beholder sin kopi.`, 'Arkiver')) { try { await api.archiveFacility(r.id, true); load(); } catch (e) { toast(e.message, 'err'); } } } }));
      }
      list.append(h('article.lib-card', {}, h('div', {}, h('h3', { text: r.name }), r.description ? h('p.desc', { text: r.description }) : null, r.updated_at ? h('p.muted.small', { text: 'Endret ' + dateFmt(r.updated_at) }) : null), actions));
    }
    if (can(user, 'manage_facilities')) {
      const name = h('input', { type: 'text', maxlength: '120', placeholder: 'F.eks. «Ulven bane 7»' });
      const desc = h('input', { type: 'text', maxlength: '400', placeholder: 'Kort beskrivelse (valgfritt)' });
      const n = factLayer(store.stage).length;
      list.append(h('fieldset.box', {}, h('legend', { text: 'Ny anleggsmal fra stagen' }),
        h('p.muted.small', { text: `Tar med alle voller og trekasser, objekter i anleggslaget og objekter du har merket (${n} objekt nå), pluss banens bredde og dybde.` }),
        h('div.row', {}, h('div.field', {}, h('label', { text: 'Navn' }), name), h('div.field', {}, h('label', { text: 'Beskrivelse' }), desc)),
        h('button.primary', { type: 'button', text: 'Lagre som anleggsmal', disabled: !n, onclick: async () => {
          if (!name.value.trim()) return toast('Gi anleggsmalen et navn.', 'warn');
          try { const row = await api.saveFacility({ name: name.value.trim(), description: desc.value.trim(), data: facilityData(store.stage) }); markFacility(store, row); toast('Anleggsmalen er lagret.'); load(); }
          catch (e) { toast(e.message, 'err', 6000); }
        } })));
    }
  };
  const use = async (r) => {
    try {
      const fac = r.builtin ? { id: r.id, name: r.name, revision: 0, data: ulven11B(store.stage.site.width, store.stage.site.depth) } : await api.getFacility(r.id);
      const had = store.stage.items.some((o) => o.layer === 'facility');
      if (had && !(await confirmBox('Stagen har allerede et anleggslag. Erstatte det med «' + r.name + '»?', 'Erstatt'))) return;
      applyFacility(store, fac);
      m.close();
      toast(`«${r.name}» er lagt inn. Anleggsobjektene er låst – lås opp for å justere.`);
      ctx.onApplied?.();
    } catch (e) { toast(e.message, 'err'); }
  };
  const saveFrom = async (r) => {
    if (!(await confirmBox(`Erstatte innholdet i «${r.name}» med anleggslaget i stagen?`, 'Erstatt'))) return;
    try { const row = await api.saveFacility({ id: r.id, baseRevision: r.revision, name: r.name, description: r.description, data: facilityData(store.stage) }); markFacility(store, row); toast('Anleggsmalen er oppdatert.'); load(); }
    catch (e) { toast(e.message, 'err', 6000); }
  };
  await load();
}

// Anleggslaget: voller, trekasser, objekter merket som anlegg og det brukeren har valgt.
let SEL = new Set();
function factLayer(s) {
  return s.items.filter((o) => o.layer === 'facility' || ['berm', 'holderTrack'].includes(o.type) || SEL.has(o.id));
}
function facilityData(s) {
  return { site: { width: s.site.width, depth: s.site.depth }, items: clone(factLayer(s)).map((o) => ({ ...o, layer: 'facility', locked: true })) };
}
function markFacility(store, row) {
  store.mutate((s) => {
    for (const o of factLayer(s)) { o.layer = 'facility'; o.locked = true; }
    s.facility = { id: row.id, name: row.name, revision: row.revision };
  });
}
