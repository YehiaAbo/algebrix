// Calculus steps, one rule at a time: the derivative rules (power, product, quotient, chain…),
// limits (plug in, L'Hôpital), differentiating both sides, and the definition of the
// derivative. Every step goes through the same numeric check as an algebra move: the kernel
// in calculus.ts says what a derivative or limit is worth.
import { Node, Cross, Eq, Int, Deriv, Lim, num, sym, add, cross, mul, neg, frac, pow, sqrt, fn, call, deriv, lim, eq, int, sum, findPath, replace, walk, cloneFresh, evaluate, symbols, relOf, primed, slopeAlongName, isDiff, Env, children, withChildren, partial, vec, grad, varOrder, isVector, vectorValue, Grad, key } from './ast';
import { counts, dependsOn, derivative, plainNumber, substitute, unknowns } from './calculus';
import { checked, CheckedResult, Checked, isErr, indefiniteVars } from './moves';
import { gcd, negate } from './terms';
import { newHints, simplify } from './simplify';
import { finiteTerms, geometric, pSeries, writeOut } from './seriesmoves';
import { Origin, cameBack, originOf } from './cameback';
import { newD, restIn } from './halfway';
import { tangent, trigRewrite, trigSub } from './trigint';
import { otherOrder, polarFits, regionOf, toPolar } from './regions';
import { asWritten, quick as known, intStep, uSub, byParts, plugBounds, backSub } from './integrate';
import { toText } from './print';
import { brief, onlySome, timesOne } from './general';
import { distributeNode, expandAll } from './rewrite';
import { knownSum, standing, takeApart } from './sums';
import { averaged } from './symmetry';
import { knownIntegral } from './knownint';
import { backwardsStep } from './backwards';
import { zetaSum } from './zeta';
import { trick } from './definite';
import { Sub } from './substitutions';
import { comeOut, readOff } from './under';
import { bySeries, strips, sumAsIntegral } from './swaps';
import { longName } from './letters';
import { isNum, isZero } from './small';
import { isPlain, surfaceOf } from './surfaces';
import { limit2Step, limitStep, passed, splitSummand, squeezedSum, telescopeSummand } from './limits';

export const one = () => 1;
export const fresh = cloneFresh;

/** a product without the clutter: numbers (and number fractions) multiplied together in front,
 *  1s dropped, 0 wins; a fraction coefficient goes underneath: x^4/4, 2x^3/3 */
export function times(...fs: Node[]): Node {
  let p = 1, q = 1;
  const rest: Node[] = [];
  const take = (f: Node) => {
    if (f.k === 'mul') return f.factors.forEach(take);
    if (f.k === 'num') { p *= f.v; return; }
    if (f.k === 'neg') { p = -p; return take(f.arg); }
    if (f.k === 'frac' && f.den.k === 'num' && f.den.v !== 0) { q *= f.den.v; return take(f.num); }
    rest.push(f);
  };
  fs.forEach(take);
  if (p === 0) return num(0);
  const g = gcd(Math.round(Math.abs(p)), Math.round(Math.abs(q))) || 1;
  if (Number.isInteger(p) && Number.isInteger(q)) { p /= g; q /= g; }
  if (q < 0) { p = -p; q = -q; }
  // powers of numbers, then simple pieces (letters, powers of letters) read best in front: 2x·cos(x²)
  const simple = (n: Node) => n.k === 'sym' || (n.k === 'pow' && n.base.k === 'sym');
  const letter = (n: Node) => (n.k === 'sym' ? n.name : n.k === 'pow' && n.base.k === 'sym' ? n.base.name : '');
  // and a constant's letter before the variables, as written: kx, ax², not xk
  const rank = (n: Node) => { const l = letter(n), i = ['x', 'y', 'z', 't'].indexOf(l); return i >= 0 ? i : /^[a-df-zA-Zα-ω]$/.test(l) ? -1 : 9; };
  const sorted = [...rest.filter(plainNumber), ...rest.filter(simple).sort((a, b) => rank(a) - rank(b)), ...rest.filter(f => !simple(f) && !plainNumber(f))];
  const body = (c: number): Node => {
    if (!sorted.length) return num(c);
    if (c === 1) return sorted.length === 1 ? sorted[0] : mul(sorted);
    if (c === -1) return neg(sorted.length === 1 ? sorted[0] : mul(sorted));
    return mul([num(c), ...sorted]);
  };
  if (q === 1) return body(p);
  const top = body(Math.abs(p));
  return p < 0 ? neg(frac(top, num(q))) : frac(top, num(q));
}

/** a sum without zeros */
export function plus(...ts: Node[]): Node {
  const kept = ts.flatMap(t => (t.k === 'add' ? t.terms : [t])).filter(t => !isNum(t, 0));
  return kept.length === 0 ? num(0) : kept.length === 1 ? kept[0] : add(kept);
}

/** n − 1, kept exact: 3 → 2, 1/2 → −1/2 */
function minusOne(n: Node): Node {
  if (n.k === 'num') return num(n.v - 1);
  if (n.k === 'frac' && n.num.k === 'num' && n.den.k === 'num') return n.num.v - n.den.v < 0 ? neg(frac(num(n.den.v - n.num.v), num(n.den.v))) : frac(num(n.num.v - n.den.v), num(n.den.v));
  if (n.k === 'neg' && n.arg.k === 'num') return num(-n.arg.v - 1);
  return add([fresh(n), num(-1)]);
}

const powOf = (b: Node, e: Node): Node => (isNum(e, 1) ? b : isNum(e, 0) ? num(1) : pow(b, e));

/** what d/dv of fn(u) is, before the chain factor */
function outer(name: string, u: Node): Node {
  const U = () => fresh(u);
  switch (name) {
    case 'sin': return fn('cos', U());
    case 'cos': return neg(fn('sin', U()));
    case 'tan': return frac(num(1), pow(fn('cos', U()), num(2)));
    case 'asin': return frac(num(1), sqrt(add([num(1), neg(pow(U(), num(2)))])));
    case 'acos': return neg(frac(num(1), sqrt(add([num(1), neg(pow(U(), num(2)))]))));
    case 'atan': return frac(num(1), add([num(1), pow(U(), num(2))]));
    case 'ln': return frac(num(1), U());
    case 'log': return frac(num(1), mul([U(), fn('ln', num(10))]));
    default: return frac(U(), fn('abs', U()));
  }
}
const FN_NAME: Record<string, string> = { asin: 'sin⁻¹', acos: 'cos⁻¹', atan: 'tan⁻¹', abs: '|u|' };

