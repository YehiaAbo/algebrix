// Limits: the moves on lim (from the definition, L'Hôpital, conjugates, squeezing, the leading terms), each checked by numbers. Pure.
import { Checked, CheckedResult, MoveResult, checked, domainOf, isErr } from './moves';
import { Ctx, fresh, hasDeriv, inner, ofProduct, one } from './calcmoves';
import { Env, Eq, Lim, Node, add, children, cloneFresh, evaluate, find, findPath, fn, frac, key, lim, mul, neg, newId, num, pow, replace, sqrt, sym, symbols, vec, walk, withChildren } from './ast';
import { biggestPower, leading, leadingStep, outgrown } from './leading';
import { combineFractions, expandAll, hasExpandable, polyOf } from './rewrite';
import { combineLogs } from './isolate';
import { countsTerms, dependsOn, limit2, substitute } from './calculus';
import { newHints, simplify } from './simplify';
import { partialFractions } from './polytools';
import { ratNode } from './integrate';
import { rationalizeTop } from './surds';
import { reduced } from './multipoly';
import { isNum } from './small';
import { riemann } from './swaps';
import { telescoping } from './sums';
import { toText } from './print';

export function limTarget(e: Eq, sel: string | null): Lim | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  let L = path ? ([...path].reverse().find(n => n.k === 'lim') as Lim | undefined) ?? null : null;
  if (!L) walk(e, n => { if (!L && n.k === 'lim') L = n; });
  if (!L) return null;
  // innermost first
  for (;;) {
    let next: Lim | null = null;
    walk((L as Lim).arg, n => { if (!next && n.k === 'lim') next = n; });
    if (!next) return L;
    L = next;
  }
}

/** the arg with v replaced by a copy of `to` */
function plugged(L: Lim): Node {
  const sub = (n: Node): Node => {
    if (n.k === 'sym' && n.name === L.v) return fresh(L.to);
    if (n.k === 'lim' && n.v === L.v) return n;
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(sub)) : n;
  };
  return sub(L.arg);
}

/** a sample of the free variables, to judge a limit numerically */
function sampleEnv(n: Node): Env {
  const env: Env = {};
  symbols(n).forEach((v, i) => (env[v] = 1.37 + 0.71 * i));
  return env;
}

const fmt = (x: number) => (x === Infinity ? '∞' : x === -Infinity ? '−∞' : Number.isInteger(x) ? String(x) : String(+x.toPrecision(4)));

/** a limit as (x, y) → (a, b): put the point in where that works; else every path and every small
 *  circle nearing one value; else name two paths that disagree, and there is no limit */
export function limit2Step(e: Eq, sel: string | null): CheckedResult {
  const L = limTarget(e, sel);
  if (!L || !L.v.includes(',') || L.to.k !== 'vec') return { error: 'No two-letter limit here.' };
  if (hasDeriv(L.arg)) return { error: 'Work out the derivatives inside first (C + d).' };
  const [vx, vy] = L.v.split(','), [A, B] = L.to.items;
  const pt = `(${vx}, ${vy}) = (${toText(A)}, ${toText(B)})`;
  const r = limit2(L);
  const snapped = Number.isFinite(r.value) ? ratNode(Math.round(r.value * 1e9) / 1e9) : null;
  const sub = (n: Node): Node => {
    if (n.k === 'sym' && n.name === vx) return fresh(A);
    if (n.k === 'sym' && n.name === vy) return fresh(B);
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(sub)) : n;
  };
  const body = sub(L.arg), at = evaluate(body, {});
  if (Number.isFinite(r.value) && Number.isFinite(at) && Math.abs(at - r.value) <= 1e-9 * (1 + Math.abs(at))) {
    const h = newHints();
    return checked(e, { eq: replace(e, L.id, simplify(body, h)), label: `plug in ${pt}`, hints: h, factor: one, select: null, rule: 'continuous: plug in' });
  }
  if (snapped) {
    return checked(e, { eq: replace(e, L.id, snapped), label: `every path, and every small circle round (${toText(A)}, ${toText(B)}), nears ${toText(snapped)}`, hints: newHints(), factor: one, select: null, rule: 'squeeze' });
  }
  const v = (x: number) => (x === Infinity ? '∞' : x === -Infinity ? '−∞' : toText(ratNode(Math.round(x * 1e9) / 1e9) ?? num(+x.toPrecision(4))));
  if (r.value === Infinity || r.value === -Infinity) return checked(e, { eq: e, label: `it grows without bound`, hints: newHints(), factor: one, select: null, answer: `the limit is ${v(r.value)}: it grows without bound along every path` });
  const p1 = r.paths[0], p2 = r.paths.find(p => !(Number.isFinite(p.value) && Number.isFinite(p1.value) && Math.abs(p.value - p1.value) <= 1e-6 * (1 + Math.abs(p1.value))) && Number.isFinite(p.value));
  if (Number.isFinite(p1.value) && p2) return checked(e, { eq: e, label: 'two paths disagree', hints: newHints(), factor: one, select: null, answer: `no limit: along ${p1.name} it nears ${v(p1.value)}, but along ${p2.name} it nears ${v(p2.value)}` });
  return { error: `No single value: the paths toward (${toText(A)}, ${toText(B)}) don't settle. Try polar form, x = r cos θ, y = r sin θ.` };
}

/** n with each smallest piece that holds v and no other letter replaced by its limit (a number
 *  it is known to be: π/2 for tan⁻¹ u as u → ∞, 0 for 1/u); null if any piece has no finite one.
 *  needs: what has to be so about the other letters (e^(−kt) goes to 0 for k > 0 only) */
