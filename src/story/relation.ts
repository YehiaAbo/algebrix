// The picture of an equation between letters (x² + y² = 25, PV = nRT): its curve, and a point that has to
// stay on it. d/dx is the tangent it carries along, rates are its two shadows moving at once, differentials
// one small step of each.
import type { Node } from '../engine/ast';
import { Frame, Pt } from '../graph/frame';
import { fmt } from '../graph/numbers';
import { css, hue } from '../graph/paint';
import { Fn2, contour, level } from '../graph/sample';
import { compile } from '../engine/compile';
import { given } from './given';
import { Scene, dot, mix, name, part, stroke } from './scene';

const PAD = 16;

/** the curve f = 0 from a point on it, step by step along it: closed when it comes back to where it began */
export function traced(f: Fn2, from: Pt, ds: number, inside: (p: Pt) => boolean): { path: Pt[]; closed: boolean } {
  const { grad, back } = level(f, ds * 1e-3);
  const go = (dir: 1 | -1): { ps: Pt[]; closed: boolean } => {
    const ps: Pt[] = [back(from)];
    let last: Pt | null = null;
    // the way on: along the level of f, and past a place where the curve crosses itself still the way it was going
    const on = (p: Pt): Pt => { const g = grad(p), l = Math.hypot(...g), w: Pt = [-dir * g[1] / l, dir * g[0] / l]; return last && w[0] * last[0] + w[1] * last[1] < 0 ? [-w[0], -w[1]] : w; };
    for (let k = 0; k < 500; k++) {
      const p = ps[k], w = on(p), d = on([p[0] + w[0] * ds / 2, p[1] + w[1] * ds / 2]), next = back([p[0] + d[0] * ds, p[1] + d[1] * ds]);
      last = d;
      // (a corner, a crossing or a pole: the curve is left where it was still clear)
      if (!next.every(Number.isFinite) || Math.hypot(next[0] - p[0], next[1] - p[1]) > 2 * ds || !inside(next)) break;
      if (k > 8 && Math.hypot(next[0] - ps[0][0], next[1] - ps[0][1]) < ds * 0.75) return { ps: [...ps, next, ps[0]], closed: true };
      ps.push(next);
    }
    return { ps, closed: false };
  };
  const on = go(1);
  if (on.closed) return { path: on.ps, closed: true };
  return { path: [...go(-1).ps.slice(1).reverse(), ...on.ps], closed: false };
}

/** roll: the tangent goes along; rates: so do its two shadows; step: one step dx, and the dy that keeps to the curve;
 *  touch: the whole line that touches it, at the point asked for */