export interface Ctx { v: string; dep: string[]; partial?: boolean }
const dep = (n: Node, c: Ctx) => dependsOn(n, c.v, c.dep);

/** the derivatives you'd just write down: constants, x, xⁿ, c·xⁿ, sin x, eˣ, ln x, and sums of them */
function quick(u: Node, c: Ctx): { d: Node; label: string } | null {
  // a vector written out changes entry by entry
  if (u.k === 'vec') { const qs = u.items.map(x => quick(x, c)); return qs.every(Boolean) ? { d: vec(qs.map(q => q!.d)), label: 'entry by entry' } : null; }
  if (!dep(u, c)) return { d: num(0), label: 'constant rule' };
  if (u.k === 'sym') return u.name === c.v ? { d: num(1), label: `d/d${c.v} ${c.v} = 1` } : { d: sym(c.partial ? slopeAlongName(u.name, c.v) : primed(u.name)), label: `${u.name} depends on ${c.v}` };
  if (u.k === 'pow' && u.base.k === 'sym' && u.base.name === c.v && !dep(u.exp, c)) return { d: times(fresh(u.exp), powOf(fresh(u.base), minusOne(u.exp))), label: 'power rule' };
  if (u.k === 'pow' && u.base.k === 'sym' && u.base.name === 'e' && u.exp.k === 'sym' && u.exp.name === c.v) return { d: fresh(u), label: `d/d${c.v} e^${c.v} = e^${c.v}` };
  if (u.k === 'sqrt' && u.arg.k === 'sym' && u.arg.name === c.v) return { d: frac(num(1), mul([num(2), fresh(u)])), label: 'power rule' };
  if (u.k === 'fn' && u.arg.k === 'sym' && u.arg.name === c.v && u.name !== 'abs') return { d: outer(u.name, u.arg), label: `derivative of ${FN_NAME[u.name] ?? u.name}` };
  // 1/x² is x⁻², so −2/x³
  if (u.k === 'frac' && !dep(u.num, c) && ((u.den.k === 'sym' && u.den.name === c.v) || (u.den.k === 'pow' && u.den.base.k === 'sym' && u.den.base.name === c.v && u.den.exp.k === 'num'))) {
    const n = u.den.k === 'pow' ? (u.den.exp as Extract<Node, { k: 'num' }>).v : 1;
    return { d: times(num(-1), frac(times(num(n), fresh(u.num)), pow(sym(c.v), num(n + 1)))), label: 'power rule' };
  }
  if (u.k === 'neg') { const q = quick(u.arg, c); return q && { d: times(num(-1), q.d), label: q.label }; }
  // t/3 is t times a number, like 3t
  if (u.k === 'frac' && !dep(u.den, c)) { const q = quick(u.num, c); return q && { d: frac(q.d, fresh(u.den)), label: q.label }; }
  if (u.k === 'mul') {
    const consts = u.factors.filter(f => !dep(f, c)), vars = u.factors.filter(f => dep(f, c));
    if (vars.length !== 1) return null;
    const q = quick(vars[0], c);
    return q && { d: times(...consts.map(fresh), q.d), label: q.label };
  }
  if (u.k === 'add') {
    const qs = u.terms.map(t => quick(t, c));
    if (!qs.every(Boolean)) return null;
    return { d: plus(...qs.map(q => q!.d)), label: 'sum rule' };
  }
  return null;
}

/** d/dv u written out nicely: the quick rules, else the kernel's answer tidied */
export function prettyDerivative(u: Node, v: string): Node {
  const q = quick(u, { v, dep: [] });
  if (q) return q.d;
  const d = derivative(u, v);
  return d ? simplify(d, newHints()) : deriv(v, fresh(u));
}

/** d/dv w as the next piece of a rule: worked out if it is simple, otherwise left to do */
export const inner = (w: Node, c: Ctx): Node => quick(w, c)?.d ?? (c.partial ? partial : deriv)(c.v, fresh(w), c.dep);

/** n², with a power's own exponent doubled: the bottom of (…)/(x²)² is x⁴ */
const squared = (n: Node): Node => (n.k === 'pow' && n.exp.k === 'num' ? pow(fresh(n.base), num(2 * n.exp.v)) : n.k === 'sqrt' ? fresh(n.arg) : pow(fresh(n), num(2)));

