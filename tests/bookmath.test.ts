// The user's multivariable calculus book (every formula in it, tests/fixtures/bookmath.json): each one
// read into the maths tree and written back out must draw exactly as the book's own LaTeX does, and a
// second trip must change nothing. Paste from the book and out to Overleaf rests on this.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import katex from 'katex';
import { parse, latex } from '../src/doc/mathed/tree';

const BOOK: string[] = JSON.parse(readFileSync(new URL('./fixtures/bookmath.json', import.meta.url), 'utf8'));
const draw = (s: string) => katex.renderToString(s, { throwOnError: false, displayMode: true, output: 'html', strict: 'ignore' })
  .replace(/<span class="mord( mtight)?">|<\/span>/g, '');

describe('the book\'s maths: in and out of the tree', () => {
  it(`all ${BOOK.length} formulas draw the same after a round trip`, () => {
    const bad: string[] = [];
    let skipped = 0;
    for (const s of BOOK) {
      const before = draw(s);
      // what KaTeX can't draw (eqnarray) the paper reads through latexin first: not this test's
      if (before.includes('katex-error')) { skipped++; continue; }
      const out = latex(parse(s));
      if (draw(out) !== before || latex(parse(out)) !== out) bad.push(`${s}\n  → ${out}`);
    }
    expect(bad.slice(0, 15).join('\n')).toBe('');
    expect(skipped).toBeLessThan(BOOK.length / 10);
  });
});
