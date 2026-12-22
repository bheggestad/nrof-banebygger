// Appskall: innlogging, sider, verktøylinje, paneler, lagring og hurtigtaster.
import { store } from './core/store.js';
import { outbox, withTimeout } from './data/outbox.js';
import { newStage, normalizeStage, serialize, FORMAT, LABEL_MODES, typeLabelOn, labelByDefault } from './core/stage.js';
import { CATALOG, CATEGORIES } from './core/catalog.js';
import { stageThumb } from './core/thumb.js';
import { isLegacy, importLegacy } from './core/legacy.js';
import { Editor, lowerName } from './editor.js';
import { Plan2D } from './view/plan2d.js';
import { api } from './data/api.js';
import { can } from './data/perms.js';
import { CONFIG } from './config.js';
import { $, $$, h, esc, toast, modal, confirmBox, choiceBox, download, pickFile, hiddenTag } from './ui/dom.js';
import { mergeStage } from './core/stagemerge.js';
import { buildPalette, renderProps, renderStagePanel, renderChecks, renderTargets, layoutThumb } from './ui/panels.js';
import { openPrint } from './ui/print.js';
import { openLibrary, facilityInto, saveFacilityFlow, listBanemaler, getBanemal, targetCount, aoCount, extrasText } from './ui/library.js';
import { LAYOUTS, applySite } from './core/site.js';
import { renderLogin, renderInactive, renderBranchPick, openAccount } from './ui/login.js';
import { isMember, isReleased, releaseDate, dmy } from './core/matchaccess.js';
import { iconize, setText } from './ui/icons.js';
import { startTour, CHAPTERS, tourSeenKey, tourDue } from './ui/tour.js';
import { showNotice } from './ui/notice.js';
import { openFeedback } from './ui/feedback.js';
import { watchErrors, sendErrors, reportError } from './data/errorlog.js';
import { watchUpdates, applyUpdate } from './data/updates.js';
import { VERSION } from './version.js';

const DRAFT = 'nrof-banebygger-draft-v1';
let editor, plan, view3d = null, view3dLoading = null;
let viewMode = new URLSearchParams(location.search).get('view') || localStorage.getItem('nrof-view') || '2d';
if (!['2d', '3d', 'split'].includes(viewMode)) viewMode = '2d';
let rightTab = 'props';
let myMatches = []; // stevner brukeren kan se (for kobling stage ↔ stevne)

// ======================= Oppstart =======================
async function boot() {
  watchErrors(api);
  document.title = CONFIG.appName;
  iconize(document.body); // knappene i index.html
  rememberDeepLink();
  window.addEventListener('hashchange', () => { if (api.user?.active && !$('#app').hidden) openDeepLink(); else openDeepLinkAnon(); });
  watchNet();
  try { await api.init(); } catch (e) { console.error(e); toast('Kunne ikke koble til serveren: ' + e.message, 'err', 10000); }
  // QR-kode skannet uten innlogging: stager i et stevne vises for alle fra og med stevnedagen.
  if (!api.user?.active) openDeepLinkAnon();
  api.onAuth((event) => {
    if (event === 'PASSWORD_RECOVERY') { showApp(); openAccount(api, { forceNewPassword: true }); return; }
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') route();
  });
  route();
}

// ---------- Uten nett (4A) ----------
// Service workeren (sw.js) lagrer appens filer på enheten, så den kan åpnes uten nett etter første gang.
function watchNet() {
  const upd = () => { const b = $('#netBadge'); if (b) b.hidden = navigator.onLine !== false && !api.offline; };
  window.addEventListener('online', () => setTimeout(upd, 1500)); window.addEventListener('offline', upd);
  setInterval(upd, 10000); setTimeout(upd, 1500);
}
/** Lagrer appen på enheten og følger med på nye versjoner. Bare for dem som er logget inn (ikke for den som bare skanner en QR-kode). */
let offlineStarted = false;
async function startOffline() {
  if (offlineStarted || !('serviceWorker' in navigator) || location.protocol === 'file:') return;
  offlineStarted = true;
  const q = new URLSearchParams(location.search);
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && q.get('sw') !== '1') { // utvikling og tester: alltid filene fra disken
    for (const r of await navigator.serviceWorker.getRegistrations().catch(() => [])) r.unregister();
    return;
  }
  try {
    await watchUpdates(() => showNotice('versjon', 'En ny versjon av banebyggeren er klar.', [['Oppdater nå', updateNow, true], ['Senere']]));
    warmCache();
  } catch (e) { console.warn('Service worker:', e); }
}
/** Ny versjon: det som er tegnet, lagres først. Påbegynt skåring ligger allerede på enheten (data/drafts.js). */
async function updateNow() {
  if (store.dirty && canAutosave() && !autoPaused) { try { await withTimeout(saving || pushStage(true), 5000); } catch { /* utkastet på enheten tar vare på resten */ } }
  if (editor) writeDraft();
  applyUpdate();
}
/** Bibliotekene fra jsdelivr og delene som lastes senere (3D, QR-kode) hentes én gang via service workeren, så de er lagret. Appens egne filer lagrer den selv. */
async function warmCache() {
  if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  await new Promise((r) => setTimeout(r, 3000));
  if (navigator.onLine === false) return;
  const urls = new Set(performance.getEntriesByType('resource').map((e) => e.name.split('#')[0]).filter((u) => u.startsWith('https://cdn.jsdelivr.net/')));
  for (const u of urls) { try { await fetch(u); } catch { /* prøves neste gang */ } }
  for (const p of ['./view/view3d.js', './ui/print.js']) { try { const m = await import(p); await m.qrCode?.('x'); } catch { /* ignorer */ } }
  window.dispatchEvent(new Event('nrof-offline-ready'));
}

/** Ny, tom stage. Den som tegner, er skytebaneleder til noe annet skrives under Stage / brief. */
function freshStage() { const s = newStage(); s.meta.rso = (api.user?.full_name || '').slice(0, 80); return s; }

let started = false;
function route() { try { showRoute(); } finally { window.nrofReady?.(); } } // «Laster …» fjernes (index.html)
function showRoute() {
  const gate = $('#gate');
  if (!api.user) { gate.hidden = false; $('#app').hidden = true; renderLogin(gate, api); return; }
  if (!api.user.active) { gate.hidden = false; $('#app').hidden = true; renderInactive(gate, api); return; }
  // Første innlogging: medlemmet velger lokalavdeling (Bergen er forhåndsvalgt).
  if (!api.user.branch) { gate.hidden = false; $('#app').hidden = true; renderBranchPick(gate, api, route); return; }
  showApp();
}

