// Regelkontroll mot Skytereglement for NROF (gjeldende fra 1.1.2026), del II nivå 3.
// Hver regel gir funn med nivå: 'error' (brudd), 'warn' (bør rettes/kontrolleres) eller 'info'.
import { CATALOG, isScored, isNoShoot, isPaper, dims } from './catalog.js';
import { totals, pose, BRIEF_FIELDS, segmentsOf, center } from './stage.js';
import { dist, distToPolygon, distToPolyline, toWorld, DEG } from './geometry.js';

export const LIMITS = {
  maxRifleShots: 60, // 8.12
  maxPistolShots: 50, // 8.12
  maxMags: 3, // 8.12
  steelMinPistol: 10, // 9.2
  steelMinRifle: 50, // 9.2
  minPaperHits: 2, // 5.3
  minVisibleShare: 0.5, // 9.5 (vises som påminnelse)
};

/** Nøkkel for et funn (brukes når advarsler ignoreres). Endres teksten (f.eks. en avstand), vises funnet igjen. */
export const checkKey = (r) => r.ref + '|' + r.text;

export function checkStage(stage) {
  const out = [];
  const add = (level, ref, text, ids = []) => out.push({ level, ref, text, ids });
  const items = stage.items;
  const t = totals(stage);
  const scored = items.filter((o) => isScored(o.type));

  // 8.14 / 12 – beskrivelsen skal minst inneholde seks momenter.
  for (const [k, label, , optional] of BRIEF_FIELDS) {
    if (k === 'targets' || optional) continue; // fylles automatisk / valgfritt
    if (!String(stage.brief[k] || '').trim()) add('warn', '8.14', `Briefen mangler «${label}».`);
  }
  if (!stage.meta.title.trim()) add('warn', '8.14', 'Stagen mangler navn/nummer.');
  if (!scored.length) add('warn', '8.14', 'Ingen skytbare mål er satt inn.');
  if (t.unresolved.length) add('error', '8.13', 'Velg våpen på: ' + t.unresolved.join(', ') + '.', scored.filter((o) => !o.weapon).map((o) => o.id));

  // 8.12 – maks skudd og magasiner.
  if (t.rifle + (stage.mode === 'rifle' ? t.optional : 0) > LIMITS.maxRifleShots) add('error', '8.12', `Rifle krever ${t.rifle} skudd. Maks ${LIMITS.maxRifleShots} skudd per øvelse.`);
  if (t.pistol + (stage.mode === 'pistol' ? t.optional : 0) > LIMITS.maxPistolShots) add('error', '8.12', `Pistol krever ${t.pistol} skudd. Maks ${LIMITS.maxPistolShots} skudd per øvelse.`);
  if (stage.mode === 'combined' && t.optional && (t.rifle + t.optional > LIMITS.maxRifleShots || t.pistol + t.optional > LIMITS.maxPistolShots)) add('warn', '8.12', 'Med valgfritt våpen kan en skytter komme over maksgrensen (60 rifle / 50 pistol). Kontroller fordelingen.');
  for (const [k, w] of [['magsRifle', 'rifle'], ['magsPistol', 'pistol']]) {
    const n = stage.rules?.[k];
    if (n != null && n > LIMITS.maxMags) add('error', '8.12', `Øvelsen krever ${n} magasiner til ${w}. Maks ${LIMITS.maxMags} magasiner per våpen.`);
  }
  if (stage.rules?.forcedMagChange) add('info', '8.12', 'Tvungent magasinbytte skal skje etter første skudd og før siste skudd. Beskriv det i briefen.');
  if (stage.rules?.allMagsCarried) add('info', '2.3', 'Alle magasiner skal medbringes: én prosedyrefeil per etterlatt magasin. Si det tydelig i briefen.');
  // Oppgavepunkter (M72, drone, annen oppgave) må forklares i briefen.
  for (const o of stage.items) {
    const c = CATALOG[o.type];
    if (c?.taskPoint && !String(o.note || '').trim()) add('warn', '8.14', `${o.label || c.name}: skriv hva skytteren skal gjøre (vises i briefen).`, [o.id]);
  }

  // 8.13 – kombiøvelse: rifle før pistol.
  if (stage.mode === 'combined') {
    if (!t.rifle && !t.optional) add('warn', '8.13', 'Kombiøvelse uten mål for rifle.');
    if (!t.pistol && !t.optional) add('warn', '8.13', 'Kombiøvelse uten mål for pistol.');
    add('info', '8.13', 'I kombiøvelser skal rifle brukes og skytes ferdig før pistol. Briefen kan definere hvor overgangen skal skje.');
  }

  // 5.3 – papp minimum to treff. Stål/selvanvisere må falle (1 treff).
  for (const o of scored) {
    const c = CATALOG[o.type];
    const per = (n) => n / (c.figures || 1);
    const hits = [o.weapon === 'rifle' || o.weapon === 'both' ? o.rifleHits : null, o.weapon === 'pistol' || o.weapon === 'both' ? o.pistolHits : null, o.weapon === 'optional' ? o.optionalHits : null].filter((x) => x != null);
    if (isPaper(o.type) && hits.some((h) => per(h) < LIMITS.minPaperHits)) add('warn', '5.3', `${o.label}: papp skal normalt ha minimum ${LIMITS.minPaperHits} treff per figur.`, [o.id]);
    if (c.scoring === 'self' && hits.some((h) => per(h) !== 1)) add('info', '9.2', `${o.label}: stål og selvanvisere må falle for å telle (normalt 1 treff per mål).`, [o.id]);
  }

  // Sikkerhetsvinkler: venstre/høyre begrensning bør være tegnet inn (8.14).
  if (!items.some((o) => o.type === 'left') || !items.some((o) => o.type === 'right')) add('warn', '8.14', 'Venstre- og høyrebegrensning (sikkerhetsvinkler) bør tegnes inn.');

  // AO (10.1).
  const aos = items.filter((o) => o.type === 'ao' && o.points?.length >= 3);
  const starts = items.filter((o) => o.type === 'start');
  if (!aos.length) add('warn', '10.1', 'Operasjonsområdet (AO) er ikke tegnet inn. Det skal være klart definert for hver øvelse.');
  if (!starts.length) add('info', '8.14', 'Startposisjon er ikke markert i skissen.');

  // 9.2 – minsteavstand til fallmål (stål med rikosjettfare).
  const shooterZones = aos.length ? aos.map((a) => ({ kind: 'ao', pts: a.points })) : starts.map((s) => ({ kind: 'start', pt: pose(stage, s) }));
  const shootLines = items.filter((o) => o.type === 'shootLine' || o.type === 'boundary');
  for (const o of scored.filter((o) => CATALOG[o.type].steel)) {
    const p = pose(stage, o);
    const usesRifle = ['rifle', 'both'].includes(o.weapon) || (o.weapon === 'optional');
    const usesPistol = ['pistol', 'both', 'optional'].includes(o.weapon);
    const need = usesRifle ? LIMITS.steelMinRifle : usesPistol ? LIMITS.steelMinPistol : 0;
    const what = usesRifle ? 'rifle' : 'pistol';
    if (!need) continue;
    // Stålmålet er knyttet til en skytelinje/sperrelinje: avstanden måles fra linjen (skytteren skal ikke forbi den).
    const guard = o.guardLine && shootLines.find((l) => l.id === o.guardLine);
    if (guard) {
      const dl = distToPolyline(p, guard.points, guard.closed);
      if (dl < need - 0.05) add('error', '9.2', `${o.label}: ${guard.label || CATALOG[guard.type].name} ligger bare ${dl.toFixed(1)} m fra stålmålet. For ${what} kreves minst ${need} m.`, [o.id, guard.id]);
      continue;
    }
    if (!shooterZones.length) continue;
    const dmin = Math.min(...shooterZones.map((z) => (z.kind === 'ao' ? distToPolygon(p, z.pts) : dist(p, z.pt))));
    if (dmin >= need) continue;
    // En skytelinje/sperrelinje som ligger minst «need» fra målet kan løse det – knytt den til målet for å få det kontrollert.
    const guarded = aos.length && shootLines.some((l) => distToPolyline(p, l.points, l.closed) >= need - 0.05);
    const text = `${o.label}: stålmål er ${dmin.toFixed(1)} m fra ${aos.length ? 'AO' : 'startposisjon'}. For ${what} kreves minst ${need} m. ` + (guarded ? 'Knytt målet til skytelinjen (egenskaper → «Sikkerhetsavstand») så kontrolleres avstanden fra linjen.' : 'Marker grensen med skytelinje/sperrelinje og knytt den til målet, eller flytt målet.');
    add(guarded ? 'warn' : 'error', '9.2', text, [o.id]);
  }
  if (scored.some((o) => CATALOG[o.type].steel && ['rifle', 'both', 'optional'].includes(o.weapon))) {
    const r = items.filter((o) => CATALOG[o.type]?.steel && ['rifle', 'both', 'optional'].includes(o.weapon));
    if (r.length) add('info', '9.2', 'Stålmål med rifle: minst 50 m. På militære våpen og ammunisjon gjelder UD 2-1 og lokal baneinstruks.');
  }

  // 9.5 – NS skal aldri stå bak målskiven.
  for (const ns of items.filter((o) => isNoShoot(o.type) && !o.parent)) {
    const p = pose(stage, ns);
    for (const tg of scored.filter((o) => isPaper(o.type))) {
      const q = pose(stage, tg);
      // «Bak» = lenger fra skytteren enn målet, innenfor målets bredde, i målets retning.
      const f = toWorld({ ...q, mirror: false }, { x: 0, y: 1 });
      const fx = f.x - q.x, fy = f.y - q.y;
      const rel = { x: p.x - q.x, y: p.y - q.y };
      const along = rel.x * fx + rel.y * fy;
      const across = Math.abs(rel.x * fy - rel.y * fx);
      if (along < -0.02 && along > -1.0 && across < dims(tg).w * 0.75) add('error', '9.5', `${ns.label} står bak ${tg.label}. No Shoot-skiver skal aldri monteres bak målskiven.`, [ns.id, tg.id]);
    }
  }
  if (items.some((o) => o.parent)) add('info', '9.5', 'Mål delvis dekket av NS: minimum 50 % av innersonen bør være synlig for skytteren.');

  // 8.10 – alle mål skal vende mot skytteren.
  const ref = starts.length ? pose(stage, starts[0]) : aos.length ? center(stage, aos[0]) : null;
  if (ref) {
    for (const o of [...scored, ...items.filter((x) => isNoShoot(x.type) && !x.parent)]) {
      const p = pose(stage, o);
      const facing = { x: -Math.sin((p.rot || 0) * DEG), y: Math.cos((p.rot || 0) * DEG) };
      const to = { x: ref.x - p.x, y: ref.y - p.y };
      const l = Math.hypot(to.x, to.y) || 1;
      const cos = (facing.x * to.x + facing.y * to.y) / l;
      if (cos < Math.cos(80 * DEG)) add('warn', '8.10', `${o.label} vender bort fra skytteren. Mål skal vende i en naturlig retning mot skytteren.`, [o.id]);
    }
  }

  // 9.7 – bevegelige mål.
  if (items.some((o) => CATALOG[o.type]?.moving)) add('info', '9.7', 'Bevegelige mål skal demonstreres for utøveren før øvelsen starter og virke likt for alle.');

  // Objekter utenfor AO/innenfor voll: varsle hvis noe står inne i en voll.
  const berms = items.filter((o) => o.type === 'berm');
  for (const o of items.filter((x) => !x.points && x.type !== 'left' && x.type !== 'right')) {
    const p = pose(stage, o);
    for (const b of berms) {
      const half = dims(b).d / 2;
      if (segmentsOf(b).some(([a, c]) => distToPolyline(p, [a, c]) < half - 0.05)) { add('warn', '8.5', `${o.label} står inne i vollen/kulefanget.`, [o.id]); break; }
    }
  }

  // 8.11 – nøytral for høyre- og venstrehendte (påminnelse når stagen har barrikader).
  if (items.some((o) => o.type === 'barricade')) add('info', '8.11', 'Øvelser skal tilstrebes å utformes nøytrale for høyre- og venstrehendte.');

  const order = { error: 0, warn: 1, info: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

export const RULE_REFS = {
  '2.3': 'Magasiner', '5.3': 'Treff og bom', '8.5': 'Kulefang', '8.10': 'Skiveoppsett', '8.11': 'Likhet for skytterne', '8.12': 'Begrensninger i øvelsen',
  '8.13': 'Kombiøvelser', '8.14': 'Beskrivelse av øvelsen', '9.2': 'Fallmål', '9.5': 'Tildekking av skiver', '9.7': 'Bevegelige mål', '10.1': 'Operasjonsområdet',
};
