// Slow functions, sampled without holding up a key press. x² costs nothing; an integral at every point
// costs milliseconds, so its samples are worked out a little at a time and the graph redraws when they
// are in. Everything is remembered by what it is and where, so a frame that shows the same thing again
// pays nothing. A search that has to have its answer now (where do the sides meet?) gives up instead.
import { Node, key, walk } from '../engine/ast';
import { compile } from '../engine/compile';
import type { Frame } from './frame';
import type { Fn1, Fn2 } from './sample';

/** ms a call may take and still be worked out on the spot */
const QUICK = 0.02;
/** ms a picture may take in all in the background: an ∫∫ with a letter in it would go on for minutes */
const WORTH = 2500;
/** ms a key press may wait for a search over functions that cost milliseconds a point */
const HOLD = 12;

let until = Infinity;
class Slow extends Error {}
/** f(), or `or` once the slow functions in it have used up their time */
export function soon<T>(f: () => T, or: () => T): T {
  const was = until;
  until = Math.min(was, performance.now() + HOLD);
  try { return f(); } catch (e) { if (!(e instanceof Slow)) throw e; until = was; return or(); } finally { until = was; }
}
const SLOW = new Set(['int', 'lim', 'sum', 'call', 'deriv']);
/** compile(), for a search inside soon(): a function that may be slow looks at the clock */
export function timed(n: Node, vars: string[], given: Record<string, number> = {}): (...xs: number[]) => number {
  const f = compile(n, vars, given);
  let slow = false;
  walk(n, m => { if (SLOW.has(m.k)) slow = true; });
  return slow ? (...xs) => { if (performance.now() > until) throw new Slow(); return f(...xs); } : f;
}

export class Patient {
  private memo = new Map<string, unknown>();
  private jobs = new Map<string, number>();
  constructor(private ready: () => void) {}

  keep<T>(key: string, f: () => T): T {
    if (this.memo.has(key)) return this.memo.get(key) as T;
    const v = f();
    if (this.memo.size > 160) this.memo.clear();
    this.memo.set(key, v);
    return v;
  }

  /** is f quick enough for as many points as one likes? Its best of a few tries: the first calls of
   *  anything are slow, and so is one the browser interrupts */
  quick(key: string, f: () => unknown): boolean {
    return this.keep(`quick ${key}`, () => {
      let best = Infinity;
      const t0 = performance.now();
      f(); f();
      if (performance.now() - t0 > 2) return false;
      for (let i = 0; i < 6 && best >= QUICK; i++) { const t = performance.now(); for (let k = 0; k < 8; k++) f(); best = Math.min(best, (performance.now() - t) / 8); if (best > 1) break; }
      return best < QUICK;
    });
  }

  /** n values, a few ms at a time; null until they are all in, and for good when they would take too long */
  private table(key: string, n: number, at: (i: number) => number): Float64Array | null {
    const hit = this.memo.get(key) as Float64Array | null | undefined;
    if (hit) return hit;
    if (this.jobs.has(key) || this.memo.has(key)) return null;
    const out = new Float64Array(n);
    let i = 0;
    const run = (budget: number) => { const t = performance.now(); for (; i < n; i++) { if (performance.now() - t > budget) return false; out[i] = at(i); } return true; };
    const t0 = performance.now();
    if (run(8)) return this.keep(key, () => out);
    if ((performance.now() - t0) / i * n > WORTH) return this.keep(key, () => null);
    const slice = () => {
      if (!this.jobs.has(key)) return;
      if (run(10)) { this.jobs.delete(key); this.keep(key, () => out); this.ready(); } else this.jobs.set(key, window.setTimeout(slice, 0));
    };
    this.jobs.set(key, window.setTimeout(slice, 0));
    return null;
  }

  /** n in one letter as drawn: itself when quick, else smooth between samples taken in the background
   *  (null until they are in). real: n itself. every: px between the points a pen needs */
  fn1(n: Node, letter: string, values: Record<string, number>, F: Frame, sig = ''): { f: Fn1; real: Fn1; every: number } | null {
    const f = compile(n, [letter], values), id = `${key(n)} ${letter} ${Object.entries(values).map(([k, x]) => `${k}=${x}`).join()}${sig}`;
    if (this.quick(id, () => f(F.ux(F.W * 0.37)))) return { f, real: f, every: 2 };
    const g = this.smooth1(id, f, F);
    return g && { f: g, real: timed(n, [letter], values), every: 4 };
  }

  /** a slow f of one letter as straight lines between its samples across the view */
  smooth1(key: string, f: Fn1, F: Frame, n = 160): Fn1 | null {
    const lo = F.x0, dx = (F.x1 - lo) / n, T = this.table(`1 ${key} ${F.key}`, n + 1, i => f(lo + i * dx));
    return T && (x => { const u = (x - lo) / dx, i = Math.floor(u); return i < 0 || i >= n ? NaN : T[i] + (T[i + 1] - T[i]) * (u - i); });
  }

  /** the same for two letters, on a grid */
  smooth2(key: string, f: Fn2, F: Frame, n = 54): Fn2 | null {
    const m = Math.max(12, Math.round(n * F.H / F.W)), dx = (F.x1 - F.x0) / n, dy = (F.y1 - F.y0) / m, { x0, y0 } = F;
    const T = this.table(`2 ${key} ${F.key}`, (n + 1) * (m + 1), k => f(x0 + (k % (n + 1)) * dx, y0 + Math.floor(k / (n + 1)) * dy));
    return T && ((x, y) => {
      const u = (x - x0) / dx, v = (y - y0) / dy, i = Math.min(n - 1, Math.floor(u)), j = Math.min(m - 1, Math.floor(v));
      if (i < 0 || j < 0) return NaN;
      const p = u - i, q = v - j, k = j * (n + 1) + i;
      return (T[k] * (1 - p) + T[k + 1] * p) * (1 - q) + (T[k + n + 1] * (1 - p) + T[k + n + 2] * p) * q;
    });
  }

  /** another picture, or another view: samples for the last one are no use now */
  stop() { for (const t of this.jobs.values()) clearTimeout(t); this.jobs.clear(); }
}
