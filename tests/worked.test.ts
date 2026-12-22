// How a worked answer reads: the lines e plays, as a careful person would write them.
import { describe, expect, it } from 'vitest';
import { finishCalc } from '../src/engine/calcmoves';
import { isolate } from '../src/engine/isolate';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const lines = (src: string) => finishCalc(parseEquation(src, true)).steps.map(s => toText(s.eq.lhs));

describe('no leftovers in the lines', () => {
  it('an end that comes to nothing goes when the line is tidied', () => {
    expect(lines('int_0^inf x/(1+x^4) dx').slice(-2)).toEqual(['lim_{u→∞} tan⁻¹(u)/2', 'π/4']);
    // 0^2/2 − 0 is written once, where the bounds go in, and never carried on
    for (const src of ['int_0^(pi/2) x^2 sin(x) dx', 'int_0^1 ln x dx', 'int_0^2 |x - 1| dx']) {
      const after = finishCalc(parseEquation(src, true)).steps.filter(s => s.label === 'tidy').map(s => toText(s.eq.lhs));
      expect(after.length).toBeGreaterThan(0);
      for (const t of after) expect(t).not.toMatch(/(^|\()0 [+−]|[+−] 0($|\))/);
    }
  });
  it('a minus that comes out of an integral meets the one in front', () => {
    expect(lines('int_0^(pi/2) x^2 sin(x) dx')).toContain('2 ∫_{0}^{π/2} x cos(x) dx');
    expect(lines('int_0^(pi/2) x^2 sin(x) dx').join('\n')).not.toMatch(/−−/);
  });
  it('a limit written as a fraction for L’Hôpital keeps that shape', () => {
    expect(lines('lim_(x->0^+) x ln x')).toContain('lim_{x→0⁺} ln(x)/(1/x)');
  });
  it('|sin x| = sin x is said without brackets', () => {
    expect(finishCalc(parseEquation('int_0^pi |sin x| dx', true)).steps[0].label).toBe('|sin(x)| = sin(x) from 0 to π');
  });
  it('no step says the line above it again', () => {
    const r = isolate(parseEquation('2^x = 3^x', true), 'x'), steps = Array.isArray(r) ? r : [];
    const said = steps.map(s => toText(s.eq));
    expect(said.length).toBeGreaterThan(1);
    expect(new Set(said).size).toBe(said.length);
  });
});
