// Solving for a letter as a short chain of moves: clear fractions, collect, factor, the quadratic
// formula, split into cases (|X| = B, A·B = 0), tidy, and every solution of a trig equation.
import { Node, Eq, logBase, children, withChildren, findPath, num, sym, add, mul, frac, pow, fn, eq, evaluate, Env, symbols, hasSymbols, walk, key, replace, relOf } from './ast';
import { parseExpr } from './parse';
import { Rat, negate, isNeg, coefOf, gcd, rat, rmul, rdiv, radd, fresh } from './terms';
import { simplify, newHints, nonneg as isNonneg } from './simplify';
import { oneRoot, expandAll, hasExpandable, findExpandable, factorCommon, factorize, polyOf, standardOrder } from './rewrite';
import { toText } from './print';
import { MoveOk, MoveResult, Checked, isErr, moveAcross, divideBoth, multiplyBoth, swapSides, checked, solvedFor } from './moves';
import { factorFully, factorQuartic, polyText } from './polytools';
import { logRules } from './forms';
import { inverseOf, peel, wrapBoth } from './wrap';
import { seeThrough, backIn } from './hidden';
import { opening } from './openings';
import { cubicSteps, angleCases } from './cubic';

const t = (n: Node) => toText(n);
const one = () => 1;
const has = (n: Node, v: string) => symbols(n).includes(v);

/* ---------- tidy: simplify both sides, as its own (auto) step ---------- */
/** f(4) = 2·4 + 3: the side f(4) is what the equation is about (a value put into f), so working
 *  out the numbers leaves it as it is, instead of 11 = 11. (y = f(4) still works f(4) out.) */
export function isSubject(e: Eq, n: Node): boolean {
  const other = n === e.lhs ? e.rhs : n === e.rhs ? e.lhs : null;
  const subject = (m: Node, o: Node) => m.k === 'call' && !hasSymbols(m.arg) && !hasSymbols(o);
  // one side at most: in g(7) = f⁻¹(7) the right side is what g(7) comes to, so it works out
  return !!other && subject(n, other) && !(n === e.rhs && subject(e.lhs, e.rhs));
}

export function tidy(e: Eq): Checked | null {
  const h = newHints();
  const next = eq(isSubject(e, e.lhs) ? e.lhs : simplify(e.lhs, h), isSubject(e, e.rhs) ? e.rhs : simplify(e.rhs, h));
  if (key(next) === key(e)) return null;
  const r = checked(e, { eq: next, label: 'tidy', hints: h, factor: one, auto: true, select: null });
  return isErr(r) ? null : r;
}

/** a sum that starts with a minus starts with its constant of integration instead: −x² + C is
 *  C − x² (but −2 + √3 stays, as the quadratic formula writes it) */
export function leadPositive<T extends Node>(n: T): T {
  const ks = children(n);
  const m = (ks.length ? withChildren(n, ks.map(leadPositive)) : n) as Node;
  if (m.k !== 'add' || m.terms.length < 2) return m as T;
  const minus = (t: Node): boolean => isNeg(t) || (t.k === 'frac' && minus(t.num));
  if (!minus(m.terms[0])) return m as T;
  const theirs = new Set(m.terms.filter(minus).flatMap(t => symbols(t)));
  const i = m.terms.findIndex(t => !minus(t) && symbols(t).includes('C') && symbols(t).every(v => !theirs.has(v)));
  return (i < 0 ? m : { ...m, terms: [m.terms[i], ...m.terms.filter((_, j) => j !== i)] }) as T;
}

/** a sum with two or more logs of the letter: ln A + ln B − ln D = ln(AB/D), with A, B, D > 0 */
export function combineLogs(n: Node, v?: string): { n: Node; label: string; conditions: string[] } | null {
  if (n.k !== 'add') return null;
  // log₂ a (kept as ln a/ln 2) counts as a log of its own base
  const lnOf = (t: Node): { arg: Node; sign: 1 | -1; name: string; base?: Node } | null => {
    const m = t.k === 'neg' ? t.arg : t, sign = t.k === 'neg' ? -1 : 1;
    const lb = logBase(m);
    if (lb) return !v || has(lb.arg, v) ? { arg: lb.arg, sign, name: `log_${t_(lb.base)}`, base: lb.base } : null;
    return m.k === 'fn' && (m.name === 'ln' || m.name === 'log') && (!v || has(m.arg, v)) ? { arg: m.arg, sign, name: m.name } : null;
  };
  const ls = n.terms.map(lnOf);
  const found = ls.filter(Boolean) as { arg: Node; sign: 1 | -1; name: string; base?: Node }[];
  if (found.length < 2 || new Set(found.map(f => f.name)).size > 1) return null;
  const top = found.filter(f => f.sign > 0).map(f => fresh(f.arg)), bottom = found.filter(f => f.sign < 0).map(f => fresh(f.arg));
  const prod = (fs: Node[]) => (fs.length === 1 ? fs[0] : mul(fs));
  const inner = bottom.length ? frac(top.length ? prod(top) : num(1), prod(bottom)) : prod(top);
  const one = found[0].base ? frac(fn('ln', inner), fn('ln', fresh(found[0].base))) : fn(found[0].name as 'ln', inner);
  const rest = n.terms.filter((_, i) => !ls[i]);
  const name = found[0].base ? `log${toSub(t_(found[0].base))}` : found[0].name;
  return {
    n: rest.length ? add([one, ...rest]) : one,
    label: bottom.length ? `${name} a − ${name} b = ${name}(a/b)` : `${name} a + ${name} b = ${name}(ab)`,
    conditions: found.map(f => `${t(f.arg)} > 0`),
  };
}

const t_ = (n: Node) => toText(n);
const toSub = (s: string) => s.replace(/[0-9]/g, d => '₀₁₂₃₄₅₆₇₈₉'[+d]);

/* ---------- isolate a variable: a short chain of moves ---------- */
/** Multiply both sides by the LCD of the number denominators, then expand. */
export function clearFractions(e: Eq, v?: string): Checked | null {
  let L = 1, holds = !v;
  walk(e, n => {
    if (n.k === 'frac' && n.den.k === 'num' && Number.isInteger(n.den.v) && n.den.v > 1) {
      L = (L * n.den.v) / gcd(L, n.den.v);
      if (v && has(n, v)) holds = true;
    }
  });
  if (!holds) return null;
  if (L <= 1 || L > 1e6) return null;
  const h = newHints();
  const clear = (s: Node) => simplify(expandAll(mul([num(L), s]), h), h);
  const r = checked(e, { eq: eq(clear(e.lhs), clear(e.rhs)), label: `× ${L} to clear fractions`, hints: h, factor: () => L, select: null });
  return isErr(r) ? null : r;
}

/** 1/(x − 1) + 1/(x + 1) = 1: × every bottom with the letter in it, so what is left has no fractions.
 *  Each bottom can't be 0, which is noted; an answer that makes one 0 is caught by the check. */
export function clearLetterFractions(e: Eq, v: string): Checked | null {
  if (relOf(e) !== '=') return null;
  const dens: Node[] = [];
  walk(e, n => { if (n.k === 'frac' && has(n.den, v) && !dens.some(d => key(d) === key(n.den))) dens.push(n.den); });
  if (!dens.length) return null;
  dens.sort((a, b) => toText(a).length - toText(b).length);
  // number bottoms too (1/x + 1/(x + 1) = 5/6 clears with 6x(x + 1)), so nothing is left over
  let L = 1;
  walk(e, n => { if (n.k === 'frac' && n.den.k === 'num' && Number.isInteger(n.den.v) && n.den.v > 1) L = (L * n.den.v) / gcd(L, n.den.v); });
  if (L > 1e6) return null;
  const lead = (k: number) => (k === 1 ? [] : [num(k)]);
  const D = mul([...lead(L), ...dens.map(fresh)]);
  const shown = dens.length === 1 && L === 1 ? fresh(dens[0]) : D;
  const h = newHints();
  // each term's own bottom cancels against its copy in D before anything is multiplied out
  const others = (i: number) => dens.filter((_, j) => j !== i).map(fresh);
  const over = (t: Node): Node => {
    if (t.k === 'neg') return negate(over(t.arg));
    if (t.k === 'frac') {
      const i = dens.findIndex(d => key(d) === key(t.den));
      if (i >= 0) return mul([...lead(L), ...others(i), fresh(t.num)]);
      if (t.den.k === 'num' && L % t.den.v === 0) return mul([...lead(L / t.den.v), ...dens.map(fresh), fresh(t.num)]);
    }
    if (t.k === 'mul') {
      const fi = t.factors.findIndex(f => f.k === 'frac' && dens.some(d => key(d) === key(f.den)));
      if (fi >= 0) {
        const f = t.factors[fi] as Extract<Node, { k: 'frac' }>, i = dens.findIndex(d => key(d) === key(f.den));
        return mul([...lead(L), ...others(i), ...t.factors.filter((_, j) => j !== fi).map(fresh), fresh(f.num)]);
      }
    }
    return mul([fresh(D), fresh(t)]);
  };
  const clear = (side: Node) => simplify(expandAll(side.k === 'add' ? add(side.terms.map(over)) : over(side), h), h);
  const next = eq(clear(e.lhs), clear(e.rhs));
  let still = false;
  walk(next, n => { if (n.k === 'frac' && has(n.den, v)) still = true; });
  if (still) return null;
  const r = checked(e, {
    eq: next, label: `× ${toText(shown)} to clear fractions`, hints: h, factor: env => evaluate(D, env), select: null,
    conditions: dens.map(d => `${toText(d)} ≠ 0`),
  });
  return isErr(r) ? null : r;
}

