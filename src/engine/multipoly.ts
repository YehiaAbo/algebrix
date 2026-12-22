// Polynomials in several letters, exactly: whole-number coefficients of any size, division, the
// greatest common factor, and factoring (a³ + b³ + c³ − 3abc, x⁴ + 4y⁴, (b − a)(c − a)(c − b)).
// A piece that is not a polynomial (√2, sin x, e^x) counts as a letter of its own, so the same
// tools tidy fractions with those in them. Pure: no DOM.
import { Node, num, sym, add, mul, frac, pow, key, cloneFresh, isMatrix, isVector, isDiff } from './ast';
import { negate, isNeg } from './terms';

/** exponents joined by commas → coefficient */
export type Poly = Map<string, bigint>;
type P = Poly;
/** the letters (and opaque pieces, by key) an exponent list counts, in order */
export interface Space { names: string[]; atoms: Map<string, Node> }

const abs = (a: bigint) => (a < 0n ? -a : a);
export const gcdInt = (a: bigint, b: bigint): bigint => (b ? gcdInt(b, a % b) : abs(a));
export const exps = (k: string) => (k === '' ? [] : k.split(',').map(Number));
const zeroKey = (n: number) => Array(n).fill(0).join(',');
const constant = (c: bigint, n: number): P => (c ? new Map([[zeroKey(n), c]]) : new Map());
const isZero = (p: P) => p.size === 0;
const put = (p: P, k: string, c: bigint) => { const v = (p.get(k) ?? 0n) + c; if (v) p.set(k, v); else p.delete(k); };
export const plus = (a: P, b: P, s = 1n): P => { const r = new Map(a); for (const [k, c] of b) put(r, k, s * c); return r; };
export const scaled = (a: P, c: bigint): P => new Map([...a].map(([k, x]) => [k, x * c]));
export function times(a: P, b: P): P {
  const r: P = new Map(), B = [...b].map(([k, c]) => [exps(k), c] as const);
  for (const [ka, ca] of a) { const ea = exps(ka); for (const [eb, cb] of B) put(r, ea.map((x, i) => x + eb[i]).join(','), ca * cb); }
  return r;
}
const TOO_BIG = 400;

interface Q { n: P; d: P }
/** a tree as one fraction of polynomials (not reduced), or null when it is too big or has a matrix in it */
export function read(n: Node, S: Space): Q | null {
  const V = S.names.length, one = constant(1n, V);
  const atom = (m: Node): Q => { const e = Array(V).fill(0); e[S.names.indexOf(m.k === 'sym' ? m.name : '#' + key(m))] = 1; return { n: new Map([[e.join(','), 1n]]), d: one }; };
  const ok = (q: Q | null) => (q && q.n.size <= TOO_BIG && q.d.size <= TOO_BIG ? q : null);
  switch (n.k) {
    case 'num': return Number.isSafeInteger(n.v) ? { n: constant(BigInt(n.v), V), d: one } : null;
    case 'neg': { const a = read(n.arg, S); return a && { n: scaled(a.n, -1n), d: a.d }; }
    case 'add': {
      let cur: Q | null = { n: new Map(), d: one };
      for (const t of n.terms) {
        const b = read(t, S);
        if (!b || !cur) return null;
        const same = b.d.size === cur.d.size && [...b.d].every(([k, c]) => cur!.d.get(k) === c);
        cur = ok(same ? { n: plus(cur.n, b.n), d: b.d } : { n: plus(times(cur.n, b.d), times(b.n, cur.d)), d: times(cur.d, b.d) });
      }
      return cur;
    }
    case 'mul': {
      let cur: Q | null = { n: one, d: one };
      for (const f of n.factors) { const b = read(f, S); if (!b || !cur) return null; cur = ok({ n: times(cur.n, b.n), d: times(cur.d, b.d) }); }
      return cur;
    }
    case 'frac': { const a = read(n.num, S), b = read(n.den, S); return a && b && !isZero(b.n) ? ok({ n: times(a.n, b.d), d: times(a.d, b.n) }) : null; }
    case 'pow': {
      if (n.exp.k !== 'num' || !Number.isInteger(n.exp.v) || Math.abs(n.exp.v) > 24) return atom(n);
      const a = read(n.base, S);
      if (!a) return null;
      let cur: Q | null = { n: one, d: one };
      for (let i = 0; i < Math.abs(n.exp.v) && cur; i++) cur = ok({ n: times(cur.n, a.n), d: times(cur.d, a.d) });
      return cur && n.exp.v < 0 ? (isZero(cur.n) ? null : { n: cur.d, d: cur.n }) : cur;
    }
    default: return atom(n);
  }
}
/** every letter and opaque piece of the trees, letters first in reading order */
function space(...ns: Node[]): Space | null {
  const names: string[] = [], atoms = new Map<string, Node>();
  let bad = false;
  const visit = (n: Node) => {
    if (n.k === 'num') return;
    if (isMatrix(n) || isVector(n) || n.k === 'eq' || n.k === 'row' || (n.k === 'sym' && isDiff(n.name))) { bad = true; return; }
    if (n.k === 'neg') return visit(n.arg);
    if (n.k === 'add') return n.terms.forEach(visit);
    if (n.k === 'mul') return n.factors.forEach(visit);
    if (n.k === 'frac') { visit(n.num); visit(n.den); return; }
    if (n.k === 'pow' && n.exp.k === 'num' && Number.isInteger(n.exp.v) && Math.abs(n.exp.v) <= 24) return visit(n.base);
    const name = n.k === 'sym' ? n.name : '#' + key(n);
    if (!names.includes(name)) { names.push(name); atoms.set(name, n); }
  };
  ns.forEach(visit);
  if (bad || names.length > 8) return null;
  names.sort((a, b) => Number(a[0] === '#') - Number(b[0] === '#') || a.localeCompare(b));
  return { names, atoms };
}