/** the one rule that fits the outside of u */
function rule(u: Node, c: Ctx): { d: Node; label: string } | { error: string } {
  const q = quick(u, c);
  if (q) return q;
  switch (u.k) {
    case 'vec': return { d: vec(u.items.map(x => inner(x, c))), label: 'entry by entry' };
    case 'cross': return { d: plus(...(dep(u.a, c) ? [cross(inner(u.a, c), fresh(u.b))] : []), ...(dep(u.b, c) ? [cross(fresh(u.a), inner(u.b, c))] : [])), label: 'product rule, in this order' };
    case 'add': return { d: plus(...u.terms.map(t => inner(t, c))), label: 'sum rule' };
    case 'neg': return { d: times(num(-1), inner(u.arg, c)), label: 'constant multiple' };
    case 'mul': {
      const consts = u.factors.filter(f => !dep(f, c)), vars = u.factors.filter(f => dep(f, c));
      if (consts.length) return { d: times(...consts.map(fresh), inner(vars.length === 1 ? vars[0] : mul(vars), c)), label: 'constant multiple' };
      const a = vars[0], b = vars.length === 2 ? vars[1] : mul(vars.slice(1));
      return { d: plus(times(inner(a, c), fresh(b)), times(fresh(a), inner(b, c))), label: 'product rule' };
    }
    case 'frac': {
      if (!dep(u.den, c)) return { d: frac(inner(u.num, c), fresh(u.den)), label: 'constant multiple' };
      const top = plus(times(inner(u.num, c), fresh(u.den)), times(num(-1), fresh(u.num), inner(u.den, c)));
      return { d: frac(top, squared(u.den)), label: 'quotient rule' };
    }
    case 'pow': {
      const { base, exp } = u;
      if (!dep(exp, c)) return { d: times(fresh(exp), powOf(fresh(base), minusOne(exp)), inner(base, c)), label: 'chain rule (power)' };
      const isE = base.k === 'sym' && base.name === 'e';
      if (!dep(base, c)) return { d: times(fresh(u), ...(isE ? [] : [fn('ln', fresh(base))]), inner(exp, c)), label: isE ? 'chain rule (eᵘ)' : 'exponential rule' };
      return { d: times(fresh(u), inner(mul([fresh(exp), fn('ln', fresh(base))]), c)), label: 'logarithmic differentiation' };
    }
    case 'sqrt': return { d: frac(inner(u.arg, c), mul([num(2), fresh(u)])), label: 'chain rule (√)' };
    // ln|u| has the slope of ln u: u′/u
    case 'fn': if (u.name === 'ln' && u.arg.k === 'fn' && u.arg.name === 'abs') return { d: frac(inner(u.arg.arg, c), fresh(u.arg.arg)), label: 'the slope of ln|u| is u′/u' };
      return { d: times(outer(u.name, u.arg), inner(u.arg, c)), label: u.name === 'abs' ? 'derivative of |u|' : `chain rule (${FN_NAME[u.name] ?? u.name})` };
    case 'call': if (u.arg.k === 'vec') return { error: `Unfold ${u.name} first (Tab u): it takes several inputs.` };
      return { d: times(call(primed(u.name), fresh(u.arg)), inner(u.arg, c)), label: u.arg.k === 'sym' && u.arg.name === c.v ? `${u.name}′` : `chain rule (${u.name})` };
    case 'int': {
      // an antiderivative's slope is what was integrated (the fundamental theorem)
      if (!(u.lo && u.hi) && u.v === c.v) return { d: fresh(u.arg), label: 'fundamental theorem' };
      // Leibniz's rule: d/dt ∫ₐᵇ f dx = ∫ₐᵇ ∂f/∂t dx + f(b)·b′ − f(a)·a′
      const under = u.v !== c.v && dep(u.arg, c) ? [int(u.v, quick(u.arg, c)?.d ?? partial(c.v, fresh(u.arg)), u.lo && fresh(u.lo), u.hi && fresh(u.hi))] : [];
      const ends = u.lo && u.hi ? [[u.hi, 1], [u.lo, -1]].filter(([b]) => dep(b as Node, c)).map(([b, s]) => times(num(s as number), substitute(fresh(u.arg), u.v, b as Node), inner(b as Node, c))) : [];
      if (!under.length && !ends.length) return { d: num(0), label: 'constant rule' };
      return { d: plus(...under, ...ends), label: under.length ? 'Leibniz rule: d/d' + c.v + ' under the ∫' : 'fundamental theorem' };
    }
    case 'sum': {
      if (u.prod || dep(u.lo, c) || dep(u.hi, c)) return { error: 'No rule for that: the bounds move, or it is a product.' };
      return { d: sum(u.v, fresh(u.lo), fresh(u.hi), inner(u.arg, c)), label: 'term by term' };
    }
    default: return { error: 'There is no derivative rule for that yet.' };
  }
}

const hasKind = (n: Node, k: 'deriv' | 'lim') => { let f = false; walk(n, m => { if (m.k === k) f = true; }); return f; };
export const hasDeriv = (n: Node) => hasKind(n, 'deriv');
export const hasLim = (n: Node) => hasKind(n, 'lim');

/** the derivative to work on: the one aimed at (or around the aim), innermost first */
function derivTarget(e: Eq, sel: string | null): Deriv | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  const around = path ? ([...path].reverse().find(n => n.k === 'deriv') as Deriv | undefined) : undefined;
  let start: Node | undefined = around;
  // aimed at a piece that holds derivatives: the first one inside it
  if (!start && path) walk(path[path.length - 1], n => { if (!start && n.k === 'deriv') start = n; });
  if (!start) walk(e, n => { if (!start && n.k === 'deriv') start = n; });
  if (!start) return null;
  let d = start as Deriv;
  for (;;) {
    let next: Deriv | null = null;
    walk(d.arg, n => { if (!next && n.k === 'deriv') next = n; });
    if (!next) return d;
    d = next;
  }
}

/** one rule on one derivative: C + d, or a step of e */
export function derivStep(e: Eq, sel: string | null): CheckedResult {
  const D = derivTarget(e, sel);
  if (!D) return { error: 'No derivative here. C + d takes one.' };
  if (hasLim(D.arg)) return { error: 'Work out the limit inside first.' };
  const r = rule(D.arg, { v: D.v, dep: D.dep ?? [], partial: D.partial });
  if ('error' in r) return r;
  return checked(e, { eq: replace(e, D.id, r.d), label: r.label, hints: newHints(), factor: one, select: null, rule: r.label });
}

/* ---------- e: finish all the calculus ---------- */

/** derivatives, limits, integrals, bounds or sums still to work out */
export const hasCross = (n: Node) => { let f = false; walk(n, m => { if (isCross(m)) f = true; }); return f; };
export const hasCalc = (n: Node) => { let f = false; walk(n, m => { if ((CALC.includes(m.k) && !(m.k === 'sum' && standing(m))) || isDot(m) || isCross(m)) f = true; }); return f; };
/** ⟨…⟩ × ⟨…⟩, both written out */
const isCross = (n: Node) => n.k === 'cross' && !!entries(n.a) && !!entries(n.b);
/** two vectors side by side: a dot product to work out */
const isDot = (n: Node) => n.k === 'mul' && n.factors.filter(f => f.k === 'vec').length === 2;
const CALC = ['deriv', 'lim', 'int', 'at', 'sum', 'grad'];

/** the innermost piece of calculus: children before parents, left to right */
function nextCalc(n: Node): Node | null {
  // d/dt of an integral with t inside: Leibniz first, so the integral that is left is the easier one
  if (n.k === 'deriv' && n.arg.k === 'int' && n.arg.v !== n.v && dependsOn(n.arg.arg, n.v, n.dep)) return n;
  // d/dx ∫₀ˣ f is f(x), whether or not the ∫ can be done
  if (n.k === 'deriv' && movingEnd(n.arg, n.v)) return n;
  // a limit of sums that is an integral: before the Σ inside is tried by itself
  if (n.k === 'lim' && strips(n)) return n;
  // lim (∫₀ˣ sin(t²) dt)/x³: L'Hôpital undoes the ∫; lim (∏ …)^(1/n): ln makes it a Σ; lim Σ 1/√(n² + k): a squeeze
  if (n.k === 'lim' && wholeFirst(n)) return n;
  // ∫ d/dx(F) dx: the fundamental theorem gives F back, with no need to work the derivative out
  if (n.k === 'int' && !n.lo && n.arg.k === 'deriv' && n.arg.v === n.v && !n.arg.partial) return n;
  for (const c of children(n)) { const t = nextCalc(c); if (t) return t; }
  return (CALC.includes(n.k) && !(n.k === 'sum' && standing(n))) || isDot(n) || isCross(n) ? n : null;
}