/** Quadratic in v: everything to one side, then factor, else complete the square. */
/** a cubic or higher (x³ = 4x): everything on one side, then factor, so it splits into cases.
 *  Null when it doesn't factor into pieces with the letter in them */
function factorAll(e: Eq, v: string): Checked[] | null {
  const h = newHints();
  let zero = simplify(expandAll(add([e.lhs, negate(fresh(e.rhs))]), h), h);
  let P = polyOf(zero);
  if (!P || P.v !== v || P.c.length < 4) return null;
  let flip = 1;
  if (P.c[P.c.length - 1].p < 0) { zero = simplify(expandAll(add([e.rhs, negate(fresh(e.lhs))]), h), h); P = polyOf(zero)!; flip = -1; }
  // a sum still over a number (x⁴ − 8x³ + …)/4 beside the rest: × the bottoms, highest power first
  let over = 1;
  if (zero.k === 'add' && zero.terms.some(x => x.k === 'frac' && x.num.k === 'add')) {
    over = P.c.reduce((l, r) => (l * r.q) / gcd(l, r.q), 1);
    zero = parseExpr(polyText(v, P.c.map(r => rmul(r, rat(over)))));
  }
  zero = standardOrder(zero) ?? zero;
  const hf = newHints();
  const pieces = (n: Node | null) => (n?.k === 'mul' ? n.factors.filter(x => has(x, v)).length : 0);
  const fully = factorFully(zero, hf);
  const f = pieces(fully) >= 2 ? fully : factorQuartic(zero);
  if (!f || pieces(f) < 2) return null;
  const out: Checked[] = [];
  let cur = e;
  if (!(e.rhs.k === 'num' && e.rhs.v === 0 && key(zero) === key(e.lhs))) {
    const r = checked(cur, { eq: eq(zero, num(0)), label: over === 1 ? 'everything on one side' : `× ${over}, everything on one side`, hints: h, factor: () => flip * over, select: null });
    if (isErr(r)) return null;
    out.push(r); cur = r.eq;
  }
  const whole = f === fully;
  const r = checked(cur, { eq: eq(whole ? factorFully(cur.lhs, newHints()) ?? f : f, cur.rhs), label: whole ? 'factor' : 'factor into two quadratics', hints: hf, factor: one, select: null });
  if (isErr(r)) return null;
  out.push(r);
  return out;
}

/** x² − √2 x + 1 − √2 = 0: a quadratic whose numbers aren't fractions, by completing the square */
function surdQuadratic(e: Eq, v: string): Checked | { none: true } | null {
  if (symbols(e).some(s => s !== v)) return null;
  const C = coeffsIn(add([fresh(e.lhs), negate(fresh(e.rhs))]), v);
  if (C?.length !== 3) return null;
  const [c, b, a] = C.map(n => evaluate(n, {}));
  if (![a, b, c].every(Number.isFinite) || Math.abs(a) < 1e-12) return null;
  const D = b * b - 4 * a * c;
  if (D < -1e-12) return { none: true };
  const h = newHints(), S = (n: Node) => simplify(expandAll(simplify(n, h), h), h);
  const half = S(frac(fresh(C[1]), S(mul([num(2), fresh(C[2])]))));
  const right = S(frac(add([pow(fresh(C[1]), num(2)), negate(mul([num(4), fresh(C[2]), fresh(C[0])]))]), S(mul([num(4), pow(fresh(C[2]), num(2))]))));
  const inner = half.k === 'num' && half.v === 0 ? sym(v) : add([sym(v), ...(half.k === 'add' ? half.terms : [half])]);
  const r = checked(e, { eq: eq(pow(inner, num(2)), right), label: 'complete the square', hints: newHints(), factor: () => 1 / a, select: null });
  return isErr(r) ? null : r;
}

/** ∛(x + 1) + ∛(x − 1) = ∛(5x): cubed, a³ + b³ + 3ab(a + b), and a + b is the other side, so only
 *  one cube root is left. One-way: it can add an answer where a = b = −c, which the check drops. */
function cubeRoots(e: Eq, v: string): MoveOk | null {
  const third = (n: Node): Node | null => {
    const m = n.k === 'neg' ? n.arg : n;
    const inside = m.k === 'pow' && m.exp.k === 'frac' && m.exp.num.k === 'num' && m.exp.num.v === 1 && m.exp.den.k === 'num' && m.exp.den.v === 3 ? m.base : null;
    return inside && (n.k === 'neg' ? negate(fresh(inside)) : fresh(inside));
  };
  for (const s of ['lhs', 'rhs'] as const) {
    const S = e[s], O = e[s === 'lhs' ? 'rhs' : 'lhs'];
    if (S.k !== 'add' || S.terms.length !== 2) continue;
    const [A, B] = S.terms.map(third), o = third(O);
    if (!A || !B || !(has(A, v) || has(B, v)) || (!o && has(O, v))) continue;
    const cube = o ?? simplify(pow(fresh(O), num(3)), newHints());
    const root = (n: Node) => pow(n, frac(num(1), num(3)));
    // the product of the three roots under one root
    const inside = simplify(expandAll(mul([fresh(A), fresh(B), ...(o ? [fresh(o)] : [])]), newHints()), newHints());
    const three = mul([num(3), ...(o ? [] : [fresh(O)]), root(inside)]);
    const h = newHints();
    const rest = simplify(expandAll(add([fresh(cube), negate(fresh(A)), negate(fresh(B))]), h), h);
    const a = S.terms[0], b = S.terms[1];
    return {
      eq: eq(simplify(three, h), rest), label: 'cube both sides: a³ + b³ + 3ab(a + b)', hints: h, select: null, implies: true,
      conditions: ['cubing this way can add solutions: check the answers'],
      factor: env => { const p = evaluate(a, env), q = evaluate(b, env), c = evaluate(O, env); return -(p * p + q * q + c * c - p * q + p * c + q * c) * -1; },
    };
  }
  return null;
}

/** 9ˣ + 6ˣ = 2·4ˣ: exponentials of more than one base; ÷ one of them leaves powers of one ratio */
function overOne(e: Eq, v: string): Checked | null {
  const exps: Node[] = [];
  walk(e, n => { if (n.k === 'pow' && !has(n.base, v) && has(n.exp, v) && !exps.some(x => key(x) === key(n))) exps.push(n); });
  if (exps.length < 2) return null;
  const ratioBase = (a: Node, b: Node) => simplify(frac(fresh(a), fresh(b)), newHints());
  for (const d of [...exps].sort((a, b) => evaluate(a, { [v]: 1 }) - evaluate(b, { [v]: 1 }))) {
    const side = (n: Node) => {
      const ts = n.k === 'add' ? n.terms : [n];
      const out = ts.map(x => {
        const fs = x.k === 'mul' ? x.factors : [x], i = fs.findIndex(f => f.k === 'pow' && !has(f.base, v) && has(f.exp, v));
        const f = i >= 0 ? fs[i] as Extract<Node, { k: 'pow' }> : null;
        if (!f || d.k !== 'pow' || key(f.exp) !== key(d.exp)) return frac(fresh(x), fresh(d));
        const same = key(f.base) === key(d.base);
        const rest = fs.filter((_, j) => j !== i).map(fresh), p = same ? [] : [pow(ratioBase(f.base, d.base), fresh(d.exp))];
        const all = [...rest, ...p];
        return all.length === 0 ? num(1) : all.length === 1 ? all[0] : mul(all);
      });
      return out.length === 1 ? out[0] : add(out);
    };
    const zero = (n: Node) => n.k === 'num' && n.v === 0;
    const next = eq(zero(e.lhs) ? num(0) : side(e.lhs), zero(e.rhs) ? num(0) : side(e.rhs));
    const r = checked(e, { eq: next, label: `÷ ${toText(d)} both sides`, hints: newHints(), factor: env => 1 / evaluate(d, env), select: null });
    if (!isErr(r) && seeThrough(r.eq, v).length) return r;
  }
  return null;
}

