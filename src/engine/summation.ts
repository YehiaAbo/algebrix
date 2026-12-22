// Making a Σ or ∏ telescope. Pure. A summand that is a difference g(k) − g(k + 1) adds up to its two
// ends, so the work is finding g:
//   Gosper's method, for anything made of polynomials, powers cᵏ and factorials (n/2ⁿ, k·2ᵏ, n/(n + 1)!)
//   (polynomial)·rᵏ with a letter r
//   tan⁻¹ of a fraction, as tan⁻¹ u(k + d) − tan⁻¹ u(k)
//   a rationalized bottom, partial fractions, a log taken apart
// and a ∏ as one factored fraction. Every one is checked by value, like any form.
import { Node, Sum, num, sym, add, neg, mul, frac, pow, fn, cloneFresh, evaluate, symbols, key, children, withChildren, walk } from './ast';
import { Rat, rat, radd, rmul, rdiv, gcd } from './terms';
import { divide, poly, polyText, partialFractions, factorFully } from './polytools';
import { denest, rationalize } from './surds';
import { combineFractions } from './rewrite';
import { simplify, newHints } from './simplify';
import { parseExpr } from './parse';
import { dependsOn, substitute } from './calculus';
import { disguised } from './disguise';

const fresh = <T extends Node>(n: T): T => cloneFresh(n);
const tidy = (n: Node) => simplify(n, newHints());
type P = Rat[];
const zeroP = (p: P) => p.every(c => c.p === 0);
const trim = (p: P): P => { const q = [...p]; while (q.length > 1 && q[q.length - 1].p === 0) q.pop(); return q; };
const mulP = (a: P, b: P): P => { const out: P = Array.from({ length: a.length + b.length - 1 }, () => rat(0)); a.forEach((x, i) => b.forEach((y, j) => { out[i + j] = radd(out[i + j], rmul(x, y)); })); return trim(out); };
/** p(k + h) */
const shift = (p: P, h: number): P => { let out: P = [rat(0)]; for (let i = p.length - 1; i >= 0; i--) out = addP(mulP(out, [rat(h), rat(1)]), [p[i]]); return trim(out); };
const addP = (a: P, b: P): P => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => radd(a[i] ?? rat(0), b[i] ?? rat(0))));
const scale = (p: P, c: Rat): P => p.map(x => rmul(x, c));
const gcdP = (a: P, b: P): P => { let x = trim(a), y = trim(b); while (!zeroP(y)) { const r = divide(x, y).r; x = y; y = r.length ? trim(r) : [rat(0)]; if (y.length === 1 && y[0].p !== 0) return [rat(1)]; } return scale(x, rdiv(rat(1), x[x.length - 1])); };
const safe = (p: P) => p.every(c => Number.isSafeInteger(c.p) && Number.isSafeInteger(c.q) && Math.abs(c.p) < 1e12 && c.q < 1e12);

