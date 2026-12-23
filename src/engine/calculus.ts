// The calculus kernel: what a derivative or a limit is worth, so the safety net can check
// calculus steps the same way it checks algebra. The derivative here is plain rule-based
// differentiation, kept apart from the step-by-step rules in calcmoves.ts (and fuzzed against
// finite differences in the tests), so a slip in one is caught by the other. Limits are
// estimated numerically, and give NaN (can't check) when the estimate isn't clean.
import { mat, cross, EVAL, Node, Deriv, Lim, Int, Sum, Env, num, sym, add, mul, neg, frac, pow, fn, sqrt, call, sum, vec, int, evaluate, CALC, DEFS, primed, slopeAlongName, children, withChildren, cloneFresh, walk, key, symbols } from './ast';
import { compile } from './compile';
import { UNITS, indexedBy, mentions, reindexed } from './letters';
import { toText } from './print';

/** does n change with v (directly, or through a variable that depends on v)? */
export function dependsOn(n: Node, v: string, dep: string[] = []): boolean {
  if (n.k === 'sym') return n.name === v || dep.includes(n.name) || indexedBy(n.name, v);
  if (n.k === 'lim' && n.v === v) return dependsOn(n.to, v, dep);
  if (n.k === 'int' && !(n.lo && n.hi) && n.v === v) return true;
  if (((n.k === 'int' && n.lo) || n.k === 'at' || n.k === 'sum') && n.v === v) return children(n).some(c => c !== n.arg && dependsOn(c, v, dep));
  return children(n).some(c => dependsOn(c, v, dep));
}

const ONE = () => num(1);
const ln = (a: Node) => fn('ln', a);

/** a product taken apart: what doesn't hold v, the whole power of v, and everything else, with what is
 *  on the bottom marked */
export function apart(n: Node, v: string): { c: Node[]; p: number; rest: { n: Node; up: boolean }[] } {
  const out = { c: [] as Node[], p: 0, rest: [] as { n: Node; up: boolean }[] };
  const read = (m: Node, up: boolean): void => {
    if (!dependsOn(m, v)) out.c.push(up ? cloneFresh(m) : frac(num(1), cloneFresh(m)));
    else if (m.k === 'mul') m.factors.forEach(x => read(x, up));
    else if (m.k === 'neg') { out.c.push(num(-1)); read(m.arg, up); }
    else if (m.k === 'frac') { read(m.num, up); read(m.den, !up); }
    else if (m.k === 'sym') out.p += up ? 1 : -1;
    else if (m.k === 'pow' && m.base.k === 'sym' && m.base.name === v && m.exp.k === 'num' && Number.isInteger(m.exp.v)) out.p += up ? m.exp.v : -m.exp.v;
    // (a/b)² is a²/b²
    else if (m.k === 'pow' && m.exp.k === 'num' && Number.isInteger(m.exp.v) && (m.base.k === 'frac' || m.base.k === 'mul')) {
      const b = m.base, to = m.exp, part = (x: Node, over = false) => read(pow(x, to), up !== over);
      if (b.k === 'mul') b.factors.forEach(x => part(x)); else { part(b.num); part(b.den, true); }
    }
    else out.rest.push({ n: m, up });
  };
  read(n, true);
  return out;
}
/** b, when n is c·bᵛ with no v in b: 2^(3n + 1)/5ⁿ is 2·(2³/5)ⁿ. As a plain tree, not tidied */
export function rateOf(n: Node, v: string): Node | null {
  const f = apart(n, v), steps: Node[] = [];
  for (const { n: m, up } of f.rest) {
    const d = m.k === 'pow' && !dependsOn(m.base, v) ? derivative(m.exp, v) : null;
    if (m.k !== 'pow' || !d || dependsOn(d, v)) return null;
    steps.push(pow(cloneFresh(m.base), up ? d : neg(d)));
  }
  return f.p || !steps.length ? null : steps.length > 1 ? mul(steps) : steps[0];
}

/** d/dv n, as a plain tree (not pretty: it is only ever evaluated). dep: the letters that change with v, their
 *  slopes y′, or z_x where the others are held (partial). Null where there's no rule. */
