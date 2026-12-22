// Peaks and dips by hand: where the slope is 0, as an equation of its own, and then what the function is
// worth there and which of the two it is. Pure.
import { Eq, Node, cloneFresh, deriv, eq, evaluate, key, num, relOf, symbols, walk } from './ast';
import { derivative, substitute } from './calculus';
import { solvedFor } from './moves';

/** f of an expression, f(x) = … or V = …, with the name it goes by */
function functionOf(e: Eq): { f: Node; name?: Node } | null {
  if (relOf(e) === 'expr') return { f: e.lhs };
  if (relOf(e) === 'def') return { f: e.rhs, name: e.lhs };
  if (relOf(e) !== '=') return null;
  for (const [a, f] of [[e.lhs, e.rhs], [e.rhs, e.lhs]] as const) if (a.k === 'sym' && !/[′″‴]$/.test(a.name) && symbols(a).length && symbols(f).length && !symbols(f).includes(a.name)) return { f, name: a };
  return null;
}
const plain = (n: Node) => { let ok = true; walk(n, m => { if (['int', 'deriv', 'lim', 'sum', 'mat', 'vec', 'set', 'grad'].includes(m.k)) ok = false; }); return ok; };

/** where f levels off: d/dv f = 0 */
export function criticalOf(e: Eq, v: string): Eq | { error: string } {
  const F = functionOf(e);
  if (!F || !symbols(F.f).includes(v)) return { error: 'Critical points are for a function: type f(x) = …, y = … or an expression.' };
  return eq(deriv(v, cloneFresh(F.f)), num(0));
}

/** A′ = 100 − 4x: 100 − 4x = 0, where A levels off. Null when A itself is in it (that is a differential
 *  equation, not a slope to set to 0) */
export function levelsOff(e: Eq): { y: string; eq: Eq } | null {
  if (relOf(e) !== '=') return null;
  for (const [a, f] of [[e.lhs, e.rhs], [e.rhs, e.lhs]] as const) {
    if (a.k !== 'sym' || !/^[a-zA-Zα-ω]′$/.test(a.name)) continue;
    const y = a.name.slice(0, -1), vs = symbols(f);
    return vs.length && !vs.includes(y) && !vs.includes(a.name) ? { y, eq: eq(cloneFresh(f), num(0)) } : null;
  }
  return null;
}

/** x = 2 on the line, and V = x(12 − 2x)² among the work, level there: V = 2(12 − 2·2)², and whether that
 *  is a peak or a dip. Null when nothing on the sheet levels off at it */
export function valueThere(e: Eq, work: Eq[]): { eq: Eq; kind: 'peak' | 'dip' | ''; name: string } | null {
  const v = solvedFor(e), at = v && (e.lhs.k === 'sym' && e.lhs.name === v ? e.rhs : e.lhs);
  if (!v || !at || symbols(at).length) return null;
  const c = evaluate(at, {}), seen = new Set<string>();
  if (!Number.isFinite(c)) return null;
  for (const w of work) {
    const F = functionOf(w);
    if (!F || seen.has(key(F.f)) || !plain(F.f) || symbols(F.f).some(s => s !== v)) continue;
    seen.add(key(F.f));
    const d = derivative(F.f, v), dd = d && derivative(d, v), size = 1 + Math.abs(evaluate(F.f, { [v]: c }));
    if (!d || !dd || !(Math.abs(evaluate(d, { [v]: c })) < 1e-7 * size)) continue;
    const bend = evaluate(dd, { [v]: c }), value = substitute(cloneFresh(F.f), v, at), name = F.name?.k === 'sym' ? F.name.name : F.name?.k === 'call' ? F.name.name : 'f';
    return { eq: F.name?.k === 'sym' ? eq(cloneFresh(F.name), value) : eq(value, num(0), 'expr'), kind: bend < -1e-9 ? 'peak' : bend > 1e-9 ? 'dip' : '', name };
  }
  return null;
}
