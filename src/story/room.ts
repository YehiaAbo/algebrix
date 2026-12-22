// The room a path or an arrow stands in, in the plane or in space: its points made to fit the picture, one unit as
// long every way, and the axes through 0. In space it is seen a little from the right and from above.
import type { Pt } from '../graph/frame';
import { css } from '../graph/paint';
import { EYE } from '../graph/space';
import { name, part, stroke } from './scene';

export interface Room {
  spot: (p: number[]) => Pt;
  /** pixels to one unit */
  unit: number;
  axes(c: CanvasRenderingContext2D, i: number, names?: string[]): void;
}

const cp = Math.cos(EYE.pitch), sp = Math.sin(EYE.pitch);
/** before it is made to fit: across, and down */
const seen = (yaw: number) => (p: number[]): Pt => (p.length < 3 ? [p[0], -p[1]] : [p[0] * Math.cos(yaw) - p[1] * Math.sin(yaw), -(p[2] * cp + (p[0] * Math.sin(yaw) + p[1] * Math.cos(yaw)) * sp)]);

/** show: arrows that must not point straight at you; it is seen from another side if one does */
export function roomFor(points: number[][], W: number, H: number, pad = 13, show: number[][] = []): Room {
  const clear = (yaw: number) => Math.min(1, ...show.filter(v => Math.hypot(...v) > 0).map(v => Math.hypot(...seen(yaw)(v)) / Math.hypot(...v))), yaws = [EYE.yaw, -0.35, -1.1, 0.4, -1.5];
  const flat = seen(yaws.find(y => clear(y) > 0.45) ?? yaws.reduce((a, b) => (clear(b) > clear(a) ? b : a)));
  const ps = points.filter(p => p.every(Number.isFinite)).map(flat), xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), size = points[0]?.length ?? 2;
  const [l, r, u, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], unit = Math.min((W - 3 * pad) / Math.max(r - l, 1e-6), (H - 2 * pad) / Math.max(d - u, 1e-6));
  const spot = (p: number[]): Pt => { const [x, y] = flat(p); return [W / 2 + (x - (l + r) / 2) * unit, H / 2 + (y - (u + d) / 2) * unit]; };
  return {
    spot, unit,
    axes(c, i, names = ['x', 'y', 'z']) {
      const O = spot(Array(size).fill(0)), far = (W + H) * part(i, 0, 0.7);
      names.slice(0, size).forEach((v, k) => {
        const [a, b] = flat(Array.from({ length: size }, (_, j) => (j === k ? 1 : 0))), n = Math.hypot(a, b), e: Pt = [a / n, b / n];
        // where it leaves the picture, for its letter
        const out = Math.min(...[[e[0], O[0], W], [e[1], O[1], H]].map(([q, at, end]) => (Math.abs(q) < 1e-6 ? Infinity : ((q > 0 ? end - 9 : 9) - at) / q))), q: Pt = [O[0] + e[0] * out, O[1] + e[1] * out], side = size < 3 && k === 0 ? [0, -11] : [11, size < 3 ? 1 : 3];
        // (in the plane the whole line; in space the way it counts up, and a little of the way back)
        stroke(c, [[O[0] - e[0] * far * (size < 3 ? 1 : 0.06), O[1] - e[1] * far * (size < 3 ? 1 : 0.06)], [O[0] + e[0] * far, O[1] + e[1] * far]], css('--axis'), 1.1);
        if (Number.isFinite(out) && out > 14) name(c, v, Math.min(W - 9, Math.max(9, q[0] + side[0])), Math.min(H - 8, Math.max(9, q[1] + side[1])), css('--muted'), 13, part(i, 0.6, 1));
      });
    },
  };
}
