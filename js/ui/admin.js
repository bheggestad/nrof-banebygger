// Admin: invitere brukere, roller, egne tilgangsbrytere og sperring.
import { h, modal, toast, confirmBox, dateFmt } from './dom.js';
import { PERMS, ROLES, effectivePerms } from '../data/perms.js';

export async function openAdmin(api) {
  const body = h('div.admin', {}, h('p.muted', { text: 'Laster …' }));
  modal('Brukere og tilganger', body, { wide: true });
  if (api.mode !== 'supabase') {
    body.replaceChildren(h('div.pad', {}, h('p', { text: 'Brukeradministrasjon krever at appen er koblet til Supabase. I lokal modus er du alene og har alle rettigheter.' }), h('p.muted', { text: 'Se README.md for oppsett (ca. 15 minutter).' })));
    return;
  }

  const load = async () => {
    let profiles, allowed;
    try { [profiles, allowed] = await Promise.all([api.profiles(), api.allowed()]); }
    catch (e) { body.replaceChildren(h('p.warn.pad', { text: e.message })); return; }
    const registered = new Set(profiles.map((p) => (p.email || '').toLowerCase()));
    body.replaceChildren(inviteBox(), usersBox(profiles), pendingBox(allowed.filter((a) => !registered.has(a.email))), roleHelp());
  };

  const inviteBox = () => {
    const email = h('input#invEmail', { type: 'email', required: true, placeholder: 'navn@eksempel.no' });
    const name = h('input#invName', { type: 'text', maxlength: '80', placeholder: 'Fornavn Etternavn' });
    const role = h('select#invRole', {}, ...Object.entries(ROLES).map(([k, r]) => h('option', { value: k, text: r.name })));
    role.value = 'editor';
    const send = h('input', { type: 'checkbox' }); send.checked = true;
    return h('fieldset.box', {}, h('legend', { text: 'Inviter ny bruker' }),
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
      h('p.muted.small', { text: 'Bare adresser på denne listen kan logge inn. Personen får en e-post med kode og lenke – ikke noe passord å huske.' }));
  };

  const usersBox = (profiles) => {
    const tbl = h('table.data.users', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Bruker' }), h('th', { text: 'Rolle' }), h('th', { text: 'Tilganger' }), h('th', { text: 'Status' }), h('th'))));
    const tb = h('tbody');
    for (const p of profiles) {
      const me = p.id === api.user.id;
      const role = h('select', {}, ...Object.entries(ROLES).map(([k, r]) => h('option', { value: k, text: r.name })));
      role.value = p.role; role.disabled = me;
      role.addEventListener('change', () => save(p, { role: role.value }));
      const eff = effectivePerms({ ...p, active: true });
      const own = Object.keys(p.perms || {}).length;
      const status = p.active ? h('span.ok', { text: 'Aktiv' }) : h('span.warn', { text: 'Sperret' });
      tb.append(h('tr', {},
        h('td', {}, h('strong', { text: p.full_name || '—' }), h('br'), h('small', { text: p.email }), p.last_seen ? h('small.muted', { text: ' · sist ' + dateFmt(p.last_seen) }) : null),
        h('td', {}, role),
        h('td', {}, h('small', { text: PERMS.filter(([k]) => eff[k]).length + ' av ' + PERMS.length + (own ? ' (tilpasset)' : '') }), ' ', p.role !== 'admin' ? h('button.link', { type: 'button', text: 'Endre', onclick: () => permsDialog(p) }) : null),
        h('td', {}, status),
        h('td', {}, me ? h('small.muted', { text: 'Deg' }) : h('button' + (p.active ? '.danger' : ''), { type: 'button', text: p.active ? 'Sperr' : 'Aktiver', onclick: async () => {
          if (p.active && !(await confirmBox(`Sperre ${p.email}? Personen logges ut ved neste forespørsel og kommer ikke inn igjen før du aktiverer.`, 'Sperr'))) return;
          save(p, { active: !p.active });
        } }))));
    }
    tbl.append(tb);
    return h('fieldset.box', {}, h('legend', { text: `Brukere (${profiles.length})` }), tbl);
  };

  const pendingBox = (rows) => {
    if (!rows.length) return h('span');
    return h('fieldset.box', {}, h('legend', { text: 'Invitert, ikke logget inn ennå' }),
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
    try { await api.updateProfile(p.id, patch); toast('Lagret.'); load(); } catch (e) { toast(e.message, 'err', 6000); load(); }
  };

  const roleHelp = () => h('details.box', {}, h('summary', { text: 'Hva betyr rollene?' }),
    h('table.data', {}, h('thead', {}, h('tr', {}, h('th', { text: 'Tilgang' }), ...Object.values(ROLES).map((r) => h('th', { text: r.name })))),
      h('tbody', {}, ...PERMS.map(([k, l]) => h('tr', {}, h('td', { text: l }), ...Object.values(ROLES).map((r) => h('td', { text: r.perms[k] ? '✓' : '–' })))))),
    h('p.muted.small', { text: 'Alle innloggede kan se og skrive ut alle stager. «Slette» betyr arkivere (kan gjenopprettes). Bare administrator kan slette permanent. Tilgangene kontrolleres også i databasen.' }));

  await load();
}