export function derivative(n: Node, v: string, dep: string[] = [], partial = false): Node | null {
  if (!dependsOn(n, v, dep)) return num(0);
  const d = (m: Node) => derivative(m, v, dep, partial);
  switch (n.k) {
    case 'sym': return n.name === v ? ONE() : sym(partial ? slopeAlongName(n.name, v) : primed(n.name));
    case 'neg': { const a = d(n.arg); return a && neg(a); }
    case 'add': { const ts = n.terms.map(d); return ts.every(Boolean) ? add(ts as Node[]) : null; }
    case 'mul': {
      const parts: Node[] = [];
      for (let i = 0; i < n.factors.length; i++) {
        if (!dependsOn(n.factors[i], v, dep)) continue;
        const di = d(n.factors[i]);
        if (!di) return null;
        parts.push(mul(n.factors.map((f, j) => (j === i ? di : f))));
      }
      return add(parts);
    }
    case 'frac': {
      // over a constant: just the top (and an indefinite ∫ on top is never evaluated bare)
      if (!dependsOn(n.den, v, dep)) { const a = d(n.num); return a && frac(a, n.den); }
      const a = d(n.num), b = d(n.den);
      if (!a || !b) return null;
      return frac(add([mul([a, n.den]), neg(mul([n.num, b]))]), pow(n.den, num(2)));
    }
    case 'pow': {
      const { base, exp } = n;
      if (!dependsOn(exp, v, dep)) { const b = d(base); return b && mul([exp, pow(base, add([exp, num(-1)])), b]); }
      // u^w = e^(w ln u): (u^w)′ = u^w (w′ ln u + w u′/u)
      const w = d(exp), b = d(base);
      if (!w || !b) return null;
      if (!dependsOn(base, v, dep)) return mul([n, ln(base), w]);
      return mul([n, add([mul([w, ln(base)]), frac(mul([exp, b]), base)])]);
    }
    case 'sqrt': { const a = d(n.arg); return a && frac(a, mul([num(2), sqrt(n.arg)])); }
    case 'fn': {
      const a = d(n.arg), u = n.arg;
      if (!a) return null;
      const outer: Record<string, Node> = {
        sin: fn('cos', u), cos: neg(fn('sin', u)), tan: frac(ONE(), pow(fn('cos', u), num(2))),
        asin: frac(ONE(), sqrt(add([ONE(), neg(pow(u, num(2)))]))), acos: neg(frac(ONE(), sqrt(add([ONE(), neg(pow(u, num(2)))])))),
        atan: frac(ONE(), add([ONE(), pow(u, num(2))])), ln: frac(ONE(), u), log: frac(ONE(), mul([u, ln(num(10))])),
        abs: frac(u, fn('abs', u)),
      };
      if (!outer[n.name]) return null;
      return mul([outer[n.name], a]);
    }
    case 'call': {
      // f(x, y): through its definition (each input's slope counts)
      if (n.arg.k === 'vec') {
        const f = DEFS.get(n.name), ps = f ? f.param.split(',') : [];
        if (!f || ps.length !== n.arg.items.length) return null;
        const items = n.arg.items;
        const put = (m: Node): Node => (m.k === 'sym' && ps.includes(m.name) ? items[ps.indexOf(m.name)] : withChildren(m, children(m).map(put)));
        return d(put(f.body));
      }
      const a = d(n.arg);
      return a && mul([call(primed(n.name), n.arg), a]);
    }
    case 'deriv': {
      // the inner derivative first, then this one (same dependents)
      const inner = derivative(n.arg, n.v, n.dep, n.partial);
      return inner && d(inner);
    }
    case 'int': {
      // indefinite: the integrand back (that is what an antiderivative is); in another letter,
      // under the sign (both sides are only known up to what doesn't change with n.v)
      if (!n.lo || !n.hi) {
        if (n.v === v) return n.arg;
        if (dep.length) return null;
        const a = d(n.arg);
        return a && int(n.v, a);
      }
      // definite: Leibniz's rule. The bounds moving give f(hi)·hi′ − f(lo)·lo′ (the fundamental
      // theorem), and a letter inside gives ∫ ∂f/∂v under the sign
      const parts: Node[] = [];
      // only the ends that move (f at a fixed end may not even be defined)
      if (dependsOn(n.hi, v, dep)) { const hi = d(n.hi); if (!hi) return null; parts.push(mul([substitute(n.arg, n.v, n.hi), hi])); }
      if (dependsOn(n.lo, v, dep)) { const lo = d(n.lo); if (!lo) return null; parts.push(neg(mul([substitute(n.arg, n.v, n.lo), lo]))); }
      if (n.v !== v && dependsOn(n.arg, v, dep)) { const a = d(n.arg); if (!a) return null; parts.push(int(n.v, a, n.lo, n.hi)); }
      return parts.length ? add(parts) : num(0);
    }
    case 'at': {
      const whole = add([substitute(n.arg, n.v, n.hi), neg(substitute(n.arg, n.v, n.lo))]);
      return d(whole);
    }
    case 'sum': {
      // term by term (a product has no such rule here)
      if (n.prod) return null;
      if (dependsOn(n.lo, v, dep) || dependsOn(n.hi, v, dep)) return null;
      const a = d(n.arg);
      return a && sum(n.v, n.lo, n.hi, a);
    }
    case 'vec': { const ds = n.items.map(d); return ds.every(Boolean) ? vec(ds as Node[]) : null; }
    // the product rule, each side in its place
    case 'cross': { const a = d(n.a), b = d(n.b); return a && b && add([cross(a, n.b), cross(n.a, b)]); }
    // a matrix, entry by entry
    case 'mat': { const rs = n.rows.map(r => r.items.map(d)); return rs.flat().every(Boolean) ? mat(rs as Node[][]) : null; }
    case 'row': case 'num': case 'lim': case 'grad': case 'eq': case 'set': return null;
  }
}

