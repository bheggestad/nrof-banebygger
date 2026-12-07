// Innebygde anleggsmaler (faste ting på en bane). Brukes av anleggsmal-dialogen, eksempelstagen og import.
import { bermSection } from './site.js';
import { BACK_T } from './track.js';

/**
 * Skisse av Ulven bane 11B (etter bilde av banen): grønnmalt trekasse med hvite holdernumre,
 * betonggrøft og bakvegg bak kassen, og høy grusvoll bak og på sidene. Kontroller målene lokalt.
 */
export function ulven11B(width = 30, depth = 25, { trench = 2.25 } = {}) {
  const trackD = 0.5, trackH = 0.9;
  const berm = bermSection(4);
  const pad = trackD / 2 + trench + BACK_T + berm.d / 2; // vollfoten ligger inntil bakveggen
  const r = Math.min(3, width / 7, depth / 7), side = depth * 0.67;
  const q = (p0, c, p1) => Array.from({ length: 7 }, (_, i) => { const t = i / 6; return { x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x, y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y }; });
  const round = (p) => ({ x: Math.round(p.x * 100) / 100 || 0, y: Math.round(p.y * 100) / 100 || 0 });
  // Samme avrundede hjørner for trekasse og voll (vollen følger kassen i fast avstand).
  const path = (o) => [{ x: -o, y: depth }, ...q({ x: -o, y: r }, { x: -o, y: -o }, { x: r, y: -o }).slice(1), ...q({ x: width - r, y: -o }, { x: width + o, y: -o }, { x: width + o, y: r }), { x: width + o, y: side }].map(round);
  return {
    site: { width, depth },
    items: [
      { id: 'f11b_berm', type: 'berm', label: 'Voll', note: '', locked: true, layer: 'facility', points: path(pad), closed: false, d: berm.d, h: berm.h, top: berm.top },
      { id: 'f11b_track', type: 'holderTrack', label: 'Trekasse', note: '', locked: true, layer: 'facility', points: path(0), closed: false, d: trackD, h: trackH, trench, numStart: 1, numSpacing: 2 },
    ],
  };
}

export const BUILTIN_FACILITIES = [{ id: 'builtin:ulven11b', name: 'Ulven 11B (innebygd skisse)', description: 'Grønn trekasse (0,5 × 0,9 m) med nummererte blinkholdere hver 2. meter, betonggrøft og bakvegg, og ca. 4 m høy grusvoll bak og på sidene. Kontroller mål mot banen.', builtin: true }];
