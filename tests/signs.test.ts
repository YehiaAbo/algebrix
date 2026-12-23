import { describe, expect, it } from 'vitest';
import { Eq } from '../src/engine/ast';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { asRectangles, cutAt, eachTerm, endsSwapped, groundOf, numberOut, ownLetter, ownParts, signOf, signed, signsFor, startAt, takeOut, throughLog, turned } from '../src/engine/signs';

const P = (s: string) => parseEquation(s, true);
const T = (r: object): string => ('error' in r ? `!! ${r.error}` : toText(('move' in r ? (r.move as { eq: Eq }).eq : 'eq' in r ? r.eq : r) as Eq));
const on = (s: string) => { const G = groundOf(P(s)); return G && `${toText(G.f)} in ${G.v}${G.gap ? ', a gap' : ''}`; };
const card = (line: string, tab: string, key: string, ...given: string[]) => { const s = signsFor(groundOf(P(line))!).find(s => s.tab === tab && s.key === key)!; return T(s.make(given.map(g => P(g).lhs))); };
const typed = (line: string, text: string) => { const G = groundOf(P(line))!, S = signOf(text, G.v); return 'error' in S ? `!! ${S.error}` : T(signed(S, G)); };

describe('what a sign goes over', () => {
  it.each([
    ['x^3 - 3x', 'x^3 − 3x in x'], ['y = x^2 - 4x + 3', 'x^2 − 4x + 3 in x'], ['f(x) = x sin x', 'x sin(x) in x'], ['a t^2 + b', 'at^2 + b in t'],
    ['x^2 = 2x + 3', 'x^2 − (2x + 3) in x, a gap'], ['x^2 - 5x + 6 = 0', 'x^2 − 5x + 6 in x, a gap'], ['int x cos x dx', '∫ x cos(x) dx in x'],
    // both letters move, a number, and how something changes: nothing of its own to go over
    ['x^2 + y^2 = 25', null], ['int_0^2 x^2 dx', null], ['2 + 2', null], ["y' = x y", null], ['<cos t, sin t>', null],
  ])('%s', (line, want) => expect(on(line)).toBe(want));
});

describe('the cards', () => {
  it.each([
    ['Derivatives', 'd', [], 'd/dx(x^2)'], ['Derivatives', '2', [], 'd/dx(d/dx(x^2))'], ['Derivatives', 'h', [], 'lim_{h→0} ((x + h)^2 − x^2)/h'], ['Applications', 's', ['3'], 'lim_{h→0} ((3 + h)^2 − 9)/h'],
    ['Integrals', 'a', ['0', '2'], '∫_{0}^{2} x^2 dx'], ['Applications', 'v', ['0', '2'], '(1/2) ∫_{0}^{2} x^2 dx'], ['Applications', 'v', ['0', '1'], '∫_{0}^{1} x^2 dx'], ['Applications', 'g', ['0', '1'], '∫_{0}^{1} sqrt(1 + (d/dx(x^2))^2) dx'],
    ['Applications', 'r', ['0', '1'], 'π ∫_{0}^{1} (x^2)^2 dx'], ['Applications', 'y', ['0', '1'], '2π ∫_{0}^{1} xx^2 dx'], ['Applications', 'n', ['0', '2', 'n'], 'Σ_{i=1}^{n} (2i/n)^2(2/n)'], ['Applications', 'n', ['0', '2', '4'], 'Σ_{i=1}^{4} (i/2)^2(1/2)'],
    ['Sums', 's', ['1', 'n'], 'Σ_{k=1}^{n} k^2'], ['Sums', 'z', [], 'Σ_{k=1}^{∞} k^2'], ['Sums', 'j', ['0', '∞'], 'Σ_{k=0}^{∞} k^2x^k'], ['Products', 'p', ['1', '5'], '∏_{k=1}^{5} k^2'],
    ['Limits', 'l', ['2'], 'lim_{x→2} x^2'], ['Limits', 'r', ['0'], 'lim_{x→0⁺} x^2'], ['Integrals', 'a', ['1'], '!! Two values, with commas between them here, like 0, 2.'],
  ])('%s %s %j over x²', (tab, key, given, want) => expect(card('x^2', tab, key, ...given)).toBe(want));
  it('a k that is there already is the one it counts by, next to an x', () => expect(card('x^n/n!', 'Sums', 's', '0', '5')).toBe('Σ_{n=0}^{5} x^n/n!'));
  it('two letters: ∂ by each, and twice across', () => { expect(card('x^2 y', 'Derivatives', 'y')).toBe('∂/∂y(x^2y)'); expect(card('x^2 y', 'Derivatives', 'b')).toBe('∂/∂y(∂/∂x(x^2y))'); });
  it('the slope of a function you named has a name too', () => { expect(card('f(x) = x^2', 'Derivatives', 'd')).toBe('f′(x) = d/dx(x^2)'); expect(card('g(t) = t^3', 'Derivatives', '2')).toBe('g″(t) = d/dt(d/dt(t^3))'); expect(card('f(x) = x^2', 'Integrals', 'i')).toBe('∫ x^2 dx'); });
  it('no key twice on one tab', () => { for (const l of ['x^2', 'x^2 y', 'x^n/n!', 'π r^2 h', 'x^2 = 2x + 3']) for (const tab of ['Derivatives', 'Integrals', 'Limits', 'Sums', 'Products', 'Applications']) { const ks = signsFor(groundOf(P(l))!).filter(s => s.tab === tab).map(s => s.key); expect(new Set(ks).size, `${l} ${tab}: ${ks}`).toBe(ks.length); } });
});

