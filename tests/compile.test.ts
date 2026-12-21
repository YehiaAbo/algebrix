// compile() against evaluate(): the same number at every point, for every kind of expression, and
// much faster, which is what the graph needs it for.
import { afterEach, describe, expect, it } from 'vitest';
import '../src/engine/calculus';
import { DEFS, evaluate, symbols } from '../src/engine/ast';
import { compile } from '../src/engine/compile';
import { parseEquation, parseExpr } from '../src/engine/parse';

const AT = [-7.3, -2, -1, -0.4, 0, 0.3, 1, 2.5, 6];
function agree(src: string) {
  const n = parseExpr(src), vs = symbols(n), f = compile(n, vs);
  for (const x of AT) for (const y of vs.length > 1 ? AT : [0]) {
    const xs = [x, y, 1.7].slice(0, vs.length), want = evaluate(n, Object.fromEntries(vs.map((v, i) => [v, xs[i]])));
    const got = f(...xs);
    if (Number.isNaN(want)) expect(got, `${src} at ${xs}`).toBeNaN();
    else if (Number.isFinite(want)) expect(Math.abs(got - want), `${src} at ${xs}: ${got} and ${want}`).toBeLessThanOrEqual(1e-12 * (1 + Math.abs(want)));
    else expect(got, `${src} at ${xs}`).toBe(want);
  }
}

afterEach(() => DEFS.clear());

describe('compile', () => {
  it('gives what evaluate gives', () => {
    for (const s of ['x^2 - 3x + 1', '(x + 1)/(x - 1)', 'sqrt(x + 2)', 'x^(1/3)', 'x^(-2/3)', 'x^(1/2)', '2^x', 'x^y', 'sin(x) cos(2y)', 'tan(x)', 'ln(x) + log(x)', '|x - y|', 'arctan(x/y)', 'e^(-x^2)', 'pi x', 'x!', '5', 'x y - x/y + y^3', 'sin(x)/x', '-x^2', 'x^2 y^2 z']) agree(s);
  });
  it('sums, limits, derivatives and integrals too', () => {
    for (const s of ['sum_(k=1)^5 x^k/k', 'prod_(k=1)^4 (x + k)', 'd/dx (x^3 sin(x))', 'int_0^1 x t^2 dt', 'lim t->0 sin(x t)/t']) agree(s);
  });
  it('functions you defined, of one and of two letters', () => {
    DEFS.set('f', { param: 'x', body: parseExpr('x^2 + 1') });
    DEFS.set('g', { param: 'x,y', body: parseExpr('x - 2y') });
    for (const s of ['f(x)', 'f(f(x))', 'f(x) - f(y)']) agree(s);
    const n = parseEquation('g(x, f(y)) = 0').lhs, h = compile(n, ['x', 'y']);
    expect(h(5, 1)).toBe(evaluate(n, { x: 5, y: 1 }));
  });
  it('takes the letters it is given a value for, inside a definition as well', () => {
    expect(compile(parseExpr('a x^2 + b'), ['x'], { a: 3, b: 1 })(2)).toBe(13);
    expect(compile(parseExpr('a x'), ['x'])(2)).toBeNaN();
    DEFS.set('f', { param: 'x', body: parseExpr('a x') });
    expect(compile(parseExpr('f(x) + 1'), ['x'], { a: 4 })(2)).toBe(9);
  });
  it('a definition that calls itself ends', () => {
    DEFS.set('f', { param: 'x', body: parseExpr('f(x) + 1') });
    expect(compile(parseExpr('f(x)'), ['x'])(1)).toBeNaN();
  });
});
