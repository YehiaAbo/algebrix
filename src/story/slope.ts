// The pictures of slopes and limits: a tangent that rolls along the curve and leaves its slope behind
// as the derivative, the flat places, a secant closing up, the box that grows two edges (the product
// rule), one stretch after another (the chain rule), and a curve looked at closer or from further away.
import { compile } from '../engine/compile';
import type { Node } from '../engine/ast';
import { Frame, Pt, View } from '../graph/frame';
import { fmt, say } from '../graph/numbers';
import { css, hue } from '../graph/paint';
import { Fn1, curve, specials } from '../graph/sample';
import { asFn } from './integral';
import { Scene, dot, mix, name, part, shape, stroke } from './scene';

const PAD = 14;
const slope = (f: Fn1, x: number, h = 1e-5) => (f(x + h) - f(x - h)) / (2 * h);
const inside = (c: CanvasRenderingContext2D, W: number, H: number, draw: () => void) => { c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip(); draw(); c.restore(); };
const axes = (c: CanvasRenderingContext2D, F: Frame) => {
  const y = Math.min(F.H - 1, Math.max(1, F.Y(0))), x = F.X(0);
  stroke(c, [[0, y], [F.W, y]], css('--axis'), 1.1);
  if (x > 0 && x < F.W) stroke(c, [[x, 0], [x, F.H]], css('--axis'), 1.1, 0.7);
};
/** a curve that draws itself in from the left */
const drawn = (c: CanvasRenderingContext2D, ps: Pt[][], color: string, W: number, i: number, width = 2.25, alpha = 1) => { const to = W * part(i, 0, 1) + 1; for (const p of ps) stroke(c, p.filter(q => q[0] <= to), color, width, alpha); };

/** the part of a curve worth a look: where it turns and crosses, or near 0 */
function look(f: Fn1): { a: number; b: number; pts: Pt[]; flat: number[] } {
  let at: ReturnType<typeof specials> = [];
  for (const r of [5, 20]) { at = specials(f, -r, r).filter(p => Math.abs(p.y) < 1e4).sort((p, q) => Math.abs(p.x) - Math.abs(q.x)).slice(0, 5); if (at.some(p => p.what !== 'start')) break; }
  const xs = at.map(p => p.x), lo = Math.min(-1, ...xs), hi = Math.max(1, ...xs), w = (hi - lo) * 0.22 + 0.35;
  let [a, b] = at.length ? [lo - w, hi + w] : [-2, 2];
  // where it isn't defined there is nothing to see
  const ok = Array.from({ length: 41 }, (_, k) => a + (b - a) * k / 40).filter(x => Number.isFinite(f(x)));
  if (ok.length > 1) { a = Math.max(a, ok[0] - 0.3); b = Math.min(b, ok[ok.length - 1] + 0.3); }
  const ys = Array.from({ length: 61 }, (_, k): Pt => { const x = a + (b - a) * k / 60; return [x, f(x)]; }).filter(p => Number.isFinite(p[1]));
  // a pole would squash the rest: only the middle of what it takes counts
  const sorted = ys.map(p => p[1]).sort((p, q) => p - q), [q1, q3] = [sorted[Math.floor(sorted.length * 0.12)] ?? -1, sorted[Math.floor(sorted.length * 0.88)] ?? 1], room = Math.max(q3 - q1, 0.5) * 0.35;
  return { a, b, pts: [[a, q1 - room], [b, q3 + room]], flat: at.filter(p => p.what === 'peak' || p.what === 'dip').map(p => p.x).sort((p, q) => p - q) };
}
function framed(W: number, H: number, [[a, y0], [b, y1]]: Pt[]): Frame {
  const span = (b - a) / 2 * W / (W - 2 * PAD), sx = W / (2 * span), sy = (H - 2 * PAD) / (y1 - y0 || 1);
  return new Frame({ cx: (a + b) / 2, cy: (y0 + y1) / 2, span, tall: sy / sx }, W, H);
}

