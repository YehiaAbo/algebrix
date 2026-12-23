// Equivalent forms of the aimed expression (or the whole equation), for the
// forms strip. Every candidate goes through the same numeric check as a move.
import { MATS, Node, Eq, find, replace, eq, num, neg, add, mul, frac, pow, sqrt, fn, walk, key, Env, relOf, findPath, evaluate, isLeibniz2, symbols, cloneFresh, deriv, runsIn } from './ast';
import { dependsOn, derivative } from './calculus';
import { quick } from './integrate';
import { negate, gcd } from './terms';
import { simplify, newHints, Hints } from './simplify';
import { distributeNode, expandAll, combineFractions, standardOrder, hasExpandable, oneRoot } from './rewrite';
import { exactTrig } from './exacttrig';
import { oneWaveFunction, tidyWaves } from './waves';
import { asSquares } from './squares';
import { joinPowers, powerOfEach, powerOfPower, splitExponent } from './powers';
import { strictly, Checked, CheckedResult, MoveOk, relAfter, isErr, neverZero } from './moves';
import { matrixForms } from './matrix';
import { setForms, countLaws } from './sets';
import { toText } from './print';
import { isLeibniz, toLeibniz, toPrime, toDifferentials, letters } from './leibniz';
import { clearLetterFractions, combineLogs } from './isolate';
import { sumForms } from './sums';
import { seriesForms } from './series';
import { longDivide, partialFractions, partialLetters, trigForms, completeSquare, Range, factorFully, primeFactors } from './polytools';
import { vectorForms } from './vectors';
import { denest, rationalize, rationalizeTop } from './surds';

/** part: the kind of piece the form belongs to (Σ, ∫, d/dx, lim, trig), so a menu can group it apart */
export interface Form extends Checked { name: string; chord: string; part?: string }

const CHORDS: Record<string, string> = {
  'everything on one side': 'z', 'expanded': 'x', 'simplified': 's', 'sides swapped': 'w', 'one fraction': 'c',
  'factored': 'f', 'split into terms': 't', 'highest power first': 'o', 'log rules': 'l', 'as powers': 'p', 'as roots': 'r',
  'as a power of a power': 'p', 'powers combined': 'p', 'split the power': 't', 'a power for each factor': 'e',
  'one log': 'l', 'long division': 'q', 'partial fractions': 'v', 'rationalized': 'n', 'completed square': 'h',
  'as dy/dx': 'y', 'as y′': 'y', 'as d²y/dx²': 'y', 'as y″': 'y', 'as differentials': 'k', 'product rule backwards': 'b',
  'the other way round': 'w', 'passed on one place': 'n', 'along the axes': 'i', 'by its entries': 'v', 'a point and a direction': 'l',
  'split the sum': 't', 'split the product': 't', 'as a limit of partial sums': 'm', 'one factor out': 'd', 'prime factors': 'f',
};

const one = () => 1;

