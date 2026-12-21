// A sum of squares. Pure. a² + b² + c² − ab − bc − ca is ½((a − b)² + (b − c)² + (c − a)²), and that
// settles two kinds of question at once: it is never negative, and it is 0 only when every square is.
// The terms are read as a quadratic form in monomials (a, b², 2ˣ, 1, …); the form is shared out over
// pairs when that uses it all up, else each letter's square is completed in turn.
import { Node, num, add, mul, frac, pow, symbols, withChildren, children } from './ast';
import { Rat, rat, radd, rmul, rdiv, negate, fresh } from './terms';
import { monomials } from './multipoly';
import { primeFactors } from './polytools';

const written = (r: Rat): Node => (r.q === 1 ? num(r.p) : frac(num(r.p), num(r.q)));
const minus = (a: Rat, b: Rat) => radd(a, rmul(rat(-1), b));

/** 6ˣ as 2ˣ·3ˣ and 4ˣ as (2ˣ)², so that exponentials are monomials too */
function overPrimes(n: Node): Node {
  const ps = n.k === 'pow' && n.base.k === 'num' && symbols(n.exp).length && n.base.v > 1 ? primeFactors(n.base.v) ?? [[n.base.v, 1] as [number, number]] : null;
  if (n.k === 'pow' && ps) {
    const fs = ps.map(([p, k]) => { const b = pow(num(p), fresh(n.exp)); return k === 1 ? b : pow(b, num(k)); });
    return fs.length === 1 ? fs[0] : mul(fs);
  }
  const ks = children(n);
  return ks.length ? withChildren(n, ks.map(overPrimes)) : n;
}

/** one square: weight × (Σ share × monomial)² */
interface Square { w: Rat; of: { r: Rat; i: number }[] }

/** n as a sum of two or more squares (a positive number may be left over), or null */
export function asSquares(n: Node): Node | null {
  if (n.k !== 'add') return null;
  const M = monomials(overPrimes(n));
  if (!M || M.terms.length < 2) return null;
  const at = (e: number[]) => e.join(',');
  // what gets squared: every even term with a plus in front
  const basis = M.terms.filter(t => t.c.p > 0 && t.e.every(k => k % 2 === 0)).map(t => ({ e: t.e.map(k => k / 2), c: t.c }));
  const cross = M.terms.filter(t => !(t.c.p > 0 && t.e.every(k => k % 2 === 0)));
  if (!cross.length || basis.length < 2 || basis.length > 7) return null;
  // the crossed terms, each as a product of two of those
  const pairs: { i: number; j: number; c: Rat }[] = [];
  for (const t of cross) {
    const hit = basis.flatMap((a, i) => basis.slice(i + 1).map((b, k) => ({ i, j: i + 1 + k, sum: at(a.e.map((x, m) => x + b.e[m])) }))).find(x => x.sum === at(t.e));
    if (!hit) return null;
    pairs.push({ i: hit.i, j: hit.j, c: t.c });
  }
  const squares = byPairs(basis.map(b => b.c), pairs) ?? inTurn(basis.map(b => b.c), pairs);
  if (!squares || squares.filter(s => s.of.some(x => basis[x.i].e.some(Boolean))).length < 2) return null;
  const mono = (i: number): Node[] => basis[i].e.flatMap((k, m) => (k ? [k === 1 ? fresh(M.atoms[m]) : pow(fresh(M.atoms[m]), num(k))] : []));
  const term = (r: Rat, i: number): Node => {
    const top = [...(Math.abs(r.p) === 1 && mono(i).length ? [] : [num(Math.abs(r.p))]), ...mono(i)], t = top.length === 1 ? top[0] : mul(top), q = r.q === 1 ? t : frac(t, num(r.q));
    return r.p < 0 ? negate(q) : q;
  };
  const shown = squares.map(s => {
    const inside = s.of.map(x => term(x.r, x.i));
    // a number on its own stays a number
    if (s.of.length === 1 && !mono(s.of[0].i).length) return { w: s.w, sq: null };
    return { w: s.w, sq: pow(inside.length === 1 ? inside[0] : add(inside), num(2)) };
  });
  const same = shown.every(s => s.sq && s.w.p === shown[0].w.p && s.w.q === shown[0].w.q);
  const weighed = (w: Rat, sq: Node | null): Node => (!sq ? written(w) : w.p === w.q ? sq : w.q === 1 ? mul([num(w.p), sq]) : frac(w.p === 1 ? sq : mul([num(w.p), sq]), num(w.q)));
  return same && shown[0].w.q > 1 ? weighed(shown[0].w, add(shown.map(s => s.sq!))) : add(shown.map(s => weighed(s.w, s.sq)));
}

/** ½|c|(a ± b)² for each crossed term, when the squares there are exactly pay for them */
function byPairs(diag: Rat[], pairs: { i: number; j: number; c: Rat }[]): Square[] | null {
  const left = [...diag];
  const out = pairs.map(({ i, j, c }) => {
    const w = rat(Math.abs(c.p), 2 * c.q);
    left[i] = minus(left[i], w); left[j] = minus(left[j], w);
    return { w, of: [{ r: rat(1), i }, { r: rat(Math.sign(c.p)), i: j }] };
  });
  return left.every(r => r.p === 0) ? out : null;
}

/** completing one letter's square after another; null when what is left goes negative */
function inTurn(diag: Rat[], pairs: { i: number; j: number; c: Rat }[]): Square[] | null {
  const n = diag.length, G = diag.map((d, i) => diag.map((_, j) => (i === j ? d : rat(0))));
  for (const { i, j, c } of pairs) { G[i][j] = radd(G[i][j], rmul(rat(1, 2), c)); G[j][i] = G[i][j]; }
  const out: Square[] = [];
  for (let k = 0; k < n; k++) {
    const d = G[k][k];
    if (d.p < 0) return null;
    if (d.p === 0) { if (G[k].slice(k).some(x => x.p !== 0)) return null; continue; }
    const row = G[k].map(x => rdiv(x, d));
    out.push({ w: d, of: row.flatMap((r, i) => (i >= k && r.p ? [{ r, i }] : [])) });
    for (let i = k + 1; i < n; i++) for (let j = k + 1; j < n; j++) G[i][j] = minus(G[i][j], rmul(d, rmul(row[i], row[j])));
  }
  return out;
}
