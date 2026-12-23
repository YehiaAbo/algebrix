import { describe, expect, it } from 'vitest';
import { restOf, restOfLine } from '../src/engine/rest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const rest = (target: string, text: string) => { const r = restOf(parseExpr(target), text); return r ? toText(r.filled.form) : null; };
const line = (e: string, text: string) => { const r = restOfLine(parseEquation(e), text); return r ? toText(r.filled.step.eq) : null; };

describe('you write the part you know and the rest of it is worked out', () => {
  it.each([
    ['x^2 + 6x + 2', '(x + 3)^2', '(x + 3)^2 − 7'],
    ['x^2 + 6x + 2', '(x + ?)^2', '(x + 3)^2 − 7'],
    ['x^2 + 6x + 2', 'x(x + 6)', 'x(x + 6) + 2'],
    ['a x^2 + b x + c', 'a(x + ?)^2', 'a(x + b/(2a))^2 + c − b^2/(4a)'],
    ['x^4 + 4', '(x^2 + 2)^2', '(x^2 + 2)^2 − 4x^2'],
    ['x^2 + y^2', '(x + y)^2', '(x + y)^2 − 2xy'],
    ['(x + 1)/(x - 1)', '1', '1 + 2/(x − 1)'],
    ['17/5', '3', '3 + 2/5'],
    ['cos(x)^2', '1', '1 − sin(x)^2'],
    ['d/dx (x^2 sin(x))', '2x sin(x)', '2x sin(x) + x^2 cos(x)'],
    ['sum_{k=1}^n (k^2 + 3k)', 'sum_{k=1}^n k^2', 'Σ_{k=1}^{n} k^2 + 3 Σ_{k=1}^{n} k'],
    ['ln(x^2 y)', '2ln(x)', '2 ln(x) + ln(y)'],
    ['sin(x + y)', 'sin(x)cos(y)', 'sin(x) cos(y) + cos(x) sin(y)'],
  ])('what is added: %s from %s', (t, w, is) => expect(rest(t, w)).toBe(is));

  it.each([
    ['x^3 - 1', '(x - 1)', '(x − 1)(x^2 + x + 1)'],
    ['3x^2 + 6x', '3x', '3x(x + 2)'],
    ['x^2 - 5x + 6', '(x - 2)', '(x − 2)(x − 3)'],
    ['3/(x^2 - 1)', '1/(x - 1)', '(1/(x − 1))(3/(x + 1))'],
    ['e^(2x) + 3e^x', 'e^x', 'e^x(e^x + 3)'],
    ['sqrt(50)', '5', '5 sqrt(2)'],
    ['sin(2x)', '2sin(x)', '2 sin(x) cos(x)'],
    ['tan(x)', 'sin(x)', 'sin(x)(1/cos(x))'],
  ])('what it is times: %s from %s', (t, w, is) => expect(rest(t, w)).toBe(is));

  it.each([
    ['(x + 3)^2 -', '(x + 3)^2 − 7'],
    ['(x + 3)^2 +', '(x + 3)^2 − 7'],
  ])('after a sign of your own: %s', (w, is) => expect(rest('x^2 + 6x + 2', w)).toBe(is));

  // by parts is only this: write uv, and what is left is an integral
  it.each([
    ['int x e^x dx', 'x e^x', 'xe^x − ∫ e^x dx'],
    ['int x^2 e^x dx', 'x^2 e^x', 'x^2e^x − ∫ 2xe^x dx'],
    ['int ln(x) dx', 'x ln(x)', 'x ln(x) − ∫ 1 dx'],
    ['int x cos(x) dx', 'x sin(x)', 'x sin(x) − ∫ sin(x) dx'],
    ['int x cos(x) dx', 'x sin(x) + cos(x)', 'x sin(x) + cos(x) + C'],
    ['int (x^2 + 1/x) dx', 'x^3/3', 'x^3/3 + ∫ 1/x dx'],
  ])('part of an integral, and the integral of what is left: %s from %s', (t, w, is) => expect(rest(t, w)).toBe(is));

  it.each([
    ['x^2 + 6x + 2', 'x'],
    ['x^2 + 6x + 2', '1'],
    ['2x + 3', '2'],
    ['x^2 + 6x + 2', '(x + 3)^2 + 1'],
    ['int x e^x dx', 'e^x'],
    ['tan(x)', 'ln(x)'],
    ['int_0^1 x e^x dx', 'e -'],
    ['sqrt(x^2 + 1)', 'x'],
    // a new letter alone says nothing yet: it may be the d of d/dx
    ['25', 'd'],
    ['7', 'zzz'],
  ])('and nothing when it would only take back what you wrote: %s from %s', (t, w) => expect(rest(t, w)).toBeNull());

  it('says what goes on the end, as LaTeX', () => {
    const tail = (t: string, w: string) => restOf(parseExpr(t), w)?.tail;
    expect(tail('x^2 + 6x + 2', '(x + 3)^2')).toBe('-7');
    expect(tail('x^2 + 6x + 2', '(x + 3)^2 -')).toBe('7');
    expect(tail('x^2 + 6x + 2', 'x(x + 6)')).toBe('+2');
    expect(tail('x^3 - 1', '(x - 1)')).toMatch(/^\\left\(x\^\{?2\}? ?\+ ?x ?\+ ?1\\right\)$/);
  });
});

describe('and of a whole line', () => {
  it.each([
    ['x^2 + 6x + 2 = 0', '(x + 3)^2', '(x + 3)^2 = 7'],
    ['x^2 + 6x + 2 = 0', '(x + ?)^2', '(x + 3)^2 = 7'],
    ['x^2 + 6x + 2 = 0', '(x + 3)^2 =', '(x + 3)^2 = 7'],
    ['x^2 + y^2 - 2x = 3', '(x - ?)^2 + y^2', '(x − 1)^2 + y^2 = 4'],
    ['3x + 2y = 7', 'y', 'y = (7 − 3x)/2'],
    ['3x + 2y = 7', 'y =', 'y = (7 − 3x)/2'],
    ['3x + 2y = 7', '2y = 7', '2y = 7 − 3x'],
    ['A = pi r^2', 'r^2', 'r^2 = A/π'],
    ['P V = n R T', 'V/T', 'V/T = nR/P'],
    ['x^2 + 6x + 2 < 0', '(x + 3)^2', '(x + 3)^2 < 7'],
    ['-2x > 6', 'x', 'x < −3'],
  ])('%s from %s', (e, w, is) => expect(line(e, w)).toBe(is));
  it.each([
    ['x^2 + 6x + 2 = 0', 'x'],
    ['3x + 2y = 7', 'y = 7 - 3x'],
    ['x^2 + y^2 = 25', 'z'],
  ])('and nothing: %s from %s', (e, w) => expect(line(e, w)).toBeNull());
});
