// Walking along a curve: where the next stop is, and the way there. It stops at whole numbers (or the finer
// steps the graph is drawn in) and at every point worth a look on the way: a root, a peak, a crossing. Pure.
import type { Pt } from './frame';
import { Fn1, Fn2, level } from './sample';

/** a height over one letter (swapped: that letter runs upward), or where f(x, y) is 0 */
export type Way = { f: Fn1; swapped?: boolean } | { zero: Fn2 };
/** the points passed, the stop last; on a curve that turns back, the way it was going there */
export interface Stretch { path: Pt[]; heading?: Pt }

const near = (a: number, b: number, size: number) => Math.abs(a - b) < 1e-6 * (size + Math.abs(b));
/** x, or the whole number of steps it is a hair away from */
const tidy = (x: number, step: number) => { const k = Math.round(x / step) * step; return near(x, k, step) ? +k.toFixed(12) : x; };

/** the next stop from here. spots: the points worth a look on this curve; unit: a pixel, in units. Null at the end of it */
export function onward(way: Way, spots: Pt[], from: Pt, dir: 1 | -1, step: number, unit: number, heading?: Pt): Stretch | null {
  return 'zero' in way ? round(way.zero, spots, from, dir, step, unit, heading) : along(way, spots, from, dir, step);
}

function along({ f, swapped }: { f: Fn1; swapped?: boolean }, spots: Pt[], from: Pt, dir: 1 | -1, step: number): Stretch | null {
  const i = swapped ? 1 : 0, put = (t: number): Pt => (swapped ? [f(t), t] : [t, f(t)]), t0 = from[i], hair = step * 1e-6;
  let t = (dir > 0 ? Math.floor(t0 / step + 1e-6) + 1 : Math.ceil(t0 / step - 1e-6) - 1) * step;
  const met = spots.filter(p => (p[i] - t0) * dir > hair && (t - p[i]) * dir > hair).sort((a, b) => (a[i] - b[i]) * dir)[0];
  if (met) t = met[i];
  // (where it has no value the next step that has one)
  else for (let n = 0; !Number.isFinite(f(t)); t += dir * step) if (++n > 40) return null;
  const stop = met ?? put(+t.toFixed(12)), path = Array.from({ length: 15 }, (_, k) => put(t0 + (stop[i] - t0) * (k + 1) / 16)).filter(p => p.every(Number.isFinite));
  return { path: [...path, stop] };
}

/** along f = 0 to the next place where x or y is on the graph's steps: round a circle of 5, (3, 4) and then (4, 3) */
function round(f: Fn2, spots: Pt[], from: Pt, dir: 1 | -1, step: number, unit: number, heading?: Pt): Stretch | null {
  const { grad, back } = level(f, unit * 1e-3), ds = 2 * unit, path: Pt[] = [];
  let p = from, last: Pt | undefined = heading;
  const on = (q: Pt): Pt => {
    const g = grad(q), l = Math.hypot(...g), w: Pt = [-g[1] / l, g[0] / l];
    // the way it was going; to begin with, the way that goes right (or up)
    const turn = last ? w[0] * last[0] + w[1] * last[1] : (Math.abs(w[0]) > 0.02 ? w[0] : w[1]) * dir;
    return turn < 0 ? [-w[0], -w[1]] : w;
  };
  for (let k = 0; k < 4000; k++) {
    const w = on(p), d = on([p[0] + w[0] * ds / 2, p[1] + w[1] * ds / 2]), next = back([p[0] + d[0] * ds, p[1] + d[1] * ds]);
    if (!next.every(Number.isFinite) || Math.hypot(next[0] - p[0], next[1] - p[1]) > 2 * ds) return null;
    last = d;
    if (Math.hypot(next[0] - from[0], next[1] - from[1]) > 6 * unit) {
      const met = spots.find(s => Math.hypot(s[0] - next[0], s[1] - next[1]) <= ds);
      if (met) return { path: [...path, met], heading: d };
      // the side it crosses a step of, the one it goes along faster first
      for (const i of Math.abs(d[0]) >= Math.abs(d[1]) ? [0, 1] : [1, 0]) {
        const [a, b] = [p[i] / step, next[i] / step], line = Math.round((a + b) / 2) * step;
        if ((p[i] - line) * (next[i] - line) > 0 || near(p[i], line, step)) continue;
        // there: the other letter alone brings it back onto the curve
        const j = 1 - i, at: Pt = [p[0], p[1]]; at[i] = line; at[j] = p[j] + (next[j] - p[j]) * (line - p[i]) / (next[i] - p[i] || 1);
        for (let n = 0; n < 6; n++) { const g = grad(at)[j]; if (Math.abs(g) < 1e-9) break; at[j] -= f(...at) / g; }
        if (!at.every(Number.isFinite) || Math.hypot(at[0] - next[0], at[1] - next[1]) > 2 * ds) continue;
        return { path: [...path, [tidy(at[0], step), tidy(at[1], step)]], heading: d };
      }
    }
    path.push(next);
    p = next;
  }
  return null;
}

/** the point of f = 0 this close to a place, or null */
export function nearest(f: Fn2, at: Pt, unit: number): Pt | null {
  const { grad } = level(f, unit * 1e-3);
  let p = at;
  for (let k = 0; k < 12; k++) {
    const g = grad(p), q = f(...p) / (g[0] ** 2 + g[1] ** 2), d: Pt = [g[0] * q, g[1] * q], l = Math.hypot(...d);
    if (!Number.isFinite(l)) return null;
    // (a long step is cut short, so that it stays with the part of the curve it is beside)
    const cut = Math.min(1, 12 * unit / (l || 1));
    p = [p[0] - d[0] * cut, p[1] - d[1] * cut];
    if (l < unit * 1e-4) return p;
  }
  return null;
}
