// ∫∫ over a region: the same region cut the other way (dx dy for dy dx), and cut into rings and wedges (r dr dθ). Pure.
// Which u belong to a w is read off the region by trying, and each end of what is found is then named: a bound, or
// a curve undone. The numbers check what comes out, like any move.
import { Env, Eq, Int, Node, add, dOf, eq, evaluate, frac, fn, int, key, mul, neg, num, pow, replace, sqrt, sym, symbols, walk, withChildren, children, find, findPath, CONSTS, LETS } from './ast';
import { apartFrom } from './dummy';
import { comesOut } from './nested';
import { ungroup } from './select';
import { dependsOn, substitute } from './calculus';
import { compile } from './compile';
import { ratNode } from './integrate';
import { isolate, quadraticFormula, splitCases } from './isolate';
import { CheckedResult, checked, isErr, solvedFor } from './moves';
import { oneInside } from './polytools';
import { expandAll, polyOf } from './rewrite';
import { newHints } from './simplify';
import { fresh, isInf, isNum, openPowers, tidy } from './small';
import { gcd } from './terms';

/** ∫ₐᵇ ∫_g^h f dw du: u runs from a to b, and w from g(u) to h(u) */
export interface Region { T: Int; S: Int; u: string; w: string; a: Node; b: Node; g: Node; h: Node; f: Node; given: Env }

const PLANE = ['x', 'y'];
/** each piece as it is the first time it is written, so it is seen to move there, and a copy after that */
const once = () => { const seen = new Set<Node>(); return (n: Node) => (seen.has(n) ? fresh(n) : (seen.add(n), n)); };
const times = (ns: Node[]) => (ns.length > 1 ? mul(ns) : ns[0] ?? num(1));

/** the pair of integrals the aim is on or in, else the first pair there is. held: the aim is the inner (or outer) one of it */
export function regionOf(e: Eq, sel: string | null = null, held?: 'inner' | 'outer'): Region | null {
  const pairs: Region[] = [];
  walk(e, T => {
    if (T.k !== 'int' || !T.lo || !T.hi || dOf(T)) return;
    const fs = T.arg.k === 'mul' ? T.arg.factors : [T.arg], S = fs.find((f): f is Int => f.k === 'int');
    if (!S?.lo || !S.hi || dOf(S) || S.v === T.v || fs.some(f => f !== S && dependsOn(f, S.v))) return;
    const letters = symbols(T).filter(s => s !== T.v && s !== S.v && !(s in CONSTS));
    pairs.push({ T, S, u: T.v, w: S.v, a: T.lo, b: T.hi, g: S.lo, h: S.hi, f: tidy(times([...fs.filter(f => f !== S), ...(S.arg.k === 'mul' ? S.arg.factors : [S.arg])])), given: Object.fromEntries(letters.map((l, i) => [l, 1.3 + 0.4 * i])) });
  });
  if (held) return pairs.find(R => (held === 'inner' ? R.S : R.T).id === sel) ?? null;
  let hit: Region | undefined;
  if (sel && sel !== 'eq') { const on = (R: Region) => { let f = false; walk(R.T, n => { if (n.id === sel) f = true; }); return f; }; hit = [...pairs].reverse().find(on); }
  return hit ?? pairs[0] ?? null;
}

/* ---------- reading the region by numbers ---------- */

/** 0 … 1 onto a … b, which may be endless */
const onto = (a: number, b: number) => (s: number) => (Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * s : Number.isFinite(a) ? a + s / (1 - s) : Number.isFinite(b) ? b - (1 - s) / s : Math.tan(Math.PI * (s - 0.5)));
const N = 160, EDGE = 1e-9, STEPS = Array.from({ length: N + 1 }, (_, k) => (k === 0 ? EDGE : k === N ? 1 - EDGE : (k + 0.37) / N));
const HUGE = 1e7;