/* ---------- division and the greatest common factor ---------- */

/** the biggest exponent list, first letter counting most */
const lead = (p: P): [number[], bigint] => {
  let best: number[] | null = null, c = 0n;
  for (const [k, v] of p) { const e = exps(k); if (!best || cmp(e, best) > 0) { best = e; c = v; } }
  return [best!, c];
};
const cmp = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

/** a / b when it comes out exactly, else null */
export function divideExact(a: P, b: P): P | null {
  if (isZero(b)) return null;
  const q: P = new Map(), [eb, cb] = lead(b);
  let r = a;
  for (let k = 0; k < 4000 && !isZero(r); k++) {
    const [er, cr] = lead(r), e = er.map((x, i) => x - eb[i]);
    if (e.some(x => x < 0) || cr % cb) return null;
    const t: P = new Map([[e.join(','), cr / cb]]);
    put(q, e.join(','), cr / cb);
    r = plus(r, times(t, b), -1n);
  }
  return isZero(r) ? q : null;
}
export const degree = (p: P, v: number) => Math.max(0, ...[...p.keys()].map(k => exps(k)[v]));
/** p as a polynomial in letter v: its coefficients (which don't have v), lowest power first */
function inLetter(p: P, v: number): P[] {
  const out: P[] = Array.from({ length: degree(p, v) + 1 }, () => new Map());
  for (const [k, c] of p) { const e = exps(k), d = e[v]; e[v] = 0; out[d].set(e.join(','), c); }
  return out;
}
const shiftUp = (p: P, v: number, by: number): P => new Map([...p].map(([k, c]) => { const e = exps(k); e[v] += by; return [e.join(','), c]; }));
const contentInt = (p: P): bigint => [...p.values()].reduce((g, c) => gcdInt(g, c), 0n);

