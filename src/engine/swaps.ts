// A sum and an integral trade places. Pure.
//   1/xᵐ is itself an integral of e^(−sx), so ∫₀^∞ f(x)/xᵐ dx is an integral in s of the Laplace
//   transform of f: ∫₀^∞ sin(x)/x dx = ∫₀^∞ 1/(1 + s²) ds
//   ln(1 ± x), 1/(1 ± x) and 1/(eˣ ∓ 1) are power series, taken term by term: ∫₀¹ ln(1 + x)/x dx
//   1/(3n + 1) is ∫₀¹ x³ⁿ dx, so Σ (−1)ⁿ/(3n + 1) is a geometric series inside: ∫₀¹ 1/(1 + x³) dx
//   a limit of Σ f(k, n) with k/n running over an interval is the integral over it (a Riemann sum)
import { Node, Eq, Int, Lim, Sum, Env, num, add, mul, neg, frac, pow, sym, sum, int, replace, walk, evaluate, symbols, children, withChildren } from './ast';
import { Checked, CheckedResult, checked, isErr } from './moves';
import { apart, dependsOn, rateOf, substitute } from './calculus';
import { newHints } from './simplify';
import { expandAll } from './rewrite';
import { reduced } from './multipoly';
import { oneWave } from './waves';
import { fresh, gcd, radd, rat, termInfo } from './terms';
import { partialFractions } from './polytools';
import { toText } from './print';
import { OverLine, overLine } from './zeta';
import { tidy } from './small';

const one = () => 1;
const product = (ns: Node[]) => (ns.length === 0 ? num(1) : ns.length === 1 ? ns[0] : mul(ns));
const e_ = (x: Node) => pow(sym('e'), x);
const free = (T: Node, wanted: string[]) => wanted.find(w => !symbols(T).includes(w)) ?? wanted[0];
const lettersIn = (T: Int) => symbols(T).filter(w => w !== T.v && !'πe∞'.includes(w));
/** a value for each other letter, all positive */
const some = (names: string[], x: number): Env => Object.fromEntries(names.map((w, i) => [w, x + 0.4 * i]));

/** r in e^(rx), with r free of x */
const rate = (n: Node, v: string): Node | null => {
  if (n.k !== 'pow' || n.base.k !== 'sym' || n.base.name !== 'e') return null;
  const r = tidy(frac(fresh(n.exp), sym(v)));
  return dependsOn(r, v) ? null : r;
};

/* ---------- 1/x as an integral ---------- */

/** the Laplace transform of c·xᵏ, c·xᵏe^(−ax), c·sin(bx) or c·cos(bx), times e^(−ax) or not */
function transform(t: { c: Node[]; rest: { n: Node; up: boolean }[] }, k: number, v: string, s: string): Node | null {
  let wave: { name: string; b: Node } | null = null;
  const as: Node[] = [];
  for (const { n, up } of t.rest) {
    const r = rate(n, v);
    if (r) { as.push(up ? neg(r) : r); continue; }
    const b: Node | null = n.k === 'fn' && (n.name === 'sin' || n.name === 'cos') && up && !wave ? tidy(frac(fresh(n.arg), sym(v))) : null;
    if (!b || dependsOn(b, v)) return null;
    wave = { name: (n as Node & { k: 'fn' }).name, b };
  }
  const S = () => (as.length ? tidy(add([sym(s), ...as.map(fresh)])) : sym(s));
  if (wave && k) return null;
  const fact = (n: number): number => (n < 2 ? 1 : n * fact(n - 1));
  const F = wave ? frac(wave.name === 'sin' ? fresh(wave.b) : S(), add([pow(S(), num(2)), pow(fresh(wave.b), num(2))])) : frac(num(fact(k)), k ? pow(S(), num(k + 1)) : S());
  return tidy(mul([...t.c.map(fresh), F]));
}

