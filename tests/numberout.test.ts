// s takes the number out of a whole power when that lets it meet something: (2x)² − x² is 3x². On its
// own (2x)² is a form you chose, and stays.
import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { simplifySpot } from '../src/engine/spot';

const s = (line: string) => { let e = parseEquation(line); for (let i = 0; i < 8; i++) { const r = simplifySpot(e); if (!r) break; e = r.move.eq; } return toText(e).replace(/^y = /, ''); };

describe('the number inside a power', () => {
  it.each([
    ['(2x)^2 - x^2', '3x^2'], ['(2x)^2/2 - x^2/2', '3x^2/2'], ['(2x)^3/6 - x^3/6', '7x^3/6'], ['(2x)^2 + (3x)^2', '13x^2'],
    ['(2x)^2/2', '2x^2'], ['(2x)^3/6 + 5', '4x^3/3 + 5'], ['3(2x)^2', '12x^2'], ['3(x/2)^2', '3x^2/4'], ['x(2x)^2', '4x^3'], ['(2pi)^2/2', '2π^2'], ['(3 sin(t))^2/3', '3 sin(t)^2'],
    ['(x/2)^2 + x^2', '5x^2/4'], ['x^2/2 - (x/2)^2', 'x^2/4'], ['4x^2 - (2x)^2', '0'], ['8x/(2x)^2', '2/x'], ['12/(2x)^2', '3/(x^2)'],
    ['(-2x)^3/4', '−2x^3'], ['2(3x y)^2 - x^2 y^2', '17x^2y^2'], ['(2x^2)^2 + x^4', '5x^4'],
  ])('%s is %s', (line, out) => expect(s(`y = ${line}`)).toBe(out));

  // a letter comes out of a power of a product the same way
  it.each([['(a b)^2/a', 'ab^2'], ['x(x y)^2', 'x^3y^2'], ['(x y)^2 + x^2 y^2', '2x^2y^2'], ['(r cos(t))^2/r', 'r cos(t)^2']])('%s is %s', (line, out) => expect(s(`y = ${line}`)).toBe(out));

  // a root or a length goes with an even power, a minus stays in front of an odd one
  it.each([['(sqrt(3) a)^2', '3a^2'], ['(sqrt(3) abs(a))^2', '3a^2'], ['(2 sqrt(x))^2', '4x'], ['(-x)^3', '−x^3'], ['(-x)^2', 'x^2']])('%s is %s', (line, out) => expect(s(`y = ${line}`)).toBe(out));

  // the same bracket the other way round, and a letter in every term
  it.each([['(x - 1)/(1 - x)', '−1'], ['(x - 2)/(4 - 2x)', '−1/2'], ['a(x - y)/(y - x)', '−a'], ['(x^2 + x)/x', 'x + 1'], ['(3x^2 - 6x)/(3x)', 'x − 2'], ['(a b + a c)/(a d)', '(b + c)/d'], ['(x + 1)/x', '(x + 1)/x'], ['x/(x^2 + x)', '1/(x + 1)']])('%s is %s', (line, out) => expect(s(`y = ${line}`)).toBe(out));

  it.each(['(2x)^2', '(x y)^2', '(x y)^2 + x', '(2x)^2 + 5', '1/(1 + (2x)^2)', 'e^((2x)^2)', 'sin((2x)^2)', '(2x + 1)^2/2', '(2x)^2 + y^2', '(2x)^2 + x'])('%s stays: nothing meets it', line => expect(s(`y = ${line}`)).toBe(toText(parseEquation(`y = ${line}`)).replace(/^y = /, '')));
});
