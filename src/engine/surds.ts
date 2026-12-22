// Roots: out from inside each other (denest), off the bottom of a fraction (rationalize) or down from
// its top, and the exact value of a number made of them. Pure.
import { Node, Frac, Eq, num, add, mul, frac, pow, fn, sqrt, evaluate, symbols, walk, key, children, withChildren, cloneFresh } from './ast';
import { Rat, rat, rmul, radd, rdiv, negate, isNeg } from './terms';
import { simplify, newHints, Hints } from './simplify';
import { expandAll } from './rewrite';
import { factorFully } from './polytools';
import { Checked, checked, isErr } from './moves';

const hints = newHints;
const tidy = (n: Node) => simplify(n, newHints());
/** multiplied out, with u^(1/2) as √u and √2·√3 as √6, so that like roots meet */
const spread = (n: Node): Node => {
  const join = (m: Node): Node => {
    const ks = children(m), k = ks.length ? withChildren(m, ks.map(join)) : m;
    if (k.k === 'pow' && k.exp.k === 'frac' && k.exp.num.k === 'num' && k.exp.num.v === 1 && k.exp.den.k === 'num' && k.exp.den.v === 2) return sqrt(k.base);
    const rs = k.k === 'mul' ? k.factors.filter(f => f.k === 'sqrt' && f.arg.k === 'num') as Extract<Node, { k: 'sqrt' }>[] : [];
    return k.k === 'mul' && rs.length > 1 ? mul([...k.factors.filter(f => !rs.includes(f as typeof rs[0])), sqrt(num(rs.reduce((p, r) => p * (r.arg as { v: number }).v, 1)))]) : k;
  };
  return tidy(expandAll(tidy(join(expandAll(tidy(n), newHints()))), newHints()));
};
const written = (r: Rat): Node => (r.q === 1 ? num(r.p) : frac(num(r.p), num(r.q)));

/** is there a root anywhere in it? */
export const hasAnyRoot = (n: Node) => { let f = false; walk(n, m => { if (m.k === 'sqrt' || (m.k === 'pow' && m.exp.k === 'num' && !Number.isInteger(m.exp.v))) f = true; }); return f; };
/** √u, c√u or −√u; and u^(1/4) and the like, which squaring brings closer to u */
const hasSqrt = (n: Node): boolean => n.k === 'sqrt' || (n.k === 'mul' && n.factors.some(hasSqrt)) || (n.k === 'neg' && hasSqrt(n.arg));
const evenRoot = (n: Node): number => (n.k === 'sqrt' ? 2 : n.k === 'pow' && n.exp.k === 'frac' && n.exp.den.k === 'num' && n.exp.den.v % 2 === 0 ? n.exp.den.v : n.k === 'neg' ? evenRoot(n.arg) : n.k === 'mul' ? Math.max(...n.factors.map(evenRoot)) : 0);

/* ---------- off the bottom ---------- */

/** a/√b → a√b/b, a/(c + √d) → a(c − √d)/(c² − d). A bottom with more roots in it (√2 + √3 + √5, or
 *  (√n + √(n + 1))(∜n + ∜(n + 1))) takes one conjugate after another until none is left */
export function rationalize(n: Node): Node | null {
  const first = oneConjugate(n);
  if (!first || first.k !== 'frac') return first;
  let cur: Node = first, left = roots(first.den);
  for (let i = 0; i < 4 && left; i++) {
    const neat = spread(cur), next = neat.k === 'frac' ? oneConjugate(neat) : null;
    if (!next || next.k !== 'frac') return neat.k === 'frac' && roots(neat.den) ? first : neat;
    cur = next; left = roots(next.den);
  }
  return left ? first : cur === first ? first : spread(cur);
}
const roots = (n: Node): number => { let k = 0; walk(n, m => { if (evenRoot(m)) k++; }); return k; };

