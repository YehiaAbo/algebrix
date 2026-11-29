# TeX's US English hyphenation (Knuth's hyphen.tex: Liang's patterns and DEK's exceptions), as pdflatex
# uses them by default, into src/doc/tex/hyphen.json.   python3 scripts/texhyph.py
import subprocess, json, re, os
src = open(subprocess.check_output(['kpsewhich', 'hyphen.tex']).decode().strip(), encoding='latin-1').read()
src = re.sub(r'%.*', '', src)
pat = re.search(r'\\patterns\{(.*?)\}', src, re.S).group(1).split()
exc = re.search(r'\\hyphenation\{(.*?)\}', src, re.S).group(1).split()
out = os.path.join(os.path.dirname(__file__), '..', 'src', 'doc', 'tex', 'hyphen.json')
json.dump({'patterns': ' '.join(pat), 'exceptions': exc}, open(out, 'w'))
print(len(pat), 'patterns', len(exc), 'exceptions')
