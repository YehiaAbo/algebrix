// Integrals with trig in them: x = a sin θ and its kin, and the rewrites that make sin and cos integrable. Each is checked by numbers. Pure.
import { Node, Env, Eq, add, children, evaluate, fn, frac, int, key, mul, neg, num, pow, replace, sqrt as sqrtN, sym, symbols, walk, withChildren } from './ast';
import { CheckedResult, checked, isErr } from './moves';
import { combineFractions, expandAll } from './rewrite';
import { dependsOn, derivative } from './calculus';
import { endOf, fresh, isMinus, one, quadK, quadLetters, rate, rootLetters, rootOf, target, withKids } from './integrate';
import { isNum, newLetter, tidy } from './small';
import { reduced } from './multipoly';
import { newHints, nonneg, simplify } from './simplify';
import { times } from './calcmoves';
import { toText } from './print';

/** (3 sin θ)³ is 27 sin³ θ and (sin/cos)² is sin²/cos², so the rules can see the powers */
export function spread(x: Node): Node {
  const y = withKids(x, spread);
  if (y.k !== 'pow' || y.exp.k !== 'num' || !Number.isInteger(y.exp.v)) return y;
  const n = (y.exp as Extract<Node, { k: 'num' }>).v;
  if (y.base.k === 'mul') return mul(y.base.factors.map(b => pow(fresh(b), num(n))));
  if (y.base.k === 'frac') return frac(pow(fresh(y.base.num), num(n)), pow(fresh(y.base.den), num(n)));
  return y;
}

/** k − m x² (sin), k + m x² (tan) or m x² − k (sec): √(k/m) and √k, numbers or the letters of a² − x²
 *  (what has to be so about them comes along) */
function shapeOf(q: Node, v: string): { kind: 'sin' | 'tan' | 'sec'; a: Node; rk: Node; needs: string[] } | null {
  const of = (kind: 'sin' | 'tan' | 'sec', n: { k: number; m: number } | null) => n && { kind, a: rootOf(n.k / n.m), rk: rootOf(n.k), needs: [] };
  const plain = of('sin', quadK(q, v, -1)) ?? of('tan', quadK(q, v, 1)) ?? of('sec', quadK(neg(fresh(q)), v, -1));
  if (plain) return plain;
  const c = quadLetters(q, v);
  if (!c || isNum(c.K, 0) || (isMinus(c.K) && isMinus(c.M))) return null;
  const size = (n: Node) => (isMinus(n) ? tidy(neg(fresh(n))) : n), K = rootLetters(size(c.K), false), M = rootLetters(size(c.M), false);
  return {
    kind: isMinus(c.K) ? 'sec' : isMinus(c.M) ? 'sin' : 'tan', a: tidy(frac(fresh(K.r), fresh(M.r))), rk: K.r,
    // a letter whose square it is: the triangle has sides, so it is a positive one
    needs: [K, M].flatMap(r => r.needs ?? (r.r.k === 'num' || nonneg(r.r) ? [] : [`${toText(r.r)} > 0`])),
  };
}

/** √(k − m x²), √(k + m x²) or √(m x² − k) (or that to a half power): x = a sin θ, a tan θ or
 *  a sec θ, so the root is a cos θ, a sec θ or a tan θ, and dx comes along. One step that plays
 *  what b (x = 3 sin θ), C k and sub in do by hand. Returns θ and what it is in x, for going back. */
