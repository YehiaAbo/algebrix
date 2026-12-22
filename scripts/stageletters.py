# Builds src/fonts/cm-letters.woff2 (run once; the output is committed):  python3 scripts/stageletters.py
# The letters of \mathbb, \mathcal, \mathfrak, \mathbf and \boldsymbol from KaTeX's fonts, where Unicode has them (ℝ, ℒ, 𝔤), so the
# stage's text can hold one as a letter like any other (src/engine/letters.ts); and \\vec's arrow, which Unicode only
# has as a character of no width, at U+E0D7 with its own.
import os
from fontTools.merge import Merger
from fontTools.subset import Subsetter
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(__file__), '..')
KATEX = os.path.join(ROOT, 'src', 'vendor', 'katex', 'fonts')
# (\phi is the straight one, U+03D5, in KaTeX)
GREEK = {c: chr(0x1D736 + i) for i, c in enumerate('αβγδεζηθικλμνξοπρςστυφχψω')}
GREEK.update({c: chr(0x1D71C + ord(c) - 0x391) for c in 'ΓΔΘΛΞΠΣΦΨΩ'}); GREEK['\u03d5'] = GREEK.pop('φ')
SETS = [
    ('KaTeX_AMS-Regular', 0x1D538, None, dict(zip('CHNPQRZ', 'ℂℍℕℙℚℝℤ'))),
    ('KaTeX_Caligraphic-Regular', 0x1D49C, None, dict(zip('BEFHILMR', 'ℬℰℱℋℐℒℳℛ'))),
    ('KaTeX_Fraktur-Regular', 0x1D504, 0x1D51E, dict(zip('CHIRZ', 'ℭℌℑℜℨ'))),
    ('KaTeX_Main-Bold', 0x1D400, 0x1D41A, {}),
    ('KaTeX_Math-BoldItalic', 0x1D468, 0x1D482, GREEK),
    ('KaTeX_Main-Regular', None, None, {'\u20d7': '\ue0d7'}),
]
parts = []
for name, caps, small, own in SETS:
    font = TTFont(os.path.join(KATEX, name + '.woff2'))
    font.flavor = None
    had = font.getBestCmap()
    letters = [chr(c) for c in range(65, 91) if caps] + [chr(c) for c in range(97, 123) if small] + [c for c in own if not 'A' <= c <= 'Z']
    sub = Subsetter(); sub.populate(unicodes=[ord(c) for c in letters]); sub.subset(font)
    to = {ord(own.get(c) or chr((caps if c < 'a' else small) + ord(c) - (65 if c < 'a' else 97))): had[ord(c)] for c in letters if ord(c) in had}
    # (a table that reaches past U+FFFF)
    from fontTools.ttLib.tables._c_m_a_p import CmapSubtable
    t = CmapSubtable.newSubtable(12); t.platformID, t.platEncID, t.language, t.cmap = 3, 10, 0, to
    font['cmap'].tables = [t]
    for tag in ('GPOS', 'GSUB', 'GDEF', 'kern'):
        if tag in font: del font[tag]
    if not caps:
        g, (_, left) = to[0xE0D7], font['hmtx'][to[0xE0D7]]
        font['glyf'][g].coordinates.translate((-left, 0)); font['glyf'][g].recalcBounds(font['glyf']); font['hmtx'][g] = (font['glyf'][g].xMax, 0)
    path = f'/tmp/{name}.ttf'; font.save(path); parts.append(path)
out = Merger().merge(parts)
out.flavor = 'woff2'
out.save(os.path.join(ROOT, 'src', 'fonts', 'cm-letters.woff2'))
print(len(out.getBestCmap()), 'letters', os.path.getsize(os.path.join(ROOT, 'src', 'fonts', 'cm-letters.woff2')), 'bytes')
