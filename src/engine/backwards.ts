// An integral read backwards. Pure. ∫ eˣ(1 + x ln x)/x dx comes from differentiating eˣ ln x: no rule
// takes it apart, but its answer can only be made of the pieces already in it. So the answer is
// written with unknown numbers, (a + bx + …)·eˣ ln x… over the bottom, plus logs of the bottom's
// factors; it is differentiated, and matching the two sides gives the numbers (undetermined
// coefficients; Risch and Norman's way). The arithmetic is exact, and the step is then checked like any other.
import { Node, Eq, at, cloneFresh, num, sym, add, mul, frac, pow, fn, neg, key, walk, evaluate, symbols, sqrt, children, withChildren } from './ast';
import { dependsOn, derivative } from './calculus';
import { Poly, Space, read, times, plus, scaled, divideExact, gcdOf, factorPoly, toNode, degree, exps } from './multipoly';
import { isNum, tidy, written } from './small';
import { expandAll } from './rewrite';
import { newHints } from './simplify';
import { finish, quick, target } from './integrate';
import { CheckedResult } from './moves';

/** a piece that changes with x and is treated as a letter: sin x, ln x, eˣ, √(1 + x²) */
interface Atom { name: string; node: Node; slope?: Poly; exp?: boolean; gives?: { power: number; as: Node } }

const LIMIT = 6, MOST = 110;
/** the arithmetic of the matching is done modulo a prime, and the numbers read back as fractions */
const M = 33554393;
const inv = (a: number): number => { let [r0, r1, s0, s1] = [M, a, 0, 1]; while (r1) { const q = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; } return ((s0 % M) + M) % M; };
const mod = (c: bigint) => { const r = Number(c % BigInt(M)); return r < 0 ? r + M : r; };

/** how many times b goes into a, when that is a whole number (or 1 over one) wherever they are worked out */
function ratio(a: Node, b: Node, v: string): number | null {
  const rs = [0.61, 1.37, 2.23].map(x => evaluate(a, { [v]: x }) / evaluate(b, { [v]: x }));
  const r = Math.round(rs[0]);
  return r && rs.every(q => Math.abs(q - r) < 1e-9) ? r : null;
}

/** the integral read backwards, as a step */
export function backwardsStep(e: Eq, sel: string | null): CheckedResult {
  const T = target(e, sel, 'int');
  if (!T) return { error: 'No integral here.' };
  const f = readBackwards(T.arg, T.v), F = f && cloneFresh(f);
  if (!F) return { error: 'Its answer isn’t made of the pieces in it.' };
  return finish(e, T, T.lo && T.hi ? at(T.v, F, cloneFresh(T.lo), cloneFresh(T.hi)) : F, 'read backwards: this is what has that slope');
}

