"""Lager versjonsnummeret og fillista som sw.js bruker. Kjøres før hver publisering:

    py tools/versjon.py            skriver js/version.js og lista i sw.js
    py tools/versjon.py --sjekk    bare kontroll (feilkode 1 hvis noe er endret siden sist)
"""
import datetime, hashlib, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
TEXT = {'.html', '.js', '.css', '.webmanifest'}


def files():
    out = [ROOT / 'index.html', ROOT / 'manifest.webmanifest']
    for folder in ('css', 'js', 'icons', 'textures'):
        out += [p for p in (ROOT / folder).rglob('*') if p.is_file()]
    return sorted(out, key=lambda p: p.relative_to(ROOT).as_posix())


def digest(path):
    data = path.read_bytes()
    if path.suffix in TEXT and b'\r\n' in data:  # GitHub Pages serverer filene med LF (.gitattributes)
        sys.exit(f'{path.relative_to(ROOT)} har Windows-linjeskift. Lagre den med LF.')
    return hashlib.sha256(data).hexdigest()[:16]


def main():
    check = '--sjekk' in sys.argv
    vfile, sw = ROOT / 'js' / 'version.js', ROOT / 'sw.js'
    hashes = {p.relative_to(ROOT).as_posix(): digest(p) for p in files() if p != vfile}
    short = hashlib.sha256('\n'.join(f'{k} {v}' for k, v in hashes.items()).encode()).hexdigest()[:6]
    vtext, swtext = vfile.read_text('utf-8'), sw.read_text('utf-8')
    old = re.search(r"VERSION = '([^']*)'", vtext).group(1)
    version = old if old.endswith(short) else f'{datetime.date.today():%d.%m.%Y}-{short}'  # uendret innhold: samme versjon
    vnew = re.sub(r"VERSION = '[^']*'", f"VERSION = '{version}'", vtext)
    hashes['js/version.js'] = hashlib.sha256(vnew.encode()).hexdigest()[:16]
    rows = ''.join(f"  '{k}': '{v}',\n" for k, v in sorted(hashes.items()))
    block = f"// <filer>\nconst VERSION = '{version}';\nconst FILES = {{\n{rows}}};\n// </filer>"
    swnew = re.sub(r'// <filer>.*?// </filer>', lambda _: block, swtext, flags=re.S)
    if check:
        ok = vnew == vtext and swnew == swtext
        print('OK' if ok else 'Kjør py tools/versjon.py før publisering.', version)
        sys.exit(0 if ok else 1)
    vfile.write_text(vnew, 'utf-8', newline='\n')
    sw.write_text(swnew, 'utf-8', newline='\n')
    print(f'Versjon {version}: {len(hashes)} filer')


main()