export function formsFor(e: Eq, sel: string | null): Form[] {
  const out: Form[] = [];
  const sides = (q: Eq) => key(q.lhs) + '|' + key(q.rhs);
  const seen = new Set<string>([sides(e)]);
  const push = (name: string, next: Eq, h: Hints, factor: (env: Env) => number = one, select: string | null = sel, range?: Range, pieces?: [Node, Node], own?: Pick<MoveOk, 'becomes' | 'check'>) => {
    if (seen.has(sides(next))) return;
    const f: MoveOk & { name: string; chord: string } = { name, chord: CHORDS[name] ?? (name.startsWith('clear') ? 'd' : ''), eq: next, label: name, hints: h, factor, select: select && find(next, select) ? select : null };
    if (range) {
      // true only on a range: say so, and check only there
      f.conditions = [range.text];
      // a piece rewritten (|cos θ| → cos θ inside ∫ … dθ): the piece and its new form agree on the range
      const [a, b] = pieces ?? [next, e];
      f.check = env => { const u = evaluate(range.u, env); return u >= range.lo && u <= range.hi ? [[evaluate(b, env), evaluate(a, env)]] : [[NaN, NaN]]; };
    }
    if (own?.check) { f.check = own.check; f.becomes = own.becomes; }
    const passed = strictly(e, f);
    if (!passed) return;
    // cancelling a bottom away (x²−1)/(x−1) → x + 1 keeps x − 1 ≠ 0 from the original
    const lost = lostBottoms(e, next);
    if (lost.length) f.conditions = [...(f.conditions ?? []), ...lost];
    const rel = relAfter(e, f);
    if (typeof rel !== 'string') return;
    f.eq = eq(f.eq.lhs, f.eq.rhs, rel);
    seen.add(sides(next));
    out.push({ ...passed, name, chord: f.chord });
  };

  // matrices: their own forms first, so d and the names of the rules stay theirs
  if (MATS.on) for (const f of matrixForms(e, sel)) {
    const n = out.length;
    push(f.name, f.next, newHints(), one, f.select ?? null, undefined, undefined, f);
    if (out.length > n) out[n].chord = f.chord;
  }

  // sets: the laws that fit the piece, by name; and how many are in one, opened up
  for (const f of setForms(e, sel)) { const n = out.length; push(f.name, f.next, f.hints, one, f.select); if (out.length > n) out[n].chord = f.chord; }
  const counted = sel ? find(e, sel) : null;
  if (counted) for (const l of countLaws(counted)) { const n = out.length; push(l.name, replace(e, counted.id, l.node), newHints(), one, l.node.id); if (out.length > n) out[n].chord = l.name === 'simplify inside' ? 's' : 'x'; }

  // the slope's other spellings: y′ ↔ dy/dx, and dy = … dx (already checked with dy = y′·dx)
  const slope = (name: string, r: CheckedResult) => {
    if (isErr(r) || seen.has(sides(r.eq))) return;
    seen.add(sides(r.eq));
    out.push({ ...r, name, chord: CHORDS[name] });
  };
  // a lone expression with nothing aimed: its forms are the whole thing's
  const target = sel && sel !== 'eq' ? find(e, sel) : relOf(e) === 'expr' ? e.lhs : null;
  if (target?.k === 'sym' && /^[a-zA-Zα-ω][′″]$/.test(target.name)) slope(target.name.endsWith('″') ? 'as d²y/dx²' : 'as dy/dx', toLeibniz(e, target.id));
  if (target && (isLeibniz(target) || isLeibniz2(target))) slope(isLeibniz2(target) ? 'as y″' : 'as y′', toPrime(e, target.id));
  if (!target || (target.k === 'sym' && target.name.endsWith('′')) || isLeibniz(target)) slope('as differentials', toDifferentials(e));
  if (!target) {
    let h = newHints();
    if (relOf(e) !== 'expr') push('everything on one side', eq(simplify(expandAll(add([e.lhs, negate(e.rhs)]), h), h), num(0)), h, one, null);
    // a letter in a bottom clears with the numbers (u + 8/u = 9 is × u); else the numbers alone
    const cleared = clearLetterFractions(e), L = cleared ? 1 : denominatorLcm(e);
    if (cleared) {
      const name = cleared.label.replace(/^(× .*) to clear fractions$/, 'clear fractions ($1)');
      push(name, cleared.eq, cleared.hints, cleared.factor, null);
      const f = out.find(x => x.name === name);
      if (f) f.conditions = cleared.conditions;
    }
    if (L > 1 && relOf(e) !== 'expr') {
      h = newHints();
      const clear = (s: Node) => simplify(expandAll(mul([num(L), s]), h), h);
      push(`clear fractions (× ${L})`, eq(clear(e.lhs), clear(e.rhs)), h, () => L, null);
    }
    const ll = logRules(e.lhs), lr = relOf(e) === 'expr' ? null : logRules(e.rhs);
    if (ll || lr) push('log rules', eq(ll ?? e.lhs, lr ?? e.rhs), newHints(), one, null);
    const cl1 = combineLogs(e.lhs), cr1 = relOf(e) === 'expr' ? null : combineLogs(e.rhs);
    if (cl1 || cr1) {
      h = newHints();
      push('one log', eq(cl1 ? simplify(cl1.n, h) : e.lhs, cr1 ? simplify(cr1.n, h) : e.rhs), h, one, null);
      const f = out.find(x => x.name === 'one log');
      if (f) f.conditions = [...(f.conditions ?? []), ...(cl1?.conditions ?? []), ...(cr1?.conditions ?? [])];
    }
    h = newHints();
    const fl = factorFully(e.lhs, h), fr = factorFully(e.rhs, h);
    if (fl || fr) push('factored', eq(fl ?? e.lhs, fr ?? e.rhs), h, one, null);
    h = newHints();
    const cl = combineFractions(e.lhs, h), cr = relOf(e) === 'expr' ? null : combineFractions(e.rhs, h);
    if (cl || cr) push('one fraction', eq(cl ?? e.lhs, cr ?? e.rhs), h, one, null);
    const sl = completeSquare(e.lhs), sr = relOf(e) === 'expr' ? null : completeSquare(e.rhs);
    if (sl || sr) push('completed square', eq(sl ?? e.lhs, sr ?? e.rhs), newHints(), one, null);
    h = newHints();
    // with nothing to multiply out, "expanded" is really a full simplify (the quadratic formula's answer)
    push(hasExpandable(e) ? 'expanded' : 'simplified', eq(expandAll(e.lhs, h), expandAll(e.rhs, h)), h, one, null);
    h = newHints();
    if (relOf(e) !== 'expr') push('sides swapped', eq(e.rhs, e.lhs), h, () => -1, null);
    // after the named rules, so a rule that also simplifies keeps its own name and key
    h = newHints();
    push('simplified', eq(simplify(e.lhs, h), simplify(e.rhs, h)), h, one, null);
    // identities on a whole side, so sin²x + cos²x needs no aiming
    for (const side of ['lhs', 'rhs'] as const) for (const f of trigForms(e[side])) push(`trig: ${f.name}`, side === 'lhs' ? eq(f.node, e.rhs) : eq(e.lhs, f.node), newHints(), one, null, f.range);
    return out;
  }

  const at = (name: string, build: (h: Hints) => Node | null, range?: Range) => {
    const h = newHints();
    const r = build(h);
    if (r) push(name, replace(e, target.id, r), h, one, sel ? r.id : null, range, range ? [target, r] : undefined);
  };
  for (const f of vectorForms(target)) at(f.name, () => f.node);
  at('one fraction', h => combineFractions(target, h));
  // a fraction factors top and bottom, so a common factor shows: (x − 1)(x + 1)/(x − 1)
  at('factored', h => {
    if (target.k !== 'frac') return factorFully(target, h);
    const t = factorFully(target.num, h), b = factorFully(target.den, h);
    return t || b ? frac(t ?? target.num, b ?? target.den, target.id) : null;
  });
  if (!out.some(f => f.name === 'factored')) {
    // aimed at a piece of a sum: offer factoring the nearest sum around it that factors
    const path = findPath(e, target.id) ?? [];
    for (let i = path.length - 2; i >= 0; i--) {
      const n = path[i];
      if (n.k !== 'add' && n.k !== 'mul') continue;
      const h = newHints();
      const r = factorFully(n, h);
      if (r) { push('factored', replace(e, n.id, r), h, one, r.id); break; }
    }
  }
  // a whole number as its primes: 360 = 2³·3²·5
  at('prime factors', () => {
    const ps = target.k === 'num' ? primeFactors(target.v) : null;
    if (!ps) return null;
    const fs = ps.map(([p, k]) => (k === 1 ? num(p) : pow(num(p), num(k))));
    const body = fs.length === 1 ? fs[0] : mul(fs);
    return (target as { v: number }).v < 0 ? neg(body) : body;
  });
  at('completed square', () => completeSquare(target));
  at('expanded', h => (hasExpandable(target) ? expandAll(target, h) : null));
  at('split into terms', h => {
    const s = target.k === 'frac' ? distributeNode(target, h) : null;
    return s && s.k === 'add' ? { ...s, terms: s.terms.map(t => simplify(t, h)) } : null;
  });
  at('highest power first', () => standardOrder(target));
  at('log rules', () => logRules(target));
  // ln x + ln y = ln(xy), only where each is positive
  const logs = combineLogs(target);
  if (logs) { at('one log', h => simplify(logs.n, h)); const f = out.find(x => x.name === 'one log'); if (f) f.conditions = logs.conditions; }
  at('as powers', () => asPowers(target));
  at('as a power of a power', () => powerOfPower(target));
  at('split the power', () => splitExponent(target));
  at('a power for each factor', () => powerOfEach(target, primeFactors));
  // sin³x → sin x · sin²x: one factor apart, so the rest can take an identity (odd trig powers)
  at('one factor out', () => target.k === 'pow' && target.exp.k === 'num' && Number.isInteger(target.exp.v) && target.exp.v >= 2 ? mul([cloneFresh(target.base), target.exp.v === 2 ? cloneFresh(target.base) : pow(cloneFresh(target.base), num(target.exp.v - 1))]) : null);
  at('powers combined', h => joinPowers(target, n => simplify(n, h)));
  at('as roots', () => asRoots(target));
  at('denested', h => denest(target, h));
  at('exact value', () => exactTrig(target)?.node ?? null);
  at('one root', h => oneRoot(target, h));
  at('sum of squares', () => asSquares(target));
  // one of several that go together: aimed at one e of eˣ·eʸ, or one log of a sum, the join is there too, without going up first
  const over = findPath(e, target.id)?.at(-2);
  if (over && (over.k === 'mul' || over.k === 'frac' || over.k === 'add')) {
    const join = (name: string, make: (h: Hints) => Node | null) => { const h = newHints(), r = out.some(x => x.name === name) ? null : make(h); if (r) push(name, replace(e, over.id, r), h, one, r.id); return !!r; };
    join('powers combined', h => (target.k === 'pow' || target.k === 'sym' ? joinPowers(over, n => simplify(n, h)) : null));
    const both = target.k === 'fn' && over.k === 'add' ? combineLogs(over) : null;
    if (both && join('one log', h => simplify(both.n, h))) { const f = out.find(x => x.name === 'one log'); if (f) f.conditions = both.conditions; }
    join('one root', h => (target.k === 'sqrt' ? oneRoot(over, h) : null));
  }
  // after the named rules, so a rule that also simplifies (ln 2^x → x ln 2) keeps its own name and key
  at('simplified', h => { const r = simplify(target, h); return key(r) === key(target) ? null : r; });
  at('long division', () => longDivide(target));
  at('partial fractions', () => partialFractions(target) ?? partialLetters(target, runsIn(symbols(target))));
  at('rationalized', () => rationalize(target));
  at('top rationalized', () => rationalizeTop(target));
  // a trig function of an inverse trig function: draw the triangle (cos(sin⁻¹ x) = √(1 − x²))
  if (target.k === 'fn' && target.arg.k === 'fn' && ['asin', 'acos', 'atan'].includes(target.arg.name) && ['sin', 'cos', 'tan'].includes(target.name)) {
    const x = () => cloneFresh((target.arg as Extract<Node, { k: 'fn' }>).arg);
    const r1 = () => sqrt(add([num(1), negate(pow(x(), num(2)))])), r2 = () => sqrt(add([num(1), pow(x(), num(2))]));
    const table: Record<string, () => Node> = {
      'sin asin': x, 'cos acos': x, 'tan atan': x,
      'cos asin': r1, 'sin acos': r1, 'tan asin': () => frac(x(), r1()), 'tan acos': () => frac(r1(), x()),
      'sin atan': () => frac(x(), r2()), 'cos atan': () => frac(num(1), r2()),
    };
    const make = table[`${target.name} ${target.arg.name}`];
    if (make) at('from the triangle', () => make());
  }
  // |u| on a range where u keeps one sign (|cos θ| with −π/2 ≤ θ ≤ π/2, after x = sin θ)
  if (target.k === 'fn' && target.name === 'abs') {
    const u = target.arg, txt = toText(u);
    at('without | |, where ≥ 0', () => cloneFresh(u), { u, lo: 0, hi: Infinity, text: `${txt} ≥ 0` });
    at('without | |, where ≤ 0', () => negate(cloneFresh(u)), { u, lo: -Infinity, hi: 0, text: `${txt} ≤ 0` });
  }
  for (const f of trigForms(target)) at(`trig: ${f.name}`, () => f.node, f.range);
  // after the identities with a name, so that they keep it
  at('trig: one function', () => oneWaveFunction(target));
  at('trig: each wave alone', () => tidyWaves(target));
  // f·g′ + f′·g is the product rule read backwards: d/dx(f·g) (the step in an integrating factor)
  const back = productBackwards(target, e);
  if (back) at('product rule backwards', () => back);
  // ∫ is linear: split it over a sum, take constants out (where aimed, or around the aim)
  const I = target.k === 'int' ? target : [...(findPath(e, target.id) ?? [])].reverse().find(n => n.k === 'int');
  if (I && I.k === 'int') for (const f of intLinear(I)) push(f.name, replace(e, I.id, f.node), newHints(), one, null);
  // Σ and ∏: on the aimed one, or the one the aimed piece sits in
  const path = findPath(e, target.id) ?? [];
  const up = path[path.length - 2];
  // aimed at the ∏ inside ln(∏ …): the log's forms too
  const S = up?.k === 'fn' && up.name === 'ln' && target.k === 'sum' && target.prod ? up : sumForms(target).length ? target : [...path].reverse().find(n => n.k === 'sum');
  for (const f of S ? sumForms(S) : []) {
    const n = out.length;
    push(f.name, replace(e, S!.id, f.node), newHints(), one, sel ? f.node.id : null);
    if (out.length > n && f.conditions) out[n].conditions = [...(out[n].conditions ?? []), ...f.conditions];
  }
  // written out with ⋯: a term more or fewer at either end, back into Σ; a Σ to write out
  for (const f of seriesForms(e, target.id)) push(f.label, f.eq, newHints(), one, f.select ?? null);
  return out;
}

