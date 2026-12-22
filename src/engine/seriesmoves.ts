// Moves on a series: a known sum, geometric, the ratio test, Taylor, each checked by numbers. Pure.
import { Node, Env, Eq, Sum, add, cloneFresh, eq, evaluate, findPath, frac, mul, num, pow, replace, sym, symbols } from './ast';
import { CheckedResult, checked } from './moves';
import { dependsOn, derivative, indexed, substitute } from './calculus';
import { fresh, one, powOf, ratNode, target } from './integrate';
import { isNum, tidy } from './small';
import { newHints } from './simplify';
import { plus, times } from './calcmoves';
import { toText } from './print';

/* ---------- series ---------- */

/** a·rⁿ: the ratio r (free of n), if every factor is a constant or a constant to a linear power of n */
function ratio(a: Node, n: string): Node | null {
  const r = tidy(frac(substitute(a, n, add([sym(n), num(1)])), fresh(a)));
  if (!dependsOn(r, n)) return r;
  // powers b^(n + k) over the same: simplify may not see it, so check numerically and build it
  const env: Env = {};
  symbols(a).filter(s => s !== n).forEach((s, i) => (env[s] = 0.3 + 0.1 * i));
  const at = (k: number) => evaluate(a, { ...env, [n]: k + 1 }) / evaluate(a, { ...env, [n]: k });
  const r0 = at(2);
  if (![3, 5, 9].every(k => Math.abs(at(k) - r0) < 1e-9 * (1 + Math.abs(r0)))) return null;
  const parts: Node[] = [];
  const visit = (m: Node, inv: boolean) => {
    if (m.k === 'mul') return m.factors.forEach(f => visit(f, inv));
    if (m.k === 'frac') { visit(m.num, inv); visit(m.den, !inv); return; }
    if (m.k === 'neg') return visit(m.arg, inv);
    if (m.k === 'pow' && !dependsOn(m.base, n) && dependsOn(m.exp, n)) {
      const d = derivative(m.exp, n);
      if (d && !dependsOn(d, n)) parts.push(inv ? frac(num(1), powOf(fresh(m.base), tidy(d))) : powOf(fresh(m.base), tidy(d)));
    }
  };
  visit(a, false);
  if (!parts.length) return null;
  const R = tidy(parts.length === 1 ? parts[0] : mul(parts));
  return Math.abs(evaluate(R, env) - r0) < 1e-9 * (1 + Math.abs(r0)) ? R : null;
}

/** C + g on Σ a·rⁿ to ∞: first term/(1 − r), for |r| < 1 */
export function geometric(e: Eq, sel: string | null): CheckedResult {
  const S = target(e, sel, 'sum') as Sum | null;
  if (!S) return { error: 'No sum here.' };
  if (S.prod) return { error: 'That is a product, not a sum.' };
  const env: Env = {};
  symbols(S).forEach((s, i) => (env[s] = 0.3 + 0.1 * i));
  if (indexed(S)) return { error: `No formula for this total: the letters are different numbers for each ${S.v}. C then x writes the sum out.` };
  if (evaluate(S.hi, env) !== Infinity) return { error: 'The geometric series formula is for a sum to ∞.' };
  const r = ratio(S.arg, S.v);
  if (!r) return { error: 'Not geometric: the ratio between terms changes with ' + S.v + '.' };
  const first = tidy(substitute(S.arg, S.v, S.lo));
  const next = frac(first, plus(num(1), times(num(-1), fresh(r))));
  const rv = evaluate(r, env);
  if (!symbols(r).length && Math.abs(rv) >= 1) return { error: `The ratio is ${toText(r)}, and |r| ≥ 1, so it diverges.` };
  const cond = `|${toText(r)}| < 1`;
  // a letter an integral around it runs over (∫₀¹ Σ (−t)ⁿ dt) takes the values of that range, so the
  // check is of the whole as it stands, not of the ratio at any value
  const bound = new Set((findPath(e, S.id) ?? []).filter(P => P.k === 'int' && P.lo).map(P => (P as { v: string }).v));
  const free = symbols(r).filter(w => !bound.has(w));
  return checked(e, {
    eq: replace(e, S.id, next), label: `geometric series, r = ${toText(r)}`, hints: newHints(), factor: one, select: null, rule: 'geometric series', conditions: free.length ? [cond] : [],
    check: free.length ? env2 => (Math.abs(evaluate(r, env2)) < 0.9 ? [[evaluate(replace(e, S.id, next), env2), evaluate(e, env2)]] : [[NaN, NaN]]) : undefined,
  });
}

