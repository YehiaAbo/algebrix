// Sums that are a known power series at some number, whatever stands beside the power. Pure.
//   Σ P(n)xⁿ/n!            P written in n, n(n − 1), n(n − 1)(n − 2)…, each of which only shifts eˣ
//   Σ xⁿ/(qn + r)!         every q-th term of eˣ: the average of e^(ωx) over the q-th roots of unity
//   Σ C(n, k)P(k)xᵏ        the binomial theorem, with the same way of writing P
//   Σ C(2n, n)xⁿ           1/√(1 − 4x), and (1 − √(1 − 4x))/(2x) with n + 1 below (Catalan)
//   Σ 1/(n²2ⁿ)             the one value of Σ xⁿ/n² inside (0, 1) that has a name
import { Node, Sum, num, sym, add, neg, mul, frac, pow, fn, sqrt, evaluate, symbols, key, cloneFresh } from './ast';
import { apart, dependsOn, derivative, rateOf, substitute } from './calculus';
import { expandAll, polyOf } from './rewrite';
import { simplify, newHints } from './simplify';
import { toText } from './print';

/** what a sum comes to, and why */
export interface Known { value: Node; label: string; conditions?: string[] }

const fresh = <T extends Node>(n: T): T => cloneFresh(n);
const tidy = (n: Node) => simplify(n, newHints());
const product = (ns: Node[]) => (ns.length > 1 ? mul(ns) : ns[0] ?? num(1));
const total = (ns: Node[]) => tidy(ns.length > 1 ? add(ns) : ns[0] ?? num(0));
const plus = (n: Node, d: number) => tidy(add([fresh(n), num(d)]));
const isInf = (n: Node) => n.k === 'sym' && n.name === '∞';

/** P(k) as Σ cⱼ·k(k − 1)…(k − j + 1): the cs are the differences of P at 0, over j! */
function falling(P: Node, v: string): { j: number; c: Node }[] | null {
  if (!dependsOn(P, v)) return [{ j: 0, c: tidy(P) }];
  const p = polyOf(expandAll(P, newHints()));
  if (p?.v !== v || p.c.length > 6) return null;
  const out: { j: number; c: Node }[] = [];
  let row = p.c.map((_, k) => evaluate(P, { [v]: k }));
  for (let j = 0, fact = 1; row.length; j++, fact *= j, row = row.slice(1).map((y, i) => y - row[i])) if (row[0]) out.push({ j, c: tidy(frac(num(row[0]), num(fact))) });
  return out;
}

/** a term taken apart: what is free of the index, c; the factorials above and below; b with bᵛ in it; and
 *  the polynomial that is left */
interface Term { c: Node[]; up: Node[]; down: Node[]; b: Node; P: Node; p: number }
function termOf(S: Sum): Term {
  const v = S.v, f = apart(S.arg, v), T: Term = { c: f.c.map(fresh), up: [], down: [], b: num(1), P: num(1), p: f.p };
  const b: Node[] = [], P: Node[] = [];
  for (const { n, up } of f.rest) {
    const [base, k] = n.k === 'pow' && n.exp.k === 'num' ? [n.base, n.exp.v] : [n, 1];
    const rate = rateOf(n, v);
    if (base.k === 'fn' && base.name === 'fact' && Number.isInteger(k) && k > 0) (up ? T.up : T.down).push(...Array.from({ length: k }, () => base.arg));
    else if (rate) { b.push(up ? rate : frac(num(1), rate)); T.c.push(tidy(up ? substitute(fresh(n), v, num(0)) : frac(num(1), substitute(fresh(n), v, num(0))))); }
    else P.push(up ? fresh(n) : frac(num(1), fresh(n)));
  }
  return { ...T, b: tidy(product(b)), P: product([...(f.p > 0 ? [f.p === 1 ? sym(v) : pow(sym(v), num(f.p))] : []), ...P]) };
}
const same = (a: Node, b: Node) => key(tidy(a)) === key(tidy(b));

/** Σ C(n, k)·P(k)·xᵏ from 0 to n is the binomial theorem, with k(k − 1)…·C(n, k) = n(n − 1)…·C(n − j, k − j)
 *  taking the powers of k; and Σ C(n, k)² = C(2n, n) */