function showApp() {
  $('#gate').hidden = true;
  $('#app').hidden = false;
  if (!started) {
    started = true; startEditor();
    // En lenke/QR-kode til en stage åpnes først – da venter omvisningen til neste gang.
    if (!localStorage.getItem(VIS_KEY) && !/[#&](vis|res)=/.test(location.hash)) firstTour();
    startOffline();
    setTimeout(() => { sendErrors(); remindBackup(); }, 4000);
  }
  outbox.start(api); // resultater fra skåring uten nett sendes så snart det er kontakt
  updateUserUi();
  openDeepLink(); // QR-kode/lenke til en stage
}

/** Antall ubehandlede tilbakemeldinger på Admin-knappen (bare administrator). */
async function updateInbox() {
  if (api.user?.role !== 'admin') return;
  const n = await api.openFeedback().catch(() => 0);
  for (const b of $$('#userMenuBtn, #adminBtn')) { b.querySelector('.count')?.remove(); if (n) b.append(h('span.count', { text: String(n), title: `${n} ${n === 1 ? 'ny tilbakemelding' : 'nye tilbakemeldinger'}` })); }
}
/** Administratoren minnes på sikkerhetskopi når det er over et år siden sist (eller den aldri er tatt). */
async function remindBackup() {
  if (api.user?.role !== 'admin') return;
  const key = 'nrof-backup-snooze:' + api.user.id;
  if (+localStorage.getItem(key) > Date.now()) return;
  const last = await api.lastBackup().catch(() => undefined);
  if (last === undefined || (last && Date.now() - new Date(last) < 365 * 864e5)) return;
  showNotice('kopi', last ? `Det er over ett år siden siste sikkerhetskopi (${dmy(last.slice(0, 10))}).` : 'Det er ikke tatt sikkerhetskopi av stager og stevner ennå.',
    [['Last ned sikkerhetskopi', async () => { const { takeBackup } = await import('./ui/admin.js'); takeBackup(api); }, true], ['Minn meg på det om en måned', () => localStorage.setItem(key, String(Date.now() + 30 * 864e5))]]);
}

function updateUserUi() {
  const u = api.user;
  setText($('#userMenuBtn'), '👤 ' + (u.full_name || u.email || 'Konto') + ' ▾');
  $('#adminBtn').hidden = !can(u, 'manage_users') && !can(u, 'invite_members');
  setText($('#adminBtn'), can(u, 'manage_users') ? '⚙ Admin – medlemmer og tilganger …' : '⚙ Medlemmer …');
  updateInbox();
  $('#logoutBtn').hidden = $('#logoutSep').hidden = api.mode !== 'supabase';
  const fac = $('#saveFacBtn');
  fac.disabled = !can(u, 'manage_facilities');
  fac.title = fac.disabled ? 'Krever rollen superbruker eller administrator' : 'Lagre voller, trekasser og andre faste ting i banemalbiblioteket';
  $('#modeBadge').hidden = api.mode !== 'local';
  updateTitle();
}

// ======================= Editor =======================
function startEditor() {
  editor = new Editor(store, $('#status'));
  editor.coordEl = $('#coords');
  plan = new Plan2D($('#v2d'), store, editor);
  editor.views = [plan];
  editor.onView3dMode = (m) => { $('#fpHelp').hidden = m !== 'shooter'; $$('[data-3d="shooter"]').forEach((b) => b.classList.toggle('on', m === 'shooter')); $$('[data-3d="labels"]').forEach((b) => b.classList.toggle('on', !!view3d?.labelsOn)); };
  editor.reveal = (id) => plan.reveal(id);
  buildPalette($('#palette'), editor, { place: placeInView });
  bindToolbar();
  bindMenus();
  bindKeys();
  bindPanels();

  store.addEventListener('change', (e) => { if (!e.detail?.preview) { scheduleSide(); scheduleAutosave(); } updateTitle(); saveDraft(); });
  window.addEventListener('online', () => scheduleAutosave());
  startPull();
  store.addEventListener('select', () => { if (store.selection.size && rightTab !== 'props') setRightTab('props'); else renderSide(); });
  store.addEventListener('saved', updateTitle);
  editor.addEventListener('tool', () => { updateToolUi(); updateDrawBar(); });
  editor.addEventListener('draw', updateDrawBar);

  // Gjenopprett utkast fra forrige økt.
  const draft = readDraft();
  if (new URLSearchParams(location.search).has('demo')) loadDemo(false);
  else if (draft) {
    try { store.load(normalizeStage(draft.stage), draft.doc, draft.base ? normalizeStage(draft.base) : draft.dirty ? null : undefined); store.dirty = !!draft.dirty; scheduleAutosave(); toast(draft.dirty ? 'Ulagrede endringer fra forrige gang er gjenopprettet.' : 'Fortsetter der du slapp.'); }
    catch { store.load(freshStage()); }
  } else store.load(freshStage());
  setView(viewMode);
  setRightTab('props');
  loadMatches().then(() => { if (store.doc?.match_id) withMatchFlag(store.doc); updateTitle(); });
  requestAnimationFrame(() => plan.fit());
  window.addEventListener('beforeunload', (e) => { if (store.dirty && api.mode === 'supabase' && !window.nrofReloading) { e.preventDefault(); e.returnValue = ''; } });
}

let sideTimer = null;
function scheduleSide() { clearTimeout(sideTimer); sideTimer = setTimeout(renderSide, 60); }
function renderSide() {
  // Ikke tegn panelet på nytt mens brukeren skriver i det (fokus og markør ville forsvunnet).
  const host = $('#side');
  const a = document.activeElement;
  const typing = host.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(text|search|email|range)$/.test(a.type)));
  if (rightTab === 'checks') { renderChecks(host, store, $('#checkBadge')); return; }
  renderChecks(document.createElement('div'), store, $('#checkBadge')); // bare merket i fanen
  if (typing) return;
  if (rightTab === 'props') renderProps(host, store, editor);
  else if (rightTab === 'stage') { renderStagePanel(host, store, { onSiteChanged: fitAll, fillPeople }); const mb = matchBox(); if (mb) host.prepend(mb); }
  else if (rightTab === 'targets') renderTargets(host, store);
}
// ---------- Stevne ↔ stage ----------
async function loadMatches() { try { myMatches = await api.listMatches(); } catch { myMatches = []; } return myMatches; }
const matchOf = (id) => myMatches.find((m) => m.id === id) || null;
/** Dokument med flagg for om brukeren arrangerer stevnet stagen hører til (gir redigeringsrett). */
function withMatchFlag(doc) { if (doc?.match_id) doc.matchMember = isMember(matchOf(doc.match_id), api.user.id); return doc; }
function setDocMatch(matchId) {
  // Stager i et stevne er aldri private.
  store.doc = withMatchFlag({ ...(store.doc || { id: null, kind: 'stage' }), match_id: matchId || null, ...(matchId ? { visibility: 'club' } : {}) });
  store.dirty = true;
  updateTitle(); saveDraft(); renderSide();
}
/** Boks øverst i Stage-fanen: hvilket stevne stagen hører til, og om den er skjult. */
function matchBox() {
  const d = store.doc;
  const box = h('fieldset.box.match-link', {}, h('legend', { text: 'Stevne' }));
  if (d?.match_id) {
    const m = matchOf(d.match_id), rel = releaseDate(m?.match_date);
    box.append(h('p', {}, h('strong', { text: m?.name || 'Stevne' }), m?.match_date ? ' · ' + dmy(m.match_date) : '', ' ', hiddenTag(m)));
    box.append(h('p.small', { text: m && isReleased(m) ? 'Stevnet er over – stagen er delt med klubben.' : `Skjult for resten av klubben${rel ? ' til ' + dmy(rel) : ' til dagen etter stevnet'}. Bare arrangørene av stevnet ser den.` }));
    if (!m || isMember(m, api.user.id)) box.append(h('button.link', { type: 'button', text: 'Ta stagen ut av stevnet', onclick: async () => {
      if (await confirmBox('Ta stagen ut av stevnet? Den blir synlig for hele klubben når du lagrer.', 'Ta ut')) setDocMatch(null);
    } }));
    return box;
  }
  const open = myMatches.filter((m) => !m.archived && !isReleased(m) && isMember(m, api.user.id));
  if (!open.length) return null;
  const sel = h('select', { 'aria-label': 'Legg stagen i et stevne' }, h('option', { value: '', text: 'Ikke i noe stevne (synlig for klubben)' }), ...open.map((m) => h('option', { value: m.id, text: `${m.name}${m.match_date ? ' – ' + dmy(m.match_date) : ''}` })));
  sel.addEventListener('change', async () => {
    if (!sel.value) return;
    if (d?.id && !(await confirmBox('Stagen har vært synlig i klubbens bibliotek. Den skjules for andre enn arrangørene fra du lagrer. Fortsette?', 'Legg i stevnet'))) { sel.value = ''; return; }
    setDocMatch(sel.value);
  });
  box.append(h('div.field', {}, h('label', { text: 'Legg stagen i et stevne du arrangerer' }), sel), h('p.muted.small', { text: 'Da er den skjult for resten av klubben til dagen etter stevnet.' }));
  return box;
}

function setRightTab(t) {
  rightTab = t;
  $$('#sideTabs button[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  renderSide();
}

function updateTitle() {
  const s = store.stage, d = store.doc;
  const name = s.meta.title || 'Ny stage';
  const dt = setText($('#docTitle'), (!d?.match_id && d?.visibility === 'private' ? 'Privat: ' : '') + name);
  if (d?.match_id) { const tag = hiddenTag(matchOf(d.match_id)); if (tag) dt.append(' ', tag); }
  const auto = store.dirty && canAutosave() && !autoPaused;
  $('#docState').textContent = !store.dirty ? (d?.id ? 'lagret' : '') : autoError ? '● ikke lagret' : saving ? 'lagrer …' : auto ? '● lagres straks' : '● ikke lagret';
  $('#docState').className = store.dirty ? 'dirty' : 'clean';
  $('#docState').title = autoError ? 'Ikke lagret: ' + autoError + ' Prøver igjen automatisk.' : auto ? 'Endringene lagres automatisk noen sekunder etter at du har sluttet å endre.' : '';
  $('#readOnly').hidden = !isReadOnly();
  $('#saveInfo').textContent = !d?.id ? 'Ikke lagret i biblioteket ennå. Etter første «Lagre» lagres endringene automatisk.' : (!store.dirty ? 'Lagret · ' : autoError ? '● Ikke lagret (' + autoError + ') · ' : auto ? '● Lagres automatisk · ' : '● Endringer er ikke lagret · ') + 'versjon ' + (d.revision || 1) + (isReadOnly() ? ' · kun visning – «Lagre» lager en kopi' : '');
  document.title = (store.dirty ? '● ' : '') + name + ' – ' + CONFIG.appName;
}
function isReadOnly() { const d = store.doc; return !!(d?.id && !can(api.user, 'edit', withMatchFlag(d))); }

// ---------- Visning ----------
async function setView(m) {
  viewMode = m;
  localStorage.setItem('nrof-view', m);
  const views = $('#views');
  views.dataset.mode = m;
  $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === m));
  if (m !== '2d') {
    await ensure3d();
    view3d?.setActive(true);
  } else view3d?.setActive(false);
  // Skissen får ny bredde (delt/hel): tilpass så hele stagen synes.
  requestAnimationFrame(() => plan.fit());
}
async function ensure3d() {
  if (view3d) return view3d;
  if (!view3dLoading) {
    $('#v3d').append(h('p.muted.pad#load3d', { text: 'Laster 3D …' }));
    view3dLoading = import('./view/view3d.js').then(({ View3D }) => {
      $('#load3d')?.remove();
      view3d = new View3D($('#v3d'), store, editor);
      editor.views.push(view3d);
      return view3d;
    }).catch((e) => { $('#load3d')?.remove(); $('#v3d').append(h('p.warn.pad', { text: '3D kunne ikke lastes: ' + e.message })); console.error(e); reportError(e, '3D'); });
  }
  return view3dLoading;
}

