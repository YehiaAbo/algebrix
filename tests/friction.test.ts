// What annoyed on the way through real problems, held to its fix (playtest/FRICTION.md).
import { describe, expect, it } from 'vitest';
import { type Eq, walk } from '../src/engine/ast';
import { calcVars } from '../src/engine/calcmoves';
import { formsFor } from '../src/engine/forms';
import { givenMoves, worthBy } from '../src/engine/givens';
import { shiftVertical } from '../src/engine/levels';
import { expLog, lhopital } from '../src/engine/limits';
import { applyMove, isErr, type CheckedResult } from '../src/engine/moves';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { groundOf } from '../src/engine/signs';

const E = (s: string) => parseEquation(s, true);
const at = (e: Eq, t: string) => { let id = ''; walk(e, n => { if (!id && n.k !== 'eq' && toText(n) === t) id = n.id; }); expect(id, `${t} in ${toText(e)}`).not.toBe(''); return id; };
const line = (r: CheckedResult) => (isErr(r) ? r.error : toText(r.eq));

describe('multiplied out, with fractions in it', () => {
  it.each([
    ['(x + 1/x)^3', 'x^3 + 3x + 3/x + 1/(x^3)'], ['(x + 1/x)^2', 'x^2 + 2 + 1/(x^2)'], ['(1 + 1/n)^2', '1 + 2/n + 1/(n^2)'], ['(x - 2/x)^4', 'x^4 − 8x^2 + 24 − 32/(x^2) + 16/(x^4)'],
    ['(sqrt(x) + 1/sqrt(x))^2', 'x + 2 + 1/x'], ['(x + 1/y)(y + 1/x)', 'xy + 2 + 1/(xy)'], ['(1/x + 1/y)^2', '1/(x^2) + 2/(yx) + 1/(y^2)'], ['(x + 1)^2/(x + 3)', '(x^2 + 2x + 1)/(x + 3)'],
  ])('%s', (s, want) => { const e = E(s); expect(toText(formsFor(e, e.lhs.id).find(f => f.name === 'expanded')!.eq)).toBe(want); });
});

describe('the line a derivation began with still holds', () => {
  const facts = [E('x + 1/x = 3')], by = (l: string, piece: string, form: string) => { const e = E(l), r = worthBy(e, at(e, piece), parseExpr(form), facts); return r ? toText(r.step.eq) : null; };
  it('a piece as what it is worth by it', () => {
    expect(by('x^3 + 3x + 3/x + 1/x^3 = 27', 'x^3 + 3x + 3/x + 1/(x^3)', '18 + 9')).toBe('18 + 9 = 27');
    expect(by('y = 5(x + 1/x)', 'x + 1/x', '3')).toBe('y = 5·3');
    expect(by('x^2 + 1/x^2 = y', 'x^2 + 1/(x^2)', '7')).toBe('7 = y');
    expect(by('x^2 + 1/x^2 = y', 'x^2 + 1/(x^2)', '8')).toBeNull();
    expect(by('x^2 + 1/x^3 = y', 'x^2 + 1/(x^3)', '7')).toBeNull();
  });
  it('and ; writes a piece with it', () => { const e = E('3x + 3/x = y'); expect(givenMoves(e, facts, e.lhs.id).map(m => toText(m.step.eq))).toContain('3(x + 1/x) = y'); });
});

describe('limits and integrals, the step a person takes next', () => {
  it("L'Hôpital reads (1/u) ln(1 + u) as the fraction it is", () => {
    expect(line(lhopital(E('lim_(u->0) (1/u) ln(1 + u)'), null))).toBe('lim_{u→0} d/du(ln(1 + u))');
    const e = E('lim_(u->0) (1 + u)^(1/u)'), r = expLog(e, null);
    expect(line(r)).toBe('e^(lim_{u→0} ln(1 + u)/u)');
    expect(!isErr(r) && r.select, 'the limit is what is left to do').toBeTruthy();
  });
  it('⇧↑ opens the derivative inside a limit first', () => expect(line(shiftVertical(E('lim_(u->0) d/du(ln(1 + u))'), null, -1))).toBe('lim_{u→0} 1/(1 + u)'));
  it('a sum with none of the letter in it comes out of an ∫ whole', () => {
    expect(line(shiftVertical(E('int_0^(pi/2) (1/4 - 0) dt'), null, -1))).toBe('[t(1/4 − 0)]_{t=0}^{π/2}');
    expect(line(shiftVertical(E('int_0^1 (x + 1) dx'), null, -1))).toBe('∫_{0}^{1} x dx + ∫_{0}^{1} 1 dx');
  });
  it('+ C is not a letter to go along', () => {
    expect(calcVars(E('t/2 + sin(2t)/4 + C'))).toEqual(['t']);
    expect(groundOf(E('t/2 + sin(2t)/4 + C'))!.vs).toEqual(['t']);
    expect(groundOf(E('C^2 + 1'))!.vs).toEqual(['C']);
  });
  it('⇧↑ on what is all worked out says what comes next', () => {
    const e = E('(2π(0 + 1))/2 = y');
    expect(line(shiftVertical(e, e.lhs.id, -1))).toBe('Nothing in here opens up any further. s tidies it.');
  });
  it('1/(xy) and 1/(yx) are like terms', () => expect(line(applyMove('simplify', E('1/(x y) + 1/(y x)'), 'eq'))).toMatch(/^2\/\((xy|yx)\)$/));
});