/** is there an ∫ in n with v in one of its bounds? */
function movingEnd(n: Node, v: string): boolean {
  let moving = false;
  walk(n, m => { if (m.k === 'int' && [m.lo, m.hi].some(b => b && dependsOn(b, v))) moving = true; });
  return moving;
}
/** (∏ …)^(1/n) */
export const ofProduct = (n: Node) => n.k === 'pow' && n.base.k === 'sum' && !!n.base.prod;

/** is a limit easier than the ∫, ∏ or Σ inside it? */
function wholeFirst(L: Lim): boolean {
  const A = L.arg;
  if (A.k === 'sum') return !isErr(squeezedSum({ k: 'eq', id: 'whole', lhs: L, rhs: num(0), rel: 'expr' }, L));
  if (ofProduct(A)) return true;
  let slope = false;
  walk(A, n => { if (n.k === 'deriv') slope = true; });
  return A.k === 'frac' && !slope && movingEnd(A, L.v);
}

const ROUND = 'This keeps going round without finishing. Try another route by hand.';

/** a way by the rules that is longer than this is worth comparing with the answer read backwards */
const LONG = 12;
/** the steps that work out every derivative, limit and integral, in order; stops at the first
 *  one that won't go. subs: u-substitutions in force (u → what it stands for), to put back.
 *  By the rules first; an integral they can't finish, or only the long way round, is read backwards */
export function finishCalc(e: Eq, subs: Record<string, Node> = {}): { steps: Checked[]; stuck?: string } {
  const byRules = work(e, subs, false);
  let ints = false;
  walk(e, n => { if (n.k === 'int') ints = true; });
  if (!ints || (!byRules.stuck && byRules.steps.length <= LONG)) return byRules;
  const other = work(e, subs, true);
  if (!other.stuck && (byRules.stuck || other.steps.length < byRules.steps.length / 2)) return other;
  return (byRules.stuck && recut(e, subs)) || byRules;
}
/** ∫∫ that no rule finishes as it is written: in polar, or the other way round */
function recut(e: Eq, subs: Record<string, Node>): { steps: Checked[] } | null {
  if (!regionOf(e)) return null;
  const polar = toPolar(e);
  for (const r of [polarFits(polar) ? polar : null, otherOrder(e)]) {
    const rest = r && !isErr(r) ? work(r.eq, subs, false) : null;
    if (rest && !rest.stuck) return { steps: [r as Checked, ...rest.steps] };
  }
  return null;
}

/** ∫ from ∞ to 0 (a substitution turned it round) is minus the one from 0 to ∞ */
function endsInOrder(e: Eq, T: Int): Checked | null {
  if (!T.lo || !T.hi || symbols(T.lo).concat(symbols(T.hi)).some(s => !'πe∞'.includes(s)) || !(evaluate(T.lo, {}) > evaluate(T.hi, {})) || known(T.arg, T.v)) return null;
  const r = checked(e, { eq: replace(e, T.id, int(T.v, simplify(neg(cloneFresh(T.arg)), newHints()), cloneFresh(T.hi), cloneFresh(T.lo))), label: 'ends in order: turning them round is a minus', hints: newHints(), factor: () => 1, select: null, rule: 'bounds' });
  return isErr(r) ? null : r;
}