/** newton: down its tangents from a guess (at); guess: that guess, by itself; touch: the whole line that touches it (at) */
export type Bend = 'still' | 'tangent' | 'flat' | 'secant' | 'step' | 'newton' | 'guess' | 'touch';
/** the guesses Newton's method makes from x: each where the tangent at the last one meets the axis */
function guesses(f: Fn1, x: number, n = 3): number[] {
  const out = [x];
  for (let k = 0; k < n; k++) { const next = out[k] - f(out[k]) / slope(f, out[k]); if (!Number.isFinite(next) || !Number.isFinite(f(next))) break; out.push(next); }
  return out;
}
export function slopeScene(body: Node, v: string, bend: Bend, words: string, at?: number): Scene | null {
  const f = asFn(body, v), L = look(f);
  const steps = bend === 'newton' || bend === 'guess' ? guesses(f, at ?? mix(L.a, L.b, 0.88)) : [];
  if (steps.length > 1) {
    // close enough to see the steps apart: from the guess to where they settle, and as high as the curve gets there
    const lo = Math.min(...steps), hi = Math.max(...steps), w = Math.max(hi - lo, 1e-3 * (1 + Math.abs(lo))), ys = steps.map(f), low = Math.min(0, ...ys), high = Math.max(0, ...ys), r = (high - low) * 0.3 || 1;
    L.a = lo - w * 0.45; L.b = hi + w * 0.45; L.pts = [[L.a, low - r], [L.b, high + r]];
  }
  if (bend === 'touch' && at !== undefined && Number.isFinite(f(at))) {
    // the point asked for is in the picture, wherever it is
    const w = Math.max(1, Math.abs(at) * 0.2);
    L.pts = [[L.a = Math.min(L.a, at - w), Math.min(L.pts[0][1], f(at) - w)], [L.b = Math.max(L.b, at + w), Math.max(L.pts[1][1], f(at) + w)]];
  }
  if (!L.pts.flat().every(Number.isFinite)) return null;
  const d: Fn1 = x => slope(f, x);
  return {
    base: `f ${L.a} ${L.b}`, say: words, ms: bend === 'newton' ? 2600 : bend === 'tangent' ? 1700 : 1250,
    draw(c, W, H, t, i) {
      const F = framed(W, H, L.pts), A = hue(0), O = hue(1);
      const tangent = (x: number, long: number, color = css('--ink'), m = d(x), y = f(x)) => { const u = long / Math.hypot(F.sx, m * F.sy); stroke(c, [[F.X(x - u), F.Y(y - m * u)], [F.X(x + u), F.Y(y + m * u)]], color, 2); };
      inside(c, W, H, () => {
        axes(c, F);
        // the slopes left behind, which are the derivative
        const go = part(t, 0, 1), from = L.a + (L.b - L.a) * 0.08, to = L.b - (L.b - L.a) * 0.08;
        if (bend === 'tangent' && t > 0) for (const p of curve(d, F)) stroke(c, p.filter(q => q[0] <= F.X(mix(from, to, go))), O, 2.25);
        drawn(c, curve(f, F), A, W, i);
        const rest = L.flat.length ? from + (L.flat[0] - from) * 0.45 : mix(from, to, 0.3);
        if (bend === 'tangent') { const p = mix(from, to, 0.12), q = mix(from, to, 0.88), low = (y: number) => Math.min(H - 12, Math.max(12, y)); name(c, 'f', F.X(p) + 12, low(F.Y(f(p))), A, 15, part(i, 0.6, 1)); name(c, 'f′', F.X(q) - 14, low(F.Y(d(q))), O, 15, part(t, 0.85, 1)); }
        if (bend === 'flat') {
          // rolls along, and leaves a flat bar at each place it lies flat
          const x = mix(from, to, go);
          for (const z of L.flat) if (t > 0 && z <= x) { const q = part(go, (z - from) / (to - from), (z - from) / (to - from) + 0.08); stroke(c, [[F.X(z) - 24 * q, F.Y(f(z))], [F.X(z) + 24 * q, F.Y(f(z))]], O, 2.5); dot(c, F.X(z), F.Y(f(z)), O); if (F.Y(0) > 0 && F.Y(0) < H) stroke(c, [[F.X(z), F.Y(f(z))], [F.X(z), mix(F.Y(f(z)), F.Y(0), q)]], O, 1.1, 0.7, [3, 4]); name(c, say(+z.toPrecision(9)), F.X(z), Math.min(H - 9, Math.max(0, F.Y(0)) + 11), css('--ink'), 12, q); }
          if (go < 1) { tangent(t > 0 ? x : rest, 34); dot(c, F.X(t > 0 ? x : rest), F.Y(f(t > 0 ? x : rest)), A, 4, true); }
        } else if (bend === 'touch') {
          // a secant through two points of the curve closes up on the one, and what is left is the line
          const x = at !== undefined && Number.isFinite(f(at)) ? at : L.flat.length ? L.flat[0] + (L.b - L.flat[0]) * 0.5 : mix(L.a, L.b, 0.62), h = (x < mix(L.a, L.b, 0.5) ? 1 : -1) * (L.b - L.a) * 0.42 * (1 - go), second = x + h, m = Math.abs(h) > 1e-3 * (L.b - L.a) && Number.isFinite(f(second)) ? (f(second) - f(x)) / h : d(x);
          if (t > 0) { tangent(x, 2 * W, O, m); if (go < 0.97) dot(c, F.X(second), F.Y(f(second)), O, 3.4); } else tangent(x, 34 * part(i, 0.6, 1));
          dot(c, F.X(x), F.Y(f(x)), A, 4, true);
        } else if (bend === 'guess') {
          if (i > 0.5) { stroke(c, [[F.X(steps[0]), F.Y(0)], [F.X(steps[0]), F.Y(f(steps[0]))]], css('--muted'), 1.1, part(i, 0.5, 1), [3, 4]); dot(c, F.X(steps[0]), F.Y(0), A, 4 * part(i, 0.5, 1), true); }
        } else if (bend === 'newton') {
          // up to the curve, down its tangent to the axis, three times over, each fainter than the next
          for (let k = 0; k + 1 < steps.length; k++) {
            const x = steps[k], next = steps[k + 1], y = f(x), up = part(t, k / 3, k / 3 + 0.12), down = part(t, k / 3 + 0.1, k / 3 + 0.31), o = 1 - 0.28 * (2 - k);
            if (up <= 0 && k) break;
            dot(c, F.X(x), F.Y(0), A, 4 - (2 - k) * 0.6, k < 2);
            stroke(c, [[F.X(x), F.Y(0)], [F.X(x), mix(F.Y(0), F.Y(y), up)]], css('--muted'), 1.1, up * o, [3, 4]);
            if (down > 0) { dot(c, F.X(x), F.Y(y), A, 3.6, true); stroke(c, [[F.X(x), F.Y(y)], [F.X(mix(x, next, down)), F.Y(y * (1 - down))]], O, 2.2, o); }
            name(c, `${v}${'₀₁₂'[k]}`, F.X(x), F.Y(0) + (y > 0 ? 12 : -12), css('--muted'), 13, k ? up : 1);
            if (k + 2 === steps.length && down > 0) dot(c, F.X(next), F.Y(0), css('--ink'), 4.4 * down);
          }
        } else if (bend === 'secant' || bend === 'step') {
          const x = L.flat.length ? L.flat[0] + (L.b - L.flat[0]) * 0.55 : mix(L.a, L.b, 0.55), h0 = (L.b - x) * 0.72, h = bend === 'secant' ? h0 * (1 - 0.97 * go) : h0 * 0.8;
          const p: Pt = [F.X(x), F.Y(f(x))];
          if (bend === 'secant') {
            const m = (f(x + h) - f(x)) / h;
            tangent(x, 90, O, m); dot(c, ...p, A, 4, true); if (go < 0.95) dot(c, F.X(x + h), F.Y(f(x + h)), O);
            stroke(c, [p, [F.X(x + h), p[1]]], css('--muted'), 1.2, 1, [3, 3]); name(c, 'h', (p[0] + F.X(x + h)) / 2, p[1] + 11, css('--muted'), 13, 1 - part(go, 0.6, 0.9));
          } else {
            // one step dx along, and dy up the tangent
            const m = d(x), a = part(t, 0, 0.45), b = part(t, 0.45, 1), q: Pt = [F.X(x + h * a), p[1]], r: Pt = [F.X(x + h), F.Y(f(x) + m * h * b)];
            tangent(x, 70); stroke(c, [p, q], O, 2.75); if (b > 0) stroke(c, [[F.X(x + h), p[1]], r], hue(2), 2.75);
            const under = m > 0 ? 12 : -12; name(c, `d${v}`, (p[0] + F.X(x + h)) / 2, p[1] + under, O, 14, a); name(c, 'dy', r[0] + 14, (p[1] + r[1]) / 2, hue(2), 14, b); dot(c, ...p, A, 4, true);
          }
        } else {
          const x = bend === 'tangent' && t > 0 ? mix(from, to, go) : rest;
          if (i > 0.6) { tangent(x, 34 * part(i, 0.6, 1)); dot(c, F.X(x), F.Y(f(x)), A, 4, true); if (bend === 'tangent' && t > 0) { const s = d(x); stroke(c, [[F.X(x), F.Y(f(x))], [F.X(x), F.Y(s)]], css('--muted'), 1, 0.7, [3, 4]); dot(c, F.X(x), F.Y(s), O); } }
        }
      });
    },
  };
}

