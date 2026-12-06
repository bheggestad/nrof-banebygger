// Objektkatalog. ALLE mål er i meter og brukes likt av 2D (fotavtrykk sett ovenfra) og 3D.
// w = bredde (lokal x), d = dybde (lokal y), h = høyde (z). Front vender mot lokal +y.
// Ikonene er piktogrammer i boksen -50..50 og brukes bare som lesbar markør i 2D/palett.

const FIG_FULL = 'M-7 -39H7V-28H22V40H-22V-28H-7Z';
const FIG_HALF = 'M-7 -24H7V-14H21V20H-21V-14H-7Z';

const icon = {
  full: `<path d="${FIG_FULL}" fill="#c9a36a" stroke="#6b4f28" stroke-width="2.5"/>`,
  half: `<path d="${FIG_HALF}" transform="translate(0 10) scale(1.35)" fill="#c9a36a" stroke="#6b4f28" stroke-width="2"/>`,
  third: `<path d="${FIG_HALF}" transform="translate(0 12) scale(1.25 1.05)" fill="#c9a36a" stroke="#6b4f28" stroke-width="2"/>`,
  quarter: `<path d="${FIG_HALF}" transform="translate(0 14) scale(1.1 .85)" fill="#c9a36a" stroke="#6b4f28" stroke-width="2"/>`,
  ns: `<path d="${FIG_FULL}" fill="#fff" stroke="#333" stroke-width="2.5"/><path d="M-16 -20L16 30M16 -20L-16 30" stroke="#c22" stroke-width="5"/>`,
  nsHalf: `<path d="${FIG_HALF}" transform="translate(0 10) scale(1.35)" fill="#fff" stroke="#333" stroke-width="2"/><path d="M-16 -12L16 34M16 -12L-16 34" stroke="#c22" stroke-width="5"/>`,
  plate: `<circle r="24" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/><path d="M0 24V44M-12 44H12" stroke="#555" stroke-width="4"/>`,
  square: `<rect x="-24" y="-28" width="48" height="48" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/><path d="M0 20V44M-12 44H12" stroke="#555" stroke-width="4"/>`,
  pop: `<path d="M-10 42L-7 4A17 17 0 1 1 7 4L10 42Z" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/>`,
  clay: `<ellipse rx="22" ry="9" fill="#ec7a25" stroke="#99531e" stroke-width="3"/>`,
  swingSteelSingle: `<path d="M-26 44H26M0 44V6" stroke="#435365" stroke-width="5"/><path d="M0 6V-14" stroke="#435365" stroke-width="5"/><circle cy="-24" r="14" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/>`,
  swingSteelDouble: `<path d="M-26 44H26M0 44V6" stroke="#435365" stroke-width="5"/><path d="M-24 -12L0 8L24 -12" fill="none" stroke="#435365" stroke-width="5"/><circle cx="-26" cy="-22" r="13" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/><circle cx="26" cy="-22" r="13" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/>`,
  swingFigSingle: `<path d="M-26 44H26M0 44V20" stroke="#435365" stroke-width="5"/><path d="${FIG_HALF}" transform="translate(0 -6) scale(1.1)" fill="#c9a36a" stroke="#6b4f28" stroke-width="2"/>`,
  swingFigDouble: `<path d="M-30 44H30M0 44V20" stroke="#435365" stroke-width="5"/><path d="${FIG_HALF}" transform="translate(-22 -6) scale(.85)" fill="#c9a36a" stroke="#6b4f28" stroke-width="2"/><path d="${FIG_HALF}" transform="translate(22 -6) scale(.85)" fill="#c9a36a" stroke="#6b4f28" stroke-width="2"/>`,
  start: `<circle r="30" fill="#d6efe3" stroke="#187d61" stroke-width="3"/><path d="M0 22L14 -2H5V-20H-5V-2H-14Z" fill="#187d61"/>`,
  left: `<path d="M0 0V44" stroke="#92744d" stroke-width="4"/><rect x="-18" y="-36" width="36" height="36" fill="#c52d34" stroke="#951d24" stroke-width="3"/><text y="-11" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">V</text>`,
  right: `<path d="M0 0V44" stroke="#92744d" stroke-width="4"/><rect x="-18" y="-36" width="36" height="36" fill="#c52d34" stroke="#951d24" stroke-width="3"/><text y="-11" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">H</text>`,
  barricade: `<path d="M-30 44V-40H-18V-28H-6V-16H6V-4H18V8H30V44H14L8 36L2 44H-6V36H-12V44H-18V30H-26V44Z" fill="#426347" stroke="#233d2a" stroke-width="2"/><path d="M-14 -10h8v8h-8Z M-24 4h8v8h-8Z M-24 18h14v3h-14Z" fill="#fafbf8"/>`,
  wall: `<path d="M-40 -34H40V38H-40Z" fill="#c4aa7c" stroke="#7c6545" stroke-width="3"/>`,
  wallWindow: `<path d="M-40 -34H40V38H-40Z M-14 -16h28v24h-28Z" fill="#c4aa7c" fill-rule="evenodd" stroke="#7c6545" stroke-width="3"/>`,
  wallDoor: `<path d="M-40 -34H40V38H-40Z M-12 -14h24v52h-24Z" fill="#c4aa7c" fill-rule="evenodd" stroke="#7c6545" stroke-width="3"/>`,
  net: Array.from({ length: 13 }, (_, i) => `<path d="M${-36 + i * 6} -34V38" stroke="#e36a27" stroke-width="1.6"/>`).join('') + Array.from({ length: 13 }, (_, i) => `<path d="M-38 ${-34 + i * 6}H38" stroke="#e36a27" stroke-width="1.6"/>`).join('') + `<rect x="-12" y="-10" width="24" height="22" fill="#fafbf8" stroke="#c8ab38" stroke-width="3"/>`,
  bench: `<path d="M-35 40L-9 -27H2L-23 40Z M35 40L9 -27H-2L23 40Z" fill="#b69a67" stroke="#705a37" stroke-width="2"/><path d="M-22 -32H22V-22H-22Z" fill="#d0b583" stroke="#705a37" stroke-width="2"/>`,
  table: `<rect x="-40" y="-20" width="80" height="12" fill="#b88b61" stroke="#593d27" stroke-width="3"/><path d="M-34 -8V40M34 -8V40" stroke="#593d27" stroke-width="6"/>`,
  chair: `<path d="M-18 -40V40M-18 6H20V40" fill="none" stroke="#593d27" stroke-width="7"/>`,
  barrel: `<path d="M-22 -32Q-27 0 -22 34Q0 42 22 34Q27 0 22 -32Z" fill="#2552a1" stroke="#163b78" stroke-width="3"/><ellipse cy="-32" rx="23" ry="7" fill="#3869bc" stroke="#163b78" stroke-width="2"/>`,
  tire: `<ellipse rx="34" ry="20" fill="#30383c"/><ellipse rx="17" ry="9" fill="#fafbf8"/>`,
  car: `<rect x="-26" y="-46" width="52" height="92" rx="8" fill="#46684c" stroke="#233d2b" stroke-width="3"/><path d="M-21 -36H21L19 -16H-19Z" fill="#b7ced0"/><rect x="-21" y="6" width="42" height="34" fill="#2f4b36"/>`,
  sandbag: `<path d="M-32 -18Q0 -28 32 -18L29 -8Q38 12 26 24Q0 31 -26 24Q-38 12 -29 -8Z" fill="#c6af7b" stroke="#887247" stroke-width="3"/>`,
  ammo: `<rect x="-32" y="-18" width="64" height="40" rx="3" fill="#586745" stroke="#2d3d2b" stroke-width="3"/><path d="M-12 -18V-28H12V-18" fill="none" stroke="#2d3d2b" stroke-width="4"/>`,
  task: `<circle r="32" fill="#edf0fb" stroke="#66529a" stroke-width="3"/><text y="16" text-anchor="middle" font-size="46" font-weight="bold" fill="#66529a">?</text>`,
  grenadeArea: `<circle r="32" fill="none" stroke="#947238" stroke-width="3" stroke-dasharray="6 4"/><circle r="16" fill="#d9d0ae" stroke="#947238" stroke-width="2"/><text y="6" text-anchor="middle" font-size="15">ØV</text>`,
  handGrenade: `<ellipse cy="6" rx="20" ry="25" fill="#69764e" stroke="#303b24" stroke-width="3"/><path d="M-9 -18V-28H9L17 -15" fill="none" stroke="#303b24" stroke-width="4"/>`,
  propRifle: `<path d="M-46 -8H-30L-24 -4H24V-7H48V-2H38V3H4L10 20H1L-7 4H-13L-21 16H-26L-23 1L-37 5H-46Z" fill="#465265" stroke="#233140" stroke-width="2.5"/>`,
  propPistol: `<path d="M-34 -14H34V-2H8L2 15H-10L-15 33H-30L-25 1H-34Z" fill="#465265" stroke="#233140" stroke-width="3"/>`,
  m72: `<path d="M-46 -8H46V8H-46Z" fill="#78835d" stroke="#374329" stroke-width="3"/><path d="M-34 -11V11M34 -11V11" stroke="#374329" stroke-width="5"/>`,
  drone: `<path d="M-30 -22L30 22M30 -22L-30 22" stroke="#385466" stroke-width="7"/><rect x="-11" y="-14" width="22" height="28" rx="8" fill="#476a7d"/><g fill="#d9e7eb" stroke="#385466" stroke-width="2"><circle cx="-30" cy="-22" r="11"/><circle cx="30" cy="-22" r="11"/><circle cx="-30" cy="22" r="11"/><circle cx="30" cy="22" r="11"/></g>`,
  magPistol: `<path d="M-10 -28H10L7 26H-9Z" fill="#526075" stroke="#25313f" stroke-width="3"/>`,
  magRifle: `<path d="M-15 -30H10Q7 4 18 28L-5 33Q-18 10 -15 -30Z" fill="#526075" stroke="#25313f" stroke-width="3"/>`,
  text: `<text y="14" text-anchor="middle" font-size="44" font-weight="700" fill="#20353c">T</text>`,
  ao: `<path d="M-38 -30H38V30H-38Z" fill="#248b6522" stroke="#248b65" stroke-width="4" stroke-dasharray="8 5"/><text y="9" text-anchor="middle" font-size="22" font-weight="700" fill="#248b65">AO</text>`,
  shootLine: `<path d="M-42 0H42" stroke="#d65b28" stroke-width="7"/>`,
  boundary: `<path d="M-42 0H42" stroke="#bd3445" stroke-width="7" stroke-dasharray="12 6"/>`,
  wallLine: `<path d="M-40 20L-10 -20L38 -20" fill="none" stroke="#7c6545" stroke-width="10" stroke-linejoin="round"/>`,
  tape: `<path d="M-42 0H42" stroke="#be292e" stroke-width="8"/><path d="M-42 0H42" stroke="#fff" stroke-width="8" stroke-dasharray="9 9"/>`,
  transport: `<path d="M-38 0H38L28 -8M38 0L28 8" fill="none" stroke="#7557a3" stroke-width="4" stroke-dasharray="7 4"/><text x="-44" y="-8" font-size="16" font-weight="700" fill="#5d3e8a">A</text><text x="34" y="-8" font-size="16" font-weight="700" fill="#5d3e8a">B</text>`,
  berm: `<path d="M-44 30L-30 -20H30L44 30Z" fill="#9b8f7a" stroke="#6a5f4d" stroke-width="3"/>`,
  holderTrack: `<path d="M-42 -8H42V8H-42Z" fill="#b49a74" stroke="#70573d" stroke-width="3"/>`,
  lath: `<path d="M-42 -4H42V4H-42Z" fill="#e9d6a8" stroke="#a18758" stroke-width="2"/>`,
};

