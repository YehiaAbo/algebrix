// Definite integrals worked out whole: by symmetry, along the other axis, by name, and the choices
// `e` makes on the way there.
import { describe, expect, it } from 'vitest';
import { Eq, Int, evaluate, walk } from '../src/engine/ast';
import { parseEquation } from '../src/engine/parse';
import { finishCalc } from '../src/engine/calcmoves';
import { byParts, quick } from '../src/engine/integrate';
import { knownIntegral } from '../src/engine/knownint';
import { averaged } from '../src/engine/symmetry';
import { otherAxis, sameArea } from '../src/engine/substitutions';
import { isErr, CheckedResult } from '../src/engine/moves';
import { toText } from '../src/engine/print';

const read = (s: string) => parseEquation(s, true);
const shown = (r: CheckedResult | null) => (!r ? 'nothing' : isErr(r) ? r.error : toText(r.eq.lhs));
const first = (e: Eq) => { let T: Int | null = null; walk(e, n => { if (!T && n.k === 'int') T = n; }); return T! as Int; };

describe('read along the other axis', () => {
  it.each([
    ['int_1^e ln(x) dx', 'e − ∫_{0}^{1} e^y dy'],
    ['int_0^1 asin(x) dx', 'π/2 − ∫_{0}^{π/2} sin(y) dy'],
    ['int_0^4 sqrt(x) dx', '8 − ∫_{0}^{2} y^2 dy'],
    ['int_0^1 (1 - x^7)^(1/3) dx', '∫_{0}^{1} (1 − y^3)^(1/7) dy'],
  ])('%s', (s, out) => { const e = read(s); expect(shown(otherAxis(e, first(e)))).toBe(out); });
  it('only when the height gives back one x', () => { const e = read('int_(-1)^1 x^2 dx'); expect(shown(otherAxis(e, first(e)))).toContain('one function'); });
  it('two integrals that are one area cancel', () => { const e = read('int_0^1 (1 - x^7)^(1/3) dx - int_0^1 (1 - x^3)^(1/7) dx'); expect(shown(sameArea(e, first(e)))).toBe('0'); });
});

describe('the average with the reflection', () => {
  it.each([
    ['int_(-1)^1 1/((1 + e^x)(1 + x^2)) dx', '(1/2) ∫_{−1}^{1} 1/(1 + x^2) dx'],
    ['int_(-1)^1 cos(x)/(1 + 2^x) dx', '(1/2) ∫_{−1}^{1} cos(x) dx'],
  ])('what is the same from both ends waits outside: %s', (s, out) => {
    const r = averaged(read(s), null);
    expect(shown(r)).toBe(out);
    expect(r.simpler).toBe(true);
  });
});

describe('known by name', () => {
  it.each([
    ['int_0^π ln(5 - 4cos(x)) dx', '2π ln(2)'],
    ['int_0^(2π) ln(2 + cos(x)) dx', '2π ln((2 + sqrt(3))/2)'],
    ['int_0^∞ e^(-x^2) cos(2x) dx', 'sqrt(π)e^(−1)/2'],
    ['int_0^∞ e^(-a x^2) cos(b x) dx', 'sqrt(π/a)e^(−b^2/(4a))/2'],
  ])('%s', (s, out) => expect(shown(knownIntegral(read(s), null))).toBe(out));
});

describe('by parts', () => {
  it('takes the slope of e^g along with it', () => expect(shown(byParts(read('int x^3 e^(-x^2) dx'), null))).toContain('−x^2e^(−x^2)/2'));
  it('an end where uv settles is no obstacle', () => expect(isErr(byParts(read('int_0^(π/2) x cot(x) dx'), null))).toBe(false));
  it('cot is written down', () => expect(toText(quick(first(read('int cos(2x)/sin(2x) dx')).arg, 'x')!.F)).toBe('ln|sin(2x)|/2'));
});

describe('all the way with e', () => {
  const answer = (s: string) => {
    const r = finishCalc(read(s));
    expect(r.stuck, r.steps.map(x => x.label).join(' · ')).toBeUndefined();
    return { eq: r.steps[r.steps.length - 1].eq, labels: r.steps.map(x => x.label) };
  };
  it.each([
    ['int_0^1 sqrt(-ln(x)) dx', Math.sqrt(Math.PI) / 2],
    ['int_0^(π/2) x cot(x) dx', (Math.PI * Math.LN2) / 2],
    ['int_0^∞ x^4 e^(-x^2) dx', (3 * Math.sqrt(Math.PI)) / 8],
    ['int_0^π sin(x)^2/(5 - 4cos(x)) dx', Math.PI / 8],
    ['int_1^e ln(x) dx + int_0^1 e^x dx', Math.E],
  ])('%s', (s, value) => expect(evaluate(answer(s).eq.lhs, {})).toBeCloseTo(value, 9));
  it('a substitution inside a substitution gets a letter of its own, and all are put back', () => {
    const { eq } = answer('int 1/((x^2 + 1)^2) dx');
    expect(toText(eq)).not.toMatch(/[uw]/);
  });
  it('the rules first: a short way by them is kept', () => expect(answer('int x e^x dx').labels[0]).toContain('by parts'));
  it('ends that a substitution turned round are put in order', () => expect(answer('int_0^1 sqrt(-ln(x)) dx').labels.some(l => l.startsWith('ends in order'))).toBe(true));
});
