// Infinite sums of 1/(n + a)ʲ, whole or half steps, with or without a sign that alternates. Pure.
// Σ 1/n² = π²/6 and its relatives, each started where the sum starts: Σ 1/(n(n + 1)²) comes apart
// into 1/n − 1/(n + 1), which telescopes, and 1/(n + 1)², which is π²/6 − 1.
import { Node, Eq, Sum, num, add, mul, neg, frac, pow, fn, sym, evaluate, replace, symbols } from './ast';
import { CheckedResult, checked } from './moves';
import { dependsOn } from './calculus';
import { simplify, newHints } from './simplify';
import { partialFractions } from './polytools';
import { polyOf } from './rewrite';
import { Rat, rat, radd, rmul, rdiv, fresh, safe } from './terms';

const tidy = (n: Node) => simplify(n, newHints());
/** c·(±1)ⁿ/(n + a)ʲ, with 2a whole */
interface Term { c: Rat; alternates: boolean; a: Rat; j: number }

/** one term read off, or null */
function read(n: Node, v: string): Term | null {
  let c = rat(1), alternates = false, line: { a: Rat; j: number } | null = null;
  const go = (m: Node, up: boolean): boolean => {
    if (m.k === 'neg') { c = rmul(c, rat(-1)); return go(m.arg, up); }
    if (m.k === 'mul') return m.factors.every(x => go(x, up));
    if (m.k === 'frac') return go(m.num, up) && go(m.den, !up);
    if (m.k === 'num') { if (!Number.isInteger(m.v) || !m.v) return false; c = up ? rmul(c, rat(m.v)) : rdiv(c, rat(m.v)); return true; }
    if (m.k === 'pow' && !dependsOn(m.base, v)) {
      // (−1)ⁿ⁺ᵏ
      const e = polyOf(m.exp);
      if (evaluate(m.base, {}) !== -1 || e?.v !== v || e.c.length !== 2 || e.c[1].q !== 1 || e.c[1].p % 2 === 0 || e.c[0].q !== 1) return false;
      alternates = !alternates;
      if (e.c[0].p % 2) c = rmul(c, rat(-1));
      return true;
    }
    const [base, j] = m.k === 'pow' && m.exp.k === 'num' ? [m.base, m.exp.v] : [m, 1], l = polyOf(base);
    if (up || line || l?.v !== v || l.c.length !== 2 || !Number.isInteger(j) || j < 1 || j > 8) return false;
    line = { a: rdiv(l.c[0], l.c[1]), j };
    for (let i = 0; i < j; i++) c = rdiv(c, l.c[1]);
    return true;
  };
  if (!go(n, true) || !line) return null;
  const { a, j } = line as { a: Rat; j: number };
  return a.q <= 2 ? { c, alternates, a, j } : null;
}

const ZETA: Record<number, Rat> = { 2: rat(1, 6), 4: rat(1, 90), 6: rat(1, 945), 8: rat(1, 9450) }, BETA: Record<number, Rat> = { 1: rat(1, 4), 3: rat(1, 32), 5: rat(5, 1536) };
/** a whole number and multiples of π, π², … and ln 2 */
interface Value { whole: Rat; pi: Map<number, Rat>; ln2: Rat; facts: Set<string> }