function oneConjugate(n: Node): Node | null {
  if (n.k !== 'frac') return null;
  const F = n as Frac, d = F.den, h = hints();
  const times = (by: Node) => (F.num.k === 'num' && F.num.v === 1 ? by : mul([F.num, by]));
  // the sum with the highest root in it, alone or beside other factors
  const sums = (d.k === 'mul' ? d.factors : [d]).filter(f => f.k === 'add' && f.terms.some(evenRoot)) as Extract<Node, { k: 'add' }>[];
  const S = sums.sort((a, b) => Math.max(...b.terms.map(evenRoot)) - Math.max(...a.terms.map(evenRoot)))[0];
  if (S && (d.k === 'add' ? S.terms.length <= 4 : S.terms.length === 2)) {
    // the last root changes sign; with two terms, the first one (√a + b becomes b − √a either way)
    const at = S.terms.length === 2 ? S.terms.findIndex(evenRoot) : S.terms.reduce((j, t, i) => (evenRoot(t) ? i : j), 0);
    const conj = add(S.terms.map((t, j) => (j === at ? negate(cloneFresh(t)) : cloneFresh(t)))), rest = d.k === 'mul' ? d.factors.filter(f => f !== S) : [];
    const whole = spread(mul([cloneFresh(S), cloneFresh(conj)]));
    return frac(times(conj), rest.length ? spread(mul([...rest.map(cloneFresh), whole])) : whole, F.id);
  }
  const r = d.k === 'sqrt' ? d : d.k === 'mul' ? d.factors.find(f => f.k === 'sqrt') : null;
  if (r?.k !== 'sqrt') return null;
  const rest = d.k === 'mul' ? d.factors.filter(f => f !== r) : [];
  return frac(simplify(mul([F.num, sqrt(cloneFresh(r.arg))]), h), rest.length ? mul([...rest, r.arg]) : r.arg, F.id);
}

/** the top's root moved to the bottom: (√(x + 1) − 1)/x → x/(x(√(x + 1) + 1)), and on its own
 *  √(x² + x) − x → (x² + x − x²)/(√(x² + x) + x): times the conjugate over itself */
export function rationalizeTop(n: Node): Node | null {
  const top = n.k === 'frac' ? n.num : n, bot = n.k === 'frac' ? n.den : null;
  // ∛A − B → (A − B³)/(∛A² + B∛A + B²): a³ − b³ = (a − b)(a² + ab + b²)
  if (top.k === 'add' && top.terms.length === 2) {
    const third = (m: Node) => m.k === 'pow' && m.exp.k === 'frac' && m.exp.num.k === 'num' && m.exp.num.v === 1 && m.exp.den.k === 'num' && m.exp.den.v === 3;
    const [p, q] = top.terms, minus = isNeg(q), q0 = minus ? negate(cloneFresh(q)) : cloneFresh(q);
    if ((third(p) || third(q0)) && !isNeg(p)) {
      const h = hints(), cube = (m: Node) => (third(m) ? cloneFresh((m as Extract<Node, { k: 'pow' }>).base) : simplify(pow(cloneFresh(m), num(3)), h));
      const sq = (m: Node) => (third(m) ? pow(cloneFresh((m as Extract<Node, { k: 'pow' }>).base), frac(num(2), num(3))) : simplify(pow(cloneFresh(m), num(2)), h));
      const ab = mul(third(q0) && !third(p) ? [cloneFresh(p), cloneFresh(q0)] : [cloneFresh(q0), cloneFresh(p)]);
      const conj = add([sq(p), minus ? ab : negate(ab), sq(q0)]);
      const t = simplify(expandAll(add([cube(p), minus ? negate(cube(q0)) : cube(q0)]), h), h);
      return frac(t, bot ? mul([cloneFresh(bot), conj]) : conj, n.k === 'frac' ? n.id : undefined);
    }
  }
  if (top.k !== 'add' || top.terms.length !== 2 || !top.terms.some(hasSqrt)) return null;
  const h = hints();
  const i = top.terms.findIndex(hasSqrt);
  const conj = add(top.terms.map((t, j) => (j === i ? cloneFresh(t) : negate(cloneFresh(t)))));
  const newTop = simplify(expandAll(mul([cloneFresh(top), cloneFresh(conj)]), h), h);
  return frac(newTop, bot ? mul([cloneFresh(bot), conj]) : conj, n.k === 'frac' ? n.id : undefined);
}