function piecesAtInf(n: Node, v: string, to: Node, needs: string[]): Node | null {
  if (!dependsOn(n, v)) return cloneFresh(n);
  if (!symbols(n).some(w => w !== v && w !== '∞')) {
    const x = evaluate(lim(v, cloneFresh(to), cloneFresh(n)), {});
    const k = Number.isFinite(x) ? knownNumber(x) : null;
    // no name for the whole (2 tan⁻¹(u√3/3)/√3): its pieces may have one
    if (k || !Number.isFinite(x) || !children(n).length || (n.k === 'fn' && dependsOn(n, v))) return k;
  } else {
    // a/u goes to 0 whatever a is, e^(−kt) for k > 0, and tan⁻¹(u/a) to π/2 for a > 0
    const L = lim(v, cloneFresh(to), cloneFresh(n)), ps = symbols(n).filter(w => w !== v && w !== '∞');
    // (x^(1 − p) for p > 1): tried above 0, then above 1, and each letter below that to see if it matters
    for (const above of [0, 1]) {
      const all = (low?: string) => [0, 1, 2].map(i => evaluate(L, Object.fromEntries(ps.map((w, j) => { const by = 0.7 + 0.9 * i + 0.4 * j; return [w, w === low ? above - by / 2 : above + by]; }))));
      const at = all(), same = (xs: number[]) => xs.every(x => Math.abs(x - at[0]) < 1e-9), k = same(at) ? knownNumber(Math.abs(at[0]) < 1e-9 ? 0 : at[0]) : null;
      if (!k) continue;
      for (const w of ps) if ((above || domainOf(w) === 'real') && !same(all(w)) && !needs.includes(`${w} > ${above}`)) needs.push(`${w} > ${above}`);
      return k;
    }
  }
  const kids: Node[] = [];
  for (const c of children(n)) { const k = piecesAtInf(c, v, to, needs); if (!k) return null; kids.push(k); }
  return withChildren(n, kids);
}

/** the limit replaced by what its pieces go to, checked where the other letters are as they need to be */
function atInf(e: Eq, L: Lim, to: Node, label: string, needs: string[]): MoveResult {
  const next = replace(e, L.id, simplify(to, newHints())), holds = (env: Env) => needs.every(c => { const [w, k] = c.split(' > '); return env[w] > Number(k); });
  return { eq: next, label, hints: newHints(), factor: one, select: null, rule: 'limit at infinity', conditions: needs, check: needs.length ? env => (holds(env) ? [[evaluate(next, env), evaluate(e, env)]] : [[NaN, NaN]]) : undefined };
}

/** C + p: put the value in. Only where the function is continuous: the check makes sure. */
export function plugIn(e: Eq, sel: string | null): CheckedResult {
  const L = limTarget(e, sel);
  if (!L) return { error: 'No limit here.' };
  if (L.v.includes(',')) return limit2Step(e, sel);
  if (hasDeriv(L.arg)) return { error: 'Work out the derivatives inside first (C + d).' };
  // a vector goes where its entries go
  if (L.arg.k === 'vec') return checked(e, { eq: replace(e, L.id, vec(L.arg.items.map(x => (dependsOn(x, L.v) ? { ...L, id: newId(), to: cloneFresh(L.to), arg: x } : x)))), label: 'entry by entry', hints: newHints(), factor: one, select: null, rule: 'limit of each entry' });
  const env = sampleEnv(L);
  const a = evaluate(L.to, env);
  if (!Number.isFinite(a)) {
    if (countsTerms(L.arg, L.v)) return { error: `${L.v} is how many terms there are, so it can't be put in. Work the sum out first, or read it as an integral.` };
    // toward ∞: the pieces that shrink go to 0. Only when the whole limit is a plain number.
    // ∞/∞, 0·∞, ∞ − ∞, 1^∞ somewhere inside: that is a form to work on, not a value to put in
    const form = formAtInf(L, env, a > 0 ? 1 : -1);
    if (form) return { error: `As ${L.v} → ${fmt(a)} this is ${form.what} (${form.at}), which could be anything. ${form.hint}` };
    // other letters in it (tan⁻¹(u)/a as u → ∞): each piece with only u in it goes to its number
    if (symbols(L.arg).some(w => w !== L.v && w !== '∞')) {
      const needs: string[] = [], p = piecesAtInf(L.arg, L.v, L.to, needs);
      if (p) return checked(e, atInf(e, L, p, `${L.v} → ${fmt(a)}`, needs));
    }
    const val = symbols(L).length ? NaN : evaluate(L, {});
    const n = Math.abs(val) === Infinity ? (val > 0 ? sym('∞') : neg(sym('∞'))) : knownNumber(val);
    if (!n && !symbols(L).some(w => w !== L.v && w !== '∞' && w !== 'π' && w !== 'e')) {
      // 2 tan⁻¹(u√3/3)/√3: the piece with u in it goes to π/2, the rest stays as written
      const needs: string[] = [], p = piecesAtInf(L.arg, L.v, L.to, needs);
      if (p) return checked(e, atInf(e, L, p, `${L.v} → ${fmt(a)}`, needs));
    }
    if (!n) return { error: `You can't plug in ${fmt(a)} here. Try L'Hôpital (C + l), or divide top and bottom by the highest power (C + h).` };
    if (n.k !== 'num' && Math.abs(val) === Infinity) return checked(e, { eq: replace(e, L.id, n), label: `${L.v} → ${fmt(a)}: it grows without bound`, hints: newHints(), factor: one, select: null, rule: 'limit at infinity' });
    return checked(e, { eq: replace(e, L.id, n), label: `${L.v} → ${fmt(a)}`, hints: newHints(), factor: one, select: null, rule: 'limit at infinity' });
  }
  const body = plugged(L);
  // 0⁰ is a form, not 1: the power has to come down first
  let zz = false;
  walk(body, n => { if (n.k === 'pow' && evaluate(n.base, env) === 0 && evaluate(n.exp, env) === 0) zz = true; });
  if (zz) return { error: `Plugging in ${L.v} = ${toText(L.to)} gives 0⁰, which could be anything. Bring the power down: e^(lim g ln f).` };
  const at = evaluate(body, env);
  if (!Number.isFinite(at)) {
    if (L.arg.k === 'frac') {
      const t = evaluate(L.arg.num, { ...env, [L.v]: a }), b = evaluate(L.arg.den, { ...env, [L.v]: a });
      if (Math.abs(t) < 1e-12 && Math.abs(b) < 1e-12) return { error: `Plugging in ${L.v} = ${toText(L.to)} gives 0/0. Factor and cancel (Tab + f, then s), or use L'Hôpital (C + l).` };
      if (Math.abs(b) < 1e-12) return { error: `Plugging in gives ${fmt(t)}/0: the limit is infinite or doesn't exist. Look from each side.` };
    }
    return { error: oneSided(L, env, a) ?? `Plugging in ${L.v} = ${toText(L.to)} is undefined.` };
  }
  const r = checked(e, { eq: replace(e, L.id, body), label: `plug in ${L.v} = ${toText(L.to)}`, hints: newHints(), factor: one, select: null, rule: 'plug in' });
  const o = isErr(r) ? oneSided(L, env, a) : null;
  return o ? { error: o } : r;
}