/** n with every free v replaced by a copy of what */
export function substitute(n: Node, v: string, what: Node): Node {
  // (and x_{i+1} is x_4 where i is 3)
  if (n.k === 'sym') return n.name === v ? cloneFresh(what) : indexedBy(n.name, v) ? { ...n, name: reindexed(n.name, v, toText(what)) } : n;
  if ((n.k === 'lim' || (n.k === 'int' && n.lo) || n.k === 'at' || n.k === 'sum') && n.v === v) {
    return withChildren(n, children(n).map(c => (c === n.arg ? c : substitute(c, v, what))));
  }
  const ks = children(n);
  if (!ks.length) return n;
  const now = ks.map(c => substitute(c, v, what));
  // a number put in for a letter goes where numbers go: r z at z = 6 is 6r, not r·6
  const late = n.k === 'mul' && !plainNumber(now[0]) && now.some(c => symbols(c).length) ? now.filter((c, i) => c !== ks[i] && plainNumber(c)) : [];
  return withChildren(n, late.length ? [...late, ...now.filter(c => !late.includes(c))] : now);
}
/** 3, or 3² */
export const plainNumber = (n: Node): boolean => n.k === 'num' || (n.k === 'pow' && n.base.k === 'num' && n.exp.k === 'num');

/** f′ for a defined f (and f″ for f′): its body, differentiated */
function primeDef(name: string): { param: string; body: Node } | undefined {
  // f″ and f‴ are f′′ and f′′′
  if (/[″‴]$/.test(name)) return primeDef(name.replace(/″/g, '′′').replace(/‴/g, '′′′'));
  if (!name.endsWith('′')) return undefined;
  const base = name.slice(0, -1);
  const f = DEFS.get(base) ?? primeDef(base);
  if (!f || f.param.includes(',')) return undefined;
  const body = derivative(f.body, f.param);
  return body ? { param: f.param, body } : undefined;
}

const derived = new WeakMap<Deriv, Node | null>();
function derive(n: Deriv): Node | null {
  if (!derived.has(n)) derived.set(n, derivative(n.arg, n.v, n.dep, n.partial));
  return derived.get(n)!;
}

/** Ridders' extrapolation of g(h) as h → 0+, with its error estimate */
function extrapolate(g: (h: number) => number, h0: number, CON = 1.6): { value: number; err: number } {
  const N = 14;
  let best = { value: NaN, err: Infinity };
  let prev: number[] = [];
  let h = h0;
  for (let i = 0; i < N; i++, h /= CON) {
    const row = [g(h)];
    let fac = CON;
    for (let j = 1; j <= i; j++) {
      row[j] = (row[j - 1] * fac - prev[j - 1]) / (fac - 1);
      fac *= CON;
      const err = Math.max(Math.abs(row[j] - row[j - 1]), Math.abs(row[j] - prev[j - 1]));
      if (err <= best.err) best = { value: row[j], err };
    }
    if (i > 0 && Math.abs(row[i] - prev[i - 1]) >= 2 * best.err && i > 4) break;
    if (best.err < 1e-13 * Math.abs(best.value)) break;
    prev = row;
  }
  return best;
}

