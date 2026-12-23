import { describe, expect, it } from 'vitest';
import { byParameter, lettersFor, otherHalf, partsFor, partsToTheEnd, shapesFor } from '../src/engine/tricks';
import { isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { target } from '../src/engine/symmetry';
import type { Int } from '../src/engine/ast';
const P = (s: string) => parseEquation(s, true), T = (s: string) => { const e = P(s); return [e, target(e, null) as Int] as const; };
const say = (r: any) => (isErr(r) ? `!! ${r.error}` : toText(r.eq.lhs));
describe('probe', () => {
  it('half', () => { for (const s of ['int 1/(1+sin(x)) dx', 'int 1/(1-cos(x)) dx', 'int 1/(cos(x)-1) dx', 'int 1/(sqrt(x+1)-sqrt(x)) dx', 'int 1/(1+e^x) dx', 'int 3/(2+5e^(2x)) dx', 'int 1/(sec(x)+tan(x)) dx', 'int cos(x)/(1-cos(x)) dx', 'int x/(sqrt(x+1)-1) dx', 'int 1/(x+1) dx', 'int 1/(e^x+e^(-x)) dx', 'int sin(x)/(1+sin(x)) dx']) console.log(s, '→', say(otherHalf(P(s), null))); });
  it('table', () => { for (const s of ['int x^3 e^x dx', 'int e^x sin(x) dx', 'int x^2 sin(3x) dx', 'int x e^x dx', 'int ln(x)^2 dx', 'int_0^1 x^2 e^(2x) dx', 'int x^2 ln(x) dx', 'int e^(2x) cos(3x) dx', 'int sin(ln(x)) dx', 'int e^(x^2) dx', 'int x^4 cos(x) dx', 'int sec(x)^3 dx']) { const t = performance.now(), r = partsToTheEnd(P(s), null); console.log(s, '→', Array.isArray(r) ? r.map(x => toText(x.eq.lhs)).join('\n      ') : r.error, Math.round(performance.now() - t)); } });
  it('feyn', () => { for (const s of ['int_0^1 (x^2-1)/ln(x) dx', 'int_0^1 ln(x+1)/(x^2+1) dx', 'int_0^∞ e^(-x) sin(x)/x dx', 'int_0^∞ sin(x)/x dx', 'int_0^∞ (e^(-x)-e^(-3x))/x dx', 'int_0^1 (x^3-x)/ln(x) dx', 'int_0^π ln(1+cos(x)/2) dx', 'int_0^∞ atan(2x)/(x(1+x^2)) dx', 'int_0^1 x^2 dx', 'int_0^1 x e^x dx', 'int_0^1 atan(x)/x dx', 'int_0^∞ (1-e^(-x^2))/x^2 dx', 'int_0^∞ ln(1+x^2)/(1+x^2) dx','int_0^1 sin(ln(x))/ln(x) dx', 'int_0^(pi/2) ln(1+a sin(x)^2)/sin(x)^2 dx', 'int_0^∞ e^(-x^2) cos(2x) dx']) { const t = performance.now(); console.log(s, '→', say(byParameter(P(s), null)), Math.round(performance.now() - t)); } });
  it('u', () => { for (const s of ['int x cos(x) dx', 'int x sqrt(x+1) dx', 'int e^x/(1+e^(2x)) dx', 'int ln(x)/x dx', 'int sin(x)^3 cos(x) dx', 'int 1/(1+sqrt(x)) dx', 'int x^5 sqrt(x^3+1) dx', 'int (3x+5)/((x-1)(x+3)) dx', 'int 1/(x^2+4x+13) dx', 'int sin(2x) cos(x) dx']) { const [e, I] = T(s); console.log(s, '→', lettersFor(e, I, []).map(l => `${l.text}${l.whole ? '*' : ''} ⇒ ${toText(l.move.eq.lhs)}`).join(' | '), '‖', partsFor(e, I).map(p => p.move.label).join(' | '), '‖', shapesFor(e, null).map(p => `${p.key} ${p.name} ⇒ ${toText(p.move.eq.lhs)}`).join(' | ')); } });
  it('x', () => expect(1).toBe(1));
});
