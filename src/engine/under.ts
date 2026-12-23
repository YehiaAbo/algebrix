// The d of an integral is a place things go into and come out of, as on paper: x dx is ½ d(x²),
// cos x dx is d(sin x). A factor slid past the last one goes in as what it is the slope of, and lands
// as what is already written beside it when it can: 2x dx beside √(x² + 1) is d(x² + 1). So the inside
// shows itself, and by parts is the two trading places: ∫ f dg = fg − ∫ g df. Pure.
// It is held as the derivative it is (∫ f · d/dx(g) dx, that factor marked `under`), so every rule and
// check about integrals holds for it unchanged; only the drawing and the writing know it as d(g).
import { Eq, Int, Node, at, beside, dOf, evaluate, find, findPath, frac, key, mul, neg, num, replace, sym, symbols, under, walk } from './ast';
import { dependsOn, derivative, substitute } from './calculus';
import { prettyDerivative, plus } from './calcmoves';
import { endOf, finish, fresh, powersOf, quick, ratNode, withKids } from './integrate';
import { Checked, CheckedResult, MoveResult, checked, isErr, sampleIn } from './moves';
import { toText } from './print';
import { newHints } from './simplify';
import { isNum, tidy } from './small';

const one = () => 1;
const factors = (n: Node): Node[] => (n.k === 'mul' ? n.factors : [n]);

/** the same integral of f, against d(g) */
function against(T: Int, f: Node, g: Node): Int {
  if (g.k === 'sym' && g.name === T.v) return { ...T, arg: f };
  const D = under(T.v, g);
  return { ...T, arg: isNum(f, 1) ? D : mul([...factors(f), D], T.arg.k === 'mul' ? T.arg.id : undefined) };
}

/** c·g with every number and constant of n in c */
function lead(n: Node, v: string): { c: Node; g: Node } {
  if (n.k === 'neg') { const r = lead(n.arg, v); return { c: tidy(neg(r.c)), g: r.g }; }
  if (n.k === 'frac' && !dependsOn(n.den, v)) { const r = lead(n.num, v); return { c: tidy(frac(r.c, fresh(n.den))), g: r.g }; }
  if (n.k === 'mul') {
    const cs = n.factors.filter(f => !dependsOn(f, v)), vs = n.factors.filter(f => dependsOn(f, v));
    if (vs.length === 1 && cs.length) { const r = lead(vs[0], v); return { c: tidy(mul([...cs.map(fresh), r.c])), g: r.g }; }
  }
  return { c: num(1), g: n };
}

/** the values of n at a few points, its other letters held still */
const values = (n: Node, v: string) => [0.37, 0.71, 1.13, 1.57].map(x => { const env = Object.fromEntries(symbols(n).map((w, i) => [w, sampleIn(w, i)])); return evaluate(n, { ...env, [v]: x }); });

/** the piece already written in f that g dx is a number times the d of: the largest one */
function already(f: Node, slope: Node, v: string): { c: Node; g: Node } | null {
  const seen = new Set<string>(), all: Node[] = [];
  walk(f, n => { if (n.k !== 'eq' && n.k !== 'sym' && !(n.k === 'deriv' && n.under) && dependsOn(n, v) && !seen.has(key(n))) { seen.add(key(n)); all.push(n); } });
  all.sort((a, b) => key(b).length - key(a).length);
  const want = values(slope, v);
  for (const K of all) {
    const dK = derivative(K, v);
    if (!dK) continue;
    const r = values(dK, v).map((y, i) => want[i] / y).filter(Number.isFinite);
    if (r.length < 2 || Math.abs(r[0]) < 1e-12 || r.some(y => Math.abs(y - r[0]) > 1e-8 * Math.abs(r[0]))) continue;
    const exact = tidy(frac(fresh(slope), tidy(dK))), c = !dependsOn(exact, v) ? exact : ratNode(r[0]);
    if (c) return { c: fresh(c), g: fresh(K) };
  }
  return null;
}

