// Shift + ← → on a term at the edge of an ∫, a Σ, a lim, a d/dx or a fraction: out with a sign of its own, and back in
// (user 2026-12-23, "the smaller philosophies": push it rather than pick it from a menu).
import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { Eq, children, walk } from '../src/engine/ast';
import { applyMove, isErr } from '../src/engine/moves';

/** the piece written so that stands as a term or a factor (the x of x³ doesn't) */
const at = (e: Eq, piece: string) => { let id = ''; walk(e, n => { for (const c of children(n)) if (!id && !['pow', 'fn', 'eq'].includes(n.k) && toText(c) === piece) id = c.id; }); if (!id) throw new Error(`no ${piece} in ${toText(e)}`); return id; };
const push = (e: Eq, id: string, dir: '←' | '→') => applyMove(dir === '←' ? 'slideL' : 'slideR', e, id);
const pushed = (src: string, piece: string, dir: '←' | '→') => { const e = parseEquation(src, !src.startsWith('y')), r = push(e, at(e, piece), dir); return isErr(r) ? `!! ${r.error}` : toText(r.eq); };

describe('a term pushed out takes its sign with it', () => {
  it.each([
    ['int (x^2 + 3x) dx', 'x^2', '←', '∫ x^2 dx + ∫ 3x dx'], ['int (x^2 + 3x) dx', '3x', '→', '∫ x^2 dx + ∫ 3x dx'], ['int_0^2 (x^3 + x^2 + x) dx', 'x', '→', '∫_{0}^{2} (x^3 + x^2) dx + ∫_{0}^{2} x dx'],
    ['int (x^2 - 3x) dx', '−3x', '→', '∫ x^2 dx − ∫ 3x dx'], ['sum_{n=1}^9 (n^2 + n)', 'n^2', '←', 'Σ_{n=1}^{9} n^2 + Σ_{n=1}^{9} n'], ['d/dx (x^2 + sin(x))', 'sin(x)', '→', 'd/dx(x^2) + d/dx(sin(x))'],
    ['lim x->2 (x^2 + 3x)', 'x^2', '←', 'lim_{x→2} x^2 + lim_{x→2} 3x'], ['y = (x + 3)/7', 'x', '←', 'y = x/7 + 3/7'], ['prod_{k=1}^5 2k', '2', '←', '(∏_{k=1}^{5} 2) ∏_{k=1}^{5} k'],
    ['y = 5 + int_0^1 (x + e^x) dx', 'x', '←', 'y = 5 + ∫_{0}^{1} x dx + ∫_{0}^{1} e^x dx'], ['y = 5 - int_0^1 (x + e^x) dx', 'x', '←', 'y = 5 − ∫_{0}^{1} x dx − ∫_{0}^{1} e^x dx'], ['y = 2 int_0^1 (x + e^x) dx', 'x', '←', 'y = 2(∫_{0}^{1} x dx + ∫_{0}^{1} e^x dx)'],
  ] as [string, string, '←' | '→', string][])('%s, %s %s', (src, piece, dir, want) => expect(pushed(src, piece, dir)).toBe(want));
});

describe('pushed at one just like it, it goes in there', () => {
  it.each([
    ['int x^2 dx + int 3x dx', '3x', '←', '∫ (x^2 + 3x) dx'], ['sum_{n=1}^9 n^2 + sum_{n=1}^9 n', 'n^2', '→', 'Σ_{n=1}^{9} (n^2 + n)'], ['y = x/7 + 3/7', '3', '←', 'y = (x + 3)/7'], ['int_0^2 x^2 dx - int_0^2 3x dx', '3x', '←', '∫_{0}^{2} (x^2 − 3x) dx'],
    ['int_0^1 (x^3 + x) dx + int_0^1 x^2 dx', 'x', '→', '∫_{0}^{1} x^3 dx + ∫_{0}^{1} (x + x^2) dx'],
  ] as [string, string, '←' | '→', string][])('%s, %s %s', (src, piece, dir, want) => expect(pushed(src, piece, dir)).toBe(want));
  it('not into one with other ends', () => expect(pushed('int_0^1 x dx + int_1^2 x^2 dx', 'x^2', '←')).toMatch(/^!!/));
  it('out and back is where you were, with the same piece in hand', () => {
    for (const [src, piece, out, back] of [['int (x^2 + 3x + 1) dx', 'x^2', '←', '→'], ['sum_{n=1}^9 (n^2 + n)', 'n', '→', '←'], ['y = (x + 3)/7', 'x', '←', '→']] as const) {
      const e = parseEquation(src, !src.startsWith('y')), id = at(e, piece), a = push(e, id, out); if (isErr(a)) throw new Error(a.error);
      if (src.startsWith('int')) continue; // (→ in an integral goes under its d)
      const b = push(a.eq, a.select!, back); if (isErr(b)) throw new Error(b.error);
      expect(toText(b.eq)).toBe(toText(e)); expect(b.select).toBe(id);
    }
  });
});

describe('what a push did before, it still does', () => {
  it('a term in the middle changes places', () => expect(pushed('int (x^3 + x^2 + x) dx', 'x^2', '←')).toBe('∫ (x^2 + x^3 + x) dx'));
  it('a number comes out by itself', () => expect(pushed('int 5x^2 dx', '5', '←')).toBe('5 ∫ x^2 dx'));
  it('a factor goes under the d', () => expect(pushed('int x cos(x^2) dx', 'x', '→')).toMatch(/d/));
  it('an ∫ that only adds up as one is not taken apart', () => expect(pushed('int_1^inf (1/x - 1/(x+1)) dx', '1/x', '←')).toMatch(/^!!/));
});

describe('all of ∫∫ aimed', () => {
  it('C i does the inside one', async () => {
    const { intStep } = await import('../src/engine/integrate'), e = parseEquation('int_0^1 int_0^y x dx dy', true), r = intStep(e, e.lhs.id);
    expect(isErr(r) ? r.error : toText(r.eq)).toBe('∫_{0}^{1} [x^2/2]_{x=0}^{y} dy');
  });
});
