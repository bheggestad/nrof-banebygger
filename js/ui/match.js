// Stevne: øvelser (planlagt eller tegnet stage, låst kopi), skyttere, skåring per øvelse og resultatliste (nivå 3).
// Øvelser kan legges inn med bane, type og skytebaneleder før de er tegnet, og tegnes i byggeren senere.
// Et stevne er privat eller delt med valgte medarrangører. Stager laget for stevnet er skjult
// for resten av klubben til dagen etter stevnet (se core/matchaccess.js og supabase/schema.sql).
// Skårere er medlemmer som bare kan føre skåring: de slipper inn fra stevnedagen og ser bare Skåring og Resultater.
import { h, esc, toast, confirmBox, choiceBox, modal, download, dateFmt, hiddenTag } from './dom.js';
import { can } from '../data/perms.js';
import { normalizeStage, scoringTargets, totals, clone, newStage } from '../core/stage.js';
import { RULE_REFS } from '../core/rules.js';
import { isPlanned, stageRules, stageMode, stageOrder, orderLabel, matchSummary, participantsFromRows, rowsFromText } from '../core/matchplan.js';
import { listBanemaler } from './library.js';
import { PENALTY } from '../core/catalog.js';
import { scoreEntry, results, blankEntry, sameEntry, WARNING_REASONS } from '../core/scoring.js';
import { parseTime, fmtSec, timeLabel, timeDoubt } from '../core/time.js';
import { uid } from '../core/geometry.js';
import { scoreSheetHtml, doPrint, qrCode } from './print.js';
import { resultHeadHtml, resultRowsHtml } from './resulttable.js';
import { isMember, isScorer, isReleased, releaseDate, accessText, dmy, osloToday } from '../core/matchaccess.js';
import { outbox, isNetworkError, withTimeout } from '../data/outbox.js';
import { drafts } from '../data/drafts.js';
import { matchFields, merge3 } from '../core/matchmerge.js';

// Klasse settes på stevnedagen, når man ser hvilke våpen skytteren har med. Tom til da.
const CLASSES = ['T1', 'T2', 'Åpen'];
/** Nedtrekksliste for klasse (beholder en gammel klasse som ikke er i lista). */
const classSelect = (c, disabled, onChange) => {
  const s = h('select', { disabled, 'aria-label': 'Klasse' }, h('option', { value: '', text: '–' }), ...[...CLASSES, ...(c.cls && !CLASSES.includes(c.cls) ? [c.cls] : [])].map((k) => h('option', { value: k, text: k })));
  s.value = c.cls || '';
  s.addEventListener('change', () => { c.cls = s.value; onChange(); });
  return s;
};
const SCORE_VIEW_KEY = 'nrof-score-view'; // 'big' (store knapper) eller 'table'
const MODES = [['rifle', 'Rifle'], ['pistol', 'Pistol'], ['combined', 'Kombinert']];
const MODE_NAME = Object.fromEntries(MODES);

/** Én øvelse i stevnet: låst kopi av stagen slik den var da den ble lagt til/oppdatert. */
function stageEntry(row, stage) {
  return { sourceId: row.id, sourceRevision: row.revision, title: [stage.meta.stageNo, stage.meta.title].filter(Boolean).join(' – ') || row.title, minShots: totals(stage).total, targets: scoringTargets(stage), stage: clone(stage) };
}

/**
 * Skytebaneleder når kopien av stagen oppdateres: er navnet endret i byggeren siden sist, gjelder det;
 * ellers beholdes det som står i stevnets tabell.
 */
function keepRso(s, stage) {
  const now = stage.meta.rso || '', before = s.stage?.meta?.rso || '';
  return now && (now !== before || !s.rso) ? now : s.rso || '';
}

/**
 * Etter lagring av en stage som hører til et stevne: legg den inn i stevnet, eller oppdater kopien
 * hvis ingen har ført skåring på den ennå. slotId: øvelsen stagen ble tegnet for (planlagt øvelse i stevnet).
 * Returnerer 'added' | 'linked' | 'updated' | 'scored'.
 */
export async function syncStageToMatch(api, matchId, row, stage, slotId = null) {
  // Lagres bare hvis ingen andre har lagret stevnet i mellomtiden – ellers hentes det på nytt og vi prøver igjen.
  for (let tries = 0; ; tries++) {
    try { return await syncOnce(api, matchId, row, stage, slotId); }
    catch (e) { if (e.code !== 'CONFLICT' || tries >= 3) throw e; }
  }
}
async function syncOnce(api, matchId, row, stage, slotId) {
  const m = await api.getMatch(matchId);
  if (!m) return null;
  m.stages ||= [];
  let i = m.stages.findIndex((x) => x.sourceId === row.id);
  const link = i < 0 && slotId ? m.stages.findIndex((x) => x.id === slotId && isPlanned(x)) : -1;
  if (link >= 0) i = link;
  if (i >= 0 && (await api.entries(matchId)).some((e) => e.stage_id === m.stages[i].id)) return 'scored';
  if (i < 0) m.stages.push({ id: uid('s'), ...stageEntry(row, stage), rso: stage.meta.rso || '' });
  else {
    const s = m.stages[i];
    // Planen (navn, banemal, type, magasiner) erstattes av den tegnede stagen.
    s.rso = keepRso(s, stage);
    for (const k of ['planned', 'facilityId', 'facilityName', 'mode', 'rules']) delete s[k];
    Object.assign(s, stageEntry(row, stage));
  }
  await api.saveMatch(m, m.updated_at);
  return link >= 0 ? 'linked' : i < 0 ? 'added' : 'updated';
}

/** ctx (valgfritt): { buildStage(match, øvelse, nr), openStage(id, skytebaneleder) } – kobler stevnesiden til byggeren. */
export async function renderMatches(host, api, ctx = {}) {
  const user = api.user;
  outbox.start(api);
  host.replaceChildren(h('p.muted.pad', { text: 'Laster stevner …' }));
  let rows;
  try { [rows] = await Promise.all([api.listMatches(), api.memberNames?.()]); } catch (e) { host.replaceChildren(h('p.warn.pad', { text: e.message })); return; }
  const list = h('div.lib-list'), live = rows.filter((x) => !x.archived), today = osloToday();
  for (const r of live) {
    const run = isMember(r, user.id) && can(user, 'run_matches'), score = isScorer(r, user.id);
    // Skårere går rett til skåringen. Arrangørene får samme snarvei på stevnedagen.
    const quick = score || (run && r.match_date === today) ? h('button.primary', { type: 'button', text: 'Før skåring', onclick: () => openMatch(host, api, r.id, 'score', ctx) }) : null;
    list.append(h('article.lib-card', {}, h('div', {}, h('h3', {}, r.name, ' ', hiddenTag(r)), h('p.facts', { text: score && !run ? 'Du er skårer på dette stevnet' : accessText(r) }),
      h('p.muted.small', { text: [dmy(r.match_date), r.created_by === user.id ? 'opprettet av deg' : 'opprettet av ' + api.name(r.created_by), 'endret ' + dateFmt(r.updated_at)].filter(Boolean).join(' · ') })),
      h('div.actions', {}, quick, score && !run && !isReleased(r) ? null : h('button' + (quick ? '' : '.primary'), { type: 'button', text: 'Åpne', onclick: () => openMatch(host, api, r.id, 'setup', ctx) }))));
  }
  // Slettede stevner kan arrangørene hente tilbake (de er bare skjult).
  const gone = rows.filter((x) => x.archived && isMember(x, user.id) && can(user, 'run_matches'));
  const restore = async (r) => { try { await api.archiveMatch(r.id, false); toast(`«${r.name}» er tilbake.`, 'ok'); renderMatches(host, api, ctx); } catch (e) { toast(e.message, 'err', 6000); } };
  const deleted = gone.length ? h('details.box.deleted-matches', {}, h('summary', { text: `Slettede stevner (${gone.length})` }), ...gone.map((r) => h('div.list-row', {}, h('span', { text: r.name }), h('small.muted', { text: [dmy(r.match_date), 'slettet ' + dateFmt(r.updated_at)].filter(Boolean).join(' · ') }), h('button', { type: 'button', text: 'Gjenopprett', onclick: () => restore(r) })))) : null;
  const create = async () => {
    try { const m = await api.saveMatch({ name: 'Nytt stevne', match_date: osloToday(), stages: [], competitors: [], organizers: [] }); openMatch(host, api, m.id, 'setup', ctx); } catch (e) { toast(e.message, 'err'); }
  };
  const empty = h('div.empty-state', {}, h('h3', { text: 'Ingen stevner ennå' }),
    h('p', { text: 'Et stevne samler øvelsene, skytterlista, skåringen og resultatlista. Du kan legge inn øvelsene før de er tegnet, og tegne dem i byggeren etterpå.' }),
    can(user, 'run_matches') ? h('button.primary', { type: 'button', text: '+ Lag ditt første stevne', onclick: create }) : h('p.muted.small', { text: 'Arrangører kan lage stevner. Spør administratoren hvis du skal arrangere.' }));
  host.replaceChildren(h('div.page-inner', {},
    h('div.page-head', {}, h('h2', { text: 'Stevner og skåring' }), can(user, 'run_matches') && live.length ? h('button.primary', { type: 'button', text: '+ Nytt stevne', onclick: create }) : null),
    h('p.muted', { text: 'Et nytt stevne er privat. Du kan dele det med medarrangører under «Oppsett». Stager du lager for stevnet, er skjult for resten av klubben til dagen etter stevnet.' }),
    h('p.muted', { text: 'Tid føres inn manuelt (fra timeren). Tidstillegg regnes ut etter 6.2: A 0 · B 1 · C 3 · bom 10 s, NS 10 s, prosedyrefeil 10 s. Brutt øvelse = lengste tid + 5 s.' }),
    live.length ? list : empty, deleted || ''));
}