/** ∫₀^∞ f(x)/xᵐ dx = ∫₀^∞ sᵐ⁻¹/(m − 1)!·F(s) ds, with F the Laplace transform of f */
export function transformed(e: Eq, T: Int): CheckedResult {
  const no = { error: 'Needs waves, powers and exponentials over a power of the letter, from 0 to ∞.' }, v = T.v;
  if (!T.lo || !T.hi || evaluate(T.lo, {}) !== 0 || evaluate(T.hi, {}) !== Infinity) return no;
  const flat = tidy(expandAll(tidy(oneWave(tidy(expandAll(fresh(T.arg), newHints())))), newHints()));
  const spread = flat.k === 'frac' && flat.num.k === 'add' ? flat.num.terms.map(t => frac(fresh(t), fresh((flat as Node & { k: 'frac' }).den))) : flat.k === 'add' ? flat.terms : [flat];
  const ts = spread.map(t => apart(t, v)), m = -Math.min(...ts.map(t => t.p));
  if (m < 1 || m > 6) return no;
  const s = free(e, ['s', 't', 'u', 'w']), Fs = ts.map(t => transform(t, t.p + m, v, s));
  if (!Fs.every(F => F)) return no;
  const letters = lettersIn(T), env = some(letters, 0.8);
  // it must settle at 0: sin(x)/x does, cos(x)/x doesn't
  const near = (x: number) => Math.abs(evaluate(T.arg, { ...env, [v]: x }));
  if (!(near(1e-3) <= 2 * near(1e-2) + 1e-9)) return { error: `It has no finite area near ${v} = 0.` };
  const F = Fs.length === 1 ? Fs[0]! : add(Fs as Node[]), fact = (n: number): number => (n < 2 ? 1 : n * fact(n - 1));
  const G = m === 1 ? tidy(F) : (n => reduced(n) ?? tidy(n))(tidy(frac(mul([pow(sym(s), num(m - 1)), F]), num(fact(m - 1)))));
  const next = int(s, G, num(0), sym('∞'));
  const over = mul([fresh(T.arg), pow(sym(v), num(m)), e_(neg(mul([sym(s), sym(v)])))]);
  const pairs = (): [number, number][] => [[evaluate(next, env), evaluate(next, env)], ...[0.7, 1.6].map((x): [number, number] => [evaluate(int(v, over, num(0), sym('∞')), { ...env, [s]: x }), evaluate(F, { ...env, [s]: x })])];
  const label = `1/${v}${m > 1 ? `^${m}` : ''} = ∫ ${m > 1 ? `${s}${m > 2 ? `^${m - 1}` : ''}` : ''}e^(−${s}${v})${m > 2 ? `/${m - 1}!` : ''} d${s} from 0 to ∞, and the order swapped`;
  return checked(e, { eq: replace(e, T.id, next), label, hints: newHints(), factor: one, select: null, rule: 'swap the order', check: pairs, conditions: letters.map(w => `${w} > 0`) });
}

/* ---------- a series, term by term ---------- */

interface Series { from: number; term: (n: string) => Node; name: string }
/** ln(1 ± w), 1/(1 ± w) with w = xᵏ, or 1/(e^(ax) ∓ 1), as a sum in n */
function seriesOf(n: Node, up: boolean, v: string, unit: boolean): Series | null {
  const inside = n.k === 'fn' && n.name === 'ln' && up ? n.arg : !up ? n : null;
  if (inside?.k !== 'add' || inside.terms.length !== 2) return null;
  const c = inside.terms.find(t => !dependsOn(t, v)), t = inside.terms.find(t => dependsOn(t, v));
  if (!c || !t) return null;
  const minus = t.k === 'neg', w = minus ? t.arg : t, unitC = c.k === 'num' ? c.v : c.k === 'neg' && c.arg.k === 'num' ? -c.arg.v : 0;
  const sign = (i: string, by: number) => pow(num(-1), by ? add([sym(i), num(by)]) : sym(i));
  const signed = (alternates: boolean, i: string, by: number, x: Node) => (alternates ? mul([sign(i, by), x]) : x);
  if (unit) {
    const p = apart(w, v);
    if (unitC !== 1 || p.rest.length || p.c.length || p.p < 1) return null;
    const wn = (i: string) => pow(sym(v), p.p === 1 ? sym(i) : mul([num(p.p), sym(i)])), W = p.p === 1 ? v : `${v}^${p.p}`;
    if (n.k === 'fn') return { from: 1, term: i => (minus ? neg(frac(wn(i), sym(i))) : frac(signed(true, i, 1, wn(i)), sym(i))), name: `ln(1 ${minus ? '−' : '+'} ${W})` };
    return { from: 0, term: i => signed(!minus, i, 0, wn(i)), name: `1/(1 ${minus ? '−' : '+'} ${W})` };
  }
  const r = n.k !== 'fn' && !minus ? rate(w, v) : null;
  if (!r || Math.abs(unitC) !== 1 || !(evaluate(r, some(symbols(r), 0.8)) > 0)) return null;
  return { from: 1, term: i => signed(unitC > 0, i, 1, e_(neg(mul([sym(i), fresh(r), sym(v)])))), name: `1/(e^(ax) ${unitC > 0 ? '+' : '−'} 1)` };
}

