// Logs and angles opened as far as they go: ln(x²y) is 2 ln x + ln y, sin 2x is 2 sin x cos x, tan x is
// sin x/cos x, and 1 − cos²x is sin²x; a Σ and an ∫ taken term by term, a derivative worked out. Not a step anybody takes: it is so that what stands in two places
// is seen to be the same thing (ln(x²y) − 2 ln x is ln y). Pure.
import { Node, add, children, cloneFresh as fresh, fn, frac, key, mul, neg, num, pow, withChildren } from './ast';
import { derivative } from './calculus';

const wave = (n: Node, name: 'sin' | 'cos'): n is Node & { k: 'fn' } => n.k === 'fn' && n.name === name;

export function opened(n: Node): Node {
  const m = withChildren(n, children(n).map(opened));
  if (m.k === 'deriv' && !m.dep?.length && !m.under) return derivative(m.arg, m.v) ?? m;
  if ((m.k === 'sum' && !m.prod && !m.dots) || m.k === 'int') return eachApart(m);
  if (m.k !== 'fn') return m;
  const a = m.arg, again = (x: Node) => opened(fn(m.name, fresh(x)));
  if (m.name === 'ln' || m.name === 'log') {
    if (a.k === 'mul') return add(a.factors.map(again));
    if (a.k === 'frac') return add([again(a.num), neg(again(a.den))]);
    if (a.k === 'sqrt') return frac(again(a.arg), num(2));
    return a.k === 'pow' ? mul([fresh(a.exp), again(a.base)]) : m;
  }
  if (m.name === 'tan') return frac(opened(fn('sin', a)), opened(fn('cos', fresh(a))));
  if (m.name !== 'sin' && m.name !== 'cos') return m;
  // an angle in two parts: a sum, or one and the others of so many
  const times = a.k === 'mul' && a.factors[0].k === 'num' && Number.isInteger(a.factors[0].v) && a.factors[0].v > 1 && a.factors[0].v < 5 ? a.factors[0].v : 0;
  const one = times ? mulOf((a as Node & { k: 'mul' }).factors.slice(1)) : null;
  const [p, q] = a.k === 'add' ? [a.terms[0], a.terms.length > 2 ? add(a.terms.slice(1)) : a.terms[1]] : one ? [one, times > 2 ? mul([num(times - 1), one]) : one] : [null, null];
  if (!p || !q) return m;
  const less = q.k === 'neg', r = less ? q.arg : q, s = (f: 'sin' | 'cos', x: Node) => opened(fn(f, fresh(x))), side = (x: Node) => (less ? neg(x) : x);
  return m.name === 'sin' ? add([mul([s('sin', p), s('cos', r)]), side(mul([s('cos', p), s('sin', r)]))])
    : add([mul([s('cos', p), s('cos', r)]), less ? mul([s('sin', p), s('sin', r)]) : neg(mul([s('sin', p), s('sin', r)]))]);
}
/** Σ(2k + 1) as 2Σk + Σ1, and an ∫ the same way: a sum for each term, the numbers out in front */
function eachApart(n: Node & { k: 'sum' | 'int' }): Node {
  const one = (arg: Node): Node => {
    if (arg.k === 'neg') return neg(one(arg.arg));
    if (arg.k === 'frac' && arg.den.k === 'num' && !(arg.num.k === 'num' && arg.num.v === 1)) return frac(one(arg.num), arg.den);
    const at = arg.k === 'mul' && arg.factors.length > 1 ? arg.factors.findIndex(f => f.k === 'num') : -1;
    return at >= 0 ? mul([(arg as Node & { k: 'mul' }).factors[at], one(mulOf((arg as Node & { k: 'mul' }).factors.filter((_, i) => i !== at)))]) : fresh({ ...n, arg });
  };
  return n.arg.k === 'add' ? add(n.arg.terms.map(one)) : one(n.arg);
}
const mulOf = (fs: Node[]) => (fs.length === 1 ? fs[0] : mul(fs));

/** k − k cos²x as k sin²x, k sin²x − k as −k cos²x, and the same the other way round */
export function byPythagoras(n: Node): Node {
  if (n.k !== 'add' || n.terms.length !== 2) return n;
  const sign = (t: Node): [Node, boolean] => (t.k === 'neg' ? [t.arg, true] : t.k === 'num' && t.v < 0 ? [num(-t.v), true] : [t, false]);
  const [a, b] = n.terms.map(sign);
  if (a[1] === b[1]) return n;
  const isSquare = (f: Node) => f.k === 'pow' && f.exp.k === 'num' && f.exp.v === 2 && (wave(f.base, 'sin') || wave(f.base, 'cos'));
  for (const [plain, sq] of [[a, b], [b, a]] as const) {
    const fs = sq[0].k === 'mul' ? sq[0].factors : [sq[0]], at = fs.findIndex(isSquare);
    if (at < 0) continue;
    const others = fs.filter((_, i) => i !== at), k = others.length ? mulOf(others) : num(1);
    if (key(k) !== key(plain[0])) continue;
    const w = fs[at] as Node & { k: 'pow' }, base = w.base as Node & { k: 'fn' }, other = pow(fn(base.name === 'sin' ? 'cos' : 'sin', fresh(base.arg)), num(2));
    const out = others.length ? mul([...others.map(f => fresh(f)), other]) : other;
    return plain[1] ? neg(out) : out;
  }
  return n;
}
