# The fonts of a paper that loads \usepackage{fourier}: Utopia for the text (T1, fourier's futs family)
# and fourier's maths letters, built the way pdflatex sets them: each character as its virtual font
# (futr8t.vf…) draws it, from the Type 1 outlines it maps to, at the VF's scale. Outputs (committed):
# src/doc/tex/fonts/<name>.woff2, and the TFM metrics added to src/doc/tex/metrics.json.
#   TEXMF=<texlive with fonts-extra> fontforge -lang=py -script scripts/utopiafonts.py
# (fourier is in texlive-fonts-extra; Utopia itself in fonts-recommended.)
import fontforge, psMat, subprocess, json, re, os, sys

FOURIER = os.environ.get('FOURIER', '/tmp/tfx/usr/share/texlive/texmf-dist/fonts')
UTOPIA = '/usr/share/texlive/texmf-dist/fonts'
ROOT = os.path.join(os.path.dirname(__file__), '..', 'src', 'doc', 'tex')

def enc(path):
    body = open(path, encoding='latin-1').read()
    body = re.sub(r'%[^\n]*', '', body)
    return re.findall(r'/([A-Za-z0-9_.]+)', body.split('[', 1)[1])

EC, R8 = enc(UTOPIA + '/enc/dvips/base/ec.enc'), enc(UTOPIA + '/enc/dvips/base/8r.enc')
# TeX's maths letters (OML): the Unicode KaTeX writes for each
OML = {}
for i, c in enumerate('ΓΔΘΛΞΠΣΥΦΨΩαβγδϵζηθικλμνξπρστυϕχψωεϑϖϱςφ'): OML[i] = ord(c)
for c in range(0x41, 0x5B): OML[c] = c
for c in range(0x61, 0x7B): OML[c] = c
OML.update({0x40: 0x2202, 0x60: 0x2113, 0x7B: 0x131, 0x7C: 0x237})

def parse_vpl(text):
    """the VF's property list: fonts it maps to, per character its metrics and MAP, the lig/kern program"""
    out = {'fonts': {}, 'chars': {}, 'lig': {}, 'param': {}}
    out['design'] = float(re.search(r'\(DESIGNSIZE R ([\d.]+)\)', text).group(1))
    pm = re.search(r'\(FONTDIMEN(.*?)\n   \)', text, re.S)
    for k, v in re.findall(r'\((\w+) R (-?[\d.]+)\)', pm.group(1)): out['param'][k] = float(v)
    for d, body in re.findall(r'\(MAPFONT D (\d+)\n(.*?)\n   \)', text, re.S):
        name = re.search(r'\(FONTNAME (\S+)\)', body).group(1); at = re.search(r'\(FONTAT R ([\d.]+)\)', body)
        at = at.group(1) if at else '1'
        out['fonts'][int(d)] = (name, float(at))
    num = lambda k, v: ord(v) if k == 'C' else int(v, 8)
    for code, body in re.findall(r'\n\(CHARACTER ([CO] \S+)\n(.*?)\n   \)(?=\n\()', text, re.S):
        c = num(*code.split())
        d = {k: float(v) for k, v in re.findall(r'\((CHARWD|CHARHT|CHARDP|CHARIC) R (-?[\d.]+)\)', body)}
        mp = re.search(r'\(MAP\n(.*?)\n      \)', body, re.S)
        d['map'] = re.findall(r'\((SELECTFONT D|SETCHAR [CO]|MOVERIGHT R|MOVEDOWN R|PUSH|POP)\s*(\S*?)\)', mp.group(1)) if mp else []
        out['chars'][c] = d
    lk = re.search(r'\(LIGTABLE\n(.*?)\n   \)', text, re.S)
    labels = []
    for line in lk.group(1).split('\n'):
        line = line.strip()
        m = re.match(r'\(LABEL ([CO]) (\S+)\)', line)
        if m: labels.append(num(*m.groups())); continue
        m = re.match(r'\(KRN ([CO]) (\S+) R (-?[\d.]+)\)', line)
        if m:
            for a in labels: out['lig'].setdefault(a, []).append(['k', num(m.group(1), m.group(2)), float(m.group(3))])
            continue
        m = re.match(r'\(LIG ([CO]) (\S+) ([CO]) (\S+)\)', line)
        if m:
            for a in labels: out['lig'].setdefault(a, []).append(['l', num(m.group(1), m.group(2)), num(m.group(3), m.group(4))])
            continue
        if line.startswith('(STOP'): labels = []
    return out

