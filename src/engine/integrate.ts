// Calculus 2 steps: antiderivatives a rule at a time, u-substitution, integration by parts,
// the bounds of a definite integral, and series (geometric sums, Taylor polynomials, the ratio
// test). Checked like everything else: a definite integral by its value, an indefinite one by
// its slope (calculus.ts and verify in moves.ts).
import { Node, Eq, Int, At, num, sym, add, mul, neg, frac, pow, fn, call, int, at, lim, eq, findPath, replace, walk, cloneFresh, evaluate, symbols, key, Env, children, withChildren, sqrt as sqrtN, linkedTo, CONSTS, LETS, dOf, vec, isVector, asVectors, vectorValue } from './ast';
import { readOff, trade } from './under';
import { spread } from './trigint';
import { toText } from './print';
import { dependsOn, derivative, substitute } from './calculus';
import { checked, MoveOk, CheckedResult, isErr, indefiniteVars, sampleIn, domainOf, neverZero } from './moves';
import { newHints, nonneg, simplify } from './simplify';
import { knownNumber } from './limits';
import { times, plus, prettyDerivative } from './calcmoves';
import { negate } from './terms';
import { partialFractions, partialLetters, longDivide, oneInside, slopeSplit } from './polytools';
import { expandAll } from './rewrite';
import { isNum, isZero, newLetter, tidy } from './small';
import { reduced } from './multipoly';

export const one = () => 1;
/** a letter raised, for labels: eˣ, eʸ, eᵗ */
const SUP: Record<string, string> = { x: 'ˣ', y: 'ʸ', t: 'ᵗ', u: 'ᵘ', s: 'ˢ', w: 'ʷ', z: 'ᶻ' };
export const fresh = cloneFresh;

/** a number as an exact node when it is a simple fraction: 0.75 → 3/4 */
export function ratNode(x: number): Node | null {
  if (!Number.isFinite(x)) return null;
  if (Number.isInteger(x)) return num(x);
  for (let q = 2; q <= 5040; q++) {
    const p = Math.round(x * q);
    if (Math.abs(p / q - x) < 1e-11 * (1 + Math.abs(x))) return p < 0 ? neg(frac(num(-p), num(q))) : frac(num(p), num(q));
  }
  return null;
}

export const powOf = (b: Node, e: Node): Node => (isNum(e, 1) ? b : isNum(e, 0) ? num(1) : e.k === 'frac' && isNum(e.num, 1) && isNum(e.den, 2) ? sqrtN(b) : pow(b, e));

/** u = a·v + b with a a plain number: a, else null */
export function slope(u: Node, v: string): number | null {
  if (!dependsOn(u, v)) return null;
  const d = derivative(u, v);
  if (!d || dependsOn(d, v) || symbols(d).length) return null;
  const a = evaluate(d, {});
  return Number.isFinite(a) && a !== 0 ? a : null;
}
/** the same as it is written: a whole number or a fraction as a number, and π, √2 or a letter held still (the a of e^(ax))
 *  as itself, never its decimals */
export function rate(u: Node, v: string): number | Node | null {
  const a = slope(u, v);
  if ((a !== null && ratNode(a)) || !dependsOn(u, v)) return a;
  const d = derivative(u, v), c = d && tidy(d);
  return c && !dependsOn(c, v) && !isNum(c, 0) ? c : null;
}

/** F/a for the reverse chain rule on a linear inside */
// F/a, written the way you would: −e^(−2x)/2, not e^(−2x)/(−2); 3^(2x)/(2 ln 3), not a fraction over 2
const over = (F: Node, a: number | Node): Node => (typeof a !== 'number' ? overLetters(F, a) : a === 1 ? F : a < 0 ? times(num(-1), over(F, -a)) : Number.isInteger(1 / a) ? times(num(1 / a), F)
  : F.k === 'frac' && Number.isInteger(a) ? frac(F.num, times(num(a), F.den)) : frac(F, ratNode(a) ?? num(a)));

// the a is a letter: e^(ax)/a, −cos(ax)/a, and one fraction when F is one already
function overLetters(F: Node, a: Node): Node {
  if (a.k === 'neg') return times(num(-1), overLetters(F, a.arg));
  if (F.k === 'neg') return times(num(-1), overLetters(F.arg, a));
  if (a.k === 'frac') return overLetters(times(fresh(a.den), F), a.num);
  return F.k === 'frac' ? frac(F.num, tidy(times(fresh(a), F.den))) : frac(F, fresh(a));
}
/** c·F for constants c, the way you would write it: 2x³/3 + 2x, not 2(x³/3 + x), and b(ln|u|/b) is ln|u| */
function scaled(cs: Node[], F: Node, v: string): Node {
  if (!cs.length) return F;
  if (cs.length === 1 && F.k === 'add') return plus(...F.terms.map(t => scaled([fresh(cs[0])], t, v)));
  if (F.k === 'neg') return times(num(-1), scaled(cs, F.arg, v));
  if (F.k !== 'frac' || F.den.k === 'num' || dependsOn(F.den, v)) return times(...cs, F);
  const c = tidy(frac(times(...cs), F.den));
  return c.k === 'frac' ? frac(times(c.num, F.num), c.den) : c.k === 'neg' && c.arg.k === 'frac' ? times(num(-1), frac(times(c.arg.num, F.num), c.arg.den)) : times(c, F.num);
}

const exponent = (n: Node): number | null => {
  const x = n.k === 'num' ? n.v : n.k === 'frac' && n.num.k === 'num' && n.den.k === 'num' ? n.num.v / n.den.v : n.k === 'neg' && n.arg.k === 'num' ? -n.arg.v : null;
  return x;
};

/** k ± m x² (s = +1 or −1 for the sign of x²), in any order: k and m when it is and both are fractions, else null
 *  (π and √2 are `quadLetters`' business, which keeps them as written) */
export function quadK(n: Node, v: string, s: 1 | -1): { k: number; m: number } | null {
  const at = (x: number) => evaluate(n, { [v]: x });
  const k = at(0), m = s * (at(1) - k);
  if (!(k > 0) || !(m > 0) || !ratNode(k) || !ratNode(m)) return null;
  for (const x of [0.5, 1.3, -2.1]) if (Math.abs(at(x) - (k + s * m * x * x)) > 1e-9 * (1 + Math.abs(k))) return null;
  return { k, m };
}
/** a x² + b x + c with a square to complete: k ± m (x + h)², the sign of x² being s */
function quadShift(n: Node, v: string, s: 1 | -1): { k: number; m: number; h: Node } | null {
  const at = (x: number) => evaluate(n, { [v]: x });
  const C = at(0), A = (at(1) + at(-1)) / 2 - C, B = (at(1) - at(-1)) / 2;
  if (!Number.isFinite(A + B + C) || Math.abs(B) < 1e-12 || Math.sign(A) !== s) return null;
  for (const x of [0.5, 1.3, -2.1, 3.7]) if (Math.abs(at(x) - (A * x * x + B * x + C)) > 1e-9 * (1 + Math.abs(C))) return null;
  const k = C - (B * B) / (4 * A), hv = B / (2 * A), h = ratNode(hv);
  if (!(k > 0) || !h || !ratNode(k) || !ratNode(A)) return null;
  return { k, m: Math.abs(A), h };
}
/** √q as an exact node: 2, 1/2, √3, √2/2 */
export const rootOf = (q: number): Node => tidy(sqrtN(ratNode(q) ?? num(q)));
/** ∫ 1/(k − m x²), or 1/(m x² − k), where the roots are real but maybe not whole: the two halves of
 *  its partial fractions, as one log */
function halvesOf(d: Node, v: string): { F: Node; label: string } | null {
  for (const s of [1, -1]) {
    const D = s < 0 ? tidy(neg(fresh(d))) : d, plain = quadK(D, v, -1), moved = plain ? null : quadShift(D, v, -1), at = plain ?? moved;
    // with roots that are fractions, partial fractions read better: 1/(x² − 1), 1/(x² + 3x + 2)
    if (!at || (s < 0 && ratNode(Math.sqrt(at.k / at.m)))) continue;
    const X = moved ? tidy(add([sym(v), moved.h])) : sym(v), log = lnRule(at.k, at.m, X), F = s < 0 ? neg(log) : log;
    return { F, label: `∫ 1/(${toText(d)}) = ${toText(F)}${moved ? ', the square completed' : ''}` };
  }
  return null;
}
/** ∫ 1/(k + m x²) = tan⁻¹(x√(m/k))/√(km), ∫ 1/√(k − m x²) = sin⁻¹(x√(m/k))/√m */
function arcRule(kind: 'atan' | 'asin', k: number, m: number, V: () => Node, v: string): { F: Node; label: string } {
  const inner = m === k ? V() : times(rootOf(m / k), V());
  const outer = kind === 'atan' ? k * m : m;
  const F = outer === 1 ? fn(kind, inner) : frac(fn(kind, inner), rootOf(outer));
  const shown = (c: number) => (Number.isInteger(c) ? String(c) : toText(ratNode(c) ?? num(c)));
  const under = `${shown(k)} ${kind === 'atan' ? '+' : '−'} ${m === 1 ? '' : shown(m)}${v}²`, out = tidy(F);
  return { F: out, label: `∫ 1/${kind === 'atan' ? '' : '√'}(${under}) = ${toText(out)}` };
}

/** ∫ 1/(k − m X²) = ln|(√k + √m X)/(√k − √m X)|/(2√(km)): 1/(k − mX²) split into 1/(√k − √m X) and
 *  1/(√k + √m X), each a log */
function lnRule(k: number, m: number, X: Node): Node {
  // 2 − 2x² is 2(1 − x²): nothing under a root that needn't be
  const whole = ratNode(Math.sqrt(k / m));
  if (whole && m !== 1 && !Number.isInteger(Math.sqrt(k))) return tidy(times(ratNode(1 / m) ?? num(1 / m), lnRule(k / m, 1, X)));
  // (1/2 + x)/(1/2 − x) reads better as (1 + 2x)/(1 − 2x); with a sum for X its number joins the root:
  // 1/2 − (y − 1/2) is 1 − y
  const r = ratNode(Math.sqrt(k)), q = X.k === 'sym' && r?.k === 'frac' && r.den.k === 'num' ? r.den.v : 1;
  const rk = () => rootOf(q * q * k), mX = () => (m * q === 1 ? cloneFresh(X) : times(rootOf(q * q * m), cloneFresh(X)));
  const side = (s: 1 | -1) => tidy(add([rk(), ...(X.k === 'add' && m === 1 ? X.terms : [mX()]).map(t => (s < 0 ? neg(cloneFresh(t)) : cloneFresh(t)))]));
  return tidy(frac(fn('ln', fn('abs', frac(side(1), side(-1)))), times(num(2), rootOf(k * m))));
}

