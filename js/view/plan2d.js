// 2D-plan: ortografisk visning rett ovenfra. viewBox er i meter med lik skala i x og y,
// og fotavtrykkene tegnes fra samme mål som 3D-modellene. Ikoner er lesbare markører i tillegg.
import { CATALOG, dims, iconOf, localFootprint, figureBoard, variantKey, variantOf, fillOf, feetDepth } from '../core/catalog.js';
import { pose, worldFootprint, worldAnchors, hitTest, moveItem, center, segmentsOf, overlayOffset, elevation, supportOf, extentPoints, linkRopes, labelShown } from '../core/stage.js';
import { clamp, dist, toWorld, normAngle, DEG, polylineLength, bounds, closestOnSegment, pointAlong } from '../core/geometry.js';
import { panelOpenings, barricadeIcon } from '../core/shapes.js';
import { FIG_COLORS, BOARD_Z } from '../core/figures.js';
import { trackParts, holderPositions, holderList, trackProject, trackLength, mountPoint, fencePosts, spreadHolders, trackBerm, frontSign, band, offsetPolyline } from '../core/track.js';
import { snapLabel } from '../core/snap.js';
import { esc } from '../ui/dom.js';

const NS = 'http://www.w3.org/2000/svg';

export class Plan2D {
  constructor(host, store, editor) {
    this.host = host;
    this.store = store;
    this.editor = editor; // felles: snapper, verktøy, statuslinje
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'plan2d');
    this.svg.setAttribute('tabindex', '0');
    this.svg.setAttribute('aria-label', 'Baneskisse sett ovenfra');
    this.svg.innerHTML = '<g class="content"></g><g class="overlay"></g>';
    host.append(this.svg);
    this.hint = document.createElement('div');
    this.hint.className = 'empty-hint';
    this.hint.hidden = true;
    this.hint.innerHTML = '<strong>Tom stage</strong>Dra mål, NS og hindringer inn fra paletten til venstre – eller klikk et objekt og deretter i skissen. Linjer som AO og sperrebånd tegnes med klikk og avsluttes med dobbeltklikk.<br>Banestørrelse og voll: Stage-fanen → Bane.';
    host.append(this.hint);
    this.content = this.svg.querySelector('.content');
    this.overlay = this.svg.querySelector('.overlay');
    this.view = { cx: 15, cy: 15, scale: 20 };
    this.g = null; // pågående gest
    this.hover = null; // { p, snap }
    this.vertexSel = null; // { id, i }
    this.box = null;
    this.spaceDown = false;
    this.#bind();
    new ResizeObserver(() => this.#applyView()).observe(host);
    store.addEventListener('change', () => this.render());
    store.addEventListener('select', () => { this.vertexSel = null; this.render(); });
  }

