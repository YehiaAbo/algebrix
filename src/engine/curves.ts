// A vector with one letter running in it is a path: its velocity, its speed, the way it is going, how long it is, the
// line that touches it, how sharply it bends. And two arrows side by side: the angle between them and the shadow of one
// on the other. Each is a line to work on, with the work still to do in it. Pure.
import { CONSTS, DEFS, Eq, Node, add, cloneFresh, cross, deriv, eq, evaluate, fn, frac, int, mul, num, pow, relOf, sym, symbols, vec } from './ast';
import { derivative, substitute } from './calculus';
import { entries, hasCalc } from './calcmoves';
import { withUnits } from './letters';
import { newHints, simplify } from './simplify';
import { isNum, isZero } from './small';
import { byEntries } from './vectors';

/** r: where it is, going by v. vel: its velocity, when that is what the line says; order: how many times r was differentiated */
export interface Curve { v: string; r: Node; vel: Node | null; order: number }

/** letters that say how big something is, not where it is: a, b, k, R, x_0 */
const held = (w: string) => /^[a-dghkmnpqrA-Z]$|_/.test(w);
const free = (n: Node) => symbols(n).filter(s => !(s in CONSTS) && !/^C_\d$/.test(s));
/** the letter a path goes by: t before any other, or the only one there is */
export function runs(names: string[]): string | null {
  const known = ['t', 'θ', 's', 'τ', 'λ'].find(w => names.includes(w)), rest = names.filter(w => !held(w));
  return known ?? (rest.length === 1 ? rest[0] : null);
}
/** a vector on its own, on either side of a name: ⟨…⟩, 𝐫 = ⟨…⟩, 𝐫(t) = ⟨…⟩, or t𝐢 + t²𝐣, by its entries */
export function vectorIn(e: Eq): Node | null {
  const said = relOf(e) === 'expr' ? e.lhs : relOf(e) === 'def' ? e.rhs : relOf(e) === '=' && e.lhs.k === 'sym' ? e.rhs : null, axes = said && !hasCalc(e) ? alongUnits(said) : null, n = axes ?? said, k = n && !hasCalc(e) ? entries(n)?.length : 0;
  return k === 2 || k === 3 ? n : null;
}
/** y𝐢 + x𝐣 as ⟨y, x⟩, and with a 𝐤 in it as three */
function alongUnits(n: Node): Node | null {
  const v = n.k === 'add' ? withUnits(symbols(n), () => byEntries(n)) : null;
  return v?.k === 'vec' && v.items.length === 3 && isZero(v.items[2]) ? vec(v.items.slice(0, 2)) : v;
}

/** the path a line draws. from: the line this work started from, so ⟨−sin t, cos t⟩ worked out of d/dt ⟨cos t, sin t⟩ is
 *  that one's velocity, not a path of its own */
export function curveOf(e: Eq, from?: Eq): Curve | null {
  const n = vectorIn(e);
  if (!n) return null;
  if (relOf(e) === 'def') {
    if (e.lhs.k !== 'call' || e.lhs.arg.k !== 'sym') return null;
    const marks = /[′″‴]+$/.exec(e.lhs.name)?.[0] ?? '', order = marks ? marks.length * (marks[0] === '″' ? 2 : marks[0] === '‴' ? 3 : 1) : 0, own = order ? DEFS.get(e.lhs.name.slice(0, -marks.length)) : null;
    return { v: e.lhs.arg.name, r: own ? substitute(cloneFresh(own.body), own.param, sym(e.lhs.arg.name)) : n, vel: order === 1 ? n : null, order: own || order === 1 ? order : 0 };
  }
  let of = from && relOf(from) === 'expr' ? from.lhs : null, order = 0;
  const v = of?.k === 'deriv' ? of.v : null;
  while (of?.k === 'deriv' && of.v === v) { of = of.arg; order++; }
  if (of && v && order && entries(of)?.length === entries(n)!.length) return { v, r: of, vel: order === 1 ? n : null, order };
  const names = free(n), place = ['x', 'y', 'z'].filter(w => names.includes(w)), t = place.length > 1 ? null : runs(names);
  return t ? { v: t, r: n, vel: null, order: 0 } : null;
}

const expr = (n: Node): Eq => eq(n, num(0), 'expr');
const tidy = (n: Node) => simplify(n, newHints());
const long = (n: Node) => fn('abs', n);
/** its entries differentiated, tidied */
function slopes(ns: Node[], v: string): Node[] | null { const ds = ns.map(x => derivative(x, v)); return ds.every(Boolean) ? ds.map(d => tidy(d!)) : null; }
/** its velocity as it is written: what the line says, or d/dt of the path */
const going = (C: Curve) => (C.vel ? cloneFresh(C.vel) : deriv(C.v, cloneFresh(C.r)));
const STUCK = { error: 'One of its entries has no derivative rule yet.' };

