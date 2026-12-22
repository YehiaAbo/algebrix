// Hidden substitutions. Pure. Two halves:
//   inTermsOf(n, g, t): n written with the letter t wherever the piece g hides in it. 4^x is t² for
//     t = 2^x, x² + 1/x² is t² − 2 for t = x + 1/x, cos 2x is 1 − 2t² for t = sin x. b uses it, so
//     naming a piece names it everywhere it is hiding.
//   seeThrough(e, v): the piece worth naming, when e asks for a letter that shows up many times. The
//     steps it returns are the ones a person writes: let t = g, solve in t, put g back.
import { Node, Eq, num, sym, add, mul, frac, pow, eq, fn, evaluate, symbols, walk, key, relOf, children, withChildren } from './ast';
import { Rat, rat, rdiv, rmul, negate, fresh } from './terms';
import { simplify, newHints } from './simplify';
import { expandAll, polyOf } from './rewrite';
import { toText } from './print';
import { Checked, MoveOk, checked, isErr } from './moves';
import { has } from './small';

const one = () => 1;

/* ---------- numbers ---------- */
const PTS = [0.37, 0.71, 1.13, 1.58, 2.21, 2.87, 3.4, 4.3, 5.7, 7.9, 9.6, 12.4, 31.7, -0.43, -1.27, -2.6, -3.9, -6.2, -14.3];

/** x as a fraction with a small bottom, or null */
export function ratio(x: number, scale: number): { p: number; q: number } | null {
  const tol = 1e-7 * (1 + scale);
  for (const q of [1, 2, 3, 4, 5, 6, 8, 9, 10, 12, 16, 25, 27, 32]) {
    const p = Math.round(x * q);
    if (Math.abs(x * q - p) < tol * q && Math.abs(p) < 1e7) return { p, q };
  }
  return null;
}

