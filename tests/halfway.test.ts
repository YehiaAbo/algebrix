// A substitution done by hand: b names the inside, then dx and what is left of x follow (engine/halfway.ts).
import { afterEach, describe, expect, it } from 'vitest';
import { Eq, LETS, Node, walk } from '../src/engine/ast';
import { nameIt } from '../src/engine/general';
import { newD, restIn } from '../src/engine/halfway';
import { intStep } from '../src/engine/integrate';
import { CheckedResult, isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const E = (s: string) => parseEquation(s, true);
const at = (e: Eq, t: string) => { let id = ''; walk(e, n => { if (!id && n.k !== 'eq' && toText(n) === t) id = n.id; }); if (!id) throw new Error(`no ${t} in ${toText(e)}`); return id; };
const say = (r: CheckedResult) => (isErr(r) ? `no: ${r.error}` : toText(r.eq));
/** b on a piece, named u */
function named(s: string, piece: string, u = 'u'): Eq {
  const e = E(s), r = nameIt(e, at(e, piece), u);
  if ('error' in r) throw new Error(r.error);
  const [w, g] = r.def.lhs.k === 'sym' ? [r.def.lhs.name, r.def.rhs as Node] : ['', r.def.rhs];
  LETS.set(w, g);
  return r.step.eq;
}
afterEach(() => LETS.clear());

describe('b, then dx, then what is left of x', () => {
  it.each([
    // the slope is there: nothing is left
    ['int x e^(x^2) dx', 'x^2', '∫ e^u/2 du', null],
    ['int cos(x) sin(x)^3 dx', 'sin(x)', '∫ u^3 du', null],
    ['int e^(a x) dx', 'ax', '∫ e^u/a du', null],
    // some x is left: x = u − 1, or x² = u − 1 where it is only squares
    ['int x sqrt(x + 1) dx', 'x + 1', '∫ x sqrt(u) du', '∫ (u − 1) sqrt(u) du'],
    ['int x/(2 x + 3)^2 dx', '2x + 3', '∫ x/(2u^2) du', '∫ (u − 3)/(4u^2) du'],
    ['int x^3 sqrt(x^2 + 1) dx', 'x^2 + 1', '∫ x^2 sqrt(u)/2 du', '∫ ((u − 1) sqrt(u))/2 du'],
    ['int x^5/(x^2 + 1) dx', 'x^2 + 1', '∫ x^4/(2u) du', '∫ (u − 1)^2/(2u) du'],
  ])('%s, u = %s', (s, piece, d, rest) => {
    const r = newD(named(s, piece), null);
    expect(say(r)).toBe(d);
    if (isErr(r)) return;
    const q = restIn(r.eq, null);
    if (rest) expect(say(q)).toBe(rest); else expect(say(q)).toMatch(/^no: Nothing/);
  });

  it('says dx as you would write it', () => {
    const r = newD(named('int x e^(x^2) dx', 'x^2'), null);
    expect(isErr(r) ? '' : r.label).toBe('dx = du/(2x)');
  });

  it('between bounds, the ends come along and nothing of x stays', () => {
    expect(say(newD(named('int_0^1 x e^(x^2) dx', 'x^2'), null))).toBe('∫_{0}^{1} e^u/2 du');
    expect(say(newD(named('int_0^3 x sqrt(x + 1) dx', 'x + 1'), null))).toBe('∫_{1}^{4} (u − 1) sqrt(u) du');
  });

  it('x that u can not write is said, not guessed: x = √(u − 1) is wrong for negative x', () => {
    const r = newD(named('int x^2 sqrt(x^2 + 1) dx', 'x^2 + 1'), null);
    expect(say(r)).toBe('∫ x sqrt(u)/2 du');
    if (!isErr(r)) expect(say(restIn(r.eq, null))).toMatch(/^no: Some x is left/);
  });

  it('an integral all in one letter has nothing to do here', () => {
    expect(say(newD(E('int x e^x dx'), null))).toMatch(/^no: /);
    expect(say(restIn(E('int x e^x dx'), null))).toMatch(/^no: /);
  });
});

describe('naming what stands under the d', () => {
  it('d(u) is du, and the rules go on in u', () => {
    const e = named('int sqrt(x^2 + 1) d(x^2 + 1)', 'x^2 + 1');
    expect(toText(e)).toBe('∫ sqrt(u) du');
    expect(say(intStep(e, null))).toBe('2u^(3/2)/3 + C');
  });
  it('some x left beside it is said the same way as after dx', () => {
    const e = named('int x^2 sqrt(x^2 + 1) d(x^2 + 1)', 'x^2 + 1');
    expect(toText(e)).toBe('∫ x^2 sqrt(u) du');
    expect(say(restIn(e, null))).toBe('∫ (u − 1) sqrt(u) du');
  });
});
