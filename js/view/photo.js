// Fototeksturer til 3D (mappen textures/, CC0 fra Poly Haven, se README).
// Detaljteksturene er nøytrale (lys grå med struktur): materialets farge bestemmer tonen. Til bildet er lastet,
// vises en jevn flate i samme lysstyrke, så 3D virker med en gang og også uten nett.
import * as THREE from 'three';

/** Alle filene i textures/ (lagres for bruk uten nett). */
export const TEXTURE_URLS = ['grus', 'grus-n', 'skogbunn', 'finer', 'lekt', 'bord', 'bord-n', 'betong', 'himmel', 'gran', 'granbar'].map((n) => new URL(`../../textures/${n}.webp`, import.meta.url).href);
const DIR = new URL('../../textures/', import.meta.url).href;
const images = new Map(); // filnavn → Promise<HTMLImageElement | null>
const textures = new Map();
/** Sier fra når en tekstur er lastet ('load'), så visningen kan tegnes på nytt. */
export const photoEvents = new EventTarget();

function loadImage(file) {
  if (!images.has(file)) {
    images.set(file, new Promise((resolve) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => { console.warn('Tekstur mangler:', file); resolve(null); };
      i.src = DIR + file;
    }));
  }
  return images.get(file);
}

/** Alle teksturer som er bedt om, er lastet (eller har feilet). Høyst ms millisekunder. */
export const photosReady = (ms = 6000) => Promise.race([Promise.all([...images.values()]), new Promise((r) => setTimeout(r, ms))]);

/**
 * Tekstur fra textures/. opts: fill = farge til bildet er lastet, data = normalkart (ikke farge),
 * repeat = [u, v] repetisjoner per UV-enhet, offset = forskyvning, clamp = ingen gjentakelse.
 */
export function photo(file, { fill = '#dcdcdc', data = false, repeat = [1, 1], offset = [0, 0], clamp = false } = {}) {
  const key = JSON.stringify([file, data, repeat, offset, clamp]);
  if (textures.has(key)) return textures.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = 2;
  const x = c.getContext('2d'); x.fillStyle = data ? '#8080ff' : fill; x.fillRect(0, 0, 2, 2);
  const t = new THREE.Texture(c);
  if (!data) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.set(repeat[0], repeat[1]);
  t.offset.set(offset[0], offset[1]);
  t.needsUpdate = true;
  textures.set(key, t);
  loadImage(file).then((img) => {
    if (!img) return;
    t.dispose(); // ny størrelse: teksturen må opprettes på nytt på skjermkortet
    t.image = img;
    t.needsUpdate = true;
    photoEvents.dispatchEvent(new Event('load'));
  });
  return t;
}

/** Støy til skyggeprogrammene (verdistøy og fbm i planet). */
const NOISE = /* glsl */`
  float bbHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float bbNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(bbHash(i), bbHash(i + vec2(1, 0)), f.x), mix(bbHash(i + vec2(0, 1)), bbHash(i + vec2(1, 1)), f.x), f.y); }
  float bbFbm(vec2 p) { return bbNoise(p) * .55 + bbNoise(p * 2.17 + 7.3) * .28 + bbNoise(p * 4.61 + 3.1) * .17; }
`;

const groundMats = new Map();
/**
 * Grus lagt ut etter posisjonen i verden, sett fra siden flaten vender mot (triplanar). Dermed får bakke, skråninger og
 * hjørner samme kornstørrelse uansett retning – ingen strekk eller striper. To utsnitt blandes, så mønsteret ikke gjentar seg synlig.
 * Attributtet «veg» (0 = grus, 1 = skogbunn, 2 = mørk skog på avstand) styrer overgangen til vegetasjon.
 */
export function gravelMaterial(color, { doubleSide = false } = {}) {
  const key = color + doubleSide;
  if (groundMats.has(key)) return groundMats.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 1, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide });
  const uniforms = {
    tGrus: { value: photo('grus.webp', { fill: '#b8b8b8' }) },
    tGrusN: { value: photo('grus-n.webp', { data: true }) },
    tSkog: { value: photo('skogbunn.webp', { fill: '#5a5428' }) },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float veg;\nvarying vec3 vWp;\nvarying vec3 vWn;\nvarying float vVeg;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;\nvWn = mat3(modelMatrix) * objectNormal;\nvVeg = veg;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tGrus; uniform sampler2D tGrusN; uniform sampler2D tSkog;
        varying vec3 vWp; varying vec3 vWn; varying float vVeg;
        ${NOISE}
        const mat2 bbRot = mat2(.82, .57, -.57, .82);
        vec3 bbGrus(vec2 p) { return mix(texture2D(tGrus, p / 2.2).rgb, texture2D(tGrus, bbRot * p / 2.7 + .37).rgb, smoothstep(.35, .65, bbNoise(p * .45))); }`)
      .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWn) * (gl_FrontFacing ? 1. : -1.);
        vec3 bw = pow(abs(wn), vec3(6.)); bw /= bw.x + bw.y + bw.z;
        vec3 grus = vec3(0.);
        if (bw.x > .01) grus += bw.x * bbGrus(vWp.zy);
        if (bw.y > .01) grus += bw.y * bbGrus(vWp.xz);
        if (bw.z > .01) grus += bw.z * bbGrus(vWp.xy + 3.7);
        float bbBig = bbFbm(vWp.xz * .07 + vWp.y * .05), bbMid = bbFbm(vWp.xz * .55 + vWp.y * .4);
        grus *= (.80 + .40 * bbBig) * (.90 + .20 * bbMid); // fuktige og tørre felt
        float bbV = smoothstep(.38, .62, vVeg + (bbFbm(vWp.xz * .6 + vWp.y * .3) - .5) * .9 * step(.01, vVeg));
        vec3 skog = texture2D(tSkog, vWp.xz / 3.1).rgb * mix(vec3(.95, .62, .85), vec3(.62, .66, .80), bbFbm(vWp.xz * .13)) * (.6 + .7 * bbFbm(vWp.xz * .23));
        skog = mix(skog, vec3(.030, .042, .020) * (.6 + .9 * bbFbm(vWp.xz * .05)), clamp(vVeg - 1., 0., 1.));
        diffuseColor.rgb = mix(diffuseColor.rgb * grus, skog, bbV);`)
      .replace('#include <normal_fragment_maps>', `
        vec3 nAcc = vec3(0.);
        if (bw.x > .01) { vec3 t = texture2D(tGrusN, vWp.zy / 2.2).xyz * 2. - 1.; nAcc += bw.x * vec3(t.z * wn.x, t.y + wn.y, t.x + wn.z); }
        if (bw.y > .01) { vec3 t = texture2D(tGrusN, vWp.xz / 2.2).xyz * 2. - 1.; nAcc += bw.y * vec3(t.x + wn.x, t.z * wn.y, t.y + wn.z); }
        if (bw.z > .01) { vec3 t = texture2D(tGrusN, (vWp.xy + 3.7) / 2.2).xyz * 2. - 1.; nAcc += bw.z * vec3(t.x + wn.x, t.y + wn.y, t.z * wn.z); }
        normal = normalize((viewMatrix * vec4(normalize(mix(nAcc, wn, .25 + .5 * bbV)), 0.)).xyz);`);
  };
  m.customProgramCacheKey = () => 'bb-grus';
  groundMats.set(key, m);
  return m;
}
