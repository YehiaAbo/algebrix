// Peaks and dips by hand (src/engine/extremes.ts).
import { describe, expect, it } from 'vitest';
import { criticalOf, levelsOff, valueThere } from '../src/engine/extremes';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const E = (s: string) => parseEquation(s, true);
describe('where the slope is 0, and what is there', () => {
  it('of an expression, a function and V = …', () => {
    const c = (s: string) => { const r = criticalOf(E(s), 'x'); return 'error' in r ? 'no' : toText(r); };
    expect(c('x^3 - 3x')).toBe('d/dx(x^3 − 3x) = 0');
    expect(c('V = x(12 - 2x)^2')).toBe('d/dx(x(12 − 2x)^2) = 0');
    expect(c('f(x) = x e^(-x)')).toBe('d/dx(xe^(−x)) = 0');
    expect(c('x^2 + y^2 = 25')).toBe('no');
    expect(toText(levelsOff(E("A' = 100 - 4x"))!.eq)).toBe('100 − 4x = 0');
    expect(levelsOff(E("y' = 2y"))).toBeNull();
  });
  it('the value there, a peak or a dip', () => {
    const at = (s: string, ...work: string[]) => { const r = valueThere(E(s), work.map(E)); return r && `${toText(r.eq)} ${r.name} ${r.kind}`.trim(); };
    expect(at('x = 2', 'V = x(12 - 2x)^2')).toBe('V = 2(12 − 2·2)^2 V peak');
    expect(at('x = 6', 'V = x(12 - 2x)^2')).toBe('V = 6(12 − 2·6)^2 V dip');
    expect(at('x = 0', 'x^3')).toBe('0^3 f');
    expect(at('x = 1', 'f(x) = x e^(-x)')).toMatch(/f peak$/);
    expect(at('x = 3', 'V = x(12 - 2x)^2')).toBeNull();
    expect(at('x = 2', 'V = a x(12 - 2x)^2')).toBeNull();
  });
});