export function trigSub(e: Eq, sel: string | null, bottoms = false, taken: string[] = []): { move: CheckedResult; u?: string; g?: Node } {
  const T = target(e, sel, 'int');
  if (!T) return { move: { error: 'No integral here.' } };
  const v = T.v, f = T.arg;
  let R: Node | null = null;
  walk(f, n => {
    if (R) return;
    const q = n.k === 'sqrt' ? n.arg : n.k === 'pow' && n.exp.k === 'frac' && isNum(n.exp.den, 2) && n.exp.num.k === 'num' ? n.base : null;
    if (q && dependsOn(q, v) && shapeOf(q, v)) R = n;
  });
  // a bottom a² + x² beside a log or a root (∫₀¹ ln(1 + x)/(1 + x²) dx) opens the same way
  const flat = !R && bottoms;
  if (flat) walk(f, n => { if (!R && n.k === 'frac' && dependsOn(n.num, v)) for (const d of n.den.k === 'mul' ? n.den.factors : [n.den]) if (!R && d.k === 'add' && quadK(d, v, 1)) R = d; });
  // or a power of one below: 1/(x² + a²)²
  if (flat) walk(f, n => { if (!R && n.k === 'frac') for (const d of n.den.k === 'mul' ? n.den.factors : [n.den]) if (!R && d.k === 'pow' && d.exp.k === 'num' && d.exp.v > 1 && d.base.k === 'add' && shapeOf(d.base, v)?.kind === 'tan') R = d.base; });
  if (!R) return { move: { error: 'No √(a² − x²), √(a² + x²) or √(x² − a²) here.' } };
  if (flat) { const r2 = R as Node; R = sqrtN(r2, r2.id); }
  const r = R as Node;
  const q = r.k === 'sqrt' ? r.arg : (r as Extract<Node, { k: 'pow' }>).base;
  const half = r.k === 'sqrt' ? 1 : ((r as Extract<Node, { k: 'pow' }>).exp as Extract<Node, { k: 'frac' }>).num as Extract<Node, { k: 'num' }>;
  const n = typeof half === 'number' ? 1 : half.v;
  const th = ['θ', 'φ', 'ψ'].find(c => !symbols(e).includes(c) && !taken.includes(c))!;
  const TH = () => sym(th), sin = () => fn('sin', TH()), cos = () => fn('cos', TH()), tan = () => fn('tan', TH());
  const { kind, a, rk, needs } = shapeOf(q, v)!;
  // x, the root, and dx/dθ, each in θ
  const X = kind === 'sin' ? times(a, sin()) : kind === 'tan' ? times(a, tan()) : frac(fresh(a), cos());
  const root = kind === 'sin' ? times(rk, cos()) : kind === 'tan' ? frac(fresh(rk), cos()) : times(rk, tan());
  const dX = kind === 'sin' ? times(fresh(a), cos()) : kind === 'tan' ? frac(fresh(a), pow(cos(), num(2))) : frac(times(fresh(a), sin()), pow(cos(), num(2)));
  const swap = (x: Node): Node => (flat && x.id === r.id ? pow(fresh(root), num(2)) : x === r ? (n === 1 ? root : pow(fresh(root), num(n))) : x.k === 'sym' && x.name === v ? fresh(X) : withKids(x, swap));
  const Q = tidy(spread(tidy(times(swap(f), dX))));
  if (dependsOn(Q, v)) return { move: { error: 'The substitution leaves some x behind.' } };
  // θ in x: sin⁻¹(x/a), tan⁻¹(x/a), and for sec, cos⁻¹(a/x) (x > a)
  const ratio = () => (isNum(a, 1) ? sym(v) : frac(sym(v), fresh(a)));
  const g = tidy(kind === 'sin' ? fn('asin', ratio()) : kind === 'tan' ? fn('atan', ratio()) : fn('acos', frac(fresh(a), sym(v))));
  const def = !!(T.lo && T.hi);
  const bound = (b: Node) => endOf(g, v, b);
  const next = def ? int(th, Q, bound(T.lo!), bound(T.hi!)) : int(th, Q);
  const label = `trig substitution: ${v} = ${toText(X)}, so ${toText(r)} = ${toText(n === 1 ? root : pow(fresh(root), num(n)))}`;
  const dg = derivative(g, v);
  // x = a sec θ covers x > a only (θ in [0, π/2)), so that is where it is checked; and a is a length
  const after = replace(e, T.id, next), lengths = (env: Env) => evaluate(a, env) > 0 && evaluate(rk, env) > 0;
  const check = def ? (needs.length ? (env: Env): [number, number][] => (lengths(env) ? [[evaluate(after, env), evaluate(e, env)]] : [[NaN, NaN]]) : undefined)
    : dg ? (env: Env): [number, number][] => (!lengths(env) || (kind === 'sec' && !(env[v] > evaluate(a, env))) ? [[NaN, NaN]] : [[evaluate(Q, { ...env, [th]: evaluate(g, env) }) * evaluate(dg, env), evaluate(f, env)]])
    : undefined;
  // and says so: the answer it leads to holds there (√(x² − 1) = tan θ needs tan θ ≥ 0)
  const move = checked(e, { eq: after, label, hints: newHints(), factor: one, select: null, rule: 'trig substitution', check, conditions: [...needs, ...(kind === 'sec' && !def ? [`${v} > ${toText(a)}`] : [])] });
  return isErr(move) ? { move } : { move, u: th, g };
}

