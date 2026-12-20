// Egne strekikoner i stedet for emojier. Emojier ser ulike ut fra maskin til maskin (og noen er lilla i Windows);
// disse tegnes med tekstfargen (currentColor), så de får appens farger overalt.
// Teksten i koden kan fortsatt skrives med emojien (f.eks. '🖨 Skriv ut'); iconize() bytter den ut med ikonet.

const P = {
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  library: '<path d="M4 4h4v16H4zM10 4h4v16h-4z"/><path d="M15.6 5.4l3.6-1 3.3 14.7-3.6 1z"/>',
  file: '<path d="M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h7"/>',
  save: '<path d="M5 3h11l4 4v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M8 3v5h7V3M7 21v-7h10v7"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  ruler: '<rect x="2" y="8" width="20" height="8" rx="1"/><path d="M6 8v3M10 8v4M14 8v3M18 8v4"/>',
  magnet: '<path d="M4 3v9a8 8 0 0 0 16 0V3h-5v9a3 3 0 0 1-6 0V3z"/><path d="M4 7.5h5M15 7.5h5"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-20 12 12)"/>',
  down: '<path d="M12 3v13M6 10l6 6 6-6M4 21h16"/>',
  up: '<path d="M12 21V8M6 14l6-6 6 6M4 3h16"/>',
  tag: '<path d="M3 3h8l10 10-8 8L3 11z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  camera: '<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="4"/>',
  wall: '<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 9.3h18M3 14.7h18M9 4v5.3M15 4v5.3M6 9.3v5.4M12 9.3v5.4M18 9.3v5.4M9 14.7V20M15 14.7V20"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.8"/>',
  pencil: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3"/>',
  phone: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
  monitor: '<rect x="2" y="4" width="20" height="13" rx="1"/><path d="M8 21h8M12 17v4"/>',
  trash: '<path d="M4 7h16M10 3h4M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M10 11v6M14 11v6"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
};

const EMOJI = {
  '📂': 'folder', '📚': 'library', '📄': 'file', '💾': 'save', '🖨': 'print', '👤': 'user', '⚙': 'gear', '📏': 'ruler',
  '🧲': 'magnet', '👁': 'eye', '🛰': 'orbit', '⬇': 'down', '⬆': 'up', '🏷': 'tag', '📷': 'camera', '🧱': 'wall',
  '🔒': 'lock', '🔓': 'unlock', '✏': 'pencil', '📱': 'phone', '🖥': 'monitor', '🗑': 'trash', '🏗': 'map',
};
const KEYS = Object.keys(EMOJI).join('|');
const HAS = new RegExp(`(?:${KEYS})`, 'u');
// Emojien, eventuell variantvelger (U+FE0F) og ett mellomrom etter (avstanden står i CSS).
const SPLIT = new RegExp(`(${KEYS})\\uFE0F? ?`, 'gu');

/** SVG-ikonet som tekst (til html-strenger). */
export function icon(name) {
  return `<svg class="ico ico-${name}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[name] || ''}</svg>`;
}

export const hasEmoji = (s) => HAS.test(String(s ?? ''));

const SKIP = /^(SCRIPT|STYLE|TEXTAREA|OPTION|TITLE|INPUT|SELECT)$/;

/** Bytter emojiene i teksten under root med ikonene. Trygg å kjøre flere ganger. */
export function iconize(root) {
  if (!root || typeof document === 'undefined') return root;
  const nodes = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (SKIP.test(n.parentNode?.nodeName || '') || n.parentNode?.closest?.('svg') ? NodeFilter.FILTER_REJECT : HAS.test(n.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP),
  });
  for (let n = walk.nextNode(); n; n = walk.nextNode()) nodes.push(n);
  for (const n of nodes) {
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const m of n.data.matchAll(SPLIT)) {
      if (m.index > last) frag.append(n.data.slice(last, m.index));
      const t = document.createElement('template');
      t.innerHTML = icon(EMOJI[m[1]]);
      frag.append(t.content.firstChild);
      last = m.index + m[0].length;
    }
    if (last < n.data.length) frag.append(n.data.slice(last));
    n.replaceWith(frag);
  }
  return root;
}

/** Setter teksten i et element og bytter emojiene med ikoner. */
export function setText(el, text) {
  el.textContent = text;
  if (hasEmoji(text)) iconize(el);
  return el;
}
