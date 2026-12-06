// Eksempelstage: kombiøvelse på Ulven 11B-skissen. Brukes i Hjelp og til visuell testing.
import { newStage, makeItem } from '../core/stage.js';
import { normAngle } from '../core/geometry.js';
import { ulven11B } from '../ui/library.js';

export function demoStage() {
  const s = newStage({ mode: 'combined' });
  Object.assign(s.meta, { title: 'Eksempel – Barrikade og vindu', stageNo: '1', facility: 'Ulven', range: '11B', description: 'Eksempel på en kombiøvelse: rifle fra barrikaden, pistol gjennom vinduet.', tags: ['eksempel', 'kombinert'] });
  const fac = ulven11B(30, 25);
  s.items.push(...fac.items);
  s.site.width = fac.site.width; s.site.depth = fac.site.depth;
  s.facility = { id: 'builtin:ulven11b', name: 'Ulven 11B (innebygd skisse)', revision: 0 };
  const add = (type, x, y, extra = {}) => { const o = makeItem(s, type, { x, y }, extra); s.items.push(o); return o; };
  const start = add('start', 15, 22.5, { rot: 180 });
  const face = (x, y) => normAngle(Math.atan2(-(start.x - x), start.y - y) * 180 / Math.PI);
  add('ao', 0, 0, { points: [{ x: 8, y: 17 }, { x: 22, y: 17 }, { x: 22, y: 24 }, { x: 8, y: 24 }] });
  add('left', 3, 21, { rot: 0 });
  add('right', 27, 21, { rot: 0 });
  add('barricade', 11, 17.6, { rot: 0, openings: ['b', 'e'] });
  add('wallWindow', 19.5, 17.6, { rot: 0 });
  add('wall', 22.6, 17.6, { rot: 0 });
  add('barrel', 9, 19.5, { stack: 2 });
  const rifle = [];
  for (const x of [6, 9.5, 13, 17, 20.5, 24]) rifle.push(add('full', x, 0, { rot: face(x, 0), weapon: 'rifle' }));
  const ns = makeItem(s, 'ns', { x: 0, y: 0 }, { parent: rifle[2].id, ox: 0.25 });
  s.items.push(ns);
  add('pop', 12, 6, { rot: face(12, 6), weapon: 'pistol' });
  add('plate', 15, 6, { rot: face(15, 6), weapon: 'pistol' });
  add('pop', 18, 6, { rot: face(18, 6), weapon: 'pistol' });
  add('half', 21.5, 8, { rot: face(21.5, 8), weapon: 'pistol' });
  add('tape', 0, 0, { points: [{ x: 6, y: 24 }, { x: 6, y: 13 }], tapeColor: 'red' });
  Object.assign(s.brief, {
    angles: 'Venstrebegrensning: rødt skilt V. Høyrebegrensning: rødt skilt H.\nAlle skudd skal gå i voll.',
    area: 'AO er avgrenset med lekter på bakken. Rifle skytes fra barrikaden (pålagte åpninger merket rødt). Pistol skytes gjennom vinduet.',
    signals: 'Start: pip fra timer.\nSlutt: siste skudd.',
    start: 'Stående i startruten, hendene ned langs siden.',
    weapon: 'Rifle ladd og sikret i hendene. Pistol halvladd i hylster.',
    sequence: 'Rifle før pistol. Rifla sikres og legges i tønna før pistol trekkes.',
  });
  s.rules.magsRifle = 2; s.rules.magsPistol = 2;
  return s;
}
