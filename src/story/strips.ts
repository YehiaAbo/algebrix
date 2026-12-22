// An area cut into thin strips, and the same strips measured along something else. A substitution
// changes how wide each strip is and how tall, never how much it holds: that is the whole move, and
// it is what the picture in C shows. Everything here is in parts of the picture (0 to 1). Pure.
import type { Fn1 } from '../graph/sample';

export interface Strips {
  /** the ends of the strips across the picture, one more than there are strips */
  at: number[];
  /** how tall each is; below the axis when negative */
  up: number[];
}

/** f from a to b, in n strips of one width */
export function cut(f: Fn1, a: number, b: number, n: number): Strips {
  const at = Array.from({ length: n + 1 }, (_, i) => i / n);
  return { at, up: at.slice(1).map((_, i) => tame(f(a + (b - a) * (i + 0.5) / n))) };
}

/** the same strips along g: each as wide as g moves across it, and as tall as keeps what it holds */
export function remeasure(s: Strips, g: Fn1, a: number, b: number): Strips {
  const n = s.up.length, G = g(b) - g(a), at = s.at.map(p => (g(a + (b - a) * p) - g(a)) / G);
  return { at, up: s.up.map((y, i) => { const w = Math.abs(at[i + 1] - at[i]); return w > 1e-9 ? tame((y / n) / w) : 0; }) };
}

/** on the way from one to the other: the ends slide, and each strip keeps what it holds all the way */
export function between(p: Strips, q: Strips, t: number): Strips {
  const at = p.at.map((x, i) => x + (q.at[i] - x) * t);
  return { at, up: p.up.map((y, i) => { const held = y * (p.at[i + 1] - p.at[i]), w = Math.abs(at[i + 1] - at[i]); return w > 1e-9 ? held / w : 0; }) };
}

const tame = (y: number) => (Number.isFinite(y) ? Math.max(-1e6, Math.min(1e6, y)) : 0);
export const samples = (a: number, b: number, n = 48) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);

/** where to show an antiderivative's area when it has no bounds of its own: a stretch where f is
 *  above the axis and tame, and each of the functions the move measures along keeps going one way.
 *  Best where the area closes by itself: from 0 or a zero of f to the next, or to where f ends */
const PLAIN: [number, number][] = [[0, 2], [0, 1], [0, 1.5], [0, 3], [1, 3], [1, 2], [0.2, 2], [0.1, 0.9], [2, 4], [-1, 1], [-2, 0], [-1, 0]];
export function stretch(f: Fn1, along: Fn1[] = [], above: Fn1[] = []): [number, number] | null {
  // where f crosses the axis, or stops being defined, near 0
  const marks = new Set<number>([0]), ok = (x: number) => Number.isFinite(f(x));
  for (let k = -60; k < 60; k++) {
    let a = k / 10, b = (k + 1) / 10;
    const fa = f(a), crosses = ok(a) && ok(b) && fa * f(b) < 0, ends = ok(a) !== ok(b);
    if (fa === 0) marks.add(a);
    if (!crosses && !ends) continue;
    for (let q = 0; q < 40; q++) { const m = (a + b) / 2; if (crosses ? fa * f(m) > 0 : ok(m) === ok(k / 10)) a = m; else b = m; }
    marks.add(ends ? (ok(k / 10) ? a : b) : (a + b) / 2);
  }
  const ms = [...marks].sort((a, b) => a - b).slice(0, 12), closed = ms.flatMap((a, i): [number, number][] => ms.slice(i + 1, i + 3).map(b => [a, b]));
  let best: [number, number] | null = null, score = 0;
  for (const [a, b] of [...closed, ...PLAIN]) {
    if (b - a < 0.3 || b - a > 7) continue;
    const xs = samples(a, b), ys = xs.map(f), inner = ys.slice(1, -1);
    if (!inner.every(Number.isFinite)) continue;
    const size = inner.map(Math.abs), top = Math.max(...size), mean = size.reduce((s, y) => s + y, 0) / size.length;
    if (top < 1e-9 || top > 1e4) continue;
    const up = inner.filter(y => y > -1e-9).length / inner.length;
    const oneWay = along.every(g => { const vs = xs.map(g); if (!vs.every(Number.isFinite)) return false; const d = Math.sign(vs[vs.length - 1] - vs[0]); return d !== 0 && vs.every((v, i) => !i || d * (v - vs[i - 1]) >= -1e-9); });
    if (!oneWay || above.some(g => xs.some(x => !(g(x) >= -1e-9)))) continue;
    // full of area, all of it above, with a shape to it (a flat line shows nothing), from 0 or near it, on the right if it can
    const shut = [a, b].filter(x => Math.abs(f(x)) < 1e-6 * top).length;
    const s = up * up * (0.35 + mean / top) * (Math.max(...inner) - Math.min(...inner) > 0.05 * top ? 1 : 0.6) * (1 + 0.3 * shut) / (1 + 0.04 * Math.abs(a + b)) * (a === 0 || b === 0 ? 1.3 : 1) * (a + b < -1e-9 ? 0.8 : 1);
    if (s > score + 1e-9) { score = s; best = [a, b]; }
  }
  return best;
}
