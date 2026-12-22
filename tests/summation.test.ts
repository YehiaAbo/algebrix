// Sums that telescope once their term is written as a difference, and definite integrals by symmetry.
import { describe, expect, it } from 'vitest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { antidifference } from '../src/engine/summation';
import { finishCalc } from '../src/engine/calcmoves';
import { averaged, reflect } from '../src/engine/symmetry';
import { knownIntegral } from '../src/engine/knownint';
import { isErr } from '../src/engine/moves';
import { evaluate } from '../src/engine/ast';
import { toText } from '../src/engine/print';

const worked = (src: string) => { const e = parseEquation(src, true), r = finishCalc(e); return r.stuck ? r.stuck : evaluate((r.steps.at(-1)?.eq ?? e).lhs, { n: 5, x: 0.5 }); };

describe('g with a(k) = g(k + 1) − g(k)', () => {
  it.each(['k 2^k', 'k^2/3^k', 'k k!', 'k/(k + 1)!', '1/(k(k + 1))', 'k/(k^4 + k^2 + 1)', 'k^4', '(2k + 1)/(k^2 (k + 1)^2)'])('%s', a => {
    const g = antidifference(parseExpr(a), 'k')!;
    for (const k of [2, 3, 5, 8]) expect(evaluate(g, { k: k + 1 }) - evaluate(g, { k })).toBeCloseTo(evaluate(parseExpr(a), { k }), 6);
  });
  it.each(['1/k', '1/k^2', '1/k!', '2^k/k'])('none for %s', a => expect(antidifference(parseExpr(a), 'k')).toBeNull());
  it('what cancels in a factorial cancels', () => expect(toText(antidifference(parseExpr('k/(k + 1)!'), 'k')!)).toBe('−1/k!'));
});

describe('e adds them up', () => {
  it.each([
    ['sum_{k=1}^99 1/(sqrt(k) + sqrt(k + 1))', 9],
    ['prod_{k=2}^100 (1 - 1/k^2)', 0.505],
    ['prod_{n=2}^∞ (n^3 - 1)/(n^3 + 1)', 2 / 3],
    ['sum_{n=1}^∞ n^2/2^n', 6],
    ['sum_{n=2}^∞ ln(1 - 1/n^2)', -Math.log(2)],
    ['sum_{n=1}^∞ atan(2/n^2)', (3 * Math.PI) / 4],
    ['sum_{n=1}^49 1/sqrt(n + sqrt(n^2 - 1))', 5 + 3 * Math.SQRT2],
    ['sum_{k=1}^n k 2^k', 4 * 64 + 2],
    ['sum_{k=1}^n k x^k', 1.78125],
  ])('%s', (s, want) => expect(worked(s)).toBeCloseTo(want, 9));
});

describe('integrals by symmetry', () => {
  it.each([
    ['int_0^(π/2) 1/(1 + tan(x)^sqrt(2)) dx', Math.PI / 4],
    ['int_2^4 sqrt(ln(9 - x))/(sqrt(ln(9 - x)) + sqrt(ln(x + 3))) dx', 1],
    ['int_0^π x sin(x)/(1 + cos(x)^2) dx', Math.PI ** 2 / 4],
    ['int_0^1 ln(x + 1)/(x^2 + 1) dx', (Math.PI * Math.log(2)) / 8],
    ['int_0^π x/(1 + sin(x)) dx', Math.PI],
    ['int_0^π 1/(2 + cos(x)) dx', Math.PI / Math.sqrt(3)],
    ['int_0^1 (x^2 - 1)/ln(x) dx', Math.log(3)],
    ['int_0^∞ sin(x)/x dx', Math.PI / 2],
    ['int_0^∞ 1/(1 + x^4) dx', Math.PI / (2 * Math.SQRT2)],
    ['lim x->inf (atan(x) + x/(x + 1))', Math.PI / 2 + 1],
  ])('%s', (s, want) => expect(worked(s)).toBeCloseTo(want, 8));
  it('reads an integral from its other end', () => {
    const r = reflect(parseEquation('int_0^(π/2) sin(x)^3 dx', true), null);
    expect(isErr(r) ? r.error : toText(r.eq.lhs)).toBe('∫_{0}^{π/2} cos(x)^3 dx');
  });
  it('a d/dt still waiting inside runs the other way too', () => {
    const r = reflect(parseEquation('int_0^1 t*d/dt(t^2) dt', true), null);
    expect(isErr(r) ? r.error : toText(r.eq.lhs)).toBe('∫_{0}^{1} −(1 − t) d/dt((1 − t)^2) dt');
  });
  it('a divergent one has no average: ∫ 1/x from −1 to 1 is not 0', () => expect(isErr(averaged(parseEquation('int_(-1)^1 1/x dx', true), null))).toBe(true));
  it('knows nothing about an ordinary integral', () => expect(knownIntegral(parseEquation('int_0^1 x^2 dx', true), null)).toBeNull());
});