/** does the letter say how many terms a Σ or ∏ in it has? */
export const countsTerms = (n: Node, v: string): boolean => { let yes = false; walk(n, m => { if (m.k === 'sum' && symbols(m.hi).includes(v)) yes = true; }); return yes; };
/** more and more terms, 32, 64, 128, …: whole numbers of them, and never so many that it takes a while to add them up */
function manyTerms(f: (n: number) => number): number {
  const r = extrapolate(h => (h < 1e-4 ? NaN : f(Math.round(1 / h))), 1 / 32, 2);
  return r.err <= 1e-8 * (1 + Math.abs(r.value)) ? r.value : NaN;
}
/** one side of a limit: a number, ±Infinity when it clearly blows up, NaN when it isn't clear */
function oneSide(f: (x: number) => number, a: number, s: 1 | -1): number {
  const at = Number.isFinite(a) ? (h: number) => f(a + s * h * (1 + Math.abs(a))) : (h: number) => f(Math.sign(a) / h);
  // blowing up: big, one sign, and growing as h shrinks
  const big = [1e-4, 1e-6, 1e-8].map(at);
  if (big.every(Number.isFinite) && Math.abs(big[2]) > 1e6 && Math.abs(big[2]) > 10 * Math.abs(big[1]) && Math.abs(big[1]) > 10 * Math.abs(big[0]) * 0.9 && Math.sign(big[0]) === Math.sign(big[2])) return Math.sign(big[2]) * Infinity;
  // so fast it overflows (eˣ toward ∞): growing, one sign, then past the largest number there is
  if (Math.abs(big[2]) === Infinity) {
    const ys = [1e-1, 1e-2, 1e-3, 1e-4, 1e-6, 1e-8].map(at), m = ys.map(Math.abs);
    if (!ys.some(Number.isNaN) && ys.every(y => Math.sign(y) === Math.sign(big[2])) && m.every((y, i) => !i || y >= m[i - 1]) && m[0] < m[5]) return big[2];
  }
  const r = extrapolate(at, Number.isFinite(a) ? 0.05 : 0.02);
  if (Number.isFinite(r.value) && r.err <= 1e-8 * (1 + Math.abs(r.value))) return r.value;
  // slow but steady, like x ln x or √x → 0: the steps toward it shrink by a steady factor, so
  // what is left to go is small; a value that close to a simple number is that number
  const ys = (Number.isFinite(a) ? [1e-8, 1e-10, 1e-12, 1e-14, 1e-16] : [1e-8, 1e-11, 1e-14, 1e-17, 1e-20]).map(at);
  if (!ys.every(Number.isFinite)) return NaN;
  const ds = ys.slice(1).map((y, i) => Math.abs(y - ys[i]));
  // growing without settling, one sign, like ln x as x → 0: it goes off to ±∞
  if (ys.every(y => Math.sign(y) === Math.sign(ys[0]) && y !== 0) && ys.every((y, i) => !i || Math.abs(y) > Math.abs(ys[i - 1])) && ds.every((d, i) => !i || d >= 0.5 * ds[i - 1])) return Math.sign(ys[0]) * Infinity;
  const q = ds[3] / (ds[2] || 1e-300);
  if (!(ds[1] <= ds[0] / 3 + 1e-300 && ds[2] <= ds[1] / 3 + 1e-300 && q <= 1 / 3)) return NaN;
  const left = ds[3] * q / (1 - q), y = ys[4];
  if (left > 1e-6 * (1 + Math.abs(y))) return NaN;
  for (let d = 1; d <= 12; d++) { const p = Math.round(y * d); if (Math.abs(p / d - y) <= 4 * left + 1e-12) return p / d; }
  return y;
}

function limit(n: Lim, env: Env): number {
  if (n.v.includes(',')) { const r = limit2(n, env); return r.paths.length ? r.value : NaN; }
  const a = evaluate(n.to, env);
  if (Number.isNaN(a)) return NaN;
  const f = (x: number) => evaluate(n.arg, { ...env, [n.v]: x });
  // the limit of partial sums Σ_{k=a}^{N} as N → ∞ is the series itself (N only counts terms)
  if (a === Infinity && n.arg.k === 'sum' && n.arg.hi.k === 'sym' && n.arg.hi.name === n.v && !symbols(n.arg.arg).includes(n.v) && !symbols(n.arg.lo).includes(n.v)) return evaluate({ ...n.arg, hi: { k: 'sym', id: n.arg.hi.id, name: '∞' } }, env);
  if (a === Infinity && countsTerms(n.arg, n.v)) return manyTerms(f);
  if (!Number.isFinite(a)) return oneSide(f, a, a > 0 ? -1 : 1);
  if (n.side) return oneSide(f, a, n.side === '+' ? 1 : -1);
  const l = oneSide(f, a, -1), r = oneSide(f, a, 1);
  if (l === r) return l;
  return Math.abs(l - r) <= 1e-7 * (1 + Math.abs(l)) ? (l + r) / 2 : NaN;
}

/** a limit in two letters, toward (a, b): along lines and parabolas through the point, and round
 *  shrinking circles. value is the limit when every path agrees and the circles squeeze to it;
 *  otherwise NaN, with two paths that disagree (as text) when there are such */
