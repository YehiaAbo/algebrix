// Waves out to infinity: their value, the ones known by name; long finite sums added exactly; and the
// substitutions of the same round.
import { describe, expect, it } from 'vitest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { evaluate, Eq } from '../src/engine/ast';
import { finishCalc } from '../src/engine/calcmoves';
import { exactly, addedUp } from '../src/engine/addup';
import { compile } from '../src/engine/compile';

const value = (n: string) => evaluate((parseEquation(n, true) as Eq).lhs, {});
const run = (n: string) => { const e = parseEquation(n, true) as Eq, r = finishCalc(e); return { stuck: r.stuck, labels: r.steps.map(s => s.label), end: r.steps.at(-1)?.eq.lhs ?? e.lhs }; };

describe('integrals that swing out to infinity have a value', () => {
  it.each([
    ['int_0^∞ sin(x)/x dx', Math.PI / 2], ['int_0^∞ cos(x)/sqrt(x) dx', Math.sqrt(Math.PI / 2)], ['int_0^∞ sin(x)^3/x^3 dx', 3 * Math.PI / 8], ['int_0^∞ (cos(x) - cos(2x))/x dx', Math.LN2], ['int_(-∞)^∞ cos(3x)/(x^2 + 4) dx', Math.PI / 2 * Math.exp(-6)],
  ])('%s', (n, want) => expect(value(n)).toBeCloseTo(want, 7));
  it.each(['int_0^∞ cos(x) dx', 'int_0^∞ sin(x)^2/x dx', 'int_0^∞ x sin(x) dx'])('%s has none', n => expect(value(n)).toBeNaN());
});

describe('waves over a quadratic, by name', () => {
  it.each([
    ['int_0^∞ cos(x)/(1 + x^2) dx', Math.PI / 2 / Math.E], ['int_0^∞ x sin(x)/(4x^2 + 1) dx', Math.PI / 8 * Math.exp(-0.5)], ['int_(-∞)^∞ cos(x)/(x^2 + 4x + 5) dx', Math.PI / Math.E * Math.cos(2)],
    ['int_(-∞)^∞ sin(2x)/(x^2 - 2x + 5) dx', Math.PI / 2 * Math.exp(-4) * Math.sin(2)], ['int_0^∞ cos(x)^2/(1 + x^2) dx', Math.PI / 4 * (1 + Math.exp(-2))],
  ])('%s', (n, want) => { const r = run(n); expect(r.stuck).toBeUndefined(); expect(evaluate(r.end, {})).toBeCloseTo(want, 9); });
});

describe('added up exactly', () => {
  it('fractions, whole powers and factorials', () => {
    expect(exactly(parseExpr('1/3 + 0.25 - 2^(-2)'))).toEqual({ p: 1n, q: 3n });
    expect(exactly(parseExpr('sqrt(2)'))).toBeNull();
    expect(exactly(parseExpr('1/(1 - 1)'))).toBeNull();
  });
  it.each([['sum_{n=0}^20 binom(20, n) (-1)^n/(n + 1)', 1 / 21, 21], ['sum_{n=1}^100 n^4', 2050333330, 100]])('%s', (n, want, terms) => { const r = run(n); expect(evaluate(r.end, {})).toBeCloseTo(want, 12); expect(r.labels).toEqual([`add up all ${terms} terms`]); });
  it('a fraction too long to read is left', () => { const S = (parseEquation('sum_{k=1}^60 1/(k^2 + 1)', true) as Eq).lhs; expect(S.k === 'sum' && addedUp(S)).toBeNull(); });
});

describe('substitutions', () => {
  const slope = (n: string) => {
    const e = parseEquation(n, true) as Eq, T = e.lhs, r = run(n);
    expect(r.stuck).toBeUndefined();
    const F = compile(r.end, ['x'], { C: 0 }), f = T.k === 'int' ? compile(T.arg, ['x']) : () => NaN;
    for (const x of [0.3, 0.6, 1.3]) expect((F(x + 1e-4) - F(x - 1e-4)) / 2e-4, `at ${x}`).toBeCloseTo(f(x), 5);
    return r.labels;
  };
  it('x − 1/x through a root', () => expect(slope('int (1 + x^2)/((1 - x^2) sqrt(1 + x^4)) dx')[0]).toMatch(/^u = x − 1\/x/));
  it('u = tan x over sin⁴ + cos⁴', () => expect(slope('int 1/(sin(x)^4 + cos(x)^4) dx')[0]).toMatch(/tan/));
  it('roots of 1 ± sin x', () => { slope('int sqrt(1 + sin(x)) dx'); slope('int sqrt(1 - sin(x)) dx'); });
  it('a square hidden for u', () => { slope('int x/(1 + x^4) dx'); slope('int x^3/(x^8 + 1) dx'); });
});