/** ∫₀¹ ln(1 + x)/x dx: ln(1 + x) = Σ (−1)ⁿ⁺¹xⁿ/n, and each term integrated by itself */
export function bySeries(e: Eq, T: Int): CheckedResult {
  const no = { error: 'Needs ln(1 ± x) or 1/(1 ± x) from 0 to 1, or 1/(e^x ± 1) from 0 to ∞, beside powers and logs of x.' }, v = T.v;
  const hi = T.hi && T.lo && evaluate(T.lo, {}) === 0 ? evaluate(T.hi, {}) : NaN;
  if (hi !== 1 && hi !== Infinity) return no;
  const f = apart(T.arg, v), found = f.rest.map(({ n, up }) => seriesOf(n, up, v, hi === 1)), at = found.findIndex(s => s);
  if (at < 0) return no;
  const S = found[at]!, rest = f.rest.filter((_, i) => i !== at);
  const isLog = (n: Node): boolean => (n.k === 'fn' && n.name === 'ln' && n.arg.k === 'sym') || (n.k === 'pow' && n.exp.k === 'num' && isLog(n.base));
  if (rest.some(r => !r.up || hi !== 1 || !isLog(r.n))) return no;
  // xᵐ ln(1 + x) and xᵐ/(1 + x) have an ordinary antiderivative
  if (hi === 1 && !rest.length && (f.rest[at].up ? f.p !== -1 : true)) return { error: 'It has an ordinary antiderivative: a series is the long way.' };
  const i = free(e, ['n', 'k', 'm', 'j']), others = [...f.c.map(fresh), ...(f.p ? [pow(sym(v), num(f.p))] : []), ...rest.map(r => fresh(r.n))];
  const each = tidy(mul([...others, S.term(i)])), kept = apart(each, v);
  // what holds only n waits outside the integral
  const inner = tidy(frac(fresh(each), product(kept.c.map(fresh)))), next = sum(i, num(S.from), sym('∞'), tidy(mul([...kept.c, int(v, inner, fresh(T.lo!), fresh(T.hi!))])));
  const env = some(lettersIn(T), 0.8);
  const adds = (x: number) => { let s = 0; for (let k = S.from; k < 400; k++) s += evaluate(each, { ...env, [i]: k, [v]: x }); return s; };
  return checked(e, { eq: replace(e, T.id, next), label: `${S.name} as a series, each term integrated`, hints: newHints(), factor: one, select: null, rule: 'series', check: () => [0.21, 0.5, 0.83].map(x => [adds(x), evaluate(T.arg, { ...env, [v]: x })]) });
}

/* ---------- a limit of sums ---------- */

/** the Σ in a limit n → ∞ whose index runs up to a multiple of n */
function risingSum(L: Lim): Sum | null {
  let S: Sum | null = null;
  if (evaluate(L.to, {}) === Infinity) walk(L.arg, n => { if (!S && n.k === 'sum' && !n.prod && dependsOn(n.hi, L.v)) S = n; });
  return S;
}

/** g with n still written but not mattering (n/√(n² + n²x²)): g at n = 1, when it is the same at every n */
function heldAt1(g: Node, n: string, x: string): Node | null {
  const at = (N: number, y: number) => evaluate(g, { [n]: N, [x]: y });
  const same = [0.21, 0.47, 0.83].every(y => { const a = at(1, y); return Number.isFinite(a) && [2, 7, 40].every(N => Math.abs(at(N, y) - a) < 1e-9 * (1 + Math.abs(a))); });
  return same ? tidy(substitute(fresh(g), n, num(1))) : null;
}

/** ∫ g dx for the Σ in L, when L is a Riemann sum: k = nx, and what is left has no n in it */
export function strips(L: Lim): { int: Int; k: string; at: (N: number, t: number) => [number, number] } | null {
  const S = risingSum(L), n = L.v;
  if (!S || symbols(L.arg).some(w => w !== n && w !== S.v && !'πe'.includes(w))) return null;
  // alone, or times something: c(n)·Σ f(k, n) is Σ c(n)f(k, n)
  if (!apart(L.arg, n).rest.some(r => r.n === S && r.up)) return null;
  const x = ['x', 't', 'u'].find(w => w !== n && w !== S.v)!, term = (m: Node): Node => (m === S ? fresh(S.arg) : children(m).length ? withChildren(m, children(m).map(term)) : m), f = term(L.arg);
  // inside a function too: ln(1 + (nx)²/n²) has no n in it
  const inside = (m: Node): Node => { const ks = children(m).map(inside); return !ks.length ? m : withChildren(m, m.k === 'fn' || m.k === 'sqrt' ? ks.map(k => reduced(k) ?? k) : ks); };
  const strip = tidy(expandAll(tidy(inside(tidy(substitute(mul([sym(n), f]), S.v, mul([sym(n), sym(x)]))))), newHints())), plain = reduced(strip) ?? strip, g = dependsOn(plain, n) ? heldAt1(plain, n, x) : plain;
  if (!g) return null;
  const end = (b: Node) => { const q = [1e5, 1e7].map(N => evaluate(b, { [n]: N }) / N), r = Math.round(q[1] * 1e3) / 1e3; return q.every(y => Math.abs(y - r) < 1e-4) ? r : null; };
  const lo = end(S.lo), hi = end(S.hi);
  if (lo === null || hi === null || lo === hi) return null;
  return { int: int(x, g, num(lo), num(hi)) as Int, k: S.v, at: (N, t) => { const y = lo + t * (hi - lo); return [N * evaluate(f, { [n]: N, [S.v]: N * y }), evaluate(g, { [x]: y })]; } };
}

