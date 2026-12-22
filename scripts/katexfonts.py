# Builds the script-size maths fonts and metrics (run once; outputs are committed):
#   fontforge -lang=py -script scripts/katexfonts.py
# KaTeX draws a superscript by shrinking its 10pt fonts to 0.7em; TeX uses the 7pt designs (cmr7, cmmi7,
# cmsy7…), which are wider and heavier, and 5pt ones for second-level scripts; 8pt, 9pt and 12pt are the text
# of a footnote, an abstract (\small) and a 12pt paper. Outputs, in src/doc/tex:
# - fonts/katex-<main|math|ams><7|5>.woff2: those designs' glyphs at the code points KaTeX's own font
#   uses, which fonts.css swaps in for KaTeX's .size3 and .size1 pieces (missing ones fall back to KaTeX);
# - katexmetrics.json: their TFM boxes in KaTeX's format (Main-Regular-7…), which KaTeX lays scripts out
#   with (vite.config.ts lets it look them up by size);
# - mathkern.json: cmmi's kerns between letters and the next character (V, before a comma), which KaTeX
#   doesn't apply, and italic corrections, which it drops inside merged letters (render.ts adds both).
import fontforge, subprocess, os, json, re

ROOT = os.path.join(os.path.dirname(__file__), '..', 'src')
TEX = os.path.join(ROOT, 'doc', 'tex')
KATEX = os.path.join(ROOT, 'vendor', 'katex', 'fonts')
# KaTeX's font -> the TeX fonts its glyphs come from, at 7pt and 5pt
SETS = {
    'Main-Regular': ('main', ['cmr{}', 'cmsy{}', 'cmmi{}']),
    'Math-Italic': ('math', ['cmmi{}']),
    'AMS-Regular': ('ams', ['msam{}', 'msbm{}']),
    'Main-Bold': ('bold', ['cmbx{}', 'cmbsy{}']),
}
# KaTeX's glyph names that differ from the Type 1 names
ALIAS = {'uni0394': 'Delta', 'uni03A9': 'Omega', 'gradient': 'nabla', 'dotmath': 'periodcentered',
         'minute': 'prime', 'uni03BC': 'mu', 'uni2113': 'lscript'}
# in maths TeX takes these from cmmi (their mathcodes are in family 1), not cmr
FROM_MATH = {'comma', 'period', 'slash'}

def kpse(f):
    return subprocess.check_output(['kpsewhich', f]).decode().strip()

def tfm(name):
    """a TFM by glyph name: boxes (w, h, d, ic) and the kern program, in em"""
    names = {}
    for line in open(kpse(name + '.afm'), encoding='latin-1'):
        m = re.match(r'C (\d+) ;.*? N (\S+) ;', line)
        if m: names[int(m.group(1))] = m.group(2)
    pl = subprocess.check_output(['tftopl', kpse(name + '.tfm')]).decode('latin-1')
    code = lambda c, v: ord(v) if c == 'C' else int(v, 8)
    box, kern = {}, {}
    for c, v, body in re.findall(r'\(CHARACTER ([CO]) (\S+)\n(.*?)\n   \)', pl, re.S):
        d = dict((k, float(x)) for k, x in re.findall(r'\((CHARWD|CHARHT|CHARDP|CHARIC) R (-?[\d.]+)\)', body))
        box[names.get(code(c, v))] = (d.get('CHARWD', 0), d.get('CHARHT', 0), d.get('CHARDP', 0), d.get('CHARIC', 0))
    lk = re.search(r'\(LIGTABLE\n(.*?)\n   \)', pl, re.S)
    labels = []
    for line in (lk.group(1).split('\n') if lk else []):
        line = line.strip()
        m = re.match(r'\(LABEL ([CO]) (\S+)\)', line)
        if m: labels.append(names.get(code(m.group(1), m.group(2)))); continue
        m = re.match(r'\(KRN ([CO]) (\S+) R (-?[\d.]+)\)', line)
        if m:
            # (of two entries for a pair TeX uses the first)
            for a in labels: kern.setdefault(a, {}).setdefault(names.get(code(m.group(1), m.group(2))), float(m.group(3)))
            continue
        if line.startswith('(STOP'): labels = []
    return box, kern

