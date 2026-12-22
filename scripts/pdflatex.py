# Where the real pdflatex puts every word of e2e/tex/pdflatex/*.tex, into a .txt beside each: one line for
# each line of words, "page y  x word  x word …", in TeX points. e2e/pdflatex.e2e.mjs holds the paper to them.
#   python3 scripts/pdflatex.py [name…]       (needs pdflatex and pymupdf)
import glob, os, re, subprocess, sys, tempfile, unicodedata
import pymupdf

HERE = os.path.join(os.path.dirname(__file__), '..', 'e2e', 'tex', 'pdflatex')
PT = 72.27 / 72
LIG = {'\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl'}

def words(page):
    """(x, y, word): letters set side by side, their ligatures spelled out"""
    out = []
    for block in page.get_text('rawdict')['blocks']:
        for line in block.get('lines', []):
            for span in line['spans']:
                word = None
                for c in span['chars']:
                    x, y, end = c['origin'][0] * PT, c['origin'][1] * PT, c['bbox'][2] * PT
                    if c['c'].isspace(): word = None; continue
                    s = LIG.get(c['c'], c['c'])
                    if word and x - word[3] < 1.5: word[2] += s; word[3] = end
                    else: word = [x, y, s, end]; out.append(word)
    return [(x, y, unicodedata.normalize('NFKD', w)) for x, y, w, _ in out if re.search('[A-Za-z]{2}', w)]

for tex in sorted(glob.glob(os.path.join(HERE, '*.tex'))):
    name = os.path.basename(tex)[:-4]
    if sys.argv[1:] and name not in sys.argv[1:]: continue
    with tempfile.TemporaryDirectory() as tmp:
        # (twice: the numbers of \ref)
        for _ in range(2):
            subprocess.run(['pdflatex', '-interaction=nonstopmode', '-output-directory', tmp, os.path.abspath(tex)], stdout=subprocess.DEVNULL)
        rows = []
        for n, page in enumerate(pymupdf.open(os.path.join(tmp, name + '.pdf')), 1):
            y = None
            for x, wy, w in words(page):
                if y is None or abs(wy - y) > .02: rows.append([f'{n} {wy:.2f}']); y = wy
                rows[-1].append(f'{x:.2f} {w}')
    with open(tex[:-4] + '.txt', 'w') as f: f.write('\n'.join('  '.join(r) for r in rows) + '\n')
    print(name, len(rows), 'lines')
