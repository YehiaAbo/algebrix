// ∫ from a to b as the area under its curve. Its two ends can be taken hold of, which changes the bound
// on the stage. A substitution reshapes it: the area is cut into strips, and on the way from the old
// curve to the new one every strip gets wider or narrower and shorter or taller, never bigger or smaller.
import { Int, evaluate } from '../engine/ast';
import type { Drawn } from './plane';
import { fmt, say } from './numbers';
import { Pen, css, hue } from './paint';
import { Frame, Pt, clamp } from './frame';
import { Patient, soon, timed } from './patient';
import { curve } from './sample';

/** a value the best way: exact when it has a name, with its size beside it */
export const worth = (x: number) => { const t = say(x); return /[√πe/(]/.test(t) ? `${t} ≈ ${fmt(x)}` : t; };

/** the outline of an area at M + 1 places from its lower bound to its upper one, and how high it is there */
export interface Outline { x: number[]; y: number[] }
const M = 240, STRIPS = 20;

/** two integrals worth the same, as the same strips: each place in the first with the place in the
 *  second that has as much area before it. Null when they aren't the same areas (or have no end) */
export function reshape(a: Int, b: Int): [Outline, Outline] | null {
  const [A, B] = soon(() => [running(a), running(b)], () => [null, null]);
  if (!A || !B || Math.abs(A.all - B.all) > 2e-3 * A.all || A.all < 1e-9) return null;
  const same = [0, 0.3, 0.7, 1].every(t => { const x = A.lo + (A.hi - A.lo) * t; return Math.abs(A.lo - B.lo) + Math.abs(A.hi - B.hi) < 1e-9 && Math.abs(A.f(x) - B.f(x)) < 1e-6 * (1 + Math.abs(A.f(x))); });
  if (same) return null;
  const from: Outline = { x: [], y: [] }, to: Outline = { x: [], y: [] };
  for (let i = 0, j = 0; i <= M; i++) {
    const x = A.lo + (A.hi - A.lo) * i / M, s = (A.sum[i * FINE] / A.all) * B.all;
    while (j < B.sum.length - 2 && B.sum[j + 1] < s) j++;
    const step = B.sum[j + 1] - B.sum[j], u = i === M ? B.hi : B.lo + (B.hi - B.lo) * (j + (step > 0 ? Math.min(1, Math.max(0, (s - B.sum[j]) / step)) : 0)) / (B.sum.length - 1);
    from.x.push(x); from.y.push(tame(A.f(x)));
    to.x.push(u); to.y.push(tame(B.f(u)));
  }
  return [from, to];
}
const FINE = 16, tame = (y: number) => (Number.isFinite(y) ? y : 0);
/** how much there is under |f| up to each of M·FINE places */
function running(n: Int) {
  const lo = evaluate(n.lo!, {}), hi = evaluate(n.hi!, {}), f = timed(n.arg, [n.v]);
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || lo === hi) return null;
  const N = M * FINE, h = Math.abs(hi - lo) / N, sum = [0];
  for (let i = 0; i < N; i++) sum.push(sum[i] + h * Math.abs(tame(f(lo + (hi - lo) * (i + 0.5) / N))));
  return Number.isFinite(sum[N]) ? { lo, hi, f, sum, all: sum[N] } : null;
}

/** part of the way (0 to 1) from one outline to the other. Widths go evenly from one to the other, and a
 *  height is what keeps each strip's area; a side that turns over (u = 4 − x²) just turns */
export function between([a, b]: [Outline, Outline], t: number): Outline {
  const turns = (a.x[M] - a.x[0]) * (b.x[M] - b.x[0]) < 0;
  return {
    x: a.x.map((x, i) => x + (b.x[i] - x) * t),
    y: a.y.map((p, i) => { const q = b.y[i]; return turns || p * q < 0 ? p + (q - p) * t : t <= 0 ? p : t >= 1 ? q : p && q ? 1 / ((1 - t) / p + t / q) : 0; }),
  };
}