/** the function f of v such that its slope is the integrand, or null when it isn't made of its own pieces */
export function readBackwards(f: Node, v: string): Node | null {
  if (symbols(f).some(s => s !== v && s !== 'e' && s !== 'π')) return null;
  const atoms: Atom[] = [];
  let bad = false;
  const atom = (node: Node, more: Partial<Atom> = {}): Atom => {
    const had = atoms.find(a => key(a.node) === key(node));
    if (had) return had;
    const a: Atom = { name: `a${atoms.length}`, node, ...more };
    atoms.push(a);
    if (atoms.length > LIMIT) bad = true;
    return a;
  };
  // the exponentials there are: e²ˣ is (eˣ)², so the smallest exponent of each kind stands for the rest
  const units: Node[] = [];
  walk(f, n => { if (n.k === 'pow' && dependsOn(n.exp, v) && !dependsOn(n.base, v)) units.push(n); });
  const waves: Node[] = [], roots = new Map<string, number>();
  walk(f, n => {
    if (n.k === 'fn' && ['sin', 'cos', 'tan'].includes(n.name)) waves.push(n.arg);
    const [base, q] = n.k === 'sqrt' ? [n.arg, 2] : n.k === 'pow' && n.exp.k === 'frac' && n.exp.den.k === 'num' ? [n.base, n.exp.den.v] : [null, 1];
    // √x and ∛x are both powers of the sixth root
    if (base && Number.isInteger(q)) { const had = roots.get(key(base)) ?? 1; roots.set(key(base), (had * q) / gcd(had, q)); }
  });
  const size = (n: Node) => Math.abs(evaluate(n, { [v]: 0.61 }));
  waves.sort((a, b) => size(a) - size(b));
  units.sort((a, b) => size((a as Pow).exp) - size((b as Pow).exp));

  // with √x or ∛x about, x is that root's power, not a letter beside it
  const xRoot = roots.get(key(sym(v)));

  /** the tree with every changing piece as its letter; bad when one has no slope of its own kind */
  const lettered = (n: Node): Node => {
    if (n.k === 'sym') {
      if (n.name === v) return xRoot ? pow(lettered(rootOf(n, xRoot)), num(xRoot)) : sym(atom(n).name);
      bad = true;
      return n;
    }
    if (n.k === 'num') { if (!Number.isInteger(n.v)) bad = true; return n; }
    if (n.k === 'fn') {
      if (n.name === 'tan') return frac(lettered(fn('sin', n.arg)), lettered(fn('cos', n.arg)));
      if (n.name === 'sin' || n.name === 'cos') {
        const w = waves.find(u => ratio(n.arg, u, v)) ?? n.arg, s = atom(fn('sin', w)), c = atom(fn('cos', w));
        s.gives ??= { power: 2, as: add([num(1), neg(pow(sym(c.name), num(2)))]) };
        return wave(n.name, ratio(n.arg, w, v) ?? 1, sym(s.name), sym(c.name));
      }
      if (!['ln', 'asin', 'acos', 'atan'].includes(n.name) || !dependsOn(n, v)) { bad = true; return n; }
      return sym(atom(n).name);
    }
    if (n.k === 'pow' && dependsOn(n.exp, v)) {
      const unit = dependsOn(n.base, v) ? n : (units.find(u => u.k === 'pow' && key(u.base) === key(n.base) && ratio(n.exp, u.exp, v)) ?? n) as Pow;
      const r = ratio(n.exp, unit.exp, v) ?? 1, E = sym(atom(unit, { exp: true }).name);
      return r === 1 ? E : pow(E, num(r));
    }
    const half = n.k === 'pow' ? n.exp : null;
    if (n.k === 'sqrt' || (half?.k === 'frac' && half.num.k === 'num' && half.den.k === 'num')) {
      const base = n.k === 'sqrt' ? n.arg : (n as Pow).base;
      const [p, q] = n.k === 'sqrt' ? [1, 2] : [(half as Frac).num, (half as Frac).den].map(x => (x as Extract<Node, { k: 'num' }>).v);
      if (!dependsOn(base, v)) { bad = true; return n; }
      // √(a/b) is √(ab)/b
      if (base.k === 'frac' && q === 2 && p === 1) return frac(lettered(sqrt(tidy(expandAll(mul([base.num, base.den]), newHints())))), lettered(base.den));
      const all = roots.get(key(base)) ?? q, R = atom(rootOf(base, all));
      if (base.k !== 'sym') R.gives ??= { power: all, as: lettered(base) };
      return p * all === q ? sym(R.name) : pow(sym(R.name), num((p * all) / q));
    }
    if (!['add', 'mul', 'neg', 'frac', 'pow'].includes(n.k)) { bad = true; return n; }
    const ks = children(n);
    return ks.length ? withChildren(n, ks.map(k => (n.k === 'pow' && k === n.exp ? k : lettered(k)))) : n;
  };

  // x is one of the pieces even when the integrand doesn't show it: ∫ sin x/(sin x + cos x) has x/2
  const inside = lettered(f);
  if (!xRoot) atom(sym(v));
  // each piece's slope is written in the pieces too, which can bring in new ones (ln x, from xˣ)
  const slopes: Node[] = [];
  for (let i = 0; i < atoms.length && !bad; i++) { const d = derivative(atoms[i].node, v); if (!d) return null; slopes[i] = lettered(tidy(d)); }
  if (bad) return null;
  // written the usual way round: x, then logs, eˣ, waves
  const order = atoms.map((a, i) => ({ a, slope: slopes[i] })).sort((p, q) => rank(p.a) - rank(q.a));
  order.forEach((o, i) => { atoms[i] = o.a; slopes[i] = o.slope; });

  const n = atoms.length, X = atoms.findIndex(a => a.node.k === 'sym'), S: Space = { names: atoms.map(a => a.name), atoms: new Map(atoms.map(a => [a.name, a.node])) };
  const one = read(num(1), S)!.n;
  /** sin² is 1 − cos², √g² is g: every polynomial is kept with less than that power of each */
  const laws = atoms.flatMap((a, i) => { if (!a.gives) return []; const q = read(a.gives.as, S); return [{ i, power: a.gives.power, q }]; });
  if (laws.some(l => !l.q || l.q.d.size !== 1 || degree(l.q.d, 0) || l.q.n.size > 12 || [...l.q.d.values()][0] !== 1n)) return null;
  const lawful = (p: Poly, only: typeof laws = laws): Poly => {
    for (const { i, power, q } of only) for (let k = 0; k < 12 && degree(p, i) >= power; k++) {
      let out: Poly = new Map();
      for (const [m, c] of p) { const e = exps(m); if (e[i] < power) { out = plus(out, new Map([[m, c]])); continue; } e[i] -= power; out = plus(out, times(new Map([[e.join(','), c]]), q!.n)); }
      p = out;
    }
    return p;
  };

  const roots2 = laws.filter(l => atoms[l.i].node.k !== 'fn');
  /** a fraction with no root below: 1/√g is √g/g. The bottom keeps its sin², so that (x sin x + cos x)² is still a square */
  const cleared = (tree: Node): { n: Poly; d: Poly } | null => {
    const q = read(tree, S);
    if (!q) return null;
    let P = lawful(q.n), Q = lawful(q.d, roots2);
    for (const l of roots2) if (l.power === 2 && degree(Q, l.i) === 1 && [...Q.keys()].every(m => exps(m)[l.i] === 1)) { P = lawful(times(P, letter(l.i, n))); Q = lawful(times(Q, letter(l.i, n)), roots2); }
    return P.size && Q.size ? { n: P, d: Q } : null;
  };

  // D(p) = Σ ∂p/∂aᵢ · slopeᵢ, all over one bottom d
  const ds = slopes.map(cleared);
  if (ds.some(q => !q)) return null;
  let d = one;
  for (const q of ds) { const g = gcdOf(d, q!.d, n); d = times(d, divideExact(q!.d, g)!); }
  if (d.size > 40) return null;
  atoms.forEach((a, i) => { a.slope = lawful(times(ds[i]!.n, divideExact(d, ds[i]!.d)!)); });
  const D = (p: Poly): Poly => {
    let out: Poly = new Map();
    for (const [m, c] of p) { const e = exps(m); e.forEach((k, i) => { if (!k) return; const r = [...e]; r[i]--; out = plus(out, times(new Map([[r.join(','), c * BigInt(k)]]), atoms[i].slope!)); }); }
    return lawful(out);
  };

  const q = cleared(inside);
  if (!q) return null;
  let { n: P, d: Q } = q;
  const g = gcdOf(P, Q, n);
  P = divideExact(P, g)!; Q = divideExact(Q, g)!;
  const { c: lead, fs } = factorPoly(Q, n);
  const isExp = (p: Poly) => p.size === 1 && atoms.some((a, i) => a.exp && degree(p, i));
  const factors = fs.map(([p, k]) => ({ p, k }));
  const also = (p: Poly) => { if (!factors.some(x => same(x.p, p))) factors.push({ p, k: 0 }); };
  for (const [p] of factorPoly(d, n).fs) also(p);
  // cos below can come from ln(1 + sin), and sin from ln(1 + cos)
  for (const l of laws) if (!roots2.includes(l)) {
    const c = atoms.findIndex(a => a.node.k === 'fn' && a.node.name === 'cos' && key(a.node.arg) === key((atoms[l.i].node as Extract<Node, { k: 'fn' }>).arg));
    for (const [below, on] of [[c, l.i], [l.i, c]]) if (factors.some(x => same(x.p, letter(below, n)))) also(plus(one, letter(on, n)));
  }
  // what a log can be of: any factor below, the roots and exponentials aside
  const logs = factors.filter(x => !isExp(x.p) && !laws.some(l => l.q!.n.size > 1 && roots2.includes(l) && same(x.p, letter(l.i, n))));
  // and the arcs and logs whose slope is 1/g, 1/√g or 1/((x − a)√g), for a quadratic g: slope over under
  const arcs: { F: Node; slope: Poly; under: Poly }[] = [];
  const ofX = (p: Poly) => atoms.every((_, i) => i === X ? degree(p, i) === 2 : !degree(p, i));
  for (const x of factors) if (ofX(x.p)) { const F = quick(frac(num(1), toNode(x.p, S)), v)?.F; if (F) arcs.push({ F, slope: one, under: x.p }); }
  for (const l of roots2) if (l.power === 2 && ofX(l.q!.n)) {
    const g = l.q!.n, R = atoms[l.i].node, slope = letter(l.i, n), F = quick(frac(num(1), R), v)?.F ?? longRoot(g, X, v, R);
    if (F) arcs.push({ F, slope, under: g });
    for (const x of factors) if (x.p.size <= 2 && degree(x.p, X) === 1 && total(x.p) === 1) { const F = pastRoot(g, x.p, X, v, R); if (F) arcs.push({ F, slope, under: times(g, x.p) }); }
  }

  // an answer goes up by one power of x, which is q of its root
  const step = xRoot ?? 1;
  // first with each factor below one power lower (∫ 1/x² has 1/x), then as it stands (sin x/(1 + cos x)),
  // then with what is under a root below as well (∫ √(1 + sin x) is −2 cos x √(1 + sin x)/(1 + sin x))
  const inRoot = (p: Poly) => roots2.some(l => divideExact(l.q!.n, p)), lower = (x: { p: Poly; k: number }, by: number) => (isExp(x.p) ? x.k : by < 0 ? x.k || Number(inRoot(x.p)) : Math.max(0, x.k - by));
  const bottoms = [1, 0, -1].map(by => factors.map(x => lower(x, by)));
  for (const ks of bottoms.filter((ks, i) => !bottoms.slice(0, i).some(o => String(o) === String(ks)))) {
    let B = one, R = one;
    factors.forEach((x, i) => { for (let j = 0; j < ks[i]; j++) B = times(B, x.p); R = times(R, x.p); });
    const room = divideExact(times(B, R), scaled(Q, lead < 0n ? -1n : 1n)) ?? divideExact(times(times(B, R), constantOf(lead < 0n ? -lead : lead, n)), scaled(Q, lead < 0n ? -1n : 1n));
    if (!room) continue;
    const by = divideExact(times(B, R), scaled(Q, lead < 0n ? -1n : 1n)) ? 1n : lead < 0n ? -lead : lead;
    // P·d·(B·R/Q) = Σ (D(m)·R − m·Σ kᵢ D(qᵢ)R/qᵢ) + Σ D(q)·B·R/q, one unknown for each m and each log
    const want = lawful(scaled(times(times(P, d), room), lead < 0n ? -1n : 1n));
    let pull: Poly = new Map();
    factors.forEach((x, i) => { if (ks[i]) pull = plus(pull, scaled(times(D(x.p), divideExact(R, x.p)!), BigInt(ks[i]))); });
    const caps = atoms.map((_, i) => { const law = laws.find(l => l.i === i); return law ? law.power - 1 : Math.max(degree(P, i), degree(Q, i), degree(B, i)) + step; });
    let deg = step + Math.max(total(P), total(B)) + total(B);
    let ms = monos(caps, deg);
    while (ms.length > MOST && deg > 1) ms = monos(caps, --deg);
    const cols = [
      ...ms.map(e => { const m: Poly = new Map([[e.join(','), 1n]]); return lawful(plus(times(D(m), R), times(m, pull), -1n)); }),
      ...logs.map(x => lawful(times(times(D(x.p), B), divideExact(R, x.p)!))),
      ...arcs.map(x => { const k = divideExact(times(times(d, B), R), x.under); return k ? lawful(times(x.slope, k)) : new Map() as Poly; }),
    ];
    const c = match(cols, want);
    if (!c) continue;
    const over = (r: { p: number; q: number }) => { let { p, q } = r; q *= Number(by); const g = gcd(Math.abs(p), q); return { p: p / g, q: q / g }; };
    const parts: Node[] = [];
    const top = ms.flatMap((e, i) => (c[i].p ? [{ e, c: over(c[i]) }] : [])).reverse();
    if (top.length) {
      // over one bottom, and with what every term shares in front: (x² − 2x + 2)eˣ, (sin x − x cos x)/(x sin x + cos x)
      const shared = atoms.map((_, i) => Math.min(...top.map(t => t.e[i]))), whole = B.size > 1 || total(B) > 0;
      const node = (e: number[]) => toNode(new Map([[e.join(','), 1n]]), S);
      if (!whole && (top.length === 1 || !shared.some(Boolean))) parts.push(...top.map(t => scaledNode(t.c, node(t.e))));
      else {
        const den = top.reduce((a, t) => (a * t.c.q) / gcd(a, t.c.q), 1), out = shared.map((k, i) => ({ k, i })).filter(o => o.k);
        // √g over g is 1/√g (g may stand below as −g)
        const under = factors.map((x, i) => roots2.find(l => l.power === 2 && ks[i] === 1 && shared[l.i] === 1 && same(x.p, l.q!.n)));
        for (const l of under) if (l) out.splice(out.findIndex(o => o.i === l.i), 1);
        const sign = under.reduce((s, l, i) => (l && !plus(factors[i].p, l.q!.n, -1n).size ? s : l ? -s : s), 1);
        const N = toNode(new Map(top.map(t => [t.e.map((k, i) => k - shared[i]).join(','), BigInt((sign * t.c.p * den) / t.c.q)])), S);
        const up = [...(isNum(N, 1) && out.length ? [] : [N]), ...(out.length ? [node(shared.map((k, i) => (out.some(o => o.i === i) ? k : 0)))] : [])].flatMap(m => (m.k === 'mul' ? m.factors : [m]));
        const below = [...(den > 1 ? [num(den)] : []), ...factors.flatMap((x, i) => (under[i] ? [atoms[under[i]!.i].node] : ks[i] ? [ks[i] > 1 ? pow(toNode(x.p, S), num(ks[i])) : toNode(x.p, S)] : []))].flatMap(m => (m.k === 'mul' ? m.factors : [m]));
        // x(ln x − 1): the letter goes in front of a sum, eˣ behind it
        if (up.length > 1 && up[0].k === 'add' && up[1].k !== 'add' && out[0].i === X) up.unshift(...up.splice(1, 1));
        const T = up.length > 1 ? mul(up) : up[0];
        parts.push(below.length ? frac(T, below.length > 1 ? mul(below) : below[0]) : T);
      }
    }
    logs.forEach((x, i) => { const k = c[ms.length + i]; if (k.p) parts.push(scaledNode(over(k), fn('ln', fn('abs', toNode(x.p, S))))); });
    arcs.forEach((x, i) => { const k = c[ms.length + logs.length + i]; if (k.p) parts.push(scaledNode(over(k), x.F)); });
    if (!parts.length) continue;
    // a sum starts with a plus: x²/2 − …
    const first = parts.findIndex(t => t.k !== 'neg');
    if (first > 0) parts.unshift(...parts.splice(first, 1));
    return tidy(powers(parts.length === 1 ? parts[0] : add(parts)));
  }
  return null;
}