export function gcdOf(a: P, b: P, n: number): P {
  if (isZero(a)) return normal(b);
  if (isZero(b)) return normal(a);
  // the first letter in both; one that is in only one of them can't be in what they share
  let v = -1;
  for (let i = 0; i < n; i++) if (degree(a, i) && degree(b, i)) { v = i; break; }
  if (v < 0) {
    // no letter in common: only what divides every coefficient
    const only = (p: P): P => { for (let i = 0; i < n; i++) if (degree(p, i)) return inLetter(p, i).filter(c => !isZero(c)).reduce((g, c) => gcdOf(g, c, n), new Map() as P); return p; };
    const la = only(a), lb = only(b);
    if (la === a && lb === b) return constant(gcdInt(contentInt(a), contentInt(b)), n);
    return gcdOf(la, lb, n);
  }
  const content = (p: P) => inLetter(p, v).filter(c => !isZero(c)).reduce((g, c) => gcdOf(g, c, n), new Map() as P);
  const ca = content(a), cb = content(b), c = gcdOf(ca, cb, n);
  let p = divideExact(a, ca)!, q = divideExact(b, cb)!;
  if (degree(p, v) < degree(q, v)) [p, q] = [q, p];
  for (let k = 0; k < 60 && !isZero(q); k++) {
    if (!degree(q, v)) return normal(c);
    // the remainder of p by q, multiplied up so no fractions appear, and its content dropped
    let r = p;
    const dq = degree(q, v), lq = inLetter(q, v)[dq];
    while (!isZero(r) && degree(r, v) >= dq) {
      const dr = degree(r, v), lr = inLetter(r, v)[dr];
      r = plus(times(r, lq), times(shiftUp(lr, v, dr - dq), q), -1n);
      if (r.size > TOO_BIG) return constant(1n, n);
    }
    p = q;
    q = isZero(r) ? r : divideExact(r, content(r))!;
  }
  return normal(times(c, p));
}
/** a leading coefficient above 0 */
const normal = (p: P): P => (isZero(p) || lead(p)[1] > 0n ? p : scaled(p, -1n));

/* ---------- factoring ---------- */

const isConst = (p: P) => [...p.keys()].every(k => exps(k).every(e => !e));

/** p's factors with how many times each: the whole number in front, single letters, then every factor
 *  that is linear in some letter (its root is a factor of the last coefficient over one of the first,
 *  which are factored the same way, with a letter fewer) */
export function factorPoly(p: P, n: number, depth = 0): { c: bigint; fs: [P, number][] } {
  const g = contentInt(p), sign = lead(p)[1] < 0n ? -1n : 1n;
  let rest = scaled(new Map([...p].map(([k, c]) => [k, c / g])), sign);
  const fs: [P, number][] = [];
  const take = (f: P) => {
    let k = 0;
    for (let q = divideExact(rest, f); q; q = divideExact(rest, f)) { rest = q; k++; }
    if (k) fs.push([f, k]);
    return k > 0;
  };
  for (let i = 0; i < n; i++) { const e = Array(n).fill(0); e[i] = 1; take(new Map([[e.join(','), 1n]])); }
  for (let v = 0; v < n && depth < 6; v++) {
    // coefficients all sharing something (y in y x² + y): that comes out first
    const cs = inLetter(rest, v).filter(c => !isZero(c));
    if (cs.length > 1 || degree(rest, v)) {
      const c = cs.reduce((a, b) => gcdOf(a, b, n), new Map() as P);
      if (!isConst(c)) { rest = divideExact(rest, c)!; const sub = factorPoly(c, n, depth + 1); sub.fs.forEach(([f, k]) => fs.push([f, k])); }
    }
    // each find is divided out, so the letter is asked again until nothing more comes out
    for (let again = 0; again < 8 && degree(rest, v) > 1; again++) {
      const c = inLetter(rest, v), top = factorPoly(c[c.length - 1], n, depth + 1), low = factorPoly(c[0], n, depth + 1);
      const tops = divisors(top, n), lows = divisors(low, n);
      let found: P | null = null;
      if (tops.length * lows.length > 1500) break;
      search: for (const a of tops) for (const b of lows) for (const s of [1n, -1n]) {
        const f = plus(shiftUp(a, v, 1), scaled(b, s));
        if (vanishes(c, a, scaled(b, -s)) && divideExact(rest, normal(f))) { found = normal(f); break search; }
      }
      if (!found) break;
      take(found);
    }
  }
  // (x⁴ + 1)²: what is squared divides the slope too
  for (let v = 0; v < n && !isConst(rest); v++) {
    const twice = degree(rest, v) > 1 ? gcdOf(rest, inLetter(rest, v).reduce((s, c, k) => (k ? plus(s, scaled(shiftUp(c, v, k - 1), BigInt(k))) : s), new Map() as P), n) : null;
    if (!twice || isConst(twice)) continue;
    const once = divideExact(rest, twice), sub = once && factorPoly(once, n, depth + 1);
    if (sub && depth < 6) { sub.fs.forEach(([f]) => take(f)); }
  }
  if (!isConst(rest)) for (const f of byShape(rest, n)) fs.push([f, 1]);
  return { c: g * sign, fs: gather(fs) };
}
function gather(fs: [P, number][]): [P, number][] {
  const out: [P, number][] = [];
  const text = (p: P) => [...p].map(([k, c]) => `${k}:${c}`).sort().join('|');
  for (const [f, k] of fs) { const hit = out.find(o => text(o[0]) === text(f)); if (hit) hit[1] += k; else out.push([f, k]); }
  return out;
}
/** Σ c[i] (b/a)^i = 0, without fractions: Σ c[i] b^i a^(d − i) */
function vanishes(c: P[], a: P, b: P): boolean {
  // quick look with numbers first: most candidates fail here
  const n = exps([...a.keys()][0]).length;
  const at = (p: P, xs: bigint[]) => { let s = 0n; for (const [k, v] of p) { let t = v; exps(k).forEach((e, i) => { for (let j = 0; j < e; j++) t *= xs[i]; }); s += t; } return s; };
  for (const xs of [[2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n], [-3n, 7n, 2n, -5n, 4n, 9n, -2n, 3n]]) {
    const pts = xs.slice(0, n), A = at(a, pts), B = at(b, pts);
    let s = 0n;
    for (let i = 0; i < c.length; i++) s += at(c[i], pts) * B ** BigInt(i) * A ** BigInt(c.length - 1 - i);
    if (s) return false;
  }
  return true;
}
/** every product of the factors (up to a few hundred), the numbers' divisors too */
function divisors(f: { c: bigint; fs: [P, number][] }, n: number): P[] {
  const c = Number(abs(f.c)), nums: bigint[] = [];
  for (let d = 1; d <= Math.min(c, 5000); d++) if (c % d === 0) nums.push(BigInt(d));
  let out: P[] = nums.map(d => constant(d, n));
  for (const [p, k] of f.fs) {
    const next: P[] = [];
    for (const q of out) { let cur = q; for (let i = 0; i <= k; i++) { next.push(cur); cur = times(cur, p); } }
    out = next;
    if (out.length > 400) break;
  }
  return out;
}

