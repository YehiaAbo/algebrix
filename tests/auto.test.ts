import { describe, it, expect } from 'vitest';
import { Doc, PBlock } from '../src/doc/model';
import { typeAuto, toTex, mathsWord, flip } from '../src/doc/auto';
import { Pos } from '../src/doc/edit';

/** a sentence typed key by key into an empty paragraph; what the paper holds, with formulas as $…$ */
function typed(s: string): string {
  const d: Doc = { v: 1, title: 'T', blocks: [{ id: 'p', k: 'p', runs: [] }] };
  let p: Pos = { id: 'p', run: 0, at: 0 };
  for (const c of s) p = typeAuto(d, p, c).pos;
  return (d.blocks[0] as PBlock).runs.map(r => (r.t === 'text' ? r.s : r.t === 'math' ? `$${r.latex}$` : '')).join('');
}

describe('maths found as you type', () => {
  it('words stay words; a lone letter, an operator or a maths name is maths', () => {
    expect(typed('Let f be smooth. ')).toBe('Let $f$ be smooth. ');
    expect(typed('This is a test. ')).toBe('This is a test. ');
    expect(typed('I think so. ')).toBe('I think so. ');
    expect(typed('then x^2 is positive ')).toBe('then $x^{2}$ is positive ');
    expect(typed('the angle alpha is small ')).toBe('the angle $\\alpha$ is small ');
    expect(typed('we have f(x,y) here ')).toBe('we have $f(x,y)$ here ');
  });
  it('one formula across spaces: = + in, a number after an operator, a lone a beside one', () => {
    expect(typed('so x^2 + y^2 = r^2 holds ')).toBe('so $x^{2} + y^{2} = r^{2}$ holds ');
    expect(typed('take x = 3 and go ')).toBe('take $x = 3$ and go ');
    expect(typed('for x in D we ')).toBe('for $x \\in D$ we ');
    expect(typed('take a = b + 1 now ')).toBe('take $a = b + 1$ now ');
    expect(typed('for x in the plane ')).toBe('for $x$ in the plane ');
    expect(typed('then f_xy = f_yx and ')).toBe('then $f_{xy} = f_{yx}$ and ');
    expect(typed('with f = x^3 y^2 both ')).toBe('with $f = x^{3} y^{2}$ both ');
  });
  it('punctuation ends a formula; a decimal does not', () => {
    expect(typed('so x = 3.14. Next ')).toBe('so $x = 3.14$. Next ');
    expect(typed('so x = 3. Next ')).toBe('so $x = 3$. Next ');
    expect(typed('points x, y and z ')).toBe('points $x$, $y$ and $z$ ');
    expect(typed('the set {1, 2, 3} is ')).toBe('the set $\\{1, 2, 3\\}$ is ');
  });
  it('prose that looks like maths stays prose', () => {
    expect(typed("we don't know and/or care. Example 22 shows it. ")).toBe("we don't know and/or care. Example 22 shows it. ");
    expect(typed('a subset of it, in part ')).toBe('a subset of it, in part ');
  });
  it('typed names and marks as LaTeX', () => {
    expect(toTex('x^2')).toBe('x^{2}');
    expect(toTex('e^(i pi)')).toBe('e^{i \\pi}');
    expect(toTex('a_n -> 0')).toBe('a_{n} \\to 0');
    expect(toTex('sqrt(x+1)')).toBe('\\sqrt{x+1}');
    expect(toTex('f: RR -> RR')).toBe('f: \\mathbb{R} \\to \\mathbb{R}');
    expect(toTex('x in D')).toBe('x \\in D');
    expect(toTex('int_0^oo f')).toBe('\\int_{0}^{\\infty} f');
    expect(mathsWord('x-axis')).toBe(false);
  });
  it('Ctrl+Space flips the last piece', () => {
    const d: Doc = { v: 1, title: 'T', blocks: [{ id: 'p', k: 'p', runs: [] }] };
    let p: Pos = { id: 'p', run: 0, at: 0 };
    for (const c of 'Let A ') p = typeAuto(d, p, c).pos;
    expect((d.blocks[0] as PBlock).runs.length).toBe(1);
    p = flip(d, { id: 'p', run: 0, at: 5 });
    expect((d.blocks[0] as PBlock).runs.map(r => r.t)).toEqual(['text', 'math', 'text']);
    // right after the space too, and after a mark
    const e: Doc = { v: 1, title: 'T', blocks: [{ id: 'p', k: 'p', runs: [{ t: 'text', s: 'take B, ' }] }] };
    const q = flip(e, { id: 'p', run: 0, at: 8 });
    expect((e.blocks[0] as PBlock).runs.map(r => (r.t === 'text' ? r.s : `$${(r as { latex: string }).latex}$`)).join('')).toBe('take $B$, ');
    expect(q).toEqual({ id: 'p', run: 2, at: 2 });
  });
});
