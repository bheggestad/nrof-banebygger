// Baneoppsett: voll rundt baneområdet som rett voll, L-form eller hestesko.
// Vollen er et vanlig, låst anleggsobjekt (gen: 'site') og lages på nytt når størrelse eller type endres.

export const LAYOUTS = [
  ['none', 'Ingen voll'],
  ['straight', 'Rett – voll bak'],
  ['L-left', 'L – voll bak og til venstre'],
  ['L-right', 'L – voll bak og til høyre'],
  ['U', 'Hestesko – voll bak og på begge sider'],
];

/** Tverrsnitt ut fra høyden: skråninger 1:1 og en topp på 40 % av høyden. */
export function bermSection(h) {
  const top = Math.max(0.5, Math.round(h * 0.4 * 10) / 10);
  return { h, top, d: Math.round((top + 2 * h) * 10) / 10 };
}

/** Voller for baneområdet. Vollfoten ligger langs kanten av baneområdet (bak og på sidene). */
export function siteBerms(site) {
  const layout = site.layout || 'none';
  if (layout === 'none') return [];
  const W = site.width, D = site.depth;
  const { h, top, d } = bermSection(site.bermH || 3);
  const off = d / 2;
  const L = layout === 'L-left' || layout === 'U', R = layout === 'L-right' || layout === 'U';
  const pts = [];
  if (L) pts.push({ x: -off, y: D });
  pts.push({ x: -off, y: -off }, { x: W + off, y: -off });
  if (R) pts.push({ x: W + off, y: D });
  return [{ id: 'site_berm', type: 'berm', label: 'Voll', note: '', locked: true, layer: 'facility', gen: 'site', points: pts, closed: false, d, h, top }];
}

/** Legger inn (eller fjerner) den genererte vollen i en stage. Kalles inne i store.mutate. */
export function applySite(s) {
  s.items = s.items.filter((o) => o.gen !== 'site');
  const berms = siteBerms(s.site);
  s.items.unshift(...berms);
  return berms.length;
}

/** Har stagen et anleggslag fra en mal (ikke generert voll)? */
export const hasTemplateLayer = (s) => s.items.some((o) => o.layer === 'facility' && o.gen !== 'site');
