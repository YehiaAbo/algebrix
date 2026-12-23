// Shift ↑ opens a whole Σ, ∏, ∫ or d/dx one level (written out, one rule); Shift ↓ closes a
// written-out sum back. A piece that can travel (across a bar, a bound) still travels first.
import { describe, it, expect } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { walk, find, Eq } from '../src/engine/ast';
import { applyMove, isErr } from '../src/engine/moves';
import { opensAs, shiftVertical } from '../src/engine/levels';
import { plugBounds } from '../src/engine/integrate';
import { aimAfter } from '../src/ui/nav';

const aimed = (e: Eq, piece: string) => { let id: string | null = null; walk(e, n => { if (!id && n.k !== 'eq' && toText(n) === piece) id = n.id; }); if (!id) throw new Error(`no ${piece} in ${toText(e)}`); return id; };
/** press Shift ↑/↓ several times, following the aim the move leaves */
const press = (src: string, piece: string, dirs: (-1 | 1)[]) => {
  let e = parseEquation(src, !src.includes('=')), sel: string | null = aimed(e, piece);
  const out: string[] = [];
  for (const d of dirs) {
    const r = shiftVertical(e, sel, d);
    if (isErr(r)) { out.push(`error: ${r.error}`); break; }
    e = r.eq; sel = r.select && find(e, r.select) ? r.select : sel;
    out.push(toText(e));
  }
  return out;
};