/** what g is the slope of, against d(H) (H the letter itself for a plain dx) */
function inside(g: Node, H: Node | null, v: string): Node | null {
  if (!H) return (quick(g, v) ?? quick(tidy(g), v))?.F ?? null;
  // written in H alone, it is a rule in H; if not, back to x
  const t = 'τ', swap = (n: Node): Node => (key(n) === key(H) ? sym(t) : withKids(n, swap));
  let q = swap(fresh(g));
  if (dependsOn(q, v)) q = powersOf(q, H, v, t);
  const F = !dependsOn(q, v) ? (quick(q, t) ?? quick(tidy(q), t))?.F : null;
  if (F) return substitute(F, t, H);
  return quick(tidy(mul([fresh(g), derivative(H, v) ?? num(0)])), v)?.F ?? null;
}

/** the integral this piece is the last factor of (a whole top too: x/(x² + 1) dx), and what stays beside */
function lastIn(e: Eq, sel: string | null, far = false): { T: Int; g: Node; rest: Node; on: number } | null {
  const path = sel ? findPath(e, sel) ?? [] : [], i = path.map(n => n.k).lastIndexOf('int');
  if (i < 0) return null;
  const T = path[i] as Int, g = path[path.length - 1], D = dOf(T), all = factors(T.arg).filter(f => f !== D), k = far ? all.findIndex(f => f === g) : -1;
  const fs = k >= 0 ? [...all.slice(0, k), ...all.slice(k + 1), all[k]] : all, F = fs[fs.length - 1], on = k >= 0 ? all.length - 1 - k : 0;
  if (!F || g === T || !dependsOn(g, T.v) || path.length - i > 4) return null;
  const others = fs.slice(0, -1), join = (last: Node[]) => { const all = [...others, ...last]; return all.length === 0 ? num(1) : all.length === 1 ? all[0] : mul(all); };
  if (g === F || g === T.arg) return { T, g: g === F ? F : beside(T), rest: g === F ? join([]) : num(1), on };
  if (F.k === 'frac' && F.num === g && dependsOn(F.den, T.v)) return { T, g, rest: join([{ ...F, num: num(1) }]), on };
  return null;
}

/** a constant without its minus sign, and whether it had one */
function unsigned(c: Node): { minus: boolean; c: Node } {
  if (c.k === 'neg') return { minus: true, c: c.arg };
  if (c.k === 'num' && c.v < 0) return { minus: true, c: num(-c.v) };
  if (c.k === 'frac') { const t = unsigned(c.num); if (t.minus) return { minus: true, c: { ...c, num: t.c } }; }
  return { minus: false, c };
}
/** c in front of an integral, joining the product it stands in */
function inFront(e: Eq, T: Int, c: Node, to: Node): Eq {
  if (isNum(c, 1)) return replace(e, T.id, to);
  const host = findPath(e, T.id)!.slice(-2)[0], { minus, c: size } = unsigned(c);
  if (host.k === 'mul' && !minus) return replace(e, host.id, { ...host, factors: host.factors.flatMap(f => (f === T ? [c, to] : [f])) });
  const out = isNum(size, 1) ? to : mul([size, to]);
  return replace(e, T.id, minus ? neg(out) : out);
}

/** u named for what stands under a d: d(u) is du, the integral runs over u, and its ends are g's there.
 *  with: the insides, to compare at each x (∫ f(u) du against ∫ f(g) d(g)) */
export function plainD(e: Eq, u: string, g: Node): { eq: Eq; inside: [Node, Node][] } | null {
  const inside: [Node, Node][] = [];
  let next = e;
  walk(e, n => {
    const D = n.k === 'int' ? dOf(n) : null;
    if (n.k !== 'int' || !D || D.arg.k !== 'sym' || D.arg.name !== u) return;
    const f = beside(n), at = (b: Node) => endOf(g, n.v, b), dg = derivative(g, n.v) ?? num(NaN);
    next = replace(next, n.id, { ...n, v: u, arg: fresh(f), ...(n.lo && n.hi ? { lo: at(n.lo), hi: at(n.hi) } : {}) }) as Eq;
    if (!n.lo) inside.push([mul([substitute(fresh(f), u, g), dg]), substitute(fresh(n.arg), u, g)]);
  });
  return next === e ? null : { eq: next, inside };
}