export type Along = 'still' | 'roll' | 'rates' | 'step' | 'touch';
export function relationScene(sides: [Node, Node], [x, y]: string[], along: Along, words: string, asked?: Pt): Scene | null {
  const values = { ...given(sides[0], [x, y]), ...given(sides[1], [x, y]) }, L = compile(sides[0], [x, y], values), R = compile(sides[1], [x, y], values), f: Fn2 = (a, b) => L(a, b) - R(a, b);
  // the part of it nearest the middle, found from close by outwards; from where f changes fastest, so not from
  // where it crosses itself
  let from: Pt | null = null, far = 0, seen: Pt[] = [];
  for (const span of [2, 5, 14, 60]) {
    const F = new Frame({ cx: 0, cy: 0, span, tall: 1 }, 240, 240), { line } = contour(f, F), ps = Array.from({ length: line.length / 2 }, (_, k): Pt => [F.ux(line[2 * k]), F.uy(line[2 * k + 1])]);
    if (ps.length < 12) continue;
    const near = Math.min(...ps.map(p => Math.hypot(...p))), h = span * 1e-4, steep = (p: Pt) => Math.hypot(f(p[0] + h, p[1]) - f(p[0] - h, p[1]), f(p[0], p[1] + h) - f(p[0], p[1] - h)) || 0;
    seen = ps.filter(p => Math.hypot(...p) <= Math.max(near * 1.5, span * 0.6));
    from = seen.reduce((a, b) => (steep(b) > steep(a) * 1.001 ? b : a));
    far = Math.max(4, 2.4 * near, 1.2 * Math.hypot(...from));
    break;
  }
  if (!from) return null;
  // (in steps small enough for a small circle)
  const out = Math.max(...seen.map(p => Math.hypot(p[0] - from![0], p[1] - from![1])));
  const { path, closed } = traced(f, from, Math.min(far, 2.5 * out) / 70, p => Math.hypot(...p) < far * 1.6);
  if (path.length < 12) return null;
  // (the parts of it that hang apart from this one are in view too)
  const all = [...path, ...seen], xs = all.map(p => p[0]), ys = all.map(p => p[1]), box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const wide = box[1] - box[0] || 1, high = box[3] - box[2] || 1, n = path.length - 1;
  // it starts up on the right of a closed curve, and some way along an open one
  const start = closed ? path.reduce((best, p, k) => (p[0] / wide + p[1] / high > path[best][0] / wide + path[best][1] / high + 1e-9 ? k : best), 0) : n * 0.24;
  const at = (s: number): Pt => { const u = closed ? (start + s * n) % n : start + s * n * 0.56, k = Math.min(n - 1, Math.floor(u)), r = u - k; return [mix(path[k][0], path[k + 1][0], r), mix(path[k][1], path[k + 1][1], r)]; };
  const way = (s: number): Pt => { const p = at(Math.max(0, s - 0.004)), q = at(s + 0.004), l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  // how far round the point asked for is: the way there is along the curve
  const k0 = asked && path.reduce((best, p, k) => (Math.hypot(p[0] - asked[0], p[1] - asked[1]) < Math.hypot(path[best][0] - asked[0], path[best][1] - asked[1]) ? k : best), 0);
  const there = k0 === undefined ? 0 : closed ? ((k0 - start + n) % n) / n : Math.min(1.35, Math.max(-0.42, (k0 - start) / (n * 0.56)));
  let size = '', line: number[] = [];
  return {
    base: `${x}${y} ${box}`, say: words, ms: along === 'step' ? 1250 : along === 'touch' ? 1700 : 2600,
    draw(c, W, H, t, i) {
      // a circle is round; an open curve fills the room it has
      const sx = (W - 2 * PAD) / wide, sy = (H - 2 * PAD) / high, s = closed ? Math.min(sx, sy) : sx;
      const F = new Frame({ cx: (box[0] + box[1]) / 2, cy: (box[2] + box[3]) / 2, span: W / (2 * s), tall: closed ? 1 : sy / sx }, W, H), px = (p: Pt): Pt => [F.X(p[0]), F.Y(p[1])];
      const A = hue(0), O = hue(1), P = hue(2), X0 = Math.min(W - PAD, Math.max(PAD, F.X(0))), Y0 = Math.min(H - PAD, Math.max(PAD, F.Y(0)));
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      stroke(c, [[0, Y0], [W, Y0]], css('--axis'), 1.1); stroke(c, [[X0, 0], [X0, H]], css('--axis'), 1.1, 0.7);
      name(c, x, W - 10, Y0 - 11, css('--muted'), 13, part(i, 0.6, 1)); name(c, y, X0 + 11, 10, css('--muted'), 13, part(i, 0.6, 1));
      // the whole curve, opening out from the point
      if (F.key !== size) { size = F.key; line = contour(f, F).line; }
      const p0 = px(at(0));
      c.save(); c.beginPath(); c.arc(...p0, 1 + part(i, 0, 1) * (W + H), 0, 7); c.clip();
      c.strokeStyle = A; c.lineWidth = 2.25; c.lineCap = 'round'; c.beginPath();
      for (let k = 0; k < line.length; k += 4) { c.moveTo(line[k], line[k + 1]); c.lineTo(line[k + 2], line[k + 3]); }
      c.stroke(); c.restore();
      const u = along === 'step' ? 0 : along === 'touch' ? there * part(t, 0, 0.6) : part(t, 0, 1) * (closed ? 0.9999 : 1), p = at(u), d = way(u), q = px(p), m = d[1] / d[0], o = part(i, 0.6, 1);
      // the tangent, as long on the screen wherever it is
      const l = Math.hypot(d[0] * F.sx, d[1] * F.sy) || 1, e: Pt = [d[0] * F.sx / l, -d[1] * F.sy / l], tangent = (r: number, color = css('--ink')) => stroke(c, [[q[0] - e[0] * r, q[1] - e[1] * r], [q[0] + e[0] * r, q[1] + e[1] * r]], color, 2, o);
      if (along === 'rates') {
        // where it is along each axis, and which way each of the two is going
        const go = part(t, 0, 0.12) * o, V = 30;
        stroke(c, [q, [q[0], Y0]], css('--muted'), 1.1, go, [3, 4]); stroke(c, [q, [X0, q[1]]], css('--muted'), 1.1, go, [3, 4]);
        arrow(c, [q[0], Y0], [e[0] * V, 0], O, go); arrow(c, [X0, q[1]], [0, e[1] * V], P, go);
        dot(c, q[0], Y0, O, 3.4 * go + 0.01); dot(c, X0, q[1], P, 3.4 * go + 0.01);
        // (a rate of 0 has nothing to name)
        name(c, `d${x}/dt`, q[0] + e[0] * V * 0.5, Y0 + (Y0 > H - 24 ? -13 : 13), O, 13, go * part(Math.abs(e[0]), 0.15, 0.5)); name(c, `d${y}/dt`, X0 + (X0 > W - 44 ? -24 : 24), q[1] + e[1] * V * 0.5, P, 13, go * part(Math.abs(e[1]), 0.15, 0.5));
        arrow(c, q, [e[0] * V, e[1] * V], css('--ink'), go);
      } else if (along === 'step') {
        const w = Math.min(wide * 0.3, Math.abs(high * 0.42 / m) || wide), room = (h: number) => { const X = F.X(p[0] + h), Y = F.Y(p[1] + m * h); return Math.min(X, W - X, Y, H - Y); }, h = room(w) > Math.min(18, room(-w)) ? w : -w, a = part(t, 0, 0.45), b = part(t, 0.45, 1), r: Pt = [F.X(p[0] + h * a), q[1]], z: Pt = [F.X(p[0] + h), F.Y(p[1] + m * h * b)];
        tangent(46);
        stroke(c, [q, r], O, 2.75); if (b > 0) stroke(c, [[z[0], q[1]], z], P, 2.75);
        name(c, `d${x}`, (q[0] + z[0]) / 2, q[1] + (m * h > 0 ? 12 : -12), O, 14, a); name(c, `d${y}`, z[0] + Math.sign(h) * 14, (q[1] + z[1]) / 2, P, 14, b);
      } else {
        // (asked for at a point, the little tangent grows into the whole line there)
        const whole = along === 'touch' && t > 0;
        tangent(whole ? 38 + (W + H) * part(t, 0.55, 1) : 38, whole ? O : undefined);
        // its slope, read out as it goes
        const steep = Math.abs(m) > 40, out = [e[1], -e[0]], side = Math.sign(out[0] * (q[0] - W / 2) + out[1] * (q[1] - H / 2)) || 1;
        if (along === 'roll') name(c, steep ? '' : fmt(+m.toPrecision(2)), Math.min(W - 20, Math.max(20, q[0] + out[0] * side * 20)), Math.min(H - 9, Math.max(9, q[1] + out[1] * side * 16)), css('--ink'), 13, part(t, 0, 0.08) * o);
      }
      dot(c, ...q, A, 4 * o + 0.01, true);
      c.restore();
    },
  };
}
function arrow(c: CanvasRenderingContext2D, [a, b]: Pt, [u, v]: Pt, color: string, alpha: number) {
  const l = Math.hypot(u, v);
  if (l < 2.5) return;
  const [p, q] = [u / l, v / l], z: Pt = [a + u, b + v];
  stroke(c, [[a, b], z], color, 2.4, alpha); stroke(c, [[z[0] - p * 6 - q * 4, z[1] - q * 6 + p * 4], z, [z[0] - p * 6 + q * 4, z[1] - q * 6 - p * 4]], color, 2.4, alpha);
}