function quadratic(e: Eq, v: string): Checked[] | null {
  const h = newHints();
  let zero = simplify(expandAll(add([e.lhs, negate(fresh(e.rhs))]), h), h);
  let P = polyOf(zero);
  if (!P || P.v !== v || P.c.length !== 3) return null;
  let flip = 1;
  if (P.c[2].p < 0) { zero = simplify(expandAll(add([e.rhs, negate(fresh(e.lhs))]), h), h); P = polyOf(zero)!; flip = -1; }
  zero = standardOrder(zero) ?? zero;
  const out: Checked[] = [];
  let cur = e;
  if (!(e.rhs.k === 'num' && e.rhs.v === 0 && key(zero) === key(e.lhs))) {
    const r = checked(cur, { eq: eq(zero, num(0)), label: 'everything on one side', hints: h, factor: () => flip, select: null });
    if (isErr(r)) return null;
    out.push(r); cur = r.eq;
  }
  const hf = newHints();
  const f = factorize(cur.lhs, hf);
  if (f && f.k === 'mul' && f.factors.filter(x => has(x, v)).length >= 2) {
    const r = checked(cur, { eq: eq(f, cur.rhs), label: 'factor', hints: hf, factor: one, select: null });
    if (!isErr(r)) { out.push(r); return out; }
  }
  // a v² + b v + c = 0  →  (v + b/2a)² = (b² − 4ac)/4a²
  const [c, b, A] = P.c;
  const shift = rdiv(b, rmul(rat(2), A));
  const D = radd(rmul(b, b), rmul(rat(-4), rmul(A, c)));
  const rhs = rdiv(D, rmul(rat(4), rmul(A, A)));
  if (rhs.p < 0) return null;
  const rn = (r: { p: number; q: number }) => (r.q === 1 ? num(r.p) : frac(num(r.p), num(r.q)));
  const inner = shift.p === 0 ? sym(v) : add([sym(v), rn(shift)]);
  const r = checked(cur, { eq: eq(pow(inner, num(2)), rn(rhs)), label: 'complete the square', hints: newHints(), factor: () => A.q / A.p, select: null });
  if (isErr(r)) return null;
  out.push(r);
  return out;
}