/** K + M·x² with letters, π or a root in K or M (a² − x², 1 + π²x²): both constants as they are written, else null */
export function quadLetters(n: Node, v: string): { K: Node; M: Node } | null {
  const d = derivative(n, v), M = d && dependsOn(d, v) ? tidy(frac(d, times(num(2), sym(v)))) : null;
  if (!M || dependsOn(M, v)) return null;
  const K = tidy(substitute(fresh(n), v, num(0)));
  return [K, M].every(c => ratNode(evaluate(c, {}))) ? null : { K, M };
}
/** a piece without its minus sign, and whether it had one */
export function unsigned(c: Node): { minus: boolean; c: Node } {
  if (c.k === 'neg') return { minus: true, c: c.arg };
  if (c.k === 'num' && c.v < 0) return { minus: true, c: num(-c.v) };
  if (c.k === 'frac') { const t = unsigned(c.num); if (t.minus) return { minus: true, c: { ...c, num: t.c } }; }
  return { minus: false, c };
}
export const isMinus = (n: Node) => n.k === 'neg' || (n.k === 'num' && n.v < 0);
/** √n of a constant with letters: a for a² (|a| where its sign shows and isn't known), else √b, for b > 0 */
export function rootLetters(n: Node, signed: boolean): { r: Node; needs?: string } {
  if (n.k === 'num') return { r: rootOf(n.v) };
  if (n.k === 'pow' && isNum(n.exp, 2)) return { r: signed && !nonneg(n.base) ? fn('abs', fresh(n.base)) : fresh(n.base) };
  const r = tidy(sqrtN(fresh(n)));
  return r.k === 'sqrt' && !nonneg(r.arg) ? { r, needs: `${toText(r.arg)} > 0` } : { r };
}
/** 1/(a² + x²), 1/(a² − x²), 1/(x² − a²) and 1/√(a² − x²), their constants letters */
function letterRule(d: Node, v: string): Known | null {
  const under = d.k === 'sqrt', q = quadLetters(under ? d.arg : d, v);
  if (!q || (isMinus(q.K) && (under || isMinus(q.M))) || (under && !isMinus(q.M)) || isNum(q.K, 0)) return null;
  const k = rootLetters(isMinus(q.K) ? tidy(neg(q.K)) : q.K, under), m = rootLetters(isMinus(q.M) ? tidy(neg(q.M)) : q.M, under);
  const mx = () => times(fresh(m.r), sym(v)), kr = () => fresh(k.r), both = () => times(kr(), fresh(m.r));
  const conditions = [k, m].flatMap(c => c.needs ?? []);
  const F = under ? overLetters(fn('asin', frac(mx(), kr())), fresh(m.r))
    : !isMinus(q.K) && !isMinus(q.M) ? frac(fn('atan', frac(mx(), kr())), both())
    : frac(fn('ln', fn('abs', isMinus(q.K) ? frac(add([mx(), neg(kr())]), add([mx(), kr()])) : frac(add([kr(), mx()]), add([kr(), neg(mx())])))), times(num(2), both()));
  const out = tidy(F);
  return { F: out, label: `∫ 1/${under ? '' : '('}${toText(d)}${under ? '' : ')'} = ${toText(out)}`, conditions };
}

/** what a rule's name puts inside: the letter itself, or u for a line in it (∫ sin(u) = −cos(u) for sin(3x)) */
const inside = (arg: Node) => (arg.k === 'sym' ? arg.name : 'u');

/** sin θ/cos θ is tan θ, cos θ/sin θ is cot θ */
const overWave = (u: Node): ['tan' | 'cot' | '', Node?] => {
  if (u.k !== 'frac' || u.num.k !== 'fn' || u.den.k !== 'fn' || key(u.num.arg) !== key(u.den.arg)) return [''];
  return u.num.name === 'sin' && u.den.name === 'cos' ? ['tan', u.num.arg] : u.num.name === 'cos' && u.den.name === 'sin' ? ['cot', u.num.arg] : [''];
};

interface Known { F: Node; label: string; conditions?: string[] }

/** 1/d where v stands only in the square of one line in it, (ax)² or (x − a)²: the rule for that line as one letter */
function ofSquare(d: Node, v: string): Known | null {
  const lines: Node[] = [];
  const u = v === 'u' ? 'w' : 'u', put = (n: Node): Node => {
    if (n.k !== 'pow' || !isNum(n.exp, 2) || n.base.k === 'sym' || !dependsOn(n.base, v)) return withKids(n, put);
    lines.push(n.base);
    return pow(sym(u), num(2));
  };
  const D = put(d), [L] = lines;
  if (!L || dependsOn(D, v) || dependsOn(d, u) || lines.some(l => key(l) !== key(L))) return null;
  const a = rate(L, v), q = a === null ? null : rule(frac(num(1), D), u);
  return q && { ...q, F: tidy(over(substitute(q.F, u, L), a!)) };
}

/** the antiderivatives you'd just write down: xⁿ, 1/x, eˣ, sin, cos, sec², 1/(1+x²)…, with a
 *  linear inside (reverse chain), constant multiples and sums of them. A letter it had to divide by
 *  (the a of e^(ax)/a) must not be 0, and it says so */
