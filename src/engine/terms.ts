// Sign handling and the coefficient × monomial view of a term.
import { oriented } from './vectors';
import { aVector, setApart, Node, Mul, num, neg, mul, frac, key, newId, allIds, cloneFresh, walk } from './ast';

/** a copy written anew: its own ids, and no memory of the pieces it came from */
export const fresh = <T extends Node>(n: T): T => { const c = cloneFresh(n); walk(c, m => { m.from = undefined; }); return c; };

export const gcd = (a: number, b: number): number => {
  a = Math.abs(a); b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};

/** Rational number p/q, q > 0, reduced. */
export interface Rat { p: number; q: number }
export const rat = (p: number, q = 1): Rat => {
  if (q < 0) { p = -p; q = -q; }
  const g = gcd(p, q) || 1;
  return { p: p / g === 0 ? 0 : p / g, q: q / g };
};
export const rmul = (a: Rat, b: Rat) => rat(a.p * b.p, a.q * b.q);
export const radd = (a: Rat, b: Rat) => rat(a.p * b.q + b.p * a.q, a.q * b.q);
export const rdiv = (a: Rat, b: Rat) => rat(a.p * b.q, a.q * b.p);
export const safe = (n: number) => Number.isSafeInteger(n) && Math.abs(n) < 1e12;

/** The numeric coefficient factor of a product, if it has one in front. */
export const coefOf = (n: Node) => (n.k === 'mul' && n.factors[0]?.k === 'num' ? n.factors[0] : null);

export function isNeg(n: Node): boolean {
  switch (n.k) {
    case 'num': return n.v < 0;
    case 'neg': return true;
    case 'mul': { const c = coefOf(n); return !!c && c.v < 0; }
    case 'frac': return isNeg(n.num);
    default: return false;
  }
}

/** -n, keeping ids wherever the sign can live inside an existing node. */
export function negate(n: Node): Node {
  switch (n.k) {
    case 'num': return num(-n.v, n.id);
    case 'neg': return n.arg;
    case 'mul': {
      const c = coefOf(n);
      if (c) return { ...n, factors: [num(-c.v, c.id), ...n.factors.slice(1)] };
      return neg(n);
    }
    // over a line the minus stays in front, a − (x − 6)/b, rather than turning every sign on top (one it frees goes: −(−x − 6)/b)
    case 'frac': return { ...n, num: n.num.k === 'add' && !isNeg(n.num.terms[0]) ? neg(n.num) : negate(n.num) };
    case 'add': return { ...n, terms: n.terms.map(negate) };
    default: return neg(n);
  }
}

/** |n| for display: the sign is drawn separately by whoever holds the term. */
export function absOf(n: Node): Node {
  return isNeg(n) ? negate(n) : n;
}

/** Id that owns the +/− glyph in front of a term, stable across negation. */
export function signKey(n: Node): string {
  return n.k === 'neg' ? signKey(n.arg) : n.id;
}

/** turn: −1 where mkey has its cross product the other way round (𝐯 × 𝐮 under 𝐮 × 𝐯) */
export interface TermInfo { coef: Rat; mono: Node[]; mkey: string; turn: 1 | -1 }

/** a factor's key, the same for 𝐚·𝐜 and 𝐜·𝐚, and for 1/(xy) and 1/(yx) */
export const alike = (f: Node): string => (f.k === 'mul' ? f.factors.map(key).sort().join('*') : f.k === 'frac' ? `${alike(f.num)}/${alike(f.den)}` : key(f));