/** powers written raised, as in a message: x², eˣ */
const SUP: Record<string, string> = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', x: 'ˣ', y: 'ʸ', n: 'ⁿ', t: 'ᵗ', a: 'ᵃ', k: 'ᵏ', '−': '⁻' };
export const raised = (t: string) => t.replace(/sqrt\(/g, '√(').replace(/√\(([\w.α-ω])\)/g, '√$1').replace(/\^(−?(?:\d+|[xyntak]))(?![\w(.])/g, (_, p: string) => [...p].map(ch => SUP[ch]).join(''));

/**
 * x² = −4, √x = −1, eˣ = −1: a side that is never negative (or always positive) set equal to
 * a number it can't be. Says so plainly, instead of squaring into a wrong answer or giving up.
 */
export function impossible(e: Eq, v: string): string | null {
  if (relOf(e) !== '=') return null;
  for (const [side, other] of [[e.lhs, e.rhs], [e.rhs, e.lhs]] as const) {
    if (!has(side, v) || symbols(other).length) continue;
    const c = evaluate(other, {});
    if (!Number.isFinite(c)) continue;
    const posBase = side.k === 'pow' && !has(side.base, v) && !symbols(side.base).filter(s => s !== 'e').length && evaluate(side.base, {}) > 0;
    // x², x⁴, and x^(1/2), x^(3/4): an even power or an even root
    const even = side.k === 'pow' && ((side.exp.k === 'num' && Number.isInteger(side.exp.v) && side.exp.v > 0 && side.exp.v % 2 === 0)
      || (side.exp.k === 'frac' && side.exp.den.k === 'num' && side.exp.den.v % 2 === 0 && side.exp.num.k === 'num' && side.exp.num.v > 0));
    const what = posBase ? 'always positive' : even || side.k === 'sqrt' || (side.k === 'fn' && side.name === 'abs') ? 'never negative' : null;
    if (!what || (what === 'never negative' ? c >= 0 : c > 0)) continue;
    return `${raised(toText(side))} is ${what}, so it can't be ${toText(other)}: no real ${v} works.`;
  }
  for (const [side, other] of [[e.lhs, e.rhs], [e.rhs, e.lhs]] as const) {
    if (!has(side, v) || symbols(other).length) continue;
    const c = evaluate(other, {}), [lo, hi, open] = rangeOf(side, v), tol = 1e-9 * (1 + Math.abs(c));
    if (!Number.isFinite(c) || !(c < lo - tol || c > hi + tol || (open && Math.abs(c - lo) <= tol))) continue;
    const show = (x: number) => toText(rationalText(x));
    const what = c > hi ? `at most ${show(hi)}` : lo === 0 ? (open ? 'always positive' : 'never negative') : `${open ? 'more than' : 'at least'} ${show(lo)}`;
    return `${raised(toText(side))} is ${what}, so it can't be ${toText(other)}: no real ${v} works.`;
  }
  return null;
}
const rationalText = (x: number): Node => { for (const q of [1, 2, 3, 4, 5, 6, 8, 10, 12, 16]) if (Math.abs(x * q - Math.round(x * q)) < 1e-9) return q === 1 ? num(Math.round(x)) : frac(num(Math.round(x * q)), num(q)); return num(Number(x.toFixed(4))); };

/** the least and the most n can be over every real v (roots, squares, bars, exponentials, sin and cos,
 *  a quadratic's lowest point); open: the least is never reached */
export function rangeOf(n: Node, v: string): [number, number, boolean] {
  const all: [number, number, boolean] = [-Infinity, Infinity, false];
  if (!has(n, v)) { if (symbols(n).length) return all; const x = evaluate(n, {}); return Number.isFinite(x) ? [x, x, false] : all; }
  switch (n.k) {
    case 'neg': { const [a, b] = rangeOf(n.arg, v); return [-b, -a, false]; }
    case 'add': {
      const P = polyOf(n);
      if (P && P.v === v && P.c.length === 3) { const [c, b, a] = P.c.map(r => r.p / r.q), y = c - (b * b) / (4 * a); return a > 0 ? [y, Infinity, false] : [-Infinity, y, false]; }
      const rs = n.terms.map(t => rangeOf(t, v));
      return [rs.reduce((s, r) => s + r[0], 0), rs.reduce((s, r) => s + r[1], 0), rs.some(r => r[2])];
    }
    case 'mul': {
      let k = 1; const rest: Node[] = [];
      for (const f of n.factors) if (!symbols(f).length) k *= evaluate(f, {}); else rest.push(f);
      if (!Number.isFinite(k) || k === 0) return all;
      const rs = rest.map(f => rangeOf(f, v));
      if (rs.length > 1 && !rs.every(r => r[0] >= 0)) return all;
      const lo = rs.reduce((p, r) => p * r[0], 1), hi = rs.reduce((p, r) => (r[1] === Infinity ? Infinity : p * r[1]), 1), open = rs.every(r => r[2] || r[0] > 0);
      if (Number.isNaN(lo) || Number.isNaN(hi)) return all;
      return k > 0 ? [k * lo, k * hi, open] : [k * hi, k * lo, false];
    }
    case 'sqrt': { const [a, b, o] = rangeOf(n.arg, v); return [Math.sqrt(Math.max(0, a)), b === Infinity ? Infinity : Math.sqrt(Math.max(0, b)), o && a >= 0]; }
    case 'fn': {
      if (n.name === 'sin' || n.name === 'cos') return [-1, 1, false];
      if (n.name === 'abs') { const [a, b] = rangeOf(n.arg, v); return [a > 0 ? a : b < 0 ? -b : 0, Math.max(Math.abs(a), Math.abs(b)), false]; }
      return all;
    }
    case 'pow': {
      if (!symbols(n.base).filter(s => s !== 'e').length) { const b = evaluate(n.base, {}), [p, q] = rangeOf(n.exp, v); if (!(b > 0) || b === 1) return all; const [x, y] = [b ** p, b ** q]; return [Math.min(x, y), Math.max(x, y), p === -Infinity || q === Infinity]; }
      if (n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v > 0 && n.exp.v % 2 === 0) { const [a, b] = rangeOf(n.base, v), lo = a > 0 ? a : b < 0 ? -b : 0; return [lo ** n.exp.v, Math.max(Math.abs(a), Math.abs(b)) ** n.exp.v, false]; }
      return all;
    }
    default: return all;
  }
}

/** the real roots of a polynomial (coefficients lowest first), found where it changes sign */
function realRoots(c: Rat[]): number[] {
  const f = (x: number) => c.reduceRight((acc, r) => acc * x + r.p / r.q, 0);
  const out: number[] = [];
  for (let x = -100, step = 0.01; x < 100; x += step) {
    const a = f(x), b = f(x + step);
    if (a === 0) { out.push(x); continue; }
    if (a * b < 0) {
      let lo = x, hi = x + step;
      for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; }
      out.push((lo + hi) / 2);
    }
  }
  return out;
}

function noNiceFactors(cur: Eq, v: string, c: Rat[]): string {
  const zero = raised(toText(eq(simplify(expandAll(add([cur.lhs, negate(fresh(cur.rhs))]), newHints()), newHints()), num(0))));
  const rs = realRoots(c).map(r => `${v} ≈ ${Number(r.toFixed(3))}`);
  return `${zero} has no nice factors, so there is no exact step to take. ${rs.length ? `It crosses zero at ${rs.join(' and ')} (the graph shows it).` : 'It never crosses zero.'}`;
}

/** the letter alone on one side, or as far as it goes. A letter that shows up many times and won't come
 *  loose may be hiding in one piece (2ˣ + 2^(3 − x) = 9 is t + 8/t = 9): name it, solve, put it back */
export function isolate(e: Eq, v: string, depth = 0): Checked[] | { error: string } {
  const first = depth < 3 ? opening(e, v) : null;
  if (first) {
    const last = first[first.length - 1], end = last.eq;
    const rest = last.answer || splitCases(end, v) ? [] : isolate(end, v, depth + 1);
    return Array.isArray(rest) ? withStuck([...first, ...rest], rest) : Object.assign(first, { stuck: rest.error });
  }
  const r = isolateDirect(e, v);
  const failed = !Array.isArray(r) ? r.error : (r as { stuck?: string }).stuck;
  if (!failed || depth > 1 || /no real|cancel|Already solved|There is no/.test(failed)) return r;
  const seen = bySeeing(e, v, depth);
  if (seen) return seen;
  if (relOf(e) !== '=' || symbols(e).some(s => s !== v)) return r;
  const over = overOne(e, v), on = over && bySeeing(over.eq, v, depth);
  if (over && on) return withStuck([over, ...on], on);
  // x + x/√(x² − 1) = 35/12: squared, the cross term is the same piece again
  const side = (['lhs', 'rhs'] as const).find(k => e[k].k === 'add' && has(e[k], v) && !has(e[k === 'lhs' ? 'rhs' : 'lhs'], v));
  let barred = false;
  walk(e, n => { if (n.k === 'fn' && n.name === 'abs') barred = true; });
  if (side && !depth && !barred) {
    const h = newHints(), sq = (n: Node) => simplify(expandAll(simplify(pow(fresh(n), num(2)), h), h), h);
    const s = checked(e, { eq: eq(sq(e.lhs), sq(e.rhs)), label: 'square both sides', hints: h, factor: env => evaluate(e.lhs, env) + evaluate(e.rhs, env), select: null, implies: true, conditions: ['squaring can add solutions: check the answers'] });
    const next = isErr(s) ? null : bySeeing(s.eq, v, depth);
    if (!isErr(s) && next) return withStuck([s, ...next], next);
  }
  return r;
}
/** cos⁻¹(x/2) = 2π/9: one function of the letter against a number, so undoing it comes before × 18 */
const readyToUndo = (e: Eq, v: string) => [[e.lhs, e.rhs], [e.rhs, e.lhs]].some(([S, O]) => S.k === 'fn' && S.name !== 'abs' && has(S.arg, v) && !symbols(O).some(s => s !== 'π' && s !== 'e'));
const withStuck = (a: Checked[], from: Checked[]) => { const s = (from as { stuck?: string }).stuck; return s ? Object.assign(a, { stuck: s }) : a; };

function bySeeing(e: Eq, v: string, depth: number): Checked[] | null {
  for (const s of seeThrough(e, v).slice(0, 8)) {
    if (solvedFor(s.eq) === s.t) continue;
    const r = splitCases(s.eq, s.t) ? [] : isolate(s.eq, s.t, depth + 1);
    if (!Array.isArray(r) || (r as { stuck?: string }).stuck) continue;
    const end = r.length ? r[r.length - 1].eq : s.eq;
    if (solvedFor(end) !== s.t && !splitCases(end, s.t)) continue;
    const back = backIn(end, s.t, s.g);
    if (!back || key(back.eq) === key(e)) continue;
    const steps = [{ ...s.step, side: eq(sym(s.t), fresh(s.g)) } as Checked, ...r, back];
    if (splitCases(back.eq, v)) return steps;
    const more = isolate(back.eq, v, depth + 1);
    if (Array.isArray(more)) return Object.assign([...steps, ...more], (more as { stuck?: string }).stuck ? { stuck: (more as { stuck?: string }).stuck } : {});
    return Object.assign(steps, { stuck: more.error });
  }
  return null;
}

function isolateDirect(e: Eq, v: string): Checked[] | { error: string } {
  if (!has(e, v)) return { error: `There is no ${v} in this equation.` };
  // |A| = |B| is two cases as it stands: A = B or A = −B
  const bars = (n: Node) => n.k === 'fn' && n.name === 'abs';
  if (relOf(e) === '=' && bars(e.lhs) && bars(e.rhs)) return [];
  const steps: Checked[] = [];
  let cur = e;
  const take = (r: Checked) => { steps.push(r); cur = r.eq; };
  // a tidy you couldn't see isn't a step of its own: it folds into the move before it
  const tidyUp = () => {
    const td = tidy(cur);
    if (!td) return;
    if (steps.length && toText(td.eq) === toText(cur)) { steps[steps.length - 1] = { ...steps[steps.length - 1], eq: td.eq }; cur = td.eq; }
    else take(td);
  };
  const push = (r: MoveResult): boolean => {
    const c = checked(cur, r);
    if (isErr(c)) return false;
    take(c);
    tidyUp();
    return true;
  };
  // stuck after some steps: keep them, and say why, for whoever plays them
  const stuck = (why: string) => (steps.length ? Object.assign(steps, { stuck: why }) : { error: why });
  tidyUp();
  // a tidy that changes nothing you can see doesn't start the list either
  if (steps.length === 1 && toText(steps[0].eq) === toText(e)) { steps.length = 0; }
  if (!has(cur, v)) return { error: `${v} cancels out completely, so there is nothing to solve for.` };
  // a letter in a bottom: clear every bottom at once (x/2 + 3/x = 2 is × 2x); else just the numbers
  const cl = clearLetterFractions(cur, v);
  if (cl) take(cl);
  else if (!readyToUndo(cur, v)) { const cf = clearFractions(cur, v); if (cf) take(cf); }
  // x − 5√x + 6 = 0, e²ˣ − 5eˣ + 6 = 0: a quadratic in √x or eˣ, seen before any squaring
  const pq = powerQuadratic(cur, v);
  if (pq) take(pq);
  const seen = new Set<string>();
  for (let i = 0; i < 24; i++) {
    if (splitCases(cur, v)) return steps; // the caller splits into cases
    if (seen.has(key(cur))) return stuck(`I'm going in circles isolating ${v}. Try a form first (hold Tab).`);
    const no = impossible(cur, v);
    if (no) return stuck(no);
    seen.add(key(cur));
    const hl = has(cur.lhs, v), hr = has(cur.rhs, v);
    if (!hl && !hr) return stuck(`${v} cancelled out.`);
    // (x + 75 − 16√(x + 11))/16 = x − √(x + 11): a bottom left by squaring goes first
    const rootOver = hl && hr && [[cur.lhs, cur.rhs], [cur.rhs, cur.lhs]].some(([S, O]) => O.k === 'add' && S.k === 'frac' && S.den.k === 'num' && S.num.k === 'add' && S.num.terms.some(t => { let r = false; walk(t, n => { if (n.k === 'sqrt' && has(n, v)) r = true; }); return r; }));
    const cleared = rootOver ? clearFractions(cur, v) : null;
    if (cleared) { take(cleared); tidyUp(); continue; }
    // the same term on both sides (−16√(x + 11) = … − 16√(x + 11)) goes from both at once
    if (hl && hr) {
      const L = cur.lhs.k === 'add' ? cur.lhs.terms : [cur.lhs], R = new Set((cur.rhs.k === 'add' ? cur.rhs.terms : [cur.rhs]).map(key));
      const twin = L.find(x => has(x, v) && R.has(key(x)));
      if (twin && L.length > 1 && push(moveAcross(cur, twin.id))) continue;
    }
    // √(1 − x²)·√(1 − 4x²): the roots multiplied are one root, which can then stand alone
    const merged = mergeRoots(cur, v);
    if (merged && push({ eq: merged, label: '√A·√B = √(AB)', hints: newHints(), factor: one, select: null })) continue;
    // one root left with the letter in it: get it alone on its side, so squaring removes it
    const roots: Node[] = [], barred: Node[] = [];
    walk(cur, n => { if (n.k === 'sqrt' && has(n, v)) roots.push(n); if (n.k === 'fn' && n.name === 'abs' && has(n, v)) barred.push(n); });
    // |x − 1| + |x − 2| = 3: one of them alone on its side, so it splits; the others wait their turn
    if (barred.length && !roots.length) roots.push(barred[0]);
    // √(x + 11) + 4√(x − √(x + 11)) = 8: the root with a root in it goes alone, so squaring opens it
    const outer = roots.filter(r => !roots.some(o => o !== r && findPath(o, r.id)));
    const deep = outer.filter(r => r.k === 'sqrt' && roots.some(o => o !== r && findPath(r, o.id)));
    if (deep.length === 1 && roots.length > 1) roots.splice(0, roots.length, deep[0]);
    if (roots.length === 1) {
      const rs = (['lhs', 'rhs'] as const).find(k => cur[k].k === 'add' && findPath(cur[k], roots[0].id));
      const terms = rs ? (cur[rs] as Extract<Node, { k: 'add' }>).terms : [];
      const other = terms.find(t => !findPath(t, roots[0].id));
      if (other && push(moveAcross(cur, other.id))) continue;
      // 2√(x + 2) = −2x − 4: the number in front goes, then the root stands alone
      const ms = (['lhs', 'rhs'] as const).find(k => cur[k].k === 'mul' && findPath(cur[k], roots[0].id));
      const c = ms ? (cur[ms] as Extract<Node, { k: 'mul' }>).factors.find(f => !has(f, v)) : null;
      if (c && push(divideBoth(cur, c.id))) continue;
      // −|2x + 1| = 3 − x: the sign first, for the same reason
      if ((['lhs', 'rhs'] as const).some(k => cur[k].k === 'neg' && findPath(cur[k], roots[0].id)) && push({ eq: eq(negAll(cur.lhs), negAll(cur.rhs)), label: '× −1 both sides', hints: newHints(), factor: () => -1, select: null })) continue;
    }
    // √(4x − 3) + √(2x − 1) = x + 1: both roots on one side and the rest on the other, then square
    if (roots.length === 2 && outer.length === 2 && !barred.length) {
      const apart = rootsApart(cur, v), before = cur;
      if (apart && (key(apart) === key(cur) || push({ eq: apart, label: 'the roots on one side', hints: newHints(), factor: env => (evaluate(apart.lhs, env) - evaluate(apart.rhs, env)) / (evaluate(before.lhs, env) - evaluate(before.rhs, env)) < 0 ? -1 : 1, select: null }))) {
        const h = newHints(), squared = (n: Node) => simplify(expandAll(simplify(pow(fresh(n), num(2)), h), h), h);
        const L = cur.lhs, R = cur.rhs;
        if (push({ eq: eq(squared(L), squared(R)), label: 'square both sides', hints: h, factor: env => evaluate(L, env) + evaluate(R, env), select: null, implies: true, conditions: ['squaring can add solutions: check the answers'] })) continue;
      }
    }
    const zeroed = add([cur.lhs, negate(fresh(cur.rhs))]);
    // ((8 − x)/4)² multiplies out once its bottom is its own square
    const poly = polyOf(expandAll(zeroed, newHints())) ?? polyOf(expandAll(simplify(zeroed, newHints()), newHints()));
    const lone = hl !== hr ? cur[hl ? 'lhs' : 'rhs'] : null;
    const peelable = !!lone && !!inverseOf(lone) && lone.k !== 'frac';
    // a x² + c = 0 with no x term and no nice roots (2x² = 1): isolate x² and take the root instead
    const k = poly && poly.c.length === 3 && poly.c[1].p === 0 ? -(poly.c[0].p / poly.c[0].q) / (poly.c[2].p / poly.c[2].q) : NaN;
    const rootOnly = k > 0 && !(Number.isInteger(Math.sqrt(k)) || Number.isInteger(Math.sqrt(1 / k)) || Number.isInteger(Math.sqrt(k * 4)) || Number.isInteger(Math.sqrt(k * 9)));
    if (poly && poly.v === v && poly.c.length === 3 && !peelable && !rootOnly) {
      const q = quadratic(cur, v);
      if (!q) return stuck(`This quadratic has no real solutions.`);
      q.forEach(take);
      continue;
    }
    if (!poly && !peelable) {
      const q = surdQuadratic(cur, v);
      if (q && 'none' in q) return stuck('This quadratic has no real solutions.');
      if (q && key(q.eq) !== key(cur)) { take(q); tidyUp(); continue; }
    }
    // two cube roots on a side: cubing keeps them, unless a + b is put back as the other side
    const cr = relOf(cur) === '=' ? cubeRoots(cur, v) : null;
    if (cr && push(cr)) continue;
    // √x ln x = ½x ln x: never ÷ by the ln x they share (it can be 0); everything on one side, factored
    const shared = !poly && hl && hr ? sharedFactor(cur, v) : null;
    if (shared) { shared.forEach(take); continue; }
    // xˡⁿˣ = e⁴: the letter below and above, so ln of both sides brings the power down
    const upDown = (n: Node) => n.k === 'pow' && has(n.base, v) && has(n.exp, v);
    const both = (['lhs', 'rhs'] as const).find(k => { const S = cur[k]; return upDown(S) || (S.k === 'mul' && S.factors.some(upDown)); });
    if (both && push(wrapBoth(cur, 'ln'))) {
      const lnOut = (n: Node) => { for (let j = 0; j < 4; j++) { const r = logRules(n); if (!r) break; n = simplify(r, newHints()); } return n; };
      push({ eq: eq(lnOut(cur.lhs), lnOut(cur.rhs)), label: 'ln of a power', hints: newHints(), factor: one, select: null });
      // ln(x)²/ln 5 + 1 = 2 ln x is an equation in ln x
      const on = bySeeing(cur, v, 1);
      if (on) return withStuck([...steps, ...on], on);
      continue;
    }
    // x³ = 4x: never take a cube root of one side; factor, and it splits into cases
    if (poly && poly.v === v && poly.c.length >= 4 && !peelable) {
      const f = relOf(cur) === '=' ? factorAll(cur, v) : null;
      if (f) { f.forEach(take); continue; }
      // no nice factor: a cubic still has its roots written out, by completing the cube
      const c = relOf(cur) === '=' ? cubicSteps(cur, v) : null;
      if (c) { c.forEach(take); continue; }
      // x³ = x + 1: a root of each side would only go round in circles, so say where it crosses
      if (hl && hr) return stuck(noNiceFactors(cur, v, poly.c));
    }
    // log₂ x + log₂(x + 2) = 3 is (ln x + ln(x + 2))/ln 2 term by term: × ln 2 first
    const sameDen = (n: Node) => n.k === 'add' && n.terms.every(t => t.k === 'frac' && !has(t.den, v) && key(t.den) === key((n.terms[0] as Extract<Node, { k: 'frac' }>).den));
    const sd = (['lhs', 'rhs'] as const).find(k => has(cur[k], v) && sameDen(cur[k]));
    const den = sd ? ((cur[sd] as Extract<Node, { k: 'add' }>).terms[0] as Extract<Node, { k: 'frac' }>).den : null;
    if (den && den.k !== 'num' && sd) {
      const tops = (cur[sd] as Extract<Node, { k: 'add' }>).terms.map(t => fresh((t as Extract<Node, { k: 'frac' }>).num));
      const other = sd === 'lhs' ? 'rhs' : 'lhs', times = simplify(mul([fresh(den), fresh(cur[other])]), newHints());
      const next = sd === 'lhs' ? eq(add(tops), times) : eq(times, add(tops));
      const d = den;
      if (push({ eq: next, label: `× ${toText(den)}`, hints: newHints(), factor: env => evaluate(d, env), select: null })) continue;
    }
    // log₉(3 − x) = log₉(4x − 8) is ln(3 − x)/ln 9 = ln(4x − 8)/ln 9: × ln 9 first, then e undoes ln
    if (hl && hr && cur.lhs.k === 'frac' && cur.rhs.k === 'frac' && key(cur.lhs.den) === key(cur.rhs.den) && !has(cur.lhs.den, v) && push(multiplyBoth(cur, cur.lhs.den.id))) continue;
    if (hl && hr) {
      // 2^x = 3^(x − 1): an exponential each side, so ln both sides brings both exponents down
      const expo = (n: Node) => n.k === 'pow' && !has(n.base, v) && has(n.exp, v) || (n.k === 'mul' && n.factors.some(f => f.k === 'pow' && !has(f.base, v) && has(f.exp, v)) && n.factors.every(f => f.k === 'pow' || !has(f, v)));
      if (expo(cur.lhs) && expo(cur.rhs) && !(cur.lhs.k === 'pow' && cur.rhs.k === 'pow' && key(cur.lhs.base) === key(cur.rhs.base))) {
        const lnd = wrapBoth(cur, 'ln');
        if (push(lnd)) {
          // ln(4·2^(x + 2)) is ln 4 + (x + 2) ln 2, so the letter comes down out of every log
          const logsOut = (n: Node) => { for (let i = 0; i < 4; i++) { const r = logRules(n); if (!r) break; n = simplify(r, newHints()); } return n; };
          const h = newHints(), tidyLn = (n: Node) => simplify(expandAll(logsOut(simplify(n, h)), h), h);
          push({ eq: eq(tidyLn(cur.lhs), tidyLn(cur.rhs)), label: 'expand', hints: h, factor: one, select: null });
          continue;
        }
      }
      // 3∛(5x³ − 5x) = 3x: the number in front goes first, so the root can be undone
      const led = (['lhs', 'rhs'] as const).map(k => { const S = cur[k]; if (S.k !== 'mul') return null; const c = S.factors.filter(f => !has(f, v)), r = S.factors.filter(f => has(f, v)); return c.length === 1 && r.length === 1 && inverseOf(r[0]) && r[0].k !== 'frac' && !(r[0].k === 'pow' && r[0].exp.k === 'num') ? c[0] : null; }).find(Boolean);
      if (led && push(divideBoth(cur, led.id))) continue;
      // undo an outer function first (√(x + 1) = x − 1 → square), else gather the v terms on the left
      const wrapped = (['lhs', 'rhs'] as const).find(k => inverseOf(cur[k]) && cur[k].k !== 'frac');
      if (wrapped && push(peel(cur, cur[wrapped].id))) {
        if (hasExpandable(cur)) push({ eq: eq(expandAll(cur.lhs, newHints()), expandAll(cur.rhs, newHints())), label: 'expand', hints: newHints(), factor: one, select: null });
        continue;
      }
      // x + 1 = 3(x − 1): multiply out a side where the letter sits in brackets, then gather
      const inBrackets = (['rhs', 'lhs'] as const).find(k => { const f = findExpandable(cur[k]); return !!f && has(f, v); });
      if (inBrackets) { const h = newHints(); if (push({ eq: replace(cur, cur[inBrackets].id, expandAll(cur[inBrackets], h)) as Eq, label: 'expand', hints: h, factor: one, select: null })) continue; }
      // gather on the side with more of v, as by hand: x + 1 = 3x takes x across, to 1 = 2x (not −2x = −1)
      const slope = (n: Node) => { const q = polyOf(expandAll(n, newHints())); return q && q.v === v && q.c.length === 2 ? q.c[1].p / q.c[1].q : NaN; };
      const from = slope(cur.lhs) < slope(cur.rhs) ? cur.lhs : cur.rhs;
      const rt = from.k === 'add' ? from.terms : [from];
      const term = rt.find(x => has(x, v))!;
      if (!push(moveAcross(cur, term.id))) return stuck(`Couldn't gather the ${v} terms.`);
      continue;
    }
    const s: 'lhs' | 'rhs' = hl ? 'lhs' : 'rhs';
    const side = cur[s];
    // ln x + ln(x − 2) = ln 3: two logs of the letter make one, ln(x(x − 2)), and then e undoes it
    const logs = combineLogs(side, v);
    if (logs && push({ eq: replace(cur, side.id, logs.n) as Eq, label: logs.label, hints: newHints(), factor: one, select: null, conditions: logs.conditions })) continue;
    // |x − 1| = 0 is one case, not two: only 0 has size 0
    const zero = cur[s === 'lhs' ? 'rhs' : 'lhs'];
    if (side.k === 'fn' && side.name === 'abs' && zero.k === 'num' && zero.v === 0) {
      const A = replace(cur, side.id, side.arg) as Eq, before = cur;
      if (push({ eq: A, label: `|${toText(side.arg)}| = 0 only when ${toText(side.arg)} = 0`, hints: newHints(), factor: one, select: null, check: env => [[evaluate(A, env) ** 2, evaluate(before, env) ** 2]] })) continue;
    }
    if (side.k === 'sym' && side.name === v) {
      if (s === 'rhs') push(swapSides(cur, null));
      // x = √2 + 1 reads 1 + √2: the whole number first, as the root is added to it
      const ans = cur.rhs;
      if (steps.length && ans.k === 'add' && !symbols(ans).length) {
        const i = ans.terms.findIndex(t => (t.k === 'num' || (t.k === 'frac' && t.num.k === 'num' && t.den.k === 'num')));
        if (i > 0) { cur = eq(cur.lhs, { ...ans, terms: [ans.terms[i], ...ans.terms.filter((_, j) => j !== i)] }); steps[steps.length - 1] = { ...steps[steps.length - 1], eq: cur }; }
      }
      return steps.length ? steps : { error: `Already solved for ${v}.` };
    }
    let ok = false;
    const rooted = (t: Node) => { let r = false; walk(t, m => { if (m.k === 'sqrt' && has(m, v)) r = true; }); return r; };
    if (side.k === 'add') {
      const rest = side.terms.filter(x => !has(x, v));
      if (rest.length) ok = push(moveAcross(cur, rest[0].id));
      // √(3x + 7) + √(x + 2) = 1: one root across, so each side can be squared in turn
      else if (side.terms.filter(rooted).length >= 2) ok = push(moveAcross(cur, side.terms.filter(rooted)[1].id));
      else if (hasExpandable(side)) { const h = newHints(); ok = push({ eq: replace(cur, side.id, expandAll(side, h)), label: 'expand', hints: h, factor: one, select: null }); }
      else {
        const h = newHints();
        const f = factorCommon(side, h);
        if (f && f.k === 'mul' && f.factors.filter(x => has(x, v)).length === 1 && key(f.factors.find(x => has(x, v))!) === v) {
          ok = push({ eq: replace(cur, side.id, f), label: `factor out ${v}`, hints: h, factor: one, select: null });
        }
      }
    } else if (side.k === 'mul') {
      const withV = side.factors.filter(x => has(x, v));
      const other = side.factors.find(x => !has(x, v) && !(x.k === 'num' && x.v === 1));
      const c = coefOf(side);
      // −x = 7 flips the signs (so does −3x = 7y − 20, keeping the sum tidy);
      // −2x = −4 divides by −2 in one go, as you would by hand
      if (c && c.v < 0 && (c.v === -1 || cur[s === 'lhs' ? 'rhs' : 'lhs'].k === 'add')) ok = push({ eq: eq(negAll(cur.lhs), negAll(cur.rhs)), label: '× −1 both sides', hints: newHints(), factor: () => -1, select: null });
      else if (other) ok = push(divideBoth(cur, other.id));
      else if (withV.length > 1 && hasExpandable(side)) { const h = newHints(); ok = push({ eq: replace(cur, side.id, expandAll(side, h)), label: 'expand', hints: h, factor: one, select: null }); }
    } else if (side.k === 'neg') {
      const L = negAll(cur.lhs), R = negAll(cur.rhs);
      ok = push({ eq: eq(L, R), label: '× −1 both sides', hints: newHints(), factor: () => -1, select: null });
    } else if (side.k === 'frac') {
      ok = push(multiplyBoth(cur, side.den.id));
      if (!ok && !has(side.den, v) && side.num.k !== 'num') ok = push(multiplyBoth(cur, side.id));
    } else if (inverseOf(side) || (side.k === 'fn' && side.name !== 'abs')) {
      ok = push(peel(cur, side.id));
    }
    if (!ok) { const q = powerQuadratic(cur, v); if (q && push(q)) continue; }
    // x/ln 2 + (x + 1)/ln 3 = 1: the letter once, times whatever is in front of it
    const L = ok ? null : coeffsIn(add([fresh(cur.lhs), negate(fresh(cur.rhs))]), v);
    if (L?.length === 2 && push({ eq: eq(simplify(mul([L[1], sym(v)]), newHints()), simplify(negate(L[0]), newHints())), label: `collect ${v}`, hints: newHints(), factor: one, select: null })) continue;
    // x − 1/x = 1, once a root around it is gone
    const flat = ok ? null : clearLetterFractions(cur, v);
    if (flat) { take(flat); tidyUp(); continue; }
    if (!ok) return stuck(`I can't isolate ${v} here yet. Try factoring or another form.`);
  }
  return stuck(`Gave up isolating ${v}.`);
}

/** A·F = B·F as F(A − B) = 0, when both sides have a factor F with the letter in it */
function sharedFactor(e: Eq, v: string): Checked[] | null {
  if (relOf(e) !== '=') return null;
  const zero = checked(e, { eq: eq(simplify(add([fresh(e.lhs), negate(fresh(e.rhs))]), newHints()), num(0)), label: 'everything on one side', hints: newHints(), factor: one, select: null });
  if (isErr(zero)) return null;
  const h = newHints(), f = zero.eq.lhs.k === 'add' ? factorCommon(zero.eq.lhs, h) : null;
  if (!f || f.k !== 'mul' || f.factors.filter(x => has(x, v)).length < 2) return null;
  const out = checked(zero.eq, { eq: eq(f, num(0)), label: 'factor', hints: h, factor: one, select: null });
  return isErr(out) ? null : [zero, out];
}

/** the terms that are roots on the left and everything else on the right, when both kinds have the
 *  letter in them (with nothing but numbers beside the roots, one root across is less work) */
function rootsApart(e: Eq, v: string): Eq | null {
  const terms = (n: Node) => (n.k === 'add' ? n.terms : n.k === 'num' && n.v === 0 ? [] : [n]);
  const all = [...terms(e.lhs).map(fresh), ...terms(e.rhs).map(n => negate(fresh(n)))];
  const isRoot = (n: Node): boolean => (n.k === 'neg' ? isRoot(n.arg) : n.k === 'sqrt' ? has(n, v) : n.k === 'mul' && n.factors.some(f => f.k === 'sqrt' && has(f, v)) && n.factors.every(f => f.k === 'sqrt' || !has(f, v)));
  const L = all.filter(isRoot), R = all.filter(n => !isRoot(n));
  if (L.length !== 2 || !R.some(n => has(n, v))) return null;
  const out = eq(add(L), simplify(R.length > 1 ? add(R.map(negate)) : negate(R[0]), newHints()));
  return isNeg(L[0]) && isNeg(L[1]) ? eq(add(L.map(negate)), simplify(negate(out.rhs), newHints())) : out;
}

/** every product of roots with the letter in them as one root, or null when there is none */
function mergeRoots(e: Eq, v: string): Eq | null {
  let hit = false;
  const go = (n: Node): Node => {
    const r = n.k === 'mul' && n.factors.filter(f => f.k === 'sqrt' && has(f, v)).length > 1 ? oneRoot(n, newHints()) : null;
    if (r) { hit = true; return r; }
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(go)) : n;
  };
  const out = go(e) as Eq;
  return hit ? out : null;
}