/** where it holds along a … b: from, to, for each stretch */
function runs(a: number, b: number, holds: (x: number) => boolean): [number, number][] {
  const at = onto(a, b), out: [number, number][] = [];
  const edge = (s: number, t: number) => { for (let k = 0; k < 44; k++) { const m = (s + t) / 2; if (holds(at(m)) === holds(at(s))) s = m; else t = m; } return at((s + t) / 2); };
  let from: number | null = null, was = false;
  STEPS.forEach((s, k) => {
    const is = holds(at(s));
    if (is && !was) from = k ? edge(STEPS[k - 1], s) : a;
    if (!is && was) out.push([from!, edge(STEPS[k - 1], s)]);
    was = is;
  });
  if (was) out.push([from!, b]);
  return out;
}

const near = (x: number, y: number, by = 1e-5) => x === y || Math.abs(x - y) <= by * (1 + Math.abs(y));
/** x as one of these, or as a fraction */
function exactly(x: number, known: Node[], given: Env): Node | null {
  if (Math.abs(x) > HUGE) return x > 0 ? sym('∞') : neg(sym('∞'));
  const of = known.map(n => ({ n, off: Math.abs(evaluate(n, given) - x) })).filter(k => k.off <= 1e-4 * (1 + Math.abs(x))).sort((p, q) => p.off - q.off)[0];
  if (of) return fresh(of.n);
  const r = Math.round(x * 5040) / 5040;
  return near(x, r, 1e-6) ? ratNode(r) : null;
}
/** the stretches of c … d over which what() stays the same, with what it is there. ends: looked at close to c and d too */
function stretches<W extends { name: string }>(c: number, d: number, what: (x: number) => W | null, ends = false): { from: number; to: number; is: W }[] | null {
  const at = onto(c, d), M = 44, xs = [...(ends ? [1e-6] : []), ...Array.from({ length: M }, (_, k) => (k + 0.41) / M), ...(ends ? [1 - 1e-6] : [])], got = xs.map(s => what(at(s)));
  if (got.some(g => !g)) return null;
  const out: { from: number; to: number; is: W }[] = [];
  got.forEach((g, k) => {
    const last = out[out.length - 1];
    if (last?.is.name === g!.name) return;
    let from = c;
    if (last) { let s = xs[k - 1], t = xs[k]; for (let i = 0; i < 40; i++) { const m = (s + t) / 2; if (what(at(m))?.name === last.is.name) s = m; else t = m; } from = last.to = at((s + t) / 2); }
    out.push({ from, to: d, is: g! });
  });
  return out;
}

/** √(4 − 4y²) as 2√(1 − y²): the square every coefficient shares, in front */
function squareOut(n: Node): Node {
  const k = children(n).length ? withChildren(n, children(n).map(squareOut)) : n, P = k.k === 'sqrt' ? polyOf(k.arg) : null;
  if (!P || !P.c.every(c => c.q === 1)) return k;
  const g = P.c.reduce((a, c) => gcd(a, Math.abs(c.p)), 0);
  let s = 1; for (let q = 2; q * q <= g; q++) if (g % (q * q) === 0) s = q;
  return s > 1 ? mul([num(s), sqrt(tidy(expandAll(frac((k as { arg: Node }).arg, num(s * s)), newHints())))]) : k;
}
/** every u with g(u) = w, each as a formula in w */
function undone(g: Node, u: string, w: string): Node[] {
  const from = (e: Eq, left: number): Node[] => {
    if (solvedFor(e) === u) return [e.lhs.k === 'sym' && e.lhs.name === u ? e.rhs : e.lhs];
    if (!left) return [];
    const S = isolate(e, u), end = Array.isArray(S) && S.length ? S[S.length - 1].eq : e;
    if (solvedFor(end) === u) return from(end, 0);
    const c = splitCases(end, u) ?? quadraticFormula(end, u);
    return 'error' in c ? [] : [c.first.eq, ...c.rest].flatMap(x => from(x, left - 1));
  };
  return from(eq(sym(w), fresh(g)), 3).map(n => tidy(squareOut(tidy(n))));
}

