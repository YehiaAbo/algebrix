// A field F(x, y) and a path through it: what F does along the path (∫ F·dr), a height f over it (∫ f ds), and the f whose
// gradient a field is. Pure.
import { Eq, Node, CONSTS, add, children, deriv, eq as mkEq, evaluate, fn, int, mul, neg, num, relOf, sym, symbols, vec, withChildren } from './ast';
import { entries, finishCalc, hasCalc } from './calcmoves';
import { dependsOn, derivative, substitute } from './calculus';
import { Curve, curveOf, vectorIn } from './curves';
import { toText } from './print';
import { fresh, isZero, openPowers, tidy } from './small';

const XYZ = ['x', 'y', 'z'];
const lone = (n: Node): Eq => mkEq(n, num(0), 'expr');
const letters = (n: Node) => symbols(n).filter(s => !(s in CONSTS));

/** a line that is a field: a vector for every place, made of x, y and z */
export function fieldIn(e: Eq): Node | null {
  const n = vectorIn(e);
  return n && !curveOf(e) && letters(n).some(v => XYZ.slice(0, entries(n)!.length).includes(v)) ? n : null;
}
/** a line that is a number for every place: x² + y, or f(x, y) = … */
function heightIn(e: Eq): Node | null {
  const n = relOf(e) === 'expr' ? e.lhs : relOf(e) === 'def' && e.lhs.k === 'call' && e.lhs.arg.k === 'vec' ? e.rhs : null;
  return n && !hasCalc(e) && !entries(n) && n.k !== 'mat' && XYZ.slice(0, 2).every(v => letters(n).includes(v)) ? n : null;
}
/** what another line can give a path in so many dimensions */
export function overPath(e: Eq, size: number): { field: boolean; n: Node } | null {
  const F = fieldIn(e), h = F ? null : heightIn(e), n = F ?? h;
  return n && (!F || entries(F)!.length === size) && !XYZ.slice(size).some(v => letters(n).includes(v)) ? { field: !!F, n } : null;
}

/** n where the path is: F(r(t)) */
export const onPath = (n: Node, C: Curve): Node => {
  const at = entries(C.r)!;
  // by marks first: a path may have an x of its own
  const marked = at.reduce<Node>((m, _, i) => substitute(m, XYZ[i], sym(`⟦${i}⟧`)), fresh(n));
  return written(tidy(openPowers(at.reduce<Node>((m, x, i) => substitute(m, `⟦${i}⟧`, x), marked))));
};
/** products as they are written: t sin t, not sin t t */
function written(n: Node): Node {
  const m = withChildren(n, children(n).map(written)), rank = (f: Node): number => (f.k === 'num' ? 0 : f.k === 'sym' ? 1 : f.k === 'pow' ? rank(f.base) : f.k === 'fn' && f.name !== 'abs' ? 3 : 2);
  return m.k === 'mul' && !m.factors.some(f => f.k === 'vec' || f.k === 'mat') ? { ...m, factors: m.factors.map((f, i) => ({ f, i })).sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i).map(x => x.f) } : m;
}
/** F along the path, from a to b, piece by piece the way it goes: ∫ F(r(t))·r′(t) dt. f instead: ∫ f |r′(t)| dt */
export function alongPath(on: { field: boolean; n: Node }, C: Curve, a: Node, b: Node): Eq {
  const v = deriv(C.v, fresh(C.r)), here = onPath(on.n, C);
  return lone(int(C.v, on.field ? mul([here, v]) : mul([here, fn('abs', v)]), a, b));
}

/** a path and where it starts and stops, typed: cos t, sin t, 0, 2π */
export function pathTyped(ns: Node[], size: number): { C: Curve; a: Node; b: Node } | { error: string } {
  const C = ns.length === size + 2 ? curveOf(lone(vec(ns.slice(0, size)))) : null;
  return C ? { C, a: ns[size], b: ns[size + 1] } : { error: `${size} for the path, then from and to: ${size === 2 ? 'cos t, sin t' : 'cos t, sin t, t'}, 0, 2π.` };
}
/** a field and where along the path, typed: −y, x, 0, 2π */
export function fieldTyped(ns: Node[], size: number): { F: Node; a: Node; b: Node } | { error: string } {
  const F = ns.length === size + 2 ? vec(ns.slice(0, size)) : null;
  return F && letters(F).every(l => XYZ.includes(l)) ? { F, a: ns[size], b: ns[size + 1] } : { error: `${size} for the field, then from and to: ${size === 2 ? '−y, x' : 'y, z, x'}, 0, 2π.` };
}

/** an antiderivative without its constant */
function backFrom(n: Node, v: string): Node | null {
  if (isZero(n)) return n;
  const f = finishCalc(lone(int(v, fresh(n)))), end = f.steps[f.steps.length - 1]?.eq.lhs, own = letters(n);
  if (f.stuck || !end || hasCalc(lone(end))) return null;
  const terms = (end.k === 'add' ? end.terms : [end]).filter(t => !(t.k === 'sym' && !own.includes(t.name) && t.name !== v && !(t.name in CONSTS)));
  return terms.length ? tidy(terms.length > 1 ? add(terms) : terms[0]) : num(0);
}
/** f with ∇f = F, found a letter at a time, or why there is none */
export function potential(F: Node): Eq | { error: string } {
  const P = entries(F)!, names = XYZ.slice(0, P.length), slope = (n: Node, v: string) => tidy(derivative(n, v) ?? num(NaN));
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const off = tidy(add([slope(P[j], names[i]), neg(slope(P[i], names[j]))]));
    if (!isZero(off) && !zeroAll(off)) return { error: `This field turns: ∂/∂${names[i]} of ${toText(P[j])} less ∂/∂${names[j]} of ${toText(P[i])} is ${toText(off)}, not 0, so it is no gradient.` };
  }
  let f: Node = num(0);
  for (const [i, v] of names.entries()) {
    const left = tidy(add([fresh(P[i]), neg(slope(f, v))]));
    if (names.slice(0, i).some(w => dependsOn(left, w)) && !zeroAll(left)) return { error: `I can’t take ${toText(left)} apart in ${v}.` };
    const more = zeroAll(left) ? num(0) : backFrom(left, v);
    if (!more) return { error: `${toText(left)} has no antiderivative in ${v} that I can write.` };
    f = tidy(add([f, more]));
  }
  const near = [[0.7, 1.3, 0.4], [1.9, 0.6, 1.1], [0.3, 2.2, 1.7]].map(p => Object.fromEntries([...letters(F).filter(l => !names.includes(l)).map((l, i) => [l, 1.2 + i]), ...names.map((v, i) => [v, p[i]])]));
  const right = near.every(env => names.every((v, i) => { const [x, y] = [evaluate(slope(f, v), env), evaluate(P[i], env)]; return !Number.isFinite(y) || Math.abs(x - y) < 1e-7 * (1 + Math.abs(y)); }));
  return right ? lone(f) : { error: 'What I found does not give the field back.' };
}
/** 0 everywhere it was tried, though it doesn't look it */
const zeroAll = (n: Node) => { const ls = letters(n); return [0.7, 1.9, 1.2].every((k, j) => { const x = evaluate(n, Object.fromEntries(ls.map((l, i) => [l, k + 0.31 * i * (j + 1)]))); return Math.abs(x) < 1e-9; }); };