export function binomialSum(S: Sum): Known | null {
  const v = S.v, n = S.hi, T = termOf(S), below = tidy(add([fresh(n), neg(sym(v))])), lo = evaluate(S.lo, {});
  const twice = T.down.filter(m => same(m, sym(v))).length, rest = T.down.filter(m => same(m, below)).length;
  if (isInf(n) || !twice || twice !== rest || T.down.length !== twice + rest || T.up.length || (lo !== 0 && lo !== 1) || T.p < 0) return null;
  const F = (m: Node) => fn('fact', m), outside = tidy(mul([...T.c, frac(num(1), pow(F(fresh(n)), num(twice)))])), plain = key(T.P) === key(num(1));
  if (twice === 2 && plain && key(T.b) === key(num(1)) && lo === 0) return { value: tidy(mul([outside, frac(F(tidy(mul([num(2), fresh(n)]))), pow(F(fresh(n)), num(2)))])), label: 'Σ C(n, k)² = C(2n, n)' };
  const parts = twice === 1 ? falling(T.P, v) : null;
  if (!parts || (lo === 1 && evaluate(T.P, { [v]: 0 }) !== 0)) return null;
  const x = T.b, X1 = plus(x, 1), gone = X1.k === 'num' && X1.v === 0, deg = Math.max(...parts.map(p => p.j));
  const out = parts.map(({ j, c }) => tidy(mul([c, ...Array.from({ length: j }, (_, i) => plus(n, -i)), ...(j ? [pow(fresh(x), num(j))] : []), pow(fresh(X1), plus(n, -j))])));
  const label = deg ? 'k·C(n, k) = n·C(n − 1, k − 1), then the binomial theorem' : 'the binomial theorem: Σ C(n, k)xᵏ = (1 + x)ⁿ';
  return { value: gone ? num(0) : tidy(mul([outside, out.length > 1 ? add(out) : out[0]])), label, conditions: gone ? [`${toText(n)} > ${deg}`] : [] };
}

/** Σ P(n)bⁿ/(qn + s)! to ∞ */
export function exponentialSum(S: Sum): Known | null {
  const v = S.v, T = termOf(S), lo = evaluate(S.lo, {}), D = T.down[0], q = D ? evaluate(derivative(D, v) ?? num(NaN), {}) : NaN;
  if (!isInf(S.hi) || S.prod || T.down.length !== 1 || T.up.length || T.p < 0 || !Number.isInteger(lo) || !Number.isInteger(q) || q < 1 || q > 6) return null;
  const s = evaluate(D, { [v]: 0 }), first = q * lo + s, c = tidy(product(T.c));
  if (!Number.isInteger(s) || first < 0) return null;
  const factorial = (k: number): number => (k < 2 ? 1 : k * factorial(k - 1)), power = (b: Node, k: number) => (k ? pow(fresh(b), num(k)) : num(1));
  if (q === 1) {
    // m = n + s: Σ P(m − s)bᵐ/m!, all of it less the terms before the first
    const P = s ? substitute(fresh(T.P), v, add([sym(v), num(-s)])) : T.P, parts = falling(P, v);
    if (!parts || first > 8) return null;
    const all = tidy(mul([total(parts.map(p => mul([p.c, power(T.b, p.j)]))), pow(sym('e'), fresh(T.b))]));
    const before = Array.from({ length: first }, (_, m) => tidy(frac(mul([substitute(fresh(P), v, num(m)), power(T.b, m)]), num(factorial(m))))).filter(t => !(t.k === 'num' && t.v === 0));
    const deg = Math.max(0, ...parts.map(p => p.j));
    const label = deg ? 'n·xⁿ/n! = x·xⁿ⁻¹/(n − 1)!, so every power of n is a shifted eˣ' : 'Σ xⁿ/n! = eˣ';
    return { value: tidy(mul([c, power(T.b, -s), total([all, ...before.map(t => neg(t))])])), label: before.length ? `${label}, less the terms before it starts` : label };
  }
  if (dependsOn(T.P, v)) return null;
  // every q-th term of eʷ, with wᵠ = ±b, starting from wʳ/r!
  const minus = evaluate(T.b, Object.fromEntries(symbols(T.b).map(x => [x, 1.3]))) < 0, B = tidy(minus ? neg(fresh(T.b)) : fresh(T.b)), r = first % q, skipped = (first - r) / q;
  const w = B.k === 'pow' && evaluate(B.exp, {}) === q ? B.base : tidy(pow(B, frac(num(1), num(q))));
  const wave = (a: number): Node => {
    // the root at angle aπ/q and its mirror image, or the real one alone; cos(u − π/2) is sin u
    const angle = tidy(frac(mul([num(a), sym('π')]), num(q))), real = a % q === 0, quarter = (2 * r * a) / q, u = mul([fresh(w), fn('sin', fresh(angle))]);
    const size = pow(sym('e'), mul([fresh(w), fn('cos', angle)]));
    const turn = Number.isInteger(quarter) ? mul([num(quarter % 4 > 1 ? -1 : 1), fn(quarter % 2 ? 'sin' : 'cos', u)]) : fn('cos', add([u, neg(mul([num(r), fresh(angle)]))]));
    return tidy(real ? mul([num(a && r % 2 ? -1 : 1), size]) : mul([num(2), size, turn]));
  };
  const roots = Array.from({ length: q + 1 }, (_, i) => i).filter(a => a % 2 === (minus ? 1 : 0)).map(wave);
  const full = tidy(frac(total(roots), mul([num(q), power(w, r)])));
  const before = Array.from({ length: skipped }, (_, k) => tidy(frac(power(T.b, k), num(factorial(q * k + r)))));
  return {
    value: tidy(mul([c, power(T.b, lo), power(T.b, -skipped), total([full, ...before.map(t => neg(t))])])),
    label: `every ${q === 2 ? 'other' : `${q}${q === 3 ? 'rd' : 'th'}`} term of eˣ: the average of e^(ωx) over ω^${q} = ${minus ? '−1' : '1'}`,
  };
}

