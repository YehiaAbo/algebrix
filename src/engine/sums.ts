// Sums and products, the general way: split them, pull constants out, take the first or last term
// out, shift the index, combine two over the same range, write an infinite one as the limit of its
// partial sums, and turn a log of a product into a sum of logs. Then the known sums (facts): Σ 1,
// Σ k, Σ k², Σ k³, geometric, telescoping, Σ xⁿ/n!, Σ 1/n², and ∏ k = n!. Every one is checked by
// value, with the letters in the bounds put to whole numbers.
import { Node, Eq, Sum, num, sym, add, neg, mul, frac, pow, fn, lim, sum, findPath, replace, walk, cloneFresh, evaluate, symbols, key, Env } from './ast';
import { CheckedResult, checked, isErr } from './moves';
import { apart, dependsOn, substitute, derivative, rateOf } from './calculus';
import { expandAll, polyOf } from './rewrite';
import { simplify, newHints } from './simplify';
import { toText } from './print';
import { geometric, pSeries } from './integrate';
import { telescopeOf, spreadOf } from './series';
import { summandForms } from './summation';
import { waveSeries } from './waves';

const one = () => 1;
const fresh = <T extends Node>(n: T): T => cloneFresh(n);
const tidy = (n: Node) => simplify(n, newHints());
const isInf = (n: Node) => n.k === 'sym' && n.name === '∞';
const isNum = (n: Node, v?: number) => n.k === 'num' && (v === undefined || n.v === v);
/** the term at k = at */
const termAt = (S: Sum, at: Node) => tidy(substitute(fresh(S.arg), S.v, at));
/** how many terms: hi − lo + 1 */
const count = (S: Sum) => tidy(add([fresh(S.hi), neg(fresh(S.lo)), num(1)]));
const plus1 = (n: Node, d: number) => tidy(add([fresh(n), num(d)]));
const sumLike = (S: Sum, lo: Node, hi: Node, arg: Node): Sum => sum(S.v, lo, hi, arg, undefined, !!S.prod);

export interface SumForm { name: string; node: Node; conditions?: string[] }

