// A curve and what calculus asks of it, side by side. d/dx f is how steep f is at each point; ∫ f dx is
// the area under f so far. The point on it (under the pointer, or where it was left) carries the tangent
// or the edge of the area, and its dot on the answer's curve stands at that height. The picture is the
// same from the question to the last line of the work, so what is found lies on what was traced.
import { Eq, Node, add, eq as mkEq, frac, int, mul, neg, num, relOf, sym, symbols, walk } from '../engine/ast';
import { substitute } from '../engine/calculus';
import { compile } from '../engine/compile';
import type { Frame, Pt } from './frame';
import { Pen, css } from './paint';
import { say } from './numbers';

/** slope: d/dv of the curve is asked for. total: the area under it, from `base` on */
export interface Pair { ask: 'slope' | 'total'; of: Node; v: string; base: number }

/** n with each d/dv f (or ∫ f dv) replaced by its f: what the whole is the slope (or the area) of. Null
 *  when a part of n is something else, or a factor beside one has v in it */
export function under(n: Node, ask: 'deriv' | 'int', v: string): Node | null {
  const still = (m: Node) => !symbols(m).includes(v), go = (m: Node) => under(m, ask, v);
  if (n.k === ask && n.v === v && !(n.k === 'int' && n.lo) && !(n.k === 'deriv' && (n.under || n.partial || n.dep?.length))) return n.arg;
  if (n.k === 'neg') { const a = go(n.arg); return a && neg(a); }
  if (n.k === 'frac') { const a = still(n.den) ? go(n.num) : null; return a && frac(a, n.den); }
  if (n.k === 'mul') { const at = n.factors.findIndex(f => !still(f)), a = at >= 0 && n.factors.every((f, i) => i === at || still(f)) ? go(n.factors[at]) : null; return a && mul(n.factors.map((f, i) => (i === at ? a : f))); }
  if (n.k === 'add') { const ts = n.terms.map(go); return ts.every((t): t is Node => !!t) ? add(ts) : null; }
  return null;
}
const has = (n: Node, k: Node['k']) => { let f = false; walk(n, m => { if (m.k === k) f = true; }); return f; };

function asked(e: Eq): Pair | null {
  if (relOf(e) !== 'expr') return null;
  let first: Node | null = null;
  walk(e.lhs, n => { if (!first && ((n.k === 'deriv' && !n.under) || n.k === 'int')) first = n; });
  const q = first as Node | null;
  if (!q || (q.k !== 'deriv' && q.k !== 'int')) return null;
  const of = under(e.lhs, q.k, q.v);
  if (!of || has(of, 'int') || symbols(of).some(s => /^d.|′$/.test(s))) return null;
  if (q.k === 'deriv') return { ask: 'slope', of, v: q.v, base: 0 };
  const f = compile(of, [q.v], Object.fromEntries(symbols(of).filter(s => s !== q.v).map(s => [s, 1])));
  // from 0 when the curve is there, else from the first simple place where it is (1 for 1/x and ln x)
  const base = [0, 1, -1, 2, 0.5].find(b => [b - 0.01, b, b + 0.01].every(x => Number.isFinite(f(x))));
  return base === undefined ? null : { ask: 'total', of, v: q.v, base };
}

/** the pair for the line on the stage, from the question it came from: kept while the work is still in
 *  its letter, so every line of it is the same picture */
export function pairOf(e: Eq, from?: Eq): Pair | null {
  const p = from && asked(from);
  return p && relOf(e) === 'expr' && !strange(e, p.v) ? p : asked(e);
}
/** after u = x² the work is in u: another curve, and its own picture */
const strange = (e: Eq, v: string) => { let s = false; walk(e.lhs, n => { if ((n.k === 'int' || n.k === 'deriv') && n.v !== v) s = true; if (n.k === 'mat' || n.k === 'vec') s = true; }); return s; };

/** the answer's curve while there is still an ∫ in the line: the area so far, worked out as it stands */
export function soFar(p: Pair, e: Eq): Eq {
  if (p.ask === 'slope' || !has(e.lhs, 'int')) return e;
  const w = p.v === 's' ? 't' : 's';
  return mkEq(int(w, substitute(p.of, p.v, sym(w)), num(p.base), sym(p.v)), num(0), 'expr');
}

type F1 = (x: number) => number;
/** where the point stands when it comes up: a round place where both curves are well in view and there is
 *  something to say (a slope that isn't 0, an area worth filling) */
export function restAt(p: Pair, F: Frame, f: F1, answer: F1): number {
  const inside = (x: number, y: number) => F.X(x) > 40 && F.X(x) < F.W - 40 && F.Y(y) > 24 && F.Y(y) < F.H - 24;
  return (p.ask === 'slope' ? [1, 2, -1, -2, 0.5, 1.5, 3] : [2, 3, 1, 1.5, -1, 0.5]).find(x => inside(x, f(x)) && inside(x, answer(x)) && Math.abs(answer(x)) > 0.2 && x !== p.base) ?? 1;
}
/** the part of the view where either curve can be seen: the point runs across that, and nowhere else */
export function inView(F: Frame, f: F1, answer: F1): [number, number] {
  const xs = Array.from({ length: 81 }, (_, i) => F.x0 + (F.x1 - F.x0) * i / 80).filter(x => [f(x), answer(x)].some(y => y > F.y0 && y < F.y1));
  return xs.length ? [xs[0], xs[xs.length - 1]] : [F.x0, F.x1];
}

/** the point at x: the tangent and its slope, or the area up to it. f: the curve; answer: what is asked */
export function drawPair(pen: Pen, p: Pair, x: number, f: F1, answer: F1, [given, found]: [string, string]): string {
  const { F } = pen, y = f(x), a = answer(x);
  if (!Number.isFinite(y) || !Number.isFinite(a)) return '';
  const px = F.X(x), at = F.Y(y), to = F.Y(a), worth = p.ask === 'total' ? a - answer(p.base) : a;
  if (p.ask === 'total') {
    const lo = Math.max(F.x0, Math.min(p.base, x)), hi = Math.min(F.x1, Math.max(p.base, x));
    const k = Math.max(2, Math.ceil((F.X(hi) - F.X(lo)) / 2)), top = Array.from({ length: k + 1 }, (_, i): Pt => { const t = lo + (hi - lo) * i / k, y = f(t); return [F.X(t), F.Y(Number.isFinite(y) ? y : 0)]; });
    if (hi > lo) pen.fill([[[F.X(lo), F.Y(0)], ...top, [F.X(hi), F.Y(0)]]], found, 0.22);
  }
  // straight up or down from the curve to the answer: the same x
  pen.pieces([[[px, at], [px, to]]], css('--ink'), { width: 1.25, alpha: 0.4, dash: [3, 5] });
  if (p.ask === 'slope') {
    const m = a * F.view.tall, l = 62 / Math.hypot(1, m);
    pen.pieces([[[px - l, at + l * m], [px + l, at - l * m]] as Pt[]], found, { width: 2.75 });
  }
  pen.dot(px, at, given, { ring: true });
  pen.dot(px, to, found);
  const says = `${p.ask === 'slope' ? 'slope' : 'area'} ${say(Math.abs(worth) < 1e-7 ? 0 : worth)}`;
  pen.tag(px, to, says);
  return `${says} at ${p.v} = ${say(+x.toPrecision(6))}`;
}
