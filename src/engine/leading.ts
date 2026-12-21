// The leading term of an expression near a point, or far out: what is left of sin(tan x) − tan(sin x)
// as x → 0 is −x⁷/30. Pure. It works with series in t, where x = a + t (or x = 1/t toward ∞), and each
// coefficient is a polynomial in ln t, so x ln x, x^(1/x) and Stirling's n! have series too. Numbers
// stay exact. When two sides cancel past the terms kept, it starts again with more of them.
// leadingStep is the move: a limit keeps its value when its top and its bottom are each replaced by
// their leading term.
import { Node, Eq, Lim, num, sym, add, mul, frac, pow, fn, lim, evaluate, symbols, replace, key } from './ast';
import { Rat, rat, radd, rmul, rdiv, negate, fresh } from './terms';
import { simplify, newHints } from './simplify';
import { toText } from './print';
import { apart as factorsOf, rateOf, substitute } from './calculus';
import { expandAll, polyOf } from './rewrite';
import { CheckedResult, checked } from './moves';

const tidy = (n: Node) => simplify(n, newHints());

/* ---------- exact numbers ---------- */

/** a number: a fraction when it is one, else the expression for it (e, ln 2, √3/2) */
interface Num { r: Rat | null; n: Node | null; x: number }
const ofRat = (r: Rat): Num => { if (Math.abs(r.p) > 1e15 || r.q > 1e15) throw new Stop('too big'); return { r, n: null, x: r.p / r.q }; };
const whole = (k: number): Num => ofRat(rat(k));
const ofNode = (n: Node): Num => {
  const s = tidy(n), m = s.k === 'neg' ? s.arg : s, sign = s.k === 'neg' ? -1 : 1;
  if (m.k === 'num' && Number.isInteger(m.v)) return ofRat(rat(sign * m.v));
  if (m.k === 'frac' && m.num.k === 'num' && m.den.k === 'num' && Number.isInteger(m.num.v) && Number.isInteger(m.den.v)) return ofRat(rat(sign * m.num.v, m.den.v));
  return { r: null, n: s, x: evaluate(s, {}) };
};
const written = (a: Num): Node => (a.n ? fresh(a.n) : a.r!.q === 1 ? num(a.r!.p) : frac(num(a.r!.p), num(a.r!.q)));
const nil = (a: Num) => (a.r ? a.r.p === 0 : Math.abs(a.x) < 1e-11);
const plusN = (a: Num, b: Num): Num => (a.r && b.r ? ofRat(radd(a.r, b.r)) : nil(a) ? b : nil(b) ? a : ofNode(add([written(a), written(b)])));
const timesN = (a: Num, b: Num): Num => (a.r && b.r ? ofRat(rmul(a.r, b.r)) : nil(a) || nil(b) ? whole(0) : ofNode(mul([written(a), written(b)])));
const overN = (a: Num, b: Num): Num => (a.r && b.r ? ofRat(rdiv(a.r, b.r)) : ofNode(frac(written(a), written(b))));

/* ---------- series ---------- */

class Stop extends Error {}
/** cancelled as far as it was kept: try with more terms */
class More extends Error {}
/** a root of t: try with x = a + tᵈ */
class Finer extends Error { constructor(public by: number) { super('finer'); } }

/** a polynomial in ln t, lowest power first; empty for 0 */
type Coef = Num[];
/** Σ c[i]·t^(k + i), known up to (not including) t^end */
interface Series { k: number; c: Coef[]; end: number }

const trim = (c: Coef): Coef => { let n = c.length; while (n && nil(c[n - 1])) n--; return c.slice(0, n); };
const plusC = (a: Coef, b: Coef): Coef => trim(Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] && b[i] ? plusN(a[i], b[i]) : a[i] ?? b[i])));
const timesC = (a: Coef, b: Coef): Coef => {
  const out: Coef = Array.from({ length: a.length && b.length ? a.length + b.length - 1 : 0 }, () => whole(0));
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] = plusN(out[i + j], timesN(x, y)); }));
  return trim(out);
};
const scaleC = (a: Coef, s: Num): Coef => trim(a.map(x => timesN(x, s)));