/** the general rewrites of a Σ or ∏ (or of a sum of Σs over one range: combined) */
export function sumForms(n: Node): SumForm[] {
  const out: SumForm[] = [];
  if (n.k === 'add') {
    // Σa + Σb over the same range: one Σ(a + b)
    const ss = n.terms.filter(t => t.k === 'sum' && !t.prod) as Sum[];
    const same = ss.filter(s => s.v === ss[0]?.v && key(s.lo) === key(ss[0].lo) && key(s.hi) === key(ss[0].hi));
    if (same.length >= 2) {
      const rest = n.terms.filter(t => !same.includes(t as Sum));
      const one = sum(same[0].v, fresh(same[0].lo), fresh(same[0].hi), add(same.map(s => fresh(s.arg))));
      out.push({ name: 'one sum', node: rest.length ? add([one, ...rest.map(fresh)]) : one });
    }
    return out;
  }
  if (n.k === 'fn' && n.name === 'ln' && n.arg.k === 'sum' && n.arg.prod) {
    const P = n.arg;
    out.push({ name: 'a sum of logs', node: sum(P.v, fresh(P.lo), fresh(P.hi), fn('ln', fresh(P.arg))), conditions: [`every factor > 0`] });
    return out;
  }
  if (n.k !== 'sum') return out;
  const S = n, v = S.v, a = S.arg;
  // what makes it telescope (n/2ⁿ as a difference, 1/(√k + √(k + 1)) rationalized, 1 − 1/k² factored)
  const tel = telescoping(S);
  if (tel) out.push({ name: `telescopes, ${tel.name}`, node: sumLike(S, fresh(S.lo), fresh(S.hi), tel.node) });
  // split: Σ(a + b) = Σa + Σb; ∏(ab) = ∏a·∏b
  if (!S.prod && a.k === 'add') out.push({ name: 'split the sum', node: add(a.terms.map(t => sum(v, fresh(S.lo), fresh(S.hi), fresh(t)))) });
  if (S.prod && a.k === 'mul') out.push({ name: 'split the product', node: mul(a.factors.map(f => sum(v, fresh(S.lo), fresh(S.hi), fresh(f), undefined, true))) });
  // constants out: Σ c·a = c Σ a; ∏ c·a = c^(number of terms) ∏ a
  const parts = a.k === 'mul' ? a.factors : a.k === 'neg' ? [num(-1), a.arg] : a.k === 'frac' && !dependsOn(a.den, v) ? [frac(num(1), a.den), a.num] : [];
  const cs = parts.filter(f => !dependsOn(f, v)), vs = parts.filter(f => dependsOn(f, v));
  if (cs.length && vs.length) {
    const c = tidy(cs.length === 1 ? fresh(cs[0]) : mul(cs.map(fresh)));
    const inner = sumLike(S, fresh(S.lo), fresh(S.hi), vs.length === 1 ? fresh(vs[0]) : mul(vs.map(fresh)));
    if (!S.prod) out.push({ name: 'constant out', node: mul([c, inner]) });
    else if (!isInf(S.hi)) out.push({ name: 'constant out', node: mul([pow(c, count(S)), inner]) });
  }
  // the first and last terms out
  if (!isInf(S.lo)) {
    const first = termAt(S, S.lo), rest = sumLike(S, plus1(S.lo, 1), fresh(S.hi), fresh(a));
    out.push({ name: S.prod ? 'first factor out' : 'first term out', node: S.prod ? mul([first, rest]) : add([first, rest]) });
  }
  if (!isInf(S.hi)) {
    const last = termAt(S, S.hi), rest = sumLike(S, fresh(S.lo), plus1(S.hi, -1), fresh(a));
    out.push({ name: S.prod ? 'last factor out' : 'last term out', node: S.prod ? mul([rest, last]) : add([rest, last]) });
  }
  // shift the index: Σ_{k=a}^{b} f(k) = Σ_{k=a−1}^{b−1} f(k + 1), and the other way
  for (const d of [1, -1]) {
    const lo = plus1(S.lo, -d), hi = isInf(S.hi) ? fresh(S.hi) : plus1(S.hi, -d);
    out.push({ name: `shift: ${v} → ${v} ${d > 0 ? '+' : '−'} 1`, node: sumLike(S, lo, hi, tidy(substitute(fresh(a), v, add([sym(v), num(d)])))) });
  }
  // an infinite one is the limit of its partial sums
  if (isInf(S.hi)) {
    const used = new Set(symbols(S.arg).concat(v));
    const N = ['N', 'M', 'K'].find(c => !used.has(c)) ?? 'N';
    out.push({ name: 'as a limit of partial sums', node: lim(N, sym('∞'), sumLike(S, fresh(S.lo), sym(N), fresh(a))) });
  }
  // a sum of logs is the log of a product
  if (!S.prod && a.k === 'fn' && a.name === 'ln') out.push({ name: 'one log of a product', node: fn('ln', sum(v, fresh(S.lo), fresh(S.hi), fresh(a.arg), undefined, true)) });
  return out;
}

/** the summand rewritten so that the Σ telescopes, when it doesn't as it stands */
export function telescoping(S: Sum): { name: string; node: Node } | null {
  if (telescopeOf(S) || spreadOf(S)) return null;
  return summandForms(S).find(f => { const T = { ...S, arg: f.node }; return !!telescopeOf(T) || !!spreadOf(T); }) ?? null;
}

/* ---------- known sums (facts) ---------- */

function target(e: Eq, sel: string | null): Sum | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  let S = path ? ([...path].reverse().find(n => n.k === 'sum') as Sum | undefined) : undefined;
  if (!S) walk(e, n => { if (!S && n.k === 'sum') S = n; });
  return S ?? null;
}

/** k^p with p = 1, 2, 3, else null */
function powerOfIndex(a: Node, v: string): number | null {
  if (a.k === 'sym' && a.name === v) return 1;
  if (a.k === 'pow' && a.base.k === 'sym' && a.base.name === v && a.exp.k === 'num' && [2, 3].includes(a.exp.v)) return a.exp.v;
  return null;
}

/** an infinite telescoping sum whose terms have no trusted numeric total (ln(n − 1) + ln(n + 1) − 2 ln n):
 *  the same formula is checked on 30 terms instead, and what is left at ∞ is written as its limit */
