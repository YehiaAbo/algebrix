// Naming a piece that hides all over an equation, and the ways out of nested roots and powers.
import { describe, expect, it } from 'vitest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { inTermsOf, seeThrough } from '../src/engine/hidden';
import { solveAll } from '../src/engine/solve';
import { isolate } from '../src/engine/isolate';
import { spanOf } from '../src/engine/ranges';
import { factorQuartic, factorByQuadratics } from '../src/engine/polytools';
import { evaluate } from '../src/engine/ast';
import { toText } from '../src/engine/print';

const as = (n: string, g: string) => { const r = inTermsOf(parseExpr(n), parseExpr(g), 't', 'x'); return r && toText(r); };
const roots = (e: string) => { const r = solveAll(parseEquation(e), 'x'); return 'error' in r ? r.error : r.values.map(v => +v.toFixed(6)); };

describe('a piece named everywhere it hides', () => {
  it('powers of one base', () => {
    expect(as('4^x', '2^x')).toBe('t^2');
    expect(as('2^(3 - x)', '2^x')).toBe('8/t');
    expect(as('8^x + 2^(x + 1)', '2^x')).toBe('t^3 + 2t');
  });
  it('x + 1/x, a quadratic, an angle', () => {
    expect(as('x^2 + 1/x^2', 'x + 1/x')).toBe('t^2 − 2');
    expect(as('x^4 + 2x^3 + 3x^2 + 2x + 1', 'x^2 + x')).toBe('t^2 + 2t + 1');
    expect(as('cos(2x)', 'sin(x)')).toBe('−2t^2 + 1');
    expect(as('sin(x) cos(x)', 'sin(x) + cos(x)')).toBe('t^2/2 − 1/2');
  });
  it('null when some x is left over', () => { expect(as('2^x + x', '2^x')).toBeNull(); expect(as('x^3', 'x^2')).toBeNull(); });
  it('offers nothing for an equation in x alone', () => expect(seeThrough(parseEquation('x + 1 = 3'), 'x')).toEqual([]));
});

describe('e finds it', () => {
  it.each([
    ['2^x + 2^(3 - x) = 9', [0, 3]],
    ['x^2 + 18x + 30 = 2 sqrt(x^2 + 18x + 45)', [-16.81025, -1.18975]],
    ['sqrt(x) + sqrt(x + 7) + 2 sqrt(x^2 + 7x) = 35 - 2x', [5.840278]],
    ['(8^x + 27^x)/(12^x + 18^x) = 7/6', [-1, 1]],
    ['9^x + 6^x = 2^(2x + 1)', [0]],
    ['x + x/sqrt(x^2 - 1) = 35/12', [1.25, 1.666667]],
    ['cbrt(x + 1) + cbrt(x - 1) = cbrt(5x)', [-1.118034, 0, 1.118034]],
    ['sqrt(x + sqrt(x + 11)) + sqrt(x - sqrt(x + 11)) = 4', [5]],
    ['abs(x - 1) + abs(x - 2) + abs(x - 3) = 6', [0, 4]],
    ['x^(ln(x)) = e^4', [0.135335, 7.389056]],
    ['x^4 = 4x + 1', [-0.249038, 1.663252]],
  ])('%s', (e, want) => expect(roots(e)).toEqual(want));
  it('writes the steps a person would: name it, solve, put it back', () => {
    const r = isolate(parseEquation('2^x + 2^(3 - x) = 9'), 'x');
    if (!Array.isArray(r)) throw new Error(r.error);
    expect(r.map(s => s.label)).toEqual(['let t = 2^x', '× t to clear fractions', 'everything on one side', 'factor', 'put 2^x back for t']);
  });
});

describe('factoring past rational roots', () => {
  it('into quadratics with whole numbers', () => {
    expect(toText(factorByQuadratics(parseExpr('x^4 + x^2 + 1'))!)).toBe('(x^2 + x + 1)(x^2 − x + 1)');
    expect(toText(factorByQuadratics(parseExpr('x^4 + 4'))!)).toBe('(x^2 + 2x + 2)(x^2 − 2x + 2)');
    expect(factorByQuadratics(parseExpr('x^4 + x + 1'))).toBeNull();
  });
  it('into quadratics with one square root', () => {
    const f = factorQuartic(parseExpr('x^4 - 4x - 1'))!;
    for (const x of [0.3, -1.2, 2.5]) expect(evaluate(f, { x })).toBeCloseTo(x ** 4 - 4 * x - 1, 9);
    expect(f.k).toBe('mul');
  });
});

describe('the least and the most a side can be', () => {
  it.each([
    ['sqrt(x) + sqrt(x + 7)', 0, Infinity], ['x^2 + 5', 5, Infinity], ['2sin(x) + 3', 1, 5], ['e^x + 2', 2, Infinity], ['5 - x^2', -Infinity, 5],
  ])('%s', (n, lo, hi) => { const r = spanOf(parseExpr(n), 'x'); expect([r.lo, r.hi]).toEqual([lo, hi]); });
});
