import { describe, expect, it } from 'vitest';
import { exactNumber, fillHoles } from '../src/engine/holes';
import { parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const fill = (target: string, form: string) => { const r = fillHoles(parseExpr(target), form); return 'error' in r ? r.error : r.values.map(v => toText(v)).join(', '); };

describe('a form with ? where you don\'t know yet', () => {
  it.each([
    ['x^2 + 6x', '(x + ?)^2 - ?', '3, 9'],
    ['x^2 - 5x + 6', '(x - ?)(x - ?)', /^(2, 3|3, 2)$/],
    ['1/(x^2 - 1)', '?/(x - 1) + ?/(x + 1)', '1/2, −1/2'],
    ['sin(x) + cos(x)', '? sin(x + ?)', 'sqrt(2), π/4'],
    ['x^4 + 4', '(x^2 + ?x + ?)(x^2 - ?x + ?)', '2, 2, 2, 2'],
    ['sin(3x)', '? sin(x) - ? sin(x)^3', '3, 4'],
    ['x/(x + 1)', '1 - ?/(x + 1)', '1'],
    ['2x + 6', '?(x + 3)', '2'],
    ['8', '2^?', '3'],
    ['sqrt(12)', '? sqrt(3)', '2'],
    ['e^(2x)', '(e^x)^?', '2'],
    ['4x^2 + 4x + 1', '(?x + ?)^2', '2, 1'],
    ['x^2 - 2x - 1', '(x - ?)(x - ?)', '1 − sqrt(2), 1 + sqrt(2)'],
    ['3sin(x) + 4cos(x)', '?sin(x + ?)', '5, tan⁻¹(4/3)'],
    ['2^x', 'e^(?x)', 'ln(2)'],
    ['x^3 - 6x^2 + 11x - 6', '(x - ?)(x - ?)(x - ?)', '1, 2, 3'],
    ['sum_{k=1}^n k^2', 'n(n + 1)(2n + 1)/?', '6'],
  ])('%s as %s', (t, f, v) => { typeof v === 'string' ? expect(fill(t, f)).toBe(v) : expect(fill(t, f)).toMatch(v); });

  it.each([
    ['x^3 - 1', '(x - 1)(?)', 'x^2 + x + 1'],
    ['x^2', 'x * ?', 'x'],
    ['1/(x^2 - 1)', '?/(x - 1)', '1/(x + 1)'],
    ['(x^2 - 1)/(x^2 + x)', '?/x', 'x − 1'],
    ['x^2 + b x', 'x(?)', 'x + b'],
    ['a/b + c', '(?)/b', 'a + bc'],
    ['x^2 + b x', '(x + ?)^2 - ?', 'b/2, b^2/4'],
    ['a x^2 + b x + c', 'a(x + ?)^2 + ?', 'b/(2a), c − b^2/(4a)'],
  ])('and in letters: %s as %s', (t, f, v) => expect(fill(t, f)).toBe(v));

  // several would do: the one in whole numbers, taken out as far as it goes
  it.each([
    ['6x^2 + 5x + 1', '(?x + ?)(?x + ?)', '2, 1, 3, 1'],
    ['12x + 24', '?(?x + ?)', '12, 1, 2'],
    ['8x^3 + 27', '(?x + ?)(?x^2 - ?x + ?)', '2, 3, 4, 6, 9'],
    ['1/(1 + sqrt(2))', '? + ?sqrt(2)', '−1, 1'],
  ])('in whole numbers: %s as %s', (t, f, v) => expect(fill(t, f)).toBe(v));

  // a letter that is new here is an unknown, the same wherever it stands
  it.each([
    ['(3x + 5)/((x - 1)(x + 3))', 'A/(x - 1) + B/(x + 3)', '2, 1'],
    ['x^2 + 6x', '(x + a)^2 - a^2', '3'],
    ['int x e^x dx', '(a x + b)e^x + C', '1, −1'],
  ])('letters as unknowns: %s as %s', (t, f, v) => expect(fill(t, f)).toBe(v));

  // vectors and matrices, entry by entry
  it.each([
    ['<5, 1>', '?<1, 1> + ?<1, -1>', '3, 2'],
    ['<3, 4>', '5<?, ?>', '3/5, 4/5'],
    ['<2cos(t), 2sin(t)>', '2<?, ?>', 'cos(t), sin(t)'],
    ['[[2, 1], [4, 3]]', '[[1, 0], [?, 1]] [[?, ?], [0, ?]]', '2, 2, 1, 1'],
  ])('%s as %s', (t, f, v) => expect(fill(t, f)).toBe(v));

  // put in the way a hand writes it
  it.each([
    ['2x^2 + 8x + 3', '?(x + ?)^2 + ?', '2(x + 2)^2 − 5'],
    ['x^4 + x^2 + 1', '(x^2 + ?)^2 - ?', '(x^2 + 1/2)^2 + 3/4'],
    ['1/(x(x^2 + 1))', '?/x + (?x + ?)/(x^2 + 1)', '1/x − x/(x^2 + 1)'],
    ['cos(3x)', '?cos(x)^3 + ?cos(x)', '4 cos(x)^3 − 3 cos(x)'],
    ['ln(x^2 - 1)', 'ln(x - 1) + ln(?)', 'ln(x − 1) + ln(x + 1)'],
  ])('written as by hand: %s as %s', (t, f, v) => { const r = fillHoles(parseExpr(t), f); expect('error' in r ? r.error : toText(r.form)).toBe(v); });

  it('says when nothing does it, and when too much does', () => {
    expect(fill('x^2 + 1', '(x + ?)^2')).toMatch(/^Nothing in place of/);
    expect(fill('x^2 + 6x', 'x^2 + ?')).toBe('6x');
    expect(fill('tan(x)', '?/?')).toMatch(/^More than one way/);
    expect(fill('x', '?')).toMatch(/^Write some of the form/);
    // true, and little said by it: shown only when asked for
    expect(fillHoles(parseExpr('x^2 + 6x'), 'x + ?')).toMatchObject({ dull: true });
    expect(fill('x', '? + ? + x')).toMatch(/^More than one way/);
  });
  it.each([[3, '3'], [-0.5, '−1/2'], [Math.SQRT2 / 2, 'sqrt(2)/2'], [-5 * Math.sqrt(3), '−5 sqrt(3)'], [Math.PI / 4, 'π/4'], [1.2345678, null]])('reads %s', (x, s) => { const n = exactNumber(x); expect(n && toText(n)).toBe(s); });
});