/** how many places a factor is from the end, where Shift → takes it under the d */
export const placesFromD = (e: Eq, sel: string | null): number => lastIn(e, sel, true)?.on ?? 0;

/** Shift → on the last factor beside the d: it goes under it. Null when it isn't one. far: from any
 *  place in the product (C's card) */
export function goUnder(e: Eq, sel: string | null, far = false): MoveResult | null {
  const here = lastIn(e, sel, far);
  if (!here) {
    const n = sel ? find(e, sel) : null;
    return n?.k === 'deriv' && n.under ? { error: 'Nothing is further in than the d. Shift + ← brings it out again.' } : null;
  }
  const { T, g } = here, v = T.v, H = dOf(T)?.arg ?? null;
  const slope = H ? tidy(mul([fresh(g), derivative(H, v) ?? num(0)])) : g;
  let to = already(here.rest, slope, v);
  if (!to) { const F = inside(g, H, v); if (F) { const l = lead(F, v); to = { c: fresh(l.c), g: fresh(l.g) }; } }
  if (!to) return { error: `${toText(g)} is not the slope of anything short, so it can't go under the d. Another factor may (Shift + → takes it to the end first).` };
  // a number already beside it goes out with the one that comes: 2x dx, by x, is d(x²) and no ½ · 2
  let rest = here.rest, gone: Node[] = [];
  if (!isNum(to.c, 1)) {
    const consts = factors(rest).filter(f => !dependsOn(f, v)), left = factors(rest).filter(f => dependsOn(f, v));
    if (consts.length && !isNum(rest, 1)) { gone = consts; to.c = fresh(tidy(mul([...consts.map(fresh), to.c]))); rest = left.length === 0 ? num(1) : left.length === 1 ? left[0] : mul(left); }
  }
  const next = against(T, rest, to.g), D = dOf(next)!, h = newHints();
  h.absorbs.set(g.id, D ? D.arg.id : T.id);
  const { minus, c: size } = unsigned(to.c), [top, under] = size.k === 'frac' ? [size.num, `/${toText(size.den)}`] : [size, ''], c = `${minus ? '−' : ''}${isNum(top, 1) ? '' : `${toText(top)} `}`;
  // the same inside at every x is the whole check: the ends are as they were
  const was = T.arg, inner = next.arg, k = to.c;
  return {
    eq: inFront(e, T, to.c, next), label: `${toText(gone.length ? mul([...gone, g]) : g)} d${H ? `(${toText(H)})` : v} = ${c}d(${toText(to.g)})${under}`, hints: h, factor: one, select: D?.id ?? next.id, rule: 'under the d',
    check: env => { const at = { ...env, [v]: v in env ? env[v] : 0.73 }; return [[evaluate(k, at) * evaluate(inner, at), evaluate(was, at)]]; },
  };
}

/** C's card: the aimed factor under the d, or (aimed at none) the first that is the d of something written
 *  beside it, x dx beside cos(x²). Then it is the ∫ you go on with, not its d */
export function underD(e: Eq, sel: string | null): Checked | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) ?? [] : [];
  let T = path.filter((n): n is Int => n.k === 'int').pop() ?? null;
  if (!T) walk(e, n => { if (!T && n.k === 'int') T = n; });
  if (!T) return null;
  const I = T, g = path[path.length - 1], take = (n: Node) => { const r = goUnder(e, n.id, true), c = r && !isErr(r) ? checked(e, r) : null; return c && !isErr(c) ? c : null; };
  if (g && g !== I && g.k !== 'eq') { const r = take(g); if (r) return r; }
  for (const f of factors(beside(I)).flatMap(f => (f.k === 'frac' ? [f, f.num] : [f]))) {
    const here = lastIn(e, f.id, true), H = dOf(I)?.arg;
    if (here && already(here.rest, H ? tidy(mul([fresh(here.g), derivative(H, I.v) ?? num(0)])) : here.g, I.v)) { const r = take(f); if (r) return { ...r, select: null }; }
  }
  return null;
}