/** Σ c/nᵖ from n = 1 to ∞: π²/6 and π⁴/90 by name; else whether it converges (p > 1) or not */
export function pSeries(e: Eq, sel: string | null): CheckedResult {
  const S = target(e, sel, 'sum') as Sum | null;
  if (!S || S.prod) return { error: 'No sum here.' };
  if (evaluate(S.hi, {}) !== Infinity || !isNum(S.lo, 1)) return { error: 'A p-series runs from 1 to ∞.' };
  // c/nᵖ: the term at n and 2n differ by 2ᵖ whatever n is
  const at = (n: number) => evaluate(S.arg, { [S.v]: n });
  const p = Math.log2(at(3) / at(6)), c = at(1);
  if (!Number.isFinite(p) || !Number.isFinite(c) || c === 0 || symbols(S.arg).some(w => w !== S.v)) return { error: 'Not a p-series.' };
  for (const n of [2, 5, 7]) if (Math.abs(at(n) - c / n ** p) > 1e-9 * Math.abs(c)) return { error: 'Not a p-series.' };
  const P = Math.round(p * 1e9) / 1e9, pt = ratNode(P) ? toText(ratNode(P)!) : String(+P.toPrecision(4));
  if (P <= 1) return { error: `A p-series with p = ${pt} ≤ 1${P === 1 ? ' (the harmonic series)' : ''}: it diverges.` };
  const known: Record<number, Node> = { 2: frac(pow(sym('π'), num(2)), num(6)), 4: frac(pow(sym('π'), num(4)), num(90)) };
  if (!known[P]) return { error: `A p-series with p = ${pt} > 1, so it converges (to about ${+(c * zeta(P)).toPrecision(6)}), but has no simple closed form.` };
  const next = tidy(times(ratNode(c) ?? num(c), known[P]));
  return checked(e, { eq: replace(e, S.id, next), label: `p-series, p = ${pt}: ${P === 2 ? 'Σ 1/n² = π²/6' : 'Σ 1/n⁴ = π⁴/90'}`, hints: newHints(), factor: one, select: null, rule: 'p-series' });
}
/** ζ(p) by summing, with the tail as an integral */
function zeta(p: number) { let s = 0; const N = 2000; for (let n = 1; n < N; n++) s += n ** -p; return s + N ** (1 - p) / (p - 1) + 0.5 * N ** -p; }

/** a Σ or ∏ with whole-number bounds and at most 12 terms: how many, or why not */
export function finiteTerms(S: Sum): number[] | string {
  const env: Env = {};
  symbols(S).forEach((s, i) => (env[s] = 0.3 + 0.1 * i));
  const lo = evaluate(S.lo, env), hi = evaluate(S.hi, env);
  if (hi === Infinity) return 'It goes on forever, so it can’t be written out.';
  if (!Number.isInteger(lo) || !Number.isInteger(hi)) return 'The bounds must be whole numbers to write it out.';
  if (hi - lo > 11) return `That is ${hi - lo + 1} terms: too many to write out.`;
  return Array.from({ length: Math.max(0, hi - lo + 1) }, (_, i) => lo + i);
}

/** C + x: a finite Σ or ∏ written out, term by term */
export function writeOut(e: Eq, sel: string | null): CheckedResult {
  const S = target(e, sel, 'sum') as Sum | null;
  if (!S) return { error: 'No sum or product here.' };
  const ks = finiteTerms(S);
  if (typeof ks === 'string') return { error: ks };
  const terms = ks.map(k => cloneFresh(substitute(S.arg, S.v, num(k))));
  const next = terms.length === 0 ? num(S.prod ? 1 : 0) : terms.length === 1 ? terms[0] : S.prod ? mul(terms) : add(terms);
  const label = S.prod ? 'write out the product' : 'write out the sum';
  return checked(e, { eq: replace(e, S.id, next), label, hints: newHints(), factor: one, select: null, rule: label });
}

/** C + r on a series: the ratio test, as a verdict for the bar */
export function ratioTest(e: Eq, sel: string | null): string {
  const S = target(e, sel, 'sum') as Sum | null;
  if (!S) return 'No sum here.';
  if (S.prod) return 'The ratio test is for sums.';
  const env: Env = {};
  symbols(S).forEach((s, i) => (env[s] = 0.5 + 0.1 * i));
  const a = (k: number) => Math.abs(evaluate(S.arg, { ...env, [S.v]: k }));
  const rs = [400, 800].map(k => a(k + 1) / a(k));
  if (!rs.every(Number.isFinite)) return 'Ratio test: the terms are undefined far out.';
  // the ratio settles like L + c/n: extrapolate
  const L = 2 * rs[1] - rs[0];
  const shown = ratNode(Math.round(L * 1e6) / 1e6);
  const t = shown ? toText(shown) : L.toFixed(4);
  if (Math.abs(L - 1) < 2e-3) return `Ratio test: |aₙ₊₁/aₙ| → 1, so it can't tell. Compare with ∫ or a p-series instead.`;
  return L < 1 ? `Ratio test: |aₙ₊₁/aₙ| → ${t} < 1, so it converges.` : `Ratio test: |aₙ₊₁/aₙ| → ${t} > 1, so it diverges.`;
}

/** C + t: the Taylor polynomial of degree k about a (0, else 1), as a new expression */
export function taylor(e: Eq, v: string, k = 5, about?: Node): { poly: Eq; about: number } | { error: string } {
  const f = e.rel === 'expr' ? e.lhs : e.rel === 'def' ? e.rhs : null;
  if (!f) return { error: 'Taylor polynomials are for a function: type f(x) = … or an expression.' };
  if (symbols(f).some(s => s !== v)) return { error: `Only ${v} may vary here.` };
  const at = about && evaluate(about, {});
  if (at !== undefined && !Number.isFinite(at)) return { error: 'It is written about a number, like 0 or 1.' };
  for (const a of at !== undefined ? [at] : [0, 1]) {
    let d: Node | null = f;
    const terms: Node[] = [];
    let ok = true;
    let fact = 1;
    for (let j = 0; j <= k && d; j++) {
      if (j > 0) fact *= j;
      const c = ratNode(evaluate(d, { [v]: a }) / fact);
      if (!c) { ok = false; break; }
      if (!isNum(c, 0)) terms.push(times(c, a === 0 ? powOf(sym(v), num(j)) : powOf(add([sym(v), num(-a)]), num(j))));
      d = derivative(d, v);
    }
    if (ok && d) return { poly: eq(terms.length ? plus(...terms) : num(0), num(0), 'expr'), about: a };
  }
  return { error: 'Its coefficients aren’t simple numbers, so I can’t write the Taylor polynomial exactly.' };
}
