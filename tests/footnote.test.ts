// Footnotes: \footnote{…} read from a paper is a note in the line; the page sets its mark where it stands
// and its words at the foot of that page, as LaTeX does (the numbers below are pdflatex's, article 10pt).
import { describe, it, expect } from 'vitest';
import { readLatex } from '../src/doc/latexin';
import { docLatex } from '../src/doc/model';
import { layout, TEXT } from '../src/doc/tex/layout';

const SRC = String.raw`\documentclass{article}
\title{fn}\author{}\date{}
\begin{document}
Let $f$ be a smooth function on a bounded domain.\footnote{All domains here are open and connected.} We study the energy of $f$.\footnote{See also $x^2$.}
\end{document}`;

describe('footnotes', () => {
  const d = readLatex(SRC);
  const runs = (d.blocks.find(b => b.k === 'p') as { runs: { t: string }[] }).runs;
  it('are notes in the line, their words kept (maths too), and go back out as \\footnote', () => {
    expect(runs.map(r => r.t)).toEqual(['text', 'math', 'text', 'note', 'text', 'math', 'text', 'note']);
    expect(JSON.stringify(runs[7])).toContain('x^2');
    expect(docLatex(d)).toContain('domain.\\footnote{All domains here are open and connected.} We');
  });
  it('set: the mark raised in the line, the words at the foot of the page under a rule', () => {
    const p = layout(d, () => ({ w: 6, h: 4, d: 1 }))[0];
    const marks = p.draws.filter(x => x.k === 'text' && x.atom);
    expect(marks.map(x => (x as { s: string }).s)).toEqual(['1', '2']);
    const all = p.draws.find(x => x.k === 'text' && x.s === 'All')!, see = p.draws.find(x => x.k === 'text' && x.s === 'See')!;
    // the last note's baseline on the bottom of the text block; 9.5pt (\footnotesize) between notes
    expect(see.y).toBeCloseTo(TEXT.top + TEXT.height, 1);
    expect(see.y - all.y).toBeCloseTo(9.5, 1);
    const rule = p.draws.find(x => x.k === 'rule')!;
    expect((rule as { w: number }).w).toBeCloseTo(0.4 * TEXT.width, 1);
    // their words are not places to write on the paper
    expect((all as { id?: string }).id).toBeUndefined();
  });
});
