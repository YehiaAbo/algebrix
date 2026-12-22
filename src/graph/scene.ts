// What a graph is of: which letters are its axes, which become sliders, and what each line looks like
// there (a curve, the two sides of an equation, a region, a surface). Pure.
import { Eq, Node, Int, Lim, Sum, DEFS, LETS, children, symbols, walk, findPath, withChildren, relOf, isIneq, isMatrix, isVector, evaluate, holds, paramsOf, num, sym, eq as mkEq } from '../engine/ast';
import { substitute } from '../engine/calculus';
import { asPrime } from '../engine/leibniz';
import { longName, vectorName } from '../engine/letters';
import { toText } from '../engine/print';
import { surfaceOf } from '../engine/surfaces';

/** one line of the graph: an equation on the stage, or a plot of your own. hue: which colour (0…5).
 *  root: the value solved for, when eq is the problem it answers. aim: the piece aimed at on the stage */
export interface Line { id: string; eq: Eq; hue: number; main?: boolean; own?: boolean; root?: number; aim?: boolean }

/** none: nothing to draw, and why. fixed: the letters are not free to choose (a slope field, a definition) */
export interface Plan { kind: 'plane' | 'space' | 'area' | 'limit' | 'sum' | 'slopes' | 'none'; axes: string[]; /** the main line has one letter: each side is its own curve */ sides?: boolean; why?: string }

/** + C and C₁, C₂: constants of integration, sliders with the family behind them */
export const isFree = (v: string) => /^C(_\d+)?$/.test(v);

/** every letter a line needs a value for: its own, and the ones inside functions it uses */
export function lettersOf(e: Eq): string[] {
  const out = new Set(symbols(e)), seen = new Set<string>();
  const dig = (n: Node) => walk(n, m => {
    const d = m.k === 'call' ? DEFS.get(m.name.replace(/⁻¹$/, '')) : undefined;
    if (m.k !== 'call' || !d || seen.has(m.name)) return;
    seen.add(m.name);
    for (const v of symbols(d.body)) if (!paramsOf(d).includes(v)) out.add(v);
    dig(d.body);
  });
  dig(e.lhs); dig(e.rhs);
  return [...out];
}

/** letters that name a quantity to choose (a, b, k, x₀) rather than one that runs along an axis */
export const chosen = (v: string) => /^([a-dhkmnpqrA-DK-NP-R]|[α-ζκ-π])$/.test(v) || /_/.test(v);
const RUNS = ['x', 't', 'θ', 'u', 's', 'v', 'w', 'y', 'z'];
/** the letter that best runs from left to right */
const across = (vs: string[]) => RUNS.find(v => vs.includes(v)) ?? vs.find(v => !chosen(v)) ?? [...vs].sort()[0];

/** y in y = …, when the other side has no y */
export function lone(e: Eq): string | null {
  if (relOf(e) !== '=') return null;
  for (const [a, b] of [[e.lhs, e.rhs], [e.rhs, e.lhs]]) if (a.k === 'sym' && !symbols(b).includes(a.name) && symbols(a).length) return a.name;
  return null;
}

/** x = 1.53 says little by itself: the problem it answers is drawn, with that crossing marked. The
 *  value when e is an answer to from, null when it isn't one */
export function rootOf(e: Eq, from?: Eq): number | null {
  const v = lone(e), L = from ? lettersOf(from) : [];
  if (!v || !from || relOf(from) !== '=' || L.length !== 1 || L[0] !== v || lone(from) || slopeLetters(L)) return null;
  const x = evaluate(e.lhs.k === 'sym' && e.lhs.name === v ? e.rhs : e.lhs, {}), l = evaluate(from.lhs, { [v]: x }), r = evaluate(from.rhs, { [v]: x });
  return Number.isFinite(l) && Math.abs(l - r) <= 1e-7 * (1 + Math.abs(l)) ? x : null;
}

/** the axes for an equation in these letters: x, y and z when they are there, else the letter it is
 *  solved for against the one that runs; what is left over is for sliders */