export function limit2(n: Lim, env: Env = {}): { value: number; paths: { name: string; value: number }[] } {
  const [vx, vy] = n.v.split(','), to = n.to.k === 'vec' ? n.to.items : [];
  const a = evaluate(to[0], env), b = evaluate(to[1], env);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return { value: NaN, paths: [] };
  const f = (x: number, y: number) => evaluate(n.arg, { ...env, [vx]: x, [vy]: y });
  // the paths, named as you'd write them: y = 0, y = x, y = x², x = y² (shifted to (a, b))
  const u = a ? `(${vx} − ${fmtN(a)})` : vx, w = b ? `(${vy} − ${fmtN(b)})` : vy;
  const ul = a ? `${vx} − ${fmtN(a)}` : vx, wl = b ? `${vy} − ${fmtN(b)}` : vy;
  const lines: [string, (t: number) => number][] = [
    [`${vy} = ${fmtN(b)}`, t => f(a + t, b)],
    [`${vx} = ${fmtN(a)}`, t => f(a, b + t)],
    [`${wl} = ${ul}`, t => f(a + t, b + t)],
    [`${wl} = −${u}`, t => f(a + t, b - t)],
    [`${wl} = 2${u}`, t => f(a + t, b + 2 * t)],
    [`${wl} = ${u}²`, t => f(a + t, b + t * t)],
    [`${ul} = ${w}²`, t => f(a + t * t, b + t)],
  ];
  const paths: { name: string; value: number }[] = [];
  for (const [name, g] of lines) {
    const l = oneSide(g, 0, -1), r = oneSide(g, 0, 1);
    const v = l === r || Math.abs(l - r) <= 1e-7 * (1 + Math.abs(l)) ? r : NaN;
    paths.push({ name, value: v });
  }
  const first = paths[0].value;
  const agree = paths.every(p => Number.isFinite(p.value) ? Math.abs(p.value - first) <= 1e-6 * (1 + Math.abs(first)) : p.value === first);
  if (!agree) return { value: NaN, paths };
  if (!Number.isFinite(first)) return { value: first, paths };
  // the circles: on |(x, y) − (a, b)| = r, the worst gap to the value has to shrink with r
  const gap = (r: number) => { let m = 0; for (let k = 0; k < 64; k++) { const th = (2 * Math.PI * (k + 0.37)) / 64, v = f(a + r * Math.cos(th), b + r * Math.sin(th)); m = Math.max(m, Number.isFinite(v) ? Math.abs(v - first) : Infinity); } return m; };
  const g1 = gap(1e-2), g2 = gap(1e-4), g3 = gap(1e-6);
  const squeezed = g3 <= 1e-4 * (1 + Math.abs(first)) && g3 <= g2 + 1e-12 && g2 <= g1 + 1e-12;
  return { value: squeezed ? first : NaN, paths };
}
const fmtN = (x: number) => (Number.isInteger(x) ? (x < 0 ? `−${-x}` : String(x)) : String(+x.toPrecision(4)));

/* ---------- integrals: double-exponential quadrature ---------- */

/** the points and weights are the same for every integral, so each is worked out once */
const tabled = (g: (t: number) => [number, number]) => {
  const seen = new Map<number, [number, number]>();
  return (t: number) => { let p = seen.get(t); if (!p) seen.set(t, (p = g(t))); return p; };
};
const swell = (t: number) => (Math.PI / 2) * Math.sinh(t), rate = (t: number) => (Math.PI / 2) * Math.cosh(t);
const BETWEEN = tabled(t => [Math.tanh(swell(t)), rate(t) / Math.cosh(swell(t)) ** 2]);
const ONE_END = tabled(t => { const e = Math.exp(swell(t)); return [e, rate(t) * e]; });
const NO_END = tabled(t => [Math.sinh(swell(t)), rate(t) * Math.cosh(swell(t))]);

/** ∫ f from a to b (either may be infinite): tanh-sinh, exp-sinh or sinh-sinh, halving the step
 *  until two levels agree. NaN when they don't, so a step on it can't be checked. */
export function quad(f: (x: number) => number, a: number, b: number): number {
  if (a === b) return 0;
  if (a > b) return -quad(f, b, a);
  const finA = Number.isFinite(a), finB = Number.isFinite(b), c = (a + b) / 2, d = (b - a) / 2;
  const map = (t: number): [number, number] => {
    if (finA && finB) { const [x, w] = BETWEEN(t); return [c + d * x, d * w]; }
    if (finA || finB) { const [x, w] = ONE_END(t); return [finA ? a + x : b - x, w]; }
    return NO_END(t);
  };
  const T = finA && finB ? 3.2 : 4.5;
  const term = (t: number) => {
    const [x, w] = map(t);
    if (!Number.isFinite(w) || w === 0 || x === a || x === b) return 0;
    const y = f(x);
    if (Number.isFinite(y)) return y * w;
    // 1/√(4 − x²) at x a rounding away from 2: an end you can integrate up to, worth nothing here;
    // and tan θ within 10⁻⁹ of its pole reads as undefined even where the whole (sin θ/(cos²θ tan³θ))
    // is fine, so a point that close to an end is left out too
    if (Math.min(Math.abs(x - a), Math.abs(x - b)) < 1e-7 * (1 + Math.abs(x))) return 0;
    return Math.abs(w) < 1e-200 ? 0 : NaN;
  };
  let h = 0.5, total = term(0);
  for (let k = 1; k * h <= T; k++) total += term(k * h) + term(-k * h);
  let prev = total * h;
  for (let level = 0; level < 7; level++) {
    h /= 2;
    for (let k = 1; k * h <= T; k += 2) total += term(k * h) + term(-k * h);
    const est = total * h;
    if (Number.isNaN(est)) return NaN;
    if (Math.abs(est - prev) <= 1e-10 * (1 + Math.abs(est)) && level >= 1) return est;
    // an end like 1/√(4 − x²) at 2 loses digits to rounding, so the levels only jitter at 1e-9:
    // close enough for checking, while one that blows up (1/x² across 0) keeps moving
    if (level === 6 && Math.abs(est - prev) <= 1e-7 * (1 + Math.abs(est))) return est;
    prev = est;
  }
  return NaN;
}

