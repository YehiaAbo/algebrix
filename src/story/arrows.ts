// Arrows from 0 and what is asked of them: how long one is, the same way one long, and of two the angle between them, the
// shadow of one on the other, and the arrow square to both.
import type { Pt } from '../graph/frame';
import { css, hue } from '../graph/paint';
import { roomFor } from './room';
import { Scene, arrow, dot, mix, name, part, shape, stroke } from './scene';

export type Ask = 'still' | 'long' | 'one' | 'dot' | 'angle' | 'shadow' | 'cross';

const by = (p: number[], q: number[]) => p.reduce((s, x, i) => s + x * q[i], 0), long = (p: number[]) => Math.hypot(...p), times = (p: number[], k: number) => p.map(x => x * k), and = (p: number[], q: number[]) => p.map((x, i) => x + q[i]);
const crossed = (p: number[], q: number[]) => [0, 1, 2].map(i => p[(i + 1) % 3] * q[(i + 2) % 3] - p[(i + 2) % 3] * q[(i + 1) % 3]);
const say = (x: number) => String(+x.toPrecision(3)).replace('-', '−');

/** another arrow to show it with, when none was given: turned a little, not as long */
function another(a: number[]): number[] {
  const k = 0.85, [c, s] = [Math.cos(0.85), Math.sin(0.85)];
  return a.length < 3 ? [k * (a[0] * c - a[1] * s), k * (a[0] * s + a[1] * c)] : (n => and(times(a, k * c), times(crossed(n, a), (k * s) / long(n))))(Math.hypot(a[0], a[1]) > 1e-6 ? [0, 0, 1] : [1, 0, 0]);
}

