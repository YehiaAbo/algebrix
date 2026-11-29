import { describe, it, expect } from 'vitest';
import { docLatex, blockLatex, relAt, readDoc, tidyRuns, texText, newDoc, Doc } from '../src/doc/model';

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
    expect(t).toContain('\\usepackage{amsmath, amssymb}');
    expect(t).toContain('\\title{Notes}');
    expect(t).toContain('\\section*{Intro}');
    expect(t.trim().endsWith('\\end{document}')).toBe(true);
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
