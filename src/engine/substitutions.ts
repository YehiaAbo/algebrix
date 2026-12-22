// Substitutions that u-substitution can't see, because the letter's derivative isn't written there.
// Pure. Each gives the integral in the new letter, and what the letter stands for so it can be put back.
//   u = x ∓ 1/x, when the fraction reads the same from both ends (x² + 1 over x⁴ + 1)
//   t = a root of anything that can be undone: √(tan x), √(eˣ − 1), √(1 + √x), √((1 − x)/(1 + x))
//   u = A/B over a bottom A² + B² (or B²), the quotient rule in disguise
import { Node, Eq, Int, Env, num, add, mul, neg, frac, pow, sqrt, sym, eq, int, key, replace, CONSTS, walk, evaluate, symbols, children, withChildren } from './ast';
import { CheckedResult, checked, isErr, solvedFor } from './moves';
import { dependsOn, derivative, substitute } from './calculus';
import { newHints } from './simplify';
import { polyOf, expandAll } from './rewrite';
import { reduced } from './multipoly';
import { Rat, rat, radd, rmul, fresh } from './terms';
import { ratNode, endOf } from './integrate';
import { isolate, splitCases } from './isolate';
import { hasAnyRoot } from './surds';
import { toText } from './print';
import { newLetter, tidy } from './small';

export interface Sub { move: CheckedResult; side?: Eq; u?: string; g?: Node }
const times = (a: Node, b: Node) => tidy(mul([a, b]));

/** where g lands at an end: its value there, or ±∞ when it runs off (x − 1/x at 0) */
function landing(g: Node, T: Int, b: Node, other: Node): Node {
  const at = evaluate(b, {}), inward = Math.sign(evaluate(other, {}) - at);
  // still growing by the same factor this close to it: not a large number but no number
  const y = (d: number) => evaluate(g, { [T.v]: at + inward * d }), near = y(1e-8);
  if (Number.isFinite(at) && inward && Math.abs(near) > 1e3 && Math.abs(near) > 5 * Math.abs(y(1e-5))) return near > 0 ? sym('∞') : neg(sym('∞'));
  return endOf(g, T.v, b);
}

/** the integral T in u, where u = g(x) and f(x) dx = Q(u) du; above0 when that holds for x > 0 only */
function inNew(e: Eq, T: Int, u: string, g: Node, Q: Node, label: string, rule: string, above0 = false): Sub {
  const dg = derivative(g, T.v);
  if (!dg || dependsOn(Q, T.v)) return { move: { error: `Some ${T.v} is left over.` } };
  const def = !!(T.lo && T.hi), next = def ? int(u, Q, landing(g, T, T.lo!, T.hi!), landing(g, T, T.hi!, T.lo!)) : int(u, Q);
  const inside = (env: Env): [number, number][] => above0 && !(env[T.v] > 0) ? [] : [[evaluate(Q, { ...env, [u]: evaluate(g, env) }) * evaluate(dg, env), evaluate(T.arg, env)]];
  // between two ends the ends are g(a) and g(b), so the insides matching across the range is the check
  const across = (env: Env) => within(T, env).flatMap(x => inside({ ...env, [T.v]: x }));
  const move = checked(e, { eq: replace(e, T.id, next), label, hints: newHints(), factor: () => 1, select: null, rule, check: def ? across : inside, conditions: above0 && !def ? [`${T.v} > 0`] : [] });
  return isErr(move) ? { move } : { move, side: def ? undefined : eq(sym(u), fresh(g)), u, g };
}
/** three places between the ends */
function within(T: Int, env: Env): number[] {
  const lo = evaluate(T.lo!, env), hi = evaluate(T.hi!, env);
  if (Number.isFinite(lo) && Number.isFinite(hi)) return [0.23, 0.51, 0.77].map(t => lo + (hi - lo) * t);
  return Number.isFinite(lo) ? [0.4, 1.7, 6.1].map(t => lo + t) : Number.isFinite(hi) ? [0.4, 1.7, 6.1].map(t => hi - t) : [-1.3, 0.4, 2.2];
}

