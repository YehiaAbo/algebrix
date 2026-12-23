// A term pushed past the edge of something that works term by term (∫, Σ, lim, d/dx, a fraction) goes out with a copy
// of it: ∫(x² + 3x) dx is ∫x² dx + ∫3x dx. Pushed at one just like it, it goes in there. A factor does the same with ∏.
// So splitting and joining are one motion there and back, on the piece you hold. Pure.
import { Eq, Node, add, children, cloneFresh, key, mul, neg, num, replace } from './ast';
import { toText } from './print';

type Holder = Extract<Node, { k: 'int' | 'sum' | 'lim' | 'deriv' | 'frac' }>;
const holds = (n: Node | undefined): n is Holder => !!n && ['int', 'sum', 'lim', 'deriv', 'frac'].includes(n.k);
const inside = (h: Holder) => (h.k === 'frac' ? h.num : h.arg);
const holding = (h: Holder, n: Node): Holder => (h.k === 'frac' ? { ...h, num: n } : { ...h, arg: n });
const alike = (a: Holder, b: Holder) => key(holding(a, num(1))) === key(holding(b, num(1)));
/** a term without its minus (−3x is 3x, taken away), and the term with the other sign */
const taken = (n: Node): boolean => n.k === 'neg' || (n.k === 'num' && n.v < 0) || (n.k === 'mul' && taken(n.factors[0]));
const bare = (n: Node): Node => (!taken(n) ? n : n.k === 'neg' ? n.arg : n.k === 'num' ? { ...n, v: -n.v } : n.k !== 'mul' ? n : n.factors[0].k === 'num' && n.factors[0].v === -1 ? joined(n.factors.slice(1), 'mul', n.id) : { ...n, factors: [bare(n.factors[0]), ...n.factors.slice(1)] });
const turned = (n: Node): Node => (taken(n) ? bare(n) : neg(n));
const NAME: Record<Holder['k'], string> = { int: 'integral', sum: 'Σ', lim: 'limit', deriv: 'derivative', frac: 'fraction' };

/** one holder and the other just like it, piece by piece: the sign, its ends, what is below the bar */
const pairs = (a: Holder, b: Holder): [string, string][] => { const bs = children(b); return [[a.id, b.id], ...children(a).flatMap((c, i): [string, string][] => (c === inside(a) ? [] : [[c.id, bs[i].id]]))]; };
/** the parts of a sum (or a product, for ∏), and the sum of them again */
const partsOf = (n: Node, k: 'add' | 'mul'): Node[] => (n.k === 'add' && k === 'add' ? n.terms : n.k === 'mul' && k === 'mul' ? n.factors : [n]);
const joined = (ns: Node[], k: 'add' | 'mul', id?: string) => (ns.length === 1 ? ns[0] : k === 'add' ? add(ns, id) : mul(ns, id));

/** path: from the equation down to the piece that is pushed (dir −1 is left). into: what melts into what, when two become
 *  one. null when this isn't what a push does there */
export function pushApart(e: Eq, path: Node[], dir: -1 | 1): { eq: Eq; label: string; select: string; into?: [string, string][] } | null {
  const node = path[path.length - 1];
  let at = path.length - 2;
  const S = path[at] && (path[at].k === 'add' || path[at].k === 'mul') ? path[at--] : null, W = path[at];
  if (!holds(W) || inside(W) !== (S ?? node)) return null;
  const k = W.k === 'sum' && W.prod ? 'mul' : 'add';
  if (S && S.k !== k) return null;
  const parts = S ? partsOf(S, k) : [node];
  if (parts[dir === -1 ? 0 : parts.length - 1] !== node) return null;
  // where the holder stands: itself, or with a minus in front, among the terms (factors) of the line
  const minus = path[at - 1]?.k === 'neg' ? path[at - 1] : null, unit = minus ?? W, host = path[at - (minus ? 2 : 1)];
  const row = host?.k === k ? partsOf(host, k) : null, next = row?.[row.indexOf(unit) + dir], beside = next && (next.k === 'neg' ? next.arg : next);
  const rest = parts.filter(p => p !== node), left = rest.length ? holding(W, joined(rest, k, S?.id)) : null, signed = (n: Node) => (minus ? turned(n) : n);
  // the next one is just like it: in there it goes, on the side it came from
  if (row && next && holds(beside) && alike(beside, W)) {
    const t = !!minus === (next.k === 'neg') ? node : turned(node), had = partsOf(inside(beside), k);
    const into = holding(beside, joined(dir === 1 ? [t, ...had] : [...had, t], k)), put = next.k === 'neg' ? { ...next, arg: into } : into;
    const line = row.flatMap(p => (p === next ? [put] : p === unit ? (left ? [minus ? { ...minus, arg: left } : left] : []) : [p]));
    return { eq: replace(e, host.id, joined(line, k, host.id)) as Eq, label: rest.length ? `${toText(node)} into the next ${NAME[W.k]}` : `one ${NAME[W.k]} for both`, select: bare(t).id, ...(left ? {} : { into: pairs(W, beside) }) };
  }
  if (!left) return null;
  // out with a copy of its own (a term taken away stays taken away)
  const piece = k === 'add' ? bare(node) : node, copy = holding(cloneFresh(W) as Holder, piece), own = k === 'add' && taken(node) ? neg(copy) : copy;
  const two = (dir === -1 ? [own, left] : [left, own]);
  const out = row ? joined(row.flatMap(p => (p === unit ? two.map(signed) : [p])), k, host.id) : joined(two, k);
  return { eq: replace(e, row ? host.id : W.id, out) as Eq, label: `${toText(piece)} in ${W.k === 'sum' && !W.prod ? 'a Σ' : W.k === 'sum' ? 'a ∏' : W.k === 'int' ? 'an integral' : `a ${NAME[W.k]}`} of its own`, select: piece.id };
}
