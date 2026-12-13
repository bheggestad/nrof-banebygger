// Roller og rettigheter. Speiler SQL-funksjonen has_perm() i supabase/schema.sql – serveren har siste ord.
export const PERMS = [
  ['create_stages', 'Lage nye stager'],
  ['edit_own', 'Endre egne stager'],
  ['delete_own', 'Slette (arkivere) egne stager'],
  ['edit_others', 'Endre andres stager'],
  ['delete_others', 'Slette (arkivere) andres stager'],
  ['edit_templates', 'Lage og endre maler'],
  ['delete_templates', 'Slette maler'],
  ['manage_facilities', 'Administrere anlegg (voller, trekasser)'],
  ['run_matches', 'Opprette stevner og føre skåring'],
  ['manage_users', 'Administrere brukere og tilganger'],
];

export const ROLES = {
  admin: { name: 'Administrator', perms: Object.fromEntries(PERMS.map(([k]) => [k, true])) },
  editor: { name: 'Redaktør', perms: { create_stages: true, edit_own: true, delete_own: true, edit_others: false, delete_others: false, edit_templates: false, delete_templates: false, manage_facilities: false, run_matches: true, manage_users: false } },
  viewer: { name: 'Leser', perms: Object.fromEntries(PERMS.map(([k]) => [k, false])) },
};

/** Effektive rettigheter: rollens standard overstyrt av brukerens egne brytere. Admin har alltid alt. */
export function effectivePerms(profile) {
  if (!profile || profile.active === false) return Object.fromEntries(PERMS.map(([k]) => [k, false]));
  const base = ROLES[profile.role]?.perms || ROLES.viewer.perms;
  if (profile.role === 'admin') return { ...base };
  const own = profile.perms || {};
  return Object.fromEntries(PERMS.map(([k]) => [k, typeof own[k] === 'boolean' ? own[k] : base[k]]));
}

export function can(profile, action, doc = null) {
  const p = effectivePerms(profile);
  const mine = doc && profile && doc.created_by === profile.id;
  const tpl = doc?.kind === 'template';
  switch (action) {
    case 'create': return tpl ? p.edit_templates : p.create_stages;
    // doc.matchMember: brukeren arrangerer stevnet stagen hører til (medarrangører kan endre hverandres stager).
    case 'edit': return tpl ? p.edit_templates : (mine ? p.edit_own : p.edit_others) || (!!doc?.matchMember && p.create_stages);
    case 'archive': return tpl ? p.delete_templates : (mine ? p.delete_own : p.delete_others) || (!!doc?.matchMember && p.create_stages);
    case 'deleteForever': return profile?.role === 'admin';
    default: return !!p[action];
  }
}
