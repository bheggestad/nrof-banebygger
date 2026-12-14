// NROFs lokalavdelinger (Norsk Reservistforbund), etter «Finn NROF-avdelingene» på nrof.no (desember 2026, 58 avdelinger).
// Medlemmene velger lokalavdeling ved første innlogging. Administrator kan endre den for hvert medlem.

export const BRANCH_REGIONS = [
  ['Vestlandet', ['Bergen', 'Haugaland', 'Firda', 'Indre Romsdal', 'Indre Sogn', 'Kvinnherad', 'Nordmøre', 'Rogaland', 'Romsdal', 'Sunnfjord og Ytre Sogn', 'Sunnhordland', 'Søre Sunnmøre', 'Voss', 'Ålesund og omegn']],
  ['Østlandet', ['Notodden', 'Drammen', 'Elverum og omegn', 'Fossumstrøget', 'Follo', 'Glåmdal', 'Gudbrandsdal', 'Hedemarken', 'Kongsberg', 'Nedre Romerike', 'Oslo', 'Ringerike', 'Søndre Østfold', 'Moss og omegn', 'Telemark', 'Valdres', 'Vestfold', 'Vest-Telemark', 'Vestoppland', 'Øvre Romerike']],
  ['Sørlandet', ['Kristiansand', 'Lister', 'Mandal og omland', 'Nedenes']],
  ['Midt-Norge', ['Oppdal', 'Fosen', 'Gauldal-Røros', 'Innherred', 'Orkla', 'Namdalen', 'Stjørdal', 'Trondheim']],
  ['Nord-Norge', ['Alstahaug', 'Harstad', 'Helgeland', 'Lofoten', 'Midt-Troms', 'Narvik og omegn', 'Sør-Helgeland', 'Salten', 'Tromsø og omegn', 'Varanger', 'Vest-Finnmark', 'Vesterålen']],
].map(([region, names]) => [region, [...names].sort((a, b) => a.localeCompare(b, 'nb'))]);

export const BRANCHES = BRANCH_REGIONS.flatMap(([, names]) => names);
export const DEFAULT_BRANCH = 'Bergen';

/** Nedtrekksliste med lokalavdelingene gruppert etter landsdel. */
export function branchSelect(h, value = DEFAULT_BRANCH, attrs = {}) {
  const s = h('select', attrs, ...BRANCH_REGIONS.map(([region, names]) => h('optgroup', { label: region }, ...names.map((n) => h('option', { value: n, text: n })))));
  s.value = BRANCHES.includes(value) ? value : DEFAULT_BRANCH;
  return s;
}
