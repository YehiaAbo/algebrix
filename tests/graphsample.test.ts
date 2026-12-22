// The graph's own arithmetic: curves with their poles, jumps and ends, zeros and turning points, the
// line where two letters balance, exact names for coordinates, and the view that holds it all.
import { describe, expect, it } from 'vitest';
import { Frame, HOME, fit, zoomAt } from '../src/graph/frame';
import { exactly, fmt, ticks } from '../src/graph/numbers';
import { contour, curve, meets, specials, zeros } from '../src/graph/sample';

const F = new Frame(HOME, 600, 300);
const grid = (lo: number, hi: number, n = 200) => Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n);

describe('curves', () => {
  it('a line, however steep, is one piece', () => {
    for (const k of [1, 40, -1000]) expect(curve(x => k * x, F), `slope ${k}`).toHaveLength(1);
  });
  it('a pole and a jump end a piece', () => {
    expect(curve(x => 1 / x, F)).toHaveLength(2);
    expect(curve(x => 1 / (x * x - 4), F)).toHaveLength(3);
    expect(curve(x => Math.abs(x) / x, F)).toHaveLength(2);
    expect(curve(Math.floor, F).length).toBeGreaterThan(18);
    // tan has a pole every π: 7 pieces and part of an eighth from −10 to 10
    expect(curve(Math.tan, F).length).toBeGreaterThanOrEqual(7);
  });
  it('starts exactly where the domain does', () => {
    const [p] = curve(x => (x < 2 ? NaN : Math.sqrt(x - 2)), F);
    expect(p[0][0]).toBeCloseTo(F.X(2), 3);
    expect(p[0][1]).toBeCloseTo(F.Y(0), 1);
  });
  it('a quick wave keeps its height between samples', () => {
    const ys = curve(x => 3 * Math.sin(20 * x), F).flat().map(p => p[1]);
    expect(Math.min(...ys)).toBeCloseTo(F.Y(3), 0);
  });
});

describe('points worth a look', () => {
  it('zeros that cross, that only touch, and not the poles', () => {
    expect(zeros(x => x * x - 2, grid(-10, 10)).map(x => x.toFixed(6))).toEqual(['-1.414214', '1.414214']);
    expect(zeros(x => (x - 1) ** 2, grid(-10, 10.1))).toEqual([1]);
    expect(zeros(x => 1 / (x - 1), grid(-10, 10.1))).toEqual([]);
  });
  it('peaks and dips to every digit', () => {
    const s = specials(x => x ** 3 - 6 * x, -10, 10);
    expect(s.filter(p => p.what === 'dip').map(p => exactly(p.x))).toEqual(['√2']);
    expect(s.filter(p => p.what === 'peak').map(p => exactly(p.x))).toEqual(['−√2']);
    expect(s.filter(p => p.what === 'zero').map(p => exactly(p.x))).toEqual(['−√6', '0', '√6']);
  });
});

describe('two letters', () => {
  it('a circle: every point on it, all the way round', () => {
    const { line } = contour((x, y) => x * x + y * y - 9, F);
    let len = 0;
    for (let i = 0; i < line.length; i += 4) {
      for (const k of [0, 2]) expect(Math.hypot(F.ux(line[i + k]), F.uy(line[i + k + 1]))).toBeCloseTo(3, 2);
      len += Math.hypot(line[i] - line[i + 2], line[i + 1] - line[i + 3]);
    }
    expect(len / (2 * Math.PI * 3 * F.sx)).toBeCloseTo(1, 2);
  });
  it('a small circle between the first samples is found', () => {
    expect(contour((x, y) => (x - 0.5) ** 2 + (y - 0.55) ** 2 - 0.04, F).line.length).toBeGreaterThan(0);
  });
  it('a pole is not part of the line', () => {
    expect(contour((x, y) => 1 / (x - y), F).line).toHaveLength(0);
  });
  it('fills one side, edge to edge', () => {
    const { inside } = contour((x, y) => x * x + y * y - 9, F, -1);
    const area = inside.reduce((s, p) => s + Math.abs(p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q[0] * r[1] - r[0] * q[1]; }, 0)) / 2, 0);
    expect(area / (F.sx * F.sy)).toBeCloseTo(9 * Math.PI, 0);
  });
  it('where two curves meet', () => {
    expect(meets((x, y) => x * x + y * y - 25, (x, y) => y - x - 1, new Frame({ ...HOME, span: 12 }, 600, 600))).toEqual([[-4, -3], [3, 4]]);
    // a line that only touches: one point, and it is the point
    const at = (f: (x: number, y: number) => number, g: (x: number, y: number) => number) => meets(f, g, new Frame(HOME, 400, 260));
    expect(at((x, y) => y - (x * x - 5 * x + 6), (x, y) => y - (6 - 5 * x))).toEqual([[0, 6]]);
    expect(at((x, y) => y - x * x, (x, y) => y - (9 + 6 * (x - 3)))).toEqual([]);
    expect(at((x, y) => x * x + y * y - 25, (x, y) => y - (4 - 0.75 * (x - 3)))).toEqual([[3, 4]]);
    expect(at((x, y) => y - (x ** 3 - 3 * x), (_x, y) => y + 2)).toEqual([[-2, -2], [1, -2]]);
  });
});

