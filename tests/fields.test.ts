// A field and a path: ∫ F·dr and ∫ f ds written along the path, and the f whose gradient a field is.
import { describe, expect, it } from 'vitest';
import { finishCalc } from '../src/engine/calcmoves';
import { curveOf } from '../src/engine/curves';
import { alongPath, fieldIn, fieldTyped, overPath, pathTyped, potential } from '../src/engine/fields';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { tidy } from '../src/engine/small';

const E = (s: string) => parseEquation(s, true), listed = (s: string) => s.split(',').map(x => parseExpr(x));
const from = (s: string) => { const f = potential(fieldIn(E(s))!); return 'error' in f ? f.error : toText(f); };
const along = (f: string, r: string, a: string, b: string) => {
  const C = curveOf(E(r))!, w = alongPath(overPath(E(f), r.split(',').length)!, C, parseExpr(a), parseExpr(b)), end = finishCalc(w);
  return [toText(w), end.stuck ?? toText(tidy(end.steps[end.steps.length - 1].eq.lhs))];
};

describe('the f a field is the gradient of', () => {
  it.each([
    ['<2x y, x^2 + 1>', 'x^2y + y'],
    ['<y z, x z, x y>', 'xyz'],
    ['<y cos(x y), x cos(x y)>', 'sin(xy)'],
    ['<e^x sin(y), e^x cos(y)>', 'e^x sin(y)'],
    ['F(x, y) = <x, y>', 'x^2/2 + y^2/2'],
    ['<2x + a y, a x>', 'x^2 + axy'],
  ])('%s', (F, f) => expect(from(F)).toBe(f));
  it('one that turns is no gradient, and says by how much', () => {
    expect(from('<-y, x>')).toMatch(/turns.*is 2, not 0/);
    expect(from('<y^2, x>')).toMatch(/turns.*1 − 2y, not 0/);
  });
});

describe('along a path', () => {
  it.each([
    ['<-y, x>', '<cos(t), sin(t)>', '0', '2π', '∫_{0}^{2π} ⟨−sin(t), cos(t)⟩·d/dt(⟨cos(t), sin(t)⟩) dt', '2π'],
    ['<x y, y^2>', '<t, t^2>', '0', '1', '∫_{0}^{1} ⟨t^3, t^4⟩·d/dt(⟨t, t^2⟩) dt', '7/12'],
    ['<y, z, x>', '<t, t^2, t^3>', '0', '1', '∫_{0}^{1} ⟨t^2, t^3, t⟩·d/dt(⟨t, t^2, t^3⟩) dt', '89/60'],
    ['x y', '<4t, 3t>', '0', '1', '∫_{0}^{1} 12t^2·|d/dt(⟨4t, 3t⟩)| dt', '20'],
  ])('%s along %s', (f, r, a, b, made, end) => expect(along(f, r, a, b)).toEqual([made, end]));
  it('a path with an x of its own is put in all at once', () => {
    const C = curveOf(E('<y0 + t, 2t>'))!;
    expect(toText(alongPath({ field: false, n: parseExpr('x y') }, C, parseExpr('0'), parseExpr('1')))).toContain('2t');
  });
  it('a path is no field, a constant is neither, and three dimensions need a path in three', () => {
    expect(fieldIn(E('<t, t^2>'))).toBeNull(); expect(fieldIn(E('<1, 2>'))).toBeNull();
    expect(overPath(E('<-y, x>'), 3)).toBeNull(); expect(overPath(E('x y z'), 2)).toBeNull(); expect(overPath(E('x^2 + 1'), 2)).toBeNull();
  });
  it('typed: what is missing is said', () => {
    expect(pathTyped(listed('cos(t), sin(t), 0'), 2)).toMatchObject({ error: expect.stringMatching(/2 for the path/) });
    expect(pathTyped(listed('cos(t), sin(t), 0, 2π'), 2)).toMatchObject({ C: { v: 't' } });
    expect(fieldTyped(listed('t, x, 0, 1'), 2)).toMatchObject({ error: expect.stringMatching(/2 for the field/) });
    expect(fieldTyped(listed('-y, x, 0, 1'), 2)).toHaveProperty('F');
  });
});