/* ---------- trig rewrites ---------- */

/** a fraction of sin x and cos x that is the same half a turn on (only sin², cos² and sin·cos in it): u = tan x,
 *  with sin x = u cos x and cos² x = 1/(1 + u²), leaves half the powers tan(x/2) does */
export function tanSub(e: Eq, sel: string | null, taken: string[] = []): { move: CheckedResult; u?: string; g?: Node } {
  const T = target(e, sel, 'int'), no = { move: { error: 'u = tan x is for fractions of sin x and cos x that repeat every π.' } };
  if (!T) return { move: { error: 'No integral here.' } };
  const v = T.v, f = T.arg, bounds = T.lo && T.hi ? [T.lo, T.hi].map(b => evaluate(b, {})) : null;
  if (bounds && !(Math.min(...bounds) >= -Math.PI / 2 - 1e-12 && Math.max(...bounds) <= Math.PI / 2 + 1e-12)) return no;
  if (![0.3, 0.8, 1.2].every(x => { const a = evaluate(f, { [v]: x }), b = evaluate(f, { [v]: x + Math.PI }); return Number.isFinite(a) && Math.abs(a - b) < 1e-9 * (1 + Math.abs(a)); })) return no;
  const u = newLetter(e, taken), c = '⟦cos⟧';
  let ok = true;
  const put = (n: Node): Node => {
    if (n.k === 'fn' && dependsOn(n, v)) {
      if (n.arg.k !== 'sym' || !['sin', 'cos', 'tan'].includes(n.name)) ok = false;
      return n.name === 'sin' ? mul([sym(u), sym(c)]) : n.name === 'cos' ? sym(c) : sym(u);
    }
    if (n.k === 'sym' && n.name === v) ok = false;
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(put)) : fresh(n);
  };
  // a fraction in u and c = cos x, with c only in even powers once the ones they share are gone
  const one_ = () => add([num(1), pow(sym(u), num(2))]), g = put(f), flat = ok ? reduced(g) : null;
  if (!flat) return no;
  const even = (n: Node): Node => {
    if (n.k === 'pow' && n.base.k === 'sym' && n.base.name === c && n.exp.k === 'num' && n.exp.v % 2 === 0) return n.exp.v === 2 ? frac(num(1), one_()) : pow(frac(num(1), one_()), num(n.exp.v / 2));
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(even)) : n;
  };
  const Q = reduced(frac(even(flat), one_()));
  if (!Q || symbols(Q).includes(c)) return no;
  const end = (b: Node) => (Math.abs(Math.abs(evaluate(b, {})) - Math.PI / 2) < 1e-12 ? (evaluate(b, {}) > 0 ? sym('∞') : neg(sym('∞'))) : tidy(fn('tan', fresh(b))));
  const next = bounds ? int(u, Q, end(T.lo!), end(T.hi!)) : int(u, Q), t = fn('tan', sym(v));
  const check = bounds ? undefined : (env: Env) => [[evaluate(Q, { ...env, [u]: evaluate(t, env) }) / Math.cos(env[v]) ** 2, evaluate(f, env)]] as [number, number][];
  const move = checked(e, { eq: replace(e, T.id, next), label: `${u} = tan ${v}: sin ${v} = ${u} cos ${v}, cos² ${v} = 1/(1 + ${u}²)`, hints: newHints(), factor: one, select: null, rule: 'tangent substitution', check });
  return isErr(move) ? { move } : { move, u, g: t };
}

/** the shorter of the two: tan x when it will do, else tan(x/2) */
export function tangent(e: Eq, sel: string | null, taken: string[] = []): { move: CheckedResult; u?: string; g?: Node } {
  const whole = tanSub(e, sel, taken);
  return isErr(whole.move) ? halfAngle(e, sel, taken) : whole;
}

/** any fraction made of sin x and cos x: u = tan(x/2) makes it a fraction of polynomials in u, with
 *  sin x = 2u/(1 + u²), cos x = (1 − u²)/(1 + u²) and dx = 2/(1 + u²) du */