/* ---------- u = x ∓ 1/x ---------- */

/** c₀ + c₁x + … about its middle, written in u = x + s/x (s = 1 or −1): xᵏ + (s/x)ᵏ goes up in k by
 *  p(k) = u·p(k − 1) − s·p(k − 2). Null when it doesn't read the same from both ends */
function inPair(c: Rat[], s: 1 | -1): { of: Rat[]; mid: number } | null {
  if (c.length % 2 === 0) return null;
  const m = (c.length - 1) / 2, sum = (a: Rat[], b: Rat[], k: Rat) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => radd(a[i] ?? rat(0), rmul(k, b[i] ?? rat(0))));
  const up = (a: Rat[]) => [rat(0), ...a];
  const p: Rat[][] = [[rat(2)], [rat(0), rat(1)]];
  for (let k = 2; k <= m; k++) p.push(sum(up(p[k - 1]), p[k - 2], rat(-s)));
  let out: Rat[] = [c[m]];
  for (let k = 1; k <= m; k++) {
    const hi = c[m + k], lo = c[m - k], sign = s < 0 && k % 2 ? -1 : 1;
    if (hi.p * lo.q !== sign * lo.p * hi.q) return null;
    out = sum(out, p[k], hi);
  }
  return { of: out, mid: m };
}
const polyNode = (c: Rat[], u: string): Node => {
  const ts = c.flatMap((r, k) => (r.p ? [times(ratNode(r.p / r.q)!, k ? (k === 1 ? sym(u) : pow(sym(u), num(k))) : num(1))] : [])).reverse();
  return ts.length === 0 ? num(0) : ts.length === 1 ? ts[0] : add(ts);
};

/** n, unchanged by x → s/x, written in u; null when it isn't */
function symmetricIn(n: Node, v: string, s: 1 | -1, u: string): Node | null {
  if (!dependsOn(n, v)) return fresh(n);
  const flat = reduced(n), top = flat && polyOf(expandAll(flat.k === 'frac' ? flat.num : flat, newHints())), low = flat?.k === 'frac' ? polyOf(expandAll(flat.den, newHints())) : flat && { v, c: [rat(1)] };
  if (top && low && [top, low].every(p => !p.v || p.v === v)) {
    // a power of x taken from the bottom and the top alike leaves each about its middle
    const strip = (c: Rat[]) => { const k = c.findIndex(r => r.p); return { c: c.slice(k), k }; };
    const a = strip(top.c), b = strip(low.c), A = inPair(a.c, s), B = inPair(b.c, s);
    return A && B && A.mid + a.k === B.mid + b.k ? (B.of.length === 1 && B.of[0].p === B.of[0].q ? polyNode(A.of, u) : frac(polyNode(A.of, u), polyNode(B.of, u))) : null;
  }
  const ks = children(n).map(c => symmetricIn(c, v, s, u));
  return n.k !== 'sym' && ks.length && ks.every(k => k) ? withChildren(n, ks as Node[]) : null;
}

/** √(x⁴ + 1) is x√(u² + 2) with u = x − 1/x: every root of such a polynomial that multiplies or divides f,
 *  in u, and the f that is left with the powers of x they gave back (where x > 0) */
function rootsInPair(f: Node, v: string, s: 1 | -1, u: string): { rest: Node; roots: Node[] } | null {
  const [top, low] = (f.k === 'frac' ? [f.num, f.den] : [f, num(1)]).map(n => (n.k === 'mul' ? n.factors : [n]));
  const roots: Node[] = [];
  let power = 0;
  const keep = (ps: Node[], up: boolean) => ps.filter(p => {
    const P = p.k === 'sqrt' ? polyOf(expandAll(p.arg, newHints())) : null, q = P?.v === v ? inPair(P.c, s) : null;
    if (!q || q.mid % 2) return true;
    const w = sqrt(polyNode(q.of, u));
    roots.push(up ? w : frac(num(1), w));
    power += (up ? 1 : -1) * (q.mid / 2);
    return false;
  });
  const a = keep(top, true).map(fresh), b = keep(low, false).map(fresh);
  if (!roots.length) return null;
  (power > 0 ? a : b).push(pow(sym(v), num(Math.abs(power))));
  return { rest: frac(mul([num(1), ...a]), mul([num(1), ...b])), roots };
}

