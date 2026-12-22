// Datalag med to motorer: Supabase (delt klubbibliotek) og lokal (nettleserens lagring, for testing).
import { CONFIG } from '../config.js';
import { totals } from '../core/stage.js';
import { effectivePerms } from './perms.js';
import { canSeeStage } from '../core/matchaccess.js';
import { sameData } from '../core/restore.js';

export function summaryOf(stage, thumb = null) {
  const t = totals(stage);
  const out = {
    stageNo: stage.meta.stageNo || '', facility: stage.meta.facility || stage.facility?.name || '', range: stage.meta.range || '',
    description: (stage.meta.description || '').slice(0, 400), mode: stage.mode,
    minRifle: t.rifle, minPistol: t.pistol, minOptional: t.optional, minTotal: t.total, unresolved: t.unresolved.length,
    targets: Object.values(t.counts).reduce((a, b) => a + b, 0),
  };
  // Miniskisse til biblioteket: bare tall (tegnes av appen), aldri SVG-kode fra databasen.
  if (thumb) out.thumb = thumb;
  return out;
}

/** Stager i et stevne følger stevnets regler og er aldri private. */
const visibilityOf = (v, matchId) => (v === 'private' && !matchId ? 'private' : 'club');

class Conflict extends Error { constructor(m) { super(m); this.code = 'CONFLICT'; } }
/** Noen andre har ført et annet resultat for samme skytter og øvelse. current = det som ligger på serveren. */
class EntryConflict extends Error { constructor(current) { super('Skytteren har allerede et resultat på øvelsen.'); this.code = 'ENTRY_CONFLICT'; this.current = current; } }

// Lager på enheten, så stevner (og innloggingen) kan åpnes uten nett når de har vært åpnet med nett før.
const CACHE = 'nrof-cache-v1:', USER_CACHE = 'nrof-user-v1', KEEP_MATCHES = 6;
const cacheGet = (k) => { try { return JSON.parse(localStorage.getItem(CACHE + k) || 'null'); } catch { return null; } };
function cacheSet(k, v) {
  try { localStorage.setItem(CACHE + k, JSON.stringify(v)); }
  catch { // fullt: fjern stevnene som er lagret og prøv én gang til
    try { for (const key of Object.keys(localStorage).filter((x) => x.startsWith(CACHE + 'match:') || x.startsWith(CACHE + 'entries:'))) localStorage.removeItem(key); localStorage.setItem(CACHE + k, JSON.stringify(v)); } catch { /* gi opp */ }
  }
}
/** Husker de siste stevnene som er åpnet (de eldste fjernes). */
function rememberMatch(id) {
  const ids = [id, ...(cacheGet('recent') || []).filter((x) => x !== id)];
  for (const old of ids.slice(KEEP_MATCHES)) { localStorage.removeItem(CACHE + 'match:' + old); localStorage.removeItem(CACHE + 'entries:' + old); }
  cacheSet('recent', ids.slice(0, KEEP_MATCHES));
}
const offlineErr = (e) => !!e?.network || (typeof navigator !== 'undefined' && navigator.onLine === false);
const NET = /Failed to fetch|NetworkError|Load failed|fetch failed/i;
/** Mangler databasen kolonnen, tabellen eller funksjonen (oppdateringsfilen er ikke kjørt ennå)? */
const lacks = (error, name) => !!error && new RegExp(`\\b${name}\\b`).test(error.message || '') && (/^(42703|42P01|42883|PGRST20[245])$/.test(error.code || '') || /column|schema cache|does not exist|Could not find/i.test(error.message || ''));
const SCORING_SQL = 'Databasen må oppdateres først: kjør supabase/oppdatering-2026-12-skaaring.sql i Supabase (SQL Editor).';
/** Stevnets innstillinger (kolonnen settings) som egne felt. local: brukes når databasen mangler kolonnen. */
const withSettings = (row, local = null) => ({ ...row, sameOrder: local ? !!local.sameOrder : !!row?.settings?.sameOrder });

// ======================= Supabase =======================
class SupabaseApi {
  constructor() { this.mode = 'supabase'; this.user = null; this.names = new Map(); this.listeners = new Set(); }

