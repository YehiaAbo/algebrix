// Equations no move frees: ranges, how often the sides can meet, and where.
import { describe, expect, it } from 'vitest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { solveAll } from '../src/engine/solve';
import { isolate } from '../src/engine/isolate';
import { spanOf, touching } from '../src/engine/ranges';
import { crossing, meeting, wayOf, zeros } from '../src/engine/crossings';

const roots = (e: string) => { const r = solveAll(parseEquation(e, true), 'x'); return 'error' in r ? r.error : r.every?.text ?? r.values.map(v => +v.toFixed(6)); };
const labels = (e: string) => { const r = isolate(parseEquation(e, true), 'x'); return Array.isArray(r) ? r.map(s => s.label) : r.error; };

describe('which way a side goes', () => {
  it.each([
    ['x + ln(x)', 1], ['e^(-x)', -1], ['3 - x^3', -1], ['(3/5)^x + (4/5)^x', -1], ['x^2', null], ['x - e^x', null], ['arctan(x) + x', 1], ['1/(2^x + 1)', -1],
  ])('%s', (n, way) => expect(wayOf(parseExpr(n), { name: 'x', above: -Infinity })).toBe(way));
  it('x² goes up where x is above 0', () => expect(wayOf(parseExpr('x^2 e^x'), { name: 'x', above: 0 })).toBe(1));
});

describe('counting crossings', () => {
  it.each([
    ['3^x + 4^x = 5^x', [2]], ['3^x + 4^x + 5^x = 6^x', [3]], ['x + ln(x) = 1', [1]], ['2^x = x + 1', [0, 1]], ['2^x + 5^x = 3^x + 4^x', [0, 1]],
    ['x 2^x = 8', [2]], ['x^2 ln(x) = e^2', [2.718282]], ['e^x = 1 - x', [0]], ['sin(x) = x', [0]], ['x + arctan(x) = 1 + π/4', [1]],
  ])('%s', (e, xs) => expect(roots(e)).toEqual(xs));
  it('÷ the largest power first, so that what is left goes one way', () => expect(labels('3^x + 4^x = 5^x')).toEqual(['÷ 5^x', 'the left only goes down, so it is 1 once: at x = 2']));
  it('a root with no neat form is said, not guessed', () => {
    const said = (e: string) => { const r = isolate(parseEquation(e, true), 'x'); return Array.isArray(r) ? r.at(-1)?.answer : r.error; };
    expect(said('cos(x) = x')).toBe('x ≈ 0.739085');
    expect(said('2^x = x^2')).toBe('x ≈ −0.766665 or x = 2 or x = 4');
    expect(said('x^2 = cos(x)')).toBe('x ≈ −0.824132 or x ≈ 0.824132');
    expect(roots('sqrt(x) + x^3 = 10')).toEqual([2.046374]);
  });
  it('and when nothing counts them, where the sides meet', () => expect(meeting(parseEquation('x sin(x) = 1'), 'x')).toMatch(/again and again: at x ≈ −2.7726, x ≈ −1.11416, x ≈ 1.11416 and x ≈ 2.7726/));
  it('letters it knows nothing about are left alone', () => expect(crossing(parseEquation('a^x = x + b'), 'x')).toBeNull());
  it('a flat stretch of rounding is one place', () => expect(zeros(x => (Math.abs(x) < 1e-5 ? 0 : x))).toEqual([0]));
});

describe('the least and the most a side can be', () => {
  it.each([
    ['x^2 + x + 1', 0.75, Infinity], ['2^x + 2^(-x)', 2, Infinity], ['-(e^x) - e^(-x)', -Infinity, -2], ['3 - 2cos(x)^2', 1, 3], ['x^4 + 3x^2 + 1', 1, Infinity],
    ['1/(x^2 + 1)', 0, 1], ['sin(x)/(2 + cos(x))', -1, 1], ['2^(-x^2)', 0, 1], ['x + 3', -Infinity, Infinity], ['7y + 3x', -Infinity, Infinity],
  ])('%s', (n, lo, hi) => { const s = spanOf(parseExpr(n), 'x'); expect([s.lo, s.hi]).toEqual([lo, hi]); });
  it('an edge that is never reached is open', () => { const s = spanOf(parseExpr('1/(x^2 + 1)'), 'x'); expect([s.loOpen, s.hiOpen]).toEqual([true, false]); });
});

describe('sides that only touch', () => {
  it.each([
    ['x^2 + 1 = cos(x)', [0]], ['2cos(x/3) = 2^x + 2^(-x)', [0]], ['x^2 + 4x cos(x) + 4 = 0', []], ['(x - 2π)^2 + 1 = cos(x)', [6.283185]], ['x^4 + x^2 + 1 = cos(x)', [0]],
  ])('%s', (e, xs) => expect(roots(e)).toEqual(xs));
  it('says why they never meet', () => {
    expect(touching(parseEquation('sin(x) = x^2 + 2'), 'x')).toEqual({ error: 'The left side is at most 1 and the right at least 2, so they never meet: no real x works.' });
    expect(roots('x^6 + x + 1 = 0')).toMatch(/never equal: no real x works/);
    expect(roots('sin(x) + cos(2x) = 2')).toMatch(/at least 7\/8, so it can't be 0: no real x works/);
  });
  it('waves that come round together far out', () => expect(roots('sin(x) + sin(x/5) = 2')).toBe('every solution: x = 5π/2 + 10kπ, for any whole number k'));
  it('a case with no answer adds none', () => expect(roots('sin(x)^4 + cos(x)^7 = 1')).toBe('every solution: x = π/2 + kπ or x = 2kπ, for any whole number k'));
});

describe('what every term shares', () => {
  it('ln²x over odd numbers', () => expect(roots('log_3(x) log_4(x) log_5(x) = log_3(x) log_4(x) + log_4(x) log_5(x) + log_5(x) log_3(x)')).toEqual([1, 60]));
  it('never divided away', () => expect(roots('sqrt(x) ln(x) = x ln(x)/2')).toEqual([1, 4]));
});