export function quick(u: Node, v: string): Known | null {
  const q = rule(u, v);
  if (!q || symbols(q.F).every(w => w === v)) return q;
  const said = dividedBy(u, q.F, [v], q.conditions);
  return said.length ? { ...q, conditions: said } : q;
}
/** the constants a step divides by that it didn't before (the a of e^(ax)/a): each must not be 0 */
function dividedBy(was: Node, now: Node, vs: string[], said: string[] = []): string[] {
  const below = (n: Node) => {
    const ds: Node[] = [];
    walk(n, m => { if (m.k === 'frac') for (const f of m.den.k === 'mul' ? m.den.factors : [m.den]) { const b = f.k === 'pow' ? f.base : f; if (b.k !== 'fn' && b.k !== 'num' && !vs.some(v => dependsOn(b, v))) ds.push(b); } });
    return ds;
  };
  // b − a is a − b again, and a + b is b + a
  const seen = below(was), out = new Set(said), again = (d: Node) => seen.some(s => key(s) === key(d) || [neg(fresh(s)), fresh(s)].some(t => isNum(tidy(add([fresh(d), t])), 0)));
  for (const d of below(now)) if (!again(d) && seen.push(d) && !neverZero(d) && !(d.k === 'sqrt' && out.has(`${toText(d.arg)} > 0`))) out.add(`${toText(d)} ≠ 0`);
  return [...out];
}
function rule(u: Node, v: string): Known | null {
  const V = () => sym(v);
  // a vector written out is integrated entry by entry
  if (u.k === 'vec') { const qs = u.items.map(x => rule(x, v)); return qs.every(Boolean) ? { F: vec(qs.map(q => q!.F)), label: 'entry by entry', conditions: qs.flatMap(q => q!.conditions ?? []) } : null; }
  // what was differentiated comes back (the fundamental theorem): ∫ y′ dx = y, ∫ I′(t) dt = I(t), ∫ (uv)′ dx = uv
  if (u.k === 'sym' && /^[a-zA-Zα-ω]′$/.test(u.name) && u.name[0] !== v) return { F: sym(u.name.slice(0, -1)), label: 'fundamental theorem' };
  if (!dependsOn(u, v)) return { F: isNum(u, 1) ? V() : times(fresh(u), V()), label: 'constant rule' };
  if (u.k === 'sym' && u.name === v) return { F: frac(pow(V(), num(2)), num(2)), label: 'power rule' };
  if (u.k === 'call' && u.name.endsWith('′') && u.arg.k === 'sym' && u.arg.name === v) return { F: call(u.name.slice(0, -1), V()), label: 'fundamental theorem' };
  if (u.k === 'deriv' && u.v === v && !u.partial) return { F: fresh(u.arg), label: 'fundamental theorem' };
  if (u.k === 'neg') { const q = rule(u.arg, v); return q && { ...q, F: times(num(-1), q.F) }; }
  if (u.k === 'mul') {
    const consts = u.factors.filter(f => !dependsOn(f, v)), vars = u.factors.filter(f => dependsOn(f, v));
    if (vars.length !== 1) return null;
    const q = rule(vars[0], v);
    return q && { ...q, F: scaled(consts.map(fresh), q.F, v) };
  }
  if (u.k === 'add') {
    const qs = u.terms.map(t => rule(t, v));
    return qs.every(Boolean) ? { F: plus(...qs.map(q => q!.F)), label: 'sum rule', conditions: qs.flatMap(q => q!.conditions ?? []) } : null;
  }
  // powers of a linear inside: Lⁿ → Lⁿ⁺¹/((n+1)a), and 1/L → ln|L|/a
  const powerOf = (base: Node, n: number) => {
    const a = rate(base, v);
    if (a === null) return null;
    if (n === -1) { const u = base.k === 'sym' ? base.name : 'u'; return { F: over(fn('ln', fn('abs', fresh(base))), a), label: `∫ 1/${u} = ln|${u}|` }; }
    // a negative whole power comes out as a fraction, the way you'd write it: ∫ y^(−2) = −1/y
    if (Number.isInteger(n) && n < -1) { const m = -(n + 1); return { F: over(times(num(-1), frac(num(1), m === 1 ? fresh(base) : times(num(m), pow(fresh(base), num(m))))), a), label: 'power rule' }; }
    const k = ratNode(n + 1)!;
    return { F: over(times(ratNode(1 / (n + 1)) ?? frac(num(1), k), powOf(fresh(base), k)), a), label: 'power rule' };
  };
  // sin² and cos² by the half-angle identities: sin² L = (1 − cos 2L)/2
  if (u.k === 'pow' && isNum(u.exp, 2) && u.base.k === 'fn' && (u.base.name === 'sin' || u.base.name === 'cos')) {
    const L = u.base.arg, a = rate(L, v);
    if (a === null) return null;
    const line = over(frac(fresh(L), num(2)), a), half = typeof a === 'number' ? line : tidy(line);
    const wave = over(frac(fn('sin', times(num(2), fresh(L))), num(4)), a);
    return { F: u.base.name === 'sin' ? plus(half, times(num(-1), wave)) : plus(half, wave), label: `half-angle: ${u.base.name}² = (1 ${u.base.name === 'sin' ? '−' : '+'} cos 2θ)/2` };
  }
  if (u.k === 'pow' && !dependsOn(u.exp, v)) {
    const n = exponent(u.exp);
    if (n !== null) return powerOf(u.base, n);
    // a letter for the power: ∫ xᵗ dx = xᵗ⁺¹/(t + 1), for t ≠ −1
    const a = rate(u.base, v);
    if (a === null) return null;
    const k = tidy(add(isMinus(u.exp) ? [num(1), fresh(u.exp)] : [fresh(u.exp), num(1)]));
    return { F: over(frac(pow(fresh(u.base), k), fresh(k)), a), label: 'power rule', conditions: [`${toText(k)} ≠ 0`] };
  }
  if (u.k === 'sqrt') return powerOf(u.arg, 0.5);
  if (u.k === 'frac' && !dependsOn(u.num, v)) {
    // a constant below comes out first: 1/(2u) is ½ · 1/u, so ½ ln|u| and not ln|2u|/2
    if (u.den.k === 'mul') {
      const cs = u.den.factors.filter(f => !dependsOn(f, v)), vs = u.den.factors.filter(f => dependsOn(f, v));
      if (cs.length && vs.length) {
        const q = rule(frac(fresh(u.num), vs.length === 1 ? fresh(vs[0]) : mul(vs.map(fresh))), v);
        // a plain number below divides the way you'd write it: −ln|u|, not ln|u|/(−1)
        const c = cs.every(x => x.k === 'num') ? cs.reduce((p, x) => p * (x as Extract<Node, { k: 'num' }>).v, 1) : NaN;
        if (q && Number.isFinite(c) && c !== 0) return { ...q, F: over(q.F, c) };
        return q && { ...q, F: frac(q.F, cs.length === 1 ? fresh(cs[0]) : mul(cs.map(fresh))) };
      }
    }
    const c = isNum(u.num, 1) ? [] : [fresh(u.num)];
    const d = u.den;
    let q: Known | null = null;
    // ∫ sec = ln|sec + tan|, written (1 + sin)/cos; ∫ csc = ln|(1 − cos)/sin|
    if (d.k === 'fn' && (d.name === 'cos' || d.name === 'sin')) {
      const a = rate(d.arg, v), L = () => fresh(d.arg);
      if (a !== null) q = d.name === 'cos'
        ? { F: over(fn('ln', fn('abs', frac(add([num(1), fn('sin', L())]), fn('cos', L())))), a), label: `∫ 1/cos(${inside(d.arg)}) = ln|(1 + sin(${inside(d.arg)}))/cos(${inside(d.arg)})|` }
        : { F: over(fn('ln', fn('abs', frac(add([num(1), neg(fn('cos', L()))]), fn('sin', L())))), a), label: `∫ 1/sin(${inside(d.arg)}) = ln|(1 − cos(${inside(d.arg)}))/sin(${inside(d.arg)})|` };
    }
    else if (d.k === 'pow' && d.base.k === 'fn' && d.base.name === 'cos' && isNum(d.exp, 2)) { const a = rate(d.base.arg, v); if (a !== null) q = { F: over(fn('tan', fresh(d.base.arg)), a), label: `∫ 1/cos(${inside(d.base.arg)})² = tan(${inside(d.base.arg)})` }; }
    else if (d.k === 'pow' && d.base.k === 'fn' && d.base.name === 'sin' && isNum(d.exp, 2)) { const a = rate(d.base.arg, v); if (a !== null) q = { F: over(times(num(-1), frac(fn('cos', fresh(d.base.arg)), fn('sin', fresh(d.base.arg)))), a), label: `∫ 1/sin(${inside(d.base.arg)})² = −cos(${inside(d.base.arg)})/sin(${inside(d.base.arg)})` }; }
    else if (d.k === 'pow' && !dependsOn(d.exp, v)) { const n = exponent(d.exp); q = n !== null ? powerOf(d.base, -n) : rule(pow(fresh(d.base), tidy(neg(fresh(d.exp)))), v); }
    // 1/(1 + (ax)²), 1/√(4 − (3x + 1)²): the square as it is written is the u² of the rule
    else if ((q = ofSquare(d, v))) { /* read off in u, and put back */ }
    // k − x² under a root, k + x² below, in any order: sin⁻¹ and tan⁻¹ (scaled when k isn't 1)
    else if (d.k === 'sqrt' && quadK(d.arg, v, -1)) { const { k, m } = quadK(d.arg, v, -1)!; q = arcRule('asin', k, m, V, v); }
    // −x² + 10x is 25 − (x − 5)², x² + 2x + 10 is (x + 1)² + 9: the square completed, then the same rules
    else if (d.k === 'sqrt' && quadShift(d.arg, v, -1)) { const { k, m, h } = quadShift(d.arg, v, -1)!; q = arcRule('asin', k, m, () => tidy(add([V(), h])), `(${toText(tidy(add([V(), h])))})`); q.label += ', the square completed'; }
    else if (d.k === 'sqrt') q = letterRule(d, v) ?? powerOf(d.arg, -0.5);
    else if (quadK(d, v, 1)) { const { k, m } = quadK(d, v, 1)!; q = arcRule('atan', k, m, V, v); }
    else if (quadShift(d, v, 1)) { const { k, m, h } = quadShift(d, v, 1)!; q = arcRule('atan', k, m, () => tidy(add([V(), h])), `(${toText(tidy(add([V(), h])))})`); q.label += ', the square completed'; }
    else if (halvesOf(d, v)) q = halvesOf(d, v);
    else q = letterRule(d, v) ?? powerOf(d, -1);
    return q && { ...q, F: scaled(c, q.F, v) };
  }
  if (u.k === 'pow' && !dependsOn(u.base, v)) {
    const a = rate(u.exp, v);
    if (a === null) return null;
    const isE = u.base.k === 'sym' && u.base.name === 'e';
    return { F: over(isE ? fresh(u) : frac(fresh(u), fn('ln', fresh(u.base))), a), label: isE ? `∫ e${SUP[v] ?? '^' + v} = e${SUP[v] ?? '^' + v}` : `∫ a${SUP[v] ?? '^' + v} = a${SUP[v] ?? '^' + v}/ln a` };
  }
  if (u.k === 'fn' && (u.name === 'sin' || u.name === 'cos')) {
    const a = rate(u.arg, v);
    if (a === null) return null;
    return u.name === 'sin' ? { F: over(times(num(-1), fn('cos', fresh(u.arg))), a), label: `∫ sin(${inside(u.arg)}) = −cos(${inside(u.arg)})` } : { F: over(fn('sin', fresh(u.arg)), a), label: `∫ cos(${inside(u.arg)}) = sin(${inside(u.arg)})` };
  }
  // tan = sin/cos, and the top is minus the bottom's slope; cot = cos/sin
  const [tan, turn] = u.k === 'fn' && u.name === 'tan' ? ['tan', u.arg] : overWave(u);
  if (tan && turn) {
    const a = rate(turn, v), under = tan === 'tan' ? 'cos' : 'sin', F = fn('ln', fn('abs', fn(under, fresh(turn))));
    return a === null ? null : { F: over(tan === 'tan' ? times(num(-1), F) : F, a), label: tan === 'tan' ? `∫ tan(${inside(turn)}) = −ln|cos(${inside(turn)})|` : `∫ 1/tan(${inside(turn)}) = ln|sin(${inside(turn)})|` };
  }
  return null;
}

/* ---------- picking the integral to work on ---------- */

const CALC_KINDS = ['deriv', 'lim', 'int', 'at', 'sum'];
const holdsCalc = (n: Node) => { let f = false; walk(n, m => { if (m !== n && CALC_KINDS.includes(m.k)) f = true; }); return f; };

export function target<K extends 'int' | 'at' | 'sum'>(e: Eq, sel: string | null, k: K): Extract<Node, { k: K }> | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  let t = path ? [...path].reverse().find(n => n.k === k) : undefined;
  if (!t) walk(e, n => { if (!t && n.k === k && !holdsCalc(n)) t = n; });
  if (!t) walk(e, n => { if (!t && n.k === k) t = n; });
  return (t as Extract<Node, { k: K }>) ?? null;
}

/** a fraction with 1/v, 1/v² … inside its top or bottom: × vᵐ top and bottom, multiplied out */
function clearInner(u: Extract<Node, { k: 'frac' }>, v: string): { n: Node; by: Node } | null {
  const h0 = newHints();
  const N = tidy(expandAll(fresh(u.num), h0)), D = tidy(expandAll(fresh(u.den), h0));
  // the lowest power of v among the terms: c·vᵏ read off at two points
  let low = 0;
  for (const side of [N, D]) for (const t of side.k === 'add' ? side.terms : [side]) {
    if (!dependsOn(t, v)) continue;
    const a = evaluate(t, { [v]: 1.7 }), b = evaluate(t, { [v]: 3.4 });
    const k = Math.log2(b / a);
    if (!Number.isFinite(k) || Math.abs(k - Math.round(k)) > 1e-9) return null;
    low = Math.min(low, Math.round(k));
  }
  if (low === 0) return null;
  const by = low === -1 ? sym(v) : pow(sym(v), num(-low));
  const h = newHints();
  const n = frac(simplify(expandAll(mul([N, fresh(by)]), h), h), simplify(expandAll(mul([D, fresh(by)]), h), h));
  return partialFractions(n) || longDivide(n) ? { n, by } : null;
}

/** a fraction of polynomials made integrable: partial fractions, or long division first */
function rational(u: Node, v: string): { p: Node; label: string } | null {
  const pf = partialFractions(u) ?? partialLetters(u, v);
  if (pf && key(pf) !== key(u)) return { p: pf, label: 'partial fractions' };
  const ld = longDivide(u);
  return ld && key(ld) !== key(u) ? { p: ld, label: 'long division' } : null;
}