describe('Shift ↑ ↓ open and close', () => {
  it('a Σ writes out with ⋯, ↑ again writes one more term, ↓ folds it back', () => {
    const s = press('S = sum_(n=1)^N n^2', 'Σ_{n=1}^{N} n^2', [-1, -1, 1]);
    expect(s[0]).toMatch(/^S = 1 \+ 4 \+ 9 \+/);
    expect(s[2]).toBe('S = Σ_{n=1}^{N} n^2');
    expect(s[1].split('+').length).toBeGreaterThan(s[0].split('+').length);
  });
  it('a ∏ writes out the same way', () => {
    expect(press('P = prod_(k=1)^N k', '∏_{k=1}^{N} k', [-1])[0]).toMatch(/^P = 1·2·3/);
  });
  it('↓ on a closed Σ says it is closed', () => {
    expect(press('S = sum_(n=1)^N n^2', 'Σ_{n=1}^{N} n^2', [1])[0]).toMatch(/^error: .*closed/);
  });
  it('an integral: ↑ splits over +, then one rule per ↑ on what is left, then the bounds go in', () => {
    expect(press('y = int (x^2 + cos x) dx', '∫ (x^2 + cos(x)) dx', [-1, -1, -1])).toEqual([
      'y = ∫ x^2 dx + ∫ cos(x) dx', 'y = x^3/3 + ∫ cos(x) dx', 'y = x^3/3 + sin(x) + C']);
    const d = press('y = int_0^1 (3x^2 + 2) dx', '∫_{0}^{1} (3x^2 + 2) dx', [-1, -1, -1, -1, -1]);
    expect(d[2]).toBe('y = [x^3]_{x=0}^{1} + [2x]_{x=0}^{1}');
    expect(d[4]).not.toMatch(/\[/);
  });
  it('a derivative: the sum rule only splits, then each piece is one rule; nothing left says so', () => {
    expect(press('y = d/dx(x^3 + sin(x))', 'd/dx(x^3 + sin(x))', [-1, -1, -1, -1])).toEqual([
      'y = d/dx(x^3) + d/dx(sin(x))', 'y = 3x^2 + d/dx(sin(x))', 'y = 3x^2 + cos(x)', 'error: Nothing in here opens up any further. s tidies it.']);
  });
  it('a limit: ↑ puts the value in', () => {
    expect(press('y = lim_(x->2) (x^2 + 1)', 'lim_{x→2} (x^2 + 1)', [-1])[0]).toMatch(/2\^2 \+ 1|5/);
  });
  it('↓ on an integral or derivative says it is closed', () => {
    expect(press('y = int x^2 dx', '∫ x^2 dx', [1])[0]).toMatch(/^error: .*closed/);
  });
  it('∫∫: the inside one, its bounds, then the outside one, with the same key', () => {
    expect(press('int_0^1 int_0^1 x y dy dx', '∫_{0}^{1} ∫_{0}^{1} xy dy dx', [-1, -1])).toEqual(['∫_{0}^{1} [xy^2/2]_{y=0}^{1} dx', '∫_{0}^{1} (1^2x/2 − 0^2x/2) dx']);
  });
  it('an ∫∫ no rule opens, but round about the middle: it says to go round', () => {
    const r = shiftVertical(parseEquation('int_-inf^inf int_-inf^inf e^(-x^2-y^2) dy dx', true), null, -1);
    expect(isErr(r) && r.error).toMatch(/C p goes round/);
  });
  it('what is under the sign, aimed whole, opens the sign; a part of it does not', () => {
    expect(press('int_0^1 3x^2/2 dx', '3x^2/2', [-1, -1])).toEqual(['([x^3]_{x=0}^{1})/2', '(1^3 − 0^3)/2']);
    expect(press('y = lim_(x->2) (x^2 + 1)', 'x^2 + 1', [-1])[0]).toBe('y = 2^2 + 1');
    expect(press('y = d/dx x^3', 'x^3', [-1])[0]).toBe('y = 3x^2');
    expect(press('y = int (x^2 + 3x) dx', '3x', [-1])[0]).toMatch(/^error/);
  });
  it('with nothing aimed it opens the first sign of the line; with none there it says to aim', () => {
    const r = shiftVertical(parseEquation('y = int_0^1 x dx'), null, -1);
    expect(isErr(r) ? r.error : toText(r.eq)).toBe('y = [x^2/2]_{x=0}^{1}');
    expect(isErr(r) ? null : !!r.select).toBe(true);
    expect(isErr(shiftVertical(parseEquation('y = x + 1'), null, -1))).toBe(true);
  });
  it('a whole double integral is one key and s, the aim going along', () => {
    let e = parseEquation('int_0^1 int_x^(2x) y dy dx', true), sel: string | null = null;
    const s = () => { const r = applyMove('simplify', e, sel); if (isErr(r)) throw new Error(r.error); sel = aimAfter(e, r.eq, sel, r.select); e = r.eq; };
    const up = () => { const r = shiftVertical(e, sel, -1); if (isErr(r)) throw new Error(r.error); sel = aimAfter(e, r.eq, sel, r.select); e = r.eq; };
    up(); up(); s(); up(); up(); s();
    expect(toText(e)).toBe('1/2');
    e = parseEquation('int_2^3 int_0^(pi/4) int_1^6 r dz dtheta dr'.replace('dtheta', 'dθ'), true); sel = null;
    for (let k = 0; k < 3; k++) { up(); up(); s(); }
    expect(toText(e)).toBe('25π/8');
  });
  it('says what it will do, for the bar at the bottom', () => {
    const say = (line: string, piece: string) => { const e = parseEquation(line, !line.startsWith('y =')); return opensAs(e, aimed(e, piece)); };
    expect(say('int_0^1 x^2 dx', '∫_{0}^{1} x^2 dx')).toBe('power rule');
    expect(say('int_0^1 x^2 dx', 'x^2')).toBe('power rule');
    expect(say('int x cos(x) dx', '∫ x cos(x) dx')).toBeNull();
    expect(say('int (x + sin(x)) dx', '∫ (x + sin(x)) dx')).toBe('one ∫ for each term');
    expect(say('lim_(x->2) x^2', 'lim_{x→2} x^2')).toBe('x is 2');
    expect(say('sum_(n=1)^9 n^2', 'Σ_{n=1}^{9} n^2')).toBe('written out');
    expect(say('d/dx x^3', 'd/dx(x^3)')).toBe('one rule of it');
    expect(say('int_0^1 (x^2 + 3x) dx', 'x^2')).toBeNull();
    expect(say('y = x + 1', 'x + 1')).toBeNull();
  });
  it('a factor under a bar still travels first', () => {
    expect(press('y = 1/x^2', 'x^2', [-1])[0]).toBe('y = x^(−2)');
  });
});

describe('what comes before the rules, in a sum too', () => {
  it.each([
    ['int_0^(2pi) (sin(t)^2 + cos(t)^2 + t + cos(t)) dt', '∫_{0}^{2π} (1 + t + cos(t)) dt', 'sin² + cos² = 1'],
    ['int (3 sin(t)^2 + 3 cos(t)^2 + t) dt', '∫ (3 + t) dt', 'sin² + cos² = 1'],
    ['int (|<cos(t), t>| + t) dt', '∫ (sqrt(cos(t)^2 + t^2) + t) dt', 'the length, as a root'],
    ['int (sin(t)^2 + cos(2t)^2) dt', '∫ sin(t)^2 dt + ∫ cos(2t)^2 dt', 'one ∫ for each term'],
  ])('Shift ↑ on %s, and the bar says so', (s, out, said) => {
    const e = parseEquation(s, true), r = shiftVertical(e, null, -1);
    expect(isErr(r) ? r.error : toText(r.eq)).toBe(out);
    expect(opensAs(e, null)).toBe(said);
  });
});

describe('a product of sums under an ∫ is multiplied out first, then a rule a press', () => {
  const steps = (l: string, n: number) => { let e = parseEquation(l, true); return Array.from({ length: n }, () => { const r = shiftVertical(e, null, -1); if (isErr(r)) return r.error; e = r.eq; return toText(e); }); };
  it.each([
    ['int u^2(1 - u^2) du', '∫ (u^2 − u^4) du'], ['int (x+1)(x-2) dx', '∫ (x^2 − x − 2) dx'], ['int (x^2+1)^2 dx', '∫ (x^4 + 2x^2 + 1) dx'],
    ['int (u - a) sqrt(u) du', '∫ (u^(3/2) − a sqrt(u)) du'],
  ])('%s, and the bar says so', (l, out) => {
    expect(opensAs(parseEquation(l, true), null)).toBe('multiplied out');
    expect(steps(l, 1)).toEqual([out]);
  });
  it('to the end', () => expect(steps('int u^2(1 - u^2) du', 4)[3]).toBe('u^3/3 − u^5/5 + C'));
  it('a number comes out before, and meets the one below', () => expect(steps('(int 2w^2(w^2-4) dw)/2', 2)).toEqual(['∫ w^2(w^2 − 4) dw', '∫ (w^4 − 4w^2) dw']));
  it('not where multiplying out leaves no rule', () => expect(steps('int (x+1)e^x dx', 1)[0]).toMatch(/^No rule fits/));
});

describe('Shift ↑ on ∇, and a number under an ∫ under a number', () => {
  const steps = (l: string, n: number) => { let e = parseEquation(l, true); return Array.from({ length: n }, () => { const r = shiftVertical(e, null, -1); if (isErr(r)) return r.error; e = r.eq; return toText(e); }); };
  it('∇f is one slope for each letter, then a rule a press', () => {
    expect(opensAs(parseEquation('grad(x^2 y)', true), null)).toBe('one slope for each letter');
    expect(steps('grad(x^2 y)', 3)).toEqual(['⟨∂/∂x(x^2y), ∂/∂y(x^2y)⟩', '⟨2xy, ∂/∂y(x^2y)⟩', '⟨2xy, x^2⟩']);
  });
  it('(x/2)/2 opens in one step, and the bounds going in leave all of it aimed', () => {
    let e = parseEquation('int_0^1 (x/2)/2 dx', true);
    const open = shiftVertical(e, null, -1);
    if (isErr(open)) throw new Error(open.error);
    e = open.eq;
    expect(toText(e)).toBe('([x^2/2]_{x=0}^{1})/4');
    const put = plugBounds(e, null);
    if (isErr(put)) throw new Error(put.error);
    expect(toText(find(put.eq, put.select!)!)).toBe('(1^2/2 − 0^2/2)/4');
  });
});

describe('s never spends a press on what you could not see', () => {
  // −(sin(2t)/4) and (−sin(2t))/4 read the same
  it.each(['[t/2 - sin(2t)/4]_{t=0}^{2pi} + [t^2/2]_{t=0}^{2pi}', 'y = x/2 - sin(2x)/4'])('%s', s => {
    const first = shiftVertical(parseEquation('int_0^(2pi) (sin(t)^2 + t) dt', true), null, -1), opened = isErr(first) ? first : shiftVertical(first.eq, null, -1);
    for (const e of [parseEquation(s, true), ...(isErr(opened) ? [] : [opened.eq])]) {
      const r = applyMove('simplify', e, null);
      if (!isErr(r)) expect(toText(r.eq)).not.toBe(toText(e));
    }
  });
});