async function openMatch(host, api, id, startTab = 'setup', ctx = {}) {
  const user = api.user;
  let m, entries, members = [], lib = [], facs = [];
  try { [m, entries, members, lib, facs] = await Promise.all([api.getMatch(id), api.entries(id), api.members().catch(() => []), api.listStages().catch(() => []), listBanemaler(api).catch(() => [])]); } catch (e) { toast(e.message, 'err'); return; }
  m.stages ||= []; m.competitors ||= []; m.organizers ||= [];
  // Resultater som ligger i køen på enheten (ikke sendt ennå), vises som ført.
  const keyOf = (e) => e.stage_id + '|' + e.competitor_id;
  const mergePending = () => {
    for (const p of outbox.forMatch(m.id)) {
      entries = entries.filter((e) => keyOf(e) !== keyOf(p));
      entries.push({ id: 'local-' + keyOf(p), ...p, pending: true });
    }
  };
  mergePending();
  /** ✓ = ført, ⏳ = ført, men ikke sendt ennå (ligger på enheten), ✎ = påbegynt, men ikke lagret. */
  const markOf = (stageId, cid) => { const e = entries.find((x) => x.stage_id === stageId && x.competitor_id === cid); return e?.conflict ? ' ⚠' : drafts.get(m.id, stageId, cid) ? ' ✎' : !e ? '' : e.pending ? ' ⏳' : ' ✓'; };
  const mine = m.created_by === user.id;
  // Bare arrangørene kan endre stevnet. Etter stevnet kan resten av klubben se det.
  const mayRun = can(user, 'run_matches') && isMember(m, user.id);
  // Skårerne kan bare føre skåring og sette klasse (can_score() i databasen).
  const mayScore = mayRun || isScorer(m, user.id), onlyScorer = mayScore && !mayRun;
  const libById = new Map(lib.map((r) => [r.id, r]));
  let tab = onlyScorer && startTab === 'setup' ? 'score' : startTab;
  const state = { stageId: m.stages[0]?.id || null, compId: null, sharing: m.organizers.length > 0, who: {}, scorersOpen: false };
  const page = h('div.page-inner');
  host.replaceChildren(page);

  // Melding om resultater som venter på nett. Oppdateres for seg selv (skåringen tegnes ikke på nytt).
  const banner = h('div.outbox-note', { role: 'status', hidden: true });
  const updBanner = () => {
    const all = outbox.forMatch(m.id), twice = all.filter((x) => x.conflict), q = all.filter((x) => !x.conflict), bad = q.filter((x) => x.error), pm = outbox.pendingMatch(m.id) || outbox.pendingClasses(m.id)[0];
    banner.hidden = !all.length && !pm;
    if (banner.hidden) { banner.replaceChildren(); return; }
    const parts = [q.length === 1 ? '1 resultat' : q.length ? q.length + ' resultater' : '', pm ? 'endringer i stevnet (f.eks. klasse)' : ''].filter(Boolean);
    const twiceNote = twice.length ? [h('span.err', { text: `⚠ ${twice.length === 1 ? '1 resultat er' : twice.length + ' resultater er'} også ført på en annen enhet: ${twice.map((x) => m.competitors.find((c) => c.id === x.competitor_id)?.name || 'ukjent').join(', ')}. Ingenting er overskrevet.` }),
      h('button.primary', { type: 'button', text: 'Velg hva som gjelder', onclick: () => resolveTwice(twice) })] : [];
    if (!q.length && !pm) { banner.replaceChildren(...twiceNote); return; }
    banner.replaceChildren(...twiceNote,
      h('span', { text: `⏳ ${parts.join(' og ')} er lagret på denne enheten og sendes automatisk når nettet er tilbake. Det ligger trygt her så lenge du bruker samme nettleser.` }),
      ...(bad.length ? [h('span.err', { text: ` ${bad.length} ble avvist av serveren: ${bad[0].error}` })] : []),
      ...(pm?.error ? [h('span.err', { text: ' Endringene i stevnet ble avvist: ' + pm.error })] : []),
      h('button', { type: 'button', text: outbox.isFlushing() ? 'Sender …' : 'Send nå', disabled: outbox.isFlushing(), onclick: async () => {
        const sent = await outbox.flush(api);
        if (outbox.count(m.id) || outbox.pendingMatch(m.id) || outbox.pendingClasses(m.id).length) toast(sent.length ? `Sendt ${sent.length}. ${outbox.count(m.id)} venter fortsatt.` : 'Fortsatt ikke kontakt med serveren. Det ligger trygt på enheten.', 'warn', 5000);
        else toast('Alt er sendt.', 'ok');
      } }));
  };
  /** Samme skytter og øvelse ført to steder: hvilket resultat gjelder? Gir 'theirs', 'ours' eller null (avbrutt). */
  const askTwice = (row, cur) => {
    const i = m.stages.findIndex((s) => s.id === row.stage_id), s = m.stages[i], c = m.competitors.find((x) => x.id === row.competitor_id);
    const show = (d) => { const r = scoreEntry(s && !isPlanned(s) ? s.targets || [] : [], d || {}); return r.dq ? 'diskvalifisert fra stevnet' : r.dqStage ? 'diskvalifisert fra øvelsen' : r.dnf ? 'brutt øvelse' : `totaltid ${fmtSec(r.total) || '–'} (tid ${fmtSec(r.time) || '–'}, tillegg ${r.penalty.toFixed(0)} s)`; };
    const who = cur.entered_by === user.id ? 'av deg' : members.find((x) => x.id === cur.entered_by)?.full_name ? 'av ' + members.find((x) => x.id === cur.entered_by).full_name : 'på en annen enhet';
    return choiceBox(`${c?.name || 'Skytteren'} har allerede et resultat på øvelse ${i + 1}${s ? ` (${stageName(s, i)})` : ''}.\n\nFørt ${who}${cur.updated_at ? ' ' + dateFmt(cur.updated_at) : ''}: ${show(cur.data)}.\nDitt resultat: ${show(row.data)}.\n\nHvilket skal gjelde?`,
      [['theirs', 'Behold det som er ført'], ['ours', 'Bruk mitt resultat']], 'Skytteren er ført to ganger');
  };
  const resolveTwice = async (list) => {
    let ours = false;
    for (const x of list) {
      const a = await askTwice(x, x.conflict);
      if (!a) break;
      if (a === 'ours') ours = true;
      else { entries = entries.filter((e) => keyOf(e) !== keyOf(x)); entries.push(x.conflict); }
      outbox.resolve(x, a === 'ours');
    }
    if (ours) await outbox.flush(api);
    render();
  };
  /** Oppdaterer ✓/⏳ og klasse i skytterlista uten å tegne skjemaet på nytt. */
  const refreshMarks = () => {
    for (const el of page.querySelectorAll('[data-mark]')) {
      const [s, cid] = el.dataset.mark.split('|');
      if (el.tagName === 'SMALL') {
        const c = m.competitors.find((x) => x.id === cid);
        el.textContent = [c?.cls, c?.squad].filter(Boolean).join(' · ') + markOf(s, cid);
        el.closest('.comp')?.classList.toggle('done', entries.some((e) => e.stage_id === s && e.competitor_id === cid));
      } else el.textContent = el.textContent.replace(/ [⏳✓⚠✎]$/u, '') + markOf(s, cid);
    }
  };
  /** Tegner siden på nytt med det som er nytt – men ikke midt i noe brukeren skriver eller fører. */
  const softRender = () => {
    if (!page.isConnected) return;
    const a = document.activeElement;
    const busy = a && page.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
    if (tab === 'results' || (tab === 'setup' && !busy)) render();
    else refreshMarks();
  };
  // Påbegynt skåring hos andre skyttere enn den som er åpen: vises øverst, så ingen glemmes.
  const draftBar = h('div.outbox-note.draft-bar', { role: 'status', hidden: true });
  const updDrafts = () => {
    const list = !mayScore ? [] : drafts.forMatch(m.id).filter((d) => !(tab === 'score' && d.stageId === state.stageId && d.compId === state.compId))
      .map((d) => ({ ...d, i: m.stages.findIndex((s) => s.id === d.stageId), c: m.competitors.find((c) => c.id === d.compId) })).filter((d) => d.i >= 0 && d.c);
    draftBar.hidden = !list.length;
    draftBar.replaceChildren(h('span', { text: '✎ Ført, men ikke lagret:' }), ...list.slice(0, 8).map((d) => h('button', { type: 'button', text: `${d.c.name || 'Uten navn'} – øvelse ${d.i + 1}`, onclick: () => { tab = 'score'; state.stageId = d.stageId; state.compId = d.compId; render(); } })), list.length > 8 ? h('span', { text: `og ${list.length - 8} til` }) : '');
  };
  const offDrafts = drafts.onChange(() => { if (!page.isConnected) { offDrafts(); return; } updDrafts(); refreshMarks(); });
  const offOutbox = outbox.onChange(async () => {
    if (!page.isConnected) { offOutbox(); return; }
    updBanner();
    // Når køen er sendt: hent de lagrede radene (med ekte id-er) i bakgrunnen. Skjemaet som er åpent, røres ikke.
    const waiting = new Set(outbox.forMatch(m.id).map(keyOf));
    if (!outbox.isFlushing() && entries.some((e) => e.pending && !waiting.has(keyOf(e)))) {
      try { entries = await api.entries(m.id); mergePending(); } catch { /* prøves igjen neste gang */ }
      refreshMarks();
    }
  });

  // ---------- Lagring når flere endrer samtidig ----------
  // base = stevnet slik det var på serveren sist vi hentet eller lagret. Lagres bare hvis ingen andre har lagret
  // siden; ellers hentes deres versjon, våre endringer legges oppå (per skytter og øvelse), og vi prøver igjen.
  let base = matchFields(m), baseAt = m.updated_at;
  /** Tar inn serverens versjon med våre ulagrede endringer oppå. Skytter- og øvelsesobjektene beholdes (skjemaer som er åpne, virker fortsatt). */
  const adopt = (remote) => {
    const merged = merge3(base, m, remote);
    for (const k of ['stages', 'competitors']) {
      const old = new Map((m[k] || []).map((x) => [x.id, x]));
      m[k] = merged[k].map((x) => { const o = old.get(x.id); if (!o) return x; for (const key of Object.keys(o)) if (!(key in x)) delete o[key]; return Object.assign(o, x); });
    }
    for (const k of ['name', 'match_date', 'archived', 'sameOrder', 'organizers', 'results_code']) m[k] = merged[k];
    if (Array.isArray(m.scorers)) m.scorers = merged.scorers; // mangler når databasen ikke er oppdatert
    m.updated_at = remote.updated_at;
    base = matchFields(remote); baseAt = remote.updated_at;
  };
  // Endringer som ble liggende på enheten sist (uten nett), legges oppå det vi nettopp hentet.
  { const p = outbox.pendingMatch(m.id);
    if (p) { const fetched = { ...matchFields(m), updated_at: m.updated_at }; Object.assign(m, clone(p.local)); base = p.base; adopt(fetched); } }
  let saving = null, saveAgain = false;
  const saveMatch = async () => {
    if (saving) { saveAgain = true; return saving; }
    let gotRemote = false;
    saving = (async () => {
      for (let i = 0; i < 4; i++) {
        try {
          const out = await withTimeout(api.saveMatch(m, baseAt), 12000);
          base = matchFields(out); baseAt = out.updated_at; m.updated_at = out.updated_at;
          if (outbox.pendingMatch(m.id)) outbox.dropMatch(m.id);
          return true;
        } catch (e) {
          if (e.code === 'CONFLICT') {
            let remote;
            try { remote = await withTimeout(api.getMatch(m.id), 12000); } catch (e2) { e = e2; }
            if (remote && !remote.fromCache) { adopt(remote); gotRemote = true; continue; }
          }
          if (isNetworkError(e) || e.code === 'CONFLICT') {
            outbox.queueMatch(m.id, base, matchFields(m));
            toast('Endringen er lagret på enheten og sendes når nettet er tilbake.', 'warn', 5000);
            return false;
          }
          toast(e.message, 'err', 6000);
          return false;
        }
      }
      toast('Kunne ikke lagre stevnet. Prøv igjen.', 'err', 6000);
      return false;
    })().finally(() => {
      saving = null;
      if (gotRemote) { toast('Stevnet var endret på en annen enhet. Endringene er slått sammen.', 'ok', 4000); softRender(); }
      if (saveAgain) { saveAgain = false; saveMatch(); }
    });
    return saving;
  };
  if (outbox.pendingMatch(m.id) && !m.fromCache) saveMatch();
  /** Klassen settes på standplass. Skårere lagrer bare klassen, ikke resten av stevnet. */
  const saveClass = async (c) => {
    if (mayRun) return saveMatch();
    try { await withTimeout(api.setClass(m.id, c.id, c.cls), 12000); poll(); }
    catch (e) {
      if (!isNetworkError(e)) { toast(e.message, 'err', 6000); return; }
      outbox.queueClass(m.id, c.id, c.cls);
      toast('Klassen er lagret på enheten og sendes når nettet er tilbake.', 'warn', 5000);
    }
  };

  // ---------- Oppdatering fra andre enheter (3A) ----------
  // Hvert 30. sekund (og når skjermen vekkes eller nettet kommer tilbake): hent stevnet og resultatene på nytt.
  const sig = (list) => list.filter((e) => !e.pending).map((e) => keyOf(e) + JSON.stringify(e.data)).sort().join('\n');
  let polling = false;
  const poll = async () => {
    if (!page.isConnected) { stopPoll(); return; }
    if (polling || saving || document.hidden || navigator.onLine === false) return;
    polling = true;
    try {
      const [remote, ents] = await Promise.all([withTimeout(api.getMatch(m.id), 12000), withTimeout(api.entries(m.id), 12000)]);
      if (remote.fromCache) return;
      let changed = false;
      if (remote.updated_at !== baseAt && !saving) { adopt(remote); changed = true; }
      if (sig(ents) !== sig(entries)) { entries = ents; mergePending(); changed = true; }
      if (changed) softRender();
    } catch { /* prøves igjen neste gang */ } finally { polling = false; }
  };
  const timer = setInterval(poll, 30000);
  const onVis = () => { if (!document.hidden) poll(); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('online', poll);
  function stopPoll() { clearInterval(timer); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('online', poll); }

  const render = () => {
    page.replaceChildren(
      h('div.page-head', {}, h('button.link', { type: 'button', text: '← Alle stevner', onclick: () => renderMatches(host, api, ctx) }), h('h2', { text: m.name }), h('span.muted', { text: dmy(m.match_date) })),
      banner, draftBar,
      h('div.tabs', {}, ...[['setup', 'Oppsett'], ['score', 'Skåring'], ['results', 'Resultater']].filter(([k]) => k !== 'setup' || !onlyScorer).map(([k, l]) => h('button.tab' + (tab === k ? '.on' : ''), { type: 'button', text: l, onclick: () => { tab = k; render(); } }))),
      tab === 'setup' ? setup() : tab === 'score' ? scoring() : resultsView());
    updDrafts();
  };

  // ---------- Oppsett ----------
  // Rekkefølgen på skytterne for øvelse nr. i (ledige plasser er med, så de får en fast plass).
  const orderAt = (i) => stageOrder(m.competitors, i, m.stages.length, !!m.sameOrder);
  const named = (list) => list.filter((c) => String(c.name || '').trim());
  const stageName = (s, i) => s.title || `Øvelse ${i + 1}`;
  /** Stevnets kopi av stagen, med skytebanelederen som står i stevnets tabell. */
  const withRso = (s) => ({ ...s.stage, meta: { ...s.stage.meta, rso: s.rso || s.stage.meta.rso || '' } });
  /** Brief, skisse og 3D for skytebaneleder (fullskjerm, også på mobil). Bruker stevnets kopi av stagen. */
  const viewStage = async (s) => { const i = m.stages.indexOf(s); const { openStageViewer } = await import('./stageview.js'); openStageViewer(withRso(s), { title: `${i + 1}. ${stageName(s, i)}` }); };
  const viewBtn = (s, text = '👁 Vis stagen') => (isPlanned(s) || !s.stage ? null : h('button.view-stage', { type: 'button', text, title: 'Brief, 2D-skisse og 3D – også på mobil og nettbrett', onclick: () => viewStage(s) }));
  /** Skåringsskjema for øvelse nr. i, med skytterne i øvelsens rekkefølge. */
  const sheetFor = (s, i) => {
    if (!isPlanned(s)) return scoreSheetHtml(withRso(s), orderAt(i));
    const st = newStage();
    Object.assign(st.meta, { title: s.title || '', stageNo: String(i + 1), facility: s.facilityName || '', rso: s.rso || '' });
    st.mode = stageMode(s);
    return scoreSheetHtml(st, orderAt(i), { noSummary: true });
  };
  const setup = () => {
    const wrap = h('div.match-setup');
    const name = h('input', { type: 'text', value: m.name, maxlength: '120', disabled: !mayRun });
    name.addEventListener('change', () => { m.name = name.value.trim() || 'Stevne'; saveMatch(); });
    const date = h('input', { type: 'date', value: m.match_date || '', disabled: !mayRun });
    date.addEventListener('change', () => { m.match_date = date.value; saveMatch(); render(); });
    wrap.append(h('fieldset.box', {}, h('legend', { text: 'Stevne' }), h('div.row', {}, h('div.field', {}, h('label', { text: 'Navn' }), name), h('div.field', {}, h('label', { text: 'Dato' }), date))));
    wrap.append(stagesBox(), summaryBox(), competitorsBox(), accessBox());
    if (mayRun) wrap.append(h('div.actions', {}, h('button.danger', { type: 'button', text: 'Slett stevnet', onclick: async () => {
      if (!(await confirmBox('Slette stevnet? Det kan hentes tilbake under «Slettede stevner».', 'Slett'))) return;
      m.archived = true;
      const ok = await saveMatch(), id = m.id;
      await renderMatches(host, api, ctx);
      if (ok) toast(`«${m.name}» er slettet.`, 'info', 10000, { text: 'Angre', run: async () => { try { await api.archiveMatch(id, false); toast(`«${m.name}» er tilbake.`, 'ok'); renderMatches(host, api, ctx); } catch (e) { toast(e.message, 'err', 6000); } } });
    } })));
    return wrap;
  };

  /** Øvelsene: legges inn med bane, type og skytebaneleder, og tegnes i byggeren når det passer. */
  const stagesBox = () => {
    const box = h('fieldset.box.stages', {}, h('legend', { text: `Øvelser (${m.stages.length})` }));
    box.append(h('p.muted.small', { text: 'Legg inn øvelsene med bane og type først, og tegn dem i byggeren når det passer. Når en tegnet stage lagres, oppdateres øvelsen her (så lenge ingen har ført skåring på den).' }));
    const names = [...new Set([...members.map((p) => p.full_name).filter(Boolean), ...named(m.competitors).map((c) => c.name)])].sort((a, b) => a.localeCompare(b, 'nb'));
    box.append(h('datalist#rsoList', {}, ...names.map((n) => h('option', { value: n }))));
    const change = (fn, again = true) => (e) => { fn(e.target); saveMatch(); if (again) render(); };
    const sel = (label, opts, value, fn) => { const s = h('select', { disabled: !mayRun, 'aria-label': label }, ...opts.map(([v, l]) => h('option', { value: v, text: l }))); s.value = value; s.addEventListener('change', change((t) => fn(t.value))); return s; };
    const chk = (label, on, fn, title) => { const c = h('input', { type: 'checkbox', disabled: !mayRun }); c.checked = !!on; c.addEventListener('change', change((t) => fn(t.checked))); return h('label.check', { title }, c, ' ' + label); };
    const tbody = h('tbody');
    m.stages.forEach((s, i) => {
      const planned = isPlanned(s), src = libById.get(s.sourceId), rules = stageRules(s);
      const scored = entries.some((e) => e.stage_id === s.id);
      const rso = h('input', { type: 'text', value: s.rso || '', maxlength: '80', list: 'rsoList', placeholder: 'Velg eller skriv', disabled: !mayRun, 'aria-label': 'Skytebaneleder' });
      rso.addEventListener('change', change((t) => (s.rso = t.value.trim())));
      let title, lane, type, mags, shots;
      if (planned) {
        title = h('input', { type: 'text', value: s.title || '', maxlength: '120', placeholder: `Øvelse ${i + 1}`, disabled: !mayRun, 'aria-label': 'Navn på øvelsen' });
        title.addEventListener('change', change((t) => (s.title = t.value.trim()), false));
        lane = sel('Banemal', [['', 'Ingen banemal'], ...facs.map((f) => [f.id, f.name])], s.facilityId || '', (v) => { s.facilityId = v; s.facilityName = facs.find((f) => f.id === v)?.name || ''; });
        type = sel('Type', MODES, stageMode(s), (v) => (s.mode = v));
        mags = h('div.mags', {}, chk('Alle medbringes', rules.allMagsCarried, (v) => (s.rules = { ...s.rules, allMagsCarried: v }), 'Alle magasiner skal medbringes gjennom hele øvelsen (2.3)'),
          chk('Tvungent bytte', rules.forcedMagChange, (v) => (s.rules = { ...s.rules, forcedMagChange: v }), 'Tvungent magasinbytte etter første og før siste skudd (8.12)'));
        shots = h('small.muted', { text: 'Ikke tegnet' });
      } else {
        const st = s.stage, t = totals(st);
        title = h('span', {}, h('strong', { text: s.title }), src?.match_id === m.id ? [' ', hiddenTag(m)] : null);
        lane = h('span', { text: [st.meta.facility, st.meta.range ? 'bane ' + st.meta.range : ''].filter(Boolean).join(' ') || '–' });
        type = h('span', { text: MODE_NAME[st.mode] || '' });
        mags = h('small', { text: [rules.allMagsCarried ? 'Alle medbringes' : '', rules.forcedMagChange ? 'Tvungent bytte' : ''].filter(Boolean).join(' · ') || '–', title: 'Endres i byggeren: Stage-fanen → Magasiner' });
        shots = h('span', { text: [t.rifle ? 'R ' + t.rifle : '', t.pistol ? 'P ' + t.pistol : '', t.optional ? 'valgfritt ' + t.optional : ''].filter(Boolean).join(' · ') || '0', title: `Minimum ${t.total} skudd` });
      }
      const acts = h('div.actions.tight', {},
        planned && mayRun && can(user, 'create_stages') && ctx.buildStage ? h('button.primary', { type: 'button', text: '✏ Tegn i byggeren', title: 'Åpner «Ny stage» med navn, type og banemal fra øvelsen. Når du lagrer, kobles stagen til øvelsen.', onclick: () => ctx.buildStage(m, s, i + 1) }) : null,
        viewBtn(s, '👁 Vis'),
        !planned && src && ctx.openStage ? h('button', { type: 'button', text: 'Åpne i byggeren', onclick: () => ctx.openStage(src.id, s.rso) }) : null,
        !planned && mayRun && src && src.revision > (s.sourceRevision || 0) ? h('button', { type: 'button', text: `Oppdater til versjon ${src.revision}`, title: 'Stagen er endret etter at den ble lagt inn i stevnet.', onclick: async () => {
          if (scored && !(await confirmBox('Det er ført skåring på denne øvelsen. Oppdatere kopien likevel? Målene kan ha endret seg.', 'Oppdater'))) return;
          try { const full = await api.getStage(src.id); const fresh = normalizeStage(full.data); s.rso = keepRso(s, fresh); Object.assign(s, stageEntry(full, fresh)); await saveMatch(); render(); toast('Øvelsen er oppdatert.'); } catch (e) { toast(e.message, 'err'); }
        } }) : null,
        h('button.icon', { type: 'button', text: '🖨', title: 'Skåringsskjema for øvelsen (skytterne i øvelsens rekkefølge)', onclick: () => doPrint(sheetFor(s, i)) }),
        mayRun ? h('button.icon', { type: 'button', title: 'Flytt opp', text: '↑', disabled: !i, onclick: () => { m.stages.splice(i - 1, 0, m.stages.splice(i, 1)[0]); saveMatch(); render(); } }) : null,
        mayRun ? h('button.icon.danger', { type: 'button', title: 'Fjern øvelsen fra stevnet', text: '✕', onclick: async () => {
          if (scored && !(await confirmBox('Det er ført skåring på denne øvelsen. Fjerne den likevel? Skåringen slettes ikke, men vises ikke.', 'Fjern'))) return;
          m.stages.splice(i, 1); saveMatch(); render();
        } }) : null);
      tbody.append(h('tr.stage-row' + (planned ? '.planned' : ''), {}, h('td.no', { text: String(i + 1) }), h('td.t', {}, title), h('td', { 'data-l': 'Bane' }, lane), h('td', { 'data-l': 'Type' }, type), h('td', { 'data-l': 'Skytebaneleder' }, rso), h('td', { 'data-l': 'Magasiner' }, mags), h('td.shots', { 'data-l': 'Skudd (min.)' }, shots), h('td.acts', {}, acts)));
    });
    if (m.stages.length) box.append(h('div.table-wrap', {}, h('table.data.stage-plan', {}, h('thead', {}, h('tr', {}, ...['Nr.', 'Øvelse', 'Bane', 'Type', 'Skytebaneleder', 'Magasiner', 'Skudd (min.)', ''].map((t) => h('th', { text: t })))), tbody)));
    // Stager laget for stevnet som ikke er med (f.eks. fjernet, eller lagret av en medarrangør).
    const loose = lib.filter((r) => r.match_id === m.id && !r.archived && !m.stages.some((s) => s.sourceId === r.id));
    if (loose.length) {
      box.append(h('p.small', { text: 'Stager i stevnet som ikke er med i øvelsene:' }));
      for (const r of loose) box.append(h('div.list-row', {}, h('span', {}, r.title, ' ', hiddenTag(m)), h('small.muted', { text: api.name(r.created_by) }),
        ctx.openStage ? h('button', { type: 'button', text: 'Åpne i byggeren', onclick: () => ctx.openStage(r.id) }) : null,
        mayRun ? h('button', { type: 'button', text: 'Legg til', onclick: () => addFromLibrary(r) }) : null));
    }
    if (mayRun) {
      const n = h('input', { type: 'number', min: '1', max: '20', step: '1', value: '1', 'aria-label': 'Antall øvelser', style: { width: '4.5em' } });
      box.append(h('div.actions', {},
        h('button.primary', { type: 'button', text: '+ Legg til øvelser', onclick: () => {
          const k = Math.max(1, Math.min(20, Math.round(+n.value || 1)));
          for (let j = 0; j < k; j++) {
            const last = m.stages[m.stages.length - 1];
            m.stages.push({ id: uid('s'), planned: true, title: '', facilityId: last?.facilityId || '', facilityName: last?.facilityName || '', mode: last ? stageMode(last) : 'combined', rso: '', rules: {}, targets: [], minShots: 0 });
          }
          saveMatch(); render();
        } }), n,
        h('button', { type: 'button', text: '+ Legg til tegnet stage fra biblioteket', onclick: () => pickStage() })));
    }
    return box;
  };

  /** Sum av skudd og kontroll av stevnet som helhet. */
  const summaryBox = () => {
    const S = matchSummary(m.stages);
    const box = h('fieldset.box.match-sum', {}, h('legend', { text: 'Sum og kontroll for stevnet' }));
    if (!m.stages.length) { box.append(h('p.muted.small', { text: 'Legg til øvelser først.' })); return box; }
    box.append(h('div.totals', {}, ...[['Rifle', S.rifle], ['Pistol', S.pistol], ['Valgfritt', S.optional], ['Totalt', S.total]].filter(([l, v]) => l !== 'Valgfritt' || v).map(([l, v]) => h('div.tot', {}, h('span', { text: l }), h('strong', { text: String(v) }), h('small', { text: 'min. skudd' })))));
    const LVL = { error: 'Mangler', warn: 'Sjekk', info: 'Info', ok: 'OK' };
    box.append(h('ul.checks', {}, ...S.findings.map((r) => h('li.' + r.level, {}, h('span.lvl', { text: LVL[r.level] }), h('span.txt', { text: r.text }), r.ref ? h('span.ref', { text: r.ref + (RULE_REFS[r.ref] ? ' ' + RULE_REFS[r.ref] : '') }) : null))));
    return box;
  };

  /** Skytterne: import av deltakerlisten, ledige plasser og rekkefølge per øvelse. */
  const competitorsBox = () => {
    const spare = m.competitors.filter((c) => !String(c.name || '').trim()).length;
    const cp = h('fieldset.box', {}, h('legend', { text: `Skyttere (${m.competitors.length - spare}${spare ? ' + ' + spare + ' ledige' : ''})` }));
    if (mayRun) {
      const file = h('input', { type: 'file', accept: '.xlsx,.csv,.txt', hidden: true });
      file.addEventListener('change', () => { if (file.files[0]) importList(file.files[0]); file.value = ''; });
      const spareIn = h('input', { type: 'number', min: '0', max: '50', step: '1', value: String(spare), style: { width: '4.5em' }, 'aria-label': 'Ledige plasser' });
      spareIn.addEventListener('change', () => setSpare(+spareIn.value));
      const same = h('input', { type: 'checkbox' });
      same.checked = !m.sameOrder;
      same.addEventListener('change', () => { m.sameOrder = !same.checked; saveMatch(); render(); });
      cp.append(h('div.actions', {}, file,
        h('button', { type: 'button', text: '📄 Importer deltakerliste', title: 'Excel (.xlsx) eller CSV med kolonnene Fornavn og Etternavn (eller Navn). Bare navnene tas med.', onclick: () => file.click() }),
        h('label.check', {}, 'Ledige plasser ', spareIn),
        h('label.check', { title: 'Øvelse 2 går baklengs, øvelse 3 starter midt i lista osv.' }, same, ' Ulik rekkefølge på hver øvelse')));
    }
    const tb = h('tbody');
    m.competitors.forEach((c, i) => {
      const nm = h('input', { type: 'text', value: c.name || '', maxlength: '80', disabled: !mayRun, placeholder: 'Ledig plass', 'aria-label': 'Navn på skytter ' + (i + 1) });
      nm.addEventListener('change', () => { c.name = nm.value.trim(); saveMatch(); render(); });
      const cl = classSelect(c, !mayRun, saveMatch);
      const sq = h('input', { type: 'text', value: c.squad || '', maxlength: '10', size: '4', disabled: !mayRun, placeholder: 'Lag', 'aria-label': 'Lag for skytter ' + (i + 1) });
      sq.addEventListener('change', () => { c.squad = sq.value.trim(); saveMatch(); });
      tb.append(h('tr' + (c.name ? '' : '.spare'), {}, h('td', { text: String(i + 1) }), h('td', {}, nm), h('td', {}, cl), h('td', {}, sq),
        h('td', {}, mayRun ? h('button.icon.danger', { type: 'button', text: '✕', title: 'Fjern', onclick: async () => {
          if (entries.some((e) => e.competitor_id === c.id) && !(await confirmBox(`${c.name} har registrerte resultater. Fjerne likevel?`, 'Fjern'))) return;
          m.competitors.splice(i, 1); saveMatch(); render();
        } }) : null)));
    });
    if (m.competitors.length) cp.append(h('div.table-wrap', {}, h('table.data.comps', {}, h('thead', {}, h('tr', {}, h('th', { text: '#' }), h('th', { text: 'Navn' }), h('th', { text: 'Klasse' }), h('th', { text: 'Lag' }), h('th'))), tb)));
    if (mayRun) {
      const add = h('textarea', { rows: 3, placeholder: 'Ett navn per linje. «Navn; klasse; lag» går også.' });
      cp.append(h('details.box', {}, h('summary', { text: 'Skriv eller lim inn navn' }), add, h('button', { type: 'button', text: '+ Legg til skyttere', onclick: () => {
        const list = add.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const [n, c, s] = l.split(/[;\t]/).map((x) => (x || '').trim()); return { name: n.slice(0, 80), cls: CLASSES.find((k) => k.toLowerCase() === (c || '').toLowerCase()) || '', squad: (s || '').slice(0, 10) }; });
        if (list.length) addCompetitors(list);
      } })));
    }
    if (m.stages.length > 1 && m.competitors.length > 1) {
      cp.append(h('p.small', { text: 'Rekkefølge: ' + m.stages.map((s, i) => `øvelse ${i + 1} ${orderLabel(m.competitors, i, m.stages.length, !!m.sameOrder)}`).join(' · ') + '.' }));
    }
    if (m.stages.length) cp.append(h('div.actions', {}, h('button', { type: 'button', text: '🖨 Skåringsskjema for alle øvelser', title: 'Ett skjema per øvelse, med skytterne i øvelsens rekkefølge og ledige plasser som tomme linjer.', onclick: () => doPrint(m.stages.map(sheetFor).join('')) })));
    return cp;
  };

  /** Nye skyttere legges før de ledige plassene. Navn som finnes fra før, hoppes over. */
  const addCompetitors = (list) => {
    const have = new Set(m.competitors.map((c) => String(c.name || '').trim().toLowerCase()).filter(Boolean));
    const fresh = list.filter((c) => c.name && !have.has(c.name.toLowerCase()) && have.add(c.name.toLowerCase()));
    const filled = m.competitors.filter((c) => String(c.name || '').trim()), spare = m.competitors.filter((c) => !String(c.name || '').trim());
    m.competitors = [...filled, ...fresh.map((c) => ({ id: uid('c'), cls: '', squad: '', ...c })), ...spare];
    saveMatch(); render();
    return { added: fresh.length, skipped: list.length - fresh.length };
  };
  const importList = async (file) => {
    try {
      let rows;
      if (/\.xlsx$/i.test(file.name)) rows = await (await import('../core/xlsx.js')).readXlsx(await file.arrayBuffer());
      else if (/\.xls$/i.test(file.name)) return toast('Gamle .xls-filer kan ikke leses. Lagre lista som .xlsx i Excel først.', 'warn', 7000);
      else rows = rowsFromText(await file.text());
      const names = participantsFromRows(rows);
      if (!names.length) return toast('Fant ingen navn i lista. Den må ha kolonnene Fornavn og Etternavn (eller Navn).', 'warn', 7000);
      const r = addCompetitors(names.map((name) => ({ name })));
      toast(`${r.added} skyttere er lagt til fra «${file.name}»${r.skipped ? ` (${r.skipped} fantes fra før)` : ''}. Bare navnene er tatt med.`, 'ok', 6000);
    } catch (e) { toast('Kunne ikke lese lista: ' + e.message, 'err', 7000); }
  };
  /** Ledige plasser: tomme linjer bakerst som kan fylles inn senere. */
  const setSpare = (want) => {
    want = Math.max(0, Math.min(50, Math.round(want || 0)));
    let spare = m.competitors.filter((c) => !String(c.name || '').trim());
    while (spare.length < want) { const c = { id: uid('c'), name: '', cls: '', squad: '' }; m.competitors.push(c); spare.push(c); }
    for (let k = m.competitors.length - 1; k >= 0 && spare.length > want; k--) {
      const c = m.competitors[k];
      if (!String(c.name || '').trim() && !entries.some((e) => e.competitor_id === c.id)) { m.competitors.splice(k, 1); spare = spare.filter((x) => x !== c); }
    }
    saveMatch(); render();
  };

  /** Hvem som har tilgang: medarrangører (velges av den som opprettet stevnet) og skårere (velges av alle arrangørene). */
  const accessBox = () => {
    const box = h('fieldset.box.access', {}, h('legend', { text: 'Tilgang' }));
    const rel = releaseDate(m.match_date);
    box.append(h('p.notice', { text: isReleased(m) ? 'Stevnet er over. Stagene og resultatene er delt med resten av klubben.'
      : rel ? `Stagene i stevnet er skjult for resten av klubben til ${dmy(rel)} (dagen etter stevnet).` : 'Stagene i stevnet er skjult for resten av klubben til dagen etter stevnet. Sett dato over.' }));
    const nameOf = (id) => { const p = members.find((x) => x.id === id); return p ? `${p.full_name || '(uten kallenavn)'} · ${p.email}` : api.name(id); };
    /** Søk og avkryssing av medlemmer. key: 'organizers' eller 'scorers'. */
    const picker = (key, label, hide = []) => {
      const listHost = h('div.member-list'), count = h('small.muted');
      const draw = () => {
        const q = (state.who[key] || '').trim().toLowerCase();
        const others = members.filter((p) => p.id !== m.created_by && !hide.includes(p.id)).filter((p) => !q || `${p.full_name} ${p.email}`.toLowerCase().includes(q));
        listHost.replaceChildren(...others.map((p) => {
          const c = h('input', { type: 'checkbox' });
          c.checked = m[key].includes(p.id);
          c.addEventListener('change', async () => { m[key] = c.checked ? [...new Set([...m[key], p.id])] : m[key].filter((x) => x !== p.id); await saveMatch(); draw(); });
          return h('label.check.member', {}, c, h('span', {}, h('strong', { text: p.full_name || '(uten kallenavn)' }), h('small.muted', { text: ' ' + p.email })));
        }), others.length ? '' : h('p.muted.small', { text: members.length > 1 ? 'Ingen treff.' : 'Ingen andre brukere ennå.' }));
        count.textContent = m[key].length ? `${m[key].length} valgt` : 'Ingen valgt ennå';
        const s = box.querySelector('.scorers-sum'); if (s) s.textContent = scorerTitle();
      };
      const search = h('input', { type: 'search', placeholder: 'Søk på kallenavn eller e-post', value: state.who[key] || '', 'aria-label': 'Søk etter ' + label.toLowerCase() });
      search.addEventListener('input', () => { state.who[key] = search.value; draw(); });
      draw();
      return [h('div.field', {}, h('label', {}, label + ' ', count), search), listHost];
    };
    const scorerTitle = () => `Skårere (${(m.scorers || []).length || 'ingen valgt'})`;
    if (!mine) {
      box.append(h('p.small', { text: `Opprettet av ${api.name(m.created_by)}.` }), h('p.small', { text: m.organizers.length ? 'Medarrangører: ' + m.organizers.map(nameOf).join(', ') : 'Ingen medarrangører.' }),
        h('p.muted.small', { text: 'Bare den som opprettet stevnet, kan endre medarrangørene.' }));
    } else {
      box.append(h('div.seg', { role: 'group', 'aria-label': 'Tilgang' }, ...[['private', 'Privat – bare meg'], ['shared', 'Del med medarrangører']].map(([k, l]) => h('button' + ((k === 'shared') === state.sharing ? '.on' : ''), {
        type: 'button', text: l, 'aria-pressed': String((k === 'shared') === state.sharing),
        onclick: async () => {
          if (k === 'private' && m.organizers.length && !(await confirmBox('Gjøre stevnet privat? Medarrangørene mister tilgangen til stevnet og stagene i det.', 'Gjør privat'))) return;
          state.sharing = k === 'shared';
          if (!state.sharing && m.organizers.length) { m.organizers = []; await saveMatch(); }
          render();
        },
      }))));
      if (state.sharing) box.append(...picker('organizers', 'Medarrangører'), h('p.muted.small', { text: 'Medarrangørene kan se og endre stevnet og stagene i det, og føre skåring.' }));
    }
    if (mayRun && Array.isArray(m.scorers)) {
      const d = h('details.box.scorers', { open: state.scorersOpen }, h('summary.scorers-sum', { text: scorerTitle() }),
        h('p.small', { text: 'Skårere kan bare føre skåring: tid, treff, advarsler og klasse. De kan ikke endre eller slette stevnet, og trenger ikke å være redaktør.' }),
        h('p.small' + (m.match_date ? '' : '.warn'), { text: m.match_date ? `De slipper inn fra og med stevnedagen, ${dmy(m.match_date)}, så øvelsene er hemmelige til da. Stevnet dukker opp under «Stevne» hos dem.` : 'Sett dato på stevnet. Skårerne slipper inn fra og med stevnedagen.' }),
        ...picker('scorers', 'Skårere', m.organizers));
      d.addEventListener('toggle', () => { state.scorersOpen = d.open; });
      box.append(d);
    } else if (mayRun && user.role === 'admin') box.append(h('p.muted.small', { text: 'Skårere (medlemmer som bare fører skåring) kan velges når databasen er oppdatert: kjør supabase/oppdatering-2026-12-skaaring.sql i Supabase.' }));
    return box;
  };

  const addFromLibrary = async (r) => {
    try {
      const full = await api.getStage(r.id);
      const st = normalizeStage(full.data);
      m.stages.push({ id: uid('s'), ...stageEntry(full, st), rso: st.meta.rso || '' });
      await saveMatch(); render();
      return true;
    } catch (e) { toast(e.message, 'err'); return false; }
  };

  const pickStage = async () => {
    let rows;
    // Stager fra andre (hemmelige) stevner tas ikke med – de skal ikke lekke inn hit.
    try { rows = (await api.listStages()).filter((r) => !r.archived && r.kind === 'stage' && (!r.match_id || r.match_id === m.id)); } catch (e) { return toast(e.message, 'err'); }
    const b = h('div.lib-list');
    const dm = modal('Velg stage', b, { wide: true });
    if (!rows.length) b.append(h('p.muted.pad', { text: 'Ingen lagrede stager.' }));
    for (const r of rows) b.append(h('article.lib-card', {}, h('div', {}, h('h3', {}, r.title, r.match_id ? [' ', hiddenTag(m)] : null), h('p.facts', { text: [r.summary?.facility, r.summary?.minTotal != null ? 'min. ' + r.summary.minTotal + ' skudd' : ''].filter(Boolean).join(' · ') })),
      h('div.actions', {}, h('button.primary', { type: 'button', text: 'Legg til', onclick: async () => { if (await addFromLibrary(r)) dm.close(); } }))));
  };

  // ---------- Skåring ----------
  // To visninger: tabell (PC, fra papirskjemaene) og store knapper (mobil/nettbrett på standplass). Valget huskes.
  const scoreView = () => localStorage.getItem(SCORE_VIEW_KEY) || (matchMedia('(max-width: 760px), (pointer: coarse)').matches ? 'big' : 'table');
  const viewSwitch = () => h('div.seg.score-view', { role: 'group', 'aria-label': 'Visning av skåringen' }, ...[['big', '📱 Store knapper'], ['table', '🖥 Tabell']].map(([v, l]) => h('button' + (scoreView() === v ? '.on' : ''), {
    type: 'button', text: l, 'aria-pressed': String(scoreView() === v), title: v === 'big' ? 'For mobil og nettbrett på standplass' : 'For PC, når skåringen føres fra papirskjemaene',
    onclick: () => { localStorage.setItem(SCORE_VIEW_KEY, v); render(); },
  })));
  const stageSelect = (stage) => {
    const ss = h('select', { 'aria-label': 'Øvelse' }, ...m.stages.map((s, i) => h('option', { value: s.id, text: `${i + 1}. ${stageName(s, i)}` })));
    ss.value = stage.id;
    ss.addEventListener('change', () => { state.stageId = ss.value; state.compId = null; render(); });
    return ss;
  };
  const scoring = () => {
    if (!m.stages.length || !named(m.competitors).length) return h('p.muted.pad', { text: mayRun ? 'Legg til øvelser og skyttere under «Oppsett» først.' : 'Arrangøren har ikke lagt inn øvelser og skyttere ennå.' });
    const stage = m.stages.find((s) => s.id === state.stageId) || m.stages[0];
    state.stageId = stage.id;
    const order = named(orderAt(m.stages.indexOf(stage)));
    const done = new Set(entries.filter((e) => e.stage_id === stage.id).map((e) => e.competitor_id));
    if (scoreView() === 'big') return h('div', {}, viewSwitch(), bigScoring(stage, order, done));
    const ss = stageSelect(stage);
    const comps = h('div.comp-list', {}, ...order.map((c) => h('button.comp' + (state.compId === c.id ? '.on' : '') + (done.has(c.id) ? '.done' : ''), { type: 'button', onclick: () => { state.compId = c.id; render(); } },
      h('span', { text: c.name || '(uten navn)' }), h('small', { 'data-mark': stage.id + '|' + c.id, text: [c.cls, c.squad].filter(Boolean).join(' · ') + markOf(stage.id, c.id) }))));
    const comp = m.competitors.find((c) => c.id === state.compId);
    return h('div', {}, viewSwitch(), h('div.score-layout', {},
      h('aside', {}, h('div.field', {}, h('label', { text: 'Øvelse' }), ss), viewBtn(stage), comps),
      comp ? entryForm(stage, comp, order) : h('p.muted.pad', { text: 'Velg en skytter.' })));
  };

  /**
   * Det som føres for én skytter på én øvelse: resultatet som er lagret, eller utkastet på enheten når noe er ført uten å
   * være lagret (data/drafts.js). st.touch() kalles ved hver endring, så bytte av skytter, øvelse eller fane ikke mister noe.
   */
  const openEntry = (stage, comp) => {
    const prev = entries.find((e) => e.stage_id === stage.id && e.competitor_id === comp.id);
    const draft = mayScore ? drafts.get(m.id, stage.id, comp.id) : null;
    const saved = { ...blankEntry(), ...clone(prev?.data || {}) };
    const st = {
      stage, comp, prev, data: { ...blankEntry(), ...clone(draft?.data || saved) }, saved,
      time: draft ? draft.time || '' : fmtSec(saved.time),
      // Det som lå på serveren da føringen startet. Har en annen enhet ført noe siden, spør vi før noe overskrives.
      base: draft ? draft.base : prev ? (prev.pending ? prev.base ?? null : prev.updated_at) : null,
    };
    st.note = h('div.draft-note', { hidden: !draft }, h('span', { text: '✎ Ikke lagret ennå. Det du har ført, huskes på denne enheten til du trykker «Lagre og neste».' }),
      h('button', { type: 'button', text: 'Forkast', title: prev ? 'Tilbake til resultatet som er lagret' : 'Fjern det som er ført', onclick: async () => {
        if (!(await confirmBox(prev ? 'Forkaste endringene og gå tilbake til resultatet som er lagret?' : `Forkaste det som er ført for ${comp.name}?`, 'Forkast'))) return;
        drafts.remove(m.id, stage.id, comp.id); render();
      } }));
    st.touch = () => {
      if (!mayScore) return;
      const p = parseTime(st.time);
      st.data.time = p.sec ?? null;
      const same = !p.error && sameEntry(st.data, saved);
      if (same) drafts.remove(m.id, stage.id, comp.id); else drafts.set(m.id, stage.id, comp.id, { data: st.data, time: st.time, base: st.base });
      st.note.hidden = same;
    };
    return st;
  };

  /** Tidsfeltet. Under står det hvordan appen har forstått tiden når den ikke er skrevet som 45,32. */
  const timeField = (st, cls, recalc) => {
    const hint = h('small.time-hint', { role: 'status' });
    const input = h('input.' + cls, { type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'aria-label': 'Tid fra timer (sekunder og hundredeler)', value: st.time, disabled: !mayScore });
    const show = (final) => {
      const p = parseTime(input.value);
      hint.textContent = p.error ? (final ? p.error : '') : p.sec != null && input.value.trim().replace('.', ',') !== fmtSec(p.sec) ? '= ' + timeLabel(p.sec) : '';
      hint.classList.toggle('err', !!p.error);
    };
    input.addEventListener('input', () => { st.time = input.value; st.touch(); show(false); recalc(); });
    input.addEventListener('blur', () => show(true));
    show(true);
    st.timeEl = input;
    return h('div.field', {}, h('label', { text: 'Tid fra timer (sekunder,hundredeler)' }), input, hint);
  };

  const FLAGS = [['dnf', 'Brutt øvelse'], ['dqStage', 'DQ fra øvelsen'], ['dq', 'DQ fra stevnet']];
  /** Brutt, DQ fra øvelsen eller DQ fra stevnet: høyst én av dem. */
  const flagButtons = (st, recalc) => {
    const btns = FLAGS.map(([k, l]) => h('button.sb-toggle', { type: 'button', text: l, 'data-flag': k, disabled: !mayScore, onclick: () => {
      const on = !st.data[k];
      for (const [q] of FLAGS) st.data[q] = on && q === k;
      sync(); st.touch(); recalc();
    } }));
    const sync = () => btns.forEach((b, i) => { const on = !!st.data[FLAGS[i][0]]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    sync();
    return h('div', {}, h('div.sb-flags', {}, ...btns), h('p.muted.small', { text: 'Brutt øvelse og DQ fra øvelsen gir lengste totaltid på øvelsen + 5 s. To ganger DQ fra øvelsen blir DQ fra stevnet (2.5).' }));
  };

  /** Advarsler skal føres på skytterens resultatskjema (7.2). Viser også dem skytteren har fått på andre øvelser. */
  const warningsBox = (st) => {
    const { data, stage, comp } = st;
    data.warnings ||= [];
    const before = entries.filter((e) => e.competitor_id === comp.id && e.stage_id !== stage.id).flatMap((e) => (e.data?.warnings || []).map((w) => ({ w, no: m.stages.findIndex((s) => s.id === e.stage_id) + 1 }))).filter((x) => x.no);
    const list = h('div.warn-list'), hint = h('p.warn-hint', { hidden: true });
    const own = h('input', { type: 'text', maxlength: '120', placeholder: 'Hva gjaldt advarselen?', 'aria-label': 'Egen advarsel' });
    const ownRow = h('div.warn-own', { hidden: true }, own, h('button', { type: 'button', text: 'Legg til', onclick: () => { if (give(own.value)) { own.value = ''; ownRow.hidden = true; } } }));
    own.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ownRow.querySelector('button').click(); } });
    const sel = h('select', { 'aria-label': 'Gi advarsel', disabled: !mayScore }, h('option', { value: '', text: '+ Gi advarsel …' }), ...WARNING_REASONS.map((r) => h('option', { value: r, text: r })), h('option', { value: '*', text: 'Annet (skriv selv) …' }));
    sel.addEventListener('change', () => { const v = sel.value; sel.value = ''; if (v === '*') { ownRow.hidden = false; own.focus(); } else give(v); });
    const give = (t) => { t = String(t || '').trim().slice(0, 120); if (!t || data.warnings.length >= 10) return false; data.warnings = [...data.warnings, t]; st.touch(); draw(); return true; };
    const draw = () => {
      list.replaceChildren(...data.warnings.map((w, i) => h('span.warn-chip', {}, w, mayScore ? h('button', { type: 'button', text: '✕', 'aria-label': 'Fjern advarselen: ' + w, onclick: () => { data.warnings = data.warnings.filter((_, j) => j !== i); st.touch(); draw(); } }) : null)));
      const here = (w) => data.warnings.filter((x) => x === w).length;
      const twice = data.warnings.find((w) => here(w) > 1), again = data.warnings.find((w) => before.some((b) => b.w === w));
      hint.textContent = twice ? 'Samme advarsel flere ganger i øvelsen gir prosedyrefeil (7.3).' : again ? 'Skytteren har fått samme advarsel før. Flere advarsler for samme forseelse gir diskvalifisering (15.8).' : '';
      hint.hidden = !hint.textContent;
    };
    draw();
    return h('div.sb-t.warnings', {}, h('div.sb-t-head', {}, h('strong', { text: 'Advarsler' }), h('small.muted', { text: 'gir ikke tidstillegg' })), list, mayScore ? sel : null, mayScore ? ownRow : null, hint,
      before.length ? h('p.small.warn-before', { text: 'Fra før i stevnet: ' + before.map((b) => `${b.w} (øvelse ${b.no})`).join(' · ') }) : null);
  };

  const sumCells = (st) => {
    const r = scoreEntry(isPlanned(st.stage) ? [] : st.stage.targets, st.data);
    return [
      h('div', {}, h('span', { text: 'Tid' }), h('strong', { text: fmtSec(st.data.time) || '–' })),
      h('div', {}, h('span', { text: 'Tillegg' }), h('strong', { text: r.penalty.toFixed(0) + ' s' })),
      h('div.total', {}, h('span', { text: 'Totaltid' }), h('strong', { text: r.dq ? 'DQ' : r.dqStage ? 'DQ øvelse' : r.dnf ? 'Brutt' : fmtSec(r.total) || '–' }))];
  };

  /** Lagrer resultatet og går til neste skytter i øvelsens rekkefølge. */
  const saveEntry = async (st, order) => {
    const { stage, comp, data } = st, noTime = data.dnf || data.dq || data.dqStage, p = parseTime(st.time);
    data.time = p.sec ?? null;
    if (!noTime && !(data.time > 0)) { toast(p.error || 'Skriv inn tiden (eller merk som brutt eller diskvalifisert).', 'warn', 5000); st.timeEl?.focus(); return; }
    const doubt = noTime || data.time === st.saved.time ? '' : timeDoubt(data.time);
    if (doubt && !(await confirmBox(doubt, 'Ja, lagre'))) { st.timeEl?.focus(); return; }
    // Uten nett (eller når serveren ikke svarer): resultatet legges i køen på enheten og sendes senere.
    const row = { match_id: m.id, competitor_id: comp.id, stage_id: stage.id, data: clone(data), base: st.base };
    let saved = null, kept = false;
    for (let tries = 0; navigator.onLine !== false && !saved && tries < 5; tries++) {
      try { saved = await withTimeout(api.saveEntry(row, row.base), 12000); }
      catch (e) {
        if (isNetworkError(e)) break;
        if (e.code !== 'ENTRY_CONFLICT') { toast(e.message, 'err', 6000); return; }
        const a = await askTwice(row, e.current);
        if (!a) return;
        if (a === 'theirs') { saved = e.current; kept = true; } else row.base = e.current.updated_at;
      }
    }
    if (saved) outbox.remove(row); // et eldre resultat i køen skal ikke overskrive dette
    else { outbox.add(row); saved = { id: 'local-' + keyOf(row), ...row, pending: true }; }
    entries = entries.filter((e) => e.id !== saved.id && !(e.stage_id === stage.id && e.competitor_id === comp.id));
    entries.push(saved);
    drafts.remove(m.id, stage.id, comp.id);
    if (saved.pending) toast(`Lagret på enheten: ${comp.name}. Sendes når nettet er tilbake (${outbox.count(m.id)} venter).`, 'warn', 5000);
    else toast(kept ? `Beholdt det som var ført for ${comp.name}.` : `Lagret: ${comp.name}.`);
    const i = order.findIndex((c) => c.id === comp.id);
    state.compId = order[i + 1]?.id || null;
    render();
    if (scoreView() === 'big') host.scrollTo?.(0, 0);
  };

  /** Sletter et resultat. Kan angres i meldingen etterpå. */
  const deleteResult = async ({ stage, comp, prev }) => {
    if (!(await confirmBox(`Slette resultatet til ${comp.name} på denne øvelsen?`, 'Slett'))) return;
    const cur = entries.find((e) => e.stage_id === stage.id && e.competitor_id === comp.id) || prev;
    try {
      if (cur.pending) outbox.remove(cur); else await api.deleteEntry(cur.id);
      entries = entries.filter((e) => e.id !== cur.id);
      drafts.remove(m.id, stage.id, comp.id);
      render();
      toast(`Resultatet til ${comp.name} er slettet.`, 'info', 10000, { text: 'Angre', run: async () => {
        const row = { match_id: m.id, competitor_id: comp.id, stage_id: stage.id, data: cur.data, base: null };
        let saved;
        try { saved = await withTimeout(api.saveEntry(row, null), 12000); }
        catch (e) { if (!isNetworkError(e)) return toast(e.message, 'err', 6000); outbox.add(row); saved = { id: 'local-' + keyOf(row), ...row, pending: true }; }
        entries = [...entries.filter((e) => keyOf(e) !== keyOf(row)), saved];
        toast(`Resultatet til ${comp.name} er tilbake.`, 'ok');
        render();
      } });
    } catch (e) { toast(e.message, 'err'); }
  };
  const deleteBtn = (st) => (mayScore && st.prev ? h('button.danger', { type: 'button', text: 'Slett resultat', onclick: () => deleteResult(st) }) : null);

  // ---------- Skåring med store knapper (mobil og nettbrett) ----------
  const bigScoring = (stage, order, done) => {
    if (!order.some((c) => c.id === state.compId)) state.compId = (order.find((c) => !done.has(c.id)) || order[0])?.id || null;
    const idx = order.findIndex((c) => c.id === state.compId), comp = order[idx];
    const go = (d) => { const c = order[idx + d]; if (c) { state.compId = c.id; render(); } };
    const pick = h('select.sb-pick', { 'aria-label': 'Skytter' }, ...order.map((c, i) => h('option', { value: c.id, 'data-mark': stage.id + '|' + c.id, text: `${i + 1}. ${c.name}${markOf(stage.id, c.id)}` })));
    pick.value = comp?.id || '';
    pick.addEventListener('change', () => { state.compId = pick.value; render(); });
    return h('div.sb', {},
      h('div.field', {}, h('label', { text: 'Øvelse' }), h('div.sb-stage', {}, stageSelect(stage), viewBtn(stage))),
      h('div.sb-nav', {},
        h('button.sb-arrow', { type: 'button', text: '◀', title: 'Forrige skytter', 'aria-label': 'Forrige skytter', disabled: idx <= 0, onclick: () => go(-1) }),
        pick,
        h('button.sb-arrow', { type: 'button', text: '▶', title: 'Neste skytter', 'aria-label': 'Neste skytter', disabled: idx >= order.length - 1, onclick: () => go(1) })),
      h('p.sb-pos.muted', { text: `Skytter ${idx + 1} av ${order.length} · ${done.size} ført${done.has(comp?.id) ? ' · denne er ført (endre og lagre på nytt)' : ''}` }),
      comp ? entryBig(stage, comp, order) : null);
  };

  const entryBig = (stage, comp, order) => {
    const planned = isPlanned(stage), st = openEntry(stage, comp), { data } = st;
    const dis = !mayScore;
    const sum = h('div.sb-sum');
    const recalc = () => sum.replaceChildren(...sumCells(st));
    /** − tall + (store knapper). */
    const stepper = (get, set, { max = 99, label = '' } = {}) => {
      const out = h('output.sb-val', { text: String(get() || 0) });
      const upd = (d) => { const v = Math.max(0, Math.min(max, (get() || 0) + d)); set(v); out.textContent = String(v); st.touch(); recalc(); after(); };
      let after = () => {};
      const el = h('div.stepper', { role: 'group', 'aria-label': label },
        h('button', { type: 'button', text: '−', 'aria-label': label + ' minus én', disabled: dis, onclick: () => upd(-1) }), out,
        h('button', { type: 'button', text: '+', 'aria-label': label + ' pluss én', disabled: dis, onclick: () => upd(1) }));
      el.onAfter = (fn) => { after = fn; };
      return el;
    };
    const toggle = (on, text, set) => {
      const b = h('button.sb-toggle' + (on ? '.on' : ''), { type: 'button', text, 'aria-pressed': String(!!on), disabled: dis });
      b.addEventListener('click', () => { const v = b.getAttribute('aria-pressed') !== 'true'; set(v); b.setAttribute('aria-pressed', String(v)); b.classList.toggle('on', v); st.touch(); recalc(); });
      return b;
    };
    const time = timeField(st, 'sb-time', recalc);

    const cards = h('div.sb-targets');
    if (planned) {
      const ex = h('input.sb-time', { type: 'number', inputmode: 'numeric', min: '0', step: '1', placeholder: '0', 'aria-label': 'Tillegg for treff, bom og NS (sekunder)', value: data.extra || '', disabled: dis });
      ex.addEventListener('input', () => { data.extra = Math.max(0, Number(ex.value) || 0); st.touch(); recalc(); });
      cards.append(h('p.notice', { text: 'Øvelsen er ikke tegnet i banebyggeren, så målene er ukjente her. Regn ut tillegget på skåringsskjemaet og før det samlet.' }), h('div.field', {}, h('label', { text: 'Tillegg for treff, bom og NS (sek)' }), ex));
    } else for (const t of stage.targets) {
      const hv = (data.hits[t.key] ||= {});
      const kind = { ns: 'No Shoot', self: 'Stål / selvanviser', task: 'Oppgave' }[t.scoring] || 'Papp';
      const card = h('div.sb-t.' + (t.scoring || 'paper'));
      card.append(h('div.sb-t-head', {}, h('strong', { text: t.label }), h('small.muted', { text: kind + (t.scoring === 'ns' || t.scoring === 'task' ? '' : ` · krav ${t.required}`) })));
      if (t.scoring === 'ns') card.append(toggle(hv.ns, 'NS truffet (+10 s)', (v) => (hv.ns = v)));
      else if (t.scoring === 'task') card.append(toggle(hv.notDone, `Ikke utført (+${t.penalty} s)`, (v) => (hv.notDone = v)));
      else {
        const miss = h('span.sb-miss');
        const updMiss = () => {
          const n = t.scoring === 'self' ? (hv.down || 0) : PENALTY[t.scoring].zones.reduce((a, z) => a + (hv[z] || 0), 0);
          const b = Math.min(2, Math.max(0, t.required - n));
          miss.textContent = b ? `Bom ${b}` : 'Ingen bom';
          miss.classList.toggle('none', !b);
        };
        const row = h('div.sb-zones');
        if (t.scoring === 'self') { const s = stepper(() => hv.down, (v) => (hv.down = v), { max: t.required, label: `${t.label} falt` }); s.onAfter(updMiss); row.append(h('div.sb-zone', {}, h('span', { text: 'Falt' }), s)); }
        else for (const z of PENALTY[t.scoring].zones) { const s = stepper(() => hv[z], (v) => (hv[z] = v), { max: 20, label: `${t.label} ${z}` }); s.onAfter(updMiss); row.append(h('div.sb-zone', {}, h('span', { text: z }), s)); }
        updMiss();
        card.append(row, miss);
      }
      cards.append(card);
    }
    const pe = stepper(() => data.pe, (v) => (data.pe = v), { max: 50, label: 'Prosedyrefeil' });
    const note = h('input', { type: 'text', maxlength: '200', value: data.note || '', placeholder: 'Merknad (valgfritt)', 'aria-label': 'Merknad', disabled: dis });
    note.addEventListener('input', () => { data.note = note.value; st.touch(); });
    recalc();
    return h('div.sb-entry', {},
      h('div.sb-head', {}, h('h3', { text: comp.name }), h('label.check', { title: 'T1, T2 eller Åpen' }, 'Klasse ', classSelect(comp, dis, () => saveClass(comp)))),
      st.note, time,
      cards,
      h('div.sb-t', {}, h('div.sb-t-head', {}, h('strong', { text: 'Prosedyrefeil' }), h('small.muted', { text: '10 s hver' })), pe),
      warningsBox(st), flagButtons(st, recalc),
      note, deleteBtn(st),
      h('div.sb-bottom', {}, sum,
        mayScore ? h('button.primary.sb-save', { type: 'button', text: 'Lagre og neste ▶', onclick: () => saveEntry(st, order) }) : null));
  };

  const entryForm = (stage, comp, order) => {
    const planned = isPlanned(stage), st = openEntry(stage, comp), { data } = st;
    const out = h('div.score-sum');
    const recalc = () => out.replaceChildren(...sumCells(st));
    const numIn = (val, label, on, attrs = {}) => {
      const i = h('input', { type: 'number', inputmode: 'numeric', min: '0', step: '1', value: val ?? '', 'aria-label': label, disabled: !mayScore, ...attrs });
      i.addEventListener('input', () => { on(i.value === '' ? 0 : Math.max(0, Number(i.value.replace(',', '.')))); st.touch(); recalc(); });
      i.addEventListener('focus', () => i.select());
      return i;
    };

    const grid = h('table.score-grid', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Mål' }), h('th', { text: 'Krav' }), h('th', { colspan: '3', text: 'Treff' }), h('th', { text: 'Bom' }))));
    const body = h('tbody');
    for (const t of stage.targets) {
      const hv = (data.hits[t.key] ||= {});
      const kind = { ns: 'No Shoot', self: 'Stål/selvanviser', task: 'Oppgave' }[t.scoring] || 'Papp';
      const tr = h('tr', {}, h('td', {}, h('strong', { text: t.label }), h('small.muted', { text: ' ' + kind })), h('td', { text: t.scoring === 'ns' || t.scoring === 'task' ? '–' : String(t.required) }));
      const miss = h('td.miss');
      const updMiss = () => {
        if (t.scoring === 'ns' || t.scoring === 'task') { miss.textContent = ''; return; }
        if (t.scoring === 'self') { miss.textContent = String(Math.min(2, Math.max(0, t.required - (hv.down || 0)))); return; }
        const n = PENALTY[t.scoring].zones.reduce((a, z) => a + (hv[z] || 0), 0);
        miss.textContent = String(Math.min(2, Math.max(0, t.required - n)));
      };
      const box = (k, l) => h('td', { colspan: '3' }, h('label.check', {}, (() => { const c = h('input', { type: 'checkbox', disabled: !mayScore }); c.checked = !!hv[k]; c.addEventListener('change', () => { hv[k] = c.checked; st.touch(); recalc(); }); return c; })(), ' ' + l));
      if (t.scoring === 'ns') tr.append(box('ns', 'Truffet (+10 s)'));
      else if (t.scoring === 'task') tr.append(box('notDone', `Ikke utført (+${t.penalty} s)`));
      else if (t.scoring === 'self') tr.append(h('td', { colspan: '3' }, h('label', {}, 'Falt: ', numIn(hv.down ?? '', `${t.label} falt`, (v) => { hv.down = v; updMiss(); }, { max: String(t.required) }), ` av ${t.required}`)));
      else {
        const zones = PENALTY[t.scoring].zones;
        for (const z of ['A', 'B', 'C']) tr.append(zones.includes(z) ? h('td', {}, h('label.zone', {}, z, numIn(hv[z] ?? '', `${t.label} ${z}`, (v) => { hv[z] = v; updMiss(); }))) : h('td'));
      }
      tr.append(miss);
      updMiss();
      body.append(tr);
    }
    grid.append(body);
    const pe = numIn(data.pe || '', 'Prosedyrefeil (antall)', (v) => (data.pe = v));
    const note = h('input', { type: 'text', maxlength: '200', value: data.note || '', placeholder: 'Merknad (valgfritt)', 'aria-label': 'Merknad', disabled: !mayScore });
    note.addEventListener('input', () => { data.note = note.value; st.touch(); });
    recalc();
    const extra = numIn(data.extra || '', 'Tillegg for treff, bom og NS (sekunder)', (v) => (data.extra = v));
    return h('div.entry', {},
      h('div.entry-head', {}, h('h3', { text: `${comp.name} – ${stageName(stage, m.stages.indexOf(stage))}` }),
        h('label.check', { title: 'T1, T2 eller Åpen – etter våpnene skytteren stiller med' }, 'Klasse ', classSelect(comp, !mayScore, () => saveClass(comp)))),
      st.note,
      h('div.row.top', {}, timeField(st, 'time', recalc), h('div.field', {}, h('label', { text: 'Prosedyrefeil (antall)' }), pe),
        planned ? h('div.field', {}, h('label', { text: 'Tillegg for treff, bom og NS (sek)' }), extra) : null),
      planned ? h('p.notice', { text: 'Øvelsen er ikke tegnet i banebyggeren, så målene er ukjente her. Regn ut tillegget på skåringsskjemaet og før det samlet.' }) : h('div.table-wrap', {}, grid),
      planned ? null : h('p.muted.small', { text: 'Skriv antall treff i hver sone. De beste treffene teller; manglende treff blir bom (maks 2 bom per skive, 5.3).' }),
      warningsBox(st), flagButtons(st, recalc), note,
      out,
      mayScore ? h('div.actions', {},
        h('button.primary', { type: 'button', text: 'Lagre og neste', onclick: () => saveEntry(st, order) }), deleteBtn(st)) : null);
  };

  // ---------- Resultater ----------
  const resultsView = () => {
    const stg = m.stages.map((s) => ({ id: s.id, minShots: s.minShots, targets: s.targets || [] }));
    const ents = entries.map((e) => ({ ...e.data, competitorId: e.competitor_id, stageId: e.stage_id }));
    const people = named(m.competitors);
    const all = results(stg, people, ents); // «brutt» regnes alltid mot hele feltet, uansett hvilken klasse som vises
    const inClass = (cls) => (cls === 'Alle' ? all : all.filter((r) => (r.competitor.cls || 'Uten klasse') === cls));
    const classes = ['Alle', ...new Set(people.map((c) => c.cls || 'Uten klasse'))];
    const wrap = h('div');
    const csel = h('select', { 'aria-label': 'Klasse' }, ...classes.map((c) => h('option', { value: c, text: c })));
    const table = h('div.table-wrap');
    const names = m.stages.map(stageName);
    const head = resultHeadHtml(names);
    const rowsFor = (cls) => resultRowsHtml(inClass(cls), m.stages.map((s) => s.id)); // plassering innenfor lista som vises
    const sheet = (title, rowsHtml) => `<article class="sheet results-sheet"><header><h1>${esc(title)} – ${esc(m.name)}</h1><p>${esc(dmy(m.match_date) || m.match_date || '')}</p></header><table class="data results">${head}${rowsHtml}</table><p class="key">${names.map((n, i) => `Ø${i + 1}: ${esc(n)}`).join(' · ')}</p><p class="key">Totaltid = tid + tidstillegg. Kortest totaltid vinner (6.3). Likhet avgjøres på tyngste øvelse (6.4). Brutt øvelse og DQ fra øvelsen = lengste totaltid på øvelsen + 5 s (6.2).</p></article>`;
    const titleOf = (cls) => (cls === 'Alle' ? 'Resultater sammenlagt' : 'Resultater ' + cls);
    const printAll = () => {
      const cls = [...CLASSES, ...classes.slice(1)].filter((c, i, a) => a.indexOf(c) === i && classes.includes(c));
      doPrint(['Alle', ...cls].map((c) => sheet(titleOf(c), rowsFor(c))).join(''));
    };
    const draw = () => { table.innerHTML = `<table class="data results">${head}${rowsFor(csel.value)}</table>`; };
    csel.addEventListener('change', draw);
    draw();
    const warned = mayScore ? entries.flatMap((e) => (e.data?.warnings || []).map((w) => ({ w, c: m.competitors.find((c) => c.id === e.competitor_id), i: m.stages.findIndex((s) => s.id === e.stage_id) }))).filter((x) => x.c && x.i >= 0).sort((a, b) => a.c.name.localeCompare(b.c.name, 'nb') || a.i - b.i) : [];
    wrap.append(h('div.res-bar', {}, h('div.field', {}, h('label', { text: 'Klasse' }), csel),
      h('div.actions', {},
        mayRun && Array.isArray(m.scorers) ? h('button' + (m.results_code ? '.on' : ''), { type: 'button', text: '📱 Vis på mobil (QR)', title: 'Skytterne skanner en QR-kode og følger resultatene på sin egen mobil', onclick: shareResults }) : null,
        h('button', { type: 'button', text: '🖨 Skriv ut lista', title: 'Lista som vises (sammenlagt eller valgt klasse)', onclick: () => doPrint(sheet(titleOf(csel.value), rowsFor(csel.value))) }),
        h('button', { type: 'button', text: '🖨 Sammenlagt og alle klasser', title: 'Én side sammenlagt og én side per klasse (T1, T2, Åpen), med plassering i klassen', onclick: printAll }),
        h('button', { type: 'button', text: '🖨 Skåringsskjemaer', title: 'Ett skåringsskjema per øvelse, med skytterne i øvelsens rekkefølge', onclick: () => doPrint(m.stages.map(sheetFor).join('')) }),
        h('button', { type: 'button', text: '⬇ CSV', onclick: () => {
          const lines = [['Plass', 'Navn', 'Klasse', ...names, 'Total'], ...inClass(csel.value).map((r, i) => [r.dq ? 'DQ' : r.complete ? i + 1 : '', r.competitor.name, r.competitor.cls || '', ...m.stages.map((s) => fmtSec(r.per[s.id])), r.complete && !r.dq ? fmtSec(r.total) : ''])].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'));
          download((m.name || 'resultater') + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv');
        } }))),
      table,
      h('p.muted.small', { text: 'Brutt øvelse og DQ fra øvelsen får lengste totaltid på øvelsen + 5 s (6.2). De som er diskvalifisert fra stevnet, regnes ikke med for de andre (15.9). Skyttere uten resultat på alle øvelser står uten plassering.' }),
      warned.length ? h('details.box', {}, h('summary', { text: `Advarsler i stevnet (${warned.length})` }), h('table.data', {}, h('tbody', {}, ...warned.map((x) => h('tr', {}, h('td', { text: x.c.name }), h('td', { text: 'Øvelse ' + (x.i + 1) }), h('td', { text: x.w }))))), h('p.muted.small', { text: 'Vises bare for arrangører og skårere.' })) : '');
    return wrap;
  };

  /** Resultatlista på skytternes egne mobiler: av/på, QR-kode, lenke og plakat. */
  const shareResults = () => {
    const body = h('div.pad.share-results');
    const url = () => location.origin + location.pathname + '#res=' + m.results_code;
    const setCode = async (code) => { m.results_code = code; const ok = await saveMatch(); if (!ok && code) m.results_code = null; draw(); render(); };
    const draw = async () => {
      if (!m.results_code) {
        body.replaceChildren(h('p', { text: 'Skytterne kan følge resultatene på sin egen mobil ved å skanne en QR-kode. De trenger ikke å logge inn.' }),
          h('p', { text: 'Alle som har koden, ser navn, klasse, tider og plassering. Advarsler og merknader vises ikke. Lista kan åpnes fra og med stevnedagen til 30 dager etter, og du kan slå den av når du vil.' }),
          h('div.actions', {}, h('button.primary', { type: 'button', text: 'Slå på', onclick: () => setCode(crypto.randomUUID()) })));
        return;
      }
      const qr = await qrCode(url()).catch(() => '');
      const today = osloToday(), soon = !m.match_date ? 'Sett dato på stevnet under «Oppsett», ellers kan lista ikke åpnes.' : m.match_date > today ? `Lista kan åpnes fra og med stevnedagen, ${dmy(m.match_date)}.` : '';
      const poster = () => doPrint(`<article class="sheet poster"><h1>Følg resultatene på mobilen</h1><h2>${esc(m.name)}${m.match_date ? ' · ' + esc(dmy(m.match_date)) : ''}</h2><div class="qr-big">${qr}</div><p>Åpne kameraet på mobilen og pek på koden. Du trenger ikke å logge inn.</p></article>`);
      body.replaceChildren(h('p.ok', { text: 'Resultatlista er slått på. Skann koden med mobilen:' }), qr ? h('div.qr-big', { html: qr }) : h('p.warn', { text: 'QR-koden kunne ikke lages (mangler nett). Lenken under virker likevel.' }),
        soon ? h('p.notice', { text: soon }) : '', h('input', { type: 'text', readonly: true, value: url(), 'aria-label': 'Lenke til resultatlista', onfocus: (e) => e.target.select() }),
        h('div.actions', {}, h('button.primary', { type: 'button', text: '🖨 Skriv ut plakat', disabled: !qr, onclick: poster }),
          h('button', { type: 'button', text: 'Kopier lenken', onclick: async () => { try { await navigator.clipboard.writeText(url()); toast('Lenken er kopiert.', 'ok'); } catch { body.querySelector('input').select(); toast('Trykk Ctrl+C for å kopiere lenken.', 'warn'); } } }),
          h('button.danger', { type: 'button', text: 'Slå av', onclick: async () => { if (await confirmBox('Slå av resultatlista? Koden og plakaten slutter å virke. Slår du den på igjen, får du en ny kode.', 'Slå av')) setCode(null); } })));
    };
    modal('Resultater på mobil', body);
    draw();
  };

  render();
  updBanner();
}