/* ---------- roots inside roots ---------- */

/** √(a ± √b) = √x ± √y with x + y = a, 4xy = b: when a² − b is a perfect square (√(n + √(n² − 1))
 *  = √((n + 1)/2) + √((n − 1)/2), √(3 + 2√2) = √2 + 1) */
export function denest(n: Node, h: Hints): Node | null {
  if (n.k === 'pow') return denestPower(n);
  if (n.k !== 'sqrt' || n.arg.k !== 'add') return null;
  const rootOf = (t: Node): { c: Node; b: Node; sign: 1 | -1 } | null => {
    const neg_ = t.k === 'neg' ? t.arg : null;
    const u = neg_ ?? t;
    const sign: 1 | -1 = neg_ ? -1 : 1;
    if (u.k === 'sqrt') return { c: num(1), b: u.arg, sign };
    if (u.k === 'mul') {
      const r = u.factors.filter(f => f.k === 'sqrt');
      if (r.length !== 1) return null;
      const rest = u.factors.filter(f => f !== r[0]);
      const c = rest.length === 1 ? rest[0] : mul(rest.map(cloneFresh));
      if (c.k === 'num' && c.v < 0) return { c: num(-c.v), b: (r[0] as Extract<Node, { k: 'sqrt' }>).arg, sign: (-sign) as 1 | -1 };
      return { c, b: (r[0] as Extract<Node, { k: 'sqrt' }>).arg, sign };
    }
    return null;
  };
  // the last root in it is √b; everything else is a
  const at = n.arg.terms.map(rootOf).reduce((j, x, i) => (x ? i : j), -1);
  if (at < 0) return null;
  const r = rootOf(n.arg.terms[at])!, others = n.arg.terms.filter((_, i) => i !== at);
  const A = others.length === 1 ? others[0] : add(others.map(cloneFresh));
  if (hasAnyRoot(A)) return null;
  const B = mul([pow(cloneFresh(r.c), num(2)), cloneFresh(r.b)]);
  const D = simplify(expandAll(add([pow(cloneFresh(A), num(2)), negate(B)]), h), h);
  const plain = simplify(sqrt(D), h), f = hasAnyRoot(plain) ? factorFully(D, newHints()) : null;
  const s = f ? simplify(sqrt(f), h) : plain;
  if (hasAnyRoot(s)) return null;
  // √(x² − 4x + 4) is |x − 2|: either sign gives the same two roots, only their order is open
  const open = s.k === 'fn' && s.name === 'abs', S = open ? s.arg : s;
  const x = simplify(frac(add([cloneFresh(A), cloneFresh(S)]), num(2)), h), y = simplify(frac(add([cloneFresh(A), negate(cloneFresh(S))]), num(2)), h);
  const sx = simplify(sqrt(x), h), sy = simplify(sqrt(y), h);
  // the root of the letter leads: √(x − 1) + 1
  const [p, q] = symbols(sx).length || !symbols(sy).length ? [sx, sy] : [sy, sx];
  if (r.sign > 0) return add([p, q]);
  return open ? fn('abs', add([p, negate(q)])) : add([sx, negate(sy)]);
}

/** a + b√c with fractions for a and b, read off a number */
function surdOf(n: Node): { a: Rat; b: Rat; c: number } | null {
  let a = rat(0), b = rat(0), c = 0;
  const s = spread(n);
  for (const t of s.k === 'add' ? s.terms : [s]) {
    let k = rat(1), root = 0;
    const read = (m: Node): boolean => {
      if (m.k === 'num') { k = rmul(k, rat(m.v)); return Number.isSafeInteger(m.v); }
      if (m.k === 'neg') { k = rmul(k, rat(-1)); return read(m.arg); }
      if (m.k === 'frac' && m.den.k === 'num') { k = rdiv(k, rat(m.den.v)); return Number.isSafeInteger(m.den.v) && read(m.num); }
      if (m.k === 'mul') return m.factors.every(read);
      if (m.k !== 'sqrt' || m.arg.k !== 'num' || root) return false;
      root = m.arg.v;
      return Number.isSafeInteger(root);
    };
    if (!read(t) || (root && c && root !== c)) return null;
    if (root) { b = radd(b, k); c = root; } else a = radd(a, k);
  }
  return b.p ? { a, b, c } : null;
}

