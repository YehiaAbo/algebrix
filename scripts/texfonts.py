# Builds the page's text fonts and their TeX metrics from a TeX Live install (run once; outputs are
# committed): src/doc/tex/fonts/<name>.woff2 and src/doc/tex/metrics.json.
#   fontforge -lang=py -script scripts/texfonts.py [the fonts to build, none: all]
# The woff2 files are the same Type 1 outlines pdflatex embeds (AMS cm-type1), with the AFM kerns, TeX's
# ligatures (fi, ff, ``, --, ---…) as 'liga', ascent = descent = 1em, a space glyph as wide as the font's interword space, and
# ASCII ' ` " mapped to the quotes TeX sets for them. metrics.json is the TFM data (exact widths,
# heights, depths, kerns, ligatures, fontdimens) keyed by the Unicode character each glyph is typed as.
import fontforge, subprocess, json, re, os, sys

FONTS = ['cmr10', 'cmr12', 'cmr17', 'cmr8', 'cmr7', 'cmr9', 'cmbx10', 'cmbx12', 'cmti10', 'cmbxti10',
         'cmsl10', 'cmtt10', 'cmcsc10', 'cmr6', 'cmr5', 'cmti12', 'cmti8', 'cmbx9', 'cmbx8', 'cmti9', 'cmss10', 'cmssbx10',
         'cmtt8', 'cmtt9', 'cmtt12', 'cmsl12', 'cmss12']
ROOT = os.path.join(os.path.dirname(__file__), '..', 'src', 'doc', 'tex')
os.makedirs(os.path.join(ROOT, 'fonts'), exist_ok=True)
# ASCII that TeX's OT1 fonts set as another glyph
ALIAS = {'quoteright': [0x27], 'quoteleft': [0x60], 'quotedblright': [0x22]}

def kpse(f):
    return subprocess.check_output(['kpsewhich', f]).decode().strip()

def afm_chars(path):
    chars = {}
    for line in open(path, encoding='latin-1'):
        if not line.startswith('C '): continue
        parts = [p.strip() for p in line.split(';')]
        code = int(parts[0].split()[1]); name = None; ligs = []
        for p in parts[1:]:
            if p.startswith('N '): name = p[2:].strip()
            if p.startswith('L '): a, b = p[2:].split(); ligs.append((a, b))
        chars[code] = (name, ligs)
    return chars

def parse_pl(text):
    """the TFM as property lists: design size, fontdimens, per char width/height/depth/italic, lig/kern program"""
    out = {'chars': {}, 'lig': {}, 'param': {}}
    m = re.search(r'\(DESIGNSIZE R ([\d.]+)\)', text); out['design'] = float(m.group(1))
    pm = re.search(r'\(FONTDIMEN(.*?)\n   \)', text, re.S)
    if pm:
        for k, v in re.findall(r'\((\w+) R (-?[\d.]+)\)', pm.group(1)): out['param'][k] = float(v)
    for code, body in re.findall(r'\(CHARACTER ([CO] \S+)\n(.*?)\n   \)', text, re.S):
        c = ord(code[2:]) if code[0] == 'C' else int(code[2:], 8)
        d = {}
        for k, v in re.findall(r'\((CHARWD|CHARHT|CHARDP|CHARIC) R (-?[\d.]+)\)', body): d[k] = float(v)
        out['chars'][c] = d
    lk = re.search(r'\(LIGTABLE\n(.*?)\n   \)', text, re.S)
    if lk:
        labels, prog = [], []
        for line in lk.group(1).split('\n'):
            line = line.strip()
            mm = re.match(r'\(LABEL ([CO]) (\S+)\)', line)
            if mm: labels.append(ord(mm.group(2)) if mm.group(1) == 'C' else int(mm.group(2), 8)); continue
            mm = re.match(r'\(KRN ([CO]) (\S+) R (-?[\d.]+)\)', line)
            if mm:
                b = ord(mm.group(2)) if mm.group(1) == 'C' else int(mm.group(2), 8)
                for a in labels: out['lig'].setdefault(a, []).append(['k', b, float(mm.group(3))])
                continue
            mm = re.match(r'\(LIG ([CO]) (\S+) ([CO]) (\S+)\)', line)
            if mm:
                b = ord(mm.group(2)) if mm.group(1) == 'C' else int(mm.group(2), 8)
                r = ord(mm.group(4)) if mm.group(3) == 'C' else int(mm.group(4), 8)
                for a in labels: out['lig'].setdefault(a, []).append(['l', b, r])
                continue
            if line.startswith('(STOP'): labels = []
    return out