/** the numbers a_k with f = Σ a_k g^k for the powers given, from sample values; null when there are none */
export function fit(f: number[], g: number[], powers: number[], close = 1e-7): number[] | null {
  const n = powers.length;
  if (f.length < n + 2) return null;
  // spread the points used over the values g takes, so the system is well conditioned
  const order = g.map((_, i) => i).sort((a, b) => g[a] - g[b]);
  const pick = powers.map((_, i) => order[Math.round((i * (order.length - 1)) / Math.max(1, n - 1))]);
  const M = pick.map(i => [...powers.map(p => g[i] ** p), f[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  const a = M.map((row, i) => row[n] / row[i]);
  if (!a.every(Number.isFinite)) return null;
  const ok = f.every((y, i) => { const terms = powers.map((p, k) => a[k] * g[i] ** p); const s = terms.reduce((x, z) => x + z, 0); return Math.abs(s - y) <= close * (1 + Math.abs(y) + terms.reduce((x, z) => x + Math.abs(z), 0)); });
  return ok ? a : null;
}

const SHAPES = [[0, 1], [0, 2], [0, 1, 2], [0, -1], [0, -2], [-1, 0, 1], [-2, 0, 2], [0, 1, 2, 3], [0, 1, 2, 3, 4], [-2, -1, 0, 1, 2]];
const WIDEST = [[0, 1, 2, 3, 4], [-2, -1, 0, 1, 2]];

/** a piece's values at PTS, worked out once: every piece is tried against every other */
const VALUES = new WeakMap<Node, { v: string; at: number[] }>();
function valuesOf(n: Node, v: string): number[] {
  const had = VALUES.get(n);
  if (had?.v === v) return had.at;
  const at = PTS.map(x => evaluate(n, { [v]: x }));
  VALUES.set(n, { v, at });
  return at;
}

/** n as a polynomial in t (with 1/t allowed) when it is one in g with fractions for coefficients. The
 *  same piece turns up all over an equation, so what each one came to is kept while g is the same */
let LAST: { g: string; found: Map<string, Node | null> } = { g: '', found: new Map() };
function whole(n: Node, g: Node, t: string, v: string): Node | null {
  const by = `${key(g)} ${t} ${v}`, k = key(n);
  if (LAST.g !== by) LAST = { g: by, found: new Map() };
  let w = LAST.found.get(k);
  if (w === undefined) LAST.found.set(k, (w = fitted(n, g, t, v)));
  return w && fresh(w);
}
function fitted(n: Node, g: Node, t: string, v: string): Node | null {
  if (symbols(n).some(s => s !== v && s !== 'e' && s !== 'π') || symbols(g).some(s => s !== v && s !== 'e' && s !== 'π')) return null;
  const f: number[] = [], h: number[] = [], A = valuesOf(n, v);
  valuesOf(g, v).forEach((b, i) => {
    if (Number.isFinite(A[i]) && Number.isFinite(b) && Math.abs(b) > 1e-9 && Math.abs(b) < 1e6 && Math.abs(A[i]) < 1e9) { f.push(A[i]); h.push(b); }
  });
  // enough different values of g to tell its powers apart
  if (new Set(h.map(y => y.toPrecision(8))).size < 5) return null;
  // every shape is part of one of two: when neither fits, even loosely, none of them does
  const sizes = h.map(Math.abs);
  if (Math.max(...sizes) < 1e3 * Math.min(...sizes) && !WIDEST.some(shape => fit(f, h, shape, 1e-4))) return null;
  for (const shape of SHAPES) {
    const a = fit(f, h, shape);
    if (!a) continue;
    const scale = Math.max(...a.map(Math.abs));
    const rs = a.map(x => ratio(x, scale));
    if (rs.some(r => !r)) continue;
    const T = () => sym(t);
    const terms: Node[] = [];
    [...shape].map((p, i) => ({ p, r: rs[i]! })).filter(x => x.r.p !== 0).sort((x, y) => y.p - x.p).forEach(({ p, r }) => {
      const up = p > 0 ? (p === 1 ? T() : pow(T(), num(p))) : null, down = p < 0 ? (p === -1 ? T() : pow(T(), num(-p))) : null;
      const c = Math.abs(r.p);
      const top = up ? (c === 1 ? up : mul([num(c), up])) : num(c);
      const bottom = down ? (r.q === 1 ? down : mul([num(r.q), down])) : r.q === 1 ? null : num(r.q);
      const m = bottom ? frac(top, bottom) : top;
      terms.push(r.p < 0 ? negate(m) : m);
    });
    return terms.length === 0 ? num(0) : terms.length === 1 ? terms[0] : add(terms);
  }
  return null;
}

/** ln A as k·t + ln c when g = ln(c′·v^m) is named: logs of the same letter differ by numbers */
function logs(n: Node, g: Node, t: string, v: string): Node | null {
  if (n.k !== 'fn' || g.k !== 'fn' || n.name !== g.name || (n.name !== 'ln' && n.name !== 'log')) return null;
  const f: number[] = [], h: number[] = [];
  const A = valuesOf(n, v);
  valuesOf(g, v).forEach((b, i) => { if (Number.isFinite(A[i]) && Number.isFinite(b)) { f.push(A[i]); h.push(b); } });
  const a = fit(f, h, [0, 1]);
  const k = a && ratio(a[1], 1);
  if (!a || !k || !k.p) return null;
  const c = ratio((n.name === 'ln' ? Math.E : 10) ** a[0], 1);
  if (!c || c.p <= 0) return null;
  const kt = k.p === k.q ? sym(t) : mul([k.q === 1 ? num(k.p) : frac(num(k.p), num(k.q)), sym(t)]);
  return c.p === c.q ? kt : add([kt, fn(n.name, c.q === 1 ? num(c.p) : frac(num(c.p), num(c.q)))]);
}

/** n written with t for g, or null when some of v is left over */
export function inTermsOf(n: Node, g: Node, t: string, v: string): Node | null {
  if (!has(n, v)) return n;
  if (key(n) === key(g)) return sym(t);
  if (n.k === 'eq') {
    const l = inTermsOf(n.lhs, g, t, v), r = l && inTermsOf(n.rhs, g, t, v);
    return l && r ? { ...n, lhs: l, rhs: r } : null;
  }
  // a letter that counts or is integrated over is its own, not a copy of the one being named
  if (n.k === 'int' || n.k === 'sum' || n.k === 'lim' || n.k === 'deriv' || n.k === 'at' || n.k === 'grad') return null;
  if (n.k === 'sym') return null;
  const w = whole(n, g, t, v) ?? logs(n, g, t, v);
  if (w) return w;
  if (n.k === 'add') {
    // part of the sum may be made of g on its own (x²+ 1/x² beside √(x + 1/x)): take those terms together
    const parts = n.terms.map(x => inTermsOf(x, g, t, v));
    const left = n.terms.filter((_, i) => !parts[i]);
    if (!left.length) return { ...n, terms: parts as Node[] };
    if (left.length < 2 || left.length === n.terms.length) return null;
    const rest = whole(add(left), g, t, v);
    return rest ? { ...n, terms: [...(parts.filter(Boolean) as Node[]), ...(rest.k === 'add' ? rest.terms : [rest])] } : null;
  }
  if (n.k === 'mul') {
    // 2√2 sin x cos x: the numbers stand aside, and sin x cos x is (t² − 1)/2 for t = sin x + cos x
    const still = n.factors.filter(f => !has(f, v)), moving = n.factors.filter(f => has(f, v)), w2 = still.length && moving.length > 1 ? whole(mul(moving), g, t, v) : null;
    if (w2) return mul([...still, w2]);
  }
  const ks: Node[] = [];
  for (const c of children(n)) { const k = inTermsOf(c, g, t, v); if (!k) return null; ks.push(k); }
  return withChildren(n, ks);
}

/* ---------- which piece to name ---------- */
const occurrences = (n: Node, v: string) => { let c = 0; walk(n, m => { if (m.k === 'sym' && m.name === v) c++; }); return c; };
const linearIn = (n: Node, v: string) => { const P = polyOf(n); return !!P && P.v === v && P.c.length <= 2; };

/** the middle of a polynomial that is the same on both sides of it (of degree 4 or more, and not at 0) */
function centreOf(P: { v: string; c: Rat[] } | null, v: string): Node | null {
  if (!P || P.v !== v || P.c.length < 5 || P.c.length % 2 === 0) return null;
  const n = P.c.length - 1, at = (x: number) => P.c.reduceRight((s, r) => s * x + r.p / r.q, 0), s = rdiv(rmul(rat(-1, n), P.c[n - 1]), P.c[n]), m = s.p / s.q;
  return s.p && [0.7, 1.3, 2.9].every(d => Math.abs(at(m + d) - at(m - d)) < 1e-9 * (1 + Math.abs(at(m + d)))) ? (s.q === 1 ? num(s.p) : frac(num(s.p), num(s.q))) : null;
}

/** pieces that might be hiding all over the equation: the ones written in it, polynomials without
 *  their constant, pairs of terms (x + 1/x, √x + √(x + 7)), and one power of a common base */
function pieces(e: Eq, v: string): Node[] {
  const out: Node[] = [];
  const put = (n: Node) => { if (has(n, v) && !(n.k === 'sym') && !linearIn(n, v) && !out.some(o => key(o) === key(n))) out.push(n); };
  walk(e, n => {
    if (n.k === 'eq' || !has(n, v)) return;
    if (n.k === 'pow' && !has(n.base, v)) {
      // 2^(3 − x), 4^x, 8^x: the plain power of the smallest base they share
      const b = n.base.k === 'num' ? n.base.v : NaN;
      for (const p of [2, 3, 5, 7, 10]) if (b >= p && Number.isInteger(Math.round((Math.log(b) / Math.log(p)) * 1e9) / 1e9)) { put(pow(num(p), sym(v))); break; }
      if (n.base.k === 'sym') put(pow(sym(n.base.name), sym(v)));
      put(n);
      return;
    }
    if (n.k === 'frac' && n.den.k === 'pow' && !has(n.den.base, v)) put(n);
    if (n.k === 'fn' && (n.name === 'ln' || n.name === 'log')) put(fn(n.name, sym(v)));
    if (n.k === 'add') {
      const ts = n.terms.filter(x => has(x, v));
      if (ts.length > 1 && ts.length < n.terms.length) put(add(ts.map(fresh)));
      const P = polyOf(n);
      // x² − 10x − 29: named without its number, and with it (a quadratic's square)
      if (P && P.v === v && P.c.length > 3) return;
      if (ts.length > 2) for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) put(add([fresh(ts[i]), fresh(ts[j])]));
    }
    if (n.k !== 'mul' && n.k !== 'neg') put(n);
  });
  // both sides together: x² + 1/x² = x + 1/x + 2 has its x + 1/x on the right only
  const all = [e.lhs, negate(e.rhs)].flatMap(s => (s.k === 'add' ? s.terms : [s])).filter(x => has(x, v));
  if (all.length > 1 && all.length <= 6) for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) put(add([fresh(all[i]), fresh(all[j])]));
  // the same on both sides of x = 11: everything is in powers of (x − 11)²
  const c = centreOf(polyOf(expandAll(add([fresh(e.lhs), negate(fresh(e.rhs))]), newHints())), v);
  if (c) put(pow(add([sym(v), negate(c)]), num(2)));
  // x² and x²/(x + 1)² are squares: their roots' product, sum and difference (a² + b² = (a − b)² + 2ab)
  const roots: Node[] = [];
  const addRoot = (n: Node) => { const r = rootOf(n); if (r && has(r, v) && !roots.some(o => key(o) === key(r))) roots.push(r); };
  walk(e, n => { if (n.k === 'pow' || n.k === 'frac') addRoot(n); });
  for (let i = 0; i < roots.length && i < 5; i++) for (let j = i + 1; j < roots.length && j < 5; j++) {
    const [a, b] = [roots[i], roots[j]], h = newHints();
    put(add([fresh(a), fresh(b)])); put(add([fresh(a), negate(fresh(b))])); put(simplify(mul([fresh(a), fresh(b)]), h));
  }
  // 8^x and 18^x share only a ratio of their primes: everything is a function of (3/2)^x
  const primes = new Set<number>();
  walk(e, n => { if (n.k === 'pow' && !has(n.base, v) && has(n.exp, v)) { let b = NaN; try { b = evaluate(n.base, {}); } catch { /* a letter */ } const [p, q] = asFraction(b); for (const k of [2, 3, 5, 7]) if (p % k === 0 || q % k === 0) primes.add(k); } });
  const ps = [...primes].sort((a, b) => b - a);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) put(pow(frac(num(ps[i]), num(ps[j])), sym(v)));
  return out.slice(0, 80);
}

