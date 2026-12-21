// Exact polynomials in several letters: one reduced fraction, and factoring what a single letter's
// tools can't (a³ + b³ + c³ − 3abc, x⁴ + 4y⁴, cyclic sums).
import { describe, expect, it } from 'vitest';
import '../src/engine/calculus';
import { parseExpr as P } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { Node, evaluate, symbols } from '../src/engine/ast';
import { reduced, factorMany } from '../src/engine/multipoly';

const at = (n: Node, k: number) => evaluate(n, Object.fromEntries(symbols(n).map(v => [v, 1.3 + k + 0.37 * (v.charCodeAt(0) % 11)])));
const same = (a: Node, b: Node) => { for (const k of [0, 1.7, -4.1]) expect(at(a, k)).toBeCloseTo(at(b, k), 5); };

describe('one reduced fraction', () => {
  for (const [s, t] of [
    ['(1-a)/(1-a^2)', '1/(a + 1)'], ['(b^2-a^2)/(b-a)', 'a + b'], ['x/(x+1) + 1/(x-1)', '(x^2 + 1)/(x^2 − 1)'], ['(x^3-1)/(x^2-1)', '(x^2 + x + 1)/(x + 1)'],
    ['1/(1/a + 1/b)', 'ab/(a + b)'], ['(a^3-b^3)/(a^2-b^2)', '(a^2 + ab + b^2)/(a + b)'], ['-(x+1)/(x^2-1)', '−1/(x − 1)'],
  ]) it(`${s} = ${t}`, () => { const n = P(s), r = reduced(n)!; expect(toText(r)).toBe(t); same(n, r); });
});

describe('factoring in several letters', () => {
  for (const [s, count] of [
    ['a^3 + b^3 + c^3 - 3a b c', 2], ['x^4 + 4y^4', 2], ['x^4 + x^2 y^2 + y^4', 2], ['a^4 - b^4', 3], ['(a+b+c)^3 - a^3 - b^3 - c^3', 4],
    ['x y + x + y + 1', 2], ['a^2 + 2a b + b^2 - c^2', 2], ['a^4 + b^4 + c^4 - 2a^2 b^2 - 2b^2 c^2 - 2 c^2 a^2', 4], ['a b (a - b) + b c (b - c) + c a (c - a)', 3],
    ['(x-y)^3 + (y-z)^3 + (z-x)^3', 4], ['a^3(b-c) + b^3(c-a) + c^3(a-b)', 4], ['x^3 + 3x^2 y + 3 x y^2 + y^3 + 1', 2], ['(x+y)^5 - x^5 - y^5', 5],
  ] as [string, number][]) it(`${s} into ${count}`, () => {
    const n = P(s), r = factorMany(n)!, m = r.k === 'neg' ? r.arg : r;
    expect(m.k === 'mul' ? m.factors.length : 1).toBe(count);
    same(n, r);
  });
  it('leaves what does not factor', () => { for (const s of ['x^2 + y^2', 'n^4 + 4^n', 'x + y']) expect(factorMany(P(s))).toBeNull(); });
});
