import { describe, expect, it } from 'vitest';
import { fillLine } from '../src/engine/holeline';
import { judge, nextLine } from '../src/engine/judge';
import { isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const line = (e: string, form: string) => { const r = fillLine(parseEquation(e), form); return 'error' in r ? r.error : toText(r.step.eq); };

describe('a whole line written in a form', () => {
  it.each([
    ['x^2 + 6x + 2 = 0', '(x + ?)^2 = ?', '(x + 3)^2 = 7'],
    ['2x^2 + 8x + 3 = 0', '(x + a)^2 = b', '(x + 2)^2 = 5/2'],
    ['3x + 2y = 7', 'y = ?x + ?', 'y = −(3/2)x + 7/2'],
    ['4x^2 + 9y^2 = 36', 'x^2/? + y^2/? = 1', 'x^2/9 + y^2/4 = 1'],
    ['x^2 + y^2 - 4x + 6y = 12', '(x - ?)^2 + (y + ?)^2 = ?', '(x − 2)^2 + (y + 3)^2 = 25'],
    ['y = 2x - 1', 'y - 3 = ?(x - 2)', 'y − 3 = 2(x − 2)'],
    ['e^(2x) - 5e^x + 6 = 0', '(e^x - ?)(e^x - ?) = 0', '(e^x − 2)(e^x − 3) = 0'],
    ['6x^2 + 5x + 1 = 0', '(?x + ?)(?x + ?) = 0', '(2x + 1)(3x + 1) = 0'],
    ['r = 2/(1 + 3cos(t))', '1/r = ? + ?cos(t)', '1/r = 1/2 + (3/2) cos(t)'],
    ['a x^2 + b x + c = 0', '(x + ?)^2 = ?', '(x + b/(2a))^2 = −c/a + b^2/(4a^2)'],
    ['x^2 - 4x < 5', '(x - ?)^2 < ?', '(x − 2)^2 < 9'],
    ['f(x) = x^2 + 4x', 'f(x) = (x + ?)^2 - ?', 'f(x) = (x + 2)^2 − 4'],
    ['<x, y> = <5, 1>', '<x, y> = ?<1, 1> + ?<1, -1>', '⟨x, y⟩ = 3⟨1, 1⟩ + 2⟨1, −1⟩'],
  ])('numbers: %s as %s', (e, f, is) => expect(line(e, f)).toBe(is));

  it.each([
    ['P V = n R T', 'V/T = ?', 'V/T = nR/P'],
    ['3x + 2y = 7', 'y = ?', 'y = (7 − 3x)/2'],
    ['1/a + 1/b = 1/c', '1/c = ?', '1/c = 1/a + 1/b'],
    ['1/a + 1/b = 1/c', 'c = ?', 'c = ab/(a + b)'],
    ['y = e^(2x)', 'ln(y) = ?', 'ln(y) = 2x'],
    ['x^2 - 5x + 6 = 0', 'x^2 - 5x = ?', 'x^2 − 5x = −6'],
    ['cos(x)^2 - cos(x) = 0', 'cos(x)(?) = 0', 'cos(x)(cos(x) − 1) = 0'],
    ['dy/dx = x y', 'dy/? = x dx', 'dy/y = x dx'],
    ['x = 3', 'x^2 = ?', 'x^2 = 9'],
  ])('and in letters: %s as %s', (e, f, is) => expect(line(e, f)).toBe(is));

  it('one side of it when no = is written', () => {
    expect(line('y = x^2 - 4x + 3', '(x - ?)^2 + ?')).toBe('y = (x − 2)^2 − 1');
    expect(line('x^2 + 6x = 7', '(x + ?)^2 - ?')).toBe('(x + 3)^2 − 9 = 7');
  });

  it('says why when nothing stands there', () => {
    expect(line('x^2 - 5x + 6 = 0', 'x = ?')).toBe('x can be 2 or 3. Press e to split it.');
    expect(line('y^2 = 4x', 'y = ?')).toMatch(/not one thing/);
    expect(line('y = x^2', 'y = ?x + ?')).toMatch(/^(Nothing in place|That loses)/);
    expect(line('3x + 2y = 7', 'y = x')).toMatch(/no \?/);
  });
});

describe('a line judged beside a pole', () => {
  // the pole itself was taken for a solution (∞ − ∞, or two huge numbers that cancel)
  it.each([
    ['y = (2x + 1)/(x - 1)', 'y = 2 + 3/(x - 1)'],
    ['1/a + 1/b = 1/c', 'c = a b/(a + b)'],
    ['a x^2 + b x + c = 0', '(x + b/(2a))^2 = b^2/(4a^2) - c/a'],
  ])('%s is %s', (a, b) => { const r = nextLine(parseEquation(a), b); expect(isErr(r) ? r.error : !!r.implies).toBe(false); });
  it('and one that picks up answers still says so', () => expect(judge('x=3', 'x^2=9').k).toBe('gains'));
});