/** Σ of a fraction of polynomials, its inside in partial fractions (so it can telescope) */
export function splitSummand(e: Eq, t: Node): Checked | null {
  if (t.k !== 'sum' || t.arg.k !== 'frac') return null;
  const p = partialFractions(t.arg);
  if (!p || key(p) === key(t.arg)) return null;
  const r = checked(e, { eq: replace(e, t.arg.id, p), label: 'partial fractions', hints: newHints(), factor: one, select: null, rule: 'partial fractions' });
  return isErr(r) ? null : r;
}

/** Σ n/2ⁿ, ∏ (1 − 1/k²): the term rewritten so that it telescopes */
export function telescopeSummand(e: Eq, t: Node): Checked | null {
  if (t.k !== 'sum') return null;
  const f = telescoping(t);
  if (!f) return null;
  const r = checked(e, { eq: replace(e, t.arg.id, f.node), label: f.name, hints: newHints(), factor: one, select: null, rule: f.name });
  return isErr(r) ? null : r;
}

/** tan⁻¹ x + x/(x + 1): when every term has a limit of its own, the limit is taken term by term */
function limitOfEach(e: Eq, L: Node): Checked | null {
  if (L.k !== 'lim' || L.arg.k !== 'add' || symbols(L).some(w => w !== L.v && w !== '∞' && w !== 'e' && w !== 'π')) return null;
  const each = L.arg.terms.map(t => (dependsOn(t, L.v) ? { ...L, id: newId(), to: cloneFresh(L.to), arg: t } as Node : t));
  if (each.some(t => !Number.isFinite(evaluate(t, {})))) return null;
  const r = checked(e, { eq: replace(e, L.id, add(each)), label: 'the limit of each term', hints: newHints(), factor: one, select: null, rule: 'limit of each term' });
  return isErr(r) ? null : r;
}

/** a limit of a sum with fractions in it, written as one fraction */
function oneFractionLim(e: Eq, id: string): Checked | null {
  const L = find(e, id);
  if (!L || L.k !== 'lim') return null;
  const over = (n: Node) => n.k === 'frac' || (n.k === 'neg' && n.arg.k === 'frac'), h = newHints();
  // a fraction of polynomials with others inside it: (1/(x + 1) − 1/x)·x² is −x/(x + 1). (ln x/(1/x) stays:
  // that is the form L'Hôpital wants)
  let nested = false, plain = true;
  walk(L.arg, n => { if ((n.k === 'fn' || n.k === 'sqrt' || (n.k === 'pow' && n.exp.k !== 'num')) && dependsOn(n, L.v)) plain = false; });
  if (plain) walk(L.arg, n => { if (n !== L.arg && n.k === 'add' && n.terms.some(over)) nested = true; if (n.k === 'frac' && (over(n.num) || over(n.den))) nested = true; });
  const c = nested ? reduced(L.arg) : L.arg.k === 'add' && L.arg.terms.some(over) ? combineFractions(L.arg, h) : null;
  if (!c || key(c) === key(L.arg) || (nested && toText(c).length > toText(L.arg).length)) return null;
  const r = checked(e, { eq: replace(e, L.arg.id, c), label: 'one fraction', hints: h, factor: one, select: null, rule: 'one fraction' });
  return isErr(r) ? null : r;
}

/** C + c in a limit: times the conjugate over itself, √A − B → (A − B²)/(√A + B), for ∞ − ∞ */
export function conjugateLim(e: Eq, sel: string | null): CheckedResult {
  const L = limTarget(e, sel);
  if (!L) return { error: 'No limit here.' };
  const r = rationalizeTop(L.arg);
  if (!r) return { error: 'Times the conjugate needs a root in a sum, like √(x² + x) − x.' };
  const h = newHints();
  const next = r.k === 'frac' ? frac(simplify(expandAll(r.num, h), h), r.den) : r;
  return checked(e, { eq: replace(e, L.arg.id, next), label: 'times the conjugate', hints: h, factor: one, select: null, rule: 'conjugate' });
}