/** the letter factors of the bottoms in `a` that no bottom in `b` still has, as "… ≠ 0" */
function lostBottoms(a: Eq, b: Eq): string[] {
  const factors = (e: Eq) => {
    const out = new Map<string, Node>();
    walk(e, n => {
      if (n.k !== 'frac' || !hasLetters(n.den)) return;
      const f = factorFully(n.den, newHints()) ?? n.den;
      for (const x of f.k === 'mul' ? f.factors : [f]) {
        const base = x.k === 'pow' && x.exp.k === 'num' ? x.base : x;
        if (hasLetters(base) && !neverZero(base)) out.set(key(base), base);
      }
    });
    return out;
  };
  const after = factors(b);
  return [...factors(a)].filter(([k]) => !after.has(k)).map(([, n]) => `${toText(n)} ≠ 0`);
}
const hasLetters = (n: Node) => { let y = false; walk(n, x => { if (x.k === 'sym' && x.name !== 'e' && x.name !== 'π') y = true; }); return y; };

function denominatorLcm(e: Eq): number {
  let L = 1;
  walk(e, n => {
    if (n.k === 'frac' && n.den.k === 'num' && Number.isInteger(n.den.v) && n.den.v > 0) L = (L * n.den.v) / gcd(L, n.den.v);
  });
  return L <= 1e6 ? L : 1;
}


