// Tilbakemelding til utvikleren: feil og forslag til forbedringer (? Hjelp), og lista administratoren ser (Admin).
import { h, modal, toast, confirmBox, dateFmt } from './dom.js';
import { techInfo } from '../data/errorlog.js';
import { isNetworkError } from '../data/outbox.js';

const DRAFT = 'nrof-feedback-draft';
const KINDS = { feil: ['Meld fra om feil', 'Hva gjorde du, og hva skjedde? Skriv gjerne hvilken stage eller hvilket stevne det gjaldt.'], forslag: ['Foreslå en forbedring', 'Hva savner du, eller hva kunne vært enklere?'] };
const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT) || 'null') || {}; } catch { return {}; } };

/** Dialogen. Teksten huskes på enheten til den er sendt. */
export function openFeedback(api, kind = 'feil') {
  const old = readDraft();
  const text = h('textarea#fbText', { rows: '6', maxlength: '4000', required: true, 'aria-label': 'Meldingen' });
  text.value = old.text || '';
  const tech = h('input', { type: 'checkbox', checked: true });
  const seg = h('div.seg', { role: 'group', 'aria-label': 'Hva gjelder det?' });
  const keep = () => { if (text.value.trim()) localStorage.setItem(DRAFT, JSON.stringify({ kind, text: text.value })); else localStorage.removeItem(DRAFT); };
  const draw = () => {
    seg.replaceChildren(...Object.entries(KINDS).map(([k, [l]]) => h('button' + (k === kind ? '.on' : ''), { type: 'button', text: l, 'aria-pressed': String(k === kind), onclick: () => { kind = k; keep(); draw(); } })));
    text.placeholder = KINDS[kind][1];
  };
  text.addEventListener('input', keep);
  const send = h('button.primary', { type: 'submit', text: 'Send' });
  const body = h('form.pad.feedback', { onsubmit: async (e) => {
    e.preventDefault();
    const message = text.value.trim();
    if (!message) return;
    send.disabled = true;
    try {
      await api.sendFeedback({ kind, message, context: tech.checked ? techInfo() : {} });
      localStorage.removeItem(DRAFT);
      m.close();
      toast('Takk! Meldingen er sendt.', 'ok', 5000);
    } catch (err) {
      send.disabled = false;
      const why = isNetworkError(err) ? 'Får ikke kontakt med serveren.' : err.notReady && api.user?.role !== 'admin' ? 'Tilbakemeldinger er ikke slått på ennå.' : err.message;
      toast(`Ikke sendt: ${why} Teksten er tatt vare på her på enheten.`, 'warn', 7000);
    }
  } }, seg, h('div.field', {}, text),
  h('label.check', {}, tech, ' Ta med versjon, side, nettleser og skjermstørrelse (gjør feil lettere å finne)'),
  h('p.muted.small', { text: 'Meldingen leses av administratorene og brukes til å rette feil og forbedre appen. Kallenavnet ditt følger med, så vi kan svare.' }),
  h('div.actions', {}, send));
  const m = modal('Tilbakemelding til utvikleren', body);
  draw();
  text.focus();
  return m;
}

const LABEL = { feil: 'Feil', forslag: 'Forslag', auto: 'Meldt av appen' };

/** Lista i Admin (bare administrator). onChange kalles når noe er behandlet (merket på menyen). */
export function feedbackBox(api, onChange) {
  const box = h('fieldset.box.feedback-list', {}, h('legend', { text: 'Tilbakemeldinger' })), host = h('div', {}, h('p.muted.small', { text: 'Henter …' }));
  box.append(host);
  let showDone = false;
  const tech = (c) => Object.entries(c || {}).map(([k, v]) => `${k}: ${v === true ? 'ja' : v === false ? 'nei' : v}`).join('\n');
  const load = async () => {
    let rows;
    try { rows = await api.listFeedback(); } catch (e) { host.replaceChildren(h('p.warn.small', { text: e.message })); return; }
    const open = rows.filter((r) => !r.done), done = rows.filter((r) => r.done);
    // Like feil fra appen vises samlet.
    const groups = new Map();
    for (const r of showDone ? rows : open) { const k = r.kind === 'auto' ? `auto|${r.done}|${r.message}` : r.id; if (groups.has(k)) groups.get(k).push(r); else groups.set(k, [r]); }
    const all = async (rs, fn) => { try { for (const r of rs) await fn(r); } catch (e) { toast(e.message, 'err'); } onChange?.(); load(); };
    const card = (rs) => {
      const r = rs[0];
      return h('article.fb-card' + (r.done ? '.done' : ''), {},
        h('p.fb-head', {}, h('strong', { text: LABEL[r.kind] || r.kind }), h('small.muted', { text: [r.created_by ? api.name(r.created_by) : 'slettet bruker', dateFmt(r.created_at), rs.length > 1 ? `${rs.length} ganger` : ''].filter(Boolean).join(' · ') })),
        h('p.fb-text', { text: r.message }),
        Object.keys(r.context || {}).length ? h('details', {}, h('summary.small', { text: 'Teknisk' }), h('pre', { text: tech(r.context) })) : null,
        h('div.actions', {}, h('button', { type: 'button', text: r.done ? 'Åpne igjen' : 'Ferdig', onclick: () => all(rs, (x) => api.setFeedbackDone(x.id, !r.done)) }),
          h('button.danger', { type: 'button', text: 'Slett', onclick: async () => { if (await confirmBox(rs.length > 1 ? `Slette ${rs.length} like meldinger?` : 'Slette meldingen?', 'Slett')) all(rs, (x) => api.deleteFeedback(x.id)); } })));
    };
    const asText = () => open.map((r) => `[${LABEL[r.kind]}] ${dateFmt(r.created_at)}\n${r.message}\n${tech(r.context)}`).join('\n\n---\n\n');
    host.replaceChildren(
      h('p.small.muted', { text: open.length ? `${open.length} åpne.` : 'Ingen åpne meldinger.' }),
      ...[...groups.values()].map(card),
      h('div.actions', {}, open.length ? h('button', { type: 'button', text: 'Kopier alle åpne som tekst', title: 'Uten navn. Kan limes rett inn til den som retter feilene.', onclick: async () => { try { await navigator.clipboard.writeText(asText()); toast('Kopiert.', 'ok'); } catch { modal('Tilbakemeldinger som tekst', h('div.pad', {}, h('textarea', { rows: '16', readonly: true, text: asText() }))); } } }) : null,
        done.length ? h('button', { type: 'button', text: showDone ? 'Skjul de ferdige' : `Vis de ferdige (${done.length})`, onclick: () => { showDone = !showDone; load(); } }) : null));
  };
  load();
  return box;
}