/** the coefficients of a quadratic in x, lowest first */
const quadratic = (g: Poly, X: number) => [0, 1, 2].map(k => { for (const [m, c] of g) if (exps(m)[X] === k) return Number(c); return 0; });
/** ∫ 1/√(ax² + bx + c), a > 0: ln|2ax + b + 2√a √g|/√a */
function longRoot(g: Poly, X: number, v: string, R: Node): Node | null {
  const [, b, a] = quadratic(g, X);
  if (a <= 0) return null;
  const s = sqrt(num(a));
  return tidy(frac(fn('ln', fn('abs', add([...(a === 1 && b % 2 === 0 ? [sym(v), ...(b ? [num(b / 2)] : []), R] : [mul([num(2 * a), sym(v)]), num(b), mul([num(2), s, R])])]))), s));
}
/** ∫ 1/((px + q)√g): with r where px + q is 0, and A = g(r) > 0, it is −ln|(2A + g′(r)(x − r) + 2√A √g)/(x − r)|/(p√A) */
function pastRoot(g: Poly, line: Poly, X: number, v: string, R: Node): Node | null {
  const [c, b, a] = quadratic(g, X), [q, p] = quadratic(line, X);
  if (q % p) return null;
  const r = -q / p, A = a * r * r + b * r + c, B = 2 * a * r + b;
  if (A <= 0) return null;
  const s = sqrt(num(A)), away = add([sym(v), num(-r)]);
  return tidy(neg(frac(fn('ln', fn('abs', frac(add([num(2 * A), mul([num(B), away]), mul([num(2), s, R])]), away))), mul([num(p), s]))));
}
/** (x^(1/6))⁴ is x^(2/3) */
function powers(n: Node): Node {
  const ks = children(n), m = ks.length ? withChildren(n, ks.map(powers)) : n;
  if (m.k !== 'pow' || m.base.k !== 'pow' || m.base.exp.k !== 'frac' || m.exp.k !== 'num' || m.base.exp.den.k !== 'num' || m.base.exp.num.k !== 'num') return m;
  const p = m.exp.v * m.base.exp.num.v, q = m.base.exp.den.v, g = gcd(p, q);
  return pow(m.base.base, written({ p: p / g, q: q / g }));
}
type Pow = Extract<Node, { k: 'pow' }>;
type Frac = Extract<Node, { k: 'frac' }>;
const rootOf = (n: Node, q: number) => (q === 2 ? sqrt(n) : pow(n, frac(num(1), num(q))));
/** the polynomial that is one letter */
const letter = (i: number, n: number): Poly => new Map([[Array.from({ length: n }, (_, j) => Number(i === j)).join(','), 1n]]);
/** the order pieces are written in: x, roots of it, eˣ, logs and arcs, waves, square roots */
const rank = (a: Atom) => (a.node.k === 'sym' ? 0 : a.node.k === 'sqrt' ? 5 : a.exp ? 2 : a.node.k !== 'fn' ? 1 : ['sin', 'cos'].includes(a.node.name) ? 4 : 3);
/** sin(nθ) and cos(nθ) out of sin θ and cos θ */
function wave(name: string, k: number, s: Node, c: Node): Node {
  if (k < 0) return name === 'sin' ? neg(wave(name, -k, s, c)) : wave(name, -k, s, c);
  if (k === 1) return name === 'sin' ? s : c;
  const [a, b] = [wave('sin', k - 1, s, c), wave('cos', k - 1, s, c)];
  return name === 'sin' ? add([mul([a, c]), mul([b, s])]) : add([mul([b, c]), neg(mul([a, s]))]);
}
const total = (p: Poly) => Math.max(0, ...[...p.keys()].map(m => exps(m).reduce((a, b) => a + b, 0)));
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const same = (a: Poly, b: Poly) => a.size === b.size && ([1n, -1n].some(s => [...a].every(([k, c]) => b.get(k) === c * s)));
const constantOf = (c: bigint, n: number): Poly => new Map([[Array(n).fill(0).join(','), c]]);
const scaledNode = (c: { p: number; q: number }, n: Node): Node => {
  if (isNum(n, 1)) return c.p < 0 ? neg(written({ p: -c.p, q: c.q })) : written(c);
  const a = Math.abs(c.p), t = a === 1 ? n : mul([num(a), n]), r = c.q === 1 ? t : frac(t, num(c.q));
  return c.p < 0 ? neg(r) : r;
};

