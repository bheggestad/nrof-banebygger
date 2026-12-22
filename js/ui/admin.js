// Medlemmer: invitere, roller, egne tilgangsbrytere, lokalavdeling og sperring.
// Administrator gjør alt. Superbruker kan invitere nye medlemmer (som leser eller redaktør) og se medlemslisten.
// Redaktører og lesere ser bare medlemmer i sin egen lokalavdeling (styres i databasen).
import { h, modal, toast, confirmBox, dateFmt, download } from './dom.js';
import { PERMS, ROLES, INVITE_ROLES, effectivePerms, can } from '../data/perms.js';
import { branchSelect, BRANCHES } from '../core/branches.js';
import { startRestore, backupName } from './restore.js';
import { setText } from './icons.js';
import { feedbackBox } from './feedback.js';
import { dmy } from '../core/matchaccess.js';

/** opts.onFeedback: kalles når en tilbakemelding er behandlet (tallet på Admin-knappen). */
export async function openAdmin(api, opts = {}) {
  const admin = can(api.user, 'manage_users');
  const body = h('div.admin', {}, h('p.muted', { text: 'Laster …' }));
  modal(admin ? 'Medlemmer og tilganger' : 'Medlemmer', body, { wide: true });
  if (api.mode !== 'supabase') {
    body.replaceChildren(h('div.pad', {}, h('p', { text: 'Medlemsadministrasjon krever at appen er koblet til Supabase. I lokal modus er du alene og har alle rettigheter.' }), h('p.muted', { text: 'Se README.md for oppsett (ca. 15 minutter).' })), feedbackBox(api, opts.onFeedback), backupBox(api));
    return;
  }
  let branchFilter = '';
  const inbox = api.user.role === 'admin' ? feedbackBox(api, opts.onFeedback) : ''; // databasen viser dem bare for administratorer

  const load = async () => {
    let profiles, allowed;
    try { [profiles, allowed] = await Promise.all([api.profiles(), api.allowed()]); }
    catch (e) { body.replaceChildren(h('p.warn.pad', { text: e.message })); return; }
    const registered = new Set(profiles.map((p) => (p.email || '').toLowerCase()));
    body.replaceChildren(inviteBox(), usersBox(profiles), pendingBox(allowed.filter((a) => !registered.has(a.email))), roleHelp(), inbox, admin ? backupBox(api) : '');
  };

  const inviteBox = () => {
    const email = h('input#invEmail', { type: 'email', required: true, placeholder: 'navn@eksempel.no' });
    const name = h('input#invName', { type: 'text', maxlength: '80', placeholder: 'Fornavn Etternavn' });
    const roles = Object.entries(ROLES).filter(([k]) => (admin ? k !== 'admin' || api.user.role === 'admin' : INVITE_ROLES.includes(k)));
    const role = h('select#invRole', {}, ...roles.map(([k, r]) => h('option', { value: k, text: r.name })));
    role.value = 'editor';
    const send = h('input', { type: 'checkbox' }); send.checked = true;
    return h('fieldset.box', {}, h('legend', { text: 'Inviter nytt medlem' }),
      h('form.row4', { onsubmit: async (e) => {
        e.preventDefault();
        const addr = email.value.trim().toLowerCase();
        if (!addr) return;
        try {
          await api.upsertAllowed({ email: addr, full_name: name.value.trim(), role: role.value, perms: {} });
          if (send.checked) await api.invite(addr);
          toast(send.checked ? `Invitasjon sendt til ${addr}.` : `${addr} kan nå logge inn.`);
          email.value = name.value = '';
          load();
        } catch (err) { toast(err.message, 'err', 7000); }
      } },
      h('div.field', {}, h('label', { for: 'invEmail', text: 'E-post' }), email),
      h('div.field', {}, h('label', { for: 'invName', text: 'Kallenavn' }), name),
      h('div.field', {}, h('label', { for: 'invRole', text: 'Rolle' }), role),
      h('div.field', {}, h('label.check', {}, send, ' Send e-post nå'), h('button.primary', { type: 'submit', text: 'Inviter' }))),
      h('p.muted.small', { text: 'Bare inviterte adresser kan logge inn. Personen får en e-post med kode og lenke – ikke noe passord å huske – og velger lokalavdeling første gang.' + (admin ? '' : ' Som superbruker kan du invitere lesere og redaktører.') }));
  };

  const usersBox = (profiles) => {
    const branches = [...new Set(profiles.map((p) => p.branch).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nb'));
    const filter = h('select', { 'aria-label': 'Vis lokalavdeling' }, h('option', { value: '', text: 'Alle lokalavdelinger' }), ...branches.map((b) => h('option', { value: b, text: b })), h('option', { value: '-', text: 'Ikke valgt ennå' }));
    filter.value = branchFilter;
    filter.addEventListener('change', () => { branchFilter = filter.value; load(); });
    const shown = profiles.filter((p) => !branchFilter || (branchFilter === '-' ? !p.branch : p.branch === branchFilter));
    const tbl = h('table.data.users', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Medlem' }), h('th', { text: 'Lokalavdeling' }), h('th', { text: 'Rolle' }), h('th', { text: 'Tilganger' }), h('th', { text: 'Status' }), h('th'))));
    const tb = h('tbody');
    for (const p of shown) {
      const me = p.id === api.user.id;
      let roleCell, branchCell;
      if (admin) {
        const role = h('select', { 'aria-label': 'Rolle' }, ...Object.entries(ROLES).map(([k, r]) => h('option', { value: k, text: r.name })));
        role.value = p.role; role.disabled = me || (p.role === 'admin' && api.user.role !== 'admin');
        role.addEventListener('change', () => save(p, { role: role.value }));
        roleCell = role;
        const br = branchSelect(h, p.branch, { 'aria-label': 'Lokalavdeling' });
        if (!p.branch) br.prepend(h('option', { value: '', text: '– ikke valgt –' })), (br.value = '');
        br.addEventListener('change', () => { if (br.value) save(p, { branch: br.value }); });
        branchCell = br;
      } else {
        roleCell = h('span', { text: ROLES[p.role]?.name || p.role });
        branchCell = h('span', { text: p.branch || '– ikke valgt –' });
      }
      const eff = effectivePerms({ ...p, active: true });
      const own = Object.keys(p.perms || {}).length;
      const status = p.active ? h('span.ok', { text: 'Aktiv' }) : h('span.warn', { text: 'Sperret' });
      tb.append(h('tr', {},
        h('td', {}, h('strong', { text: p.full_name || '—' }), h('br'), h('small', { text: p.email }), p.last_seen ? h('small.muted', { text: ' · sist ' + dateFmt(p.last_seen) }) : null),
        h('td', {}, branchCell),
        h('td', {}, roleCell),
        h('td', {}, h('small', { text: PERMS.filter(([k]) => eff[k]).length + ' av ' + PERMS.length + (own ? ' (tilpasset)' : '') }), ' ', admin && p.role !== 'admin' ? h('button.link', { type: 'button', text: 'Endre', onclick: () => permsDialog(p) }) : null),
        h('td', {}, status),
        h('td', {}, me ? h('small.muted', { text: 'Deg' }) : admin ? h('button' + (p.active ? '.danger' : ''), { type: 'button', text: p.active ? 'Sperr' : 'Aktiver', onclick: async () => {
          if (p.active && !(await confirmBox(`Sperre ${p.email}? Personen logges ut ved neste forespørsel og kommer ikke inn igjen før du aktiverer.`, 'Sperr'))) return;
          save(p, { active: !p.active });
        } }) : null)));
    }
    tbl.append(tb);
    return h('fieldset.box', {}, h('legend', { text: `Medlemmer (${shown.length}${shown.length !== profiles.length ? ' av ' + profiles.length : ''})` }), h('div.row', {}, h('div.field', {}, h('label', { text: 'Lokalavdeling' }), filter)), tbl,
      admin ? h('p.muted.small', { text: 'Medlemmene velger lokalavdeling selv første gang de logger inn. Bare administrator kan endre den etterpå.' }) : null);
  };

  const pendingBox = (rows) => {
    if (!rows.length) return h('span');
    return h('fieldset.box', {}, h('legend', { text: admin ? 'Invitert, ikke logget inn ennå' : 'Dine invitasjoner (ikke logget inn ennå)' }),
      h('table.data', {}, h('tbody', {}, ...rows.map((a) => h('tr', {}, h('td', { text: a.email }), h('td', { text: a.full_name || '' }), h('td', { text: ROLES[a.role]?.name || a.role }),
        h('td', {}, h('button', { type: 'button', text: 'Send på nytt', onclick: async () => { try { await api.invite(a.email); toast('Sendt.'); } catch (e) { toast(e.message, 'err'); } } }),
          ' ', h('button.danger', { type: 'button', text: 'Fjern', onclick: async () => { try { await api.removeAllowed(a.email); load(); } catch (e) { toast(e.message, 'err'); } } })))))));
  };

  const permsDialog = (p) => {
    const base = ROLES[p.role]?.perms || {};
    const cur = { ...(p.perms || {}) };
    const rows = PERMS.map(([k, label]) => {
      const sel = h('select', {}, h('option', { value: '', text: `Standard for rollen (${base[k] ? 'ja' : 'nei'})` }), h('option', { value: 'true', text: 'Ja' }), h('option', { value: 'false', text: 'Nei' }));
      sel.value = typeof cur[k] === 'boolean' ? String(cur[k]) : '';
      sel.addEventListener('change', () => { if (sel.value === '') delete cur[k]; else cur[k] = sel.value === 'true'; });
      return h('tr', {}, h('td', { text: label }), h('td', {}, sel));
    });
    const b = h('div.pad', {}, h('p', { text: `${p.full_name || p.email} · rolle: ${ROLES[p.role]?.name}` }), h('table.data', {}, h('tbody', {}, ...rows)),
      h('div.actions', {}, h('button.primary', { type: 'button', text: 'Lagre', onclick: async () => { await save(p, { perms: cur }); dm.close(); } })));
    const dm = modal('Tilganger', b);
  };

  const save = async (p, patch) => {
    if (patch.branch && !BRANCHES.includes(patch.branch)) return;
    try { await api.updateProfile(p.id, patch); toast('Lagret.'); load(); } catch (e) { toast(e.message, 'err', 6000); load(); }
  };

  const roleHelp = () => h('details.box', {}, h('summary', { text: 'Hva betyr rollene?' }),
    h('table.data', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Tilgang' }), ...Object.values(ROLES).map((r) => h('th', { text: r.name })))),
      h('tbody', {}, ...PERMS.map(([k, l]) => h('tr', {}, h('td', { text: l }), ...Object.values(ROLES).map((r) => h('td', { text: r.perms[k] ? '✓' : '–' })))))),
    h('p.muted.small', { text: 'Alle innloggede kan se og skrive ut stagene i klubbiblioteket og banemalene. Private stager ser bare den som eier dem. «Slett» legger stagen under «Slettet» i biblioteket, der den kan gjenopprettes. Administrator og superbruker ser alle medlemmer; redaktører og lesere ser bare medlemmer i sin egen lokalavdeling. En skårer er ingen rolle: arrangøren velger skårere for hvert stevne, og alle medlemmer kan velges. Tilgangene kontrolleres også i databasen.' }));

  await load();
}

/** Laster ned sikkerhetskopien (alt administrator kan se, i én JSON-fil) og husker når den ble tatt. */
export async function takeBackup(api) {
  try {
    const data = await api.backup();
    const n = Object.fromEntries(Object.entries(data.tables).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]));
    download(backupName(), JSON.stringify(data));
    toast(`Sikkerhetskopien er lastet ned: ${n.stages || 0} stager, ${n.facilities || 0} banemaler, ${n.matches || 0} stevner.`, 'ok', 6000);
    await api.markBackup();
    return true;
  } catch (e) { toast(e.message, 'err', 8000); return false; }
}

/** Sikkerhetskopi (bare administrator). */
function backupBox(api) {
  const btn = h('button.primary', { type: 'button', text: '⬇ Last ned sikkerhetskopi' }), last = h('p.small');
  const showLast = async () => { const t = await api.lastBackup().catch(() => undefined); last.textContent = t ? 'Sist tatt: ' + dmy(t.slice(0, 10)) + '.' : t === null ? 'Ikke tatt ennå.' : ''; };
  showLast();
  btn.addEventListener('click', async () => {
    btn.disabled = true; btn.textContent = 'Henter …';
    await takeBackup(api);
    btn.disabled = false; setText(btn, '⬇ Last ned sikkerhetskopi');
    showLast();
  });
  return h('fieldset.box.backup', {}, h('legend', { text: 'Sikkerhetskopi' }),
    h('p.small', { text: 'Laster ned alle stager med historikk, banemaler, stevner med resultater og medlemslisten i én fil (JSON). Appen minner om det én gang i året. Ta gjerne en også etter et stevne.' }), last,
    h('p.muted.small', { text: 'Fila inneholder navn og e-postadresser: ta vare på den et trygt sted, og ikke del den. Private stager og private stevner som andre eier, kommer ikke med – dem ser ikke administrator heller.' }),
    h('div.actions', {}, btn, h('button', { type: 'button', text: '⬆ Gjenopprett fra sikkerhetskopi …', title: 'Velg en fil. Du får se hva som mangler, og velger selv hva som skal legges inn.', onclick: () => startRestore(api) })));
}