/** Tidstillegg (sekunder per skudd/hendelse), Skytereglement 2026 del II nivå 3, tabell 6.2. */
export const PENALTY = {
  paper3: { zones: ['A', 'B', 'C'], values: { A: 0, B: 1, C: 3, M: 10 } },
  paper2: { zones: ['A', 'C'], values: { A: 0, C: 3, M: 10 } },
  self: { zones: ['A'], values: { A: 0, M: 10 } }, // selvanvisere: stål som faller, leirduer
  ns: 10, // per truffet NS-figur
  pe: 10, // prosedyrefeil
};

const T = (o) => ({ kind: 'object', resizable: false, facing: false, scoring: null, figures: 1, ...o });

export const CATALOG = {
  // --- Mål (skytbare) ---
  full: T({ name: 'Helfigur', cat: 'mal', w: .46, d: .32, h: 1.58, scoring: 'paper3', facing: true, icon: icon.full, fill: '#c9a36a' }),
  half: T({ name: '½-figur', cat: 'mal', w: .44, d: .32, h: 1.32, scoring: 'paper3', facing: true, icon: icon.half, fill: '#c9a36a' }),
  third: T({ name: '⅓-figur', cat: 'mal', w: .38, d: .29, h: 1.18, scoring: 'paper2', facing: true, icon: icon.third, fill: '#c9a36a' }),
  quarter: T({ name: '¼-figur', cat: 'mal', w: .31, d: .27, h: 1.03, scoring: 'paper2', facing: true, icon: icon.quarter, fill: '#c9a36a' }),
  plate: T({ name: 'Stålplate, rund', cat: 'mal', w: .33, d: .33, h: .92, scoring: 'self', steel: true, facing: true, icon: icon.plate, fill: '#e8b21c' }),
  square: T({ name: 'Stålplate, firkant', cat: 'mal', w: .33, d: .33, h: .92, scoring: 'self', steel: true, facing: true, icon: icon.square, fill: '#e8b21c' }),
  pop: T({ name: 'Popper', cat: 'mal', w: .37, d: .35, h: 1.03, scoring: 'self', steel: true, facing: true, icon: icon.pop, fill: '#e8b21c' }),
  clay: T({ name: 'Leirdue', cat: 'mal', w: .11, d: .11, h: .03, scoring: 'self', fragment: true, icon: icon.clay, fill: '#ec7a25', resizable: true }),
  swingSteelSingle: T({ name: 'Svinger, stål', cat: 'bevegelig', w: .59, d: .48, h: 1.17, scoring: 'self', steel: true, moving: true, facing: true, icon: icon.swingSteelSingle, fill: '#e8b21c' }),
  swingSteelDouble: T({ name: 'Dobbel svinger, stål', cat: 'bevegelig', w: 1.15, d: .54, h: 1.2, scoring: 'self', steel: true, moving: true, figures: 2, facing: true, icon: icon.swingSteelDouble, fill: '#e8b21c' }),
  swingFigSingle: T({ name: 'Svinger, figur', cat: 'bevegelig', w: .76, d: .48, h: 1.54, scoring: 'paper3', moving: true, facing: true, icon: icon.swingFigSingle, fill: '#c9a36a' }),
  swingFigDouble: T({ name: 'Dobbel svinger, figur', cat: 'bevegelig', w: 1.31, d: .56, h: 1.54, scoring: 'paper3', moving: true, figures: 2, facing: true, icon: icon.swingFigDouble, fill: '#c9a36a' }),
  ns: T({ name: 'No Shoot, helfigur', cat: 'ns', w: .46, d: .32, h: 1.58, noShoot: true, facing: true, icon: icon.ns, fill: '#ffffff' }),
  nsHalf: T({ name: 'No Shoot, ½-figur', cat: 'ns', w: .44, d: .32, h: 1.32, noShoot: true, facing: true, icon: icon.nsHalf, fill: '#ffffff' }),

  // --- Sikkerhet og oppsett ---
  start: T({ name: 'Startposisjon', cat: 'oppsett', w: .6, d: .6, h: .02, facing: true, icon: icon.start, fill: '#d6efe3' }),
  left: T({ name: 'Venstrebegrensning', cat: 'oppsett', w: .3, d: .3, h: 1.7, single: true, facing: true, icon: icon.left, fill: '#c52d34' }),
  right: T({ name: 'Høyrebegrensning', cat: 'oppsett', w: .3, d: .3, h: 1.7, single: true, facing: true, icon: icon.right, fill: '#c52d34' }),

  // --- Dekning og hindre ---
  barricade: T({ name: 'Barrikade', cat: 'dekning', w: 1.2, d: .12, h: 1.8, resizable: true, panel: true, icon: icon.barricade, fill: '#426347' }),
  wall: T({ name: 'Vegg', cat: 'dekning', w: 1.2, d: .1, h: 2.0, resizable: true, panel: true, opening: 'none', icon: icon.wall, fill: '#c4aa7c' }),
  wallWindow: T({ name: 'Vegg med vindu', cat: 'dekning', w: 1.2, d: .1, h: 2.0, resizable: true, panel: true, opening: 'window', icon: icon.wallWindow, fill: '#c4aa7c' }),
  wallDoor: T({ name: 'Vegg med dør', cat: 'dekning', w: 1.2, d: .1, h: 2.2, resizable: true, panel: true, opening: 'door', icon: icon.wallDoor, fill: '#c4aa7c' }),
  net: T({ name: 'Alpingjerde med luke', cat: 'dekning', w: 2.0, d: .05, h: 2.0, resizable: true, panel: true, opening: 'window', icon: icon.net, fill: '#e36a27' }),
  bench: T({ name: 'Skytebukk', cat: 'dekning', w: 1.0, d: .5, h: .8, resizable: true, icon: icon.bench, fill: '#b69a67' }),
  table: T({ name: 'Bord', cat: 'dekning', w: 1.2, d: .6, h: .75, resizable: true, icon: icon.table, fill: '#b88b61' }),
  chair: T({ name: 'Stol', cat: 'dekning', w: .45, d: .48, h: .85, facing: true, icon: icon.chair, fill: '#9c7658' }),
  barrel: T({ name: 'Plasttønne', cat: 'dekning', w: .56, d: .56, h: .9, stackable: true, icon: icon.barrel, fill: '#2552a1' }),
  tire: T({ name: 'Bildekk', cat: 'dekning', w: .65, d: .65, h: .25, stackable: true, icon: icon.tire, fill: '#30383c' }),
  car: T({ name: 'Bil (pickup)', cat: 'dekning', w: 1.85, d: 4.9, h: 1.8, facing: true, icon: icon.car, fill: '#46684c' }),
  sandbag: T({ name: 'Sandsekk', cat: 'dekning', w: .55, d: .3, h: .2, stackable: true, icon: icon.sandbag, fill: '#c6af7b' }),

  // --- Oppgaver og rekvisitter ---
  ammo: T({ name: 'Ammokasse', cat: 'oppgave', w: .36, d: .19, h: .25, icon: icon.ammo, fill: '#586745' }),
  task: T({ name: 'Annen oppgave', cat: 'oppgave', w: .3, d: .3, h: .3, icon: icon.task, fill: '#edf0fb' }),
  grenadeArea: T({ name: 'Øvingsgranatkast, mål', cat: 'oppgave', w: 1.0, d: 1.0, h: .03, resizable: true, icon: icon.grenadeArea, fill: '#d9d0ae' }),
  handGrenade: T({ name: 'Håndgranat (øving)', cat: 'oppgave', w: .22, d: .16, h: .1, icon: icon.handGrenade, fill: '#69764e' }),
  propRifle: T({ name: 'Rifle (rekvisitt)', cat: 'oppgave', w: .92, d: .22, h: .07, icon: icon.propRifle, fill: '#465265' }),
  propPistol: T({ name: 'Pistol (rekvisitt)', cat: 'oppgave', w: .25, d: .16, h: .045, icon: icon.propPistol, fill: '#465265' }),
  m72: T({ name: 'M72 (rekvisitt)', cat: 'oppgave', w: .75, d: .11, h: .11, icon: icon.m72, fill: '#78835d' }),
  drone: T({ name: 'Drone (rekvisitt)', cat: 'oppgave', w: .44, d: .36, h: .13, icon: icon.drone, fill: '#476a7d' }),
  magPistol: T({ name: 'Magasin, pistol', cat: 'oppgave', w: .045, d: .14, h: .035, icon: icon.magPistol, fill: '#526075' }),
  magRifle: T({ name: 'Magasin, rifle', cat: 'oppgave', w: .075, d: .2, h: .035, icon: icon.magRifle, fill: '#526075' }),
  text: T({ name: 'Tekst / nummer', cat: 'oppgave', w: .6, d: .3, h: 0, icon: icon.text, fill: 'none', noFootprint: true }),

  // --- Linjer og områder (punktlister i banekoordinater) ---
  ao: { kind: 'line', closedDefault: true, mustClose: true, name: 'AO – operasjonsområde', cat: 'linje', d: .05, h: .01, icon: icon.ao, stroke: '#248b65', fillArea: '#248b6518', dash: [0.5, 0.35], widthPx: 3 },
  shootLine: { kind: 'line', name: 'Skytelinje', cat: 'linje', d: .1, h: .01, icon: icon.shootLine, stroke: '#d65b28', widthPx: 4 },
  boundary: { kind: 'line', name: 'Sperrelinje', cat: 'linje', d: .1, h: .01, icon: icon.boundary, stroke: '#bd3445', dash: [0.8, 0.4], widthPx: 4 },
  lath: { kind: 'line', name: 'Lekter på bakken', cat: 'linje', d: .1, h: .05, icon: icon.lath, stroke: '#a18758', fillStroke: '#e9d6a8', solid: true },
  tape: { kind: 'line', name: 'Sperrebånd', cat: 'linje', d: .05, h: .9, icon: icon.tape, stroke: '#be292e', tape: true, widthPx: 5 },
  wallLine: { kind: 'line', name: 'Vegg (tegnet)', cat: 'linje', d: .1, h: 2.0, icon: icon.wallLine, stroke: '#7c6545', fillStroke: '#c4aa7c', solid: true, resizable: true },
  transport: { kind: 'line', name: 'Forflytning A–B', cat: 'linje', d: .05, h: .01, icon: icon.transport, stroke: '#7557a3', dash: [0.6, 0.3], widthPx: 3, noClose: true },

  // --- Anlegg (vanligvis fra anleggsmal, låst) ---
  berm: { kind: 'line', name: 'Voll / kulefang', cat: 'anlegg', d: 3.0, h: 2.5, top: .8, icon: icon.berm, stroke: '#6a5f4d', fillStroke: '#9b8f7a', solid: true, resizable: true },
  holderTrack: { kind: 'line', name: 'Trekasse / blinkholderrekke', cat: 'anlegg', d: .5, h: .5, icon: icon.holderTrack, stroke: '#70573d', fillStroke: '#b49a74', solid: true, resizable: true, supports: true },
};