export function halfAngle(e: Eq, sel: string | null, taken: string[] = []): { move: CheckedResult; u?: string; g?: Node } {
  const T = target(e, sel, 'int');
  if (!T) return { move: { error: 'No integral here.' } };
  const v = T.v, f = T.arg;
  let ok = true, trig = false;
  const seen = (n: Node): void => {
    if (!dependsOn(n, v)) return;
    if (n.k === 'fn') { if (['sin', 'cos', 'tan'].includes(n.name) && n.arg.k === 'sym') trig = true; else ok = false; return; }
    if (n.k === 'sym' || n.k === 'sqrt' || (n.k === 'pow' && !(n.exp.k === 'num' && Number.isInteger(n.exp.v)))) { ok = false; return; }
    children(n).forEach(seen);
  };
  seen(f);
  if (!ok || !trig) return { move: { error: 'u = tan(x/2) is for fractions made only of sin x and cos x.' } };
  if (T.lo && T.hi) {
    const [a, b] = [T.lo, T.hi].map(x => evaluate(x, {}));
    if (!(Math.min(a, b) >= -Math.PI - 1e-12 && Math.max(a, b) <= Math.PI + 1e-12)) return { move: { error: 'tan(x/2) jumps at π, so the bounds must lie between −π and π. Split the integral first.' } };
  }
  const u = newLetter(e, taken), U = () => sym(u);
  const one_ = () => add([num(1), pow(U(), num(2))]);
  const put = (n: Node): Node => {
    if (n.k === 'fn' && dependsOn(n, v)) {
      const s = mul([num(2), U()]), c = add([num(1), neg(pow(U(), num(2)))]);
      return n.name === 'sin' ? frac(s, one_()) : n.name === 'cos' ? frac(c, one_()) : frac(s, c);
    }
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(put)) : fresh(n);
  };
  const h = newHints();
  // one fraction of polynomials: the little (1 + u²)s cancel
  const flat = (n: Node): Node => { const ks = children(n), m = ks.length ? withChildren(n, ks.map(flat)) : n; return m.k === 'add' ? combineFractions(m, h) ?? m : m.k === 'frac' ? unstack(m) : m; };
  const Q = tidy(unstack(tidy(frac(mul([flat(put(f)), num(2)]), one_()))));
  const g = fn('tan', frac(sym(v), num(2)));
  const end = (b: Node) => (Math.abs(Math.abs(evaluate(b, {})) - Math.PI) < 1e-12 ? (evaluate(b, {}) > 0 ? sym('∞') : neg(sym('∞'))) : tidy(fn('tan', frac(fresh(b), num(2)))));
  const def = !!(T.lo && T.hi);
  const next = def ? int(u, Q, end(T.lo!), end(T.hi!)) : int(u, Q);
  const dg = derivative(g, v)!;
  const check = def ? undefined : (env: Env) => [[evaluate(Q, { ...env, [u]: evaluate(g, env) }) * evaluate(dg, env), evaluate(f, env)]] as [number, number][];
  const move = checked(e, { eq: replace(e, T.id, next), label: `${u} = tan(${v}/2): sin ${v} = 2${u}/(1 + ${u}²), cos ${v} = (1 − ${u}²)/(1 + ${u}²)`, hints: h, factor: one, select: null, rule: 'half-angle substitution', check });
  return isErr(move) ? { move } : { move, u, g };
}
/** (a/b)/(c/d) is ad/(bc), and what the top and bottom share cancels */
function unstack(n: Node): Node {
  if (n.k !== 'frac') return n;
  const split = (m: Node): [Node[], Node[]] => (m.k === 'mul' ? m.factors.map(split).reduce<[Node[], Node[]]>(([a, b], [c, d]) => [[...a, ...c], [...b, ...d]], [[], []]) : m.k === 'frac' ? (() => { const [a, b] = split(m.num), [c, d] = split(m.den); return [[...a, ...d], [...b, ...c]] as [Node[], Node[]]; })() : [[m], []]);
  let [ups, downs] = split(n);
  for (const x of [...ups]) { const i = downs.findIndex(y => key(tidy(y)) === key(tidy(x))); if (i >= 0) { ups = ups.filter(y => y !== x); downs = downs.filter((_, j) => j !== i); } }
  const all = (xs: Node[]) => (xs.length === 0 ? num(1) : xs.length === 1 ? xs[0] : mul(xs));
  return downs.length ? frac(all(ups), all(downs)) : all(ups);
}

/** the identity a trig integral needs before a rule or u-substitution fits:
 *  tan = sin/cos (so sec x tan x is sin x/cos² x, a u = cos x), and an odd power keeps one
 *  factor back: sin³ x = (1 − cos² x) sin x, sin⁵ x cos² x = (1 − cos² x)² cos² x sin x */