const make = (k: number, c: Coef[], end: number): Series => {
  let i = 0;
  const kept = c.slice(0, Math.max(0, end - k)).map(trim);
  while (i < kept.length && !kept[i].length) i++;
  return i === kept.length ? { k: end, c: [], end } : { k: k + i, c: kept.slice(i), end };
};
const at = (s: Series, k: number): Coef => s.c[k - s.k] ?? [];
const plusS = (a: Series, b: Series): Series => { const k = Math.min(a.k, b.k), end = Math.min(a.end, b.end); return make(k, Array.from({ length: Math.max(0, end - k) }, (_, i) => plusC(at(a, k + i), at(b, k + i))), end); };
const timesS = (a: Series, b: Series): Series => {
  const k = a.k + b.k, end = Math.min(a.k + b.end, b.k + a.end), c: Coef[] = Array.from({ length: Math.max(0, end - k) }, () => []);
  a.c.forEach((x, i) => { if (x.length) b.c.forEach((y, j) => { if (i + j < c.length && y.length) c[i + j] = plusC(c[i + j], timesC(x, y)); }); });
  return make(k, c, end);
};
const scaleS = (a: Series, s: Num): Series => make(a.k, a.c.map(x => scaleC(x, s)), a.end);

/** the leading coefficient, when it is a plain number (no ln t in it) */
const head = (s: Series): Num => { if (!s.c.length) throw new More(); if (s.c[0].length > 1) throw new Stop('ln t leads'); return s.c[0][0]; };
/** s = lead·t^k·(1 + u), u → 0 */
function apart(s: Series): { lead: Num; u: Series } {
  const lead = head(s), one = overN(whole(1), lead);
  return { lead, u: make(1, s.c.slice(1).map(c => scaleC(c, one)), s.end - s.k) };
}
/** Σ a(j)·uʲ for u → 0 */
function compose(u: Series, a: (j: number) => Num): Series {
  let out = constant(a(0), u.end), p = constant(whole(1), u.end);
  for (let j = 1; j * Math.max(1, u.k) < u.end; j++) { p = timesS(p, u); if (!p.c.length) break; const c = a(j); if (!nil(c)) out = plusS(out, scaleS(p, c)); }
  return out;
}
const constant = (a: Num, end: number): Series => make(0, [[a]], end);
const factorial = (j: number) => { let f = 1; for (let i = 2; i <= j; i++) f *= i; return f; };

function inverse(s: Series): Series {
  const { lead, u } = apart(s), g = compose(u, j => whole(j % 2 ? -1 : 1));
  const r = scaleS(g, overN(whole(1), lead));
  return { ...r, k: r.k - s.k, end: r.end - s.k };
}
function power(s: Series, r: Rat): Series {
  if (r.q === 1 && r.p >= 0 && r.p <= 12) { let out = constant(whole(1), Math.max(1, s.end)); for (let i = 0; i < r.p; i++) out = i ? timesS(out, s) : s; return out; }
  const { lead, u } = apart(s), shift = (s.k * r.p) / r.q;
  if (!Number.isInteger(shift)) throw new Finer(r.q);
  if (lead.x < 0 && r.q % 2 === 0) throw new Stop('root of a negative');
  let b = whole(1);
  const binom: Num[] = [b], g = compose(u, j => { while (binom.length <= j) { const i = binom.length; b = timesN(b, ofRat(rdiv(radd(r, rat(1 - i)), rat(i)))); binom.push(b); } return binom[j]; });
  const of = lead.x < 0 ? scaleN(root(ofNode(negate(written(lead))), r), r.p % 2 ? -1 : 1) : root(lead, r), out = scaleS(g, of);
  return { ...out, k: out.k + shift, end: out.end + shift };
}
const root = (a: Num, r: Rat): Num => ofNode(pow(written(a), r.q === 1 ? num(r.p) : frac(num(r.p), num(r.q))));
const scaleN = (a: Num, k: number) => timesN(a, whole(k));

