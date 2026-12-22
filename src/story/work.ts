// What a field does along a path, in C: at each place its arrow, and as much of it as goes the path's way; that much, all
// along it, is ∫ F·dr. A height over the path instead is a wall, and ∫ f ds is its area.
import { Node } from '../engine/ast';
import { compile } from '../engine/compile';
import { entries } from '../engine/calcmoves';
import type { Pt } from '../graph/frame';
import { css, hue } from '../graph/paint';
import { given } from './given';
import { roomFor } from './room';
import { Scene, arrow, dot, name, part, shape, stroke } from './scene';

const N = 120;
/** of: F along the path (two entries), or the height there. everywhere: the field itself, for its arrows around the path */
export function workScene(r: Node, v: string, of: Node, everywhere: Node | null, ends: number[], going: boolean, say: string): Scene | null {
  const path = entries(r), pull = entries(of), [a, b] = ends.length === 2 && ends.every(Number.isFinite) ? ends : [0, /sin|cos/.test(JSON.stringify(r)) ? 2 * Math.PI : 1];
  if (path?.length !== 2 || (pull && pull.length !== 2) || a === b) return null;
  const vals = given(r, [v]), [x, y] = path.map(n => compile(n, [v], vals)), fs = (pull ?? [of]).map(n => compile(n, [v], given(of, [v]))), h = (b - a) / N;
  const ts = Array.from({ length: N + 1 }, (_, k) => a + k * h), run = ts.map((t): Pt => [x(t), y(t)]), way = ts.map((_, k): Pt => { const p = run[Math.max(0, k - 1)], q = run[Math.min(N, k + 1)], d = h * (Math.min(N, k + 1) - Math.max(0, k - 1)); return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; });
  const at = ts.map(t => fs.map(f => f(t)));
  if (![...run, ...at].flat().every(Number.isFinite)) return null;
  // what is added at each step, and so far
  const gain = ts.map((_, k) => (pull ? at[k][0] * way[k][0] + at[k][1] * way[k][1] : at[k][0] * Math.hypot(...way[k])));
  const total = gain.reduce<number[]>((s, g, k) => [...s, k ? s[k - 1] + ((g + gain[k - 1]) / 2) * h : 0], []), most = Math.max(...total.map(Math.abs)) || 1, big = Math.max(...at.map(p => Math.hypot(...p))) || 1;
  const F = everywhere && entries(everywhere)?.length === 2 ? entries(everywhere)!.map(n => compile(n, ['x', 'y'], given(everywhere, ['x', 'y']))) : null;
  return {
    base: `work ${v} ${a} ${b}`, say, ms: going ? 3200 : 0,
    draw(c, W, H, t, i) {
      // (room for the arrows too)
      const lean = 0.3 * Math.max(...[0, 1].map(j => Math.max(...run.map(p => p[j])) - Math.min(...run.map(p => p[j]))));
      const free = W - 64, wall = pull ? 0 : 0.3 * H, room = roomFor([...run, ...(pull ? run.map((p, k): Pt => [p[0] + (at[k][0] / big) * lean, p[1] + (at[k][1] / big) * lean]) : [])], free, H - wall, 16), spot = (p: number[]): Pt => { const [x, y] = room.spot(p); return [x, y + wall]; }, body = hue(0), force = hue(1), kept = hue(2), ink = css('--ink'), come = part(i, 0, 0.85);
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      c.save(); c.translate(0, wall); room.axes(c, i); c.restore();
      const O = spot([0, 0]), u = room.unit;
      if (F) for (let px = 14; px < free; px += 26) for (let py = 12; py < H; py += 24) {
        const w = F.map(f => f((px - O[0]) / u, (O[1] - py) / u)), l = Math.hypot(...w), k = Math.min(1, l / big) * 15;
        if (l > 1e-9 && Number.isFinite(l)) arrow(c, [px - (w[0] / l) * k / 2, py + (w[1] / l) * k / 2], [(w[0] / l) * k, (-w[1] / l) * k], css('--muted'), 0.38 * part(i, 0.2, 1));
      }
      const s = going ? part(t, 0.04, 0.96) * N : N * 0.18, k = Math.min(N, Math.floor(s)), P = spot(run[k]), dir = way[k], l = Math.hypot(...dir) || 1, line = run.map(spot);
      if (!pull) {
        // the wall, standing up from the path so far
        const up = (0.3 * H) / big, top = (j: number): Pt => [line[j][0], line[j][1] - at[j][0] * up], far = going ? k : N;
        for (let j = 0; j < far; j += 2) { const e = Math.min(far, j + 2); shape(c, [line[j], line[e], top(e), top(j)], force, 0.4 * come); }
        stroke(c, Array.from({ length: far + 1 }, (_, j) => top(j)), force, 1.8, come); stroke(c, [line[far], top(far)], force, 1.8, come);
      }
      stroke(c, line.slice(0, Math.max(2, Math.ceil(N * come) + 1)), body, 2.25);
      if (pull) {
        const f = at[k], reach = (0.36 * Math.min(free, H)) / big, on = (f[0] * dir[0] + f[1] * dir[1]) / l, o = part(i, 0.6, 1), tip: Pt = [P[0] + f[0] * reach, P[1] - f[1] * reach], foot: Pt = [P[0] + (dir[0] / l) * on * reach, P[1] - (dir[1] / l) * on * reach];
        // (as much of it as goes the path's way, straight down onto the path's direction)
        stroke(c, [tip, foot], ink, 1.1, 0.5 * o, [3, 4]);
        arrow(c, P, [tip[0] - P[0], tip[1] - P[1]], force, o);
        stroke(c, [P, foot], kept, 5, 0.95 * o);
      }
      dot(c, ...P, body, 4.5 * part(i, 0.5, 1) + 0.01, true);
      // so far, up for what goes with the path and down for what goes against it
      if (going) {
        const X = W - 32, down = Math.min(...total) < -1e-9, high = Math.max(...total) > 1e-9, base = down && high ? H / 2 : down ? 24 : H - 12, tall = down && high ? H / 2 - 24 : H - 46, so = total[k], Y = base - (so / most) * tall, o = part(t, 0, 0.08);
        stroke(c, [[X - 9, base], [X + 9, base]], css('--axis'), 1.2, o); stroke(c, [[X, base], [X, Y]], pull ? kept : force, 6, Math.abs(Y - base) > 0.5 ? o : 0);
        name(c, String(+(Math.abs(so) < 5e-4 ? 0 : so).toPrecision(3)).replace('-', '−'), X, Y + (so < -1e-9 ? 12 : -12), ink, 12.5, o);
      }
      c.restore();
    },
  };
}
