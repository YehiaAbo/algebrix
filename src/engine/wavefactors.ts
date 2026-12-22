// A sum of waves as a product of two: sin x + sin 3x + sin 5x − cos x − cos 3x − cos 5x is
// (sin 3x − cos 3x)(2 cos 2x + 1). Pure. With s = sin(θ/2) and c = cos(θ/2), waves up to nθ are a form of
// degree 2n in s and c, so a polynomial in t = s/c with whole numbers. Its factors of even degree are
// sums of waves again, and the pair with the fewest terms is the one a person would find.
import { divide } from './polytools';
import { ratio } from './hidden';
import { gcd, rat } from './terms';

/** cos[0] + Σ cos[k] cos kθ + sin[k] sin kθ */
export interface Waves { cos: number[]; sin: number[] }

/** the waves f is made of, up to this many turns, read from its values; null unless their numbers are p/q */
function wavesIn(f: (at: number) => number, most: number): Waves | null {
  const N = 2 * most + 2, at = (j: number) => 0.137 + (2 * Math.PI * j) / N, ys = Array.from({ length: N }, (_, j) => f(at(j)));
  const nice = (x: number) => { const r = ratio(x, 1), h = Math.round(x * 64) / 64; return r ? r.p / r.q : Math.abs(x - h) < 1e-7 ? h : NaN; };
  const part = (g: (x: number) => number, k: number) => nice((ys.reduce((s, y, j) => s + y * g(k * at(j)), 0) * (k ? 2 : 1)) / N);
  const w: Waves = { cos: Array.from({ length: most + 1 }, (_, k) => part(Math.cos, k)), sin: Array.from({ length: most + 1 }, (_, k) => (k ? part(Math.sin, k) : 0)) };
  if ([...w.cos, ...w.sin].some(Number.isNaN)) return null;
  while (w.cos.length > 1 && !w.cos[w.cos.length - 1] && !w.sin[w.sin.length - 1]) { w.cos.pop(); w.sin.pop(); }
  return [0.4, 1.9, 3.3, 5.1].every(x => Math.abs(sumAt(w, x) - f(x)) < 1e-7 * (1 + Math.abs(f(x)))) ? w : null;
}
const sumAt = (w: Waves, x: number) => w.cos.reduce((s, c, k) => s + c * Math.cos(k * x) + w.sin[k] * Math.sin(k * x), 0);
const terms = (w: Waves) => [...w.cos, ...w.sin].filter(Boolean).length;

/* ---------- waves and polynomials ---------- */

const times = (a: number[], b: number[]) => a.reduce((out, x, i) => { b.forEach((y, j) => { out[i + j] += x * y; }); return out; }, Array<number>(a.length + b.length - 1).fill(0));
const power = (a: number[], n: number): number[] => (n ? times(a, power(a, n - 1)) : [1]);
/** the waves up to nθ as a polynomial in tan(θ/2), over (1 + t²)ⁿ: cos kθ + i sin kθ is (1 + it)²ᵏ over (1 + t²)ᵏ */
function inTan(w: Waves, n: number): number[] {
  const out = Array<number>(2 * n + 1).fill(0);
  w.cos.forEach((c, k) => {
    const turned = power([1, 1], 2 * k).map((b, m) => b * (m % 4 < 2 ? 1 : -1) * (m % 2 ? w.sin[k] : c));
    times(turned, power([1, 0, 1], n - k)).forEach((x, i) => { out[i] += x; });
  });
  return out;
}
/** and back: Σ gᵢ sⁱ c²ʲ⁻ⁱ as waves up to jθ */
const inWaves = (g: number[], j: number) => wavesIn(x => g.reduce((s, a, i) => s + a * Math.sin(x / 2) ** i * Math.cos(x / 2) ** (2 * j - i), 0), j);