/** every list of powers up to these, no more than deg in all, the lowest first */
function monos(caps: number[], deg: number): number[][] {
  let out: number[][] = [[]];
  for (const c of caps) out = out.flatMap(e => Array.from({ length: c + 1 }, (_, k) => [...e, k])).filter(e => e.reduce((a, b) => a + b, 0) <= deg);
  const sum = (e: number[]) => e.reduce((a, b) => a + b, 0);
  return out.sort((a, b) => sum(a) - sum(b));
}

/** the numbers cᵢ with Σ cᵢ colsᵢ = want, or null. What isn't needed is 0 */
function match(cols: Poly[], want: Poly): { p: number; q: number }[] | null {
  const rows = new Map<string, number>();
  for (const p of [...cols, want]) for (const k of p.keys()) if (!rows.has(k)) rows.set(k, rows.size);
  const w = cols.length, A = Array.from({ length: rows.size }, () => new Float64Array(w + 1));
  cols.forEach((p, j) => { for (const [k, c] of p) A[rows.get(k)!][j] = mod(c); });
  for (const [k, c] of want) A[rows.get(k)!][w] = mod(c);
  const pivots: number[] = [];
  let r = 0;
  for (let j = 0; j < w && r < A.length; j++) {
    const at = A.findIndex((row, i) => i >= r && row[j] !== 0);
    if (at < 0) continue;
    [A[r], A[at]] = [A[at], A[r]];
    const top = A[r], k = inv(top[j]);
    for (let l = j; l <= w; l++) top[l] = (top[l] * k) % M;
    for (let i = 0; i < A.length; i++) {
      const row = A[i], x = row[j];
      if (i === r || !x) continue;
      for (let l = j; l <= w; l++) if (top[l]) row[l] = (row[l] + (M - x) * top[l]) % M;
    }
    pivots.push(j);
    r++;
  }
  for (let i = r; i < A.length; i++) if (A[i][w]) return null;
  const out = Array.from({ length: w }, () => ({ p: 0, q: 1 }));
  for (let i = 0; i < pivots.length; i++) {
    const c = asFraction(A[i][w]);
    if (!c) return null;
    out[pivots[i]] = c;
  }
  return out;
}

/** the small fraction a number modulo M stands for */
function asFraction(a: number): { p: number; q: number } | null {
  let [r0, r1, s0, s1] = [M, a, 0, 1];
  while (r1 > 4000) { const q = Math.floor(r0 / r1); [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; }
  if (!s1 || Math.abs(s1) > 4000) return r1 === 0 ? { p: 0, q: 1 } : null;
  return s1 < 0 ? { p: -r1, q: -s1 } : { p: r1, q: s1 };
}
