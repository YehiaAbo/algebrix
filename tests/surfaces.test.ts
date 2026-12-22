// z = f(x, y) (src/engine/surfaces.ts): its slopes by name, and the plane that touches it
import { describe, it, expect } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { evaluate, num, symbols } from '../src/engine/ast';
import { derivative } from '../src/engine/calculus';
import { slopeAlong, surfaceOf, tangentPlane, volumeUnder } from '../src/engine/surfaces';
import { gradientZero, lagrange } from '../src/engine/calcmoves';
import { fromLatex, toLatex } from '../src/engine/latex';

const S = (s: string) => surfaceOf(parseEquation(s));
const plane = (s: string, ...p: number[]) => { const r = tangentPlane(S(s)!, p.map(v => (v < 0 ? { ...num(-v), k: 'neg', arg: num(-v) } as never : num(v)))); return 'error' in r ? r.error : toText(r); };

describe('a height over a plane', () => {
  it('is a letter for it and two letters under it, and nothing else', () => {
    expect(S('z = x^2 y + sin(x y)')).toMatchObject({ name: 'z', vs: ['x', 'y'] });
    expect(S('x^2 + y^2 = z')).toMatchObject({ name: 'z', vs: ['x', 'y'] });
    expect(S('w = x y z')).toMatchObject({ name: 'w', vs: ['x', 'y', 'z'] });
    expect(S('z = a x^2 + b y^2')).toMatchObject({ vs: ['x', 'y'] });
    for (const s of ['y = a x^2', 'A = x y', 'z = x^2', 'z = x + y + z^2', 'x^2 + y^2 + z^2 = 9', 'u = x + y', 'z = ∫_0^x t y dt']) expect(S(s), s).toBeNull();
  });
  it('a function or an expression has one too, by a name it leaves free', () => {
    expect(S('f(x, y) = x y')).toMatchObject({ name: 'z', vs: ['x', 'y'] });
    expect(surfaceOf(parseEquation('x y z', true))).toMatchObject({ name: 'w', vs: ['x', 'y', 'z'] });
    expect(surfaceOf(parseEquation('x^2 + 1', true))).toBeNull();
  });
  it('the volume under it over a box, and where it is level or tied to a curve', () => {
    const V = (s: string, ...b: number[]) => { const r = volumeUnder(S(s)!, b.map(n => num(n))); return 'error' in r ? r.error : r; };
    expect(evaluate((V('z = 4 - x^2 - y^2', 0, 1, 0, 1) as never as { lhs: never }).lhs, {})).toBeCloseTo(10 / 3, 6);
    expect(V('z = x y', 0, 1)).toMatch(/Two bounds/);
    expect(toText(gradientZero(parseEquation('z = x y')) as never)).toBe('∇(xy) = ⟨0, 0⟩');
    expect(toText(lagrange(parseEquation('z = x y'), parseEquation('x + y = 4')) as never)).toBe('∇(xy) = λ∇(x + y)');
  });
  it('its slopes have names, one after another', () => {
    const zx = slopeAlong(S('z = x^2 y')!, 'x');
    expect(toText(zx)).toBe('z_x = ∂/∂x(x^2y)');
    expect(S('z_x = 2x y')).toMatchObject({ name: 'z_x', vs: ['x', 'y'] });
    expect(toText(slopeAlong(S('z_x = 2x')!, 'y') as never)).toBe('z_xy = ∂/∂y(2x)');
    expect(toText(fromLatex(toLatex(parseEquation('z_{xy} = 2x')), true))).toBe('z_xy = 2x');
  });
  it('the plane that touches it', () => {
    expect(plane('z = x^2 + y^2', 1, 2)).toBe('z = 5 + 2(x − 1) + 4(y − 2)');
    expect(plane('z = x^2 + y^2', 0, 0)).toBe('z = 0');
    expect(plane('z = x^2 - y^2', 1, 1)).toBe('z = 2(x − 1) − 2(y − 1)');
    expect(plane('z = x y', 1, 1)).toBe('z = 1 + x − 1 + y − 1');
    expect(plane('z = e^x cos(y)', 0, 0)).toBe('z = 1 + x');
    expect(plane('z = sqrt(x^2 + y^2)', 0, 0)).toMatch(/no one plane/);
    expect(plane('z = 1/(x - y)', 1, 1)).toMatch(/no value/);
    expect(plane('z = x^2 + y^2', 1)).toMatch(/a number for each/);
  });
  it('touches wherever it is asked for: the same height and the same slopes', () => {
    for (const s of ['z = x^2 y + sin(x y)', 'z = sqrt(x^2 + y^2 + 1)', 'z = x/(1 + y^2)', 'z = e^(x y) - 3x']) for (const [a, b] of [[1, 2], [-1, 1], [2, 0], [3, -2]]) {
      const T = S(s)!, p = tangentPlane(T, [a, b].map(v => parseEquation(`${v}`, true).lhs));
      if ('error' in p) throw new Error(`${s} at ${a}, ${b}: ${p.error}`);
      const env = { x: a, y: b };
      expect(evaluate(p.rhs, env)).toBeCloseTo(evaluate(T.f, env), 6);
      for (const v of T.vs) expect(symbols(p.rhs).includes(v) ? evaluate(derivative(p.rhs, v)!, env) : 0).toBeCloseTo(evaluate(derivative(T.f, v)!, env), 6);
    }
  });
});
