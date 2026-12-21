// Cubics with no nice root, the way they are done by hand. Pure. Everything goes on one side, the
// cube is completed so the square term is gone, and then:
//   (x + s)³ = c                     it was a cube all along
//   three real roots                 x + s = m cos u, and 4cos³u − 3cos u is cos 3u
//   one real root                    x + s = w − p/(3w), which leaves a quadratic in w³
// Each line is a step a person can check, and the last one splits into cases or is the answer.
import { Node, Eq, num, sym, add, mul, frac, pow, eq, fn, sqrt, evaluate, key, Env } from './ast';
import { Rat, rat, radd, rmul, rdiv, negate, fresh } from './terms';
import { polyOf, expandAll } from './rewrite';
import { simplify, newHints } from './simplify';
import { toText } from './print';
import { Checked, MoveOk, checked, isErr } from './moves';
import { freeLetter } from './hidden';

const tidy = (n: Node) => simplify(n, newHints());
const value = (r: Rat) => r.p / r.q;
const written = (r: Rat): Node => (r.q === 1 ? num(r.p) : frac(num(r.p), num(r.q)));
const third = (n: Node) => pow(n, frac(num(1), num(3)));
const plus = (terms: Node[]) => { const ts = terms.filter(n => !(n.k === 'num' && n.v === 0)); return ts.length > 1 ? add(ts) : ts[0] ?? num(0); };

/** the steps for a cubic in v, or null when e isn't one with fractions for coefficients */
export function cubicSteps(e: Eq, v: string): Checked[] | null {
  const P = polyOf(expandAll(add([fresh(e.lhs), negate(fresh(e.rhs))]), newHints()));
  if (!P || P.v !== v || P.c.length !== 4) return null;
  const [d, c, b, a] = P.c;
  // (x + s)³ + p(x + s) + q
  const s = rdiv(b, rmul(rat(3), a)), s2 = rmul(s, s);
  const p = radd(rdiv(c, a), rmul(rat(-3), s2));
  const q = radd(rdiv(d, a), radd(rmul(rat(-1), rmul(s, rdiv(c, a))), rmul(rat(2), rmul(s2, s))));
  const y = () => plus([sym(v), written(s)]);
  const steps: Checked[] = [];
  let cur = e;
  const take = (r: Omit<MoveOk, 'hints' | 'factor'> & { factor?: MoveOk['factor'] }): boolean => {
    const k = checked(cur, { hints: newHints(), factor: () => 1, select: null, ...r });
    if (isErr(k)) return false;
    steps.push(k); cur = k.eq;
    return true;
  };
  const cube = p.p === 0
    ? eq(pow(y(), num(3)), written(rmul(rat(-1), q)))
    : eq(plus([pow(y(), num(3)), tidy(mul([written(p), y()]))]), written(rmul(rat(-1), q)));
  const shown = tidy(cube) as Eq;
  if (key(shown) !== key(e) && !take({ eq: shown, label: s.p ? 'complete the cube' : `the ${v}³ on its own`, factor: () => 1 / value(a) })) return null;
  if (p.p === 0) return steps;
  const D = radd(rdiv(rmul(q, q), rat(4)), rdiv(rmul(p, rmul(p, p)), rat(27)));
  return (D.p < 0 ? byCosine : byCubeRoots)({ v, y, p, q, D, take }) ? steps : null;
}

interface Depressed {
  v: string;
  /** the letter with its shift, x + s */
  y: () => Node;
  p: Rat; q: Rat; D: Rat;
  take: (r: Omit<MoveOk, 'hints' | 'factor'> & { factor?: MoveOk['factor'] }) => boolean;
}

/** y³ + py + q = 0 with three real roots: y = m cos u for m = 2√(−p/3) makes it cos 3u = 3q/(pm) */
function byCosine({ v, y, p, q, take }: Depressed): boolean {
  const u = freeLetter(eq(y(), num(0)), ['t']);
  const m = tidy(mul([num(2), sqrt(written(rmul(rat(-1, 3), p)))]));
  const c = tidy(frac(written(rmul(rat(3), q)), mul([written(p), fresh(m)])));
  const inside = tidy(frac(y(), fresh(m)));
  const M = evaluate(m, {});
  const cosu = () => fn('cos', sym(u)), ties = { [u]: fn('acos', fresh(inside)) };
  const three = eq(add([mul([num(4), pow(cosu(), num(3))]), negate(mul([num(3), cosu()]))]), c);
  return take({ eq: three, label: `let ${toText(y())} = ${toText(mul([fresh(m), cosu()]))}`, factor: () => 4 / M ** 3, ties, rule: 'name it' })
    && take({ eq: eq(fn('cos', mul([num(3), sym(u)])), fresh(c)), label: 'triple angle: 4cos³ − 3cos = cos 3u', rule: 'triple angle' })
    && take({ eq: eq(fn('cos', mul([num(3), fn('acos', fresh(inside))])), fresh(c)), label: `put ${v} back: ${u} = ${toText(ties[u])}`, ties, rule: 'sub in' });
}

