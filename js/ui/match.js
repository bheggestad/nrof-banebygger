// Stevne: velg stager (låst kopi), skyttere, før skåring per stage og se resultatliste (nivå 3).
import { h, esc, toast, confirmBox, modal, download, dateFmt } from './dom.js';
import { can } from '../data/perms.js';
import { normalizeStage, scoringTargets, totals, clone } from '../core/stage.js';
import { PENALTY } from '../core/catalog.js';
import { scoreEntry, results } from '../core/scoring.js';
import { uid } from '../core/geometry.js';
import { scoreSheetHtml, doPrint } from './print.js';

const CLASSES = ['Åpen', 'T1', 'T2', 'Dame', 'Veteran', 'Junior'];

export async function renderMatches(host, api) {
  const user = api.user;
  host.replaceChildren(h('p.muted.pad', { text: 'Laster stevner …' }));
  let rows;
  try { rows = await api.listMatches(); } catch (e) { host.replaceChildren(h('p.warn.pad', { text: e.message })); return; }
  const list = h('div.lib-list');
  for (const r of rows.filter((x) => !x.archived)) {
    list.append(h('article.lib-card', {}, h('div', {}, h('h3', { text: r.name }), h('p.muted.small', { text: (r.match_date || '') + ' · endret ' + dateFmt(r.updated_at) })),
      h('div.actions', {}, h('button.primary', { type: 'button', text: 'Åpne', onclick: () => openMatch(host, api, r.id) }))));
  }
  host.replaceChildren(h('div.page-inner', {},
    h('div.page-head', {}, h('h2', { text: 'Stevner og skåring' }), can(user, 'run_matches') ? h('button.primary', { type: 'button', text: '+ Nytt stevne', onclick: async () => {
      try { const m = await api.saveMatch({ name: 'Nytt stevne', match_date: new Date().toISOString().slice(0, 10), stages: [], competitors: [] }); openMatch(host, api, m.id, 'setup'); } catch (e) { toast(e.message, 'err'); }
    } }) : null),
    h('p.muted', { text: 'Tid føres inn manuelt (fra timeren). Tidstillegg regnes ut etter 6.2: A 0 · B 1 · C 3 · bom 10 s, NS 10 s, prosedyrefeil 10 s. Brutt øvelse = dårligste tid + 5 s.' }),
    rows.length ? list : h('p.muted', { text: 'Ingen stevner ennå.' })));
}

