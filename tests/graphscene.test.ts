// What the graph makes of an equation: its axes and sliders, what each line looks like, the words
// under it, and the rows of a system read back into its matrix.
import { describe, expect, it } from 'vitest';
import { Sum, key, walk } from '../src/engine/ast';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { totals } from '../src/graph/calculus';
import { period, stretches, together, values, where } from '../src/graph/answers';
import { addRow, putColumn, putRow, readPoint, readRow, rowEquation } from '../src/graph/rows';
import { Line, aimedCurve, integrand, numberPicture, planFor, rootOf, shapeOf, slidersFor } from '../src/graph/scene';
import { clip, facing, flatWay, surface, touching, EYE } from '../src/graph/space';

const eq = (s: string) => parseEquation(s, true);
const line = (s: string): Line => ({ id: 'main', eq: eq(s), hue: 0, main: true });

describe('the aimed piece as a curve of its own', () => {
  const aimed = (s: string, t: string, values = {}) => { const e = eq(s); let id = ''; walk(e, n => { if (!id && toText(n) === t) id = n.id; }); if (!id) throw new Error(`no ${t}`); const l = aimedCurve(e, id, planFor(e), values); return l && toText(l.eq); };
  it('a part of a side, with the sliders’ letters', () => {
    expect(aimed('y = x^2 - 3x', 'x^2')).toBe('x^2');
    expect(aimed('x^2 - 9 = 2x', 'x^2')).toBe('x^2');
    expect(aimed('y = a x^2 + 1', 'ax^2', { a: 2 })).toBe('ax^2');
  });
  it('not what is there already, a lone letter or number, or another letter’s', () => {
    expect(aimed('y = x^2 - 3x', 'x^2 − 3x')).toBeNull();
    expect(aimed('2x + 3 = 7', '3')).toBeNull();
    expect(aimed('y = a x^2 + 1', 'a', { a: 2 })).toBeNull();
    expect(aimed('y = x + int_0^1 t^2 dt', 't^2')).toBeNull();
  });
});

describe('axes and sliders', () => {
  const see = (s: string) => { const p = planFor(eq(s)); return [p.kind, p.axes.join(''), slidersFor([line(s)], p.axes).join('')].join(' ').trim(); };
  it('x, y and z are axes, a letter that names a number is a slider', () => {
    expect(see('y = a x^2 + b')).toBe('plane xy ab');
    expect(see('x^2 + y^2 = r^2')).toBe('plane xy r');
    expect(see('s = v t + a t^2/2')).toBe('plane ts av');
    expect(see('a x^2 + b x + c = 0')).toBe('plane x abc');
    expect(see('z = x^2 - k y^2')).toBe('space xyz k');
    expect(see('y = C e^x')).toBe('plane xy C');
  });
  it('a number has a picture, a slope its field, a wrong number a reason', () => {
    expect(see('int_0^2 x^2 dx')).toBe('area x');
    expect(see('lim_(x->0) sin(x)/x')).toBe('limit x');
    expect(see("y' = k*y")).toBe('slopes xyy′ k');
    expect(planFor(eq('2 = 3'))).toMatchObject({ kind: 'none', why: expect.stringContaining('never') });
  });
  it('one letter is two curves; two letters a curve, a sideways curve, or a level line', () => {
    const shape = (s: string) => { const l = line(s); return shapeOf(l, planFor(l.eq)); };
    expect(shape('x^2 = 2x + 3')).toMatchObject({ k: 'sides' });
    expect(shape('y = x^2')).toMatchObject({ k: 'curve' });
    expect(shape('x = y^2')).toMatchObject({ k: 'curve', swapped: true });
    expect(shape('x^2 + y^2 = 4')).toEqual({ k: 'level' });
  });
});