/** e²ˣ − eˣ − 6 = 0 is u² − u − 6 with u = eˣ, and x^(2/3) − 5x^(1/3) + 6 with u = x^(1/3):
 *  factor it as that quadratic (or cubic), keeping the power, so it splits into cases */
export function powerQuadratic(e: Eq, v: string): Checked | null {
  if (relOf(e) !== '=') return null;
  const h = newHints();
  const zero = simplify(expandAll(add([fresh(e.lhs), negate(fresh(e.rhs))]), h), h);
  const terms = zero.k === 'add' ? zero.terms : [zero];
  const cands: Node[] = [];
  walk(zero, n => { if ((n.k === 'pow' || n.k === 'sqrt') && has(n, v) && !cands.some(c => key(c) === key(n))) cands.push(n); });
  const xs = [0.37, 0.71, 1.13];
  const ratOf = (x: number) => { for (const d of [1, 2, 3, 4, 6, 8, 12]) if (Math.abs(x * d - Math.round(x * d)) < 1e-9) return { p: Math.round(x * d), q: d }; return null; };
  for (const g of cands) {
    // x² is a plain polynomial's business (factoring does it), not a substitution
    if (g.k === 'pow' && g.base.k === 'sym' && g.exp.k === 'num' && Number.isInteger(g.exp.v)) continue;
    const gv = xs.map(x => evaluate(g, { [v]: x }));
    if (!gv.every(y => Number.isFinite(y) && Math.abs(y - 1) > 1e-6)) continue;
    const c: number[] = [];
    let ok = true;
    for (const t of terms) {
      const tv = xs.map(x => evaluate(t, { [v]: x }));
      const n = [0, 1, 2, 3, 4].find(n => { const r = tv.map((y, i) => y / gv[i] ** n); return r.every(y => Number.isFinite(y) && Math.abs(y - r[0]) < 1e-9 * (1 + Math.abs(r[0]))); });
      if (n === undefined) { ok = false; break; }
      c[n] = (c[n] ?? 0) + tv[0] / gv[0] ** n;
    }
    if (!ok || c.length < 3) continue;
    const coeffs = [...c].map(x => ratOf(x ?? 0));
    if (coeffs.some(r => !r)) continue;
    const P = add(coeffs.map((r, n) => { const k = r!.q === 1 ? num(r!.p) : frac(num(r!.p), num(r!.q)); return n === 0 ? k : mul([k, n === 1 ? sym('u') : pow(sym('u'), num(n))]); }).filter((_, n) => coeffs[n]!.p !== 0));
    const f = factorFully(simplify(P, newHints()), newHints());
    if (!f || f.k !== 'mul') continue;
    const back = (n: Node): Node => (n.k === 'sym' && n.name === 'u' ? fresh(g) : (children(n).length ? withChildren(n, children(n).map(back)) : n));
    const out = eq(back(f), num(0));
    const r = checked(e, { eq: tidy(out)?.eq ?? out, label: `factor as a quadratic in ${toText(g)}`, hints: newHints(), factor: one, select: null });
    if (!isErr(r)) return r;
  }
  return null;
}

