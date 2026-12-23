import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { addAndTake, insideAs, insideShapes, topAndBottom } from '../src/engine/inside';
import { limitLetter } from '../src/engine/signs';

const P = (s: string) => parseEquation(s, true), T = (r: object) => ('error' in r ? `!! ${r.error}` : toText((r as { eq: ReturnType<typeof P> }).eq));

describe('a letter of your own in a limit', () => {
  it.each([
    ['lim x->∞ (x sin(1/x))', 'u = 1/x', 'lim_{u→0⁺} sin(u)/u'], ['lim x->∞ (x sin(1/x))', 'x = 1/u', 'lim_{u→0⁺} sin(u)/u'], ['lim x->2 ((x^2-4)/(x-2))', 'u = x - 2', 'lim_{u→0} ((u + 2)^2 − 4)/u'],
    ['lim x->0 ((sqrt(1+x) - 1)/x)', 'u = sqrt(1 + x)', 'lim_{u→1} (u − 1)/(u^2 − 1)'], ['lim x->0 (sin(3x)/x)', '3x', 'lim_{u→0} 3 sin(u)/u'], ['lim x->∞ ((1 + 1/x)^x)', 'u = 1/x', 'lim_{u→0⁺} (1 + u)^(1/u)'],
    ['lim_{x->0^+} x ln(x)', 'u = 1/x', 'lim_{u→∞} ln(1/u)/u'],
    ['lim x->0 (cos(x))', 'u = 1/x', '!! 1/x goes to ∞ on one side of 0 and −∞ on the other. Take one side first.'], ['lim x->0 (cos(x))', 'u = 2', '!! Your u should have x in it, like u = 1/x.'],
  ])('%s with %s', (l, t, want) => expect(T(limitLetter(P(l), null, t))).toBe(want));
});

describe('what is under a sign, by hand', () => {
  it.each([
    ['int 1/(1 + sin(x)) dx', 'int', topAndBottom, '1 - sin(x)', '∫ (1 − sin(x))/((1 + sin(x))(1 − sin(x))) dx'], ['lim x->0 ((sqrt(1+x) - 1)/x)', 'lim', topAndBottom, 'sqrt(1+x) + 1', 'lim_{x→0} ((sqrt(1 + x) − 1)(sqrt(1 + x) + 1))/(x(sqrt(1 + x) + 1))'], ['int sec(x) dx', 'int', topAndBottom, 'sec(x) + tan(x)', '∫ (1/cos(x) + tan(x))/(cos(x)(1/cos(x) + tan(x))) dx'],
    ['int x/(x + 1) dx', 'int', addAndTake, '1', '∫ (x + 1 − 1)/(x + 1) dx'], ['sum_{k=1}^n k k!', 'sum', addAndTake, 'k!', 'Σ_{k=1}^{n} (kk! + k! − k!)'],
    ['int (3x+5)/((x-1)(x+3)) dx', 'int', insideAs, '?/(x-1) + ?/(x+3)', '∫ (2/(x − 1) + 1/(x + 3)) dx'], ['int 1/(x^2 + 4x + 13) dx', 'int', insideAs, '1/((x + ?)^2 + ?)', '∫ 1/((x + 2)^2 + 9) dx'], ['sum_{k=1}^n k^2', 'sum', insideAs, 'k(k + 1) - ?', 'Σ_{k=1}^{n} (k(k + 1) − k)'],
    ['int x dx', 'int', topAndBottom, '0', '!! Anything but 0.'], ['x + 1', 'int', addAndTake, '1', '!! There is no sign here to look under.'],
  ] as const)('%s, %s', (l, k, how, text, want) => expect(T(how(P(l), null, k, text))).toBe(want));
  it.each([
    ['int (3x+5)/((x-1)(x+3)) dx', ['in parts: ∫ (2/(x − 1) + 1/(x + 3)) dx', 'one over each term: ∫ (3x/((x − 1)(x + 3)) + 5/((x − 1)(x + 3))) dx']],
    ['int (x^2 + 1)/(x - 1) dx', ['divided out: ∫ (x + 1 + 2/(x − 1)) dx', 'one over each term: ∫ (x^2/(x − 1) + 1/(x − 1)) dx']],
    ['int sin(x)^2 dx', ['powers brought down: ∫ (1/2 − (1/2) cos(2x)) dx']], ['int sin(x) cos(x) dx', ['double angle: ∫ (1/2) sin(2x) dx']],
    ['int 1/(x^2 + 4x + 13) dx', ['square completed: ∫ 1/((x + 2)^2 + 9) dx']], ['int (x + 1)^2 dx', ['multiplied out: ∫ (x^2 + 2x + 1) dx']], ['int e^x dx', []],
  ])('what a book would try on %s', (l, want) => expect(insideShapes(P(l), null, 'int').map(s => `${s.name}: ${T(s.move)}`)).toEqual(want));
});
