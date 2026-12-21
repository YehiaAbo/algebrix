// A sum and an integral trade places. Pure.
//   1/xᵐ is itself an integral of e^(−sx), so ∫₀^∞ f(x)/xᵐ dx is an integral in s of the Laplace
//   transform of f: ∫₀^∞ sin(x)/x dx = ∫₀^∞ 1/(1 + s²) ds
//   ln(1 ± x), 1/(1 ± x) and 1/(eˣ ∓ 1) are power series, taken term by term: ∫₀¹ ln(1 + x)/x dx
//   a limit of Σ f(k, n) with k/n running over an interval is the integral over it (a Riemann sum)
import { Node, Eq, Int, Lim, Sum, Env, num, add, mul, neg, frac, pow, fn, sym, sum, int, replace, walk, evaluate, symbols, key, children, withChildren } from './ast';
import { Checked, CheckedResult, checked, isErr } from './moves';
import { dependsOn, substitute } from './calculus';
import { simplify, newHints } from './simplify';
import { expandAll } from './rewrite';
import { reduced } from './multipoly';
import { ratNode } from './integrate';
import { fresh, isNeg } from './terms';

const one = () => 1;
const tidy = (n: Node) => simplify(n, newHints());
const product = (ns: Node[]) => (ns.length === 0 ? num(1) : ns.length === 1 ? ns[0] : mul(ns));
const e_ = (x: Node) => pow(sym('e'), x);
const free = (T: Node, wanted: string[]) => wanted.find(w => !symbols(T).includes(w)) ?? wanted[0];
const lettersIn = (T: Int) => symbols(T).filter(w => w !== T.v && !'πe∞'.includes(w));
/** a value for each other letter, all positive */
const some = (names: string[], x: number): Env => Object.fromEntries(names.map((w, i) => [w, x + 0.4 * i]));

/** a product taken apart: what doesn't hold v, the whole power of v, and everything else, with what is
 *  on the bottom marked */
function apart(n: Node, v: string): { c: Node[]; p: number; rest: { n: Node; up: boolean }[] } {
  const out = { c: [] as Node[], p: 0, rest: [] as { n: Node; up: boolean }[] };
  const read = (m: Node, up: boolean): void => {
    if (!dependsOn(m, v)) out.c.push(up ? fresh(m) : frac(num(1), fresh(m)));
    else if (m.k === 'mul') m.factors.forEach(x => read(x, up));
    else if (m.k === 'neg') { out.c.push(num(-1)); read(m.arg, up); }
    else if (m.k === 'frac') { read(m.num, up); read(m.den, !up); }
    else if (m.k === 'sym') out.p += up ? 1 : -1;
    else if (m.k === 'pow' && m.base.k === 'sym' && m.base.name === v && m.exp.k === 'num' && Number.isInteger(m.exp.v)) out.p += up ? m.exp.v : -m.exp.v;
    else out.rest.push({ n: m, up });
  };
  read(n, true);
  return out;
}
/** r in e^(rx), with r free of x */
const rate = (n: Node, v: string): Node | null => {
  if (n.k !== 'pow' || n.base.k !== 'sym' || n.base.name !== 'e') return null;
  const r = tidy(frac(fresh(n.exp), sym(v)));
  return dependsOn(r, v) ? null : r;
};

/* ---------- 1/x as an integral ---------- */

type Wave = { up: number; name: 'sin' | 'cos'; at: Node };
/** a product of two waves is a sum of two: 2 sin a sin b = cos(a − b) − cos(a + b) */
const twoWaves = (p: Wave, q: Wave): Wave[] => {
  const less = tidy(add([fresh(p.at), neg(fresh(q.at))])), more = tidy(add([fresh(p.at), fresh(q.at)])), up = (p.up * q.up) / 2;
  if (p.name === q.name) return [{ up, name: 'cos', at: less }, { up: p.name === 'sin' ? -up : up, name: 'cos', at: more }];
  return [{ up, name: 'sin', at: more }, { up: p.name === 'sin' ? up : -up, name: 'sin', at: less }];
};
/** sin³ x, sin x cos 2x and the like as a sum of single waves, so every term holds one at most */
function oneWave(n: Node): Node {
  if (n.k === 'add') return add(n.terms.map(oneWave));
  if (n.k === 'neg') return neg(oneWave(n.arg));
  if (n.k === 'frac') return frac(oneWave(n.num), n.den);
  const waves: Wave[] = [], rest: Node[] = [];
  for (const f of n.k === 'mul' ? n.factors : [n]) {
    const [b, k] = f.k === 'pow' && f.exp.k === 'num' ? [f.base, f.exp.v] : [f, 1];
    if (b.k === 'fn' && (b.name === 'sin' || b.name === 'cos') && Number.isInteger(k) && k > 0 && k <= 6) for (let i = 0; i < k; i++) waves.push({ up: 1, name: b.name, at: b.arg });
    else rest.push(f);
  }
  if (waves.length < 2) return n;
  const sum = waves.slice(1).reduce<Wave[]>((ws, w) => ws.flatMap(x => twoWaves(x, w)), [waves[0]]);
  // like waves together; one whose angle is gone is a number
  const by = new Map<string, Wave>();
  for (const w of sum) {
    const turned = isNeg(w.at), at = turned ? tidy(neg(w.at)) : w.at, up = turned && w.name === 'sin' ? -w.up : w.up, k = w.name + key(at), was = by.get(k);
    by.set(k, { ...w, at, up: up + (was?.up ?? 0) });
  }
  const ts = [...by.values()].flatMap(w => (Math.abs(w.up) < 1e-12 || (w.name === 'sin' && isZero(w.at)) ? [] : [isZero(w.at) ? ratNode(w.up)! : mul([ratNode(w.up)!, fn(w.name, fresh(w.at))])]));
  const total = ts.length > 1 ? add(ts) : ts[0] ?? num(0);
  return rest.length ? mul([...rest.map(fresh), total]) : total;
}
const isZero = (n: Node) => n.k === 'num' && n.v === 0;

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

/** ∫ g dx for the Σ in L, when L is a Riemann sum: k = nx, and what is left has no n in it */
export function strips(L: Lim): { int: Int; k: string; at: (N: number, t: number) => [number, number] } | null {
  const S = risingSum(L), n = L.v;
  if (!S || symbols(L.arg).some(w => w !== n && w !== S.v && !'πe'.includes(w))) return null;
  // alone, or times something: c(n)·Σ f(k, n) is Σ c(n)f(k, n)
  if (!apart(L.arg, n).rest.some(r => r.n === S && r.up)) return null;
  const x = ['x', 't', 'u'].find(w => w !== n && w !== S.v)!, term = (m: Node): Node => (m === S ? fresh(S.arg) : children(m).length ? withChildren(m, children(m).map(term)) : m), f = term(L.arg);
  const strip = tidy(expandAll(tidy(substitute(mul([sym(n), f]), S.v, mul([sym(n), sym(x)]))), newHints())), g = reduced(strip) ?? strip;
  if (dependsOn(g, n)) return null;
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