/** −S with the sign pushed into each term, keeping a positive term first: −(7y − 20) → 20 − 7y */
function negAll(n: Node): Node {
  if (n.k !== 'add') return negate(n);
  const ts = n.terms.map(negate);
  const i = ts.findIndex(x => !isNeg(x));
  return i > 0 ? { ...n, terms: [ts[i], ...ts.filter((_, j) => j !== i)] } : { ...n, terms: ts };
}

/* ---------- cases: |X| = B and A·B = 0 ---------- */

export interface Cases { first: Checked; rest: Eq[]; why: string }

/** Split an equation into several simpler ones, if it has that shape. */
export function splitCases(e: Eq, v?: string): Cases | null {
  if (e.rel && e.rel !== '=') return null; // |x| < 3 is an "and", not two cases: use the sign chart
  const sides = [['lhs', e.lhs, e.rhs], ['rhs', e.rhs, e.lhs]] as const;
  // |A| = |B|: A = B, or A = −B
  if (e.lhs.k === 'fn' && e.lhs.name === 'abs' && e.rhs.k === 'fn' && e.rhs.name === 'abs') {
    const X = e.lhs.arg, Y = e.rhs.arg;
    const A = eq(X, Y), other = eq(fresh(X), negate(fresh(Y)));
    const c = checked(e, {
      eq: A, label: `|${t(X)}| = |${t(Y)}|: the insides are equal or opposite`, hints: newHints(), factor: one, select: null,
      check: env => [[evaluate(A, env) * evaluate(other, env), evaluate(e.lhs, env) ** 2 - evaluate(e.rhs, env) ** 2]],
    });
    return isErr(c) ? null : { first: c, rest: [other], why: 'two cases' };
  }
  const power = powerIsOne(e, v);
  if (power) return power;
  const angles = angleCases(e);
  if (angles) {
    const c = checked(e, { eq: angles.eqs[0], label: `cos⁻¹ both sides: ${angles.eqs.length} angles fit`, hints: newHints(), factor: one, select: null, check: angles.check });
    return isErr(c) ? null : { first: c, rest: angles.eqs.slice(1), why: `${angles.eqs.length} cases` };
  }
  for (const [, S, B] of sides) {
    if (S.k === 'fn' && S.name === 'abs' && (!v || has(S, v))) {
      if (B.k === 'num' && B.v <= 0) return null;
      const X = S.arg;
      const A = eq(X, B);
      const other = eq(fresh(X), negate(fresh(B)));
      const first: MoveOk = {
        eq: A, label: `split |${t(X)}| into two cases`, hints: newHints(), factor: one, select: null,
        conditions: hasSymbols(B) && !isNonneg(B) ? [`${t(B)} ≥ 0`] : [],
        check: env => [[evaluate(A, env) * evaluate(other, env), evaluate(S, env) ** 2 - evaluate(B, env) ** 2]],
      };
      const c = checked(e, first);
      return isErr(c) ? null : { first: c, rest: [other], why: 'two cases' };
    }
    if (S.k === 'mul' && B.k === 'num' && B.v === 0) {
      const parts = S.factors.filter(f => hasSymbols(f) && (!v || has(f, v)));
      if (parts.length < 2) continue;
      const eqs = parts.map((p, i) => eq(i === 0 ? p : fresh(p), num(0)));
      const others = S.factors.filter(f => !parts.includes(f));
      const first: MoveOk = {
        eq: eqs[0], label: 'zero product: one factor is 0', hints: newHints(), factor: one, select: null,
        conditions: others.filter(hasSymbols).map(o => `${t(o)} ≠ 0`),
        check: env => [[eqs.reduce((p, q) => p * evaluate(q, env), 1) * others.reduce((p, o) => p * evaluate(o, env), 1), evaluate(S, env)]],
      };
      const c = checked(e, first);
      return isErr(c) ? null : { first: c, rest: eqs.slice(1), why: `${parts.length} cases` };
    }
  }
  return null;
}