SOURCES = {}
def source(name):
    """a font the VF maps to: its outlines and its code -> glyph name"""
    if name not in SOURCES:
        if name.endswith('8r'):
            base = 'put' + name[3:-2] + '8a'
            f = fontforge.open(f'{UTOPIA}/type1/adobe/utopia/{base}.pfb'); names = R8
        else:
            f = fontforge.open(f'{FOURIER}/type1/public/fourier/{name}.pfb')
            names = [None] * 256
            for line in open(f'{FOURIER}/afm/public/fourier/{name}.afm', encoding='latin-1'):
                m = re.match(r'C (\d+) ; WX \S+ ; N (\S+)', line)
                if m and 0 <= int(m.group(1)) < 256: names[int(m.group(1))] = m.group(2)
        SOURCES[name] = (f, names)
    return SOURCES[name]

def build(vf, out, unis, text=True):
    env = dict(os.environ, TFMFONTS=f'{FOURIER}/tfm//:{UTOPIA}/tfm//:', VFFONTS=f'{FOURIER}/vf//:')
    v = parse_vpl(subprocess.check_output(['vftovp', f'{FOURIER}/vf/public/fourier/{vf}.vf', f'{FOURIER}/tfm/public/fourier/{vf}.tfm'], env=env).decode('latin-1'))
    o = fontforge.font(); o.em = 1000; o.encoding = 'UnicodeFull'
    made = {}
    for code, d in sorted(v['chars'].items()):
        u = unis(code)
        if u is None or u in made.values() or not d['map'] and d.get('CHARWD', 0) == 0: continue
        g = o.createChar(u)
        lay = fontforge.layer(); fid, x, y, stack = 0, 0.0, 0.0, []
        for op, arg in d['map']:
            if op == 'SELECTFONT D': fid = int(arg)
            elif op == 'PUSH': stack.append((x, y))
            elif op == 'POP': x, y = stack.pop()
            elif op == 'MOVERIGHT R': x += float(arg) * 1000
            elif op == 'MOVEDOWN R': y -= float(arg) * 1000
            else:
                sf, names = source(v['fonts'][fid][0]); at = v['fonts'][fid][1]
                c = ord(arg) if op == 'SETCHAR C' else int(arg, 8)
                gn = names[c]
                if gn is None or gn not in sf: continue
                l = sf[gn].foreground.dup(); l.transform(psMat.compose(psMat.scale(at), psMat.translate(x, y)))
                lay += l; x += sf[gn].width * at
        if not d['map']:  # a character drawn as itself in the VF's first font
            sf, names = source(v['fonts'][0][0]); at = v['fonts'][0][1]
            if names[code] and names[code] in sf:
                l = sf[names[code]].foreground.dup(); l.transform(psMat.scale(at)); lay += l
        g.foreground = lay
        g.width = round(d.get('CHARWD', 0) * 1000)
        made[code] = u
    if text:
        # ASCII ' and ` are the quotes TeX sets for them
        for c, alias in ((0x27, 0x2019), (0x60, 0x2018)):
            if alias in [made.get(k) for k in made] and alias in o: o[alias].altuni = ((c, -1, 0),)
        sp = o.createChar(32, 'space'); sp.width = round(v['param'].get('SPACE', 0) * 1000)
    gname = lambda code: o[made[code]].glyphname if code in made else None
    # TeX's ligatures (longest first) and kerns, from the VF's own program
    pairs = {r: (a, b) for a, prog in v['lig'].items() for op, b, r in prog if op == 'l'}
    def expand(c, depth=0):
        if c in pairs and depth < 4: a, b = pairs[c]; return expand(a, depth + 1) + [b]
        return [c]
    seqs = {t: expand(t) for t in pairs}
    feat = (('latn', ('dflt',)), ('DFLT', ('dflt',)))
    if seqs:
        o.addLookup('texlig', 'gsub_ligature', None, (('liga', feat),)); o.addLookupSubtable('texlig', 'texlig1')
        for t, comps in sorted(seqs.items(), key=lambda kv: -len(kv[1])):
            if gname(t) and all(gname(c) for c in comps): o[gname(t)].addPosSub('texlig1', tuple(gname(c) for c in comps))
    o.addLookup('texkern', 'gpos_pair', None, (('kern', feat),)); o.addLookupSubtable('texkern', 'texkern1')
    for a, prog in v['lig'].items():
        for op, b, k in prog:
            if op == 'k' and gname(a) and gname(b): o[gname(a)].addPosSub('texkern1', gname(b), 0, 0, round(k * 1000), 0, 0, 0, 0, 0)
    if text:
        # ascent = descent: with line-height 0 the baseline sits exactly at an element's top (render.ts)
        asc, desc = 1000, 1000
    else:
        asc, desc = 800, 200
    o.hhea_ascent = asc; o.hhea_descent = -desc; o.hhea_linegap = 0
    o.os2_typoascent = asc; o.os2_typodescent = -desc; o.os2_typolinegap = 0
    o.os2_winascent = asc; o.os2_windescent = desc; o.os2_use_typo_metrics = True
    o.hhea_ascent_add = o.hhea_descent_add = o.os2_typoascent_add = o.os2_typodescent_add = False
    o.os2_winascent_add = o.os2_windescent_add = False
    o.fontname = 'Alx-' + out; o.familyname = 'Alx ' + out; o.fullname = 'Alx ' + out
    o.generate(os.path.join(ROOT, 'fonts', out + '.woff2'))
    key = lambda code: [chr(made[code])] + (["'"] if made.get(code) == 0x2019 else ['`'] if made.get(code) == 0x2018 else []) if code in made else []
    m = {'design': v['design'], 'param': v['param'], 'w': {}, 'h': {}, 'd': {}, 'ic': {}, 'kern': {}, 'lig': {}}
    for code, d in v['chars'].items():
        for k in key(code):
            m['w'][k] = d.get('CHARWD', 0); m['h'][k] = d.get('CHARHT', 0); m['d'][k] = d.get('CHARDP', 0)
            if d.get('CHARIC'): m['ic'][k] = d['CHARIC']
    for a, prog in v['lig'].items():
        for ka in key(a):
            for op, b, r in prog:
                for kb in key(b):
                    if op == 'k': m['kern'].setdefault(ka, {}).setdefault(kb, r)  # (TeX takes the first of two)
                    elif key(r): m['lig'].setdefault(ka, {})[kb] = key(r)[0]
    m['space'] = ' '
    print(out, len(made), 'glyphs', sum(len(x) for x in m['kern'].values()), 'kerns', len(seqs), 'ligs')
    return m