  async init() {
    const { createClient } = await import('@supabase/supabase-js');
    this.sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    // supabase-js anbefaler ikke å kalle databasen direkte i denne tilbakekallingen (kan låse seg) – derfor setTimeout.
    this.sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') this.recovery = true;
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') return;
      setTimeout(async () => {
        await this.#loadProfile(session);
        for (const f of this.listeners) f(event);
      }, 0);
    });
    let session = null;
    try {
      const { data, error } = await this.sb.auth.getSession();
      session = data?.session || null;
      // Utløpt innlogging som ikke kunne fornyes fordi serveren ikke svarer (ikke det samme som utlogget).
      if (error && (error.name === 'AuthRetryableFetchError' || error.status === 0 || NET.test(error.message || ''))) this.netFailed = true;
    } catch { this.netFailed = true; }
    await this.#loadProfile(session);
    // Uten nett kan innloggingen ikke fornyes. Har denne enheten vært innlogget før, slipper du inn med det som er lagret.
    if (!this.user) this.#offlineUser();
    window.addEventListener('online', () => { if (this.offline) this.sb.auth.getSession().then(({ data }) => (data.session ? this.#loadProfile(data.session) : null)).catch(() => {}); });
  }
  #offlineUser() {
    if (navigator.onLine !== false && !this.netFailed) return;
    try {
      const cached = JSON.parse(localStorage.getItem(USER_CACHE) || 'null');
      const ref = new URL(CONFIG.supabaseUrl).hostname.split('.')[0];
      const stored = JSON.parse(localStorage.getItem(`sb-${ref}-auth-token`) || 'null');
      const sid = stored?.user?.id || stored?.currentSession?.user?.id;
      if (cached && sid && cached.id === sid) { this.user = { ...cached, can: effectivePerms(cached) }; this.offline = true; }
    } catch { /* ingen lagret innlogging */ }
  }
  onAuth(f) { this.listeners.add(f); }

  async #loadProfile(session) {
    if (!session?.user) { this.user = null; return; }
    const { data, error } = await this.sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
    if (error) console.warn(error);
    if (error && NET.test(error.message || '')) { this.user = null; this.netFailed = true; this.#offlineUser(); if (this.user) return; }
    if (data) { try { localStorage.setItem(USER_CACHE, JSON.stringify(data)); } catch { /* ignorer */ } this.offline = false; }
    this.user = data ? { ...data, email: data.email || session.user.email } : { id: session.user.id, email: session.user.email, role: 'viewer', active: false, perms: {} };
    this.user.can = effectivePerms(this.user);
  }

  // --- Innlogging ---
  async sendCode(email) {
    // Første innlogging oppretter kontoen. Hvem som slipper inn avgjøres i databasen:
    // kroken «Before User Created» avviser adresser som ikke er invitert, og
    // handle_new_user gjør ikke-inviterte kontoer inaktive (om kroken ikke er slått på).
    const { error } = await this.sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } });
    if (error) throw friendly(error);
  }
  async verifyCode(email, token) { const { error } = await this.sb.auth.verifyOtp({ email, token, type: 'email' }); if (error) throw friendly(error); }
  async passwordLogin(email, password) { const { error } = await this.sb.auth.signInWithPassword({ email, password }); if (error) throw friendly(error); }
  async setPassword(password) { const { error } = await this.sb.auth.updateUser({ password }); if (error) throw friendly(error); this.recovery = false; }
  async resetPassword(email) { const { error } = await this.sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw friendly(error); }
  async signOut() {
    await this.sb.auth.signOut(); this.user = null;
    localStorage.removeItem(USER_CACHE);
    for (const k of Object.keys(localStorage).filter((x) => x.startsWith(CACHE))) localStorage.removeItem(k);
  }
  async updateMyName(full_name) { const { error } = await this.sb.from('profiles').update({ full_name }).eq('id', this.user.id); if (error) throw friendly(error); this.user.full_name = full_name; }
  /** Lokalavdeling velges selv ved første innlogging (etterpå kan bare administrator endre den). */
  async updateMyBranch(branch) { const { error } = await this.sb.from('profiles').update({ branch }).eq('id', this.user.id); if (error) throw friendly(error); this.user.branch = branch; }
  /** Omvisningen er vist: huskes på profilen, så den ikke åpnes igjen på en annen enhet. Feil (uten nett, eller før
   *  oppdateringen med kolonnen tour_seen_at er kjørt) stopper ingenting – enheten husker det uansett. */
  async markTourSeen() {
    if (!this.user?.id || this.offline) return false;
    const at = new Date().toISOString();
    try {
      const { error } = await this.sb.from('profiles').update({ tour_seen_at: at }).eq('id', this.user.id);
      if (error) { console.warn(error); return false; }
    } catch (e) { console.warn(e); return false; }
    this.user.tour_seen_at = at;
    return true;
  }

  // --- Navn ---
  async memberNames() {
    const { data } = await this.sb.from('profiles').select('id, email, full_name');
    for (const p of data || []) this.names.set(p.id, p.full_name || p.email);
    return this.names;
  }
  name(id) { return this.names.get(id) || 'Ukjent'; }
  /** Aktive medlemmer (kallenavn og e-post) – til valg av medarrangører. */
  async members() {
    const { data, error } = await this.sb.from('profiles').select('id, email, full_name').eq('active', true).order('full_name');
    if (error) throw friendly(error);
    for (const p of data || []) this.names.set(p.id, p.full_name || p.email);
    return data || [];
  }

  // --- Stager (klubbibliotek og privat bibliotek) ---
  async listStages() {
    const { data, error } = await this.sb.from('stages').select('id, kind, title, summary, tags, created_by, updated_by, created_at, updated_at, revision, archived, facility_id, match_id, visibility').order('updated_at', { ascending: false }).limit(2000);
    if (error) throw friendly(error);
    await this.memberNames();
    return data;
  }
  async getStage(id) { const { data, error } = await this.sb.from('stages').select('*').eq('id', id).single(); if (error) throw friendly(error); return data; }
  /** Bare versjonsnummeret (liten spørring) – brukes til å se om noen andre har lagret stagen. */
  async stageHead(id) { const { data, error } = await this.sb.from('stages').select('revision, updated_by').eq('id', id).maybeSingle(); if (error) throw friendly(error); return data; }
  async saveStage({ id, baseRevision, stage, facilityId, matchId, visibility, thumb }) {
    const row = { kind: 'stage', title: stage.meta.title || 'Uten navn', summary: summaryOf(stage, thumb), tags: stage.meta.tags, data: stage, facility_id: facilityId || null, match_id: matchId || null };
    if (!id) {
      const { data, error } = await this.sb.from('stages').insert({ ...row, visibility: visibilityOf(visibility, matchId), created_by: this.user.id, updated_by: this.user.id }).select().single();
      if (error) throw friendly(error);
      return data;
    }
    if (visibility) row.visibility = visibilityOf(visibility, matchId); // bare eieren kan endre den (håndheves i databasen)
    const { data, error } = await this.sb.from('stages').update({ ...row, updated_by: this.user.id }).eq('id', id).eq('revision', baseRevision).select();
    if (error) throw friendly(error);
    if (!data.length) throw new Conflict('Stagen er endret av noen andre siden du åpnet den. Dine endringer er beholdt – lagre som ny stage, eller åpne siste versjon.');
    return data[0];
  }
  async archiveStage(id, archived) { const { error } = await this.sb.from('stages').update({ archived }).eq('id', id); if (error) throw friendly(error); }
  /** Klubbibliotek ('club') eller privat bibliotek ('private'). Bare eieren kan endre det. */
  async setVisibility(id, visibility) { const { error } = await this.sb.from('stages').update({ visibility }).eq('id', id); if (error) throw friendly(error); }
  /** Bare administrator: gi stagen en ny eier (f.eks. stager flyttet over fra den gamle banebyggeren). */
  async setStageOwner(id, owner) {
    const { error } = await this.sb.rpc('set_stage_owner', { p_stage: id, p_owner: owner });
    if (error?.code === 'PGRST202' || /set_stage_owner/.test(error?.message || '')) throw new Error('Databasen må oppdateres først: kjør supabase/oppdatering-2026-12-eier.sql i Supabase (SQL Editor).');
    if (error) throw friendly(error);
  }
  async deleteStage(id) { const { error } = await this.sb.from('stages').delete().eq('id', id); if (error) throw friendly(error); }
  async revisions(id) { const { data, error } = await this.sb.from('stage_revisions').select('revision, saved_at, saved_by').eq('stage_id', id).order('revision', { ascending: false }); if (error) throw friendly(error); return data; }
  async getRevision(id, revision) { const { data, error } = await this.sb.from('stage_revisions').select('data').eq('stage_id', id).eq('revision', revision).single(); if (error) throw friendly(error); return data.data; }

  // --- Banemaler (knyttet til skyteanlegg og bane) ---
  async listFacilities() { const { data, error } = await this.sb.from('facilities').select('id, name, description, site_name, range_name, revision, archived, created_by, created_at, updated_at, updated_by').order('name'); if (error) throw friendly(error); return data; }
  async getFacility(id) { const { data, error } = await this.sb.from('facilities').select('*').eq('id', id).single(); if (error) throw friendly(error); return data; }
  async saveFacility({ id, baseRevision, name, description, site_name, range_name, data: payload }) {
    const row = { name, description: description || '', site_name: site_name || '', range_name: range_name || '', updated_by: this.user.id };
    if (payload) row.data = payload;
    if (!id) { const { data, error } = await this.sb.from('facilities').insert({ ...row, created_by: this.user.id }).select().single(); if (error) throw friendly(error); return data; }
    const { data, error } = await this.sb.from('facilities').update(row).eq('id', id).eq('revision', baseRevision).select();
    if (error) throw friendly(error);
    if (!data.length) throw new Conflict('Banemalen er endret av noen andre. Last inn på nytt.');
    return data[0];
  }
  async archiveFacility(id, archived) { const { error } = await this.sb.from('facilities').update({ archived }).eq('id', id); if (error) throw friendly(error); }
  async deleteFacility(id) {
    const { data, error } = await this.sb.from('facilities').delete().eq('id', id).select('id');
    if (error) throw friendly(error);
    if (!data.length) throw new Error('Banemalen ble ikke slettet. Bare administrator kan slette banemaler for godt.');
  }

  // --- Brukere (admin) ---
  async profiles() { const { data, error } = await this.sb.from('profiles').select('*').order('email'); if (error) throw friendly(error); return data; }
  async updateProfile(id, patch) { const { error } = await this.sb.from('profiles').update(patch).eq('id', id); if (error) throw friendly(error); }
  async allowed() { const { data, error } = await this.sb.from('allowed_emails').select('*').order('email'); if (error) throw friendly(error); return data; }
  async upsertAllowed(row) { const { error } = await this.sb.from('allowed_emails').upsert({ ...row, email: row.email.trim().toLowerCase(), invited_by: this.user.id }); if (error) throw friendly(error); }
  async removeAllowed(email) { const { error } = await this.sb.from('allowed_emails').delete().eq('email', email); if (error) throw friendly(error); }
  /** Sender innloggingskode/lenke til en invitert adresse (oppretter kontoen ved første gang). */
  async invite(email) { const { error } = await this.sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } }); if (error) throw friendly(error); }

  // --- Stevner og skåring ---
  async listMatches() {
    // Skårerne (scorers) kom med supabase/oppdatering-2026-12-skaaring.sql. Er den ikke kjørt, hentes lista uten.
    const get = () => this.sb.from('matches').select('id, name, match_date, archived, updated_at, created_by, organizers' + (this.noScorers ? '' : ', scorers')).order('match_date', { ascending: false });
    let { data, error } = await get();
    if (!this.noScorers && lacks(error, 'scorers')) { this.noScorers = true; ({ data, error } = await get()); }
    if (error) { const e = friendly(error), c = offlineErr(e) && cacheGet('matches'); if (c) return c; throw e; }
    cacheSet('matches', data);
    return data;
  }
  async getMatch(id) {
    const { data, error } = await this.sb.from('matches').select('*').eq('id', id).single();
    if (error) { const e = friendly(error), c = offlineErr(e) && cacheGet('match:' + id); if (c) return { ...withSettings(c), fromCache: true }; throw e; }
    cacheSet('match:' + id, data); rememberMatch(id);
    return withSettings(data);
  }
  /** Lagrer stevnet. baseUpdatedAt: lagres bare hvis ingen andre har lagret siden (ellers Conflict – se core/matchmerge.js). */
  async saveMatch(m, baseUpdatedAt = null) {
    const row = { name: m.name, match_date: m.match_date || null, stages: m.stages, competitors: m.competitors, archived: !!m.archived };
    // Innstillinger (samme rekkefølge på alle øvelser). Kolonnen kommer med supabase/oppdatering-2026-12-stevne-innstillinger.sql.
    if (!this.noSettings) row.settings = { sameOrder: !!m.sameOrder };
    if (!this.noScorers && Array.isArray(m.scorers)) { row.scorers = m.scorers; row.results_code = m.results_code || null; }
    // Hvem som er medarrangører, endres bare av den som opprettet stevnet (håndheves også i databasen).
    if (!m.id || m.created_by === this.user.id) row.organizers = (m.organizers || []).filter((x) => x && x !== this.user.id);
    const run = async () => {
      if (!m.id) return this.sb.from('matches').insert({ ...row, created_by: this.user.id }).select();
      let q = this.sb.from('matches').update(row).eq('id', m.id);
      if (baseUpdatedAt) q = q.eq('updated_at', baseUpdatedAt);
      return q.select();
    };
    let { data, error } = await run();
    if (row.scorers && (lacks(error, 'scorers') || lacks(error, 'results_code'))) { this.noScorers = true; delete row.scorers; delete row.results_code; ({ data, error } = await run()); }
    if (row.settings && lacks(error, 'settings')) {
      // Databasen har ikke kolonnen ennå: lagre resten (innstillingen lagres bare på denne enheten til da).
      this.noSettings = true; delete row.settings; ({ data, error } = await run());
    }
    if (error) throw friendly(error);
    if (!data.length) throw new Conflict('Stevnet er endret av noen andre.');
    cacheSet('match:' + data[0].id, data[0]);
    return withSettings(data[0], this.noSettings ? m : null);
  }
  /** Slett (arkiver) eller gjenopprett et stevne. */
  async archiveMatch(id, archived) {
    const { data, error } = await this.sb.from('matches').update({ archived }).eq('id', id).select('id');
    if (error) throw friendly(error);
    if (!data.length) throw new Error('Bare arrangørene kan ' + (archived ? 'slette' : 'gjenopprette') + ' stevnet.');
  }
  /** Skårere kan ikke lagre selve stevnet, bare sette klassen til en skytter. */
  async setClass(matchId, competitorId, cls) {
    const { error } = await this.sb.rpc('set_competitor_class', { p_match: matchId, p_competitor: competitorId, p_class: cls || '' });
    if (error) throw friendly(error);
  }
  /** Resultatlista bak QR-koden (også uten innlogging). Gir null når den ikke finnes, og bare { version } når ikke noe er nytt. */
  async resultsByCode(code, version = null) {
    const { data, error } = await this.sb.rpc('match_results', { p_code: code, p_version: version });
    if (error) throw friendly(error);
    return data || null;
  }

  // --- Tilbakemeldinger og feil ---
  async sendFeedback({ kind, message, context }) { const { error } = await this.sb.from('feedback').insert({ kind, message, context: context || {} }); if (error) throw lacks(error, 'feedback') ? Object.assign(new Error(SCORING_SQL), { notReady: true }) : friendly(error); }
  async listFeedback() { const { data, error } = await this.sb.from('feedback').select('*').order('created_at', { ascending: false }).limit(300); if (error) throw lacks(error, 'feedback') ? new Error(SCORING_SQL) : friendly(error); await this.memberNames(); return data; }
  async setFeedbackDone(id, done) { const { error } = await this.sb.from('feedback').update({ done }).eq('id', id); if (error) throw friendly(error); }
  async deleteFeedback(id) { const { error } = await this.sb.from('feedback').delete().eq('id', id); if (error) throw friendly(error); }
  /** Antall som ikke er behandlet (bare administrator ser noen). */
  async openFeedback() { const { count, error } = await this.sb.from('feedback').select('id', { count: 'exact', head: true }).eq('done', false); return error ? 0 : count || 0; }

  // --- Når sikkerhetskopien sist ble lastet ned (av en administrator) ---
  /** Tidspunkt, null (aldri) eller undefined (vet ikke: uten nett, eller databasen er ikke oppdatert). */
  async lastBackup() {
    const { data, error } = await this.sb.from('profiles').select('backup_at').not('backup_at', 'is', null).order('backup_at', { ascending: false }).limit(1);
    return error ? undefined : data[0]?.backup_at || null;
  }
  async markBackup() { const { error } = await this.sb.from('profiles').update({ backup_at: new Date().toISOString() }).eq('id', this.user.id); if (error) console.warn(error); }

  async entries(matchId) {
    const { data, error } = await this.sb.from('match_entries').select('*').eq('match_id', matchId);
    if (error) { const e = friendly(error), c = offlineErr(e) && cacheGet('entries:' + matchId); if (c) return c; throw e; }
    cacheSet('entries:' + matchId, data);
    return data;
  }
  /**
   * Lagrer et resultat. base = det vi tror ligger på serveren: null (ingenting) eller updated_at for det vi endrer.
   * Har noen andre ført noe annet i mellomtiden, kastes EntryConflict. Uten base overskrives det som måtte ligge der.
   */
  async saveEntry(e, base) {
    if (base !== undefined) {
      const key = (q) => q.eq('match_id', e.match_id).eq('competitor_id', e.competitor_id).eq('stage_id', e.stage_id);
      const tbl = () => this.sb.from('match_entries');
      if (base) {
        const { data, error } = await key(tbl().update({ data: e.data })).eq('updated_at', base).select();
        if (error) throw friendly(error);
        if (data.length) return data[0];
      }
      const { data, error } = await tbl().insert({ match_id: e.match_id, competitor_id: e.competitor_id, stage_id: e.stage_id, data: e.data }).select().single();
      if (!error) return data;
      if (error.code !== '23505') throw friendly(error); // 23505: det finnes alt et resultat
      const cur = await key(tbl().select('*')).maybeSingle();
      if (cur.error) throw friendly(cur.error);
      if (!cur.data) throw new Error('Resultatet ble ikke lagret. Prøv igjen.');
      if (sameData(cur.data.data, e.data)) return cur.data; // samme resultat, f.eks. når svaret forrige gang ble borte
      throw new EntryConflict(cur.data);
    }
    const { data, error } = await this.sb.from('match_entries').upsert({ match_id: e.match_id, competitor_id: e.competitor_id, stage_id: e.stage_id, data: e.data, entered_by: this.user.id }, { onConflict: 'match_id,competitor_id,stage_id' }).select().single();
    if (error) throw friendly(error); return data;
  }
  async deleteEntry(id) { const { error } = await this.sb.from('match_entries').delete().eq('id', id); if (error) throw friendly(error); }

  /** QR-koden på briefen: stage i et stevne, fra og med stevnedagen – også uten innlogging. Gir { title, data } eller null. */
  async stageByQr(id) {
    const { data, error } = await this.sb.rpc('stage_by_qr', { p_id: id });
    if (error) throw friendly(error);
    return data || null;
  }

  /** Legger inn deler av en sikkerhetskopi (core/restore.js). Krever supabase/oppdatering-2026-12-gjenoppretting.sql. */
  async restore(part) {
    const { data, error } = await this.sb.rpc('restore_backup', { p: part });
    if (error && /Could not find the function|schema cache/i.test(error.message || '')) throw new Error('Databasen mangler oppdateringen for gjenoppretting. Kjør supabase/oppdatering-2026-12-gjenoppretting.sql i Supabase (SQL Editor) én gang.');
    if (error) throw friendly(error);
    return data;
  }

  // --- Sikkerhetskopi (administrator): alle tabellene administrator kan se, hentet 1000 rader om gangen ---
  async backup() {
    const KEYS = { allowed_emails: ['email'], stage_revisions: ['stage_id', 'revision'] };
    const all = async (t) => {
      const out = [];
      for (let i = 0; ; i += 1000) {
        let q = this.sb.from(t).select('*');
        for (const k of KEYS[t] || ['id']) q = q.order(k); // fast rekkefølge, så sidene ikke overlapper
        const { data, error } = await q.range(i, i + 999);
        if (error) throw friendly(error);
        out.push(...data);
        if (data.length < 1000) return out;
      }
    };
    const names = ['stages', 'stage_revisions', 'facilities', 'matches', 'match_entries', 'profiles', 'allowed_emails'];
    const rows = await Promise.all(names.map((t) => all(t).catch((e) => (t === 'allowed_emails' ? [] : Promise.reject(e)))));
    return { app: CONFIG.appName || 'Ulveklubbens banebygger', format: 'nrof-backup-1', created_at: new Date().toISOString(), tables: Object.fromEntries(names.map((t, i) => [t, rows[i]])) };
  }
}

