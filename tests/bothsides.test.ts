// d/dv of both sides: implicit slopes, second ones, constants held still, related rates.
import { describe, expect, it } from 'vitest';
import { Eq } from '../src/engine/ast';
import { bothSides, finishCalc, heldStill } from '../src/engine/calcmoves';
import { bothVar, differentialsBoth, ratesChain } from '../src/engine/general';
import { movingIn } from '../src/engine/halfway';
import { isErr } from '../src/engine/moves';
import { parseEquation as ex } from '../src/engine/parse';
import { toText } from '../src/engine/print';

describe('d/dx of both sides, by hand', () => {
  const step = (e: Eq, v = 'x', held?: string[]) => { const r = bothSides(e, v, held); if (isErr(r)) throw new Error(r.error); return finishCalc(r.eq).steps.at(-1)!.eq; };
  it('twice: y′ changes with x too, so its slope is y″', () => {
    const once = step(ex('x^2 + y^2 = 25'));
    expect(toText(once)).toBe('2x + 2yy′ = 0');
    expect(toText(step(once))).toBe('2 + 2(y′y′ + yy″) = 0');
    expect(toText(step(ex("y'' = x")))).toBe('y‴ = 1');
  });
  it('the constants of a curve are held still, unless that leaves nothing to change', () => {
    expect(toText(step(ex('x^2/a^2 + y^2/b^2 = 1')))).toBe('2x/(a^2) + 2yy′/(b^2) = 0');
    expect(heldStill(ex('a^2 + b^2 = c^2'), 'a')).toEqual([]);
    expect(toText(step(ex('y = a x^2'), 'x', []))).toBe('y′ = x^2a′ + 2ax');
  });
  it('related rates: every letter changes with t', () => {
    const r = ratesChain(ex('V = π r^2 h'));
    if (!Array.isArray(r)) throw new Error(r.error);
    expect(toText(r[1].eq)).toBe('dV/dt = 2πrh dr/dt + πr^2 dh/dt');
  });
  it('an equation solved by particular values has no slopes to compare; an identity and a curve do', () => {
    const no = bothSides(ex('x^2 = 4'), 'x');
    expect(isErr(no) && no.error).toMatch(/only at some x.*write y = x\^2 − 4\./);
    expect(isErr(bothSides(ex('x^2 + 4x - 5 = 0'), 'x'))).toBe(true);
    for (const s of ['(x + 1)^2 = x^2 + 2x + 1', 'sin(2x) = 2 sin(x) cos(x)', 'y = x^2', 'x^2 + y^2 = 25', 'f(x)^2 = x']) expect(isErr(bothSides(ex(s), 'x')), s).toBe(false);
  });
  it('and no differentials either: eˣ = 3x, x₁ = 2 (u = x² and a curve have them)', () => {
    for (const s of ['e^x = 3x', 'x_1 = 2', 'x^2 = 4']) expect(isErr(differentialsBoth(ex(s))), s).toBe(true);
    for (const s of ['u = x^2', 'x^2 + y^2 = 25']) expect(isErr(differentialsBoth(ex(s))), s).toBe(false);
  });
  it('V = πr²h is differentiated by r, not by V', () => expect(bothVar(ex('V = π r^2 h'), null)).toBe('r'));
});

describe('the differential of a rule is its name\'s: C k on f(x, y) = …', () => {
  it.each([
    ['f(x, y) = x y', 'df = y dx + x dy'],
    ['f(x) = x^2', 'df = 2x dx'],
    ['V(r, h) = pi r^2 h', 'dV = 2πrh dr + πr^2 dh'],
    ['x(t) = cos(t)', 'dx = −sin(t) dt'],
    // it changes with its own letters: a is held still
    ['f(x) = a x^2', 'df = 2ax dx'],
    // no rule, nothing held still
    ['z = a x', 'dz = x da + a dx'],
  ])('%s', (s, out) => { const r = differentialsBoth(ex(s)); expect(isErr(r) ? r.error : toText(r.eq)).toBe(out); });
});

describe('along a name made in an integral, only its letter and the one it runs over change', () => {
  const d = (def: string, ...lines: string[]) => { const r = differentialsBoth(ex(def), movingIn(ex(def), lines.map(l => ex(l, true)))); return isErr(r) ? r.error : toText(r.eq); };
  it('u = x² + a² in ∫ … dx, before and after the dx has gone over', () => {
    expect(d('u = x^2 + a^2', 'int x/u dx')).toBe('du = 2x dx');
    expect(d('u = a x^2', 'int cos(u)/(2a) du')).toBe('du = 2ax dx');
    // the integral runs over r, though x is there too
    expect(d('u = r^2 + x^2', 'int r e^u dr')).toBe('du = 2r dr');
  });
  it('with no integral there, any letter may', () => expect(d('u = a x^2', 'y = 3x')).toBe('du = x^2 da + 2ax dx'));
});