/** ten-point Gauss on [0, 1]: a wave with up to a few turns in it, to rounding */
const GAUSS: [number, number][] = [[0.14887433898163122, 0.29552422471475287], [0.4333953941292472, 0.26926671930999635], [0.6794095682990244, 0.21908636251598204], [0.8650633666889845, 0.1494513491505806], [0.9739065285171717, 0.06667134430868814]]
  .flatMap(([x, w]) => [[(1 - x) / 2, w / 2], [(1 + x) / 2, w / 2]]);
/** 1 up to t = 1, 0 from t = 2, and so smooth between that a wave cut off by it adds nothing */
const cutoff = (t: number) => { const z = 12 * Math.abs(t - 1.5), s = 1 / (1 + z / 2), tail = 0.5 * s * Math.exp(-z * z - 1.26551223 + s * (1.00002368 + s * (0.37409196 + s * (0.09678418 + s * (-0.18628806 + s * (0.27886807 + s * (-1.13520398 + s * (1.48851587 + s * (-0.82215223 + s * 0.17087277))))))))); return t < 1.5 ? 1 - tail : tail; };

/** ∫ from a to ∞ of something that swings for good (cos x/(1 + x²), sin x/x): cut off smoothly at four
 *  lengths, each twice the last, so the waves drop out and what is left goes like 1/length. NaN when
 *  the lengths don't agree, or the swings don't die down (cos x on its own) */
function swinging(f: (x: number) => number, a: number): number {
  const R = 100, far = [1, 2, 4, 8].map(k => k * R), sums = far.map(() => 0);
  let near = 0, out = 0;
  for (let p = 0; p < 16 * R; p++) for (const [x, w] of GAUSS) {
    const t = p + x, y = f(a + 1 + t);
    if (!Number.isFinite(y)) return NaN;
    if (p >= R && p < 2 * R) near = Math.max(near, Math.abs(y));
    if (p >= 8 * R) out = Math.max(out, Math.abs(y));
    far.forEach((r, i) => { if (t < 2 * r) sums[i] += w * y * (t <= r ? 1 : cutoff(t / r)); });
  }
  if (!(out <= 0.6 * near)) return NaN;
  const settle = ([x, y, z]: number[]) => { const u = 2 * y - x, v = 2 * z - y; return (4 * v - u) / 3; };
  const one = settle(sums.slice(0, 3)), two = settle(sums.slice(1));
  return Math.abs(one - two) <= 1e-7 * (1 + Math.abs(two)) ? quad(f, a, a + 1) + two : NaN;
}

/** quad, and for waves out to ∞ (where halving the step never settles) the cut-off sum */
function outTo(f: (x: number) => number, a: number, b: number, wavy: boolean): number {
  if (!wavy && (stays(f, b) || stays(f, a))) return NaN;
  const v = quad(f, a, b);
  if (!wavy || !Number.isNaN(v) || (Number.isFinite(a) && Number.isFinite(b)) || a >= b) return v;
  if (Number.isFinite(a)) return swinging(f, a);
  const back = (x: number) => f(-x);
  return Number.isFinite(b) ? swinging(back, -b) : swinging(f, 0) + swinging(back, 0);
}

/** f does not die away towards an end at ±∞ (a constant, 1/x): there is no area to find, and looking for it asks for a
 *  thousand values, each an integral itself in an ∫∫ */
function stays(f: (x: number) => number, end: number): boolean {
  if (Number.isFinite(end)) return false;
  const [near, far, out] = [1e3, 1e5, 1e7].map(x => Math.abs(f(Math.sign(end) * x)) * x);
  return near > 1e-9 && far >= near && out >= far && Number.isFinite(out);
}

/** how many values one integral may ask for, the ones inside it counted too: ∫∫ of waves out to ∞ would take minutes,
 *  and the key that asked for it would hang (no integral of the tests needs more than 600,000) */