/** Shift ← on the d(…): what it is, worked out: d(x²) = 2x dx. Null when it isn't one */
export function comeOut(e: Eq, sel: string | null): MoveResult | null {
  const path = sel ? findPath(e, sel) ?? [] : [], D = path[path.length - 1], T = path.filter((n): n is Int => n.k === 'int').pop();
  if (D?.k !== 'deriv' || !D.under || !T) return null;
  const g = fresh(prettyDerivative(D.arg, T.v)), rest = beside(T), h = newHints();
  const arg = isNum(rest, 1) ? g : mul([...factors(rest), g], T.arg.id);
  h.absorbs.set(D.arg.id, g.id);
  return { eq: replace(e, T.id, { ...T, arg }), label: `d(${toText(D.arg)}) = ${toText(g)} d${T.v}`, hints: h, factor: one, select: g.id };
}

/** the integral against a d(…) that the aim is in, or the only one of a line that is one expression */
export function partsAt(e: Eq, sel: string | null): Int | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) ?? [] : [];
  const in_ = [...path].reverse().find((n): n is Int => n.k === 'int' && !!dOf(n));
  if (in_ || (e.rel !== 'expr' && path.length)) return in_ ?? null;
  const all: Int[] = [];
  walk(e, n => { if (n.k === 'int' && dOf(n)) all.push(n); });
  return e.rel === 'expr' && all.length === 1 ? all[0] : null;
}

/** x on an integral against d(g): the two trade places. ∫ f d(g) = f g − ∫ g d(f) */
export function trade(e: Eq, T: Int): MoveResult {
  const v = T.v, G = dOf(T)!.arg, f = beside(T);
  if (isNum(f, 1)) return { error: `There is nothing beside d(${toText(G)}) to trade with: s reads it off.` };
  const def = !!(T.lo && T.hi), { c, g } = lead(f, v);
  // both stay the pieces they are, crossing over; the product is a copy of the two
  const fs = factors(f), copy = fs.map(fresh), other = fresh(G), uv = mul([...copy, ...factors(other)]);
  const next = against(T, G, g.id === f.id ? f : g), h = newHints();
  fs.forEach((n, i) => h.flights.push({ from: n.id, to: copy[i].id }));
  h.flights.push({ from: G.id, to: other.id });
  const rest = isNum(c, 1) ? next : mul([c, next]);
  const out = plus(def ? at(v, uv, fresh(T.lo!), fresh(T.hi!)) : uv, neg(rest));
  return { eq: replace(e, T.id, out), label: 'by parts: ∫ u dv = uv − ∫ v du', hints: h, factor: one, select: next.id, rule: 'by parts' };
}

/** ∫ d(F), wherever the aim is on it or in it: the two undo each other */
export function loneD(e: Eq, sel: string | null): Int | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) ?? [] : [], lone = (n: Node): n is Int => n.k === 'int' && dOf(n) === n.arg;
  const on = path.filter(lone).pop();
  if (on || path.length) return on ?? null;
  let hit: Int | null = null;
  walk(e, n => { if (!hit && lone(n)) hit = n; });
  return hit;
}

/** ∫ f(g) d(g), read off in g: ∫ cos(x²) d(x²) = sin(x²). Null when what is beside isn't one rule in g */
export function readOff(e: Eq, T: Int): CheckedResult | null {
  const D = dOf(T);
  if (!D) return null;
  const v = T.v, t = 'u', H = D.arg, swap = (n: Node): Node => (key(n) === key(H) ? sym(t) : withKids(n, swap));
  let f = swap(fresh(beside(T)));
  if (dependsOn(f, v)) f = powersOf(f, H, v, t);
  if (dependsOn(f, v)) return null;
  const q = quick(f, t) ?? quick(tidy(f), t);
  if (!q) return null;
  const F = substitute(q.F, t, H);
  // the + C is there to be seen: the name of the step says only the rule and its u
  const label = isNum(beside(T), 1) ? `∫ d(${toText(H)}) = ${toText(H)}` : `${q.label}, u = ${toText(H)}`;
  return finish(e, T, T.lo && T.hi ? at(v, F, fresh(T.lo), fresh(T.hi)) : F, label, { label });
}