function bySums(S: Sum): { check?: () => [number, number][] } {
  if (!isInf(S.hi) || symbols(S).some(s => s !== S.v && s !== '∞' && s !== 'e' && s !== 'π') || Number.isFinite(evaluate(S, {})) || !(telescopeOf(S) || spreadOf(S))) return {};
  const lo = evaluate(S.lo, {});
  if (!Number.isInteger(lo)) return {};
  const some = { ...S, hi: num(lo + 29) }, r = knownSum({ k: 'eq', id: 'part', lhs: some, rhs: num(0), rel: 'expr' }, some.id);
  return isErr(r) ? {} : { check: () => [[evaluate(r.eq.lhs, {}), evaluate(some, {})]] };
}

/** C + k on a Σ or ∏: the known value, when one fits */
export function knownSum(e: Eq, sel: string | null): CheckedResult {
  const S = target(e, sel);
  if (!S) return { error: 'No sum here.' };
  const v = S.v, a = S.arg;
  const done = (node: Node, label: string, conditions: string[] = []) => checked(e, { eq: replace(e, S.id, node), label, hints: newHints(), factor: one, select: null, rule: 'known sum', conditions, ...bySums(S) });
  // telescoping, any step d: Σ (g(k) − g(k + d)) leaves d terms at each end; ∏ g(k + d)/g(k) too
  const tel = telescopeOf(S);
  if (tel) {
    const G = (k: Node) => tidy(substitute(fresh(tel.g), v, k));
    const firsts = Array.from({ length: tel.d }, (_, j) => G(plus1(S.lo, j)));
    const lasts = isInf(S.hi) ? Array.from({ length: tel.d }, () => lim(v, sym('∞'), fresh(tel.g))) : Array.from({ length: tel.d }, (_, j) => G(plus1(S.hi, j + 1)));
    const one_ = (xs: Node[]) => (xs.length === 1 ? xs[0] : mul(xs));
    if (!S.prod) return done(add([...firsts, ...lasts.map(x => tidy(neg(x)))]), tel.d === 1 ? 'telescoping: the middle terms cancel' : `telescoping in steps of ${tel.d}: ${tel.d} terms stay at each end`);
    const [t, b] = tel.flip ? [firsts, lasts] : [lasts, firsts];
    const bot = one_(b);
    return done(bot.k === 'num' && bot.v === 1 ? one_(t) : frac(one_(t), bot), 'telescoping product: the middle factors cancel');
  }
  // spread over more pieces: c₁g(k + s₁) + c₂g(k + s₂) + … with the cs adding to 0 (in a ∏, factors
  // g(k + s) to powers adding to 0); each shifted copy of g has the same middle, so only a few g's at
  // each end stay
  const sp = spreadOf(S);
  if (sp) {
    const ups: Node[] = [], downs: Node[] = [];
    // in a ∏ the same factor's powers add up (n on top, n² underneath leaves n underneath); 1s go
    const pows = new Map<string, [Node, number]>();
    const tails: [number, Node][] = [];
    const put = (c: number, x: Node) => {
      if (!S.prod) { ups.push(tidy(c === 1 ? x : c === -1 ? neg(x) : mul([num(c), x]))); return; }
      if (x.k === 'num' && x.v === 1) return;
      const k = key(x), was = pows.get(k);
      pows.set(k, [was?.[0] ?? x, (was?.[1] ?? 0) + c]);
    };
    for (const { g, cs } of sp) {
      const m = Math.min(...cs.map(([, s]) => s));
      const G = (k: Node) => tidy(substitute(fresh(g), v, k));
      for (const [c, s] of cs) {
        for (let j = m; j < s; j++) put(-c, G(plus1(S.lo, j)));
        if (!isInf(S.hi)) for (let j = m + 1; j <= s; j++) put(c, G(plus1(S.hi, j)));
      }
      const atInf = cs.reduce((t, [c, s]) => t + c * (s - m), 0);
      if (isInf(S.hi) && atInf) tails.push([atInf, fresh(g)]);
    }
    // what is left at ∞ is one limit: apart, n²·(1/n)² would be ∞·0
    if (tails.length && S.prod) {
      const side = (s: 1 | -1) => tails.filter(([c]) => Math.sign(c) === s).map(([c, g]) => (Math.abs(c) === 1 ? g : pow(g, num(Math.abs(c)))));
      const up = side(1), down = side(-1), one = (xs: Node[]) => (!xs.length ? num(1) : xs.length === 1 ? xs[0] : mul(xs));
      put(1, lim(v, sym('∞'), down.length ? frac(one(up), one(down)) : one(up)));
    } else if (tails.length) {
      const ts = tails.map(([c, g]) => (c === 1 ? g : c === -1 ? neg(g) : mul([num(c), g])));
      put(1, lim(v, sym('∞'), ts.length === 1 ? ts[0] : add(ts)));
    }
    for (const [x, c] of pows.values()) if (c) (c > 0 ? ups : downs).push(Math.abs(c) === 1 ? x : pow(x, num(Math.abs(c))));
    const one_ = (xs: Node[]) => (!xs.length ? num(1) : xs.length === 1 ? xs[0] : mul(xs));
    if (!S.prod) return done(ups.length ? add(ups) : num(0), 'telescoping: the shifted copies cancel in the middle');
    return done(downs.length ? frac(one_(ups), one_(downs)) : one_(ups), 'telescoping product: the shifted copies cancel in the middle');
  }
  if (S.prod) {
    if (!dependsOn(a, v) && !isInf(S.hi)) return done(tidy(pow(fresh(a), count(S))), `∏ c = c^(number of factors)`);
    if (a.k === 'sym' && a.name === v && isNum(S.lo, 1) && !isInf(S.hi)) return done(fn('fact', fresh(S.hi)), `∏ ${v} = n!`);
    return { error: 'No known product fits. Split it, take a factor out, or write it out (x).' };
  }
  if (!dependsOn(a, v) && !isInf(S.hi)) return done(tidy(mul([fresh(a), count(S)])), `Σ c = c·(number of terms)`);
  const p = powerOfIndex(a, v);
  if (p && (isNum(S.lo, 1) || isNum(S.lo, 0)) && !isInf(S.hi)) {
    const n = () => fresh(S.hi), n1 = () => add([fresh(S.hi), num(1)]);
    const formula = p === 1 ? frac(mul([n(), n1()]), num(2))
      : p === 2 ? frac(mul([n(), n1(), add([mul([num(2), n()]), num(1)])]), num(6))
      : frac(mul([pow(n(), num(2)), pow(n1(), num(2))]), num(4));
    return done(formula, p === 1 ? `Σ ${v} = n(n + 1)/2` : p === 2 ? `Σ ${v}² = n(n + 1)(2n + 1)/6` : `Σ ${v}³ = n²(n + 1)²/4`);
  }
  // xⁿ/n! from 0 to ∞ is eˣ
  if (isInf(S.hi) && isNum(S.lo, 0) && a.k === 'frac' && a.den.k === 'fn' && a.den.name === 'fact' && a.den.arg.k === 'sym' && a.den.arg.name === v) {
    const top = a.num;
    if (top.k === 'pow' && top.exp.k === 'sym' && top.exp.name === v && !dependsOn(top.base, v)) return done(pow(sym('e'), fresh(top.base)), `Σ xⁿ/n! = eˣ`);
    if (isNum(top, 1)) return done(sym('e'), `Σ 1/n! = e`);
  }
  const B = binomialSum(S);
  if (B) return done(B.value, B.label, B.conditions);
  const W = waveSeries(S);
  if (W) return done(W.value, W.label);
  // geometric: a ratio that doesn't change, finite or to ∞
  const r = ratioOf(S);
  if (r) {
    const first = termAt(S, S.lo);
    if (isInf(S.hi)) return geometric(e, S.id);
    return done(frac(mul([first, add([num(1), neg(pow(fresh(r), count(S)))])]), add([num(1), neg(fresh(r))])), `geometric: first·(1 − rⁿ)/(1 − r), r = ${toText(r)}`, symbols(r).length ? [`${toText(r)} ≠ 1`] : []);
  }
  const q = isInf(S.hi) ? pSeries(e, S.id) : null;
  if (q && !isErr(q)) return q;
  return { error: 'No known sum fits. Split it (Tab), take terms out, shift it, or see if it telescopes after partial fractions.' };
}

