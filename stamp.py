"""Run this before every upload:  python stamp.py

Browsers keep each file for a while, one by one. Without this, a visitor can get the new page with an old stylesheet or
script right after an update. It writes a short fingerprint of every file into index.html, so each version of the page
asks for exactly the files that belong to it, and files that didn't change are not downloaded again.
"""
import hashlib, json, pathlib, re

root = pathlib.Path(__file__).parent
mark = lambda f: f'{f}?v={hashlib.sha256((root / f).read_bytes()).hexdigest()[:8]}'
files = sorted(p.relative_to(root).as_posix() for p in root.glob('js/*.js')) + ['model/man.bin']
page = root / 'index.html'; old = page.read_text(encoding='utf8')

new, a = re.subn(r'href="style\.css[^"]*"', f'href="{mark("style.css")}"', old)
new, b = re.subn(r'(<script type="importmap">).*?(</script>)', lambda m: m[1] + json.dumps({'imports': {f'./{f}': f'./{mark(f)}' for f in files}}, separators=(',', ':')) + m[2], new, flags=re.S)
assert a == b == 1, 'index.html is missing its stylesheet or import map'
page.write_text(new, encoding='utf8', newline='\n'); print(f'{len(files) + 1} files stamped,', 'page updated' if new != old else 'nothing changed')
