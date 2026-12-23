// What it takes to do ∫ e^(−x²) dx by hand, each piece in the general case (playtest/FRICTION.md).
import { afterEach, describe, expect, it } from 'vitest';
import { type Eq, EVAL, LETS, evaluate, find, walk } from '../src/engine/ast';
import { called, lettersIn, nextLetter } from '../src/engine/dummy';
import { knownPositive, nameIt, standsFor } from '../src/engine/general';
import { shiftVertical } from '../src/engine/levels';
import { applyBothChecked, applyMove, isErr, setDomains } from '../src/engine/moves';
import { namesFor } from '../src/engine/names';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { asOne, squaredUp, toPolar } from '../src/engine/regions';
import { limitLetter } from '../src/engine/signs';

const E = (s: string) => parseEquation(s, true);
const at = (e: Eq, t: string, nth = 0) => { const hits: string[] = []; walk(e, n => { if (n.k !== 'eq' && toText(n) === t) hits.push(n.id); }); expect(hits.length, `${t} in ${toText(e)}`).toBeGreaterThan(nth); return hits[nth]; };
const name = (line: string, piece: string, as: string, nth = 0) => { const e = E(line), r = nameIt(e, at(e, piece, nth), as); return 'error' in r ? r.error : `${toText(r.step.eq)} | ${toText(r.def)}`; };
const PLANE = 'int_-inf^inf int_-inf^inf e^(-(x^2+y^2)) dx dy';
afterEach(() => { LETS.clear(); setDomains({}); });

describe('b with an expression in a letter of your own', () => {
  it.each([
    [PLANE, 'x^2 + y^2', 'r^2', '∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−r^2) dx dy | x^2 + y^2 = r^2'],
    ['int_-inf^inf int_-inf^inf e^(-x^2-y^2) dx dy', '−x^2 − y^2', '-r^2', '∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−r^2) dx dy | x^2 + y^2 = r^2'],
    ['int sqrt(x-1) x dx', 'x − 1', 'u^2', '∫ sqrt(u^2)x dx | x − 1 = u^2'],
    ['4^x + 2^x = 6', '2^x', 'e^u', '(e^u)^2 + e^u = 6 | 2^x = e^u'],
    ['x^4 + 3x^2 = 1', 'x^2', 'u + 1', '(u + 1)^2 + 3(u + 1) = 1 | x^2 = u + 1'],
    ['(2x^2+2y^2)^3 = 1', '2x^2 + 2y^2', '2r^2', '(2r^2)^3 = 1 | 2x^2 + 2y^2 = 2r^2'],
  ])('%s: %s as %s', (line, piece, as, want) => expect(name(line, piece, as)).toBe(want));
  it('says what the letter is', () => expect(toText(standsFor(E('x^2 + y^2 = r^2'))!.is)).toBe('sqrt(x^2 + y^2)'));
  it('takes what you are told (x² + y² = 1), and says no to what can never be', () => {
    expect(name('(x^2+y^2)^2 = z', 'x^2 + y^2', '1')).toBe('1^2 = z | x^2 + y^2 = 1');
    expect(name('x + 2 = 5', 'x + 2', 'x + 3')).toBe('x + 2 is never x + 3.');
    expect(name('int_0^1 x^2 dx', 'x^2', '4')).toMatch(/runs over a whole range/);
    expect(name('int_0^inf e^(-x) dx', '∞', 'r')).toMatch(/not a number/);
  });
  it('offers the likely name first', () => {
    const offer = (line: string, piece: string) => { const e = E(line); return namesFor(e, find(e, at(e, piece))!, new Set(['x', 'y', 'z'])); };
    expect(offer(PLANE, 'x^2 + y^2')).toEqual(['r^2', 'u']);
    expect(offer('int sqrt(x-1) x dx', 'x − 1')[1]).toBe('u^2');
    expect(offer('int_0^1 x^2 dx', 'x')).toEqual(['y']);
    expect(offer('sum_(n=1)^9 n^2', 'n')).toEqual(['k']);
    expect(offer('x^2 = 5', '5')).toEqual(['t']);
  });
});

describe('the letter an ∫ runs over is only a name', () => {
  it('b renames it, in that ∫ only and its d with it', () => {
    expect(name('I = int_0^1 x^2 dx * int_0^1 x^3 dx', 'x', 'y', 1)).toMatch(/^I = ∫_\{0\}\^\{1\} x\^2 dx ∫_\{0\}\^\{1\} y\^3 dy/);
    expect(name('int_0^1 x y dx = 2', 'x', 'y')).toBe('y is in there already. Pick another letter.');
    expect(name('sum_(n=1)^9 n^2', 'n', 'k')).toMatch(/^Σ_\{k=1\}\^\{9\} k\^2/);
  });
  it('one inside with the same letter keeps its own', () => {
    const T = E('int_0^1 x int_0^2 x^2 dx dx').lhs;
    expect(T.k === 'int' && toText(called(T, 'y'))).toBe('∫_{0}^{1} y ∫_{0}^{2} x^2 dx dy');
    expect(nextLetter('x', lettersIn(T))).toBe('y');
  });
  it.each([
    ['int_-inf^inf e^(-x^2) dx int_-inf^inf e^(-x^2) dx', '∫_{−∞}^{∞} e^(−x^2) dx', 'slideR', '∫_{−∞}^{∞} (∫_{−∞}^{∞} e^(−y^2) dy)e^(−x^2) dx'],
    ['x int_0^1 e^x dx', 'x', 'slideR', '∫_{0}^{1} xe^y dy'],
    ['n sum_(n=1)^9 n^2', 'n', 'slideR', 'Σ_{k=1}^{9} nk^2'],
  ] as const)('%s: %s pushed in changes a letter, not the value', (line, piece, move, want) => {
    const e = E(line), r = applyMove(move, e, at(e, piece));
    expect(isErr(r) ? r.error : toText(r.eq)).toBe(want);
  });
});