/** two letters, every term of the same total power (x⁴ + 4y⁴): it factors like the polynomial in one
 *  letter it is with y = 1, two quadratics at a time */
function byShape(p: P, n: number): P[] {
  const used = Array.from({ length: n }, (_, i) => i).filter(i => degree(p, i));
  const total = new Set([...p.keys()].map(k => exps(k).reduce((a, b) => a + b, 0)));
  const two = used.length === 2 && total.size === 1, v = used[0], w = used[1];
  if (!(used.length === 1 || two)) return [p];
  const d = two ? [...total][0] : degree(p, v);
  if (d < 4 || d > 8) return [p];
  const c = Array.from({ length: d + 1 }, () => 0n);
  for (const [k, x] of p) c[exps(k)[v]] += x;
  if (!c[d] || !c[0] || abs(c[d]) > 400n || abs(c[0]) > 4000n) return [p];
  const divs = (m: bigint) => { const out: bigint[] = [], a = Number(abs(m)); for (let i = 1; i <= a; i++) if (a % i === 0) out.push(BigInt(i)); return out; };
  const val = (cs: bigint[], x: bigint) => cs.reduceRight((s, y) => s * x + y, 0n);
  const p1 = val(c, 1n), m1 = val(c, -1n);
  const make = (q: bigint[]): P => new Map(q.map((x, i) => { const e = Array(n).fill(0); e[v] = i; if (two) e[w] = q.length - 1 - i; return [e.join(','), x] as [string, bigint]; }).filter(([, x]) => x));
  for (const a of divs(c[d])) for (const b0 of divs(c[0])) for (const s of [1n, -1n]) {
    const e = b0 * s;
    for (let b = -60n; b <= 60n; b++) {
      const u = a + b + e, w1 = a - b + e;
      if (!u || !w1 || p1 % u || m1 % w1) continue;
      const f = make([e, b, a]), q = divideExact(p, f);
      if (q) return [normal(f), ...byShape(normal(q), n)];
    }
  }
  return [p];
}

/* ---------- back to trees ---------- */

