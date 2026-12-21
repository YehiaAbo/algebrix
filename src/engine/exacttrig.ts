// Exact values of sums and products of sines at fractions of a turn: sin 10°·sin 50°·sin 70° = 1/8,
// cos(π/7) − cos(2π/7) + cos(3π/7) = 1/2, cos(π/5) = (1 + √5)/4. Pure.
// Such a number is built from the roots of unity, and putting ζʲ for ζ in it gives its conjugates, the
// other roots of the smallest equation with whole numbers it solves. All of them equal: it is a
// fraction. Two of them: it solves a quadratic, which says it with one root.
import { Node, Eq, num, add, frac, neg, sqrt, evaluate, findPath, replace, symbols, walk, key } from './ast';
import { CheckedResult, Checked, checked, isErr } from './moves';
import { simplify, newHints } from './simplify';
import { ratNode } from './integrate';
import { gcd } from './terms';
import { oneWave } from './waves';
import { toText } from './print';

const tidy = (n: Node) => simplify(n, newHints());
/** p/q when the angle is p/q of a full turn */
function turn(n: Node): [number, number] | null {
  const x = symbols(n).some(s => s !== 'π') ? NaN : evaluate(n, {}) / (2 * Math.PI);
  for (let q = 1; q <= 360; q++) { const p = Math.round(x * q); if (Math.abs(p / q - x) < 1e-12) return [p, q]; }
  return null;
}
/** what n becomes when every ζ in it is ζʲ; NaN where it is made of anything else */
function conjugate(n: Node, j: number): number {
  switch (n.k) {
    case 'num': return n.v;
    case 'neg': return -conjugate(n.arg, j);
    case 'add': return n.terms.reduce((s, t) => s + conjugate(t, j), 0);
    case 'mul': return n.factors.reduce((s, t) => s * conjugate(t, j), 1);
    case 'frac': return conjugate(n.num, j) / conjugate(n.den, j);
    case 'pow': return n.exp.k === 'num' && Number.isInteger(n.exp.v) ? conjugate(n.base, j) ** n.exp.v : NaN;
    case 'fn': {
      const t = ['sin', 'cos', 'tan'].includes(n.name) ? turn(n.arg) : null;
      if (!t) return NaN;
      // sin holds an i, and i goes to iʲ with the rest
      const a = (2 * Math.PI * ((t[0] * j) % t[1])) / t[1], i = j % 4 === 1 ? 1 : -1;
      return n.name === 'cos' ? Math.cos(a) : n.name === 'sin' ? i * Math.sin(a) : i * Math.tan(a);
    }
    default: return NaN;
  }
}

/** the exact value, a fraction or a ± b√d, and the root of unity it comes from; null when it needs more */
export function exactTrig(n: Node): { node: Node; order: number } | null {
  let order = 4, waves = 0;
  walk(n, m => { if (m.k === 'fn') { const t = turn(m.arg); waves++; order = t ? (order / gcd(order, t[1])) * t[1] : Infinity; } });
  if (!waves || order > 1440) return null;
  const x = evaluate(n, {}), all: number[] = [];
  for (let j = 1; j < order; j += 2) {
    if (gcd(j, order) !== 1) continue;
    const y = conjugate(n, j);
    if (!Number.isFinite(y)) return null;
    if (!all.some(z => Math.abs(z - y) < 1e-9 * (1 + Math.abs(y)))) all.push(y);
    if (all.length > 2) return null;
  }
  if (all.length === 1) { const r = ratNode(x); return r && { node: r, order }; }
  // x is a root of x² − (sum)x + (product)
  const [s, p] = [ratNode(all[0] + all[1]), ratNode(all[0] * all[1])], other = all.find(z => Math.abs(z - x) > 1e-9 * (1 + Math.abs(x)));
  if (!s || !p || other === undefined) return null;
  const d = ratNode((x - other) ** 2 / 4), root = d && tidy(sqrt(d)), half = tidy(frac(s, num(2)));
  if (!root) return null;
  const signed = x > other ? root : tidy(neg(root)), node = half.k === 'num' && half.v === 0 ? signed : tidy(add([half, signed]));
  return { node: Math.abs(evaluate(node, {}) - x) < 1e-9 * (1 + Math.abs(x)) ? node : tidy(add([half, root])), order };
}

/** the largest piece with an exact value, aimed at or anywhere */
function piece(e: Eq, sel: string | null): Node | null {
  const aimed = sel && sel !== 'eq' ? findPath(e, sel)?.slice(-1)[0] : null;
  if (aimed) return exactTrig(aimed) ? aimed : null;
  let best: Node | null = null;
  const look = (n: Node): void => { if (best) return; if (exactTrig(n)) best = n; else if ('terms' in n) n.terms.forEach(look); else if ('factors' in n) n.factors.forEach(look); else if (n.k === 'frac') { look(n.num); look(n.den); } else if (n.k === 'neg') look(n.arg); };
  look(e.lhs); if (!best) look(e.rhs);
  return best;
}
const step = (e: Eq, at: Node, n: Node, label: string, rule: string): CheckedResult => checked(e, { eq: replace(e, at.id, n), label, hints: newHints(), factor: () => 1, select: null, rule });

/** the steps to it: a product of waves opened into a sum first, where there is one */
export function exactTrigSteps(e: Eq, sel: string | null = null): Checked[] | null {
  const at = piece(e, sel), v = at && exactTrig(at);
  if (!at || !v || key(v.node) === key(at)) return null;
  const out: Checked[] = [], open = tidy(oneWave(at));
  let cur = e, n: Node = at;
  if (key(open) !== key(at) && open.k !== 'num') {
    const r = step(e, at, open, 'products of waves as sums: 2 sin a sin b = cos(a − b) − cos(a + b)', 'product to sum');
    if (!isErr(r)) { out.push(r); cur = r.eq; n = piece(cur, null) ?? n; }
  }
  const r = step(cur, n, exactTrig(n)?.node ?? v.node, `exact value, from the ${v.order % 100 > 10 && v.order % 100 < 14 ? `${v.order}th` : `${v.order}${['th', 'st', 'nd', 'rd'][v.order % 10] ?? 'th'}`} roots of unity: ${toText(exactTrig(n)?.node ?? v.node)}`, 'exact value');
  if (isErr(r)) return null;
  return [...out, r];
}
