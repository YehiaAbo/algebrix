// The ways papers write one quantity, read as one: accents, other alphabets, Δx, any subscript (src/engine/letters.ts).
import { describe, expect, it } from 'vitest';
import { evaluate, symbols, sum, sym, num, Env, Node } from '../src/engine/ast';
import { finishCalc, hasCalc } from '../src/engine/calcmoves';
import { dependsOn, substitute, unknowns } from '../src/engine/calculus';
import { follows, judge } from '../src/engine/judge';
import { fromLatex, toLatex } from '../src/engine/latex';
import { fitting, indexedValue, keysOf, nameParts, reindexed } from '../src/engine/letters';
import { verify } from '../src/engine/moves';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { expandAll } from '../src/engine/rewrite';
import { newHints, simplify } from '../src/engine/simplify';

const same = (latex: string) => { const e = fromLatex(latex); return e.rel === 'expr' ? toLatex(e.lhs) : `${toLatex(e.lhs)}=${toLatex(e.rhs)}`; };

describe('what a paper writes comes to the stage as itself, and goes back as it was', () => {
  it('accents, alphabets, capital Greek, a change, a star, any subscript', () => {
    for (const s of ['\\bar{x}=\\hat{\\theta}+\\tilde{y}_{1}', '\\dot{x}=\\ddot{\\theta}', '\\vec{F}=m\\vec{a}', '\\mathbb{R}=\\mathcal{L}+\\mathfrak{g}', '\\Phi=\\Gamma+\\Lambda', '\\Delta y=2\\Delta x', '\\Delta \\theta=1',
      '\\ell=\\hbar\\omega', 'x_{n+1}=2x_{n}', 'a_{i,j}=a_{ij}', 'x_{\\max}=1', 'x^{*}=A^{\\dagger}', "\\bar{x}'=y_{1}'", 'n_{k_{1}}=\\sigma_{\\alpha}', '\\left(x^{*}\\right)^{2}=\\bar{x}^{2}', '\\vartheta=\\varrho']) expect(same(s)).toBe(s);
  });
  it('written other ways, the same quantity', () => {
    for (const [a, b] of [['\\overline{z}', '\\bar{z}'], ['\\widehat p', '\\hat{p}'], ['x^\\ast', 'x^{*}'], ["f^\\prime(x)", "f'\\left(x\\right)"], ['x_{\\text{max}}', 'x_{\\max}'], ['v_{\\text{rms}}', 'v_{\\mathrm{rms}}'], ['\\mathscr{L}', '\\mathcal{L}'], ['\\Delta\\,x', '\\Delta x'], ['\\lvert x\\rvert', '\\left|x\\right|'], ['\\bar{x_1}', '\\bar{x}_{1}']]) expect(same(a)).toBe(b);
  });
  it('bold is another letter: 𝐱 = x𝐢 + y𝐣 has x and 𝐱 in it, and two vectors keep the dot between them', () => {
    expect(symbols(fromLatex('\\mathbf{x}=x\\mathbf{i}').rhs)).toEqual(['x', '𝐢']);
    for (const s of ['\\mathbf{F}\\cdot \\mathbf{r}\'\\left(t\\right)', '\\boldsymbol{\\beta}_{0}=\\hat{\\mathbf{x}}', '\\frac{d\\mathbf{r}}{dt}=\\vec{v}', '\\frac{d\\vec{r}}{dt}=\\nabla f\\cdot \\mathbf{u}']) expect(same(s)).toBe(s);
    for (const [a, b] of [['{\\bf F}=m{\\bf a}', '\\mathbf{F}=m\\mathbf{a}'], ['\\mathbf{F_1}', '\\mathbf{F}_{1}'], ['\\bm{y}', '\\boldsymbol{y}'], ['\\mathbf{0}', '0']]) expect(same(a)).toBe(b);
    // at a letter or a point it is the vector there; a length of time in brackets is a product
    expect(fromLatex('\\mathbf{F}(\\mathbf{r}(t))').lhs.k).toBe('call');
    expect(fromLatex('\\mathbf{v}(t_2-t_1)').lhs.k).toBe('mul');
    expect(toText(parseEquation('𝐫(t) = x(t)𝐢 + y(t)𝐣'))).toBe('𝐫(t) = x(t)𝐢 + y(t)𝐣');
    expect(same('\\mathbf{A}\\mathbf{x}=\\mathbf{b}')).toBe('\\mathbf{A}\\mathbf{x}=\\mathbf{b}');
    expect(same('\\mathbf{a}\\times\\mathbf{b}')).toBe('\\mathbf{a}\\times \\mathbf{b}');
    expect(() => fromLatex('\\mathbf{a}\\times x')).toThrow(/cross product, and x isn’t written as a vector/);
    expect(same('2\\times 3x')).toBe('2\\cdot 3x');
  });
  it('sums of vectors keep the dot too, a matrix has none', () => {
    const back = (s: string) => toLatex(parseExpr(s));
    expect(back('(𝐮 + 𝐯)·(𝐮 + 𝐯)')).toBe('\\left(\\mathbf{u}+\\mathbf{v}\\right)\\cdot \\left(\\mathbf{u}+\\mathbf{v}\\right)');
    expect(back('(𝐱 - 2𝐚)·𝐧')).toBe('\\left(\\mathbf{x}-2\\mathbf{a}\\right)\\cdot \\mathbf{n}');
    expect(back('(𝐀 - 𝐁)𝐱')).not.toContain('cdot');
    expect(back('t(𝐮 + 𝐯)')).not.toContain('cdot');
    // the brackets say which two are multiplied to a number
    for (const s of ['(𝐚·𝐛)(𝐜·𝐝)', '(𝐚·𝐛)𝐜', '𝐚(𝐛·𝐜)', '2(𝐮·𝐯)𝐯', '𝐱 = (𝐱·𝐮)𝐮 + (𝐱·𝐯)𝐯']) {
      const [l, r] = s.split(' = '), e = parseExpr(r ?? l);
      expect(toText(e)).toBe(r ?? l);
      expect(toText(fromLatex(toLatex(e)).lhs)).toBe(r ?? l);
    }
    expect(back('2(3𝐮·𝐯)')).not.toContain('left');
  });
  it('the square of a vector is its length squared, and opens as a dot product with itself', () => {
    const open = (s: string) => toText(expandAll(parseExpr(s), newHints()));
    expect(open('|𝐮 + 𝐯|^2')).toBe('|𝐮|^2 + 2𝐮·𝐯 + |𝐯|^2');
    expect(open('(𝐮 + 𝐯)·(𝐮 + 𝐯)')).toBe('|𝐮|^2 + 2𝐮·𝐯 + |𝐯|^2');
    expect(open('(𝐮 + 𝐯)·(𝐮 - 𝐯)')).toBe('|𝐮|^2 − |𝐯|^2');
    expect(open('|𝐮 - 2𝐯|^2')).toBe('|𝐮|^2 − 4𝐮·𝐯 + 4·|𝐯|^2');
    expect(open('|x + y|^2')).toBe('(x + y)^2');
    expect(toText(simplify(parseExpr('|𝐮|^2'), newHints()))).toBe('|𝐮|^2');
  });
  it('two vectors are checked as vectors', () => {
    const says = (a: string, b: string, factor: (e: Env) => number = () => 1) => verify(parseEquation(a), { eq: parseEquation(b), label: '', hints: newHints(), factor, select: null });
    for (const [a, b] of [['𝐰 = 2(𝐮 + 𝐯)', '𝐰 = 2𝐮 + 2𝐯'], ['s = 𝐮·(𝐯 + 𝐰)', 's = 𝐮·𝐯 + 𝐮·𝐰'], ['s = |𝐮 + 𝐯|^2', 's = |𝐮|^2 + 2𝐮·𝐯 + |𝐯|^2'], ['s = d/dt(𝐫(t)·𝐫(t))', "s = 2𝐫(t)·𝐫'(t)"], ['s = 𝐮·𝐯', 's = 𝐯·𝐮'], ['s = |-2𝐮|', 's = 2|𝐮|'], ['y = 𝐱^3 + 1', 'y = 1 + 𝐱^3']]) expect([a, says(a, b)]).toEqual([a, null]);
    for (const [a, b] of [['s = |𝐮·𝐯|', 's = |𝐮||𝐯|'], ['s = |𝐮 + 𝐯|', 's = |𝐮| + |𝐯|'], ['s = (𝐮·𝐯)^2', 's = |𝐮|^2|𝐯|^2']]) expect([a, says(a, b)]).not.toEqual([a, null]);
    expect(says('𝐅 = m𝐚', '𝐅/m = 𝐚', e => 1 / e.m)).toBeNull();
    // and the ticks on the page the same way
    expect(judge('\\mathbf{F}=m\\mathbf{a}', '\\mathbf{a}=\\frac{\\mathbf{F}}{m}').k).toBe('same');
    expect(follows('|\\mathbf{u}+\\mathbf{v}|^2', '=', '|\\mathbf{u}|^2+2\\mathbf{u}\\cdot\\mathbf{v}+|\\mathbf{v}|^2').k).toBe('same');
    expect(follows('|\\mathbf{u}+\\mathbf{v}|', '=', '|\\mathbf{u}|+|\\mathbf{v}|')).toEqual({ k: 'wrong', at: {} });
  });
  it('each is one letter, not a product of the letters of its name', () => {
    expect(symbols(fromLatex('\\bar{x}+\\Delta t\\,\\Phi=\\mathbb{E}').lhs)).toEqual(['x̄', 'Δt', 'Φ'].sort());
    expect(toText(parseExpr('2Δx·Δ x'))).toBe('2ΔxΔ x');
  });
  it('a command it does not know is said, never read as letters', () => {
    for (const s of ['a\\equiv b', 'x\\in\\mathbb{R}', '\\lfloor x\\rfloor=2', '\\overline{AB}=3']) expect(() => fromLatex(s)).toThrow(/isn't supported yet/);
  });
  it('letters papers write functions with take their bracket: Γ(x) is not Γ times x', () => {
    for (const s of ['\\Gamma(x+1)=x\\Gamma(x)', '\\hat{f}(x)=1', 'g_1(x)=1', '\\vec{v}(t)=1']) { let calls = 0; const count = (n: Node) => { if (n.k === 'call') calls++; for (const v of Object.values(n)) if (v && typeof v === 'object') (Array.isArray(v) ? v : [v]).forEach(x => x.k && count(x)); }; const e = fromLatex(s); count(e); expect(calls).toBe(s.split('(').length - 1); }
    expect(symbols(fromLatex('\\vec{v}(b-a)').lhs)).toEqual(['a', 'b', 'v⃗']);
  });
  it('a name in its parts', () => {
    expect(nameParts('Δx̄_{n+1}′')).toEqual({ delta: true, base: 'x', accent: '\u0304', sub: 'n+1', tail: '′' });
    expect(nameParts('dx')).toBeNull();
  });
});

describe('a name chosen by its keys', () => {
  it('typed as anywhere else', () => {
    expect(['x', 'θ', 'x̄', 'x_1', 'x_{n+1}', 'y′', 'Δx', 'v⃗_0'].map(keysOf)).toEqual(['x', 'theta', 'xbar', 'x1', 'xn+1', "y'", 'Deltax', 'vvec0']);
  });
  it('one that is typed in full is taken, unless another is written on from it', () => {
    expect(fitting(['t', 'θ'], 't')).toEqual({ left: ['t'], whole: 't' });
    expect(fitting(['y', 'θ'], 't').left).toEqual(['θ']);
    expect(fitting(['x', 'x_1', 'x̄'], 'x')).toEqual({ left: ['x', 'x_1', 'x̄'], whole: 'x' });
    expect(fitting(['x', 'x_1', 'x̄'], 'x1').left).toEqual(['x_1']);
    expect(fitting(['y', 'y′', 'y″'], "y'")).toEqual({ left: ['y′', 'y″'], whole: 'y′' });
    expect(fitting(['x'], 'm').left).toEqual([]);
  });
});

describe('a subscript is an index', () => {
  const S = (from: number, to: Node, name: string) => sum('i', num(from), to, sym(name));
  it('x_i changes with i, F_x and x_max do not change with their letters', () => {
    expect(['x_i', 'x_{i+1}', 'a_ij', 'a_{i,j}'].map(n => dependsOn(sym(n), 'i'))).toEqual([true, true, true, true]);
    expect([['F_x', 'x'], ['x_max', 'm'], ['x_1', 'i'], ['x_n', 'i']].map(([n, v]) => dependsOn(sym(n), v))).toEqual([false, false, false, false]);
  });
  it('another index put in', () => {
    expect([['x_{i+1}', 'i', '3'], ['x_i', 'i', 'n − 1'], ['x_{i+1}', 'i', 'n−1'], ['x_{2k+1}', 'k', 'k+1'], ['a_ij', 'i', '2'], ['a_ij', 'i', 'k'], ['x_max', 'm', '2'], ['x̄_i', 'i', 'j']].map(([n, v, to]) => reindexed(n, v, to)))
      .toEqual(['x_4', 'x_{n-1}', 'x_n', 'x_{2k+3}', 'a_{2,j}', 'a_kj', 'x_max', 'x̄_j']);
    expect(toText(substitute(parseExpr('x_{i+1} − x_i'), 'i', num(3)))).toBe('x_4 − x_3');
  });
  it('a sum over i has a term for each: Σ x_i from 1 to 3 is x₁ + x₂ + x₃, not 3x_i', () => {
    const env = { x_1: 2, x_2: 5, x_3: 11, 'x_{n+1}': 100, x_i: 1, n: 3 };
    expect(evaluate(S(1, num(3), 'x_i'), env)).toBe(18);
    expect(evaluate(S(1, parseExpr('n+1'), 'x_i'), env)).toBe(118);
    expect(symbols(S(1, sym('n'), 'x_i'))).toEqual(['n']);
    // (one nobody gave a value has one of its own, the same wherever it is met)
    expect(evaluate(S(4, num(5), 'x_i'), {})).toBeCloseTo(indexedValue('x_4', {}) + indexedValue('x_5', {}), 12);
  });
  const steps = (s: string) => finishCalc(parseEquation(s)).steps.map(x => toText(x.eq));
  it('Σ of letters with an index comes apart by its rules, and Σ x_i stays as a quantity', () => {
    expect(steps('S = Σ_{i=1}^{n} (x_i − μ)')).toEqual(['S = Σ_{i=1}^{n} x_i − Σ_{i=1}^{n} μ', 'S = Σ_{i=1}^{n} x_i − nμ']);
    expect(steps('S = Σ_{i=1}^{n} (a_{i+1} − a_i)')).toEqual(['S = a_{n+1} − a_1']);
    expect(steps('S = Σ_{i=1}^{3} c x_i').at(-1)).toBe('S = cx_1 + cx_2 + cx_3');
    expect(steps('L = d/da(Σ_{i=1}^{n} (y_i − a)^2)').at(-1)).toBe('L = −2(Σ_{i=1}^{n} y_i − na)');
    expect(hasCalc(parseEquation('S = Σ_{i=1}^{n} x_i'))).toBe(false);
    expect(unknowns(parseEquation('Σ_{i=1}^{n} x_i = n x̄'))).toEqual(['x̄']);
  });
  it('a wrong one is refused: Σ x_i is not n·x_i, and Σ (a_{i+1} − a_i) is not a_n − a_1', () => {
    const says = (a: string, b: string) => verify(parseEquation(a), { eq: parseEquation(b), label: '', hints: newHints(), factor: () => 1, select: null });
    expect(says('S = Σ_{i=1}^{n} (a_{i+1} − a_i)', 'S = a_{n+1} − a_1')).toBeNull();
    expect(says('S = Σ_{i=1}^{n} (a_{i+1} − a_i)', 'S = a_n − a_1')).toMatch(/mismatch/);
    expect(says('S = Σ_{i=1}^{4} x_i', 'S = 4x_1')).toMatch(/mismatch/);
    expect(judge('S=\\sum_{i=1}^{n}x_i', 'S=x_1+\\sum_{i=2}^{n}x_i').k).toBe('same');
    expect(judge('S=\\sum_{i=1}^{n}x_i', 'S=x_1+\\sum_{i=1}^{n}x_i').k).not.toBe('same');
  });
  it('reads as it prints', () => {
    for (const s of ['x_{n+1} = 2x_n', 'y = Σ_{i=1}^{n} x_i', 'x̄ = Δx + v⃗']) expect(toText(parseEquation(s))).toBe(s);
    for (const s of ['x_{max} = 2a_{ij} + x_12', 'v_{r1} = 1']) expect(toText(parseEquation(s), true)).toBe(s);
  });
});