/** d(uv): a box u by v, and the two edges it grows. The corner is too small to count */
export function productScene(words: string): Scene {
  return {
    base: 'uv', say: words, ms: 1300,
    draw(c, W, H, t, i) {
      const s = Math.min(1, (H - 46) / 118), w = 150 * s * part(i, 0, 1), h = 82 * s * part(i, 0, 1), g = part(t, 0, 0.6), du = 34 * s * g, dv = 24 * s * g, x = (W - 150 * s - 34 * s) / 2, y = H - 24, A = hue(0), O = hue(1), P = hue(2), k = part(t, 0.55, 1);
      const box = (a: number, b: number, p: number, q: number, color: string, o: number) => shape(c, [[a, b], [a + p, b], [a + p, b - q], [a, b - q]], color, o);
      box(x, y, w, h, A, 0.3); stroke(c, [[x, y], [x + w, y], [x + w, y - h], [x, y - h], [x, y]], A, 1.75);
      if (g > 0) { box(x + w + 2, y, du, h, O, 0.42); box(x, y - h - 2, w, dv, P, 0.42); box(x + w + 2, y - h - 2, du, dv, css('--muted'), 0.35 * (1 - 0.8 * k)); }
      const o = part(i, 0.5, 1);
      name(c, 'u', x + w / 2, y + 12, css('--ink'), 15, o); name(c, 'v', x - 12, y - h / 2, css('--ink'), 15, o); name(c, 'uv', x + w / 2, y - h / 2, css('--ink'), 16, o);
      name(c, 'v du', x + w + du + 22, y - h / 2, O, 14, k); name(c, 'u dv', x + w / 2, y - h - dv - 11, P, 14, k);
    },
  };
}