/** the well-known integrals with no elementary antiderivative, by name: eᵘ/u, sin u/u, e^(−u²),
 *  1/ln u, sin(u²), with u any linear a·v + b (and a constant base for the power) */
function noFormula(u: Node, v: string): string | null {
  const linear = (n: Node) => { const d = derivative(n, v); return !!d && dependsOn(n, v) && !dependsOn(d, v); };
  const expOf = (n: Node): Node | null => n.k === 'pow' && !dependsOn(n.base, v) ? n.exp : null;
  const square = (n: Node) => n.k === 'pow' && n.exp.k === 'num' && n.exp.v === 2 && linear(n.base);
  const lone = (n: Node) => (n.k === 'mul' ? n.factors.filter(f => dependsOn(f, v)) : [n]);
  if (u.k === 'frac' && linear(u.den)) {
    const top = lone(u.num);
    if (top.length === 1) {
      const t = top[0], x = expOf(t);
      if (x && linear(x)) return 'the exponential integral, Ei';
      if (t.k === 'fn' && (t.name === 'sin' || t.name === 'cos') && linear(t.arg)) return t.name === 'sin' ? 'the sine integral, Si' : 'the cosine integral, Ci';
    }
  }
  if (u.k === 'frac' && !dependsOn(u.num, v) && u.den.k === 'fn' && u.den.name === 'ln' && linear(u.den.arg)) return 'the logarithmic integral, li';
  const one = lone(u);
  if (one.length === 1) {
    const t = one[0], x = expOf(t);
    if (x && (square(x) || (x.k === 'neg' && square(x.arg)) || (x.k === 'mul' && lone(x).length === 1 && square(lone(x)[0])))) return 'the error function, erf';
    if (t.k === 'fn' && (t.name === 'sin' || t.name === 'cos') && square(t.arg)) return 'a Fresnel integral';
  }
  return null;
}

/** what is done to the inside before any rule: a vector's length as a root, then sin² + cos² as 1 */
export function beforeRules(inside: Node): { label: string; rule: string; of: Node; is: Node } | null {
  const long = lengthIn(inside), trig = long ? null : oneInside(inside);
  return long ? { label: 'the length, as a root', rule: 'length', of: long, is: long } : trig && { label: 'sin² + cos² = 1', rule: 'Pythagorean', of: inside, is: trig };
}
export function insideFirst(e: Eq, T: Extract<Node, { k: 'int' }>): CheckedResult | null {
  const b = beforeRules(T.arg), hints = newHints();
  return b && checked(e, { eq: replace(e, b.of.id, simplify(b.is, hints)), label: b.label, hints, factor: one, select: null, rule: b.rule });
}

/** C + i: one integration rule on one integral */
export function intStep(e: Eq, sel: string | null): CheckedResult {
  const T = target(e, sel, 'int');
  if (!T) return { error: 'No integral here.' };
  if (dOf(T)) return readOff(e, T) ?? { error: `What is beside d(${toText(dOf(T)!.arg)}) isn't one rule in it. x trades the two (by parts), Shift + ← brings it out of the d.` };
  const ftc = !T.lo && T.arg.k === 'deriv' && T.arg.v === T.v && !T.arg.partial;
  if (holdsCalc(T) && !ftc) {
    // aimed at all of ∫∫: the inside one is the one to do
    let inner: Node | null = null;
    walk(T.arg, n => { if (!inner && n.k === 'int' && !holdsCalc(n)) inner = n; });
    return inner ? intStep(e, (inner as Node).id) : { error: 'Work out what is inside the integral first.' };
  }
  if (!(T.lo && T.hi) && findPath(e, T.id)?.some(n => n !== T && n.k === 'int' && n.lo && n.hi)) return { error: 'The inside integral has no bounds, so its + C would end up inside the outer one. Give it bounds too.' };
  const v = T.v, def = !!(T.lo && T.hi);
  const tied = tiedIn(e, T);
  if (tied) return tied;
  const first = insideFirst(e, T);
  if (first) return first;
  const wrap = (F: Node): Node => (def ? at(v, F, fresh(T.lo!), fresh(T.hi!)) : F);
  const piece = (w: Node): Node => { const q = quick(w, v); return q ? wrap(q.F) : w.k === 'frac' && !dependsOn(w.den, v) ? over(piece(w.num), w.den) : int(v, fresh(w), T.lo && fresh(T.lo), T.hi && fresh(T.hi)); };
  const u = T.arg;
  let next: Node, label: string;
  // |g| between bounds: split where g changes sign, then on each piece |g| is g or −g
  const ab = def ? absPieces(T) : null;
  if (ab) return checked(e, { eq: replace(e, T.id, ab.next), label: ab.label, hints: newHints(), factor: one, select: null, rule: 'absolute value' });
  const q = quick(u, v);
  if (q) { next = wrap(q.F); label = q.label; if (q.conditions) return finish(e, T, next, label, { conditions: q.conditions }); }
  else if (u.k === 'add') { next = plus(...u.terms.map(piece)); label = 'sum rule'; }
  else if (u.k === 'vec') { next = vec(u.items.map((w, i) => { const p = piece(w); return def || p.k === 'int' ? p : plus(p, nthC(i)); })); label = 'entry by entry'; }
  else if (u.k === 'neg') { next = times(num(-1), piece(u.arg)); label = 'constant multiple'; }
  else if (u.k === 'frac' && u.num.k === 'neg') { next = times(num(-1), piece(frac(fresh(u.num.arg), fresh(u.den)))); label = 'constant multiple'; }
  else if (u.k === 'mul' && u.factors.some(f => !dependsOn(f, v))) {
    const consts = u.factors.filter(f => !dependsOn(f, v)), vars = u.factors.filter(f => dependsOn(f, v));
    next = times(...consts.map(fresh), piece(vars.length === 1 ? vars[0] : mul(vars)));
    label = 'constant multiple';
  } else if (u.k === 'frac' && !dependsOn(u.den, v)) { next = over(piece(u.num), u.den); label = 'constant multiple'; }
  // (x + 1)/(6(x² + 1)): the 6 comes out, so the next step doesn't have to carry it
  else if (u.k === 'frac' && u.den.k === 'mul' && u.den.factors.some(f => !dependsOn(f, v))) {
    const c = u.den.factors.filter(f => !dependsOn(f, v)), d = u.den.factors.filter(f => dependsOn(f, v)), all = (ns: Node[]) => (ns.length > 1 ? mul(ns.map(fresh)) : fresh(ns[0]));
    next = frac(piece(frac(fresh(u.num), all(d))), all(c)); label = 'constant multiple';
  }
  // π/(1 + sin x): a number with a letter in it (π) on top comes out like any constant
  else if (u.k === 'frac' && !dependsOn(u.num, v) && u.num.k !== 'num' && u.num.k !== 'neg') { next = times(fresh(u.num), piece(frac(num(1), fresh(u.den)))); label = 'constant multiple'; }
  else if (key(tidy(u)) !== key(u) && quick(tidy(u), v)) {
    // (1/cos x)²: tidied, it is a rule (1/cos² x)
    return checked(e, { eq: replace(e, T.arg.id, tidy(u)), label: 'simplify the inside', hints: newHints(), factor: one, select: null, rule: 'simplify' });
  }
  else if (u.k === 'frac' && rational(u, v)) {
    // a fraction of polynomials: divide out and split into simple fractions first, then each is a rule
    const { p, label } = rational(u, v)!;
    return checked(e, { eq: replace(e, T.id, int(v, p, T.lo && fresh(T.lo), T.hi && fresh(T.hi))), label, hints: newHints(), factor: one, select: null, rule: label, conditions: dividedBy(u, p, [v]) });
  }
  else if (u.k === 'frac' && slopeSplit(u)) {
    // (Bx + C)/(quadratic): a multiple of the bottom's slope over it (a log) plus a number over it (tan⁻¹)
    return checked(e, { eq: replace(e, T.arg.id, slopeSplit(u)!), label: 'top as the bottom’s slope plus a number', hints: newHints(), factor: one, select: null, rule: 'simplify' });
  }
  else if (u.k === 'frac' && u.den.k === 'pow' && !dependsOn(u.den.base, v) && dependsOn(u.den.exp, v)) {
    // 1/eˣ is e⁻ˣ, x/2ˣ is x·2⁻ˣ: up on top, it is a rule (or by parts)
    const up = pow(fresh(u.den.base), neg(fresh(u.den.exp)));
    const top = u.num.k === 'num' && u.num.v === 1 ? up : mul([fresh(u.num), up]);
    return checked(e, { eq: replace(e, T.arg.id, top), label: '1/aᵘ = a⁻ᵘ', hints: newHints(), factor: one, select: null, rule: 'simplify' });
  }
  else if (u.k === 'frac' && clearInner(u, v)) {
    // 1/((u − 1/u)² u): × u² top and bottom clears the little fractions, and it is a fraction of polynomials
    const c = clearInner(u, v)!;
    return checked(e, { eq: replace(e, T.arg.id, c.n), label: `× ${toText(c.by)} top and bottom`, hints: newHints(), factor: one, select: null, rule: 'simplify' });
  }
  else {
    const known = noFormula(u, v);
    if (known) return { error: `∫ ${toText(u)} d${v} has no formula in ordinary functions (it is ${known}), so no rule can finish it.${def ? '' : ' With bounds, it is still a number.'}` };
    return { error: 'No rule fits as it stands. Name a piece (b) and sub it in, try by parts (C + b), or rewrite the inside first (Tab: expand, partial fractions).' };
  }
  // a minus that comes out meets the one in front of the integral: −∫ −2x dx is 2 ∫ x dx
  const above = findPath(e, T.id)?.at(-2), minus = next.k === 'neg' || (next.k === 'mul' && next.factors[0].k === 'num' && next.factors[0].v < 0);
  if (label === 'constant multiple' && minus && above?.k === 'neg') return finish(e, { ...T, id: above.id }, negate(next), label);
  // and a number meets the one below: (∫ 2w² dw)/2 is ∫ w² dw
  if (label === 'constant multiple' && above?.k === 'frac' && above.num.id === T.id) return finish(e, { ...T, id: above.id }, tidy(frac(next, fresh(above.den))), label);
  return finish(e, T, next, label);
}