/** A^B = 1 with the letter above and below: B = 0, or A = 1, or A = −1 with B even. The last one is
 *  left to the check of each answer, since only some of its roots give an even B. */
function powerIsOne(e: Eq, v?: string): Cases | null {
  const S = e.lhs;
  if (!v || S.k !== 'pow' || !has(S.base, v) || !has(S.exp, v) || !(e.rhs.k === 'num' && e.rhs.v === 1)) return null;
  const eqs = [eq(S.exp, num(0)), eq(S.base, num(1)), eq(fresh(S.base), num(-1))];
  const c = checked(e, {
    eq: eqs[0], label: 'a power is 1 when it is A⁰, 1ⁿ, or (−1) to an even power', hints: newHints(), factor: one, select: null, conditions: [`${t(S.base)} ≠ 0`],
    // where the exponent is made 0, or the base 1, the power is 1
    check: env => { const A = evaluate(S.base, env), B = evaluate(S.exp, env); return [[A ** (B - B), 1], [(A / A) ** B, 1]]; },
  });
  return isErr(c) ? null : { first: c, rest: eqs.slice(1), why: 'three cases' };
}

/* ---------- the quadratic formula ---------- */

/** a v² + b v + c = 0  →  v = (−b ± √(b² − 4ac)) / 2a, as two cases with a, b, c plugged in. */
export function quadraticFormula(e: Eq, v: string): Cases | { error: string } {
  if (relOf(e) !== '=') return { error: 'The quadratic formula needs an equation.' };
  // v inside a function, an exponent, a root or under a bar can't be a quadratic in v: say so before
  // expanding (on a long equation that expansion is seconds of work for nothing)
  if (!polyShaped(e.lhs, v) || !polyShaped(e.rhs, v)) return { error: `This is not a quadratic in ${v}: ${v} sits inside a function, a power or a fraction's bottom.` };
  if (Math.max(degreeAtMost(e.lhs, v), degreeAtMost(e.rhs, v)) < 2) return { error: `There is no ${v}² here, so this is not a quadratic in ${v}.` };
  const P = polyOf(expandAll(add([fresh(e.lhs), negate(fresh(e.rhs))]), newHints()));
  if (!P || P.v !== v || P.c.length !== 3) return quadraticLetters(e, v);
  const [c, b, a] = P.c;
  const D = radd(rmul(b, b), rmul(rat(-4), rmul(a, c)));
  if (D.p < 0) return { error: `b² − 4ac = ${D.q === 1 ? D.p : `${D.p}/${D.q}`} is negative, so there are no real solutions.` };
  const r = (x: { p: number; q: number }) => { const s = x.q === 1 ? String(x.p) : `${x.p}/${x.q}`; return x.p < 0 || x.q !== 1 ? `(${s})` : s; };
  const root = (sign: '+' | '-') => eq(sym(v), parseExpr(`(-${r(b)} ${sign} sqrt(${r(b)}^2 - 4*${r(a)}*${r(c)}))/(2*${r(a)})`));
  const E1 = root('+'), E2 = root('-');
  const A = a.p / a.q;
  const ev = (q: Eq, env: Env) => evaluate(q.lhs, env) - evaluate(q.rhs, env);
  const one_ = D.p === 0;
  const first: MoveOk = {
    eq: E1, label: one_ ? 'quadratic formula (one repeated root)' : 'quadratic formula: + and − cases', hints: newHints(), factor: one, select: null,
    check: env => [[A * ev(E1, env) * ev(one_ ? E1 : E2, env), ev(e, env)]],
  };
  const ok = checked(e, first);
  if (isErr(ok)) return ok;
  return { first: ok, rest: one_ ? [] : [E2], why: 'two cases' };
}