describe('a sign typed', () => {
  it.each([
    ['d/dx', 'd/dx(x^2 + 1)'], ['d', 'd/dx(x^2 + 1)'], ['d^2/dx^2', 'd/dx(d/dx(x^2 + 1))'], ['d/dt', 'd/dt(x^2 + 1)'],
    ['int', '∫ (x^2 + 1) dx'], ['int_0^1', '∫_{0}^{1} (x^2 + 1) dx'], ['int_0^1 dt', '∫_{0}^{1} (x^2 + 1) dt'], ['2π int_0^1 x', '2π ∫_{0}^{1} x(x^2 + 1) dx'], ['π int_0^2 ()^2 dx', 'π ∫_{0}^{2} (x^2 + 1)^2 dx'],
    ['sum_{n=}^{□}', 'Σ_{n=1}^{∞} (n^2 + 1)'], ['sum_{k=1}^{□}', 'Σ_{k=1}^{∞} (k^2 + 1)'], ['prod_{k=1}^n', '∏_{k=1}^{n} (k^2 + 1)'], ['lim x->0', 'lim_{x→0} (x^2 + 1)'], ['lim_{□ x->2}', 'lim_{x→2} (x^2 + 1)'],
    ['lim_{□}', '!! Say where x goes, like lim x->0.'], ['int_{0}^{□}', '!! The other end goes in the empty place.'], ['lim h->0', '!! There is no h in x^2 + 1. Its letter is x.'],
  ])('%s', (text, want) => expect(typed('x^2 + 1', text)).toBe(want));
  it('d/dt moves x with t', () => { const S = signOf('d/dt', 'x'); const e = signed(S as never, groundOf(P('x^2'))!) as Eq; expect(e.lhs).toMatchObject({ k: 'deriv', v: 't', dep: ['x'] }); });
});

describe('what is yours to choose', () => {
  it.each([
    ['your u', ownLetter(P('int x (x^2+1)^5 dx'), null, 'x^2+1'), '∫ u^5/2 du'], ['its ends too', ownLetter(P('int_0^1 x (x^2+1)^5 dx'), null, 'w = x^2+1'), '∫_{1}^{2} w^5/2 dw'],
    ['x by an angle', ownLetter(P('int_0^3 sqrt(9-x^2) dx'), null, 'x = 3 sin(θ)'), '∫_{0}^{π/2} 3 sqrt(9 − (3 sin(θ))^2) cos(θ) dθ'], ['no x in it', ownLetter(P('int x dx'), null, 't^2'), '!! Your u should have x in it, like u = x^2 + 1.'],
    ['a letter in use', ownLetter(P('int a x dx'), null, 'a = x^2'), '!! a is in use already. Pick another letter.'],
    ['your parts', ownParts(P('int x^2 e^x dx'), null, 'x^2'), 'x^2e^x − ∫ 2xe^x dx'], ['the other way round', ownParts(P('int x e^x dx'), null, 'u = e^x'), 'x^2e^x/2 − ∫ x^2e^x/2 dx'], ['a rest that takes a letter of its own', ownParts(P('int t cos(t) sin(t) dt'), null, 't'), '−t cos(t)^2/2 + ∫ cos(t)^2/2 dt'], ['over a number', ownParts(P('int t sin(2t)/2 dt'), null, 't'), '−t cos(2t)/4 + ∫ cos(2t)/4 dt'], ['half of the square above', ownParts(P('int t^3 e^(t^2) dt'), null, 't^2'), 't^2e^(t^2)/2 − ∫ te^(t^2) dt'],
    ['ln x is all u', ownParts(P('int ln(x) dx'), null, 'ln(x)'), 'x ln(x) − ∫ 1 dx'],
    ['an ∫ cut', cutAt(P('int_0^3 |x-1| dx'), null, 'int', '1'), '∫_{0}^{1} |x − 1| dx + ∫_{1}^{3} |x − 1| dx'], ['a Σ cut', cutAt(P('sum_{k=1}^n k^2'), null, 'sum', 'm'), 'Σ_{k=1}^{m} k^2 + Σ_{k=m + 1}^{n} k^2'], ['cut past its end', cutAt(P('sum_{k=1}^5 k'), null, 'sum', '7'), '!! Cut it at a whole number from 1 on, before 5.'],
    ['counted from 1', startAt(P('sum_{n=2}^∞ 1/n^2'), null, '1'), 'Σ_{n=1}^{∞} 1/((n + 1)^2)'], ['three out', takeOut(P('sum_{n=1}^∞ 1/n^2'), null, '3'), '1 + 1/4 + 1/9 + Σ_{n=4}^{∞} 1/(n^2)'], ['from the other end', turned(P('sum_{k=1}^n k'), null), 'Σ_{k=1}^{n} (1 + n − k)'],
    ['ends swapped', endsSwapped(P('int_0^2 x^2 dx'), null), '−∫_{2}^{0} x^2 dx'], ['one ∫ a term', eachTerm(P('int (x^2 - 3x) dx'), null, 'int'), '∫ x^2 dx + ∫ −3x dx'], ['the number out', numberOut(P('int_0^1 (x^2)/5 dx'), null, 'int'), '(1/5) ∫_{0}^{1} x^2 dx'],
    ['xˣ through its log', throughLog(P('d/dx(x^x)'), null), 'x^x d/dx(ln(x^x))'], ['as rectangles', asRectangles(P('int_0^2 x^2 dx'), null), 'lim_{n→∞} Σ_{i=1}^{n} (2i/n)^2(2/n)'],
  ])('%s', (_, r, want) => expect(T(r)).toBe(want));
});