const asFraction = (x: number): [number, number] => { for (let q = 1; q <= 1000; q++) if (Math.abs(x * q - Math.round(x * q)) < 1e-9) return [Math.round(x * q), q]; return [1, 1]; };
/** x² → x, x²/(x + 1)² → x/(x + 1), 1/x² → 1/x: the square root of something written as a square */
function rootOf(n: Node): Node | null {
  if (n.k === 'num') { const r = Math.sqrt(n.v); return Number.isInteger(r) ? num(r) : null; }
  if (n.k === 'sqrt') return null;
  if (n.k === 'pow') return n.exp.k === 'num' && n.exp.v % 2 === 0 ? (n.exp.v === 2 ? fresh(n.base) : pow(fresh(n.base), num(n.exp.v / 2))) : null;
  if (n.k === 'frac') {
    const a = rootOf(n.num), b = rootOf(n.den) ?? (n.den.k === 'add' ? { ...pow(fresh(n.den), frac(num(1), num(2))), k: 'sqrt', arg: fresh(n.den) } as unknown as Node : null);
    return a && b ? frac(a, b) : null;
  }
  return null;
}

export interface Seen { g: Node; t: string; eq: Eq; step: Checked }

/** a letter not used in e: t first, as a book would */
export function freeLetter(e: Eq, taken: string[] = []): string {
  const used = new Set([...symbols(e), ...taken]);
  return ['t', 'u', 'w', 's', 'k', 'm'].find(c => !used.has(c)) ?? 'T';
}

