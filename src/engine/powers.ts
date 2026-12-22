// Powers by base and exponent: 4ˣ is 2²ˣ, so 2²ˣ⁺¹/4ˣ is 2. What s cancels in a fraction, and the ways
// Tab splits a power and joins several. Pure.
import { Node, add, cloneFresh as copy, frac, hasSymbols, key, mul, num, pow } from './ast';
import { gcd, isNeg, negate, safe } from './terms';

type Tidy = (n: Node) => Node;

/** a whole number as a power of the smallest one it is a power of: 8 is 2³, 36 is 6², 10 is 10¹ */
export function wholeRoot(v: number): [number, number] {
  for (let k = Math.floor(Math.log2(v)); k > 1; k--) { const r = Math.round(v ** (1 / k)); if (r > 1 && r ** k === v) return [r, k]; }
  return [v, 1];
}

const factorsOf = (n: Node) => (n.k === 'mul' ? n.factors : [n]), termsOf = (n: Node) => (n.k === 'add' ? n.terms : [n]);
const product = (fs: Node[]) => (fs.length > 1 ? mul(fs) : fs[0] ?? num(1));
/** k times an exponent, term by term */
export const timesExp = (k: number, e: Node): Node => {
  if (k === 1) return e;
  if (e.k === 'add') return add(e.terms.map(t => timesExp(k, t)));
  if (e.k === 'num') return num(k * e.v);
  if (e.k === 'neg') return negate(timesExp(k, e.arg));
  const [c, ...rest] = factorsOf(e);
  return c.k === 'num' ? mul([num(k * c.v), ...rest]) : mul([num(k), c, ...rest]);
};
/** a power, written out where it is only numbers: 2³ is 8 */
export const power = (base: Node, e: Node, id?: string): Node => {
  if (e.k === 'num' && e.v === 1) return base;
  if (e.k === 'num' && base.k === 'num' && Number.isInteger(e.v) && e.v >= 0 && safe(base.v ** e.v)) return num(base.v ** e.v);
  return pow(base, e, id);
};
/** any factor as a power, a number and a power of a power by the smallest base: 8 is 2³, (2ˣ)² is 2²ˣ */
export function asPower(n: Node): { base: Node; exp: Node } {
  if (n.k === 'num' && Number.isInteger(n.v) && n.v > 1) { const [r, k] = wholeRoot(n.v); return { base: num(r), exp: num(k) }; }
  if (n.k !== 'pow') return { base: n, exp: num(1) };
  if (n.base.k !== 'num' && !(n.base.k === 'pow' && n.exp.k === 'num' && Number.isInteger(n.exp.v))) return { base: n.base, exp: n.exp };
  const b = asPower(n.base);
  return b.exp.k === 'num' ? { base: b.base, exp: timesExp(b.exp.v, n.exp) } : n.exp.k === 'num' ? { base: b.base, exp: timesExp(n.exp.v, b.exp) } : { base: n.base, exp: n.exp };
}

/* ---------- s in a fraction ---------- */

/** a power over a power of the same base, when their exponents have something in common: e²ˣ/eˣ is eˣ,
 *  xⁿ⁺¹/xⁿ is x, 2²ˣ⁺¹/4ˣ is 2, and 6ˣ/3ˣ is 2ˣ. What is left, over or under the bar as its sign says;
 *  null when nothing meets (eˣ/eʸ stays apart, as separating variables needs it) */
export function cancelPowers(top: Node, under: Node, tidy: Tidy): { over?: Node; under?: Node } | null {
  if (top.k !== 'pow' && under.k !== 'pow') return null;
  const a = asPower(top), b = asPower(under);
  if (!hasSymbols(a.exp) && !hasSymbols(b.exp)) return null;
  if (key(a.base) === key(b.base)) {
    const left = tidy(add([...termsOf(a.exp), ...termsOf(b.exp).map(negate)].map(copy)));
    if (termsOf(left).length >= termsOf(a.exp).length + termsOf(b.exp).length) return null;
    if (left.k === 'num' && left.v === 0) return {};
    return termsOf(left).every(isNeg) ? { under: power(copy(a.base), tidy(negate(left)), under.id) } : { over: power(copy(a.base), left, top.id) };
  }
  if (top.k !== 'pow' || under.k !== 'pow' || key(top.exp) !== key(under.exp) || top.base.k !== 'num' || under.base.k !== 'num') return null;
  const [p, q] = [top.base.v, under.base.v];
  return q > 1 && p % q === 0 ? { over: pow(num(p / q), top.exp, top.id) } : p > 1 && q % p === 0 ? { under: pow(num(q / p), under.exp, under.id) } : null;
}

/* ---------- Tab on a power, or on several ---------- */

/** aᵐ⁺ⁿ as aᵐ·aⁿ, a term with a minus under a bar: 2³⁻ˣ is 8/2ˣ, 5ˣ⁺¹ is 5·5ˣ */
export function splitExponent(n: Node): Node | null {
  if (n.k !== 'pow' || n.exp.k !== 'add' || !hasSymbols(n.exp)) return null;
  const ts = n.exp.terms, each = (ts: Node[]) => product([...ts.filter(t => !hasSymbols(t)), ...ts.filter(hasSymbols)].map(t => power(copy(n.base), t)));
  const up = ts.filter(t => !isNeg(t)), down = ts.filter(isNeg).map(negate);
  return down.length ? frac(each(up), each(down)) : each(up);
}

