// ∫∫ over a region: the other order, and polar. Each answer is written as it should read, and checked by numbers as every move is.
import { describe, expect, it } from 'vitest';
import { finishCalc } from '../src/engine/calcmoves';
import { isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { otherOrder, polarFits, regionOf, toPolar } from '../src/engine/regions';

const E = (s: string) => parseEquation(s, true), said = (r: ReturnType<typeof otherOrder>) => (isErr(r) ? r.error : toText(r.eq));
const swap = (s: string) => said(otherOrder(E(s))), polar = (s: string) => said(toPolar(E(s)));

describe('the other order', () => {
  it.each([
    ['int_0^1 int_x^1 e^(y^2) dy dx', '∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy'],
    ['int_0^1 int_0^2 x y dy dx', '∫_{0}^{2} ∫_{0}^{1} xy dx dy'],
    ['int_0^2 int_{x^2}^{2x} x y dy dx', '∫_{0}^{4} ∫_{y/2}^{sqrt(y)} xy dx dy'],
    ['int_{-2}^2 int_0^{4-x^2} y dy dx', '∫_{0}^{4} ∫_{−sqrt(4 − y)}^{sqrt(4 − y)} y dx dy'],
    ['int_0^4 int_{sqrt(x)}^2 1/(1+y^3) dy dx', '∫_{0}^{2} ∫_{0}^{y^2} 1/(1 + y^3) dx dy'],
    ['int_0^8 int_{y^(1/3)}^2 e^(x^4) dx dy', '∫_{0}^{2} ∫_{0}^{x^3} e^(x^4) dy dx'],
    ['int_1^e int_0^{ln x} y dy dx', '∫_{0}^{1} ∫_{e^y}^{e} y dx dy'],
    ['int_0^1 int_{arcsin(y)}^{pi/2} cos(x) dx dy', '∫_{0}^{π/2} ∫_{0}^{sin(x)} cos(x) dy dx'],
    ['int_0^2 int_0^{sqrt(2x-x^2)} x dy dx', '∫_{0}^{1} ∫_{1 − sqrt(1 − y^2)}^{1 + sqrt(1 − y^2)} x dx dy'],
  ])('%s', (s, want) => expect(swap(s)).toBe(want));
  it('two pieces where the ends change', () => {
    expect(swap('int_0^2 int_x^{2x} x dy dx')).toBe('∫_{0}^{2} ∫_{y/2}^{y} x dx dy + ∫_{2}^{4} ∫_{y/2}^{2} x dx dy');
    expect(swap('int_{-1}^2 int_{x^2}^{x+2} x dy dx')).toBe('∫_{0}^{1} ∫_{−sqrt(y)}^{sqrt(y)} x dx dy + ∫_{1}^{4} ∫_{y − 2}^{sqrt(y)} x dx dy');
  });
  it('endless, with letters, and in the middle of more', () => {
    expect(swap('int_0^inf int_0^x e^(-x) dy dx')).toBe('∫_{0}^{∞} ∫_{y}^{∞} e^(−x) dx dy');
    expect(swap('int_0^a int_0^x f(y) dy dx')).toBe('∫_{0}^{a} ∫_{y}^{a} f(y) dx dy');
    expect(swap('3 int_0^1 int_x^1 e^(y^2) dy dx + 1')).toBe('3 ∫_{0}^{1} ∫_{0}^{y} e^(y^2) dx dy + 1');
  });
  it('says so when it cannot', () => {
    expect(regionOf(E('int_0^1 x dx'))).toBeNull();
    expect(swap('int int x y dx dy')).toMatch(/two integrals with bounds/);
  });
});

describe('polar', () => {
  it.each([
    ['int_{-1}^1 int_{-sqrt(1-x^2)}^{sqrt(1-x^2)} e^(-x^2-y^2) dy dx', '∫_{0}^{2π} ∫_{0}^{1} re^(−r^2) dr dθ'],
    ['int_0^inf int_0^inf e^(-x^2-y^2) dy dx', '∫_{0}^{π/2} ∫_{0}^{∞} re^(−r^2) dr dθ'],
    ['int_0^R int_0^{sqrt(R^2-x^2)} sqrt(x^2+y^2) dy dx', '∫_{0}^{π/2} ∫_{0}^{R} r^2 dr dθ'],
    ['int_0^2 int_0^{sqrt(2x-x^2)} sqrt(x^2+y^2) dy dx', '∫_{0}^{π/2} ∫_{0}^{2 cos(θ)} r^2 dr dθ'],
    ['int_{-3}^3 int_0^{sqrt(9-x^2)} sin(x^2+y^2) dy dx', '∫_{0}^{π} ∫_{0}^{3} r sin(r^2) dr dθ'],
    ['int_{0}^{2} int_{-sqrt(1-(y-1)^2)}^{sqrt(1-(y-1)^2)} x^2+y^2 dx dy', '∫_{0}^{π} ∫_{0}^{2 sin(θ)} r^3 dr dθ'],
    ['int_0^1 int_0^x 1/sqrt(x^2+y^2) dy dx', '∫_{0}^{π/4} ∫_{0}^{1/cos(θ)} 1 dr dθ'],
  ])('%s', (s, want) => { expect(polar(s)).toBe(want); expect(polarFits(toPolar(E(s)))).toBe(true); });
  it('not offered where it only makes things worse, nor twice', () => {
    expect(polarFits(toPolar(E('int_0^1 int_0^2 x y dy dx')))).toBe(false);
    expect(polar('int_0^(2pi) int_0^1 r^2 dr dθ')).toMatch(/already/);
  });
});

it('what no rule finishes as it is written, e finishes cut the other way', () => {
  const end = (s: string) => { const f = finishCalc(E(s)); return f.stuck ?? toText(f.steps[f.steps.length - 1].eq); };
  expect(end('int_0^1 int_x^1 e^(y^2) dy dx')).toBe('(e − 1)/2');
  expect(end('int_{-inf}^inf int_{-inf}^inf e^(-x^2-y^2) dy dx')).toBe('π');
});