only = [a for a in sys.argv[1:] if a in FONTS]
metrics = json.load(open(os.path.join(ROOT, 'metrics.json'))) if only else {}
for name in only or FONTS:
    pfb, afm = kpse(name + '.pfb'), kpse(name + '.afm')
    pl = parse_pl(subprocess.check_output(['tftopl', kpse(name + '.tfm')]).decode('latin-1'))
    chars = afm_chars(afm)
    f = fontforge.open(pfb)
    f.mergeFeature(afm)
    f.encoding = 'UnicodeFull'
    # what each OT1 slot is typed as: the glyph's Unicode, or the ASCII TeX reads as it
    uni = {}
    for code, (gname, _) in chars.items():
        if gname not in f: continue
        g = f[gname]
        cps = ([g.unicode] if g.unicode >= 0 else []) + ALIAS.get(gname, [])
        if cps:
            g.altuni = tuple((cp, -1, 0) for cp in cps[1:]) or None
            uni[code] = cps
    # the space: as wide as the interword space (TeX's fontdimen 2), so spaces need no correction
    space = f.createChar(32, 'space'); space.width = round(pl['param'].get('SPACE', 0) * 1000)
    # TeX's ligatures as 'liga', longest first (ffi before ff)
    seqs = {}
    nm = lambda code: chars.get(code, (None,))[0]
    pairs = {nm(r): (nm(a), nm(b)) for a, prog in pl['lig'].items() for op, b, r in prog if op == 'l'}
    def expand(gname, depth=0):
        if gname in pairs and depth < 4: x, y = pairs[gname]; return expand(x, depth + 1) + [y]
        return [gname]
    for target in pairs:
        if target and all(pairs[target]): seqs[target] = expand(target)
    if seqs:
        f.addLookup('texlig', 'gsub_ligature', None, (('liga', (('latn', ('dflt',)), ('DFLT', ('dflt',)))),))
        f.addLookupSubtable('texlig', 'texlig1')
        for target, comps in sorted(seqs.items(), key=lambda kv: -len(kv[1])):
            if target in f and all(c in f for c in comps): f[target].addPosSub('texlig1', tuple(comps))
    # ascent = descent: with line-height 0 the baseline sits exactly at an element's top (doc/tex/render.ts)
    f.hhea_ascent = 1000; f.hhea_descent = -1000; f.hhea_linegap = 0
    f.os2_typoascent = 1000; f.os2_typodescent = -1000; f.os2_typolinegap = 0
    f.os2_winascent = 1000; f.os2_windescent = 1000; f.os2_use_typo_metrics = True
    f.hhea_ascent_add = False; f.hhea_descent_add = False; f.os2_typoascent_add = False; f.os2_typodescent_add = False
    f.os2_winascent_add = False; f.os2_windescent_add = False
    f.fontname = 'Alx-' + name; f.familyname = 'Alx ' + name; f.fullname = 'Alx ' + name
    f.generate(os.path.join(ROOT, 'fonts', name + '.woff2'))
    # metrics in units of the design size (multiply by the size in pt), keyed by typed character
    def key(code):
        return [chr(cp) for cp in uni.get(code, [])]
    m = {'design': pl['design'], 'param': pl['param'], 'w': {}, 'h': {}, 'd': {}, 'ic': {}, 'kern': {}, 'lig': {}}
    for code, d in pl['chars'].items():
        for k in key(code):
            m['w'][k] = d.get('CHARWD', 0); m['h'][k] = d.get('CHARHT', 0); m['d'][k] = d.get('CHARDP', 0)
            if d.get('CHARIC'): m['ic'][k] = d['CHARIC']
    for a, prog in pl['lig'].items():
        for ka in key(a):
            for op, b, v in prog:
                for kb in key(b):
                    if op == 'k': m['kern'].setdefault(ka, {}).setdefault(kb, v)  # (TeX takes the first of two)
                    else:
                        r = key(v)
                        if r: m['lig'].setdefault(ka, {})[kb] = r[0]
    m['space'] = ' '
    metrics[name] = m
    print(name, len(m['w']), 'chars', sum(len(v) for v in m['kern'].values()), 'kerns', len(seqs), 'ligs')

json.dump(metrics, open(os.path.join(ROOT, 'metrics.json'), 'w'), separators=(',', ':'))