// ---------- Verktøylinje ----------
function bindToolbar() {
  $$('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view)));
  $$('#sideTabs button[data-tab]').forEach((b) => b.addEventListener('click', () => setRightTab(b.dataset.tab)));
  const act = {
    select: () => editor.setTool({ kind: 'select' }),
    measure: () => editor.startMeasure(),
    snap: () => { editor.snapOn = !editor.snapOn; editor.emitTool(); },
    undo: () => store.undo(),
    redo: () => store.redo(),
    fit: () => { plan.fit(); if (view3d?.active) view3d.frame(); },
    // I delt visning zoomer begge; i ren 3D bare 3D.
    zoomIn: () => { if (viewMode !== '3d') plan.zoom(1.25); if (view3d?.active) view3d.zoom(1.25); },
    zoomOut: () => { if (viewMode !== '3d') plan.zoom(0.8); if (view3d?.active) view3d.zoom(0.8); },
  };
  $$('[data-act]').forEach((b) => b.addEventListener('click', () => act[b.dataset.act]?.()));
  const v3 = {
    orbit: () => view3d?.frame(),
    top: () => view3d?.topView(),
    shooter: () => { view3d?.shooterView(); view3d?.renderer.domElement.focus(); },
    labels: () => { if (!view3d) return; view3d.labelsOn = !view3d.labelsOn; view3d.labels.domElement.hidden = !view3d.labelsOn; $$('[data-3d="labels"]').forEach((b) => b.classList.toggle('on', view3d.labelsOn)); },
    ghost: () => setGhost(!view3d?.ghost.on),
    shot: () => { const url = view3d?.snapshot(1600, 1000); if (url) { const a = h('a', { href: url, download: (store.stage.meta.title || 'stage') + '-3d.png' }); document.body.append(a); a.click(); a.remove(); } },
  };
  $$('[data-3d]').forEach((b) => b.addEventListener('click', async () => { await ensure3d(); v3[b.dataset['3d']]?.(); }));
  // Gjennomsiktige vegger: å dra i glidebryteren slår det også på. Prosenten huskes i nettleseren.
  const gp = $('#ghostPct'), saved = +localStorage.getItem('nrof-ghost-pct');
  if (saved >= 10 && saved <= 95) gp.value = saved;
  $('#ghostPctText').textContent = gp.value + ' %';
  gp.addEventListener('input', async () => { $('#ghostPctText').textContent = gp.value + ' %'; localStorage.setItem('nrof-ghost-pct', gp.value); await ensure3d(); setGhost(true); });
  updateToolUi();
}
function setGhost(on) {
  if (!view3d) return;
  view3d.setGhost(on, $('#ghostPct').value);
  $$('[data-3d="ghost"]').forEach((b) => b.classList.toggle('on', view3d.ghost.on));
  $('.ghost-pct')?.classList.toggle('off', !view3d.ghost.on);
}
function updateToolUi() {
  const t = editor.tool.kind;
  $$('[data-act="select"]').forEach((b) => b.classList.toggle('on', t === 'select'));
  $$('[data-act="measure"]').forEach((b) => b.classList.toggle('on', t === 'measure'));
  $$('[data-act="snap"]').forEach((b) => { b.classList.toggle('on', editor.snapOn); setText(b, '🧲 Snapping: ' + (editor.snapOn ? 'på' : 'av')); b.title = 'Snapping ' + (editor.snapOn ? 'på' : 'av') + ' (S). Hold Alt for å slå av midlertidig.'; });
  $('#views').dataset.tool = t;
}

/** Knapperad øverst i skissen mens en linje eller et område tegnes. */
function updateDrawBar() {
  const t = editor.tool, bar = $('#drawBar');
  if (t.kind !== 'draw') { bar.hidden = true; bar.replaceChildren(); return; }
  const c = CATALOG[t.type], n = t.points.length, min = t.closed ? 3 : 2;
  bar.hidden = false;
  bar.replaceChildren(
    h('b', { text: `Tegner ${c.name} · ${n} ${n === 1 ? 'punkt' : 'punkter'}` }),
    h('button.primary', { type: 'button', text: '✓ Fullfør', title: 'Fullfør (Enter eller dobbeltklikk)', disabled: n < min, onclick: () => editor.finishDrawing() }),
    h('button', { type: 'button', text: '↶ Fjern siste punkt', title: 'Backspace', disabled: !n, onclick: () => editor.undoPoint() }),
    h('button', { type: 'button', text: '✕ Avbryt', title: 'Esc', onclick: () => editor.cancelDraw() }),
    h('span.muted', { text: n < min ? `Klikk i skissen for hvert hjørne (minst ${min}).` : 'Enter/dobbeltklikk fullfører · Backspace · Esc' }));
}

/**
 * Klikk i paletten: objektet legges midt i det du ser, ferdig valgt, så du kan dra det på plass (som i den gamle).
 * Står det allerede noe der, legges det nye litt til siden.
 */
function placeInView(type) {
  const s = store.stage;
  let p = null;
  if (viewMode === '3d' && view3d?.active) { const r = view3d.renderer.domElement.getBoundingClientRect(); p = view3d.groundPoint({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); }
  if (!p) p = plan.viewCenter();
  if (editor.snapOn) { const st = s.site.gridStep || 1; p = { x: Math.round(p.x / st) * st, y: Math.round(p.y / st) * st }; }
  // Ledig plass også for følgeobjektet (popperen til Mikke Mus).
  const comp = CATALOG[type]?.companion;
  const near = (q) => s.items.some((o) => !o.points && !o.parent && Math.hypot(o.x - q.x, o.y - q.y) < 1.2);
  const taken = (q) => near(q) || (comp && near({ x: q.x + comp.x, y: q.y + comp.y }));
  for (let k = 0; k < 60 && taken(p); k++) p = { x: p.x + 1.5, y: p.y + (k % 8 === 7 ? 1.5 : 0) };
  editor.setTool({ kind: 'select' });
  editor.placeAt(type, p);
  if (store.primary?.type === type) editor.statusText(`${CATALOG[type].name} er lagt midt i skissen. Dra det dit det skal stå.`);
}

// ---------- Visning ▾ (rutenett, navn i skissen, symbol- og tekststørrelse) ----------
function renderViewMenu() {
  const host = $('#viewMenu .menu-list'), s = store.stage;
  const upd = (fn, key) => store.mutate(fn, key);
  const grid = h('input', { type: 'checkbox', checked: s.site.showGrid });
  grid.addEventListener('change', () => upd((st) => (st.site.showGrid = grid.checked)));
  const step = h('input', { type: 'number', min: '0.25', max: '50', step: '0.25', value: s.site.gridStep, 'aria-label': 'Rutenett (m)' });
  step.addEventListener('change', () => { const v = parseFloat(step.value.replace(',', '.')); if (Number.isFinite(v)) upd((st) => (st.site.gridStep = Math.max(0.25, Math.min(50, v)))); });
  const mode = h('select', { 'aria-label': 'Navn i skissen' }, ...LABEL_MODES.map(([v, l]) => h('option', { value: v, text: l })));
  mode.value = s.view.labels || 'auto';
  // Nytt hovedvalg: valgene per type nullstilles (objektenes egne valg beholdes).
  mode.addEventListener('change', () => { upd((st) => { if (mode.value === 'auto') delete st.view.labels; else st.view.labels = mode.value; delete st.view.labelTypes; }); renderTypeList(); });
  // Gjelder denne nettleseren, ikke stagen (samme nøkkel som i view3d.js).
  const wood = h('input#sceneryOn', { type: 'checkbox', checked: localStorage.getItem('nrof-3d-skog') !== '0' });
  wood.addEventListener('change', () => { localStorage.setItem('nrof-3d-skog', wood.checked ? '1' : '0'); view3d?.setScenery(wood.checked); });
  const night = h('input#nightOn', { type: 'checkbox', checked: localStorage.getItem('nrof-3d-kveld') === '1' });
  night.addEventListener('change', () => { localStorage.setItem('nrof-3d-kveld', night.checked ? '1' : '0'); view3d?.setNight(night.checked); });
  const slider = (key, min, max, label) => {
    const out = h('output', { text: Math.round(s.view[key] * 100) + ' %' });
    const r = h('input', { type: 'range', min: String(min), max: String(max), step: '0.05', value: s.view[key], 'aria-label': label });
    r.addEventListener('input', () => { out.textContent = Math.round(+r.value * 100) + ' %'; upd((st) => (st.view[key] = +r.value), 'view-' + key); });
    return h('div.vm-field', {}, h('span', { text: label }), h('div.range-row', {}, r, out));
  };
  // Per objekttype: bare typene som finnes i stagen.
  const types = h('div.vm-types');
  const renderTypeList = () => {
    const st = store.stage, present = new Set(st.items.filter((o) => o.label && o.type !== 'text').map((o) => o.type));
    types.replaceChildren();
    for (const [cat, title] of CATEGORIES) {
      const ts = [...present].filter((t) => CATALOG[t]?.cat === cat);
      if (!ts.length) continue;
      types.append(h('div.vm-cat', { text: title }));
      for (const t of ts) {
        const cb = h('input', { type: 'checkbox', checked: typeLabelOn(st, t) });
        cb.addEventListener('change', () => upd((x) => {
          x.view.labelTypes ||= {};
          // Lik standarden for hovedvalget: ingen egen overstyring.
          const def = (x.view.labels || 'auto') === 'all' ? !(t === 'berm' || CATALOG[t]?.supports) : (x.view.labels || 'auto') === 'none' ? false : labelByDefault(t);
          if (cb.checked === def) delete x.view.labelTypes[t]; else x.view.labelTypes[t] = cb.checked;
          if (!Object.keys(x.view.labelTypes).length) delete x.view.labelTypes;
        }));
        types.append(h('label.check', {}, cb, ' ' + CATALOG[t].name));
      }
    }
    if (!types.childElementCount) types.append(h('p.muted.small', { text: 'Ingen objekter med navn i stagen ennå.' }));
  };
  renderTypeList();
  host.replaceChildren(
    h('div.vm-row', {}, h('label.check', {}, grid, ' Rutenett'), h('label.vm-step', {}, step, ' m')),
    h('div.vm-row', {}, h('label.check', { title: 'Skog, åser og himmel rundt banen i 3D. Slå av for enkel bakgrunn, f.eks. på en treg maskin eller for å spare blekk.' }, wood, ' Skog og himmel i 3D')),
    h('div.vm-row', {}, h('label.check', { title: 'Mørk kveld med lyskastere over banen i 3D, slik banen ser ut på kveldsstevner om vinteren.' }, night, ' Kveldsmodus i 3D (lyskastere)')),
    h('div.vm-field', {}, h('span', { text: 'Navn i skissen' }), mode),
    h('details.vm-details', {}, h('summary', { text: 'Velg per objekttype' }), types),
    slider('symbolScale', 0.4, 5, 'Symbolstørrelse'),
    slider('labelScale', 0.4, 3, 'Tekststørrelse'),
    h('p.muted.small', { text: 'Gjelder også utskriften og lagres med stagen. Navnet til et enkelt objekt kan skjules eller vises i egenskapene, og dras i skissen for å flyttes.' }));
}

// ---------- Skjul paletten / sidepanelet (mer plass til skissen) ----------
function bindPanels() {
  const ed = $('#page-editor');
  const apply = () => {
    const hp = localStorage.getItem('nrof-hide-pal') === '1', hs = localStorage.getItem('nrof-hide-side') === '1';
    ed.classList.toggle('hide-pal', hp); ed.classList.toggle('hide-side', hs);
    const pt = $('#palToggle'), st = $('#sideToggle');
    pt.textContent = hp ? '⟩' : '⟨'; pt.title = hp ? 'Vis paletten' : 'Skjul paletten'; pt.setAttribute('aria-label', pt.title);
    st.textContent = hs ? '⟨' : '⟩'; st.title = hs ? 'Vis sidepanelet' : 'Skjul sidepanelet'; st.setAttribute('aria-label', st.title);
    sideWidth();
  };
  const flip = (k) => { localStorage.setItem(k, localStorage.getItem(k) === '1' ? '0' : '1'); apply(); };
  $('#palToggle').addEventListener('click', () => flip('nrof-hide-pal'));
  $('#sideToggle').addEventListener('click', () => flip('nrof-hide-side'));
  // Bredden på sidepanelet: dra i venstrekanten eller trykk ⟷. Lagres på denne enheten; dobbeltklikk gir vanlig bredde.
  const WIDE = 640, MIN = 260, grip = $('#sideGrip'), wideBtn = $('#sideWide');
  const maxW = () => Math.max(MIN, ed.getBoundingClientRect().width - (ed.querySelector('.palette')?.offsetWidth || 0) - 380); // skissen beholder minst 380 px
  function sideWidth() {
    const saved = +localStorage.getItem('nrof-side-w') || 0;
    const w = saved && !ed.classList.contains('hide-side') ? Math.round(Math.min(Math.max(saved, MIN), maxW())) : 0;
    if (w) ed.style.setProperty('--side-w', w + 'px'); else ed.style.removeProperty('--side-w');
    const wide = w >= 500;
    wideBtn.classList.toggle('on', wide);
    wideBtn.title = wide ? 'Vanlig bredde på panelet' : 'Bredere panel (lettere å skrive briefen)'; wideBtn.setAttribute('aria-label', wideBtn.title);
  }
  const setW = (w) => { if (w) localStorage.setItem('nrof-side-w', String(Math.round(w))); else localStorage.removeItem('nrof-side-w'); sideWidth(); };
  wideBtn.addEventListener('click', () => setW(wideBtn.classList.contains('on') ? 0 : WIDE));
  grip.addEventListener('dblclick', () => setW(0));
  grip.addEventListener('keydown', (e) => { // tastatur: piltastene endrer bredden
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); setW(Math.min(maxW(), Math.max(MIN, ed.querySelector('.side').offsetWidth + (e.key === 'ArrowLeft' ? 40 : -40))));
  });
  grip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch { /* ukjent peker */ } grip.classList.add('drag'); ed.classList.add('resizing');
    const right = ed.getBoundingClientRect().right, mx = maxW();
    const move = (ev) => { localStorage.setItem('nrof-side-w', String(Math.round(Math.min(mx, Math.max(MIN, right - ev.clientX))))); sideWidth(); };
    const up = () => { grip.removeEventListener('pointermove', move); grip.classList.remove('drag'); ed.classList.remove('resizing'); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up, { once: true }); grip.addEventListener('pointercancel', up, { once: true });
  });
  addEventListener('resize', () => sideWidth());
  apply();
  // Mobil: paletten og sidepanelet åpnes nedenfra med knappene i bunnen (samme knapp lukker igjen).
  const sheet = (k) => {
    for (const x of ['pal', 'side']) ed.classList.toggle('mob-' + x, x === k && !ed.classList.contains('mob-' + x));
    $$('.mob-bar [data-mob]').forEach((b) => b.classList.toggle('on', ed.classList.contains('mob-' + b.dataset.mob)));
  };
  $$('.mob-bar [data-mob]').forEach((b) => b.addEventListener('click', () => sheet(b.dataset.mob)));
  // Et objekt er lagt inn fra paletten: lukk den, så det synes i skissen.
  const closePal = () => { if (ed.classList.contains('mob-pal')) sheet('pal'); };
  $('#palette').addEventListener('click', (e) => { if (e.target.closest('.pal') && matchMedia('(max-width: 620px)').matches) setTimeout(closePal, 60); });
  document.addEventListener('paldrop', () => setTimeout(closePal, 60));
}

