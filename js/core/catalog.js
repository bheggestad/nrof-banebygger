// Objektkatalog. ALLE mål er i meter og brukes likt av 2D (fotavtrykk sett ovenfra) og 3D.
// w = bredde (lokal x), d = dybde (lokal y), h = høyde (z). Front vender mot lokal +y.
// Ikonene er piktogrammer i boksen -50..50 og brukes bare som lesbar markør i 2D/palett.
import { FIGURES, FIG_COLORS, figureIconSvg } from './figures.js';

const fig = (kind, color = 'brown', opt = {}) => figureIconSvg(kind, { ...FIG_COLORS[color], ...opt });
const swingIcon = (n, color = 'brown') => {
  const post = '<path d="M-30 44H30M0 44V16" stroke="#435365" stroke-width="5" fill="none"/>';
  if (n === 1) return post + `<g transform="translate(0 -10) scale(.6)">${fig('half', color, { rings: [2] })}</g>`;
  return post + `<path d="M-23 2L0 16L23 2" stroke="#435365" stroke-width="4" fill="none"/><g transform="translate(-24 -16) scale(.45)">${fig('half', color, { rings: [2] })}</g><g transform="translate(24 -16) scale(.45)">${fig('half', color, { rings: [2] })}</g>`;
};
const stand = '<path d="M0 30V44M-14 44H14" stroke="#7a6a52" stroke-width="4"/>';
/** «Annen oppgave»: skilt i brunt eller grønt med utropstegn eller spørsmålstegn. */
export function taskIcon(color, sign = '!') {
  return `<rect x="-32" y="-32" width="64" height="64" rx="8" fill="${color}" stroke="#1f2a1f" stroke-width="2.5"/><text y="17" text-anchor="middle" font-size="48" font-weight="bold" fill="#ffffff">${sign === '?' ? '?' : '!'}</text>`;
}