/** a polynomial in v of degree up to 2, its coefficients whatever the rest is: x² + xy − 2y² has −2y², y and
 *  1, and (x + 1)/ln 2 has 1/ln 2 twice. Null when v sits anywhere else */
function coeffsIn(n: Node, v: string): Node[] | null {
  const at = (cs: Node[][], k: number) => cs[k] ?? [], size = (...ps: Node[][][]) => Array.from({ length: Math.max(...ps.map(p => p.length)) });
  const times = (a: Node[][], b: Node[][]) => { const out: Node[][] = Array.from({ length: a.length + b.length - 1 }, () => []); a.forEach((p, i) => b.forEach((q, j) => p.forEach(x => q.forEach(y => out[i + j].push(mul([fresh(x), fresh(y)])))))); return out; };
  const read = (m: Node): Node[][] | null => {
    if (!has(m, v)) return [[m]];
    if (m.k === 'sym') return [[], [num(1)]];
    if (m.k === 'neg') return read(m.arg)?.map(c => c.map(x => negate(fresh(x)))) ?? null;
    if (m.k === 'frac') return has(m.den, v) ? null : read(m.num)?.map(c => c.map(x => frac(fresh(x), fresh(m.den)))) ?? null;
    if (m.k === 'pow' && m.exp.k === 'num' && Number.isInteger(m.exp.v) && m.exp.v > 0 && m.exp.v < 4) { const b = read(m.base); return b && Array.from({ length: m.exp.v - 1 }).reduce<Node[][]>(p => times(p, b), b); }
    if (m.k !== 'add' && m.k !== 'mul') return null;
    const parts = (m.k === 'add' ? m.terms : m.factors).map(read);
    if (parts.some(p => !p)) return null;
    return (parts as Node[][][]).reduce(m.k === 'mul' ? times : (a, b) => size(a, b).map((_, k) => [...at(a, k), ...at(b, k)]));
  };
  const h = newHints(), C = read(n)?.map(ts => (ts.length ? simplify(expandAll(simplify(ts.length === 1 ? ts[0] : add(ts), h), h), h) : num(0)));
  while (C && C.length > 1 && C[C.length - 1].k === 'num' && (C[C.length - 1] as { v: number }).v === 0) C.pop();
  return C && C.length <= 3 ? C : null;
}

/** The formula with letters in a, b, c: the same two cases, each checked like any move. */
function quadraticLetters(e: Eq, v: string): Cases | { error: string } {
  const need = { error: `The quadratic formula needs a${v}² + b${v} + c = 0.` };
  const C = coeffsIn(add([fresh(e.lhs), negate(fresh(e.rhs))]), v);
  if (C?.length !== 3) return need;
  const [c, b, a] = C.map(n => `(${toText(n)})`);
  const D = simplify(parseExpr(`${b}^2 - 4*${a}*${c}`), newHints());
  const others = symbols(D);
  if (others.length) {
    const vals = Array.from({ length: 40 }, (_, i) => evaluate(D, Object.fromEntries(others.map((o, j) => [o, Math.sin(i * 7.3 + j * 1.9) * 5 + 0.37]))));
    if (vals.every(x => Number.isFinite(x) && x < 0)) return { error: `b² − 4ac = ${toText(D)} is never above 0, so a real ${v} needs it to be 0.` };
  }
  const root = (sign: '+' | '-') => eq(sym(v), parseExpr(`(-${b} ${sign} sqrt(${b}^2 - 4*${a}*${c}))/(2*${a})`));
  const E1 = root('+'), E2 = root('-');
  const ev = (q: Eq, env: Env) => evaluate(q.lhs, env) - evaluate(q.rhs, env);
  const first: MoveOk = {
    eq: E1, label: 'quadratic formula: + and − cases', hints: newHints(), factor: one, select: null,
    check: env => [[evaluate(C[2], env) * ev(E1, env) * ev(E2, env), ev(e, env)]],
  };
  const ok = checked(e, first);
  if (isErr(ok)) return ok;
  return { first: ok, rest: [E2], why: 'two cases' };
}


/* ---------- |X| = B → X = B or X = −B (kept for the tests) ---------- */
export function splitAbs(e: Eq): { a: MoveOk; b: Eq } | { error: string } {
  const c = splitCases(e);
  if (!c) return { error: 'Split needs |something| = b, or a product = 0.' };
  return { a: c.first, b: c.rest[0] };
}


/** could n be a polynomial in v as written: v only under +, ×, −, whole-number powers and number bottoms */
function polyShaped(n: Node, v: string): boolean {
  const has = (m: Node) => { let f = false; walk(m, k => { if (k.k === 'sym' && k.name === v) f = true; }); return f; };
  if (!has(n)) return true;
  switch (n.k) {
    case 'sym': return true;
    case 'add': return n.terms.every(t => polyShaped(t, v));
    case 'mul': return n.factors.every(t => polyShaped(t, v));
    case 'neg': return polyShaped(n.arg, v);
    case 'pow': return n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v >= 0 && polyShaped(n.base, v);
    case 'frac': return !has(n.den) && polyShaped(n.num, v);
    default: return false;
  }
}

/** the highest power of v as written (an upper bound: terms may still cancel); for polyShaped nodes */
function degreeAtMost(n: Node, v: string): number {
  switch (n.k) {
    case 'sym': return n.name === v ? 1 : 0;
    case 'add': return Math.max(0, ...n.terms.map(t => degreeAtMost(t, v)));
    case 'mul': return n.factors.reduce((d, t) => d + degreeAtMost(t, v), 0);
    case 'neg': return degreeAtMost(n.arg, v);
    case 'pow': return n.exp.k === 'num' ? n.exp.v * degreeAtMost(n.base, v) : 0;
    case 'frac': return degreeAtMost(n.num, v);
    default: return 0;
  }
}