/** lim Σ n/(n² + k²): with k = nx each term is a strip dx = 1/n wide, so it is ∫₀¹ 1/(1 + x²) dx */
export function riemann(e: Eq, L: Lim): Checked | null {
  const R = strips(L);
  if (!R) return null;
  const total = evaluate(R.int, {});
  const r = checked(e, { eq: replace(e, L.id, R.int), label: `a Riemann sum: ${R.k} = ${L.v}${R.int.v}, in strips 1/${L.v} wide`, hints: newHints(), factor: one, select: null, rule: 'Riemann sum', check: () => [[total, total], R.at(9, 0.3), R.at(700, 0.8)] });
  return isErr(r) ? null : r;
}

/* ---------- 1/(qn + p) as an integral ---------- */

/** Σ rⁿ·Σⱼ cⱼ/(qn + pⱼ) from lo to ∞ = ∫₀¹ Σⱼ cⱼx^(pⱼ − 1)/(1 − r·x^q) dx, for |r| < 1, r = −1, or r = 1 when
 *  the cs add to 0, which leaves no 1 − x on the bottom */
export function sumAsIntegral(e: Eq, S: Sum): CheckedResult {
  const no = { error: 'Needs fractions like 1/(3n + 1), with a power beside them or not, to ∞.' }, v = S.v, lo = evaluate(S.lo, {});
  if (S.prod || evaluate(S.hi, {}) !== Infinity || !Number.isInteger(lo) || symbols(S.arg).some(s => s !== v && s !== 'e' && s !== 'π')) return no;
  const powers: Node[] = [], others: Node[] = [];
  const f = apart(S.arg, v);
  for (const { n, up } of f.rest) (n.k === 'pow' && !dependsOn(n.base, v) ? powers : others).push(up ? fresh(n) : frac(num(1), fresh(n)));
  const P = product(powers), rate = powers.length ? rateOf(P, v) : num(1), r = rate && tidy(rate), R = r && termInfo(r);
  const plain = tidy(product([...f.c, ...(f.p ? [f.p > 0 ? pow(sym(v), num(f.p)) : frac(num(1), pow(sym(v), num(-f.p)))] : []), ...others]));
  if (!r || !R || R.mono.length || !(Math.abs(evaluate(r, {})) <= 1)) return no;
  const split = partialFractions(plain) ?? plain, lines = (split.k === 'add' ? split.terms : [split]).map(t => overLine(t, v));
  if (!lines.every(l => l && l.j === 1 && !l.alternates && l.a.q <= 12)) return no;
  const ls = lines as OverLine[], q = ls.reduce((m, l) => (m * l.a.q) / gcd(m, l.a.q), 1), at = (l: OverLine) => (q * (l.a.p + lo * l.a.q)) / l.a.q;
  if (ls.some(l => at(l) < 1) || (evaluate(r, {}) === 1 && ls.reduce((t, l) => radd(t, l.c), rat(0)).p)) return no;
  const x = free(e, ['x', 't', 'u', 'w']), { p: rp, q: rq } = R.coef, X = (k: number) => (k === 0 ? num(1) : k === 1 ? sym(x) : pow(sym(x), num(k)));
  const c = tidy(substitute(fresh(P), v, num(lo))), under = tidy(add([num(rq), neg(mul([num(rp), X(q)]))]));
  const top = tidy(product([num(rq * q), c, add([...ls.map(l => mul([frac(num(l.c.p), num(l.c.q)), X(at(l) - 1)])), num(0)])])), whole = frac(top, under);
  const line = ls[0], shown = `1/${toText(tidy(add([mul([num(line.a.q), sym(v)]), num(line.a.p)]))).replace(/^(.*[ ].*)$/, '($1)')}`;
  return checked(e, {
    eq: replace(e, S.id, int(x, tidy(reduced(whole) ?? whole), num(0), num(1), S.id)), label: `${shown} = ∫₀¹ of a power, so the sum inside is geometric`, hints: newHints(), factor: one, select: null, rule: 'a sum as an integral',
  });
}
