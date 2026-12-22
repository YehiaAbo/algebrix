// Waves on both sides as a product (src/engine/wavefactors.ts), the least that clears several bottoms,
// and what e says when its moves run out.
import { describe, expect, it } from 'vitest';
import { Checked } from '../src/engine/moves';
import { isolate } from '../src/engine/isolate';
import { parseEquation } from '../src/engine/parse';
import { solveAll } from '../src/engine/solve';
import { toText } from '../src/engine/print';
import { waveProduct } from '../src/engine/wavefactors';

const solve = (src: string) => { const r = isolate(parseEquation(src, true), 'x'); return Array.isArray(r) ? { steps: r, end: r.length ? toText(r[r.length - 1].eq) : '', stuck: (r as { stuck?: string }).stuck } : { steps: [] as Checked[], end: '', stuck: r.error }; };

describe('a sum of waves as a product', () => {
  it.each([
    ['sin(x) + sin(3x) + sin(5x) = cos(x) + cos(3x) + cos(5x)', '(2 cos(2x) + 1)(sin(3x) − cos(3x)) = 0'],
    ['sin(x) + sin(2x) + sin(3x) = cos(x) + cos(2x) + cos(3x)', '(2 cos(x) + 1)(sin(2x) − cos(2x)) = 0'],
    ['cos(2x) = sin(x) + cos(x)', '(sin(x) − cos(x) + 1)(sin(x) + cos(x)) = 0'],
    ['sin(7x) - sin(x) = 1 - 2sin(2x)^2', 'cos(4x)(2 sin(3x) − 1) = 0'],
    ['sin(x) + 2cos(x) = cos(2x) - sin(2x)', '(sin(x) + 1)(2 sin(x) + 2 cos(x) − 1) = 0'],
  ])('%s', (src, end) => expect(solve(src).end).toBe(end));
  it('a root at θ = π, where tan(θ/2) has no value, is a factor too', () => {
    // (1 + cos θ)(2 sin θ − 1)
    const W = waveProduct(t => (1 + Math.cos(t)) * (2 * Math.sin(t) - 1))!, at = (w: { cos: number[]; sin: number[] }, t: number) => w.cos.reduce((s, c, k) => s + c * Math.cos(k * t) + w.sin[k] * Math.sin(k * t), 0);
    expect(W.some(w => Math.abs(at(w, Math.PI)) < 1e-9)).toBe(true);
    const k = at(W[0], 1) * at(W[1], 1) / ((1 + Math.cos(1)) * (2 * Math.sin(1) - 1));
    for (const t of [0.3, 2.2, 4.4]) expect(at(W[0], t) * at(W[1], t)).toBeCloseTo(k * (1 + Math.cos(t)) * (2 * Math.sin(t) - 1), 8);
  });
  it('one wave alone, and one with no factors, are left as they are', () => {
    expect(waveProduct(Math.sin)).toBeNull();
    expect(waveProduct(t => Math.sin(3 * t) - Math.sin(2 * t) - Math.cos(2 * t) - 0.25)).toBeNull();
    expect(waveProduct(t => t)).toBeNull();
  });
  it('moves that run out say where the sides meet', () => expect(solve('sin(x) + cos(x) + sin(2x) = 1 + cos(2x)').stuck).toMatch(/Its sides meet/));
});

describe('several bottoms clear with the least that holds them all', () => {
  it.each([
    ['1/(x - 1) + 1/(x^2 - 1) = 1', '(x − 1)(x + 1)'], ['1/x^2 + 1/x = 6', 'x^2'], ['1/(2x) + 3/(4x) = 5', '4x'], ['1/(x - 1) + 1/(1 - x) + x = 2', 'x − 1'],
    ['1/cos(x) + 1/sin(x) = 1/(sin(x) cos(x))', 'cos(x) sin(x)'], ['1/x + 1/(x + 1) = 5/6', '6x(x + 1)'], ['1/(3 - 2x) = 1/5', '5(3 − 2x)'],
  ])('%s: × %s', (src, D) => expect(solve(src).steps.map(s => s.label)).toContain(`× ${D} to clear fractions`));
});

describe('waves in πx, and a repeated piece with roots in front', () => {
  const every = (src: string) => { const r = solveAll(parseEquation(src, true), 'x'); return 'error' in r ? r.error : r.every?.text; };
  it.each([
    ['sin(pi x) = cos(pi x)', 'x = 1/4 + k'], ['cos(pi x) = 1/2', 'x = ±1/3 + 2k'], ['2sin(2pi x/12) = 1', 'x = 1 + 12k or x = 5 + 12k'], ['sin(x) = 1/2', 'x = π/6 + 2kπ or x = 5π/6 + 2kπ'],
    ['sin(x/7) = 1/2', 'x = 7π/6 + 14kπ or x = 35π/6 + 14kπ'], ['2sin(2pi x/15) = 1', 'x = 5/4 + 15k or x = 25/4 + 15k'],
    ['sin(x) + sqrt(3) cos(x) = 2 sin(4x)', 'x = 2π/15 + 2kπ/5 or x = π/9 + 2kπ/3'],
  ])('%s', (src, text) => expect(every(src)).toBe(`every solution: ${text}, for any whole number k`));
  it('1 + tan x = √2 tan x gathers tan x like a letter', () => expect(solve('1/tan(x) + 1 = sqrt(2)').steps.map(s => s.label)).toContain('factor out tan(x)'));
  it('never back to where it began', () => { for (const src of ['1/sin(x) + 1/cos(x) = 2 sqrt(2)', '1/tan(x) + 1 = sqrt(2)']) expect(solve(src).end).not.toMatch(/^\|1\//); });
});
