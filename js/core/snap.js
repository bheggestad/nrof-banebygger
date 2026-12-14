// Felles snappingmotor for 2D og 3D. Alt regnes i banekoordinater (meter);
// toleransen er i skjermpiksler via en project()-funksjon som hver visning leverer.
import { worldAnchors, worldEdges, pose } from './stage.js';
import { closestOnSegment, dist, constrain45 } from './geometry.js';
import { CATALOG, dims } from './catalog.js';
import { toWorld } from './geometry.js';
import { trackParts, band } from './track.js';

export const SNAP_DEFAULTS = { nodes: true, edges: true, grid: true, angle: true };

export class Snapper {
  constructor(opts = {}) {
    this.opts = { ...SNAP_DEFAULTS, ...opts };
    this.nodes = [];
    this.edges = [];
    this.gridStep = 1;
    this.key = '';
  }

  /** Bygger snappunkter fra stagen. ignore = sett med objekt-ID som ikke skal snappe mot seg selv. */
  build(stage, ignore = new Set()) {
    this.nodes = [];
    this.edges = [];
    this.gridStep = stage.site?.gridStep || 1;
    for (const o of stage.items) {
      if (ignore.has(o.id) || (o.parent && ignore.has(o.parent))) continue;
      if (CATALOG[o.type]?.noFootprint) continue;
      for (const a of worldAnchors(stage, o)) this.nodes.push({ x: a.x, y: a.y, k: a.k, owner: o.id });
      for (const [a, b] of worldEdges(stage, o)) this.edges.push({ a, b, owner: o.id });
      // Paneler: også ytterkantene av forsiden, slik at vegger kan legges inntil hverandre.
      if (CATALOG[o.type]?.panel) {
        const p = pose(stage, o), { w, d } = dims(o);
        for (const y of [-d / 2, d / 2]) this.edges.push({ a: toWorld(p, { x: -w / 2, y }), b: toWorld(p, { x: w / 2, y }), owner: o.id });
      }
      // Trekasse, voll o.l.: også yttersidene og hjørnene, slik at en vegg kan settes helt inntil (ingen glipe).
      for (const poly of faceOutlines(o)) {
        poly.forEach((a, i) => {
          this.nodes.push({ x: a.x, y: a.y, k: 'corner', owner: o.id });
          const b = poly[(i + 1) % poly.length];
          if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-6) this.edges.push({ a, b, owner: o.id });
        });
      }
    }
    return this;
  }

  /**
   * Snapper et punkt. ctx: { project(p)->{x,y}|null, cursor: {x,y} (px), tolNode, tolEdge, tolGrid, from, shift, noGrid }
   * Returnerer { p, kind, owner } – kind er null når ingenting traff.
   */
  point(p, ctx) {
    const project = ctx.project;
    let q = p;
    if (ctx.shift && ctx.from && this.opts.angle) q = constrain45(ctx.from, p);
    const cur = ctx.shift && ctx.from ? project(q) : (ctx.cursor || project(q));
    if (!cur) return { p: q, kind: null };
    const tolNode = ctx.tolNode ?? 12, tolEdge = ctx.tolEdge ?? 9, tolGrid = ctx.tolGrid ?? 7;
    let best = null, bestD = Infinity;
    if (this.opts.nodes) {
      for (const n of this.nodes) {
        const s = project(n);
        if (!s) continue;
        const d = Math.hypot(s.x - cur.x, s.y - cur.y);
        // Noder foretrekkes framfor midtpunkter ved lik avstand; ved flytting foretrekkes samme type punkt
        // (hjørne mot hjørne, ende mot ende), slik at tynne vegger ikke låser seg forskjøvet en halv tykkelse.
        const w = d + (ctx.prefer ? (cat(n.k) === cat(ctx.prefer) ? 0 : 1.5) : n.k === 'mid' ? 1.5 : 0);
        if (d <= tolNode && w < bestD) { bestD = w; best = { p: { x: n.x, y: n.y }, kind: n.k === 'mid' || n.k === 'holder' ? n.k : 'node', k: n.k, owner: n.owner }; }
      }
      if (best) return best;
    }
    if (this.opts.edges) {
      for (const e of this.edges) {
        const c = closestOnSegment(q, e.a, e.b).point;
        const s = project(c);
        if (!s) continue;
        const d = Math.hypot(s.x - cur.x, s.y - cur.y);
        if (d <= tolEdge && d < bestD) { bestD = d; best = { p: c, kind: 'edge', owner: e.owner, edge: e }; }
      }
      if (best) {
        // Kryss mellom to kanter nær markøren er et sterkere punkt enn kanten alene.
        const x = this.#intersection(best, q, project, cur, tolEdge);
        return x || best;
      }
    }
    if (this.opts.grid && !ctx.noGrid) {
      const g = this.gridStep;
      const c = { x: Math.round(q.x / g) * g, y: Math.round(q.y / g) * g };
      const s = project(c);
      if (s && Math.hypot(s.x - cur.x, s.y - cur.y) <= tolGrid) return { p: c, kind: 'grid' };
    }
    return { p: q, kind: null };
  }

  #intersection(hit, q, project, cur, tol) {
    const e1 = hit.edge;
    for (const e2 of this.edges) {
      if (e2 === e1) continue;
      const x = segX(e1.a, e1.b, e2.a, e2.b);
      if (!x) continue;
      const s = project(x);
      if (s && Math.hypot(s.x - cur.x, s.y - cur.y) <= tol) return { p: x, kind: 'node', owner: e2.owner };
    }
    return null;
  }

  /**
   * Snapper et objekt som flyttes: prøver alle objektets egne festepunkter mot målene
   * og velger forskyvningen med kortest skjermavstand. Rutenett brukes bare for senterpunktet.
   */
  move(anchors, centerPt, project, opts = {}) {
    let best = null, bestD = Infinity;
    const saveGrid = this.opts.grid;
    this.opts.grid = false;
    for (const a of anchors) {
      const r = this.point(a, { project, tolNode: opts.tolNode ?? 11, tolEdge: opts.tolEdge ?? 8, prefer: a.k });
      if (!r.kind) continue;
      const sa = project(a), sr = project(r.p);
      if (!sa || !sr) continue;
      const mismatch = r.k && a.k && cat(r.k) !== cat(a.k) ? 1.5 : 0;
      const d = Math.hypot(sa.x - sr.x, sa.y - sr.y) + (r.kind === 'edge' ? 2 : 0) + mismatch;
      if (d < bestD) { bestD = d; best = { dx: r.p.x - a.x, dy: r.p.y - a.y, kind: r.kind, at: r.p }; }
    }
    this.opts.grid = saveGrid;
    if (best) return best;
    if (this.opts.grid && centerPt) {
      const g = this.gridStep;
      const c = { x: Math.round(centerPt.x / g) * g, y: Math.round(centerPt.y / g) * g };
      const s = project(c), s0 = project(centerPt);
      if (s && s0 && Math.hypot(s.x - s0.x, s.y - s0.y) <= (opts.tolGrid ?? 7)) return { dx: c.x - centerPt.x, dy: c.y - centerPt.y, kind: 'grid', at: c };
    }
    return { dx: 0, dy: 0, kind: null };
  }
}

// Punktkategorier: ende og midt på kortside er samme sted på paneler; linjenoder regnes som hjørner.
// Blinkholdere regnes som senterpunkt, så et mål snapper med midten ned i holderen.
const cat = (k) => (k === 'end' || k === 'mid' ? 'mid' : k === 'center' || k === 'holder' ? 'center' : 'corner');

function segX(a, b, c, d) {
  const r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y };
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den;
  const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: a.x + r.x * t, y: a.y + r.y * t };
}

/** Yttersidene av en bred linje (trekasse med grøft og bakvegg, voll) som polygoner. */
export function faceOutlines(o) {
  const c = CATALOG[o.type];
  if (!o.points || o.points.length < 2 || !c?.solid) return [];
  if (o.type === 'holderTrack') return trackParts(o).filter((p) => p.kind !== 'trench').map((p) => p.poly);
  const d = dims(o).d || 0;
  return d > 0.02 ? [band(o.points, d / 2, -d / 2, !!o.closed)] : [];
}

export const snapLabel = { node: 'Node', mid: 'Midtpunkt', edge: 'Kant', grid: 'Rutenett', holder: 'Blinkholder' };
export { dist };