export const CATEGORIES = [
  ['mal', 'Mål'],
  ['bevegelig', 'Bevegelige mål'],
  ['ns', 'No Shoot'],
  ['oppsett', 'Start og sikkerhet'],
  ['linje', 'Linjer og områder'],
  ['dekning', 'Dekning og hindre'],
  ['oppgave', 'Oppgaver og rekvisitter'],
  ['anlegg', 'Anlegg'],
];

export const isScored = (type) => !!CATALOG[type]?.scoring;
export const isNoShoot = (type) => !!CATALOG[type]?.noShoot;
export const isLine = (type) => CATALOG[type]?.kind === 'line';
export const isPaper = (type) => ['paper3', 'paper2'].includes(CATALOG[type]?.scoring);

/** Faktiske mål for et objekt: katalogverdi med eventuell overstyring. */
export function dims(item) {
  const c = CATALOG[item.type] || {};
  return { w: item.w ?? c.w ?? 1, d: item.d ?? c.d ?? .1, h: item.h ?? c.h ?? 1, top: item.top ?? c.top ?? 0 };
}

/** Standard treffkrav: papp 2 per figur (5.3), stål/selvanvisere 1 per mål («må falle»). */
export function defaultHits(type) {
  const c = CATALOG[type];
  if (!c?.scoring) return 0;
  return (c.scoring === 'self' ? 1 : 2) * (c.figures || 1);
}