/** ∫ₐᵇ with |g| inside: the pieces between the places g is 0, or, with none inside, |g| as ±g */
function absPieces(T: Int): { next: Node; label: string } | null {
  const v = T.v, lo = evaluate(T.lo!, {}), hi = evaluate(T.hi!, {});
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo >= hi) return null;
  let A: Extract<Node, { k: 'fn' }> | null = null;
  walk(T.arg, n => { if (!A && n.k === 'fn' && n.name === 'abs' && dependsOn(n.arg, v) && symbols(n.arg).every(w => w === v)) A = n; });
  const g = A as Extract<Node, { k: 'fn' }> | null;
  if (!g) return null;
  const at = (x: number) => evaluate(g.arg, { [v]: x });
  // where g changes sign inside (lo, hi), found on a fine grid and narrowed down, then made exact
  const cuts: Node[] = [];
  const N = 400;
  for (let i = 0; i < N; i++) {
    let a = lo + ((hi - lo) * i) / N, b = lo + ((hi - lo) * (i + 1)) / N;
    if (!(at(a) * at(b) < 0) && !(at(b) === 0 && i < N - 1)) continue;
    if (at(b) === 0) { const c = ratNode(b); if (c) cuts.push(c); continue; }
    for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (at(a) * at(m) <= 0) b = m; else a = m; }
    const x = (a + b) / 2;
    // a turn at an end (√2 as the top bound) isn't inside
    if (Math.min(x - lo, hi - x) < 1e-9 * (1 + Math.abs(x))) continue;
    const c = knownNumber(x) ?? sqrtCut(x);
    if (!c) return null;
    cuts.push(c);
  }
  const name = `|${toText(g.arg)}|`;
  if (cuts.length) {
    const ends = [fresh(T.lo!), ...cuts, fresh(T.hi!)];
    const parts = ends.slice(1).map((b, i) => int(v, fresh(T.arg), i ? fresh(ends[i]) : ends[i], b));
    return { next: plus(...parts), label: `split where ${name} turns: ${cuts.map(c => `${v} = ${toText(c)}`).join(', ')}` };
  }
  // no turn inside: one sign all the way
  const sgn = Math.sign(at((lo + hi) / 2));
  if (!sgn) return null;
  const swap = (n: Node): Node => (n === g ? (sgn > 0 ? fresh(g.arg) : neg(fresh(g.arg))) : withKids(n, swap));
  return { next: int(v, swap(T.arg), fresh(T.lo!), fresh(T.hi!)), label: `${name} = ${toText(sgn > 0 ? g.arg : neg(g.arg))} from ${toText(T.lo!)} to ${toText(T.hi!)}` };
}
const sqrtCut = (x: number): Node | null => { const s = ratNode(Math.round(x * x * 1e9) / 1e9); return s && s.k === 'num' ? (x > 0 ? sqrtN(s) : neg(sqrtN(s))) : null; };

/** every move on an integral asks this first: a named letter tied to its letter (x inside ∫ … du with
 *  u = x² + 1) changes with it, so it is not a constant there; finish the substitution first. A letter
 *  that is an input outside (a in I′(a) = ∫ … du with u = ax) is a parameter: it stays put while u runs */
export function tiedIn(e: Eq, T: Int): { error: string } | null {
  const v = T.v;
  // a parameter is written outside as an input (a in I′(a)) or as a letter you said something about
  // (a > 0); a letter that is only outside because a step put it there (x in x⁴√u/4 − ∫ … du) still
  // changes with u
  const params = new Set<string>();
  const rest = replace(e, T.id, num(0)) as Eq;
  walk(rest, n => { if (n.k === 'call') symbols(n.arg).forEach(w => params.add(w)); });
  symbols(rest).forEach(w => { if (domainOf(w) !== 'real') params.add(w); });
  // tied through a chain of names too: s = 4w, w = 8√u, u = x² + 4 ties x to s
  const tiedTo = new Set<string>([v]);
  for (let grew = true; grew;) { grew = false; for (const w of [...tiedTo]) for (const z of linkedTo(w, true)) if (!tiedTo.has(z)) { tiedTo.add(z); grew = true; } }
  tiedTo.delete(v);
  const tied = [...tiedTo].filter(w => symbols(T.arg).includes(w) && !params.has(w));
  return tied.length ? { error: `${tied[0]} changes with ${v} (${letDef(tied[0], v)}), so it isn't a constant here. Sub in d${v} too, so the integral is all in one letter.` } : null;
}

/** how u and v are tied, for messages: u = x² */
const letDef = (u: string, v: string) => (LETS.has(u) ? `${u} = ${toText(LETS.get(u)!)}` : LETS.has(v) ? `${v} = ${toText(LETS.get(v)!)}` : `${u} depends on ${v}`);

/** the integral replaced by its antiderivative, with + C when it was the last indefinite one, checked */
/** the first |⟨…⟩| in n */
const lengthIn = (n: Node): Node | null => { let at: Node | null = null; walk(n, m => { if (!at && m.k === 'fn' && m.name === 'abs' && m.arg.k === 'vec') at = m; }); return at; };
/** the constant of a vector's i-th entry */
const nthC = (i: number): Node => sym(`C_${i + 1}`);
/** how many entries it has when it is a vector, 0 when it is a number */
const sizeOf = (n: Node): number => asVectors([n], () => (isVector(n) ? vectorValue(n, Object.fromEntries(symbols(n).map((v, i) => [v, 1.3 + 0.37 * i])))?.length ?? 0 : 0));
export function finish(e: Eq, T: Int, next: Node, label: string, extra: Partial<MoveOk> = {}): CheckedResult {
  const inside = T.lo && T.hi ? undefined : findPath(e, T.id)?.reverse().find(n => n.k === 'vec'), size = inside || (T.lo && T.hi) ? 0 : sizeOf(T.arg);
  // a vector's constant is a vector: one number for each entry
  if (size && !indefiniteVars(next).length) return checked(e, { eq: replace(e, T.id, next.k === 'vec' ? { ...next, items: next.items.map((x, i) => plus(x, nthC(i))) } : plus(next, vec(Array.from({ length: size }, (_, i) => nthC(i))))), label: label + ', and a constant in each', hints: newHints(), factor: one, select: null, rule: label, ...extra });
  if (inside?.k === 'vec') {
    const i = inside.items.findIndex(x => findPath(x, T.id)), x = replace(inside.items[i], T.id, next);
    if (!indefiniteVars(x).length && !symbols(x).includes(`C_${i + 1}`)) return checked(e, { eq: replace(e, inside.items[i].id, plus(x, nthC(i))), label: `${label}, + C${'₁₂₃'[i] ?? ''}`, hints: newHints(), factor: one, select: null, rule: label, ...extra });
  }
  let out = replace(e, T.id, next);
  if (!inside && !(T.lo && T.hi) && !indefiniteVars(out).length && !symbols(out).includes('C')) {
    const inL = !!findPath(e.lhs, T.id);
    const C = sym('C');
    out = inL ? eq(plus(out.lhs, C), out.rhs, out.rel) : eq(out.lhs, plus(out.rhs, C), out.rel);
    label += ', + C';
  }
  return checked(e, { eq: out, label, hints: newHints(), factor: one, select: null, rule: label, ...extra });
}

/* ---------- u-substitution ---------- */

/** C + u: find the inside g whose derivative is there too, and integrate in u = g instead.
 *  Aim at the inside to choose it. The side equation u = g comes back with the step. */
