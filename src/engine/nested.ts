// An ∫ or a Σ inside another one, pushed out of it. It comes out by itself when it can:
// ∫ (∫ f(x) dx) g(y) dy is ∫ f(x) dx · ∫ g(y) dy, and what holds only the outer letter stays behind (∫∫ x y² dy dx is
// ∫ y² dy · ∫ x dx, and so is e^(−x² − y²) taken apart). When something in it holds both letters, past the outer one is the only way out, so the two change
// places. Pushing the outer one in changes them back. Pure.
import { Int, Node, Sum, cloneFresh, frac, mul, neg, num, pow } from './ast';
import { dependsOn } from './calculus';
import { apartFrom } from './dummy';
import { isNum } from './small';
import { negate } from './terms';

type Nest = Int | Sum;
/** one that adds up between two ends */
export const nests = (n: Node | null | undefined): n is Nest => !!n && ((n.k === 'sum' && !n.prod) || (n.k === 'int' && !!n.lo && !!n.hi));
const sign = (n: Nest) => (n.k === 'sum' ? 'Σ' : '∫'), named = (n: Nest) => (n.k === 'sum' ? 'Σ' : `∫ … d${n.v}`);
const factors = (n: Node): Node[] => (n.k === 'mul' ? n.factors : [n]);
const product = (ns: Node[]): Node => (ns.length > 1 ? mul(ns) : ns[0] ?? num(1));
const holds = (n: Node, v: string) => dependsOn(n, v);
const endsHold = (n: Nest, v: string) => !!n.lo && !!n.hi && (holds(n.lo, v) || holds(n.hi, v));

/** the factors of n, those below a bar marked; and e^(−x² − y²) as e^(−x²) and e^(−y²), when that takes both letters apart */
function pieces(n: Node, both: (n: Node) => boolean, up = true): { n: Node; up: boolean }[] {
  if (n.k === 'mul') return n.factors.flatMap(f => pieces(f, both, up));
  if (n.k === 'frac') return [...(isNum(n.num, 1) ? [] : pieces(n.num, both, up)), ...pieces(n.den, both, !up)];
  if (n.k === 'pow' && both(n.exp) && !both(n.base)) {
    const x = n.exp, ts = x.k === 'add' ? x.terms : x.k === 'neg' && x.arg.k === 'add' ? x.arg.terms.map(negate) : [];
    if (ts.length && !ts.some(both)) return ts.map((t, i) => ({ n: pow(i ? cloneFresh(n.base) : n.base, t), up }));
  }
  return n.k === 'neg' ? [{ n: num(-1), up: true }, ...pieces(n.arg, both, up)] : [{ n, up }];
}
function together(ps: { n: Node; up: boolean }[]): Node {
  const minus = ps.filter(p => p.n.k === 'num' && p.n.v === -1).length % 2 === 1, rest = ps.filter(p => !(p.n.k === 'num' && p.n.v === -1));
  const tops = product(rest.filter(p => p.up).map(p => p.n)), below = rest.filter(p => !p.up).map(p => p.n), whole = below.length ? frac(tops, product(below)) : tops;
  return minus ? neg(whole) : whole;
}

/** C, at the edge of what W holds, pushed out of it. rest: what is beside it in there */
export function comesOut(W: Nest, C: Nest, rest: Node | null, toRight: boolean): { node: Node; label: string } | { error: string } {
  const u = W.v, beside = rest ? factors(rest) : [], put = (c: Node, w: Node[]) => product(toRight ? [{ ...W, arg: product(w) } as Node, c] : [c, { ...W, arg: product(w) } as Node]);
  const out = `${named(C)} out of ${W.k === 'int' && C.k === 'int' ? named(W) : sign(W)}`;
  if (!holds(C, u)) return { node: put(C, beside), label: out };
  if (endsHold(C, u)) return { error: `${ENDS_HOLD} ${sign(C)} hold ${u}, so it can't come out past ${named(W)} as it is.` };
  const ps = pieces(C.arg, n => holds(n, u) && holds(n, C.v)), stay = ps.filter(p => holds(p.n, u)), go = ps.filter(p => !holds(p.n, u));
  if (go.length && !stay.some(p => holds(p.n, C.v))) return { node: put({ ...C, arg: together(go) }, toRight ? [...beside, together(stay)] : [together(stay), ...beside]), label: `${out}, ${stay.length > 1 ? 'the rest stays' : 'and what is left stays'}` };
  const I = apartFrom(C, [...beside, W.lo!, W.hi!]), inner = factors(I.arg);
  return { node: { ...I, arg: { ...W, arg: product(toRight ? [...beside, ...inner] : [...inner, ...beside]) } } as Node, label: changed(W, C) };
}
/** how the refusal starts when an end of the inner one holds the outer letter */
export const ENDS_HOLD = 'The ends of the inner';
const changed = (W: Nest, C: Nest) => `${sign(W)} and ${sign(C)} change places`;

/** T pushed further in, past the one it holds; null when it holds none */
export function goesPast(T: Nest): { node: Node; label: string } | { error: string } | null {
  const fs = factors(T.arg), S = fs.find((f): f is Nest => nests(f));
  if (!S) return null;
  if (endsHold(S, T.v)) return { error: `${ENDS_HOLD} ${sign(S)} hold ${T.v}, so ${named(T)} can't go in past it as it is.` };
  const I = apartFrom(S, [...fs.filter(f => f !== S), T.lo!, T.hi!]);
  return { node: { ...I, arg: { ...T, arg: product(fs.flatMap(f => (f === S ? factors(I.arg) : [f]))) } } as Node, label: changed(T, S) };
}