const icon = {
  full: fig('full'), half: fig('half'), third: fig('third'), quarter: fig('quarter'),
  ns: fig('full', 'ns', { ns: true }), nsHalf: fig('half', 'ns', { ns: true }),
  plate: `<circle cy="-6" r="25" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/>${stand}`,
  square: `<rect x="-24" y="-32" width="48" height="52" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/>${stand}`,
  pop: '<path d="M-10 44L-7 4A17 17 0 1 1 7 4L10 44Z" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/><path d="M-22 44H22" stroke="#435365" stroke-width="5"/>',
  clay: '<ellipse cy="4" rx="26" ry="9" fill="#ec7a25" stroke="#99531e" stroke-width="3"/><ellipse cy="0" rx="14" ry="4" fill="#f59a4e"/>',
  swingSteelSingle: '<path d="M-26 44H26M0 44V6" stroke="#435365" stroke-width="5"/><path d="M0 6V-14" stroke="#435365" stroke-width="5"/><circle cy="-24" r="14" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/>',
  swingSteelDouble: '<path d="M-26 44H26M0 44V6" stroke="#435365" stroke-width="5"/><path d="M-24 -12L0 8L24 -12" fill="none" stroke="#435365" stroke-width="5"/><circle cx="-26" cy="-22" r="13" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/><circle cx="26" cy="-22" r="13" fill="#e8b21c" stroke="#6d5208" stroke-width="3"/>',
  swingFigSingle: swingIcon(1), swingFigDouble: swingIcon(2),
  mickey: '<path d="M-24 44L6 30M-14 26L-2 44M-6 34V-10" stroke="#9aa0a6" stroke-width="5" fill="none"/><path d="M-4 -12L-24 -16M-4 -12L-20 6M-4 -12L30 -6" stroke="#9aa0a6" stroke-width="4"/><rect x="-10" y="-18" width="12" height="10" fill="#9aa0a6"/><circle cx="-32" cy="-17" r="12" fill="#d22b30" stroke="#7a1a1a" stroke-width="3"/><circle cx="-26" cy="13" r="12" fill="#d22b30" stroke="#7a1a1a" stroke-width="3"/><path d="M32 -6V36" stroke="#c9a34a" stroke-width="5"/><circle cx="32" cy="-6" r="5" fill="#f2f2f2" stroke="#e36a27" stroke-width="2"/><path d="M32 30Q40 44 48 40" stroke="#777" stroke-width="2" stroke-dasharray="3 3" fill="none"/>',
  start: '<circle r="30" fill="#d6efe3" stroke="#187d61" stroke-width="3"/><path d="M0 22L14 -2H5V-20H-5V-2H-14Z" fill="#187d61"/>',
  left: '<path d="M0 0V44" stroke="#92744d" stroke-width="4"/><rect x="-18" y="-36" width="36" height="36" fill="#c52d34" stroke="#951d24" stroke-width="3"/><text y="-11" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">V</text>',
  right: '<path d="M0 0V44" stroke="#92744d" stroke-width="4"/><rect x="-18" y="-36" width="36" height="36" fill="#c52d34" stroke="#951d24" stroke-width="3"/><text y="-11" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">H</text>',
  cone: '<path d="M-22 44H22V37H-22Z" fill="#1d1f21"/><path d="M-9 37L-6 -36H6L9 37Z" fill="#e4492b" stroke="#9b2c17" stroke-width="2"/><path d="M-7.4 4H7.4V14H-7.4Z M-6.6 -20H6.6V-10H-6.6Z" fill="#f3d21b"/><circle cy="-40" r="6" fill="none" stroke="#9b2c17" stroke-width="3"/>',
  barricade: '<path d="M-30 44V-40H-18V-28H-6V-16H6V-4H18V8H30V44H14L8 36L2 44H-6V36H-12V44H-18V30H-26V44Z" fill="#426347" stroke="#233d2a" stroke-width="2"/><path d="M-14 -10h8v8h-8Z M-24 4h8v8h-8Z M-24 18h14v3h-14Z" fill="#fafbf8"/>',
  wall: '<path d="M-40 -34H40V38H-40Z" fill="#c4aa7c" stroke="#7c6545" stroke-width="3"/><path d="M-40 -10H40M-40 14H40" stroke="#a88d60" stroke-width="1.5"/>',
  wallWindow: '<path d="M-40 -34H40V38H-40Z M-14 -16h28v24h-28Z" fill="#c4aa7c" fill-rule="evenodd" stroke="#7c6545" stroke-width="3"/>',
  wallDoor: '<path d="M-40 -34H40V38H-40Z M-12 -14h24v52h-24Z" fill="#c4aa7c" fill-rule="evenodd" stroke="#7c6545" stroke-width="3"/>',
  net: Array.from({ length: 13 }, (_, i) => `<path d="M${-36 + i * 6} -34V38" stroke="#e36a27" stroke-width="1.6"/>`).join('') + Array.from({ length: 13 }, (_, i) => `<path d="M-38 ${-34 + i * 6}H38" stroke="#e36a27" stroke-width="1.6"/>`).join('') + '<rect x="-12" y="-10" width="24" height="22" fill="#fafbf8" stroke="#c8ab38" stroke-width="3"/>',
  bench: '<path d="M-36 -26H-28V44H-36Z M28 -26H36V44H28Z" fill="#2c654e" stroke="#173a2c" stroke-width="2"/><path d="M-42 -34H42V-26H-42Z" fill="#3f8a6c" stroke="#173a2c" stroke-width="2"/><path d="M-34 -26H34V-17H-34Z M-40 -1H40V6H-40Z M-34 14H34V27H-34Z M-34 29H34V42H-34Z" fill="#357a5f" stroke="#173a2c" stroke-width="1.6"/>',
  table: '<rect x="-40" y="-20" width="80" height="12" fill="#b88b61" stroke="#593d27" stroke-width="3"/><path d="M-34 -8V40M34 -8V40" stroke="#593d27" stroke-width="6"/>',
  chair: '<path d="M-18 -40V40M-18 6H20V40" fill="none" stroke="#593d27" stroke-width="7"/>',
  barrel: '<path d="M-22 -32Q-27 0 -22 34Q0 42 22 34Q27 0 22 -32Z" fill="#2552a1" stroke="#163b78" stroke-width="3"/><ellipse cy="-32" rx="23" ry="7" fill="#3869bc" stroke="#163b78" stroke-width="2"/><path d="M-25 -8Q0 -2 25 -8M-25 14Q0 20 25 14" fill="none" stroke="#163b78" stroke-width="2"/>',
  barrelWhite: '<path d="M-22 -32Q-27 0 -22 34Q0 42 22 34Q27 0 22 -32Z" fill="#f1f2ee" stroke="#8d938f" stroke-width="3"/><ellipse cy="-32" rx="23" ry="7" fill="#fbfcf9" stroke="#8d938f" stroke-width="2"/><path d="M-25 -8Q0 -2 25 -8M-25 14Q0 20 25 14" fill="none" stroke="#a3a9a4" stroke-width="2"/>',
  tire: '<ellipse rx="34" ry="20" fill="#30383c"/><ellipse rx="17" ry="9" fill="#fafbf8"/>',
  volvo240: '<path d="M-21 -46H21Q24 -46 24 -42V43Q24 46 21 46H-21Q-24 46 -24 43V-42Q-24 -46 -21 -46Z" fill="#f2f1ea" stroke="#77786f" stroke-width="3"/><rect x="-22" y="-48" width="44" height="5" rx="1.5" fill="#2a2c2e"/><rect x="-22" y="43" width="44" height="5" rx="1.5" fill="#2a2c2e"/><path d="M-19 -18H19L17 -6H-17Z" fill="#a9c3cf"/><rect x="-18" y="-6" width="36" height="46" rx="2" fill="#e5e4dc" stroke="#9a9b92" stroke-width="1.5"/><path d="M-14 -4V38M14 -4V38" stroke="#3a3c3e" stroke-width="2"/><path d="M-17 38H17L18 41H-18Z" fill="#a9c3cf"/>',
  gwagen: '<rect x="-22" y="-46" width="44" height="90" rx="3" fill="#5e6b3f" stroke="#262b1c" stroke-width="3"/><path d="M-22 -40L-6 -44L-2 -30L-14 -22L-22 -26Z M6 -12L22 -18V2L10 6Z M-22 10L-8 4L-4 18L-22 24Z M4 28L22 24V40L8 42Z" fill="#8c9a58"/><path d="M2 -40L16 -44L22 -36L10 -28Z M-18 -10L-6 -16L0 -4L-14 0Z M-2 18L12 12L14 24L0 28Z M-22 32L-10 30L-12 42H-22Z" fill="#3a3c37"/><path d="M-10 -26L0 -30L4 -22L-6 -18Z M10 34L16 30L18 38L12 40Z" fill="#a8925e"/><rect x="-18" y="-20" width="36" height="60" rx="4" fill="#6a744b" stroke="#262b1c" stroke-width="1.5"/><path d="M-14 -18V38M14 -18V38M-14 -10H14M-14 4H14M-14 18H14M-14 32H14" stroke="#4a5233" stroke-width="2"/><path d="M-18 -27H18V-22H-18Z" fill="#a9c3cf"/><rect x="-12" y="-46" width="7" height="3" fill="#e8bf1d"/>',
  car: '<rect x="-24" y="-46" width="48" height="92" rx="10" fill="#59634a" stroke="#2d3426" stroke-width="3"/><path d="M-19 -24H19L16 -11H-16Z" fill="#a9c3cf"/><rect x="-17" y="-11" width="34" height="21" rx="3" fill="#4b5440"/><path d="M-16 10H16L17 14H-17Z" fill="#a9c3cf"/><rect x="-19" y="16" width="38" height="27" rx="2" fill="#363d2e" stroke="#2d3426" stroke-width="2"/><path d="M-19 25H19M-19 34H19" stroke="#4b5440" stroke-width="1.5"/>',
  sandbag: '<path d="M-32 -18Q0 -28 32 -18L29 -8Q38 12 26 24Q0 31 -26 24Q-38 12 -29 -8Z" fill="#c6af7b" stroke="#887247" stroke-width="3"/>',
  ammo: '<rect x="-32" y="-18" width="64" height="40" rx="3" fill="#586745" stroke="#2d3d2b" stroke-width="3"/><path d="M-12 -18V-28H12V-18" fill="none" stroke="#2d3d2b" stroke-width="4"/>',
  task: taskIcon('#7a5a36', '!'),
  grenadeArea: '<circle r="32" fill="none" stroke="#947238" stroke-width="3" stroke-dasharray="6 4"/><circle r="16" fill="#d9d0ae" stroke="#947238" stroke-width="2"/><text y="6" text-anchor="middle" font-size="15">ØV</text>',
  handGrenade: '<ellipse cy="10" rx="20" ry="25" fill="#2f6fd0" stroke="#1b437e" stroke-width="3"/><path d="M-9 -14V-26H9V-14Z" fill="#9aa3ab" stroke="#4d555c" stroke-width="2"/><path d="M9 -23L21 -10V16" fill="none" stroke="#4d555c" stroke-width="4"/><circle cx="-14" cy="-28" r="6" fill="none" stroke="#9aa3ab" stroke-width="3"/>',
  // Rifle sett fra siden (= ovenfra når den ligger på siden). Tom magasinbrønn. Pistolen og pistolmagasinet: se GLOCK.
  propRifle: '<path d="M-47.33 -3.61L-46 -4.06L-30.67 -3.61L-27.78 -3.17L-26.22 -2.28L-26.22 0.39L-29.56 1.28L-35.11 2.39L-39.56 4.83L-42.89 8.17L-44.44 11.28L-45.11 12.17L-47.33 12.39ZM-48.11 12.61L-47.22 12.61L-47.22 -4.06L-48.11 -4.06ZM-26.22 -0.17L-22.44 -0.17L-22.44 -3.5L-26.22 -3.5ZM-24.44 -2.72L-22.67 -2.72L-22.67 -3.61L-24.44 -3.61ZM-22.89 -0.5L-0.67 -0.5L-0.67 0.28L-1.56 1.17L-22.22 1.17L-22.89 0.39ZM-11.44 6.94L-2.11 6.94L-2.11 1.17L-11.44 1.17ZM-19.33 1.17L-14.44 1.17L-14.89 3.06L-15.67 5.94L-16.78 9.83L-17.78 12.61L-20 13.06L-21.11 12.39L-20.22 8.17L-19.56 3.72L-20 1.72ZM-22.89 -0.5L-1.78 -0.5L-1.78 -3.39L-22.22 -3.39L-22.89 -2.72ZM-22.67 -3.39L36.67 -3.39L36.67 -4.28L-22.67 -4.28ZM-1.78 1.72L36.67 1.5L37.33 0.94L37.33 -2.83L36.67 -3.39L-1.78 -3.39ZM37.33 -0.89L42.22 -0.89L42.22 -2.78L37.33 -2.78ZM42.22 -0.61L48.11 -0.61L48.11 -3.06L42.22 -3.06ZM-15.56 -4.28L-5.56 -4.28L-4.67 -4.94L-0.89 -6.72L-0.89 -7.39L-15.56 -7.39Z" fill="#2f3438" stroke="#121416" stroke-width=".8" stroke-linejoin="round"/><path d="M-15.33 1.17L-10.67 1.17L-10.67 1.94L-11.11 3.94L-12 4.72L-14.44 4.72L-15.22 3.94ZM-14.33 1.61L-11.44 1.61L-11.67 3.61L-12.33 4.17L-14 4.17L-14.33 3.5Z" fill="#2f3438" fill-rule="evenodd" stroke="#121416" stroke-width=".7"/><path d="M-25.11 -6.43L-19.56 -6.43L-19.56 -11.46L-25.11 -11.46ZM-19.56 -6.46L-17.33 -6.46L-17.33 -11.43L-19.56 -11.43ZM-17.33 -7.28L-0.67 -7.28L-0.67 -10.61L-17.33 -10.61ZM-14.89 -6.78L-13.44 -6.78L-13.44 -11.11L-14.89 -11.11ZM-2.44 -6.78L-1 -6.78L-1 -11.11L-2.44 -11.11ZM-12 -6.83L-7.78 -6.83L-7.78 -11.06L-12 -11.06ZM-11.44 -10.94L-8.33 -10.94L-8.33 -13.06L-11.44 -13.06ZM-0.67 -7.28L0.89 -6.83L5 -6.76L5 -11.13L0.89 -11.06L-0.67 -10.61Z" fill="#1f2326" stroke="#0c0d0e" stroke-width=".8" stroke-linejoin="round"/><path d="M3.53 0.63L3.86 0.5L4 0.17L3.86 -0.16L3.53 -0.3L0.91 -0.3L0.58 -0.16L0.44 0.17L0.58 0.5L0.91 0.63ZM8.64 0.63L8.97 0.5L9.11 0.17L8.97 -0.16L8.64 -0.3L6.02 -0.3L5.69 -0.16L5.56 0.17L5.69 0.5L6.02 0.63ZM13.76 0.63L14.09 0.5L14.22 0.17L14.09 -0.16L13.76 -0.3L11.13 -0.3L10.8 -0.16L10.67 0.17L10.8 0.5L11.13 0.63ZM18.87 0.63L19.2 0.5L19.33 0.17L19.2 -0.16L18.87 -0.3L16.24 -0.3L15.91 -0.16L15.78 0.17L15.91 0.5L16.24 0.63ZM23.98 0.63L24.31 0.5L24.44 0.17L24.31 -0.16L23.98 -0.3L21.36 -0.3L21.03 -0.16L20.89 0.17L21.03 0.5L21.36 0.63ZM29.09 0.63L29.42 0.5L29.56 0.17L29.42 -0.16L29.09 -0.3L26.47 -0.3L26.14 -0.16L26 0.17L26.14 0.5L26.47 0.63ZM34.2 0.63L34.53 0.5L34.67 0.17L34.53 -0.16L34.2 -0.3L31.58 -0.3L31.25 -0.16L31.11 0.17L31.25 0.5L31.58 0.63ZM1.56 -1.17L4.89 -1.17L5.78 -2.83L2.44 -2.83ZM6.67 -1.17L10 -1.17L10.89 -2.83L7.56 -2.83ZM11.78 -1.17L15.11 -1.17L16 -2.83L12.67 -2.83ZM16.89 -1.17L20.22 -1.17L21.11 -2.83L17.78 -2.83ZM22 -1.17L25.33 -1.17L26.22 -2.83L22.89 -2.83ZM27.11 -1.17L30.44 -1.17L31.33 -2.83L28 -2.83ZM-12.28 -5.33L-11.92 -5.48L-11.78 -5.83L-11.92 -6.19L-12.28 -6.33L-13.72 -6.33L-14.08 -6.19L-14.22 -5.83L-14.08 -5.48L-13.72 -5.33ZM-9.17 -5.33L-8.81 -5.48L-8.67 -5.83L-8.81 -6.19L-9.17 -6.33L-10.61 -6.33L-10.96 -6.19L-11.11 -5.83L-10.96 -5.48L-10.61 -5.33ZM-6.22 -5.5L-5.91 -5.63L-5.78 -5.94L-5.91 -6.26L-6.22 -6.39L-7.56 -6.39L-7.87 -6.26L-8 -5.94L-7.87 -5.63L-7.56 -5.5Z" fill="#0c0d0e"/>',
  // M72-rør
  m72: '<rect x="-44" y="-6" width="88" height="12" rx="3" fill="#55603f" stroke="#2c331f" stroke-width="2"/><rect x="-48" y="-7.5" width="7" height="15" rx="2" fill="#1f2326"/><rect x="41" y="-7.5" width="7" height="15" rx="2" fill="#1f2326"/><rect x="-8" y="-4" width="18" height="8" rx="1" fill="#3a4430"/><path d="M-30 -6V6M24 -6V6" stroke="#2c331f" stroke-width="1.5"/>',
  drone: '<path d="M-30 -22L30 22M30 -22L-30 22" stroke="#385466" stroke-width="7"/><rect x="-11" y="-14" width="22" height="28" rx="8" fill="#476a7d"/><g fill="#d9e7eb" stroke="#385466" stroke-width="2"><circle cx="-30" cy="-22" r="11"/><circle cx="30" cy="-22" r="11"/><circle cx="-30" cy="22" r="11"/><circle cx="30" cy="22" r="11"/></g>',
  magRifle: '<path d="M-15.34 -32.83L2.16 -32.83L3.72 -30.02L3.72 -28.38L3.72 -26.9L3.72 -25.41L3.72 -23.93L3.72 -22.44L3.72 -20.96L3.72 -19.47L3.72 -17.99L3.72 -16.57L3.74 -15.23L3.78 -13.88L3.84 -12.53L3.92 -11.19L4.01 -9.84L4.13 -8.49L4.27 -7.14L4.42 -5.8L4.6 -4.45L4.8 -3.1L5.01 -1.75L5.25 -0.39L5.5 0.96L5.78 2.31L6.07 3.67L6.39 5.02L6.72 6.38L7.08 7.74L7.45 9.1L7.85 10.46L8.26 11.83L8.7 13.19L9.16 14.56L9.63 15.92L10.13 17.29L10.65 18.66L11.19 20.04L11.75 21.41L12.33 22.79L-5.2 30.29L-5.87 28.7L-6.52 27.11L-7.14 25.51L-7.75 23.91L-8.33 22.31L-8.88 20.71L-9.42 19.11L-9.93 17.51L-10.42 15.9L-10.89 14.29L-11.33 12.69L-11.75 11.08L-12.15 9.46L-12.53 7.85L-12.88 6.24L-13.21 4.62L-13.51 3.01L-13.79 1.39L-14.05 -0.23L-14.28 -1.85L-14.5 -3.47L-14.68 -5.09L-14.85 -6.71L-14.99 -8.33L-15.11 -9.95L-15.2 -11.57L-15.27 -13.19L-15.32 -14.82L-15.34 -16.44L-15.34 -17.99L-15.34 -19.47L-15.34 -20.96L-15.34 -22.44L-15.34 -23.93L-15.34 -25.41L-15.34 -26.9L-15.34 -28.38L-15.34 -29.87L-15.34 -31.35ZM-6.9 30.68L13.21 22.07L14.44 22.57L15.34 23.88L14.91 25.25L-4.63 33.62L-6.2 33.1ZM-10.63 17.15L-9.74 16.87L-9.41 17.92L-10.31 18.2ZM7.74 11.41L8.64 11.14L8.96 12.18L8.07 12.46ZM-9.7 20.06L-8.81 19.76L-8.46 20.79L-9.35 21.09ZM8.53 13.88L9.42 13.58L9.77 14.62L8.88 14.92ZM-8.7 22.95L-7.82 22.63L-7.44 23.66L-8.32 23.98ZM9.39 16.36L10.27 16.04L10.64 17.07L9.76 17.39Z" fill="#26292c" stroke="#0e0f10" stroke-width=".9" stroke-linejoin="round"/><path d="M1.38 -22.15L1.38 -20.96L1.38 -19.77L1.38 -18.58L1.38 -17.4L1.38 -16.28L1.4 -15.18L1.43 -14.07L1.47 -12.97L1.53 -11.86L1.6 -10.76L1.68 -9.65L1.77 -8.55L1.88 -7.44L2 -6.34L2.13 -5.23L2.28 -4.13L2.44 -3.02L2.61 -1.91L2.79 -0.81L-11.37 1.64L-11.58 0.37L-11.78 -0.9L-11.96 -2.17L-12.13 -3.43L-12.28 -4.7L-12.42 -5.97L-12.54 -7.24L-12.65 -8.51L-12.75 -9.78L-12.82 -11.05L-12.89 -12.33L-12.94 -13.6L-12.97 -14.87L-12.99 -16.14L-13 -17.4L-13 -18.58L-13 -19.77L-13 -20.96L-13 -22.15Z" fill="#3b3f43"/><path d="M-12.06 -20.96L0.44 -20.96M-12.06 -19.06L0.44 -19.06M-12.06 -17.16L0.44 -17.16M-12.04 -15.14L0.46 -15.38M-11.98 -13.12L0.51 -13.59M-11.89 -11.11L0.59 -11.81M-11.76 -9.09L0.71 -10.03M-11.59 -7.08L0.86 -8.24M-11.38 -5.06L1.04 -6.46M-11.14 -3.05L1.26 -4.67M-10.85 -1.04L1.51 -2.88" stroke="#151617" stroke-width=".7"/>',
  text: '<text y="14" text-anchor="middle" font-size="44" font-weight="700" fill="#20353c">T</text>',
  ao: '<path d="M-38 -30H38V30H-38Z" fill="none" stroke="#248b65" stroke-width="4" stroke-dasharray="8 5"/><text y="9" text-anchor="middle" font-size="22" font-weight="700" fill="#248b65">AO</text>',
  shootLine: '<path d="M-42 0H42" stroke="#d65b28" stroke-width="7"/>',
  boundary: '<path d="M-42 0H42" stroke="#bd3445" stroke-width="7" stroke-dasharray="12 6"/>',
  wallLine: '<path d="M-40 20L-10 -20L38 -20" fill="none" stroke="#7c6545" stroke-width="10" stroke-linejoin="round"/>',
  alpineFence: '<path d="M-42 -22H42V22H-42Z" fill="#f26a1b"/><path d="M-42 -11H42M-42 0H42M-42 11H42" stroke="#fff" stroke-width="4" stroke-dasharray="9 5"/><path d="M-38 -30V34M0 -30V34M38 -30V34" stroke="#3a3d40" stroke-width="5"/>',
  tape: '<path d="M-33 -16H33" stroke="#be292e" stroke-width="7"/><path d="M-33 -16H33" stroke="#fff" stroke-width="7" stroke-dasharray="8 8"/><g fill="#e4492b"><path d="M-38 40L-36 -22H-30L-28 40Z"/><path d="M28 40L30 -22H36L38 40Z"/></g><path d="M-44 44H-22M22 44H44" stroke="#1d1f21" stroke-width="6"/>',
  transport: '<path d="M-38 0H38L28 -8M38 0L28 8" fill="none" stroke="#2f5d8a" stroke-width="4" stroke-dasharray="7 4"/><text x="-44" y="-8" font-size="16" font-weight="700" fill="#244a70">A</text><text x="34" y="-8" font-size="16" font-weight="700" fill="#244a70">B</text>',
  berm: '<path d="M-44 30L-30 -20H30L44 30Z" fill="#8d8a82" stroke="#5d5a52" stroke-width="3"/><path d="M-36 6H36" stroke="#a3a097" stroke-width="2"/>',
  holderTrack: '<rect x="-46" y="-16" width="92" height="32" fill="#3f6b3a" stroke="#244222" stroke-width="3"/><g font-size="15" font-weight="700" text-anchor="middle" fill="#fff"><text x="-26" y="6">1</text><text x="0" y="6">2</text><text x="26" y="6">3</text></g>',
  lath: '<path d="M-42 -4H42V4H-42Z" fill="#e9d6a8" stroke="#a18758" stroke-width="2"/>',
  // Leirdue stående på høykant i en klype på en pinne (sett forfra).
  clayStanding: '<path d="M0 44V12M-8 44H8" stroke="#6e7378" stroke-width="3.5" fill="none"/><path d="M-7 14H7V8H-7Z" fill="#6e7378"/><ellipse cy="-12" rx="22" ry="22" fill="#ec7a25" stroke="#99531e" stroke-width="3"/><circle cy="-12" r="11" fill="none" stroke="#f59a4e" stroke-width="3"/>',
  // Såret soldat sett ovenfra (ligger på ryggen, hodet opp): kamuflert uniform, vest, hjelm, støvler.
  soldier: '<g stroke="#262a22" stroke-width="1.2"><path d="M-14 2H-4L-6 40H-16Z" fill="#5d6a3e"/><path d="M2 2H12L13 26L9 39H2Z" fill="#5d6a3e"/><path d="M-16 40H-6V48H-16Z M2 39H10V47H2Z" fill="#1c1d1b"/><path d="M-13 -27L-17.5 -27L-20 -38L-16.5 -46L-12.5 -45L-15.5 -38Z M13 -27L17.5 -27L20 -38L16.5 -46L12.5 -45L15.5 -38Z" fill="#5d6a3e"/><rect x="-14" y="-30" width="28" height="34" rx="6" fill="#5d6a3e"/><rect x="-10" y="-26" width="20" height="24" rx="3" fill="#434b31"/><circle cy="-38" r="9" fill="#55603a"/></g><g fill="#2a2d24"><ellipse cx="-7" cy="18" rx="3" ry="6"/><ellipse cx="7" cy="12" rx="3" ry="5"/><ellipse cx="-4" cy="-38" rx="3" ry="2"/></g><g fill="#6b5338"><ellipse cx="-8" cy="30" rx="2.5" ry="4"/><ellipse cx="8" cy="28" rx="2.5" ry="4"/><ellipse cx="3" cy="-41" rx="3" ry="2"/></g><circle cx="-14.5" cy="-47.5" r="2.6" fill="#c99a72"/><circle cx="14.5" cy="-47.5" r="2.6" fill="#c99a72"/><path d="M-12 12H-2V16H-12Z" fill="#111"/><path d="M-12 20H-2V27H-12Z" fill="#f2f0ea"/><path d="M-9 22H-5V25H-9Z" fill="#8c1f1f"/>',
};
const greenIcon = { full: fig('full', 'green'), half: fig('half', 'green'), third: fig('third', 'green'), quarter: fig('quarter', 'green'), swingFigSingle: swingIcon(1, 'green'), swingFigDouble: swingIcon(2, 'green') };