metrics, kerns = {}, {}
for kname, (short, srcs) in SETS.items():
    k = fontforge.open(os.path.join(KATEX, f'KaTeX_{kname}.woff2'))
    want = [(g.unicode, g.glyphname) for g in k.glyphs() if g.unicode > 32]
    for size in ((5, 6, 7, 8, 9, 12) if short != 'ams' else (5, 6, 7, 8, 9)):
        # 12pt papers set text-size maths in cmmi12 and cmr12, but symbols in cmsy10 (there is no cmsy12)
        names = [s.format(10 if size == 12 and s.startswith(('cmsy', 'cmbsy')) else size) for s in srcs]
        fonts = [fontforge.open(kpse(n + '.pfb')) for n in names]
        tfms = [tfm(n) for n in names]
        for f in fonts: f.encoding = 'UnicodeFull'
        out = fontforge.font(); out.encoding = 'UnicodeFull'; out.em = 1000
        mm, missing = {}, []
        for u, name in want:
            src = None
            order = list(range(len(fonts)))[::-1] if name in FROM_MATH else range(len(fonts))
            for i in order:
                f = fonts[i]
                for cand in (name, ALIAS.get(name)):
                    if cand and cand in f: src = (i, cand); break
                if src: break
                hit = [g for g in f.glyphs() if g.unicode == u]
                if hit: src = (i, hit[0].glyphname); break
            if not src: missing.append(name); continue
            i, g = src
            f = fonts[i]
            f.selection.select(g); f.copy()
            out.selection.select(u); out.paste()
            out[u].glyphname = name; out[u].width = f[g].width
            w, h, d, ic = tfms[i][0].get(g, (0, 0, 0, 0))
            # cmmi's accents sit by the kern against its skew character (the tie)
            skew = tfms[i][1].get(g, {}).get('tie', 0) if names[i].startswith('cmmi') else 0
            mm[str(u)] = [d, h, ic, skew, w]
        metrics[f'{kname}-{size}'] = mm
        # advance widths to TeX's own (the Type 1 widths are rounded to 1/1000 em): a finer em first
        out.em = 10000
        for u, name in want:
            if str(u) in mm and u in out: out[u].width = round(mm[str(u)][4] * 10000)
        # vertical metrics as KaTeX's own font has them, so its boxes sit the same
        for a in ('hhea_ascent', 'hhea_descent', 'os2_typoascent', 'os2_typodescent', 'os2_winascent', 'os2_windescent'):
            setattr(out, a, getattr(k, a) * 1000 // k.em)
        out.os2_use_typo_metrics = k.os2_use_typo_metrics
        for a in ('hhea_ascent_add', 'hhea_descent_add', 'os2_typoascent_add', 'os2_typodescent_add', 'os2_winascent_add', 'os2_windescent_add'):
            setattr(out, a, False)
        nm = f'katex-{short}{size}'
        if short == 'bold': out.weight = 'Bold'; out.os2_weight = 700
        out.fontname = 'Alx-' + nm; out.familyname = 'Alx ' + nm; out.fullname = 'Alx ' + nm
        out.generate(os.path.join(TEX, 'fonts', nm + '.woff2'))
        print(nm, len(want) - len(missing), 'of', len(want), 'missing:', ' '.join(missing[:40]))
    if kname == 'Math-Italic':
        # letter kerns, keyed by the characters KaTeX writes
        uni = {g.glyphname: chr(g.unicode) for g in k.glyphs() if g.unicode > 32}
        back = {v: kk for kk, v in ALIAS.items()}
        ch = lambda n: n and (uni.get(back.get(n, n)) or {'comma': ',', 'period': '.', 'slash': '/'}.get(n))
        for size in (12, 10, 9, 8, 7, 6, 5):
            # and italic corrections: KaTeX keeps only the last one when it merges letters into one span
            t = kerns.setdefault(str(size), {'kern': {}, 'ic': {}})
            box, prog = tfm(f'cmmi{size}')
            for a, v in box.items():
                if ch(a) and v[3]: t['ic'][ch(a)] = v[3]
            for a, row in prog.items():
                for b, v in row.items():
                    if ch(a) and ch(b) and b != 'tie': t['kern'].setdefault(ch(a), {})[ch(b)] = v

# TeX's maths parameters (cmsy's fontdimens 1-22) at each size, named as KaTeX names them
sigmas = {}
for size in (5, 6, 7, 8, 9, 10):
    pl = subprocess.check_output(['tftopl', kpse(f'cmsy{size}.tfm')]).decode('latin-1')
    pm = re.search(r'\(FONTDIMEN(.*?)\n   \)', pl, re.S).group(1)
    names = {'XHEIGHT': 'xHeight', 'EXTRASPACE': 'extraSpace', 'SUPDROP': 'supDrop', 'SUBDROP': 'subDrop', 'AXISHEIGHT': 'axisHeight'}
    m = {names.get(k, k.lower()): float(v) for k, v in re.findall(r'\((\w+) R (-?[\d.]+)\)', pm)}
    sigmas[str(size)] = m
json.dump(sigmas, open(os.path.join(TEX, 'katexsigma.json'), 'w'), separators=(',', ':'))

json.dump(metrics, open(os.path.join(TEX, 'katexmetrics.json'), 'w'), separators=(',', ':'))
json.dump(kerns, open(os.path.join(TEX, 'mathkern.json'), 'w', encoding='utf-8'), separators=(',', ':'), ensure_ascii=False)
print('metrics', {k: len(v) for k, v in metrics.items()}, 'kerns', {s: sum(len(v) for v in t['kern'].values()) for s, t in kerns.items()})