/** a summand as c · p(k)/q(k) · Π baseᵏ · Π (mk + b)!^±1 */
interface Hyper { top: P; bottom: P; z: Rat; powers: { base: Node; exp: Node; e: 1 | -1 }[]; facts: { m: number; b: number; e: number }[] }
function hyper(a: Node, v: string): Hyper | null {
  if (symbols(a).some(s => s !== v)) return null;
  const H: Hyper = { top: [rat(1)], bottom: [rat(1)], z: rat(1), powers: [], facts: [] };
  const put = (n: Node, e: 1 | -1): boolean => {
    if (n.k === 'neg') { H.top = scale(H.top, rat(-1)); return put(n.arg, e); }
    if (n.k === 'mul') return n.factors.every(f => put(f, e));
    if (n.k === 'frac') return put(n.num, e) && put(n.den, e === 1 ? -1 : 1);
    if (n.k === 'fn' && n.name === 'fact') {
      const L = poly(n.arg);
      if (!L || L.v !== v || L.c.length !== 2 || L.c.some(c => c.q !== 1) || L.c[1].p < 1 || L.c[1].p > 4) return false;
      H.facts.push({ m: L.c[1].p, b: L.c[0].p, e });
      return true;
    }
    if (n.k === 'pow' && n.exp.k === 'num' && Number.isInteger(n.exp.v) && dependsOn(n.base, v)) {
      const k = Math.abs(n.exp.v), s = (n.exp.v < 0 ? -e : e) as 1 | -1;
      return k <= 8 && Array.from({ length: k }).every(() => put(n.base, s));
    }
    if (n.k === 'pow' && !dependsOn(n.base, v)) {
      const L = poly(n.exp), B = tidy(n.base);
      const r = B.k === 'num' && Number.isInteger(B.v) ? rat(B.v) : B.k === 'frac' && B.num.k === 'num' && B.den.k === 'num' ? rat(B.num.v, B.den.v) : null;
      if (!r || !r.p || !L || L.v !== v || L.c.length !== 2 || L.c[1].q !== 1 || Math.abs(L.c[1].p) > 6) return false;
      const m = L.c[1].p * e;
      for (let i = 0; i < Math.abs(m); i++) H.z = m > 0 ? rmul(H.z, r) : rdiv(H.z, r);
      H.powers.push({ base: B, exp: n.exp, e });
      return true;
    }
    const p = poly(n);
    if (!p || (p.v && p.v !== v)) return false;
    if (e === 1) H.top = mulP(H.top, p.c); else H.bottom = mulP(H.bottom, p.c);
    return true;
  };
  return put(a, 1) && safe(H.top) && safe(H.bottom) && !zeroP(H.top) ? H : null;
}

/** solve Σ x_j col_j = rhs exactly; null when there is none */
function solveRows(rows: Rat[][]): Rat[] | null {
  const n = rows[0].length - 1, M = rows.map(r => [...r]);
  const where: number[] = [];
  let r = 0;
  for (let c = 0; c < n; c++) {
    const p = M.findIndex((row, i) => i >= r && row[c].p !== 0);
    if (p < 0) { where.push(-1); continue; }
    [M[r], M[p]] = [M[p], M[r]];
    M[r] = M[r].map(x => x).map((x, _, row) => rdiv(x, row[c]));
    for (let i = 0; i < M.length; i++) if (i !== r && M[i][c].p) { const f = M[i][c]; M[i] = M[i].map((x, j) => radd(x, rmul(rat(-f.p, f.q), M[r][j]))); if (!safe(M[i])) return null; }
    where.push(r++);
  }
  if (M.slice(r).some(row => row[n].p !== 0)) return null;
  return where.map(w => (w < 0 ? rat(0) : M[w][n]));
}

/** g with a(k) = g(k + 1) − g(k), when there is one of the same kind (Gosper) */
export function antidifference(a: Node, v: string): Node | null {
  const H = hyper(a, v);
  if (!H) return null;
  // a(k + 1)/a(k) = z · A(k)/B(k) · C(k + 1)/C(k)
  let A: P = [rat(1)], B: P = [rat(1)], C: P = H.top;
  if (H.bottom.length > 1) { A = mulP(A, H.bottom); B = mulP(B, shift(H.bottom, 1)); }
  for (const f of H.facts) for (let j = 1; j <= f.m; j++) { const lin: P = [rat(f.b + j), rat(f.m)]; if (f.e > 0) A = mulP(A, lin); else B = mulP(B, lin); }
  for (let h = 0; h <= 24; h++) {
    const g = gcdP(A, shift(B, h));
    if (g.length < 2) continue;
    A = divide(A, g).q; B = divide(B, shift(g, -h)).q;
    for (let i = 1; i <= h; i++) C = mulP(C, shift(g, -i));
    if (!safe(A) || !safe(B) || !safe(C)) return null;
  }
  const Az = scale(A, H.z), B1 = shift(B, -1);
  for (let d = 0; d <= C.length + 3; d++) {
    const size = Math.max(Az.length, B1.length) + d + 1;
    const cols = Array.from({ length: d + 1 }, (_, j) => {
      const xj: P = Array.from({ length: j + 1 }, (_, i) => rat(i === j ? 1 : 0));
      return addP(mulP(Az, shift(xj, 1)), scale(mulP(B1, xj), rat(-1)));
    });
    const N = Math.max(size, C.length);
    const x = solveRows(Array.from({ length: N }, (_, i) => [...cols.map(c => c[i] ?? rat(0)), C[i] ?? rat(0)]));
    if (!x || zeroP(x)) continue;
    // g(k) = B(k − 1) x(k)/C(k) · a(k), and a/C is a without its polynomial top
    return build(mulP(B1, trim(x)), mulP(H.bottom, divideOut(C, H.top)), H, v);
  }
  return null;
}
const divideOut = (C: P, top: P): P => { const { q, r } = divide(C, top); return r.length ? [rat(1)] : trim(q); };