/** Definisjoner, Skytereglement 2026 del II nivå 3, kap. 10 (og 9.2 for fallmål). */
export const DEFINITIONS = {
  ao: { title: '10.1 Operasjonsområdet', text: 'AO, Area of Operation, er definert som det området skytteren fritt kan bevege seg innenfor og skal være klart definert for hver øvelse. Operasjonsområdets grense skal være utformet slik at skytteren kan løse oppgaven uten å komme i konflikt med sikkerhetsreglene. Denne skal være permanent og merket/godt synlige under hele konkurransen. Dette kan være lekter festet til bakken, merkebånd/minetape eller fysiske vegger, eller en kombinasjon av disse. Skytteren plikter å respektere operasjonsområdets grenser og begrensninger gitt i briefen.' },
  shootLine: { title: '10.2 Skytelinje', text: 'Skytelinje er en definert linje eller et merke for å markere en bestemt avstand til et mål. Dette vil i de fleste tilfelle bety en markering av minimumsavstand og kan være der for skytterens sikkerhet, f.eks. ut til et stålmål. Angitt mål SKAL engasjeres FØR en slik linje krysses. Skyting på feil side av denne linja kan medføre at skytteren av sikkerhetsmessige årsaker diskvalifiseres.' },
  boundary: { title: '10.3 Sperrelinje', text: 'Sperrelinje er linjer eller markeringer som angir yttergrensene til AO.' },
  wall: { title: '10.4 Vegger', text: 'Vegger er fysiske hindre av en viss høyde og utstrekning. Om man ikke disponerer slike vegger, kan man benytte seg av merkebånd. Vegger kan benyttes slik de er og står, som støtte og anlegg, hvis ikke annet er sagt. Blir en vegg definert «Sky High» kan ikke over/undersiden benyttes som anlegg eller skytes over/under (8.7).' },
  steel: { title: '10.5 Stålmål', text: 'Stålmål (plater, popper) er et mål av stål, som faller ved treff. Stålplater er løse plater som bare er støttet opp, mens popper er en større stålplate som er hengslet nederst og som tipper over og blir liggende ved treff. Ingen fallmål med mulighet for rikosjett skal settes opp nærmere utøveren enn 10 m for pistol og 50 m for rifle. Avstanden skal markeres med sperre-/skytelinje eller annen fysisk fremre grense (9.2).' },
  ns: { title: '10.6 No Shoot', text: 'Venneskive (No Shoot, NS) er en skive som skal illustrere en «venn» og skal derfor ikke beskytes. Denne skal ha en tydelig og annerledes markering/farge enn de som er skytbare mål. Det kan være kryss over skiva eller at en skive er snudd med baksiden fram. No Shoot-skiver skal aldri monteres bak målskiven (9.5).' },
  tape: { title: 'Sperrebånd (8.6 / 10.4)', text: 'Merkebånd kan brukes som alternativ til fysiske vegger, og til å markere hvor langt frem tilskuere og ventende skyttere kan gå mot øvelsesområdet og startposisjonen.' },
  moving: { title: '9.7 Bevegelige mål', text: 'Bevegelige, oppdukkende/forsvinnende mål, vendefigurer osv. skal virke likt for alle gjennom hele konkurransen. Svikter mekanismen og ikke lar seg reparere innen rimelig tid, strykes øvelsen. Alle bevegelige målarrangement skal demonstreres for utøveren før øvelsen starter.' },
};

