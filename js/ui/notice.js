// Beskjeder rett under toppfeltet som blir stående til brukeren velger noe (ny versjon, sikkerhetskopi).
import { h, $ } from './dom.js';

/** key: én beskjed per nøkkel. actions: [[tekst, funksjon, hovedknapp?], …]. Knappene lukker beskjeden. */
export function showNotice(key, text, actions = []) {
  hideNotice(key);
  const bar = h('div.app-notice', { 'data-key': key, role: 'status' }, h('span', { text }),
    h('div.actions', {}, ...actions.map(([label, run, primary]) => h('button' + (primary ? '.primary' : ''), { type: 'button', text: label, onclick: () => { hideNotice(key); run?.(); } }))));
  $('#notices')?.append(bar);
  return bar;
}
export const hideNotice = (key) => $(`#notices [data-key="${key}"]`)?.remove();