const ENOUGH = 1e6;
let deep = 0, asked = 0;
function integral(n: Int, env: Env): number {
  return worth(n, env, () => {
    if (!deep) asked = 0;
    deep++;
    try { return added(n, env); } finally { if (!--deep && asked > ENOUGH) EVAL.gaveUp++; }
  });
}
function added(n: Int, env: Env): number {
  const a = evaluate(n.lo!, env), b = evaluate(n.hi!, env);
  if (Number.isNaN(a) || Number.isNaN(b)) return NaN;
  const g = compile(n.arg, [n.v], env), f = (x: number) => (++asked > ENOUGH ? NaN : g(x));
  // a corner inside (|x − 1| at 1) slows the quadrature to a stop: integrate up to each corner
  const cuts = corners(n, env, a, b);
  if (cuts.length) return [a, ...cuts, b].slice(1).reduce((s, hi, i, arr) => s + quad(f, i ? arr[i - 1] : a, hi), 0);
  let wavy = false;
  walk(n.arg, m => { if (m.k === 'fn' && (m.name === 'sin' || m.name === 'cos') && symbols(m.arg).includes(n.v)) wavy = true; });
  return outTo(f, a, b, wavy);
}
/** where an |…| inside an integral turns, strictly between finite bounds a < b */
function corners(n: Int, env: Env, a: number, b: number): number[] {
  if (!Number.isFinite(a) || !Number.isFinite(b) || a >= b) return [];
  const gs: Node[] = [];
  walk(n.arg, m => { if (m.k === 'fn' && m.name === 'abs' && symbols(m.arg).includes(n.v)) gs.push(m.arg); });
  const out: number[] = [];
  for (const g of gs) {
    const at = (x: number) => evaluate(g, { ...env, [n.v]: x });
    const N = 200;
    for (let i = 0; i < N; i++) {
      let lo = a + ((b - a) * i) / N, hi = a + ((b - a) * (i + 1)) / N;
      const fl = at(lo), fh = at(hi);
      if (fh === 0 && i < N - 1) { out.push(hi); continue; }
      if (!(fl * fh < 0)) continue;
      for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (at(lo) * at(m) <= 0) hi = m; else lo = m; }
      out.push((lo + hi) / 2);
    }
  }
  return [...new Set(out)].filter(x => Math.min(x - a, b - x) > 1e-9 * (1 + Math.abs(x))).sort((x, y) => x - y);
}

const SHAPE = new WeakMap<Node, { key: string; vars: string[] }>();
const WORTH = new Map<string, number>();
/** what a sum, an integral or a limit is worth, remembered by its shape and the values it depends on: a menu
 *  checks a dozen moves on one equation, and a triple integral is thousands of the same inner ones */
function worth(n: Node, env: Env, work: () => number): number {
  let shape = SHAPE.get(n);
  if (!shape) { let calls = false; walk(n, m => { if (m.k === 'call' || (m.k === 'sum' && indexed(m))) calls = true; }); SHAPE.set(n, shape = { key: calls ? '' : key(n), vars: symbols(n) }); }
  if (!shape.key) return work();
  // (of a vector it is the mix of its entries, or the one asked for)
  const at = (EVAL.vectors ? `v${EVAL.entry ?? ''}${[...UNITS.names]} ` : EVAL.entry ?? '') + shape.key + shape.vars.map(v => env[v]).join(','), had = WORTH.get(at);
  if (had !== undefined) return had;
  const r = work();
  // (one given up inside another says nothing about it on its own)
  if (asked > ENOUGH && deep) return r;
  if (WORTH.size > 50000) WORTH.clear();
  WORTH.set(at, r);
  return r;
}

/* ---------- series ---------- */

/** Σ a(n): exact when finite; infinite ones while the terms shrink fast enough to trust
 *  (geometric-like), or with the Euler-Maclaurin tail when they are smooth and one-signed,
 *  or by repeated averaging when they alternate. NaN otherwise. */
function series(n: Sum, env: Env): number {
  return worth(n, env, () => addUp(n, env));
}
/** does a sum's term hold a letter with its index in the subscript (x_i in Σ x_i)? */
export const indexed = (n: Sum): boolean => { let yes = false; walk(n.arg, m => { if (m.k === 'sym' && mentions(m.name, n.v)) yes = true; }); return yes; };
/** letters that count, so they take whole numbers: in the bounds of a Σ or ∏ (n terms), or in a subscript (x_{n+1}) */
export function counts(trees: Node[]): Set<string> {
  const out = new Set<string>(), all = new Set(trees.flatMap(symbols));
  for (const t of trees) walk(t, n => { if (n.k === 'sum') [n.lo, n.hi].forEach(b => symbols(b).forEach(w => out.add(w))); });
  const under = [...all].filter(w => w.includes('_'));
  for (const v of all) if (under.some(w => indexedBy(w, v))) out.add(v);
  return out;
}
/** the letters of an equation to solve for or to vary: not the ones that count, when there
 *  are others; constants of integration last */
