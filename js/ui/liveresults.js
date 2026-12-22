// Resultatlista på skytternes egne mobiler (QR-koden arrangøren slår på under Resultater). Bare lesing, uten innlogging.
// Oppdateres hvert minutt mens siden vises.
import { h } from './dom.js';
import { results, stageResults } from '../core/scoring.js';
import { fmtSec } from '../core/time.js';
import { FLAG_TEXT } from './resulttable.js';
import { dmy } from '../core/matchaccess.js';

const EVERY = 60000;
let open = null;

export function openLiveResults(api, code, { onClose } = {}) {
  if (open?.code === code) return open;
  open?.close();
  let data = null, view = 'all', cls = 'Alle', timer = null, busy = false;
  const title = h('strong', { text: 'Resultater' }), info = h('p.lr-info', { role: 'status', text: 'Henter resultatene …' });
  const picks = h('div.lr-picks', { hidden: true }), body = h('div.lr-list');
  const el = h('dialog.stage-viewer.live-results', { 'aria-label': 'Resultater' },
    h('div.sv-head', {}, title, h('button.sv-close', { type: 'button', text: '✕ Lukk', 'aria-label': 'Lukk resultatene', onclick: () => close() })), h('div.sv-body', {}, info, picks, body));

  const flag = (r, id) => (r.flags[id] ? ` (${FLAG_TEXT[r.flags[id]]})` : '');
  const draw = () => {
    const stages = data.stages, name = (s, i) => s.title || `Øvelse ${i + 1}`;
    const all = results(stages, data.competitors, data.entries.map((e) => ({ ...e.data, competitorId: e.competitor_id, stageId: e.stage_id })));
    const list = cls === 'Alle' ? all : all.filter((r) => (r.competitor.cls || 'Uten klasse') === cls);
    const row = (place, r, right, more) => h('details.lr-row' + (r.dq ? '.dq' : ''), {}, h('summary', {}, h('span.lr-pl', { text: place }), h('span.lr-nm', {}, r.competitor.name, h('small', { text: r.competitor.cls || '' })), h('strong.lr-t', { text: right })), more);
    const perStage = (r) => h('ul', {}, ...stages.map((s, i) => h('li', {}, h('span', { text: `${i + 1}. ${name(s, i)}` }), h('span', { text: (fmtSec(r.per[s.id]) || (r.flags[s.id] ? '' : '–')) + flag(r, s.id) }))));
    let shown;
    const inView = view === 'all' ? list : stageResults(list, view);
    if (view === 'all') shown = list.map((r, i) => row(r.dq ? 'DQ' : r.complete ? String(i + 1) : '–', r, r.dq ? '' : r.complete ? fmtSec(r.total) : `${r.done} av ${stages.length}`, perStage(r)));
    else shown = inView.map((r, i) => row(r.dq ? 'DQ' : String(i + 1), r, fmtSec(r.per[view]) + flag(r, view), perStage(r)));
    // Rader som er åpnet, skal være åpne etter oppdateringen.
    const opened = new Set([...body.querySelectorAll('details[open]')].map((d) => d.dataset.id));
    shown.forEach((d, i) => { const id = inView[i].competitor.id; d.dataset.id = id; d.open = opened.has(id); });
    body.replaceChildren(...(shown.length ? shown : [h('p.muted.pad', { text: 'Ingen resultater her ennå.' })]));
    const names = new Set(data.competitors.map((c) => c.id)), ids = new Set(stages.map((s) => s.id));
    const n = data.entries.filter((e) => names.has(e.competitor_id) && ids.has(e.stage_id)).length, max = stages.length * data.competitors.length;
    info.textContent = `${n < max ? `Foreløpig: ${n} av ${max} resultater er ført.` : 'Alle resultatene er ført.'} Oppdatert kl. ${new Date().toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' })}.`;
  };
  const drawPicks = () => {
    const sel = (label, value, opts, on) => { const s = h('select', { 'aria-label': label }, ...opts.map(([v, t]) => h('option', { value: v, text: t }))); s.value = value; s.addEventListener('change', () => { on(s.value); draw(); }); return s; };
    const classes = ['Alle', ...new Set(data.competitors.map((c) => c.cls || 'Uten klasse'))];
    if (!classes.includes(cls)) cls = 'Alle';
    picks.replaceChildren(sel('Øvelse', view, [['all', 'Sammenlagt'], ...data.stages.map((s, i) => [s.id, `${i + 1}. ${s.title || 'Øvelse ' + (i + 1)}`])], (v) => { view = v; }),
      sel('Klasse', cls, classes.map((c) => [c, c === 'Alle' ? 'Alle klasser' : c]), (v) => { cls = v; }));
    picks.hidden = false;
  };
  const load = async () => {
    if (busy || !el.isConnected || (document.hidden && data)) return;
    busy = true;
    try {
      const r = await api.resultsByCode(code, data?.version || null);
      if (!r) { data = null; picks.hidden = true; body.replaceChildren(); info.textContent = 'Resultatlista kan ikke åpnes. Den vises fra og med stevnedagen til 30 dager etter, så lenge arrangøren har den slått på.'; return; }
      if (r.name != null) { data = r; title.textContent = [r.name, dmy(r.match_date)].filter(Boolean).join(' · '); drawPicks(); }
      else data.version = r.version;
      draw();
    } catch { info.textContent = data ? info.textContent.replace(/ Får ikke kontakt.*$/, '') + ' Får ikke kontakt med serveren, prøver igjen.' : 'Får ikke kontakt med serveren. Prøver igjen om litt.'; } finally { busy = false; }
  };
  const onVis = () => { if (!document.hidden) load(); };
  const close = () => {
    clearInterval(timer); document.removeEventListener('visibilitychange', onVis);
    if (el.open) el.close();
    el.remove(); document.body.classList.remove('sv-open'); open = null; onClose?.();
  };
  el.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(el);
  el.showModal();
  document.body.classList.add('sv-open');
  document.addEventListener('visibilitychange', onVis);
  timer = setInterval(load, EVERY);
  open = { close, el, load, code };
  load();
  return open;
}