/** (N/D) Π powers Π factorials as a node, with what cancels cancelled: (n + 1)/(n + 1)! is 1/n! */
function build(N: P, D: P, H: Hyper, v: string): Node | null {
  const g = gcdP(N, D);
  if (g.length > 1) { N = divide(N, g).q; D = divide(D, g).q; }
  const facts = H.facts.map(f => ({ ...f }));
  for (const f of facts) for (let i = 0; i < 4 && f.m === 1; i++) {
    const S = f.e < 0 ? N : D, { q, r } = divide(S, [rat(f.b), rat(1)]);
    if (r.length || S.length < 2) break;
    if (f.e < 0) N = trim(q); else D = trim(q);
    f.b -= 1;
  }
  // whole numbers, with one sign in front
  const lcm = (p: P) => p.reduce((m, x) => (m * x.q) / gcd(m, x.q), 1);
  const ln = lcm(N), ld = lcm(D);
  const n1 = scale(N, rat(ln * 1)), d1 = scale(D, rat(ld));
  const content = (p: P) => p.reduce((m, x) => gcd(m, Math.abs(x.p)), 0) || 1;
  const cn = content(n1) * (n1[n1.length - 1].p < 0 ? -1 : 1), cd = content(d1) * (d1[d1.length - 1].p < 0 ? -1 : 1);
  const c = rmul(rat(cn, ln), rat(ld, cd));
  const show = (p: P): Node | null => { const t = parseExpr(polyText(v, p)); return t.k === 'num' && t.v === 1 ? null : factorFully(t, newHints()) ?? t; };
  const nt = show(scale(n1, rat(1, cn))), dt = show(scale(d1, rat(1, cd)));
  const ups: Node[] = [], downs: Node[] = [];
  if (Math.abs(c.p) !== 1) ups.push(num(Math.abs(c.p)));
  if (c.q !== 1) downs.push(num(c.q));
  if (nt) ups.push(nt);
  if (dt) downs.push(dt);
  for (const p of H.powers) (p.e > 0 ? ups : downs).push(pow(fresh(p.base), fresh(p.exp)));
  for (const f of facts) {
    const inside = f.b === 0 && f.m === 1 ? sym(v) : parseExpr(polyText(v, [rat(f.b), rat(f.m)]));
    for (let i = 0; i < Math.abs(f.e); i++) (f.e > 0 ? ups : downs).push(fn('fact', inside));
  }
  const all = (xs: Node[]) => (xs.length === 0 ? num(1) : xs.length === 1 ? xs[0] : mul(xs.flatMap(x => (x.k === 'mul' ? x.factors : [x]))));
  const body = downs.length ? frac(all(ups), all(downs)) : all(ups);
  return c.p < 0 ? neg(body) : body;
}