/** ln(ab) → ln a + ln b, ln(a/b) → ln a − ln b, ln(aⁿ) → n·ln a, applied once at the top */
export function logRules(n: Node): Node | null {
  if (n.k !== 'fn' || (n.name !== 'ln' && n.name !== 'log')) {
    if (n.k === 'add' || n.k === 'mul') {
      const ks = n.k === 'add' ? n.terms : n.factors;
      let hit = false;
      const out = ks.map(k => { const r = logRules(k); if (r) hit = true; return r ?? k; });
      return hit ? (n.k === 'add' ? { ...n, terms: out } : { ...n, factors: out }) : null;
    }
    return null;
  }
  const L = (a: Node) => fn(n.name as 'ln' | 'log', a);
  const a = n.arg;
  if (a.k === 'mul') return add(a.factors.map((f, i) => (i === 0 ? fn(n.name as 'ln', f, n.id) : L(f))));
  if (a.k === 'frac') return add([fn(n.name as 'ln', a.num, n.id), negate(L(a.den))]);
  if (a.k === 'pow') return mul([a.exp, fn(n.name as 'ln', a.base, n.id)]);
  if (a.k === 'sqrt') return mul([frac(num(1), num(2)), fn(n.name as 'ln', a.arg, n.id)]);
  return null;
}