export function toNode(p: P, S: Space): Node {
  if (isZero(p)) return num(0);
  const terms = [...p].map(([k, c]) => ({ e: exps(k), c }));
  // the highest total power first; then as in the alphabet
  const tot = (e: number[]) => e.reduce((a, b) => a + b, 0);
  terms.sort((a, b) => tot(b.e) - tot(a.e) || cmp(b.e, a.e));
  const lets = terms.map(({ e, c }) => {
    const fs: Node[] = e.flatMap((k, i) => { if (!k) return []; const a = S.atoms.get(S.names[i])!, b = a.k === 'sym' ? sym(a.name) : cloneFresh(a); return [k === 1 ? b : pow(b, num(k))]; });
    const m = Number(abs(c));
    const t = !fs.length ? num(m) : m === 1 ? (fs.length === 1 ? fs[0] : mul(fs)) : mul([num(m), ...fs]);
    return c < 0n ? negate(t) : t;
  });
  // a sum reads from a plus term: c − a, not −a + c
  if (isNeg(lets[0])) { const i = lets.findIndex(t => !isNeg(t)); if (i > 0) lets.unshift(...lets.splice(i, 1)); }
  return lets.length === 1 ? lets[0] : add(lets);
}
const small = (p: P) => [...p.values()].every(c => abs(c) < 9007199254740991n);
/** the factors as a tree; flips a factor (and the sign with it) that would start with a minus */
function factored(f: { c: bigint; fs: [P, number][] }, S: Space): Node {
  const fs = [...f.fs].sort((a, b) => a[0].size - b[0].size || cmp(lead(b[0])[0], lead(a[0])[0]));
  const parts = fs.map(([p, k]) => { const b = toNode(p, S); return k === 1 ? b : pow(b, num(k)); });
  const m = Number(abs(f.c)), all = m === 1 && parts.length ? parts : [num(m), ...parts];
  const flat = all.flatMap(x => (x.k === 'mul' ? x.factors : [x]));
  const out = flat.length === 1 ? flat[0] : mul(flat);
  return f.c < 0n ? negate(out) : out;
}

/** n as one reduced fraction (or a polynomial when the bottom cancels), multiplied out. Null when it
 *  isn't made of + − × ÷ and whole powers, or is too big */
export function reduced(n: Node, factor = false): Node | null {
  const S = space(n);
  const q = S && read(n, S);
  if (!S || !q) return null;
  if (isZero(q.n)) return num(0);
  const V = S.names.length, g = gcdOf(q.n, q.d, V);
  let a = divideExact(q.n, g)!, b = divideExact(q.d, g)!;
  const k = gcdInt(contentInt(a), contentInt(b)), s = lead(b)[1] < 0n ? -1n : 1n;
  a = new Map([...a].map(([e, c]) => [e, (c / k) * s])); b = new Map([...b].map(([e, c]) => [e, (c / k) * s]));
  if (!small(a) || !small(b)) return null;
  const show = (p: P) => (factor && p.size > 1 ? factored(factorPoly(p, V), S) : toNode(p, S));
  const one = b.size === 1 && b.get(zeroKey(V)) === 1n;
  const top = show(a);
  if (one) return top;
  return isNeg(top) && top.k !== 'add' ? negate(frac(negate(top), show(b))) : frac(top, show(b));
}

/** a polynomial taken apart: each term's number and the power it has of every letter (or opaque piece) */
export function monomials(n: Node): { atoms: Node[]; terms: { c: { p: number; q: number }; e: number[] }[] } | null {
  const S = space(n), q = S && read(n, S);
  if (!S || !q || !isConst(q.d) || q.n.size > 60 || !small(q.n)) return null;
  const D = q.d.get(zeroKey(S.names.length))!;
  const terms = [...q.n].map(([k, c]) => { const g = gcdInt(c, D) * (D < 0n ? -1n : 1n); return { c: { p: Number(c / g), q: Number(D / g) }, e: exps(k) }; });
  return { atoms: S.names.map(m => S.atoms.get(m)!), terms };
}

/** a sum in several letters as a product, or null when it doesn't factor */
export function factorMany(n: Node): Node | null {
  if (n.k !== 'add') return null;
  const S = space(n), q = S && read(n, S);
  if (!S || !q || isZero(q.n) || !S.names.length || !isConst(q.d) || q.n.size > 60) return null;
  const f = factorPoly(q.n, S.names.length), D = q.d.get(zeroKey(S.names.length))!;
  const parts = f.fs.reduce((s, [, k]) => s + k, 0);
  if (parts < 2 && abs(f.c) === 1n) return null;
  if (f.fs.some(([p]) => !small(p))) return null;
  const g = gcdInt(f.c, D), top = factored({ c: f.c / g, fs: f.fs }, S);
  return D / g === 1n ? top : frac(top, num(Number(D / g)));
}
