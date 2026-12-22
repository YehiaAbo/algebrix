import { describe, it, expect } from 'vitest';
import katex from 'katex';
import { parse, latex } from '../src/doc/mathed/tree';

/** what KaTeX draws for a string (the page's renderer), so two strings can be compared as drawings */
// Plain {…} groups add a wrapper span but draw nothing, so wrappers and closing tags are dropped: what
// is left is every glyph with its size and position, in order.
const draw = (s: string) => katex.renderToString(s, { throwOnError: false, displayMode: true, output: 'html' })
  .replace(/<span class="mord( mtight)?">|<\/span>/g, '');

/** maths as it is written in multivariable calculus books and on Overleaf */
export const CORPUS = String.raw`
x^2+y^2=1
f(x,y)=x^2y-3xy^3
\frac{\partial f}{\partial x}=2xy-3y^3
\frac{\partial^2 f}{\partial x\,\partial y}
f_{xy}=f_{yx}
\nabla f(x,y)=\left\langle f_x(x,y), f_y(x,y)\right\rangle
\iint_D \left(\frac{\partial Q}{\partial x}-\frac{\partial P}{\partial y}\right)dA=\oint_C P\,dx+Q\,dy
\int_0^{2\pi}\int_0^1 r^2\cos\theta\,r\,dr\,d\theta
\iiint_E f(x,y,z)\,dV
\int_a^b f(x)\,dx = F(b)-F(a)
\sum_{n=1}^{\infty}\frac{1}{n^2}=\frac{\pi^2}{6}
\lim_{(x,y)\to(0,0)}\frac{x^2y}{x^4+y^2}
\mathbf{r}(t)=\langle \cos t,\sin t, t\rangle
\vec{F}=P\,\mathbf{i}+Q\,\mathbf{j}+R\,\mathbf{k}
\|\mathbf{v}\|=\sqrt{v_1^2+v_2^2+v_3^2}
\operatorname{curl}\mathbf{F}=\nabla\times\mathbf{F}
\det\begin{pmatrix} a & b \\ c & d \end{pmatrix}=ad-bc
\begin{vmatrix} \mathbf{i} & \mathbf{j} & \mathbf{k} \\ 1 & 2 & 3 \\ 4 & 5 & 6 \end{vmatrix}
f(x)=\begin{cases} x^2 & \text{if } x\ge 0 \\ -x & \text{otherwise} \end{cases}
\begin{aligned} u &= x+y \\ v &= x-y \end{aligned}
\frac{\partial(x,y)}{\partial(u,v)}=\left|\begin{array}{cc} x_u & x_v \\ y_u & y_v \end{array}\right|
\mathbb{R}^3\setminus\{0\}
\{(x,y)\in\mathbb{R}^2 : x^2+y^2<1\}
e^{-x^2}
e^{i\pi}+1=0
x_{n+1}=x_n-\frac{f(x_n)}{f'(x_n)}
\sqrt[3]{x^3+1}
\overline{z}\cdot z=|z|^2
\hat{\mathbf{n}}\,dS
\underbrace{1+1+\cdots+1}_{n}
\overset{\text{def}}{=}
\left.\frac{d}{dt}\right|_{t=0}
{}^nC_k
\binom{n}{k}
D_{\mathbf{u}}f=\nabla f\cdot\mathbf{u}
\mathcal{L}\{f\}(s)
\int_{\partial S}\omega=\int_S d\omega
\alpha\beta\gamma x
\forall\epsilon>0\,\exists\delta>0
a\quad b\qquad c\;d\!e
x^{2^{2^{x}}}
\frac{1}{1+\frac{1}{1+\frac{1}{x}}}
\sqrt{\sqrt{\sqrt{x}}}
e^{\int_0^x \frac{\sin t}{t}\,dt}
\int_{0}^{\sqrt{1-x^{2}}} f
\sum_{\substack{i<j}} a_{ij}
`.trim().split('\n');

describe('maths tree: LaTeX in and out', () => {
  it.each(CORPUS)('%s draws the same after a round trip', s => {
    const out = latex(parse(s));
    expect(draw(out)).toBe(draw(s));
    // and a second trip changes nothing
    expect(latex(parse(out))).toBe(out);
  });

  it('keeps scripts on the integral together: upper limit with its own power', () => {
    const r = parse('\\int_0^{x^2} t\\,dt');
    expect(r[1]).toMatchObject({ k: 'scr', sub: [{ k: 'sym', t: '0' }], sup: [{ k: 'sym', t: 'x' }, { k: 'scr', sup: [{ k: 'sym', t: '2' }] }] });
  });

  it('keeps what it does not know', () => {
    for (const s of ['\\foo{x}{y}+1', '\\mycmd x', 'a}b']) expect(draw(latex(parse(s)))).toBe(draw(s));
    // an unclosed \left is closed, so it draws instead of erroring
    expect(draw(latex(parse('\\left( x')))).not.toContain('katex-error');
  });

  it('a control word before a letter gets its space back', () => {
    expect(latex(parse('\\alpha x'))).toBe('\\alpha x');
    expect(latex(parse('x\\in A'))).toBe('x\\in A');
  });
});

