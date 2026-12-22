// The first step on an equation, when one thing about it decides how it is done. Pure. isolate() asks
// here before it starts gathering and undoing, because gathering first would hide each of these:
//   several waves                    one wave, or a product (trig.ts)
//   √(x + 2√(x − 1))                 the root of a square: √(x − 1) + 1
//   √A + √B = C                      with √A − √B = (A − B)/C added, one root is left
//   log(ln x/3) = 2 log(ln x/5)      the numbers inside the logs come out, so both are ln(ln x)
//   f(f(x)) = x, x^(x³) = 3          the function put into itself (iterates.ts)
//   a sum of tan⁻¹ or sin⁻¹          tan (or cos) of both sides, by the sum formulas
//   a² + b² + c² = ab + bc + ca      a sum of squares that is 0
//   three or more | |, or a stretch  the cases between the places where the bars change sign
//     of answers
import { Node, Eq, Env, num, add, mul, frac, pow, eq, fn, sqrt, evaluate, key, symbols, walk, relOf, children, withChildren } from './ast';
import { negate, fresh } from './terms';
import { newHints } from './simplify';
import { expandAll } from './rewrite';
import { toText } from './print';
import { Checked, checked, introduced, isErr } from './moves';
import { factorFully } from './polytools';
import { denest, hasAnyRoot } from './surds';
import { trigStep, tansApart } from './trig';
import { clearLetterFractions } from './isolate';
import { asSquares } from './squares';
import { barRegions } from './bars';
import { iterated, selfPower } from './iterates';
import { has, isZero, tidy } from './small';

const step = (e: Eq, next: Eq, label: string, extra: { implies?: boolean; conditions?: string[]; factor?: () => number; check?: () => [number, number][]; rule?: string } = {}): Checked | null => {
  const r = checked(e, { eq: next, label, hints: newHints(), factor: () => 1, select: null, ...extra });
  return isErr(r) ? null : r;
};

/** the step (or steps) to start with, or null when nothing here fits */
export function opening(e: Eq, v: string): Checked[] | null {
  if (relOf(e) !== '=') return null;
  const one = iterated(e, v) ?? selfPower(e, v);
  if (one) return [one];
  return waves(e, v) ?? rootsOfSquares(e, v) ?? conjugatePair(e, v) ?? logsApart(e, v) ?? arcs(e, v) ?? squaresAreZero(e, v) ?? bars(e, v);
}

const wavy = (e: Eq) => { let w = false; walk(e, n => { if (n.k === 'fn' && ['sin', 'cos', 'tan'].includes(n.name)) w = true; }); return w; };
/** several waves: written as one, or as a product, with its tangents and bottoms cleared if need be */
function waves(e: Eq, v: string): Checked[] | null {
  if (!wavy(e)) return null;
  const now = trigStep(e, v);
  if (now) return [now];
  const apart = tansApart(e, v), clear = clearLetterFractions(apart?.eq ?? e, v), then = clear && trigStep(clear.eq, v);
  return clear && then ? [...(apart ? [apart] : []), clear, then] : null;
}

/** every root of a square in it opened: √(x + 2√(x − 1)) = √(x − 1) + 1, √(x² − 4x + 4) = |x − 2| */
function rootsOfSquares(e: Eq, v: string): Checked[] | null {
  let first: Node | null = null;
  const open = (n: Node): Node => {
    if (n.k === 'sqrt' && has(n, v)) {
      const plain = hasAnyRoot(n.arg) ? denest(n, newHints()) : null;
      const f = !plain && n.arg.k === 'add' ? factorFully(n.arg, newHints()) : null;
      const made = plain ?? (f?.k === 'pow' && f.exp.k === 'num' && f.exp.v === 2 ? fn('abs', f.base) : null);
      if (made) { first ??= n; return made; }
    }
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(open)) : n;
  };
  const next = open(e) as Eq;
  if (!first) return null;
  const one = step(e, eq(tidy(next.lhs), tidy(next.rhs)), 'each root is the root of a square');
  return one && [one];
}

/* ---------- two roots, and logs of the same thing ---------- */

