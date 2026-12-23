// An ∫ or a Σ inside another, pushed out and back (user, 2026-12-23: "you can bring it in but if you click the key to make
// it do the opposite it just switches the integral, you should always be able to go back like that").
import { describe, expect, it } from 'vitest';
import { Eq, children, evaluate, find, walk } from '../src/engine/ast';
import { shiftSideways, shiftVertical } from '../src/engine/levels';
import { applyMove, isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { ungroup } from '../src/engine/select';

type Way = '←' | '→' | '↑' | '↓';
const push = (e: Eq, id: string, way: Way) => (way === '←' || way === '→' ? shiftSideways(e, id, way === '←' ? -1 : 1) : shiftVertical(e, id, way === '↑' ? -1 : 1));
const at = (e: Eq, piece: string) => { let id = ''; walk(e, n => { for (const c of children(n)) if (!id && toText(c) === piece) id = c.id; }); if (!id) throw new Error(`no ${piece} in ${toText(e)}`); return id; };
const pushed = (src: string, piece: string, way: Way) => { const e = parseEquation(src, true), r = push(e, at(e, piece), way); return isErr(r) ? `!! ${r.error}` : toText(ungroup(r.eq)); };
const X = '∫_{0}^{∞} e^(−x^2) dx', Y = '∫_{0}^{∞} e^(−y^2) dy';

describe('out of the integral it stands in', () => {
  it.each([
    // what went in comes out, on the side it is pushed to
    [`int_0^inf (int_0^inf e^(-x^2) dx) e^(-y^2) dy`, X, '←', `${X} ${Y}`], [`int_0^inf e^(-y^2) int_0^inf e^(-x^2) dx dy`, X, '→', `${Y} ${X}`],
    // what holds only the outer letter stays behind
    ['int_0^1 int_0^2 x y^2 dy dx', '∫_{0}^{2} xy^2 dy', '←', '∫_{0}^{2} y^2 dy ∫_{0}^{1} x dx'], ['int_0^1 int_0^2 -x/y dy dx', '∫_{0}^{2} −x/y dy', '←', '!!'], ['int_0^1 int_1^2 (3x)/(y sqrt(x+1)) dy dx', '∫_{1}^{2} 3x/(y sqrt(x + 1)) dy', '←', '∫_{1}^{2} 3/y dy ∫_{0}^{1} x/sqrt(x + 1) dx'],
    ['int_0^inf int_0^inf e^(-(x^2+y^2)) dx dy', '∫_{0}^{∞} e^(−(x^2 + y^2)) dx', '←', `${X} ${Y}`], ['int_0^1 int_0^2 x e^(x y + y) dx dy', '∫_{0}^{2} xe^(xy + y) dx', '←', '∫_{0}^{2} ∫_{0}^{1} xe^(xy + y) dy dx'],
    ['sum_{n=1}^9 sum_{m=1}^4 n m', 'Σ_{m=1}^{4} nm', '←', '(Σ_{m=1}^{4} m) Σ_{n=1}^{9} n'], ['5 int_0^1 int_0^2 x^2 dx dy', '∫_{0}^{2} x^2 dx', '←', '5 ∫_{0}^{2} x^2 dx ∫_{0}^{1} 1 dy'],
    // held by both letters: the two change places, and a region is cut the other way
    ['int_0^1 int_0^2 e^(x y) dy dx', '∫_{0}^{2} e^(xy) dy', '←', '∫_{0}^{2} ∫_{0}^{1} e^(xy) dx dy'], ['int_0^1 int_x^1 e^(y^2) dy dx', '∫_{x}^{1} e^(y^2) dy', '←', '∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy'],
    ['int_0^3 int_0^x int_0^y x y z dz dy dx', '∫_{0}^{x} ∫_{0}^{y} xyz dz dy', '←', '∫_{0}^{3} ∫_{y}^{3} ∫_{0}^{y} xyz dz dx dy'],
    // the outer one goes in past the other
    ['int_0^1 int_0^2 e^(x y) dy dx', '∫_{0}^{1} ∫_{0}^{2} e^(xy) dy dx', '→', '∫_{0}^{2} ∫_{0}^{1} e^(xy) dx dy'], ['sum_{n=0}^9 int_0^1 x^n dx', 'Σ_{n=0}^{9} ∫_{0}^{1} x^n dx', '→', '∫_{0}^{1} Σ_{n=0}^{9} x^n dx'], ['int_0^1 int_x^1 e^(y^2) dy dx', '∫_{0}^{1} ∫_{x}^{1} e^(y^2) dy dx', '→', '∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy'],
    ['sum_{n=1}^5 int_0^n t dt', '∫_{0}^{n} t dt', '←', '!!'],
  ] as [string, string, Way, string][])('%s: %s %s', (src, piece, way, want) => { const got = pushed(src, piece, way); if (want === '!!') expect(got).toMatch(/^!!/); else expect(got).toBe(want); });
});

describe('the opposite push is the way back', () => {
  it.each([
    [`(int_0^inf e^(-x^2) dx)(int_0^inf e^(-y^2) dy)`, X, '→'], [`(int_0^inf e^(-x^2) dx)(int_0^inf e^(-y^2) dy)`, Y, '←'], ['(sum_{n=1}^4 n) int_0^1 x dx', 'Σ_{n=1}^{4} n', '→'], ['x int_0^1 y^2 dy', 'x', '→'], ['x int_0^1 1 dy', 'x', '→'],
    ['int_0^1 int_0^2 e^(x y) dy dx', '∫_{0}^{2} e^(xy) dy', '←'], ['int_0^1 int_x^1 e^(y^2) dy dx', '∫_{x}^{1} e^(y^2) dy', '←'], ['sum_{n=0}^9 int_0^1 x^n dx', '∫_{0}^{1} x^n dx', '←'],
    ['y = int_0^x e^(-t^2) dt', 'x', '↓'], ['int_1^2 ln(x) dx', '1', '↑'], ['y = e^(2x)', '2', '←'], ['y = e^(2x)', 'x', '→'], ['y = e^x e^2', 'e^x', '→'], ['y = x^2 x^3', 'x^3', '←'], ['y = 2 sqrt(x)', '2', '→'],
  ] as [string, string, Way][])('%s: %s %s', (src, piece, way) => {
    const e = parseEquation(src, true), a = push(e, at(e, piece), way);
    if (isErr(a)) throw new Error(a.error);
    const e2 = ungroup(a.eq); expect(a.select && find(e2, a.select)).toBeTruthy(); expect(toText(e2)).not.toBe(toText(e));
    const b = push(e2, a.select!, ({ '←': '→', '→': '←', '↑': '↓', '↓': '↑' } as const)[way]);
    if (isErr(b)) throw new Error(b.error);
    expect(toText(ungroup(b.eq))).toBe(toText(e));
  });
});

describe('what has something after it shows where it ends', () => {
  it.each([['(sum_{n=1}^3 n) x', '(Σ_{n=1}^{3} n)x'], ['int_0^1 (int_0^2 y^2 dy) x dx', '∫_{0}^{1} (∫_{0}^{2} y^2 dy)x dx'], ['(lim x->0 cos(x)) y', '(lim_{x→0} cos(x))y'], ['(d/dx x^2) x', '(d/dx(x^2))x'], ['(int_0^2 y dy)(int_0^1 x dx)', '∫_{0}^{2} y dy ∫_{0}^{1} x dx']])('%s is read back as it was', (src, want) => {
    const e = parseEquation(src, true), t = toText(e), back = parseEquation(t, true), env = { x: 1.7, y: 0.6 };
    expect(t).toBe(want); expect(toText(back)).toBe(want); expect(evaluate(back.lhs, env)).toBeCloseTo(evaluate(e.lhs, env), 9);
  });
});

it('a square comes out of a root as what it is the square of only where that is at least 0', () => {
  const out = (s: string, p: string) => { const e = parseEquation(s), r = applyMove('slideL', e, at(e, p)); return isErr(r) ? r.error : toText(r.eq); };
  expect(out('y = sqrt(2^2 x)', '2^2')).toBe('y = 2 sqrt(x)');
  expect(out('y = sqrt(x^2 z)', 'x^2')).toBe('y = sqrt(x^2) sqrt(z)');
});