describe('what the picture answers', () => {
  const PI = Math.PI, wave = (k: number, c: number) => (x: number) => Math.sin(k * x) - c;
  it('values that repeat are given by their rule', () => {
    const at = [-11 * PI / 6, -7 * PI / 6, PI / 6, 5 * PI / 6, 13 * PI / 6];
    expect(period(wave(1, 0.5), at)).toBeCloseTo(2 * PI, 9);
    expect(values('x', wave(1, 0.5), at)).toBe('x = π/6 + 2πn, 5π/6 + 2πn');
    expect(values('x', wave(2, 0), [-PI / 2, 0, PI / 2, PI])).toBe('x = πn/2');
    // three evenly spaced zeros of a cubic are not a wave
    expect(values('x', x => x * (x - 1) * (x + 1), [-1, 0, 1])).toBe('x = −1, 0, 1');
  });
  it('an inequality is said as its intervals', () => {
    const say = (f: (x: number) => number, side: -1 | 1, strict: boolean, roots: number[]) => where('x', f, side, strict, roots, -10, 10);
    expect(say(x => x * x - 2 * x - 3, -1, true, [-1, 3])).toBe('−1 < x < 3');
    expect(say(x => x * x - 4, 1, false, [-2, 2])).toBe('x ≤ −2 or x ≥ 2');
    expect(say(x => (x - 1) ** 2, 1, true, [1])).toBe('x ≠ 1');
    expect(say(x => (x - 1) ** 2, -1, false, [1])).toBe('x = 1');
    expect(say(x => 1 / x - 2, 1, true, [0.5])).toBe('0 < x < 1/2');
    expect(say(x => Math.sqrt(x) - 2, -1, true, [4])).toBe('0 ≤ x < 4');
    expect(say(x => x * x + 1, 1, true, [])).toBe('for every x');
    expect(say(x => x * x - 2, -1, false, [-Math.SQRT2, Math.SQRT2])).toBe('−√2 ≤ x ≤ √2');
    expect(say(x => Math.sin(x) - 0.5, 1, true, [-7 * PI / 6, PI / 6, 5 * PI / 6])).toBe('π/6 < x < 5π/6, and every 2π');
    // a root out of view: nothing is claimed
    expect(say(x => x * x - 400, -1, true, [])).toBe(null);
  });
});

describe('rows of a system', () => {
  it('a row reads as an equation, and back into the same numbers', () => {
    for (const r of [[2, 1, -1, 8], [0, -1, 0.5, 0], [1, 0, 0, Math.SQRT2], [0, 0, 0, 0]]) {
      const e = rowEquation(r, ['x', 'y', 'z']), back = readRow(e, ['x', 'y', 'z']);
      expect(Array.isArray(back), toText(e)).toBe(true);
      (back as number[]).forEach((v, i) => expect(v).toBeCloseTo(r[i], 9));
    }
    expect(toText(rowEquation([2, 1, -1, 8], ['x', 'y', 'z']))).toBe('2x + y − z = 8');
  });
  it('typed out of order it is still the row; powers and strangers are refused with a reason', () => {
    expect(readRow(eq('y = 3 - 2x'), ['x', 'y'])).toEqual([2, 1, 3]);
    expect(readRow(eq('x^2 + y = 1'), ['x', 'y'])).toHaveProperty('error');
    expect(readRow(eq('x + w = 1'), ['x', 'y'])).toHaveProperty('error');
  });
  it('a changed row goes back into the matrix, whichever way it is written, and the others keep their nodes', () => {
    const m = eq('[1 2 | 5; 3 4 | 6]'), out = putRow(m, 1, [3, 4, 10])!;
    expect(toText(out)).toBe('[1, 2 ¦ 5; 3, 4 ¦ 10]');
    expect((out.lhs as { rows: unknown[] }).rows[0]).toBe((m.lhs as { rows: unknown[] }).rows[0]);
    expect(toText(putRow(eq('[1 2; 3 4]*[x; y] = [5; 6]'), 0, [1, 0, 7])!)).toContain('7');
    expect(toText(addRow(m, [1, 1, 1])!)).toBe('[1, 2 ¦ 5; 3, 4 ¦ 6; 1, 1 ¦ 1]');
  });
  it('a column is a point', () => {
    expect(readPoint('(2, 1/2)')).toEqual([2, 0.5]);
    expect(readPoint('2')).toHaveProperty('error');
    expect(key(putColumn(eq('[2 1; 1 2]'), 1, [0, 5])!)).toBe(key(eq('[2 0; 1 5]')));
  });
});

