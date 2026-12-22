import { describe, it, expect } from 'vitest';
import { docLatex, blockLatex, relAt, readDoc, tidyRuns, texText, newDoc, Doc, bodyLatex } from '../src/doc/model';
import { readLatex } from '../src/doc/latexin';

describe('the page as data', () => {
  it('lines a derivation up at its relation, with each move on the right', () => {
    const tex = blockLatex({ id: 'a', k: 'math', latex: 'x^{2}+2x=3', lines: [{ latex: 'x=1', rule: 'move −1 across' }] });
    expect(tex).toBe('\\begin{align*}\n  x^{2}+2x &=3 \\\\\n  x &=1 && \\text{move -1 across}\n\\end{align*}');
  });
  it('a single line of maths is displayed, not aligned', () => {
    expect(blockLatex({ id: 'a', k: 'math', latex: '\\int_0^1x\\,dx', lines: [] })).toBe('\\[\n  \\int_0^1x\\,dx\n\\]');
  });
  it('finds the relation outside braces only', () => {
    expect(relAt('\\sum_{n=1}^{5}n=15')).toBe(15);
    expect(relAt('x\\le 3')).toBe(1);
    expect(relAt('x+1')).toBe(-1);
  });
  it('text with inline maths, and text LaTeX would choke on', () => {
    expect(blockLatex({ id: 'p', k: 'p', runs: [{ t: 'text', s: 'Area 50% of ' }, { t: 'math', latex: 'x^{2}' }, { t: 'text', s: ' & more' }] })).toBe('Area 50\\% of $x^{2}$ \\& more');
    expect(texText('√2 × π ≈')).toBe('$\\surd$2 $\\times$ $\\pi$ ≈');
  });
  it('the whole document compiles as it is: preamble, title, headings', () => {
    const d: Doc = { v: 1, title: 'Notes', blocks: [{ id: 'h', k: 'h', text: 'Intro' }, { id: 'p', k: 'p', runs: [] }] };
    const t = docLatex(d);
    expect(t).toContain('\\usepackage{amsmath, amssymb, amsthm}');
    expect(t).toContain('\\title{Notes}');
    expect(t).toContain('\\section{Intro}');
    expect(t.startsWith('\\documentclass{article}\n')).toBe(true);
    expect(t).not.toContain('geometry');
    expect(t.trim().endsWith('\\end{document}')).toBe(true);
  });
  it('the class and size the page is set in, its author and date', () => {
    const d: Doc = { v: 1, title: 'N', author: 'Ada', date: 'May 2026', paper: { cls: 'amsart', pt: 11 }, blocks: [{ id: 'p', k: 'p', runs: [] }] };
    const t = docLatex(d);
    expect(t.startsWith('\\documentclass[11pt]{amsart}\n')).toBe(true);
    expect(t).toContain('\\author{Ada}\n\\date{May 2026}');
    expect(t).not.toContain('hyperref');
  });
  it('a display and a list belong to the paragraph before; the text after a display goes on', () => {
    const P = (id: string, s: string) => ({ id, k: 'p' as const, runs: [{ t: 'text' as const, s }] });
    const t = bodyLatex([P('a', 'one'), { id: 'm', k: 'math', latex: 'x=1', lines: [] }, P('b', 'two'), P('c', 'three'), { ...P('i', 'it'), list: 'ul' }, P('d', 'four')]);
    expect(t).toBe('one\n\\[\n  x=1\n\\]\ntwo\n\nthree\n\\begin{itemize}\n\\item it\n\\end{itemize}\n\nfour');
  });
  it('reads back what it wrote, and anything broken is a fresh page', () => {
    const d = newDoc();
    expect(readDoc(JSON.stringify(d))).toEqual(d);
    expect(readDoc('{oops').blocks.length).toBe(1);
    expect(readDoc(null).v).toBe(1);
  });
  it('joins neighbouring text and drops empty runs', () => {
    expect(tidyRuns([{ t: 'text', s: 'a' }, { t: 'text', s: '' }, { t: 'text', s: 'b' }, { t: 'math', latex: 'x' }])).toEqual([{ t: 'text', s: 'ab' }, { t: 'math', latex: 'x' }]);
  });
});

describe('a derivation as a book sets it', () => {
  it('a row with the same left side as the row above says only = the rest', async () => {
    const { bareRows, blockLatex } = await import('../src/doc/model');
    expect(bareRows(['f(x)=x^2+2x', 'f(x)=x(x+2)', 'x(x+2)=0', 'x=0'])).toEqual([false, true, false, false]);
    const tex = blockLatex({ id: 'a', k: 'math', latex: 'y=(x+1)^2', lines: [{ latex: 'y=x^2+2x+1', rule: 'expand' }], work: 'w' });
    expect(tex).toBe('\\begin{align*}\n  y &=(x+1)^2 \\\\\n  &=x^2+2x+1 && \\text{expand}\n\\end{align*}');
    // rows written by hand (or read from a file) go out as they were written
    expect(blockLatex({ id: 'b', k: 'math', latex: 'y=2x', lines: [{ latex: 'y=3', rule: '' }] })).toBe('\\begin{align*}\n  y &=2x \\\\\n  y &=3\n\\end{align*}');
    expect(blockLatex({ id: 'c', k: 'math', latex: '(x+1)^2', lines: [{ latex: '= x^2+2x+1', rule: '' }] })).toBe('\\begin{align*}\n  (x+1)^2 & \\\\\n  &= x^2+2x+1\n\\end{align*}');
  });
  it('what is written beside the first row, or the only one, is kept', () => {
    const pair = String.raw`\begin{align*}
  a &=b && \text{by $(1)$} \\
  &=c && \text{so}
\end{align*}`, one = String.raw`\begin{align*}
  a^2+b^2 &=c^2 && \text{by Pythagoras}
\end{align*}`;
    for (const src of [pair, one]) expect(readLatex(src).blocks.map(b => blockLatex(b)).join('\n').replace(/\s+/g, '')).toBe(src.replace(/\s+/g, ''));
  });
});