/** the highest or lowest a curve gets, where it levels off between the ends */
function turnsAt(g: Node, u: string, a: number, b: number, given: Env): Node[] {
  const f = compile(g, [u], given), at = onto(a, b), out: Node[] = [];
  for (let k = 2; k <= N - 2; k++) {
    const [x, y, z] = [STEPS[k - 1], STEPS[k], STEPS[k + 1]].map(s => f(at(s)));
    if ((y - x) * (z - y) > 0 || ![x, y, z].every(Number.isFinite)) continue;
    let [l, r] = [STEPS[k - 1], STEPS[k + 1]]; const up = y >= x ? 1 : -1;
    for (let i = 0; i < 60; i++) { const p = l + (r - l) / 3, q = r - (r - l) / 3; if (up * f(at(p)) < up * f(at(q))) l = p; else r = q; }
    const q = Math.round(at((l + r) / 2) * 120) / 120, n = near(at((l + r) / 2), q, 1e-5) ? ratNode(q) : null;
    if (n) out.push(n);
  }
  return out;
}

interface Read { a: number; b: number; g: (u: number) => number; h: (u: number) => number; inside: (u: number, w: number) => boolean; values: Node[] }
/** the region as numbers, and the values its corners and turns have, written out */
function read(R: Region): Read | null {
  const [a, b] = [R.a, R.b].map(n => evaluate(n, R.given)), g = compile(R.g, [R.u], R.given), h = compile(R.h, [R.u], R.given);
  if (!(a < b) || dependsOn(R.a, R.w) || dependsOn(R.b, R.w)) return null;
  const at = onto(a, b), mids = [0.21, 0.5, 0.83].map(at);
  if (!mids.every(u => g(u) <= h(u))) return null;
  const places = [R.a, R.b, num(0), tidy(frac(add([fresh(R.a), fresh(R.b)]), num(2))), ...[R.g, R.h].flatMap(c => (dependsOn(c, R.u) ? turnsAt(c, R.u, a, b, R.given) : []))].filter(p => { const x = evaluate(p, R.given); return Number.isFinite(x) && x >= a - 1e-9 && x <= b + 1e-9; });
  const values = [R.g, R.h].flatMap(c => (dependsOn(c, R.u) ? places.map(p => tidy(substitute(fresh(c), R.u, p))) : [c])).filter(n => Number.isFinite(evaluate(n, R.given)));
  return { a, b, g, h, inside: (u, w) => u >= a && u <= b && w >= g(u) && w <= h(u), values: [...values, R.a, R.b].filter(n => !isInf(n)).map(n => above0(n, R)) };
}

/** |R| is R, for a radius */
const above0 = (n: Node, R: Region): Node => (n.k === 'fn' && n.name === 'abs' && n.arg.k === 'sym' && n.arg.name in R.given ? n.arg : children(n).length ? withChildren(n, children(n).map(c => above0(c, R))) : n);
const positive = (R: Region) => Object.keys(R.given).map(l => `${l} > 0`);
/** the integral before and after, at a few sizes of whatever other letters it has */
const measured = (T: Node, to: Node, R: Region) => (): [number, number][] => (Object.keys(R.given).length ? [1, 1.7, 0.6] : [1]).map(k => { const env = Object.fromEntries(Object.entries(R.given).map(([l, x]) => [l, x * k])); return [evaluate(to, env), evaluate(T, env)]; });

/* ---------- the other order ---------- */

