// The line that touches a curve at a point: y = 9 + 6(x − 3) for y = x² at 3, and y = 4 − 3/4 (x − 3) for
// x² + y² = 25 at (3, 4), where the slope takes both letters. Pure.
import { CONSTS, Env, Eq, Node, add, cloneFresh, eq, evaluate, frac, neg, relOf, sym, symbols } from './ast';
import { hasCalc } from './calcmoves';
import { derivative, substitute } from './calculus';
import { newHints, simplify } from './simplify';
import { Surface, isPlain, leaned } from './surfaces';

const free = (n: Node) => symbols(n).filter(s => !(s in CONSTS));
const tidy = (n: Node) => simplify(n, newHints());
/** a letter by itself, not a slope (y′) or a small step (dy) */
const named = (n: Node): n is Node & { k: 'sym' } => n.k === 'sym' && !(n.name in CONSTS) && !/[′″]|^d[a-zα-ω]$/.test(n.name);
const other = (v: string) => (v === 'y' ? 'x' : 'y');

/** y = f(x), f(x) = … or x³ − 3x by itself: a height over one letter, by its name */
export function curveOf(e: Eq): Surface | null {
  const rel = relOf(e);
  if (hasCalc(e)) return null;
  if (rel === 'expr' || rel === 'def') {
    const f = rel === 'def' ? e.rhs : e.lhs, vs = free(f);
    return isPlain(f) && vs.length === 1 && named(sym(vs[0])) ? { name: other(vs[0]), f, vs } : null;
  }
  if (rel !== '=') return null;
  for (const [a, f] of [[e.lhs, e.rhs], [e.rhs, e.lhs]] as const) {
    const vs = free(f);
    if (named(a) && isPlain(f) && vs.length === 1 && named(sym(vs[0])) && vs[0] !== a.name) return { name: a.name, f, vs };
  }
  return null;
}

/** an equation between two letters, the one that runs across first */
export function relationOf(e: Eq): { g: Node; vs: [string, string] } | null {
  const vs = [...new Set([...free(e.lhs), ...free(e.rhs)])];
  if (relOf(e) !== '=' || hasCalc(e) || vs.length !== 2 || vs.some(v => !named(sym(v))) || !isPlain(e.lhs) || !isPlain(e.rhs)) return null;
  const across = ['x', 't', 'u'].find(v => vs.includes(v)) ?? [...vs].sort()[0];
  return { g: add([cloneFresh(e.lhs), neg(cloneFresh(e.rhs))]), vs: [across, vs.find(v => v !== across)!] };
}

/** what a point on it is asked by: x for a height, both letters for x² + y² = 25. Null: it is no curve */
export const touchedBy = (e: Eq): string[] | null => curveOf(e)?.vs ?? relationOf(e)?.vs ?? null;

/** the line that touches it there */
export function tangentLine(e: Eq, point: Node[]): Eq | { error: string } {
  const C = curveOf(e), R = C ? null : relationOf(e);
  if (C) return point.length === 1 ? leaned(C, point) : { error: `One number is enough: ${C.vs[0]} there, like 2.` };
  if (!R) return { error: 'This is not a curve in two letters.' };
  const { g, vs: [x, y] } = R;
  if (point.length !== 2) return { error: `A point on it has both letters: ${x}, ${y}.` };
  const env: Env = { [x]: evaluate(point[0], {}), [y]: evaluate(point[1], {}) }, at = (n: Node) => tidy([x, y].reduce((m, v, i) => substitute(m, v, cloneFresh(point[i])), cloneFresh(n)));
  const off = evaluate(e.lhs, env) - evaluate(e.rhs, env), [gx, gy] = [x, y].map(v => derivative(g, v));
  if (!(Math.abs(off) <= 1e-5 * (1 + Math.abs(evaluate(e.lhs, env))))) return { error: 'That point is not on it.' };
  const [p, q] = [gx, gy].map(d => (d ? evaluate(d, env) : NaN)), size = Math.hypot(p, q);
  if (!Number.isFinite(size)) return { error: 'It has no slope there.' };
  if (size < 1e-9) return { error: 'It crosses itself there, or comes to a point: no one line touches it.' };
  // straight up
  if (Math.abs(q) < 1e-9 * size) return eq(sym(x), cloneFresh(point[0]));
  return leaned({ name: y, f: sym(y), vs: [x] }, [point[0]], { height: cloneFresh(point[1]), slopes: [tidy(neg(frac(at(gx!), at(gy!))))] });
}
