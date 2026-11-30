// Overleaf fidelity: the paper against real pdflatex, on paragraphs from the user's Calc 3 book.
//   node scripts/fidelity.mjs <book main.md> [count]      (after npm run build; needs pdflatex, pdftoppm)
// For each paragraph (words with $…$ maths):
//   1. its maths goes through the maths tree (as typed or pasted on the paper) and the page's LaTeX goes
//      out; pdflatex sets that and the book's own LaTeX: the two PDFs must be the same, pixel for pixel
//   2. the paper's own lines (where it breaks them) must be pdflatex's lines
// Prints a summary and every paragraph that differs. Last run (2026-11-30): see docs/HISTORY.md.
import { createRequire } from 'module';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { execFileSync } from 'child_process';
import { tmpdir } from 'os';
import { join } from 'path';
const { chromium } = createRequire(import.meta.url)('playwright');

const [, , mdPath, countArg] = process.argv;
const COUNT = Number(countArg ?? 40);
const md = readFileSync(mdPath, 'utf8');
const words = /^[A-Za-z0-9 ,.;'()\-]*$/;
const paras = md.split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(p => {
  if (p.length < 200 || p.length > 700 || p.includes('$$')) return false;
  const parts = p.split('$');
  if (parts.length % 2 === 0 || parts.length < 5) return false;
  return parts.every((s, i) => (i % 2 ? s.trim() && !/\\(ref|label|cite)/.test(s) : words.test(s)));
}).slice(0, COUNT);

const dir = join(tmpdir(), 'alx-fidelity');
mkdirSync(dir, { recursive: true });
const tex = (name, src) => {
  writeFileSync(join(dir, `${name}.tex`), src);
  try { execFileSync('pdflatex', ['-interaction=nonstopmode', '-halt-on-error', `${name}.tex`], { cwd: dir, stdio: 'pipe' }); }
  catch { return null; }
  execFileSync('pdftoppm', ['-r', '50', '-gray', '-png', `${name}.pdf`, name], { cwd: dir });
  return execFileSync('pdftotext', ['-raw', `${name}.pdf`, '-'], { cwd: dir }).toString();
};
const same = (a, b) => { try { return readFileSync(join(dir, a)).equals(readFileSync(join(dir, b))); } catch { return false; } };

const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1250, height: 850 } })).newPage();
await p.goto('file://' + new URL('../dist/index.html', import.meta.url).pathname);
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('algebrix.toured', '1'); localStorage.setItem('algebrix.prefs', JSON.stringify({ speed: 'flash', muted: true })); });
await p.reload(); await p.waitForFunction(() => !!window.algebrix); await p.waitForTimeout(800);

let pixels = 0, lines = 0, failed = 0;
const diffs = [];
for (const [n, para] of paras.entries()) {
  const runs = para.split('$').map((s, i) => (i % 2 ? { t: 'math', latex: s.trim() } : { t: 'text', s })).filter(r => r.t === 'math' || r.s);
  const out = await p.evaluate(async runs => {
    const pg = window.algebrix.pagePort.page, tree = s => pg.mathTree(s);
    const set = rs => { pg.doc.title = ''; pg.doc.author = ''; pg.doc.date = ''; pg.doc.blocks = [{ id: 'p1', k: 'p', runs: rs }]; pg.render(); return pg.latex(); };
    const book = set(runs);
    const ours = set(runs.map(r => (r.t === 'math' ? { ...r, latex: tree(r.latex) } : r)));
    await new Promise(r => setTimeout(r, 120));
    // the paper's lines: the words of each line, top to bottom
    // (words by their baseline, about 0.8 of their size below their top; maths by its own)
    const pieces = [...document.querySelectorAll('.tx-pages .tx-t, .tx-pages .tx-m')].map(e => {
      const fs = parseFloat(e.style.font || e.style.fontSize);
      const base = e.classList.contains('tx-m') ? parseFloat(e.dataset.y) : parseFloat(e.style.top) + 0.8 * fs;
      return { base, x: parseFloat(e.style.left), s: e.textContent };
    }).sort((a, b) => a.base - b.base);
    const rows = [];
    for (const q of pieces) { const r = rows.find(r => Math.abs(r.base - q.base) < 5); if (r) r.p.push(q); else rows.push({ base: q.base, p: [q] }); }
    return { book, ours, lines: rows.map(r => r.p.sort((a, b) => a.x - b.x).map(q => q.s).join(' ')) };
  }, runs);
  const tb = tex(`b${n}`, out.book), to = tex(`o${n}`, out.ours);
  if (tb === null || to === null) { failed++; diffs.push(`#${n} pdflatex error (${tb === null ? 'book' : 'ours'})`); continue; }
  const px = same(`b${n}-1.png`, `o${n}-1.png`);
  if (px) pixels++; else diffs.push(`#${n} pixels differ: ${para.slice(0, 90)}…`);
  // pdflatex's lines against the paper's: the first word of three or more letters on each (maths
  // letters are single, so they never count), and as many lines
  const first = l => (l.match(/[A-Za-z]{3,}/) ?? [''])[0];
  const pdfFirst = tb.split('\n').map(first).filter(Boolean);
  const paperFirst = out.lines.map(first).filter(Boolean);
  const ok = pdfFirst.length === paperFirst.length && pdfFirst.every((w, i) => w === paperFirst[i]);
  if (!ok) diffs.push(`#${n} lines differ:\n   pdflatex ${pdfFirst.join(' | ')}\n   paper    ${paperFirst.join(' | ')}` + (process.env.SHOW ? `\n${tb}\n---\n${out.lines.join('\n')}` : ''));
  if (ok) lines++;
}
await b.close();
console.log(`${paras.length} paragraphs: ${pixels} the same PDF after the maths tree, ${lines} broken into the same lines as pdflatex, ${failed} pdflatex errors`);
for (const d of diffs) console.log(d);
