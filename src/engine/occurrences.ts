// Where a named piece shows up besides as itself: x² − 2x in x² − 2x − 3, xy in 3xy, and 2ˣ in 4ˣ (its
// square) and in 2³⁻ˣ (8 over it). Pure.
import { Node, add, children, cloneFresh as copy, frac, hasSymbols, key, mul, neg, num, withChildren } from './ast';
import { asPower, power, timesExp } from './powers';
import { negate, safe } from './terms';
import { tidy } from './small';

/** these terms (or factors) with the piece's taken out and `one` standing where the first of them stood;
 *  null when some of the piece isn't there */
function without(all: Node[], piece: Node[], one: Node): Node[] | null {
  const left: (Node | null)[] = [...all];
  let first = all.length;
  for (const p of piece) {
    const i = left.findIndex(t => t && key(t) === key(p));
    if (i < 0) return null;
    left[i] = null;
    first = Math.min(first, i);
  }
  left[first] = one;
  return left.filter((t): t is Node => !!t);
}

/** a power as the piece's: x⁴ is u² for u = x², and with a number to spare, 2³⁻ˣ is 8/u for u = 2ˣ */
function asPieces(n: Node, P: Node, name: () => Node): Node | null {
  if (n.k !== 'pow' || P.k !== 'pow') return null;
  const a = asPower(n), b = asPower(P);
  if (key(a.base) !== key(b.base)) return null;
  for (const k of [1, 2, 3, 4, 5, 6, -1, -2, -3]) {
    const spare = tidy(add([copy(a.exp), negate(timesExp(k, copy(b.exp)))]));
    if (spare.k !== 'num' || !Number.isInteger(spare.v) || (spare.v && !(hasSymbols(b.exp) && b.base.k === 'num'))) continue;
    if (k === 1 && !spare.v) return name();
    const c = b.base.k === 'num' ? b.base.v ** Math.abs(spare.v) : 1;
    if (!safe(c)) return null;
    const u = power(name(), num(Math.abs(k))), up = [...(spare.v > 0 ? [num(c)] : []), ...(k > 0 ? [u] : [])], down = [...(spare.v < 0 ? [num(c)] : []), ...(k < 0 ? [u] : [])];
    const all = (fs: Node[]) => (fs.length > 1 ? mul(fs) : fs[0] ?? num(1));
    return down.length ? frac(all(up), all(down)) : all(up);
  }
  return null;
}

/** n with the piece P written as its name wherever it is there to see */
export function nameEverywhere<T extends Node>(n: T, P: Node, name: () => Node): T {
  const go = (n: Node): Node => {
    if (key(n) === key(P)) return name();
    const asPower = asPieces(n, P, name);
    if (asPower) return asPower;
    if (n.k === 'add' && P.k === 'add') {
      const got = without(n.terms, P.terms, name()) ?? without(n.terms, P.terms.map(t => negate(copy(t))), neg(name()));
      if (got) return add(got.map(go), n.id);
    }
    if (n.k === 'mul' && P.k === 'mul') {
      const got = without(n.factors, P.factors, name());
      if (got) return mul(got.map(go), n.id);
    }
    const ks = children(n), next = ks.map(go);
    return next.some((c, i) => c !== ks[i]) ? withChildren(n, next) : n;
  };
  return go(n) as T;
}