/** e^s: the constant comes out front, and e^(b ln t) is t^b */
function exp(s: Series): Series {
  if (s.k < 0) throw new Stop('grows like an exponential');
  const c0 = at(s, 0), u = make(1, s.c.slice(Math.max(0, 1 - s.k)), s.end), rest = s.k > 0 ? s : u;
  if (c0.length > 2) throw new Stop('ln² in an exponent');
  const b = c0[1]?.r ?? (c0[1] ? null : rat(0));
  if (!b) throw new Stop('t to an irrational power');
  if (b.q !== 1) throw new Finer(b.q);
  const g = compose(rest, j => ofRat(rat(1, factorial(j)))), out = c0[0] && !nil(c0[0]) ? scaleS(g, ofNode(pow(sym('e'), written(c0[0])))) : g;
  return { ...out, k: out.k + b.p, end: out.end + b.p };
}
function ln(s: Series): Series {
  const { lead, u } = apart(s);
  if (lead.x < 0) throw new Stop('ln of a negative');
  const g = compose(u, j => (j ? ofRat(rat(j % 2 ? 1 : -1, j)) : whole(0)));
  return plusS(g, make(0, [[ofNode(fn('ln', written(lead))), whole(s.k)]], g.end));
}
/** sin and cos of s, from its value at 0 */
function wave(s: Series, name: 'sin' | 'cos'): Series {
  if (s.k < 0) throw new Stop('swings for ever');
  if (at(s, 0).length > 1) throw new Stop('swings for ever');
  const c0 = at(s, 0)[0], u = s.k > 0 ? s : make(1, s.c.slice(1), s.end);
  const sin = compose(u, j => (j % 2 ? ofRat(rat(j % 4 === 1 ? 1 : -1, factorial(j))) : whole(0))), cos = compose(u, j => (j % 2 ? whole(0) : ofRat(rat(j % 4 ? -1 : 1, factorial(j)))));
  if (!c0) return name === 'sin' ? sin : cos;
  const S = ofNode(fn('sin', written(c0))), C = ofNode(fn('cos', written(c0)));
  return name === 'sin' ? plusS(scaleS(cos, S), scaleS(sin, C)) : plusS(scaleS(cos, C), scaleS(sin, scaleN(S, -1)));
}
const slope = (s: Series): Series => make(s.k - 1, s.c.map((c, i) => plusC(scaleC(c, whole(s.k + i)), c.slice(1).map((x, j) => scaleN(x, j + 1)))), s.end - 1);
/** ∫ s dt from 0, for s with no ln t and no 1/t in it */
function area(s: Series): Series {
  if (s.k < 0 || s.c.some(c => c.length > 1)) throw new Stop('no plain integral');
  return make(s.k + 1, s.c.map((c, i) => scaleC(c, ofRat(rat(1, s.k + i + 1)))), s.end + 1);
}
/** tan⁻¹, sin⁻¹, cos⁻¹: the value at 0, and the area under the derivative */
function inverseTrig(s: Series, name: 'atan' | 'asin' | 'acos'): Series {
  if (s.k < 0) {
    if (name !== 'atan') throw new Stop('outside −1 … 1');
    const right = head(s).x > 0 ? 1 : -1;
    return plusS(constant(ofNode(mul([frac(num(right), num(2)), sym('π')])), s.end - 2 * s.k), scaleS(inverseTrig(inverse(s), 'atan'), whole(-1)));
  }
  if (at(s, 0).length > 1) throw new Stop('ln t inside');
  const c0 = at(s, 0)[0] ?? whole(0), sq = timesS(s, s), one = constant(whole(1), sq.end);
  if (name !== 'atan' && Math.abs(Math.abs(c0.x) - 1) < 1e-9) throw new Stop('at an end of sin⁻¹');
  const rate = name === 'atan' ? inverse(plusS(one, sq)) : power(plusS(one, scaleS(sq, whole(-1))), rat(-1, 2));
  const d = area(timesS(slope(s), rate));
  return plusS(constant(ofNode(fn(name, written(c0))), d.end), name === 'acos' ? scaleS(d, whole(-1)) : d);
}