function work(e: Eq, subs: Record<string, Node>, backwards: boolean): { steps: Checked[]; stuck?: string } {
  const steps: Checked[] = [];
  const active = { ...subs };
  let cur = e;
  // by parts on a side that is one integral: if that integral comes back (eˣ sin x), solve for it
  let origin: Origin | null = null, parts = 0, trigs = 0, tsubs = 0, rounds = 0;
  const been = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const t = nextCalc(cur);
    // the same line again: the steps only go round from here
    if (t && been.has(key(cur))) return { steps, stuck: ROUND };
    been.add(key(cur));
    let r: CheckedResult;
    if (!t) {
      // all worked out: put any u back, the last one named first (w = 1 − u² before u = 2x)
      const u = Object.keys(active).reverse().find(w => symbols(cur).includes(w));
      if (!u) break;
      r = backSub(cur, u, active[u]);
      delete active[u];
    } else if (t.k === 'deriv' && t.under) {
      // ∫ f d(g): read off in g, or d(g) worked out and the rules as usual
      const T = findPath(cur, t.id)!.filter((n): n is Int => n.k === 'int').pop()!, out = readOff(cur, T);
      r = out && !isErr(out) ? out : checked(cur, comeOut(cur, t.id) as Checked);
    } else if (t.k === 'deriv') r = derivStep(cur, t.id);
    else if (t.k === 'lim' && t.v.includes(',')) {
      // two letters: a plug-in, a squeeze, or two paths that disagree (which ends it)
      r = limit2Step(cur, t.id);
      if (!isErr(r) && r.answer) { steps.push(r); return { steps }; }
    }
    else if (t.k === 'lim') {
      r = limitStep(cur, t, rounds);
      if (!isErr(r) && r.rule === "L'Hôpital") rounds++;
    } else if (t.k === 'at') r = plugBounds(cur, t.id);
    else if (t.k === 'sum') {
      r = typeof finiteTerms(t) === 'string' ? geometric(cur, t.id) : writeOut(cur, t.id);
      if (isErr(r)) r = takeApart(cur, t) ?? r;
      if (isErr(r) && /^Not geometric/.test(r.error)) { const q = pSeries(cur, t.id); if (!isErr(q) || q.error !== 'Not a p-series.') r = q; }
      // a known sum (telescoping), else a fraction of polynomials split first: Σ 1/(n(n + 1)) = Σ (1/n − 1/(n + 1))
      if (isErr(r)) { const k = knownSum(cur, t.id); if (!isErr(k)) r = k; else { if (!/no simple closed form/.test(r.error)) r = telescopeSummand(cur, t) ?? (t.prod ? null : splitSummand(cur, t) ?? zetaSum(cur, t) ?? passed(sumAsIntegral(cur, t))) ?? r; } }
    }
    else if (t.k === 'grad') r = gradStep(cur, t.id);
    else if (t.k === 'mul') r = dotStep(cur, t.id);
    else if (t.k === 'cross') r = crossStep(cur, t.id);
    else {
      const turned = t.k === 'int' ? endsInOrder(cur, t) : null;
      const back = turned ?? (origin && t.k === 'int' ? cameBack(cur, origin, t) : null);
      r = back ?? intStep(cur, t.id);
      if (backwards && t.k === 'int' && !back && !known(t.arg, t.v)) {
        const F = backwardsStep(cur, t.id), half = isErr(F) ? tangent(cur, t.id, Object.keys(active)) : null;
        if (!isErr(F)) r = F;
        else if (half && !isErr(half.move)) { r = half.move; if (half.u && half.g && !t.lo) active[half.u] = half.g; }
      }
      // an indefinite one inside a definite one: nothing else will fix that, it needs bounds
      if (isErr(r) && /has no bounds/.test(r.error)) return { steps, stuck: r.error };
      // left half in a letter that was named by hand: dx first, then what is left of x
      if (isErr(r) && t.k === 'int') { const half = [newD, restIn].map(go => go(cur, t.id)).find(m => !isErr(m)); if (half) r = half; }
      if (isErr(r) && t.k === 'int') { const k = knownIntegral(cur, t.id) ?? tanFirst(cur, t) ?? passed(bySeries(cur, t)); if (k) r = k; }
      if (isErr(r)) {
        const taken = Object.keys(active), s = uSub(cur, t.id, taken);
        // a substitution without bounds: its letter waits to be put back
        const took = (s: Sub) => { if (s.u && s.g && !(t.k === 'int' && t.lo)) active[s.u] = s.g; return s.move; };
        let odd: Sub | null, ts: Sub;
        if (!isErr(s.move) && s.u && s.g) { r = s.move; if (s.side) active[s.u] = s.g; }
        else if ((odd = trick(cur, t, taken))) { r = odd.move; if (odd.side && odd.u && odd.g) active[odd.u] = odd.g; }
        else if (t.k === 'int' && expOver(cur, t)) r = expOver(cur, t)!;
        else if (!isErr(trigRewrite(cur, t.id)) && trigs++ < 4) r = trigRewrite(cur, t.id);
        else if (t.k === 'int' && tsubs < 1 && !isErr((ts = trigSub(cur, t.id, false, taken)).move)) { r = took(ts); tsubs++; }
        // a polynomial inside: multiply it out, never by parts (that only goes round)
        else if (polyInside(t) && expandInside(cur, t, true)) r = expandInside(cur, t, true)!;
        else {
          const b = byParts(cur, t.id);
          if (!isErr(b)) {
            if (++parts > 4) return { steps, stuck: 'By parts keeps going without the integral getting simpler. Try another u (aim at it, then C + b).' };
            // what the side was, to solve for this integral if it comes back
            if (t.k === 'int') origin ??= originOf(cur, t);
            r = b;
          } else { const x = expandInside(cur, t); if (x) r = x; }
        }
        if (isErr(r) && t.k === 'int') { const w = tangent(cur, t.id, taken); if (!isErr(w.move)) r = took(w); }
        // stuck only because the sign of a letter decides where u ends up: say that, not "no rule"
        if (isErr(r) && isErr(s.move) && /depending on the sign/.test(s.move.error)) r = s.move;
      }
    }
    if (isErr(r)) return { steps, stuck: r.error };
    steps.push(r);
    cur = r.eq;
    // F(b) − F(a) just written; an inner integral just worked out, for the outer one to go on with; a
    // derivative just taken inside a limit (L'Hôpital), before plugging in
    const tidies = t?.k === 'at' || t?.k === 'cross' || t?.k === 'int' || t?.k === 'lim' || (t?.k === 'deriv' && (inLim(cur) || inInt(cur)));
    // (a limit just rewritten, x ln x as ln x/(1/x), keeps the shape it was given)
    const s = tidies ? tidyUp(cur, t.k === 'at' || t.k === 'cross' ? r.select ?? null : null, t.k !== 'lim') : null;
    if (s) { steps.push(s); cur = s.eq; }
  }
  // out of turns with work left: that is going round, not done
  if (nextCalc(cur)) return { steps, stuck: ROUND };
  return { steps };
}

/** an integral whose inside has no derivatives left to take (after Leibniz's rule) */
const inInt = (e: Eq) => { let f = false; walk(e, n => { if (n.k === 'int' && !hasCalc(n.arg)) f = true; }); return f; };
/** a limit whose inside has no derivatives left to take */
const inLim = (e: Eq) => { let f = false; walk(e, n => { if (n.k === 'lim' && !hasCalc(n.arg)) f = true; }); return f; };

/** ∫₀¹ ln(1 + x)/(1 + x²) dx: x = tan θ first, when the integral in θ is the kind its reflection finishes */
function tanFirst(e: Eq, t: Node): Checked | null {
  if (t.k !== 'int' || !t.lo || !t.hi) return null;
  let quad = false;
  walk(t.arg, n => { if (n.k === 'frac' && dependsOn(n.den, t.v)) quad = true; });
  if (!quad || !isErr(averaged(e, t.id)) && averaged(e, t.id).constant) return null;
  const s = trigSub(e, t.id, true).move;
  if (isErr(s)) return null;
  const a = averaged(s.eq, null);
  return !isErr(a) && a.constant ? s : null;
}

/** ∫ 1/(1 + eˣ): × e⁻ˣ/e⁻ˣ (Tab m), when that lets u-substitution in */
function expOver(e: Eq, t: Node): Checked | null {
  if (t.k !== 'int' || t.arg.k !== 'frac' || t.arg.den.k !== 'add') return null;
  const ex = t.arg.den.terms.flatMap(x => (x.k === 'pow' && x.base.k === 'sym' && x.base.name === 'e' && dependsOn(x.exp, t.v) ? [x] : []));
  if (ex.length !== 1) return null;
  const r = timesOne(e, t.arg.id, `e^(${toText(neg(cloneFresh((ex[0] as Extract<Node, { k: 'pow' }>).exp)))})`);
  if (isErr(r)) return null;
  let T2: Node | null = null;
  walk(r.eq, n => { if (!T2 && n.k === 'int') T2 = n; });
  return T2 && !isErr(uSub(r.eq, (T2 as Node).id).move) ? r : null;
}

/** ∫ (1 − u²)²u² du, ∫ (u − 1)√u du: only sums, products and whole powers, and any power (or root)
 *  of the letter alone */
function polyInside(t: Node): boolean {
  if (t.k !== 'int') return false;
  let ok = true;
  const bare = (b: Node) => b.k === 'sym' && b.name === t.v;
  walk(t.arg, n => {
    if (n.k === 'pow' && !(n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v >= 0) && !(bare(n.base) && !dependsOn(n.exp, t.v))) ok = false;
    else if (n.k === 'sqrt' && !bare(n.arg)) ok = false;
    else if (!['num', 'sym', 'add', 'mul', 'neg', 'pow', 'sqrt', 'frac'].includes(n.k)) ok = false;
    else if (n.k === 'frac' && (n.den.k === 'mul' ? n.den.factors : [n.den]).some(d => dependsOn(d, t.v) && !(bare(d) || (d.k === 'sqrt' && bare(d.arg)) || (d.k === 'pow' && bare(d.base) && !dependsOn(d.exp, t.v))))) ok = false;
  });
  return ok;
}

