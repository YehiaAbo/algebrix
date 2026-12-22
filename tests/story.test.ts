// The pictures C plays (src/story/): strips keep what they hold however they are measured, every kind of
// calculus has a picture, and each one's moves say what they do and draw at every moment.
import { describe, expect, it, beforeAll } from 'vitest';
import { parseEquation as read } from '../src/engine/parse';
import { between, cut, remeasure, stretch } from '../src/story/strips';
import { sceneFor } from '../src/story/pick';
import { traced } from '../src/story/relation';
import { apart, gone } from '../src/story/flat';
import { byParts, uSub } from '../src/engine/integrate';
import { isErr } from '../src/engine/moves';

const parseEquation = (s: string) => read(s, true);
const holds = (s: { at: number[]; up: number[] }) => s.up.map((y, i) => y * Math.abs(s.at[i + 1] - s.at[i]));

describe('strips', () => {
  it('each strip keeps what it holds, all the way along u', () => {
    const a = cut(x => 2 * x * Math.exp(x * x), 0, 1.5, 26), b = remeasure(a, x => x * x, 0, 1.5);
    for (const t of [0, 0.2, 0.5, 0.9, 1]) holds(between(a, b, t)).forEach((h, i) => expect(h).toBeCloseTo(holds(a)[i], 9));
    // the last one ends where u does
    expect(b.at[0]).toBeCloseTo(0); expect(b.at[26]).toBeCloseTo(1);
  });
  it('an antiderivative is shown where its area closes by itself', () => {
    const [a, b] = stretch(x => x * Math.cos(x), [Math.sin, x => x], [x => x])!;
    expect(a).toBeCloseTo(0, 6); expect(b).toBeCloseTo(Math.PI / 2, 6);
    const half = stretch(x => Math.sqrt(9 - x * x))!;
    expect(half[0]).toBeCloseTo(-3, 3); expect(half[1]).toBeCloseTo(3, 3);
  });
});

describe('along a curve', () => {
  it('a circle comes back to where it began; every point is on it', () => {
    const f = (x: number, y: number) => x * x + y * y - 25, { path, closed } = traced(f, [5, 0], 0.1, () => true);
    expect(closed).toBe(true);
    for (const p of path) expect(Math.abs(f(...p))).toBeLessThan(1e-6);
  });
  it('one that crosses itself is followed straight through, round its loop and out again', () => {
    const { path, closed } = traced((x, y) => x ** 3 + y ** 3 - 6 * x * y, [3, 3], 0.06, p => Math.hypot(...p) < 6);
    expect(closed).toBe(false);
    expect(Math.min(...path.map(p => p[0]))).toBeLessThan(-3);
    expect(Math.min(...path.map(p => p[1]))).toBeLessThan(-3);
    expect(path.some(p => p[0] > 3 && p[1] > 2)).toBe(true);
  });
});

describe('A as three moves, P D P⁻¹', () => {
  const by = (A: number[][], [x, y]: number[]) => A.map(r => r[0] * x + r[1] * y);
  it('its own directions land on the axes, are stretched along them, and end where A takes them', () => {
    for (const [A, own] of [[[[2, 1], [1, 2]], [[1, 1], [1, -1]]], [[[-1, 3], [0, 2]], [[1, 0], [1, 1]]], [[[1, 2], [2, 4]], [[1, 2], [2, -1]]]] as [number[][], number[][]][]) {
      const s = apart(A)!, [, , back, long, end] = s.map(x => x.at);
      for (const M of [back, long]) for (const v of own) expect(Math.min(...by(M, v).map(Math.abs))).toBeCloseTo(0, 9);
      expect(back[0][0] * back[1][1] - back[0][1] * back[1][0], 'turned, not flipped').toBeGreaterThan(0);
      expect(end).toEqual(A);
    }
  });
  it('what a flattening one takes to 0', () => { const v = gone([[1, 2], [2, 4]])!; expect(v[0] + 2 * v[1]).toBeCloseTo(0, 9); expect(gone([[2, 1], [1, 2]])).toBeNull(); });
  it('a turn, a shear and a plain stretch have no such picture', () => { for (const A of [[[0, -1], [1, 0]], [[1, 1], [0, 1]], [[2, 0], [0, 2]]]) expect(apart(A)).toBeNull(); });
});

/** a canvas that only counts what is drawn, and minds a point that is not a number */
let drawn = 0, bad = 0;
const pen = () => new Proxy({ canvas: null, globalAlpha: 1, lineWidth: 1, measureText: () => ({ width: 10 }), createLinearGradient: () => ({ addColorStop() {} }) } as Record<string, unknown>, {
  get: (o, k: string) => (k in o ? o[k] : (...xs: unknown[]) => { if (['lineTo', 'moveTo', 'arc', 'fillText', 'rect'].includes(k)) { drawn++; if (xs.some(x => typeof x === 'number' && !Number.isFinite(x))) bad++; } }),
  set: (o, k: string, v) => { if (typeof v === 'number' && !Number.isFinite(v)) bad++; o[k] = v; return true; },
}) as unknown as CanvasRenderingContext2D;
beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.matchMedia ??= () => ({ matches: false });
  g.document ??= { documentElement: { className: '', dataset: {} }, body: { className: '' } };
  g.getComputedStyle ??= () => ({ getPropertyValue: () => '#888888' });
});