/** the chain rule: a small step dx stretched by one function, then what comes out stretched by the next */
export function chainScene(inner: Node, whole: Node, v: string, words: string): Scene | null {
  const g = asFn(inner, v), f = asFn(whole, v), x = [1, 0.7, 0.5, 1.5, 2, -1].find(x => [g(x), f(x), slope(g, x), slope(f, x)].every(Number.isFinite) && Math.abs(slope(g, x)) > 0.05 && Math.abs(slope(f, x)) > 0.02);
  if (x === undefined) return null;
  const a = slope(g, x), b = slope(f, x) / a;
  return {
    base: 'chain', say: words, ms: 1500,
    draw(c, W, H, t, i) {
      const rows = [H * 0.2, H * 0.52, H * 0.84], L = 34, R = W - 12, o = part(i, 0, 1), mid = (L + R) / 2 - 10;
      // steps in proportion, as long as they fit
      const len = [1, Math.abs(a), Math.abs(a * b)], unit = Math.min(44, (R - L) * 0.62 / Math.max(...len)), wide = len.map(l => Math.max(4, l * unit));
      ['x', 'u', 'y'].forEach((n, k) => { stroke(c, [[L, rows[k]], [mix(L, R, o), rows[k]]], css('--axis'), 1.25); name(c, k ? n : v, 16, rows[k], css('--ink'), 15, o); });
      const bar = (k: number, w: number, color: string) => { stroke(c, [[mid - w / 2, rows[k]], [mid + w / 2, rows[k]]], color, 5); };
      const colors = [hue(0), hue(1), hue(2)], step = [part(t, 0, 0.45), part(t, 0.5, 0.95)];
      bar(0, wide[0] * o, colors[0]);
      name(c, `d${v}`, mid + wide[0] / 2 + 15, rows[0] - 9, colors[0], 13, o);
      step.forEach((q, k) => {
        if (q <= 0) return;
        const p = part(q, 0, 0.6), w = mix(wide[k], wide[k + 1], part(q, 0.35, 1)), y = mix(rows[k], rows[k + 1], p);
        shape(c, [[mid - wide[k] / 2, rows[k]], [mid + wide[k] / 2, rows[k]], [mid + w / 2, y], [mid - w / 2, y]], colors[k + 1], 0.16);
        stroke(c, [[mid - w / 2, y], [mid + w / 2, y]], colors[k + 1], 5);
        name(c, `× ${fmt(+(k ? b : a).toPrecision(3))}`, mid + Math.max(wide[k], w) / 2 + 30, (rows[k] + rows[k + 1]) / 2, css('--ink'), 13, part(q, 0.6, 1));
      });
    },
  };
}

/* ---------- limits ---------- */

