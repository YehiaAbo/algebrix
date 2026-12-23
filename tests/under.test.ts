// Factors going under the d of an integral and coming out, and by parts as a trade (engine/under.ts).
import { describe, expect, it } from 'vitest';
import { Eq, dOf, walk } from '../src/engine/ast';
import { fromLatex, toLatex } from '../src/engine/latex';
import { applyMove, isErr } from '../src/engine/moves';
import { intStep } from '../src/engine/integrate';
import { parseEquation, parseLabel } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { placesFromD, underD } from '../src/engine/under';
import { finishCalc } from '../src/engine/calcmoves';

const E = (s: string) => parseEquation(s, true);
const at = (e: Eq, t: string) => { let id = ''; walk(e, n => { if (n.k === 'mul') for (const f of n.factors) if (toText(f) === t) id = f.id; }); if (!id) walk(e, n => { if (n.k !== 'eq' && toText(n) === t) id ||= n.id; }); if (!id) throw new Error(`no ${t} in ${toText(e)}`); return id; };
/** the keys: a piece aimed, then the move */
const go = (e: Eq, piece: string | null, move: 'slideR' | 'slideL' | 'swap') => { const r = applyMove(move, e, piece && at(e, piece)); if (isErr(r)) throw new Error(r.error); return r; };
const push = (s: string, piece: string) => toText(go(E(s), piece, 'slideR').eq);

describe('a factor goes under the d', () => {
  it.each([
    ['int cos(x^2) x dx', 'x', '(1/2) ∫ cos(x^2) d(x^2)'],
    // the 2 beside it goes with the ½ that comes out
    ['int 2 cos(x^2) x dx', 'x', '∫ cos(x^2) d(x^2)'],
    ['int x cos(x) dx', 'cos(x)', '∫ x d(sin(x))'],
    ['int x sin(x) dx', 'sin(x)', '−∫ x d(cos(x))'],
    ['int x e^x dx', 'e^x', '∫ x d(e^x)'],
    ['int ln(x) x^2 dx', 'x^2', '(1/3) ∫ ln(x) d(x^3)'],
    ['int sin(x)^2 cos(x) dx', 'cos(x)', '∫ sin(x)^2 d(sin(x))'],
    ['int cos(x) dx', 'cos(x)', '∫ d(sin(x))'],
    // it lands as what is already written beside it, constant and all
    ['int 2 sqrt(x^2 + 1) x dx', 'x', '∫ sqrt(x^2 + 1) d(x^2 + 1)'],
    ['int 2x/(x^2 + 1) dx', '2x', '∫ 1/(x^2 + 1) d(x^2 + 1)'],
    ['int ln(x) (1/x) dx', '1/x', '∫ ln(x) d(ln(x))'],
    ['int e^(-a x^2) x dx', 'x', '−(1/(2a)) ∫ e^(−ax^2) d(−ax^2)'],
  ])('%s with %s', (s, piece, out) => {
    expect(push(s, piece)).toBe(out);
  });
  it('and further in, once something is there', () => {
    const e = go(E('int sin(x)^2 cos(x) dx'), 'cos(x)', 'slideR').eq;
    expect(toText(go(e, 'sin(x)^2', 'slideR').eq)).toBe('(1/3) ∫ d(sin(x)^3)');
  });
  it('a constant still comes out to the right, and a factor in the middle still moves one along', () => {
    expect(push('int x*3 dx', '3')).toBe('(∫ x dx)·3');
    expect(push('int x cos(x^2) dx', 'x')).toBe('∫ cos(x^2)x dx');
  });
  it('says so when the piece is the slope of nothing short', () => {
    const e = E('int x e^(x^2) dx'), r = applyMove('slideR', e, at(e, 'e^(x^2)'));
    expect(isErr(r) && r.error).toMatch(/not the slope of anything short/);
  });
  it('between bounds, the ends stay', () => {
    expect(push('int_0^1 2 e^(x^2) x dx', 'x')).toBe('∫_{0}^{1} e^(x^2) d(x^2)');
  });
});

describe('and comes out again', () => {
  it('d(x²) = 2x dx', () => {
    const e = E('int cos(x^2) d(x^2)'), r = go(e, 'd(x^2)', 'slideL');
    expect(toText(r.eq)).toBe('∫ cos(x^2)·2x dx');
    expect(r.label).toBe('d(x^2) = 2x dx');
  });
});

