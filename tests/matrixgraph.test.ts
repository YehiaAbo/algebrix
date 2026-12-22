// The picture of a matrix in the graph pane: which one is drawn, and that a row operation never
// moves the point all the rows share, at any moment of its animation.
import { describe, it, expect } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { reduceStep } from '../src/engine/matrix';
import { blockCorners, blockFaces, det3, eigen } from '../src/graph/arrows';
import { madeFaces, shadow } from '../src/graph/made';
import { blend, crossLine, madeTip, matrixFact, matrixPicture, meet, planeFaces } from '../src/graph/matrix';
import { putColumn } from '../src/graph/rows';

const pic = (s: string) => matrixPicture(parseEquation(s, true));
const fmt = (n: number) => String(Math.round(n * 1000) / 1000);
const off = (rows: number[][], at: number[]) => Math.max(...rows.map(r => Math.abs(r.slice(0, -1).reduce((s, x, i) => s + x * at[i], 0) - r[r.length - 1])));

describe('arrows', () => {
  it('a 3×3 matrix is the block its columns span, and its volume is the determinant', () => {
    const P = pic('[2 1 0; 0 2 1; 1 0 3]')!;
    expect(P).toMatchObject({ kind: 'solid', names: ['x', 'y', 'z'] });
    expect(det3(P.rows)).toBe(13);
    expect(matrixFact(P, fmt)).toBe('det = 13  ·  its volume');
    expect(blockCorners(P.rows)).toContainEqual([3, 3, 4]);
    // every piece of a side lies in the block's own plane for that side
    for (const { p, n } of blockFaces(P.rows)) { const at = p.map(q => q.reduce((s, x, i) => s + x * n[i], 0)); expect(Math.max(...at) - Math.min(...at)).toBeLessThan(1e-9); }
    expect(matrixFact(pic('[1 2 3; 4 5 6; 7 8 9]')!, fmt)).toBe('det = 0  ·  flat, no volume');
  });
  it('vectors of numbers are arrows, each once, with their length or the angle between two', () => {
    expect(pic('<1,2> + <3,1> + <1,2>')).toMatchObject({ kind: 'arrows', rows: [[1, 3], [2, 1]] });
    expect(matrixFact(pic('<1,2>+<3,1>')!, fmt)).toBe('length 5  ·  45° apart');
    expect(matrixFact(pic('<1,2,2>')!, fmt)).toBe('length 3');
    expect(pic('<1,a>')).toBe(null);
  });
  it('and what they make: a sum end to end, a shadow, an area and the arrow square on it, a block', () => {
    const says = (s: string) => matrixFact(pic(s)!, fmt), tip = (s: string) => madeTip(pic(s)!);
    expect(tip('2<1,2> - <3,1>')).toEqual([-1, 3]);
    expect(tip('<1,2,3> × <4,5,6>')).toEqual([-3, 6, -3]);
    expect(says('<3,1>·<1,2>')).toBe('shadow 2.236 × length 2.236 = 5  ·  45° apart');
    expect(says('<2,-1>·<1,2>')).toBe('at right angles: no shadow, so 0');
    expect(says('<1,0,0> × <0,2,0>')).toBe('area 2, and the new arrow is that long');
    expect(says('<1,0,0> × <2,0,0>')).toBe('one line, so no area between them');
    expect(says('<1,0,0>·(<0,2,0> × <0,0,3>)')).toBe('volume 6');
    // the shadow stands square on what threw it
    const u = [3, 1], v = [1, 2], f = shadow(u, v)!;
    expect((u[0] - f[0]) * v[0] + (u[1] - f[1]) * v[1]).toBeCloseTo(0);
    // the area is in the plane of the two, and is swept out
    const X = pic('<1,2,3> × <4,5,6>')!, n = tip('<1,2,3> × <4,5,6>')!;
    for (const { p } of madeFaces(X.made!, X.rows, 0.5)) for (const q of p) expect(q.reduce((s, x, i) => s + x * n[i], 0)).toBeCloseTo(0);
    // w = u + v is pictured as what it says w is
    expect(tip('w = <1,2> + <3,1>')).toEqual([4, 3]);
    expect(pic('w = <1,2>')).toMatchObject({ kind: 'arrows', rows: [[1], [2]] });
  });
  it('a dragged arrow changes its vector alone', () => {
    const e = parseEquation('<1,2> + <3,1>', true);
    expect(toText(putColumn(e, 1, [4, -1])!)).toBe('⟨1, 2⟩ + ⟨4, −1⟩');
  });
});

