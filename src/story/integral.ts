// The picture of an integral: its area in thin strips. Substitution measures the same strips along u,
// by parts turns the area into a box less the other side, a reflection reads them from the far end,
// and an antiderivative is the area so far, drawn as a height.
import { Int, Node, evaluate } from '../engine/ast';
import { compile } from '../engine/compile';
import type { Pt } from '../graph/frame';
import { say } from '../graph/numbers';
import { css, hue } from '../graph/paint';
import type { Fn1 } from '../graph/sample';
import { Scene, dot, mix, name, part, roll, shape, stroke } from './scene';
import { Strips, between, cut, remeasure, samples, stretch } from './strips';

const N = 26;
/** how the moves of an integral change its picture */
export type Turn =
  | { k: 'still' }
  /** the area so far, as a height */
  | { k: 'grow' }
  /** measured along u(x), or along a letter x is a function of. done: from the start */
  | { k: 'along'; u: Fn1; letter: string; done?: true }
  | { k: 'parts'; u: Fn1; v: Fn1 }
  /** read from the other end, or averaged with that */
  | { k: 'mirror'; both: boolean }
  /** cut the other way: by height */
  | { k: 'heights' };

const others = Object.fromEntries('abckmnpABC'.split('').map((l, i) => [l, i % 2 ? 1 : 2]));
export const asFn = (n: Node, v: string): Fn1 => compile(n, [v], others);