describe('numbers', () => {
  it('names what a coordinate is exactly', () => {
    const want: [number, string | null][] = [[2, '2'], [-1.5, '−3/2'], [1 / 3, '1/3'], [Math.SQRT2, '√2'], [-Math.sqrt(12), '−2√3'], [Math.sqrt(5 / 3), '√15/3'], [Math.PI / 6, 'π/6'], [-2 * Math.PI / 3, '−2π/3'],
      [(1 + Math.sqrt(5)) / 2, '(1 + √5)/2'], [(1 - Math.sqrt(5)) / 2, '(1 − √5)/2'], [2 + Math.sqrt(3), '2 + √3'], [-2 - Math.sqrt(3), '−2 − √3'], [Math.sqrt(3) - 1, '√3 − 1'], [Math.E, 'e'], [Math.log(2), 'ln(2)'], [0.1234567891, null], [3e-7, null]];
    for (const [x, t] of want) expect(exactly(x), String(x)).toBe(t);
  });
  it('gives no name to numbers taken at random', () => {
    let named = 0, s = 0.5;
    for (let i = 0; i < 400; i++) { s = (s * 9301.7 + 0.49297) % 1; if (exactly(s * 7 + 0.123456)) named++; }
    expect(named).toBe(0);
  });
  it('ticks are round numbers, or parts of π along an angle', () => {
    expect(ticks(2).step).toBe(2);
    expect(ticks(2, true).step).toBeCloseTo(Math.PI / 2);
    expect(ticks(2, true).text(3 * Math.PI / 2)).toBe('3π/2');
    expect([fmt(-0.00001), fmt(2500000), fmt(2.6666666), fmt(-0.00000001)]).toEqual(['−10⁻⁵', '2.5·10⁶', '2.667', '−10⁻⁸']);
  });
});

describe('the view', () => {
  it('stays put when what matters is in it, else holds it, and stretches what would be flat', () => {
    expect(fit([[2, 3], [-1, 0]], 600, 300)).toBe(HOME);
    const v = new Frame(fit([[3, 22]], 600, 300), 600, 300);
    expect(v.y1).toBeGreaterThan(22); expect(v.view.tall).toBe(1);
    const w = new Frame(fit([[0, 0], [50, -2500], [100, 0]], 600, 300), 600, 300);
    expect(w.y0).toBeLessThan(-2500); expect(w.x1).toBeGreaterThan(100); expect(w.x1).toBeLessThan(160);
  });
  it('zooming keeps the point under the pointer, on both axes or one', () => {
    for (const axis of [undefined, 'x', 'y'] as const) {
      const G = new Frame(zoomAt(F, 150, 80, 0.5, axis), 600, 300);
      expect(G.ux(150)).toBeCloseTo(F.ux(150)); expect(G.uy(80)).toBeCloseTo(F.uy(80));
      expect(G.sx / F.sx).toBeCloseTo(axis === 'y' ? 1 : 2); expect(G.sy / F.sy).toBeCloseTo(axis === 'x' ? 1 : 2);
    }
  });
});
