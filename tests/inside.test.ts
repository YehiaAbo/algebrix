import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { insideShapes } from '../src/engine/inside';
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

describe('what is under a sign, as a rule wants it', () => {
  it.each([
    ['int (3x+5)/((x-1)(x+3)) dx', ['a partial fractions: ∫ (2/(x − 1) + 1/(x + 3)) dx']],
    ['int (x^2 + 1)/(x - 1) dx', ['a long division: ∫ (x + 1 + 2/(x − 1)) dx']],
    ['int sin(x)^2 dx', ['w lower the powers: ∫ (1/2 − (1/2) cos(2x)) dx']], ['int sin(x) cos(x) dx', ['w double angle: ∫ (1/2) sin(2x) dx']],
    ['int 1/(x^2 + 4x + 13) dx', ['q complete the square: ∫ 1/((x + 2)^2 + 9) dx']],
    // nothing to change, and algebra is not for here
    ['int e^x dx', []], ['int 1/x^2 dx', []], ['int (x + 1)^2 dx', []],
  ])('%s', (l, want) => expect(insideShapes(P(l), null, 'int').map(s => `${s.key} ${s.name}: ${T(s.move)}`)).toEqual(want));
});
