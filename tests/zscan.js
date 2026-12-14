// Finner flater som ligger i samme plan og overlapper med ulikt utseende – de gir «blafring» (z-fighting) i 3D.
// Brukes av tests/smoke.html. Flater som vender ned mot bakken (y ≈ 0) ses aldri og hoppes over.
import * as THREE from 'three';

const r3 = (v) => +v.toFixed(3);
const desc = (m) => { const p = m.geometry.parameters || {}; const dims = ['width', 'height', 'depth', 'radius', 'radiusTop'].filter((k) => k in p).map((k) => r3(p[k])); return (dims.length ? '(' + dims.join('×') + ')' : '') + '@' + [m.position.x, m.position.y, m.position.z].map(r3).join(','); };
const look = (m) => [m.color?.getHexString(), m.map?.uuid, m.emissive?.getHexString(), m.opacity].join('|');

/**
 * @param {THREE.Object3D} root
 * @param {{ gap?: number }} opts gap: største avstand mellom planene som regnes som «samme plan» (m)
 * @returns {{ a: string, b: string, at: number[], gap: number }[]}
 */
export function coplanarOverlaps(root, { gap = 0.00025 } = {}) {
  root.updateMatrixWorld(true);
  const tris = [];
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  root.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const geo = m.geometry, pos = geo.attributes.position, idx = geo.index;
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: idx ? idx.count : pos.count, materialIndex: 0 }];
    for (const gr of groups) {
      const mt = mats[gr.materialIndex ?? 0];
      if (!mt || mt.visible === false || mt.colorWrite === false) continue;
      const ds = mt.side === THREE.DoubleSide, key = look(mt);
      for (let i = gr.start; i + 2 < gr.start + gr.count; i += 3) {
        const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
        A.fromBufferAttribute(pos, ia).applyMatrix4(m.matrixWorld);
        B.fromBufferAttribute(pos, ib).applyMatrix4(m.matrixWorld);
        C.fromBufferAttribute(pos, ic).applyMatrix4(m.matrixWorld);
        const n = e1.subVectors(B, A).cross(e2.subVectors(C, A));
        const len = n.length();
        if (len < 2e-7) continue; // degenerert
        n.divideScalar(len);
        if (n.y < -.9 && Math.max(A.y, B.y, C.y) < .01) continue; // underside mot bakken
        const t = { n: n.clone(), d: n.dot(A), p: [A.clone(), B.clone(), C.clone()], key, name: `${m.name || m.geometry.type}[${mt.color ? '#' + mt.color.getHexString() : ''}${mt.map ? '+tex' : ''}]${desc(m)}`, ds };
        tris.push(t);
        if (ds) tris.push({ ...t, n: n.clone().negate(), d: -t.d });
      }
    }
  });
  // Grupper på plan: avrundet normal og avstand.
  const bins = new Map();
  const nk = (n) => `${Math.round(n.x * 40)},${Math.round(n.y * 40)},${Math.round(n.z * 40)}`;
  for (const t of tris) {
    const k = nk(t.n) + '|' + Math.round(t.d / (gap * 4));
    if (!bins.has(k)) bins.set(k, []);
    bins.get(k).push(t);
  }
  const out = [], seen = new Set();
  for (const t of tris) {
    const base = nk(t.n), di = Math.round(t.d / (gap * 4));
    for (const dd of [di - 1, di, di + 1]) {
      for (const u of bins.get(base + '|' + dd) || []) {
        if (u === t || u.key === t.key) continue;
        if (t.n.dot(u.n) < .9995 || Math.abs(t.d - u.d) > gap) continue;
        if (!overlap2D(t, u)) continue;
        const pair = [t.name, u.name].sort().join(' ↔ ');
        if (seen.has(pair)) continue;
        seen.add(pair);
        const c = t.p[0].clone().add(t.p[1]).add(t.p[2]).divideScalar(3);
        out.push({ a: t.name, b: u.name, at: [c.x, c.y, c.z].map((v) => +v.toFixed(3)), gap: +Math.abs(t.d - u.d).toFixed(5) });
      }
    }
  }
  return out;
}

/** Overlapper trekantene (i samme plan) med et areal større enn null? Separerende-akse-test i 2D. */
function overlap2D(t, u) {
  const n = t.n, ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
  const pr = ax >= ay && ax >= az ? (p) => [p.y, p.z] : ay >= az ? (p) => [p.x, p.z] : (p) => [p.x, p.y];
  const P = t.p.map(pr), Q = u.p.map(pr), eps = 2e-4;
  for (const T of [P, Q]) for (let i = 0; i < 3; i++) {
    const a = T[i], b = T[(i + 1) % 3], axv = [-(b[1] - a[1]), b[0] - a[0]], l = Math.hypot(...axv);
    if (l < 1e-9) continue;
    const proj = (S) => S.map((s) => (s[0] * axv[0] + s[1] * axv[1]) / l);
    const p = proj(P), q = proj(Q);
    if (Math.min(Math.max(...p), Math.max(...q)) - Math.max(Math.min(...p), Math.min(...q)) < eps) return false;
  }
  return true;
}
