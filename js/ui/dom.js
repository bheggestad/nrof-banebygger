// Små DOM-hjelpere.
import { iconize, hasEmoji } from './icons.js';
import { hiddenLabel } from '../core/matchaccess.js';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** h('div.klasse#id', {attr}, ...barn) */
export function h(tag, attrs = {}, ...children) {
  const m = tag.match(/^([a-z0-9-]+)((?:[.#][\w-]+)*)$/i);
  const el = document.createElement(m ? m[1] : tag);
  if (m && m[2]) for (const part of m[2].match(/[.#][\w-]+/g)) part[0] === '.' ? el.classList.add(part.slice(1)) : (el.id = part.slice(1));
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') { el.innerHTML = v; if (hasEmoji(v)) iconize(el); }
    else if (k === 'text') { el.textContent = v; if (hasEmoji(v)) iconize(el); }
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

/** Merket «🔒 Skjult til 22.12.2026» for en stage i et stevne som ikke er over (null når stagene er delt). */
export function hiddenTag(match) {
  const label = hiddenLabel(match);
  return label ? h('span.hidden-tag', { text: '🔒 ' + label, title: 'Skjult for resten av klubben til dagen etter stevnet. Bare arrangørene av stevnet ser den.' }) : null;
}

let toastTimer;
/** Melding nederst. action: { text, run } gir en knapp i meldingen, f.eks. «Angre». */
export function toast(text, kind = 'info', ms = 3800, action = null) {
  let t = $('#toast');
  if (!t) { t = h('div#toast', { role: 'status', 'aria-live': 'polite' }); document.body.append(t); }
  t.textContent = text;
  if (hasEmoji(text)) iconize(t);
  if (action) t.append(h('button', { type: 'button', text: action.text, onclick: () => { t.className = ''; action.run(); } }));
  t.className = 'show ' + kind + (action ? ' act' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ''), ms);
}

/** Enkel modal dialog. Returnerer {el, close}. */
export function modal(title, body, { wide = false, onClose } = {}) {
  const d = h('dialog.modal' + (wide ? '.wide' : ''), { 'aria-label': title });
  const close = () => { d.close(); d.remove(); onClose?.(); };
  d.append(h('header', {}, h('h2', { text: title }), h('button.icon', { type: 'button', 'aria-label': 'Lukk', onclick: close, text: '✕' })), body);
  d.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(d);
  d.showModal();
  return { el: d, close };
}

export function confirmBox(text, okText = 'OK') {
  return new Promise((resolve) => {
    const body = h('div.pad', {}, h('p', { text }));
    const m = modal('Bekreft', body, { onClose: () => resolve(false) });
    body.append(h('div.actions', {}, h('button.primary', { type: 'button', text: okText, onclick: () => { resolve(true); m.el.close(); m.el.remove(); } }), h('button', { type: 'button', text: 'Avbryt', onclick: () => m.close() })));
  });
}

/** Valg mellom flere knapper. Gir verdien til knappen som trykkes, eller null hvis dialogen lukkes. */
export function choiceBox(text, choices, title = 'Velg') {
  return new Promise((resolve) => {
    let done = false;
    const body = h('div.pad', {}, h('p', { text }));
    const m = modal(title, body, { onClose: () => { if (!done) resolve(null); } });
    const pick = (v) => { done = true; resolve(v); m.el.close(); m.el.remove(); };
    body.append(h('div.actions', {}, ...choices.map(([v, l], i) => h('button' + (i === 0 ? '.primary' : ''), { type: 'button', text: l, 'data-choice': v, onclick: () => pick(v) })), h('button', { type: 'button', text: 'Avbryt', onclick: () => m.close() })));
  });
}

export const fmt = (n, d = 2) => Number(n).toLocaleString('nb-NO', { minimumFractionDigits: d, maximumFractionDigits: d });
export const dateFmt = (v) => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleString('nb-NO', { dateStyle: 'short', timeStyle: 'short' }) : ''; };

export function download(name, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function pickFile(accept = '.json') {
  return new Promise((resolve) => {
    const i = h('input', { type: 'file', accept, style: { display: 'none' } });
    i.addEventListener('change', () => { resolve(i.files[0] || null); i.remove(); });
    document.body.append(i);
    i.click();
  });
}