/** √A + √B = C where the bottoms inside would make squaring long: √A − √B is (A − B)/C, so 2√A = C + (A − B)/C */
function conjugatePair(e: Eq, v: string): Checked[] | null {
  const S = e.lhs.k === 'add' ? e.lhs : e.rhs, C = S === e.lhs ? e.rhs : e.lhs;
  if (S.k !== 'add' || S.terms.length !== 2 || !S.terms.every(t => t.k === 'sqrt' && has(t.arg, v)) || !S.terms.some(t => { let f = false; walk(t, m => { if (m.k === 'frac' && has(m.den, v)) f = true; }); return f; })) return null;
  const [a, b] = S.terms as Extract<Node, { k: 'sqrt' }>[], D = tidy(expandAll(add([fresh(a.arg), negate(fresh(b.arg))]), newHints())), q = tidy(expandAll(tidy(frac(D, fresh(C))), newHints()));
  const next = eq(tidy(mul([num(2), fresh(a)])), tidy(add([fresh(C), q])));
  const val = (n: Node, env: Env) => evaluate(n, env);
  const r = checked(e, {
    eq: next, label: `+ the conjugate: ${toText(a)} − ${toText(b)} = ${toText(q)}`, hints: newHints(), factor: env => (S === e.lhs ? 1 : -1) * (1 - (val(a, env) - val(b, env)) / val(C, env)), select: null, implies: true, conditions: [`${toText(C)} ≠ 0`, 'this can add solutions: check the answers'],
  });
  return isErr(r) ? null : [r];
}

/** ln(u/3) and ln(u/5): the numbers come out of the logs, and what is left in both is ln u */
function logsApart(e: Eq, v: string): Checked[] | null {
  const split = (n: Node): { c: Node; u: Node } => {
    const fs = (m: Node) => (m.k === 'mul' ? m.factors : [m]), top = n.k === 'frac' ? fs(n.num) : fs(n), under = n.k === 'frac' ? fs(n.den) : [];
    const of = (keep: boolean) => { const t = top.filter(x => has(x, v) === keep).map(fresh), b = under.filter(x => has(x, v) === keep).map(fresh), N = t.length > 1 ? mul(t) : t[0] ?? num(1); return tidy(b.length ? frac(N, b.length > 1 ? mul(b) : b[0]) : N); };
    return { c: of(false), u: of(true) };
  };
  const args: Node[] = [];
  walk(e, n => { if (n.k === 'fn' && n.name === 'ln' && has(n.arg, v)) args.push(n.arg); });
  const outer = args.map(split), same = (s: { c: Node; u: Node }) => outer.filter(o => key(o.u) === key(s.u) && key(o.c) !== key(s.c)).length > 0;
  if (!outer.some(o => same(o) && o.u.k !== 'sym')) return null;
  const open = (n: Node): Node => {
    const s = n.k === 'fn' && n.name === 'ln' && has(n.arg, v) ? split(n.arg) : null;
    if (s && same(s) && !(s.c.k === 'num' && s.c.v === 1)) return add([fn('ln', s.u), fn('ln', s.c)]);
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(open)) : n;
  };
  const next = open(e) as Eq, one = step(e, eq(tidy(next.lhs), tidy(next.rhs)), 'log of a product: the numbers come out');
  return one && [one];
}

/* ---------- sums of inverse functions ---------- */