const SECTIONS: [string, string, string[]][] = [
  ['Integrals', 'int x cos(x) dx', ['g']], ['Integrals', 'int_0^2 x^2 dx', ['i', 'r', 'v', 'y']], ['Integrals', 'int_{-1}^{1} x^3 dx', ['i']], ['Integrals', 'x^3 - 3x', ['i', 'a']], ['Integrals', 'int 1/x dx', ['i']], ['Integrals', 'int_0^∞ e^(-x) dx', ['i']],
  ['Derivatives', 'x^3 - 3x', ['d', 'm', 'l']], ['Derivatives', 'y = x^2', ['d', 'l']], ['Derivatives', 'd/dx(x^2 sin(x))', ['d', 'h']], ['Derivatives', 'd/dx(1/x)', ['d']], ['Derivatives', 'ln(x)', ['d', 'm']], ['Derivatives', 'u = x^2 + 1', ['k']],
  ['Derivatives', 'x^2 + y^2 = 25', ['d', 't', 'k', 'l']], ['Derivatives', 'x^2 + y^2 = 1/100', ['d']], ['Derivatives', 'x^3 + y^3 = 6x y', ['d', 't', 'k']], ['Derivatives', 'V = π r^2 h', ['d', 't', 'k']], ['Derivatives', 'P V = n R T', ['d', 't', 'k']], ['Derivatives', 'x + y = 10', ['d', 't']], ['Derivatives', 'ln(x) + ln(y) = 3', ['d', 't', 'k']],
  ['Limits', 'lim x->0 sin(x)/x', ['p', 'l', 't']], ['Limits', 'lim x->∞ (3x^2+1)/(x^2+5x)', ['l', 'h', 't']], ['Limits', 'lim x->0 1/x', ['p']],
  ['Sums', 'sum_{n=1}^∞ 1/2^n', ['k', 'x', 'm']], ['Sums', 'sum_{k=1}^{9} k', ['k', 'x']], ['Sums', 'sum_{k=1}^{n} k', ['k', 'x']], ['Sums', 'sum_{k=0}^{n} r^k', ['k']], ['Sums', 'sin(x)', ['t']], ['Sums', 'ln(x)', ['t']],
  ['Derivatives', 'x^2 y + y^3 - 3y', ['d', 'n', 'm', 'p']], ['Integrals', 'x^2 y + y^3 - 3y', ['a']],
  ['Derivatives', 'z = 4 - x^2 - y^2', ['d', 'n', 'm', 'p']], ['Integrals', 'z = 4 - x^2 - y^2', ['a']],
  ['Derivatives', 'z = ln(x) + 1/y', ['d', 'n', 'm', 'p']], ['Integrals', 'z = ln(x) + 1/y', ['a']], ['Products', 'prod_{k=1}^{8} k/(k + 1)', ['k']],
  ['Differential equations', "y' = x y", ['s', 'f']], ['Differential equations', "y'' + y = 0", ['r', 'g']], ['Differential equations', "y'' + 2y' + 5y = 0", ['g']], ['Differential equations', 'dy/dx = x/y', ['s']], ['Differential equations', 'y dy = x dx', ['i']],
  ['Vectors', '(-y, x, 0)', ['v', 'w']], ['Vectors', '(x, y)', ['v', 'w']],
  ...['<cos(t), sin(t)>', '<cos(t), sin(t), t/3>', '<t, t^2>', '<t, t^2, t^3>', '<1, 3> + t<2, -1>', '<a cos(t), b sin(t)>', '<ln(t), 1/t>', 'r(t) = <e^t, t>'].map((s): [string, string, string[]] => ['Vectors', s, ['d', 's', 'u', 'a', 't', 'k', 'i', 'b', 'l']]),
  ['Vectors', '<3, 4>', ['n', 'u', 'a', 'o', 'p']], ['Vectors', '<1, 2, 2>', ['n', 'u', 'a', 'o', 'p', 'x']], ['Vectors', '<-1, 0, 0>', ['n', 'a', 'x']],
  ['Derivatives', 'd/dt <cos(t), t^2>', ['d']], ['Derivatives', 'd/dt d/dt <cos(t), t^2>', ['d']], ['Integrals', 'int_0^π |d/dt <cos(t), sin(t), t>| dt', ['i']], ['Integrals', 'int <cos(t), t> dt', ['i']], ['Limits', 'lim t->0 <sin(t)/t, t>', ['p']],
  ['Matrices', '[1 2 | 5; 3 4 | 6]', ['r', 's', 'k']], ['Matrices', '[2 1; 1 2]', ['d', 'i', 'v', 't', 'r', 'p', 'n']], ['Matrices', '[-1 3; 0 2]', ['p']], ['Matrices', '[1 2; 2 4]', ['n', 'p']], ['Matrices', 'A = [2 1; 1 2]', ['d', 'i']], ['Matrices', '[1 2 1 | 8; 2 1 3 | 13; 1 1 1 | 6]', ['r', 's']], ['Matrices', '[1 2 | 5; 2 4 | 10]', ['r']],
];
describe('a picture for every section of C', () => {
  for (const [section, src, keys] of SECTIONS) it(`${section}: ${src}`, () => {
    const eq = parseEquation(src), v = src.includes('n=') ? 'n' : 'x', base = sceneFor(section, eq, null, v, null);
    expect(base, 'a picture').toBeTruthy();
    for (const m of [null, ...keys.map(key => ({ key, label: key === 'd' ? 'power rule' : key }))]) {
      const s = sceneFor(section, eq, null, v, m)!;
      expect(s, m?.key).toBeTruthy();
      for (const [i, t] of [[0, 0], [0.4, 0], [1, 0], [1, 0.3], [1, 0.7], [1, 1]]) { drawn = bad = 0; s.draw(pen(), 280, 150, t, i); if (i === 1) expect(drawn).toBeGreaterThan(3); expect(bad, `${m?.key} at ${i}, ${t}`).toBe(0); }
    }
  });
  it('by parts, u-substitution and x = 3 sin θ are told along what they use', () => {
    const e = parseEquation('int x cos(x) dx'), b = byParts(e, null);
    if (isErr(b)) throw new Error(b.error);
    expect(sceneFor('Integrals', e, null, 'x', { key: 'b', label: b.label, rule: b.rule, eq: b.eq })!.say).toContain('box');
    const s = parseEquation('int 2x e^(x^2) dx'), u = uSub(s, null).move;
    if (isErr(u)) throw new Error(u.error);
    expect(sceneFor('Integrals', s, null, 'x', { key: 'u', label: u.label, rule: u.rule, eq: u.eq })!.say).toContain('along u');
    expect(sceneFor('Integrals', parseEquation('int sqrt(9 - x^2) dx'), null, 'x', { key: 't', label: 'x = 3sin(θ)' })!.say).toContain('along θ');
  });
  it('a field and a path on two lines, or one of them typed: the path is walked in the field', () => {
    const F = parseEquation('<-y, x>'), r = parseEquation('<cos(t), sin(t)>'), f = parseEquation('x^2 + y'), T = parseEquation;
    const draws = (s: ReturnType<typeof sceneFor>, says: RegExp) => { expect(s!.say).toMatch(says); for (const t of [0, 0.5, 1]) { drawn = bad = 0; s!.draw(pen(), 280, 150, t, 1); expect(drawn).toBeGreaterThan(20); expect(bad).toBe(0); } };
    draws(sceneFor('Vectors', F, null, null, { key: 'a', label: 'work' }, [r]), /field/);
    draws(sceneFor('Vectors', r, null, null, { key: 'w', label: 'work' }, [F]), /field/);
    draws(sceneFor('Vectors', r, null, null, { key: 'w', label: 'added up' }, [f]), /wall/);
    draws(sceneFor('Integrals', f, null, null, { key: 'w', label: 'added up' }, [r]), /wall/);
    draws(sceneFor('Vectors', F, null, null, { key: 'a', label: 'work', typed: 'cos(t), sin(t), 0, 2π', eq: T('int_0^{2π} <-sin(t), cos(t)>*d/dt(<cos(t), sin(t)>) dt') }, []), /field/);
    draws(sceneFor('Vectors', parseEquation('<2x y, x^2 + 1>'), null, null, { key: 'p', label: 'f' }, []), /heights/);
  });
  it('∫ over C: its field, then the path in it, then as much of it as goes the path’s way', () => {
    const I = parseEquation('int_C F . dr'), h = parseEquation('oint_C x ds'), F = parseEquation('F(x, y) = <-y, x>'), r = parseEquation('r(t) = <cos(t), 2 sin(t)>');
    const draws = (e: typeof I, work: (typeof I)[]) => { const s = sceneFor('Integrals', e, null, null, { key: 'p', label: 'the path put in' }, work); if (!s) return null; for (const t of [0, 0.5, 1]) { drawn = bad = 0; s.draw(pen(), 280, 150, t, 1); expect(drawn).toBeGreaterThan(20); expect(bad).toBe(0); } return s.say; };
    expect(draws(I, [])).toBeNull(); expect(draws(I, [F])).not.toBeNull(); expect(draws(I, [r])).not.toBeNull();
    expect(draws(I, [F, r])).toMatch(/field/); expect(draws(h, [r])).toMatch(/wall/);
  });
  it('a picture that makes no sense here is no picture, and never an error', () => {
    for (const src of ['int a^x b dx', 'x + y + z', '[a b; c d]', 'lim x->a f(x)', 'sum_{n=1}^{N} a_n']) for (const [section] of SECTIONS) expect(() => sceneFor(section, parseEquation(src), null, 'x', null)).not.toThrow();
  });
});