/** x²(sin x − x cos x): multiply the inside out, so the sum rule can take it term by term */
function expandInside(e: Eq, t: Node, all = false): Checked | null {
  if (t.k !== 'int' || hasCalc(t.arg)) return null;
  const h = newHints();
  let a = all ? expandAll(t.arg, h) : distributeNode(t.arg, h);
  // a sum over one thing: each term over it ((u² − 2u + 1)/(2√u))
  if (a && a.k === 'frac' && a.num.k === 'add') { const d = a.den; a = add(a.num.terms.map(x => frac(x, cloneFresh(d)))); }
  if (!a || a.k !== 'add') return null;
  const plain = simplify(a, h);
  const r = checked(e, { eq: replace(e, t.arg.id, plain.k === 'add' ? { ...plain, terms: plain.terms.map(t => (t.k === 'neg' ? { ...t, arg: asWritten(t.arg) } : asWritten(t))) } : plain) as Eq, label: 'multiply out the inside', hints: h, factor: one, select: null });
  return isErr(r) ? null : r;
}

/** ∫ u²(1 − u²) du, ∫ (u − 4)√u du: no rule takes a product of sums, but multiplied out each term has one */
export const multipliedOut = (e: Eq, t: Node): Checked | null => (polyInside(t) ? expandInside(e, t, true) : null);
/** would it be next (no number to take out first, nothing to divide): for the bar, nothing is worked out */
export function isProductOfSums(t: Node): boolean {
  if (t.k !== 'int' || !['mul', 'pow'].includes(t.arg.k) || !polyInside(t)) return false;
  let sum = false, over = false;
  walk(t.arg, n => { sum ||= n.k === 'add'; over ||= n.k === 'frac' && dependsOn(n, t.v); });
  return sum && !over && (t.arg.k !== 'mul' || t.arg.factors.every(f => dependsOn(f, t.v)));
}

/** what a step leaves to tidy before the next one, as one step. The ends just plugged in (the piece
 *  `ends`): 1^(t+1)/(t+1) − 0/(t+1) is 1/(t+1). With calculus still to do: plain numbers, where an end that
 *  came to nothing goes, and the inside of an integral or a limit that has none left in it */
function tidyUp(e: Eq, ends: string | null, insides: boolean): Checked | null {
  const h = newHints(), busy = hasCalc(e);
  let changed = false;
  const tidied = (n: Node): Node => {
    const a = simplify(n, h);
    if (toText(a) === toText(n)) return n;
    changed = true;
    return a;
  };
  const go = (n: Node): Node => {
    if (n.id === ends && !hasCalc(n)) return tidied(n);
    if (busy && n.k !== 'num' && n.k !== 'sym' && !symbols(n).length && !hasCalc(n)) return tidied(n);
    if (insides && (n.k === 'int' || n.k === 'lim') && !hasCalc(n.arg)) return withChildren(n, children(n).map(c => (c === n.arg ? tidied(c) : c)));
    const ks = children(n).map(go);
    // 0 − lim …, tan⁻¹(u) + 0
    const some = n.k === 'add' && (busy || ends) ? ks.filter(t => !isZero(t.k === 'neg' ? t.arg : t)) : ks;
    if (some.length < ks.length) { changed = true; return some.length > 1 ? add(some, n.id) : some[0] ?? num(0, n.id); }
    return ks.length ? withChildren(n, ks) : n;
  };
  const next = go(e) as Eq;
  if (!changed) return null;
  const r = checked(e, { eq: next, label: 'tidy', hints: h, factor: one, select: null, auto: true });
  return isErr(r) ? null : r;
}

/* ---------- new work from the current equation ---------- */

/** the variable to differentiate by: aimed, else x, else t, else the only one */
export function calcVar(e: Eq, aimed: string | null): string | null {
  if (aimed && symbols(e).includes(aimed) && !aimed.endsWith('′')) return aimed;
  const vs = unknowns(e).filter(v => !v.endsWith('′'));
  if (e.rel === 'def' && e.lhs.k === 'call' && e.lhs.arg.k === 'sym') return e.lhs.arg.name;
  return ['x', 't', 'θ'].find(v => vs.includes(v)) ?? (vs.length ? vs[0] : null);
}

/** C + d with no derivative in sight: what to work on next. An expression gets d/dx of it,
 *  f(x) = … gets f′(x) = d/dx(…). Equations differentiate in place (see bothSides). */
export function derivativeOf(e: Eq, v: string): Eq | { error: string } {
  if (relOf(e) === 'expr') return eq(deriv(v, fresh(e.lhs)), num(0), 'expr');
  if (relOf(e) === 'def' && e.lhs.k === 'call') return eq(call(primed(e.lhs.name), fresh(e.lhs.arg)), deriv(v, fresh(e.rhs)), 'def');
  return { error: 'Differentiate both sides instead.' };
}

/** the letters a course means as constants beside v: the a and b of x²/a² + y²/b² = 1. None when that
 *  would leave nothing to change with v (a² + b² = c²), and never one whose slope is written here (a′) */
export function heldStill(e: Eq, v: string): string[] {
  const all = symbols(e).filter(w => w !== v), names = all.filter(w => !/[′″‴]$/.test(w)), whole = counts([e]);
  const held = names.filter(w => (whole.has(w) || /^([a-dkmnpqABCKLMNR]|[αβγλμωσ])$/.test(w)) && !all.includes(primed(w)));
  return held.length < names.length ? held : [];
}

/** C + d on an equation: d/dv both sides. The other variables depend on v (implicit
 *  differentiation), so y becomes y′; held: the letters that don't. along: ∂/∂v, so z becomes z_v. Not reversible: it is marked ⇒. */
