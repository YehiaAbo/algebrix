// Sums and products that telescope once their term is written another way. Pure. Each gives the term as
// g(k) − g(k + 1), or g(k + 1)/g(k) in a product, for the telescoping rule to finish.
import { Node, Sum, num, add, mul, neg, frac, pow, fn, sym, evaluate, symbols } from './ast';
import { apart, derivative, dependsOn, substitute } from './calculus';
import { simplify, newHints } from './simplify';
import { ratNode } from './integrate';
import { fresh } from './terms';
import { toText } from './print';

const tidy = (n: Node) => simplify(n, newHints());
const at = (n: Node, v: string, by: Node) => tidy(substitute(fresh(n), v, add([sym(v), by])));
const next = (n: Node, v: string) => at(n, v, num(1));
const env = (n: Node, v: string) => Object.fromEntries(symbols(n).filter(s => s !== v).map((s, i) => [s, 0.37 + 0.23 * i]));

/** c·sin(ak + b): over 2 sin(a/2), it is cos(a(k − ½) + b) − cos(a(k + ½) + b) */
export function waveApart(a: Node, v: string): { name: string; node: Node } | null {
  const f = apart(a, v), w = f.rest.length === 1 && !f.p && f.rest[0].up ? f.rest[0].n : null;
  const step = w?.k === 'fn' && (w.name === 'sin' || w.name === 'cos') ? derivative(w.arg, v) : null;
  if (w?.k !== 'fn' || !step || dependsOn(step, v)) return null;
  const half = frac(num(1), num(2)), before = at(w.arg, v, neg(half)), after = at(w.arg, v, half), below = mul([num(2), fn('sin', tidy(frac(fresh(step), num(2))))]);
  const top = w.name === 'sin' ? add([fn('cos', before), neg(fn('cos', after))]) : add([fn('sin', after), neg(fn('sin', before))]);
  return { name: `× ${toText(below)} over itself`, node: tidy(mul([...f.c, frac(top, below)])) };
}

/** 6ⁿ/((3ⁿ⁺¹ − 2ⁿ⁺¹)(3ⁿ − 2ⁿ)): a bottom D(n)D(n + 1) is P(n)/D(n) − P(n + 1)/D(n + 1), with P made of the
 *  same pieces as D (and 1 and n), found by solving for how much of each */
export function neighbours(a: Node, v: string): Node | null {
  const low = a.k === 'frac' && a.den.k === 'mul' ? a.den.factors.filter(f => dependsOn(f, v)) : [];
  if (low.length !== 2 || a.k !== 'frac') return null;
  const E = env(a, v), val = (n: Node, k: number) => evaluate(n, { ...E, [v]: k }), same = (x: Node, y: Node) => [2, 3, 5, 8].every(k => Math.abs(val(x, k + 1) - val(y, k)) <= 1e-9 * Math.abs(val(y, k)));
  const D = same(low[0], low[1]) ? low[0] : same(low[1], low[0]) ? low[1] : null;
  if (D?.k !== 'add') return null;
  const basis = [...D.terms.slice(1).map(t => { const f = apart(t, v); return tidy(mul([...(f.p ? [pow(sym(v), num(f.p))] : []), ...f.rest.map(r => (r.up ? fresh(r.n) : frac(num(1), fresh(r.n))))])); }).filter(t => dependsOn(t, v)), num(1), sym(v)];
  // D itself gives nothing (D/D − D/D), so its first piece is left out; one piece at a time, then two
  const gap = (P: Node, k: number) => val(P, k) / val(D, k) - val(P, k + 1) / val(D, k + 1), ks = [2, 3, 4, 6, 9];
  for (const P of basis) {
    const c = ks.map(k => val(a, k) / gap(P, k)), C = c.every(x => Number.isFinite(x) && Math.abs(x - c[0]) <= 1e-9 * Math.abs(c[0])) ? ratNode(c[0]) : null;
    if (!C) continue;
    const g = tidy(frac(mul([C, fresh(P)]), fresh(D)));
    return add([g, neg(next(g, v))]);
  }
  return null;
}

/** a factor 1 + w whose next w is w²: (1 − w²)/(1 − w). And cos w whose last w was 2w: sin 2w/(2 sin w) */
export function factorApart(a: Node, v: string): { name: string; node: Node } | null {
  const E = env(a, v), val = (n: Node, k: number) => evaluate(n, { ...E, [v]: k }), like = (f: (k: number) => [number, number]) => [1, 2, 3, 4].every(k => { const [x, y] = f(k); return Number.isFinite(x) && Math.abs(x - y) <= 1e-9 * Math.abs(y); });
  const ones = a.k === 'add' && a.terms.length === 2 ? a.terms.findIndex(t => t.k === 'num' && t.v === 1) : -1;
  if (a.k === 'add' && ones >= 0) {
    const w = a.terms[1 - ones];
    if (like(k => [val(w, k + 1), val(w, k) ** 2])) { const g = add([num(1), neg(fresh(w))]); return { name: '1 + w = (1 − w²)/(1 − w)', node: frac(next(g, v), g) }; }
  }
  if (a.k === 'fn' && a.name === 'cos' && dependsOn(a.arg, v) && like(k => [val(a.arg, k), 2 * val(a.arg, k + 1)])) {
    const g = mul([pow(num(2), sym(v)), fn('sin', fresh(a.arg))]);
    return { name: 'cos w = sin(2w)/(2 sin w)', node: frac(at(g, v, num(-1)), g) };
  }
  return null;
}

/** a sum it is worth writing another way */
export const disguised = (S: Sum): { name: string; node: Node } | null => {
  if (S.prod) return factorApart(S.arg, S.v);
  const w = waveApart(S.arg, S.v);
  if (w) return w;
  const n = neighbours(S.arg, S.v);
  return n && { name: 'as a difference', node: n };
};