def ec_uni(code):
    n = EC[code]
    u = fontforge.unicodeFromName(n)
    return u if u > 0 else None

metrics_path = os.path.join(ROOT, 'metrics.json')
metrics = json.load(open(metrics_path))
for vf, out in (('futr8t', 'futr'), ('futri8t', 'futri'), ('futb8t', 'futb'), ('futbi8t', 'futbi'), ('futrc8t', 'futrc')):
    metrics[out] = build(vf, out, ec_uni)
# the maths letters (KaTeX's .mathnormal on a fourier paper): Utopia italic Latin, fourier's Greek
mi = build('futmi', 'futmi', lambda c: OML.get(c), text=False)
json.dump(metrics, open(metrics_path, 'w'), separators=(',', ':'))
json.dump({'futmi': {'ic': mi['ic'], 'kern': mi['kern']}}, open('/tmp/futmi-kern.json', 'w'))

# fourier's maths symbols (relations, binary operators, ∀ ∃ ∞…) as the glyphs' own Unicode, at the VFs' scale
ms = fontforge.open(f'{FOURIER}/type1/public/fourier/fourier-ms.pfb')
ms.selection.all(); ms.transform(psMat.scale(0.92))
ms.hhea_ascent = 800; ms.hhea_descent = -200; ms.hhea_linegap = 0; ms.os2_typoascent = 800; ms.os2_typodescent = -200
ms.os2_typolinegap = 0; ms.os2_winascent = 800; ms.os2_windescent = 200; ms.os2_use_typo_metrics = True
ms.hhea_ascent_add = ms.hhea_descent_add = ms.os2_typoascent_add = ms.os2_typodescent_add = ms.os2_winascent_add = ms.os2_windescent_add = False
ms.encoding = 'UnicodeFull'
ms.fontname = 'Alx-futms'; ms.familyname = 'Alx futms'; ms.fullname = 'Alx futms'
ms.generate(os.path.join(ROOT, 'fonts', 'futms.woff2'))
print('futms', sum(1 for g in ms.glyphs() if g.unicode > 0), 'glyphs with Unicode')
