// Integrals with constants that are letters: ∫ e^(ax) dx, 1/(x² + a²), √(a² − x²), 1/((x − a)(x − b)).
import { describe, expect, it } from 'vitest';
import { Eq } from '../src/engine/ast';
import { finishCalc } from '../src/engine/calcmoves';
import { byParts, intStep, uSub } from '../src/engine/integrate';
import { CheckedResult, isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { trigSub } from '../src/engine/trigint';

const E = (s: string) => parseEquation(s, true);
const say = (r: CheckedResult) => (isErr(r) ? r.error : toText(r.eq));
const end = (e: Eq) => { const r = finishCalc(e); return r.stuck ? `stuck: ${r.stuck}` : toText(r.steps[r.steps.length - 1].eq); };
const needs = (s: string) => [...new Set(finishCalc(E(s)).steps.flatMap(x => x.conditions ?? []))].join(', ');

describe('one rule, the constant a letter', () => {
  it.each([
    ['int e^(a x) dx', 'e^(ax)/a + C'],
    ['int e^(-k t) dt', '−e^(−kt)/k + C'],
    ['int cos(a x) dx', 'sin(ax)/a + C'],
    ['int sin(w t) dt', '−cos(wt)/w + C'],
    ['int (a x + b)^3 dx', '(ax + b)^4/(4a) + C'],
    ['int 1/(a x + b) dx', 'ln|ax + b|/a + C'],
    ['int 1/x^p dx', 'x^(1 − p)/(1 − p) + C'],
    ['int sin(a x)^2 dx', 'x/2 − sin(2ax)/(4a) + C'],
    ['int 1/(x^2 + a^2) dx', 'tan⁻¹(x/a)/a + C'],
    ['int 1/(b^2 x^2 + 1) dx', 'tan⁻¹(bx)/b + C'],
    ['int 5/(x^2 + b) dx', '5 tan⁻¹(x/sqrt(b))/sqrt(b) + C'],
    ['int 1/(a^2 - x^2) dx', 'ln|(a + x)/(a − x)|/(2a) + C'],
    ['int 1/(y(1 - y)) dy', 'ln|y/(1 − y)| + C'],
    ['int 1/(1/4 - x^2) dx', 'ln|(1 + 2x)/(1 − 2x)| + C'],
    ['int 1/(3x - x^2) dx', 'ln|x/(3 − x)|/3 + C'],
    ['int 1/(x^2 - a^2) dx', 'ln|(x − a)/(x + a)|/(2a) + C'],
    ['int 1/sqrt(a^2 - x^2) dx', 'sin⁻¹(x/|a|) + C'],
  ])('%s', (s, want) => expect(say(intStep(E(s), null))).toBe(want));

  it('says what the letter must not be', () => {
    expect(needs('int e^(a x) dx')).toBe('a ≠ 0');
    expect(needs('int 5/(x^2 + b) dx')).toBe('b > 0');
    expect(needs('int 1/((x - a)(x - b)) dx')).toBe('a − b ≠ 0');
  });
});

describe('the techniques, the constant a letter', () => {
  it('by parts, as one fraction and with no − ∫ −', () => {
    expect(say(byParts(E('int x e^(a x) dx'), null))).toBe('xe^(ax)/a − ∫ e^(ax)/a dx');
    expect(say(byParts(E('int x sin(n x) dx'), null))).toBe('−x cos(nx)/n + ∫ cos(nx)/n dx');
  });
  it('a substitution: the a of u = ax is held still, not tied to u', () => {
    const u = uSub(E('int e^(a x) dx'), null).move;
    expect(say(u)).toBe('∫ e^u/a du');
  });
  it('a trig substitution', () => expect(say(trigSub(E('int sqrt(a^2 - x^2) dx'), null).move)).toBe('∫ a^2 cos(θ)^2 dθ'));
  it.each([
    ['int x e^(a x) dx', 'xe^(ax)/a − e^(ax)/(a^2) + C'],
    ['int x e^(a x^2) dx', 'e^(ax^2)/(2a) + C'],
    ['int sqrt(a^2 - x^2) dx', 'a^2 sin⁻¹(x/a)/2 + x sqrt(a^2 − x^2)/2 + C'],
    ['int 1/(x (a + b x)) dx', 'ln|x|/a − ln|a + bx|/a + C'],
    ['int 1/((x - a)(x - b)) dx', 'ln|x − a|/(a − b) + ln|x − b|/(b − a) + C'],
    ['int 1/(y (K - y)) dy', 'ln|y|/K − ln|K − y|/K + C'],
    ['int_0^a sqrt(a^2 - x^2) dx', 'a^2π/4'],
  ])('%s', (s, want) => expect(end(E(s))).toBe(want));
});

describe('numbers come out as you would write them too', () => {
  it.each([
    ['int sqrt(9 - x^2) dx', '9 sin⁻¹(x/3)/2 + x sqrt(9 − x^2)/2 + C'],
    ['int x e^(3 x) dx', 'xe^(3x)/3 − e^(3x)/9 + C'],
    ['int 2 (x^2 + 1) dx', '2x^3/3 + 2x + C'],
  ])('%s', (s, want) => expect(end(E(s))).toBe(want));
});

describe('ends at ∞ say which sign the letter needs', () => {
  it.each([
    ['int_0^inf e^(-k t) dt', 'k ≠ 0, k > 0'],
    ['int_1^inf 1/x^p dx', '1 − p ≠ 0, p > 1'],
    ['int_0^inf 1/(x^2 + a^2) dx', 'a ≠ 0, a > 0'],
  ])('%s', (s, want) => { expect(end(E(s))).not.toMatch(/stuck/); expect(needs(s)).toBe(want); });
});