describe('two ∫ as one ∫∫', () => {
  const one = (line: string) => { const r = asOne(E(line)); return isErr(r) ? r.error : toText(r.eq); };
  it.each([
    ['I^2 = (int_-inf^inf e^(-x^2) dx)^2', 'I^2 = ∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−(x^2 + y^2)) dx dy'],
    ['int_0^1 x^2 dx * int_0^2 y dy', '∫_{0}^{2} ∫_{0}^{1} x^2y dx dy'],
    ['3 int_0^inf e^(-t) t^2 dt * int_0^inf e^(-t) t dt', '3 ∫_{0}^{∞} ∫_{0}^{∞} e^(−t)t^2e^(−s)s dt ds'],
    ['int_0^1 x dx = 1/2', 'This needs two integrals with ends, multiplied, or one squared.'],
  ])('%s', (line, want) => expect(one(line)).toBe(want));
  it('√ of its square, only where polar works that out', () => {
    const up = (line: string) => { const e = E(line); let id = ''; walk(e, n => { if (n.k === 'int') id = n.id; }); const r = squaredUp(e, id); return isErr(r) ? r.error : toText(r.eq); };
    expect(up('I = int_-inf^inf e^(-x^2) dx')).toBe('I = sqrt(∫_{−∞}^{∞} ∫_{−∞}^{∞} e^(−(x^2 + y^2)) dx dy)');
    expect(up('int_0^inf e^(-3t^2) dt')).toMatch(/^sqrt\(∫_\{0\}\^\{∞\} ∫_\{0\}\^\{∞\}/);
    expect(up('int_0^1 e^x dx')).toBe('Its square has no short name in r and θ.');
  });
  it('polar goes on from the r you named', () => {
    const e = E(PLANE), r = nameIt(e, at(e, 'x^2 + y^2'), 'r^2');
    if ('error' in r) throw new Error(r.error);
    const s = standsFor(r.def)!; LETS.set(s.letter, s.is);
    const p = toPolar(r.step.eq);
    expect(isErr(p) ? p.error : toText(p.eq)).toBe('∫_{0}^{2π} ∫_{0}^{∞} re^(−r^2) dr dθ');
  });
});

describe('the small things on the way', () => {
  it('d takes one factor of a power apart', () => {
    const go = (line: string, piece: string) => { const e = E(line), r = applyMove('distribute', e, at(e, piece)); return isErr(r) ? r.error : toText(r.eq); };
    expect(go('y = sin(x)^3', 'sin(x)^3')).toBe('y = sin(x) sin(x)^2');
    expect(go('y = (x + 1)^2', '(x + 1)^2')).toBe('y = (x + 1)(x + 1)');
  });
  it('⇧↑ opens a limit under an ∫', () => {
    const e = E('int_0^1 (lim_(u->0) (u + 1)) x dx'), r = shiftVertical(e, e.lhs.id, -1);
    expect(isErr(r) ? r.error : toText(r.eq)).not.toMatch(/lim/);
  });
  it('two equations multiply side by side, and divide', () => {
    const go = (a: string, op: string, b: string) => { const r = applyBothChecked(E(a), op, [E(a), E(b)]); return isErr(r) ? r.error : `${toText(r.eq)} ${r.conditions ?? ''}`; };
    expect(go('I = int_0^1 x dx', '*#2', 'I = int_0^1 y dy')).toBe('I^2 = ∫_{0}^{1} x dx ∫_{0}^{1} y dy I ≠ 0');
    expect(go('x y^2 = 12', '/#2', 'x y = 6')).toMatch(/^\(?xy\^2\)?\/\(xy\) = 12\/6/);
    expect(go('x = 2', '*#2', 'y < 3')).toMatch(/inequality/);
  });
  it('a letter that starts as a number more than 0 is positive', () => {
    expect(knownPositive(E('I = int_-inf^inf e^(-x^2) dx'))).toBe('I');
    expect(knownPositive(E('I = int_-1^0 x dx'))).toBeNull();
    expect(knownPositive(E('x^2 = 5'))).toBeNull();
    setDomains({ I: 'positive' });
    const e = E('sqrt(I^2) = sqrt(π)'), r = applyMove('simplify', e, 'eq');
    expect(isErr(r) ? r.error : toText(r.eq)).toBe('I = sqrt(π)');
  });
});

describe('an integral too heavy to work out never holds a key up', () => {
  const quick = (what: () => void) => { const t = performance.now(); what(); return performance.now() - t; };
  it('waves out to ∞ in two letters: no answer, soon', () => {
    const T = E('int_0^inf int_0^inf sin(x) sin(y)/(x y) dx dy').lhs, was = EVAL.gaveUp;
    expect(quick(() => expect(evaluate(T, {})).toBeNaN())).toBeLessThan(3000);
    expect(EVAL.gaveUp).toBe(was + 1);
    // (and it says nothing about one on its own)
    expect(evaluate(E('int_0^inf sin(x)/x dx').lhs, {})).toBeCloseTo(Math.PI / 2, 6);
  });
  it('the square of ∫ sin(x)/x is seen to go nowhere in r and θ without working it out', () => {
    const e = E('int_0^inf sin(x)/x dx');
    expect(quick(() => expect(isErr(squaredUp(e, e.lhs.id))).toBe(true))).toBeLessThan(1000);
  });
  it('a letter that counts the terms of a Σ stays a whole number', () => {
    const r = limitLetter(E('lim n->inf sum_{k=1}^n 1/(n + k)'), null, 'u = 1/n');
    expect(isErr(r) && r.error).toBe('n counts the terms, so it stays a whole number.');
  });
});
