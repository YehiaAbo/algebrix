// The line that touches a curve at a point (src/engine/tangent.ts)
import { describe, expect, it } from 'vitest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { curveOf, tangentLine, touchedBy } from '../src/engine/tangent';

const E = (s: string) => parseEquation(s, true);
const line = (s: string, ...p: string[]) => { const r = tangentLine(E(s), p.map(x => parseExpr(x))); return 'error' in r ? r.error : toText(r); };

describe('the line that touches a curve', () => {
  it('y = f(x), a function, and an expression by itself', () => {
    expect(line('y = x^2', '3')).toBe('y = 9 + 6(x − 3)');
    expect(line('y = x^2', '-1')).toBe('y = 1 − 2(x + 1)');
    expect(line('x^3 - 3x', '1')).toBe('y = −2');
    expect(line('f(x) = e^x', '0')).toBe('y = 1 + x');
    expect(line('y = sin(x)', 'π/6')).toBe('y = 1/2 + (sqrt(3)/2)(x − π/6)');
    expect(line('h = 20t - 5t^2', '1')).toBe('h = 15 + 10(t − 1)');
    expect(line('x = y^2', '2')).toBe('x = 4 + 4(y − 2)');
  });
  it('a circle, at a point on it: the slope takes both letters', () => {
    expect(line('x^2 + y^2 = 25', '3', '4')).toBe('y = 4 − (3/4)(x − 3)');
    expect(line('x^2 + y^2 = 25', '5', '0')).toBe('x = 5');
    expect(line('x^2 + y^2 = 25', '0', '-5')).toBe('y = −5');
    expect(line('x^3 + y^3 = 6x y', '3', '3')).toBe('y = 3 − (x − 3)');
    expect(line('x y = 4', '2', '2')).toBe('y = 2 − (x − 2)');
  });
  it('says why there is none', () => {
    expect(line('y = |x|', '0')).toMatch(/no slope/);
    expect(line('y = 1/x', '0')).toMatch(/no value/);
    expect(line('y = x^2', '1', '2')).toMatch(/One number/);
    expect(line('x^2 + y^2 = 25', '3', '3')).toMatch(/not on it/);
    expect(line('x^2 + y^2 = 25', '3')).toMatch(/both letters/);
    expect(line('x^3 + y^3 = 6x y', '0', '0')).toMatch(/crosses itself/);
  });
  it('knows what is a curve, and what a point on it is asked by', () => {
    expect(touchedBy(E('y = x^2'))).toEqual(['x']);
    expect(touchedBy(E('x^2 + y^2 = 25'))).toEqual(['x', 'y']);
    for (const s of ['x^2 = 4', 'z = x + y', 'y = int x dx', '[1 2; 3 4]', 'x + y + z = 1', "y' = x"]) expect(touchedBy(E(s)), s).toBeNull();
    expect(curveOf(E('y = a x^2'))).toBeNull();
  });
});