async function openMatch(host, api, id, startTab = 'score') {
  const user = api.user;
  let m, entries;
  try { [m, entries] = await Promise.all([api.getMatch(id), api.entries(id)]); } catch (e) { toast(e.message, 'err'); return; }
  m.stages ||= []; m.competitors ||= [];
  const mayRun = can(user, 'run_matches');
  let tab = startTab;
  const state = { stageId: m.stages[0]?.id || null, compId: null };
  const page = h('div.page-inner');
  host.replaceChildren(page);

  const saveMatch = async () => { try { const out = await api.saveMatch(m); m.updated_at = out.updated_at; } catch (e) { toast(e.message, 'err', 6000); } };

  const render = () => {
    page.replaceChildren(
      h('div.page-head', {}, h('button.link', { type: 'button', text: '← Alle stevner', onclick: () => renderMatches(host, api) }), h('h2', { text: m.name }), h('span.muted', { text: m.match_date || '' })),
      h('div.tabs', {}, ...[['setup', 'Oppsett'], ['score', 'Skåring'], ['results', 'Resultater']].map(([k, l]) => h('button.tab' + (tab === k ? '.on' : ''), { type: 'button', text: l, onclick: () => { tab = k; render(); } }))),
      tab === 'setup' ? setup() : tab === 'score' ? scoring() : resultsView());
  };

  // ---------- Oppsett ----------
  const setup = () => {
    const wrap = h('div.match-setup');
    const name = h('input', { type: 'text', value: m.name, maxlength: '120', disabled: !mayRun });
    name.addEventListener('change', () => { m.name = name.value.trim() || 'Stevne'; saveMatch(); });
    const date = h('input', { type: 'date', value: m.match_date || '', disabled: !mayRun });
    date.addEventListener('change', () => { m.match_date = date.value; saveMatch(); });
    wrap.append(h('fieldset.box', {}, h('legend', { text: 'Stevne' }), h('div.row', {}, h('div.field', {}, h('label', { text: 'Navn' }), name), h('div.field', {}, h('label', { text: 'Dato' }), date))));

    const st = h('fieldset.box', {}, h('legend', { text: `Øvelser (${m.stages.length})` }));
    st.append(h('p.muted.small', { text: 'Stagene kopieres inn i stevnet når du legger dem til. Endringer i biblioteket etterpå påvirker ikke stevnet.' }));
    m.stages.forEach((s, i) => st.append(h('div.list-row', {},
      h('span', { text: `${i + 1}. ${s.title}` }), h('small.muted', { text: `${s.targets.length} mål · min. ${s.minShots} skudd` }),
      h('button', { type: 'button', text: '🖨 Skåringsskjema', onclick: () => doPrint(scoreSheetHtml(s.stage, m.competitors)) }),
      mayRun ? h('button.icon', { type: 'button', title: 'Flytt opp', text: '↑', disabled: !i, onclick: () => { m.stages.splice(i - 1, 0, m.stages.splice(i, 1)[0]); saveMatch(); render(); } }) : null,
      mayRun ? h('button.icon.danger', { type: 'button', title: 'Fjern', text: '✕', onclick: async () => {
        if (entries.some((e) => e.stage_id === s.id) && !(await confirmBox('Det er ført skåring på denne øvelsen. Fjerne den likevel? Skåringen slettes ikke, men vises ikke.', 'Fjern'))) return;
        m.stages.splice(i, 1); saveMatch(); render();
      } }) : null)));
    if (mayRun) st.append(h('button', { type: 'button', text: '+ Legg til stage fra biblioteket', onclick: () => pickStage() }));
    wrap.append(st);

    const cp = h('fieldset.box', {}, h('legend', { text: `Skyttere (${m.competitors.length})` }));
    const tbl = h('table.data');
    const tb = h('tbody');
    m.competitors.forEach((c, i) => {
      const nm = h('input', { type: 'text', value: c.name, maxlength: '80', disabled: !mayRun });
      nm.addEventListener('change', () => { c.name = nm.value.trim(); saveMatch(); });
      const cl = h('select', { disabled: !mayRun }, ...CLASSES.map((k) => h('option', { value: k, text: k })));
      cl.value = c.cls || 'Åpen';
      cl.addEventListener('change', () => { c.cls = cl.value; saveMatch(); });
      const sq = h('input', { type: 'text', value: c.squad || '', maxlength: '10', size: '4', disabled: !mayRun, placeholder: 'Lag' });
      sq.addEventListener('change', () => { c.squad = sq.value.trim(); saveMatch(); });
      tb.append(h('tr', {}, h('td', { text: String(i + 1) }), h('td', {}, nm), h('td', {}, cl), h('td', {}, sq),
        h('td', {}, mayRun ? h('button.icon.danger', { type: 'button', text: '✕', title: 'Fjern', onclick: async () => {
          if (entries.some((e) => e.competitor_id === c.id) && !(await confirmBox(`${c.name} har registrerte resultater. Fjerne likevel?`, 'Fjern'))) return;
          m.competitors.splice(i, 1); saveMatch(); render();
        } }) : null)));
    });
    tbl.append(h('thead', {}, h('tr', {}, h('th', { text: '#' }), h('th', { text: 'Navn' }), h('th', { text: 'Klasse' }), h('th', { text: 'Lag' }), h('th'))), tb);
    cp.append(tbl);
    if (mayRun) {
      const add = h('textarea', { rows: 3, placeholder: 'Skriv eller lim inn navn, ett per linje. «Navn; klasse; lag» går også.' });
      cp.append(add, h('button', { type: 'button', text: '+ Legg til skyttere', onclick: () => {
        const lines = add.value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        for (const l of lines) { const [n, c, s] = l.split(/[;\t]/).map((x) => (x || '').trim()); m.competitors.push({ id: uid('c'), name: n.slice(0, 80), cls: CLASSES.includes(c) ? c : 'Åpen', squad: (s || '').slice(0, 10) }); }
        if (lines.length) { saveMatch(); render(); }
      } }));
    }
    wrap.append(cp);
    if (mayRun) wrap.append(h('div.actions', {}, h('button.danger', { type: 'button', text: 'Arkiver stevnet', onclick: async () => { if (await confirmBox('Arkivere stevnet?', 'Arkiver')) { m.archived = true; await saveMatch(); renderMatches(host, api); } } })));
    return wrap;
  };

  const pickStage = async () => {
    let rows;
    try { rows = (await api.listStages()).filter((r) => !r.archived && r.kind === 'stage'); } catch (e) { return toast(e.message, 'err'); }
    const b = h('div.lib-list');
    const dm = modal('Velg stage', b, { wide: true });
    if (!rows.length) b.append(h('p.muted.pad', { text: 'Ingen lagrede stager.' }));
    for (const r of rows) b.append(h('article.lib-card', {}, h('div', {}, h('h3', { text: r.title }), h('p.facts', { text: [r.summary?.facility, r.summary?.minTotal != null ? 'min. ' + r.summary.minTotal + ' skudd' : ''].filter(Boolean).join(' · ') })),
      h('div.actions', {}, h('button.primary', { type: 'button', text: 'Legg til', onclick: async () => {
        try {
          const full = await api.getStage(r.id);
          const stage = normalizeStage(full.data);
          m.stages.push({ id: uid('s'), sourceId: r.id, sourceRevision: full.revision, title: [stage.meta.stageNo, stage.meta.title].filter(Boolean).join(' – ') || r.title, minShots: totals(stage).total, targets: scoringTargets(stage), stage: clone(stage) });
          await saveMatch(); dm.close(); render();
        } catch (e) { toast(e.message, 'err'); }
      } }))));
  };

  // ---------- Skåring ----------
  const scoring = () => {
    if (!m.stages.length || !m.competitors.length) return h('p.muted.pad', { text: 'Legg til øvelser og skyttere under «Oppsett» først.' });
    const stage = m.stages.find((s) => s.id === state.stageId) || m.stages[0];
    state.stageId = stage.id;
    const ss = h('select', {}, ...m.stages.map((s, i) => h('option', { value: s.id, text: `${i + 1}. ${s.title}` })));
    ss.value = stage.id;
    ss.addEventListener('change', () => { state.stageId = ss.value; state.compId = null; render(); });
    const done = new Set(entries.filter((e) => e.stage_id === stage.id).map((e) => e.competitor_id));
    const comps = h('div.comp-list', {}, ...m.competitors.map((c) => h('button.comp' + (state.compId === c.id ? '.on' : '') + (done.has(c.id) ? '.done' : ''), { type: 'button', onclick: () => { state.compId = c.id; render(); } },
      h('span', { text: c.name || '(uten navn)' }), h('small', { text: [c.cls, c.squad].filter(Boolean).join(' · ') + (done.has(c.id) ? ' ✓' : '') }))));
    const comp = m.competitors.find((c) => c.id === state.compId);
    return h('div.score-layout', {},
      h('aside', {}, h('div.field', {}, h('label', { text: 'Øvelse' }), ss), comps),
      comp ? entryForm(stage, comp) : h('p.muted.pad', { text: 'Velg en skytter.' }));
  };

  const entryForm = (stage, comp) => {
    const prev = entries.find((e) => e.stage_id === stage.id && e.competitor_id === comp.id);
    const data = clone(prev?.data || { time: null, hits: {}, pe: 0, dnf: false, dq: false, note: '' });
    data.hits ||= {};
    const out = h('div.score-sum');
    const recalc = () => {
      const r = scoreEntry(stage.targets, data);
      out.replaceChildren(
        h('div', {}, h('span', { text: 'Tid' }), h('strong', { text: r.time != null ? r.time.toFixed(2) : '–' })),
        h('div', {}, h('span', { text: 'Tillegg' }), h('strong', { text: r.penalty.toFixed(0) + ' s' })),
        h('div.total', {}, h('span', { text: 'Totaltid' }), h('strong', { text: r.dq ? 'DQ' : r.dnf ? 'Brutt' : r.total != null ? r.total.toFixed(2) : '–' })));
    };
    const numIn = (val, on, attrs = {}) => {
      const i = h('input', { type: 'number', inputmode: 'numeric', min: '0', step: '1', value: val ?? '', disabled: !mayRun, ...attrs });
      i.addEventListener('input', () => { on(i.value === '' ? 0 : Math.max(0, Number(i.value.replace(',', '.')))); recalc(); });
      i.addEventListener('focus', () => i.select());
      return i;
    };
    const time = h('input.time', { type: 'text', inputmode: 'decimal', placeholder: '0,00', value: data.time != null ? String(data.time).replace('.', ',') : '', disabled: !mayRun });
    time.addEventListener('input', () => { const n = parseFloat(time.value.replace(',', '.')); data.time = Number.isFinite(n) ? n : null; recalc(); });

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
      const box = (k, l) => h('td', { colspan: '3' }, h('label.check', {}, (() => { const c = h('input', { type: 'checkbox', disabled: !mayRun }); c.checked = !!hv[k]; c.addEventListener('change', () => { hv[k] = c.checked; recalc(); }); return c; })(), ' ' + l));
      if (t.scoring === 'ns') tr.append(box('ns', 'Truffet (+10 s)'));
      else if (t.scoring === 'task') tr.append(box('notDone', `Ikke utført (+${t.penalty} s)`));
      else if (t.scoring === 'self') tr.append(h('td', { colspan: '3' }, h('label', {}, 'Falt: ', numIn(hv.down ?? '', (v) => { hv.down = v; updMiss(); }, { max: String(t.required) }), ` av ${t.required}`)));
      else {
        const zones = PENALTY[t.scoring].zones;
        for (const z of ['A', 'B', 'C']) tr.append(zones.includes(z) ? h('td', {}, h('label.zone', {}, z, numIn(hv[z] ?? '', (v) => { hv[z] = v; updMiss(); }))) : h('td'));
      }
      tr.append(miss);
      updMiss();
      body.append(tr);
    }
    grid.append(body);
    const pe = numIn(data.pe || '', (v) => (data.pe = v));
    const flag = (k, l) => { const c = h('input', { type: 'checkbox', disabled: !mayRun }); c.checked = !!data[k]; c.addEventListener('change', () => { data[k] = c.checked; recalc(); }); return h('label.check', {}, c, ' ' + l); };
    const note = h('input', { type: 'text', maxlength: '200', value: data.note || '', placeholder: 'Merknad (valgfritt)', disabled: !mayRun });
    note.addEventListener('input', () => (data.note = note.value));
    recalc();
    const next = () => { const i = m.competitors.findIndex((c) => c.id === comp.id); state.compId = m.competitors[i + 1]?.id || null; render(); };
    return h('div.entry', {},
      h('h3', { text: `${comp.name} – ${stage.title}` }),
      h('div.row', {}, h('div.field', {}, h('label', { text: 'Tid fra timer (sek)' }), time), h('div.field', {}, h('label', { text: 'Prosedyrefeil (antall)' }), pe)),
      grid,
      h('p.muted.small', { text: 'Skriv antall treff i hver sone. De beste treffene teller; manglende treff blir bom (maks 2 bom per skive, 5.3).' }),
      h('div.row', {}, flag('dnf', 'Brutt øvelse (6.2)'), flag('dq', 'Diskvalifisert')), note,
      out,
      mayRun ? h('div.actions', {},
        h('button.primary', { type: 'button', text: 'Lagre og neste', onclick: async () => {
          if (!data.dnf && !data.dq && !(data.time > 0)) return toast('Skriv inn tiden (eller merk som brutt/DQ).', 'warn');
          try { const saved = await api.saveEntry({ match_id: m.id, competitor_id: comp.id, stage_id: stage.id, data }); entries = entries.filter((e) => e.id !== saved.id && !(e.stage_id === stage.id && e.competitor_id === comp.id)); entries.push(saved); toast('Lagret.'); next(); }
          catch (e) { toast(e.message, 'err', 6000); }
        } }),
        prev ? h('button.danger', { type: 'button', text: 'Slett resultat', onclick: async () => { if (await confirmBox('Slette resultatet?', 'Slett')) { try { await api.deleteEntry(prev.id); entries = entries.filter((e) => e.id !== prev.id); render(); } catch (e) { toast(e.message, 'err'); } } } }) : null) : null);
  };

  // ---------- Resultater ----------
  const resultsView = () => {
    const stg = m.stages.map((s) => ({ id: s.id, minShots: s.minShots, targets: s.targets }));
    const ents = entries.map((e) => ({ ...e.data, competitorId: e.competitor_id, stageId: e.stage_id }));
    const classes = ['Alle', ...new Set(m.competitors.map((c) => c.cls || 'Åpen'))];
    const wrap = h('div');
    const csel = h('select', {}, ...classes.map((c) => h('option', { value: c, text: c })));
    const table = h('div');
    const draw = () => {
      const comps = csel.value === 'Alle' ? m.competitors : m.competitors.filter((c) => (c.cls || 'Åpen') === csel.value);
      const res = results(stg, comps, ents);
      const rowsHtml = res.map((r, i) => `<tr><td>${r.dq ? 'DQ' : r.complete ? i + 1 : '–'}</td><td>${esc(r.competitor.name)}</td><td>${esc(r.competitor.cls || '')}</td>${m.stages.map((s) => `<td>${r.per[s.id] == null ? '' : r.per[s.id].toFixed(2)}</td>`).join('')}<td><strong>${r.complete ? r.total.toFixed(2) : ''}</strong></td></tr>`).join('');
      const head = `<tr><th>Pl.</th><th>Navn</th><th>Klasse</th>${m.stages.map((s, i) => `<th title="${esc(s.title)}">Ø${i + 1}</th>`).join('')}<th>Total</th></tr>`;
      table.innerHTML = `<table class="data results">${head}${rowsHtml}</table>`;
      return { res, head, rowsHtml };
    };
    csel.addEventListener('change', draw);
    draw();
    wrap.append(h('div.row', {}, h('div.field', {}, h('label', { text: 'Klasse' }), csel),
      h('div.actions', {},
        h('button', { type: 'button', text: '🖨 Skriv ut', onclick: () => { const { head, rowsHtml } = draw(); doPrint(`<article class="sheet results-sheet"><header><h1>Resultater – ${esc(m.name)}</h1><p>${esc(m.match_date || '')} · ${esc(csel.value)}</p></header><table class="data results">${head}${rowsHtml}</table><p class="key">${m.stages.map((s, i) => `Ø${i + 1}: ${esc(s.title)}`).join(' · ')}</p><p class="key">Totaltid = tid + tidstillegg. Kortest totaltid vinner (6.3). Likhet avgjøres på tyngste øvelse (6.4).</p></article>`); } }),
        h('button', { type: 'button', text: '⬇ CSV', onclick: () => {
          const { res } = draw();
          const lines = [['Plass', 'Navn', 'Klasse', ...m.stages.map((s) => s.title), 'Total'].join(';'), ...res.map((r, i) => [r.complete && !r.dq ? i + 1 : '', r.competitor.name, r.competitor.cls || '', ...m.stages.map((s) => (r.per[s.id] == null ? '' : r.per[s.id].toFixed(2).replace('.', ','))), r.complete ? r.total.toFixed(2).replace('.', ',') : ''].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';'))];
          download((m.name || 'resultater') + '.csv', '﻿' + lines.join('\r\n'), 'text/csv');
        } }))),
      table,
      h('p.muted.small', { text: 'Brutt øvelse får dårligste totaltid på øvelsen + 5 s (6.2). Skyttere uten resultat på alle øvelser står uten plassering.' }));
    return wrap;
  };

  render();
}