/** every total rewriting of e in one new letter, the plainest result first */
export function seeThrough(e: Eq, v: string, taken: string[] = []): Seen[] {
  if (relOf(e) !== '=' || occurrences(e, v) < 2 || symbols(e).some(s => s !== v && s !== 'e' && s !== 'π')) return [];
  const t = freeLetter(e, taken);
  const out: { s: Seen; size: number }[] = [];
  const gap = add([fresh(e.lhs), negate(fresh(e.rhs))]);
  for (const g of pieces(e, v)) {
    // √x + √(x + 7) + 2√(x² + 7x) = 35 − 2x: plainer with both sides together
    const both = whole(gap, g, t, v), n = (inTermsOf(e, g, t, v) as Eq | null) ?? (both && eq(both, num(0)));
    if (!n || !has(n, t)) continue;
    let next = eq(simplify(n.lhs, newHints()), simplify(n.rhs, newHints()));
    if (both && weight(eq(both, num(0)), t) < weight(next, t) - 6) next = eq(both, num(0));
    if (!has(next, t) || key(next) === key(e)) continue;
    // a name for everything at once (t = the whole side) says nothing new
    if (occurrences(next, t) < 2 && occurrences(g, v) >= occurrences(e, v)) continue;
    if (out.some(o => key(o.s.eq) === key(next))) continue;
    const named = nameStep(e, next, g, t);
    if (!named) continue;
    out.push({ s: { g, t, eq: next, step: named }, size: weight(next, t) + 0.25 * toText(g).length });
  }
  return out.sort((a, b) => a.size - b.size).map(o => o.s);
}