/** ∛(26 + 15√3) = 2 + √3: the root and the root of 26 − 15√3 add up to twice its whole part. Any order of
 *  root, and a power of one: (52 + 6√43)^(3/2) = (3 + √43)³. Checked by raising it back, exactly */
function denestPower(n: Extract<Node, { k: 'pow' }>): Node | null {
  if (n.exp.k !== 'frac' || n.exp.num.k !== 'num' || n.exp.den.k !== 'num' || symbols(n.base).length) return null;
  const k = n.exp.den.v, up = n.exp.num.v, S = surdOf(n.base);
  if (!S || !(k > 1 && k < 12)) return null;
  const R = Math.sqrt(S.c), at = (sign: number) => S.a.p / S.a.q + (sign * R * S.b.p) / S.b.q, root = (x: number) => (x < 0 && k % 2 ? -((-x) ** (1 / k)) : x ** (1 / k));
  const x = root(at(1)), y = root(at(-1)), near = (z: number): Rat | null => { for (const q of [1, 2, 3, 4, 6]) if (Math.abs(z * q - Math.round(z * q)) < 1e-9 * (1 + Math.abs(z))) return rat(Math.round(z * q), q); return null; };
  for (const other of k % 2 ? [y] : [y, -y]) {
    const p = near((x + other) / 2), q = near((x - other) / (2 * R));
    if (!p || !q || !q.p) continue;
    let A = p, B = q;
    for (let i = 1; i < k; i++) [A, B] = [radd(rmul(A, p), rmul(rmul(B, q), rat(S.c))), radd(rmul(A, q), rmul(B, p))];
    if (A.p * S.a.q !== S.a.p * A.q || B.p * S.b.q !== S.b.p * B.q) continue;
    const one = tidy(add([written(p), mul([written(q), sqrt(num(S.c))])]));
    return up === 1 ? one : pow(one, num(up));
  }
  return null;
}

/* ---------- a number made of roots, exactly ---------- */

/** every root inside a root opened, then multiplied out: ∛(2 + √5) + ∛(2 − √5) = 1 */
export function exactRootSteps(e: Eq): Checked[] | null {
  if (symbols(e).some(s => s !== 'π' && s !== 'e') || !hasAnyRoot(e)) return null;
  let opened = 0;
  const open = (n: Node): Node => {
    const d = n.k === 'sqrt' || n.k === 'pow' ? denest(n, newHints()) : null;
    if (d) { opened++; return d; }
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(open)) : n;
  };
  const steps: Checked[] = [];
  const take = (lhs: Node, label: string) => {
    const from = steps.length ? steps[steps.length - 1].eq : e;
    if (key(lhs) === key(from.lhs)) return;
    const r = checked(from, { eq: { ...from, lhs }, label, hints: newHints(), factor: () => 1, select: null, rule: 'roots' });
    if (!isErr(r)) steps.push(r);
  };
  const next = open(e.lhs), flat = () => (steps.length ? steps[steps.length - 1].eq.lhs : e.lhs);
  if (opened) take(next, 'each root inside a root opened');
  const r = flat().k === 'frac' ? rationalize(flat()) : null;
  if (r) take(tidy(r), 'no roots on the bottom: × the conjugate');
  const s = spread(flat());
  if (steps.length && Math.abs(evaluate(s, {}) - evaluate(e.lhs, {})) < 1e-7 * (1 + Math.abs(evaluate(s, {})))) take(s, 'multiply out');
  return steps.length ? steps : null;
}