/* ---------- reading an expression ---------- */

/** where x is: a + side·tᵈ, or side·t^(−d) toward ∞ */
interface Point { v: string; a: Num | null; side: 1 | -1; d: number; end: number }

function read(n: Node, P: Point): Series {
  const has = (m: Node) => symbols(m).includes(P.v);
  if (!has(n)) { const c = ofNode(n); if (!Number.isFinite(c.x)) throw new Stop('no value'); return constant(c, P.end); }
  switch (n.k) {
    case 'sym': return P.a ? plusS(constant(P.a, P.end), make(P.d, [[whole(P.side)]], P.end)) : make(-P.d, [[whole(P.side)]], P.end);
    case 'neg': return scaleS(read(n.arg, P), whole(-1));
    case 'add': return n.terms.map(m => read(m, P)).reduce(plusS);
    case 'mul': return n.factors.map(m => read(m, P)).reduce(timesS);
    case 'frac': return timesS(read(n.num, P), inverse(read(n.den, P)));
    case 'sqrt': return power(read(n.arg, P), rat(1, 2));
    case 'pow': {
      if (!has(n.exp)) { const r = ofNode(n.exp).r; if (r) return power(read(n.base, P), r); }
      return exp(timesS(read(n.exp, P), log(n.base, P)));
    }
    case 'fn': switch (n.name) {
      case 'sin': case 'cos': return wave(read(n.arg, P), n.name);
      case 'tan': { const s = read(n.arg, P); return timesS(wave(s, 'sin'), inverse(wave(s, 'cos'))); }
      case 'ln': return log(n.arg, P);
      case 'log': return scaleS(log(n.arg, P), ofNode(frac(num(1), fn('ln', num(10)))));
      case 'asin': case 'acos': case 'atan': return inverseTrig(read(n.arg, P), n.name);
      case 'abs': { const s = read(n.arg, P); return head(s).x < 0 ? scaleS(s, whole(-1)) : s; }
    }
  }
  throw new Stop(`no series for ${n.k}`);
}
/** ln n, taken apart first, so that ln(n!/nⁿ) never meets n! itself */
function log(n: Node, P: Point): Series {
  if (!symbols(n).includes(P.v)) return read(fn('ln', n), P);
  if (n.k === 'mul') return n.factors.map(m => log(m, P)).reduce(plusS);
  if (n.k === 'frac') return plusS(log(n.num, P), scaleS(log(n.den, P), whole(-1)));
  if (n.k === 'pow') return timesS(read(n.exp, P), log(n.base, P));
  if (n.k === 'sqrt') return scaleS(log(n.arg, P), ofRat(rat(1, 2)));
  if (n.k === 'fn' && n.name === 'fact') return stirling(read(n.arg, P));
  return ln(read(n, P));
}
/** ln n! = n ln n − n + ½ ln(2πn) + 1/(12n) − 1/(360n³) + 1/(1260n⁵) − … */
function stirling(n: Series): Series {
  if (n.k >= 0 || head(n).x < 0) throw new Stop('n! only far out');
  const L = ln(n), half = ofRat(rat(1, 2)), inv = inverse(n), inv2 = timesS(inv, inv);
  const main = plusS(plusS(timesS(n, L), scaleS(n, whole(-1))), plusS(scaleS(L, half), constant(ofNode(frac(fn('ln', mul([num(2), sym('π')])), num(2))), L.end)));
  let p = inv, out = main;
  for (const r of [rat(1, 12), rat(-1, 360), rat(1, 1260), rat(-1, 1680)]) { out = plusS(out, scaleS(p, ofRat(r))); p = timesS(p, inv2); }
  // the terms left out start at 1/n⁹
  return make(out.k, out.c, Math.min(out.end, -9 * n.k));
}

