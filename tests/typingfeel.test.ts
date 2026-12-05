// Typing maths as it reads (Desmos): two signs that mean one sign become it, and a word with nothing
// else it could become is maths the moment it is typed (paper.ts plays words.now/ends).
import { it, expect, describe } from 'vitest';
import { MathEdit, marked } from '../src/doc/mathed/edit';
import { now, ends, prefixed } from '../src/doc/mathed/words';

const t = (s: string) => { const e = new MathEdit(); e.type(s); return e.latex; };

describe('signs typed as plain text', () => {
  it('<= >= != -> => <=> +- ... become one sign; the rest stay as typed', () => {
    expect([t('x<=1'), t('x>=1'), t('x!=1'), t('x->0'), t('a=>b'), t('a<=>b'), t('x+-1'), t('1,2,...,n'), t('x=-1'), t('|x|-1'), t('x^2<=1'), t('x<-1')]).toEqual(
      ['x\\le1', 'x\\ge1', 'x\\ne1', 'x\\to0', 'a\\Rightarrow b', 'a\\iff b', 'x\\pm1', '1,2,\\dots,n', 'x=-1', '|x|-1', 'x^2\\le1', 'x<-1']);
  });
});

describe('words that are maths at once', () => {
  it('a word with no longer word behind it goes at once; one that may grow waits', () => {
    expect(now('pi')?.word).toBe('pi');
    expect(now('sqrt')?.word).toBe('sqrt');
    expect(now('xtheta')?.word).toBe('theta');
    expect(now('in')).toBeNull();          // int, inf
    expect(now('sin')).toBeNull();         // sinh
    expect(now('epsi')).toBeNull();        // epsilon, not psi
    expect(now('R')).toBeNull();           // a capital is mostly a letter
    expect(now('and')).toBeNull();         // a, n, d may be a product: waits for a space
    expect(prefixed('vareps', 3)).toBe(true);
  });
  it('a waiting word and a letter that cannot go on with it: the word is taken', () => {
    expect(ends('sin', 'sin', 'x')).toBe(true);
    expect(ends('sin', 'sin', 'h')).toBe(false);
    expect(ends('sin', 'sin', 't')).toBe(true);   // sin t, not s∫
    expect(ends('in', 'in', 't')).toBe(false);
    expect(ends('epsi', 'psi', 'l')).toBe(false);
  });
});

describe('the caret adds nothing to the maths', () => {
  it('the drawn formula is the formula with the atom beside the caret wrapped (spacing kept)', () => {
    const e = new MathEdit('-x+1');
    for (let i = 0; i <= e.root.length; i++) {
      e.caret = { path: [], i };
      const m = marked(e);
      expect(m.replace(/\\htmlId\{tx-caret(-e)?\}\{((?:[^{}]|\{[^{}]*\})*)\}/, '$2')).toBe('-x+1');
    }
    const s = new MathEdit('\\sum_{n=1}^N a_n');
    s.caret = { path: [], i: 0 };
    expect(marked(s)).toBe('\\htmlId{tx-caret}{\\sum_{n=1}^N}a_n');   // limits stay on the sum
  });
});

describe('LaTeX typed by hand, matrices, text', () => {
  const k = (keys: (string)[]) => { const e = new MathEdit(); for (const x of keys) { if (x.startsWith('\\')) e.command(x.slice(1)); else for (const c of x) e.key(c); } return e.latex; };
  it('braces after a command fill its slots, as LaTeX reads them', () => {
    expect(k(['\\frac', '{a}{b}'])).toBe('\\frac{a}{b}');
    expect(k(['\\mathbb', '{R}'])).toBe('\\mathbb{R}');
    expect(k(['\\sqrt', '[3]{x}'])).toBe('\\sqrt[3]{x}');
    expect(k(['\\hat', '{x}+1'])).toBe('\\hat{x}+1');
    expect(k(['\\binom', '{n}{k}'])).toBe('\\binom{n}{k}');
  });
  it('lim then _ does not make a second subscript', () => {
    const e = new MathEdit(); e.take(0, '\\lim_{}'); e.type('_x\\to0');
    expect(e.latex).toBe('\\lim_{x\\to0}');
  });
  it('\\text{…} takes words with spaces; } leaves', () => {
    const e = new MathEdit(); e.type('x=1'); e.command('text'); for (const c of ' if x>0') e.key(c); e.key('}'); e.key('y');
    expect(e.latex).toBe('x=1\\text{ if x>0}y');
  });
  it('& is the next cell (a new column at the end), newrow a new row', () => {
    const e = new MathEdit(); e.command('pmatrix'); e.key('a'); e.key('&'); e.key('b'); e.key('&'); e.key('c'); e.key('newrow'); e.key('d');
    expect(e.latex.replace(/ /g, '')).toBe('\\begin{pmatrix}a&b&c\\\\d&&\\end{pmatrix}');
  });
  it('Delete takes what is after the caret', () => {
    const e = new MathEdit('x+1'); e.caret = { path: [], i: 1 }; e.key('Delete');
    expect(e.latex).toBe('x1');
  });
});