/** ∫ₐᵇ ∫_g^h f dw du as ∫∫ f du dw over the same region, in one piece or two */
export function otherOrder(e: Eq, sel: string | null = null, held?: 'inner' | 'outer'): CheckedResult {
  const R = regionOf(e, sel, held);
  if (!R) return { error: 'The other order needs two integrals with bounds, one inside the other.' };
  // (each ∫ goes with its letter)
  const { u, w } = R, put = once(), ofW = R.S.id, ofU = R.T.id, plain = !dependsOn(R.g, u) && !dependsOn(R.h, u), done = (next: Node) =>
    checked(e, { eq: replace(e, R.T.id, next), label: `the other order: ${u} first, then ${w}`, hints: newHints(), factor: () => 1, select: null, rule: 'other order', conditions: positive(R), check: measured(R.T, next, R) });
  if (plain) return done(int(w, int(u, R.f, R.a, R.b, ofU), R.g, R.h, ofW));
  const M = read(R);
  if (!M) return { error: `The region is only cut the other way when ${u} runs up and ${w} stays between two curves.` };
  const ends: Node[] = [R.a, R.b, ...[R.g, R.h].flatMap(c => (dependsOn(c, u) ? undone(c, u, w) : []))], at = ends.map(n => compile(n, [w], R.given));
  const named = (x: number, y: number) => {
    if (Math.abs(x) > HUGE) return x > 0 ? 1 : 0;
    const off = at.map(f => Math.abs(f(y) - x)).map(d => (Number.isNaN(d) ? Infinity : d)), k = off.indexOf(Math.min(...off));
    return near(at[k](y), x) ? k : -1;
  };
  const across = (y: number) => {
    const rs = runs(M.a, M.b, x => M.inside(x, y)).filter(([l, r]) => r - l > 1e-7 || r > HUGE).map(([l, r]) => [named(l, y), named(r, y)]);
    return rs.length && rs.every(([l, r]) => l >= 0 && r >= 0) ? { name: rs.join(';'), rs } : null;
  };
  // how low and how high it reaches
  const ys = [...STEPS.map(onto(M.a, M.b)), M.a, M.b].filter(Number.isFinite), wide = (n: number) => (Math.abs(n) > 1e6 ? Math.sign(n) * Infinity : n), low = exactly(wide(Math.min(...ys.map(M.g).filter(y => !Number.isNaN(y)))), M.values, R.given), high = exactly(wide(Math.max(...ys.map(M.h).filter(y => !Number.isNaN(y)))), M.values, R.given);
  const cut = low && high ? stretches(evaluate(low, R.given), evaluate(high, R.given), across) : null;
  const corners = cut?.slice(1).map(s => exactly(s.from, M.values, R.given));
  if (!cut || !low || !high || !corners!.every(c => c)) return { error: `For a given ${w}, I can’t write where ${u} starts and stops.` };
  const levels = [low, ...(corners as Node[]), high];
  const parts = cut.flatMap((s, i) => s.is.rs.map(([l, r]) => int(w, int(u, put(R.f), put(ends[l]), put(ends[r]), i ? undefined : ofU), fresh(levels[i]), fresh(levels[i + 1]), i ? undefined : ofW)));
  if (parts.length > 3) return { error: 'Cut the other way this region falls into more than three pieces.' };
  return done(parts.length > 1 ? add(parts) : parts[0]);
}

/* ---------- two ∫ as one ∫∫ ---------- */

type Ends = Int & { lo: Node; hi: Node };
const definite = (n: Node): n is Ends => n.k === 'int' && !!n.lo && !!n.hi && !dOf(n);
/** f(x) and g(y) under one ∫∫: two powers of e are one, as x² + y² is what the next step sees */
function together(f: Node, g: Node): Node {
  const up = (n: Node) => (n.k === 'pow' && n.base.k === 'sym' && n.base.name === 'e' ? n.exp : null), a = up(f), b = up(g);
  if (!a || !b) return mul([f, g].flatMap(n => (n.k === 'mul' ? n.factors : [n])));
  const minus = [a, b].every(n => n.k === 'neg'), of = (n: Node) => (minus && n.k === 'neg' ? n.arg : n);
  const sum = add([a, b].flatMap(n => { const m = of(n); return m.k === 'add' ? m.terms : [m]; }));
  return pow((f as Extract<Node, { k: 'pow' }>).base, minus ? neg(sum) : sum);
}
/** ∫ f dx · ∫ g dy as ∫∫ f g dx dy */
function oneOf(A: Ends, B: Ends): Int {
  const C = apartFrom(B, [A]);
  return int(C.v, int(A.v, together(A.arg, C.arg), A.lo, A.hi, A.id), C.lo!, C.hi!, C.id);
}
/** two integrals multiplied, or one squared, as one ∫∫ over the plane: ∫ f dx ∫ g dy, and (∫ f dx)² with the
 *  second one's x called y */
