// By parts twice brings the integral back: solved for like an unknown (engine/cameback.ts).
import { describe, expect, it } from 'vitest';
import { cameBackFrom } from '../src/engine/cameback';
import { finishCalc } from '../src/engine/calcmoves';
import { byParts } from '../src/engine/integrate';
import { isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const E = (s: string) => parseEquation(s, true);
const parts = (s: string) => { const e = E(s), a = byParts(e, null); if (isErr(a)) throw new Error(a.error); const b = byParts(a.eq, null); if (isErr(b)) throw new Error(b.error); return { e, a: a.eq, b: b.eq }; };

describe('the integral came back', () => {
  it.each([
    ['int e^x sin(x) dx', '(e^x sin(x) − e^x cos(x))/2 + C'],
    ['I = int e^x cos(x) dx', 'I = (e^x cos(x) + e^x sin(x))/2 + C'],
    ['int e^(2x) sin(3x) dx', '(2e^(2x) sin(3x) − 3e^(2x) cos(3x))/13 + C'],
    ['int e^(a x) sin(b x) dx', '(ae^(ax) sin(bx) − be^(ax) cos(bx))/(a^2 + b^2) + C'],
  ])('%s', (s, want) => {
    const { e, a, b } = parts(s), r = cameBackFrom(b, [e, a]);
    expect(r, toText(b)).not.toBeNull();
    expect(toText(r!.eq)).toBe(want);
  });
  it('says nothing about an integral that is only another one', () => {
    const { e, a } = parts('int x^2 e^x dx');
    expect(cameBackFrom(a, [e])).toBeNull();
    expect(cameBackFrom(e, [e])).toBeNull();
  });
  it.each([
    ['int e^(a x) sin(b x) dx', '(ae^(ax) sin(bx) − be^(ax) cos(bx))/(a^2 + b^2) + C'],
    ['int_0^inf e^(-s t) cos(w t) dt', 's/(s^2 + w^2)'],
    ['int sin(ln(x)) dx', '(x sin(ln(x)) − x cos(ln(x)))/2 + C'],
  ])('and e finds it, with letters too: %s', (s, want) => {
    const r = finishCalc(E(s));
    expect(r.stuck ?? toText(r.steps.at(-1)!.eq)).toBe(want);
  });
});