/** (polynomial in k)·rᵏ with a letter in r: g = Q(k)·rᵏ, the coefficients from the top down */
function letterPower(a: Node, v: string): Node | null {
  const fs = a.k === 'mul' ? a.factors : a.k === 'frac' && !dependsOn(a.num, v) ? [] : [a];
  const pw = fs.filter(f => f.k === 'pow' && !dependsOn(f.base, v) && dependsOn(f.exp, v));
  if (pw.length !== 1) return null;
  const p = pw[0] as Extract<Node, { k: 'pow' }>;
  const L = poly(p.exp);
  if (!symbols(p.base).length || !L || L.v !== v || L.c.length !== 2 || L.c[1].p !== 1 || L.c[1].q !== 1) return null;
  const rest = fs.filter(f => f !== p), R = rest.length ? poly(mul(rest)) : { v, c: [rat(1)] };
  if (!R || (R.v && R.v !== v) || R.c.length > 3) return null;
  const r = p.base, d = R.c.length - 1, rm1 = () => add([fresh(r), num(-1)]);
  const RN = (x: Rat): Node => (x.q === 1 ? num(x.p) : frac(num(x.p), num(x.q)));
  const binom = (n: number, k: number) => { let b = 1; for (let i = 0; i < k; i++) b = (b * (n - i)) / (i + 1); return b; };
  const q: Node[] = [];
  for (let j = d; j >= 0; j--) {
    const carry = Array.from({ length: d - j }, (_, i) => mul([num(binom(j + 1 + i, j)), fresh(r), fresh(q[j + 1 + i])]));
    q[j] = tidy(frac(add([RN(R.c[j]), ...carry.map(x => neg(x))]), rm1()));
  }
  const terms = q.map((c, j) => (j === 0 ? c : mul([c, j === 1 ? sym(v) : pow(sym(v), num(j))]))).reverse().filter(x => !(x.k === 'num' && x.v === 0));
  return tidy(mul([terms.length === 1 ? terms[0] : add(terms), pow(fresh(r), fresh(p.exp))]));
}

/** tan⁻¹(2/n²) is tan⁻¹(n + 1) − tan⁻¹(n − 1): u = αk + β with (u(k + d) − u(k))/(1 + u(k)u(k + d)) */
function arctans(a: Node, v: string): Node | null {
  if (a.k !== 'fn' || a.name !== 'atan' || symbols(a).some(s => s !== v)) return null;
  const T = (k: number) => 1 / evaluate(a.arg, { [v]: k });
  // 1/T = (1 + u(k)u(k + d))/(αd) is a quadratic in k
  const [y0, y1, y2] = [T(3), T(4), T(5)], c2 = (y0 - 2 * y1 + y2) / 2, c1 = y1 - y0 - 7 * c2, c0 = y0 - 3 * c1 - 9 * c2;
  if (![6, 9, 14].every(k => Math.abs(T(k) - (c2 * k * k + c1 * k + c0)) < 1e-8 * (1 + Math.abs(T(k))))) return null;
  if (Math.abs(c2) < 1e-9) return null;
  for (const d of [1, 2, 3, 4]) {
    const al = c2 * d, be = (c1 * d - al * d) / 2;
    if (Math.abs((1 + be * (be + al * d)) / (al * d) - c0) > 1e-7 * (1 + Math.abs(c0))) continue;
    const nice = (x: number): Rat | null => { for (let q = 1; q <= 12; q++) if (Math.abs(x * q - Math.round(x * q)) < 1e-7) return rat(Math.round(x * q), q); return null; };
    const A = nice(al), Bn = nice(be);
    if (!A || !Bn) continue;
    const u = (s: number) => fn('atan', tidy(parseExpr(polyText(v, [radd(Bn, rmul(A, rat(s))), A]))));
    return add([u(d), neg(u(0))]);
  }
  return null;
}

/** ln of a product, quotient or power taken apart: ln((n − 1)(n + 1)/n²) = ln(n − 1) + ln(n + 1) − 2 ln n */
function logApart(a: Node, v: string): Node | null {
  if (a.k !== 'fn' || a.name !== 'ln') return null;
  const F = factoredFraction(a.arg) ?? a.arg;
  const terms: Node[] = [];
  const put = (n: Node, c: number) => {
    if (n.k === 'mul') n.factors.forEach(f => put(f, c));
    else if (n.k === 'frac') { put(n.num, c); put(n.den, -c); }
    else if (n.k === 'pow' && n.exp.k === 'num' && Number.isInteger(n.exp.v)) put(n.base, c * n.exp.v);
    else if (n.k === 'num' && n.v === 1) return;
    else { const L = fn('ln', fresh(n)), k = Math.abs(c); const t = k === 1 ? L : mul([num(k), L]); terms.push(c < 0 ? neg(t) : t); }
  };
  put(F, 1);
  return terms.length > 1 && terms.some(t => dependsOn(t, v)) ? add(terms) : null;
}

