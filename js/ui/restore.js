// Gjenopprett fra sikkerhetskopi (bare administrator): velg fil, se hva som mangler eller er endret, og velg hva som skal inn.
import { h, modal, toast, confirmBox, dateFmt, download, pickFile } from './dom.js';
import { readBackup, tablesOf, planRestore, missingMembers, restoreParts } from '../core/restore.js';

export const backupName = (tag = '') => `banebygger-sikkerhetskopi-${tag}${new Date().toISOString().slice(0, tag ? 16 : 10).replace(/[T:]/g, '-')}.json`;
const KIND = { match: 'Stevner', facility: 'Banemaler', stage: 'Stager' };

export async function startRestore(api, file = null) {
  file ||= await pickFile('.json,application/json');
  if (!file) return;
  const body = h('div.restore', {}, h('p.muted.pad', { text: 'Leser kopien og sammenligner med det som finnes nå …' }));
  const dm = modal('Gjenopprett fra sikkerhetskopi', body, { wide: true });
  try {
    const bk = readBackup(await file.text());
    await api.restore({}); // er databasen klar for dette? (endrer ingenting)
    const raw = await api.backup();
    show(api, dm, body, bk, raw, tablesOf(raw));
  } catch (e) { body.replaceChildren(h('p.warn.pad', { text: e.message })); }
}

function show(api, dm, body, bk, raw, cur) {
  const rows = planRestore(bk, cur), extra = missingMembers(bk, cur);
  const live = rows.filter((r) => r.status !== 'same');
  const chosen = new Set(live.filter((r) => r.status === 'missing' && !r.blocked).map((r) => r.key));
  const go = h('button.primary', { type: 'button' });
  const mem = h('input', { type: 'checkbox' });
  const boxes = new Map();
  const upd = () => {
    // En stevnestage trenger stevnet sitt.
    const need = new Set(live.filter((r) => r.needs && chosen.has(r.key)).map((r) => r.needs));
    for (const k of need) chosen.add(k);
    for (const [k, i] of boxes) { i.checked = chosen.has(k); if (!i.dataset.blocked) i.disabled = need.has(k); }
    const n = chosen.size + (mem.checked ? 1 : 0);
    go.textContent = n ? `Legg inn valgte (${n})` : 'Velg noe å legge inn'; go.disabled = !n;
  };
  mem.addEventListener('change', upd);
  const line = (r) => {
    const i = h('input', { type: 'checkbox', disabled: !!r.blocked });
    if (r.blocked) i.dataset.blocked = '1';
    i.addEventListener('change', () => { if (i.checked) chosen.add(r.key); else chosen.delete(r.key); upd(); });
    boxes.set(r.key, i);
    const info = r.blocked || (r.status === 'missing' ? ['Finnes ikke nå', r.results ? `${r.results} resultater` : ''].filter(Boolean).join(' · ')
      : ['Finnes i en annen utgave nå', r.note].filter(Boolean).join(': ') + (r.at && r.nowAt ? ` (kopien: ${dateFmt(r.at)}, nå: ${dateFmt(r.nowAt)})` : ''));
    return h('label.check.restore-row', {}, i, h('span', {}, h('strong', { text: r.title }), h('small.muted', { text: info })));
  };
  const section = (status, title, hint) => {
    const list = live.filter((r) => r.status === status);
    if (!list.length) return null;
    return h('fieldset.box', {}, h('legend', { text: `${title} (${list.length})` }), h('p.small', { text: hint }),
      ...Object.entries(KIND).flatMap(([k, l]) => { const g = list.filter((r) => r.kind === k); return g.length ? [h('h4', { text: l }), ...g.map(line)] : []; }));
  };
  const same = rows.length - live.length;
  go.addEventListener('click', async () => {
    const pick = live.filter((r) => chosen.has(r.key)), swap = pick.filter((r) => r.status === 'changed').length;
    if (swap && !(await confirmBox(`${swap} av de valgte finnes fra før og blir erstattet av utgaven i kopien. Først lastes det ned en kopi av slik det er nå. Fortsette?`, 'Erstatt'))) return;
    go.disabled = true;
    const sum = { added: 0, replaced: 0, results: 0, members: 0 };
    const parts = restoreParts(bk, pick, mem.checked ? extra : []);
    try {
      if (swap) download(backupName('foer-gjenoppretting-'), JSON.stringify(raw));
      for (const [i, p] of parts.entries()) {
        go.textContent = parts.length > 1 ? `Legger inn … ${i + 1} av ${parts.length}` : 'Legger inn …';
        const r = await api.restore(p);
        for (const k of Object.keys(sum)) sum[k] += r?.[k] || 0;
      }
      const txt = [sum.added ? `${sum.added} lagt inn` : '', sum.replaced ? `${sum.replaced} erstattet` : '', sum.results ? `${sum.results} resultater` : '', sum.members ? `${sum.members} på medlemslisten` : ''].filter(Boolean).join(', ') || 'ingenting nytt';
      dm.close(); toast(`Gjenopprettet: ${txt}.`, 'ok', 8000);
    } catch (e) {
      toast(e.message, 'err', 10000);
      upd(); go.textContent = 'Prøv igjen';
      body.querySelector('.restore-err')?.remove();
      body.append(h('p.warn.restore-err', { text: `Stoppet underveis: ${e.message} Det som alt er lagt inn, blir stående. Det er trygt å prøve igjen.` }));
    }
  });
  body.replaceChildren(...[
    h('p', { text: `Kopien er fra ${dateFmt(bk.created_at) || 'ukjent dato'}. ${same ? `${same} ting er likt som nå og vises ikke.` : ''}` }),
    live.length || extra.length ? null : h('p.ok', { text: 'Alt i kopien finnes her fra før. Det er ingenting å gjenopprette.' }),
    section('missing', 'Mangler nå', 'Legges inn igjen med samme eier, dato og historikk.'),
    section('changed', 'Er endret siden kopien', 'Kryss av bare hvis du vil tilbake til utgaven i kopien. Dagens utgave blir da erstattet. For stager ligger den i historikken etterpå.'),
    extra.length ? h('fieldset.box', {}, h('legend', { text: `Medlemslisten (${extra.length})` }), h('label.check', {}, mem, ` Gi tilgang igjen til ${extra.length === 1 ? 'adressen' : 'adressene'} som mangler`),
      h('p.muted.small', { text: extra.map((a) => a.email).join(', ') + '. Det sendes ingen e-post. Er noen fjernet med vilje, lar du dette stå tomt.' })) : null,
    live.length || extra.length ? h('div.actions', {}, go) : null].filter(Boolean));
  upd();
}
