// A number written with + − × ÷, whole powers and factorials, worked out as an exact fraction. Pure.
// Σ C(20, n)(−1)ⁿ/(n + 1) over 21 terms is 1/21: no rule needed, only adding without rounding.
import { Node, Sum, evaluate, num, neg, frac } from './ast';
import { gcdInt } from './multipoly';

interface Exact { p: bigint; q: bigint }
const lowest = (p: bigint, q: bigint): Exact | null => { if (!q) return null; const g = gcdInt(p, q), s = q < 0n ? -g : g; return { p: p / s, q: q / s }; };
const facts: bigint[] = [1n];
const factorial = (n: number) => { while (facts.length <= n) facts.push(facts[facts.length - 1] * BigInt(facts.length)); return facts[n]; };

/** n as a fraction, its letters given; null when something in it isn't one */
export function exactly(n: Node, given: Record<string, Exact> = {}): Exact | null {
  const go = (m: Node): Exact | null => {
    switch (m.k) {
      case 'num': { const s = String(Math.abs(m.v)), at = s.indexOf('.'); if (!/^\d+(\.\d+)?$/.test(s) || Math.abs(m.v) > Number.MAX_SAFE_INTEGER) return null; const p = BigInt(s.replace('.', '')); return lowest(m.v < 0 ? -p : p, 10n ** BigInt(at < 0 ? 0 : s.length - at - 1)); }
      case 'sym': return given[m.name] ?? null;
      case 'neg': { const a = go(m.arg); return a && { p: -a.p, q: a.q }; }
      case 'add': return m.terms.map(go).reduce((a, b) => a && b && lowest(a.p * b.q + b.p * a.q, a.q * b.q));
      case 'mul': return m.factors.map(go).reduce((a, b) => a && b && lowest(a.p * b.p, a.q * b.q));
      case 'frac': { const a = go(m.num), b = go(m.den); return a && b && lowest(a.p * b.q, a.q * b.p); }
      case 'pow': {
        const a = go(m.base), k = go(m.exp);
        if (!a || !k || k.q !== 1n || k.p > 2000n || k.p < -2000n || (!a.p && k.p <= 0n)) return null;
        return k.p < 0n ? lowest(a.q ** -k.p, a.p ** -k.p) : { p: a.p ** k.p, q: a.q ** k.p };
      }
      case 'fn': { const a = m.name === 'fact' ? go(m.arg) : null; return a && a.q === 1n && a.p >= 0n && a.p <= 2000n ? { p: factorial(Number(a.p)), q: 1n } : null; }
      default: return null;
    }
  };
  return go(n);
}

/** every term of a finite Σ or ∏ worked out and put together; null when a term isn't a fraction, there
 *  are thousands of them, or the result is too long to be worth reading */
export function addedUp(S: Sum): { value: Node; terms: number } | null {
  const lo = evaluate(S.lo, {}), hi = evaluate(S.hi, {}), terms = hi - lo + 1;
  if (!Number.isInteger(lo) || !Number.isInteger(hi) || terms < 1 || terms > 5000) return null;
  let sum: Exact = { p: S.prod ? 1n : 0n, q: 1n };
  for (let k = lo; k <= hi; k++) {
    const t = exactly(S.arg, { [S.v]: { p: BigInt(k), q: 1n } }), next = t && (S.prod ? lowest(sum.p * t.p, sum.q * t.q) : lowest(sum.p * t.q + t.p * sum.q, sum.q * t.q));
    // on the way the bottom may be longer than at the end, but not this much
    if (!next || next.q > 10n ** 80n) return null;
    sum = next;
  }
  const p = Number(sum.p < 0n ? -sum.p : sum.p), q = Number(sum.q);
  if (!Number.isSafeInteger(p) || !Number.isSafeInteger(q)) return null;
  const value = q === 1 ? num(p) : frac(num(p), num(q));
  return { value: sum.p < 0n ? neg(value) : value, terms };
}