import { MathEdit } from '../src/doc/mathed/edit';

/** keys typed into an empty formula, and the LaTeX they must make */
const typed = (keys: string) => { const e = new MathEdit(); e.type(keys); return e.latex; };

describe('maths tree: typing by keys', () => {
  it.each([
    // the reported bug: ^ in an integral's upper bound is a power, never a subscript
    ['\\int_0^x^2{ArrowRight}{ArrowRight}t', '\\int_0^{x^2}t'],
    ['\\int_0^1{ArrowRight}f', '\\int_0^1f'],
    ['x^n_k', 'x^{n_k}'],
    // operators and space leave a power, as the old box did
    ['a^2+b^2=c^2', 'a^2+b^2=c^2'],
    ['x_n+1', 'x_{n+1}'],
    ['x_n=1', 'x_n=1'],
    ['e^x y', 'e^xy'],
    ['1/2 x', '\\frac{1}{2}x'],
    ['\\sum_n=1 \\infty 1/n', '\\sum_{n=1}^\\infty\\frac{1}{n}'],
    ['\\lim_x\\to0^+  f', '\\lim_{x\\to0^+}f'],
    ['\\int_0 1 x', '\\int_0^1x'],
    // weird nesting: structures inside structures inside scripts
    ['\\sqrt\\frac\\pmatrix 1{Tab}x^2{ArrowRight}{Tab}0{Tab}1{Tab}{Tab}2', '\\sqrt{\\frac{\\begin{pmatrix}1 & x^2 \\\\ 0 & 1\\end{pmatrix}}{2}}'],
    ['f(x)=\\cases x^2{ArrowRight}{Tab}x>0{Tab}0{Tab}\\text', 'f(x)=\\begin{cases}x^2 & x>0 \\\\ 0 & \\text{}\\end{cases}'],
    ['e^e^e^e', 'e^{e^{e^e}}'],
    ['\\int_\\int_0^1{ArrowRight}{ArrowRight}^2', '\\int_{\\int_0^1}^2'],
    ['\\sum_k_j', '\\sum_{k_j}'],
    ['\\frac\\frac a{Tab}b{Tab}{Tab}\\frac c{Tab}d', '\\frac{\\frac{a}{b}}{\\frac{c}{d}}'],
    ['\\left\\root 3{Tab}x^2', '\\left( \\sqrt[3]{x^2} \\right)'],
    ['\\int_a^b{ArrowRight}{ArrowRight}', '\\int_a^b'],
    ['x_n^2', 'x_n^2'],
    ['e^x^2', 'e^{x^2}'],
    ['x^2^2^x', 'x^{2^{2^x}}'],
    ['2x/3', '\\frac{2x}{3}'],
    ['a+b/c', 'a+\\frac{b}{c}'],
    ['(a+b)/2', '\\frac{a+b}{2}'],
    ['(a+b)(c+d)/2', '\\frac{(a+b)(c+d)}{2}'],
    ['1/1+1/x', '\\frac{1}{1+\\frac{1}{x}}'],
    ['\\sqrt\\sqrt\\sqrt x', '\\sqrt{\\sqrt{\\sqrt{x}}}'],
    ['\\sqrt x^2{ArrowRight}{ArrowRight}+1', '\\sqrt{x^2}+1'],
    ['\\mathbb R^3', '\\mathbb{R^3}'],
    ['\\mathbb R{ArrowRight}^3', '\\mathbb{R}^3'],
    ['e^\\int_0^x\\frac\\sin t{Tab}t{Tab}dt', 'e^{\\int_0^{x\\frac{\\sin t}{t}dt}}'],
    ['\\sum_n=1{ArrowUp}\\infty{ArrowRight}1/n^2', '\\sum_{n=1}^\\infty\\frac{1}{n^2}'],
    // brackets that grow (as Desmos): plain when they hold something short, \left \right when tall
    ['f(x)=2(x+1)', 'f(x)=2(x+1)'],
    ['(x^2)', '(x^2)'],
    ['(x^2+1)^3', '(x^2+1)^3'],
    ['(1/2)', '\\left( \\frac{1}{2} \\right)'],
    ['(\\sum_n{ArrowRight}a_n)^2', '\\left( \\sum_na_n \\right)^2'],
    ['[0,1)', '[0,1)'],
    ['(a,b]', '(a,b]'],
    ['((x))', '((x))'],
    ['(x', '(x)'],
    ['x+1{ArrowLeft}{ArrowLeft}{ArrowLeft}(', '(x+1)'],
    ['x+1{ArrowLeft}{ArrowLeft}{ArrowLeft}({ArrowRight}{ArrowRight})', '(x+)1'],
    ['(x){ArrowLeft})', '(x)'],
    ['(x))', '(x))'],
    ['(\\sqrt x)', '(\\sqrt{x})'],
    ['(x){Backspace}{Backspace}y)', '(y)'],
    ['(a+b)/2', '\\frac{a+b}{2}'],
    ['2(a+b)/2', '\\frac{2(a+b)}{2}'],
    ['|h|/h', '\\frac{|h|}{h}'],
    ['a+|x|/2', 'a+\\frac{|x|}{2}'],
    ['1//n', '1/n'],
    ['|h|//h', '|h|/h'],
    ['M^u{ArrowRight}_Q{ArrowRight}=1', 'M^u_Q=1'],
    ['D_{\\sum_{i=1}^k{ArrowRight}a}f', 'D_{\\sum_{i=1}^ka}f'],
    // { at the start of a script holds it open, as LaTeX's braces: + and space stay in, } leaves
    ['e^{x+1}+2', 'e^{x+1}+2'],
    ['e^{-t x}dt', 'e^{-tx}dt'],
    ['x_{n+1}=x_n', 'x_{n+1}=x_n'],
    ['e^{x^2}+1', 'e^{x^2}+1'],
    ['e^{x^2{ArrowRight}}+1', 'e^{x^2}+1'],
    // { elsewhere: set braces that grow, } closes them
    ['A=}', 'A=\\}'],
    ['a{', 'a\\{\\}'],
    ['{1/n :n>0}', '\\left\\{ \\frac{1}{n}:n>0 \\right\\}'],
  ])('%s', (keys, out) => expect(typed(keys)).toBe(out));

  it('a selection: Shift+arrows take whole atoms, then the structure around; typing replaces it, ( wraps it, / tops it, \\sqrt holds it', () => {
    const sel = (src: string, at: number, n: number, then: string) => {
      const e = new MathEdit(src);
      e.caret = { path: [], i: at };
      for (let k = 0; k < Math.abs(n); k++) e.select(n > 0 ? 1 : -1);
      e.type(then);
      return e.latex;
    };
    expect(sel('x+1=0', 0, 3, '(')).toBe('(x+1)=0');
    expect(sel('x+1=0', 0, 3, '/2')).toBe('\\frac{x+1}{2}=0');
    expect(sel('x+1=0', 3, -3, '\\sqrt')).toBe('\\sqrt{x+1}=0');
    expect(sel('x+1=0', 0, 3, 'y')).toBe('y=0');
    expect(sel('x+1=0', 0, 3, '{Backspace}')).toBe('=0');
    expect(sel('a+b', 3, -2, '{ArrowLeft}c')).toBe('ac+b');
    // past the end of a slot the whole structure is selected
    const e = new MathEdit('\\frac{a}{b}+c');
    e.caret = { path: [{ at: 0, slot: 'a' }], i: 0 };
    e.select(1); e.select(1);
    expect(e.latex).toBe('\\frac{a}{b}+c');
    expect(latex(e.selected())).toBe('\\frac{a}{b}');
    e.selectAll();
    e.type('(');
    expect(e.latex).toBe('\\left( \\frac{a}{b}+c \\right)');
  });

  it('brackets read from LaTeX are a pair: ⌫ behind them opens the right one again, and they go out as written', () => {
    const e = new MathEdit('f(x)+[a,b)');
    expect(e.latex).toBe('f(x)+[a,b)');
    e.caret = { path: [], i: 2 };
    e.type('{Backspace}');
    expect(e.caret.path.length).toBe(1);
    e.type('{Backspace}y)');
    expect(e.latex).toBe('f(y)+[a,b)');
    expect(new MathEdit('(\\frac12)').latex).toBe('(\\frac{1}{2})');
  });

  it('/ with nothing before gives an empty top to fill', () => {
    const e = new MathEdit(); e.type('/');
    expect(e.latex).toBe('\\frac{}{}');
    expect(e.caret.path[0].slot).toBe('a');
  });

  it('backspace: an empty power goes, a full one is entered, a slot start takes it apart', () => {
    const e = new MathEdit(); e.type('x^{Backspace}');
    expect(e.latex).toBe('x');
    e.type('^2{ArrowRight}{Backspace}');
    expect(e.latex).toBe('x^2');
    expect(e.caret.path.length).toBe(1);
    e.type('{Backspace}{Backspace}');
    expect(e.latex).toBe('x');
    const f = new MathEdit(); f.type('1/2{Backspace}{Backspace}');
    expect(f.latex).toBe('1');
    const g = new MathEdit(); g.type('a/b{ArrowLeft}{Backspace}');
    expect(g.latex).toBe('ab');
  });

  it('the caret walks every slot in reading order and comes out the other side', () => {
    const e = new MathEdit('\\frac{a}{b}+\\int_0^1');
    e.caret = { path: [], i: 0 };
    const seen: string[] = [];
    for (let n = 0; n < 20; n++) { e.key('ArrowRight'); seen.push(e.caret.path.map(s => s.slot).join('/') + '@' + e.caret.i); }
    expect(seen.slice(0, 9)).toEqual(['a@0', 'a@1', 'b@0', 'b@1', '@1', '@2', '@3', 'sub@0', 'sub@1']);
    expect(e.caret).toEqual({ path: [], i: 4 });
    for (let n = 0; n < 20; n++) e.key('ArrowLeft');
    expect(e.caret).toEqual({ path: [], i: 0 });
  });

  it('every corpus formula survives being walked and typed into', () => {
    for (const s of CORPUS) {
      const e = new MathEdit(s);
      e.caret = { path: [], i: 0 };
      for (let n = 0; n < 200; n++) e.key('ArrowRight');
      expect(e.caret.path).toEqual([]);
      e.caret = { path: [], i: 0 };
      // type a power and a fraction in every place the caret reaches
      for (let n = 0; n < 60; n++) { e.key('ArrowRight'); if (n % 7 === 0) e.type('y^2{ArrowRight}/3{ArrowRight}'); }
      expect(draw(e.latex)).not.toContain('katex-error');
    }
  });
});