// ---------- Menyer ----------
function bindMenus() {
  const on = (id, fn) => $(id).addEventListener('click', (e) => { closeMenus(); fn(e); });
  on('#newBtn', () => newStageFlow());
  on('#libBtn', () => openLibrary(libCtx()));
  on('#saveBtn', () => save());
  on('#saveAsBtn', () => saveAs());
  on('#saveFacBtn', () => saveFacilityFlow({ api, store }));
  on('#exportBtn', exportJson);
  on('#importBtn', importJson);
  on('#printBtn', printFlow);
  on('#userBtn', () => openAccount(api));
  on('#adminBtn', async () => { const { openAdmin } = await import('./ui/admin.js'); openAdmin(api, { onFeedback: updateInbox }); });
  on('#logoutBtn', () => api.signOut().then(() => location.reload()));
  on('#matchBtn', () => showPage('match'));
  on('#builderBtn', () => showPage('editor'));
  on('#helpBtn', showHelp);
  $$('.menu > button').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const m = b.parentElement, open = !m.classList.contains('open');
    closeMenus();
    if (open && m.id === 'viewMenu') renderViewMenu();
    if (open && m.id === 'lagreMenu') updateTitle();
    m.classList.toggle('open', open);
  }));
  document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) closeMenus(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.menu.open')) closeMenus(); });
}
function closeMenus() { $$('.menu.open').forEach((m) => m.classList.remove('open')); }

async function showPage(p) {
  $('#page-editor').hidden = p !== 'editor';
  $('#page-match').hidden = p !== 'match';
  $('#builderBtn').classList.toggle('on', p === 'editor');
  $('#matchBtn').classList.toggle('on', p === 'match');
  // Byggerens knapper (Hent, Lagre, Skriv ut og stagenavnet) vises ikke på Stevne-siden.
  document.body.classList.toggle('on-match', p === 'match');
  closeMenus();
  if (p === 'match') { const { renderMatches } = await import('./ui/match.js'); renderMatches($('#page-match'), api, matchCtx); }
  else { plan.render(); if (viewMode !== '2d') view3d?.setActive(true); loadMatches().then(() => rightTab === 'stage' && renderSide()); }
  if (p === 'match') view3d?.setActive(false);
}

