// The symmetry of a definite integral. Pure. ∫ₐᵇ f(x) dx is ∫ₐᵇ f(a + b − x) dx (the same area, read
// from the other end), so it is also half of ∫ₐᵇ (f(x) + f(a + b − x)) dx, and the sum is often far
// simpler: a number (√(tan x) families), or x sin x/(1 + cos² x) with its x gone.
import { Node, Eq, Int, num, add, mul, neg, frac, int, findPath, replace, walk, cloneFresh, evaluate, symbols, key, sym, fn, sqrt, children as kids, withChildren as rebuild } from './ast';
import { Checked, CheckedResult, checked, isErr } from './moves';
import { substitute, dependsOn } from './calculus';
import { simplify, newHints } from './simplify';
import { expandAll, combineFractions, polyOf } from './rewrite';
import { knownNumber } from './calcmoves';
import { toText } from './print';

const one = () => 1;
const fresh = <T extends Node>(n: T): T => cloneFresh(n);
const tidy = (n: Node) => simplify(n, newHints());

function target(e: Eq, sel: string | null): Int | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  let T = path ? ([...path].reverse().find(n => n.k === 'int') as Int | undefined) : undefined;
  if (!T) walk(e, n => { if (!T && n.k === 'int') T = n; });
  return T ?? null;
}

/** a + b − x, worked out: π/2 − x, −x between −a and a */
const mirror = (T: Int): Node => tidy(add([tidy(add([fresh(T.lo!), fresh(T.hi!)])), neg(sym(T.v))]));
const finite = (T: Int) => !!T.lo && !!T.hi && ![T.lo, T.hi].some(b => symbols(b).includes('∞'));

/** f(a + b − x), with sin(π/2 − x) read as cos x and so on */
function mirrored(T: Int): Node {
  const m = mirror(T);
  return tidy(turn(tidy(substitute(fresh(T.arg), T.v, m)), T.v));
}

/** sin(π/2 − x) = cos x, cos(π − x) = −cos x, sin(−x) = −sin x: a turned angle written plainly */
function turn(n: Node, v: string): Node {
  const go = (m: Node): Node => {
    if (m.k === 'fn' && (m.name === 'sin' || m.name === 'cos' || m.name === 'tan') && m.arg.k === 'add') {
      // angle c − u with c a multiple of π/2
      const c = m.arg.terms.filter(t => !dependsOn(t, v)), u = m.arg.terms.filter(t => dependsOn(t, v));
      const q = c.length && !symbols(add(c)).some(s => s !== 'π') ? (evaluate(add(c), {}) / Math.PI) * 2 : NaN;
      if (u.length && Math.abs(q - Math.round(q)) < 1e-9) {
        const w = tidy(neg(u.length === 1 ? u[0] : add(u))), k = ((Math.round(q) % 4) + 4) % 4;
        const f = (name: 'sin' | 'cos' | 'tan') => ({ k: 'fn', id: m.id, name, arg: w }) as Node;
        if (m.name === 'sin') return [neg(f('sin')), f('cos'), f('sin'), neg(f('cos'))][k];
        if (m.name === 'cos') return [f('cos'), f('sin'), neg(f('cos')), neg(f('sin'))][k];
        return k % 2 ? frac(num(1), f('tan')) : neg(f('tan'));
      }
    }
    const ks = kids(m);
    return ks.length ? rebuild(m, ks.map(go)) : m;
  };
  return go(n);
}

/** ∫ₐᵇ f(x) dx read from the other end: x → a + b − x */
export function reflect(e: Eq, sel: string | null): CheckedResult {
  const T = target(e, sel);
  if (!T) return { error: 'No integral here.' };
  if (!finite(T)) return { error: 'Reading an integral from its other end needs two bounds that are numbers or letters.' };
  const f = mirrored(T);
  if (key(f) === key(T.arg)) return { error: `It is the same from both ends: ${T.v} → ${toText(mirror(T))} changes nothing.` };
  return checked(e, { eq: replace(e, T.arg.id, f), label: `${T.v} → ${toText(mirror(T))}: the same area from the other end`, hints: newHints(), factor: one, select: T.id, rule: 'reflect' });
}