import fc from 'fast-check';

describe('maths tree: any keys, in any order', () => {
  const KEYS = ['x', '2', '+', '(', ')', '^', '_', '/', '=', '{ArrowLeft}', '{ArrowRight}', '{ArrowUp}', '{ArrowDown}', '{Tab}', '{Backspace}',
    '\\int', '\\sum', '\\frac', '\\sqrt', '\\mathbb', '\\pmatrix', '\\cases', '\\left', '\\root', '\\alpha', '\\text', '[', ']', '{', '}', ' ', 'SL', 'SR'];
  it('never breaks: the caret is always in a real slot, the maths always draws, and it reads back the same', () => {
    fc.assert(fc.property(fc.array(fc.constantFrom(...KEYS), { maxLength: 60 }), keys => {
      const e = new MathEdit();
      for (const k of keys) {
        if (k === 'SL' || k === 'SR') e.select(k === 'SL' ? -1 : 1); else e.type(k);
        const row = e.row();
        expect(e.caret.i).toBeGreaterThanOrEqual(0);
        expect(e.caret.i).toBeLessThanOrEqual(row.length);
      }
      const s = e.latex;
      expect(latex(parse(s))).toBe(s);
      expect(draw(s)).not.toContain('katex-error');
    }), { numRuns: 3000 });
  });
});