/** Σ C(2n, n)xⁿ, and with n + 1 below it the Catalan numbers */
export function centralSum(S: Sum): Known | null {
  const v = S.v, T = termOf(S), lo = evaluate(S.lo, {}), x = T.b, X = symbols(x).length ? 0 : evaluate(x, {});
  if (!isInf(S.hi) || S.prod || T.p || T.up.length !== 1 || !same(T.up[0], mul([num(2), sym(v)])) || T.down.length !== 2 || !T.down.every(m => same(m, sym(v))) || (lo !== 0 && lo !== 1) || !(Math.abs(X) < 0.25)) return null;
  const catalan = same(T.P, frac(num(1), add([sym(v), num(1)])));
  if (!catalan && dependsOn(T.P, v)) return null;
  const root = sqrt(add([num(1), neg(mul([num(4), fresh(x)]))])), all = catalan ? frac(add([num(1), neg(root)]), mul([num(2), fresh(x)])) : frac(num(1), root);
  return {
    value: tidy(mul([...T.c, lo ? add([all, num(-1)]) : all])), conditions: symbols(x).length ? [`|${toText(x)}| < 1/4`] : [],
    label: catalan ? 'Catalan numbers: Σ C(2n, n)xⁿ/(n + 1) = (1 − √(1 − 4x))/(2x)' : 'Σ C(2n, n)xⁿ = 1/√(1 − 4x)',
  };
}

/** Σ 1/(n²·2ⁿ) = π²/12 − (ln 2)²/2 */
export function dilogSum(S: Sum): Known | null {
  const T = termOf(S);
  if (!isInf(S.hi) || S.prod || T.p !== -2 || T.up.length || T.down.length || dependsOn(T.P, S.v) || evaluate(S.lo, {}) !== 1 || evaluate(T.b, {}) !== 0.5) return null;
  return { value: tidy(mul([...T.c, add([frac(pow(sym('π'), num(2)), num(12)), neg(frac(pow(fn('ln', num(2)), num(2)), num(2)))])])), label: 'known sum: Σ 1/(n²·2ⁿ) = π²/12 − (ln 2)²/2' };
}