/** |𝐫′|, how fast it goes */
export const speed = (C: Curve): Eq => expr(long(going(C)));
/** 𝐫′/|𝐫′|: the way it goes, one long */
export function unitTangent(C: Curve): Eq | { error: string } {
  const d = C.vel ?? (ds => ds && vec(ds))(slopes(entries(C.r)!, C.v));
  return d ? expr(frac(cloneFresh(d), long(cloneFresh(d)))) : STUCK;
}
/** ∫ |𝐫′| dt from a to b: how long it is between them */
export const arcLength = (C: Curve, a: Node, b: Node): Eq => expr(int(C.v, long(going(C)), cloneFresh(a), cloneFresh(b)));
/** ∫ 𝐫 dt from a to b: how far something with this velocity gets */
export const between = (C: Curve, n: Node, a: Node, b: Node): Eq => expr(int(C.v, cloneFresh(n), cloneFresh(a), cloneFresh(b)));
/** |𝐫′ × 𝐫″|/|𝐫′|³: one over the radius of the circle that fits it best */
export function curvature(C: Curve): Eq | { error: string } {
  const at = entries(C.r)!, d = slopes(at, C.v), dd = d && slopes(d, C.v);
  if (!d || !dd) return STUCK;
  const whole = (ns: Node[]) => vec((ns.length === 2 ? [...ns, num(0)] : ns).map(cloneFresh));
  return expr(frac(long(cross(whole(d), whole(dd))), pow(long(vec(d.map(cloneFresh))), num(3))));
}
/** 𝐫(a) + s 𝐫′(a): the line that touches it there */
export function touchingLine(C: Curve, a: Node): Eq | { error: string } {
  const at = entries(C.r)!, d = slopes(at, C.v), put = (n: Node) => tidy(substitute(cloneFresh(n), C.v, cloneFresh(a)));
  if (!d) return STUCK;
  const p = at.map(put), way = d.map(put), others = free(vec(at)).filter(w => w !== C.v), env = Object.fromEntries(others.map((w, i) => [w, 1.3 + 0.4 * i]));
  if (![...p, ...way].every(x => Number.isFinite(evaluate(x, env)))) return { error: `It has no place or no velocity at ${C.v} = ${evaluate(a, {})}.` };
  if (way.every(x => isNum(x, 0))) return { error: 'It stands still there (its velocity is 0), so no one line touches it.' };
  const line = mul([sym(C.v === 's' ? 't' : 's'), vec(way)]);
  return expr(p.every(x => isNum(x, 0)) ? line : add([vec(p), line]));
}

/* ---------- arrows ---------- */

/** an arrow that doesn't move: numbers, or letters for how long it is, but no place and nothing running */
export function arrowIn(e: Eq): Node | null {
  const n = vectorIn(e);
  return n && !curveOf(e) && free(n).every(held) ? n : null;
}
export const lengthOf = (a: Node): Eq => expr(long(cloneFresh(a)));
export const unitOf = (a: Node): Eq => expr(frac(cloneFresh(a), long(cloneFresh(a))));

export type Pairing = 'dot' | 'cross' | 'angle' | 'shadow';
/** two arrows put together */
export function pairOf(a: Node, b: Node, how: Pairing): Eq | { error: string } {
  const n = entries(a)?.length, m = entries(b)?.length, dot = (p: Node, q: Node) => mul([cloneFresh(p), cloneFresh(q)]);
  if (!m) return { error: 'The other one is a vector too, like ⟨1, 2⟩.' };
  if (n !== m) return { error: `This one has ${n} entries and the other has ${m}.` };
  if (entries(b)!.every(x => isNum(x, 0)) && how !== 'dot') return { error: 'The zero vector has no direction.' };
  switch (how) {
    case 'dot': return expr(dot(a, b));
    case 'cross': return n === 3 ? expr(cross(cloneFresh(a), cloneFresh(b))) : { error: 'A cross product is between vectors with three entries.' };
    case 'angle': return eq(fn('cos', sym('θ')), frac(dot(a, b), mul([long(cloneFresh(a)), long(cloneFresh(b))])));
    case 'shadow': return expr(mul([frac(dot(a, b), dot(b, b)), cloneFresh(b)]));
  }
}