/** C + h in a limit toward ±∞: top and bottom divided by the power of the letter the bottom grows
 *  like (x², or x for √(4x² + 1)), so every piece that is left either stays or goes to 0 */
export function divideHighest(e: Eq, sel: string | null): CheckedResult {
  const L = limTarget(e, sel);
  if (!L || L.v.includes(',')) return { error: 'No limit here.' };
  const env = sampleEnv(L), a = evaluate(L.to, env);
  if (Number.isFinite(a)) return { error: 'Dividing by the highest power is for a limit toward ∞ or −∞.' };
  if (L.arg.k !== 'frac') return { error: 'Make it one fraction first: top over bottom.' };
  const F = L.arg, s = a > 0 ? 1 : -1, v = L.v;
  // powers and roots of the letter only: eˣ or ln x don't grow like a power
  let other = false;
  walk(F, n => { if ((n.k === 'fn' || (n.k === 'pow' && dependsOn(n.exp, v))) && dependsOn(n, v)) other = true; });
  if (other) return { error: 'Dividing by the highest power is for powers and roots of ' + v + '. With eˣ, ln or trig in it, try L’Hôpital (C, then l).' };
  const at = (x: number) => Math.abs(evaluate(F.den, { ...env, [v]: s * x }));
  const k0 = Math.log(at(1e8) / at(1e4)) / Math.log(1e4), k = Math.round(k0 * 2) / 2;
  if (!(k > 0) || Math.abs(k - k0) > 0.05) return { error: 'The bottom doesn’t grow like a power of ' + v + ', so there is no highest power to divide by. Try L’Hôpital (C, then l).' };
  if (s < 0 && !Number.isInteger(k)) return { error: 'Toward −∞ the bottom grows like a half power, which has no real value there.' };
  const X = (p: number): Node => (p === 1 ? sym(v) : pow(sym(v), ratNode(p)!));
  const h = newHints();
  const over = (t: Node, p: number): Node => {
    if (t.k === 'add') return add(t.terms.map(u => over(u, p)));
    if (t.k === 'neg') return neg(over(t.arg, p));
    // √A/xᵖ = √(A/x²ᵖ) when xᵖ > 0; toward −∞ an odd power is negative, so a minus comes out
    if (t.k === 'sqrt') { const inner = over(t.arg, 2 * p); return s < 0 && p % 2 === 1 ? neg(sqrt(inner)) : sqrt(inner); }
    // (x³ + x²)^(1/3)/x is (1 + 1/x)^(1/3): the same for any root
    if (t.k === 'pow' && t.exp.k === 'frac' && !symbols(t.exp).length && dependsOn(t.base, v)) {
      const q = p / evaluate(t.exp, {});
      if (q > 0 && Math.abs(q * 2 - Math.round(q * 2)) < 1e-9) return pow(over(t.base, Math.round(q * 2) / 2), fresh(t.exp));
    }
    if (t.k === 'mul' && t.factors.some(f => f.k === 'pow' && f.exp.k === 'frac' && dependsOn(f, v)) && t.factors.filter(f => dependsOn(f, v)).length === 2) {
      // x·(x³ + x²)^(1/3) over x²: x over x, and the root over the rest
      const r = t.factors.find(f => f.k === 'pow' && f.exp.k === 'frac' && dependsOn(f, v))!, m = t.factors.find(f => f !== r && dependsOn(f, v))!;
      const pm = m.k === 'sym' ? 1 : m.k === 'pow' && m.base.k === 'sym' && m.exp.k === 'num' ? m.exp.v : 0;
      if (pm > 0 && p > pm) return mul([...t.factors.filter(f => f !== r && f !== m).map(fresh), over(r, p - pm)]);
    }
    if (t.k === 'mul' && t.factors.filter(f => dependsOn(f, v)).length === 1 && t.factors.some(f => f.k === 'sqrt' && dependsOn(f, v))) {
      return mul(t.factors.map(f => (dependsOn(f, v) ? over(f, p) : cloneFresh(f))));
    }
    return simplify(frac(cloneFresh(t), X(p)), h);
  };
  // (n² + n + 1)/(n − 1)²: a product of polynomials is multiplied out first, so every term is a power
  const flat = (n: Node): Node => { const P = hasExpandable(n) && !symbols(n).some(w => w !== v) ? polyOf(expandAll(n, h)) : null; return P ? expandAll(n, h) : n; };
  const next = simplify(frac(over(flat(F.num), k), over(flat(F.den), k)), h);
  if (key(next) === key(F)) return { error: 'Already divided through: plug in now (C, then p).' };
  return checked(e, { eq: replace(e, F.id, next), label: `top and bottom ÷ ${toText(X(k))}`, hints: h, factor: one, select: null, rule: 'divide by the highest power' });
}

/** n without the minus signs and constant denominators around it, and how to put them back */
function peelConst(n: Node, v: string): { core: Node; wrap: (m: Node) => Node } {
  const wraps: ((m: Node) => Node)[] = [];
  let core = n;
  for (;;) {
    if (core.k === 'neg') { wraps.push(m => neg(m)); core = core.arg; continue; }
    if (core.k === 'frac' && !dependsOn(core.den, v)) { const d = core.den; wraps.push(m => frac(m, fresh(d))); core = core.num; continue; }
    break;
  }
  return { core, wrap: m => wraps.reduceRight((x, w) => w(x), m) };
}