/** ∫ (x² + 1)/(x⁴ + 1) dx is ∫ (1 + 1/x²)/((x − 1/x)² + 2) dx: with u = x − 1/x, ∫ 1/(u² + 2) du */
export function pairSub(e: Eq, T: Int, taken: string[] = []): Sub {
  const v = T.v, no = { move: { error: `Needs an inside made of ${v} − 1/${v} or ${v} + 1/${v}.` } };
  if (T.lo && T.hi && !(evaluate(T.lo, {}) >= 0)) return no;
  for (const s of [-1, 1] as const) {
    // x + 1/x turns round at 1, so it is one letter only on one side of it
    if (s > 0 && T.lo && T.hi && evaluate(T.lo, {}) < 1 && evaluate(T.hi, {}) > 1) continue;
    const u = newLetter(e, [v, ...taken]), slope = frac(add([pow(sym(v), num(2)), num(-s)]), pow(sym(v), num(2)));
    const out = rootsInPair(T.arg, v, s, u), f = out?.rest ?? T.arg;
    const parts = f.k === 'mul' ? f.factors : [f], plain = parts.filter(p => reduced(p)), odd = parts.filter(p => !reduced(p));
    const rest = reduced(frac(plain.length > 1 ? mul(plain.map(fresh)) : plain[0] ? fresh(plain[0]) : num(1), slope));
    const qs = rest && [rest, ...odd].map(p => symmetricIn(p, v, s, u));
    if (!qs || !qs.every(q => q)) continue;
    const all = [...qs, ...(out?.roots ?? [])] as Node[], Q = tidy(all.length === 1 ? all[0] : mul(all)), sign = s < 0 ? '−' : '+';
    const r = inNew(e, T, u, add([sym(v), s < 0 ? neg(frac(num(1), sym(v))) : frac(num(1), sym(v))]), Q, `${u} = ${v} ${sign} 1/${v}: ${v}² + 1/${v}² = ${u}² ${s < 0 ? '+' : '−'} 2`, 'u-substitution', !!out);
    if (!isErr(r.move)) return r;
  }
  return no;
}

/** ∫ 1/(x⁴ + 1) dx: half of (x² + 1)/(x⁴ + 1) less half of (x² − 1)/(x⁴ + 1), and each of those is one
 *  letter: the part of the inside that x → 1/x keeps, and the part it turns over */
export function pairSplit(e: Eq, T: Int): CheckedResult {
  const v = T.v, no = { error: `Its two halves under ${v} → 1/${v} are no simpler.` }, f = reduced(T.arg);
  // a bottom that reads the same from both ends, or the halves would only be bigger
  const low = f?.k === 'frac' ? polyOf(expandAll(f.den, newHints())) : null;
  if (T.lo || T.hi || !low || low.c.length < 5 || !inPair(low.c, 1)) return no;
  const other = frac(substitute(fresh(T.arg), v, frac(num(1), sym(v))), pow(sym(v), num(2)));
  const halves = [1, -1].map(s => reduced(frac(add([fresh(T.arg), s < 0 ? neg(fresh(other)) : fresh(other)]), num(2))));
  if (!halves.every(h => h && dependsOn(h, v) && !isErr(pairSub(eq(int(v, h), num(0)), int(v, h) as Int).move))) return no;
  return checked(e, { eq: replace(e, T.arg.id, add(halves as Node[])), label: `in two halves: what ${v} → 1/${v} keeps, and what it turns over`, hints: newHints(), factor: () => 1, select: null, rule: 'two halves' });
}

/* ---------- t = a root ---------- */

