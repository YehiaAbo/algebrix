// ∂z/∂x and ∂z/∂y of an equation z is hidden in: z changes, the other letters are held still
import { describe, expect, it } from 'vitest';
import { hiddenHeight, slopeOfHeight, derivStep, hasDeriv } from '../src/engine/calcmoves';
import { isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText as text } from '../src/engine/print';
import { symbols } from '../src/engine/ast';

const E = (s: string) => parseEquation(s, true);
const worked = (s: string, v: string) => {
  let r = slopeOfHeight(E(s), v); if (isErr(r)) throw new Error(r.error);
  let e = r.eq;
  for (let i = 0; i < 20 && (hasDeriv(e.lhs) || hasDeriv(e.rhs)); i++) { r = derivStep(e, null); if (isErr(r)) throw new Error(r.error); e = r.eq; }
  return e;
};

describe('a height hidden in an equation', () => {
  it('which letter it is, and what it stands over', () => {
    expect(hiddenHeight(E('x y^2 z^2 - 3x = 2y - 7'))).toEqual({ name: 'z', vs: ['x', 'y'] });
    expect(hiddenHeight(E('x^2 + y^2 + z^2 + w^2 = 1'))).toEqual({ name: 'w', vs: ['x', 'y', 'z'] });
    // two letters, a constant beside two, or solved for already: something else has those
    for (const s of ['x^2 + y^2 = 25', 'x^2/a^2 + y^2/b^2 = 1', 'z = x^2 + y^2', 'x^2 = 4', 'x + y + z > 1']) expect(hiddenHeight(E(s)), s).toBeNull();
  });
  it('its slopes go by their own names, one rule at a time', () => {
    const r = slopeOfHeight(E('x y^2 z^2 - 3x = 2y - 7'), 'y'); if (isErr(r)) throw new Error(r.error);
    expect(text(r.eq)).toBe('∂/∂y(xy^2z^2 − 3x) = ∂/∂y(2y − 7)');
    expect(symbols(worked('x y^2 z^2 - 3x = 2y - 7', 'y'))).toEqual(['x', 'y', 'z', 'z_y']);
    expect(symbols(worked('x^3 + y^3 + z^3 = 6 x y z', 'x'))).toEqual(['x', 'y', 'z', 'z_x']);
    expect(symbols(worked('sin(x z) + e^(y z) = x', 'x'))).toContain('z_x');
  });
});
