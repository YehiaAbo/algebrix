import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { shiftVertical } from '../src/engine/levels';
import { isErr } from '../src/engine/moves';
import { byParts } from '../src/engine/integrate';
import { mul, sym } from '../src/engine/ast';
import { tidy } from '../src/engine/small';

const opened = (s: string) => { const r = shiftVertical(parseEquation(s, true), null, -1); return isErr(r) ? `! ${r.error}` : [toText(r.eq), ...(r.conditions ?? [])].join(' | '); };

// (the user's kind of problem: ∫₀¹ x sin(πx) dx came out over 3.141592653589793)
describe('π, e and roots stay as they are written in an integral, never their decimals', () => {
  it.each([
    ['int sin(pi x) dx', '−cos(πx)/π + C'],
    ['int cos(sqrt(2) x) dx', 'sin(sqrt(2)x)/sqrt(2) + C'],
    ['int e^(pi x) dx', 'e^(πx)/π + C'],
    ['int cos(pi x/2) dx', '2 sin(πx/2)/π + C'],
    ['int 2 sin(pi x/2) dx', '−4 cos(πx/2)/π + C'],
    ['int_0^2 2 sin(pi x/2)/pi dx', '([−4 cos(πx/2)/π]_{x=0}^{2})/π'],
    ['int 1/(pi x + 1) dx', 'ln|πx + 1|/π + C'],
    ['int (pi x + 1)^3 dx', '(πx + 1)^4/(4π) + C'],
    ['int 2^(pi x) dx', '2^(πx)/(π ln(2)) + C'],
    ['int tan(pi x) dx', '−ln|cos(πx)|/π + C'],
    ['int sin(e x) dx', '−cos(ex)/e + C'],
    ['int 1/(1 + pi^2 x^2) dx', 'tan⁻¹(πx)/π + C'],
    ['int 1/sqrt(1 - pi^2 x^2) dx', 'sin⁻¹(πx)/π + C'],
    ['int 1/(pi^2 + x^2) dx', 'tan⁻¹(x/π)/π + C'],
    ['int 1/(1 + pi x^2) dx', 'tan⁻¹(x sqrt(π))/sqrt(π) + C'],
  ])('%s', (s, out) => expect(opened(s)).toBe(out));

  it.each(['int 1/(pi^2 - x^2) dx', 'int 1/(x^2 + 2x + pi) dx', 'int sin(pi x)^2 dx', 'int 1/cos(pi x)^2 dx', 'int 1/(3 + sqrt(2) x^2) dx', 'int cos(pi x) sin(2 x) dx', 'int e^(-pi x^2) x dx', 'int 1/(x^2 - pi) dx', 'int 1/sqrt(x^2 + pi) dx'])
    ('%s has no decimals in it, whatever opens it', s => expect(opened(s)).not.toMatch(/\d\.\d/));

  it('a plain number still reads as before', () => {
    expect(opened('int sin(3x) dx')).toBe('−cos(3x)/3 + C');
    expect(opened('int cos(x/2) dx')).toBe('2 sin(x/2) + C');
    expect(opened('int 1/(2 + x^2) dx')).toMatch(/sqrt\(2\)/);
  });

  it('π is not something to note as ≠ 0; a letter is', () => {
    expect(opened('int cos(2 pi x/L) dx')).toBe('L sin(2πx/L)/(2π) + C');
    expect(opened('int cos(a x) dx')).toBe('sin(ax)/a + C | a ≠ 0');
  });

  it.each([
    ['int x cos(pi x/2) dx', '2x sin(πx/2)/π − ∫ 2 sin(πx/2)/π dx'],
    ['int x e^(sqrt(2) x) dx', 'xe^(sqrt(2)x)/sqrt(2) − ∫ e^(sqrt(2)x)/sqrt(2) dx'],
    ['int ln(x)/x^2 dx', '−ln(x)/x + ∫ 1/(x^2) dx'],
  ])('by parts writes u·v as one fraction: %s', (s, out) => { const r = byParts(parseEquation(s, true), null); expect(isErr(r) ? r.error : toText(r.eq)).toBe(out); });
});

// (the answer of ∫ 1/(1 + (ax)²) was refused: its two a's were one and the same, and a·a was collected twice a pass, a^536870912)
describe('a square is read as it is written: 1/(1 + (ax)²) is the u² of the rule', () => {
  it.each([
    ['int 1/(1 + (a x)^2) dx', 'tan⁻¹(ax)/a + C'],
    ['int 1/(b^2 + (a x)^2) dx', 'tan⁻¹(ax/b)/(ab) + C'],
    ['int 1/(1 + (x/a)^2) dx', 'a tan⁻¹(x/a) + C'],
    ['int 1/((x - a)^2 + b^2) dx', 'tan⁻¹((x − a)/b)/b + C'],
    ['int 1/sqrt(1 - (3x + 1)^2) dx', 'sin⁻¹(3x + 1)/3 + C'],
    ['int 1/(1 - (a x)^2) dx', 'ln|(1 + ax)/(1 − ax)|/(2a) + C'],
    ['int 1/(1 + (pi x)^2) dx', 'tan⁻¹(πx)/π + C'],
    ['int 1/(4 + (x - 1)^2) dx', 'tan⁻¹((x − 1)/2)/2 + C'],
  ])('%s', (s, out) => expect(opened(s).split(' | ')[0]).toBe(out));

  it('one piece standing twice in a product is squared once', () => {
    const a = sym('a'), n = mul([a, sym('x'), a]);
    expect(toText(tidy(n))).toBe('a^2x');
  });
});