export const DEF_FOR_TYPE = {
  ao: 'ao', shootLine: 'shootLine', boundary: 'boundary', wall: 'wall', wallWindow: 'wall', wallDoor: 'wall', wallLine: 'wall', barricade: 'wall',
  plate: 'steel', square: 'steel', pop: 'steel', swingSteelSingle: 'moving', swingSteelDouble: 'moving', swingFigSingle: 'moving', swingFigDouble: 'moving',
  ns: 'ns', nsHalf: 'ns', tape: 'tape',
};

/** Lokale festepunkter (for snapping) for vanlige objekter. */
export function localAnchors(item) {
  const c = CATALOG[item.type];
  if (!c || c.kind === 'line') return [];
  const { w, d } = dims(item);
  const hw = w / 2, hd = d / 2;
  const pts = [{ x: 0, y: 0, k: 'center' }];
  if (c.noFootprint) return pts;
  if (c.panel) {
    // Paneler kobles ende mot ende langs senterlinjen, og hjørnene kan brukes mot andre flater.
    pts.push({ x: -hw, y: 0, k: 'end' }, { x: hw, y: 0, k: 'end' });
  }
  pts.push({ x: -hw, y: -hd, k: 'corner' }, { x: hw, y: -hd, k: 'corner' }, { x: hw, y: hd, k: 'corner' }, { x: -hw, y: hd, k: 'corner' });
  pts.push({ x: 0, y: -hd, k: 'mid' }, { x: hw, y: 0, k: 'mid' }, { x: 0, y: hd, k: 'mid' }, { x: -hw, y: 0, k: 'mid' });
  return pts;
}

/** Lokalt fotavtrykk (rektangel) for vanlige objekter. */
export function localFootprint(item) {
  const { w, d } = dims(item);
  return [{ x: -w / 2, y: -d / 2 }, { x: w / 2, y: -d / 2 }, { x: w / 2, y: d / 2 }, { x: -w / 2, y: d / 2 }];
}