/** √a → a^(1/2), 1/aⁿ → a^(−n) */
function asPowers(n: Node): Node | null {
  if (n.k === 'sqrt') return pow(n.arg, frac(num(1), num(2)), n.id);
  if (n.k === 'frac' && n.num.k === 'num' && n.num.v === 1) {
    const d = n.den;
    if (d.k === 'pow' && d.exp.k === 'num') return pow(d.base, num(-d.exp.v, d.exp.id), n.id);
    if (d.k === 'sym') return pow(d, num(-1), n.id);
  }
  return null;
}

/** a^(1/2) → √a, a^(−n) → 1/aⁿ */
function asRoots(n: Node): Node | null {
  if (n.k !== 'pow') return null;
  const e = n.exp;
  if (e.k === 'frac' && e.num.k === 'num' && e.num.v === 1 && e.den.k === 'num' && e.den.v === 2) return sqrt(n.base, n.id);
  if (e.k === 'num' && e.v < 0) return frac(num(1), e.v === -1 ? n.base : pow(n.base, num(-e.v, e.id)), n.id);
  return null;
}

/** f·g′ + f′·g → d/dx(f·g): for each factor of a term, its antiderivative is tried as g */
function productBackwards(n: Node, e: Eq): Node | null {
  if (n.k !== 'add' || n.terms.length !== 2) return null;
  const x = letters(e)?.x ?? symbols(n).find(s => !s.endsWith('′')) ?? 'x';
  const names = symbols(e);
  const dep = names.filter(s => names.includes(s + '′'));
  const sample = (k: number): Env => Object.fromEntries([...names, x].map((s, i) => [s, 0.3 + 0.7 * Math.sin(k * 3.1 + i * 1.7)]));
  const same = (a: Node, b: Node) => [1, 2, 3, 4].every(k => { const p = evaluate(a, sample(k)), q = evaluate(b, sample(k)); return Number.isFinite(p) && Math.abs(p - q) <= 1e-9 * (1 + Math.abs(q)); });
  for (const t of n.terms) {
    const fs = t.k === 'mul' ? t.factors : [t];
    for (let i = 0; i < fs.length; i++) {
      const rest = fs.filter((_, j) => j !== i);
      if (!rest.some(r => dependsOn(r, x, dep))) continue;
      const g = quick(fs[i], x);
      if (!g) continue;
      const P = mul([...rest.map(r => cloneFresh(r)), g.F]);
      const dP = derivative(P, x, dep);
      if (dP && same(dP, n)) return deriv(x, simplify(P, newHints()), dep.length ? dep : undefined);
    }
  }
  return null;
}

/** ∫(f + g) = ∫f + ∫g, and ∫ c·f = c ∫ f (c without the letter) */
function intLinear(I: Extract<Node, { k: 'int' }>): { name: string; node: Node }[] {
  const out: { name: string; node: Node }[] = [];
  const again = (arg: Node) => ({ ...cloneFresh(I), arg });
  const a = I.arg;
  if (a.k === 'add') out.push({ name: 'split the integral', node: add(a.terms.map(t => again(cloneFresh(t)))) });
  const fs = a.k === 'mul' ? a.factors : a.k === 'neg' ? [num(-1), a.arg] : a.k === 'frac' && !dependsOn(a.den, I.v) ? [frac(num(1), a.den), a.num] : [];
  const cs = fs.filter(f => !dependsOn(f, I.v)), vs = fs.filter(f => dependsOn(f, I.v));
  if (cs.length && vs.length) out.push({ name: 'constant out', node: mul([...cs.map(c => cloneFresh(c)), again(vs.length === 1 ? cloneFresh(vs[0]) : mul(vs.map(v => cloneFresh(v))))]) });
  return out;
}