export function axesFor(e: Eq, letters = lettersOf(e)): string[] {
  const L = letters.filter(v => !isFree(v)), xyz = ['x', 'y', 'z'].filter(v => L.includes(v)), rest = L.filter(v => !xyz.includes(v)), up = lone(e);
  if (L.length < 2) return L;
  if (xyz.length > 1) return xyz;
  if (xyz.length === 1) {
    const v = xyz[0];
    if (up && up !== v) return [v, up];
    if (up === v) return [across(rest), v];
    return rest.length === 1 && !chosen(rest[0]) ? [v, rest[0]] : [v];
  }
  const h = across(L.filter(v => v !== up));
  return [h, up ?? across(L.filter(v => v !== h))];
}

/** y′ = f(x, y): the letter across, y and y′, when it is a first-order differential equation. y′ = ky
 *  names no letter to run along, so x does, and k is for a slider */
export function slopeLetters(L: string[]): string[] | null {
  const p = L.find(v => v.endsWith('′')), y = p?.slice(0, -1);
  if (!p || !y || L.some(v => v.endsWith('″') || (v.endsWith('′') && v !== p))) return null;
  const rest = L.filter(v => v !== p && v !== y);
  return [rest.find(v => RUNS.includes(v)) ?? rest.find(v => !chosen(v)) ?? (y === 'x' ? 't' : 'x'), y, p];
}

/** ∫ 2x cos u dx with u = x² named: what stands under a ∫, a d/dx, a Σ or a lim in its own letter alone,
 *  so naming a piece leaves the picture as it was */
export function unnamed(e: Eq): Eq {
  const back = (n: Node, v: string): Node => symbols(n).reduce((m, u) => { const is = u !== v && LETS.get(u); return is && symbols(is).includes(v) ? substitute(m, u, is) : m; }, n);
  const go = (n: Node): Node => ((n.k === 'int' || n.k === 'deriv' || n.k === 'sum' || n.k === 'lim') && symbols(n.arg).some(u => LETS.has(u)) ? withChildren(n, children(n).map(c => (c === n.arg ? back(c, n.v) : c))) : children(n).length ? withChildren(n, children(n).map(go)) : n);
  return LETS.size ? go(e) as Eq : e;
}

/** solving y′ = f(x, y): the field of the question, and whether this line can be drawn over it (y = Ceˣ,
 *  ln|y| = x² + C) or the field alone stands for it (∫ dy/y = ∫ 2x dx). Null when from isn't one, or
 *  this line is one itself */
export interface Field { eq: Eq; axes: string[]; over: boolean }
export function fieldBehind(e: Eq, from?: Eq): Field | null {
  const q = from && asPrime(from), axes = q && slopeLetters(lettersOf(q).filter(v => !isFree(v)));
  if (!q || !axes || relOf(e) !== '=' || slopeLetters(lettersOf(asPrime(e)).filter(v => !isFree(v)))) return null;
  const L = lettersOf(e), known = lettersOf(q), [x, y, p] = axes;
  const over = L.includes(y) && !L.includes(p) && L.every(v => isFree(v) || v === x || known.includes(v)) && !some(e, n => n.k === 'int' || n.k === 'deriv');
  return { eq: q, axes, over };
}

/** an integral still to be worked out has a curve all the same: what is under its ∫. Null when e has none */
export function integrand(e: Eq): Eq | null {
  let arg: Node | null = null;
  if (relOf(e) === 'expr') walk(e.lhs, n => { if (n.k === 'int' && !n.lo) arg = n.arg; });
  return arg && mkEq(arg, num(0), 'expr');
}

/** a number to picture: ∫ₐᵇ f dx as the area under f, lim x→a f as the point f heads for, Σ as its
 *  terms and their running total */
export function numberPicture(e: Eq): Int | Lim | Sum | null {
  if (relOf(e) !== 'expr') return null;
  let pic: Int | Lim | Sum | null = null;
  walk(e.lhs, n => {
    // (𝐮·𝐯 and |𝐮| are numbers all the way along; a vector has no height to draw)
    if (pic || (n.k !== 'int' && n.k !== 'lim' && n.k !== 'sum') || !symbols(n.arg).every(s => s === n.v) || isVector(n.arg)) return;
    if (n.k === 'sum') { if (Number.isFinite(evaluate(n.lo, {}))) pic = n; return; }
    if (n.k === 'lim' || (n.lo && n.hi && !Number.isNaN(evaluate(n.lo, {})) && !Number.isNaN(evaluate(n.hi, {})))) pic = n;
  });
  return pic;
}

