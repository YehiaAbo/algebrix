// The first step on an equation: cubics with no nice root, roots inside roots, several bars, sums of
// inverse functions, squares that add up to 0, powers equal to 1, and answers that repeat beside ones
// that don't. Each is solved the way e does and compared with the equation itself.
import { describe, it, expect } from 'vitest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { evaluate, symbols } from '../src/engine/ast';
import { solveAll } from '../src/engine/solve';
import { isolate } from '../src/engine/isolate';
import { asSquares } from '../src/engine/squares';
import { oneRoot } from '../src/engine/rewrite';
import { denest } from '../src/engine/polytools';
import { newHints } from '../src/engine/simplify';
import { Checked } from '../src/engine/moves';

const solved = (src: string) => { const r = solveAll(parseEquation(src), 'x'); if ('error' in r) throw new Error(`${src}: ${r.error}`); return r; };
const labels = (src: string) => (isolate(parseEquation(src), 'x') as Checked[]).map(s => s.label);
const close = (got: number[], want: number[]) => { expect(got.length, `${got}`).toBe(want.length); [...want].sort((a, b) => a - b).forEach((w, i) => expect(got[i]).toBeCloseTo(w, 7)); };

describe('cubics with no nice root', () => {
  const deg = Math.PI / 180;
  it.each<[string, number[]]>([
    ['x^3 + 3x^2 + 3x - 1 = 0', [Math.cbrt(2) - 1]],
    ['x^3 - 3x + 1 = 0', [2 * Math.cos(40 * deg), 2 * Math.cos(80 * deg), 2 * Math.cos(160 * deg)]],
    ['8x^3 - 6x - 1 = 0', [Math.cos(20 * deg), Math.cos(100 * deg), Math.cos(140 * deg)]],
    ['x^3 + 6x^2 + 9x + 1 = 0', [20, 140, 260].map(a => 2 * Math.cos(a * deg) - 2)],
    ['x^3 + 6x = 2', [Math.cbrt(4) - Math.cbrt(2)]],
    ['x^3 = x + 1', [1.324717957244746]],
  ])('%s', (src, want) => close(solved(src).values, want));
  it('the steps are ones to follow: complete the cube, a name, the triple angle', () =>
    expect(labels('x^3 + 6x^2 + 9x + 1 = 0')).toEqual(['complete the cube', 'let x + 2 = 2 cos(u)', 'triple angle: 4cos³ − 3cos = cos 3u', 'put x back: u = cos⁻¹((x + 2)/2)']));
  it('one real root is written with cube roots', () => {
    const steps = isolate(parseEquation('x^3 + 6x = 2'), 'x') as Checked[];
    expect(toText(steps[steps.length - 1].eq)).toBe('x = 4^(1/3) − 2^(1/3)');
  });
  // 60 cubics with small coefficients: every real root, and only those
  it('finds every real root of any cubic', () => {
    for (let i = 0; i < 60; i++) {
      const [a, b, c, d] = [1 + (i % 3), ((i * 7) % 11) - 5, ((i * 5) % 13) - 6, ((i * 3) % 7) - 3];
      if (!d) continue;
      const src = `${a}x^3 + (${b})x^2 + (${c})x + (${d}) = 0`, f = (x: number) => ((a * x + b) * x + c) * x + d;
      let turns = 0;
      for (let x = -40; x < 40; x += 0.001) if (f(x) * f(x + 0.001) < 0) turns++;
      const got = solved(src).values;
      got.forEach(x => expect(Math.abs(f(x)), src).toBeLessThan(1e-6));
      expect(got.length, src).toBeGreaterThanOrEqual(turns);
    }
  });
});