export type Near = 'still' | 'approach' | 'closer' | 'away';
/** f near `to`: two dots closing in, or both parts of a 0/0 looked at so close that they are their slopes */
export function limitScene(arg: Node, v: string, to: number, value: number, near: Near, words: string, parts?: [Node, Node]): Scene | null {
  const f = compile(arg, [v]), far = !Number.isFinite(to), dir = to < 0 ? -1 : 1;
  const [n, d] = parts ? parts.map(p => compile(p, [v])) : [null, null];
  const w = far ? 8 : 2.2;
  const xs = Array.from({ length: 81 }, (_, k) => (far ? dir * (0.4 + k * 0.4) : to - w + 2 * w * k / 80));
  const both = near === 'closer' && n && d ? [n, d] : [f];
  const ys = both.flatMap(g => xs.map(x => g(x))).filter(y => Number.isFinite(y) && Math.abs(y) < 1e5).sort((p, q) => p - q);
  if (ys.length < 8) return null;
  const q1 = Math.min(ys[Math.floor(ys.length * 0.08)], Number.isFinite(value) && !parts ? value : 0, 0), q3 = Math.max(ys[Math.floor(ys.length * 0.92)], Number.isFinite(value) && !parts ? value : 0, 0), room = Math.max((q3 - q1) * 0.16, 0.2);
  return {
    base: `lim ${to} ${both.length}`, say: words, ms: near === 'closer' ? 1700 : 1300,
    draw(c, W, H, t, i) {
      const go = part(t, 0, 1), A = hue(0), O = hue(1);
      const start = far ? framed(W, H, [[dir > 0 ? -0.6 : -9, q1 - room], [dir > 0 ? 9 : 0.6, q3 + room]]) : framed(W, H, [[to - w, q1 - room], [to + w, q3 + room]]);
      let F = start;
      if (near === 'closer') { const z = Math.pow(0.012, go), V = start.view; F = new Frame({ cx: to + (V.cx - to) * z, cy: V.cy * z, span: V.span * z, tall: V.tall } as View, W, H); }
      if (near === 'away') { const z = Math.pow(12, go), V = start.view; F = new Frame({ cx: V.cx * z, cy: V.cy, span: V.span * z, tall: V.tall * z } as View, W, H); }
      inside(c, W, H, () => {
        axes(c, F);
        if (near === 'closer' && n && d) {
          for (const [g, color] of [[n, A], [d, O]] as const) drawn(c, curve(g, F), color, W, i, 2.5);
          // this close they are straight: their heights are as their slopes are
          const x = to + (F.x1 - to) * 0.7, e = part(t, 0.7, 1);
          for (const [g, color, side] of [[n, A, 0], [d, O, 7]] as const) if (Number.isFinite(g(x))) { stroke(c, [[F.X(x) + side, F.Y(0)], [F.X(x) + side, mix(F.Y(0), F.Y(g(x)), e)]], color, 3, e); }
          name(c, 'top', F.X(to - (to - F.x0) * 0.7), F.Y(n(to - (to - F.x0) * 0.7)) - 12, A, 12, part(i, 0.6, 1)); name(c, 'bottom', F.X(to - (to - F.x0) * 0.5), F.Y(d(to - (to - F.x0) * 0.5)) + 14, O, 12, part(i, 0.6, 1));
          if (F.X(to) > 0) dot(c, F.X(to), F.Y(0), css('--ink'), 4, true);
          return;
        }
        if (Number.isFinite(value)) stroke(c, [[0, F.Y(value)], [W, F.Y(value)]], O, 1.4, 0.9 * part(i, 0.5, 1), [5, 5]);
        drawn(c, curve(f, F), A, W, i);
        const ink = css('--ink');
        if (far) {
          const x = near === 'away' ? F.ux(dir > 0 ? W * 0.93 : W * 0.07) : dir * mix(1.2, 8.4, near === 'approach' ? go : 0.35);
          if (Number.isFinite(f(x))) dot(c, F.X(x), F.Y(f(x)), ink);
        } else {
          for (const s of [-1, 1]) { const x = to + s * w * mix(0.62, 0.02, near === 'approach' ? go : 0); if (Number.isFinite(f(x))) { stroke(c, [[F.X(x), F.Y(0)], [F.X(x), F.Y(f(x))]], css('--muted'), 1, 0.6, [3, 4]); dot(c, F.X(x), F.Y(f(x)), ink); } }
          if (Number.isFinite(value)) dot(c, F.X(to), F.Y(value), A, 5, true);
        }
        if (Number.isFinite(value)) name(c, say(value), dir > 0 && far ? 22 : W - 22, F.Y(value) - 11, ink, 13, near === 'still' ? 0 : part(t, 0.75, 1));
      });
    },
  };
}