/** 1 − 1/k² as (k − 1)(k + 1)/k²: one fraction, top and bottom factored */
export function factoredFraction(n: Node): Node | null {
  const one = n.k === 'add' ? combineFractions(fresh(n), newHints()) ?? n : n;
  const f = (x: Node) => (x.k === 'add' ? factorFully(x, newHints()) ?? x : x.k === 'mul' ? tidy(mul(x.factors.map(y => (y.k === 'add' ? factorFully(y, newHints()) ?? y : y)))) : x);
  const out = one.k === 'frac' ? frac(f(one.num), f(one.den)) : f(one);
  return key(out) === key(n) ? null : out;
}

/** every √(n + √(n² − 1)) in it opened into two plain roots */
function openRoots(a: Node): Node | null {
  let hit = false;
  const go = (n: Node): Node => {
    const d = denest(n, newHints());
    if (d) { hit = true; return d; }
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(go)) : n;
  };
  const out = go(a);
  return hit ? out : null;
}

export interface SummandForm { name: string; node: Node }
/** the summand rewritten so that the Σ (or ∏) may telescope, plainest first */
export function summandForms(S: Sum): SummandForm[] {
  const v = S.v, a = S.arg, out: SummandForm[] = [];
  const put = (name: string, n: Node | null | undefined) => { if (n && key(n) !== key(a) && !out.some(o => key(o.node) === key(n)) && same(a, n, v)) out.push({ name, node: n }); };
  const other = disguised(S);
  if (S.prod) { put('one fraction, factored', factoredFraction(a)); if (other) put(other.name, other.node); return out; }
  const opened = openRoots(a);
  let roots = false;
  walk(a, n => { if (n.k === 'sqrt') roots = true; });
  if (roots) {
    const base = opened ? tidy(opened) : a;
    const flat = base.k === 'frac' && base.den.k === 'frac' ? frac(mul([base.num, base.den.den]), base.den.num) : base;
    const r = rationalize(flat);
    put('rationalized', r && tidy(r));
    if (opened) put('denested', tidy(opened));
  }
  put('partial fractions', a.k === 'frac' ? partialFractions(a) : null);
  if (a.k === 'frac' && a.den.k === 'add') { const f = factoredFraction(a); if (f) put('partial fractions', partialFractions(f)); }
  put('logs apart', logApart(a, v));
  put('a difference of tan⁻¹', arctans(a, v));
  if (other) put(other.name, other.node);
  const g = antidifference(a, v) ?? letterPower(a, v);
  if (g) {
    const at1 = tidy(substitute(fresh(g), v, add([sym(v), num(1)])));
    // shrinking terms read g(k) − g(k + 1), growing ones g(k + 1) − g(k)
    const flip = g.k === 'neg';
    put('as a difference', flip ? add([(g as Extract<Node, { k: 'neg' }>).arg, at1]) : add([at1, neg(g)]));
  }
  return out;
}

/** two summands worth the same at whole numbers */
function same(a: Node, b: Node, v: string): boolean {
  const others = [...new Set([...symbols(a), ...symbols(b)])].filter(s => s !== v);
  let n = 0;
  for (const k of [2, 3, 4, 5, 7, 9]) for (const w of [0.37, 1.61]) {
    const env = { ...Object.fromEntries(others.map((s, i) => [s, w + 0.23 * i])), [v]: k };
    const x = evaluate(a, env), y = evaluate(b, env);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (Math.abs(x - y) > 1e-8 * (1 + Math.abs(x))) return false;
    n++;
  }
  return n >= 3;
}