/** ∫ √(tan x) dx: t = √(tan x) gives x = tan⁻¹(t²), so no root is left */
export function rootSub(e: Eq, T: Int, taken: string[] = []): Sub {
  const v = T.v, roots: { G: Node; n: number }[] = [];
  walk(T.arg, n => {
    const r = n.k === 'sqrt' ? { G: n.arg, n: 2 } : n.k === 'pow' && n.exp.k === 'frac' && n.exp.den.k === 'num' && n.exp.num.k === 'num' ? { G: n.base, n: n.exp.den.v } : null;
    if (r && dependsOn(r.G, v) && !roots.some(o => key(o.G) === key(r.G) && o.n === r.n)) roots.push(r);
  });
  // the outermost first: √(1 + √x) takes √x with it
  for (const { G, n } of roots.sort((a, b) => toText(b.G).length - toText(a.G).length)) {
    const t = newLetter(e, [v, ...taken]), tn = pow(sym(t), num(n)), steps = isolate(eq(tn, fresh(G)), v);
    if (!Array.isArray(steps) || !steps.length) continue;
    const end = steps[steps.length - 1].eq;
    if (solvedFor(end) !== v || splitCases(end, v)) continue;
    const X = end.lhs.k === 'sym' && end.lhs.name === v ? end.rhs : end.lhs, dX = derivative(X, t);
    if (!dX) continue;
    const put = (m: Node): Node => {
      if (key(m) === key(G)) return fresh(tn);
      if (m.k === 'sqrt' && n === 2 && key(m.arg) === key(G)) return sym(t);
      if (m.k === 'pow' && key(m.base) === key(G) && m.exp.k === 'frac') return pow(sym(t), tidy(mul([num(n), fresh(m.exp)])));
      const ks = children(m);
      return ks.length ? withChildren(m, ks.map(put)) : m;
    };
    const f = tidy(mul([substitute(put(fresh(T.arg)), v, X), dX])), Q = reduced(f) ?? f;
    if (hasAnyRoot(Q) || dependsOn(Q, v) || toText(Q).length > 160) continue;
    const g = n === 2 ? ({ k: 'sqrt', id: tn.id, arg: fresh(G) }) as Node : pow(fresh(G), frac(num(1), num(n)));
    const r = inNew(e, T, t, g, Q, `${t} = ${toText(g)}, so ${v} = ${toText(X)}`, 'root substitution');
    if (!isErr(r.move)) return r;
  }
  return { move: { error: 'No root here that opens this way.' } };
}

/* ---------- the area read along the other axis ---------- */

/** ∫ₐᵇ y dx = [xy]ₐᵇ − ∫ x dy, with x as a function of y and dy from y(a) to y(b): ∫₀¹ (1 − x⁷)^(1/3) dx
 *  is ∫₀¹ (1 − y³)^(1/7) dy. as: the letter for y */
export function otherAxis(e: Eq, T: Int, as?: string): CheckedResult {
  if (!T.lo || !T.hi) return { error: 'Reading the area along the other axis needs two bounds.' };
  const v = T.v, y = as ?? (v === 'y' || symbols(e).includes('y') ? newLetter(e, [v]) : 'y');
  // 0/0 at an end: v sits in both parts of it, and nothing undoes that (asked first, for it is quick to see)
  const others = Object.fromEntries(symbols(T).filter(s => s !== v && !(s in CONSTS)).map((s, i) => [s, 1.37 + i * 0.61]));
  if ([T.lo, T.hi].some(b => Number.isNaN(evaluate(T.arg, { ...others, [v]: evaluate(b!, others) })))) return { error: `${v} can’t be written as one function of the height.` };
  const steps = dependsOn(T.arg, v) ? isolate(eq(sym('⟦y⟧'), fresh(T.arg)), v) : [], end = Array.isArray(steps) ? steps[steps.length - 1]?.eq : null;
  if (!end || solvedFor(end) !== v || splitCases(end, v)) return { error: `${v} can’t be written as one function of the height.` };
  const X = substitute(end.lhs.k === 'sym' && end.lhs.name === v ? end.rhs : end.lhs, '⟦y⟧', sym(y)), at = (b: Node) => landing(T.arg, T, b, b === T.lo ? T.hi! : T.lo!);
  const [ya, yb] = [at(T.lo), at(T.hi)], corners = tidy(add([mul([fresh(T.hi), fresh(yb)]), neg(mul([fresh(T.lo), fresh(ya)]))]));
  const down = evaluate(ya, {}) > evaluate(yb, {}), under = down ? int(y, tidy(X), yb, ya) : neg(int(y, tidy(X), ya, yb)), next = tidy(add([corners, under]));
  return checked(e, { eq: replace(e, T.id, next), label: `read along the other axis: ${v} as a function of the height`, hints: newHints(), factor: () => 1, select: null, rule: 'other axis' });
}

