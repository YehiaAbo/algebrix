// The pictures of calculus: a curve beside its slope or its area, an area a substitution reshapes, the
// slope field behind what solves it, and a product of matrices as one move after another.
import { afterEach, describe, expect, it } from 'vitest';
import { Int, LETS, evaluate } from '../src/engine/ast';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { between, reshape } from '../src/graph/area';
import { matrixPicture, swing } from '../src/graph/matrix';
import { pairOf, soFar } from '../src/graph/pair';
import { fieldBehind, unnamed } from '../src/graph/scene';

const eq = (s: string) => parseEquation(s, true);
afterEach(() => LETS.clear());

describe('a curve and what is asked of it', () => {
  const of = (s: string, from?: string) => { const p = pairOf(eq(s), from ? eq(from) : undefined); return p && `${p.ask} of ${toText(p.of)}`; };
  it('d/dx f is the slope of f, ∫ f dx the area under it, numbers beside them put in', () => {
    expect(of('d/dx (x^3 - 3x)')).toBe('slope of x^3 − 3x');
    expect(of('int x^2 dx')).toBe('total of x^2');
    expect(of('3 int x^2 dx')).toBe('total of 3x^2');
    expect(of('int x^2 dx + int x dx')).toBe('total of x^2 + x');
    expect(of('d/dx (a x^2)')).toBe('slope of ax^2');
  });
  it('the same picture on every line of the work, and a new one once the letter changes', () => {
    expect(of('x e^x - int e^x dx', 'int x e^x dx')).toBe('total of xe^x');
    expect(of('x e^x - e^x + C', 'int x e^x dx')).toBe('total of xe^x');
    expect(of('2x sin(x) + x^2 cos(x)', 'd/dx (x^2 sin(x))')).toBe('slope of x^2 sin(x)');
    expect(of('int e^u du', 'int 2x e^(x^2) dx')).toBe('total of e^u');
  });
  it('not for what is no question of this kind', () => {
    for (const s of ['x^2', 'int_0^1 x dx', 'y = d/dx (x^2)', 'x int x dx', 'd/dx (x^2 + y^2 = 1)']) { let e; try { e = eq(s); } catch { continue; } expect(pairOf(e), s).toBeNull(); }
  });
  it('the area so far starts where the curve is there: from 1 for ln x', () => {
    const e = eq('int ln(x) dx'), p = pairOf(e)!;
    expect(p.base).toBe(1);
    expect(evaluate(soFar(p, e).lhs, { x: 2 })).toBeCloseTo(2 * Math.log(2) - 1, 8);
    expect(toText(soFar(p, eq('x ln(x) - x + C')))).toBe('x ln(x) − x + C');
  });
});

describe('a substitution reshapes the area', () => {
  const I = (s: string) => parseExpr(s) as Int;
  const size = (o: { x: number[]; y: number[] }, i: number, j: number) => { let s = 0; for (let k = i; k < j; k++) s += (o.x[k + 1] - o.x[k]) * (o.y[k] + o.y[k + 1]) / 2; return s; };
  it.each([['int_0^2 2x/(x^2 + 1) dx', 'int_1^5 1/u du'], ['int_0^2 x cos(x^2) dx', 'int_0^4 cos(u)/2 du'], ['int_0^1 x sqrt(x + 1) dx', 'int_1^2 (u - 1) sqrt(u) du']])('%s to %s: every strip keeps its size all the way', (a, b) => {
    const ends = reshape(I(a), I(b))!, was = between(ends, 0), n = was.x.length - 1;
    for (const t of [0.2, 0.5, 0.8, 1]) {
      const now = between(ends, t);
      for (let k = 0; k < 8; k++) expect(size(now, k * n / 8, (k + 1) * n / 8)).toBeCloseTo(size(was, k * n / 8, (k + 1) * n / 8), 1.7);
    }
    expect(between(ends, 1).x[n]).toBeCloseTo(evaluate(I(b).hi!, {}), 6);
  });
  it('not between areas of different size, or the same one', () => {
    expect(reshape(I('int_0^2 x dx'), I('int_0^3 x dx'))).toBeNull();
    expect(reshape(I('int_0^2 x dx'), I('int_0^2 x dx'))).toBeNull();
  });
  it('naming a piece leaves the picture as it was', () => {
    LETS.set('u', parseExpr('x^2'));
    expect(toText(unnamed(eq('int_0^2 2x e^u dx')))).toBe('∫_{0}^{2} 2xe^(x^2) dx');
    expect(toText(unnamed(eq('int_0^4 e^u du')))).toBe('∫_{0}^{4} e^u du');
  });
});