/** the outline, its strips and the number it is worth, which stays the same all the way */
export function drawReshaped(pen: Pen, work: Patient, [was, now]: [Int, Int], ends: [Outline, Outline], t: number) {
  const { F } = pen, o = between(ends, t), value = evaluate(now, {}), at = (i: number): Pt => [F.X(o.x[i]), F.Y(o.y[i])], foot = (i: number): Pt => [F.X(o.x[i]), F.Y(0)];
  for (let k = 0; k < STRIPS; k++) {
    const i = Math.round((k * M) / STRIPS), j = Math.round(((k + 1) * M) / STRIPS), top = Array.from({ length: j - i + 1 }, (_, q) => at(i + q)), up = o.y.slice(i, j + 1).reduce((s, y) => s + y, 0) >= 0;
    pen.fill([[foot(i), ...top, foot(j)]], hue(up ? 0 : 1), 0.22);
    // the cuts show while it moves, and are gone when it stands
    if (k) pen.pieces([[foot(i), at(i)]], hue(up ? 0 : 1), { width: 1.25, alpha: 0.7 * Math.min(1, 5 * t, 4 * (1 - t)) });
  }
  pen.pieces([o.x.map((_, i) => at(i))], hue(0));
  // the rest of each curve, going and coming
  for (const [n, a] of [[was, 1 - 6 * t], [now, 6 * t - 5]] as const) { const g = a > 0 && work.fn1(n.arg, n.v, {}, F); if (g) pen.pieces(curve(g.f, F, { every: g.every }), hue(0), { alpha: a }); }
  nameArea(pen, o.x, o.y, say(value));
}
/** the number an area is worth, in the middle of the larger of its two parts (above the axis or below) */
function nameArea(pen: Pen, xs: number[], ys: number[], text: string) {
  const { F } = pen, w = xs.map((x, i) => Math.abs((xs[i + 1] ?? x) - x)), mass = (s: number) => ys.reduce((m, y, i) => m + Math.max(0, s * y) * w[i], 0), s = mass(1) >= mass(-1) ? 1 : -1;
  const at = ys.reduce((m, y, i) => m + Math.max(0, s * y) * w[i] * xs[i], 0) / (mass(s) || 1), i = xs.reduce((b, x, j) => (Math.abs(x - at) < Math.abs(xs[b] - at) ? j : b), 0), y = F.Y(ys[i] / 2);
  // inside when it fits, else just off either side of that part
  const long = 8 * text.length, part = xs.filter((_, j) => s * ys[j] > 0.5 * s * ys[i]).map(F.X), l = Math.min(...part), r = Math.max(...part), room = r - l > long + 16 && Math.abs(F.Y(0) - y) > 14;
  // clear of the numbers up the axis
  const X = F.X(xs[i]), off = Math.abs(X - F.X(0)) < long / 2 + 6 ? F.X(0) + long / 2 + 12 : X;
  pen.name(room ? [[off < r ? off : X, y]] : [[r + 14 + long / 2, y], [l - 14 - long / 2, y], [F.X(xs[i]), y]], text);
}

/** hot: the end the pointer is on or holds (0 the lower bound, 1 the upper) */
export function drawArea(pen: Pen, work: Patient, n: Int, id: string, hot = -1): Drawn {
  const { F } = pen, g = work.fn1(n.arg, n.v, {}, F), of = { n: n.arg, v: n.v, given: {} }, A = hue(0), out: Drawn = { spots: [], tracks: [], facts: new Map() }, a = evaluate(n.lo!, {}), b = evaluate(n.hi!, {}), value = evaluate(n, {});
  if (Number.isFinite(value)) out.facts.set(id, `area ${worth(value)}`);
  if (!g) return out;
  const { f } = g, lo = Math.max(Math.min(a, b), F.x0), hi = Math.min(Math.max(a, b), F.x1);
  if (hi > lo) {
    // up counts for it, down against: the two parts in two colours
    const k = Math.max(2, Math.ceil((F.X(hi) - F.X(lo)) / 2)), xs = Array.from({ length: k + 1 }, (_, i) => lo + (hi - lo) * i / k);
    for (const s of [1, -1]) {
      const top: Pt[] = xs.map(x => { const y = f(x); return [F.X(x), F.Y(Number.isFinite(y) ? s * Math.max(0, s * Math.max(-1e6, Math.min(1e6, y))) : 0)]; });
      pen.fill([[[F.X(lo), F.Y(0)], ...top, [F.X(hi), F.Y(0)]]], s > 0 ? A : hue(1), 0.22, of);
    }
    // its value inside the part of it in view when that is wide enough, else beside it
    if (Number.isFinite(value)) nameArea(pen, xs, xs.map(x => { const y = f(x); return Number.isFinite(y) ? clamp(y, Math.min(0, F.y0), Math.max(0, F.y1)) : 0; }), say(value));
  }
  pen.pieces(curve(f, F, { every: g.every }), A, { of });
  // its ends, each with a knob on the axis to take it by
  [a, b].forEach((x, i) => {
    if (!Number.isFinite(x)) return;
    const y = f(x), on = i === hot;
    pen.pieces([[[F.X(x), F.Y(0)], [F.X(x), F.Y(Number.isFinite(y) ? y : 0)]]], A, { width: on ? 2.5 : 1.5, alpha: on ? 1 : 0.7 });
    pen.knob(F.X(x), F.Y(0), A, on ? 6.5 : 4.5);
    if (on) pen.tag(F.X(x), F.Y(0), `${n.v} = ${say(x)}`, css('--ink'), true);
  });
  out.tracks.push({ line: id, color: A, way: { f }, at: px => { const x = F.ux(px), y = f(x); return Number.isFinite(y) ? [x, y] : null; } });
  return out;
}

/** the end of the area under this point: its knob, or the edge that stands on it. −1 for none */
export function endAt(n: Int, F: Frame, px: number, py: number): number {
  const f = timed(n.arg, [n.v]);
  const far = [n.lo!, n.hi!].map(b => { const x = evaluate(b, {}), y = f(x), [p, q] = [F.Y(0), F.Y(Number.isFinite(y) ? y : 0)]; return Number.isFinite(x) && py > Math.min(p, q) - 10 && py < Math.max(p, q) + 10 ? Math.abs(F.X(x) - px) : Infinity; });
  const i = far[0] < far[1] ? 0 : 1;
  return far[i] < 9 ? i : -1;
}
