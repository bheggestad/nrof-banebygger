// Gjenoppretting fra sikkerhetskopi: leser fila, finner hva som mangler eller er endret, og deler det opp i passe store deler.

/** Samme tekst for samme innhold, uansett rekkefølge på feltene (databasen sorterer dem på sin måte). */
export const stable = (v) => {
  if (Array.isArray(v)) return '[' + v.map((x) => stable(x ?? null)).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
};
export const sameData = (a, b) => stable(a) === stable(b);

/** Tabellene i en sikkerhetskopi (fra databasen eller fra lokal modus). */
export function tablesOf(backup) {
  const t = backup?.tables || {}, list = (...names) => { for (const n of names) if (Array.isArray(t[n])) return t[n].filter((r) => r && typeof r === 'object'); return []; };
  return {
    stages: list('stages'), revisions: list('stage_revisions', 'revisions'), facilities: list('facilities'), matches: list('matches'),
    entries: list('match_entries', 'entries'), users: list('profiles'), allowed: list('allowed_emails'),
  };
}

export function readBackup(text) {
  let j;
  try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { throw new Error('Fila kan ikke leses. Velg en sikkerhetskopi (json) lastet ned herfra.'); }
  if (j?.format !== 'nrof-backup-1' || !j.tables) throw new Error('Fila er ikke en sikkerhetskopi fra banebyggeren. Enkeltstager hentes inn med Hent ▾ → «Importer fil».');
  return { created_at: j.created_at || null, ...tablesOf(j) };
}

const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k] ?? null]));
const FAC = ['name', 'description', 'site_name', 'range_name', 'data'], STG = ['title', 'tags', 'data'], MAT = ['name', 'match_date', 'stages', 'competitors'];
const entKey = (e) => e.competitor_id + '|' + e.stage_id;

/**
 * Sammenligner kopien med det som finnes nå. Gir rader { key, kind, id, title, status, note, needs }:
 * status 'missing' (finnes ikke nå), 'changed' (finnes i en annen utgave) eller 'same'.
 */
export function planRestore(bk, cur) {
  const rows = [], by = (list) => new Map(list.map((r) => [r.id, r]));
  const group = (list) => { const m = new Map(); for (const e of list) (m.get(e.match_id) || m.set(e.match_id, []).get(e.match_id)).push(e); return m; };
  const arch = (a, b) => (!!a.archived !== !!b.archived ? (b.archived ? 'ligger i arkivet nå' : 'var arkivert i kopien') : '');
  const add = (kind, r, title, now, same, note = '') => rows.push({ key: kind + ':' + r.id, kind, id: r.id, title: title || 'Uten navn', status: !now ? 'missing' : same ? 'same' : 'changed', note: now && !same ? [note, arch(r, now)].filter(Boolean).join(', ') : '', at: r.updated_at || r.created_at || null, nowAt: now?.updated_at || null });
  const F = by(cur.facilities), M = by(cur.matches), S = by(cur.stages), EB = group(bk.entries), EC = group(cur.entries);
  for (const r of bk.facilities) { const n = F.get(r.id); add('facility', r, [r.site_name, r.range_name, r.name].filter(Boolean).join(' · '), n, n && sameData(pick(r, FAC), pick(n, FAC)) && !arch(r, n)); }
  for (const r of bk.matches) {
    const n = M.get(r.id), eb = EB.get(r.id) || [], ec = new Map((EC.get(r.id) || []).map((e) => [entKey(e), e]));
    const lost = eb.filter((e) => !ec.has(entKey(e))).length, diff = eb.filter((e) => ec.has(entKey(e)) && !sameData(e.data, ec.get(entKey(e)).data)).length;
    const note = [lost ? `${lost} resultat${lost > 1 ? 'er' : ''} mangler nå` : '', diff ? `${diff} resultat${diff > 1 ? 'er' : ''} er endret siden` : ''].filter(Boolean).join(', ');
    add('match', r, [r.name, r.match_date].filter(Boolean).join(' · '), n, n && sameData(pick(r, MAT), pick(n, MAT)) && !lost && !diff && !arch(r, n), note);
    rows[rows.length - 1].results = eb.length;
  }
  const inBackup = new Set(bk.matches.map((r) => r.id));
  for (const r of bk.stages) {
    const n = S.get(r.id);
    add('stage', r, r.title, n, n && sameData(pick(r, STG), pick(n, STG)) && !arch(r, n));
    const row = rows[rows.length - 1];
    // En stevnestage uten stevnet ville blitt synlig for alle: stevnet må med.
    if (!n && r.match_id && !M.has(r.match_id)) { if (inBackup.has(r.match_id)) row.needs = 'match:' + r.match_id; else row.blocked = 'Stevnet den hører til, finnes verken her eller i kopien.'; }
  }
  return rows;
}

/** Inviterte i kopien som verken er invitert eller har konto nå. Sperrede tas ikke med. */
export function missingMembers(bk, cur) {
  const low = (s) => String(s || '').toLowerCase(), have = new Set([...cur.allowed, ...cur.users].map((r) => low(r.email)));
  const locked = new Set(bk.users.filter((u) => u.active === false).map((u) => low(u.email)));
  return bk.allowed.filter((a) => a.email && !have.has(low(a.email)) && !locked.has(low(a.email)));
}

const PART = 1.5e6;
/** Delene som sendes til databasen, i riktig rekkefølge: banemaler, stevner med resultater, stager, historikk, medlemmer. */
export function restoreParts(bk, rows, members = []) {
  const on = new Map(rows.filter((r) => r.status !== 'same' && !r.blocked).map((r) => [r.key, r]));
  const users = bk.users.filter((u) => u.id && u.email).map((u) => ({ id: u.id, email: u.email }));
  const parts = [];
  let part = null, size = 0;
  const put = (table, row) => {
    const n = JSON.stringify(row).length;
    if (!part || (size + n > PART && size)) { part = { users }; size = 0; parts.push(part); }
    (part[table] ||= []).push(row); size += n;
  };
  const mark = (kind, r) => { const q = on.get(kind + ':' + r.id); return q && { ...r, ...(q.status === 'changed' ? { _replace: true } : {}) }; };
  for (const r of bk.facilities) { const x = mark('facility', r); if (x) put('facilities', x); }
  for (const r of bk.matches) { const x = mark('match', r); if (x) put('matches', x); }
  for (const e of bk.entries) { const q = on.get('match:' + e.match_id); if (q) put('match_entries', { ...e, ...(q.status === 'changed' ? { _replace: true } : {}) }); }
  for (const r of bk.stages) { const x = mark('stage', r); if (x) put('stages', x); }
  for (const r of bk.revisions) if (on.get('stage:' + r.stage_id)?.status === 'missing') put('stage_revisions', r);
  for (const a of members) put('allowed_emails', { email: a.email, full_name: a.full_name || '', role: a.role || 'viewer', perms: a.perms || {} });
  return parts;
}
