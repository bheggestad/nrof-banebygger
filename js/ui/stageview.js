// Visning av en stage for skytebaneleder på mobil og nettbrett: brief, 2D-skisse og 3D – bare lesing.
// Bruker stevnets kopi av stagen, så den kan vises uten nett når stevnet først er åpnet.
import { h } from './dom.js';
import { Store } from '../core/store.js';
import { clone, normalizeStage } from '../core/stage.js';
import { Editor } from '../editor.js';
import { Plan2D } from '../view/plan2d.js';
import { briefHtml, legendHtml } from './print.js';

/** Store som ikke kan endres: valg virker (markering), men ingenting flyttes eller lagres. */
class ViewStore extends Store {
  mutate() {}
  preview() {}
  beginGesture() {}
  endGesture() {}
  undo() {}
  redo() {}
}

let open = null;

/** Åpner visningen i fullskjerm. tab: 'brief' | 'map' | '3d'. */
export function openStageViewer(stage0, { title = '', tab = 'brief' } = {}) {
  open?.close();
  const stage = normalizeStage(clone(stage0));
  const store = new ViewStore();
  store.load(stage);
  const editor = new Editor(store, null);
  let view3d = null, cur = null;

  const body = h('div.sv-body');
  const tabs = [['brief', 'Brief'], ['map', 'Skisse'], ['3d', '3D']];
  const tabBar = h('div.sv-tabs', { role: 'tablist' }, ...tabs.map(([k, l]) => h('button.sv-tab', { type: 'button', role: 'tab', 'data-tab': k, text: l, onclick: () => show(k) })));
  const close = () => {
    if (view3d) { view3d.setActive(false); try { view3d.renderer?.dispose(); view3d.renderer?.forceContextLoss?.(); } catch { /* ignorer */ } }
    if (el.open) el.close();
    el.remove();
    document.body.classList.remove('sv-open');
    open = null;
  };
  // Egen modal <dialog>, så visningen også legger seg over andre dialoger (f.eks. biblioteket). Esc lukker.
  const el = h('dialog.stage-viewer', { 'aria-label': 'Stagen: ' + (title || stage.meta.title || '') },
    h('div.sv-head', {}, h('strong', { text: title || stage.meta.title || 'Stage' }), h('button.sv-close', { type: 'button', text: '✕ Lukk', 'aria-label': 'Lukk visningen', onclick: close })),
    tabBar, body);

  // ---------- Brief ----------
  const briefPane = () => h('div.sv-brief', { html: briefHtml(stage, null, { targets: true }) });

  // ---------- Skisse: SVG-kopi med panorering (én finger / mus) og knipe-zoom (to fingre / hjul) ----------
  const mapPane = () => {
    const tmp = h('div.sv-tmp');
    el.append(tmp);
    const plan = new Plan2D(tmp, store, editor);
    const { svg } = plan.exportSvg(1000);
    tmp.remove();
    const frame = h('div.sv-map', { html: svg });
    const s = frame.querySelector('svg');
    s.removeAttribute('class');
    s.classList.add('sv-svg');
    const vb0 = s.getAttribute('viewBox').split(/\s+/).map(Number);
    let vb = [...vb0];
    const apply = () => s.setAttribute('viewBox', vb.join(' '));
    const zoomAt = (f, cx, cy) => {
      const r = s.getBoundingClientRect();
      // Punktet under fingrene/musa står stille. preserveAspectRatio: regn ut skalaen fra den største siden.
      const k = Math.max(vb[2] / r.width, vb[3] / r.height);
      const px = vb[0] + (vb[2] - r.width * k) / 2 + (cx - r.left) * k, py = vb[1] + (vb[3] - r.height * k) / 2 + (cy - r.top) * k;
      const w = Math.min(vb0[2] * 1.5, Math.max(vb0[2] / 25, vb[2] / f)), hh = w * vb[3] / vb[2];
      vb = [px - (px - vb[0]) * (w / vb[2]), py - (py - vb[1]) * (hh / vb[3]), w, hh];
      apply();
    };
    const pts = new Map();
    let last = null;
    s.addEventListener('pointerdown', (e) => { s.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); last = null; });
    s.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      const prev = pts.get(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const r = s.getBoundingClientRect(), k = Math.max(vb[2] / r.width, vb[3] / r.height);
      if (pts.size === 1) { vb[0] -= (e.clientX - prev.x) * k; vb[1] -= (e.clientY - prev.y) * k; apply(); return; }
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (last) zoomAt(d / last, (a.x + b.x) / 2, (a.y + b.y) / 2);
      last = d;
    });
    const up = (e) => { pts.delete(e.pointerId); last = null; };
    s.addEventListener('pointerup', up);
    s.addEventListener('pointercancel', up);
    s.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY); }, { passive: false });
    const mid = (f) => { const r = s.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); };
    const legend = legendHtml(stage);
    return h('div.sv-mapwrap', {}, frame,
      h('div.sv-tools', {}, h('button', { type: 'button', text: '−', 'aria-label': 'Zoom ut', onclick: () => mid(1 / 1.4) }), h('button', { type: 'button', text: '⤢ Vis hele', onclick: () => { vb = [...vb0]; apply(); } }), h('button', { type: 'button', text: '+', 'aria-label': 'Zoom inn', onclick: () => mid(1.4) })),
      h('p.sv-hint', { text: 'Dra for å flytte, knip (eller rull) for å zoome.' }),
      legend ? h('div.sv-legend', { html: legend }) : null);
  };

  // ---------- 3D: egen visning med en kopi av stagen (lastes først når fanen åpnes) ----------
  const pane3d = () => {
    const host = h('div.sv-3d');
    const wrap = h('div.sv-3dwrap', {}, host,
      h('div.sv-tools', {},
        h('button', { type: 'button', text: '⤢ Oversikt', onclick: () => view3d?.frame() }),
        h('button', { type: 'button', text: '⬇ Ovenfra', onclick: () => view3d?.topView() }),
        h('button', { type: 'button', text: '−', 'aria-label': 'Lenger unna', onclick: () => view3d?.zoom(1 / 1.3) }),
        h('button', { type: 'button', text: '+', 'aria-label': 'Nærmere', onclick: () => view3d?.zoom(1.3) })),
      h('p.sv-hint', { text: 'Dra med én finger for å snu, knip for å zoome. Med mus: dra for å snu, rull for å zoome.' }));
    import('../view/view3d.js').then(({ View3D }) => {
      if (!host.isConnected) return;
      view3d = new View3D(host, store, editor);
      if (view3d.navHelp) view3d.navHelp.hidden = true;
      view3d.setActive(true);
      view3d.frame();
    }).catch(() => host.append(h('p.pad.warn', { text: '3D kunne ikke lastes. Sjekk nettforbindelsen – 3D må lastes ned første gang.' })));
    return wrap;
  };

  const panes = {};
  function show(k) {
    cur = k;
    for (const b of tabBar.children) { const on = b.dataset.tab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    if (view3d) view3d.setActive(k === '3d');
    panes[k] ||= k === 'brief' ? briefPane() : k === 'map' ? null : pane3d();
    body.replaceChildren(panes[k] || (panes[k] = mapPane()));
    if (k === '3d' && view3d) view3d.setActive(true);
  }

  el.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(el);
  el.showModal();
  document.body.classList.add('sv-open');
  show(tab);
  open = { close, el, show, get tab() { return cur; } };
  return open;
}