/** a power as a power of a power, so a quadratic form shows: x^(2/3) → (x^(1/3))², e^(2x) → (e^x)², 9ˣ → (3ˣ)²,
 *  x⁴ → (x²)² (an even power splits as a square, any other as its smallest prime) */
export function powerOfPower(n: Node): Node | null {
  if (n.k !== 'pow' || n.base.k === 'pow') return null;
  const e = n.exp, B = n.base, inner = (x: Node) => pow(B, x);
  if (e.k === 'frac' && e.num.k === 'num' && e.den.k === 'num' && Number.isInteger(e.num.v) && Number.isInteger(e.den.v) && e.num.v > 1 && e.den.v > 1) return pow(inner(frac(num(1), e.den)), e.num, n.id);
  // whole powers: x⁴ → (x²)², and negative ones x⁻² → (x⁻¹)², so 1/x can be named
  if (e.k === 'num' && Number.isInteger(e.v) && (e.v >= 4 || e.v <= -2)) {
    const a = Math.abs(e.v);
    let k = 2;
    while (a % k) k++;
    return k === e.v ? null : pow(inner(num(e.v / k)), num(k, e.id), n.id);
  }
  if (e.k === 'mul' && e.factors[0].k === 'num' && Number.isInteger(e.factors[0].v) && e.factors[0].v >= 2) return pow(inner(product(e.factors.slice(1))), e.factors[0], n.id);
  // the base is a power itself: 8ˣ → (2ˣ)³, (9/4)ˣ → ((3/2)ˣ)²
  if (!hasSymbols(e)) return null;
  const whole = (b: Node) => (b.k === 'num' && Number.isInteger(b.v) && b.v > 1 ? wholeRoot(b.v) : null);
  if (B.k === 'num') { const w = whole(B); return w && w[1] > 1 ? pow(pow(num(w[0]), e), num(w[1]), n.id) : null; }
  if (B.k !== 'frac' || B.num.k !== 'num' || B.den.k !== 'num') return null;
  const p = whole(B.num), q = whole(B.den), k = p && q ? gcd(p[1], q[1]) : 1;
  return k > 1 ? pow(pow(frac(num(p![0] ** (p![1] / k)), num(q![0] ** (q![1] / k))), e), num(k), n.id) : null;
}

/** (ab)ⁿ as aⁿ·bⁿ, (a/b)ⁿ as aⁿ/bⁿ, and a number by its primes: 6ˣ is 2ˣ·3ˣ, 12ˣ is 2²ˣ·3ˣ */
export function powerOfEach(n: Node, primes: (v: number) => [number, number][] | null): Node | null {
  if (n.k !== 'pow') return null;
  const B = n.base, each = (b: Node) => product(factorsOf(b).map(f => power(f, copy(n.exp))));
  if (B.k === 'mul') return each(B);
  if (B.k === 'frac') return frac(each(B.num), each(B.den));
  const ps = B.k === 'num' && hasSymbols(n.exp) ? primes(B.v) : null;
  return ps && ps.length > 1 ? product(ps.map(([p, k]) => pow(num(p), timesExp(k, copy(n.exp))))) : null;
}

/** several powers as one: 2ˣ·3ˣ is 6ˣ, 6ˣ/4ˣ is (3/2)ˣ, 8/2ˣ is 2³⁻ˣ, and (aᵐ)ⁿ is aᵐⁿ */
export function joinPowers(n: Node, tidy: Tidy): Node | null {
  if (n.k === 'pow') return n.base.k === 'pow' ? pow(n.base.base, tidy(mul([n.exp, n.base.exp])), n.id) : null;
  if (n.k !== 'mul' && n.k !== 'frac') return null;
  const all = [...factorsOf(n.k === 'frac' ? n.num : n).map(f => ({ f, down: false })), ...(n.k === 'frac' ? factorsOf(n.den).map(f => ({ f, down: true })) : [])];
  /** the group as one power, among the factors it leaves */
  const rebuilt = (group: typeof all, one: Node) => {
    const rest = all.filter(q => !group.includes(q)), up = rest.filter(q => !q.down).map(q => q.f).filter(f => !(f.k === 'num' && f.v === 1)), down = rest.filter(q => q.down).map(q => q.f);
    return down.length ? frac(product([...up, one]), product(down)) : product([...up, one]);
  };
  for (const { f } of all) {
    if (f.k !== 'pow') continue;
    // one exponent: the bases go together
    const alike = all.filter(q => q.f.k === 'pow' && key(q.f.exp) === key(f.exp)), bases = (down: boolean) => alike.filter(q => q.down === down).map(q => (q.f as typeof f).base);
    if (alike.length > 1) return rebuilt(alike, pow(tidy(bases(true).length ? frac(product(bases(false)), product(bases(true))) : product(bases(false))), f.exp, f.id));
    // one base: the exponents add
    const base = key(asPower(f).base), same = all.filter(q => key(asPower(q.f).base) === base);
    if (same.length > 1) return rebuilt(same, power(copy(asPower(f).base), tidy(add(same.flatMap(q => termsOf(copy(asPower(q.f).exp)).map(t => (q.down ? negate(t) : t)))))));
  }
  return null;
}
