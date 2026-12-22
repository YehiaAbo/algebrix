import { describe, expect, it } from 'vitest';
import { labelTex } from '../src/ui/mathlabel';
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