/** the same polynomial with the smallest whole numbers, its first one positive; null when they aren't p/q */
function wholeNumbers(c: number[]): number[] | null {
  const rs = c.map(x => ratio(x * 64, 1));
  if (rs.some(r => !r)) return null;
  const L = rs.reduce((l, r) => (l * r!.q) / gcd(l, r!.q), 1), ps = rs.map(r => (r!.p * L) / r!.q), g = ps.reduce((a, p) => gcd(a, Math.abs(p)), 0);
  return g ? ps.map(p => (p / g) * (ps[ps.length - 1] < 0 ? -1 : 1) || 0) : null;
}

type Z = { re: number; im: number };
/** every root of c, by Durand and Kerner's method: all of them at once, each pushed away from the rest */
function rootsOf(c: number[]): Z[] {
  const n = c.length - 1, by = (a: Z, b: Z): Z => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
  const size = 1 + Math.max(...c.slice(0, n).map(x => Math.abs(x / c[n]))) ** (1 / 2);
  let zs = Array.from({ length: n }, (_, i): Z => ({ re: size * Math.cos(0.4 + (2 * Math.PI * i) / n), im: size * Math.sin(0.4 + (2 * Math.PI * i) / n) }));
  for (let turn = 0; turn < 400; turn++) {
    let moved = 0;
    zs = zs.map((z, i) => {
      const top = c.reduceRight<Z>((s, a) => { const p = by(s, z); return { re: p.re + a / c[n], im: p.im }; }, { re: 0, im: 0 });
      const under = zs.reduce<Z>((s, w, j) => (j === i ? s : by(s, { re: z.re - w.re, im: z.im - w.im })), { re: 1, im: 0 }), d = under.re ** 2 + under.im ** 2 || 1e-30;
      const step = by(top, { re: under.re / d, im: -under.im / d });
      moved = Math.max(moved, Math.abs(step.re) + Math.abs(step.im));
      return { re: z.re - step.re, im: z.im - step.im };
    });
    if (moved < 1e-13) break;
  }
  return zs;
}

/** f(θ), a sum of waves up to `most` turns, as a product of two sums of waves (up to a number in front) */
export function waveProduct(f: (at: number) => number, most = 7): [Waves, Waves] | null {
  const w = wavesIn(f, most), n = w ? w.cos.length - 1 : 0;
  if (!w || n < 2) return null;
  const P = wholeNumbers(inTan(w, n).reduceRight<number[]>((out, x) => (out.length || Math.abs(x) > 1e-9 ? [x, ...out] : out), []));
  if (!P) return null;
  // the pieces a factor is built from: a real root, a pair of others, or a root at t = ∞ (θ = π)
  const zs = P.length > 1 ? rootsOf(P) : [], units: { q: number[]; size: number }[] = [
    ...zs.filter(z => Math.abs(z.im) < 1e-6).map(z => ({ q: [-z.re, 1], size: 1 })), ...zs.filter(z => z.im >= 1e-6).map(z => ({ q: [z.re ** 2 + z.im ** 2, -2 * z.re, 1], size: 2 })),
    ...Array.from({ length: 2 * n + 1 - P.length }, () => ({ q: [1], size: 1 }))];
  let best: { cost: number; pair: [Waves, Waves] } | null = null;
  const seen = new Set<string>(), whole = P.map(x => rat(x)), lead = P[P.length - 1];
  const visit = (i: number, q: number[], size: number) => {
    if (size > n) return;
    if (i < units.length) { visit(i + 1, q, size); visit(i + 1, times(q, units[i].q), size + units[i].size); return; }
    if (!size || size % 2) return;
    const near = q.map(x => x * lead), G = near.every(x => Math.abs(x - Math.round(x)) < 0.02) ? wholeNumbers(near.map(Math.round)) : null, name = `${G}|${size}`;
    if (!G || seen.has(name)) return;
    seen.add(name);
    const { q: H, r } = divide(whole, G.map(x => rat(x)));
    if (r.length) return;
    const a = inWaves(G, size / 2), b = inWaves(H.map(x => x.p / x.q), n - size / 2), cost = a && b ? terms(a) + terms(b) : Infinity;
    if (a && b && cost < (best?.cost ?? Infinity)) best = { cost, pair: [a, b] };
  };
  visit(0, [1], 0);
  return best && (best as { pair: [Waves, Waves] }).pair;
}