/** the first indeterminate form inside a limit toward ±∞, read from values further and further out */
function formAtInf(L: Lim, env: Env, sgn: 1 | -1): { what: string; at: string; hint: string } | null {
  const xs = [1e2, 1e4, 1e8, 1e16].map(x => sgn * x);
  // steadily up (or down) from the first value to the last
  const up = (m: number[]) => m.every((y, i) => i === 0 || y >= m[i - 1]) && m[3] > m[0];
  const down = (m: number[]) => m.every((y, i) => i === 0 || y <= m[i - 1]) && m[3] < m[0];
  const goes = (n: Node): 'zero' | 'inf' | '-inf' | 'one' | null => {
    const ys = xs.map(x => evaluate(n, { ...env, [L.v]: x }));
    if (ys.some(Number.isNaN)) return null;
    const m = ys.map(Math.abs);
    if (up(m) && m[3] > 20) return ys[3] > 0 ? 'inf' : '-inf';
    if (down(m) && m[3] < 1e-3) return 'zero';
    const d = ys.map(y => Math.abs(y - 1));
    if (down(d) && d[3] < 1e-3 && d.some(y => y > 0)) return 'one';
    return null;
  };
  const big = (g: string | null) => g === 'inf' || g === '-inf';
  let found: { what: string; at: string; hint: string } | null = null;
  const lh = "L'Hôpital (C, then l) or dividing top and bottom by the highest power (C, then h)";
  walk(L.arg, n => {
    // n²/3ⁿ beside other terms goes to 0: that is known, not a form to work on
    if (found || !dependsOn(n, L.v) || (n !== L.arg && sgn > 0 && outgrown(n, L.v))) return;
    const at = toText(n);
    if (n.k === 'frac') {
      const t = goes(n.num), b = goes(n.den);
      if (t === 'zero' && b === 'zero') found = { what: '0/0', at, hint: `Try ${lh}.` };
      else if (big(t) && big(b)) found = { what: '∞/∞', at, hint: `Try ${lh}.` };
    } else if (n.k === 'mul') {
      const gs = n.factors.map(goes);
      if (gs.includes('zero') && gs.some(big)) found = { what: '0·∞', at, hint: 'Write it as a fraction first (C, then q), then L\'Hôpital.' };
    } else if (n.k === 'add') {
      const gs = n.terms.map(goes);
      // a polynomial goes where its highest power goes: n² − n is not a form to work on
      const P = polyOf(n);
      if (!(P && P.v === L.v) && gs.includes('inf') && gs.includes('-inf')) found = { what: '∞ − ∞', at, hint: 'Combine it into one fraction, or times the conjugate over itself (C, then j), first.' };
    } else if (n.k === 'pow') {
      const b = goes(n.base), x = goes(n.exp);
      if (b === 'one' && big(x)) found = { what: '1^∞', at, hint: 'Bring the power down first: e^(g ln f) (C, then g).' };
      else if (big(b) && x === 'zero') found = { what: '∞⁰', at, hint: 'Bring the power down first: e^(g ln f) (C, then g).' };
      else if (b === 'zero' && x === 'zero') found = { what: '0⁰', at, hint: 'Bring the power down first: e^(g ln f) (C, then g).' };
    }
  });
  return found;
}

/** a limit's value as an exact number: a fraction, a fraction of π or e, a root or a log of one */
export function knownNumber(x: number): Node | null {
  if (!Number.isFinite(x)) return null;
  const r = ratNode(Math.round(x * 1e8) / 1e8);
  if (r) return r;
  const small = (y: number): Node | null => { for (let q = 1; q <= 12; q++) { const p = Math.round(y * q); if (p && Math.abs(p / q - y) < 1e-8 * (1 + Math.abs(y))) return ratNode(p / q); } return null; };
  const times = (c: Node, k: Node): Node => (c.k === 'num' && c.v === 1 ? k : c.k === 'num' && c.v === -1 ? neg(k) : c.k === 'neg' ? neg(times(c.arg, k)) : c.k === 'frac' ? frac(times(c.num, k), c.den) : mul([c, k]));
  const whole = small(x);
  if (whole) return whole;
  const pi = small(x / Math.PI);
  if (pi) return times(pi, sym('π'));
  const E = small(x / Math.E);
  if (E) return times(E, sym('e'));
  const sq = small(x * x);
  if (sq && x > 0) return sqrt(sq);
  const lg = small(Math.exp(x));
  if (lg && Math.exp(x) > 0) return fn('ln', lg);
  return null;
}

/** defined on one side only (√x, x ln x at 0): the two-sided limit isn't there, a one-sided one is */
function oneSided(L: Lim, env: Env, a: number): string | null {
  if (L.side) return null;
  const f = (x: number) => evaluate(L.arg, { ...env, [L.v]: x });
  const only = ([1, -1] as const).find(s => [1e-3, 1e-6].every(h => Number.isNaN(f(a - s * h))) && [1e-3, 1e-6].every(h => Number.isFinite(f(a + s * h))));
  return only ? `${toText(L.arg).replace(/sqrt\(/g, '√(')} only exists to the ${only > 0 ? 'right' : 'left'} of ${L.v} = ${toText(L.to)}, so the limit can only come from that side: lim_(${L.v}→${toText(L.to)}${only > 0 ? '+' : '−'}).` : null;
}

