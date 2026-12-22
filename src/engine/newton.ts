// An equation in one letter as the curve it is a crossing of, and Newton's method on it by hand: from a
// guess, down the tangent to the axis, as a line you work out yourself. Pure.
import { CONSTS, Eq, Node, add, cloneFresh, eq, evaluate, frac, neg, num, relOf, sym, symbols } from './ast';
import { hasCalc } from './calcmoves';
import { derivative, substitute } from './calculus';
import { onlySome } from './general';
import { newHints, simplify } from './simplify';
import { isZero } from './small';

/** x² = 2x + 3 as f = x² − 2x − 3, which is 0 where it holds. Null for an identity, and for one solved already */
export function crossingOf(e: Eq): { f: Node; v: string } | null {
  const vs = symbols(e).filter(s => !(s in CONSTS));
  if (relOf(e) !== '=' || vs.length !== 1 || hasCalc(e) || !onlySome(e, vs[0])) return null;
  const [v] = vs, alone = (a: Node, b: Node) => a.k === 'sym' && !symbols(b).includes(v);
  if (alone(e.lhs, e.rhs) || alone(e.rhs, e.lhs)) return null;
  return { f: isZero(e.rhs) ? cloneFresh(e.lhs) : isZero(e.lhs) ? cloneFresh(e.rhs) : simplify(add([cloneFresh(e.lhs), ...(e.rhs.k === 'add' ? e.rhs.terms : [e.rhs]).map(t => (t.k === 'neg' ? cloneFresh(t.arg) : neg(cloneFresh(t))))]), newHints()), v };
}

/** the curve itself: y = x² − 2x − 3 */
export const asCurve = (C: { f: Node; v: string }): Eq => eq(sym(C.v === 'y' ? 'z' : 'y'), cloneFresh(C.f));

/** x_1 = a − f(a)/f′(a), from the guess a */
export function newtonStep({ f, v }: { f: Node; v: string }, a: Node, n = 1): Eq | { error: string } {
  const d = derivative(f, v), at = (g: Node) => substitute(cloneFresh(g), v, cloneFresh(a));
  if (symbols(a).some(s => !(s in CONSTS))) return { error: 'A guess is a number, like 2.' };
  if (!d) return { error: 'There is no derivative rule for something in here yet.' };
  const slope = simplify(d, newHints()), x = evaluate(a, {}), y = evaluate(f, { [v]: x }), m = evaluate(slope, { [v]: x });
  if (!Number.isFinite(y) || !Number.isFinite(m)) return { error: `There is no point on the curve at ${v} = ${short(x)}. Try another guess.` };
  if (Math.abs(m) < 1e-9 * (1 + Math.abs(y))) return { error: `The tangent is flat at ${v} = ${short(x)}, so it never meets the axis. Try another guess.` };
  if (Math.abs(y / m) < 5e-7 * (1 + Math.abs(x))) return { error: `${v} = ${short(x)} is there already, to six digits.` };
  return eq(sym(`${v}_${n}`), add([cloneFresh(a), neg(frac(at(f), at(slope)))]));
}

/** x_1 = 1.7 on the line, and the equation it came from among the work: the next guess, and what it is a guess of */
export function nextGuess(e: Eq, work: Eq[]): { of: { f: Node; v: string }; from: Node; n: number } | null {
  const m = e.lhs.k === 'sym' && /^(.+)_(\d+)$/.exec(e.lhs.name);
  if (!m || relOf(e) !== '=' || symbols(e.rhs).some(s => !(s in CONSTS))) return null;
  const x = evaluate(e.rhs, {}), of = Number.isFinite(x) ? [...work].reverse().map(crossingOf).find(C => C?.v === m[1]) : null;
  // any number is a fair guess: a small fraction as it is, else its first digits
  const r = e.rhs, small = r.k === 'num' || (r.k === 'frac' && r.num.k === 'num' && r.den.k === 'num' && Math.abs(r.num.v * r.den.v) < 1e5);
  return of ? { of, from: small ? cloneFresh(r) : num(+x.toPrecision(7)), n: +m[2] + 1 } : null;
}
const short = (x: number) => String(+x.toPrecision(6)).replace('-', '−');
