// The cold-paste check (README.md): every paper read as a paste reads it, its words searched for raw
// LaTeX, its formulas drawn as the page draws them
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'fs';
import katex from 'katex';
import { readLatex } from '../../src/doc/latexin';
import { mathHtml, setDocMacros } from '../../src/doc/tex/render';
import { definitionsOf } from '../../src/doc/latexin';
import { diagrams } from '../../src/doc/diagram';
import { tables } from '../../src/doc/table';
import type { Run } from '../../src/doc/model';

const OUT = new URL('../../.corpus/', import.meta.url).pathname;
const DIR = process.env.CORPUS ?? OUT + 'full/';
const only = process.env.ONLY;
test('corpus', () => {
  const leaks = new Map<string, { n: number; files: Set<string>; ex: string[] }>();
  const errs = new Map<string, { n: number; files: Set<string>; ex: string[] }>();
  const kinds = new Map<string, number>();
  const unk = new Map<string, { n: number; files: Set<string>; ex: string[] }>();
  const per: string[] = [];
  const summary: Record<string, { blocks: number; maths: number; bad: number; unknown: number; leaks: number }> = {};
  if (!existsSync(DIR)) throw new Error('no papers: run node scripts/corpus/fetch.mjs first');
  const add = (m: typeof leaks, key: string, f: string, ex: string) => { const e = m.get(key) ?? { n: 0, files: new Set(), ex: [] }; e.n++; e.files.add(f); if (e.ex.length < 4) e.ex.push(ex.slice(0, 160)); m.set(key, e); };
  for (const f of readdirSync(DIR).filter(f => f.endsWith('.tex') && (!only || f.includes(only)))) {
    const src = readFileSync(DIR + f, 'utf8');
    const t0 = performance.now();
    let doc; try { doc = readLatex(src, f); } catch (e) { per.push(`${f}: READ THREW ${(e as Error).message}`); continue; }
    const ms = performance.now() - t0;
    let nm = 0, ne = 0, nl = 0, nu = 0;
    setDocMacros(definitionsOf(doc.preamble));
    const checkMath = (latex: string, display: boolean) => {
      nm++;
      const h = mathHtml(latex, display);
      for (const u of h.matchAll(/class="[^"]*tx-unk[^"]*">(?:<[^>]*>)*([^<]*)/g)) { nu++; add(unk, '\\' + u[1], f, latex); }
      if (/katex-error|tx-bad/.test(h)) { ne++; const msg = /title="([^"]*)"/.exec(h)?.[1] ?? 'tx-bad'; const key = msg.replace(/^KaTeX parse error: /, '').replace(/ at position \d+.*$/s, '').replace(/&#x27;/g, "'"); add(errs, key, f, latex); }
    };
    const checkText = (s: string, where: string) => {
      for (const m of s.matchAll(/\\[a-zA-Z@]+|\\.|[{}$&#^_]|\[[a-z]+=/g)) { nl++; add(leaks, m[0], f, `${where}: …${s.slice(Math.max(0, m.index! - 50), m.index! + 60)}…`); }
    };
    const runs = (rs: Run[], where: string) => { for (const r of rs) { if (r.t === 'text' && r.f !== 'tt') checkText(r.s, where); else if (r.t === 'math') checkMath(r.latex, false); else if (r.t === 'note') runs(r.runs, where + ' note'); } };
    const verb = new Set(doc.blocks.filter(b => b.k === 'box' && b.kind === 'verbatim').map(b => b.id));
    for (const b of doc.blocks) {
      if (b.box && verb.has(b.box)) continue;
      if (b.k === 'p') runs(b.runs, 'p');
      else if (b.k === 'h') checkText(b.text.replace(/\$[^$]*\$/g, ''), 'h');
      else if (b.k === 'box') { kinds.set(b.kind, (kinds.get(b.kind) ?? 0) + 1); checkText(b.title.replace(/\$[^$]*\$/g, ''), 'box title'); }
      else if (b.k === 'math') { checkMath(b.latex, true); for (const l of b.lines) checkMath(l.latex, true); if (b.cap) runs(b.cap, 'cap'); }
      else if (b.k === 'img') runs(b.caption, 'caption');
    }
    summary[f.replace(/\.tex$/, '')] = { blocks: doc.blocks.length, maths: nm, bad: ne, unknown: nu, leaks: nl };
    per.push(`${f.padEnd(22)} ${String(doc.blocks.length).padStart(5)} blocks ${ms.toFixed(0).padStart(5)}ms  maths ${nm} bad ${ne} unknown ${nu}  text leaks ${nl}  cls ${doc.paper?.cls ?? '-'} title "${doc.title.slice(0, 40)}"`);
  }
  const fmt = (m: typeof leaks) => [...m].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => `${String(v.n).padStart(5)}  ${k}  [${[...v.files].join(' ')}]\n${v.ex.map(e => '        ' + e.replace(/\n/g, '⏎')).join('\n')}`).join('\n');
  writeFileSync(OUT + 'summary.json', JSON.stringify(summary, null, 1));
  writeFileSync(OUT + 'report.txt', per.join('\n') + '\n\n== BOX KINDS\n' + [...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`).join(', ') + '\n\n== TEXT LEAKS\n' + fmt(leaks) + '\n\n== MATH ERRORS\n' + fmt(errs) + '\n\n== UNKNOWN COMMANDS\n' + fmt(unk) + '\n');
});