describe('the slope field behind the work', () => {
  const see = (s: string, from: string) => { const f = fieldBehind(eq(s), eq(from)); return f && (f.over ? 'over' : 'field'); };
  it('stays while it is solved, and the answer is drawn over it', () => {
    expect(see('int 1/y dy = int 2x dx', "y' = 2x y")).toBe('field');
    expect(see('ln(abs(y)) = x^2 + C', "y' = 2x y")).toBe('over');
    expect(see('y = C e^(x^2)', "y' = 2x y")).toBe('over');
    expect(see('y = K/(1 + C e^(-k x))', "y' = k y (1 - y/K)")).toBe('over');
    expect(see('y = x^2', 'y = x + 1')).toBeNull();
    expect(see("y' = 2x y", "y' = 2x y")).toBeNull();
  });
});

describe('matrices one after the other', () => {
  const pic = (s: string) => matrixPicture(eq(s));
  it('a product, a power, an inverse, a multiple: where it all sends the plane', () => {
    expect(pic('[0 -1;1 0]*[2 1;0 1]')).toMatchObject({ kind: 'map', rows: [[0, -1], [2, 1]], acts: [[[2, 1], [0, 1]], [[0, -1], [1, 0]]] });
    expect(pic('[2 1;1 2]^2')!.rows).toEqual([[5, 4], [4, 5]]);
    expect(pic('[2 1;1 1]^-1')!.rows.flat().map(x => Math.round(x * 1e9) / 1e9)).toEqual([1, -1, -1, 2]);
    expect(pic('3[1 1;0 1]')!.rows).toEqual([[3, 3], [0, 3]]);
    expect(pic('[2 1;1 2]*<1,2>')).toMatchObject({ rows: [[2, 1], [1, 2]], on: [1, 2] });
    expect(pic('[1 2;3 4]*[1;2;3]')).toBeNull();
    expect(pic('[a 1;0 1]*[1 1;0 1]')).toBeNull();
  });
  it('a quarter turn goes round, never through the middle', () => {
    for (const t of [0.25, 0.5, 0.75]) { const [[a, b], [c, d]] = swing([[0, -1], [1, 0]], t, [[1, 0], [0, 1]]); expect(a * d - b * c).toBeCloseTo(1); }
    expect(swing([[2, 1], [0, 3]], 1, [[1, 0], [0, 1]]).flat().map(x => +x.toFixed(9))).toEqual([2, 1, 0, 3]);
  });
});

describe('what a picture frames and says', () => {
  it('an end at ∞ shows enough of the tail; a bell curve is worth √π', async () => {
    const { spotsToFit } = await import('../src/graph/framing');
    const { planFor } = await import('../src/graph/scene');
    const { say } = await import('../src/graph/numbers');
    const see = (s: string) => { const main = eq(s), xs = spotsToFit({ main, lines: [{ id: 'main', eq: main, hue: 0, main: true }], plan: planFor(main), values: {}, mat: null }, 400, 260).map(p => p[0]); return [Math.min(...xs), Math.max(...xs)]; };
    expect(see('int_1^inf 1/x^2 dx')).toEqual([1, 7]);
    expect(see('int_(-inf)^inf e^(-x^2) dx')).toEqual([-3, 3]);
    expect(say(evaluate(eq('int_(-inf)^inf e^(-x^2) dx').lhs, {}))).toBe('√π');
  });
});
