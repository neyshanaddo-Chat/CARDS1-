"""Builds public/artkit.js: the character drawing kit (Python, in src/) compiled for the browser.
Only needed after changing the art kit. Needs: pip install transcrypt fonttools, and Node (npx esbuild).
Run from the project folder:  python3 tools/artkit/build.py"""
import os, sys, json, base64, shutil, subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
SRC = os.path.join(HERE, 'src')
FONTS = os.path.join(HERE, 'fonts')

# 1. Python -> JavaScript modules (operator overloading and keyword arguments on, so the code means the same thing)
shutil.rmtree(os.path.join(SRC, '__target__'), ignore_errors=True)
subprocess.run([sys.executable, '-m', 'transcrypt', '-b', '-n', '-o', '-k', 'artkit.py'], cwd=SRC, check=True, stdout=subprocess.DEVNULL)
rt = os.path.join(SRC, '__target__', 'org.transcrypt.__runtime__.js')
s = open(rt).read()
s = s.replace("if (typeof a == 'object' && '", "if (a && typeof a == 'object' && '").replace("typeof b == 'object' && '", "b && typeof b == 'object' && '")
s = s.replace("export var py_enumerate = __enumerate__;",
              "export var py_enumerate = function (it, st) { return Array.from (__enumerate__ (it, st === undefined ? 0 : st)); };")
open(rt, 'w').write(s)

# 2. One plain script. Strict mode matters: the compiled keyword arguments break without it.
out = os.path.join(SRC, '__target__', 'bundle.js')
subprocess.run([os.environ.get('ESBUILD') or 'npx', *([] if os.environ.get('ESBUILD') else ['--yes', 'esbuild@0.24.2']), os.path.join(HERE, 'entry.js'), '--bundle', '--format=iife', '--minify',
                '--target=es2019', '--banner:js="use strict";', '--outfile=' + out], check=True)

# 3. Data the card creator needs: the 60 starting characters, and the card fonts (with Anton's letter widths for fitting text)
roster = json.load(open(os.path.join(SRC, 'roster.json')))
cards = json.load(open(os.path.join(ROOT, 'cards', 'cards.json')))
names = {}
for c in cards:
    b = os.path.basename(c.get('image') or '')[:-4]
    if b in roster and b not in names:
        names[b] = [c['name'], c['type']]
fonts = {k: base64.b64encode(open(os.path.join(FONTS, f), 'rb').read()).decode() for k, f in
         (('anton', 'anton-400.woff2'), ('oswald', 'oswald-400.woff2'), ('oswaldBold', 'oswald-700.woff2'), ('cinzel', 'cinzel-700.woff2'))}
from fontTools.ttLib import TTFont
f = TTFont(os.path.join(FONTS, 'anton-400.woff2')); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
adv = ''.join(chr(min(126, 32 + round(f['hmtx'][cmap[i]][0] / upm * 90))) if i in cmap else '?' for i in range(32, 127))
cap = f['OS/2'].sCapHeight / upm
data = ('(function(A){A.ROSTER=%s;A.NAMES=%s;A.FONTS=%s;A.ANTON={adv:%s,cap:%.4f};})(window.ArtKit);'
        % (json.dumps(roster, separators=(',', ':')), json.dumps(names, separators=(',', ':')),
           json.dumps(fonts), json.dumps(adv), cap))
js = ('// Built by tools/artkit/build.py from tools/artkit/src (the same drawing code as the card art). Do not edit by hand.\n'
      + open(out).read() + data + '\n')
open(os.path.join(ROOT, 'public', 'artkit.js'), 'w').write(js)
shutil.rmtree(os.path.join(SRC, '__target__'), ignore_errors=True)
print('Wrote public/artkit.js (%d KB)' % (len(js) // 1024))
