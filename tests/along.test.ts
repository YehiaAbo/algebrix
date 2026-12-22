// ∫_C 𝐅·d𝐫: one number under a long name until its path is put in, from what the page says around it.
import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/engine/ast';
import { alongAt, alongIn, putPath, rideOf, saidOf } from '../src/engine/along';
import { givenMoves } from '../src/engine/givens';
import { fromLatex, toLatex } from '../src/engine/latex';
import { applyMove, isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const put = (line: string, ...known: string[]) => {
  const e = fromLatex(line), said = known.map(k => fromLatex(k)), m = givenMoves(e, said, null).find(m => !isErr(m.step) && m.step.rule === 'along the path');
  if (m) return toText(m.step.eq);
  const n = alongAt(e, null)!, S = saidOf(alongIn(n.name)!, said);
  return { path: !!S.path, on: !!S.on, ends: !!S.ends, asks: S.asks };
};
const F = String.raw`\mathbf{F}(x,y) = \langle -y, x\rangle`, r = String.raw`\mathbf{r}(t) = \langle \cos t, \sin t\rangle`, T = ['0 \\le t', 't \\le 2\\pi'];

describe('an integral along a named curve is read, and written back, as it is', () => {
  it.each([
    [String.raw`\int_{C}\mathbf{F}\cdot d\mathbf{r}`, '∫_C 𝐅·d𝐫'],
    [String.raw`\oint_{C}\vec{F}\cdot d\vec{r}`, '∮_C F⃗·dr⃗'],
    [String.raw`\int_{C}xy\,ds`, '∫_C xy ds'],
    [String.raw`\int_{C_{1}}\,ds`, '∫_C_1 ds'],
    [String.raw`\int_{C_{12}}\,ds`, '∫_C_{12} ds'],
    [String.raw`\int_{\gamma}\left(x^{2}+y\right)\,ds`, '∫_γ x^2 + y ds'],
    [String.raw`\oint_{C}y\,dx+x\,dy`, '∮_C y dx + x dy'],
  ])('%s', (tex, text) => {
    const e = fromLatex(tex);
    expect(toText(e)).toBe(text); expect(toText(parseEquation(text, true))).toBe(text);
    expect(fromLatex(toLatex(e))).toMatchObject({ lhs: { name: text } });
  });
  it('typed plainly, and each d takes what stands before it', () => {
    expect(toText(parseEquation('int_C F . dr', true))).toBe('∫_C F·dr');
    expect(toText(parseEquation('oint_C x/(y+1) dx - y dy', true))).toBe('∮_C (x/(y + 1)) dx − y dy');
  });
  it('it is one number: solved for, divided by, squared', () => {
    const e = fromLatex(String.raw`2\int_C \mathbf{F}\cdot d\mathbf{r} + 1 = 7`);
    expect(toText(e)).toBe('2 ∫_C 𝐅·d𝐫 + 1 = 7');
    expect(toText(parseEquation('(∫_C 𝐅·d𝐫)^2', true))).toBe('(∫_C 𝐅·d𝐫)^2');
    const s = applyMove('simplify', parseEquation('∫_C 𝐅·d𝐫 + ∫_C 𝐅·d𝐫', true), null);
    expect(isErr(s) ? s.error : toText(s.eq)).toBe('2 ∫_C 𝐅·d𝐫');
  });
  it('an ordinary ∫ is still one, and one that is not finished says so', () => {
    expect(parseEquation('int_0^1 x dx', true).lhs.k).toBe('int');
    expect(() => parseEquation('int_C x', true)).toThrow(/Finish ∫_C/);
    expect(() => parseEquation('int_0 x dx', true)).toThrow();
  });
});

describe('its path put in, from what is said', () => {
  it.each([
    [String.raw`\int_C \mathbf{F}\cdot d\mathbf{r}`, [F, r, ...T], '∫_{0}^{2π} ⟨−sin(t), cos(t)⟩·d/dt(⟨cos(t), sin(t)⟩) dt'],
    [String.raw`W = \int_C \vec F\cdot d\vec r`, [String.raw`\vec F = \langle -y, x\rangle`, String.raw`\vec r(t) = \langle t, t^2\rangle`, '0 \\le t', 't \\le 1'], 'W = ∫_{0}^{1} ⟨−t^2, t⟩·d/dt(⟨t, t^2⟩) dt'],
    [String.raw`\int_C xy\,ds`, ['x = 4t', 'y = 3t', '0 \\le t', 't \\le 1'], '∫_{0}^{1} 12t^2·|d/dt(⟨4t, 3t⟩)| dt'],
    [String.raw`\int_C f\,ds`, ['f(x, y) = x + y', r, ...T], '∫_{0}^{2π} (cos(t) + sin(t))·|d/dt(⟨cos(t), sin(t)⟩)| dt'],
    [String.raw`\oint_C y\,dx + x^2\,dy`, [r, ...T], '∫_{0}^{2π} ⟨sin(t), cos(t)^2⟩·d/dt(⟨cos(t), sin(t)⟩) dt'],
    [String.raw`\int_C \mathbf{F}\cdot d\mathbf{r}`, [String.raw`\mathbf{F}(x,y,z) = y\mathbf{i} + z\mathbf{j} + x\mathbf{k}`, String.raw`\mathbf{r}(t) = t\mathbf{i} + t^2\mathbf{j} + t^3\mathbf{k}`, '0 \\le t', 't \\le 1'], '∫_{0}^{1} ⟨t^2, t^3, t⟩·d/dt(⟨t, t^2, t^3⟩) dt'],
  ])('%s', (line, known, want) => expect(put(line, ...known)).toBe(want));
  it('what is missing is known', () => {
    const I = String.raw`\int_C \mathbf{F}\cdot d\mathbf{r}`;
    expect(put(I, r, ...T)).toMatchObject({ on: false, path: true, asks: '𝐅' });
    expect(put(I, F, r)).toMatchObject({ on: true, path: true, ends: false });
    expect(put(I, F)).toMatchObject({ on: true, path: false });
  });
  it('a field in space does not go along a flat path', () => {
    const e = fromLatex(String.raw`\int_C \mathbf{F}\cdot d\mathbf{r}`), n = alongAt(e, null)!, S = saidOf(alongIn(n.name)!, [fromLatex(r)]);
    expect(putPath(e, n, { field: true, n: parseEquation('<x, y, z>', true).lhs }, S.path!, parseEquation('0', true).lhs, parseEquation('1', true).lhs)).toMatchObject({ error: expect.stringMatching(/3 entries and the path 2/) });
  });
});

describe('what the graph draws of it: the path, its ends and what is added up along it', () => {
  const ride = (e: string, ...known: string[]) => { const R = rideOf(parseEquation(e, true), () => known.map(k => fromLatex(k))); return R && { r: toText(R.r), ends: R.ends?.map(x => +x.toFixed(4)), of: toText(R.of), pull: R.pull, there: R.there && toText(R.there) }; };
  it('named, with what is said of it; or put in, by itself; the path alone until its ends are said', () => {
    expect(ride('int_C F . dr', F, r, ...T)).toEqual({ r: '⟨cos(t), sin(t)⟩', ends: [0, 6.2832], of: '⟨−sin(t), cos(t)⟩', pull: true, there: '⟨−y, x⟩' });
    expect(ride('int_0^1 ⟨t^2, t⟩ · d/dt ⟨t, t^2⟩ dt')).toEqual({ r: '⟨t, t^2⟩', ends: [0, 1], of: '⟨t^2, t⟩', pull: true, there: undefined });
    expect(ride('int_0^1 (3 + t) |d/dt ⟨t, t^2⟩| dt')).toMatchObject({ r: '⟨t, t^2⟩', of: '3 + t', pull: false });
    expect(ride('int_C F . dr', F, r)).toEqual({ r: '⟨cos(t), sin(t)⟩', ends: undefined, of: '⟨−sin(t), cos(t)⟩', pull: true, there: '⟨−y, x⟩' });
    expect(ride('int_C F . dr', F)).toBeNull(); expect(ride('int_0^1 t^2 dt')).toBeNull();
  });
  it('x is where you are on the path, not the name of a field', () => {
    expect(ride('int_C x ds', r, ...T)).toMatchObject({ of: 'cos(t)', pull: false, there: 'x' });
    expect(ride('int_C y^2 ds', r)).toMatchObject({ of: 'sin(t)^2', there: 'y^2' }); expect(ride('int_C z ds', r, ...T)).toBeNull();
  });
  it('what is put in is written as you would: t sin t, not sin t t', () => {
    const R = rideOf(parseEquation('int_C F . dr', true), () => [String.raw`\mathbf F(x,y,z) = \langle yz, x, z\rangle`, String.raw`\mathbf r(t) = \langle \cos t, \sin t, t/3\rangle`, ...T].map(k => fromLatex(k)))!;
    expect(toText(R.of)).toBe('⟨t sin(t)/3, cos(t), t/3⟩');
    expect(evaluate(R.of.k === 'vec' ? R.of.items[0] : R.of, { t: 2 })).toBeCloseTo(2 * Math.sin(2) / 3, 12);
  });
  it('a lower bound is a bound: ∫ from π, or from a, is no curve', () => {
    for (const s of ['int_pi^0 (z + 1) dz', 'int_a^b x dx', 'int_{a}^{b} x dx']) expect(alongAt(parseEquation(s, true), null)).toBeNull();
  });
});