export function unknowns(e: Node): string[] {
  const all = symbols(e), whole = counts([e]), free = all.filter(v => !whole.has(v));
  const C = (v: string) => Number(/^C(_\d+)?$/.test(v));
  return (free.length ? free : all).sort((a, b) => C(a) - C(b));
}
function addUp(n: Sum, env: Env): number {
  // (x_i outside the sum is another i: inside, each term has its own)
  if (indexed(n)) {
    if (evaluate(n.hi, env) === Infinity) return NaN;
    env = Object.fromEntries(Object.entries(env).filter(([w]) => !mentions(w, n.v)));
  }
  const lo = evaluate(n.lo, env), hi = evaluate(n.hi, env);
  if (!Number.isInteger(lo) || !(Number.isInteger(hi) || hi === Infinity)) return NaN;
  // a range that runs backwards counts back: Σ from a to b is S(b) − S(a − 1) for every a and b
  // (∏: P(b)/P(a − 1)), so taking terms out of a Σ holds whatever whole number its letters are
  if (hi < lo - 1) { const back = series({ ...n, lo: num(hi + 1), hi: num(lo - 1) }, env); return n.prod ? 1 / back : -back; }
  if (n.prod) return product(n, env, lo, hi);
  const a = (k: number) => evaluate(n.arg, { ...env, [n.v]: k });
  if (hi !== Infinity) {
    if (hi - lo > 1e6) return NaN;
    let s = 0;
    for (let k = lo; k <= hi; k++) s += a(k);
    return s;
  }
  let s = 0, small = 0;
  const N = 400;
  const terms: number[] = [];
  for (let k = lo; k < lo + N; k++) {
    const t = a(k);
    if (!Number.isFinite(t)) return NaN;
    terms.push(t);
    s += t;
    small = Math.abs(t) <= 1e-17 * (1 + Math.abs(s)) ? small + 1 : 0;
    if (small >= 5) return s;
  }
  const last = terms.slice(-40);
  const alternating = last.every((t, i) => i === 0 || Math.sign(t) === -Math.sign(last[i - 1]));
  if (alternating) {
    // average neighbouring partial sums again and again (Euler's transform)
    let ps: number[] = [];
    let acc = s;
    for (let k = lo + N; k < lo + N + 24; k++) { acc += a(k); ps.push(acc); }
    while (ps.length > 1) ps = ps.slice(1).map((p, i) => (p + ps[i]) / 2);
    const tailTerm = Math.abs(a(lo + N + 24));
    return tailTerm < 0.01 ? ps[0] : NaN;
  }
  if (!last.every(t => Math.sign(t) === Math.sign(last[0]))) return NaN;
  // smooth and one-signed: s + ∫ from M to ∞ − a(M)/2 + a′(M)/12 (Euler-Maclaurin), at two M's
  const em = (M: number) => {
    let sm = 0;
    for (let k = lo; k < M; k++) sm += a(k);
    const h = 1e-3 * M;
    const da = (a(M + h) - a(M - h)) / (2 * h);
    return sm + quad(a, M, Infinity) + a(M) / 2 - da / 12;
  };
  const e1 = em(lo + 200), e2 = em(lo + 400);
  return Math.abs(e1 - e2) <= 1e-8 * (1 + Math.abs(e2)) ? e2 : NaN;
}

/** ∏ a(k): exact when finite. An infinite one from its partial products P(N), which settle like
 *  P + c/N + d/N²: Richardson's extrapolation, trusted only when two runs of it agree. */
function product(n: Sum, env: Env, lo: number, hi: number): number {
  const a = (k: number) => evaluate(n.arg, { ...env, [n.v]: k });
  if (hi !== Infinity) {
    if (hi - lo > 1e6) return NaN;
    let p = 1;
    for (let k = lo; k <= hi; k++) p *= a(k);
    return p;
  }
  const P: Record<number, number> = {};
  let p = 1;
  for (let N = 1; N <= 2000; N++) { p *= a(lo + N - 1); if (!Number.isFinite(p)) return NaN; if (N % 250 === 0) P[N] = p; }
  const rich = (N: number) => (8 * P[4 * N] - 6 * P[2 * N] + P[N]) / 3;
  const r1 = rich(250), r2 = rich(500);
  return Math.abs(r1 - r2) <= 1e-8 * (1 + Math.abs(r2)) ? r2 : NaN;
}

/** Γ(x) by Lanczos, for n! of a non-integer */
function gamma(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gamma(1 - x));
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1;
  let s = c[0];
  for (let i = 1; i < g + 2; i++) s += c[i] / (x + i);
  const t = x + g + 0.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, x + 0.5) * Math.exp(-t) * s;
}

CALC.integral = integral;
CALC.series = series;
CALC.gamma = gamma;
CALC.derive = derive;
CALC.partialOf = (n, v) => derivative(n, v);
CALC.limit = (n, env) => worth(n, env, () => limit(n, env));
CALC.primeDef = primeDef;