/** adds c·Σ (±1)ⁿ/(n + a)ʲ from n = lo to the value; or why it can't */
function put(V: Value, { c, alternates, a, j }: Term, lo: number): string | null {
  const nameless = `It comes down to ${alternates ? '1 − 1/' : '1 + 1/'}${a.q === 2 ? 3 : 2}^${j} + 1/${a.q === 2 ? 5 : 3}^${j} ${alternates ? '−' : '+'} …, which has no simple closed form.`;
  const half = a.q === 2, start = half ? 2 * lo + a.p : lo + a.p, step = half ? 2 : 1;
  // with N = n + a, or 2(n + a) for a half: c·2ʲ over Nʲ, N from start in steps
  let k = c;
  if (half) for (let i = 0; i < j; i++) k = rmul(k, rat(2));
  const odd = (x: number) => Math.abs(x % 2) === 1, sign = (N: number) => (!alternates ? 1 : odd(half ? (N - a.p) / 2 : N - a.p) ? -1 : 1);
  // the sum from N = 1 on is the one with a name
  const s1 = sign(1), pi = (p: number, r: Rat) => V.pi.set(p, radd(V.pi.get(p) ?? rat(0), rmul(k, r)));
  if (!alternates) {
    if (j === 1) { if (half) V.ln2 = radd(V.ln2, k); V.facts.add(half ? 'Σ (1/n − 1/(n + 1/2)) = 2 − 2 ln 2' : 'the 1/n terms telescope'); }
    else if (!ZETA[j]) return nameless;
    else { pi(j, half ? rmul(ZETA[j], rat(2 ** j - 1, 2 ** j)) : ZETA[j]); V.facts.add(half ? (j === 2 ? 'Σ 1/(2n + 1)² = π²/8' : `Σ 1/(2n + 1)^${j}, from Σ 1/n^${j}`) : j === 2 ? 'Σ 1/n² = π²/6' : j === 4 ? 'Σ 1/n⁴ = π⁴/90' : `Σ 1/n^${j}`); }
  } else if (half) { if (!BETA[j]) return nameless; pi(j, rmul(BETA[j], rat(s1))); V.facts.add(j === 1 ? '1 − 1/3 + 1/5 − … = π/4' : `1 − 1/3^${j} + 1/5^${j} − …`); }
  else if (j === 1) { V.ln2 = radd(V.ln2, rmul(k, rat(s1))); V.facts.add('1 − 1/2 + 1/3 − … = ln 2'); }
  else { if (!ZETA[j]) return nameless; pi(j, rmul(ZETA[j], rat(s1 * (2 ** (j - 1) - 1), 2 ** (j - 1)))); V.facts.add(j === 2 ? '1 − 1/2² + 1/3² − … = π²/12' : `1 − 1/2^${j} + 1/3^${j} − …`); }
  // and the ones between where it starts and 1 go in or come out
  for (let N = Math.min(start, 1); N < Math.max(start, 1); N += step) {
    if (N === 0) return 'One of its terms is over 0.';
    const one = rmul(k, rat((start < 1 ? 1 : -1) * sign(N) * (odd(j) ? Math.sign(N) : 1), Math.abs(N) ** j));
    V.whole = radd(V.whole, one);
    if (![V.whole.p, V.whole.q].every(safe)) return 'The numbers get too large.';
  }
  return null;
}

/** a Σ to ∞ of such terms, worked out; null when it isn't one, or why it has no closed form */
export function zetaSum(e: Eq, S: Sum): CheckedResult | null {
  const v = S.v, lo = evaluate(S.lo, {});
  if (S.prod || evaluate(S.hi, {}) !== Infinity || !Number.isInteger(lo) || symbols(S.arg).some(s => s !== v)) return null;
  // the sign that alternates stays out of the partial fractions
  const A = tidy(S.arg), top = A.k === 'frac' ? (A.num.k === 'mul' ? A.num.factors : [A.num]) : A.k === 'mul' ? A.factors : [], sign = top.find(x => x.k === 'pow' && !dependsOn(x.base, v));
  const even = sign ? tidy(frac(fresh(A), fresh(sign))) : A, split = partialFractions(even) ?? even;
  const ts = (split.k === 'add' ? split.terms : [split]).map(t => read(sign ? mul([fresh(sign), t]) : t, v));
  const V: Value = { whole: rat(0), pi: new Map(), ln2: rat(0), facts: new Set() };
  if (!ts.length || !ts.every(t => t)) return null;
  const why = (ts as Term[]).map(t => put(V, t, lo)).find(w => w);
  if (why) return { error: why };
  // Σ c/(n + a) settles only when the cs add to 0
  const loose = (ts as Term[]).filter(t => t.j === 1 && !t.alternates).reduce((r, t) => radd(r, t.c), rat(0));
  if (loose.p) return null;
  const r = (x: Rat) => (x.q === 1 ? num(Math.abs(x.p)) : frac(num(Math.abs(x.p)), num(x.q))), signed = (x: Rat, n: Node) => (x.p < 0 ? neg(n) : n);
  const over = (x: Rat, n: Node) => signed(x, x.q === 1 ? (Math.abs(x.p) === 1 ? n : mul([num(Math.abs(x.p)), n])) : frac(Math.abs(x.p) === 1 ? n : mul([num(Math.abs(x.p)), n]), num(x.q)));
  const out = [...[...V.pi].sort(([a], [b]) => b - a).flatMap(([p, x]) => (x.p ? [over(x, p === 1 ? sym('π') : pow(sym('π'), num(p)))] : [])), ...(V.ln2.p ? [over(V.ln2, fn('ln', num(2)))] : []), ...(V.whole.p ? [signed(V.whole, r(V.whole))] : [])];
  // from a plus: 2 − π²/6
  out.sort((a, b) => +(a.k === 'neg') - +(b.k === 'neg'));
  const value = out.length === 0 ? num(0) : out.length === 1 ? out[0] : add(out);
  return checked(e, { eq: replace(e, S.id, value), label: `known sum: ${[...V.facts].join(', ')}`, hints: newHints(), factor: () => 1, select: null, rule: 'known sum' });
}
