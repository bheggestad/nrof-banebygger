// Leser første regneark i en Excel-fil (.xlsx) til rader med tekst – uten eksterne biblioteker.
// En .xlsx er en zip-fil med XML: zip-katalogen leses direkte, og innholdet pakkes ut med
// nettleserens DecompressionStream. Bare tekst og tall leses (ingen formler, formatering eller datoer).

/** Filene i zip-arkivet: navn → { method, data }. */
function unzip(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let end = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Filen er ikke en gyldig Excel-fil (.xlsx).');
  const count = dv.getUint16(end + 10, true);
  let p = dv.getUint32(end + 16, true);
  const files = new Map(), dec = new TextDecoder();
  for (let k = 0; k < count && dv.getUint32(p, true) === 0x02014b50; k++) {
    const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    files.set(name, { method, data: u8.subarray(start, start + size) });
    p += 46 + nl + xl + cl;
  }
  return files;
}

async function inflate({ method, data }) {
  if (method === 0) return data;
  if (method !== 8) throw new Error('Ukjent komprimering i Excel-filen.');
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}

const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const tags = (el, name) => [...el.getElementsByTagName(name)];
/** «C12» → 2 (kolonneindeks fra 0). */
const colOf = (ref) => { let n = 0; for (const ch of String(ref).replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return Math.max(0, n - 1); };

/** Rader (lister med tekst) fra første ark i arbeidsboken. */
export async function readXlsx(buffer) {
  const files = unzip(new Uint8Array(buffer));
  const text = async (name) => { const f = files.get(name); return f ? new TextDecoder().decode(await inflate(f)) : null; };
  const shared = await text('xl/sharedStrings.xml');
  const strings = shared ? tags(xml(shared), 'si').map((si) => tags(si, 't').map((t) => t.textContent).join('')) : [];
  // Første ark: slå opp via arbeidsboken, ellers sheet1.xml.
  let sheet = 'xl/worksheets/sheet1.xml';
  try {
    const rid = tags(xml(await text('xl/workbook.xml')), 'sheet')[0]?.getAttribute('r:id');
    const rel = tags(xml(await text('xl/_rels/workbook.xml.rels')), 'Relationship').find((r) => r.getAttribute('Id') === rid);
    const t = rel?.getAttribute('Target');
    if (t) sheet = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
  } catch { /* bruk sheet1.xml */ }
  const src = await text(sheet);
  if (!src) throw new Error('Fant ikke regnearket i Excel-filen.');
  return tags(xml(src), 'row').map((row) => {
    const out = [];
    for (const c of tags(row, 'c')) {
      const t = c.getAttribute('t'), v = tags(c, 'v')[0]?.textContent ?? '';
      const ref = c.getAttribute('r');
      out[ref ? colOf(ref) : out.length] = t === 's' ? strings[+v] ?? '' : t === 'inlineStr' ? tags(c, 't').map((x) => x.textContent).join('') : v;
    }
    return Array.from(out, (x) => x ?? '');
  });
}