/** (1/u) ln(1 + u) is ln(1 + u)/u: a product with a fraction in it, as the one fraction it is */
function oneFraction(n: Node): Node {
  if (n.k !== 'mul' || !n.factors.some(f => f.k === 'frac')) return n;
  const all = (ns: Node[]) => { const fs = ns.flatMap(f => (f.k === 'mul' ? f.factors : [f])).filter(f => !isNum(f, 1)); return fs.length > 1 ? mul(fs) : fs[0] ?? num(1); };
  return frac(all(n.factors.map(f => (f.k === 'frac' ? f.num : f))), all(n.factors.flatMap(f => (f.k === 'frac' ? [f.den] : []))));
}

/** C + l: 0/0 or ∞/∞ becomes the limit of the derivatives' quotient */
export function lhopital(e: Eq, sel: string | null): CheckedResult {
  const L = limTarget(e, sel);
  if (!L) return { error: 'No limit here.' };
  if (L.v.includes(',')) return { error: "L'Hôpital is for one letter. With two, try paths (C + p), or polar form." };
  // −f/g, (f/g)/2: the minus and the number wait outside
  const { core, wrap } = peelConst(L.arg, L.v), f = oneFraction(core);
  if (f.k !== 'frac') return { error: "L'Hôpital needs a fraction. Make it one first (Tab + c)." };
  const env = sampleEnv(L);
  // ±∞ from the two sides (1/x at 0) still counts as ∞
  const a = evaluate(L.to, env);
  const part = (n: Node) => {
    const x = evaluate(lim(L.v, L.to, n, L.side), env);
    if (!Number.isNaN(x)) return x;
    const y = evaluate(lim(L.v, L.to, fn('abs', fresh(n)), L.side), env);
    if (!Number.isNaN(y) || Number.isFinite(a)) return y;
    // eˣ toward ∞ overflows the numeric limit: read it from values further and further out
    const ys = [1e2, 1e4, 1e8].map(r => Math.abs(evaluate(n, { ...env, [L.v]: Math.sign(a) * r })));
    return ys[0] < ys[1] && ys[1] <= ys[2] && ys[2] > 1e6 ? Infinity : ys[0] > ys[1] && ys[1] >= ys[2] && ys[2] < 1e-9 ? 0 : NaN;
  };
  const t = part(f.num), b = part(f.den);
  const zero = (x: number) => Math.abs(x) < 1e-9, inf = (x: number) => !Number.isFinite(x) && !Number.isNaN(x);
  if (!((zero(t) && zero(b)) || (inf(t) && inf(b)))) return { error: `L'Hôpital needs 0/0 or ∞/∞. Here it is ${fmt(t)}/${fmt(b)}${Number.isFinite(t) && Number.isFinite(b) && !zero(b) ? ', so just plug in (C + p)' : ''}.` };
  const c: Ctx = { v: L.v, dep: [] };
  const dt = inner(f.num, c), db = inner(f.den, c);
  const q = db.k === 'num' && db.v === 1 ? dt : frac(dt, db);
  const next = lim(L.v, L.to, wrap(q), L.side, L.id);
  return checked(e, { eq: replace(e, L.id, next), label: `L'Hôpital (${zero(t) ? '0/0' : '∞/∞'})`, hints: newHints(), factor: one, select: null, rule: "L'Hôpital" });
}

/** what each piece of a limit's inside tends to */
function tends(L: Lim) {
  const env = sampleEnv(L);
  return (n: Node) => evaluate(lim(L.v, L.to, n, L.side), env);
}
const near = (x: number, y: number) => Math.abs(x - y) < 1e-6;
const huge = (x: number) => !Number.isFinite(x) && !Number.isNaN(x);

/** 1^∞, 0⁰ and ∞⁰: lim f^g = e^(lim g ln f), so the power comes down as a product */
export function expLog(e: Eq, sel: string | null): CheckedResult {
  const L = limTarget(e, sel);
  if (!L || L.arg.k !== 'pow' || !dependsOn(L.arg.exp, L.v)) return { error: 'Needs a limit of f^g with the letter in the power.' };
  const t = tends(L), b = t(L.arg.base), x = Math.abs(t(L.arg.exp)) || t(fn('abs', fresh(L.arg.exp)));
  const form = near(b, 1) && huge(x) ? '1^∞' : near(b, 0) && near(x, 0) ? '0⁰' : huge(b) && near(x, 0) ? '∞⁰' : null;
  if (!form) return { error: 'Only for 1^∞, 0⁰ or ∞⁰.' };
  const left = lim(L.v, fresh(L.to), oneFraction(mul([fresh(L.arg.exp), fn('ln', fresh(L.arg.base))])), L.side), next = pow(sym('e'), left);
  return checked(e, { eq: replace(e, L.id, next), label: `${form}: the power comes down, since f^g = e^(g ln(f))`, hints: newHints(), factor: one, select: left.id, rule: 'limit of a power' });
}