export function arrowScene(a: number[], other: number[] | null, ask: Ask, words: string): Scene | null {
  const size = a.length, two = ask === 'dot' || ask === 'angle' || ask === 'shadow' || ask === 'cross', b = two ? other ?? another(a) : other;
  if ((size !== 2 && size !== 3) || !a.every(Number.isFinite) || long(a) < 1e-9 || (b && (b.length !== size || !b.every(Number.isFinite) || long(b) < 1e-9)) || (ask === 'cross' && size < 3)) return null;
  const O = Array(size).fill(0), L = long(a), cast = b ? times(b, by(a, b) / by(b, b)) : O, big = b ? Math.max(L, long(b)) : L;
  const up = b && size === 3 ? (n => times(n, long(n) > 1.15 * big ? (1.15 * big) / long(n) : 1))(crossed(a, b)) : O;
  // along each axis in turn, to its tip
  const legs = a.reduce<number[][]>((ps, _, i) => [...ps, a.map((x, j) => (j <= i ? x : 0))], [O]);
  return {
    base: `arrow ${a}`, say: words, ms: ask === 'cross' ? 2200 : 1700,
    draw(c, W, H, t, i) {
      const { spot, axes, unit } = roomFor([O, a, ...legs, ...(b ? [b, cast] : []), ...(ask === 'cross' && b ? [and(a, b), up] : [])], W, H, 17, size === 3 ? [a, ...(b ? [b] : []), ...(ask === 'cross' ? [up] : [])] : []), A = hue(0), B = hue(1), C = hue(2), ink = css('--ink'), o = part(i, 0, 0.9);
      const send = (p: number[], color: string, k: number, alpha = 1, from = O) => { const s = spot(from), e = spot(and(from, times(p, k))); arrow(c, s, [e[0] - s[0], e[1] - s[1]], color, alpha); };
      const mid = (p: number[], q: number[], d: Pt = [0, 0]): Pt => { const [x, y] = spot(p), [u, v] = spot(q); return [Math.min(W - 14, Math.max(14, (x + u) / 2 + d[0])), Math.min(H - 9, Math.max(9, (y + v) / 2 + d[1]))]; };
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      axes(c, i);
      if (ask === 'still' || ask === 'long') {
        legs.slice(1).forEach((p, k) => {
          const go = ask === 'long' ? part(t, 0.05 + k * 0.16, 0.25 + k * 0.16) : 0, q = legs[k];
          stroke(c, [spot(q), spot(p)], css('--muted'), 1.2, 0.8 * part(i, 0.5, 1), [3, 4]);
          if (go > 0) stroke(c, [spot(q), spot(and(q, times(and(p, times(q, -1)), go)))], [B, C, hue(3)][k], 2.6);
          if (Math.abs(a[k]) > 1e-9) name(c, say(Math.abs(a[k])), ...mid(q, p, k === 0 && size === 2 ? [0, a[1] > 0 ? 11 : -11] : k === 2 || size === 2 ? [a[0] < 0 && size === 2 ? -13 : 13, 0] : [0, 12]), [B, C, hue(3)][k], 13, go);
        });
        send(a, A, o);
        if (ask === 'long') name(c, say(L), ...mid(O, a, size === 3 ? [-15, 11] : [a[0] * (a[1] || 1) < 0 ? 12 : -12, -9]), ink, 14.5, part(t, 0.65, 0.9));
      } else if (ask === 'one') {
        const k = mix(1, 1 / L, part(t, 0.1, 0.85));
        if (size === 2) stroke(c, Array.from({ length: 61 }, (_, j): Pt => spot([Math.cos(j * Math.PI / 30), Math.sin(j * Math.PI / 30)])), css('--muted'), 1.2, part(t, 0, 0.2), [3, 4]);
        send(a, A, o, 1 - 0.75 * part(t, 0.1, 0.4)); if (t > 0) send(a, A, k);
        const e = spot(times(a, 1 / L)); name(c, '1', e[0] + 13, e[1] - 9, ink, 14, part(t, 0.8, 1));
      } else if (b) {
        send(b, B, two && !other ? o : o, other ? 1 : 0.6); send(a, A, o);
        if (ask === 'angle') {
          const u = times(a, 1 / L), rest = and(b, times(u, -by(b, u))), v = times(rest, 1 / (long(rest) || 1)), full = Math.acos(Math.max(-1, Math.min(1, by(a, b) / (L * long(b))))), r = Math.min(0.42 * Math.min(L, long(b)), 34 / unit), go = part(t, 0.08, 0.8), arc = Array.from({ length: 33 }, (_, j) => (j / 32) * full * go).map(w => and(times(u, r * Math.cos(w)), times(v, r * Math.sin(w))));
          shape(c, [spot(O), ...arc.map(spot)], C, 0.18 * go); stroke(c, arc.map(spot), C, 2.4, part(t, 0, 0.12));
          const h = and(times(u, Math.cos(full / 2)), times(v, Math.sin(full / 2))), [x, y] = spot(times(h, r + 17 / unit));
          name(c, `${say(+((full * 180) / Math.PI).toFixed(0))}°`, x, y, ink, 13.5, part(t, 0.7, 0.95));
        } else if (ask === 'cross') {
          const go = part(t, 0.05, 0.5), [p, q, s] = [a, and(a, times(b, go)), times(b, go)].map(spot);
          shape(c, [spot(O), p, q, s], C, 0.22); stroke(c, [p, q, s], css('--muted'), 1.2, go, [3, 4]);
          send(up, C, part(t, 0.48, 0.95));
        } else {
          // the tip of the one, straight down onto the line the other is on
          const s = spot(times(b, -4)), e = spot(times(b, 4)), fall = part(t, 0.08, 0.5), foot = spot(and(a, times(and(cast, times(a, -1)), fall)));
          stroke(c, [s, e], css('--muted'), 1.1, 0.5 * part(t, 0, 0.15), [3, 4]); stroke(c, [spot(a), foot], ink, 1.3, 0.7 * part(t, 0, 0.1), [4, 4]);
          if (ask === 'shadow') send(cast, C, part(t, 0.45, 0.95));
          else { stroke(c, [spot(O), spot(times(cast, part(t, 0.45, 0.9)))], C, 4.4, 0.9 * part(t, 0.45, 0.5)); if (other) name(c, say(by(a, b)), W - 10, 13, ink, 14.5, part(t, 0.85, 1), 'right'); }
        }
      }
      dot(c, ...spot(O), ink, 2.6 * o + 0.01);
      c.restore();
    },
  };
}