describe('which picture a matrix gets', () => {
  it('two unknowns are lines, three are planes, a 2×2 is what it does to the plane', () => {
    expect(pic('[1 2 | 5; 3 4 | 6]')).toMatchObject({ kind: 'lines', at: [expect.closeTo(-4), expect.closeTo(4.5)], none: false });
    expect(pic('[2 1 -1 | 8; -3 -1 2 | -11; -2 1 2 | -3]')).toMatchObject({ kind: 'planes', names: ['x', 'y', 'z'] });
    expect(pic('[2 1; 1 2]')).toMatchObject({ kind: 'map' });
    expect(pic('[2 1; 1 -1]*[a; b] = [5; 1]')).toMatchObject({ kind: 'lines', names: ['a', 'b'], at: [2, 1] });
  });
  it('none for letters inside, other shapes, and equations without one', () => {
    for (const s of ['[a 2; 3 4]', '[1 2 3; 4 5 6]', '[1 2 3 4 | 5; 1 1 1 1 | 2]', 'x + 1 = 2']) expect(pic(s)).toBe(null);
  });
  it('says no solution, one point, a shared line, or all the same', () => {
    const said = (m: string) => matrixFact(pic(m)!, fmt);
    expect(said('[1 2 | 5; 2 4 | 6]')).toBe('no solution');
    expect(said('[1 2 | 5; 3 4 | 6]')).toBe('meet at (-4, 4.5)');
    expect(said('[1 1 1 | 3; 1 -1 2 | 2]')).toBe('share a whole line');
    expect(said('[1 1 1 | 3; 2 2 2 | 6]')).toBe('every point of the plane');
    expect(said('[2 1; 1 2]')).toBe('det = 3  ·  λ = 3, 1');
    expect(said('[0 -1; 1 0]')).toBe('det = 1');
  });
});

describe('the way between two steps', () => {
  it('every row in between still passes through the solution', () => {
    let e = parseEquation('[2 1 -1 | 8; -3 -1 2 | -11; -2 1 2 | -3]', true), seen = 0;
    const at = matrixPicture(e)!.at!;
    for (;;) {
      const r = reduceStep(e);
      if (!r || 'error' in r) break;
      const a = matrixPicture(e)!.rows, b = matrixPicture(r.eq)!.rows;
      for (const t of [0, .2, .5, .8, 1]) expect(off(blend(a, b, t, false), at)).toBeLessThan(1e-7);
      e = r.eq; seen++;
    }
    expect(seen).toBeGreaterThan(4);
  });
  it('starts and ends exactly on the two steps', () => {
    const a = [[1, 2, 5], [3, 4, 6]], b = [[1, 2, 5], [0, -2, -9]];
    expect(blend(a, b, 1, false)).toEqual(b);
    expect(off(blend(a, b, 0, false), [-4, 4.5])).toBeLessThan(1e-9);
  });
});

describe('the geometry under it', () => {
  it('meet finds the point, or says there is none or more than one', () => {
    expect(meet([[1, 1, 3], [1, -1, 1]], 2)).toEqual({ at: [2, 1], none: false });
    expect(meet([[1, 1, 3], [1, 1, 1]], 2)).toEqual({ at: null, none: true });
    expect(meet([[1, 1, 3], [2, 2, 6]], 2)).toEqual({ at: null, none: false });
    expect(meet([[0, 0, 1], [1, 1, 1]], 2).none).toBe(true);
  });
  it('the faces of a plane lie on it, inside the box', () => {
    for (const r of [[1, 2, 3, 4], [0, 0, 1, 2], [1, 0, 0, -3], [-2, 1, 2, -3]]) {
      const pts = planeFaces(r, 5).flat();
      expect(pts.length).toBeGreaterThan(0);
      for (const [x, y, z] of pts) { expect(Math.abs(r[0] * x + r[1] * y + r[2] * z - r[3])).toBeLessThan(1e-6); expect(Math.max(Math.abs(x), Math.abs(y), Math.abs(z))).toBeLessThan(5 + 1e-6); }
    }
  });
  it('the line two planes share is on both of them', () => {
    const p = [1, 1, 1, 3], q = [1, -1, 2, 2], l = crossLine(p, q, 5)!;
    for (const [x, y, z] of l) for (const r of [p, q]) expect(Math.abs(r[0] * x + r[1] * y + r[2] * z - r[3])).toBeLessThan(1e-6);
    expect(crossLine([1, 1, 1, 3], [2, 2, 2, 5], 5)).toBe(null);
  });
  it('the directions a matrix only stretches', () => {
    const M = [[2, 1], [1, 2]];
    for (const { value, dir: [x, y] } of eigen(M)) { expect(M[0][0] * x + M[0][1] * y).toBeCloseTo(value * x); expect(M[1][0] * x + M[1][1] * y).toBeCloseTo(value * y); }
    expect(eigen([[0, -1], [1, 0]])).toEqual([]);
  });
});