/** 0·∞: one factor goes underneath as 1/it, so L'Hôpital can take the 0/0 */
export function asQuotient(e: Eq, sel: string | null): CheckedResult {
  const L = limTarget(e, sel);
  // −x·e^(−x), 3x·ln x: the sign and the numbers stay out front, the two that change are the product
  const { core: M, wrap } = L ? peelConst(L.arg, L.v) : { core: null, wrap: (n: Node) => n };
  const vary = M?.k === 'mul' ? M.factors.filter(f => dependsOn(f, L!.v)) : [];
  if (!L || !M || M.k !== 'mul' || vary.length !== 2) return { error: 'Needs a limit of a product.' };
  const consts = M.factors.filter(f => !dependsOn(f, L.v)).map(fresh);
  const t = tends(L), [A, B] = vary, size = (n: Node) => { const x = t(n); return Number.isNaN(x) ? t(fn('abs', fresh(n))) : x; }, a = size(A), b = size(B);
  if (!((huge(a) && near(b, 0)) || (huge(b) && near(a, 0)))) return { error: 'Only for 0·∞.' };
  // a ln or an inverse trig stays on top (its derivative is the easy one); else the 0 does, for 0/0
  const keep = (n: Node) => n.k === 'fn' && ['ln', 'log', 'asin', 'acos', 'atan'].includes(n.name);
  // else the one whose 1/it is simpler goes underneath: x·e^(−x) is x/eˣ; on a tie the 0 stays on top, for 0/0
  const flip = (n: Node): Node => n.k === 'pow' && n.exp.k === 'num' && n.exp.v > 0 ? frac(num(1), fresh(n)) : n.k === 'pow' ? pow(fresh(n.base), simplify(neg(fresh(n.exp)), newHints())) : n.k === 'frac' && n.num.k === 'num' && n.num.v === 1 ? fresh(n.den) : frac(num(1), fresh(n));
  const len = (n: Node) => toText(n).length + (n.k === 'frac' ? 10 : 0);
  const [top, other] = keep(A) ? [A, B] : keep(B) ? [B, A] : len(flip(A)) < len(flip(B)) ? [B, A] : len(flip(B)) < len(flip(A)) ? [A, B] : near(a, 0) ? [A, B] : [B, A];
  const under = flip(other);
  const q = frac(consts.length ? mul([...consts, fresh(top)]) : fresh(top), under);
  const next = lim(L.v, fresh(L.to), wrap(q), L.side, L.id);
  return checked(e, { eq: replace(e, L.id, next), label: '0·∞: write it as a fraction', hints: newHints(), factor: one, select: null, rule: 'limit of a product' });
}

/** ln of a product, a quotient, a power or a ∏, all the way down */
function lnOf(n: Node): Node {
  if (n.k === 'mul') return add(n.factors.map(lnOf));
  if (n.k === 'frac') return n.num.k === 'num' && n.num.v === 1 ? neg(lnOf(n.den)) : add([lnOf(n.num), neg(lnOf(n.den))]);
  if (n.k === 'pow') return n.base.k === 'sym' && n.base.name === 'e' ? fresh(n.exp) : mul([fresh(n.exp), lnOf(n.base)]);
  if (n.k === 'sum' && n.prod) return { ...n, prod: undefined, id: newId(), arg: lnOf(n.arg) };
  return fn('ln', fresh(n));
}
/** a power that is only part of it, (1 + 1/n)^(n²)/eⁿ, or a power of a ∏: the ln of everything is a sum,
 *  so the limit is e to the limit of that */
function logOfAll(e: Eq, L: Lim): CheckedResult {
  const no = { error: 'No power of a changing thing here.' };
  let moving = false;
  walk(L.arg, n => { if (n.k === 'pow' && dependsOn(n.base, L.v) && dependsOn(n.exp, L.v)) moving = true; });
  if (!moving || !(L.arg.k === 'frac' || L.arg.k === 'mul' || ofProduct(L.arg))) return no;
  const inside = lnOf(L.arg), next = pow(sym('e'), lim(L.v, fresh(L.to), simplify(inside, newHints()), L.side));
  return checked(e, { eq: replace(e, L.id, next), label: 'e to the ln of it: the powers come down and the products are sums', hints: newHints(), factor: one, select: null, rule: 'limit of a power',
    // the same thing at every n, whatever its limit is
    check: () => [3, 8, 14].filter(x => x > evaluate(L.to, {}) || !Number.isFinite(evaluate(L.to, {}))).map(x => [evaluate(L.arg, { [L.v]: x }), Math.exp(evaluate(inside, { [L.v]: x }))]) });
}

/** lim Σ f(k, n) with n terms, all between the first and the last, when n of either has the same limit */
export function squeezedSum(e: Eq, L: Lim): CheckedResult {
  const S = L.arg, no = { error: 'Needs a Σ whose terms only go up or only go down, to the letter that grows.' };
  if (S.k !== 'sum' || S.prod || evaluate(L.to, {}) !== Infinity || symbols(S).some(s => s !== S.v && s !== L.v && s !== 'e' && s !== 'π') || !dependsOn(S.hi, L.v)) return no;
  const n = 60, lo = evaluate(S.lo, { [L.v]: n }), hi = evaluate(S.hi, { [L.v]: n }), ys = Array.from({ length: hi - lo + 1 }, (_, i) => evaluate(S.arg, { [L.v]: n, [S.v]: lo + i }));
  if (!(ys.length > 2) || !(ys.every((y, i) => !i || y >= ys[i - 1]) || ys.every((y, i) => !i || y <= ys[i - 1]))) return no;
  const count = simplify(add([fresh(S.hi), neg(fresh(S.lo)), num(1)]), newHints()), end = (k: Node) => simplify(substitute(fresh(S.arg), S.v, k), newHints());
  const ends = [end(S.lo), end(S.hi)], tends = ends.map(t => leading(mul([fresh(count), fresh(t)]), L.v, L.to, 1));
  if (!tends.every(t => t && !t.k.p && !t.j) || Math.abs(tends[0]!.x - tends[1]!.x) > 1e-9) return no;
  const [small, big] = ys[0] <= ys[ys.length - 1] ? ends : [ends[1], ends[0]], c = tends[0]!.c, far = 4000;
  const total = Array.from({ length: far }, (_, i) => evaluate(S.arg, { [L.v]: far, [S.v]: i + evaluate(S.lo, { [L.v]: far }) })).reduce((a, b) => a + b, 0);
  return checked(e, {
    eq: replace(e, L.id, fresh(c)), label: `squeezed: every term is from ${toText(small)} to ${toText(big)}, and ${toText(count)} of either tends to ${toText(c)}`, hints: newHints(), factor: one, select: null, rule: 'squeeze',
    ...(e.lhs.id === L.id ? { check: () => [[Math.abs(total - evaluate(c, {})) < 0.01 * (1 + Math.abs(total)) ? 1 : 0, 1]] as [number, number][] } : {}),
  });
}

