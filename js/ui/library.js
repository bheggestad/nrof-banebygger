// Bibliotek: klubbibliotek, privat bibliotek, banemalbibliotek og «Slettet» (arkivet, kan gjenopprettes), med historikk.
// I appen heter arkivering «Slett» – «arkiver» ble forvekslet med å lagre.
// Det finnes bare én type mal: banemal (voller, trekasser og andre faste ting på en bane),
// knyttet til skyteanlegg og bane/banenummer. En banemal kan også ha med målene og operasjonsområdet (AO) – aldri NS –
// og når den tas i bruk velger man med eller uten skiver (AO følger det samme valget).
import { h, modal, toast, confirmBox, dateFmt } from './dom.js';
import { can } from '../data/perms.js';
import { normalizeStage, clone, autoLabel } from '../core/stage.js';
import { CATALOG } from '../core/catalog.js';
import { uid } from '../core/geometry.js';
import { ulven11B, BUILTIN_FACILITIES } from '../core/facilities.js';
import { isMember, isReleased, releaseDate, dmy } from '../core/matchaccess.js';
import { thumbSvg } from '../core/thumb.js';

const MODE = { rifle: 'Rifle', pistol: 'Pistol', combined: 'Kombinert' };
const TABS = [['club', 'Klubbibliotek'], ['private', 'Privat bibliotek'], ['banemal', 'Banemalbibliotek'], ['archive', 'Slettet']];
const isPrivate = (r) => r.visibility === 'private';
const bySite = (a, b) => (a.site_name || '').localeCompare(b.site_name || '', 'nb') || (a.range_name || '').localeCompare(b.range_name || '', 'nb', { numeric: true }) || a.name.localeCompare(b.name, 'nb');

/** Banemaler som kan velges: de lagrede, eller den innebygde Ulven 11B-skissen når ingen er lagret ennå. */
export async function listBanemaler(api, { archived = false } = {}) {
  const rows = (await api.listFacilities()).filter((r) => !!r.archived === archived).sort(bySite);
  if (archived || rows.length) return rows;
  return BUILTIN_FACILITIES;
}
/** Hele banemalen (med innhold). */
export async function getBanemal(api, r, site) {
  return r.builtin ? { ...r, revision: 0, data: ulven11B(site?.width, site?.depth) } : api.getFacility(r.id);
}

/**
 * ctx: { api, store, open(row, stage, { asCopy }), newFromFacility(fac) }
 */
