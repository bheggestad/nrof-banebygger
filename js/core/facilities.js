// Innebygd banemal (faste ting på en bane). Vises i banemalbiblioteket bare når klubben ikke har lagret egne banemaler; brukes også av eksempelstagen og import.
import { bermSection } from './site.js';

/**
 * Skisse av Ulven bane 11B (etter bilde av banen): grønnmalt trekasse med hvite holdernumre,
 * betonggrøft og bakvegg bak kassen, og høy grusvoll bak og på sidene. Kontroller målene lokalt.
 */
export function ulven11B(width = 30, depth = 25, { trench = 2.25 } = {}) {
  const trackD = 0.5, trackH = 0.9;
  const berm = bermSection(4);
  const r = Math.min(3, width / 7, depth / 7), side = depth * 0.67;
  const q = (p0, c, p1) => Array.from({ length: 7 }, (_, i) => { const t = i / 6; return { x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * c.x + t * t * p1.x, y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * c.y + t * t * p1.y }; });
  const round = (p) => ({ x: Math.round(p.x * 100) / 100 || 0, y: Math.round(p.y * 100) / 100 || 0 });
  // Kassens linje med avrundede hjørner. Vollen bygges langs samme linje (samme hjørner).
  const path = (o) => [{ x: -o, y: depth }, ...q({ x: -o, y: r }, { x: -o, y: -o }, { x: r, y: -o }).slice(1), ...q({ x: width - r, y: -o }, { x: width + o, y: -o }, { x: width + o, y: r }), { x: width + o, y: side }].map(round);
  return {
    site: { width, depth },
    items: [
      { id: 'f11b_track', type: 'holderTrack', label: 'Trekasse', note: '', locked: true, layer: 'facility', points: path(0), closed: false, d: trackD, h: trackH, trench, numStart: 1, numSpacing: 2,
        // Bakvegg 0,7 m; vollen bygger mot bakveggen: 2 m flatt parti (her står ofte stål), så skråning opp til 4 m.
        bermMode: 'wall', bermShelf: 2, bermH: berm.h, bermTop: berm.top },
    ],
  };
}

export const BUILTIN_FACILITIES = [{ id: 'builtin:ulven11b', name: 'Ulven 11B (innebygd skisse)', site_name: 'Ulven', range_name: '11B', description: 'Grønn trekasse (0,5 × 0,9 m) med nummererte blinkholdere hver 2. meter, betonggrøft (2,25 m) og bakvegg (0,7 m). Vollen bygger mot bakveggen med 2 m flatt parti før den stiger til ca. 4 m. Kontroller mål mot banen.', builtin: true }];