/** how hard an equation in one letter looks: its length, and more for letters under roots and bars */
function weight(e: Eq, t: string): number {
  let w = toText(e).length;
  walk(e, n => { if ((n.k === 'sqrt' || n.k === 'fn' || (n.k === 'pow' && n.exp.k !== 'num')) && has(n, t)) w += 25; });
  return w;
}

const brief = (n: Node) => toText(n);
function nameStep(e: Eq, next: Eq, g: Node, t: string): Checked | null {
  const r: MoveOk = { eq: next, label: `let ${t} = ${brief(g)}`, hints: newHints(), factor: one, select: null, rule: 'name it', ties: { [t]: fresh(g) } };
  return checkQuiet(e, r);
}
const checkQuiet = (e: Eq, r: MoveOk): Checked | null => {
  const log = console.error;
  console.error = () => {};
  try { const c = checked(e, r); return isErr(c) ? null : c; } finally { console.error = log; }
};

/** put g back for t in an equation solved (or factored) in t */
export function backIn(cur: Eq, t: string, g: Node): Checked | null {
  const put = (n: Node): Node => (n.k === 'sym' && n.name === t ? fresh(g) : children(n).length ? withChildren(n, children(n).map(put)) : n);
  // what goes back in may tidy at once: |x² + 5| is x² + 5
  const back = put(cur) as Eq, plain = eq(simplify(back.lhs, newHints()), simplify(back.rhs, newHints()));
  return checkQuiet(cur, { eq: plain, label: `put ${brief(g)} back for ${t}`, hints: newHints(), factor: one, select: null, rule: 'sub in', ties: { [t]: fresh(g) } });
}