describe('LaTeX habits typed straight in', () => {
  it('a comma leaves a power but not a subscript; a log base ends at its digits; an accent holds one letter', () => {
    expect([t('x^2,y'), t('a_i,j'), t('\\log_2x'), t('\\log_10x'), t('a_2n'), t('\\hat{x}+1'), t('\\bar x+\\vec v'), t('\\overline{a+b}')]).toEqual(
      ['x^2,y', 'a_{i,j}', '\\log_2x', '\\log_{10}x', 'a_{2n}', '\\hat{x}+1', '\\bar{x}+\\vec{v}', '\\overline{a+b}']);
  });
  it('<-> is ↔', () => expect(t('a<->b')).toBe('a\\leftrightarrow b'));
  it('\\left and \\right take the delimiters typed after them', () => {
    expect([t('\\left\\langle u\\right\\rangle+1'), t('\\left[x\\right.+1'), t('\\left(x\\right)'), t('\\left\\lVert v\\right\\rVert')]).toEqual(
      ['\\left\\langle u \\right\\rangle+1', '\\left[ x \\right.+1', '\\left( x \\right)', '\\left\\lVert v \\right\\rVert']);
  });
  it('Enter on an empty last row of a matrix leaves it; empty last rows go when the formula closes', () => {
    const e = new MathEdit();
    e.type('\\pmatrix'); e.type('a&b'); e.key('newrow'); e.type('c&d'); e.key('newrow');
    expect(e.latex).toBe("\\begin{pmatrix}a & b \\\\ c & d \\\\  & \\end{pmatrix}");
    e.key('newrow'); e.type('+1');
    expect(e.latex).toBe('\\begin{pmatrix}a & b \\\\ c & d\\end{pmatrix}+1');
    const f = new MathEdit(); f.type('\\pmatrix'); f.type('a&b'); f.tidy();
    expect(f.latex).toBe('\\begin{pmatrix}a & b\\end{pmatrix}');
  });
});

describe('read as it is written (judge round 2)', () => {
  // \names typed as LaTeX (the paper's backslash), not picked from a menu
  const t = (s: string) => { const e = new MathEdit(); e.type(s, true); return e.latex; };
  it('a subscript of digits ends at a sign; a letter one holds n+1; a _ after a sign starts a new subscript', () => {
    expect([t('x_1,...,x_n'), t('x_i,...,x_n'), t('a_n+a_12'), t('a_1+a_2'), t('x_n+1'), t('a_i,j'), t('a_n+1+a_1')]).toEqual(
      ['x_1,\\dots,x_n', 'x_i,\\dots,x_n', 'a_n+a_{12}', 'a_1+a_2', 'x_{n+1}', 'a_{i,j}', 'a_{n+1}+a_1']);
  });
  it('a space ends a sum’s bound unless the bound waits for its pair', () => {
    expect([t('\\sum_i a_i'), t('\\sum_n=1 N'), t('\\int_0 1'), t('\\int_D f'), t('\\prod_k a_k')]).toEqual(
      ['\\sum_ia_i', '\\sum_{n=1}^N', '\\int_0^1', '\\int_Df', '\\prod_ka_k']);
  });
  it('TeX’s one-token rule for \\frac and \\sqrt typed as LaTeX; braces hold as many as you like', () => {
    expect([t('\\frac12'), t('\\frac1{x+1}'), t('\\frac{a+b}{c-1}+1'), t('\\sqrt2x'), t('\\frac\\pi2')]).toEqual(
      ['\\frac{1}{2}', '\\frac{1}{x+1}', '\\frac{a+b}{c-1}+1', '\\sqrt{2}x', '\\frac{\\pi}{2}']);
    const e = new MathEdit(); e.command('frac'); e.type('12');   // the menu's fraction: not TeX, as Desmos
    expect(e.latex).toBe('\\frac{12}{}');
  });
  it('x^2/2 is (x^2)/2; n!/k! keeps the factorials; a space after ∂ stays in the bottom', () => {
    expect([t('x^2/2'), t('e^{-x^2/2}'), t('n!/k!'), t('\\partial f/\\partial x'), t('x^12/2')]).toEqual(
      ['\\frac{x^2}{2}', 'e^{-\\frac{x^2}{2}}', '\\frac{n!}{k!}', '\\frac{\\partial f}{\\partial x}', 'x^{\\frac{12}{2}}']);
  });
  it('\\begin{pmatrix} typed is the matrix; ~ is ∼; |-> is ↦; a letter after a space starts a new word', () => {
    expect(t('\\begin{pmatrix}1&2')).toBe('\\begin{pmatrix}1 & 2 \\\\  & \\end{pmatrix}');
    expect([t('a~b'), t('x|->y')]).toEqual(['a\\sim b', 'x\\mapsto y']);
    const e = new MathEdit(); e.type('x in'); expect(e.letters()).toBe('in');
  });
});
