// Pasted LaTeX against the real pdflatex: each document in tex/pdflatex/ is opened on the paper, and every
// word must stand where pdflatex put it (the .txt beside it, from scripts/pdflatex.py): a tenth of a
// point up or down, half a point along, on the same page.
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const HERE = fileURLToPath(new URL('tex/pdflatex/', import.meta.url));
const names = readdirSync(HERE).filter(f => f.endsWith('.tex')).map(f => f.slice(0, -4)).sort();

/** pdflatex's words: { page, x, y, s } */
const theirs = name => readFileSync(join(HERE, `${name}.txt`), 'utf8').trim().split('\n').flatMap(row => {
  const [at, ...words] = row.split('  '), [page, y] = at.split(' ').map(Number);
  return words.map(w => { const [, x, s] = /^(\S+) (.*)$/.exec(w); return { page, y, x: +x, s }; });
});
/** the paper's, as it draws them: a word that TeX may hyphenate is several, side by side; and its formulas' LaTeX */
const ours = p => p.evaluate(() => {
  const all = window.algebrix.pagePort.page.paper.pages.flatMap((pg, i) => pg.draws.map(d => ({ ...d, page: i + 1 })));
  return { words: all.filter(d => d.k === 'text').map(d => ({ page: d.page, y: d.y - (d.rise ?? 0), x: d.x, s: d.s.normalize('NFKD') })), maths: all.filter(d => d.k === 'math').map(d => d.latex).join(' ') };
});

/** the words that don't stand where pdflatex has them, and pdflatex's that are nowhere */
function astray({ words, maths }, tex) {
  const out = [], found = new Set();
  // (quotes and dashes are other characters in a PDF)
  const plain = s => s.replace(/[^A-Za-z]/g, '');
  const beside = (t, w) => t.page === w.page && Math.abs(t.y - w.y) < .1;
  let word = null, sofar = '';
  for (const w of words) {
    // a heading is drawn whole: its first word's place, and the others on its line
    const [s, ...rest] = w.s.split(' ').map(plain).filter(Boolean);
    if (!s) continue;
    for (const t of tex) if (rest.includes(plain(t.s)) && beside(t, w)) found.add(t);
    // the rest of the word before it?
    if (word && beside(word, w) && w.x > word.x && plain(word.s).startsWith(sofar + s) && sofar.length < plain(word.s).length) { sofar += s; continue; }
    const at = tex.find(t => beside(t, w) && Math.abs(t.x - w.x) < .5 && plain(t.s).startsWith(s));
    if (at) { found.add(at); word = at; sofar = s; }
    // (scripts/pdflatex.py keeps the words with two letters side by side)
    else if (/[A-Za-z]{2}/.test(w.s)) out.push(`"${w.s}" on page ${w.page} at ${w.x.toFixed(1)}, ${w.y.toFixed(1)}`);
  }
  for (const t of tex) if (plain(t.s).length > 3 && !found.has(t) && !maths.includes(plain(t.s))) out.push(`pdflatex's "${t.s}" on page ${t.page} at ${t.x}, ${t.y}`);
  return out;
}

/** the formulas (and tables) drawn at another width than the lines were set with: what a browser rounds to whole pixels */
const stretched = p => p.evaluate(() => {
  const { pages, px } = window.algebrix.pagePort.page.paper, draws = pages.flatMap(pg => pg.draws.filter(d => d.k === 'math' && !d.part && d.w));
  return [...document.querySelectorAll('.tx-pages .tx-m')].flatMap(e => {
    const d = draws.find(d => Math.abs(d.x * px - parseFloat(e.style.left)) < .01 && Math.abs(d.y * px - parseFloat(e.dataset.y)) < .01);
    // (8.5in of paper, however large the page is shown; a browser places letters to 1/64 of a pixel)
    const w = d && (e.querySelector('.katex-html')?.getBoundingClientRect().width ?? 0) / e.closest('.tx-page').getBoundingClientRect().width * 8.5 * 72.27;
    return w && Math.abs(w - d.w) > .5 + d.w * .003 ? [`${d.latex.slice(0, 60)}: ${w.toFixed(2)}pt for ${d.w.toFixed(2)}pt`] : [];
  });
});

export const tests = Object.fromEntries(names.map(name => [`${name}: every word where pdflatex puts it`, async ({ p, wait, assert }) => {
  await p.evaluate(src => window.algebrix.pagePort.page.openFile(new File([src], 'a.tex')), readFileSync(join(HERE, `${name}.tex`), 'utf8'));
  // (it sets its lines again as fonts and formulas arrive)
  let bad = ['nothing drawn'];
  for (let t = 0; t < 40 && bad.length; t++) { await wait(150); bad = astray(await ours(p), theirs(name)); }
  assert(!bad.length, `${bad.length} astray:\n${bad.slice(0, 12).join('\n')}`);
  let wide = ['not looked at'];
  for (let t = 0; t < 10 && wide.length; t++) { if (t) await wait(300); wide = await stretched(p); }
  assert(!wide.length, `formulas wider or narrower on the page than they were set:\n${wide.slice(0, 12).join('\n')}`);
}]));