export function asOne(e: Eq, sel: string | null = null): CheckedResult {
  const at: { id: string; next: () => Node }[] = [], path = new Set((sel && sel !== 'eq' && findPath(e, sel)) || []);
  walk(e, n => {
    if (n.k === 'pow' && definite(n.base) && isNum(n.exp, 2)) { const I = n.base; at.push({ id: n.id, next: () => oneOf(I, fresh(I) as Ends) }); }
    if (n.k !== 'mul') return;
    const two = n.factors.filter(definite), [A, B] = two.length > 2 && two.some(f => path.has(f)) ? [two.find(f => path.has(f))!, two.find(f => !path.has(f))!] : two;
    if (A && B) at.push({ id: n.id, next: () => { const rest = n.factors.flatMap(f => (f === B ? [] : [f === A ? oneOf(A, B) : f])); return rest.length > 1 ? mul(rest, n.id) : rest[0]; } });
  });
  const hit = at.find(a => [...path].some(n => n.id === a.id)) ?? at[0];
  if (!hit) return { error: 'This needs two integrals with ends, multiplied, or one squared.' };
  const next = hit.next();
  return checked(e, { eq: replace(e, hit.id, next) as Eq, label: 'as one ∫∫', hints: newHints(), factor: () => 1, select: next.id, rule: 'one double integral' });
}
/** one ∫∫ as one ∫ times the other, when nothing in it holds both letters: ∫∫ f(x) g(y) dy dx */
export function asTwo(e: Eq, sel: string | null = null): CheckedResult {
  const R = regionOf(e, sel), rest = R ? (R.T.arg.k === 'mul' ? R.T.arg.factors.filter(f => f !== R.S) : []) : [];
  const out = R ? comesOut(R.T, R.S, rest.length ? times(rest) : null, false) : null;
  if (!R || !out || 'error' in out || out.node.k !== 'mul') return { error: 'Something in it holds both letters, or one end holds the other letter.' };
  return checked(e, { eq: ungroup(replace(e, R.T.id, out.node) as Eq), label: 'one ∫ times the other', hints: newHints(), factor: () => 1, select: R.S.id, rule: 'two integrals' });
}
/** ∫ e^(−x²) dx as √ of its square, which is one ∫∫ that goes round: the way in when the ∫ has no formula. Only
 *  where polar works it out */
export function squaredUp(e: Eq, sel: string | null): CheckedResult {
  const T = sel ? find(e, sel) : null;
  if (!T || !definite(T) || !(evaluate(T, {}) > 0)) return { error: 'This needs an integral with ends, worth more than 0.' };
  const S = oneOf(T, fresh(T) as Ends);
  // (seen before anything is worked out: f(x) f(y) has to go by x² + y² alone)
  if (S.k !== 'int' || S.arg.k !== 'int' || dependsOn(inPolar(S.arg.arg, [S.arg.v, S.v], 'r', 'θ'), 'θ') || !polarFits(toPolar(eq(fresh(S), num(0), 'expr')))) return { error: 'Its square has no short name in r and θ.' };
  return checked(e, { eq: replace(e, T.id, sqrt(S)) as Eq, label: '√ of its square, as one ∫∫', hints: newHints(), factor: () => 1, select: S.id, rule: 'one double integral' });
}

/* ---------- rings and wedges ---------- */