/** View a term as coefficient × monomial (the non-numeric factors). */
export function termInfo(n: Node): TermInfo {
  let coef = rat(1);
  const mono: Node[] = [];
  const visit = (m: Node) => {
    if (m.k === 'num') coef = rmul(coef, rat(m.v));
    else if (m.k === 'neg') { coef = rmul(coef, rat(-1)); visit(m.arg); }
    // (a dot product beside a vector is one factor: (𝐚·𝐜)𝐛 is not (𝐚·𝐛)𝐜)
    else if (m.k === 'mul') m.factors.forEach(f => (f.k === 'mul' && setApart(f, m.factors) ? mono.push(f) : visit(f)));
    else if (m.k === 'frac' && m.den.k === 'num' && m.den.v !== 0) { visit(m.num); coef = rdiv(coef, rat(m.den.v)); }
    else if (m.k === 'frac') {
      // a number on top of a fraction with letters below is the coefficient: −1/k is −1 × 1/k, so it
      // meets 1/k as a like term
      const top = termInfo(m.num);
      if (top.coef.p === top.coef.q || !Number.isFinite(top.coef.p)) { mono.push(m); return; }
      coef = rmul(coef, top.coef);
      mono.push({ ...m, num: top.mono.length === 0 ? num(1, m.num.id) : top.mono.length === 1 ? top.mono[0] : mul(top.mono, m.num.id) });
    }
    else mono.push(m);
  };
  visit(n);
  return { coef, mono, ...(oriented(mono) ?? { mkey: mono.map(alike).sort().join('·'), turn: 1 }) };
}

/** a term with every whole power of a product in it opened: 3(2x)² as 3 · 4x². Itself when there is none */
export function powersOut(n: Node): Node {
  if (n.k === 'pow') return powerOut(n) ?? n;
  if (n.k === 'neg') { const arg = powersOut(n.arg); return arg === n.arg ? n : { ...n, arg }; }
  if (n.k === 'mul') { const factors = n.factors.map(powersOut); return factors.some((f, i) => f !== n.factors[i]) ? { ...n, factors: factors.flatMap(f => (f.k === 'mul' && !n.factors.includes(f) ? f.factors : [f])) } : n; }
  if (n.k === 'frac') { const top = powersOut(n.num), under = powersOut(n.den); return top === n.num && under === n.den ? n : { ...n, num: top, den: under }; }
  return n;
}

/** a whole power taken to each piece of a product: (2x)² as 4x², (x/2)³ as x³/8, (ab)² as a²b². Null when there is only one */
function powerOut(n: Node): Node | null {
  if (n.k !== 'pow' || n.exp.k !== 'num' || !Number.isInteger(n.exp.v) || n.exp.v < 2 || n.exp.v > 12) return null;
  const { coef, mono } = termInfo(n.base), k = n.exp.v, p = coef.p ** k, q = coef.q ** k;
  if (!mono.length || (Math.abs(coef.p) === 1 && coef.q === 1 && mono.length < 2) || !safe(p) || !safe(q) || mono.some(aVector)) return null;
  const to = (f: Node, i: number): Node => (f.k === 'pow' && f.exp.k === 'num' ? { ...f, exp: num(f.exp.v * k, f.exp.id) } : { k: 'pow', id: i ? newId() : n.id, base: f, exp: i ? num(k) : n.exp });
  return buildTerm({ p, q }, mono.map(to), n.base);
}

/** Build coef × mono, reusing the ids of `hint` (the term this result replaces) so it animates as the same object. */
export function buildTerm(coef: Rat, mono: Node[], hint: Node): Node {
  const used = new Set(mono.flatMap(allIds));
  const own = (id: string) => (used.has(id) ? newId() : id);
  const h = hint.k === 'neg' ? hint.arg : hint;
  if (coef.q !== 1) {
    const fr = h.k === 'frac' ? h : null;
    const numPart = buildTerm(rat(coef.p), mono, fr ? fr.num : h);
    const denId = fr && fr.den.k === 'num' ? own(fr.den.id) : newId();
    return frac(numPart, num(coef.q, denId), fr ? own(fr.id) : newId());
  }
  const base = h.k === 'frac' ? h.num : h;
  const c = coefOf(base) ?? (base.k === 'num' ? base : null);
  const mulId = base.k === 'mul' ? own(base.id) : newId();
  const coefId = c ? own(c.id) : newId();
  if (mono.length === 0) return num(coef.p, c ? own(c.id) : own(base.id));
  if (coef.p === 1) return mono.length === 1 ? mono[0] : mul(mono, mulId);
  if (coef.p === -1 && mono.length === 1 && !c) return neg(mono[0], hint.k === 'neg' ? own(hint.id) : newId());
  return mul([num(coef.p, coefId), ...mono], mulId) as Mul;
}
