// Exact values of sines at fractions of a turn, alone, added and multiplied.
import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/engine/ast';
import { exactTrig, exactTrigSteps } from '../src/engine/exacttrig';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';

describe('exact values', () => {
  it.each([
    ['sin(π/18) sin(5π/18) sin(7π/18)', '1/8'],
    ['cos(π/7) - cos(2π/7) + cos(3π/7)', '1/2'],
    ['cos(2π/5) + cos(4π/5)', '−1/2'],
    ['cos(π/5)', '1/4 + sqrt(5)/4'],
    ['sin(π/10)', '−1/4 + sqrt(5)/4'],
    ['tan(π/9) tan(2π/9) tan(4π/9)', 'sqrt(3)'],
    ['tan(π/12)', '2 − sqrt(3)'],
    ['sin(π/7)^2 + sin(2π/7)^2 + sin(3π/7)^2', '7/4'],
  ])('%s = %s', (s, want) => {
    const v = exactTrig(parseExpr(s))!;
    expect(evaluate(v.node, {})).toBeCloseTo(evaluate(parseExpr(s), {}), 12);
    expect(toText(v.node)).toBe(want);
  });
  it.each(['cos(π/7)', 'sin(1)', 'x sin(π/6)', '3/4'])('none for %s', s => expect(exactTrig(parseExpr(s))).toBeNull());
  it('opens a product first, then says the value', () => {
    const steps = exactTrigSteps(parseEquation('sin(10°) sin(50°) sin(70°)', true))!;
    expect(steps.map(s => toText(s.eq.lhs)).at(-1)).toBe('1/8');
    expect(steps[0].label).toMatch(/products of waves/);
  });
});
describe('degrees', () => {
  it.each([['sin(30°)', 0.5], ['cos(22.5°)^2', (2 + Math.SQRT2) / 4], ['tan(45^\\circ)', 1], ['sin(60^{\\circ})', Math.sqrt(3) / 2]])('%s', (s, want) => expect(evaluate(parseExpr(s), {})).toBeCloseTo(want, 12));
});