import { suggest } from '../src/doc/mathed/words';

describe('maths tree: words become maths', () => {
  const take = (keys: string, pick = 0) => {
    const e = new MathEdit(); e.type(keys);
    const s = suggest(e.letters())!;
    e.take(s.word.length, s.items[pick][0]);
    return e;
  };
  it('the longest word wins, and a lone capital only on its own', () => {
    expect(suggest('xint')?.word).toBe('int');
    expect(suggest('beta')?.word).toBe('beta');
    expect(suggest('xR')).toBe(null);
    expect(suggest('R')?.items[1][0]).toBe('\\mathbb{R}');
    expect(suggest('RR', { RR: '\\mathbb{R}' })?.items[0]).toEqual(['\\mathbb{R}', '\\RR']);
  });
  it('a choice goes in with the caret in its first empty slot', () => {
    const e = take('int', 1);
    expect(e.latex).toBe('\\int_{}^{}');
    expect(e.caret.path.map(s => s.slot)).toEqual(['sub']);
    e.type('0 1 x');
    expect(e.latex).toBe('\\int_0^1x');
    const f = take('2sqrt'); f.type('x');
    expect(f.latex).toBe('2\\sqrt{x}');
    const g = take('inf');
    expect(g.latex).toBe('\\infty');
    expect(g.caret).toEqual({ path: [], i: 1 });
    const m = take('matrix'); m.type('1{Tab}2{Tab}3{Tab}4');
    expect(m.latex).toBe('\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}');
  });
});

it('⌫ at the start of words takes the \\text away, and their spaces, which are nothing in maths', () => {
  const e = new MathEdit(); e.type('\\text'); e.type('a b{ArrowLeft}{ArrowLeft}{ArrowLeft}{Backspace}');
  expect(e.latex).toBe('ab');
  expect(e.caret.i).toBe(0);
});