  // ---------- Koordinater ----------
  get size() { const r = this.svg.getBoundingClientRect(); return { w: r.width || 800, h: r.height || 500, left: r.left, top: r.top }; }
  #origin() { const { w, h } = this.size; return { x: this.view.cx - w / 2 / this.view.scale, y: this.view.cy - h / 2 / this.view.scale }; }
  /** Banepunkt → lokale piksler i SVG-elementet (brukes av snapping). */
  project = (p) => { const o = this.#origin(); return { x: (p.x - o.x) * this.view.scale, y: (p.y - o.y) * this.view.scale }; };
  toWorld(e) { const { left, top } = this.size; const o = this.#origin(); return { x: o.x + (e.clientX - left) / this.view.scale, y: o.y + (e.clientY - top) / this.view.scale }; }
  cursorPx(e) { const { left, top } = this.size; return { x: e.clientX - left, y: e.clientY - top }; }
  px(n) { return n / this.view.scale; } // piksler → meter

  #applyView() {
    const { w, h } = this.size, o = this.#origin();
    this.svg.setAttribute('viewBox', `${o.x} ${o.y} ${w / this.view.scale} ${h / this.view.scale}`);
    this.renderOverlay();
  }

  fit() {
    const s = this.store.stage;
    const pts = [{ x: 0, y: 0 }, { x: s.site.width, y: s.site.depth }];
    for (const o of s.items) pts.push(...extentPoints(s, o));
    const b = bounds(pts);
    const pad = 2;
    const { w, h } = this.size;
    this.view.cx = (b.minX + b.maxX) / 2;
    this.view.cy = (b.minY + b.maxY) / 2;
    this.view.scale = clamp(Math.min(w / (b.maxX - b.minX + 2 * pad), h / (b.maxY - b.minY + 2 * pad)), 1, 400);
    this.render();
  }
  zoom(f, at) {
    const before = at ? this.toWorld(at) : { x: this.view.cx, y: this.view.cy };
    this.view.scale = clamp(this.view.scale * f, 1, 400);
    if (at) { const after = this.toWorld(at); this.view.cx += before.x - after.x; this.view.cy += before.y - after.y; }
    this.render();
  }

  /** Symbolstørrelse i meter: følger baneområdet, men aldri mindre enn ca. 22 px på skjermen. */
  iconSize() { const s = this.store.stage, k = s.view?.symbolScale || 1; return Math.max(k * clamp(Math.max(s.site.width, s.site.depth) / 32, 0.35, 3), this.px(22 * k)); }

  // ---------- Tegning ----------
  render() {
    const s = this.store.stage;
    const sel = this.store.selection;
    const out = [];
    out.push(this.#siteSvg(s));
    const order = (o) => (o.type === 'berm' ? 0 : o.layer === 'facility' ? 1 : o.type === 'ao' ? 2 : o.points ? 3 : CATALOG[o.type]?.noShoot && o.parent ? 5 : 4);
    // Utskrift uten voll: vollene og vollen bak trekassen tegnes ikke.
    const items = s.items.filter((o) => !(this.noBerm && o.type === 'berm')).sort((a, b) => order(a) - order(b));
    for (const o of items) out.push(o.points ? this.#lineSvg(o, sel.has(o.id)) : this.#objectSvg(s, o, sel.has(o.id)));
    // Snorer fra popper (utløser) til bevegelige mål, f.eks. Mikke Mus-svinger.
    for (const r of linkRopes(s)) out.push(`<g class="rope" pointer-events="none"><path d="M${r.a.x} ${r.a.y}Q${(r.a.x + r.b.x) / 2 + (r.b.y - r.a.y) * .08} ${(r.a.y + r.b.y) / 2 - (r.b.x - r.a.x) * .08} ${r.b.x} ${r.b.y}" fill="none" stroke="#f7f5ee" stroke-width="${this.px(3.2)}"/><path d="M${r.a.x} ${r.a.y}Q${(r.a.x + r.b.x) / 2 + (r.b.y - r.a.y) * .08} ${(r.a.y + r.b.y) / 2 - (r.b.x - r.a.x) * .08} ${r.b.x} ${r.b.y}" fill="none" stroke="#6b5a3a" stroke-width="${this.px(1.4)}" stroke-dasharray="${this.px(5)} ${this.px(3)}"/><circle cx="${r.b.x}" cy="${r.b.y}" r="${this.px(2.5)}" fill="#6b5a3a"/></g>`);
    out.push(this.#guardLinks(s, sel));
    // Holdernumrene tegnes over målene, som numrene som står malt rett under figurene på trekassen.
    for (const o of items) if (o.points && CATALOG[o.type]?.supports) out.push(this.#holderNumbers(o));
    // Navnene: først de som står fast (linjer og navn som er dratt for hånd), så resten – som flyttes
    // automatisk til en ledig plass når de ville ha overlappet et annet navn eller symbol.
    // Holdernumrene på trekassen telles som navn som står fast, så målnavnene ikke legges oppå dem.
    const lbl = { placed: items.filter((o) => o.points && CATALOG[o.type]?.supports).flatMap((o) => this.#holderNumberBoxes(o)), obstacles: this.#iconBoxes(s, items) };
    this.autoLbl = new Map();
    const fixed = (o) => !!(o.points || o.labelDx || o.labelDy || o.parent);
    for (const o of items) if (fixed(o)) out.push(this.#labelSvg(s, o, sel.has(o.id), lbl));
    for (const o of items) if (!fixed(o)) out.push(this.#labelSvg(s, o, sel.has(o.id), lbl));
    this.content.innerHTML = out.join('');
    this.#applyView();
  }

  #siteSvg(s) {
    const { width: W, depth: D, gridStep, showGrid } = s.site;
    const p = this.px(1);
    let g = `<rect x="0" y="0" width="${W}" height="${D}" fill="#f7f8f3" stroke="#b7c3bd" stroke-width="${p}" stroke-dasharray="${4 * p} ${3 * p}"/>`;
    if (showGrid) {
      const step = gridStep || 1;
      const lines = [];
      const x0 = Math.floor(-10 / step) * step, x1 = W + 10, y0 = Math.floor(-10 / step) * step, y1 = D + 10;
      const major = Math.max(1, Math.round(5 / step));
      for (let x = x0, i = Math.round(x0 / step); x <= x1; x += step, i++) lines.push(`<path d="M${x} ${y0}V${y1}" stroke="${i % major ? '#e6ebe6' : '#cfd8d2'}" stroke-width="${p}"/>`);
      for (let y = y0, i = Math.round(y0 / step); y <= y1; y += step, i++) lines.push(`<path d="M${x0} ${y}H${x1}" stroke="${i % major ? '#e6ebe6' : '#cfd8d2'}" stroke-width="${p}"/>`);
      g = `<g pointer-events="none">${lines.join('')}</g>` + g;
      const fs = 11 * p, labels = [];
      for (let x = 0; x <= W + 1e-6; x += step * major) labels.push(`<text x="${x}" y="${-4 * p}" font-size="${fs}" text-anchor="middle" fill="#6d7b6e">${round(x)}</text>`);
      for (let y = 0; y <= D + 1e-6; y += step * major) labels.push(`<text x="${-5 * p}" y="${y + fs / 3}" font-size="${fs}" text-anchor="end" fill="#6d7b6e">${round(y)}</text>`);
      g += `<g pointer-events="none" class="axis">${labels.join('')}</g>`;
    }
    return `<g class="site" data-bg="1">${g}</g>`;
  }

  #lineSvg(o, selected) {
    const c = CATALOG[o.type];
    const { d, top } = dims(o);
    const pts = o.points.map((p) => `${p.x},${p.y}`).join(' ');
    const tag = o.closed ? 'polygon' : 'polyline';
    const p = this.px(1);
    let body = '';
    if (o.type === 'holderTrack') {
      body += this.#trackSvg(o);
    } else if (c.fence) {
      // Alpingjerdevegg: nettet som en farget strek med lyse masker, stolpene som prikker.
      const col = o.fenceColor === 'black' ? '#1e1f20' : '#f26a1b', w = Math.max(d, 4 * p);
      body += `<${tag} points="${pts}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linejoin="round"/><${tag} points="${pts}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="${w * .35}" stroke-dasharray="${3 * p} ${3 * p}" stroke-linejoin="round"/>`;
      for (const q of fencePosts(o)) body += `<circle cx="${q.x}" cy="${q.y}" r="${Math.max(.03, 2.6 * p)}" fill="#3a3d40" stroke="#fff" stroke-width="${p * .8}"/>`;
    } else if (c.solid) {
      // Vollen har runde ender og skjøter (som i 3D); vegger og lekter har rette ender.
      const cap = o.type === 'berm' ? 'round' : 'butt';
      body += `<${tag} points="${pts}" fill="none" stroke="${c.stroke}" stroke-width="${d + 2 * p}" stroke-linejoin="round" stroke-linecap="${cap}"/>`;
      body += `<${tag} points="${pts}" fill="none" stroke="${c.fillStroke}" stroke-width="${d}" stroke-linejoin="round" stroke-linecap="${cap}"/>`;
      if (o.type === 'berm' && top > 0) {
        body += `<${tag} points="${pts}" fill="none" stroke="#7d7a72" stroke-width="${(d + top) / 2}" stroke-linejoin="round" stroke-linecap="round" opacity=".55"/>`;
        body += `<${tag} points="${pts}" fill="none" stroke="#a9a59b" stroke-width="${top}" stroke-linejoin="round" stroke-linecap="round"/>`;
      }
    } else if (o.type === 'tape') {
      const [a, b] = o.tapeColor === 'yellow' ? ['#232323', '#ffdb25'] : ['#be292e', '#ffffff'];
      // Bare båndet i 2D: kjeglene og stolpene vises i 3D (de tar for mye plass i skissen).
      body += `<${tag} points="${pts}" fill="none" stroke="${a}" stroke-width="${5 * p}" stroke-linejoin="round"/><${tag} points="${pts}" fill="none" stroke="${b}" stroke-width="${5 * p}" stroke-dasharray="${8 * p} ${8 * p}"/>`;
    } else {
      const dash = c.dash ? `stroke-dasharray="${c.dash[0]} ${c.dash[1]}"` : '';
      const fill = o.closed && c.fillArea ? c.fillArea : 'none';
      body += `<${tag} points="${pts}" fill="${fill}" stroke="${c.stroke}" stroke-width="${(c.widthPx || 3) * p}" ${dash} stroke-linejoin="round" stroke-linecap="round"/>`;
      if (o.type === 'transport') body += this.#arrowSvg(o, c.stroke);
    }
    // Områder (AO) treffes bare på streken, slik at man kan klikke på det som ligger inne i dem.
    const hit = `<${tag} points="${pts}" fill="none" stroke="transparent" stroke-width="${Math.max(d, 14 * p)}" stroke-linecap="${o.type === 'berm' ? 'round' : 'butt'}" pointer-events="stroke"/>`;
    return `<g data-id="${esc(o.id)}" class="item line ${o.layer === 'facility' ? 'facility' : ''} ${selected ? 'sel' : ''}">${body}${hit}</g>`;
  }

  /** Trekasse sett ovenfra: forvegg (grønn), betonggrøft og bakvegg, med holderspor. */
  #trackSvg(o) {
    const p = this.px(1), { d } = dims(o);
    const fill = { front: '#3f6b3a', trench: '#cdc9be', back: '#55734e' };
    let s = '';
    // Vollen bak (under kassen i tegnerekkefølgen): flatt parti lyst, skråninger mørkere, stiplet linje der skråningen starter.
    const B = this.noBerm ? null : trackBerm(o);
    if (B) {
      const sg = frontSign(o), P = B.profile, poly = (q) => q.map((v) => `${v.x},${v.y}`).join(' ');
      const bands = [[P[1][0], P[2][0], '#b9b4a8'], [P[2][0], P[3][0], '#9b978d'], [P[3][0], P[4][0], '#aca89e'], [P[4][0], P[5][0], '#8b887f']];
      for (const [a, b, col] of bands) if (Math.abs(a - b) > 1e-3) s += `<polygon points="${poly(band(o.points, sg * a, sg * b))}" fill="${col}" stroke="${col}" stroke-width="${p * .6}" stroke-linejoin="miter"/>`;
      s += `<polyline points="${poly(offsetPolyline(o.points, sg * P[2][0]))}" fill="none" stroke="#6d695f" stroke-width="${p}" stroke-dasharray="${4 * p} ${3 * p}"/>`;
      s += `<polyline points="${poly(offsetPolyline(o.points, sg * P[3][0]))}" fill="none" stroke="#7a776e" stroke-width="${p * .8}"/>`;
    }
    for (const part of trackParts(o)) {
      s += `<polygon points="${part.poly.map((q) => `${q.x},${q.y}`).join(' ')}" fill="${fill[part.kind]}" stroke="#244222" stroke-width="${p}" stroke-linejoin="round"/>`;
    }
    // Holderne: små beslag på baksiden av forveggen, der staken står.
    const k = Math.min(.1, d * .3);
    for (const q of holderPositions(o)) {
      const bx = q.wx - q.nx * d / 2, by = q.wy - q.ny * d / 2;
      s += `<rect x="${bx - k / 2}" y="${by - k * .35}" width="${k}" height="${k * .7}" fill="#3a3f42" stroke="#17220f" stroke-width="${p * .6}" transform="rotate(${q.ang / DEG} ${bx} ${by})"/>`;
    }
    return s;
  }

  /** Hvite holdernumre på forkanten av trekassen. */
  #holderNumbers(o) {
    const p = this.px(1), { d } = dims(o);
    const fs = Math.max(d * .55, 11 * p);
    let s = '';
    for (const q of holderPositions(o)) {
      const off = d / 2 + fs * .55;
      s += `<text x="${q.wx + q.nx * off}" y="${q.wy + q.ny * off + fs * .35}" font-size="${fs}" font-weight="700" text-anchor="middle" fill="#fff" stroke="#244222" stroke-width="${2.5 * p}" paint-order="stroke">${q.n}</text>`;
    }
    return `<g class="holder-nums" pointer-events="none">${s}</g>`;
  }

  /** Plassen holdernumrene tar: [minX, minY, maxX, maxY]. */
  #holderNumberBoxes(o) {
    const p = this.px(1), { d } = dims(o), fs = Math.max(d * .55, 11 * p), off = d / 2 + fs * .55;
    return holderPositions(o).map((q) => {
      const x = q.wx + q.nx * off, y = q.wy + q.ny * off, hw = String(q.n).length * fs * .32 + fs * .1;
      return [x - hw, y - fs * .5, x + hw, y + fs * .5];
    });
  }

  /** Trafikkstolpe sett ovenfra: svart gummifot og oransje stolpe med ring. */
  /** Øvingsgranatkast sett ovenfra: rund/oval eller firkantet ring med midtfelt, «ØV» i midten. */
  #grenadeTop(o, w, d) {
    const p = this.px(1), rect = o.shape === 'rect', k = .32;
    const shape = (f, fill, stroke, sw, dash = '') => rect
      ? `<rect x="${-w * f / 2}" y="${-d * f / 2}" width="${w * f}" height="${d * f}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash}/>`
      : `<ellipse rx="${w * f / 2}" ry="${d * f / 2}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${dash}/>`;
    const fs = Math.max(Math.min(w, d) * .2, this.px(9));
    return shape(1, '#d9d0ae', '#947238', Math.min(w, d) * .06, '') + shape(.88, '#efe9d3', 'none', 0) + shape(k, '#d9d0ae', '#947238', 1.5 * p)
      + `<text y="${fs * .35}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="#6f5525">ØV</text>`;
  }

  /**
   * Mikke Mus sett ovenfra (samme oppbygging som 3D-modellen, nominelt 1,45 × 0,58 m): stativ med fire bein,
   * lagerhus, armene ut til de to røde platene (−x), vektstangen til loddet som hviler på trestolpen (+x, mot popperen).
   */
  #mickeyTop(w, d) {
    const p = this.px(1) * Math.min(1.45 / w, .58 / d), sw = (k) => Math.max(k, 1.4 * p);
    let s = `<g transform="scale(${w / 1.45} ${d / .58})">`;
    s += `<path d="M0 0L.58 .26M0 0L-.58 .26M0 0L.58 -.26M0 0L-.58 -.26" stroke="#8c9399" stroke-width="${sw(.045)}" stroke-linecap="round"/>`; // bein
    for (const [x, y] of [[.58, .26], [-.58, .26], [.58, -.26], [-.58, -.26]]) s += `<rect x="${x - .035}" y="${y - .035}" width=".07" height=".07" fill="#7d8388"/>`;
    s += `<rect x="-.08" y="-.08" width=".16" height=".16" fill="#b4b9be" stroke="#5f666c" stroke-width="${p}"/>`; // lagerhus
    s += `<path d="M0 .15L.66 0" stroke="#8c9399" stroke-width="${sw(.032)}" stroke-linecap="round"/>`; // vektstang
    s += `<rect x=".6" y="-.0225" width=".045" height=".045" fill="#c9a34a" stroke="#7c5f22" stroke-width="${p}"/>`; // trestolpe
    s += `<rect x=".61" y="-.055" width=".11" height=".11" rx=".02" fill="#eeeeea" stroke="#777" stroke-width="${p}"/><rect x=".7" y="-.05" width=".02" height=".1" fill="#e36a27"/>`; // lodd
    s += `<path d="M0 .15H-.5" stroke="#8c9399" stroke-width="${sw(.075)}"/><circle cy=".15" r=".085" fill="#b4b9be" stroke="#5f666c" stroke-width="${p}"/>`; // arm og nav
    for (const [cx, y] of [[-.53, .2], [-.42, .15]]) s += `<rect x="${cx - .15}" y="${y - Math.max(.012, 2.5 * p) / 2}" width=".3" height="${Math.max(.012, 2.5 * p)}" rx="${p}" fill="#d22b30" stroke="#8f1d1d" stroke-width="${.8 * p}"/>`; // platene (på høykant)
    return s + '</g>';
  }

  /** Mikke Mus: symbolet (som i paletten) når skissen er zoomet ut, tegningen ovenfra når den er zoomet inn. */
  /** Tegnes objektet som symbol i 2D? Begrensningsskiltene vises alltid som (større) symbol, uten fotavtrykk. */
  #showsIcon(o, w, d) { const c = CATALOG[o.type]; return !!c.signOnly || this.#iconZoom(o, w, d) || (!c.panel && !c.topView && Math.max(w, d) < this.iconSize() * 1.5); }
  /** Begrensningsskiltene: 1,4 × vanlig symbol, men aldri mindre enn skiltplatens ekte bredde (platen er 36 av 100 enheter i symbolet). */
  #iconK(o) {
    if (CATALOG[o.type]?.signOnly) return Math.max(1.4, (dims(o).w / 36) / (this.iconSize() / 100));
    // Skytebukken tegnes litt mindre enn andre symboler, men ikke smalere enn den er (symbolet er 84 av 100 enheter bredt).
    if (o.type === 'bench') return Math.min(1, Math.max(.75, dims(o).w / (this.iconSize() * .84)));
    return 1;
  }
  /** Barrikadesymbolet (78 × 83 enheter): 1,3 × bredden over støttebeina, men aldri mindre enn 1,3 × et vanlig symbol. */
  #barrK(o) { return 1.3 * Math.max((dims(o).w * .8 + .07) / 78, this.iconSize() * .9 / 100); }
  #iconZoom(o, w, d) { return o.type === 'mickey' && Math.max(w, d) < this.iconSize() * 2.4; }

  #coneTop(w) {
    const k = Math.max(1, this.px(14) / w), W = w * k, r = .055 * k;
    return `<rect x="${-W / 2}" y="${-W / 2}" width="${W}" height="${W}" rx="${W * .08}" fill="#1d1f21"/><rect x="${-W * .35}" y="${-W * .35}" width="${W * .7}" height="${W * .7}" rx="${W * .06}" fill="#303336"/><circle r="${r}" fill="#e4492b" stroke="#f3d21b" stroke-width="${r * .35}"/><circle r="${r * .45}" fill="none" stroke="#9b2c17" stroke-width="${r * .22}"/>`;
  }