/* ---------- the leading term ---------- */

/** c·t^k·(ln t)^j, where t is x − a (or 1/x toward ∞) and k may be a fraction */
export interface Leading { c: Node; x: number; k: Rat; j: number }

/** n near v = to, from the right (or from −∞: side −1), as its leading term; null when it has no such series */
export function leading(n: Node, v: string, to: Node, side: 1 | -1): Leading | null {
  const goal = evaluate(to, {});
  if (Number.isNaN(goal) || symbols(n).some(s => s !== v && s !== 'e' && s !== 'π')) return null;
  let d = 1;
  for (const end of [6, 10, 16, 26]) for (;;) {
    try {
      const s = read(n, { v, a: Number.isFinite(goal) ? ofNode(to) : null, side: Number.isFinite(goal) ? side : goal > 0 ? 1 : -1, d, end: end * d });
      if (!s.c.length) break;
      const top = s.c[0], c = top[top.length - 1];
      return { c: written(c), x: c.x, k: rat(s.k, d), j: top.length - 1 };
    } catch (e) {
      if (e instanceof More) break;
      if (!(e instanceof Finer) || d * e.by > 12) { if (e instanceof Stop || e instanceof Finer) return null; throw e; }
      d *= e.by;
    }
  }
  return null;
}

/** c·(x − a)^k·ln(x − a)^j as it is written, or null when the two sides of a don't agree on one */
function shown(n: Node, L: Lim): { node: Node; k: number } | null {
  const goal = evaluate(L.to, {}), far = !Number.isFinite(goal);
  const right = L.side === '-' ? null : leading(n, L.v, L.to, 1), left = far || L.side === '+' ? null : leading(n, L.v, L.to, -1);
  const one = right ?? left;
  if (!one) return null;
  // t is x − a to the right of a, and a − x to the left of it
  const flips = (k: Rat) => (k.q % 2 ? (k.p % 2 ? -1 : 1) : NaN);
  if (!far && !L.side && !(right && left && left.k.p === right.k.p && left.k.q === right.k.q && !right.j && !left.j && Math.abs(left.x - flips(right.k) * right.x) < 1e-9 * (1 + Math.abs(right.x)))) return null;
  const k = far ? rat(-one.k.p, one.k.q) : one.k, sign = L.side === '-' || goal === -Infinity ? flips(k) : 1;
  if (Number.isNaN(sign) || (one.j && sign < 0)) return null;
  const x = (): Node => (far || goal === 0 ? sym(L.v) : tidy(add([sym(L.v), negate(fresh(L.to))])));
  const parts = [...(k.p ? [k.p === k.q ? x() : pow(x(), written(ofRat(rat(Math.abs(k.p), k.q))))] : [])], logs = one.j ? [pow(fn('ln', x()), num(one.j))] : [];
  // toward ∞ the ln t kept inside is −ln x
  const c = sign * (far && one.j % 2 ? -1 : 1) < 0 ? negate(fresh(one.c)) : fresh(one.c);
  const top = [c, ...(k.p > 0 ? parts : []), ...logs], up = top.length > 1 ? mul(top) : top[0];
  return { node: tidy(k.p < 0 ? frac(up, parts[0]) : up), k: k.p / k.q };
}

