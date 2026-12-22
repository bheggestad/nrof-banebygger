// Slår sammen delene i en 3D-modell: én mesh per materiale (og skyggevalg). Riflen har ~150 deler, men bare
// noen få materialer – med færre tegnekall går 3D jevnere på mobil og nettbrett. Modellen ser helt lik ut.
// Modellbyggerne (models3d.js) er uendret; sammenslåingen skjer i 3D-visningen før objektet legges i scenen.
import * as THREE from 'three';

const V = new THREE.Vector3(), N3 = new THREE.Matrix3(), REL = new THREE.Matrix4();
const BASE_COMPILE = THREE.Material.prototype.onBeforeCompile;
const SIZE = { uv: 2, normal: 3 }, sizeOf = (g, k) => g.attributes[k]?.itemSize ?? SIZE[k] ?? 3;

/** Kan meshen slås sammen med andre? (vanlig mesh, ett materiale, vanlige attributter) */
function mergeable(m) {
  const g = m.geometry;
  if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || Array.isArray(m.material) || !g?.isBufferGeometry) return false;
  if (!g.attributes.position || Object.keys(g.morphAttributes || {}).length || g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return false;
  return Object.values(g.attributes).every((a) => a.isBufferAttribute && !a.isInterleavedBufferAttribute);
}

/**
 * Attributtene som tas med. Vanlige materialer får alltid normal og uv (deler uten uv får 0,0 – det samme
 * shaderen leser når attributtet mangler), så deler med og uten uv kan slås sammen. Egne shadere beholder alt som det er.
 */
function attrsFor(m) {
  const g = m.geometry, mt = m.material;
  if (mt.onBeforeCompile !== BASE_COMPILE || mt.isShaderMaterial) return Object.keys(g.attributes).sort();
  const keep = new Set(['position', 'normal', 'uv']);
  for (const k of Object.keys(g.attributes)) if (k !== 'color' || mt.vertexColors) keep.add(k);
  return [...keep].sort();
}

/**
 * Gir en ny gruppe med de sammenslåtte delene (samme transform som root). Deler som ikke kan slås sammen
 * (flere materialer, instanser, linjer o.l.) flyttes over uendret. Gir root tilbake hvis ingenting kan slås sammen.
 */
export function mergeModel(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map(), keep = [];
  let parts = 0;
  const walk = (o) => {
    for (const c of o.children) {
      if (!c.visible) { keep.push(c); continue; }
      if (mergeable(c)) {
        const names = attrsFor(c), g = c.geometry;
        const sig = names.map((k) => k + sizeOf(g, k)).join(',');
        const key = [c.material.uuid, c.castShadow, c.receiveShadow, c.renderOrder, c.frustumCulled, c.layers.mask, sig].join('|');
        if (!buckets.has(key)) buckets.set(key, { names, list: [] });
        buckets.get(key).list.push(c);
        parts++;
        if (c.children.length) walk(c);
      } else if (c.isGroup || c.type === 'Object3D') walk(c);
      else keep.push(c);
    }
  };
  walk(root);
  if (![...buckets.values()].some((b) => b.list.length > 1)) return root;

  const out = new THREE.Group();
  out.name = root.name;
  out.userData = { ...root.userData, parts };
  out.position.copy(root.position); out.quaternion.copy(root.quaternion); out.scale.copy(root.scale);
  const local = (o) => REL.multiplyMatrices(inv, o.matrixWorld);
  for (const { names, list } of buckets.values()) {
    const first = list[0];
    if (list.length === 1) { // alene: beholdes som den er, bare flyttet rett under den nye gruppen
      local(first).decompose(first.position, first.quaternion, first.scale);
      first.clear(); // eventuelle barn er allerede sortert for seg (matrixWorld er regnet ut på forhånd)
      out.add(first);
      continue;
    }
    out.add(mergeList(list, names, local));
  }
  for (const k of keep) { local(k).decompose(k.position, k.quaternion, k.scale); out.add(k); }
  return out;
}

function mergeList(list, names, local) {
  let nv = 0, ni = 0;
  for (const m of list) {
    const g = m.geometry, n = g.attributes.position.count;
    nv += n; ni += g.index ? g.index.count : n;
  }
  const arrays = {}, sizes = {};
  for (const k of names) { sizes[k] = sizeOf(list[0].geometry, k); arrays[k] = new Float32Array(nv * sizes[k]); }
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  for (const m of list) {
    const g = m.geometry, M = local(m), n = g.attributes.position.count, flip = M.determinant() < 0;
    N3.getNormalMatrix(M);
    if (!g.attributes.normal && arrays.normal) g.computeVertexNormals();
    for (const k of names) {
      const a = g.attributes[k], out = arrays[k], s = sizes[k];
      if (!a) continue; // mangler (uv): står igjen som nuller
      for (let i = 0; i < n; i++) {
        const o = (vo + i) * s;
        if (k === 'position') { V.fromBufferAttribute(a, i).applyMatrix4(M); out[o] = V.x; out[o + 1] = V.y; out[o + 2] = V.z; }
        else if (k === 'normal') { V.fromBufferAttribute(a, i).applyNormalMatrix(N3); out[o] = V.x; out[o + 1] = V.y; out[o + 2] = V.z; }
        else if (k === 'tangent') { V.fromBufferAttribute(a, i).transformDirection(M); out[o] = V.x; out[o + 1] = V.y; out[o + 2] = V.z; out[o + 3] = a.getW(i) * (flip ? -1 : 1); }
        else { out[o] = a.getX(i); if (s > 1) out[o + 1] = a.getY(i); if (s > 2) out[o + 2] = a.getZ(i); if (s > 3) out[o + 3] = a.getW(i); }
      }
    }
    // Speilvendte deler (negativ skala): snu trekantene, ellers vender forsiden innover.
    const idx = g.index, cnt = idx ? idx.count : n;
    for (let i = 0; i < cnt; i += 3) {
      const a = idx ? idx.getX(i) : i, b = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      index[io + i] = vo + a; index[io + i + 1] = vo + (flip ? c : b); index[io + i + 2] = vo + (flip ? b : c);
    }
    vo += n; io += cnt;
  }
  const geo = new THREE.BufferGeometry();
  for (const k of names) geo.setAttribute(k, new THREE.BufferAttribute(arrays[k], sizes[k]));
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  const f = list[0], mesh = new THREE.Mesh(geo, f.material);
  Object.assign(mesh, { castShadow: f.castShadow, receiveShadow: f.receiveShadow, renderOrder: f.renderOrder, frustumCulled: f.frustumCulled, name: 'samlet' });
  mesh.layers.mask = f.layers.mask;
  return mesh;
}
