// ∫ eˣ sin x dx by parts twice gives eˣ sin x − eˣ cos x − ∫ eˣ sin x dx: the integral you started with is
// on both sides, so it is an unknown like any other. I = A + kI, and I = A/(1 − k). Pure.
import { Eq, Int, Node, add, cloneFresh, eq, evaluate, findPath, frac, key, mul, neg, num, replace, sym, symbols, walk } from './ast';
import { plus } from './calcmoves';
import { dependsOn, derivative } from './calculus';
import { ratNode } from './integrate';
import { Checked, checked, isErr } from './moves';
import { toText } from './print';
import { combineFractions } from './rewrite';
import { newHints } from './simplify';
import { isNum, isZero, tidy } from './small';

const one = () => 1, SPOT = '□';

/** the integral the work set out from: the side it stands on is m·I + b */
export interface Origin { side: 'lhs' | 'rhs'; f: Node; v: string; m: Node; b: Node; ends: string }

const endsOf = (t: Int) => (t.lo && t.hi ? key(t.lo) + '|' + key(t.hi) : '');
const sideOf = (e: Eq, id: string) => (findPath(e.lhs, id) ? 'lhs' as const : findPath(e.rhs, id) ? 'rhs' as const : null);
/** a constant beside v, as it is written (its letters too), else null */
function still(n: Node, v: string): Node | null {
  const t = tidy(n);
  if (!dependsOn(t, v)) return t;
  if (symbols(t).some(w => w !== v)) return null;
  const xs = [0.37, 0.91, 1.53].map(x => evaluate(t, { [v]: x }));
  return xs.every(x => Number.isFinite(x) && Math.abs(x - xs[0]) < 1e-9 * (1 + Math.abs(x))) ? ratNode(xs[0]) ?? num(xs[0]) : null;
}
/** how many of the integral t a side holds: the m of m·I + b */
function timesOf(S: Node, t: Int): Node | null {
  const d = derivative(replace(S, t.id, sym(SPOT)), SPOT);
  return d && !symbols(d).includes(SPOT) ? still(d, t.v) : null;
}

/** t as the integral to look out for, when its side is it and nothing else to integrate */
export function originOf(e: Eq, t: Int): Origin | null {
  const side = sideOf(e, t.id), m = side && timesOf(e[side], t);
  if (!side || !m || isZero(m)) return null;
  const b = tidy(replace(e[side], t.id, num(0)));
  let other = false;
  walk(b, n => { if (n.k === 'int') other = true; });
  return other ? null : { side, f: t.arg, v: t.v, m, b, ends: endsOf(t) };
}

/** t is that integral again (or a multiple of it): the side is A + k·I now, so I = (A − b)/(m − k) */
export function cameBack(e: Eq, o: Origin, t: Node): Checked | null {
  if (t.k !== 'int' || t.v !== o.v || sideOf(e, t.id) !== o.side || endsOf(t) !== o.ends) return null;
  const S = e[o.side], c = timesOf(S, t), r = c && still(frac(cloneFresh(t.arg), cloneFresh(o.f)), o.v);
  if (!c || !r) return null;
  const k = tidy(mul([cloneFresh(c), r])), left = tidy(add([cloneFresh(o.m), neg(cloneFresh(k))]));
  if (isZero(left)) return null;
  const A = replace(S, t.id, num(0));
  // the side is m·I + b, so with I known it is (A − b)·m/(m − k) + b
  const h = newHints(), up = combineFractions(left, h), top = add([A, neg(cloneFresh(o.b))]);
  // 1 + b²/a² below: × a² top and bottom, so it reads over a² + b²
  const clear = up?.k === 'frac' ? up : left.k === 'frac' ? left : null, over = clear ? clear.num : left, tops = tidy(top);
  const I = frac(clear ? add((tops.k === 'add' ? tops.terms : [tops]).map(x => tidy(mul([x, cloneFresh(clear.den)])))) : top, over);
  const whole = tidy(isNum(o.m, 1) && isZero(o.b) ? I : add([mul([cloneFresh(o.m), I]), cloneFresh(o.b)]));
  const withC = o.ends ? whole : plus(whole, sym('C'));
  const share = tidy(frac(k, cloneFresh(o.m))), minus = symbols(share).length ? share.k === 'neg' : evaluate(share, {}) < 0, size = minus ? tidy(neg(share)) : share;
  const got = isNum(size, 1) ? 'I' : size.k === 'num' ? `${toText(size)}I` : size.k === 'frac' && isNum(size.num, 1) ? `I/${toText(size.den)}` : `(${toText(size)})I`;
  const step = checked(e, { eq: o.side === 'lhs' ? eq(withC, e.rhs, e.rel) : eq(e.lhs, withC, e.rel), label: `the integral came back: I = … ${minus ? '−' : '+'} ${got}, so solve for I`, hints: h, factor: one, select: null, rule: 'solve for the integral' });
  return isErr(step) ? null : step;
}

/** the same by hand: an integral of this line is one an earlier line started from */
export function cameBackFrom(e: Eq, before: Eq[]): Checked | null {
  const now: Int[] = [];
  walk(e, n => { if (n.k === 'int') now.push(n); });
  if (!now.length) return null;
  for (const was of before) {
    const from: Int[] = [];
    walk(was, n => { if (n.k === 'int') from.push(n); });
    for (const t0 of from) {
      const o = originOf(was, t0);
      if (o) for (const t of now) { const r = key(was) === key(e) ? null : cameBack(e, o, t); if (r) return r; }
    }
  }
  return null;
}