// ======================= Lokal =======================
const KEY = 'nrof-banebygger-db-v1';
class LocalApi {
  constructor() {
    this.mode = 'local';
    this.user = { id: 'local-admin', email: 'lokal@bruker', full_name: 'Lokal bruker', role: 'admin', active: true, perms: {}, branch: 'Bergen' };
    this.user.can = effectivePerms(this.user);
    this.listeners = new Set();
  }
  async init() {}
  onAuth(f) { this.listeners.add(f); }
  #db() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
  #save(db) { localStorage.setItem(KEY, JSON.stringify(db)); }
  #table(db, t) { return (db[t] ||= []); }
  #id() { return crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2); }
  async memberNames() { return new Map([[this.user.id, this.user.full_name]]); }
  async members() { return [{ id: this.user.id, email: this.user.email, full_name: this.user.full_name }]; }
  name(id) { return id === this.user.id ? this.user.full_name : 'Ukjent'; }
  async signOut() {}
  async updateMyName(n) { this.user.full_name = n; }
  async updateMyBranch(b) { this.user.branch = b; }
  async markTourSeen() { this.user.tour_seen_at = new Date().toISOString(); return true; }

  async listStages() {
    const db = this.#db(), matches = new Map(this.#table(db, 'matches').map((m) => [m.id, m]));
    return this.#table(db, 'stages').filter((r) => canSeeStage(r, matches, this.user.id) && (r.visibility !== 'private' || r.created_by === this.user.id)).map(({ data, ...r }) => r).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }
  async getStage(id) { const r = this.#table(this.#db(), 'stages').find((s) => s.id === id); if (!r) throw new Error('Finner ikke stagen.'); return r; }
  async stageHead(id) { const r = this.#table(this.#db(), 'stages').find((s) => s.id === id); return r ? { revision: r.revision, updated_by: r.updated_by } : null; }
  async saveStage({ id, baseRevision, stage, facilityId, matchId, visibility, thumb }) {
    const db = this.#db(), rows = this.#table(db, 'stages'), now = new Date().toISOString();
    const row = { kind: 'stage', title: stage.meta.title || 'Uten navn', summary: summaryOf(stage, thumb), tags: stage.meta.tags, data: stage, facility_id: facilityId || null, match_id: matchId || null, updated_by: this.user.id, updated_at: now };
    let out;
    if (!id) { out = { id: this.#id(), ...row, visibility: visibilityOf(visibility, matchId), created_by: this.user.id, created_at: now, revision: 1, archived: false }; rows.push(out); }
    else {
      const cur = rows.find((r) => r.id === id);
      if (!cur || cur.revision !== baseRevision) throw new Conflict('Stagen er endret siden du åpnet den.');
      this.#table(db, 'revisions').push({ stage_id: id, revision: cur.revision, data: cur.data, saved_at: cur.updated_at, saved_by: cur.updated_by });
      Object.assign(cur, row, visibility ? { visibility: visibilityOf(visibility, matchId) } : {}, { revision: cur.revision + 1 });
      out = cur;
    }
    this.#save(db);
    return out;
  }
  async archiveStage(id, archived) { const db = this.#db(); const r = this.#table(db, 'stages').find((s) => s.id === id); if (r) r.archived = archived; this.#save(db); }
  async setVisibility(id, visibility) { const db = this.#db(); const r = this.#table(db, 'stages').find((s) => s.id === id); if (r) { if (r.match_id && visibility === 'private') throw new Error('Stager i et stevne kan ikke være private.'); r.visibility = visibility; } this.#save(db); }
  async deleteStage(id) { const db = this.#db(); db.stages = this.#table(db, 'stages').filter((s) => s.id !== id); this.#save(db); }
  async setStageOwner(id, owner) {
    if (this.user.role !== 'admin') throw new Error('Bare administrator kan bytte eier.');
    const db = this.#db(), r = this.#table(db, 'stages').find((s) => s.id === id);
    if (!r) throw new Error('Finner ikke stagen.');
    if (r.visibility === 'private') throw new Error('Private stager kan ikke få ny eier.');
    r.created_by = owner; this.#save(db);
  }
  async revisions(id) { return this.#table(this.#db(), 'revisions').filter((r) => r.stage_id === id).map(({ data, ...r }) => r).sort((a, b) => b.revision - a.revision); }
  async getRevision(id, rev) { return this.#table(this.#db(), 'revisions').find((r) => r.stage_id === id && r.revision === rev)?.data; }

  async listFacilities() { return this.#table(this.#db(), 'facilities').map(({ data, ...r }) => r).sort((a, b) => a.name.localeCompare(b.name, 'nb')); }
  async getFacility(id) { return this.#table(this.#db(), 'facilities').find((f) => f.id === id); }
  async saveFacility({ id, baseRevision, name, description, site_name, range_name, data }) {
    const db = this.#db(), rows = this.#table(db, 'facilities'), now = new Date().toISOString();
    const info = { name, description: description || '', site_name: site_name || '', range_name: range_name || '' };
    let out;
    if (!id) { out = { id: this.#id(), ...info, data, revision: 1, archived: false, created_by: this.user.id, created_at: now, updated_by: this.user.id, updated_at: now }; rows.push(out); }
    else { out = rows.find((r) => r.id === id); if (!out || out.revision !== baseRevision) throw new Conflict('Banemalen er endret.'); Object.assign(out, info, data ? { data } : {}, { revision: out.revision + 1, updated_at: now }); }
    this.#save(db);
    return out;
  }
  async archiveFacility(id, archived) { const db = this.#db(); const r = this.#table(db, 'facilities').find((s) => s.id === id); if (r) r.archived = archived; this.#save(db); }
  async deleteFacility(id) { const db = this.#db(); db.facilities = this.#table(db, 'facilities').filter((f) => f.id !== id); for (const st of this.#table(db, 'stages')) if (st.facility_id === id) st.facility_id = null; this.#save(db); }

  async profiles() { return [this.user]; }
  async updateProfile() { throw new Error('Brukeradministrasjon krever Supabase (se README).'); }
  async allowed() { return []; }
  async upsertAllowed() { throw new Error('Brukeradministrasjon krever Supabase (se README).'); }
  async removeAllowed() {}
  async invite() { throw new Error('Invitasjoner krever Supabase (se README).'); }

  async listMatches() { return this.#table(this.#db(), 'matches').map(({ stages, competitors, ...r }) => r); }
  async getMatch(id) { const m = this.#table(this.#db(), 'matches').find((x) => x.id === id); return m && { scorers: [], results_code: null, ...m }; }
  async archiveMatch(id, archived) { const db = this.#db(), m = this.#table(db, 'matches').find((x) => x.id === id); if (m) { m.archived = archived; m.updated_at = new Date().toISOString(); } this.#save(db); }
  async setClass(matchId, competitorId, cls) {
    const db = this.#db(), m = this.#table(db, 'matches').find((x) => x.id === matchId), c = m?.competitors?.find((x) => x.id === competitorId);
    if (!c) throw new Error('Finner ikke skytteren.');
    c.cls = cls; m.updated_at = new Date(Math.max(Date.now(), Date.parse(m.updated_at) + 1)).toISOString(); this.#save(db);
  }
  /** Samme regler som match_results i databasen. */
  async resultsByCode(code, version = null) {
    const db = this.#db(), day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });
    const m = code && this.#table(db, 'matches').find((x) => x.results_code === code && !x.archived && x.match_date && x.match_date <= day(0) && x.match_date >= day(-30));
    if (!m) return null;
    const ents = this.#table(db, 'entries').filter((e) => e.match_id === m.id), v = [m.updated_at, ents.length, ents.map((e) => e.updated_at).sort().pop()].join('|');
    if (v === version) return { version: v };
    return { version: v, name: m.name, match_date: m.match_date, stages: m.stages.map(({ id, title, minShots, targets }) => ({ id, title, minShots, targets: targets || [] })),
      competitors: m.competitors.filter((c) => String(c.name || '').trim()).map(({ id, name, cls }) => ({ id, name, cls })),
      entries: ents.map(({ competitor_id, stage_id, data: { note, warnings, ...data } }) => ({ competitor_id, stage_id, data })) };
  }
  async sendFeedback({ kind, message, context }) { const db = this.#db(); this.#table(db, 'feedback').push({ id: this.#id(), kind, message, context: context || {}, done: false, created_by: this.user.id, created_at: new Date().toISOString() }); this.#save(db); }
  async listFeedback() { return this.#table(this.#db(), 'feedback').slice().sort((a, b) => b.created_at.localeCompare(a.created_at)); }
  async setFeedbackDone(id, done) { const db = this.#db(), r = this.#table(db, 'feedback').find((x) => x.id === id); if (r) r.done = done; this.#save(db); }
  async deleteFeedback(id) { const db = this.#db(); db.feedback = this.#table(db, 'feedback').filter((x) => x.id !== id); this.#save(db); }
  async openFeedback() { return this.#table(this.#db(), 'feedback').filter((x) => !x.done).length; }
  async lastBackup() { return this.#db().backup_at; } // aldri tatt: undefined, så lokal modus maser ikke
  async markBackup() { const db = this.#db(); db.backup_at = new Date().toISOString(); this.#save(db); }
  async saveMatch(m, baseUpdatedAt = null) {
    const db = this.#db(), rows = this.#table(db, 'matches');
    let out = m.id && rows.find((r) => r.id === m.id);
    if (out && baseUpdatedAt && out.updated_at !== baseUpdatedAt) throw new Conflict('Stevnet er endret av noen andre.');
    let now = new Date().toISOString();
    if (out && out.updated_at >= now) now = new Date(Date.parse(out.updated_at) + 1).toISOString(); // nytt tidsstempel for hver lagring
    const organizers = (m.organizers || []).filter((x) => x && x !== this.user.id);
    if (!out) { out = { ...m, organizers, id: this.#id(), created_by: this.user.id, updated_at: now }; rows.push(out); }
    else Object.assign(out, m, { created_by: out.created_by, organizers: out.created_by === this.user.id ? organizers : out.organizers || [], updated_at: now });
    this.#save(db);
    return out;
  }
  async entries(matchId) { return this.#table(this.#db(), 'entries').filter((e) => e.match_id === matchId); }
  async saveEntry(e, base) {
    const db = this.#db(), rows = this.#table(db, 'entries');
    let out = rows.find((r) => r.match_id === e.match_id && r.competitor_id === e.competitor_id && r.stage_id === e.stage_id);
    if (out && base !== undefined && out.updated_at !== base) { if (sameData(out.data, e.data)) return out; throw new EntryConflict(out); }
    let now = new Date().toISOString();
    if (out && out.updated_at >= now) now = new Date(Date.parse(out.updated_at) + 1).toISOString(); // nytt tidsstempel for hver lagring
    if (!out) { out = { id: this.#id(), match_id: e.match_id, competitor_id: e.competitor_id, stage_id: e.stage_id }; rows.push(out); }
    Object.assign(out, { data: e.data, entered_by: this.user.id, updated_at: now });
    this.#save(db);
    return out;
  }
  async deleteEntry(id) { const db = this.#db(); db.entries = this.#table(db, 'entries').filter((e) => e.id !== id); this.#save(db); }
  async stageByQr(id) {
    const db = this.#db(), r = this.#table(db, 'stages').find((s) => s.id === id && !s.archived);
    const m = r?.match_id && this.#table(db, 'matches').find((x) => x.id === r.match_id);
    const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });
    return m?.match_date && m.match_date <= today ? { title: r.title, data: { ...r.data, meta: { ...r.data.meta, rso: undefined, rsoAss: undefined } } } : null;
  }
  async backup() { return { app: CONFIG.appName || 'Ulveklubbens banebygger', format: 'nrof-backup-1', created_at: new Date().toISOString(), tables: this.#db() }; }
  /** Samme regler som restore_backup i databasen (schema.sql). */
  async restore(p) {
    const db = this.#db(), sum = { added: 0, replaced: 0, results: 0, members: 0, skipped: 0 }, me = this.user.id;
    for (const t of ['facilities', 'matches', 'stages']) for (const { _replace, ...r } of p[t] || []) {
      const rows = this.#table(db, t), i = rows.findIndex((x) => x.id === r.id);
      if (i < 0) {
        if (t === 'stages' && r.match_id && !this.#table(db, 'matches').some((m) => m.id === r.match_id)) throw new Error(`Stagen «${r.title}» hører til et stevne som ikke finnes. Gjenopprett stevnet samtidig.`);
        rows.push({ ...r, created_by: me }); sum.added++;
      } else if (_replace) {
        const o = rows[i], now = new Date().toISOString();
        if (t === 'stages') this.#table(db, 'revisions').push({ stage_id: o.id, revision: o.revision, data: o.data, title: o.title, saved_at: o.updated_at, saved_by: o.updated_by });
        rows[i] = { ...o, ...r, created_by: o.created_by, organizers: o.organizers, visibility: o.visibility, match_id: o.match_id, updated_at: now, ...(t === 'matches' ? {} : { revision: (o.revision || 1) + 1 }) };
        sum.replaced++;
      } else sum.skipped++;
    }
    for (const { _replace, ...e } of p.match_entries || []) {
      const rows = this.#table(db, 'entries'), o = rows.find((x) => x.match_id === e.match_id && x.competitor_id === e.competitor_id && x.stage_id === e.stage_id);
      if (!o) { rows.push(e); sum.results++; } else if (_replace && !sameData(o.data, e.data)) { o.data = e.data; o.updated_at = new Date().toISOString(); sum.results++; }
    }
    for (const r of p.stage_revisions || []) { const rows = this.#table(db, 'revisions'); if (!rows.some((x) => x.stage_id === r.stage_id && x.revision === r.revision)) rows.push(r); }
    this.#save(db);
    return sum;
  }
}

function friendly(err) {
  const m = String(err?.message || err);
  let text = m;
  if (/row-level security|permission denied|violates row-level/i.test(m)) text = 'Du har ikke tilgang til denne handlingen.';
  else if (/Signups not allowed|not allowed for otp|User not found|ikke invitert/i.test(m)) text = 'E-postadressen er ikke invitert. Be en administrator om å invitere deg.';
  else if (/Token has expired|invalid/i.test(m) && /otp|token/i.test(m)) text = 'Koden er ugyldig eller utløpt. Be om en ny kode.';
  else if (/Invalid login credentials/i.test(m)) text = 'Feil e-post eller passord.';
  else if (/rate limit|too many/i.test(m)) text = 'For mange forsøk. Vent litt og prøv igjen.';
  else if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m)) text = 'Får ikke kontakt med serveren. Sjekk nettforbindelsen. Arbeidet ditt er beholdt.';
  // Ny kolonne/funksjon i appen som databasen ikke har ennå (oppdateringsfilen er ikke kjørt).
  else if (/schema cache|column .* does not exist|Could not find the function/i.test(m)) text = 'Databasen er ikke oppdatert til denne versjonen av appen. Administrator må kjøre den nyeste filen supabase/oppdatering-… i Supabase (SQL Editor). (' + m + ')';
  const e = new Error(text);
  e.raw = m;
  e.network = /Failed to fetch|NetworkError|Load failed|fetch failed/i.test(m);
  return e;
}

// Tester og lokal utprøving: ?local=1 (eller testsidene) tvinger lokal modus – bare på egen maskin.
const onLocalhost = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
const forceLocal = onLocalhost && (/[?&](local|test)=1\b/.test(location.search) || location.pathname.includes('/tests/'));
export const api = CONFIG.supabaseUrl && CONFIG.supabaseAnonKey && !forceLocal ? new SupabaseApi() : new LocalApi();
export { SupabaseApi, LocalApi, friendly };
