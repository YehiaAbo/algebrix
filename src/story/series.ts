// The pictures of a sum: its terms as bars, which climb onto one another to the total, or cancel in
// pairs until the ends are left; and a curve that its Taylor polynomials hold on to for longer and longer.
import { Node, Sum, evaluate } from '../engine/ast';
import { derivative } from '../engine/calculus';
import { simplify, newHints } from '../engine/simplify';
import { totals } from '../graph/calculus';
import { Frame, Pt } from '../graph/frame';
import { say } from '../graph/numbers';
import { css, hue } from '../graph/paint';
import { curve } from '../graph/sample';
import { asFn } from './integral';
import { Scene, dot, mix, name, part, shape, stroke } from './scene';

export type Pile = 'still' | 'stack' | 'cancel';
export function sumScene(S: Sum, pile: Pile, words: string): Scene | null {
  const lo = evaluate(S.lo, {}), hi = evaluate(S.hi, {});
  if (!Number.isFinite(lo)) return null;
  // a long sum with an end is shown whole, its terms in bundles; an endless one by its first dozen
  const all = totals(S, Number.isFinite(hi) ? hi : lo + 11), size = Math.max(1, Math.ceil(all.length / 24));
  const ts = all.length <= 24 ? all : Array.from({ length: Math.ceil(all.length / size) }, (_, g) => { const q = all.slice(g * size, (g + 1) * size); return { k: q[0].k, term: q.reduce((s, x) => s + x.term, 0), total: q[q.length - 1].total }; });
  const value = Number.isFinite(hi) || Number.isFinite(evaluate(S, {})) ? evaluate(S, {}) : NaN;
  if (ts.length < 2 || S.prod) return null;
  const terms = ts.map(q => q.term), sums = ts.map(q => q.total), end = Number.isFinite(value) ? value : sums[sums.length - 1];
  const big = Math.max(...terms, 0), small = Math.min(...terms, 0), top = Math.max(...sums, end, 0), bottom = Math.min(...sums, end, 0);
  return {
    base: `Σ ${lo}`, say: words, ms: 1700,
    draw(c, W, H, t, i) {
      const n = ts.length, L = 16, B = H - 22, T = 14, pile_ = pile === 'stack' ? 1 : 0, room = pile_ ? 0.72 : 1, step = (W - L - 14) * room / n, bw = Math.min(26, step * 0.72), A = hue(0), O = hue(1);
      // the bars at their own scale to begin with, at the total's once they climb
      const s0 = (B - T) / ((big - small) * 1.05 || 1), s1 = (B - T) / ((top - bottom) * 1.08 || 1), grow = pile_ ? part(t, 0, 0.35) : 0, unit = mix(s0, s1, grow), Y0 = B + mix(small, bottom, grow) * unit, cx = W - 40;
      stroke(c, [[L - 8, Y0], [W - 6, Y0]], css('--axis'), 1.2);
      if (pile_ && Number.isFinite(value)) { stroke(c, [[L, Y0 - value * unit], [W - 6, Y0 - value * unit]], O, 1.4, part(t, 0.3, 0.5), [5, 5]); name(c, say(value), W - 40, Math.max(9, Y0 - value * unit - 10), css('--ink'), 13, part(t, 0.8, 1)); }
      ts.forEach((q, k) => {
        const rise = part(i, k / n * 0.6, k / n * 0.6 + 0.4), go = pile_ ? part(t, 0.3 + k / n * 0.45, 0.3 + k / n * 0.45 + 0.25) : 0, x = mix(L + step * (k + 0.5), cx, go), y = (sums[k] - terms[k]) * unit * go, h = terms[k] * unit * rise, lift = Math.sin(go * Math.PI) * 10;
        shape(c, [[x - bw / 2, Y0 - y - lift], [x + bw / 2, Y0 - y - lift], [x + bw / 2, Y0 - y - h - lift + (go > 0.98 ? 1 : 0)], [x - bw / 2, Y0 - y - h - lift + (go > 0.98 ? 1 : 0)]], terms[k] >= 0 ? A : O, 0.75 - 0.35 * k / n);
        name(c, String(q.k), L + step * (k + 0.5), H - 10, css('--muted'), 11, rise * (n > 9 && k % Math.ceil(n / 9) ? 0 : 1));
      });
      if (!pile_) sums.forEach((_, k) => { if (k === n - 1 && !Number.isFinite(hi)) name(c, '⋯', W - 8, Y0 - 10, css('--muted'), 14, part(i, 0.8, 1), 'right'); });
    },
  };
}