export async function openLibrary(ctx, startTab = 'club') {
  const { api, store } = ctx;
  const user = api.user;
  let rows = [], facs = [], facsArchived = [];
  let matches = new Map();
  let tab = TABS.some(([k]) => k === startTab) ? startTab : 'club';
  const search = h('input.search', { type: 'search', placeholder: 'Søk i navn, skyteanlegg, bane …', 'aria-label': 'Søk' });
  const mineOnly = h('input', { type: 'checkbox' });
  const mineLabel = h('label.check', {}, mineOnly, ' Bare mine');
  const siteSel = h('select', { 'aria-label': 'Skyteanlegg' }), rangeSel = h('select', { 'aria-label': 'Bane' });
  // Filtre som i den gamle: øvelsestype, skyteanlegg, bane og sortering.
  const modeSel = h('select', { 'aria-label': 'Øvelsestype' }, h('option', { value: '', text: 'Alle' }), ...Object.entries(MODE).map(([v, l]) => h('option', { value: v, text: l })));
  // Standard: dato (når stagen/banemalen ble laget), nyeste først.
  const sortSel = h('select', { 'aria-label': 'Sortering' }, ...[['created', 'Dato – nyeste først'], ['new', 'Sist endret først'], ['name', 'Navn A–Å'], ['shots', 'Flest skudd']].map(([v, l]) => h('option', { value: v, text: l })));
  sortSel.value = 'created';
  const shotsOpt = sortSel.querySelector('option[value=shots]');
  const modeWrap = h('label.lib-f', {}, h('span', { text: 'Øvelsestype' }), modeSel), sortWrap = h('label.lib-f', {}, h('span', { text: 'Sortering' }), sortSel);
  const facFilter = h('div.fac-filter', {}, modeWrap, h('label.lib-f', {}, h('span', { text: 'Skyteanlegg' }), siteSel), h('label.lib-f', {}, h('span', { text: 'Bane' }), rangeSel), sortWrap);
  const tabs = h('div.tabs');
  const intro = h('p.muted.small.lib-intro');
  const list = h('div.lib-list', {}, h('p.muted', { text: 'Laster …' }));
  const body = h('div.library', {}, h('div.lib-bar', {}, tabs, search, mineLabel), facFilter, intro, list);
  const m = modal('Banebibliotek', body, { wide: true });
  m.el.classList.add('lib-dialog'); // fast størrelse, så vinduet ikke hopper når du bytter fane

  const stageRows = (k) => rows.filter((r) => (k === 'archive' ? r.archived : !r.archived && (k === 'private' ? isPrivate(r) : !isPrivate(r))));
  const count = (k) => (k === 'banemal' ? facs.length : stageRows(k).length + (k === 'archive' ? facsArchived.length : 0));
  const renderTabs = () => {
    tabs.replaceChildren(...TABS.map(([k, l]) => h('button.tab' + (tab === k ? '.on' : ''), { type: 'button', text: l + ` (${count(k)})`, onclick: () => { tab = k; renderTabs(); render(); } })));
    mineLabel.hidden = tab !== 'club';
    modeWrap.hidden = tab === 'banemal';
    shotsOpt.hidden = tab === 'banemal';
    if (tab === 'banemal' && sortSel.value === 'shots') sortSel.value = 'created';
    intro.textContent = {
      club: 'Stager som er delt med alle i klubben. Stager i et stevne er skjult til dagen etter stevnet.',
      private: 'Stager bare du ser. Flytt dem til klubbiblioteket når de er klare.',
      banemal: 'En banemal er de faste tingene på en bane: voller, trekasser, faste vegger. «Ny stage med denne malen» lager en ny stage der de ligger låst, og selve stagen bygges oppå.' + (can(user, 'manage_facilities') ? ' Lagre nye banemaler med Fil → «Lagre som banemal».' : ' Banemester og administrator lager og endrer banemaler.'),
      archive: 'Slettede stager og banemaler. De kan gjenopprettes herfra.',
    }[tab];
  };

  // Skyteanlegg og bane for et kort: banemal (site_name/range_name) eller stage (fra sammendraget).
  const siteOf = (x) => (tab === 'banemal' ? x.site_name : x.summary?.facility) || '';
  const rangeOf = (x) => (tab === 'banemal' ? x.range_name : x.summary?.range) || '';
  const fillFacFilter = (pool) => {
    const site = siteSel.value, range = rangeSel.value;
    const sites = [...new Set(pool.map(siteOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nb'));
    siteSel.replaceChildren(h('option', { value: '', text: 'Alle' }), ...sites.map((s) => h('option', { value: s, text: s })));
    siteSel.value = sites.includes(site) ? site : '';
    const ranges = [...new Set(pool.filter((f) => !siteSel.value || siteOf(f) === siteSel.value).map(rangeOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nb', { numeric: true }));
    rangeSel.replaceChildren(h('option', { value: '', text: 'Alle' }), ...ranges.map((s) => h('option', { value: s, text: s })));
    rangeSel.value = ranges.includes(range) ? range : '';
  };
  const bySiteRange = (x) => (!siteSel.value || siteOf(x) === siteSel.value) && (!rangeSel.value || rangeOf(x) === rangeSel.value);

  const when = (x, k) => x[k] || x.updated_at || '';
  const sorters = {
    created: (a, b) => when(b, 'created_at').localeCompare(when(a, 'created_at')),
    new: (a, b) => when(b, 'updated_at').localeCompare(when(a, 'updated_at')),
    name: (a, b) => (a.title || a.name || '').localeCompare(b.title || b.name || '', 'nb', { numeric: true }),
    shots: (a, b) => (b.summary?.minTotal || 0) - (a.summary?.minTotal || 0),
  };
  const render = () => {
    const q = search.value.trim().toLowerCase();
    list.replaceChildren();
    if (tab === 'banemal') {
      fillFacFilter(facs);
      const shown = facs.filter(bySiteRange)
        .filter((f) => !q || [f.name, f.site_name, f.range_name, f.description].join(' ').toLowerCase().includes(q))
        .sort(sorters[sortSel.value] || sorters.created);
      if (!facs.length) list.append(emptyBox('Ingen banemaler ennå', can(user, 'manage_facilities')
        ? 'En banemal er de faste tingene på en bane: voll, trekasse, venstre- og høyrebegrensning. Tegn dem én gang og velg 💾 Lagre ▾ → «Lagre som banemal». Så kan alle bygge stager oppå.'
        : 'En banemal er de faste tingene på en bane: voll, trekasse, venstre- og høyrebegrensning. Banemester og administrator lager banemaler.'));
      else if (!shown.length) list.append(h('p.muted.pad', { text: 'Ingen banemaler funnet.' }));
      for (const f of shown) list.append(facCard(f));
      return;
    }
    fillFacFilter(stageRows(tab));
    const shown = stageRows(tab)
      .filter((r) => tab !== 'club' || !mineOnly.checked || r.created_by === user.id)
      .filter((r) => !modeSel.value || r.summary?.mode === modeSel.value)
      .filter(bySiteRange)
      .filter((r) => !q || [r.title, r.summary?.facility, r.summary?.range, r.summary?.description, r.summary?.stageNo, (r.tags || []).join(' '), api.name(r.created_by), matches.get(r.match_id)?.name].join(' ').toLowerCase().includes(q))
      .sort(sorters[sortSel.value] || sorters.created);
    const none = !stageRows(tab).length && !(tab === 'archive' && facsArchived.length);
    if (none) list.append({
      club: () => emptyBox('Klubbiblioteket er tomt', 'Her havner stagene som deles med hele klubben. Tegn en stage og velg 💾 Lagre → klubbiblioteket.', true),
      private: () => emptyBox('Ingen private stager ennå', 'Velg «Privat bibliotek» når du lagrer, så ser bare du stagen. Du kan flytte den til klubbiblioteket når den er klar.', true),
      archive: () => emptyBox('Ingen slettede stager', 'Stager og banemaler du sletter, havner her. Herfra kan de gjenopprettes.'),
    }[tab]());
    else if (!shown.length && !(tab === 'archive' && facsArchived.length)) list.append(h('p.muted.pad', { text: 'Ingen treff.' }));
    for (const r of shown) list.append(card(r));
    if (tab === 'archive') for (const f of facsArchived.filter((f) => !q || [f.name, f.site_name, f.range_name].join(' ').toLowerCase().includes(q))) list.append(facCard(f));
  };

  /** Tom fane: hva som hører hjemme her, og (for stager) en knapp som lager en ny. */
  const emptyBox = (title, text, withNew = false) => h('div.empty-state', {}, h('h3', { text: title }), h('p', { text }),
    withNew && ctx.newStage && can(user, 'create_stages') ? h('button.primary', { type: 'button', text: '＋ Ny stage', onclick: () => { m.close(); ctx.newStage(); } }) : null);

  /** Bare administrator: velg hvem som skal stå som eier av stagen. */
  const changeOwner = async (r) => {
    let people;
    try { people = await api.members(); } catch (e) { return toast(e.message, 'err'); }
    const sel = h('select#ownerSel', {}, ...people.slice().sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email, 'nb')).map((p) => h('option', { value: p.id, text: `${p.full_name || '(uten kallenavn)'} · ${p.email}` })));
    if (!people.some((p) => p.id === r.created_by)) sel.prepend(h('option', { value: r.created_by || '', text: api.name(r.created_by) + ' (nåværende)' }));
    sel.value = r.created_by || '';
    const body = h('form.pad', { onsubmit: async (e) => {
      e.preventDefault();
      if (sel.value === r.created_by) return dm.close();
      try { await api.setStageOwner(r.id, sel.value); dm.close(); toast(`«${r.title}» eies nå av ${people.find((p) => p.id === sel.value)?.full_name || 'det valgte medlemmet'}.`, 'ok'); await load(); }
      catch (err) { toast(err.message, 'err', 8000); }
    } },
    h('p', { text: `Hvem skal stå som eier av «${r.title || 'Uten navn'}»?` }),
    h('div.field', {}, h('label', { for: 'ownerSel', text: 'Eier' }), sel),
    h('p.muted.small', { text: 'Eieren står oppført på stagen og kan endre og slette den, og flytte den til sitt private bibliotek. Historikken beholdes.' }),
    h('div.actions', {}, h('button.primary', { type: 'submit', text: 'Bytt eier' })));
    const dm = modal('Bytt eier', body);
  };

  const card = (r) => {
    const s = r.summary || {};
    const actions = h('div.actions');
    const btn = (text, fn, cls = '') => actions.append(h('button' + cls, { type: 'button', text, onclick: fn }));
    const mine = r.created_by === user.id;
    if (!r.archived) {
      btn(can(user, 'edit', r) ? 'Åpne' : 'Vis', () => go(r), '.primary');
      // Se stagen (brief, 2D og 3D) uten å åpne den i byggeren – også på mobil.
      btn('👁 Vis stagen', async () => {
        try {
          const full = await api.getStage(r.id);
          const { openStageViewer } = await import('./stageview.js');
          openStageViewer(normalizeStage(full.data), { title: r.title });
        } catch (e) { toast(e.message, 'err'); }
      });
      if (can(user, 'create_stages')) btn('Dupliser', () => go(r, { asCopy: true }));
      btn('Historikk', () => history(r));
      if (mine && !r.match_id) {
        if (isPrivate(r)) btn('Del i klubbiblioteket', () => act(() => api.setVisibility(r.id, 'club'), 'Stagen er nå i klubbiblioteket.'));
        else btn('Flytt til privat bibliotek', async () => { if (await confirmBox(`Flytte «${r.title}» til ditt private bibliotek? Da ser bare du den.`, 'Flytt')) await act(() => api.setVisibility(r.id, 'private'), 'Stagen er nå i ditt private bibliotek.'); });
      }
      if (user.role === 'admin' && !isPrivate(r)) btn('Bytt eier', () => changeOwner(r));
      if (can(user, 'archive', r)) btn('Slett', async () => { if (await confirmBox(`Slette «${r.title}»? Den legges under «Slettet» i biblioteket og kan gjenopprettes derfra.`, 'Slett')) { await act(() => api.archiveStage(r.id, true)); } }, '.danger');
    } else {
      if (can(user, 'archive', r)) btn('Gjenopprett', () => act(() => api.archiveStage(r.id, false)));
      if (can(user, 'deleteForever', r)) btn('Slett permanent', async () => { if (await confirmBox(`Slette «${r.title}» for godt, med all historikk? Dette kan ikke angres.`, 'Slett for godt')) await act(() => api.deleteStage(r.id)); }, '.danger');
    }
    const facts = [s.stageNo ? 'Nr. ' + s.stageNo : '', MODE[s.mode], s.facility, s.range ? 'Bane ' + s.range : '', s.minTotal != null ? `Min. ${s.minTotal} skudd` : '', s.targets ? s.targets + ' mål' : ''].filter(Boolean);
    const mt = r.match_id ? matches.get(r.match_id) : null, secret = r.match_id && !(mt && isReleased(mt));
    const rel = releaseDate(mt?.match_date);
    const svg = thumbSvg(s.thumb);
    const thumb = h('div.lib-thumb' + (svg ? '' : '.empty'), svg ? { html: svg, title: 'Klikk for å åpne' } : { text: 'Skisse vises etter neste lagring' });
    if (svg && !r.archived) thumb.addEventListener('click', () => go(r));
    return h('article.lib-card.with-thumb', {}, thumb,
      h('div', {}, h('h3', { text: (secret ? '🔒 ' : '') + (r.title || 'Uten navn') }),
        r.match_id ? h('p.match-tag', { text: `Stevne: ${mt?.name || '–'}` + (secret ? ` · skjult for klubben${rel ? ' til ' + dmy(rel) : ''}` : '') }) : null,
        tab === 'archive' && isPrivate(r) ? h('p.match-tag', { text: 'Privat' }) : null,
        h('p.facts', { text: facts.join(' · ') }), s.description ? h('p.desc', { text: s.description }) : null,
        (r.tags || []).length ? h('div.chips', {}, ...r.tags.map((t) => h('span.chip', { text: t }))) : null,
        h('p.muted.small', { text: `${api.name(r.created_by)}${r.created_at ? ' · laget ' + dateFmt(r.created_at) : ''} · endret ${dateFmt(r.updated_at)}${r.updated_by && r.updated_by !== r.created_by ? ' av ' + api.name(r.updated_by) : ''} · versjon ${r.revision}` })),
      actions);
  };

  const facCard = (f) => {
    const actions = h('div.actions');
    const btn = (text, title, fn, cls = '') => actions.append(h('button' + cls, { type: 'button', text, title, onclick: fn }));
    const manage = can(user, 'manage_facilities') && !f.builtin;
    if (!f.archived) {
      if (can(user, 'create_stages') && ctx.newFromFacility) btn('Ny stage med denne malen', 'Lager en ny stage der banen fra banemalen ligger låst. Har banemalen skiver, velger du om de skal være med.', () => useForNew(f), '.primary');
      if (manage) {
        btn('Endre opplysninger', 'Endre navn, skyteanlegg, bane og beskrivelse for banemalen.', () => editInfo(f));
        btn('Slett', 'Fjerner banemalen fra listen. Den kan gjenopprettes fra «Slettet».', async () => { if (await confirmBox(`Slette banemalen «${f.name}»? Stager som bruker den beholder sin kopi. Den kan gjenopprettes fra «Slettet».`, 'Slett')) await act(() => api.archiveFacility(f.id, true)); }, '.danger');
      }
    } else {
      if (manage) btn('Gjenopprett', 'Flytter banemalen tilbake til banemalbiblioteket.', () => act(() => api.archiveFacility(f.id, false)));
      if (user.role === 'admin' && !f.builtin) btn('Slett permanent', 'Sletter banemalen for godt. Stager som er laget med den beholder sin kopi av banen.', async () => { if (await confirmBox(`Slette banemalen «${f.name}» for godt? Stager som er laget med den beholder sin kopi av banen. Dette kan ikke angres.`, 'Slett for godt')) await act(() => api.deleteFacility(f.id), 'Banemalen er slettet.'); }, '.danger');
    }
    const where = [f.site_name, f.range_name ? 'Bane ' + f.range_name : ''].filter(Boolean).join(' · ');
    return h('article.lib-card', {},
      h('div', {}, h('h3', { text: f.name }), h('p.facts', { text: 'Banemal' + (where ? ' · ' + where : '') }), f.description ? h('p.desc', { text: f.description }) : null,
        f.updated_at ? h('p.muted.small', { text: `${f.created_by ? api.name(f.created_by) + ' · ' : ''}${f.created_at ? 'laget ' + dateFmt(f.created_at) + ' · ' : ''}endret ${dateFmt(f.updated_at)} · versjon ${f.revision}` }) : null),
      actions);
  };

  const act = async (fn, okText) => { try { await fn(); if (okText) toast(okText); await load(); } catch (e) { toast(e.message, 'err', 6000); } };
  const go = async (r, opts = {}) => {
    try {
      const full = await api.getStage(r.id);
      const stage = normalizeStage(full.data);
      m.close();
      ctx.open(full, stage, opts);
    } catch (e) { toast(e.message, 'err', 6000); }
  };
  const useForNew = async (f) => {
    try { const fac = await getBanemal(api, f); m.close(); ctx.newFromFacility(fac); } catch (e) { toast(e.message, 'err'); }
  };
  const editInfo = (f) => {
    const form = facilityForm(f);
    const em = modal('Banemal – ' + f.name, h('form.pad', { onsubmit: async (e) => {
      e.preventDefault();
      const v = form.values();
      if (!v) return;
      try { await api.saveFacility({ id: f.id, baseRevision: f.revision, ...v }); em.close(); toast('Banemalen er oppdatert.'); load(); } catch (err) { toast(err.message, 'err', 6000); }
    } }, form.el, h('div.actions', {}, h('button.primary', { type: 'submit', text: 'Lagre' }))));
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
    let ms = [];
    try {
      [rows, ms, facs, facsArchived] = await Promise.all([api.listStages(), api.listMatches().catch(() => []), listBanemaler(api), listBanemaler(api, { archived: true }).catch(() => [])]);
    } catch (e) { list.replaceChildren(h('p.warn.pad', { text: e.message })); return; }
    matches = new Map(ms.map((x) => [x.id, x]));
    for (const r of rows) if (r.match_id) r.matchMember = isMember(matches.get(r.match_id), user.id); // arrangører kan endre stevnets stager
    renderTabs(); render();
  };
  search.addEventListener('input', render);
  mineOnly.addEventListener('change', render);
  modeSel.addEventListener('change', render);
  sortSel.addEventListener('change', render);
  siteSel.addEventListener('change', () => { rangeSel.value = ''; render(); });
  rangeSel.addEventListener('change', render);
  renderTabs();
  await load();
  search.focus();
}


// ======================= Banemaler =======================

export { ulven11B };

/** Målene som er lagret i banemalen. NS er aldri med i en banemal (eldre banemaler kan ha dem – de hoppes over). */
const facTargets = (fac) => (fac?.data?.targets || []).filter((o) => !CATALOG[o.type]?.noShoot);
/** Antall mål som er lagret i banemalen. */
export const targetCount = (fac) => facTargets(fac).length;
/** Har banemalen et operasjonsområde (AO)? */
export const aoCount = (fac) => fac?.data?.ao?.length || 0;
/** Tekst for valget «ta med skivene og AO»: f.eks. «skivene (3 mål) og operasjonsområdet (AO)». */
export const extrasText = (nT, nA) => [nT ? `skivene (${nT} mål)` : '', nA ? 'operasjonsområdet (AO)' : ''].filter(Boolean).join(' og ');
const skiver = (n) => n + (n === 1 ? ' skive' : ' skiver');

/** Legger banemalen inn i stagen (erstatter eventuelt forrige banemal). opts.targets: ta med skivene. */
export function applyFacility(store, fac, opts = {}) {
  store.mutate((s) => facilityInto(s, fac, opts));
}

/** Samme som applyFacility, men direkte på et stage-objekt (brukes når en ny stage lages på en banemal). */
export function facilityInto(s, fac, opts = {}) {
  const data = fac.data || {};
  // Begrensningsskiltene finnes bare én av: kommer de med banemalen, erstatter de stagens egne.
  const singles = new Set((data.items || []).filter((o) => CATALOG[o.type]?.single).map((o) => o.type));
  s.items = s.items.filter((o) => o.layer !== 'facility' && !singles.has(o.type));
  const items = clone((data.items || []).filter((o) => !CATALOG[o.type]?.noShoot)).map((o) => ({ ...o, id: o.id && !s.items.some((x) => x.id === o.id) ? o.id : uid(), layer: 'facility', locked: true }));
  s.items.unshift(...items);
  // «Med skiver»: målene og operasjonsområdet (AO) kommer med som vanlige objekter som kan endres.
  // AO legges ikke inn hvis stagen har et AO fra før.
  if (opts.targets) {
    const t = facTargets(fac);
    if (t.length) addTargets(s, t);
    if (data.ao?.length && !s.items.some((o) => o.type === 'ao')) addTargets(s, data.ao);
  }
  if (data.site) { s.site.width = data.site.width || s.site.width; s.site.depth = data.site.depth || s.site.depth; }
  s.site.layout = 'none'; // banemalen har sine egne voller
  s.facility = { id: fac.id, name: fac.name, revision: fac.revision || 0 };
  // Skyteanlegg og bane følger banemalen (brukes også til søk i biblioteket).
  if (!s.meta.facility) s.meta.facility = fac.site_name || fac.name.replace(/\s*\(innebygd skisse\)/, '');
  if (!s.meta.range && fac.range_name) s.meta.range = fac.range_name;
  return s;
}

/** Felt for banemalens opplysninger: skyteanlegg og bane (påkrevd), navn og beskrivelse. */
function facilityForm(init = {}) {
  const site = h('input#facSite', { type: 'text', maxlength: '100', required: true, placeholder: 'F.eks. Ulven', value: init.site_name || '' });
  const range = h('input#facRange', { type: 'text', maxlength: '80', required: true, placeholder: 'F.eks. 11B', value: init.range_name || '' });
  const name = h('input#facName', { type: 'text', maxlength: '120', placeholder: 'Lages av skyteanlegg og bane', value: init.name || '' });
  const desc = h('input#facDesc', { type: 'text', maxlength: '400', placeholder: 'Kort beskrivelse (valgfritt)', value: init.description || '' });
  let auto = !init.name;
  const autoName = () => [site.value.trim(), range.value.trim()].filter(Boolean).join(' ');
  for (const i of [site, range]) i.addEventListener('input', () => { if (auto) name.value = autoName(); });
  name.addEventListener('input', () => { auto = !name.value.trim(); });
  if (auto) name.value = autoName();
  const el = h('div', {},
    h('div.row', {}, h('div.field', {}, h('label', { for: 'facSite', text: 'Skyteanlegg *' }), site), h('div.field', {}, h('label', { for: 'facRange', text: 'Bane / banenummer *' }), range)),
    h('div.field', {}, h('label', { for: 'facName', text: 'Navn' }), name),
    h('div.field', {}, h('label', { for: 'facDesc', text: 'Beskrivelse' }), desc));
  return {
    el,
    values() {
      const v = { site_name: site.value.trim().slice(0, 100), range_name: range.value.trim().slice(0, 80), name: (name.value.trim() || autoName()).slice(0, 120), description: desc.value.trim().slice(0, 400) };
      if (!v.site_name || !v.range_name) { toast('Banemalen må knyttes til skyteanlegg og bane/banenummer.', 'warn'); return null; }
      return v;
    },
  };
}

/** Fil → «Lagre som banemal»: ny banemal, eller erstatt en eksisterende. Krever banemester eller administrator. */
export async function saveFacilityFlow(ctx) {
  const { api, store } = ctx;
  if (!can(api.user, 'manage_facilities')) return toast('Å lagre banemaler krever rollen banemester (eller administrator).', 'warn', 6000);
  SEL = new Set(store.selection);
  const n = factLayer(store.stage).length;
  if (!n) return toast('Stagen har ingen voller, trekasser eller objekter fra en banemal. Merk de faste tingene på banen først.', 'warn', 7000);
  let existing = [];
  try { existing = (await api.listFacilities()).filter((r) => !r.archived).sort(bySite); } catch { /* ny er alltid mulig */ }
  const s = store.stage;
  // Alltid «Ny banemal» som standard – en eksisterende banemal erstattes bare når det velges uttrykkelig.
  // Feltene starter med skyteanlegg og bane fra banemalen stagen bygger på (navnet lages på nytt av dem).
  const cur = existing.find((f) => f.id === s.facility?.id);
  const form = facilityForm(cur ? { site_name: cur.site_name || '', range_name: cur.range_name || '' } : { site_name: s.meta.facility || '', range_name: s.meta.range || '' });
  const nT = targetItems(s).length, nA = aoItems(s).length;
  const withTargets = h('input#facTargets', { type: 'checkbox', checked: nT + nA > 0, disabled: !(nT + nA) });
  const target = h('select#facTarget', {}, h('option', { value: '', text: 'Ny banemal (de andre beholdes)' }), ...existing.map((f) => h('option', { value: f.id, text: `Erstatt «${f.name}»` })));
  target.value = '';
  const body = h('form.pad', { onsubmit: async (e) => {
    e.preventDefault();
    const v = form.values();
    if (!v) return;
    const old = existing.find((f) => f.id === target.value);
    if (old && !(await confirmBox(`Erstatte innholdet i banemalen «${old.name}»? Den gamle versjonen kan ikke hentes tilbake. Stager som allerede bruker den, beholder sin kopi.`, 'Erstatt'))) return;
    if (!old && existing.some((f) => f.name.toLowerCase() === v.name.toLowerCase()) && !(await confirmBox(`Det finnes allerede en banemal som heter «${v.name}». Lagre en ny banemal med samme navn likevel? (Gi den gjerne et annet navn, f.eks. med årstall eller variant.)`, 'Lagre ny'))) return;
    try {
      const row = await api.saveFacility({ ...(old ? { id: old.id, baseRevision: old.revision } : {}), ...v, data: facilityData(store.stage, withTargets.checked) });
      markFacility(store, row);
      store.mutate((st) => { if (!st.meta.facility) st.meta.facility = v.site_name; if (!st.meta.range) st.meta.range = v.range_name; });
      m.close();
      const extra = withTargets.checked ? [nT ? skiver(nT) : '', nA ? 'operasjonsområdet' : ''].filter(Boolean) : [];
      toast(`Banemalen «${row.name}» er lagret i banemalbiblioteket${extra.length ? ' med ' + extra.join(' og ') : ''}.`);
    } catch (err) { toast(err.message, 'err', 6000); }
  } },
  h('p.muted.small', { text: `Tar med alle voller og trekasser, venstre- og høyrebegrensning, objekter fra banemalen og objekter du har merket (${n} objekt), pluss banens bredde og dybde. Hindringer og annet utstyr tas ikke med.` }),
  form.el,
  h('label.check', {}, withTargets, nT + nA ? ` Ta med ${extrasText(nT, nA)} – den som bruker banemalen velger med eller uten skiver. NS tas aldri med.` : ' Ta med skivene og operasjonsområdet (AO) – stagen har ingen mål eller AO'),
  h('div.field', {}, h('label', { for: 'facTarget', text: 'Lagre som' }), target),
  h('div.actions', {}, h('button.primary', { type: 'submit', text: 'Lagre banemal' })));
  const m = modal('Lagre som banemal', body);
  body.querySelector('input')?.focus();
}

// Banen: voller, trekasser, venstre- og høyrebegrensning (faste på banen), objekter fra banemalen og det brukeren har valgt.
let SEL = new Set();
const FIXED_TYPES = ['berm', 'holderTrack', 'left', 'right'];
function factLayer(s) {
  return s.items.filter((o) => (o.layer === 'facility' || FIXED_TYPES.includes(o.type) || SEL.has(o.id)) && !CATALOG[o.type]?.noShoot); // NS er aldri med i en banemal
}
const isTarget = (o) => !!CATALOG[o.type]?.scoring && !CATALOG[o.type]?.noShoot;
/** Målene i stagen som ikke allerede er en del av banen. NS tas aldri med i en banemal. */
function targetItems(s) {
  const fac = new Set(factLayer(s).map((o) => o.id));
  return s.items.filter((o) => isTarget(o) && !fac.has(o.id));
}
/** Operasjonsområdet (AO) i stagen, hvis det ikke allerede er en del av banen. */
function aoItems(s) {
  const fac = new Set(factLayer(s).map((o) => o.id));
  return s.items.filter((o) => o.type === 'ao' && !fac.has(o.id));
}
function facilityData(s, withTargets = false) {
  const d = { site: { width: s.site.width, depth: s.site.depth }, items: clone(factLayer(s)).map(({ gen, ...o }) => ({ ...o, layer: 'facility', locked: true })) };
  if (withTargets) {
    const t = targetItems(s);
    if (t.length) d.targets = clone(t).map(({ gen, ...o }) => ({ ...o, layer: 'stage', locked: false }));
    const a = aoItems(s);
    if (a.length) d.ao = clone(a).map(({ gen, ...o }) => ({ ...o, layer: 'stage', locked: false }));
  }
  return d;
}
/**
 * Legger skivene fra en banemal inn i stagen som vanlige (ulåste) objekter. Nye id-er ved kollisjon
 * (koblinger som NS-overlegg og utløsere følger med), våpen tilpasses øvelsestypen, og navn som
 * allerede finnes i stagen nummereres på nytt.
 */
function addTargets(s, targets) {
  const ids = new Map();
  const tg = clone(targets).map((o) => { const id = o.id && !s.items.some((x) => x.id === o.id) ? o.id : uid(); ids.set(o.id, id); return { ...o, id, layer: 'stage', locked: false }; });
  for (const o of tg) {
    for (const k of ['parent', 'link']) if (o[k] && ids.has(o[k])) o[k] = ids.get(o[k]);
    if (o.parent && !tg.some((x) => x.id === o.parent)) { delete o.parent; delete o.ox; delete o.oz; }
    if (o.guardLine && !s.items.some((x) => x.id === o.guardLine)) delete o.guardLine;
    if (CATALOG[o.type]?.scoring && s.mode !== 'combined' && o.weapon && o.weapon !== s.mode) o.weapon = s.mode;
    if (o.label && s.items.some((x) => x.label === o.label)) o.label = autoLabel(s, o.type);
    s.items.push(o);
  }
}
function markFacility(store, row) {
  store.mutate((s) => {
    for (const o of factLayer(s)) { o.layer = 'facility'; o.locked = true; }
    s.facility = { id: row.id, name: row.name, revision: row.revision };
  });
}