const some = (e: Eq, p: (n: Node) => boolean) => { let f = false; walk(e, n => { if (p(n)) f = true; }); return f; };
const none = (why: string): Plan => ({ kind: 'none', axes: ['x', 'y'], why });

/** how to picture the line on the stage. others: the equations beside it, whose axes it joins when
 *  it has only one letter left (y = 2 beside x + y = 3). kept: the axes these letters had before, so
 *  a step never turns the picture round */
export function planFor(e: Eq, others: Eq[] = [], kept?: string[]): Plan {
  const rel = relOf(e), all = lettersOf(e), L = all.filter(v => !isFree(v));
  if (some(e, n => n.k === 'lim' && n.v.includes(','))) return none('A limit in two letters has no picture yet.');
  const pic = L.length ? null : numberPicture(e);
  if (!pic && some(e, n => n.k === 'vec' || n.k === 'grad' || n.k === 'mat') && !(rel === 'def' && e.lhs.k === 'call')) return none(isMatrix(e.lhs) || isMatrix(e.rhs) ? 'A matrix has a picture when it is 2 by 2 or 3 by 3, or a system in two or three letters.' : 'Split a vector into components to see each one.');
  if (L.some(v => v.endsWith('″'))) return none('Second order: solve it (e) to see its curves.');
  if (L.some(longName)) return none('To see it, say what the path is, and how far it goes: r(t) = ⟨cos t, sin t⟩, 0 ≤ t ≤ 2π.');
  const arrow = L.find(vectorName);
  if (arrow) return none(`To see it, say what ${arrow} is on a line of its own: ${arrow} = ⟨1, 2, 0⟩.`);
  const ode = slopeLetters(L);
  if (ode) return { kind: 'slopes', axes: ode };
  if (rel === 'def' && e.lhs.k === 'call') {
    const ps = paramsOf({ param: e.lhs.arg.k === 'vec' ? e.lhs.arg.items.map(p => toText(p)).join() : toText(e.lhs.arg) });
    return ps.length === 1 ? { kind: 'plane', axes: ps, sides: true } : ps.length === 2 ? { kind: 'space', axes: [...ps, 'z'] } : none(`${ps.length} letters are too many to draw.`);
  }
  if (!L.length) {
    if (pic) return { kind: pic.k === 'int' ? 'area' : pic.k === 'sum' ? 'sum' : 'limit', axes: [pic.v] };
    const t = rel === 'expr' ? null : holds(e, {});
    return none(t === null ? 'No letters, so nothing to draw.' : `${toText(e)} is ${t ? 'always' : 'never'} true.`);
  }
  // z = 4 or z = x − 2 beside z = f(x, y): a height too, over the same ground (a plane that touches it)
  const up = rel === '=' && e.lhs.k === 'sym' && !symbols(e.rhs).includes(e.lhs.name) ? e.lhs.name : null;
  const over = up ? others.map(surfaceOf).find(S => S && S.name === up && S.vs.length === 2 && L.every(v => v === up || S.vs.includes(v))) : null;
  if (over) return { kind: 'space', axes: [...over.vs, over.name] };
  const axes = kept?.every(v => L.includes(v)) ? kept : axesFor(e, all);
  if (rel === 'expr' && axes.length === 2) return { kind: 'space', axes: [...axes, axes.includes('z') ? 'w' : 'z'] };
  if (axes.length === 3) return { kind: 'space', axes };
  if (axes.length === 1 && rel !== 'expr') {
    const with2 = others.map(o => (relOf(o) === 'def' || relOf(o) === 'expr' ? [] : axesFor(o))).find(a => a.length === 2 && a.includes(axes[0]));
    if (with2) return { kind: 'plane', axes: with2 };
  }
  return { kind: 'plane', axes, sides: axes.length === 1 };
}

/** the aimed piece of e as a curve of its own (x² in y = x² + 3x), when it is one: it has the letter that
 *  runs across and no other but the sliders', and it is not all there is to see already */