describe('by parts: the two trade places', () => {
  it.each([
    ['int x d(sin(x))', 'x sin(x) − ∫ sin(x) dx'],
    ['int x^2 d(e^x)', 'x^2e^x − ∫ e^x d(x^2)'],
    ['int ln(x) d(x^3)', 'ln(x)x^3 − ∫ x^3 d(ln(x))'],
    ['int_0^1 x d(e^x)', '[xe^x]_{x=0}^{1} − ∫_{0}^{1} e^x dx'],
  ])('%s', (s, out) => {
    expect(toText(go(E(s), null, 'swap').eq)).toBe(out);
  });
  it('only where the aim is, in an equation: its sides still swap', () => {
    const e = E('y = int x d(sin(x))');
    expect(toText(go(e, null, 'swap').eq)).toBe('∫ x d(sin(x)) = y');
    expect(toText(go(e, '∫ x d(sin(x))', 'swap').eq)).toBe('y = x sin(x) − ∫ sin(x) dx');
  });
});

describe('read off in what is under the d', () => {
  it.each([
    ['int cos(x^2) d(x^2)', 'sin(x^2) + C'],
    ['int 1/(x^2 + 1) d(x^2 + 1)', 'ln|x^2 + 1| + C'],
    ['int sin(x)^2 d(sin(x))', 'sin(x)^3/3 + C'],
    ['int d(sin(x))', 'sin(x) + C'],
    ['int_0^1 e^(x^2) d(x^2)', '[e^(x^2)]_{x=0}^{1}'],
  ])('%s', (s, out) => {
    const r = intStep(E(s), null);
    expect(isErr(r) ? r.error : toText(r.eq)).toBe(out);
  });
});

describe('the rest of it', () => {
  it('everything under the d is the integral done: s undoes the two', () => {
    const e = go(E('int cos(x^2) d(x^2)'), 'cos(x^2)', 'slideR').eq;
    expect(toText(e)).toBe('∫ d(sin(x^2))');
    const r = applyMove('simplify', e, null);
    expect(isErr(r) ? r.error : toText(r.eq)).toBe('sin(x^2) + C');
  });
  it("C's card: the factor that is the d of something beside it, from any place", () => {
    const text = (s: string) => { const r = underD(E(s), null); return r && toText(r.eq); };
    expect(text('int 2x cos(x^2) dx')).toBe('∫ cos(x^2) d(x^2)');
    expect(text('int x/(x^2 + 1) dx')).toBe('(1/2) ∫ 1/(x^2 + 1) d(x^2 + 1)');
    expect(text('int cos(x) sin(x)^2 dx')).toBe('∫ sin(x)^2 d(sin(x))');
    expect(text('int x e^x dx')).toBeNull();
  });
  it('the name of the move is what it says, numbers and all', () => {
    const e = E('int 2x cos(x^2) dx'), r = underD(e, null)!;
    expect(r.label).toBe('2x dx = d(x^2)');
    expect(placesFromD(e, at(e, 'x'))).toBe(1);
    expect(toText(parseLabel(r.label))).toBe('2x dx = d(x^2)');
  });
  it.each([['int x d(e^x)', 'xe^x − e^x + C'], ['int cos(x^2) d(x^2)', 'sin(x^2) + C']])('e finishes %s', (s, out) => {
    const { steps, stuck } = finishCalc(E(s));
    expect(stuck).toBeUndefined();
    expect(toText(steps[steps.length - 1].eq).replace(/\s+/g, ' ')).toBe(out);
  });
});

describe('written and read back', () => {
  it.each(['int cos(x^2) d(x^2)', 'int d(sin(x))', 'int_0^1 (x + 1) d(e^x)', 'int 2 x^2 d(sin(x))'])('%s', s => {
    const e = E(s);
    expect(toText(E(toText(e, true)))).toBe(toText(e));
    expect(toText(fromLatex(toLatex(e), true)!)).toBe(toText(e));
  });
  it('a d that is only a letter is one still', () => {
    const I = E('int d(x + 1) dx').lhs;
    expect(I.k === 'int' && dOf(I)).toBeNull();
  });
});