/** Navneforslag til skytebaneleder: medlemmene brukeren kan se (hentes én gang). */
let people = null;
function fillPeople(list) {
  people ||= api.members().then((r) => [...new Set(r.map((p) => p.full_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nb'))).catch(() => { people = null; return []; });
  people.then((names) => list.replaceChildren(...names.map((n) => h('option', { value: n }))));
}

/** Stevnesiden kan tegne en planlagt øvelse i byggeren og åpne stevnets stager. */
const matchCtx = {
  // Planlagt øvelse → «Ny stage» med navn, nummer, type, banemal og magasinkrav fra øvelsen. Lagres den, kobles den til øvelsen.
  buildStage: async (m, slot, no) => {
    if (!(await guardDirty())) return;
    let facility = null;
    if (slot.facilityId) { try { const r = (await listBanemaler(api)).find((x) => x.id === slot.facilityId); if (r) facility = await getBanemal(api, r); } catch { /* uten banemal */ } }
    await showPage('editor'); await loadMatches();
    newStageFlow({ match: m, slot, stageNo: no, title: slot.title, mode: slot.mode, rules: slot.rules, facility, skipGuard: true });
  },
  openStage: async (id, rso = '') => {
    if (!(await guardDirty())) return;
    try { const row = await api.getStage(id); await showPage('editor'); await loadMatches(); openFromLibrary(row, normalizeStage(row.data), { skipGuard: true, rso }); } catch (e) { toast(e.message, 'err'); }
  },
};

async function guardDirty() {
  if (store.dirty && canAutosave() && !autoPaused) { if (saving) await saving; if (store.dirty) await pushStage(true); }
  if (!store.dirty) return true;
  return confirmBox('Du har endringer som ikke er lagret i biblioteket. Forkaste dem?', 'Forkast endringene');
}

/** Felles for biblioteket: åpne stage, eller lage ny stage på en banemal. */
function libCtx() { return { api, store, open: openFromLibrary, newFromFacility: (fac) => newStageFlow({ facility: fac }), newStage: () => newStageFlow() }; }

function fitAll() { requestAnimationFrame(() => { plan.fit(); if (view3d?.active) view3d.frame(); }); }

/** Lite miniatyrbilde av en banemal: banen, trekasser, voller og vegger sett ovenfra. */
function facilityThumb(data) {
  const W = data?.site?.width || 30, D = data?.site?.depth || 30;
  const lines = (data?.items || []).filter((o) => Array.isArray(o.points) && o.points.length >= 2);
  let x0 = 0, y0 = 0, x1 = W, y1 = D;
  for (const o of lines) for (const p of o.points) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  const k = Math.min(50 / (x1 - x0 || 1), 40 / (y1 - y0 || 1)), ox = 30 - (x0 + x1) / 2 * k, oy = 25 - (y0 + y1) / 2 * k;
  const P = (p) => `${(ox + p.x * k).toFixed(1)},${(oy + p.y * k).toFixed(1)}`;
  let svg = `<rect x="${ox.toFixed(1)}" y="${oy.toFixed(1)}" width="${(W * k).toFixed(1)}" height="${(D * k).toFixed(1)}" fill="#f3f5ef" stroke="#b7c3bd" stroke-dasharray="3 2"/>`;
  for (const o of lines) {
    const pts = o.points.map(P).join(' ');
    if (o.type === 'holderTrack' && o.bermMode) svg += `<polyline points="${pts}" fill="none" stroke="#8d8a82" stroke-width="7" stroke-linejoin="round"/>`;
    const [col, sw] = o.type === 'holderTrack' ? ['#3f6b3a', 3] : o.type === 'berm' ? ['#8d8a82', 6] : ['#7c6545', 2];
    svg += `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linejoin="round"/>`;
  }
  return `<svg viewBox="0 0 60 50" aria-hidden="true">${svg}</svg>`;
}

/** Ny stage: navn, øvelsestype, størrelse og banetype – eller en banemal – i én dialog. opts.facility: forhåndsvalgt banemal. */
async function newStageFlow(opts = {}) {
  if (!opts.skipGuard && !(await guardDirty())) return;
  const title = h('input#nsTitle', { type: 'text', maxlength: '120', placeholder: 'F.eks. Julestevne N3 2026 - pistolstage', value: opts.title || '' });
  const mode = h('select#nsMode', {}, ...[['rifle', 'Rifle'], ['pistol', 'Pistol'], ['combined', 'Kombinert']].map(([v, l]) => h('option', { value: v, text: l })));
  if (opts.mode) mode.value = opts.mode;
  const width = h('input#nsW', { type: 'number', min: '5', max: '500', step: '1', value: '30' });
  const depth = h('input#nsD', { type: 'number', min: '5', max: '500', step: '1', value: '30' });
  let layout = 'straight', facility = opts.facility || null, facs = null;
  if (facility?.data?.site) { width.value = facility.data.site.width || width.value; depth.value = facility.data.site.depth || depth.value; }
  const choices = LAYOUTS.map(([v, l]) => [v, l, layoutThumb(v)]);
  const short = { none: 'Ingen voll', straight: 'Rett', 'L-left': 'L venstre', 'L-right': 'L høyre', U: 'Hestesko' };
  const pick = h('div.layout-pick', { role: 'group', 'aria-label': 'Banetype' });
  const facPick = h('div.layout-pick.fac-pick', { role: 'group', 'aria-label': 'Banemaler' });
  // Banemal med skiver og/eller AO: velg med eller uten (med er standard).
  const withTargets = h('input#nsTargets', { type: 'checkbox', checked: true });
  const targetsRow = h('label.check', {}, withTargets, h('span'));
  const btn = (on, label, html, onclick) => h('button' + (on ? '.on' : ''), { type: 'button', title: label, 'aria-pressed': String(on), html, onclick });
  const renderPick = () => {
    pick.replaceChildren(...choices.map(([v, l, svg]) => btn(!facility && layout === v, l, svg + `<span>${short[v]}</span>`, () => { layout = v; facility = null; renderPick(); })));
    const nT = targetCount(facility), nA = aoCount(facility);
    targetsRow.hidden = !(nT + nA);
    targetsRow.lastChild.textContent = ` Ta med ${extrasText(nT, nA)} fra banemalen`;
    if (!facs) facPick.replaceChildren(h('p.muted.small', { text: 'Henter banemaler …' }));
    else if (!facs.length) facPick.replaceChildren(h('p.muted.small', { text: 'Ingen banemaler ennå. En superbruker eller administrator lager dem under 💾 Lagre ▾ → «Lagre som banemal …».' }));
    else facPick.replaceChildren(...facs.map((f) => btn(facility?.id === f.id, [f.site_name, f.range_name ? 'bane ' + f.range_name : '', f.description].filter(Boolean).join(' · ') || f.name, facilityThumb(f.data) + `<span>${esc(f.name)}</span>`, () => {
      facility = f;
      if (f.data?.site?.width) width.value = f.data.site.width;
      if (f.data?.site?.depth) depth.value = f.data.site.depth;
      renderPick();
    })));
  };
  renderPick();
  (async () => {
    try {
      const rows = await listBanemaler(api);
      facs = (await Promise.all(rows.map((r) => getBanemal(api, r).catch(() => null)))).filter((f) => f && f.data);
    } catch { facs = []; }
    if (facility && !facs.some((f) => f.id === facility.id)) facs.unshift(facility);
    renderPick();
  })();
  const body = h('form.pad.new-stage', { onsubmit: (e) => {
    e.preventDefault();
    const s = freshStage();
    s.meta.title = title.value.trim().slice(0, 120);
    s.mode = mode.value;
    const W = Math.min(500, Math.max(5, +width.value || 30)), D = Math.min(500, Math.max(5, +depth.value || 30));
    if (facility) facilityInto(s, facility, { targets: withTargets.checked });
    else { s.site.layout = layout; }
    s.site.width = W; s.site.depth = D;
    if (!facility) applySite(s);
    if (opts.stageNo) s.meta.stageNo = String(opts.stageNo);
    if (opts.slot?.rso) s.meta.rso = opts.slot.rso;
    if (opts.rules) for (const k of ['allMagsCarried', 'forcedMagChange']) s.rules[k] = !!opts.rules[k];
    store.load(s, opts.match ? withMatchFlag({ id: null, kind: 'stage', match_id: opts.match.id, match_slot: opts.slot?.id || null }) : null);
    m.close();
    fitAll();
    setRightTab('stage');
    toast(opts.match ? `Ny stage for «${opts.match.name}». Den er skjult for resten av klubben til dagen etter stevnet.` : facility ? `Ny stage på banemalen «${facility.name}». Objektene fra banemalen er låst – lås opp for å justere.` : 'Ny stage er klar. Dra inn mål, NS og hindringer fra paletten til venstre.');
  } },
  h('div.field', {}, h('label', { for: 'nsTitle', text: 'Navn på stagen' }), title),
  h('div.row', {}, h('div.field', {}, h('label', { for: 'nsMode', text: 'Øvelsestype' }), mode), h('div.field', {}, h('label', { for: 'nsW', text: 'Bredde (m)' }), width), h('div.field', {}, h('label', { for: 'nsD', text: 'Dybde (m)' }), depth)),
  h('div.field', {}, h('label', { text: 'Banetype' }), pick),
  h('div.field', {}, h('label', { text: 'Eller hent fra en banemal' }), facPick, targetsRow),
  h('p.muted.small', { text: 'Alt kan endres senere under Stage-fanen → Bane.' }),
  h('div.actions', {}, h('button.primary', { type: 'submit', text: 'Lag stage' })));
  const m = modal(opts.match ? `Ny stage for ${opts.match.name}${opts.stageNo ? ' – øvelse ' + opts.stageNo : ''}` : 'Ny stage', body);
  title.focus();
}

function openFromLibrary(row, stage, opts = {}) {
  (async () => {
    if (!opts.skipGuard && !(await guardDirty())) return;
    let doc = row ? docOf(row) : null;
    // En kopi av en stage i et stevne blir i samme stevne (skal ikke lekke ut i klubbens bibliotek).
    if (opts.asCopy) { doc = row?.match_id ? withMatchFlag({ id: null, kind: 'stage', match_id: row.match_id }) : null; stage.meta.title = stage.meta.title.endsWith(')') ? stage.meta.title : (stage.meta.title || 'Stage') + ' (kopi)'; }
    // Skytebanelederen fra stevnets tabell tas med, så briefen får riktig navn (lagres når stagen lagres).
    const base = doc?.id ? serialize(stage) : null;
    const newRso = !!opts.rso && opts.rso !== stage.meta.rso;
    if (newRso) stage.meta.rso = opts.rso;
    store.load(stage, doc, base);
    store.dirty = !!opts.asCopy || (newRso && !isReadOnly());
    updateTitle();
    plan.fit();
    if (view3d?.active) view3d.frame();
    if (isReadOnly()) toast('Du kan se og skrive ut denne, men ikke endre originalen. Bruk «Lagre som ny» for en egen kopi.', 'warn', 6000);
  })();
}

// ---------- Lagring ----------
// En stage som ligger i biblioteket, lagres automatisk et par sekunder etter siste endring (senest hvert 10. sekund
// mens man jobber). Har noen andre lagret i mellomtiden, slås endringene sammen objekt for objekt og felt for felt
// (core/stagemerge.js). Har begge endret det samme, spør appen hvem som skal gjelde for akkurat det.
const AUTO_IDLE = 2000, AUTO_MAX = 10000;
let saving = null, autoTimer = null, firstDirtyAt = 0, autoPaused = false, autoError = '';
function canAutosave() { return !!(store.doc?.id && !isReadOnly() && store.stage.meta.title.trim()); }
function scheduleAutosave(delay = null) {
  clearTimeout(autoTimer);
  if (!store.dirty || !canAutosave() || autoPaused) { firstDirtyAt = 0; return; }
  firstDirtyAt ||= Date.now();
  autoTimer = setTimeout(autosave, delay ?? Math.max(0, Math.min(AUTO_IDLE, firstDirtyAt + AUTO_MAX - Date.now())));
}
function autosave() {
  if (!store.dirty || !canAutosave() || autoPaused) return;
  if (store.gesture || saving) return scheduleAutosave(1500); // ikke midt i en dragning
  if (navigator.onLine === false) return; // prøver igjen når nettet er tilbake
  pushStage(true);
}

async function save() {
  const d = store.doc;
  if (!d?.id || isReadOnly()) return saveAs();
  if (!store.stage.meta.title.trim()) { setRightTab('stage'); toast('Gi stagen et navn før du lagrer.', 'warn'); $('#side input')?.focus(); return; }
  autoPaused = false;
  if (saving) await saving;
  if (!store.dirty && !autoError) { toast('Alt er lagret (versjon ' + store.doc.revision + ').', 'ok'); updateTitle(); return; }
  await pushStage(false);
}

/** Lagrer stagen. Er den endret av noen andre, slås endringene sammen og lagres på nytt. Gir et løfte som er ferdig når alt er gjort. */
function pushStage(auto) {
  clearTimeout(autoTimer);
  const run = async () => {
    const d = store.doc, slot = d.match_slot || null;
    const sent = serialize(store.stage);
    let stage = sent, baseRev = d.revision, base = store.base, merged = false, who = '';
    try {
      let row;
      for (let tries = 0; ; tries++) {
        try { row = await api.saveStage({ thumb: stageThumb(stage), id: d.id, baseRevision: baseRev, stage, facilityId: validFacilityId(), matchId: d.match_id, visibility: d.visibility }); break; }
        catch (e) {
          if (e.code !== 'CONFLICT' || tries >= 4) throw e;
          const r = await mergeWithServer(d, base, stage);
          if (!r) return;
          ({ stage, revision: baseRev, remote: base, who } = r); merged = true;
        }
      }
      if (store.doc?.id !== d.id) return; // en annen stage er åpnet i mellomtiden
      // Det som ligger på serveren nå, er «stage». Er det endret i byggeren mens vi lagret, legges de nye endringene oppå.
      const now = serialize(store.stage);
      const changedMeanwhile = JSON.stringify(now) !== JSON.stringify(sent);
      if (merged) store.adopt(changedMeanwhile ? mergeStage(sent, now, stage).stage : serialize(stage));
      autoError = '';
      store.markSaved(docOf(row), stage, changedMeanwhile);
      saveDraft();
      const note = merged ? ' Endringene til ' + who + ' er tatt med.' : '';
      if (!auto) { clearTimeout(matchTimer); toast('Lagret (versjon ' + row.revision + ').' + note + (await syncMatch(row, slot)), 'ok', 5000); }
      else { if (merged) toast(who + ' har endret stagen samtidig. Begges endringer er tatt med.', 'info', 6000); queueMatchSync(row, slot); }
    } catch (e) {
      autoError = e.message.replace(/\.$/, '') + '.';
      if (!auto) toast(e.message, 'err', 7000);
    }
  };
  saving = run().finally(() => { saving = null; updateTitle(); if (store.dirty) scheduleAutosave(autoError ? 20000 : null); });
  updateTitle();
  return saving;
}

const otherName = (id) => { const n = api.name(id); return !n || n === 'Ukjent' ? 'En annen arrangør' : n; };
/** Noen andre har lagret: hent deres versjon og slå sammen. Gir { stage, revision, remote } eller null (avbrutt). */
async function mergeWithServer(d, base, local) {
  const cur = await api.getStage(d.id);
  if (!base) { try { base = normalizeStage(await api.getRevision(d.id, d.revision)); } catch { base = null; } }
  if (!base) { // vet ikke hva utgangspunktet var – kan ikke slå sammen trygt
    autoPaused = true;
    if (await confirmBox('Stagen er endret av noen andre siden du åpnet den, og endringene kan ikke slås sammen automatisk. Dine endringer er beholdt.\n\nLagre din versjon som en ny stage?', 'Lagre som ny')) saveAs(true);
    return null;
  }
  const remote = normalizeStage(cur.data);
  let res = mergeStage(base, local, remote);
  if (res.conflicts.length) {
    const who = otherName(cur.updated_by), list = [...new Set(res.conflicts.map((c) => c.label))];
    const pick = await choiceBox(`${who} har endret det samme som deg: ${list.slice(0, 8).join(', ')}${list.length > 8 ? ' …' : ''}. Hvilken versjon skal gjelde for dette? Alt annet dere har endret, tas med fra begge.`,
      [['mine', 'Behold mine'], ['theirs', 'Bruk den andres']], 'Dere har endret det samme');
    if (!pick) { autoPaused = true; toast('Ikke lagret. Trykk «Lagre» når du vil prøve igjen.', 'warn', 6000); return null; }
    if (pick === 'theirs') res = mergeStage(base, local, remote, 'theirs');
  }
  return { stage: res.stage, revision: cur.revision, remote, who: otherName(cur.updated_by) };
}

// Endringer fra andre hentes inn mens stagen er åpen: hvert 3. sekund spørres det etter versjonsnummeret (liten spørring).
// Har noen andre lagret, hentes stagen og flettes inn. Har du endret det samme som dem, ventes det til du lagrer (da spør appen).
const PULL_MS = 3000;
let pulling = false, lastPullNote = 0;
function startPull() { setInterval(pullRemote, PULL_MS); document.addEventListener('visibilitychange', () => { if (!document.hidden) pullRemote(); }); }
async function pullRemote() {
  const d = store.doc;
  if (!d?.id || pulling || saving || store.gesture || document.hidden || navigator.onLine === false || $('#page-editor')?.hidden || !api.stageHead) return;
  if (store.dirty && (!store.base || isReadOnly())) return;
  pulling = true;
  try {
    const head = await api.stageHead(d.id);
    if (!head || head.revision <= d.revision || store.doc !== d) return;
    const row = await api.getStage(d.id);
    if (store.doc !== d || saving || store.gesture || row.revision <= d.revision) return; // noe har skjedd i mellomtiden – neste runde
    const remote = normalizeStage(row.data), base = store.base || serialize(store.stage);
    let next = remote;
    if (store.dirty) {
      const res = mergeStage(base, serialize(store.stage), remote);
      if (res.conflicts.length) return; // dere har endret det samme – spørsmålet kommer når du lagrer
      next = res.stage;
    }
    const dirty = store.dirty;
    store.absorb(next, (s) => mergeStage(base, s, remote, 'theirs').stage);
    store.markSaved(docOf(row), remote, dirty);
    saveDraft();
    if (Date.now() - lastPullNote > 30000) { lastPullNote = Date.now(); toast(otherName(row.updated_by) + ' har endret stagen. Endringene er hentet inn.', 'info', 3500); }
  } catch { /* prøver igjen neste runde */ } finally { pulling = false; }
}

// Autolagring i et stevne: stevnets kopi oppdateres høyst hvert 20. sekund (ikke ved hver lille endring).
let matchTimer = null, matchPending = null;
function queueMatchSync(row, slot) {
  if (!row.match_id) return;
  matchPending = { row, slot };
  if (matchTimer) return;
  matchTimer = setTimeout(async () => {
    matchTimer = null;
    const p = matchPending; matchPending = null;
    const msg = await syncMatch(p.row, p.slot);
    if (/Kunne ikke|skåring/.test(msg)) toast(msg.trim(), 'warn', 6000);
  }, 20000);
}

/** Lagre som ny stage: velg hvor den lagres og hvem som ser den (klubbiblioteket eller ditt private bibliotek). */
async function saveAs(fromConflict = false) {
  const u = api.user;
  if (!can(u, 'create')) return toast('Du har ikke tilgang til å lage stager. Be administrator om tilgang.', 'warn', 6000);
  const title = h('input#saveTitle', { type: 'text', maxlength: '120', required: true, value: store.stage.meta.title || '' });
  const inMatch = store.doc?.match_id || null, slot = store.doc?.match_slot || null;
  let where = store.doc?.visibility === 'private' ? 'private' : 'club';
  const opts = [['club', 'Klubbibliotek', 'Alle i klubben ser den.'], ['private', 'Privat bibliotek', 'Bare du ser den. Du kan dele den med klubben senere.']];
  const pick = h('div.save-where', { role: 'radiogroup', 'aria-label': 'Hvor skal stagen lagres?' });
  const renderPick = () => pick.replaceChildren(...opts.map(([v, l, hint]) => h('label.check', {}, h('input', { type: 'radio', name: 'saveWhere', value: v, checked: where === v, onchange: () => { where = v; } }), h('span', {}, h('strong', { text: ' ' + l }), h('small.muted', { text: ' – ' + hint })))));
  renderPick();
  const body = h('form.pad', { onsubmit: async (e) => {
    e.preventDefault();
    const t = title.value.trim();
    if (!t) return;
    store.mutate((s) => (s.meta.title = t), 'title');
    try {
      const row = await api.saveStage({ thumb: stageThumb(store.stage), stage: serialize(store.stage), facilityId: validFacilityId(), matchId: inMatch, visibility: inMatch ? 'club' : where });
      store.markSaved(docOf(row));
      saveDraft();
      m.close();
      toast('Stagen' + (row.match_id ? ' er lagret i stevnet.' : row.visibility === 'private' ? ' er lagret i ditt private bibliotek.' : ' er lagret i klubbiblioteket.') + (await syncMatch(row, slot)), 'ok', 5000);
    } catch (err) { toast(err.message, 'err', 7000); }
  } },
  fromConflict ? h('p.notice', { text: 'Din versjon lagres som en ny, egen stage. Originalen er uendret.' }) : null,
  h('div.field', {}, h('label', { for: 'saveTitle', text: 'Navn' }), title),
  inMatch ? h('p.muted.small', { text: 'Stagen hører til et stevne og er skjult for resten av klubben til dagen etter stevnet.' })
    : h('div.field', {}, h('label', { text: 'Hvor skal stagen lagres?' }), pick),
  h('div.actions', {}, h('button.primary', { type: 'submit', text: 'Lagre' })));
  const m = modal('Lagre som ny stage', body);
  title.focus(); title.select();
}
function docOf(row) { return withMatchFlag({ id: row.id, revision: row.revision, kind: 'stage', created_by: row.created_by, title: row.title, match_id: row.match_id || null, visibility: row.visibility === 'private' ? 'private' : 'club' }); }
/** Lagret stage i et stevne: legg den inn i stevnets øvelser (eller oppdater kopien). Gir tekst til meldingen. */
async function syncMatch(row, slot = null) {
  if (!row.match_id) return '';
  try {
    const { syncStageToMatch } = await import('./ui/match.js');
    const r = await syncStageToMatch(api, row.match_id, row, store.stage, slot);
    return r === 'added' ? ' Lagt inn i stevnet.' : r === 'linked' ? ' Koblet til øvelsen i stevnet.' : r === 'updated' ? ' Stevnets kopi er oppdatert.' : r === 'scored' ? ' Det er ført skåring på stagen – oppdater kopien fra stevnesiden.' : '';
  } catch (e) { return ' (Kunne ikke oppdatere stevnet: ' + e.message + ')'; }
}
function validFacilityId() { const id = store.stage.facility?.id; return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null; }

// Lokalt utkast: ingenting går tapt ved krasj eller lukket fane.
let draftTimer = null;
function saveDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(writeDraft, 400);
}
function writeDraft() {
  clearTimeout(draftTimer);
  try { localStorage.setItem(DRAFT, JSON.stringify({ stage: store.stage, doc: store.doc, base: store.base, dirty: store.dirty, at: Date.now() })); } catch { /* full lagring – ignorer */ }
}
function readDraft() { try { const d = JSON.parse(localStorage.getItem(DRAFT)); return d?.stage?.format === FORMAT ? d : null; } catch { return null; } }

// ---------- Fil ----------
function exportJson() {
  const name = (store.stage.meta.title || 'stage').replace(/[^\wæøåÆØÅ -]/g, '').trim() || 'stage';
  download(name + '.nrof.json', JSON.stringify(serialize(store.stage), null, 1));
}
async function importJson() {
  const f = await pickFile('.json,application/json');
  if (!f) return;
  if (f.size > 5e6) return toast('Filen er for stor.', 'err');
  if (!(await guardDirty())) return;
  try {
    const data = JSON.parse(await f.text());
    if (isLegacy(data)) {
      const { stage, notes } = importLegacy(data);
      store.load(stage, null); store.dirty = true; updateTitle(); plan.fit();
      modal('Importert fra gammel banebygger', h('div.pad', {}, h('ul', {}, ...notes.map((n) => h('li', { text: n }))), h('p.muted', { text: 'Lagre stagen i biblioteket når du har kontrollert den.' })));
      return;
    }
    const stage = normalizeStage(data);
    store.load(stage, null); store.dirty = true; updateTitle(); plan.fit();
    toast('Stagen er importert. Lagre den i biblioteket for å dele.');
  } catch (e) { toast('Kunne ikke lese filen: ' + e.message, 'err', 7000); }
}

async function printFlow() {
  if (view3d?.ready) await view3d.texturesReady(); // 3D-bildene skal ha ferdig lastede flater
  // Smalere «virtuell bredde» gir større symboler og tekst på A4 (minstestørrelsene regnes i piksler).
  const plan2d = (o) => plan.exportSvg(640, o);
  // QR-kode: lenke som åpner stagen (brief, 2D og 3D) på mobilen etter innlogging. Bare for lagrede stager.
  const id = store.doc?.id;
  const qrUrl = id ? location.origin + location.pathname + '#vis=' + id : null;
  const qrNote = !qrUrl ? '' : [store.dirty ? 'QR-koden viser sist lagrede versjon – lagre først hvis du har endret noe.' : '',
    store.doc?.match_id ? 'Stagen hører til et stevne: fra og med stevnedagen kan alle som skanner koden se den, også uten innlogging. Før det bare arrangørene.'
      : store.doc?.visibility === 'private' ? 'Stagen ligger i ditt private bibliotek: bare du kan åpne den.' : 'Den som skanner, må logge inn (stagen er ikke del av et stevne).'].filter(Boolean).join(' ');
  const v3 = view3d?.ready ? { shot: (w, hgt, cam) => view3d.snapshot(w, hgt, cam), cam: (preset) => view3d.printCam(preset) } : null;
  openPrint({ stage: store.stage, plan2d, view3d: v3, qrUrl, qrNote, key: store.doc?.id || 'ny:' + (store.stage.meta.title || '') });
}

// ---------- Lenke til en stage (QR-koden på briefen): …#vis=<id> ----------
const VIS_KEY = 'nrof-vis';
/** Huskes over innloggingen (lenken i e-posten fører tilbake uten #vis). */
function rememberDeepLink() {
  const m = /[#&]vis=([\w-]+)/.exec(location.hash);
  if (m) localStorage.setItem(VIS_KEY, JSON.stringify({ id: m[1], t: Date.now() }));
}
/** Stagen fra lenken (#vis=<id>, eller husket over innloggingen). Fjerner #vis fra adressen. */
function pendingDeepLink() {
  rememberDeepLink();
  let p = null;
  try { p = JSON.parse(localStorage.getItem(VIS_KEY) || 'null'); } catch { /* ignorer */ }
  if (/[#&]vis=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  return p?.id && Date.now() - p.t < 3600e3 ? p.id : null;
}
async function viewLinked(stage, title) {
  const { openStageViewer } = await import('./ui/stageview.js');
  const s = normalizeStage(stage);
  s.meta.rso = s.meta.rsoAss = ''; // navnene på skytebanelederne står bare på papiret, ikke i QR-visningen
  openStageViewer(s, { title });
}
/** QR-koden til resultatlista: …#res=<kode>. Koden blir stående i adressen til lista lukkes, så siden kan lastes på nytt. */
function openResults() {
  const code = /[#&]res=([0-9a-f-]{36})/i.exec(location.hash)?.[1];
  if (!code) return false;
  import('./ui/liveresults.js').then(({ openLiveResults }) => openLiveResults(api, code, { onClose: () => { if (/[#&]res=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search); } }))
    .catch(() => toast('Resultatene kunne ikke åpnes. Sjekk nettet og prøv igjen.', 'err', 8000));
  return true;
}
/** Innlogget: stagen fra biblioteket (det man har tilgang til), ellers som stevnestage fra og med stevnedagen. */
async function openDeepLink() {
  if (openResults()) return;
  const id = pendingDeepLink();
  localStorage.removeItem(VIS_KEY);
  if (!id) return;
  try { const row = await api.getStage(id); return viewLinked(row.data, row.title); } catch { /* prøv som stevnestage */ }
  try { const q = await api.stageByQr?.(id); if (q?.data) return viewLinked(q.data, q.title); } catch { /* ingen tilgang */ }
  toast('Fant ikke stagen, eller den kan ikke vises ennå. Stager i et stevne kan åpnes fra og med stevnedagen.', 'warn', 9000);
}
/** Ikke innlogget (skytter som skanner QR-koden på stevnet): bare stevnestager, fra og med stevnedagen. */
async function openDeepLinkAnon() {
  if (openResults()) return;
  const id = pendingDeepLink();
  if (!id) return;
  try {
    const q = await api.stageByQr?.(id);
    if (q?.data) { localStorage.removeItem(VIS_KEY); return viewLinked(q.data, q.title); }
  } catch { /* uten nett eller ukjent lenke */ }
  // Lenken huskes: medlemmer som logger inn nå, får stagen etterpå.
  toast('Stagen kan ikke vises ennå. Stager i et stevne kan åpnes fra og med stevnedagen. Medlemmer kan logge inn for å se sine egne stager.', 'warn', 10000);
}

async function loadDemo(ask = true) {
  if (ask && !(await guardDirty())) return;
  const { demoStage } = await import('./data/demo.js');
  store.load(demoStage(), null);
  store.dirty = true;
  updateTitle();
  requestAnimationFrame(() => plan.fit());
}

// ---------- Omvisning (js/ui/tour.js) ----------
const tourCtx = {
  openMenu: (id) => { closeMenus(); if (id === 'lagreMenu') updateTitle(); $('#' + id)?.classList.add('open'); },
  closeMenus: () => closeMenus(),
  setRightTab: (t) => setRightTab(t),
  showPage: (p) => showPage(p),
  page: () => ($('#page-match').hidden ? 'editor' : 'match'),
  canRunMatches: () => can(api.user, 'run_matches'),
  onEnd: (done) => { if (!done) toast('Du finner omvisningen igjen under «? Hjelp».'); },
};
const runTour = (part = 'all') => startTour(tourCtx, part);
/** Første innlogging: omvisningen åpnes av seg selv når appen er klar (ikke i testene). Det huskes på profilen
 *  (alle enheter) og på enheten. */
function firstTour() {
  const q = new URLSearchParams(location.search);
  if (q.has('test') && !q.has('tour')) return;
  const key = tourSeenKey(api.user?.id);
  if (!tourDue(api.user)) {
    // Sett på denne enheten før det ble lagret på profilen: skriv det inn, så den ikke åpnes på andre enheter.
    if (api.user && !api.user.tour_seen_at) api.markTourSeen();
    return;
  }
  let tries = 0;
  const tick = () => {
    if ($('#app').hidden) return;
    // Venter til dialoger (f.eks. nytt passord) er lukket og byggeren vises.
    if (document.querySelector('dialog[open]') || $('#page-editor').hidden) { if (++tries < 40) setTimeout(tick, 1500); return; }
    localStorage.setItem(key, new Date().toISOString());
    api.markTourSeen();
    runTour('all');
  };
  setTimeout(tick, 900);
}

function showHelp() {
  const m = modal('Kom i gang', h('div.pad.help', {},
    h('div.tour-pick', {}, h('h3', { text: 'Omvisning' }),
      h('p.muted', { text: 'Piler og korte forklaringer viser deg rundt i appen. Ta hele omvisningen, eller bare den delen du lurer på.' }),
      h('div.tour-btns', {}, ...CHAPTERS.map(([k, title, about]) => h('button' + (k === 'all' ? '.primary' : ''), { type: 'button', 'data-tour': k, onclick: () => { m.close(); runTour(k); } },
        h('strong', { text: (k === 'all' ? '▶ ' : '') + title }), h('small', { text: about }))))),
    h('div.tour-pick.fb-pick', {}, h('h3', { text: 'Tilbakemelding til utvikleren' }),
      h('p.muted', { text: 'Er det noe som ikke virker, eller noe som kunne vært bedre? Skriv det her, så havner det rett hos dem som utvikler appen.' }),
      h('div.tour-btns', {}, ...[['feil', 'Meld fra om feil', 'Noe virker ikke som det skal'], ['forslag', 'Foreslå en forbedring', 'Noe du savner eller vil ha enklere']].map(([k, t, about]) => h('button', { type: 'button', 'data-fb': k, onclick: () => { m.close(); openFeedback(api, k); } }, h('strong', { text: t }), h('small', { text: about }))))),
    h('div', { html: `
    <h3>Kom i gang – fem steg</h3>
    <ol class="steps">
      <li><strong>Hent banemal:</strong> <em>📂 Hent ▾ → ＋ Ny stage</em> og velg banemalen. Banen kommer med berm, trekasse og venstre-/høyrebegrensning ferdig på plass. (Ingen mal ennå? Velg en banetype i stedet.)</li>
      <li><strong>Legg inn mål:</strong> dra pappfigurer, stål og poppere fra paletten til venstre inn i skissen. Velg et mål for å stille farge, våpen og høyde i <em>Egenskaper</em> til høyre.</li>
      <li><strong>Skriv briefen:</strong> i fanen <em>Stage / brief</em> fyller du inn navn, startposisjon, prosedyre og skuddantall. <em>Kontroll</em>-fanen sier fra om noe bryter med reglementet.</li>
      <li><strong>Lagre:</strong> <em>💾 Lagre</em> (Ctrl+S). Første gang velger du om stagen skal ligge i klubbiblioteket eller i ditt private bibliotek.</li>
      <li><strong>Skriv ut:</strong> <em>🖨 Skriv ut</em> gir A4-brief med skisse og skåringsskjema.</li>
    </ol>
    <h3>Litt mer om skissen</h3>
    <ol>
      <li><strong>＋ Ny</strong>: gi stagen navn, velg rifle/pistol/kombinert, størrelse og banetype (rett, L, hestesko) – eller start på en banemal. Alt kan endres under <em>Stage-fanen → Bane</em>.</li>
      <li><strong>Dra inn</strong> mål, NS, skilt og hindringer fra paletten. Mål som slippes på trekassen, settes i nærmeste blinkholder. NS sluppet på en pappfigur stiftes foran den – tilt, kryss og høyde stilles til høyre.</li>
      <li><strong>Linjer</strong> (AO, skytelinje, sperrebånd …): klikk typen, klikk punkter i skissen, dobbeltklikk/Enter for å avslutte. Sperrebånd får kjegler i hjørnene; start på en kjegle for å bruke den.</li>
      <li><strong>Snapping</strong>: objekter og punkter fester seg til hjørner, midtpunkter, kanter, blinkholdere og rutenett (oransje markør). Hold <kbd>Alt</kbd> for fri plassering, <kbd>Shift</kbd> for 45°.</li>
    </ol>
    <h3>3D – oversikt</h3>
    <table class="keys">
      <tr><th>Klikk</th><td>Velg objekt (klikk i tomt område fjerner valget)</td></tr>
      <tr><th>Venstre knapp + dra</th><td>Roter rundt punktet under musa</td></tr>
      <tr><th>Rullehjul</th><td>Flytt mot punktet under musa, eller bort fra det</td></tr>
      <tr><th>Rullehjulet nede + dra</th><td>Panorer (punktet du tar tak i, følger musa)</td></tr>
      <tr><th>Dra et valgt objekt</th><td>Flytt det (med snapping)</td></tr>
    </table>
    <h3>3D – skytterens øye</h3>
    <table class="keys">
      <tr><th>Klikk i bildet</th><td>Mus styrer blikket (Esc slipper musa, Esc igjen: tilbake til oversikt)</td></tr>
      <tr><th><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd></th><td>Gå · <kbd>Shift</kbd> gå sakte · <kbd>Mellomrom</kbd> hopp</td></tr>
      <tr><th><kbd>C</kbd> / <kbd>X</kbd></th><td>Huk (hold) / ligg ned (av/på)</td></tr>
      <tr><th>Rullehjulet nede + dra</th><td>Flytt hodet litt (se gjennom åpninger og rundt kanter) · <kbd>Q</kbd>/<kbd>E</kbd> len · <kbd>V</kbd> nullstill</td></tr>
      <tr><th>Rullehjul</th><td>Zoom (kikkert)</td></tr>
    </table>
    <p class="muted">2D og 3D bruker samme modell i meter. Det du ser ovenfra stemmer med 3D. Kontroll-fanen sjekker stagen mot reglementet. Lagre med Ctrl+S, skriv ut A4-brief og skåringsskjema med 🖨.</p>` }),
    h('div.actions', {}, h('button', { type: 'button', text: 'Åpne eksempelstage', onclick: () => { m.close(); loadDemo(); } })),
    h('p.muted.small', { text: 'Versjon ' + VERSION })));
}

// ---------- Tastatur ----------
function bindKeys() {
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (!$('#page-editor').hidden) save(); return; }
    if (mod && e.key.toLowerCase() === 'p' && !$('#page-editor').hidden) { e.preventDefault(); printFlow(); return; }
    if ($('#page-editor').hidden || document.querySelector('dialog[open]')) return;
    const el = document.activeElement;
    if (el && (/INPUT|TEXTAREA|SELECT/.test(el.tagName) || el.isContentEditable)) return;
    if (editor.key(e, plan)) e.preventDefault();
  });
}

boot();
