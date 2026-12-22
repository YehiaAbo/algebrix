// An expression as a fast function of numbers. evaluate() reads the tree at every point with the
// letters in an object; a graph asks for tens of thousands of points a frame, so this walks the tree
// once and leaves plain arithmetic. The values are evaluate()'s own (tests/compile.test.ts holds the
// two to each other); a limit, an integral or an endless sum is still worked out by evaluate. Pure.
import { Node, Fn, Pow, Sum, CALC, CONSTS, DEFS, EVAL, argsOf, evaluate, paramsOf, walk } from './ast';
import { mentions, vectorName } from './letters';

/** the letters in scope: where each one's value is kept */
type Scope = Map<string, number>;
type F = () => number;
type FnName = Fn['name'];

/** a definition calling itself (or a long chain of them) is left to evaluate, which stops it */
const DEEP = 24;
/** a sum with more terms than this is left to evaluate, which knows closed forms and convergence */
const LONG = 4000;
/** values that are not one plain number each: evaluate mixes their entries, so it keeps them */
const WHOLE = new Set(['vec', 'cross', 'mat', 'row', 'grad', 'set', 'eq']);

const FNS: Partial<Record<FnName, (a: number) => number>> = {
  sin: Math.sin, cos: Math.cos, asin: Math.asin, acos: Math.acos, atan: Math.atan, abs: Math.abs,
  tan: a => (Math.abs(Math.cos(a)) < 1e-9 ? NaN : Math.tan(a)),
  ln: a => (a > 0 ? Math.log(a) : NaN),
  log: a => (a > 0 ? Math.log10(a) : NaN),
};

/** n as a function of `vars`, in order; any other letter takes its value from `given` */
export function compile(n: Node, vars: string[], given: Record<string, number> = {}): (...xs: number[]) => number {
  const mem: number[] = [];
  const scope: Scope = new Map();
  const slot = (v: number) => mem.push(v) - 1;
  for (const v of vars) scope.set(v, slot(NaN));
  for (const [v, x] of Object.entries(given)) if (!scope.has(v)) scope.set(v, slot(x));
  const f = build(n, scope, mem, slot, 0);
  switch (vars.length) {
    case 0: return f;
    case 1: return x => { mem[0] = x; return f(); };
    case 2: return (x, y) => { mem[0] = x; mem[1] = y; return f(); };
    default: return (...xs) => { for (let i = 0; i < vars.length; i++) mem[i] = xs[i]; return f(); };
  }
}

function build(n: Node, scope: Scope, mem: number[], slot: (v: number) => number, depth: number): F {
  const go = (m: Node) => build(m, scope, mem, slot, depth);
  const slow: F = () => evaluate(n, Object.fromEntries([...scope].map(([v, i]) => [v, mem[i]])));
  let whole = false;
  walk(n, m => { if ((WHOLE.has(m.k) && !(m.k === 'vec' && isInput(n, m))) || (EVAL.vectors && (m.k === 'sym' || m.k === 'call') && vectorName(m.name))) whole = true; });
  if (whole) return slow;
  switch (n.k) {
    case 'num': { const v = n.v; return () => v; }
    case 'sym': {
      const i = scope.get(n.name);
      if (i !== undefined) return () => mem[i];
      const v = n.name in CONSTS ? CONSTS[n.name] : NaN;
      return () => v;
    }
    case 'neg': { const a = go(n.arg); return () => -a(); }
    case 'add': return many(n.terms.map(go), (a, b) => () => a() + b(), 0);
    case 'mul': return many(n.factors.map(go), (a, b) => () => a() * b(), 1);
    case 'frac': { const a = go(n.num), b = go(n.den); return () => a() / b(); }
    case 'sqrt': { const a = go(n.arg); return () => Math.sqrt(a()); }
    case 'pow': return power(n, go(n.base), go(n.exp));
    case 'fn': { const f = FNS[n.name], a = go(n.arg); return f ? () => f(a()) : slow; }
    case 'call': {
      const d = DEFS.get(n.name) ?? CALC.primeDef(n.name), as = argsOf(n);
      if (!d || depth > DEEP) return slow;
      const ps = paramsOf(d);
      if (ps.length !== as.length) return () => NaN;
      const inputs = as.map(go), at = ps.map(() => slot(NaN)), inner: Scope = new Map(scope);
      ps.forEach((p, i) => inner.set(p, at[i]));
      const body = build(d.body, inner, mem, slot, depth + 1);
      return () => { const vs = inputs.map(f => f()); for (let i = 0; i < at.length; i++) mem[at[i]] = vs[i]; return body(); };
    }
    case 'deriv': { const d = CALC.derive(n); return d ? go(d) : () => NaN; }
    case 'sum': return total(n, scope, mem, slot, depth, slow);
    default: return slow;
  }
}

/** f(1, 2): the pair is the call's inputs, not a vector */
function isInput(n: Node, pair: Node): boolean {
  let yes = false;
  walk(n, m => { if (m.k === 'call' && m.arg === pair) yes = true; });
  return yes;
}

function many(fs: F[], join: (a: F, b: F) => F, none: number): F {
  return fs.length ? fs.reduce(join) : () => none;
}

function power(n: Pow, b: F, x: F): F {
  if (n.exp.k === 'num' && Number.isInteger(n.exp.v)) {
    const k = n.exp.v;
    if (k === 2) return () => { const v = b(); return v * v; };
    return () => Math.pow(b(), k);
  }
  // an odd root of a negative is real, as in evaluate: (−8)^(1/3) = −2
  const e = n.exp.k === 'neg' ? n.exp.arg : n.exp;
  const odd = e.k === 'frac' && e.num.k === 'num' && e.den.k === 'num' && Number.isInteger(e.num.v) && Number.isInteger(e.den.v) && Math.abs(e.den.v) % 2 === 1;
  if (!odd) return () => Math.pow(b(), x());
  const flips = Math.abs((e.num as { v: number }).v) % 2 === 1;
  return () => {
    const v = b(), p = x();
    if (v >= 0 || Number.isInteger(p)) return Math.pow(v, p);
    const m = Math.pow(-v, p);
    return flips ? -m : m;
  };
}

function total(n: Sum, scope: Scope, mem: number[], slot: (v: number) => number, depth: number, slow: F): F {
  const lo = build(n.lo, scope, mem, slot, depth), hi = build(n.hi, scope, mem, slot, depth);
  let own = false;
  walk(n.arg, m => { if (m.k === 'sym' && mentions(m.name, n.v)) own = true; });
  // (x_i has a value for each i: evaluate() knows which)
  if (own) return slow;
  const at = slot(NaN), inner: Scope = new Map(scope).set(n.v, at);
  const term = build(n.arg, inner, mem, slot, depth);
  return () => {
    const a = lo(), b = hi();
    if (!Number.isInteger(a) || !Number.isInteger(b) || b < a || b - a > LONG) return slow();
    let s = n.prod ? 1 : 0;
    for (let k = a; k <= b; k++) { mem[at] = k; if (n.prod) s *= term(); else s += term(); }
    return s;
  };
}