/** a limit with its top and bottom (or all of it) replaced by their leading terms */
export function leadingStep(e: Eq, L: Lim): CheckedResult {
  if (L.v.includes(',')) return { error: 'Leading terms are for a limit in one letter.' };
  const F = L.arg.k === 'frac' ? L.arg : null, top = F && shown(F.num, L), bottom = F && shown(F.den, L);
  const both = top && bottom ? { node: frac(top.node, bottom.node), text: `${toText(F.num)} is like ${toText(top.node)}` } : null;
  const all = both ? null : shown(L.arg, L);
  const next = both?.node ?? all?.node;
  if (!next) return { error: 'No series in powers here, so there is no leading term to take.' };
  if (key(next) === key(L.arg)) return { error: 'These are the leading terms already.' };
  const goal = evaluate(L.to, {}), side = L.side === '-' ? -1 : 1;
  // closer and closer in, f over its leading term goes to 1 (until rounding takes over, or n! gets too big)
  const ratio = (h: number) => { const x = Number.isFinite(goal) ? goal + side * h : Math.sign(goal) * Math.round(1 / h); return evaluate(L.arg, { [L.v]: x }) / evaluate(next, { [L.v]: x }); };
  const nearest = [0.3, 0.1, 0.03, 0.01, 6e-3, 1e-3, 1e-4, 1e-6].map(ratio).filter(Number.isFinite).reduce((a, b) => (Math.abs(b - 1) < Math.abs(a - 1) ? b : a), Infinity);
  return checked(e, {
    eq: replace(e, L.id, lim(L.v, fresh(L.to), next, L.side, L.id)), label: `leading terms: ${both ? both.text : `${toText(L.arg)} is like ${toText(next)}`}`, hints: newHints(), factor: () => 1, select: null, rule: 'leading terms',
    check: () => [[Math.abs(nearest - 1) < 0.03 ? 1 : nearest, 1]],
  });
}

/** p(n)/bⁿ with b > 1: 3ⁿ outgrows every power of n, so this goes to 0 */
export function outgrown(n: Node, v: string): boolean {
  if (n.k === 'neg') return outgrown(n.arg, v);
  const b = n.k === 'frac' ? rateOf(n.den, v) : null;
  return n.k === 'frac' && !!b && polyOf(expandAll(n.num, newHints()))?.v === v && evaluate(b, {}) > 1;
}

/** 2ⁿ/(3ⁿ − 2ⁿ) toward ∞: top and bottom ÷ the biggest power on the bottom, so every piece left is a
 *  number or a power of something below 1. A power of n beside them stays: n²/2ⁿ still goes to 0 */
export function biggestPower(e: Eq, L: Lim): CheckedResult {
  const F = L.arg, v = L.v, no = { error: 'No power like 3ⁿ on the bottom to divide by.' };
  if (F.k !== 'frac' || F.den.k !== 'add' || evaluate(L.to, {}) !== Infinity) return no;
  const terms = (n: Node) => (n.k === 'add' ? n.terms : [n]);
  const size = (t: Node) => { const b = rateOf(t, v); return b ? Math.abs(evaluate(b, {})) : NaN; };
  // every term is c·bⁿ, or grows slower than any of them
  const slow = (t: Node) => { const f = factorsOf(t, v); return !f.rest.length; };
  const all = [...terms(F.num), ...terms(F.den)], below = terms(F.den).filter(t => !slow(t));
  if (!below.length || !all.every(t => slow(t) || size(t) > 0)) return no;
  const big = below.reduce((a, b) => (size(b) > size(a) ? b : a)), B = rateOf(big, v)!;
  if (!(size(big) > 1)) return no;
  const over = (t: Node): Node => {
    if (slow(t)) return frac(fresh(t), pow(tidy(fresh(B)), sym(v)));
    const c = tidy(substitute(fresh(t), v, num(0))), b = tidy(frac(fresh(rateOf(t, v)!), fresh(B)));
    return b.k === 'num' && b.v === 1 ? c : mul([c, pow(b, sym(v))]);
  };
  const side = (n: Node) => { const ts = terms(n).map(over); return tidy(ts.length > 1 ? add(ts) : ts[0]); };
  return checked(e, {
    eq: replace(e, L.id, lim(v, fresh(L.to), frac(side(F.num), side(F.den)), L.side, L.id)), label: `top and bottom ÷ ${toText(pow(tidy(fresh(B)), sym(v)))}`, hints: newHints(), factor: () => 1, select: null, rule: 'divide by the biggest power',
  });
}