export function trigRewrite(e: Eq, sel: string | null): CheckedResult {
  const T = target(e, sel, 'int');
  if (!T) return { error: 'No integral here.' };
  const v = T.v, f = T.arg;
  let hasTan = false;
  walk(f, n => { if (n.k === 'fn' && n.name === 'tan' && dependsOn(n, v)) hasTan = true; });
  const done = (next: Node, label: string, rule: string) => checked(e, { eq: replace(e, T.arg.id, next), label, hints: newHints(), factor: one, select: null, rule });
  if (hasTan && !(f.k === 'fn' && f.name === 'tan')) {
    const swap = (n: Node): Node => (n.k === 'fn' && n.name === 'tan' ? frac(fn('sin', swap(fresh(n.arg))), fn('cos', swap(fresh(n.arg)))) : withKids(n, swap));
    return done(tidy(spread(tidy(swap(fresh(f))))), 'tan = sin/cos', 'trig identity');
  }
  // tan² = sec² − 1 (and cot² = csc² − 1): sin²/cos² is 1/cos² − 1
  const sq = (n: Node, nm: string) => n.k === 'pow' && isNum(n.exp, 2) && n.base.k === 'fn' && n.base.name === nm ? n.base.arg : null;
  if (f.k === 'frac' && ((sq(f.num, 'sin') && sq(f.den, 'cos')) || (sq(f.num, 'cos') && sq(f.den, 'sin')))) {
    const top = (f.num as Extract<Node, { k: 'pow' }>).base as Extract<Node, { k: 'fn' }>, bot = (f.den as Extract<Node, { k: 'pow' }>).base as Extract<Node, { k: 'fn' }>;
    if (key(top.arg) === key(bot.arg)) return done(add([frac(num(1), pow(fn(bot.name, fresh(bot.arg)), num(2))), num(-1)]), top.name === 'sin' ? 'tan² = sec² − 1' : 'cot² = csc² − 1', 'trig identity');
  }
  const fs = f.k === 'mul' ? f.factors : [f];
  const powOfTrig = (n: Node, name: 'sin' | 'cos') => (n.k === 'fn' && n.name === name ? { L: n.arg, n: 1 } : n.k === 'pow' && n.base.k === 'fn' && n.base.name === name && n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v > 0 ? { L: n.base.arg, n: n.exp.v } : null);
  // sin⁵x/cos⁶x is sin⁵x·cos⁻⁶x: the bottom's powers of the other one count too
  const ups = f.k === 'frac' ? [...(f.num.k === 'mul' ? f.num.factors : [f.num]), ...(f.den.k === 'mul' ? f.den.factors : [f.den]).map(d => { const q = (['sin', 'cos'] as const).map(nm => powOfTrig(d, nm)).find(Boolean); return q ? pow((d.k === 'pow' ? d.base : d), num(-q.n)) : frac(num(1), d); })] : fs;
  const anyPow = (n: Node, name: 'sin' | 'cos') => powOfTrig(n, name) ?? (n.k === 'pow' && n.base.k === 'fn' && n.base.name === name && n.exp.k === 'num' && Number.isInteger(n.exp.v) ? { L: n.base.arg, n: n.exp.v } : null);
  for (const [name, other] of [['sin', 'cos'], ['cos', 'sin']] as const) {
    const fs = ups;
    const i = fs.findIndex(x => { const p = powOfTrig(x, name); return !!p && p.n >= 3 && p.n % 2 === 1; });
    if (i < 0) continue;
    const p = powOfTrig(fs[i], name)!;
    // the rest must be powers of the other one (same inside, on top or below) or constants
    if (!fs.every((x, j) => j === i || !dependsOn(x, v) || (anyPow(x, other) && key(anyPow(x, other)!.L) === key(p.L)))) continue;
    const k = (p.n - 1) / 2;
    const sq = add([num(1), neg(pow(fn(other, fresh(p.L)), num(2)))]);
    const kept = [...fs.slice(0, i).map(fresh), k === 1 ? sq : pow(sq, num(k)), ...fs.slice(i + 1).map(fresh), fn(name, fresh(p.L))];
    const below = kept.filter(x => x.k === 'pow' && x.exp.k === 'num' && x.exp.v < 0) as Extract<Node, { k: 'pow' }>[];
    const shaped = below.length ? frac(mul(kept.filter(x => !below.includes(x as Extract<Node, { k: 'pow' }>))), mul(below.map(x => pow(x.base, num(-(x.exp as Extract<Node, { k: 'num' }>).v))))) : mul(kept);
    return done(shaped, `${name}${k === 1 ? '²' : ''}${k > 1 ? `^${2 * k}` : ''} = ${k > 1 ? '(' : ''}1 − ${other}²${k > 1 ? `)^${k}` : ''}, keeping one ${name} back`, 'trig identity');
  }
  // an odd power on the bottom (sin² x/cos³ x): × cos/cos makes it even, cos⁴ = (1 − sin²)², and u = sin x is ready
  // sec³ x is (1/cos x)³: read as 1/cos³ x
  const fq = f.k === 'pow' && f.base.k === 'frac' && f.exp.k === 'num' && Number.isInteger(f.exp.v) && f.exp.v > 0 ? frac(pow(fresh(f.base.num), num(f.exp.v)), pow(fresh(f.base.den), num(f.exp.v))) : f;
  if (fq.k === 'frac') {
    const tops = (fq.num.k === 'mul' ? fq.num.factors : [fq.num]).filter(x => !(x.k === 'pow' && x.base.k === 'num' && x.base.v === 1));
    for (const [name, other] of [['cos', 'sin'], ['sin', 'cos']] as const) {
      const p = powOfTrig(fq.den, name);
      if (!p || p.n % 2 === 0) continue;
      if (!tops.every(x => !dependsOn(x, v) || (powOfTrig(x, other) && key(powOfTrig(x, other)!.L) === key(p.L)))) continue;
      const k = (p.n + 1) / 2;
      const sq = add([num(1), neg(pow(fn(other, fresh(p.L)), num(2)))]);
      return done(frac(mul([...tops.map(fresh), fn(name, fresh(p.L))]), k === 1 ? sq : pow(sq, num(k))), `× ${name}/${name}: ${name}${k === 1 ? '²' : `^${2 * k}`} = ${k === 1 ? '' : '('}1 − ${other}²${k === 1 ? '' : `)^${k}`}`, 'trig identity');
    }
  }
  // two waves multiplied: sin A cos B = (sin(A + B) + sin(A − B))/2, and the like; sin x cos x is sin 2x/2
  const waves = fs.filter(x => x.k === 'fn' && (x.name === 'sin' || x.name === 'cos') && rate(x.arg, v) !== null);
  if (waves.length >= 2) {
    const [p, q] = waves as Extract<Node, { k: 'fn' }>[];
    const [s1, c1] = p.name === 'sin' || q.name !== 'sin' ? [p, q] : [q, p];
    const A = () => fresh(s1.arg), B = () => fresh(c1.arg);
    const sum = () => tidy(add([A(), B()])), diff = () => tidy(add([A(), neg(B())]));
    const pair = s1.name === 'sin' && c1.name === 'cos' ? add([fn('sin', sum()), fn('sin', diff())])
      : s1.name === 'cos' ? add([fn('cos', diff()), fn('cos', sum())])
      : add([fn('cos', diff()), neg(fn('cos', sum()))]);
    const rest = fs.filter(x => x !== p && x !== q).map(fresh);
    const h = newHints();
    return done(simplify(mul([...rest, frac(pair, num(2))]), h), s1.name === 'sin' && c1.name === 'cos' ? 'sin A cos B = (sin(A + B) + sin(A − B))/2' : s1.name === 'cos' ? 'cos A cos B = (cos(A − B) + cos(A + B))/2' : 'sin A sin B = (cos(A − B) − cos(A + B))/2', 'trig identity');
  }
  // even powers of both (sin² x cos² x): each by its half-angle identity, then multiply out
  const evens = fs.filter(x => (['sin', 'cos'] as const).some(nm => { const p = powOfTrig(x, nm); return !!p && p.n >= 2 && p.n % 2 === 0; }));
  if (evens.length >= 2 && fs.every(x => evens.includes(x) || !dependsOn(x, v))) {
    const half = (x: Node) => { const pw = x as Extract<Node, { k: 'pow' }>, b = pw.base as Extract<Node, { k: 'fn' }>, k = (pw.exp as Extract<Node, { k: 'num' }>).v / 2; const w = add([num(1), b.name === 'sin' ? neg(fn('cos', times(num(2), fresh(b.arg)))) : fn('cos', times(num(2), fresh(b.arg)))]); return [frac(num(1), num(2 ** k)), k === 1 ? w : pow(w, num(k))]; };
    const h = newHints();
    const next = simplify(expandAll(mul(fs.flatMap(x => (evens.includes(x) ? half(x) : [fresh(x)]))), h), h);
    return done(next, 'sin² = (1 − cos 2x)/2 and cos² = (1 + cos 2x)/2, then multiply out', 'trig identity');
  }
  // an even power alone (cos⁴ θ): the half-angle identity, then multiply out
  const ev = fs.findIndex(x => (['sin', 'cos'] as const).some(nm => { const p = powOfTrig(x, nm); return !!p && p.n >= 4 && p.n % 2 === 0; }));
  if (ev >= 0 && fs.every((x, j) => j === ev || !dependsOn(x, v))) {
    const x = fs[ev] as Extract<Node, { k: 'pow' }>, b = x.base as Extract<Node, { k: 'fn' }>, k = (x.exp as Extract<Node, { k: 'num' }>).v / 2;
    const halfAngle = add([num(1), b.name === 'sin' ? neg(fn('cos', times(num(2), fresh(b.arg)))) : fn('cos', times(num(2), fresh(b.arg)))]);
    const h = newHints();
    const next = simplify(expandAll(mul([...fs.filter((_, j) => j !== ev).map(fresh), frac(num(1), num(2 ** k)), pow(halfAngle, num(k))]), h), h);
    return done(next, `${b.name}² = (1 ${b.name === 'sin' ? '−' : '+'} cos 2θ)/2, then multiply out`, 'trig identity');
  }
  // the half angle read backwards under a root: √(c − c cos A) = √(2c)·|sin(A/2)|, √(c + c cos A) = √(2c)·|cos(A/2)|
  let root: Extract<Node, { k: 'sqrt' }> | null = null, out: Node | null = null;
  walk(f, n => {
    if (root || n.k !== 'sqrt' || n.arg.k !== 'add' || n.arg.terms.length !== 2 || !dependsOn(n, v)) return;
    const [a, b] = n.arg.terms;
    const [c, w] = a.k === 'num' ? [a, b] : b.k === 'num' ? [b, a] : [null, null];
    if (!c || !w || c.v <= 0) return;
    const k = w.k === 'fn' && w.name === 'cos' ? { s: 1, cs: w } : w.k === 'neg' && w.arg.k === 'fn' && w.arg.name === 'cos' ? { s: -1, cs: w.arg } : w.k === 'mul' && w.factors.length === 2 && w.factors[0].k === 'num' && w.factors[1].k === 'fn' && w.factors[1].name === 'cos' ? { s: w.factors[0].v, cs: w.factors[1] } : null;
    if (!k || Math.abs(Math.abs(k.s) - c.v) > 1e-12) return;
    root = n;
    out = mul([sqrtN(num(2 * c.v)), fn('abs', fn(k.s < 0 ? 'sin' : 'cos', tidy(frac(fresh(k.cs.arg), num(2)))))]);
  });
  if (root && out) {
    const r = root as Extract<Node, { k: 'sqrt' }>;
    return done(tidy(replace(f, r.id, out)), `1 ${r.arg.k === 'add' && toText(r.arg).includes('−') ? '− cos A = 2 sin²' : '+ cos A = 2 cos²'}(A/2), under the root`, 'trig identity');
  }
  // twice an angle that is there too: sin 2x/cos x is 2 sin x
  let twice: Node | null = null;
  const angles = new Set<string>();
  walk(f, n => { if (n.k === 'fn' && ['sin', 'cos'].includes(n.name) && dependsOn(n, v)) angles.add(key(tidy(times(num(2), fresh(n.arg))))); });
  walk(f, n => { if (!twice && n.k === 'fn' && n.name === 'sin' && angles.has(key(tidy(fresh(n.arg))))) twice = n; });
  if (twice) {
    const s = twice as Extract<Node, { k: 'fn' }>, A = () => tidy(frac(fresh(s.arg), num(2)));
    return done(tidy(replace(f, s.id, mul([num(2), fn('sin', A()), fn('cos', A())]))), 'sin 2A = 2 sin A cos A', 'trig identity');
  }
  return { error: 'No trig identity helps here.' };
}