describe('roots inside roots and beside each other', () => {
  it.each<[string, string]>([
    ['sqrt(x + 2sqrt(x - 1))', 'sqrt(x − 1) + 1'],
    ['sqrt(x - 2sqrt(x - 1))', '|sqrt(x − 1) − 1|'],
    ['sqrt(x + 3 - 4sqrt(x - 1))', '|sqrt(x − 1) − 2|'],
    ['sqrt(5 + 2sqrt(6))', 'sqrt(3) + sqrt(2)'],
  ])('%s opens to %s', (src, want) => {
    const got = denest(parseExpr(src), newHints())!;
    expect(toText(got)).toBe(want);
    for (const x of [1.2, 2.5, 4.9, 7, 30]) expect(evaluate(got, { x })).toBeCloseTo(evaluate(parseExpr(src), { x }), 9);
  });
  it('two roots multiplied are one root', () => expect(toText(oneRoot(parseExpr('2sqrt(x + 1)sqrt(x - 1)'), newHints())!)).toBe('2 sqrt(x^2 − 1)'));
  it('√(4x − 3) + √(2x − 1) = x + 1', () => close(solved('sqrt(4x - 3) + sqrt(2x - 1) = x + 1').values, [1, 8.671951838]));
});

describe('answers that are a stretch of numbers', () => {
  it.each([
    ['sqrt(x + 2sqrt(x - 1)) + sqrt(x - 2sqrt(x - 1)) = 2', 'x ∈ [1, 2]'],
    ['sqrt(x + 3 - 4sqrt(x - 1)) + sqrt(x + 8 - 6sqrt(x - 1)) = 1', 'x ∈ [5, 10]'],
    ['|x + 1| - |x| + 3|x - 1| - 2|x - 2| = x + 2', 'x ∈ {−2} ∪ [2, ∞)'],
    ['|x - 2| = 2 - x', 'x ∈ (−∞, 2]'],
  ])('%s: %s', (src, want) => expect(solved(src).text).toBe(want));
  it('only points stay points', () => close(solved('|x - 1| + |x - 2| + |x - 3| = 6').values, [0, 4]));
});

describe('one idea first', () => {
  it.each<[string, number[]]>([
    ['arctan(x) + arctan(2x) = pi/4', [(-3 + Math.sqrt(17)) / 4]],
    ['arctan(x) + arctan(2x) + arctan(3x) = pi', [1]],
    ['arcsin(x) + arcsin(2x) = pi/3', [Math.sqrt(3 / 28)]],
    ['arcsin(x) = arccos(2x)', [1 / Math.sqrt(5)]],
    ['4^x + 9^x + 25^x = 6^x + 10^x + 15^x', [0]],
    ['(x^2 - 5x + 5)^(x^2 - 9x + 20) = 1', [1, 2, 3, 4, 5]],
    ['x^(sqrt(x)) = sqrt(x)^x', [1, 4]],
    ['x e^x = 2e^x', [2]],
    ['x ln(x) = ln(x)', [1]],
  ])('%s', (src, want) => close(solved(src).values, want));
  it('an answer that does not repeat stands beside the ones that do', () =>
    expect(solved('sin(x) = x sin(x)').every!.text).toBe('every solution: x = 1 or x = kπ, for any whole number k'));
});

describe('a sum of squares', () => {
  it.each([
    ['a^2 + b^2 + c^2 - a b - b c - c a', '((a − b)^2 + (b − c)^2 + (a − c)^2)/2'],
    ['x^2 + x y + y^2', '(x + y/2)^2 + 3y^2/4'],
    ['a^4 + b^4 - 2a^2 b^2 + c^2', null],
    ['a^2 - b^2', null],
    ['x^2 + 3x y + y^2', null],
  ])('%s', (src, want) => {
    const n = parseExpr(src), s = asSquares(n);
    if (want === null) { if (s) agree(src, s); return; }
    expect(s && toText(s)).toBe(want);
    agree(src, s!);
  });
  const agree = (src: string, s: Parameters<typeof evaluate>[0]) => {
    const n = parseExpr(src), vs = symbols(n);
    for (const k of [0.3, 1.7, -2.2]) { const env = Object.fromEntries(vs.map((v, i) => [v, k * (i + 1) - i])); expect(evaluate(s, env)).toBeCloseTo(evaluate(n, env), 8); }
  };
});