export function bothSides(e: Eq, v: string, held: string[] = heldStill(e, v), along = false): CheckedResult {
  // a definition holds for every value, so its sides' slopes are equal too: I(t) = … gives I′(t) = …
  if (relOf(e) === 'def') e = eq(e.lhs, e.rhs);
  if (relOf(e) !== '=') return { error: 'Differentiate both sides of an equation (=). An inequality may not keep its order.' };
  // the letter of an indefinite ∫ … dx runs on its own: it doesn't depend on v (I(t) = ∫ f(x, t) dx)
  const own = indefiniteVars(e);
  const all = symbols(e).filter(w => w !== v && !own.includes(w)), others = all.filter(w => !held.includes(w)), still = all.filter(w => held.includes(w));
  // x² = 4 is true at two values of x, not along the line: 2x = 0 would not follow from it
  if (!others.length && onlySome(e, v)) return { error: `This holds only at some ${v} (it is solved by particular values), so the slopes of its sides need not agree. For its curve, write y = ${brief(isNum(e.rhs, 0) ? e.lhs : add([e.lhs, neg(e.rhs)]))}.` };
  const D = (s: Node) => (along ? partial : deriv)(v, s, others);
  const next = eq(D(e.lhs), D(e.rhs));
  const F = add([e.lhs, neg(e.rhs)]);
  const dF = derivative(F, v, others, along);
  if (!dF) return { error: 'There is no derivative rule for something in here yet.' };
  return checked(e, {
    eq: next, label: `${along ? '∂/∂' : 'd/d'}${v} both sides${others.length ? ` (${others.join(', ')} ${others.length > 1 ? 'depend' : 'depends'} on ${v}${still.length ? `; ${still.join(', ')} held still` : ''})` : ''}`, hints: newHints(), factor: one, select: null, rule: 'differentiate both sides', implies: true,
    check: env => [[evaluate(next, env), evaluate(dF, env)]],
  });
}

/** the height hidden in an equation of three letters or more, and what it stands over: z over x and y in
 *  x³ + y³ + z³ = 6xyz. The letter a side is solved for, else w or z, else the first that isn't x, y or t. null
 *  where it has slopes of its own already (z = f(x, y)) */
export function hiddenHeight(e: Eq): { name: string; vs: string[] } | null {
  if (relOf(e) !== '=' || surfaceOf(e) || !isPlain(e.lhs) || !isPlain(e.rhs)) return null;
  const held = heldStill(e, 'x'), all = varOrder(unknowns(e).filter(w => !held.includes(w)));
  if (all.length < 3 || all.some(w => /[′″‴_]/.test(w) || isDiff(w) || longName(w))) return null;
  const alone = all.find(w => ([[e.lhs, e.rhs], [e.rhs, e.lhs]] as const).some(([a, b]) => a.k === 'sym' && a.name === w && !symbols(b).includes(w)));
  const name = alone ?? ['w', 'z'].find(w => all.includes(w)) ?? all.find(w => !['x', 'y', 't'].includes(w))!;
  return { name, vs: all.filter(w => w !== name) };
}
/** ∂/∂v of both sides with only the height changing along: x³ + z³ = 6xz gives 3x² + 3z²·z_x = 6z + 6x·z_x */
export function slopeOfHeight(e: Eq, v: string): CheckedResult {
  const H = hiddenHeight(e);
  if (!H?.vs.includes(v)) return { error: `Nothing here is a height over ${v}.` };
  return bothSides(e, v, symbols(e).filter(w => w !== H.name && w !== v), true);
}

/* ---------- forms for the C hub ---------- */

/** the definition: d/dx f = lim h→0 (f(x + h) − f(x))/h */
export function definitionForm(e: Eq, sel: string | null): Checked | null {
  const D = derivTarget(e, sel);
  if (!D || D.dep) return null;
  const h = symbols(e).includes('h') ? 'k' : 'h';
  const shifted = (n: Node): Node => {
    if (n.k === 'sym' && n.name === D.v) return add([sym(D.v), sym(h)]);
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(shifted)) : n;
  };
  const q = frac(add([shifted(fresh(D.arg)), neg(fresh(D.arg))]), sym(h));
  const r = checked(e, { eq: replace(e, D.id, lim(h, num(0), q)), label: 'the definition', hints: newHints(), factor: one, select: null, rule: 'definition of the derivative' });
  return isErr(r) ? null : r;
}

/* ---------- several variables ---------- */

/** the letters a function of several variables uses, x, y, z first (not y′, not λ) */
export function calcVars(e: Eq): string[] {
  const body = bodyOf(e) ?? e.lhs;
  if (relOf(e) === '=') return surfaceOf(e)?.vs ?? varOrder(symbols(body));
  const vs = varOrder(unknowns(body).filter(v => !v.endsWith('′') && v !== 'λ' && !longName(v))), moving = vs.filter(v => !/^C(_\d+)?$/.test(v));
  return moving.length ? moving : vs; // (θ/2 + C: C stays what it is)
}

/** what is worked on: the expression, the function's rule, or the height of z = f(x, y) */
const bodyOf = (e: Eq) => (relOf(e) === 'expr' ? e.lhs : relOf(e) === 'def' ? e.rhs : surfaceOf(e)?.f ?? null);

/** the innermost node of kind k, around the aim if there is one */
function target(e: Eq, sel: string | null, ok: (n: Node) => boolean): Node | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  let t: Node | null = path ? [...path].reverse().find(ok) ?? null : null;
  if (!t && path) walk(path[path.length - 1], n => { if (!t && ok(n)) t = n; });
  if (!t) walk(e, n => { if (!t && ok(n)) t = n; });
  return t;
}

/** ∇f → ⟨∂f/∂x, ∂f/∂y, …⟩ */
export function gradStep(e: Eq, sel: string | null): CheckedResult {
  const G = target(e, sel, n => n.k === 'grad') as Grad | null;
  if (!G) return { error: 'No gradient here.' };
  if (G.op) {
    const F = G.arg;
    if (F.k !== 'vec' || F.items.length !== G.vars.length) return { error: 'Divergence and curl need a field written out, like ⟨x y, y^2, z⟩.' };
    const d = (i: number, v: string) => partial(v, fresh(F.items[i]));
    const [x, y, z] = G.vars;
    const diff = (i: number, v: string, j: number, w: string) => add([d(i, v), neg(d(j, w))]);
    const next = G.op === 'div' ? add(G.vars.map((v, i) => d(i, v)))
      : G.vars.length === 2 ? diff(1, x, 0, y)
      : vec([diff(2, y, 1, z), diff(0, z, 2, x), diff(1, x, 0, y)]);
    const label = G.op === 'div' ? 'divergence: ∂P/∂x + ∂Q/∂y' + (z ? ' + ∂R/∂z' : '') : G.vars.length === 2 ? 'curl: ∂Q/∂x − ∂P/∂y' : 'curl: the cross product of ∇ with the field';
    return checked(e, { eq: replace(e, G.id, next), label, hints: newHints(), factor: one, select: null, rule: G.op === 'div' ? 'divergence' : 'curl' });
  }
  const next = vec(G.vars.map(v => partial(v, fresh(G.arg))));
  return checked(e, { eq: replace(e, G.id, next), label: 'gradient: a partial for each letter', hints: newHints(), factor: one, select: null, rule: 'gradient' });
}