/** what f(x) + f(a + b − x) comes to: a number when it is one, else the sum tidied */
function paired(T: Int): { sum: Node; constant: boolean } | null {
  if (!finite(T) || symbols(T).some(s => s !== T.v && s !== 'π' && s !== 'e')) return null;
  const a = evaluate(T.lo!, {}), b = evaluate(T.hi!, {});
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  const ys = [0.13, 0.27, 0.41, 0.58, 0.72, 0.89].map(s => { const x = a + (b - a) * s; return evaluate(T.arg, { [T.v]: x }) + evaluate(T.arg, { [T.v]: a + b - x }); });
  if (!ys.every(Number.isFinite)) return null;
  if (ys.every(y => Math.abs(y - ys[0]) < 1e-10 * (1 + Math.abs(ys[0])))) { const c = Math.abs(ys[0]) < 1e-12 ? num(0) : knownNumber(ys[0]); return c ? { sum: c, constant: true } : null; }
  const h = newHints(), both = add([fresh(T.arg), mirrored(T)]);
  const oneF = combineFractions(both, h) ?? both;
  const sum = oneF.k === 'frac' ? tidy(frac(expandAll(oneF.num, h), oneF.den)) : tidy(expandAll(oneF, h));
  return { sum, constant: false };
}

/** half of f(x) + f(a + b − x): the integral averaged with its own reflection */
export function averaged(e: Eq, sel: string | null): CheckedResult & { constant?: boolean; simpler?: boolean } {
  const T = target(e, sel);
  if (!T) return { error: 'No integral here.' };
  if (!finite(T)) return { error: 'This needs two bounds that are numbers.' };
  const p = paired(T);
  if (!p) return { error: 'This needs an integral between two numbers.' };
  const m = toText(mirror(T));
  const next = p.constant && p.sum.k === 'num' && p.sum.v === 0 ? num(0)
    : mul([frac(num(1), num(2)), int(T.v, p.sum, fresh(T.lo!), fresh(T.hi!))]);
  const label = p.constant ? `averaged with ${T.v} → ${m}: the two add up to ${toText(p.sum)}` : `averaged with ${T.v} → ${m}`;
  const r = checked(e, { eq: replace(e, T.id, next), label, hints: newHints(), factor: one, select: null, rule: 'average with its reflection' });
  if (isErr(r)) return r;
  return Object.assign(r, { constant: p.constant, simpler: !p.constant && bare(T.arg, T.v) && !bare(p.sum, T.v) });
}
/** the letter outside every function: the x in x sin x */
function bare(n: Node, v: string): boolean {
  if (n.k === 'sym') return n.name === v;
  if (n.k === 'fn') return false;
  if (n.k === 'pow' && !dependsOn(n.base, v)) return false;
  return kids(n).some(c => bare(c, v));
}

/** ∫₀^∞ of something that swings forever: its waves (0 to π, π to 2π, …) summed, averaging the partial
 *  sums again and again so they settle */
function waves(f: (x: number) => number): number {
  const N = 24, S: number[] = [];
  let total = 0;
  for (let k = 0; k < N; k++) {
    const a = k * Math.PI, n = 200, h = Math.PI / n;
    for (let i = 0; i <= n; i++) { const x = a + i * h, y = x === 0 ? f(1e-9) : f(x); total += (y * h / 3) * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); }
    S.push(total);
  }
  let row = S.slice(4);
  while (row.length > 1) row = row.slice(1).map((y, i) => (y + row[i]) / 2);
  return row[0];
}

/** Definite integrals known by name, whose antiderivatives aren't ordinary functions. f is compared by
 *  value, so any way of writing it counts. */