/** Σ (b(k) − b(k + 1)): each piece added is taken away again by the next, and the ends are left */
export function telescopeScene(b: Node, v: string, lo: number, words: string, forward = true): Scene | null {
  const f = asFn(b, v), n = 7, vs = Array.from({ length: n + 1 }, (_, k) => f(lo + k));
  if (!vs.every(Number.isFinite)) return null;
  const most = Math.max(...vs.map(Math.abs)) || 1;
  return {
    base: 'telescope', say: words, ms: 1800,
    draw(c, W, H, t, i) {
      const L = 14, step = (W - 28) / n, bw = Math.min(24, step * 0.42), mid = H / 2 - 4, unit = (mid - 16) / most, A = hue(0), O = hue(1);
      stroke(c, [[8, mid], [W - 8, mid]], css('--axis'), 1.2);
      for (let k = 0; k < n; k++) {
        const rise = part(i, k / n * 0.6, k / n * 0.6 + 0.4), x = L + step * k + step * 0.28;
        // + b(k) and − b(k + 1): the second meets the next one's first, and both go
        const meet = (j: number) => part(t, 0.08 + j / n * 0.6, 0.08 + j / n * 0.6 + 0.22), bar = (x: number, val: number, color: string, gone: number) => { const h = val * unit * rise * (1 - gone); shape(c, [[x - bw / 2, mid], [x + bw / 2, mid], [x + bw / 2, mid - h], [x - bw / 2, mid - h]], color, 0.75); };
        bar(x, forward ? vs[k] : -vs[k], A, k > 0 ? part(meet(k - 1), 0.45, 1) : 0);
        const m = k < n - 1 ? meet(k) : 0, x2 = x + bw + 2;
        bar(mix(x2, x + step, part(m, 0, 0.6)), forward ? -vs[k + 1] : vs[k + 1], O, part(m, 0.45, 1));
      }
      const e = part(t, 0.85, 1);
      name(c, 'the ends are left', W / 2, H - 12, css('--muted'), 12, e);
    },
  };
}

/** f and its polynomials at a, a power at a time */
export function taylorScene(body: Node, v: string, a: number, words: string): Scene | null {
  const f = asFn(body, v), cs: number[] = [];
  let d: Node = body, fact = 1;
  for (let k = 0; k <= 5; k++) {
    const y = asFn(d, v)(a);
    if (!Number.isFinite(y)) return null;
    cs.push(y / fact); fact *= k + 1;
    const next = k < 5 ? derivative(d, v) : null;
    if (k < 5 && !next) return null;
    if (next) d = simplify(next, newHints());
  }
  const ys = Array.from({ length: 41 }, (_, k) => f(a - 4 + k * 0.2)).filter(Number.isFinite).sort((p, q) => p - q), q1 = ys[Math.floor(ys.length * 0.1)] ?? -1, q3 = ys[Math.floor(ys.length * 0.9)] ?? 1, r = Math.max(0.6, (q3 - q1) * 0.3);
  return {
    base: `taylor ${a}`, say: words, ms: 2200,
    draw(c, W, H, t, i) {
      const span = 4 * W / (W - 28), sx = W / (2 * span), F = new Frame({ cx: a, cy: (q1 + q3) / 2, span, tall: (H / (q3 - q1 + 2 * r)) / sx }, W, H), at = t * 5, k0 = Math.min(4, Math.floor(at)), u = part(at - k0, 0, 0.8);
      const p = (x: number, n: number) => cs.slice(0, n + 1).reduce((s, q, k) => s + q * Math.pow(x - a, k), 0);
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      stroke(c, [[0, F.Y(0)], [W, F.Y(0)]], css('--axis'), 1.1); stroke(c, [[F.X(0), 0], [F.X(0), H]], css('--axis'), 1.1, 0.7);
      const to = W * part(i, 0, 1) + 1;
      for (const q of curve(f, F)) stroke(c, q.filter(z => z[0] <= to), hue(0), 2.25);
      const poly: Pt[] = []; for (let px = 0; px <= W; px += 2) { const x = F.ux(px); poly.push([px, Math.max(-H, Math.min(2 * H, F.Y(mix(p(x, k0), p(x, k0 + 1), u))))]); }
      if (t > 0) stroke(c, poly, hue(1), 2.25);
      dot(c, F.X(a), F.Y(f(a)), css('--ink'));
      if (t > 0) name(c, `degree ${Math.min(5, k0 + (u > 0.5 ? 1 : 0))}`, W - 10, 12, hue(1), 12, 1, 'right');
      c.restore();
    },
  };
}
