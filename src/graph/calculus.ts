// Pictures for calculus: a definite integral as the area under its curve, a limit as the point its
// curve heads for, a sum as its terms and their running total, and a first-order differential equation as its field of slopes.
import { Eq, Int, Lim, Sum, evaluate } from '../engine/ast';
import { compile } from '../engine/compile';
import { Pt } from './frame';
import { fmt, say } from './numbers';
import { Pen, css, hue } from './paint';
import { curve } from './sample';
import type { Drawn } from './plane';

const got = (): Drawn => ({ spots: [], tracks: [], facts: new Map() });
/** a value the best way: exact when it has a name, with its size beside it */
export const worth = (x: number) => { const t = say(x); return /[√πe/(]/.test(t) ? `${t} ≈ ${fmt(x)}` : t; };

export function drawArea(pen: Pen, n: Int, id: string): Drawn {
  const { F } = pen, f = compile(n.arg, [n.v]), A = hue(0), out = got(), a = evaluate(n.lo!, {}), b = evaluate(n.hi!, {}), value = evaluate(n, {});
  const lo = Math.max(Math.min(a, b), F.x0), hi = Math.min(Math.max(a, b), F.x1);
  if (hi > lo) {
    // up counts for it, down against: the two parts in two colours
    const k = Math.max(2, Math.ceil((F.X(hi) - F.X(lo)) / 2)), xs = Array.from({ length: k + 1 }, (_, i) => lo + (hi - lo) * i / k);
    for (const s of [1, -1]) {
      const top: Pt[] = xs.map(x => { const y = f(x); return [F.X(x), F.Y(Number.isFinite(y) ? s * Math.max(0, s * Math.max(-1e6, Math.min(1e6, y))) : 0)]; });
      pen.fill([[[F.X(lo), F.Y(0)], ...top, [F.X(hi), F.Y(0)]]], s > 0 ? A : hue(1), 0.22);
    }
    // its value inside it when it is wide enough, else beside it: where the mass is, not where the middle is
    const ys = xs.map(x => { const y = f(x); return Number.isFinite(y) ? y : 0; }), all = ys.reduce((s, y) => s + Math.abs(y), 0) || 1, x = xs.reduce((s, x, i) => s + x * Math.abs(ys[i]), 0) / all;
    if (Number.isFinite(value)) pen.name([[F.X(x), F.Y(f(x) / 2)], [F.X(hi) + 22, F.Y(f(x) / 2)], [F.X(lo) - 22, F.Y(f(x) / 2)]], say(value));
  }
  pen.pieces(curve(f, F), A);
  out.tracks.push({ line: id, color: A, at: px => { const x = F.ux(px), y = f(x); return Number.isFinite(y) ? [x, y] : null; } });
  if (Number.isFinite(value)) out.facts.set(id, `area ${worth(value)}`);
  return out;
}

export function drawLimit(pen: Pen, n: Lim, id: string): Drawn {
  const { F } = pen, f = compile(n.arg, [n.v]), A = hue(0), out = got(), to = evaluate(n.to, {}), value = evaluate(n, {});
  pen.pieces(curve(f, F), A);
  if (Number.isFinite(value) && Number.isFinite(to)) { pen.dot(F.X(to), F.Y(value), A, { ring: true }); pen.tag(F.X(to), F.Y(value), say(value)); }
  else if (Number.isFinite(value)) { pen.pieces([[[0, F.Y(value)], [F.W, F.Y(value)]]], A, { width: 1.5, dash: [6, 5] }); pen.tag(F.W - 80, F.Y(value), say(value)); }
  out.tracks.push({ line: id, color: A, at: px => { const x = F.ux(px), y = f(x); return Number.isFinite(y) ? [x, y] : null; } });
  out.facts.set(id, Number.isFinite(value) ? `heads for ${worth(value)}` : 'settles on no single value');
  return out;
}

/** Σ: a bar for each term, a dot for the total so far, and the line that heads for */
export function drawSum(pen: Pen, n: Sum, id: string): Drawn {
  const { F } = pen, out = got(), value = evaluate(n, {});
  for (const { k, term, total } of totals(n, F.x1 + 1)) {
    const x = F.X(k), half = Math.max(0.5, F.sx / 2 - 1);
    if (!n.prod) pen.fill([[[x - half, F.Y(0)], [x - half, F.Y(term)], [x + half, F.Y(term)], [x + half, F.Y(0)]]], hue(0), 0.35);
    pen.dot(x, F.Y(total), hue(1), { r: Math.min(4, Math.max(2, F.sx / 5)) });
    out.spots.push({ x: k, y: total, text: `${n.v} = ${k}: ${say(+total.toPrecision(8))}`, line: id });
  }
  if (Number.isFinite(value)) { pen.pieces([[[0, F.Y(value)], [F.W, F.Y(value)]]], hue(1), { width: 1.5, dash: [6, 5] }); pen.name([[F.W - 60, F.Y(value) - 14], [F.W - 60, F.Y(value) + 14]], say(value)); }
  out.facts.set(id, Number.isFinite(value) ? `total ${worth(value)}` : 'settles on no single value');
  return out;
}
/** the terms from the first to `to`, each with the total up to it */
export function totals(n: Sum, to: number): { k: number; term: number; total: number }[] {
  const f = compile(n.arg, [n.v]), lo = evaluate(n.lo, {}), hi = Math.min(to, evaluate(n.hi, {}), lo + 2000), out: { k: number; term: number; total: number }[] = [];
  for (let k = lo, total = n.prod ? 1 : 0; k <= hi; k++) { const term = f(k); total = n.prod ? total * term : total + term; if (!Number.isFinite(total)) break; out.push({ k, term, total }); }
  return out;
}

/** y′ = f(x, y): a dash of that slope at each point of a grid, and the solutions through `through` */
export function drawSlopes(pen: Pen, e: Eq, [x, y, p]: string[], values: Record<string, number>, through: Pt[]) {
  const { F, c } = pen, { W, H } = F, L = compile(e.lhs, [x, y, p], values), R = compile(e.rhs, [x, y, p], values);
  // y′ from the equation as typed: it is linear in y′, so two looks give it
  const at = (a: number, b: number, s: number) => L(a, b, s) - R(a, b, s);
  const slope = (a: number, b: number) => {
    const f0 = at(a, b, 0), f1 = at(a, b, 1), s = -f0 / (f1 - f0);
    return Number.isFinite(s) && Math.abs(at(a, b, 2) - (2 * f1 - f0)) < 1e-6 * (1 + Math.abs(f0) + Math.abs(f1)) ? s : NaN;
  };
  const gap = 26, len = 8;
  c.save();
  c.strokeStyle = css('--muted'); c.lineWidth = 1.4; c.globalAlpha = 0.55 * pen.fade;
  c.beginPath();
  for (let py = gap / 2; py < H; py += gap) for (let px = gap / 2; px < W; px += gap) {
    const m = slope(F.ux(px), F.uy(py)) * F.view.tall;
    if (!Number.isFinite(m)) continue;
    const t = Math.atan(m), dx = Math.cos(t) * len, dy = -Math.sin(t) * len;
    c.moveTo(px - dx, py - dy); c.lineTo(px + dx, py + dy);
  }
  c.stroke(); c.restore();
  // the solution through a point, both ways, by Runge-Kutta
  const h = (2 * F.view.span) / 300;
  through.forEach((q, i) => {
    const path = ([1, -1] as const).map(d => {
      let [a, b] = q;
      const out: Pt[] = [[F.X(a), F.Y(b)]];
      for (let k = 0; k < 500; k++) {
        const s = d * h, k1 = slope(a, b), k2 = slope(a + s / 2, b + s / 2 * k1), k3 = slope(a + s / 2, b + s / 2 * k2), k4 = slope(a + s, b + s * k3), db = s * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
        if (!Number.isFinite(db)) break;
        a += s; b += db;
        out.push([F.X(a), F.Y(b)]);
        if (Math.abs(F.Y(b)) > 3 * H || F.X(a) < -10 || F.X(a) > W + 10) break;
      }
      return out;
    });
    pen.pieces(path, hue(i));
    pen.dot(F.X(q[0]), F.Y(q[1]), hue(i), { ring: true });
  });
}