export function uSub(e: Eq, sel: string | null, taken: string[] = []): { move: CheckedResult; side?: Eq; u?: string; g?: Node } {
  const T = target(e, sel, 'int');
  if (!T) return { move: { error: 'No integral here.' } };
  const tied = tiedIn(e, T);
  if (tied) return { move: tied };
  const v = T.v, f = T.arg;
  const u = newLetter(e, [v, ...taken]);
  const aimed = sel && sel !== 'eq' ? findPath(e, sel)?.slice(-1)[0] : null;
  const cands: Node[] = [], exps: Node[] = [];
  const consider = (n: Node) => { if (dependsOn(n, v) && !(n.k === 'sym') && !cands.some(c => key(c) === key(n))) cands.push(n); };
  const chosen = !!aimed && aimed !== T && !!findPath(T.arg, aimed.id);
  if (chosen) consider(aimed!);
  else walk(f, n => {
    if (n.k === 'fn' || n.k === 'sqrt') consider(n.arg);
    if (n.k === 'pow') { consider(n.base); consider(n.exp); }
    if (n.k === 'frac') consider(n.den);
    if (n.k === 'fn' && ['ln', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan'].includes(n.name)) consider(n);
    // eˣ in ∫ eˣ/(1 + e^(2x)): u = eˣ, and e^(2x) is u² (tried after the insides)
    if (n.k === 'pow' && !dependsOn(n.base, v) && dependsOn(n, v) && !exps.some(c => key(c) === key(n))) exps.push(n);
    // √u in ∫ √u/(1 + u) du: w = √u (u = w²) clears the root, tried last too
    if (n.k === 'sqrt' && dependsOn(n, v) && !exps.some(c => key(c) === key(n))) exps.push(n);
  });
  cands.sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length);
  cands.push(...exps.filter(x => !cands.some(c => key(c) === key(x))));
  // a power that isn't written: x/(1 + x⁴) is made of x², and its slope is there
  if (!chosen) for (const k of [4, 3, 2]) consider(pow(sym(v), num(k)));
  // nor is the cos in sin⁵ x, whose slope is one of the five, or the tan in 1/cos⁴ x
  const partner = (part: Node, of: Record<string, string>) => walk(part, n => { if (n.k === 'pow' && n.base.k === 'fn' && of[n.base.name]) consider(fn(of[n.base.name] as 'sin', fresh(n.base.arg))); });
  if (!chosen) { partner(f.k === 'frac' ? f.num : f, { sin: 'cos', cos: 'sin' }); if (f.k === 'frac') partner(f.den, { cos: 'tan' }); }
  if (!chosen) walk(f, n => { if (n.k === 'fn' && n.name === 'tan') consider(fn('cos', fresh(n.arg))); });
  for (const g of cands) {
    const dg = derivative(g, v);
    if (!dg) continue;
    const slope = tidy(dg);
    if (isZero(slope)) continue; // sin²x + cos²x never changes, so it can't be u
    let Q = allIn(f, g, slope, v, u);
    if (!Q) continue;
    // √(tan x) as √u/(1 + u²) only goes back to where x = tan θ came from
    if (g.k === 'fn' && g.name === 'tan' && !chosen && Q.k === 'frac' && dependsOn(Q.den, u)) continue;
    const def = !!(T.lo && T.hi);
    const bound = (b: Node) => endOf(g, v, b);
    Q = asWritten(Q);
    const next = def ? int(u, Q, bound(T.lo!), bound(T.hi!)) : int(u, Q);
    const unsure = def ? endDepends((next as Int).lo, (next as Int).hi, u, g) : null;
    if (unsure) return { move: { error: unsure } };
    const label = `u-substitution: ${u} = ${toText(g)}`, conditions = dividedBy(f, Q, [v, u]);
    const check = def ? undefined : (env: Env) => [[evaluate(Q, { ...env, [u]: evaluate(g, env) }) * evaluate(dg, env), evaluate(f, env)]] as [number, number][];
    let move = checked(e, { eq: replace(e, T.id, next), label, hints: newHints(), factor: one, select: null, rule: 'u-substitution', check, conditions });
    // a slow improper one (∫ₑ^∞ dx/(x ln²x)) the numbers can't add up: the ends are g(a), g(b) by
    // construction, so the inside matching, f(x) = Q(g(x))·g′(x) across the range, is the whole check
    if (isErr(move) && def) move = checked(e, { eq: replace(e, T.id, next), label, hints: newHints(), factor: one, select: null, rule: 'u-substitution', check: env => insideMatches(f, Q, g, dg, v, u, T, env), conditions });
    if (isErr(move)) continue;
    return { move, side: def ? undefined : eq(sym(u), fresh(g)), u, g };
  }
  // aimed at one that doesn't work: say which one would
  const other = aimed ? uSub(e, null, taken) : null;
  const hint = other && !isErr(other.move) && other.g ? ` u = ${toText(other.g)} works: aim at it (or at nothing).` : ' Aim at another inside piece.';
  return { move: { error: aimed ? `Its derivative isn't there, so u = ${toText(aimed)} doesn't work.${hint}` : 'No inside function whose derivative is also there. Try by parts (C + b).' } };
}

/** f dv with u = g: f over g's slope, all in u, or null when some of v is left */
export function allIn(f: Node, g: Node, slope: Node, v: string, u: string): Node | null {
  const swap = (n: Node): Node => (key(n) === key(g) ? sym(u) : withKids(n, swap));
  // tan x/cos³ x with u = cos x is sin x/cos⁴ x
  let hasTan = false;
  const untan = (n: Node): Node => (n.k === 'fn' && n.name === 'tan' && dependsOn(n, v) ? ((hasTan = true), frac(fn('sin', fresh(n.arg)), fn('cos', fresh(n.arg)))) : withKids(n, untan));
  const opened = g.k === 'fn' && g.name === 'cos' ? untan(f) : f;
  // (u in its slope too: √(a² − x²) has −x/u)
  let Q = tidy(frac(swap(fresh(hasTan ? tidy(spread(tidy(fresh(opened)))) : f)), swap(fresh(slope))));
  // what's left may be a power of g: x² with u = x² (∫ x³ e^(x²)), e^(2x) with u = eˣ
  if (dependsOn(Q, v)) Q = tidy(powersOf(Q, g, v, u));
  // x is still written there but doesn't change anything ((x + 1)/(u(2x + 2)) is 1/(2u)): put
  // in a value of x where it is defined, and the numbers check it
  if (dependsOn(Q, v)) Q = idleIn(Q, v, u) ?? Q;
  return dependsOn(Q, v) ? null : Q;
}

/** where a new letter's end lands: g at the old end, and at ∞ the number it heads to (cos⁻¹(1/x) → π/2) */
export function endOf(g: Node, v: string, b: Node): Node {
  const t = tidy(substitute(fresh(g), v, b));
  // an ∞ in it, or the ln of 0, which is −∞ (√(−ln x) at 0)
  let inf = false;
  const grown = (n: Node): Node => {
    const ln0 = n.k === 'fn' && n.name === 'ln' && evaluate(n.arg, {}) === 0;
    if (ln0 || (n.k === 'sym' && n.name === '∞')) inf = true;
    return ln0 ? neg(sym('∞')) : withKids(n, grown);
  };
  const x = evaluate(grown(t), {});
  if (!inf) return t;
  if (x === Infinity) return sym('∞');
  if (x === -Infinity) return neg(sym('∞'));
  // other letters in it (a∞ with u = ax): the same infinity for every value they may take
  const s = signedInf(t);
  if (s && s !== 'depends') return s;
  return knownNumber(x) ?? t;
}

/** an end with ∞ and other letters in it (a∞): ∞ or −∞ when it is the same for every value
 *  the letters may take (their domains), 'depends' when the sign of a letter decides it */
export function signedInf(t: Node, env: (i: number) => Env = i => Object.fromEntries(symbols(t).filter(w => w !== '∞').map(w => [w, sampleIn(w, i)]))): Node | 'depends' | null {
  if (!symbols(t).some(w => w !== '∞')) return null;
  const vs = Array.from({ length: 10 }, (_, i) => evaluate(t, env(i)));
  if (vs.every(x => x === Infinity)) return sym('∞');
  if (vs.every(x => x === -Infinity)) return neg(sym('∞'));
  return vs.some(x => Math.abs(x) === Infinity) ? 'depends' : null;
}

/** an end the sign of a letter decides: say so, and how to settle it */
export function endDepends(lo: Node | undefined, hi: Node | undefined, u: string, g: Node): string | null {
  for (const b of [lo, hi]) {
    if (!b || signedInf(b) !== 'depends') continue;
    const ps = symbols(b).filter(w => w !== '∞');
    return `${u} = ${toText(g)} heads to ∞ or −∞ depending on the sign of ${ps.join(', ')}. Click ${ps[0]} in the letters on the left and choose positive (or the sign it has), then try again.`;
  }
  return null;
}

/** f(x) against Q(g(x))·g′(x) at points inside the range of a definite integral */
function insideMatches(f: Node, Q: Node, g: Node, dg: Node, v: string, u: string, T: Int, env: Env): [number, number][] {
  const lo = evaluate(T.lo!, env), hi = evaluate(T.hi!, env);
  const xs = Number.isFinite(lo) && Number.isFinite(hi) ? [0.23, 0.51, 0.77].map(t => lo + (hi - lo) * t)
    : Number.isFinite(lo) ? [0.4, 1.7, 6.1].map(t => lo + t * (1 + Math.abs(lo))) : Number.isFinite(hi) ? [0.4, 1.7, 6.1].map(t => hi - t * (1 + Math.abs(hi))) : [-1.3, 0.4, 2.2];
  return xs.map(x => { const at = { ...env, [v]: x }; return [evaluate(Q, { ...at, [u]: evaluate(g, at) }) * evaluate(dg, at), evaluate(f, at)]; });
}

/** the factors of n that are plain numbers, as the one number they come to: u sin 1/(tan 1 cos 1) is u */
function settled(n: Node): Node {
  const list = (m: Node): Node[] => (m.k === 'mul' ? m.factors.flatMap(list) : m.k === 'neg' ? [num(-1), ...list(m.arg)] : [m]);
  const [top, low] = n.k === 'frac' ? [list(n.num), list(n.den)] : [list(n), []];
  const value = (fs: Node[]) => fs.filter(f => !symbols(f).length).reduce((p, f) => p * evaluate(f, {}), 1), c = ratNode(value(top) / value(low));
  const rest = (fs: Node[]) => mul([num(1), num(1), ...fs.filter(f => symbols(f).length)]);
  return c ? tidy(frac(mul([c, rest(top)]), rest(low))) : n;
}

/** n with v in it only for show (it cancels): n at a whole-number v, else null */
function idleIn(n: Node, v: string, u: string): Node | null {
  const xs = [0.37, 0.71, 1.13, 1.9], us = [0.6, 1.7];
  for (const uv of us) {
    const ys = xs.map(x => evaluate(n, { [v]: x, [u]: uv }));
    if (!ys.every(y => Number.isFinite(y) && Math.abs(y - ys[0]) < 1e-9 * (1 + Math.abs(ys[0])))) return null;
  }
  for (const x0 of [0, 1, 2, 3, -1]) {
    const m = tidy(substitute(fresh(n), v, num(x0)));
    if (us.every(uv => Math.abs(evaluate(m, { [u]: uv }) - evaluate(n, { [v]: 0.71, [u]: uv })) < 1e-9 * (1 + Math.abs(evaluate(m, { [u]: uv }))))) return settled(m);
  }
  return null;
}

/** an integrand in its new letter as you would write it: u² − a², not −(a² − u²), and u e^u, not e^u u */
export function asWritten(n: Node): Node {
  if (n.k === 'frac') return frac(asWritten(n.num), n.den);
  if (n.k === 'neg' && n.arg.k === 'frac') return asWritten(frac(mul([num(-1), n.arg.num]), n.arg.den));
  const fs = n.k === 'neg' ? [num(-1), n.arg] : n.k === 'mul' ? n.factors : [n], minus = fs.length === 2 && isNum(fs[0], -1) ? fs[1] : null;
  if (minus?.k === 'add' && minus.terms.some(t => t.k === 'neg')) {
    const terms = minus.terms.map(t => negate(t));
    return add([...terms.filter(t => t.k !== 'neg'), ...terms.filter(t => t.k === 'neg')]);
  }
  if (n.k === 'neg') { const m = asWritten(n.arg); return m.k === 'mul' ? mul([num(-1), ...m.factors]) : m.k === 'pow' ? mul([num(-1), m]) : neg(m); }
  // ((b − u)/a)² is (b − u)²/a²
  if (n.k === 'pow' && n.base.k === 'frac' && n.exp.k === 'num' && n.exp.v > 0) return frac(pow(n.base.num, n.exp), tidy(pow(n.base.den, fresh(n.exp))));
  if (n.k !== 'mul') return n;
  if (n.factors.some(f => f.k === 'pow' && f.base.k === 'frac')) { const flat = tidy(mul(n.factors.map(asWritten))); return flat.k === 'mul' ? flat : asWritten(flat); }
  const rank = (f: Node) => (f.k === 'num' ? 0 : f.k === 'sym' || (f.k === 'pow' && f.base.k === 'sym' && f.exp.k === 'num') ? 1 : 2);
  return mul([...n.factors].sort((a, b) => rank(a) - rank(b)));
}

/** g = a·h + b, where h holds only v, and a or b the letters (ax² + b, x + a), or the root of one. of(u): h with u for g */
function lineIn(g: Node, v: string): { h: Node; of(u: Node): Node } | null {
  if (g.k === 'sqrt') { const under = lineIn(g.arg, v); return under && { h: under.h, of: u => under.of(pow(u, num(2))) }; }
  const terms = g.k === 'add' ? g.terms : [g], moving = terms.filter(t => dependsOn(t, v)), still = terms.filter(t => !dependsOn(t, v));
  if (moving.length !== 1) return null;
  const [m, sign] = moving[0].k === 'neg' ? [moving[0].arg, -1] : [moving[0], 1], fs = m.k === 'mul' ? m.factors : [m];
  const h = fs.filter(f => dependsOn(f, v)), a = fs.filter(f => !dependsOn(f, v));
  if (h.length !== 1 || symbols(h[0]).some(w => w !== v && !(w in CONSTS))) return null;
  return { h: h[0], of: u => {
    const top = tidy(sign < 0 ? add([...still.map(fresh), neg(u)]) : add([u, ...still.map(t => neg(fresh(t)))]));
    return a.length ? frac(top, a.length > 1 ? mul(a.map(fresh)) : fresh(a[0])) : top;
  } };
}

/** every piece of n that is c·gᵏ (checked at a few points) written c·uᵏ */
export function powersOf(n: Node, g: Node, v: string, u: string): Node {
  // u = ax² + b with letters: what is a power of x² first, then x² as (u − b)/a
  const line = symbols(g).some(w => w !== v && !(w in CONSTS)) && lineIn(g, v);
  if (line) return substitute(powersOf(n, line.h, v, '□'), '□', line.of(sym(u))) as Node;
  const xs = [0.37, 0.71, 1.13];
  const gv = xs.map(x => evaluate(g, { [v]: x }));
  if (!gv.every(y => Number.isFinite(y) && Math.abs(Math.abs(y) - 1) > 1e-6)) return n;
  const go = (m: Node): Node => {
    // the letter itself only when g is a root or power of it (u = w² with w = √u)
    const ofLetter = (g.k === 'sqrt' && g.arg.k === 'sym' && g.arg.name === v) || (g.k === 'pow' && g.base.k === 'sym' && g.base.name === v);
    if ((m.k === 'pow' || m.k === 'sqrt' || (ofLetter && m.k === 'sym' && m.name === v)) && dependsOn(m, v)) {
      const mv = xs.map(x => evaluate(m, { [v]: x }));
      // negative ones too: e^(−t) is 1/u with u = eᵗ
      for (const k of [1, 2, 3, 4, -1, -2, -3, -4]) {
        const r = mv.map((y, i) => y / gv[i] ** k);
        if (r.every(y => Number.isFinite(y) && Math.abs(y - r[0]) < 1e-9 * (1 + Math.abs(r[0])))) {
          const c = ratNode(r[0]);
          if (!c) break;
          const p = k === 1 ? sym(u) : k === -1 ? frac(num(1), sym(u)) : k < 0 ? frac(num(1), pow(sym(u), ratNode(-k)!)) : pow(sym(u), ratNode(k)!);
          return isNum(c, 1) ? p : mul([c, p]);
        }
      }
      // or a line in g, or a power of one: y³ with u = 1 − y³ is 1 − u, x⁴ with u = x² + 1 is (u − 1)².
      // Or a line in g²: sin² x with u = cos x is 1 − u², x² with u = √(x² + 1) is u² − 1. Or 1 over one: cos² x
      // with u = tan x is 1/(1 + u²)
      for (const q of [1, 2]) for (const k of [1, 2, 3, -1, -2]) {
        const rv = mv.map(y => (k === 1 ? y : k === 2 ? Math.sqrt(y) : k === 3 ? Math.cbrt(y) : k === -1 ? 1 / y : 1 / Math.sqrt(y))), gq = gv.map(y => y ** q);
        const b1 = (rv[1] - rv[0]) / (gq[1] - gq[0]), a1 = rv[0] - b1 * gq[0];
        if (!(Number.isFinite(b1) && Math.abs(b1) > 1e-12 && Math.abs(a1 + b1 * gq[2] - rv[2]) < 1e-9 * (1 + Math.abs(rv[2])))) continue;
        const A = ratNode(Math.round(a1 * 1e9) / 1e9), B = ratNode(Math.round(b1 * 1e9) / 1e9);
        if (!A || !B) continue;
        const U = q === 1 ? sym(u) : pow(sym(u), num(2)), up = isNum(B, 1) ? U : mul([B, U]), line = tidy(add(a1 < 0 && b1 > 0 ? [up, A] : [A, up]));
        return k === 1 ? line : k > 1 ? pow(line, num(k)) : frac(num(1), k === -1 ? line : pow(line, num(-k)));
      }
      // not a power of g as a whole: its pieces may be ((eᵗ − e⁻ᵗ)² has e⁻ᵗ inside)
      return withKids(m, go);
    }
    return withKids(m, go);
  };
  return go(n);
}

/** the inside g that u-substitution would name: aimed, else the one whose derivative is there too */
export function uCandidate(e: Eq, sel: string | null): Node | null {
  const T = target(e, sel, 'int');
  if (!T) return null;
  const r = uSub(e, sel);
  if (isErr(r.move) || !r.g) return null;
  const k = key(r.g);
  let hit: Node | null = null;
  walk(T.arg, n => { if (!hit && key(n) === k) hit = n; });
  return hit;
}

export const withKids = (n: Node, f: (c: Node) => Node): Node => { const ks = children(n); return ks.length ? withChildren(n, ks.map(f)) : n; };

/** a trig function of an inverse one, read off the right triangle its fraction draws: sin⁻¹(x/3) has x
 *  across, 3 along the slope and √(9 − x²) beside it, so its cos is √(9 − x²)/3. Of twice the angle too
 *  (sin 2A = 2 sin A cos A). sides: the bottoms it took as lengths, so they must be positive */
function triangle(n: Node, sides: Node[]): Node {
  const m = withKids(n, k => triangle(k, sides));
  if (m.k !== 'fn' || !['sin', 'cos', 'tan'].includes(m.name)) return m;
  const twice = m.arg.k === 'mul' && m.arg.factors.length === 2 && m.arg.factors[0].k === 'num' && m.arg.factors[0].v % 2 === 0 ? m.arg.factors[0].v / 2 : 0;
  const A = twice ? m.arg.k === 'mul' && m.arg.factors[1] : m.arg;
  if (!A || A.k !== 'fn' || !['asin', 'acos', 'atan'].includes(A.name)) return m;
  if (twice) {
    const half = (f: 'sin' | 'cos') => triangle(fn(f, times(num(twice), fresh(A))), sides);
    if (m.name === 'tan') return m;
    return m.name === 'sin' ? times(num(2), half('sin'), half('cos')) : add([num(1), neg(times(num(2), pow(half('sin'), num(2))))]);
  }
  const p = A.arg.k === 'frac' ? A.arg.num : A.arg, q = A.arg.k === 'frac' ? A.arg.den : num(1);
  if (!isNum(q) && !sides.some(s => key(s) === key(q))) sides.push(q);
  const P = () => fresh(p), Q = () => fresh(q), sq = (x: Node) => tidy(pow(x, num(2)));
  const third = () => sqrtN(tidy(add(A.name === 'atan' ? [sq(Q()), sq(P())] : [sq(Q()), neg(sq(P()))])));
  const [across, beside, along] = A.name === 'asin' ? [P, third, Q] : A.name === 'acos' ? [third, P, Q] : [P, Q, third];
  const over = (a: Node, b: Node) => (isNum(b, 1) ? a : frac(a, b));
  return m.name === 'sin' ? over(across(), along()) : m.name === 'cos' ? over(beside(), along()) : over(across(), beside());
}

/** back from u to x once the u-integral is done: the check puts u = g in */
export function backSub(e: Eq, u: string, g: Node): CheckedResult {
  const inverse = g.k === 'fn' && ['asin', 'acos', 'atan'].includes(g.name);
  const raw = substitute(e, u, g) as Eq;
  const sides: Node[] = [], next = inverse ? (fresh(tidy(triangle(raw, sides))) as Eq) : raw;
  const lengths = sides.filter(s => !nonneg(s)), long = (env: Env) => lengths.every(s => evaluate(s, env) > 0);
  return checked(e, { eq: next, label: `back to ${symbols(g).join(', ')}: ${u} = ${toText(g)}`, hints: newHints(), factor: one, select: null, rule: 'substitute back', conditions: lengths.map(s => `${toText(s)} > 0`), check: env => (long(env) ? [[evaluate(next, env), evaluate(e, { ...env, [u]: evaluate(g, env) })]] : [[NaN, NaN]]) });
}

/* ---------- by parts ---------- */

const LIATE = (n: Node): number => {
  if (n.k === 'fn' && (n.name === 'ln' || n.name === 'log')) return 0;
  if (n.k === 'fn' && ['asin', 'acos', 'atan'].includes(n.name)) return 1;
  if (n.k === 'fn' && ['sin', 'cos', 'tan'].includes(n.name)) return 3;
  if (n.k === 'pow' && n.base.k === 'sym' && n.base.name === 'e') return 4;
  return 2;
};

/** F has no value between a and b, whatever its letters are, not even coming at an end from inside
 *  (1/ln x at 1 runs off; x ln x at 0 goes to 0) */
function blowsUp(F: Node, v: string, a: Node, b: Node): boolean {
  const whole = at(v, F, a, b), names = symbols(whole);
  return [0.7, 1.6, 2.9].every(x => {
    const env: Env = Object.fromEntries(names.map((s, i) => [s, x + i / 3]));
    if (Number.isFinite(evaluate(whole, env))) return false;
    const [p, q] = [a, b].map(n => evaluate(n, env)), len = q - p;
    if (!Number.isFinite(len)) return true;
    return [p, q].some((end, i) => {
      if (Number.isFinite(evaluate(F, { ...env, [v]: end }))) return false;
      const [far, near] = [1e-4, 1e-8].map(d => Math.abs(evaluate(F, { ...env, [v]: end + (i ? -d : d) * len })));
      return !(near <= far + 1e-3);
    });
  });
}

/** x² e^(−x²) as −x/2 times the slope of e^(−x²): u is what goes with the slope, v is e^g itself */
function slopeOfExp(fs: Node[], v: string): { U: Node; V: Node } | null {
  for (const E of fs) {
    if (E.k !== 'pow' || E.base.k !== 'sym' || E.base.name !== 'e') continue;
    const dg = tidy(derivative(E.exp, v) ?? num(0)), rest = fs.filter(f => f !== E);
    if (!dependsOn(dg, v) || !rest.length) continue;
    const U = tidy(frac(mul(rest.map(fresh)), dg));
    // the letter left below means the slope wasn't there
    let below = false;
    walk(U, n => { if (n.k === 'frac' && dependsOn(n.den, v)) below = true; });
    if (!below && dependsOn(U, v)) return { U, V: E };
  }
  return null;
}

/** a product where one part is a fraction, as one fraction: x e^(ax)/a, 2x sin(πx/2)/π */
const asOne = (a: Node, b: Node): Node => {
  const p = times(a, b), minus = p.k === 'neg', half = minus ? p.arg : p, n = half.k === 'frac' ? half.num : half;
  if (n.k !== 'mul') return p;
  const under = n.factors.filter((f): f is Extract<Node, { k: 'frac' }> => f.k === 'frac');
  if (under.length !== 1) return p;
  const F = under[0], q = frac(times(...n.factors.map(f => (f === F ? F.num : f))), half.k === 'frac' ? times(half.den, F.den) : F.den);
  return minus ? neg(q) : q;
};
/** (e^(2x) + 2x e^(2x))/(1 + 2x) is e^(2x): a sum below that goes into the top is taken out of it */
function cancelled(n: Node, v: string): Node {
  const q = n.k === 'neg' ? n.arg : n;
  if (q.k !== 'frac' || !(q.den.k === 'mul' ? q.den.factors : [q.den]).some(d => d.k === 'add' && dependsOn(d, v))) return n;
  const r = reduced(n);
  return r && !(r.k === 'frac' && dependsOn(r.den, v)) ? r : n;
}

/** v for a dv you chose: read off, over a constant, or by one letter for its inside (cos t sin t is −cos² t/2) */
function vOf(dv: Node, v: string): Node | null {
  const over = (n: Node, x: string): Node | null => (n.k === 'frac' && !dependsOn(n.den, x) ? (F => F && tidy(frac(F, fresh(n.den))))(over(n.num, x)) : quick(n, x)?.F ?? null);
  const read = (n: Node, x: string) => over(n, x) ?? over(tidy(n), x);
  const F = read(dv, v);
  if (F) return F;
  const swapped = uSub(eq(int(v, fresh(dv)), num(0), 'expr'), null), I = isErr(swapped.move) ? null : swapped.move.eq.lhs;
  const G = I?.k === 'int' && swapped.g ? read(I.arg, I.v) : null;
  return G && I?.k === 'int' ? tidy(substitute(G, I.v, fresh(swapped.g!))) : null;
}

/** C + b: ∫ u dv = uv − ∫ v du. u is the aimed factor, or the first by LIATE */
export function byParts(e: Eq, sel: string | null): CheckedResult {
  const V = target(e, sel, 'int');
  if (V?.arg.k === 'mul' && V.arg.factors.some(f => isVector(f))) return { error: 'By parts is for numbers: work the dot product out first (s).' };
  const T = target(e, sel, 'int');
  if (!T) return { error: 'No integral here.' };
  if (dOf(T)) return checked(e, trade(e, T) as MoveOk);
  const tied = tiedIn(e, T);
  if (tied) return tied;
  const v = T.v;
  // x/cos²x is x·(1/cos²x): a fraction with the letter top and bottom is a product too
  const A = T.arg;
  const fs = A.k === 'mul' ? A.factors : A.k === 'frac' && dependsOn(A.num, v) && dependsOn(A.den, v) && !(A.num.k === 'num') ? [...(A.num.k === 'mul' ? A.num.factors : [A.num]), frac(num(1), fresh(A.den))]
    // a constant below (b e^(ax) cos(bx)/a) goes with the rest
    : A.k === 'frac' && A.num.k === 'mul' && !dependsOn(A.den, v) ? [...A.num.factors, frac(num(1), fresh(A.den))] : [A];
  // a lone factor only when it is a log or inverse trig (∫ ln x dx: u = ln x, dv = dx)
  const lone = fs.length === 1 && fs[0].k === 'pow' && !dependsOn(fs[0].exp, v) ? fs[0].base : fs[0];
  // or a function of ln v (sin(ln x)): its slope times v is the same kind again, so it comes back
  let ofLn = false;
  walk(lone, n => { if (n !== lone && n.k === 'fn' && (n.name === 'ln' || n.name === 'log') && n.arg.k === 'sym' && n.arg.name === v) ofLn = true; });
  if (fs.length === 1 && LIATE(lone) > 1 && !(ofLn && lone.k === 'fn')) return { error: 'By parts needs a product (or a lone ln or inverse trig).' };
  const aimed = sel && sel !== 'eq' ? fs.find(f => f.id === sel) : undefined;
  const order = aimed ? [aimed] : [...fs].filter(f => dependsOn(f, v)).sort((a, b) => LIATE(a) - LIATE(b));
  const slope = aimed ? null : slopeOfExp(fs, v);
  const pairs = [...(slope ? [slope] : []), ...order.map(U => {
    const rest = fs.filter(f => f !== U), dv = rest.length === 0 ? num(1) : rest.length === 1 ? rest[0] : mul(rest);
    // (a log or an arc is the u even when what is left takes a letter of its own: x/√(x² − 1) beside ln x)
    return { U, V: aimed || (rest.length > 1 && LIATE(U) < 2) ? vOf(dv, v) : (quick(dv, v) ?? quick(tidy(dv), v))?.F };
  }),
  // all of the top: x e^(2x)/(1 + 2x)², whose slope has the bottom in it
  ...(!aimed && A.k === 'frac' && A.num.k === 'mul' && fs.length > 2 ? [{ U: A.num as Node, V: quick(fs[fs.length - 1], v)?.F }] : [])];
  for (const { U, V } of pairs) {
    if (!V) continue;
    const du = fresh(prettyDerivative(U, v));
    const def = !!(T.lo && T.hi);
    const uv = asOne(fresh(U), fresh(V));
    const vdu = cancelled(tidy(asOne(fresh(V), du)), v);
    // an end where uv blows up: the whole answer can't be right, so don't work it out
    if (def && blowsUp(uv, v, T.lo!, T.hi!)) continue;
    // − ∫ −cos x dx is + ∫ cos x dx
    const { minus, c: inner } = unsigned(vdu), left = def ? int(v, inner, fresh(T.lo!), fresh(T.hi!)) : int(v, inner);
    const next = plus(def ? at(v, uv, fresh(T.lo!), fresh(T.hi!)) : uv, minus ? left : times(num(-1), left));
    const r = checked(e, { eq: replace(e, T.id, next), label: `by parts: ${v === 'u' ? 'f' : 'u'} = ${toText(U)}`, hints: newHints(), factor: one, select: null, rule: 'by parts', conditions: dividedBy(T.arg, next, [v]) });
    if (!isErr(r)) return r;
  }
  return { error: aimed ? "∫ of the rest has no quick answer. Aim at the other factor to make it u." : 'By parts needs a product where one factor integrates easily.' };
}

/* ---------- bounds ---------- */

/** C + p on F|ₐᵇ: F(b) − F(a). An infinite bound becomes a limit. */
export function plugBounds(e: Eq, sel: string | null): CheckedResult {
  const A = target(e, sel, 'at') as At | null;
  if (!A) return { error: 'Nothing to plug the bounds into.' };
  // values the ends can have: √(1 − x²) has none at x = 1.3
  const tried = [1.3, 0.43, -0.37].map(k => Object.fromEntries(symbols(A).map((s, i) => [s, k * (1 + 0.77 * i)])) as Env);
  const env = tried.find(t => [A.lo, A.hi].every(b => !Number.isNaN(evaluate(b, t)))) ?? tried[0];
  // an end at ±∞, or one where it has no value (x² ln x at 0), goes in as a limit from inside
  const side = (b: Node, keep: boolean, s: '+' | '-') => {
    const x = evaluate(b, env);
    if (!Number.isFinite(x)) return limOf(A, b);
    return Number.isFinite(evaluate(A.arg, { ...env, [A.v]: x })) || !symbols(A.arg).includes(A.v) ? substitute(keep ? A.arg : fresh(A.arg), A.v, b) : lim(A.v, fresh(b), fresh(A.arg), s);
  };
  // 0 to a power with a letter in it (x^(t+1) at x = 0) is 0 where the integral is defined: say where
  const conditions: string[] = [];
  const zeroPow = (n: Node): Node => {
    if (n.k === 'pow' && isNum(n.base, 0) && symbols(n.exp).length) { conditions.push(`${toText(n.exp)} > 0`); return num(0); }
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(zeroPow)) : n;
  };
  const next = plus(zeroPow(side(A.hi, true, '-')), times(num(-1), zeroPow(side(A.lo, false, '+'))));
  // the aim takes in what it stands over: ([…])/2, so that s has all of it
  const under = findPath(e, A.id)?.at(-2);
  return checked(e, { eq: replace(e, A.id, next), label: 'plug in the bounds', hints: newHints(), factor: one, select: under?.k === 'frac' && under.num.id === A.id ? under.id : next.id, rule: 'fundamental theorem', conditions });
}
const limOf = (A: At, b: Node): Node => lim(A.v, fresh(b), fresh(A.arg));