export function aimedCurve(e: Eq, id: string | null, plan: Plan, values: Record<string, number>): Line | null {
  const path = id && plan.kind === 'plane' ? findPath(e, id) : null, n = path?.[path.length - 1];
  if (!path || !n || path.length < 2 || n.k === 'sym' || n.k === 'num' || n.k === 'eq') return null;
  // a side is a curve there already; under an ∫, a Σ or a lim the letter is another one
  if (path.length === 2 || path.some(m => m !== n && ['int', 'sum', 'lim', 'deriv', 'mat', 'vec'].includes(m.k))) return null;
  const [h] = plane(plan.axes), L = symbols(n);
  return L.includes(h) && L.every(v => v === h || v in values) ? { id: 'aim', eq: mkEq(n, num(0), 'expr'), hue: 0, aim: true } : null;
}

/** the plane's two letters: one that is not named is y (or x, when y runs across) */
export const plane = (axes: string[]): [string, string] => [axes[0], axes[1] ?? (axes[0] === 'y' ? 'x' : 'y')];

/** How one line looks in the plane of h (across) and v (up): a curve v = f(h), one lying on its side
 *  h = f(v), its two sides against h, a point, or the line where its sides balance. rel: the part it shades */
export type Shape = { k: 'curve'; of: Node; swapped?: boolean } | { k: 'sides'; l: Node; r: Node } | { k: 'point'; at: Node[] } | { k: 'level' };

export function shapeOf(line: Line, plan: Plan): Shape | null {
  const { eq: e } = line, [h, v] = plane(plan.axes), has = (n: Node, w: string) => symbols(n).includes(w), rel = relOf(e);
  if (e.lhs.k === 'vec' && rel === 'expr') return e.lhs.items.length === 2 && !has(e.lhs, h) && !has(e.lhs, v) ? { k: 'point', at: e.lhs.items } : null;
  if (rel === 'expr') return has(e.lhs, v) ? null : { k: 'curve', of: e.lhs };
  if (rel === 'def') return e.lhs.k === 'call' && e.lhs.arg.k !== 'vec' ? { k: 'curve', of: e.rhs } : null;
  if (line.main && plan.sides) return { k: 'sides', l: e.lhs, r: e.rhs };
  for (const [a, b] of [[e.lhs, e.rhs], [e.rhs, e.lhs]]) {
    if (a.k !== 'sym') continue;
    if (a.name === v && !has(b, v)) return { k: 'curve', of: b };
    if (a.name === h && !has(b, h)) return { k: 'curve', of: b, swapped: true };
  }
  return has(e, h) || has(e, v) ? { k: 'level' } : null;
}

/** which way it shades: the sign lhs − rhs has where it holds; 0 for an equation */
export const sideOf = (e: Eq): -1 | 0 | 1 => (!isIneq(e) ? 0 : relOf(e) === '<' || relOf(e) === '≤' ? -1 : 1);
export const strict = (e: Eq) => relOf(e) === '<' || relOf(e) === '>';

/** an expression or a definition of two letters as the height above them: z = f(x, y) */
export function asSurface(e: Eq, axes: string[]): Eq {
  return relOf(e) === 'expr' ? mkEq(sym(axes[2]), e.lhs) : relOf(e) === 'def' ? mkEq(sym(axes[2]), e.rhs) : e;
}

/** f(x, y) = … beside z = 4: the height it gives over the same ground */
export function overGround(e: Eq, plan: Plan): Eq {
  const S = plan.kind === 'space' && (relOf(e) === 'def' || relOf(e) === 'expr') ? surfaceOf(e) : null;
  return S && S.name === plan.axes[2] && S.vs.every(v => plan.axes.includes(v)) ? asSurface(e, plan.axes) : e;
}

/** the letters that need a slider: what the drawn lines use beyond the axes */
export function slidersFor(lines: Line[], axes: string[]): string[] {
  const all = new Set(lines.flatMap(l => lettersOf(l.eq)));
  return [...all].filter(v => !axes.includes(v) && !plane(axes).includes(v)).sort();
}

/** can this line join the picture: it says something about the axes, and needs no letter the others don't */
export function joins(e: Eq, axes: string[], letters: string[]): boolean {
  const L = lettersOf(e);
  return relOf(e) !== 'def' && relOf(e) !== 'expr' && L.some(v => axes.includes(v)) && L.every(v => axes.includes(v) || letters.includes(v)) && !some(e, n => n.k === 'vec' || n.k === 'mat' || n.k === 'grad' || n.k === 'set');
}