/** a sum of tan⁻¹ (or sin⁻¹, cos⁻¹) terms and numbers: the tan or cos of it, by the sum formulas */
interface Arc { sin: Node; cos: Node; tan: Node | null }
function arcOf(n: Node, v: string): Arc | null {
  if (n.k === 'neg') { const a = arcOf(n.arg, v); return a && { sin: negate(a.sin), cos: a.cos, tan: a.tan && negate(a.tan) }; }
  if (!has(n, v)) return symbols(n).some(s => s !== 'π') ? null : { sin: tidy(fn('sin', fresh(n))), cos: tidy(fn('cos', fresh(n))), tan: tidy(fn('tan', fresh(n))) };
  if (n.k !== 'fn') return null;
  const u = () => fresh(n.arg), other = (sign: 1 | -1) => tidy(sqrt(expandAll(add([num(1), sign > 0 ? pow(tidy(u()), num(2)) : negate(pow(tidy(u()), num(2)))]), newHints())));
  if (n.name === 'atan') return { sin: frac(u(), other(1)), cos: frac(num(1), other(1)), tan: u() };
  if (n.name === 'asin') return { sin: u(), cos: other(-1), tan: null };
  return n.name === 'acos' ? { sin: other(-1), cos: u(), tan: null } : null;
}
function arcs(e: Eq, v: string): Checked[] | null {
  const terms = (n: Node) => (n.k === 'add' ? n.terms : isZero(n) ? [] : [n]);
  const all = [...terms(e.lhs).map(n => ({ n, side: 1 })), ...terms(e.rhs).map(n => ({ n, side: -1 }))];
  const mine = all.filter(t => has(t.n, v)), rest = all.filter(t => !has(t.n, v));
  if (mine.length < 2 || mine.length > 3 || !mine.every(t => arcOf(t.n, v)) || (mine.length === 3 && rest.length > 1)) return null;
  const signed = (t: { n: Node; side: number }, s: number) => (t.side === s ? fresh(t.n) : negate(fresh(t.n)));
  const sum = (ns: Node[]) => tidy(ns.length > 1 ? add(ns) : ns[0] ?? num(0));
  // two of them on the left, and the third (if there is one) goes over to the number; sin⁻¹(x) = cos⁻¹(2x)
  // stays as it is
  const facing = mine.length === 2 && !rest.length && mine[0].side !== mine[1].side;
  const left = mine.slice(0, facing ? 1 : 2).map(t => signed(t, 1)), right = [...rest, ...mine.slice(facing ? 1 : 2)].map(t => signed(t, -1));
  if (right.length > 2) return null;
  const all2 = [...left, ...right].map(n => arcOf(n, v)!);
  const tans = all2.every(a => a.tan && Number.isFinite(evaluate(a.tan, { [v]: 0.1 })) && Math.abs(evaluate(a.tan, { [v]: 0.1 })) < 1e9);
  const f = tans ? 'tan' : 'cos';
  const both = eq(fn(f, sum(left)), fn(f, sum(right)));
  const of = (ns: Node[]): Node => {
    const [a, b] = ns.map(n => arcOf(n, v)!);
    if (!b) return a ? fresh(tans ? a.tan! : a.cos) : num(tans ? 0 : 1);
    return tans ? frac(add([fresh(a.tan!), fresh(b.tan!)]), add([num(1), negate(mul([fresh(a.tan!), fresh(b.tan!)]))]))
      : add([mul([fresh(a.cos), fresh(b.cos)]), negate(mul([fresh(a.sin), fresh(b.sin)]))]);
  };
  const plain = eq(tidy(of(left)), tidy(of(right)));
  const g = f === 'tan' ? Math.tan : Math.cos;
  const wrap = checked(e, {
    eq: both, label: `${f} both sides`, hints: newHints(), factor: () => 1, select: null, implies: true, conditions: ['this can add solutions: check the answers'],
    check: env => [[evaluate(both.lhs, env), g(evaluate(sum(left), env))], [evaluate(both.rhs, env), g(evaluate(sum(right), env))]],
  });
  if (isErr(wrap)) return null;
  const then = step(wrap.eq, plain, facing ? `${f} of an inverse: draw the triangle` : `${f} of a sum`);
  return then && [wrap, then];
}

/* ---------- squares that add up to 0 ---------- */

function squaresAreZero(e: Eq, v: string): Checked[] | null {
  const zero = tidy(isZero(e.rhs) ? fresh(e.lhs) : add([fresh(e.lhs), negate(fresh(e.rhs))]));
  // a polynomial in one letter factors, or is a quadratic; this is for 4ˣ + 9ˣ + 25ˣ and the like
  let powers = false;
  walk(zero, n => { if (n.k === 'pow' && !has(n.base, v) && has(n.exp, v)) powers = true; });
  const S = powers ? asSquares(zero) : null;
  if (!S) return null;
  const shown = step(e, eq(S, num(0)), 'as a sum of squares');
  const inside: Node[] = [];
  walk(S, n => { if (n.k === 'pow' && n.exp.k === 'num' && n.exp.v === 2 && n.base.k === 'add') inside.push(n.base); });
  if (!shown || !inside.length) return null;
  const [a, b] = (inside[0] as Extract<Node, { k: 'add' }>).terms;
  const each = checked(shown.eq, { eq: eq(fresh(a), tidy(negate(fresh(b)))), label: 'squares add up to 0 only when each one is 0', hints: newHints(), factor: () => 1, select: null, implies: true, conditions: ['the other squares have to be 0 too: check the answers'], check: env => [[evaluate(S, env), evaluate(shown.eq.lhs, env)]] });
  return isErr(each) ? null : [shown, each];
}

/* ---------- several bars ---------- */

function bars(e: Eq, v: string): Checked[] | null {
  const found = barRegions(e, v);
  return found && [introduced({ eq: e, label: found.label, hints: newHints(), factor: () => 1, select: null, answer: found.text, points: found.points, rule: 'cases by sign' }, 'an answer')];
}
