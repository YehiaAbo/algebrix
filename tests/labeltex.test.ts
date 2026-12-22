import { describe, expect, it } from 'vitest';
import { labelTex, pieces } from '../src/ui/mathlabel';
import { docLatex, Doc } from '../src/doc/model';
import { readLatex } from '../src/doc/latexin';

describe('a move\'s name as a paper writes it', () => {
  const said: [string, string][] = [
    ['by parts: u = x^2', 'by parts: $u=x^{2}$'],
    ['move 2x across', 'move $2x$ across'],
    ['move 3 across', 'move 3 across'],
    ['× 4x to clear fractions', '$\\times 4x$ to clear fractions'],
    ['÷ 3', '$\\div 3$'],
    ['zero product: one factor is 0', 'zero product: one factor is 0'],
    ['R₂ − 3R₁', '$R_{2}-3R_{1}$'],
    ['simplify', 'simplify'],
    ['x ≈ 0.739085', '$x$ $\\approx 0.739085$'],
    ['x = −0.6191', '$x$ $= -0.6191$'],
    ['x = 0.5', '$x=\\frac{1}{2}$'],
  ];
  it.each(said)('%s', (label, tex) => { expect(labelTex(label)).toBe(tex); });
  it('goes out in \\text{} and comes back the same', () => {
    const doc = { title: 'T', blocks: [{ id: 'a', k: 'math', latex: '\\int x^2e^x\\,dx', lines: [{ latex: '=x^2e^x-\\int 2xe^x\\,dx', rule: 'by parts: $u = x^{2}$' }] }] } as unknown as Doc;
    const tex = docLatex(doc);
    expect(tex).toContain('&& \\text{by parts: $u = x^{2}$}');
    const back = readLatex(tex).blocks[0];
    expect(back.k === 'math' && back.lines[0].rule).toBe('by parts: $u = x^{2}$');
  });
});

describe('maths inside a sentence', () => {
  it('ends where the sentence does: the keys named after it are not part of it', () => {
    const got = pieces('Equation 2: u = x². C k changes the d of it.', true);
    expect(got.filter(p => typeof p !== 'string')).toEqual([{ math: 'u = x²', sym: undefined }]);
    expect(got.map(p => (typeof p === 'string' ? p : p.math)).join('')).toBe('Equation 2: u = x². C k changes the d of it.');
  });
});

it('the entries of a vector are one piece of maths, not two', () => {
  expect(pieces('∫_{0}^{1} ⟨−2 sin(t), cos(t)⟩·⟨1, t⟩ dt', false)).toHaveLength(1);
});