/** Σ C(n, k)·p(k)·xᵏ from 0 to n is the binomial theorem, with k(k − 1)…·C(n, k) = n(n − 1)…·C(n − j, k − j)
 *  taking the powers of k; and Σ C(n, k)² = C(2n, n) */
function binomialSum(S: Sum): { value: Node; label: string; conditions: string[] } | null {
  const v = S.v, n = S.hi, f = apart(S.arg, v), facts = f.rest.filter(r => !r.up).flatMap(r => (r.n.k === 'pow' && r.n.exp.k === 'num' ? Array<Node>(r.n.exp.v).fill(r.n.base) : [r.n])), others = f.rest.filter(r => r.up);
  const isFact = (m: Node, of: Node) => m.k === 'fn' && m.name === 'fact' && key(tidy(m.arg)) === key(tidy(of)), below = tidy(add([fresh(n), neg(sym(v))]));
  const twice = facts.filter(m => isFact(m, sym(v))).length, rest = facts.filter(m => isFact(m, below)).length, lo = evaluate(S.lo, {});
  if (isInf(n) || !twice || twice !== rest || facts.length !== twice + rest || (lo !== 0 && lo !== 1) || f.p < 0) return null;
  const F = (m: Node) => fn('fact', m), outside = tidy(mul([...f.c.map(fresh), frac(num(1), pow(F(fresh(n)), num(twice)))]));
  if (twice === 2 && !others.length && !f.p && lo === 0) return { value: tidy(mul([outside, frac(F(tidy(mul([num(2), fresh(n)]))), pow(F(fresh(n)), num(2)))])), label: 'Σ C(n, k)² = C(2n, n)', conditions: [] };
  if (twice !== 1) return null;
  // what is left: a polynomial in k, and x to the k
  let x: Node = num(1), c: Node = outside, P: Node = f.p ? pow(sym(v), num(f.p)) : num(1);
  for (const { n: o } of others) {
    const d = o.k === 'pow' && !dependsOn(o.base, v) ? derivative(o.exp, v) : null;
    if (o.k === 'pow' && d && !dependsOn(d, v)) { x = tidy(mul([x, pow(fresh(o.base), d)])); c = tidy(mul([c, pow(fresh(o.base), tidy(substitute(fresh(o.exp), v, num(0))))])); }
    else P = mul([P, fresh(o)]);
  }
  const p = polyOf(expandAll(P, newHints())), at = (k: number) => evaluate(P, { [v]: k });
  if ((dependsOn(P, v) && p?.v !== v) || (p && p.c.length > 5) || (lo === 1 && at(0) !== 0)) return null;
  // p(k) in k, k(k − 1), …: the differences of p at 0
  const deg = p ? p.c.length - 1 : 0, vals = Array.from({ length: deg + 1 }, (_, k) => at(k)), out: Node[] = [], X1 = tidy(add([num(1), fresh(x)])), gone = X1.k === 'num' && X1.v === 0;
  for (let j = 0, row = vals, fact = 1; j <= deg; j++, fact *= j, row = row.slice(1).map((y, i) => y - row[i])) {
    if (!row[0]) continue;
    const falls = Array.from({ length: j }, (_, i) => plus1(n, -i)), s = tidy(frac(num(row[0]), num(fact)));
    out.push(tidy(mul([s, ...falls, ...(j ? [pow(fresh(x), num(j))] : []), pow(fresh(X1), tidy(plus1(n, -j)))])));
  }
  const value = gone ? num(0) : tidy(mul([c, out.length > 1 ? add(out) : out[0] ?? num(0)]));
  return { value, label: deg ? `k·C(n, k) = n·C(n − 1, k − 1), then the binomial theorem` : 'the binomial theorem: Σ C(n, k)xᵏ = (1 + x)ⁿ', conditions: gone ? [`${toText(n)} > ${deg}`] : [] };
}

/** the ratio between terms when it is the same every time */
function ratioOf(S: Sum): Node | null {
  const env: Env = {};
  symbols(S.arg).filter(w => w !== S.v).forEach((w, i) => (env[w] = 0.31 + 0.17 * i));
  const at = (k: number) => evaluate(S.arg, { ...env, [S.v]: k });
  const r0 = at(3) / at(2);
  if (!Number.isFinite(r0) || r0 === 1 || ![4, 6, 9].every(k => Math.abs(at(k + 1) / at(k) - r0) <= 1e-9 * (1 + Math.abs(r0)))) return null;
  const R = tidy(frac(substitute(fresh(S.arg), S.v, add([sym(S.v), num(1)])), fresh(S.arg)));
  if (!dependsOn(R, S.v)) return R;
  // simplify keeps 2^(k + 1)/2^k as it is
  const b = rateOf(S.arg, S.v);
  return b && tidy(b);
}