/** ⟨a, b⟩ ⟨c, d⟩ → ac + bd */
export function dotStep(e: Eq, sel: string | null): CheckedResult {
  const M = target(e, sel, isDot);
  if (!M || M.k !== 'mul') return { error: 'A dot product needs two vectors side by side, worked out.' };
  const [a, b] = M.factors.filter(f => f.k === 'vec') as { items: Node[] }[];
  if (a.items.length !== b.items.length) return { error: `These vectors have ${a.items.length} and ${b.items.length} entries, so they can't be dotted.` };
  const others = M.factors.filter(f => f.k !== 'vec').map(fresh);
  const dot = plus(...a.items.map((x, i) => times(fresh(x), fresh(b.items[i]))));
  const next = others.length ? times(...others, dot) : dot;
  return checked(e, { eq: replace(e, M.id, next), label: 'dot product', hints: newHints(), factor: one, select: null, rule: 'dot product' });
}

/** ⟨a, b, c⟩ × ⟨p, q, r⟩ → ⟨br − cq, cp − ar, aq − bp⟩ */
export function crossStep(e: Eq, sel: string | null): CheckedResult {
  const X = target(e, sel, isCross) as Cross | null;
  if (!X) return { error: 'A cross product to work out needs two vectors written out, like ⟨1, 2, 3⟩ × ⟨4, 5, 6⟩.' };
  const p = entries(X.a)!, q = entries(X.b)!;
  if (p.length !== 3 || q.length !== 3) return { error: `A cross product is between vectors with three entries${p.length === 2 && q.length === 2 ? '. For two in the plane, write a 0 third: ⟨1, 2, 0⟩' : ''}.` };
  // 2·6 − 3·5 is left to be seen, as it is where the slips happen (a 0 or a 1 is not worth writing)
  const big = (n: Node) => n.k === 'num' && Math.abs(n.v) > 1, by = (a: Node, b: Node) => (big(a) && big(b) ? mul([fresh(a), fresh(b)]) : times(fresh(a), fresh(b)));
  const next = vec([1, 2, 0].map((j, i) => { const k = (i + 2) % 3; return plus(by(p[j], q[k]), negate(by(p[k], q[j]))); }));
  return checked(e, { eq: replace(e, X.id, next), label: 'cross product', hints: newHints(), factor: one, select: sel ? next.id : null, rule: 'cross product' });
}

/** C + m with two or more letters: where every partial is 0, ∇f = 0 */
export function gradientZero(e: Eq): Eq | { error: string } {
  const b = bodyOf(e);
  if (!b) return { error: 'Critical points are for a function: type an expression in x and y.' };
  const vs = calcVars(e);
  return eq(grad(fresh(b), vs), vec(vs.map(() => num(0))));
}

/** C + k: f's extremes on the constraint g = c are where ∇f = λ∇g */
export function lagrange(f: Eq, constraint: Eq): Eq | { error: string } {
  const b = bodyOf(f);
  if (!b) return { error: 'Lagrange needs a function to make biggest or smallest: an expression in x and y.' };
  if (relOf(constraint) !== '=' || hasCalc(constraint)) return { error: 'The constraint is an equation like x + y = 4.' };
  const g = symbols(constraint.rhs).length ? add([fresh(constraint.lhs), neg(fresh(constraint.rhs))]) : fresh(constraint.lhs);
  const fv = calcVars(f), gv = symbols(g);
  if (!gv.some(v => fv.includes(v))) return { error: 'The constraint shares no letters with the function.' };
  const vs = varOrder([...new Set([...fv, ...gv])].filter(v => v !== 'λ'));
  return eq(grad(fresh(b), vs), mul([sym('λ'), grad(g, [...vs])]));
}

/** entry i of a worked-out vector expression; a plain 0 is the zero vector */
function entry(n: Node, i: number): Node | null {
  switch (n.k) {
    case 'vec': return n.items[i] ? fresh(n.items[i]) : null;
    case 'num': return n.v === 0 ? num(0) : null;
    case 'neg': { const a = entry(n.arg, i); return a && times(num(-1), a); }
    case 'mul': {
      const v = n.factors.filter(isVector);
      if (v.length !== 1) return null;
      const a = entry(v[0], i);
      return a && times(...n.factors.filter(f => f !== v[0]).map(fresh), a);
    }
    case 'frac': { const a = isVector(n.den) ? null : entry(n.num, i); return a && frac(a, fresh(n.den)); }
    case 'add': { const ts = n.terms.map(t => entry(t, i)); return ts.every(Boolean) ? plus(...(ts as Node[])) : null; }
    default: return null;
  }
}

/** all of them, null when it isn't written out */
export function entries(n: Node): Node[] | null {
  const out: Node[] = [];
  for (let i = 0; i < 9; i++) { const x = isVector(n) ? entry(n, i) : null; if (!x) break; out.push(x); }
  return out.length ? out : null;
}

/** a vector equation as one equation per entry: the first is a step (⇒), the rest new equations */
export function components(e: Eq): { first: CheckedResult; rest: Eq[] } {
  const none = (error: string) => ({ first: { error }, rest: [] });
  if (relOf(e) !== '=' || !(isVector(e.lhs) || isVector(e.rhs))) return none('Splitting into components needs a vector equation, like ⟨2x, 2y⟩ = ⟨0, 0⟩.');
  if (hasCalc(e)) return none('Work out the gradients first (C + n, or e).');
  const env: Env = {};
  symbols(e).forEach((v, i) => (env[v] = 1.3 + 0.4 * i));
  const dim = (vectorValue(isVector(e.lhs) ? e.lhs : e.rhs, env) ?? []).length;
  const eqs: Eq[] = [];
  for (let i = 0; i < dim; i++) {
    const l = entry(e.lhs, i), r = entry(e.rhs, i);
    if (!l || !r) return none('I can only split vectors written out entry by entry.');
    eqs.push(eq(l, r));
  }
  if (!eqs.length) return none('This vector has no entries.');
  const value = (n: Node, en: Env) => (isVector(n) ? vectorValue(n, en) : n.k === 'num' && n.v === 0 ? Array(dim).fill(0) : null);
  const first = checked(e, {
    eq: eqs[0], label: 'split into components', hints: newHints(), factor: one, select: null, rule: 'components', implies: true,
    // every entry, not just the first: the others become equations of their own
    check: en => { const L = value(e.lhs, en), R = value(e.rhs, en); return eqs.map((q, i) => [evaluate(q, en), L && R ? L[i] - R[i] : NaN]); },
  });
  return { first, rest: eqs.slice(1) };
}
