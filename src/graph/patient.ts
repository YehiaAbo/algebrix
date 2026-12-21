// Slow functions, sampled without holding up a key press. x² costs nothing; an integral at every point
// costs milliseconds, so its samples are worked out a little at a time and the graph redraws when they
// are in. Everything is remembered by what it is and where, so a frame that shows the same thing again
// pays nothing.
import type { Frame } from './frame';
import type { Fn1, Fn2 } from './sample';

/** ms a call may take and still be worked out on the spot */
const QUICK = 0.02;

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
      for (let i = 0; i < 6 && best >= QUICK; i++) { const t = performance.now(); for (let k = 0; k < 8; k++) f(); best = Math.min(best, (performance.now() - t) / 8); if (best > 1) break; }
      return best < QUICK;
    });
  }

  /** n values, a few ms at a time; null until they are all in */
  private table(key: string, n: number, at: (i: number) => number): Float64Array | null {
    const hit = this.memo.get(key) as Float64Array | undefined;
    if (hit) return hit;
    if (this.jobs.has(key)) return null;
    const out = new Float64Array(n);
    let i = 0;
    const run = (budget: number) => { const t = performance.now(); for (; i < n; i++) { if (performance.now() - t > budget) return false; out[i] = at(i); } return true; };
    if (run(8)) return this.keep(key, () => out);
    const slice = () => {
      if (!this.jobs.has(key)) return;
      if (run(10)) { this.jobs.delete(key); this.keep(key, () => out); this.ready(); } else this.jobs.set(key, window.setTimeout(slice, 0));
    };
    this.jobs.set(key, window.setTimeout(slice, 0));
    return null;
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