describe('the box', () => {
  it('a polygon is cut at the top and the bottom', () => {
    const p = clip([[0, 0, -9], [1, 0, 9], [1, 1, 9], [0, 1, -9]], 2, 5);
    expect(p).toHaveLength(4);
    expect(p.every(q => Math.abs(q[2]) <= 5 + 1e-9)).toBe(true);
    expect(clip([[0, 0, 6], [1, 0, 7], [1, 1, 8]], 2, 5)).toEqual([]);
  });
  it('turns away from a plane it would see edge on', () => {
    const n = [Math.cos(EYE.yaw), -Math.sin(EYE.yaw), 0];
    expect(facing([n])).not.toBe(EYE.yaw);
    expect(facing([[0, 0, 1]])).toBe(EYE.yaw);
  });
  it('a plane that touches a surface: over the same ground, known for a plane, and marked where it touches', () => {
    const f = eq('z = 4 - x^2 - y^2'), flat = eq('z = 4'), T = eq('z = 2 - 2(x - 1) - 2(y - 1)'), axes = ['x', 'y', 'z'];
    expect(planFor(flat, [f])).toMatchObject({ kind: 'space', axes });
    expect(planFor(eq('z = x - 2'), [eq('f(x, y) = x y')])).toMatchObject({ kind: 'space', axes });
    expect(planFor(eq('z = x - 2'), [eq('y = x^2')]).kind).toBe('plane');
    expect(flatWay(surface(T, axes, {}, 5))).not.toBeNull();
    expect(flatWay(surface(f, axes, {}, 5))).toBeNull();
    const at = touching(f, T, axes, {}, 5);
    expect(at.length).toBe(1); at[0].forEach((v, i) => expect(v).toBeCloseTo([1, 1, 2][i], 4));
    expect(touching(f, eq('z = x'), axes, {}, 5)).toEqual([]);
  });
});

describe('calculus still to be worked out', () => {
  it('an integral with no bounds shows the curve under its ∫', () => {
    expect(toText(integrand(eq('x^3 ln(x)/3 - int x^2/3 dx'))!)).toBe('x^2/3');
    expect(integrand(eq('int_0^1 x dx'))).toBeNull();
    expect(integrand(eq('x^2 + C'))).toBeNull();
  });
  it('a sum shows its terms and the total so far', () => {
    expect(planFor(eq('sum_{n=1}^inf 1/n^2'))).toMatchObject({ kind: 'sum', axes: ['n'] });
    expect(totals(numberPicture(eq('sum_{k=1}^4 k^2')) as Sum, 20).map(t => t.total)).toEqual([1, 5, 14, 30]);
    expect(totals(numberPicture(eq('prod_{k=1}^4 k')) as Sum, 20).map(t => t.total)).toEqual([1, 2, 6, 24]);
    expect(totals(numberPicture(eq('sum_{n=0}^inf 1/2^n')) as Sum, 3).at(-1)!.total).toBe(1.875);
  });
});

describe('an answer is drawn on the problem it came from', () => {
  const cubic = parseEquation('x^3 - 3x + 1 = 0');
  it('knows a root of the problem', () => {
    expect(rootOf(parseEquation('x = 2cos(2π/9)'), cubic)).toBeCloseTo(1.532, 3);
    expect(rootOf(parseEquation('2cos(4π/9) = x'), cubic)).toBeCloseTo(0.347, 3);
  });
  it('is only for a value that works, in the same one letter', () => {
    expect(rootOf(parseEquation('x = 5'), cubic)).toBeNull();
    expect(rootOf(parseEquation('x = 5'), parseEquation('x = 5'))).toBeNull();
    expect(rootOf(parseEquation('x = 2'), parseEquation('x + y = 5'))).toBeNull();
    expect(rootOf(parseEquation('2x = 4'), parseEquation('3x = 6'))).toBeNull();
  });
});

describe('sides that run together a while', () => {
  const xs = Array.from({ length: 301 }, (_, i) => -10 + i / 15);
  it('gives the stretch with exact ends', () => {
    const f = (x: number) => Math.abs(x - 1) + Math.abs(x - 2) - 1;
    expect(stretches('x', together(f, xs), [])).toBe('1 ≤ x ≤ 2');
    expect(stretches('x', together(x => Math.abs(x) - x, xs), [])).toBe('x ≥ 0');
    expect(stretches('x', together(x => (x < 3 ? 0 : x - 3), xs), [7])).toBe('x ≤ 3 or x = 7');
  });
  it('a crossing is not a stretch', () => expect(together(x => x * x - 2, xs)).toEqual([]));
});

describe('vectors under an integral', () => {
  it('a dot product or a length has an area; a vector, or a curve nothing is said of, has none', () => {
    for (const s of ['int_0^1 ⟨t, 2⟩·⟨1, t⟩ dt', 'int_0^1 |⟨t, t^2⟩| dt']) expect(planFor(eq(s)).kind).toBe('area');
    expect(planFor(eq('int_0^1 ⟨t, 2⟩ dt')).kind).toBe('none');
    expect(planFor(eq('W = int_C F . dr')).why).toMatch(/say what the path is/);
  });
});
