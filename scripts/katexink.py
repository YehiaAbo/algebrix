# KaTeX's fonts with Computer Modern's own letters in them (run once; outputs are committed):
#   fontforge -lang=py -script scripts/katexink.py
# KaTeX's letters are drawn heavier than the Type 1 fonts pdflatex embeds (about 30% more ink), so the
# page's maths stood out bold beside its words. Each KaTeX font is written out again as
# src/doc/tex/fonts/cm-<name>.woff2, the same in every width and place, with the outline of every glyph that
# Computer Modern has. The glyph is found by its shape (cmex10's have names and places of their own); the few
# KaTeX drew itself stay as they are. AMS and Fraktur are the Type 1 outlines already.
import fontforge, os, subprocess

ROOT = os.path.join(os.path.dirname(__file__), '..', 'src')
KATEX = os.path.join(ROOT, 'vendor', 'katex', 'fonts')
OUT = os.path.join(ROOT, 'doc', 'tex', 'fonts')
SETS = {
    'Main-Regular': ['cmr10', 'cmsy10', 'cmmi10'], 'Main-Bold': ['cmbx10', 'cmbsy10', 'cmmib10'], 'Main-Italic': ['cmti10'],
    'Math-Italic': ['cmmi10'], 'Math-BoldItalic': ['cmmib10'],
    'Caligraphic-Regular': ['cmsy10'], 'Caligraphic-Bold': ['cmbsy10'], 'Script-Regular': ['rsfs10'],
    'SansSerif-Regular': ['cmss10'], 'Typewriter-Regular': ['cmtt10'],
    'Size1-Regular': ['cmex10'], 'Size2-Regular': ['cmex10'], 'Size3-Regular': ['cmex10'], 'Size4-Regular': ['cmex10'],
}
# an ħ looks enough like an h
NOT = {0x210f}
GRID = 36

def outline(layer):
    """its contours as polygons"""
    out = []
    for c in layer:
        p = list(c)
        if len(p) < 3: continue
        i = next((k for k, q in enumerate(p) if q.on_curve), 0)
        p = p[i:] + p[:i] + [p[i]]
        poly, i = [], 0
        while i < len(p) - 1:
            a = p[i]
            if p[i + 1].on_curve: poly.append((a.x, a.y)); i += 1; continue
            if c.is_quadratic:
                b, e = p[i + 1], p[i + 2]
                # (two control points in a row have a point of the curve halfway between them)
                if not e.on_curve: e = fontforge.point((b.x + e.x) / 2, (b.y + e.y) / 2); p.insert(i + 2, e)
                i += 2
                at = lambda t, a=a, b=b, e=e: tuple((1 - t) ** 2 * getattr(a, k) + 2 * t * (1 - t) * getattr(b, k) + t * t * getattr(e, k) for k in 'xy')
            else:
                b, d, e = p[i + 1:i + 4]; i += 3
                at = lambda t, a=a, b=b, d=d, e=e: tuple((1 - t) ** 3 * getattr(a, k) + 3 * t * (1 - t) ** 2 * getattr(b, k) + 3 * t * t * (1 - t) * getattr(d, k) + t ** 3 * getattr(e, k) for k in 'xy')
            poly += [at(t / 6) for t in range(6)]
        out.append(poly)
    return out

def box(polys):
    xs, ys = zip(*(q for p in polys for q in p))
    return min(xs), min(ys), max(xs), max(ys)

def cells(polys, b, w, h):
    """the cells of a grid over its middle that it covers, a row to a number"""
    cx, cy, rows = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2, []
    for j in range(GRID):
        y = cy + h * ((j + .5) / GRID - .5)
        cuts = [(x0 + (y - y0) * (x1 - x0) / (y1 - y0), 1 if y1 > y0 else -1)
                for p in polys for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1]) if (y0 <= y) != (y1 <= y)]
        rows.append(sum(1 << i for i in range(GRID) if sum(s for q, s in cuts if q <= cx + w * ((i + .5) / GRID - .5))))
    return rows

def alike(a, b):
    both = sum(bin(x & y).count('1') for x, y in zip(a, b)); either = sum(bin(x | y).count('1') for x, y in zip(a, b))
    return both / either if either else 0

SHAPES = {}
def shapes(name):
    if name not in SHAPES:
        f = fontforge.open(subprocess.check_output(['kpsewhich', name + '.pfb']).decode().strip())
        SHAPES[name] = f, [(g.glyphname, p, box(p), g.width) for g in f.glyphs() for p in [outline(g.foreground)] if p]
    return SHAPES[name]

for name, sources in SETS.items():
    k = fontforge.open(os.path.join(KATEX, f'KaTeX_{name}.woff2'))
    k.layers['Fore'].is_quadratic = False
    big, kept = name.startswith('Size'), []
    for g in list(k.glyphs()):
        polys = outline(g.foreground)
        if not polys or g.unicode < 33: continue
        b, best, mine = box(polys), (0,), None
        w, h = b[2] - b[0], b[3] - b[1]
        for s in sources:
            f, all = shapes(s)
            for n, p, c, width in all:
                if abs(c[2] - c[0] - w) > 70 or abs(c[3] - c[1] - h) > 70 or abs(width - g.width) > 6: continue
                if not big and (abs(c[0] - b[0]) > 45 or abs(c[1] - b[1]) > 45): continue
                mine = mine or cells(polys, b, w + 10, h + 10)
                score = alike(mine, cells(p, c, w + 10, h + 10)) + (.05 if n == g.glyphname else 0)
                if score > best[0]: best = score, f, n, c
        if best[0] < .5 or g.unicode in NOT: kept.append(g.glyphname); continue
        _, f, n, c = best
        fore = f[n].foreground.dup()
        # (cmex10 hangs its glyphs from the baseline; KaTeX centres them)
        if big: fore.transform((1, 0, 0, 1, (b[0] + b[2] - c[0] - c[2]) / 2, (b[1] + b[3] - c[1] - c[3]) / 2))
        width = g.width
        g.foreground = fore; g.width = width
    nm = f'cm-{name}'
    k.fontname = 'Alx-' + nm; k.familyname = k.fullname = 'Alx ' + nm
    k.generate(os.path.join(OUT, nm + '.woff2'))
    print(name, 'as KaTeX drew them:', ' '.join(kept) or 'none')
