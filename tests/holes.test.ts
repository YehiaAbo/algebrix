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

  it('says when nothing does it, and when too much does', () => {
    expect(fill('x^2 + 1', '(x + ?)^2')).toMatch(/^Nothing in place of/);
    expect(fill('x^2 + 6x', '(x + ?)')).toMatch(/^Nothing in place of/);
    expect(fill('x^2 + 6x', 'x^2 + ?')).toBe('6x');
    expect(fill('x', '? + ? + x')).toMatch(/^More than one way/);
  });
  it.each([[3, '3'], [-0.5, '−1/2'], [Math.SQRT2 / 2, 'sqrt(2)/2'], [-5 * Math.sqrt(3), '−5 sqrt(3)'], [Math.PI / 4, 'π/4'], [1.2345678, null]])('reads %s', (x, s) => { const n = exactNumber(x); expect(n && toText(n)).toBe(s); });
});