export function integralScene(T: Pick<Int, 'arg' | 'v'> & { lo?: Node | null; hi?: Node | null }, turn: Turn, words: string): Scene | null {
  const f = asFn(T.arg, T.v);
  const lo = T.lo ? evaluate(T.lo, others) : NaN, hi = T.hi ? evaluate(T.hi, others) : NaN;
  const bounded = !!T.lo && !!T.hi && !Number.isNaN(lo) && !Number.isNaN(hi) && lo < hi;
  // no end: as far as still shows; no bounds: a stretch where the move reads well
  const along = turn.k === 'along' ? [turn.u] : turn.k === 'parts' ? [turn.v, turn.u] : [];
  const range: [number, number] | null = bounded ? [Number.isFinite(lo) ? lo : -4, Number.isFinite(hi) ? hi : Math.max(lo, 0) + 4] : stretch(f, along, turn.k === 'parts' ? [turn.u] : []) ?? stretch(f);
  if (!range) return null;
  const [a, b] = range, at = (p: number) => a + (b - a) * p;
  const S0 = cut(f, a, b, N);
  const oneWay = (g: Fn1) => { const vs = samples(a, b).map(g), d = Math.sign(vs[vs.length - 1] - vs[0]); return vs.every(Number.isFinite) && d !== 0 && vs.every((v, i) => !i || d * (v - vs[i - 1]) >= -1e-9); };
  if ((turn.k === 'along' && !oneWay(turn.u)) || (turn.k === 'parts' && !oneWay(turn.v))) turn = { k: 'still' };
  const g = turn.k === 'along' ? turn.u : turn.k === 'parts' ? turn.v : null;
  const S1 = g ? remeasure(S0, g, a, b) : S0;
  // the scale: both pictures fit, a spike in the second is let run off the top
  const high = (s: Strips) => Math.max(0, ...s.up), low = (s: Strips) => Math.min(0, ...s.up);
  const mean = (s: Strips) => s.up.reduce((q, y, i) => q + Math.abs(y * (s.at[i + 1] - s.at[i])), 0);
  const top0 = high(S0), top1 = Math.min(high(S1), Math.max(3.2 * mean(S0), top0)), bottom = Math.min(low(S0), low(S1));
  // the curve itself, in both measures
  const ps = samples(0, 1, 140), slope = (h: Fn1, x: number) => { const d = (b - a) * 1e-5, p = Math.min(b, x + d), q = Math.max(a, x - d); return (h(p) - h(q)) / (p - q); };
  const G = g ? g(b) - g(a) : 1;
  const line = ps.map(p => { const x = at(p), y = f(x); return { p0: p, y0: y, p1: g ? (g(x) - g(a)) / G : p, y1: g ? y * G / (slope(g, x) * (b - a)) : y }; });
  // where g stands still for a moment (u = x² at 0) the height is 0/0: it is what its neighbour has
  if (g) { const still = (k: number) => Math.abs(slope(g, at(line[k].p0)) * (b - a)) < 1e-4 * Math.abs(G) || !Number.isFinite(line[k].y1); if (still(0)) line[0].y1 = line[1].y1; const z = line.length - 1; if (still(z)) line[z].y1 = line[z - 1].y1; }
  const F = S0.up.reduce<number[]>((s, y, i) => [...s, s[i] + y * (b - a) / N], [0]);
  const whole = bounded ? evaluate({ ...(T as Int) }, others) : NaN;

  return {
    base: `∫ ${a} ${b}`, say: words, ms: turn.k === 'parts' ? 1900 : 1150,
    draw(c, W, H, t, i) {
      if (turn.k === 'along' && turn.done) t = 1;
      const L = 20, R = W - 20, T0 = 16, B = H - 22, A = hue(0), O = hue(1);
      const top = mix(top0, top1, turn.k === 'parts' ? part(t, 0, 0.5) : part(t, 0, 1)) || 1, unit = (B - T0) / ((top - bottom) * 1.06 || 1), Y0 = B + bottom * unit;
      const X = (p: number) => mix(L, R, p), Y = (y: number) => Y0 - y * unit;
      const go = turn.k === 'parts' ? part(t, 0, 0.5) : turn.k === 'along' ? part(t, 0, 1) : 0;
      const s = between(S0, S1, go), flipped = turn.k === 'mirror' ? part(t, 0, 0.75) : 0, level = turn.k === 'mirror' && turn.both ? part(t, 0.6, 1) : 0;
      const sweep = turn.k === 'grow' ? part(t, 0, 1) : 1, lying = turn.k === 'heights' ? part(t, 0, 1) : 0;
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      // the strips rise from the axis one after another, then keep still or slide
      s.up.forEach((y, k) => {
        const rise = part(i, k / N * 0.6, k / N * 0.6 + 0.4), mine = s.at[k], w = Math.abs(s.at[k + 1] - s.at[k]);
        const far = 1 - mine - w, x = mix(mine, far, flipped), other = S0.up[N - 1 - k], h = mix(y, (y + other) / 2, level) * rise;
        const lit = turn.k === 'grow' && t > 0 ? (k + 0.5) / N <= sweep : true, gap = Math.min(1.5, w * (R - L) * 0.22) * (1 - lying);
        shape(c, [[X(x) + gap / 2, Y(0)], [X(x) + gap / 2, Y(h)], [X(x + w) - gap / 2, Y(h)], [X(x + w) - gap / 2, Y(0)]], h >= 0 ? A : O, lit ? 0.34 : 0.13);
      });
      if (lying > 0) {
        // the same area by height: the gaps lie down, from the axis up
        c.save(); c.strokeStyle = css('--bg'); c.lineWidth = 1.5; c.globalAlpha *= 0.9;
        for (let k = 1; k < 14; k++) { const y = Y(top * k / 14), q = part(t, k / 14 * 0.6, k / 14 * 0.6 + 0.4); c.beginPath(); c.moveTo(R, y); c.lineTo(mix(R, L, q), y); c.stroke(); }
        c.restore();
      }
      const curve: Pt[] = line.filter(q => q.p0 <= part(i, 0.1, 1) + 1e-9).map(q => {
        const y = mix(q.y0, Number.isFinite(q.y1) ? q.y1 : q.y0, go), yy = level ? mix(y, (y + (f(a + b - at(q.p0)))) / 2, level) : y;
        return [X(mix(mix(q.p0, q.p1, go), 1 - q.p0, flipped)), Y(Math.max(-1e4, Math.min(1e4, yy)))];
      });
      if (turn.k === 'parts') {
        // the other side of the curve, and the box they make together
        const v = part(t, 0.5, 0.85), ends = line.map((q): Pt => [X(q.p1), Y(q.y1)]).filter(q => q.every(Number.isFinite)), last = ends[ends.length - 1], first = ends[0];
        if (v > 0 && last) {
          const side: Pt[] = [[X(0), first[1]], ...ends, [X(0), last[1]]];
          c.save(); c.beginPath(); c.rect(0, mix(Y(0), Math.min(last[1], first[1]) - 2, v), W, H); c.clip(); shape(c, side, O, 0.3); c.restore();
          const box: Pt[] = [[X(0), Y(0)], [X(1), Y(0)], [X(1), last[1]], [X(0), last[1]], [X(0), Y(0)]];
          stroke(c, box, css('--ink'), 1.4, part(t, 0.7, 1) * 0.8, [5, 4]);
          // u comes to nothing at the end: no box to speak of, the area is all the other side
          const tall = Y(0) - last[1] > 30;
          if (!tall) name(c, '∫ v du', mix(X(0), X(1), 0.35), mix(Y(0), Math.min(first[1], last[1]), 0.45), css('--ink'), 14, part(t, 0.7, 0.9), 'center', false);
          if (tall) name(c, '∫ u dv', mix(X(0), X(1), 0.68), mix(Y(0), last[1], 0.24), css('--ink'), 14, part(t, 0.4, 0.6), 'center', false);
          if (tall) name(c, '∫ v du', mix(X(0), X(1), 0.22), mix(Y(0), last[1], 0.8), css('--ink'), 14, part(t, 0.7, 0.9), 'center', false);
        }
      }
      stroke(c, curve, A, 2.25);
      stroke(c, [[L - 8, Y(0)], [R + 8, Y(0)]], css('--axis'), 1.25);
      if (turn.k === 'grow') {
        // the area so far, as a height of its own
        const most = Math.max(...F.map(Math.abs)) || 1, up = Math.max(...F) > 0 ? (Y(0) - T0 - 4) / most : (B - T0) / most, YF = (y: number) => (Math.max(...F) > 0 ? Y(0) - y * up : T0 - y * up);
        const seen = F.map((y, k): Pt => [X(k / N), YF(y)]).filter((_, k) => k / N <= sweep + 1e-9);
        stroke(c, seen, O, 2.5, t > 0 ? 1 : 0);
        const e = seen[seen.length - 1];
        if (t > 0 && e) { stroke(c, [[e[0], Y(0)], e], O, 1.25, 0.7, [3, 4]); dot(c, e[0], e[1], O); if (Number.isFinite(whole)) name(c, say(whole), e[0] - 9, Math.max(12, e[1] - 11), css('--ink'), 13, part(t, 0.85, 1), 'right'); }
      }
      // the axis: what is measured along it, at both ends
      const lab = turn.k === 'along' ? [say(turn.u(a)), say(turn.u(b))] : turn.k === 'mirror' ? [say(b), say(a)] : null, k = turn.k === 'mirror' ? flipped : go;
      const ends = [say(a), Number.isFinite(hi) || !bounded ? say(b) : '∞'];
      roll(c, ends[0], lab?.[0] ?? ends[0], L, H - 10, k); roll(c, ends[1], lab?.[1] ?? ends[1], R, H - 10, k);
      if (turn.k === 'parts') roll(c, T.v, 'v', (L + R) / 2, H - 10, go); else roll(c, T.v, turn.k === 'along' ? turn.letter : turn.k === 'heights' && lying > 0.5 ? T.v : T.v, (L + R) / 2, H - 10, go);
      c.restore();
    },
  };
}