/** Tidstillegg (sekunder per skudd/hendelse), Skytereglement 2026 del II nivå 3, tabell 6.2. */
export const PENALTY = {
  paper3: { zones: ['A', 'B', 'C'], values: { A: 0, B: 1, C: 3, M: 10 } },
  paper2: { zones: ['A', 'C'], values: { A: 0, C: 3, M: 10 } },
  self: { zones: ['A'], values: { A: 0, M: 10 } }, // selvanvisere: stål som faller, leirduer
  ns: 10, // per truffet NS-figur
  pe: 10, // prosedyrefeil
};


/**
 * Våpenprofiler i millimeter, sett fra høyre side: x fra kolbe (0) mot munning, y opp (løpets akse ≈ 0).
 * Brukes både til 2D-symbolet (sideprofilen sett ovenfra når våpenet ligger på siden) og 3D-modellen.
 */
export const GUN_PROFILES = {
  // Mauser M98 (K98k-type): trestokk med halvpistolgrep og gjennomgående hull for remmen i kolben.
  boltRifle: {
    len: [0, 1110], y: [-132, 34],
    stock: [[0, 10], [200, 10], [270, -6], [330, -4], [560, -4], [575, 2], [1000, 2], [1010, -2], [1005, -14], [760, -22], [470, -30], [440, -36], [380, -40], [345, -46], [320, -70], [300, -78], [280, -72], [255, -55], [20, -128], [0, -132]],
    slot: [[184, -58], [210, -52], [212, -46], [208, -43], [182, -49], [180, -54]],
    guard: [[380, -38], [470, -38], [462, -50], [440, -68], [400, -70], [388, -58]],
    guardHole: [[400, -42], [455, -42], [438, -62], [404, -63]],
    handguard: [[575, 4], [830, 4], [830, 14], [820, 19], [585, 19], [575, 12]],
    icon: [['#6b4226', 'stock', 'slot'], ['#2a2d30', [[300, -6], [560, -6], [560, 17], [300, 17]]], ['#6b4226', 'handguard'], ['#2a2d30', [[560, -9], [1110, -8], [1110, 8], [560, 9]]], ['#2a2d30', 'guard', 'guardHole'], ['#2a2d30', [[392, 14], [400, 14], [404, 52], [394, 52]]], ['#2a2d30', [[1080, 8], [1100, 8], [1100, 30], [1080, 30]]]],
  },
  // Benelli M4-type: halvautomatisk hagle med pistolgrep, rørmagasin under løpet og ghost ring-sikte.
  shotgun: {
    len: [0, 1010], y: [-112, 52],
    stock: [[0, 22], [60, 22], [300, 10], [300, -8], [268, -14], [120, -70], [60, -104], [22, -112], [0, -112]],
    grip: [[300, -8], [352, -8], [350, -24], [340, -54], [330, -100], [306, -104], [296, -98], [304, -50], [300, -20]],
    receiver: [[300, -8], [520, -8], [520, 30], [310, 30], [300, 20]],
    forend: [[520, -30], [790, -30], [800, -20], [800, 32], [790, 34], [520, 34]],
    guard: [[360, -8], [420, -8], [418, -30], [400, -40], [372, -40], [362, -30]],
    guardHole: [[370, -12], [412, -12], [408, -30], [376, -33]],
    icon: [['#222427', 'stock'], ['#222427', 'grip'], ['#1d2023', 'receiver'], ['#1d2023', [[330, 30], [360, 30], [360, 52], [330, 52]]], ['#2a2d30', [[520, 8], [1010, 8], [1010, 29], [520, 29]]], ['#2a2d30', [[520, -27], [960, -27], [960, -1], [520, -1]]], ['#222427', 'forend'], ['#222427', 'guard', 'guardHole']],
  },
  // AG-3 (G3): fast kolbe, trommelsikte, ladehåndtaksrør over løpet, smalt håndvern og 20-skudds magasin.
  autoRifle: {
    len: [0, 1025], y: [-200, 52],
    stock: [[0, 22], [14, 22], [240, 10], [262, 4], [262, -30], [240, -36], [40, -124], [14, -128], [0, -128]],
    receiver: [[262, -12], [570, -12], [570, 22], [275, 26], [262, 22]],
    lower: [[330, -12], [455, -12], [455, -22], [440, -26], [420, -28], [408, -100], [380, -104], [360, -98], [372, -40], [350, -30], [330, -26]],
    guard: [[418, -24], [470, -24], [466, -40], [444, -50], [420, -46]],
    guardHole: [[426, -28], [460, -28], [456, -38], [442, -44], [426, -41]],
    handguard: [[570, -26], [800, -24], [810, -18], [810, 22], [800, 26], [570, 26]],
    mag: [[466, -30], [528, -30], [536, -190], [476, -196]],
    icon: [['#2d3329', 'stock'], ['#2a2d30', 'receiver'], ['#2d3329', 'lower'], ['#2d3329', 'guard', 'guardHole'], ['#2a2d30', [[462, -30], [530, -30], [530, -12], [462, -12]]], ['#2a2d30', 'mag'], ['#2a2d30', [[570, 18], [870, 18], [870, 42], [570, 42]]], ['#2a2d30', [[570, -1], [1025, -1], [1025, 17], [570, 17]]], ['#2d3329', 'handguard'], ['#2a2d30', [[272, 22], [300, 22], [300, 49], [272, 49]]], ['#2a2d30', [[874, 30], [900, 30], [900, 52], [874, 52]]]],
  },
  // Colt 1911-type: stålsleide, rett grep med valnøttplater, hane og grepssikring.
  pistol: {
    len: [-26, 216], y: [-116, 37],
    slide: [[0, 0], [216, 0], [216, 26], [212, 30], [4, 30], [0, 26]],
    frame: [[-14, -2], [100, -2], [100, -8], [214, -8], [214, 0], [78, 0], [78, -10], [70, -16], [62, -22], [44, -108], [2, -112], [-8, -104], [-6, -60], [-12, -12]],
    panel: [[4, -24], [46, -24], [40, -100], [8, -102], [0, -60]],
    beaver: [[-26, -4], [-6, -4], [-6, -30], [-12, -28], [-18, -14], [-26, -8]],
    hammer: [[-12, 26], [0, 22], [0, 6], [-6, 4], [-16, 18], [-20, 28]],
    guard: [[70, -14], [112, -8], [110, -26], [98, -36], [74, -38], [66, -26]],
    guardHole: [[76, -16], [104, -12], [102, -26], [94, -32], [78, -32], [72, -24]],
    icon: [['#2a2d30', 'frame'], ['#6b4226', 'panel'], ['#2a2d30', 'beaver'], ['#2a2d30', 'hammer'], ['#2a2d30', 'guard', 'guardHole'], ['#33373b', 'slide'], ['#2a2d30', [[200, 30], [210, 30], [210, 37], [200, 37]]], ['#2a2d30', [[2, -116], [44, -116], [44, -110], [2, -110]]]],
  },
};
/** 2D-symbol og silhuettboks for et våpen ut fra profilen (sideprofil, oversiden opp = lokal −y). */
function gunIcon(key) {
  const P = GUN_PROFILES[key], [x0, x1] = P.len, [y0, y1] = P.y, k = 98 / (x1 - x0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const pt = ([x, y]) => `${((x - cx) * k).toFixed(1)} ${(-(y - cy) * k).toFixed(1)}`;
  const ring = (pts) => 'M' + pts.map(pt).join('L') + 'Z';
  const svg = P.icon.map(([fill, shape, hole]) => {
    const d = ring(typeof shape === 'string' ? P[shape] : shape) + (hole ? ring(P[hole]) : '');
    return `<path d="${d}" fill="${fill}" fill-rule="evenodd" stroke="#0c0d0e" stroke-width=".8" stroke-linejoin="round"/>`;
  }).join('');
  const hh = (y1 - y0) / 2 * k;
  return { icon: svg, silhouette: [-49, -hh, 49, hh] };
}
const GUN_ICONS = Object.fromEntries(Object.keys(GUN_PROFILES).map((k) => [k, gunIcon(k)]));

/**
 * Pistol (Glock 19-type, etter bilder av klubbens egen) og magasinet (Glock 17-type, passer begge).
 * Millimeter sett fra høyre side: x mot munningen (0 = bakkant av sleiden i fremre stilling), y opp (0 = underkant av
 * sleiden). Brukes både til 2D-symbolet og 3D-modellen, så målene alltid stemmer. Sleiden, siktene og rødpunktsiktet
 * flyttes SB mm bakover når sleiden står i bakre stilling (låst åpen); løpet stikker da fram foran sleiden.
 */
export const GLOCK = {
  SB: 26,
  slide: [[0, 0], [174, 0], [174, 14], [168.5, 19.5], [1.5, 19.5], [0, 18]],
  port: [[75, 11], [106, 11], [106, 19.5], [75, 19.5]], // utkastport (høyre side og toppen)
  hood: [[77, 12.5], [104, 12.5], [104, 19.5], [77, 19.5]], // løpets kammer synlig i porten (fremre stilling)
  hoodBack: [[74, 12], [79.3, 12], [79.3, 18.5], [74, 18.5]], // kammeret så vidt synlig foran i porten (bakre stilling)
  barrelOut: [[147.5, 3.3], [171.6, 3.3], [171.6, 15.7], [147.5, 15.7]], // løpet foran sleiden (bakre stilling)
  front: [[160, 19.5], [165.5, 19.5], [165.5, 24.5], [161.5, 24.5]], // korn
  rear: [[5, 19.5], [18, 19.5], [18, 25], [7.5, 25], [5, 23]], // bakre sikte (jernsikter)
  rds: [[12, 19.5], [52, 19.5], [52, 36], [47.5, 41], [27, 41], [24, 38], [24, 28], [14.5, 27], [12, 24]], // rødpunktsikte med plate
  upper: [[-3, 0], [174, 0], [174, -10.5], [121, -10.5], [118, -15], [76, -15], [70, -19], [-2, -16], [-3.5, -12], [-3.2, -5]],
  grip: [[-2, -14], [71, -17], [70, -44], [64, -60], [57, -78], [52.5, -89], [51.5, -94], [-8, -94], [-12, -91], [-14, -80], [-12, -60], [-8.5, -42], [-4.5, -24]],
  gripPanel: [[-1, -26], [58, -29], [58, -48], [54, -68], [47, -86], [-7, -86], [-9.5, -70], [-6.5, -46]], // stiplet grepsflate
  guard: [[69, -14], [123, -12], [123, -42], [119, -46.5], [76, -46.5], [69, -42]],
  guardHole: [[76, -15.5], [116, -15.5], [117.5, -18], [117.5, -38], [114.5, -41], [80, -41], [76, -37]],
  trigger: [[95, -15.5], [101.5, -15.5], [103, -24], [102, -36], [98.5, -38.5], [97, -27]],
  light: [[124, -14], [183, -14], [183, -45], [130, -45], [124, -40]], // våpenlykt på skinnen
  lightClamp: [[121, -10.5], [176, -10.5], [176, -15], [121, -15]],
  lightSwitch: [[113, -15], [126, -15], [128, -36], [119, -38], [113, -28]], // brytere på begge sider foran avtrekkerbøylen
  bezel: [[183, -45.5], [201, -45.5], [201, -13.5], [183, -13.5]], // lykthodet (sylinder, r 16 om y −29,5)
  mag: {
    body: [[-16.5, -1], [12, -1], [16.5, -6], [16.5, -119], [-17, -119], [-17, -4]],
    floor: [[-19.5, -118], [16.5, -118], [19, -120.5], [18.5, -126], [15, -128], [-19, -128], [-20, -124]],
    follower: [[-13, -2], [10, -2], [10, .5], [-13, .5]], // oransje mater
  },
};
/** Pistolvalgene: lykt (standard med), sleide i bakre stilling (standard fremre), rødpunktsikte (standard) eller jernsikter. */
export const pistolOpts = (item) => ({ light: !item?.noLight, back: !!item?.slideBack, rds: !item?.irons });
const pistolCache = new Map();
/** Form for en pistol med valgene: 2D-symbol, silhuettboks og mål (w langs løpet, d sideprofilen, h tykkelse). */
export function pistolForm(item) {
  const op = pistolOpts(item), key = `${+op.light}${+op.back}${+op.rds}`;
  if (pistolCache.has(key)) return pistolCache.get(key);
  const G = GLOCK, dx = op.back ? -G.SB : 0, sh = (pts) => pts.map(([x, y]) => [x + dx, y]);
  const metal = '#1d2023', poly = '#2a2d30', dark = '#0c0d0e', lite = '#1b1d1f';
  const parts = [];
  if (op.back) parts.push(['#6a6f73', G.barrelOut]);
  parts.push([poly, G.grip], ['#1f2123', G.gripPanel, null, true], [poly, G.upper], [poly, G.guard, G.guardHole], ['#b8302c', G.trigger]);
  if (op.light) parts.push([lite, G.lightSwitch], [lite, G.light], [lite, G.lightClamp], [lite, G.bezel]);
  parts.push([metal, sh(G.slide)], [dark, sh(G.port)], ['#5b6064', op.back ? G.hoodBack : G.hood, null, true], [metal, sh(G.front)]);
  parts.push(op.rds ? [lite, sh(G.rds)] : [metal, sh(G.rear)]);
  const pts = parts.flatMap((p) => p[1]), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = 98 / (x1 - x0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const pt = ([x, y]) => `${((x - cx) * k).toFixed(2)} ${(-(y - cy) * k).toFixed(2)}`;
  const ring = (p) => 'M' + p.map(pt).join('L') + 'Z';
  let svg = parts.map(([fill, shape, hole, flat]) => `<path d="${ring(shape) + (hole ? ring(hole) : '')}" fill="${fill}" fill-rule="evenodd"${flat ? '' : ` stroke="${dark}" stroke-width=".7" stroke-linejoin="round"`}/>`).join('');
  // Griperiller bak og foran på sleiden, og riller på lykthodet.
  const lines = [];
  for (let x = 5; x <= 29; x += 3.4) lines.push([[x + dx, 2.5], [x + dx, 17.5]]);
  for (let x = 128; x <= 160; x += 3.4) lines.push([[x + dx, 3], [x + dx, 16.5]]);
  if (op.light) for (let x = 186; x <= 199; x += 3) lines.push([[x, -44], [x, -15]]);
  svg += `<path d="${lines.map(([a, b]) => 'M' + pt(a) + 'L' + pt(b)).join('')}" stroke="${dark}" stroke-width=".55"/>`;
  const hh = (y1 - y0) / 2 * k;
  const f = { icon: svg, silhouette: [-49, -hh, 49, hh], w: +((x1 - x0) / 1000).toFixed(4), d: +((y1 - y0) / 1000).toFixed(4), h: op.light ? .032 : .031, box: [x0, x1, y0, y1] };
  pistolCache.set(key, f);
  return f;
}
/** Pistolmagasinet (Glock 17-type) stående sett fra høyre: toppen opp, fronten mot +x. */
const glockMagForm = (() => {
  const M = GLOCK.mag, parts = [['#1f2124', M.body], ['#1f2124', M.floor], ['#e0702a', M.follower]];
  const pts = parts.flatMap((p) => p[1]), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = 70 / (y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const pt = ([x, y]) => `${((x - cx) * k).toFixed(2)} ${(-(y - cy) * k).toFixed(2)}`;
  const svg = parts.map(([fill, shape]) => `<path d="M${shape.map(pt).join('L')}Z" fill="${fill}" stroke="#0c0d0e" stroke-width=".9" stroke-linejoin="round"/>`).join('')
    + `<path d="M${pt([16.5, -35])}L${pt([14.5, -35])}L${pt([14.5, -42])}L${pt([16.5, -42])}" fill="#0c0d0e"/>`; // hakket til magasinutløseren
  const hw = (x1 - x0) / 2 * k, hh = (y1 - y0) / 2 * k;
  return { icon: svg, silhouette: [-hw, -hh, hw, hh], w: +((x1 - x0) / 1000).toFixed(4), d: +((y1 - y0) / 1000).toFixed(4) };
})();

const T = (o) => ({ kind: 'object', resizable: false, facing: false, scoring: null, figures: 1, ...o });
const CARD = FIG_COLORS.brown.fill;

export const CATALOG = {
  // --- Mål (skytbare) ---
  full: T({ name: 'Helfigur', cat: 'mal', figure: 'full', colors: true, w: .5, d: .32, h: 1.7, scoring: 'paper3', facing: true, icon: icon.full, fill: CARD }),
  half: T({ name: '½-figur', cat: 'mal', figure: 'half', colors: true, w: .5, d: .32, h: 1.32, scoring: 'paper3', facing: true, icon: icon.half, fill: CARD }),
  third: T({ name: '⅓-figur', cat: 'mal', figure: 'third', colors: true, w: .45, d: .3, h: 1.18, scoring: 'paper2', facing: true, icon: icon.third, fill: CARD }),
  quarter: T({ name: '¼-figur', cat: 'mal', figure: 'quarter', colors: true, w: .35, d: .28, h: 1.03, scoring: 'paper2', facing: true, icon: icon.quarter, fill: CARD }),
  plate: T({ name: 'Stålplate, rund', cat: 'mal', w: .33, d: .33, h: .92, scoring: 'self', steel: true, facing: true, icon: icon.plate, fill: '#e8b21c' }),
  square: T({ name: 'Stålplate, firkant', cat: 'mal', w: .33, d: .33, h: .92, scoring: 'self', steel: true, facing: true, icon: icon.square, fill: '#e8b21c' }),
  pop: T({ name: 'Popper', cat: 'mal', w: .37, d: .35, h: 1.03, scoring: 'self', steel: true, facing: true, icon: icon.pop, fill: '#e8b21c' }),
  clay: T({ name: 'Leirdue', cat: 'mal', w: .11, d: .11, h: .03, scoring: 'self', fragment: true, icon: icon.clay, fill: '#ec7a25', resizable: true,
    variantLabel: 'Plassering', variantHint: null,
    variants: {
      lying: { name: 'Liggende', w: .11, d: .11, h: .03, icon: icon.clay, fill: '#ec7a25' },
      standing: { name: 'Stående (i klype på pinne)', w: .11, d: .05, h: .2, icon: icon.clayStanding, fill: '#ec7a25' },
    } }),
  swingSteelSingle: T({ name: 'Svinger, stål', cat: 'bevegelig', w: .59, d: .48, h: 1.17, scoring: 'self', steel: true, moving: true, facing: true, icon: icon.swingSteelSingle, fill: '#e8b21c' }),
  swingSteelDouble: T({ name: 'Dobbel svinger, stål', cat: 'bevegelig', w: 1.15, d: .54, h: 1.2, scoring: 'self', steel: true, moving: true, figures: 2, facing: true, icon: icon.swingSteelDouble, fill: '#e8b21c' }),
  swingFigSingle: T({ name: 'Svinger, figur', cat: 'bevegelig', colors: true, w: .76, d: .48, h: 1.54, scoring: 'paper3', moving: true, facing: true, icon: icon.swingFigSingle, fill: CARD }),
  mickey: T({ name: 'Mikke Mus med popper', cat: 'bevegelig', w: 1.45, d: .58, h: 1.2, scoring: 'self', steel: true, moving: true, figures: 2, facing: true, icon: icon.mickey, fill: '#d22b30', companion: { type: 'pop', x: 1.55, y: -.35 }, release: { x: .66, y: 0, z: .3 }, tip: 'Symmetrisk stålsvinger med to like store runde plater. Står spent med platene på den ene siden og loddet på en trestolpe på den andre; popperen drar stolpen vekk med en snor. En popper plasseres og kobles automatisk – flytt den dit du vil. Svingeren snur seg selv slik at loddet vender mot popperen.' }),
  swingFigDouble: T({ name: 'Dobbel svinger, figur', cat: 'bevegelig', colors: true, w: 1.31, d: .56, h: 1.54, scoring: 'paper3', moving: true, figures: 2, facing: true, icon: icon.swingFigDouble, fill: CARD }),
  ns: T({ name: 'No Shoot, helfigur', cat: 'ns', figure: 'full', w: .5, d: .32, h: 1.7, noShoot: true, facing: true, tiltable: true, icon: icon.ns, fill: '#f6f6f2' }),
  nsHalf: T({ name: 'No Shoot, ½-figur', cat: 'ns', figure: 'half', w: .5, d: .32, h: 1.32, noShoot: true, facing: true, tiltable: true, icon: icon.nsHalf, fill: '#f6f6f2' }),

  // --- Sikkerhet og oppsett ---
  start: T({ name: 'Startposisjon', cat: 'oppsett', w: .6, d: .6, h: .03, facing: true, iconRotates: true, defaultRot: 180, icon: icon.start, fill: '#d6efe3' }),
  left: T({ name: 'Venstrebegrensning', cat: 'oppsett', w: .9, d: .45, h: 1.7, single: true, facing: true, signOnly: true, icon: icon.left, fill: '#c52d34' }),
  right: T({ name: 'Høyrebegrensning', cat: 'oppsett', w: .9, d: .45, h: 1.7, single: true, facing: true, signOnly: true, icon: icon.right, fill: '#c52d34' }),
  cone: T({ name: 'Kjegle / stolpe', cat: 'oppsett', w: .38, d: .38, h: 1.0, centerOnly: true, topView: 'cone', noLabel: true, icon: icon.cone, fill: '#1d1f21', tip: 'Brukes som hjørne- og knekkpunkt for sperrebånd. Båndet snapper til midten av kjeglen.' }),

  // --- Dekning og hindre ---
  barricade: T({ name: 'Barrikade', cat: 'dekning', w: 1.2, d: .02, h: 1.8, tip: 'Kryssfiner, 20 mm. Klikk åpningene i tegningen under for å markere dem med rødt (vises i 2D og 3D).', resizable: true, panel: true, icon: icon.barricade, fill: '#426347' }),
  wall: T({ name: 'Vegg', cat: 'dekning', w: 1.2, d: .1, h: 2.0, resizable: true, panel: true, opening: 'none', icon: icon.wall, fill: '#c4aa7c' }),
  wallWindow: T({ name: 'Vegg med vindu', cat: 'dekning', w: 1.2, d: .1, h: 2.0, resizable: true, panel: true, opening: 'window', icon: icon.wallWindow, fill: '#c4aa7c' }),
  wallDoor: T({ name: 'Vegg med dør', cat: 'dekning', w: 1.2, d: .1, h: 2.2, resizable: true, panel: true, opening: 'door', icon: icon.wallDoor, fill: '#c4aa7c' }),
  net: T({ name: 'Alpingjerde med luke', cat: 'dekning', w: 2.0, d: .05, h: 2.0, resizable: true, panel: true, opening: 'window', icon: icon.net, fill: '#e36a27' }),
  bench: T({ name: 'Skytebukk', cat: 'dekning', surface: 'beam', w: 1.0, d: .5, h: .8, resizable: true, icon: icon.bench, fill: '#357a5f' }),
  table: T({ name: 'Bord', cat: 'dekning', surface: 'top', w: 1.2, d: .6, h: .75, resizable: true, icon: icon.table, fill: '#b88b61' }),
  chair: T({ name: 'Stol', cat: 'dekning', surface: 'seat', w: .45, d: .48, h: .85, facing: true, icon: icon.chair, fill: '#9c7658' }),
  barrel: T({ name: 'Plasttønne (200 l)', cat: 'dekning', surface: 'round', w: .58, d: .58, h: .9, stackable: true, icon: icon.barrel, fill: '#2552a1',
    tints: { blue: { name: 'Blå', fill: '#2552a1', icon: icon.barrel }, white: { name: 'Hvit', fill: '#eef0ec', icon: icon.barrelWhite } } }),
  tire: T({ name: 'Bildekk', cat: 'dekning', surface: 'round', w: .65, d: .65, h: .25, stackable: true, icon: icon.tire, fill: '#30383c' }),
  // Bil: modellen velges i egenskapene. Målene følger modellen (nominelle mål fra produsenten).
  car: T({ name: 'Bil', cat: 'dekning', w: 1.95, d: 5.35, h: 1.88, facing: true, topView: 'car', icon: icon.car, fill: '#59634a', tip: 'Velg modell i egenskapene: VW Amarok, Volvo 240 stasjonsvogn eller Mercedes G-Wagen.',
    variants: {
      amarok: { name: 'VW Amarok', w: 1.95, d: 5.35, h: 1.88, fill: '#59634a', icon: icon.car },
      volvo240: { name: 'Volvo 240 stasjonsvogn', w: 1.71, d: 4.79, h: 1.46, fill: '#f2f1ea', icon: icon.volvo240 },
      gwagen: { name: 'Mercedes G-Wagen (Forsvaret)', w: 1.72, d: 4.55, h: 2.12, fill: '#5e6b3f', icon: icon.gwagen },
    } }),
  sandbag: T({ name: 'Sandsekk', cat: 'dekning', surface: 'top', w: .55, d: .3, h: .2, stackable: true, icon: icon.sandbag, fill: '#c6af7b' }),

  // --- Oppgaver ---
  ammo: T({ name: 'Ammokasse', cat: 'oppgave', loose: true, surface: 'top', w: .36, d: .19, h: .25, icon: icon.ammo, fill: '#586745' }),
  m72: T({ name: 'M72', cat: 'oppgave', loose: true, silhouette: [-48, -7.5, 48, 7.5], w: .67, d: .075, h: .095, icon: icon.m72, fill: '#55603f', tip: 'M72 (lukket rør) som ligger på bakken, et bord eller en tønne. Lag oppgaven med «Annen oppgave» og beskriv hva som skal gjøres.' }),
  task: T({ name: 'Annen oppgave', cat: 'oppgave', taskPoint: true, sign: '!', signs: ['!', '?'], facing: true, w: .6, d: .6, h: 1.1, icon: icon.task, fill: '#7a5a36',
    tints: { brown: { name: 'Brun', fill: '#7a5a36', icon: taskIcon('#7a5a36', '!') }, green: { name: 'Grønn', fill: '#3f6b3a', icon: taskIcon('#3f6b3a', '!') } }, tip: 'Oppgavepunkt med høyt skilt. Pilen viser retningen (f.eks. mot målet for M72). Beskriv oppgaven, og sett tidstillegg hvis den ikke utføres.' }),
  grenadeArea: T({ name: 'Øvingsgranatkast, mål', cat: 'oppgave', w: 1.0, d: 1.0, h: .03, resizable: true, topView: 'grenade', icon: icon.grenadeArea, fill: '#d9d0ae', tip: 'Velg form og størrelse i egenskapene (rund/oval eller firkantet).' }),
  handGrenade: T({ name: 'Håndgranat (blå øving)', cat: 'oppgave', loose: true, w: .08, d: .08, h: .11, icon: icon.handGrenade, fill: '#2f6fd0' }),
  drone: T({ name: 'Drone', cat: 'oppgave', loose: true, w: .44, d: .36, h: .13, icon: icon.drone, fill: '#476a7d', tip: 'Drone som ligger på bakken, eller oppå et bord, en tønne e.l.' }),
  magPistol: T({ name: 'Magasin, pistol', cat: 'oppgave', loose: true, silhouette: glockMagForm.silhouette, w: glockMagForm.w, d: glockMagForm.d, h: .0255, icon: glockMagForm.icon, fill: '#1f2124', tip: 'Tomt pistolmagasin (Glock-type), liggende på siden. Slipp det på et bord, en tønne e.l., så havner det oppå.' }),
  magRifle: T({ name: 'Magasin, rifle', cat: 'oppgave', loose: true, silhouette: [-15.34, -33.62, 15.34, 33.62], w: 0.098, d: 0.215, h: .029, icon: icon.magRifle, fill: '#26292c' }),
  text: T({ name: 'Tekst / nummer', cat: 'oppgave', w: .6, d: .3, h: 0, icon: icon.text, fill: 'none', noFootprint: true }),
  // Våpen som utstyr: uten magasin, liggende på siden (utkastet opp). Legges oppå bord, tønne o.l.
  propRifle: T({ name: 'Rifle', cat: 'oppgave', loose: true, silhouette: [-48.11, -13.06, 48.11, 13.06], w: .866, d: .235, h: .072, icon: icon.propRifle, fill: '#2f3438', tip: 'Rifle uten magasin, liggende på siden. Slipp den på et bord, en tønne, skytebukk e.l., så havner den oppå.' }),
  unknownWeapon: T({ name: 'Ukjent våpen', cat: 'oppgave', loose: true, w: 1.11, d: .17, h: .09, icon: GUN_ICONS.boltRifle.icon, fill: '#6b4226', variantLabel: 'Type', variantHint: null,
    tip: 'Ukjent våpen til en våpenhåndteringsoppgave: boltrifle, hagle, automatgevær eller pistol. Velg type i egenskapene, og beskriv oppgaven med «Annen oppgave».',
    variants: {
      boltRifle: { name: 'Boltrifle', w: 1.11, d: .17, h: .09, fill: '#6b4226', ...GUN_ICONS.boltRifle },
      shotgun: { name: 'Hagle', w: 1.01, d: .165, h: .065, fill: '#222427', ...GUN_ICONS.shotgun },
      autoRifle: { name: 'Automatgevær', w: 1.025, d: .25, h: .058, fill: '#2d3329', ...GUN_ICONS.autoRifle },
      pistol: { name: 'Pistol', w: .215, d: .135, h: .033, fill: '#2a2d30', ...GUN_ICONS.pistol },
    } }),
  // Såret soldat: figur i full størrelse (1:1) i norsk skogskamuflasje, liggende på ryggen. Hodet mot lokal −y.
  woundedSoldier: T({ name: 'Såret soldat', cat: 'oppgave', w: .74, d: 1.88, h: .34, silhouette: [-20.75, -50, 20.75, 50], icon: icon.soldier, fill: '#5d6a3e', tip: 'Soldat i full størrelse i norsk skogskamuflasje som ligger på bakken, f.eks. en såret kamerat i en oppgave. Beskriv hva som skal gjøres med «Annen oppgave».' }),
  // Målene og 2D-symbolet følger valgene (lykt, sleide, sikte): se pistolForm().
  propPistol: T({ name: 'Pistol', cat: 'oppgave', loose: true, ...(({ icon, silhouette, w, d, h }) => ({ icon, silhouette, w, d, h }))(pistolForm({})), form: pistolForm, fill: '#2a2d30', tip: 'Pistol uten magasin, liggende på siden. Velg lykt, sleide og sikte i egenskapene. Slipp den på et bord, en tønne e.l., så havner den oppå.' }),

  // --- Linjer og områder (punktlister i banekoordinater) ---
  ao: { kind: 'line', closedDefault: true, mustClose: true, name: 'AO – operasjonsområde', cat: 'linje', d: .05, h: .01, icon: icon.ao, stroke: '#248b65', dash: [0.5, 0.35], widthPx: 3 },
  shootLine: { kind: 'line', name: 'Skytelinje', cat: 'linje', d: .1, h: .01, icon: icon.shootLine, stroke: '#d65b28', widthPx: 4 },
  boundary: { kind: 'line', name: 'Sperrelinje', cat: 'linje', d: .1, h: .01, icon: icon.boundary, stroke: '#bd3445', dash: [0.8, 0.4], widthPx: 4 },
  lath: { kind: 'line', name: 'Lekter på bakken', cat: 'linje', d: .1, h: .05, icon: icon.lath, stroke: '#a18758', fillStroke: '#e9d6a8', solid: true },
  tape: { kind: 'line', name: 'Sperrebånd', cat: 'linje', d: .05, h: .9, icon: icon.tape, stroke: '#be292e', tape: true, widthPx: 5, tip: 'Kjegler settes automatisk i hjørnene (kan endres). Start og stopp på en kjegle for å bruke den.' },
  wallLine: { kind: 'line', name: 'Vegg (tegnet)', cat: 'linje', d: .1, h: 2.0, icon: icon.wallLine, stroke: '#7c6545', fillStroke: '#c4aa7c', solid: true, resizable: true },
  alpineFence: { kind: 'line', name: 'Alpingjerdevegg', cat: 'linje', d: .05, h: 1.2, icon: icon.alpineFence, stroke: '#f26a1b', fillStroke: '#f26a1b', solid: true, fence: true, resizable: true, tip: 'Plastnett (alpingjerde) på stolper hver 2,5 m. Velg oransje eller sort i egenskapene.' },
  transport: { kind: 'line', name: 'Forflytning A–B', cat: 'linje', d: .05, h: .01, icon: icon.transport, stroke: '#2f5d8a', dash: [0.6, 0.3], widthPx: 3, noClose: true },

  // --- Voll og trekasse (vanligvis fra banemal, låst) ---
  berm: { kind: 'line', name: 'Voll / kulefang', cat: 'anlegg', d: 3.0, h: 2.5, top: .8, icon: icon.berm, stroke: '#5d5a52', fillStroke: '#8d8a82', solid: true, resizable: true },
  holderTrack: { kind: 'line', name: 'Trekasse / blinkholder', cat: 'anlegg', d: .5, h: .8, numStart: 1, numSpacing: 2, icon: icon.holderTrack, stroke: '#244222', fillStroke: '#3f6b3a', solid: true, resizable: true, supports: true, tip: 'Grønn trekasse med nummererte blinkholdere. Mål som settes på den, står i holderen. Forsiden med numrene havner til høyre for tegneretningen – bruk «Snu forside» hvis den vender feil.' },
};

export const CATEGORIES = [
  ['mal', 'Mål'],
  ['bevegelig', 'Bevegelige mål'],
  ['ns', 'No Shoot'],
  ['oppsett', 'Start og sikkerhet'],
  ['linje', 'Linjer og områder'],
  ['dekning', 'Dekning og hindre'],
  ['oppgave', 'Oppgaver og utstyr'],
  ['anlegg', 'Voll og trekasse'],
];


export const isScored = (type) => !!CATALOG[type]?.scoring;
export const isNoShoot = (type) => !!CATALOG[type]?.noShoot;
export const isLine = (type) => CATALOG[type]?.kind === 'line';
export const isPaper = (type) => ['paper3', 'paper2'].includes(CATALOG[type]?.scoring);

/** Faktiske mål for et objekt: katalogverdi med eventuell overstyring. */
export function dims(item) {
  const c = CATALOG[item.type] || {};
  const v = variantOf(item) || c.form?.(item) || c;
  return { w: item.w ?? v.w ?? c.w ?? 1, d: item.d ?? v.d ?? c.d ?? .1, h: item.h ?? v.h ?? c.h ?? 1, top: item.top ?? c.top ?? 0 };
}

/** Modellen (bil) for et objekt, eller null for typer uten modellvalg. */
export function variantOf(item) {
  const vs = CATALOG[item?.type]?.variants;
  if (!vs) return null;
  return vs[item.model] || Object.values(vs)[0];
}
export const variantKey = (item) => { const vs = CATALOG[item?.type]?.variants; return vs ? (vs[item.model] ? item.model : Object.keys(vs)[0]) : null; };

/** Fargen (tønne) for et objekt, eller null for typer uten fargevalg. */
export function tintOf(item) {
  const ts = CATALOG[item?.type]?.tints;
  if (!ts) return null;
  return ts[item.tint] || Object.values(ts)[0];
}

/** Fyllfarge i 2D: modell/farge først, ellers katalogen. */
export const fillOf = (item) => (variantOf(item) || tintOf(item) || CATALOG[item?.type] || {}).fill;

/** Navn som tar med modellen, f.eks. «Bil – Volvo 240 stasjonsvogn». */
export function typeName(item) {
  const c = CATALOG[item?.type];
  if (!c) return '';
  const v = variantOf(item), t = tintOf(item);
  return v ? `${c.name} – ${v.name}` : t && item.tint ? `${c.name}, ${t.name.toLowerCase()}` : c.name;
}

/** Ikon for et bestemt objekt (grønn figur, NS med kryss, bilmodell, tønnefarge …). */
export function iconOf(item) {
  const c = CATALOG[item?.type];
  if (!c) return '';
  if (c.signs) return taskIcon(tintOf(item).fill, c.signs.includes(item.sign) ? item.sign : c.sign);
  if (c.noShoot && c.figure && item.cross) return fig(c.figure, 'ns', { ns: true, cross: true });
  if (c.colors && item.color === 'green') return greenIcon[item.type] || c.icon;
  return (variantOf(item) || tintOf(item) || c.form?.(item))?.icon || c.icon;
}

/** Figurplaten: bredde, høyde og høyde over foten (stativet/staken). null for andre typer. */
export function figureBoard(item) {
  const c = CATALOG[item?.type], f = FIGURES[c?.figure];
  if (!f) return null;
  const { w, h } = dims(item);
  const bh = Math.min(f.h, Math.max(0.1, h - 0.05));
  return { f, kind: c.figure, bw: w, bh, low: h - bh };
}

/** Bredde sett ovenfra for en (eventuelt tiltet) figurplate. */
function boardSpan(item) {
  const b = figureBoard(item), t = (item.tilt || 0) * Math.PI / 180;
  return Math.abs(b.bw * Math.cos(t)) + Math.abs(b.bh * Math.sin(t));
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
  ao: 'ao', shootLine: 'shootLine', boundary: 'boundary', wall: 'wall', wallWindow: 'wall', wallDoor: 'wall', wallLine: 'wall', alpineFence: 'wall', barricade: 'wall',
  plate: 'steel', square: 'steel', pop: 'steel', swingSteelSingle: 'moving', swingSteelDouble: 'moving', swingFigSingle: 'moving', swingFigDouble: 'moving', mickey: 'moving',
  ns: 'ns', nsHalf: 'ns', tape: 'tape', cone: 'tape',
};

/** Dybden på støttebeina til frittstående paneler (barrikade, vegger): 0,4 m, like i 2D og 3D. 0 for andre. */
export const PANEL_FEET = 0.4;
export const feetDepth = (item) => (CATALOG[item?.type]?.panel && item.type !== 'net' ? PANEL_FEET : 0);

/** Lokalt fotavtrykk (rektangel) for vanlige objekter. Tiltet NS og NS uten stativ har bare platen. */
export function localFootprint(item) {
  const c = CATALOG[item.type];
  let { w, d } = dims(item);
  if (c?.figure && (item.parent || item.noStand || item.tilt)) {
    const span = boardSpan(item);
    if (item.parent || item.noStand) { w = span; d = 0.03; } else w = Math.max(w, span);
  }
  const hw = w / 2, hd = d / 2;
  return [{ x: -hw, y: -hd }, { x: hw, y: -hd }, { x: hw, y: hd }, { x: -hw, y: hd }];
}

/** Lokale festepunkter (for snapping) for vanlige objekter. */
export function localAnchors(item) {
  const c = CATALOG[item.type];
  if (!c || c.kind === 'line') return [];
  const pts = [{ x: 0, y: 0, k: 'center' }];
  if (c.noFootprint || c.centerOnly) return pts;
  const f = localFootprint(item), hw = f[1].x, hd = f[2].y;
  if (c.panel) {
    // Paneler kobles ende mot ende langs senterlinjen, og hjørnene kan brukes mot andre flater.
    pts.push({ x: -hw, y: 0, k: 'end' }, { x: hw, y: 0, k: 'end' });
  }
  pts.push({ x: -hw, y: -hd, k: 'corner' }, { x: hw, y: -hd, k: 'corner' }, { x: hw, y: hd, k: 'corner' }, { x: -hw, y: hd, k: 'corner' });
  pts.push({ x: 0, y: -hd, k: 'mid' }, { x: hw, y: 0, k: 'mid' }, { x: 0, y: hd, k: 'mid' }, { x: -hw, y: 0, k: 'mid' });
  return pts;
}
