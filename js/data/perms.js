// Roller og rettigheter. Speiler SQL-funksjonen has_perm() i supabase/schema.sql – serveren har siste ord.
// Det finnes bare én type mal: banemal (voller, trekasser og andre faste ting på en bane).
export const PERMS = [
  ['create_stages', 'Lage nye stager'],
  ['edit_own', 'Endre egne stager'],
  ['delete_own', 'Slette egne stager (kan gjenopprettes)'],
  ['edit_others', 'Endre andres stager i klubbiblioteket'],
  ['delete_others', 'Slette andres stager i klubbiblioteket (kan gjenopprettes)'],
  ['manage_facilities', 'Lage og endre banemaler'],
  ['run_matches', 'Opprette stevner og føre skåring'],
  ['invite_members', 'Invitere nye medlemmer (som leser eller redaktør)'],
  ['manage_users', 'Administrere medlemmer: roller, tilganger, lokalavdeling og sperring'],
];

const none = Object.fromEntries(PERMS.map(([k]) => [k, false]));
const editor = { ...none, create_stages: true, edit_own: true, delete_own: true, run_matches: true };

// Rekkefølgen er fra mest til minst tilgang. Superbruker ligger mellom redaktør og administrator.
// Superbruker heter «banemester» i databasen (det gamle navnet), derfor nøkkelen under.
export const ROLES = {
  admin: { name: 'Administrator', perms: Object.fromEntries(PERMS.map(([k]) => [k, true])) },
  banemester: { name: 'Superbruker', perms: { ...editor, manage_facilities: true, invite_members: true } },
  editor: { name: 'Redaktør', perms: editor },
  viewer: { name: 'Leser', perms: none },
};

/** Roller en superbruker (uten brukeradministrasjon) kan invitere til. */
export const INVITE_ROLES = ['editor', 'viewer'];

/** Ser alle medlemmer (alle lokalavdelinger)? Redaktører og lesere ser bare sin egen avdeling. */
export function seesAllMembers(profile) {
  return !!profile?.active && (profile.role === 'admin' || profile.role === 'banemester');
}

/** Effektive rettigheter: rollens standard overstyrt av brukerens egne brytere. Admin har alltid alt. */
export function effectivePerms(profile) {
  if (!profile || profile.active === false) return { ...none };
  const base = ROLES[profile.role]?.perms || ROLES.viewer.perms;
  if (profile.role === 'admin') return { ...base };
  const own = profile.perms || {};
  return Object.fromEntries(PERMS.map(([k]) => [k, typeof own[k] === 'boolean' ? own[k] : base[k]]));
}

export function can(profile, action, doc = null) {
  const p = effectivePerms(profile);
  const mine = doc && profile && doc.created_by === profile.id;
  switch (action) {
    case 'create': return p.create_stages;
    // doc.matchMember: brukeren arrangerer stevnet stagen hører til (medarrangører kan endre hverandres stager).
    // Private stager ser og endrer bare eieren.
    case 'edit': return doc?.visibility === 'private' ? !!mine && p.edit_own : (mine ? p.edit_own : p.edit_others) || (!!doc?.matchMember && p.create_stages);
    case 'archive': return doc?.visibility === 'private' ? !!mine && p.delete_own : (mine ? p.delete_own : p.delete_others) || (!!doc?.matchMember && p.create_stages);
    // Klubbens stager slettes for godt bare av administrator; private stager av eieren.
    case 'deleteForever': return doc?.visibility === 'private' ? !!mine : profile?.role === 'admin';
    default: return !!p[action];
  }
}
