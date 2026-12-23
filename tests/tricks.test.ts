// The tricks C has ready for an ∫: each on integrals from books, with exactly what it makes of them.
import { describe, expect, it } from 'vitest';
import type { Int } from '../src/engine/ast';
import { isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { insideShapes } from '../src/engine/inside';
import { target } from '../src/engine/symmetry';
import { uSub } from '../src/engine/integrate';
import { waysFor } from '../src/engine/ways';
import { byParameter, lettersFor, otherHalf, partsFor, partsToTheEnd } from '../src/engine/tricks';

const P = (s: string) => parseEquation(s, true), of = (s: string) => { const e = P(s); return [e, target(e, null) as Int] as const; };
const T = (r: ReturnType<typeof otherHalf>) => (isErr(r) ? '' : toText(r.eq.lhs));

describe('top and bottom times the other half', () => {
  it.each([
    ['int 1/(1+sin(x)) dx', '∫ (1 − sin(x))/(cos(x)^2) dx'], ['int 1/(1-cos(x)) dx', '∫ (1 + cos(x))/(sin(x)^2) dx'], ['int 1/(cos(x)-1) dx', '∫ (−cos(x) − 1)/(sin(x)^2) dx'],
    ['int cos(x)/(1-cos(x)) dx', '∫ (cos(x)(1 + cos(x)))/(sin(x)^2) dx'],
    ['int 1/(sqrt(x+1)-sqrt(x)) dx', '∫ (sqrt(x + 1) + sqrt(x)) dx'], ['int x/(sqrt(x+1)-1) dx', '∫ (sqrt(x + 1) + 1) dx'],
    ['int 1/(1+e^x) dx', '∫ e^(−x)/(e^(−x) + 1) dx'], ['int 1/(e^x+e^(-x)) dx', '∫ e^x/(e^(2x) + 1) dx'],
    // one term, or two that come to nothing plainer
    ['int 1/(x+1) dx', ''], ['int 1/x^2 dx', ''], ['int 1/(2+sin(x)) dx', ''], ['int x cos(x) dx', ''],
  ])('%s', (l, want) => expect(T(otherHalf(P(l), null))).toBe(want));
  it.each([['lim x->0 (1-cos(x))/x^2', 'lim_{x→0} sin(x)^2/(x^2(1 + cos(x)))'], ['lim x->0 sin(x)/(1-cos(x))', 'lim_{x→0} (1 + cos(x))/sin(x)'], ['lim x->0 sin(x)/x', '']])('%s', (l, want) => expect(T(otherHalf(P(l), null, 'lim'))).toBe(want));
});

describe('by parts, all the way down', () => {
  const run = (l: string) => { const r = partsToTheEnd(P(l), null); return Array.isArray(r) ? [r.filter(s => s.rule === 'by parts').length, toText(r[r.length - 1].eq.lhs)] : []; };
  it.each([
    ['int x^3 e^x dx', [3, 'x^3e^x − 3x^2e^x + 6xe^x − 6e^x + C']], ['int ln(x)^2 dx', [2, 'x ln(x)^2 − 2x ln(x) + 2x + C']], ['int x^2 sin(3x) dx', [2, '−x^2 cos(3x)/3 + 2x sin(3x)/9 + 2 cos(3x)/27 + C']],
    ['int x^4 cos(x) dx', [4, 'x^4 sin(x) + 4x^3 cos(x) − 12x^2 sin(x) − 24x cos(x) + 24 sin(x) + C']],
    // it comes back, and is solved for
    ['int e^x sin(x) dx', [2, '(e^x sin(x) − e^x cos(x))/2 + C']], ['int sin(ln(x)) dx', [2, '(x sin(ln(x)) − x cos(ln(x)))/2 + C']],
    // once is enough, or it never ends
    ['int x e^x dx', []], ['int e^(x^2) dx', []], ['int sin(3x) cos(5x) dx', []], ['int x^2/sqrt(4-x^2) dx', []],
  ])('%s', (l, want) => expect(run(l)).toEqual(want));
  it('gives up at once on one that never ends', () => { const t = performance.now(); for (const l of ['int sin(3x) cos(5x) dx', 'int x^2/sqrt(4-x^2) dx', 'int e^(x^2) dx']) run(l); expect(performance.now() - t).toBeLessThan(400); });
});

describe('a letter for a number (Feynman)', () => {
  it.each([
    ['int_0^1 (x^2-1)/ln(x) dx', '∫_{0}^{2} ∫_{0}^{1} x^t dx dt'], ['int_0^1 (x^3-x)/ln(x) dx', '∫_{1}^{3} ∫_{0}^{1} x^t dx dt'], ['int_0^1 ln(x+1)/(x^2+1) dx', '∫_{0}^{1} ∫_{0}^{1} x/((tx + 1)(x^2 + 1)) dx dt'],
    ['int_0^∞ (e^(-x)-e^(-3x))/x dx', '∫_{1}^{3} ∫_{0}^{∞} e^(−tx) dx dt'], ['int_0^∞ e^(-x) sin(x)/x dx', '∫_{0}^{1} ∫_{0}^{∞} e^(−x) cos(tx) dx dt'], ['int_0^∞ (1-e^(-x^2))/x^2 dx', '∫_{0}^{1} ∫_{0}^{∞} e^(−tx^2) dx dt'],
    ['int_0^π ln(1+cos(x)/2) dx', '∫_{0}^{1/2} ∫_{0}^{π} cos(x)/(1 + t cos(x)) dx dt'], ['int_0^1 atan(x)/x dx', '∫_{0}^{1} ∫_{0}^{1} 1/(1 + (tx)^2) dx dt'],
    // t is taken: s
    ['int_0^1 (t^2-1)/ln(t) dt', '∫_{0}^{2} ∫_{0}^{1} t^s dt ds'],
    // nothing plainer comes of it; the slope of sin(tx)/x adds up to nothing along 0 to ∞; no ends
    ['int_0^1 x^2 dx', ''], ['int_0^1 x e^x dx', ''], ['int_0^∞ sin(x)/x dx', ''], ['int (x^2-1)/ln(x) dx', ''],
  ])('%s', (l, want) => expect(T(byParameter(P(l), null))).toBe(want));
});

describe('which u, which parts', () => {
  const u = (l: string) => lettersFor(...of(l), []).map(p => `${p.text}: ${toText(p.move.eq.lhs)}`), b = (l: string) => partsFor(...of(l)).map(p => p.label.replace('by parts: ', ''));
  it.each([
    ['int x/(x^2+1) dx', ['u = x^2 + 1: ∫ 1/(2u) du']], ['int ln(x)/x dx', ['u = ln(x): ∫ u du']], ['int sin(x)^3 cos(x) dx', ['u = sin(x): ∫ u^3 du']],
    ['int e^x/(1+e^(2x)) dx', ['u = e^x: ∫ 1/(1 + u^2) du']], ['int 1/(1+sqrt(x)) dx', ['u = 1 + sqrt(x): ∫ (2(u − 1))/u du', 'u = sqrt(x): ∫ 2u/(1 + u) du']],
    ['int x sqrt(x+1) dx', ['u = sqrt(x + 1): ∫ 2u^2(u^2 − 1) du', 'u = x + 1: ∫ (u − 1) sqrt(u) du']], ['int x cos(x) dx', []],
    // what is left of x goes in with it: x² is u − 4, sin² x is 1 − u², 1/cos² x is 1 + u²
    ['int x^3 sqrt(x^2 + 4) dx', ['u = x^2 + 4: ∫ ((u − 4) sqrt(u))/2 du', 'u = sqrt(x^2 + 4): ∫ u^2(u^2 − 4) du']],
    ['int x^3/(a x^2 + b) dx', ['u = ax^2 + b: ∫ (u − b)/(2a^2u) du']], ['int x^3 e^(-a x^2) dx', ['u = −ax^2: ∫ ue^u/(2a^2) du']],
    ['int x^3/sqrt(a^2 - x^2) dx', ['u = sqrt(a^2 − x^2): ∫ (u^2 − a^2) du', 'u = a^2 − x^2: ∫ (u − a^2)/(2 sqrt(u)) du']],
    ['int sin(x)^3 cos(x)^2 dx', ['u = cos(x): ∫ −u^2(1 − u^2) du']], ['int tan(x)^2/cos(x)^4 dx', ['u = tan(x): ∫ u^2(1 + u^2) du']],
  ])('u in %s', (l, want) => expect(u(l)).toEqual(want));
  it.each([
    ['int x cos(x) dx', ['u = x', 'u = cos(x)']], ['int x^2 ln(x) dx', ['u = ln(x)']], ['int atan(x) dx', ['u = tan⁻¹(x)']],
    ['int sec(x)^3 dx', ['u = 1/cos(x)']], ['int sin(x)^4 dx', ['u = sin(x)^3']], ['int (3x+5)/((x-1)(x+3)) dx', []],
  ])('by parts in %s', (l, want) => expect(b(l)).toEqual(want));
});

describe('a u that isn’t written there', () => {
  const next = (l: string) => { const r = uSub(P(l), null).move; return isErr(r) ? r.error : toText(r.eq); };
  it('sin⁵ x and cos³ x have the slope of the other one in them, 1/cos⁴ x that of tan x', () => {
    expect(next('int sin(x)^5 dx')).toBe('∫ −(1 − u^2)^2 du');
    expect(next('int cos(x)^3 dx')).toBe('∫ (1 − u^2) du');
    expect(next('int 1/cos(x)^4 dx')).toBe('∫ (1 + u^2) du');
  });
  it('but not an even power, and not √(tan x), which would go back to where tan θ came from', () => {
    for (const l of ['int sin(x)^2 dx', 'int cos(x)^4 dx', 'int_0^(π/2) sqrt(tan(x)) dx']) expect(next(l)).toMatch(/^No inside function/);
  });
});

// 110 integrals in the style of Stewart, chapter 7, were asked what C has for them; on these it had nothing a book would do
describe('the way a book takes is there', () => {
  const line = (r: { eq: { lhs: unknown } } | { error: string }) => ('error' in r ? r.error : toText((r as { eq: Parameters<typeof toText>[0] & { lhs: Parameters<typeof toText>[0] } }).eq.lhs));
  it('by parts with all of the top, or with the log beside a root', () => {
    expect(partsFor(...of('int x e^(2x)/(1+2x)^2 dx')).map(line)).toContain('−xe^(2x)/(2(1 + 2x)) + ∫ e^(2x)/2 dx');
    expect(partsFor(...of('int x ln(x)/sqrt(x^2-1) dx')).map(line)[0]).toMatch(/^ln\(x\) sqrt\(x\^2 − 1\) − ∫/);
  });
  it('tan beside 1/cos has u = cos x', () => {
    expect(lettersFor(...of('int tan(x)/cos(x)^3 dx'), []).map(l => `${l.text}: ${line(l.move)}`)).toEqual(['u = cos(x): ∫ −1/(u^4) du']);
    expect(lettersFor(...of('int tan(x)^3/cos(x) dx'), []).map(l => `${l.text}: ${line(l.move)}`)).toEqual(['u = cos(x): ∫ −(1 − u^2)/(u^4) du']);
  });
  it('√((1 + x)/(1 − x)) is (1 + x)/√(1 − x²)', () => expect(T(otherHalf(P('int sqrt((1+x)/(1-x)) dx'), null))).toBe('∫ (1 + x)/sqrt(1 − x^2) dx'));
  it('a power lowered beside something else, twice an angle opened, a triangle under a power', () => {
    const [e, I] = of('int x sin(x)^2 dx');
    expect(insideShapes(e, I.id, 'int').map(s => [s.key, line(s.move)])).toEqual([['w', '∫ x(1/2 − cos(2x)/2) dx']]);
    expect(waysFor(...of('int sin(2x)/cos(x) dx')).map(w => [w.key, line(w.move)])).toContainEqual(['w', '∫ 2 sin(x) dx']);
    expect(waysFor(...of('int 1/(x^2+a^2)^2 dx')).map(w => [w.key, w.name])).toEqual([['t', 'x = a tan(θ)']]);
  });
});