  /** Bil sett ovenfra, etter modell. Front = lokal +y. */
  #carTop(o, w, d) {
    const m = variantKey(o);
    return m === 'volvo240' ? this.#volvoTop(w, d) : m === 'gwagen' ? this.#gwagenTop(w, d) : this.#amarokTop(w, d, !o.noCanopy);
  }

  /** Volvo 240 stasjonsvogn sett ovenfra (nominelt 1,71 × 4,79 m). */
  #volvoTop(w, d) {
    const P = (pts) => 'M' + pts.map(([x, y]) => `${x} ${y}`).join('L') + 'Z';
    const p = this.px(1) * Math.min(1.71 / w, 4.79 / d), glass = '#93b3c2';
    let s = `<g transform="scale(${w / 1.71} ${d / 4.79})">`;
    s += `<rect x="-.85" y="2.27" width="1.7" height=".125" rx=".04" fill="#1c1e20"/><rect x="-.85" y="-2.395" width="1.7" height=".125" rx=".04" fill="#1c1e20"/>`; // støtfangere
    s += `<path d="${P([[-.855, -2.31], [.855, -2.31], [.855, 2.3], [.82, 2.345], [-.82, 2.345], [-.855, 2.3]])}" fill="#f2f1ea" stroke="#77786f" stroke-width="${1.2 * p}"/>`;
    s += `<path d="M-.72 .82V2.27M.72 .82V2.27" stroke="#cfcec6" stroke-width="${p}"/>`; // panserskjøter
    s += `<rect x="-.37" y="2.33" width=".74" height=".03" fill="#9da3a8"/>`; // grill
    for (const sx of [-1, 1]) s += `<rect x="${sx > 0 ? .39 : -.835}" y="2.33" width=".445" height=".03" fill="#e6eef1"/><rect x="${sx > 0 ? .69 : -.845}" y="-2.345" width=".155" height=".035" fill="#b3191e"/>`; // lykter
    s += `<path d="${P([[-.8, .75], [.8, .75], [.75, .21], [-.75, .21]])}" fill="${glass}" stroke="#77786f" stroke-width="${.8 * p}"/>`; // frontrute
    s += `<rect x="-.79" y="-2.3" width="1.58" height="2.52" rx=".05" fill="#e8e7df" stroke="#9a9b92" stroke-width="${.8 * p}"/>`; // tak
    s += `<path d="M-.63 -2.12V-.18M.63 -2.12V-.18" stroke="#2a2c2e" stroke-width="${2.2 * p}" stroke-linecap="round"/>`; // takgrind
    for (const sx of [-1, 1]) {
      s += `<rect x="${sx > 0 ? .79 : -.83}" y="-2.19" width=".04" height="2.85" fill="${glass}"/>`; // sideruter
      s += `<rect x="${sx > 0 ? .86 : -.95}" y=".58" width=".09" height=".15" rx=".02" fill="#1c1e20"/>`; // speil
    }
    s += `<rect x="-.6" y="-2.33" width="1.2" height=".03" fill="${glass}"/>`; // bakrute
    return s + '</g>';
  }

  /** Mercedes G-Wagen, Forsvarets feltvogn med kalesje, sett ovenfra (nominelt 1,72 × 4,55 m, samme oppsett som 3D-modellen). */
  #gwagenTop(w, d) {
    const p = this.px(1) * Math.min(1.72 / w, 4.55 / d);
    let s = `<g transform="scale(${w / 1.72} ${d / 4.55})">`;
    for (const zc of [1.55, -1.3]) for (const sx of [-1, 1]) s += `<rect x="${sx > 0 ? .826 : -.86}" y="${zc - .56}" width=".034" height="1.12" fill="#4a5532"/>`; // skjermbreddere
    s += `<rect x="-.87" y="2.1" width="1.74" height=".14" rx=".02" fill="#3d4532"/><rect x="-.86" y="-2.115" width="1.72" height=".09" rx=".02" fill="#3d4532"/>`; // støtfangere
    s += `<rect x="-.05" y="2.2" width=".1" height=".07" fill="#2f3430"/><rect x="-.06" y="-2.2" width=".12" height=".09" fill="#2f3430"/>`; // slepeløkke og -krok
    s += `<rect x=".46" y="-2.2" width=".32" height=".16" rx=".02" fill="#4d5636" stroke="#262b1c" stroke-width="${.6 * p}"/>`; // jerrykanne
    s += `<rect x="-.31" y="-2.3" width=".54" height=".22" rx=".03" fill="#1f211d"/>`; // reservehjul på bakdøra
    s += `<rect x="-.83" y="-2.025" width="1.66" height="4.145" rx=".02" fill="#5d6a3e" stroke="#262b1c" stroke-width="${1.2 * p}"/>`;
    // Kamuflasje på panser og skjermer (kantete felt).
    s += `<path d="M-.83 .85L-.35 .8L-.2 1.18L-.62 1.35L-.83 1.3Z M.1 1.3L.6 1.1L.83 1.35V1.75L.35 1.85Z M-.7 1.6L-.25 1.5L-.1 2.0H-.75Z" fill="#8f915c"/>`;
    s += `<path d="M.2 .8H.83V1.05L.45 1.15Z M-.55 1.35L-.1 1.25L.05 1.6L-.3 1.7Z M.5 1.8L.83 1.75V2.0H.45Z" fill="#35373a"/><path d="M-.15 1.75L.15 1.7L.2 1.92L-.12 1.96Z" fill="#8c6c45"/>`;
    s += `<path d="M-.632 .8V2.06M.632 .8V2.06" stroke="#262b1c" stroke-width="${.8 * p}"/>`; // skjøt panser/skjerm
    for (const sx of [-1, 1]) s += `<rect x="${sx * .74 - .05}" y="1.95" width=".1" height=".1" fill="#e0771e"/>`; // blinklys på skjermene
    s += `<rect x="-.79" y=".67" width="1.58" height=".12" fill="#8fa7b2" stroke="#262b1c" stroke-width="${.6 * p}"/>`; // frontrute
    // Kalesjen: skråtaket over hytta (litt lysere) og lasteromsdelen med bøyler, takgrinda over den.
    s += `<rect x="-.83" y="-.08" width="1.66" height=".76" rx=".04" fill="#7a8456" stroke="#3f4630" stroke-width="${p}"/>`;
    s += `<rect x="-.83" y="-2.025" width="1.66" height="1.95" rx=".04" fill="#6a744b" stroke="#3f4630" stroke-width="${p}"/>`;
    s += [-.08, -.72, -1.36, -2.0].map((z) => `<path d="M-.83 ${z}H.83" stroke="#4f5738" stroke-width="${2 * p}"/>`).join('');
    const rz = [-.11, -1.975], bars = Array.from({ length: 7 }, (_, i) => rz[0] + (rz[1] - rz[0]) * i / 6);
    s += `<path d="M-.74 ${rz[1]}V${rz[0]}M.74 ${rz[1]}V${rz[0]}${bars.map((z) => `M-.74 ${z}H.74`).join('')}" fill="none" stroke="#4a5434" stroke-width="${1.6 * p}"/>`;
    s += `<circle cx="-.25" cy="-.4" r=".12" fill="#8d9286" stroke="#4a5434" stroke-width="${.6 * p}"/>`; // GPS-kuppel
    for (const sx of [-1, 1]) s += `<rect x="${sx > 0 ? .9 : -.97}" y=".54" width=".07" height=".13" rx=".015" fill="#1c1e1b"/>`; // speil
    return s + '</g>';
  }
  /** VW Amarok som Heimevernets (matt grønn, hardtop og takplattform) sett ovenfra. Nominelle mål skaleres til objektets mål. Front = lokal +y. */
  #amarokTop(w, d, canopy = true) {
    const P = (pts) => 'M' + pts.map(([x, y]) => `${x} ${y}`).join('L') + 'Z';
    const p = this.px(1) * Math.min(1.95 / w, 5.35 / d);
    let s = `<g transform="scale(${w / 1.95} ${d / 5.35})">`;
    for (const zc of [1.74, -1.53]) for (const sx of [-1, 1]) s += `<rect x="${sx > 0 ? .9 : -.975}" y="${zc - .52}" width=".075" height="1.04" rx=".03" fill="#4f5e39"/>`; // skjermbreddere i bilens farge
    s += `<path d="${P([[-.925, 2.5], [.925, 2.5], [.925, 2.62], [.86, 2.69], [.55, 2.715], [-.55, 2.715], [-.86, 2.69], [-.925, 2.62]])}" fill="#45494c"/>`; // grå plaststøtfanger
    s += `<path d="${P([[-.93, -2.6], [-.9, -2.675], [.9, -2.675], [.93, -2.6], [.93, 2.4], [.86, 2.62], [.6, 2.665], [-.6, 2.665], [-.86, 2.62], [-.93, 2.4]])}" fill="#56663f" stroke="#2d3426" stroke-width="${1.2 * p}"/>`;
    s += `<path d="${P([[-.86, 1.24], [.86, 1.24], [.82, 2.42], [.6, 2.6], [-.6, 2.6], [-.82, 2.42]])}" fill="#5c6c44"/><path d="M0 1.3V2.55M-.45 1.3L-.42 2.55M.45 1.3L.42 2.55" stroke="#4b5a37" stroke-width="${p}"/>`; // panser
    s += `<path d="${P([[-.84, 1.22], [.84, 1.22], [.78, .6], [-.78, .6]])}" fill="#93b3c2" stroke="#2d3426" stroke-width="${.8 * p}"/>`; // frontrute
    s += `<rect x="-.83" y="-.73" width="1.66" height="1.35" rx=".06" fill="#4f5e39" stroke="#2d3426" stroke-width="${.8 * p}"/>`; // tak
    for (const sx of [-1, 1]) s += `<rect x="${sx > 0 ? .83 : -.89}" y="-.69" width=".06" height="1.85" fill="#93b3c2"/>`; // sideruter
    s += `<rect x="-.8" y="-.8" width="1.6" height=".05" fill="#93b3c2"/>`; // bakrute
    if (canopy) {
      s += `<rect x="-.925" y="-2.66" width="1.85" height="1.82" rx=".07" fill="#56663f" stroke="#2d3426" stroke-width="${.8 * p}"/><rect x="-.76" y="-2.4" width="1.52" height="1.45" rx=".05" fill="#5f7046"/>`; // hardtop over lasteplanet
      s += `<path d="M-.72 -2.6H.72" stroke="#1d2022" stroke-width="${2 * p}"/>`; // bakrute i hardtopen (skrå bakluke)
      s += `<circle cx="-.76" cy="-1.1" r=".035" fill="#1b1d1f"/>`; // antenne
    } else {
      s += `<rect x="-.93" y="-2.66" width="1.86" height="1.83" fill="#2d3426"/><rect x="-.81" y="-2.6" width="1.62" height="1.73" fill="#3b4232"/>`; // åpent lasteplan
      s += Array.from({ length: 7 }, (_, i) => `<path d="M${-.7 + i * .233} -2.55V-.9" stroke="#2f3528" stroke-width="${1.5 * p}"/>`).join('');
      for (const sx of [-1, 1]) s += `<rect x="${sx * .745 - .125}" y="-1.96" width=".25" height=".86" rx=".05" fill="#2b2e31"/>`; // hjulhus
    }
    s += `<rect x="-.72" y="-.44" width="1.44" height="1.02" fill="none" stroke="#1b1d1f" stroke-width="${1.6 * p}"/>`; // takplattform
    s += Array.from({ length: 8 }, (_, i) => `<path d="M-.68 ${-.31 + i * .11}H.68" stroke="#1b1d1f" stroke-width="${1.2 * p}"/>`).join('');
    for (const sx of [-1, 1]) {
      s += `<rect x="${sx > 0 ? .93 : -1.06}" y="1.05" width=".13" height=".2" rx=".03" fill="#141618" stroke="#2d3426" stroke-width="${.6 * p}"/>`; // sorte speil
      s += `<rect x="${sx * .75 - .13}" y="2.58" width=".26" height=".06" fill="#e6eef1"/><rect x="${sx * .87 - .05}" y="-2.69" width=".1" height=".04" fill="#b3191e"/>`; // lykter
    }
    return s + '</g>';
  }

  /** Pappfigur sett ovenfra: lite trestativ (ikke i trekasse eller når den er stiftet fast) og platen. */
  #figureTop(s, o, b, w, d) {
    const c = CATALOG[o.type], p = this.px(1);
    const bare = !!o.parent || (c.noShoot && !!o.noStand);
    const col = c.noShoot ? FIG_COLORS.ns : FIG_COLORS[o.color === 'green' ? 'green' : 'brown'];
    let out = '';
    if (!bare && !supportOf(s, o)) {
      const fx = Math.min(b.bw, w) * .9, fz = d * .96;
      out += `<path d="M${-fx / 2} -.035h${fx}v.07h${-fx}Z M-.035 ${-fz / 2}h.07v${fz}h-.07Z" fill="#a5834f" stroke="#6d5531" stroke-width="${.6 * p}"/>`;
    }
    const t = (o.tilt || 0) * DEG, span = Math.abs(b.bw * Math.cos(t)) + Math.abs(b.bh * Math.sin(t));
    const th = Math.max(.025, 3 * p), y = bare ? 0 : BOARD_Z;
    out += `<rect x="${-span / 2}" y="${y - th / 2}" width="${span}" height="${th}" fill="${col.fill}" stroke="${c.noShoot && o.cross ? '#d22b2e' : col.line}" stroke-width="${p}"/>`;
    return out;
  }

  /** Støttebeina på frittstående paneler (samme plassering og lengde som i 3D). */
  #feetSvg(w, fd) {
    const x = w * .4, bw = Math.max(.07, this.px(4));
    return [-x, x].map((cx) => `<rect class="foot" x="${cx - bw / 2}" y="${-fd / 2}" width="${bw}" height="${fd}" fill="#7d6340" stroke="#4d3b24" stroke-width="${this.px(.8)}"/>`).join('');
  }

  /** 9.2: stålmål knyttet til en skytelinje/sperrelinje – stiplet mål fra linjen til målet når ett av dem er valgt. */
  #guardLinks(s, sel) {
    let out = '';
    for (const o of s.items) {
      if (!o.guardLine || !CATALOG[o.type]?.steel) continue;
      const l = s.items.find((x) => x.id === o.guardLine && x.points);
      if (!l || !(sel.has(o.id) || sel.has(l.id))) continue;
      const p = pose(s, o);
      let best = null;
      for (const [a, b] of segmentsOf(l)) { const q = closestOnSegment(p, a, b).point; if (!best || dist(p, q) < dist(p, best)) best = q; }
      if (!best) continue;
      const need = ['rifle', 'both', 'optional'].includes(o.weapon) ? 50 : 10, d = dist(p, best), ok = d >= need - 0.05;
      const col = ok ? '#1f7a4d' : '#c0392b', fs = this.px(12);
      out += `<g pointer-events="none"><path d="M${best.x} ${best.y}L${p.x} ${p.y}" stroke="${col}" stroke-width="${this.px(1.6)}" stroke-dasharray="${this.px(6)} ${this.px(4)}"/><circle cx="${best.x}" cy="${best.y}" r="${this.px(3)}" fill="${col}"/>`
        + `<text x="${(p.x + best.x) / 2}" y="${(p.y + best.y) / 2}" font-size="${fs}" font-weight="700" fill="${col}" stroke="#fff" stroke-width="${this.px(3)}" paint-order="stroke" text-anchor="middle">${d.toFixed(1)} m${ok ? '' : ` (min ${need})`}</text></g>`;
    }
    return out;
  }

  /** Forflytning: sirklene A og B med pil. Størrelsen kan settes per objekt (symSize, 1 = vanlig). */
  #arrowSvg(o, color) {
    const pts = o.points, end = pts[pts.length - 1], a = pts[pts.length - 2], A = pts[0], z = o.symSize || 1;
    const ang = Math.atan2(end.y - a.y, end.x - a.x), k = this.iconSize() * 0.22 * z;
    const r = this.iconSize() * 0.2 * z, fs = r * 1.2, sw = this.px(1.5) * Math.max(1, Math.sqrt(z));
    const b = { x: end.x - Math.cos(ang) * r, y: end.y - Math.sin(ang) * r }; // pilspissen treffer kanten av sirkelen
    const p1 = { x: b.x - Math.cos(ang - 0.45) * k, y: b.y - Math.sin(ang - 0.45) * k }, p2 = { x: b.x - Math.cos(ang + 0.45) * k, y: b.y - Math.sin(ang + 0.45) * k };
    const circ = (p, t) => `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="#fff" stroke="${color}" stroke-width="${sw}"/><text x="${p.x}" y="${p.y + fs * 0.36}" font-size="${fs}" text-anchor="middle" font-weight="700" fill="#244a70">${t}</text>`;
    return `<path d="M${p1.x} ${p1.y}L${b.x} ${b.y}L${p2.x} ${p2.y}" fill="none" stroke="${color}" stroke-width="${sw * 2}"/>` + circ(A, 'A') + circ(end, 'B');
  }

  #objectSvg(s, o, selected) {
    const c = CATALOG[o.type];
    const ps = pose(s, o);
    const { w, d } = dims(o);
    const p = this.px(1);
    const fp = localFootprint(o), fw = fp[1].x * 2, fd = Math.max(fp[2].y * 2, feetDepth(o));
    const board = figureBoard(o);
    const sil = variantOf(o)?.silhouette || c.form?.(o)?.silhouette || c.silhouette; // form: pistolen (valgene endrer omrisset)
    let body = '';
    if (c.topView === 'car') body += this.#carTop(o, w, d);
    else if (c.topView === 'cone') body += this.#coneTop(w);
    else if (c.topView === 'grenade') body += this.#grenadeTop(o, w, d);
    else if (o.type === 'mickey') { if (!this.#iconZoom(o, w, d)) body += this.#mickeyTop(w, d); }
    else if (board) body += this.#figureTop(s, o, board, w, d);
    else if (sil) {
      // Våpen som ligger på siden: sett ovenfra er det sideprofilen, tegnet i riktig størrelse (også såret soldat ovenfra).
      const [x0, y0, x1, y1] = sil;
      body += `<g transform="scale(${w / (x1 - x0)} ${d / (y1 - y0)}) translate(${-(x0 + x1) / 2} ${-(y0 + y1) / 2})">${iconOf(o)}</g>`;
    } else if (!c.noFootprint && !c.signOnly && o.type !== 'barricade') { // barrikaden er bare symbolet, uten flate bak
      // Frittstående paneler: hele flaten ut til støttebeina (0,4 m) tegnes, så veggene synes også på utskriften.
      const fd0 = feetDepth(o);
      if (fd0) body += `<rect class="base" x="${-w / 2}" y="${-fd0 / 2}" width="${w}" height="${fd0}" fill="${fillOf(o)}" fill-opacity=".22" stroke="#2b3a36" stroke-width="${p}" stroke-dasharray="${this.px(4)} ${this.px(2.5)}"/>` + this.#feetSvg(w, fd0);
      // Tynne plater (kryssfiner 20 mm) tegnes minst 4 px tykke, så de alltid synes.
      const dv = c.panel && d < .06 ? Math.max(d, this.px(4)) : d;
      body += `<rect${c.panel ? ' class="plate"' : ''} x="${-w / 2}" y="${-dv / 2}" width="${w}" height="${dv}" fill="${fillOf(o)}" fill-opacity="${c.panel ? 1 : .55}" stroke="#2b3a36" stroke-width="${p}"/>`;
      if (c.panel) body += this.#openingsSvg(o, w, dv);
    }
    // Liten trekant viser fronten. Startposisjonen viser retningen med pilen i selve symbolet.
    if (c.facing && !c.panel && !c.iconRotates && !c.topView && !c.noFootprint && !c.signOnly) {
      const a = Math.max(Math.min(fw / 3, this.iconSize() * 0.14), this.px(4));
      body += `<path d="M${-a} ${fd / 2}L${a} ${fd / 2}L0 ${fd / 2 + a * 1.3}Z" fill="#1f6f5c"/>`;
    }
    const hitPad = Math.max(0, this.px(6));
    body += `<rect x="${-fw / 2 - hitPad}" y="${-fd / 2 - hitPad}" width="${fw + 2 * hitPad}" height="${fd + 2 * hitPad}" fill="transparent"/>`;
    const tr = `translate(${ps.x} ${ps.y}) rotate(${ps.rot || 0}) scale(${ps.mirror ? -1 : 1} 1)`;
    let out = `<g data-id="${esc(o.id)}" class="item obj ${o.layer === 'facility' ? 'facility' : ''} ${selected ? 'sel' : ''}"><g transform="${tr}">${body}</g>`;
    // Ikon (rettvendt) – lesbar markør. Ikke for paneler, store objekter og objekter som tegnes ovenfra.
    const size = this.iconSize();
    if (o.type === 'text') {
      out += `<text x="${ps.x}" y="${ps.y + size * 0.2}" font-size="${size * 0.6 * (s.view?.labelScale || 1)}" font-weight="700" text-anchor="middle" fill="#20353c" stroke="#fff" stroke-width="${p * 3}" paint-order="stroke">${esc(o.label)}</text>`;
    } else if (this.#showsIcon(o, w, d) && !(sil && w >= size * .7)) {
      const off = o.parent ? { x: size * 0.32, y: size * 0.32 } : { x: 0, y: 0 };
      const k = (o.parent ? 0.75 : 1) * this.#iconK(o) * size / 100;
      // Hele symbolet snur med objektet (rett opp = vender mot skytteren). Tiltet NS vises i tillegg skrått.
      const turn = normAngle((ps.rot || 0) + (c.tiltable ? o.tilt || 0 : 0));
      out += `<g transform="translate(${ps.x + off.x} ${ps.y + off.y})${turn ? ` rotate(${turn})` : ''} scale(${k})" class="icon">${iconOf(o)}</g>`;
      if (o.stack > 1) out += `<text x="${ps.x + size * 0.45}" y="${ps.y - size * 0.3}" font-size="${size * 0.28}" font-weight="700" fill="#173e3e">×${o.stack}</text>`;
    } else if (c.panel && o.type === 'barricade') {
      // Barrikadesymbol med de markerte åpningene i rødt (samme som i 3D). Det snur med barrikaden.
      const k = this.#barrK(o);
      out += `<g transform="translate(${ps.x} ${ps.y}) rotate(${normAngle(ps.rot || 0)}) scale(${ps.mirror ? -k : k} ${k}) translate(-1 0)" class="icon">${barricadeIcon(o.openings)}</g>`;
    } else if (c.panel && panelOpenings(o).length) {
      // Vegg med vindu/dør (og alpingjerde med luke): veggen sett forfra, med åpningene der de sitter (som barrikaden).
      out += `<g transform="translate(${ps.x} ${ps.y}) rotate(${normAngle(ps.rot || 0)})${ps.mirror ? ' scale(-1 1)' : ''}" class="icon">${this.#wallFront(o, size)}</g>`;
    }
    return out + '</g>';
  }

  /**
   * Vegg sett forfra, sentrert på veggen: like bred som veggen (minst et vanlig symbol), men lavere enn i virkeligheten
   * (høyst 0,6 × bredden og ca. 1,2 m),
   * så den ikke dekker mye av skissen. Åpningene står i riktig forhold sideveis og i høyden.
   */
  #wallFront(o, size) {
    const { w, h } = dims(o), p = this.px(1);
    const W = Math.max(w, size * 0.9), kx = W / w, H = Math.min(h * kx, W * 0.6, Math.max(size * 1.1, 1.2)), kz = H / h;
    const net = !!CATALOG[o.type].fence || o.type === 'net';
    const col = fillOf(o), line = net ? '#b4501c' : '#7c6545';
    const ops = panelOpenings(o).map((op) => ({ ...op, x: op.x0 * kx, y: H / 2 - op.z1 * kz, w: (op.x1 - op.x0) * kx, hh: (op.z1 - op.z0) * kz }));
    const holes = ops.map((q) => `M${q.x} ${q.y}h${q.w}v${q.hh}h${-q.w}Z`).join('');
    let s = `<path d="M${-W / 2} ${-H / 2}H${W / 2}V${H / 2}H${-W / 2}Z${holes}" fill="${col}" fill-opacity="${net ? .35 : 1}" fill-rule="evenodd" stroke="${line}" stroke-width="${p * 1.4}"/>`;
    if (net) {
      // Alpingjerde: maskene som et rutenett.
      const m = W / 10;
      let g = '';
      for (let x = -W / 2 + m; x < W / 2 - 1e-6; x += m) g += `M${x} ${-H / 2}V${H / 2}`;
      for (let y = -H / 2 + m; y < H / 2 - 1e-6; y += m) g += `M${-W / 2} ${y}H${W / 2}`;
      s += `<path d="${g}" stroke="${col}" stroke-width="${p * .8}" fill="none"/>`;
    }
    for (const q of ops) {
      s += `<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.hh}" fill="#fafbf8"/>`;
      // Karm: dører er åpne nederst.
      s += q.kind === 'door'
        ? `<path d="M${q.x} ${q.y + q.hh}V${q.y}H${q.x + q.w}V${q.y + q.hh}" fill="none" stroke="#806440" stroke-width="${p * 2}"/>`
        : `<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.hh}" fill="none" stroke="${net ? '#c8ab38' : '#806440'}" stroke-width="${p * 2}"/>`;
    }
    return s;
  }

  #openingsSvg(o, w, d) {
    let s = '';
    for (const op of panelOpenings(o)) {
      if (op.kind === 'door') s += `<rect x="${op.x0}" y="${-d / 2}" width="${op.x1 - op.x0}" height="${d}" fill="#fafbf8" stroke="#806440" stroke-width="${this.px(1)}" stroke-dasharray="${this.px(3)} ${this.px(2)}"/>`;
      else s += `<rect x="${op.x0}" y="${-d / 2}" width="${op.x1 - op.x0}" height="${d}" fill="#7fb4d8"/>`;
    }
    return s;
  }

  /** Symbolene (ikonene) som navn ikke bør legges oppå: [minX, minY, maxX, maxY, id]. */
  #iconBoxes(s, items) {
    const size = this.iconSize(), r = size * 0.42, out = [];
    for (const o of items) {
      if (o.type === 'transport') { // sirklene A og B
        const R = size * 0.2 * (o.symSize || 1);
        for (const q of [o.points[0], o.points[o.points.length - 1]]) out.push([q.x - R, q.y - R, q.x + R, q.y + R, o.id]);
      }
      if (o.points || o.type === 'text') continue;
      const { w, d } = dims(o), barr = o.type === 'barricade';
      if (!barr && !this.#showsIcon(o, w, d)) continue;
      const p = pose(s, o), rr = barr ? this.#barrK(o) * 41.5 : r * this.#iconK(o);
      out.push([p.x - rr, p.y - rr, p.x + rr, p.y + rr, o.id]);
    }
    return out;
  }

  /** Navnet til et objekt. Kan dras for seg selv (labelDx/labelDy), også når objektet er låst. */
  #labelSvg(s, o, selected, lbl = null) {
    if (!labelShown(s, o, selected)) return '';
    const size = this.iconSize();
    const fs = Math.max(size * 0.34, this.px(11)) * (s.view?.labelScale || 1);
    const tw = Math.max(fs, String(o.label || '').length * fs * 0.58);
    const box = (q) => [q.x - tw / 2 - fs * 0.1, q.y - fs * 0.98, q.x + tw / 2 + fs * 0.1, q.y + fs * 0.32];
    const hit = (b, list, skip) => list.reduce((a, c) => (skip != null && c[4] === skip ? a : a + Math.max(0, Math.min(b[2], c[2]) - Math.max(b[0], c[0])) * Math.max(0, Math.min(b[3], c[3]) - Math.max(b[1], c[1]))), 0);
    let at;
    if (o.points) {
      // Linjer: midt på linjen, litt over.
      const m = pointAlong(o.points, polylineLength(o.points, false) / 2);
      at = { x: m.x, y: m.y - size * 0.3 };
    } else {
      const ps = pose(s, o), { w, d } = dims(o);
      const showIcon = this.#showsIcon(o, w, d);
      const flat = o.type === 'barricade' ? this.#barrK(o) * 41.5 : Math.max(w, d) / 2; // halve størrelsen uten vanlig symbol
      const below = showIcon ? size * 0.55 * this.#iconK(o) + fs : flat + fs;
      at = o.parent ? { x: ps.x + size * 0.32, y: ps.y + size * 0.32 + size * 0.45 + fs } : { x: ps.x, y: ps.y + below };
      // Ledig plass: under (standard), over, til høyre, til venstre, eller litt lenger ned/opp.
      if (lbl && !o.parent && !o.labelDx && !o.labelDy) {
        const half = showIcon ? size * 0.5 * this.#iconK(o) : flat;
        const cands = [at, { x: ps.x, y: ps.y - half - fs * 0.3 }, { x: ps.x + half + tw / 2 + fs * 0.2, y: ps.y + fs * 0.3 }, { x: ps.x - half - tw / 2 - fs * 0.2, y: ps.y + fs * 0.3 }, { x: ps.x, y: at.y + fs * 1.4 }, { x: ps.x, y: ps.y - half - fs * 1.7 }];
        let best = at, bestCost = Infinity;
        for (const [i, q] of cands.entries()) {
          const b = box(q), cost = hit(b, lbl.placed) * 4 + hit(b, lbl.obstacles, o.id) + i * 1e-9;
          if (cost < bestCost) { best = q; bestCost = cost; }
          if (cost < 1e-9) break;
        }
        if (best !== at) this.autoLbl?.set(o.id, { dx: best.x - at.x, dy: best.y - at.y });
        at = best;
      }
    }
    at = { x: at.x + (o.labelDx || 0), y: at.y + (o.labelDy || 0) };
    lbl?.placed.push(box(at));
    return `<text data-lbl="${esc(o.id)}" class="lbl ${selected ? 'sel' : ''}" x="${at.x}" y="${at.y}" font-size="${fs}" text-anchor="middle" stroke="#fff" stroke-width="${this.px(3)}" paint-order="stroke">${esc(o.label)}</text>`;
  }

  /** Midten av det synlige området i skissen (banekoordinater). */
  viewCenter() { return { x: this.view.cx, y: this.view.cy }; }
  /** Viser objektet: flytter skissen dit hvis det ligger utenfor det som vises nå. */
  reveal(id) {
    const s = this.store.stage, o = this.store.item(id);
    if (!o) return;
    const c = center(s, o), { w, h } = this.size, m = 40 / this.view.scale;
    const o0 = this.#origin(), x1 = o0.x + w / this.view.scale, y1 = o0.y + h / this.view.scale;
    if (c.x < o0.x + m || c.x > x1 - m || c.y < o0.y + m || c.y > y1 - m) { this.view.cx = c.x; this.view.cy = c.y; this.render(); }
  }

  /** Utvalg, håndtak, snapmarkør, tegning og måling. Tegnes uten å bygge resten på nytt. */
  renderOverlay() {
    const s = this.store.stage, p = this.px(1);
    const out = [];
    if (this.hint) this.hint.hidden = s.items.some((o) => o.layer !== 'facility') || this.editor.tool.kind !== 'select';
    const single = this.store.selection.size === 1 ? this.store.primary : null;
    for (const o of this.store.selected) {
      if (o.points) {
        const pts = o.points.map((q) => `${q.x},${q.y}`).join(' ');
        out.push(`<${o.closed ? 'polygon' : 'polyline'} points="${pts}" fill="none" stroke="#0b7bd6" stroke-width="${2 * p}" stroke-dasharray="${5 * p} ${3 * p}" pointer-events="none"/>`);
      } else {
        const f = worldFootprint(s, o).map((q) => `${q.x},${q.y}`).join(' ');
        out.push(`<polygon points="${f}" fill="none" stroke="#0b7bd6" stroke-width="${2 * p}" pointer-events="none"/>`);
      }
    }
    if (single && !single.locked && this.editor.tool.kind === 'select') {
      if (single.points) {
        segmentsOf(single).forEach(([a, b], i) => {
          const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          out.push(`<rect data-h="m:${i}" x="${m.x - 4 * p}" y="${m.y - 4 * p}" width="${8 * p}" height="${8 * p}" fill="#fff" stroke="#0b7bd6" stroke-width="${1.5 * p}" class="hmid"><title>Dra for å legge til et hjørnepunkt</title></rect>`);
        });
        single.points.forEach((q, i) => {
          const on = this.vertexSel?.id === single.id && this.vertexSel.i === i;
          out.push(`<circle data-h="v:${i}" cx="${q.x}" cy="${q.y}" r="${6.5 * p}" fill="${on ? '#ff8b16' : '#fff'}" stroke="#0b7bd6" stroke-width="${2 * p}" class="hv"/>`);
        });
        // Holdernumrene kan dras langs kassen (de følger forsiden og står fast på kassen).
        if (CATALOG[single.type].supports) {
          const fs = Math.max(dims(single).d * .55, 11 * p), off = dims(single).d / 2 + fs * .55;
          for (const q of holderPositions(single)) {
            const cx = q.wx + q.nx * off, cy = q.wy + q.ny * off, r = Math.max(fs * .62, 9 * p);
            // Låste numre: heltrukken blå ring med en liten lås.
            const lockMark = q.lock ? `<rect x="${cx + r * .45}" y="${cy - r * 1.15}" width="${r * .7}" height="${r * .55}" rx="${r * .08}" fill="#0b7bd6"/><path d="M${cx + r * .6} ${cy - r * 1.15}v${-r * .18}a${r * .2} ${r * .2} 0 0 1 ${r * .4} 0v${r * .18}" fill="none" stroke="#0b7bd6" stroke-width="${1.4 * p}"/>` : '';
            out.push(`<g data-h="n:${q.i}" class="hnum${q.lock ? ' locked' : ''}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="${q.lock ? '#0b7bd6' : '#fff'}" fill-opacity="${q.lock ? '.3' : '.25'}" stroke="#0b7bd6" stroke-width="${(q.lock ? 2.5 : 1.5) * p}"/>${lockMark}<title>Dra nummer ${q.n} langs kassen${q.lock ? ' (låst – står fast når andre numre fordeles)' : ' (låses når du drar det)'}</title></g>`);
          }
        }
      } else if (!single.parent) {
        const ps = pose(s, single), { w, d } = dims(single);
        const R = Math.max(w, d) / 2 + Math.max(this.iconSize() * 0.55, 26 * p);
        const hp = toWorld({ ...ps, mirror: false }, { x: 0, y: -R });
        out.push(`<line x1="${ps.x}" y1="${ps.y}" x2="${hp.x}" y2="${hp.y}" stroke="#217398" stroke-width="${1.5 * p}" pointer-events="none"/>`);
        out.push(`<g data-h="rot" class="hrot"><circle cx="${hp.x}" cy="${hp.y}" r="${10 * p}" fill="#fff" stroke="#217398" stroke-width="${2 * p}"/><text x="${hp.x}" y="${hp.y + 5 * p}" font-size="${15 * p}" text-anchor="middle" fill="#154761" pointer-events="none">↻</text><title>Dra for å rotere. Shift: trinn på 15°.</title></g>`);
      }
    }
    // Pågående tegning.
    const t = this.editor.tool;
    if (t.kind === 'draw' && t.points.length) {
      const pts = [...t.points, ...(this.hover ? [this.hover.p] : [])];
      out.push(`<polyline points="${pts.map((q) => `${q.x},${q.y}`).join(' ')}" fill="none" stroke="#0084bc" stroke-width="${2.5 * p}" stroke-dasharray="${6 * p} ${4 * p}" pointer-events="none"/>`);
      t.points.forEach((q, i) => out.push(`<circle cx="${q.x}" cy="${q.y}" r="${4.5 * p}" fill="#0084bc" pointer-events="none"/><text x="${q.x + 7 * p}" y="${q.y - 7 * p}" font-size="${12 * p}" fill="#0b4f72" pointer-events="none">${i + 1}</text>`));
      if (this.hover) {
        const last = t.points[t.points.length - 1], m = { x: (last.x + this.hover.p.x) / 2, y: (last.y + this.hover.p.y) / 2 };
        out.push(this.#tag(m, round(dist(last, this.hover.p)) + ' m'));
      }
    }
    if (t.kind === 'measure' && t.a) {
      const b = t.b || this.hover?.p;
      out.push(`<circle cx="${t.a.x}" cy="${t.a.y}" r="${5 * p}" fill="#1451a7" pointer-events="none"/>`);
      if (b) {
        out.push(`<line x1="${t.a.x}" y1="${t.a.y}" x2="${b.x}" y2="${b.y}" stroke="#1451a7" stroke-width="${2.5 * p}" stroke-dasharray="${7 * p} ${3 * p}" pointer-events="none"/><circle cx="${b.x}" cy="${b.y}" r="${5 * p}" fill="#1451a7" pointer-events="none"/>`);
        out.push(this.#tag({ x: (t.a.x + b.x) / 2, y: (t.a.y + b.y) / 2 }, round(dist(t.a, b)) + ' m'));
      }
    }
    if (this.box) {
      const { a, b } = this.box;
      out.push(`<rect x="${Math.min(a.x, b.x)}" y="${Math.min(a.y, b.y)}" width="${Math.abs(a.x - b.x)}" height="${Math.abs(a.y - b.y)}" fill="#0b7bd611" stroke="#0b7bd6" stroke-width="${p}" stroke-dasharray="${4 * p} ${3 * p}" pointer-events="none"/>`);
    }
    if (this.hover?.snap) {
      const q = this.hover.snapAt || this.hover.p, k = this.hover.snap;
      const shape = k === 'edge' ? `<rect x="${q.x - 5 * p}" y="${q.y - 5 * p}" width="${10 * p}" height="${10 * p}" transform="rotate(45 ${q.x} ${q.y})"` : k === 'grid' ? `<rect x="${q.x - 4 * p}" y="${q.y - 4 * p}" width="${8 * p}" height="${8 * p}"` : `<circle cx="${q.x}" cy="${q.y}" r="${6 * p}"`;
      out.push(`${shape} fill="none" stroke="#ea7b0b" stroke-width="${2.5 * p}" pointer-events="none"/>`);
    }
    this.overlay.innerHTML = out.join('');
  }

  #tag(at, text) {
    const p = this.px(1);
    return `<text x="${at.x}" y="${at.y - 8 * p}" font-size="${13 * p}" font-weight="700" text-anchor="middle" fill="#143564" stroke="#fff" stroke-width="${3 * p}" paint-order="stroke" pointer-events="none">${esc(text)}</text>`;
  }

  // ---------- Interaksjon ----------
  #bind() {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => this.#down(e));
    svg.addEventListener('pointermove', (e) => this.#move(e));
    svg.addEventListener('pointerup', (e) => this.#up(e));
    svg.addEventListener('pointercancel', (e) => this.#up(e, true));
    svg.addEventListener('dblclick', (e) => { if (this.editor.tool.kind === 'draw') { e.preventDefault(); this.editor.finishDrawing(); } });
    svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), e); }, { passive: false });
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    svg.addEventListener('pointerleave', () => { if (!this.g) { this.hover = null; this.renderOverlay(); } });
    // Objekt dratt inn fra paletten (se paletteDrag i ui/panels.js).
    svg.addEventListener('paldrop', (e) => {
      const d = e.detail;
      if (!CATALOG[d?.type]) return;
      const r = this.#snapPoint(d, { noGrid: false });
      this.editor.placeAt(d.type, r.p);
    });
    window.addEventListener('keydown', (e) => { if (e.code === 'Space' && document.activeElement === svg) { this.spaceDown = true; e.preventDefault(); } });
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') this.spaceDown = false; });
  }

  #capture(e) { try { this.svg.setPointerCapture(e.pointerId); } catch { /* ugyldig peker-ID */ } }

  #snapPoint(e, opt = {}) {
    const raw = this.toWorld(e);
    if (e.altKey || !this.editor.snapOn) return { p: raw, kind: null };
    const ignore = opt.ignore || new Set();
    const sn = this.editor.snapper.build(this.store.stage, ignore);
    if (opt.extraNodes) for (const n of opt.extraNodes) sn.nodes.push(n);
    return sn.point(raw, { project: this.project, cursor: this.cursorPx(e), from: opt.from, shift: e.shiftKey && !!opt.from, noGrid: opt.noGrid });
  }

  #down(e) {
    const s = this.store.stage;
    this.svg.focus({ preventScroll: true });
    const t = this.editor.tool;
    // Panorering: midtknapp, høyreknapp eller mellomrom + dra.
    if (e.button === 1 || e.button === 2 || this.spaceDown) {
      this.g = { kind: 'pan', x: e.clientX, y: e.clientY, cx: this.view.cx, cy: this.view.cy };
      this.#capture(e);
      return;
    }
    if (e.button !== 0) return;
    if (t.kind === 'draw') {
      const last = t.points[t.points.length - 1];
      const r = this.#snapPoint(e, { from: last });
      if (!last || dist(last, r.p) > 0.01) t.points.push({ x: round(r.p.x, 0.001), y: round(r.p.y, 0.001) });
      this.editor.drawStatus();
      this.renderOverlay();
      return;
    }
    if (t.kind === 'place') {
      const r = this.#snapPoint(e);
      this.editor.placeAt(t.type, r.p, e.shiftKey);
      return;
    }
    if (t.kind === 'measure') {
      const r = this.#snapPoint(e);
      if (!t.a || t.b) { t.a = r.p; t.b = null; } else t.b = r.p;
      this.editor.measureStatus();
      this.renderOverlay();
      return;
    }
    // Velg-verktøy.
    const handle = e.target.closest('[data-h]')?.dataset.h;
    const single = this.store.selection.size === 1 ? this.store.primary : null;
    if (handle && single && !single.locked) {
      this.#capture(e);
      if (handle === 'rot') {
        const ps = pose(s, single);
        const w = this.toWorld(e);
        this.g = { kind: 'rot', id: single.id, cx: ps.x, cy: ps.y, a0: Math.atan2(w.y - ps.y, w.x - ps.x), r0: single.rot || 0 };
      } else {
        const [k, iStr] = handle.split(':');
        let i = +iStr;
        if (k === 'n') {
          const hq = holderList(single)[i];
          this.g = { kind: 'num', id: single.id, i, n: hq?.n, s0: hq?.s, moved: false };
          this.store.beginGesture();
          return;
        }
        this.store.beginGesture();
        if (k === 'm') {
          const [a, b] = segmentsOf(single)[i];
          this.store.preview((st) => { const o = st.items.find((x) => x.id === single.id); o.points.splice(i + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); });
          i = i + 1;
        }
        this.vertexSel = { id: single.id, i };
        this.g = { kind: 'vertex', id: single.id, i, moved: false };
      }
      this.store.beginGesture();
      return;
    }
    const lbl = e.target.closest('[data-lbl]')?.dataset.lbl;
    if (lbl) {
      const o = this.store.item(lbl);
      this.store.select([lbl]);
      // Navnet kan flyttes for seg selv, også på låste objekter og linjer (objektet blir stående).
      if (o) {
        this.#capture(e);
        this.store.beginGesture();
        // Et navn som er flyttet automatisk, dras videre fra der det står (ikke fra standardplassen).
        const auto = this.autoLbl?.get(lbl);
        this.g = { kind: 'label', id: lbl, start: this.toWorld(e), dx: (o.labelDx || 0) + (auto?.dx || 0), dy: (o.labelDy || 0) + (auto?.dy || 0) };
      }
      return;
    }
    const id = this.#pick(e);
    if (id) {
      const additive = e.shiftKey || e.ctrlKey || e.metaKey;
      if (additive) { this.store.select([id], true); return; }
      if (!this.store.selection.has(id)) this.store.select([id]);
      const movers = this.store.selected.filter((o) => !o.locked);
      if (!movers.length) return;
      this.#capture(e);
      this.store.beginGesture();
      const start = this.toWorld(e);
      const primary = this.store.item(id);
      this.g = { kind: 'move', id, start, orig: movers.map((o) => JSON.parse(JSON.stringify(o))), primary: JSON.parse(JSON.stringify(primary)), moved: false, px: this.cursorPx(e) };
      return;
    }
    // Tomt område: boksvalg.
    if (!(e.shiftKey || e.ctrlKey)) this.store.clearSelection();
    this.#capture(e);
    this.g = { kind: 'box', additive: e.shiftKey || e.ctrlKey };
    this.box = { a: this.toWorld(e), b: this.toWorld(e) };
  }

  /** Velger øverste objekt under markøren; låste anleggsobjekter velges sist. */
  #pick(e) {
    const el = e.target.closest('[data-id]');
    if (el) return el.dataset.id;
    const s = this.store.stage, p = this.toWorld(e), tol = this.px(6);
    const hits = s.items.filter((o) => hitTest(s, o, p, tol));
    hits.sort((a, b) => (a.layer === 'facility') - (b.layer === 'facility'));
    return hits[0]?.id || null;
  }

  #move(e) {
    const s = this.store.stage, g = this.g, t = this.editor.tool;
    const w = this.toWorld(e);
    this.editor.cursorStatus(w, this.hover?.snap);
    if (!g) {
      if (t.kind === 'draw' || t.kind === 'measure' || t.kind === 'place') {
        const from = t.kind === 'draw' ? t.points[t.points.length - 1] : t.kind === 'measure' && t.a && !t.b ? t.a : null;
        const r = this.#snapPoint(e, { from });
        this.hover = { p: r.p, snap: r.kind };
        this.editor.cursorStatus(r.p, r.kind);
        this.renderOverlay();
      } else if (this.hover) { this.hover = null; this.renderOverlay(); }
      return;
    }
    if (g.kind === 'pan') {
      this.view.cx = g.cx - (e.clientX - g.x) / this.view.scale;
      this.view.cy = g.cy - (e.clientY - g.y) / this.view.scale;
      this.#applyView();
      return;
    }
    if (g.kind === 'box') { this.box.b = w; this.renderOverlay(); return; }
    if (g.kind === 'label') {
      this.store.preview((st) => { const o = st.items.find((x) => x.id === g.id); o.labelDx = round(g.dx + w.x - g.start.x, 0.01); o.labelDy = round(g.dy + w.y - g.start.y, 0.01); });
      return;
    }
    if (g.kind === 'rot') {
      let a = g.r0 + (Math.atan2(w.y - g.cy, w.x - g.cx) - g.a0) / DEG;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      else if (this.editor.snapOn && !e.altKey) { const q = Math.round(a / 90) * 90; if (Math.abs(a - q) < 4) a = q; else a = Math.round(a); }
      this.store.preview((st) => { const o = st.items.find((x) => x.id === g.id); o.rot = normAngle(a); });
      this.editor.statusText(`Rotasjon ${normAngle(a)}°`);
      return;
    }
    if (g.kind === 'num') {
      const o = s.items.find((x) => x.id === g.id), pr = trackProject(o, w);
      if (!pr) return;
      const step = this.editor.snapOn && !e.altKey ? 0.05 : 0.01;
      const sv = round(clamp(Math.round(pr.s / step) * step, 0, trackLength(o)), 0.001);
      g.moved = true;
      let n = 0;
      // Nummeret som dras, låses; ulåste numre mellom låste naboer fordeles jevnt mens man drar.
      this.store.preview((st) => {
        const it = st.items.find((x) => x.id === g.id); it.holders = holderList(it);
        // Følg nummeret (lista sorteres etter nummer når den fordeles); ved like numre det som lå nærmest.
        let j = -1;
        it.holders.forEach((q, k) => { if (q.n === g.n && (j < 0 || Math.abs(q.s - g.s0) < Math.abs(it.holders[j].s - g.s0))) j = k; });
        if (j < 0) j = g.i;
        Object.assign(it.holders[j], { s: sv, lock: true }); g.s0 = sv; spreadHolders(it.holders); n = g.n ?? it.holders[0]?.n;
      });
      this.editor.statusText(`Nummer ${n} (låst): ${round(sv, 0.01)} m fra starten av kassen`);
      return;
    }
    if (g.kind === 'vertex') {
      const o = s.items.find((x) => x.id === g.id);
      const prev = o.points[g.i - 1] || (o.closed ? o.points[o.points.length - 1] : null);
      const extra = o.points.filter((_, j) => j !== g.i).map((q) => ({ x: q.x, y: q.y, k: 'node', owner: o.id }));
      const r = this.#snapPoint(e, { ignore: new Set([o.id]), extraNodes: extra, from: prev });
      this.hover = { p: r.p, snap: r.kind };
      g.moved = true;
      this.store.preview((st) => { const it = st.items.find((x) => x.id === g.id); it.points[g.i] = { x: round(r.p.x, 0.001), y: round(r.p.y, 0.001) }; });
      if (prev) this.editor.statusText(`Segment ${round(dist(prev, r.p))} m`);
      return;
    }
    if (g.kind === 'move') {
      if (!g.moved && Math.hypot(e.clientX - g.px.x - this.size.left, e.clientY - g.px.y - this.size.top) < 3) return;
      g.moved = true;
      let dx = w.x - g.start.x, dy = w.y - g.start.y;
      let snapKind = null, snapAt = null;
      const prim = g.primary;
      // NS-overlegg glir langs målet sitt.
      if (prim.parent) {
        const target = s.items.find((x) => x.id === prim.parent);
        if (target) this.store.preview((st) => { const it = st.items.find((x) => x.id === prim.id); it.ox = round(overlayOffset(st, it, target, w), 0.01); });
        return;
      }
      if (this.editor.snapOn && !e.altKey) {
        const ignore = new Set(g.orig.map((o) => o.id));
        const sn = this.editor.snapper.build(s, ignore);
        const moved = JSON.parse(JSON.stringify(prim));
        moveItem(moved, dx, dy);
        const anchors = worldAnchors(s, moved);
        const r = sn.move(anchors, center(s, moved), this.project);
        if (r.kind) { dx += r.dx; dy += r.dy; snapKind = r.kind; snapAt = r.at; }
      }
      // En pappfigur som dras inn over trekassen, settes i holderlinjen rett bak forveggen.
      if (g.orig.length === 1 && !prim.points && figureBoard(prim) && snapKind !== 'holder') {
        const c0 = { x: prim.x + dx, y: prim.y + dy };
        for (const t of s.items) {
          if (!CATALOG[t.type]?.supports || !t.points) continue;
          const mp = mountPoint(t, c0);
          if (mp) { dx = mp.x - prim.x; dy = mp.y - prim.y; snapKind = 'holder'; snapAt = mp; break; }
        }
      }
      this.hover = snapKind ? { p: w, snap: snapKind, snapAt } : null;
      this.store.preview((st) => {
        for (const o0 of g.orig) {
          const it = st.items.find((x) => x.id === o0.id);
          if (!it) continue;
          if (o0.points) it.points = o0.points.map((q) => ({ x: round(q.x + dx, 0.001), y: round(q.y + dy, 0.001) }));
          else if (!o0.parent) { it.x = round(o0.x + dx, 0.001); it.y = round(o0.y + dy, 0.001); }
        }
      });
      const c = center(s, s.items.find((x) => x.id === prim.id));
      this.editor.statusText(`x ${round(c.x)} m · y ${round(c.y)} m` + (snapKind ? ' · snapper til ' + snapLabel[snapKind].toLowerCase() : ''));
    }
  }

  #up(e, cancel = false) {
    const g = this.g;
    this.g = null;
    if (this.svg.hasPointerCapture?.(e.pointerId)) this.svg.releasePointerCapture(e.pointerId);
    if (!g) return;
    if (g.kind === 'box') {
      const { a, b } = this.box;
      this.box = null;
      const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
      if (maxX - minX > this.px(4) || maxY - minY > this.px(4)) {
        const s = this.store.stage;
        const ids = s.items.filter((o) => o.layer !== 'facility').filter((o) => { const c = center(s, o); return c.x >= minX && c.x <= maxX && c.y >= minY && c.y <= maxY; }).map((o) => o.id);
        this.store.select(ids, g.additive);
      }
      this.renderOverlay();
      return;
    }
    if (g.kind === 'pan') return;
    this.hover = null;
    this.store.endGesture(!cancel);
  }

  /** Piltaster flytter utvalget. */
  nudge(dx, dy) {
    const movers = this.store.selected.filter((o) => !o.locked);
    if (!movers.length) return false;
    this.store.mutate((st) => { for (const m of movers) { const it = st.items.find((x) => x.id === m.id); moveItem(it, dx, dy); } }, 'nudge');
    return true;
  }

  deleteVertex() {
    const v = this.vertexSel;
    if (!v) return false;
    const o = this.store.item(v.id);
    if (!o?.points || o.locked) return false;
    const min = o.closed ? 3 : 2;
    if (o.points.length <= min) return false;
    this.store.mutate((st) => { st.items.find((x) => x.id === v.id).points.splice(v.i, 1); });
    this.vertexSel = null;
    return true;
  }

  /** SVG-kopi for utskrift og forhåndsvisning (uten håndtak). */
  /**
   * Skissen som SVG til utskrift. opt.berm === false: uten vollen (og utsnittet tilpasses det som er igjen).
   * opt.crop { x, y, w, h } i meter: eget utsnitt i stedet for hele banen.
   * Gir { svg, aspect, box (utsnittet som brukes), auto (hele banen) }.
   */
  exportSvg(widthPx = 1000, opt = {}) {
    const s = this.store.stage, noBerm = opt.berm === false;
    const pts = [{ x: 0, y: 0 }, { x: s.site.width, y: s.site.depth }];
    for (const o of s.items) {
      if (noBerm && o.type === 'berm') continue;
      pts.push(...extentPoints(s, noBerm && o.type === 'holderTrack' ? { ...o, bermMode: null } : o));
    }
    const b = bounds(pts), pad = 1.5;
    const auto = { x: b.minX - pad, y: b.minY - pad, w: b.maxX - b.minX + 2 * pad, h: b.maxY - b.minY + 2 * pad };
    const box = opt.crop && opt.crop.w > 0.5 && opt.crop.h > 0.5 ? { ...opt.crop } : auto;
    const saveView = { ...this.view };
    const saveSel = new Set(this.store.selection);
    this.store.selection.clear();
    this.view = { cx: box.x + box.w / 2, cy: box.y + box.h / 2, scale: widthPx / box.w };
    const html = this.content.innerHTML;
    // Tegn på nytt med utskriftsskala uten å endre skjermen synlig.
    const tmpContent = document.createElementNS(NS, 'g');
    const real = this.content;
    this.content = tmpContent;
    this.noBerm = noBerm;
    try { this.render(); } finally { this.noBerm = false; }
    const out = `<svg xmlns="${NS}" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" class="plan-print" preserveAspectRatio="xMidYMid meet">${tmpContent.innerHTML}</svg>`;
    this.content = real;
    this.view = saveView;
    for (const id of saveSel) this.store.selection.add(id);
    real.innerHTML = html;
    this.#applyView();
    return { svg: out, aspect: box.w / box.h, box, auto };
  }
}

const round = (n, step = 0.01) => Number((Math.round(n / step) * step).toFixed(4));
export { polylineLength };