/** an angle as a part of π, or tan⁻¹ of a slope */
function angle(t: number): Node | null {
  const k = Math.round((t * 12) / Math.PI);
  if (near(t, (k * Math.PI) / 12, 1e-4)) return tidy(frac(mul([num(k), sym('π')]), num(12)));
  const s = Math.tan(t), q = Math.round(s * 60) / 60, n = near(s, q, 1e-6) ? ratNode(q) : null, whole = Math.round((t - Math.atan(s)) / Math.PI);
  return n && tidy(add([fn('atan', n), mul([num(whole), sym('π')])]));
}
/** √(r²) is r, and so on: r is never below 0 */
function outOfRoots(n: Node, r: string): Node {
  const isR2 = (m: Node) => m.k === 'pow' && m.base.k === 'sym' && m.base.name === r && isNum(m.exp, 2);
  const go = (m: Node): Node => {
    const k = children(m).length ? withChildren(m, children(m).map(go)) : m;
    if (k.k === 'sqrt' && isR2(k.arg)) return sym(r);
    if (k.k === 'sqrt' && k.arg.k === 'mul' && k.arg.factors.some(isR2)) return mul([sym(r), sqrt(times(k.arg.factors.filter(f => !isR2(f))))]);
    if (k.k === 'pow' && isR2(k.base)) return pow(sym(r), tidy(mul([num(2), k.exp])));
    if (k.k === 'fn' && k.name === 'abs' && k.arg.k === 'sym' && k.arg.name === r) return k.arg;
    return k;
  };
  return go(n);
}
/** f(r cos θ, r sin θ), with every sin²θ + cos²θ put together */
export function inPolar(f: Node, [x, y]: string[], r: string, t: string): Node {
  // x and y as marks first, so that putting one in can't be read as the other
  const put = substitute(substitute(fresh(f), x, mul([sym(r), fn('cos', sym(t))])), y, mul([sym(r), fn('sin', sym(t))]));
  const settle = (n: Node): Node => { let m = tidy(n); for (let k = 0; k < 6; k++) { const o = oneInside(m); if (!o) break; m = tidy(o); } return m; };
  const opened = (n: Node): Node => {
    const k = children(n).length ? withChildren(n, children(n).map(opened)) : n;
    if (k.k !== 'add') return k;
    const o = settle(expandAll(k, newHints()));
    return key(o).length < key(k).length && !dependsOn(o, t) ? o : k;
  };
  return tidy(outOfRoots(tidy(opened(openPowers(settle(put)))), r));
}

/** the two letters of the plane, the one across first */
const flat = (R: Region) => ([R.u, R.w].every(l => PLANE.includes(l)) ? PLANE : [R.u, R.w].sort());
/** x² + y² called r² already (b): that r is the one to go on with */
const radiusOf = (R: Region) => symbols(R.f).find(l => { const is = LETS.get(l); return !!is && key(is) === key(sqrt(add(flat(R).map(c => pow(sym(c), num(2)))))); });

/** is a letter in some ∫∫ here the distance from 0, so that polar is what it asks for next */
export const isRadius = (e: Eq): boolean => { const R = regionOf(e); return !!R && !!radiusOf(R); };