/** two integrals that are one area read along two axes, so they cancel or add up */
export function sameArea(e: Eq, T: Int): CheckedResult | null {
  const others: Int[] = [];
  walk(e, n => { if (n.k === 'int' && n.id !== T.id && n.lo && n.hi) others.push(n); });
  for (const o of others) {
    const r = otherAxis(e, T, o.v);
    if (isErr(r)) continue;
    // the minus in front, so the two can meet
    const minus = tidy(neg(fresh(o.arg))), out = { ...fresh(o), arg: minus }, met = tidy(toText(minus).length < toText(o.arg).length ? replace(r.eq, o.id, neg(out)) : r.eq) as Eq;
    let left = 0;
    walk(met, n => { if (n.k === 'int') left++; });
    if (left <= others.length) return checked(e, { eq: met, label: 'one area, read along two axes', hints: newHints(), factor: () => 1, select: null, rule: 'other axis' });
  }
  return null;
}

/* ---------- u = A/B ---------- */

/** x for x², ln x for (ln x)², 2eˣ for 4e^(2x); null when it isn't a square */
function squareRoot(n: Node): Node | null {
  if (n.k === 'num') { const r = Math.sqrt(n.v); return Number.isInteger(r) ? num(r) : null; }
  if (n.k === 'mul') { const rs = n.factors.map(squareRoot); return rs.every(r => r) ? mul(rs as Node[]) : null; }
  if (n.k !== 'pow') return null;
  if (n.exp.k === 'num') return n.exp.v > 0 && n.exp.v % 2 === 0 ? (n.exp.v === 2 ? fresh(n.base) : pow(fresh(n.base), num(n.exp.v / 2))) : null;
  return n.base.k === 'sym' && n.base.name === 'e' ? pow(fresh(n.base), tidy(frac(fresh(n.exp), num(2)))) : null;
}

/** ∫ (1 − ln x)/(x² + ln² x) dx: over x², the top is the derivative of ln x/x and the bottom 1 + (ln x/x)² */
export function quotientSub(e: Eq, T: Int, taken: string[] = []): Sub {
  const v = T.v, no = { move: { error: 'No bottom A² + B² whose A/B has the top as its derivative.' } };
  const D = T.arg.k === 'frac' ? T.arg.den : null, two = D?.k === 'add' && D.terms.length === 2 ? D.terms.map(squareRoot) : null;
  if (!two || !two.every(r => r && dependsOn(r, v))) return no;
  // either way up works; the one that starts from 1/(1 + u²) and has numbers for its ends reads better
  let best: Sub | null = null;
  for (const [A, B] of [two, [two[1], two[0]]] as [Node, Node][]) {
    const g = frac(fresh(A), fresh(B)), dg = derivative(g, v), u = newLetter(e, [v, ...taken]);
    if (!dg) continue;
    const c = [0.7, 1.3, 2.9, 4.1].map(x => evaluate(T.arg, { [v]: x }) * (1 + evaluate(g, { [v]: x }) ** 2) / evaluate(dg, { [v]: x }));
    const C = Number.isFinite(c[0]) && c.every(x => Math.abs(x - c[0]) < 1e-9 * (1 + Math.abs(x))) ? ratNode(c[0]) : null;
    if (!C) continue;
    const r = inNew(e, T, u, g, tidy(frac(C, add([num(1), pow(sym(u), num(2))]))), `÷ ${toText(pow(fresh(B), num(2)))} above and below: ${u} = ${toText(g)}`, 'u-substitution');
    if (isErr(r.move)) continue;
    if (evaluate(C, {}) > 0 && !symbols(r.move.eq).includes('∞')) return r;
    best ??= r;
  }
  return best ?? no;
}