/** y³ + py + q = 0 with one real root: y = w − p/(3w) leaves w⁶ + qw³ − p³/27 = 0 */
function byCubeRoots({ v, y, p, q, D, take }: Depressed): boolean {
  const w = freeLetter(eq(y(), num(0)), ['t', 'u']);
  const W = () => sym(w), w3 = () => pow(W(), num(3)), t = value(p) / 3;
  const back = frac(written(rmul(rat(-1, 3), p)), W());
  // the w a value of y comes from: the larger root of w² − yw − p/3 = 0
  const ties = { [w]: frac(add([y(), sqrt(add([pow(y(), num(2)), written(rmul(rat(4, 3), p))]))]), num(2)) };
  const half = rmul(rat(-1, 2), q), side = tidy(sqrt(written(D)));
  const parts = [tidy(add([written(half), side])), tidy(add([written(half), negate(fresh(side))]))];
  const roots = parts.map(n => { const x = evaluate(n, {}); return x < 0 ? negate(third(tidy(negate(fresh(n))))) : third(fresh(n)); });
  const cubed = rdiv(rmul(p, rmul(p, p)), rat(27));
  const put = tidy(eq(add([w3(), negate(frac(written(cubed), w3()))]), written(rmul(rat(-1), q)))) as Eq;
  const square = eq(pow(tidy(add([w3(), written(rmul(rat(-1), half))])), num(2)), written(D));
  const answer = eq(y(), plus(roots));
  const cubic = (x: number, env: Env) => evaluate(y(), { ...env, [v]: x }) ** 3 + 3 * t * evaluate(y(), { ...env, [v]: x }) + value(q);
  const found = evaluate(plus(roots), {}) - evaluate(y(), { [v]: 0 });
  return take({ eq: put, label: `let ${toText(y())} = ${toText(tidy(add([W(), back])))}`, ties, rule: 'name it' })
    && take({ eq: square, label: `× ${toText(w3())}: a quadratic in ${toText(w3())}`, factor: env => env[w] ** 3, rule: 'complete the square' })
    && take({ eq: answer, label: `∛ of each root, added`, check: env => [[cubic(found, env), 0]], rule: 'cubic formula' });
}

/** cos(3 cos⁻¹(g)) = c: 3u runs from 0 to 3π, so it is one of three angles. The factors 4(g − cos u₁)
 *  (g − cos u₂)(g − cos u₃) are what the cosine is, for any whole number in place of 3 */
export function angleCases(e: Eq): { eqs: Eq[]; check: (env: Env) => [number, number][] } | null {
  const S = e.lhs;
  if (S.k !== 'fn' || S.name !== 'cos' || S.arg.k !== 'mul' || S.arg.factors.length !== 2) return null;
  const [n, A] = S.arg.factors;
  if (n.k !== 'num' || n.v < 2 || n.v > 12 || A.k !== 'fn' || A.name !== 'acos') return null;
  const c = evaluate(e.rhs, {});
  if (!(Math.abs(c) < 1)) return null;
  const first = tidy(fn('acos', fresh(e.rhs)));
  const angles: Node[] = [];
  for (let k = 0; k < n.v; k++) {
    // u₁, 2π − u₁, 2π + u₁, 4π − u₁, …
    const turns = 2 * Math.ceil(k / 2), full = turns ? mul([num(turns), sym('π')]) : null;
    const angle = k % 2 ? add([full!, negate(fresh(first))]) : full ? add([full, fresh(first)]) : fresh(first);
    angles.push(tidy(frac(angle, fresh(n))));
  }
  const eqs = angles.map(a => eq(fresh(A), a)), g = A.arg;
  return { eqs, check: env => [[2 ** (n.v - 1) * angles.reduce((m, a) => m * (evaluate(g, env) - Math.cos(evaluate(a, {}))), 1), evaluate(S, env) - c]] };
}