interface Reach { name: string; from: Node; to: Node }
/** ∫∫ f dx dy as ∫∫ f r dr dθ, where the region is made of rings, wedges and straight sides */
export function toPolar(e: Eq, sel: string | null = null): CheckedResult {
  const as = regionOf(e, sel), yours = as && radiusOf(as);
  const R = as && yours ? regionOf(replace(e, as.T.id, substitute(as.T, yours, LETS.get(yours)!)) as Eq, as.T.id) : as, M = R && read(R);
  if (!R || !M) return { error: 'Polar needs two integrals with bounds over a region of the plane.' };
  const used = new Set(symbols(e)); walk(e, n => { if (n.k === 'int') used.add(n.v); });
  const free = (ls: string[]) => ls.find(l => !used.has(l));
  const [x, y] = flat(R), across = x === R.u;
  if (yours) used.delete(yours);
  const r = yours ?? free(['r', 'ρ', 's']), t = free(['θ', 'φ', 't']);
  if (!r || !t || used.has('θ') || used.has('r')) return { error: 'It is in polar form already.' };
  const inside = (p: number, q: number) => (across ? M.inside(p, q) : M.inside(q, p));
  const ray = (a: number) => runs(0, Infinity, l => inside(l * Math.cos(a), l * Math.sin(a))).filter(([p, q]) => q - p > 1e-6);
  // how far out the corners are: what a ring can be
  const far = (n: Node, m: Node) => above0(tidy(sqrt(add([pow(fresh(n), num(2)), pow(fresh(m), num(2))]))), R);
  const places = [R.a, R.b, num(0)].filter(p => !isInf(p) && Math.abs(evaluate(p, R.given)) < HUGE && evaluate(p, R.given) >= M.a - 1e-9 && evaluate(p, R.given) <= M.b + 1e-9);
  const rings = [num(0), ...[R.g, R.h].filter(c => !isInf(c)).flatMap(c => places.map(p => far(p, tidy(substitute(fresh(c), R.u, p)))))].filter(n => Number.isFinite(evaluate(n, R.given)));
  const sin = () => fn('sin', sym(t)), cos = () => fn('cos', sym(t));
  /** what the edge at this angle is, told by where it is a little further round too, or a little less */
  const edge = (a: number, end: 0 | 1): Node | null => edgeBy(a, end, 1e-3) ?? edgeBy(a, end, -1e-3);
  const edgeBy = (a: number, end: 0 | 1, o: number): Node | null => {
    const [p, q] = [ray(a)[0]?.[end], ray(a + o)[0]?.[end]];
    if (p === undefined || q === undefined) return null;
    if (p > HUGE) return q > HUGE ? sym('∞') : null;
    if (near(p, q, 1e-7)) return exactly(p, rings, R.given);
    // a circle through 0, or a straight side
    for (const [f, F] of [[Math.cos, cos], [Math.sin, sin]] as const) {
      if (near(p / f(a), q / f(a + o), 1e-7)) { const c = exactly(p / f(a), rings, R.given); return c && tidy(mul([c, F()])); }
      if (near(p * f(a), q * f(a + o), 1e-7)) { const c = exactly(p * f(a), [R.a, R.b, ...M.values], R.given); return c && tidy(frac(c, F())); }
    }
    return null;
  };
  const reach = (a: number): Reach | null => {
    const rs = ray(a);
    if (!rs.length) return { name: '', from: num(0), to: num(0) };
    const from = rs.length === 1 ? edge(a, 0) : null, to = from && edge(a, 1);
    return from && to ? { name: `${key(from)} ${key(to)}`, from, to } : null;
  };
  // once round, from a place outside the region if there is one, so a wedge isn't cut in two
  const empty = [Math.PI + 0.013, -Math.PI / 2 - 0.013, 1.5 * Math.PI + 0.011, 0.75 * Math.PI, -Math.PI / 4].find(a => !ray(a).length), start = empty === undefined ? 0 : empty > Math.PI ? empty - 2 * Math.PI : empty;
  const cut = stretches(start, start + 2 * Math.PI, reach, true)?.filter(s => s.is.name);
  if (!cut?.length || cut.length > 2) return { error: 'Seen from 0 this region has no short name in r and θ.' };
  const sides = cut.map(s => [angle(s.from), angle(s.to)]);
  if (!sides.every(([p, q]) => p && q)) return { error: 'Seen from 0 this region starts or stops at an angle with no name.' };
  const P = inPolar(R.f, [x, y], r, t), f = P.k === 'int' ? mul([sym(r), P]) : tidy(mul([sym(r), P]));
  const parts = cut.map((s, i) => int(t, int(r, i ? fresh(f) : f, fresh(s.is.from), fresh(s.is.to), i ? undefined : R.S.id), sides[i][0]!, sides[i][1]!, i ? undefined : R.T.id)), next = parts.length > 1 ? add(parts) : parts[0];
  return checked(e, { eq: replace(e, R.T.id, next), label: `polar: ${x} = ${r} cos(${t}), ${y} = ${r} sin(${t}), and d${x} d${y} = ${r} d${r} d${t}`, hints: newHints(), factor: () => 1, select: null, rule: 'polar', conditions: positive(R), check: measured(R.T, next, R) });
}

/** is polar worth showing: its answer has no θ left in it, or its region is a piece of a ring */
export const polarFits = (r: CheckedResult): boolean => {
  if (isErr(r)) return false;
  let fits = false;
  walk(r.eq, n => { if (n.k === 'int' && n.arg.k === 'int' && n.arg.hi) fits ||= !dependsOn(n.arg.arg, n.v) || (!dependsOn(n.arg.hi, n.v) && !isInf(n.arg.hi)); });
  return fits;
};
