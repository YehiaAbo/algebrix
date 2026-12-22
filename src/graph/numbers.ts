// Numbers as a graph says them: a tick, a coordinate, and the exact value a coordinate has when it is
// one (√2, 5/3, π/6, (1 + √5)/2), found from its digits. Pure.
import { gcd } from '../engine/terms';

/** 3 decimals, the real minus sign, and ×10ⁿ when it is far from 1 */
export function fmt(x: number): string {
  const a = Math.abs(x), sign = x < 0 ? '−' : '';
  if (a >= 1e6 || (a > 0 && a < 1e-4)) {
    let p = Math.floor(Math.log10(a)), m = Math.round(a / Math.pow(10, p) * 100) / 100;
    if (m === 10) { m = 1; p++; }
    return `${sign}${m === 1 ? '' : `${m}·`}10${[...String(p)].map(c => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c])).join('')}`;
  }
  const r = a >= 100 ? Math.round(a * 10) / 10 : a >= 1 ? Math.round(a * 1000) / 1000 : Math.round(a * 10000) / 10000;
  return (r ? sign : '') + r;
}
/** a short decimal, which fmt shows exactly */
export const short = (x: number) => Math.abs(x) < 1e6 && Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-9 * (1 + Math.abs(x));

const near = (a: number, b: number) => Math.abs(a - b) <= 2e-11 * (1 + Math.abs(b));
/** x as p/q with q at most `most`, or null */
function ratio(x: number, most: number): Pt2 | null {
  for (let q = 1; q <= most; q++) { const p = Math.round(x * q); if (near(x, p / q)) return [p, q]; }
  return null;
}
type Pt2 = [number, number];
const over = (top: string, q: number) => (q === 1 ? top : `${top}/${q}`);
/** k√n with every square taken out of n */
function root(n: number): Pt2 { let k = 1; for (let d = Math.floor(Math.sqrt(n)); d > 1; d--) if (n % (d * d) === 0) { k = d; n /= d * d; break; } return [k, n]; }
const FREE = Array.from({ length: 60 }, (_, i) => i + 2).filter(n => root(n)[0] === 1);

const seen = new Map<number, string | null>();
/** the exact number with these digits, when there is a simple one: to eleven places, with small whole
 *  numbers in it, so a chance match is far rarer than one in a million */
export function exactly(x: number): string | null {
  if (!Number.isFinite(x)) return null;
  const hit = seen.get(x);
  if (hit !== undefined) return hit;
  const a = Math.abs(x), one = a > 1e5 ? null : single(a), v = one !== null ? (x < 0 && one !== '0' ? `−${one}` : one) : a > 1e5 ? null : pair(x) ?? logs(x);
  if (seen.size > 400) seen.clear();
  seen.set(x, v);
  return v;
}
/** a fraction, a part of π, a root, a part of e */
function single(a: number): string | null {
  if (a < 1e-11) return '0';
  const r = ratio(a, 60);
  if (r) return over(String(r[0]), r[1]);
  const p = ratio(a / Math.PI, 24);
  if (p) return over(p[0] === 1 ? 'π' : `${p[0]}π`, p[1]);
  const s = ratio(a * a, 90);
  // √(5/3) as √15/3: no root below the line
  if (s && s[0] && s[0] * s[1] < 5000) { const [k, n] = root(s[0] * s[1]), g = gcd(k, s[1]); return over(`${k / g === 1 ? '' : k / g}√${n}`, s[1] / g); }
  // what a bell curve is worth: √π, √π/2
  const g = ratio(a / Math.sqrt(Math.PI), 4);
  if (g && g[0]) return over(g[0] === 1 ? '√π' : `${g[0]}√π`, g[1]);
  const e = ratio(a / Math.E, 12);
  return e ? over(e[0] === 1 ? 'e' : `${e[0]}e`, e[1]) : null;
}
/** (k ± b√n)/c, as a quadratic's answers are */
function pair(x: number): string | null {
  for (let c = 1; c <= 8; c++) for (const n of FREE) for (let b = 1; b <= 6; b++) for (const sg of [1, -1]) {
    const k = Math.round(c * x - sg * b * Math.sqrt(n));
    if (!k || Math.abs(k) > 60 || !near(x, (k + sg * b * Math.sqrt(n)) / c)) continue;
    const rt = `${b === 1 ? '' : b}√${n}`, sum = k > 0 ? `${k} ${sg > 0 ? '+' : '−'} ${rt}` : sg > 0 ? `${rt} − ${-k}` : `−${-k} − ${rt}`;
    return c === 1 ? sum : `(${sum})/${c}`;
  }
  return null;
}
function logs(x: number): string | null {
  const l = ratio(Math.exp(x), 12);
  return l && l[0] > 0 && l[0] <= 200 ? `ln(${over(String(l[0]), l[1])})` : null;
}

/** a coordinate the best way there is: exact when short, else exact with a name, else rounded */
export const say = (x: number) => exactly(x) ?? fmt(x);
export const point = (p: number[]) => `(${p.map(say).join(', ')})`;

/** a round step about this long: 1, 2 or 5 times a power of ten */
export function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(raw))), r = raw / p;
  return (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * p;
}
export interface Ticks { step: number; minor: number; text: (x: number) => string }
/** where the numbers of an axis go; along an angle they are parts of π */
export function ticks(raw: number, angle = false): Ticks {
  if (angle && raw > 0.12 && raw < 40) {
    const parts = [1 / 12, 1 / 6, 1 / 4, 1 / 2, 1, 2, 4, 10], k = parts.reduce((b, q) => (Math.abs(Math.log(q * Math.PI / raw)) < Math.abs(Math.log(b * Math.PI / raw)) ? q : b));
    return { step: k * Math.PI, minor: k * Math.PI / (k === 1 / 4 || k >= 1 ? 4 : 3), text: x => exactly(Math.round(x / Math.PI / k) * k * Math.PI) ?? fmt(x) };
  }
  const step = niceStep(raw);
  return { step, minor: step / (Math.round(step / Math.pow(10, Math.floor(Math.log10(step) + 1e-9))) === 2 ? 4 : 5), text: fmt };
}