export const passed = (r: CheckedResult): Checked | null => (isErr(r) ? null : r);

/** ln(s + a) − ln(s + b) as s → ∞ is ∞ − ∞ in two logs, and 1 inside one */
function oneLogLim(e: Eq, L: Lim): CheckedResult {
  const c = combineLogs(L.arg, L.v), bars = (n: Node) => (n.k === 'fn' && n.name === 'abs' ? n.arg : null);
  // |A|/|B| is |A/B|
  const one_ = (n: Node): Node => { const t = n.k === 'frac' && bars(n.num), b = n.k === 'frac' && bars(n.den); return t && b ? fn('abs', frac(t, b)) : children(n).length ? withChildren(n, children(n).map(one_)) : n; };
  return c ? checked(e, { eq: replace(e, L.arg.id, one_(c.n)), label: c.label, hints: newHints(), factor: one, select: null, rule: 'log rules' }) : { error: 'No logs to join.' };
}
/** lim ln(g) = ln(lim g), and so for a root, a power of e, sine: the function is continuous there */
function limInside(e: Eq, L: Lim): CheckedResult {
  const { core, wrap } = peelConst(L.arg, L.v), g = core.k === 'fn' && core.name !== 'fact' ? core.arg : core.k === 'sqrt' ? core.arg : core.k === 'pow' && !dependsOn(core.base, L.v) ? core.exp : null;
  if (!g || !dependsOn(g, L.v) || !Number.isFinite(tends(L)(g))) return { error: 'Not a continuous function of something with a limit.' };
  const name = core.k === 'fn' ? NAMES[core.name] ?? core.name : core.k === 'sqrt' ? 'a root' : 'a power';
  return checked(e, { eq: replace(e, L.id, wrap(withChildren(core, children(core).map(c => (c === g ? lim(L.v, fresh(L.to), g, L.side) : c))))), label: `${name} is continuous: the limit goes inside`, hints: newHints(), factor: one, select: null, rule: 'limit laws' });
}
const NAMES: Record<string, string> = { asin: 'sin⁻¹', acos: 'cos⁻¹', atan: 'tan⁻¹', abs: '| |' };

/** n²/3ⁿ as a piece of a longer line (what is left of a telescoping sum): 0 at once, with the reason. As
 *  the whole problem it is worked out by L'Hôpital */
function outgrownStep(e: Eq, L: Lim): CheckedResult {
  if (e.lhs.id === L.id || L.arg.k !== 'frac' || evaluate(L.to, {}) !== Infinity || !outgrown(L.arg, L.v)) return { error: 'No power like 3ⁿ under a polynomial here.' };
  return checked(e, { eq: replace(e, L.id, num(0)), label: `${toText(L.arg.den)} outgrows ${toText(L.arg.num)}`, hints: newHints(), factor: one, select: null, rule: 'limit at infinity' });
}

/** the less common ways to take a limit, for C (`ways.ts`): the ones that don't apply come back as errors */
export const limitWays = (e: Eq, L: Lim): CheckedResult[] =>
  [outgrownStep(e, L), squeezedSum(e, L), riemann(e, L), limitOfEach(e, L), limInside(e, L), oneLogLim(e, L), biggestPower(e, L), logOfAll(e, L)].map(r => r ?? { error: 'It doesn’t apply here.' });

/** the next step on a limit, as a course would take it: put the number in, else make it a form that
 *  L'Hôpital can take. After two rounds of that (or when the first would not do), leading terms */
export function limitStep(e: Eq, L: Lim, rounds: number): CheckedResult {
  for (const r of [outgrownStep(e, L), squeezedSum(e, L), ...(ofProduct(L.arg) ? [logOfAll(e, L)] : [])]) if (!isErr(r)) return r;
  const first = plugIn(e, L.id);
  if (!isErr(first)) return first;
  const deep = (): boolean => { const F = L.arg.k === 'frac' && !L.side ? [L.arg.num, L.arg.den].map(n => leading(n, L.v, L.to, 1)) : []; return F.length > 0 && F.every(l => l && l.k.p > 2 * l.k.q); };
  const tries: (() => CheckedResult | null)[] = [
    () => riemann(e, L),
    () => limitOfEach(e, L),
    () => (/∞ − ∞/.test(first.error) ? conjugateLim(e, L.id) : null),
    () => (/∞ − ∞/.test(first.error) && symbols(L.arg).length > 1 ? oneLogLim(e, L) : null),
    () => limInside(e, L),
    () => (/∞\/∞/.test(first.error) ? divideHighest(e, L.id) : null),
    () => biggestPower(e, L),
    // 1/x − 1/sin x, or (1/(x + 1) − 1/x)·x²: one fraction, with what cancels gone
    () => oneFractionLim(e, L.id),
    () => (rounds >= 2 || deep() ? leadingStep(e, L) : null),
    () => logOfAll(e, L),
    () => lhopital(e, L.id),
    () => expLog(e, L.id),
    () => asQuotient(e, L.id),
    () => leadingStep(e, L),
  ];
  for (const t of tries) { const r = t(); if (r && !isErr(r)) return r; }
  return first;
}