export function knownIntegral(e: Eq, sel: string | null): Checked | null {
  const T = target(e, sel);
  if (!T || !T.lo || !T.hi || symbols(T).some(s => s !== T.v && !'πe∞'.includes(s))) return null;
  const lo = evaluate(T.lo, {}), hi = evaluate(T.hi, {}), f = (x: number) => evaluate(T.arg, { [T.v]: x });
  const at = (x: number, y: number) => Math.abs(x - y) < 1e-9 * (1 + Math.abs(y));
  const like = (g: (x: number) => number, xs: number[]) => { const c = f(xs[0]) / g(xs[0]); return Number.isFinite(c) && c !== 0 && xs.every(x => at(f(x), c * g(x))) ? c : null; };
  const done = (value: Node, c: number, name: string, by?: number): Checked | null => {
    const k = Math.abs(c - 1) < 1e-9 ? null : knownNumber(c);
    if (!k && Math.abs(c - 1) >= 1e-9) return null;
    const r = checked(e, { eq: replace(e, T.id, k ? tidy(mul([k, value])) : value), label: `known integral: ${name}`, hints: newHints(), factor: one, select: null, rule: 'known integral', ...(by === undefined ? {} : { check: () => [[c * evaluate(value, {}), by]] as [number, number][] }) });
    return isErr(r) ? null : r;
  };
  const pi = () => sym('π'), v = T.v;
  if (at(lo, 0) && at(hi, Math.PI / 2)) for (const [g, name] of [[Math.sin, 'sin'], [Math.cos, 'cos']] as const) {
    const c = like(x => Math.log(g(x)), [0.3, 0.7, 1.1, 1.4]);
    if (c) return done(neg(frac(mul([pi(), fn('ln', num(2))]), num(2))), c, `∫ ln(${name} ${v}) from 0 to π/2 is −π ln(2)/2`);
  }
  // ∫₀¹ (x² − 1)/ln x: each xᵏ/ln x diverges, together they are Σ c·ln(k + 1)
  if (at(lo, 0) && at(hi, 1) && T.arg.k === 'frac') {
    const g = (x: number) => f(x) * Math.log(x), P = polyOf(expandAll(tidy(mul([fresh(T.arg), fn('ln', sym(v))])), newHints()));
    if (P && P.v === v && P.c.every(c => c.q === 1) && Math.abs(P.c.reduce((s, c) => s + c.p, 0)) === 0 && [0.2, 0.5, 0.8].every(x => at(g(x), P.c.reduceRight((s, c) => s * x + c.p, 0)))) {
      const ts = P.c.map((c, k) => ({ c: c.p, k })).filter(x => x.c && x.k).reverse().map(({ c, k }) => (c === 1 ? fn('ln', num(k + 1)) : c === -1 ? neg(fn('ln', num(k + 1))) : mul([num(c), fn('ln', num(k + 1))])));
      return done(ts.length === 1 ? ts[0] : add(ts), 1, `∫ (${v}ᵃ − ${v}ᵇ)/ln(${v}) from 0 to 1 is ln((a + 1)/(b + 1))`);
    }
  }
  if (hi === Infinity && (lo === 0 || lo === -Infinity)) {
    const a = Math.log(f(1) / f(2)) / 3, half = lo === 0;
    const A = a > 0 ? knownNumber(a) : null, c = A && like(x => Math.exp(-a * x * x), [0.4, 1, 1.7, 2.2]);
    if (A && c) { const root = tidy(sqrt(frac(pi(), A))); return done(half ? frac(root, num(2)) : root, c, `e^(−a${v}²) from ${half ? '0' : '−∞'} to ∞ is ${half ? '√(π/a)/2' : '√(π/a)'}`); }
    if (half) {
      const s = like(x => Math.sin(x) / x, [0.4, 1, 1.7, 2.2]);
      if (s) return done(frac(pi(), num(2)), s, `∫ sin(${v})/${v} from 0 to ∞ is π/2`, waves(f));
      for (const n of [3, 4, 5, 6, 8]) { const c = like(x => 1 / (1 + x ** n), [0.4, 1, 1.7, 2.2]); if (c) return done(tidy(frac(pi(), mul([num(n), fn('sin', frac(pi(), num(n)))]))), c, `∫ 1/(1 + ${v}ⁿ) from 0 to ∞ is (π/n)/sin(π/n), n = ${n}`); }
    }
  }
  return null;
}
