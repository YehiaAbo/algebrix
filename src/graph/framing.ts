// The points a view should hold when a new problem comes up: where its sides meet, where curves cross
// and turn, the corners of a closed curve, an area's ends. Looked for near zero first, then further out.
import { Eq, evaluate, relOf } from '../engine/ast';
import { totals } from './calculus';
import { Frame, HOME, Pt } from './frame';
import { soon, timed } from './patient';
import { contour, meets, specials, zeros, Fn2 } from './sample';
import { Line, Plan, numberPicture, plane, shapeOf } from './scene';
import type { Pair } from './pair';
import { MatPic, byColumn, madeTip, sent } from './matrix';
import { Shown, trailSpots } from './trail';

interface ToFrame { main: Eq; lines: Line[]; plan: Plan; values: Record<string, number>; mat: MatPic | null; pair?: Pair | null; field?: unknown; trails?: Shown[] }
const REACH = [10, 100, 1000];
const grid = (r: number, n = 400) => Array.from({ length: n + 1 }, (_, i) => -r + (2 * r * i) / n);

/** none when looking for them would hold up the key: the usual view, then */
export const spotsToFit = (s: ToFrame, W: number, H: number): Pt[] => soon(() => spots(s, W, H), () => []);

function spots(s: ToFrame, W: number, H: number): Pt[] {
  if (s.mat && byColumn(s.mat)) {
    // the arrows, and as much again on the other side of the middle
    const k = s.mat.kind === 'map' ? 1.7 : 1.1, on = s.mat.on ? sent(s.mat.rows, s.mat.on).map(x => x / 1.4) : [], tip = madeTip(s.mat) ?? [], far = k * Math.max(1, ...[...s.mat.rows.flat(), ...on, ...tip].map(Math.abs));
    return [...s.mat.rows[1], ...on.slice(1), ...tip.slice(1)].flatMap(y => [1, -1].map((s): Pt => [s * far, s * k * y]));
  }
  if (s.mat) return s.mat.at ? [[s.mat.at[0], s.mat.at[1]]] : [];
  if (s.trails?.length) return s.trails.flatMap(T => trailSpots(T) as Pt[]);
  const { plan, values } = s, line = s.lines.find(l => l.main) ?? s.lines[0];
  if (!line) return [];
  const pic = numberPicture(s.main);
  if (plan.kind === 'area' && pic?.k === 'int') {
    // an end that is out at ∞: enough of the tail to see it go
    const ends = [evaluate(pic.lo!, {}), evaluate(pic.hi!, {})], f = timed(pic.arg, [pic.v]), far = ends.every(x => !Number.isFinite(x)) ? 3 : 6;
    if (ends.some(Number.isNaN)) return [];
    const [a, b] = ends.map((x, i) => (Number.isFinite(x) ? x : (Number.isFinite(ends[1 - i]) ? ends[1 - i] : 0) + Math.sign(x) * far));
    // the area fills the view: small ones are not lost in the usual 10 by 10
    return Array.from({ length: 41 }, (_, i): Pt => { const x = a + (b - a) * i / 40; return [x, f(x)]; }).filter(p => Math.abs(p[1]) < 1e4);
  }
  if (plan.kind === 'sum' && pic?.k === 'sum') return totals(pic, evaluate(pic.lo, {}) + 14).flatMap(({ k, term, total }): Pt[] => [[k, total], [k, pic.prod ? 1 : term]]);
  if (plan.kind === 'limit' && pic?.k === 'lim') { const x = evaluate(pic.to, {}), y = evaluate(pic, {}); return [[x, y]]; }
  // over a slope field the usual view says most: where two answers cross means nothing
  if (plan.kind !== 'plane' || s.field) return [];
  if (s.pair) {
    // where the curve crosses and turns, on it and on its answer
    const f = timed(s.pair.of, [s.pair.v], values), g = timed(line.eq.lhs, [s.pair.v], values);
    const xs = specials(f, -10, 10).sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, 5).map(p => p.x);
    return [...xs, 1].flatMap((x): Pt[] => [[x, f(x)], [x, g(x)]]).filter(p => Math.abs(p[1]) < 1e3);
  }
  const [h, v] = plane(plan.axes), shape = shapeOf(line, plan);
  if (!shape || shape.k === 'point') return [];
  if (shape.k === 'sides') {
    const l = timed(shape.l, [h], values), r = timed(shape.r, [h], values);
    for (const R of REACH) { const xs = zeros(x => l(x) - r(x), grid(R)); if (xs.length) { const near = xs.sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 4); return near.map((x): Pt => [x, l(x)]); } }
    return [];
  }
  // several equations: where they all meet
  const others = s.lines.filter(l => l !== line && !l.own && relOf(l.eq) === '=');
  if (others.length && relOf(line.eq) === '=') {
    const f = (e: Eq): Fn2 => { const L = timed(e.lhs, [h, v], values), R = timed(e.rhs, [h, v], values); return (x, y) => L(x, y) - R(x, y); };
    for (const span of [...REACH]) { const at = others.flatMap(o => meets(f(line.eq), f(o.eq), new Frame({ ...HOME, span, tall: W / H }, W, H))); if (at.length) return at.slice(0, 6); }
  }
  if (shape.k === 'curve') {
    const f = timed(shape.of, [shape.swapped ? v : h], values);
    for (const R of REACH) {
      const at = specials(f, -R, R).filter(p => Math.abs(p.y) < 1e6), turns = at.filter(p => p.what !== 'start').sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).slice(0, 5);
      const pts = turns.length ? turns : at;
      if (pts.length) return pts.map((p): Pt => (shape.swapped ? [p.y, p.x] : [p.x, p.y]));
    }
    return [];
  }
  const L = timed(line.eq.lhs, [h, v], values), R = timed(line.eq.rhs, [h, v], values);
  for (const span of REACH) {
    const F = new Frame({ ...HOME, span }, W, H), { line: seg } = contour((x, y) => L(x, y) - R(x, y), F);
    if (!seg.length) continue;
    // a closed curve is held whole; one that runs off the edge shows as well from here
    const ps: Pt[] = [];
    for (let i = 0; i < seg.length; i += 2) ps.push([seg[i], seg[i + 1]]);
    const edge = ps.some(([x, y]) => x < 1 || y < 1 || x > W - 1 || y > H - 1);
    if (edge && span === HOME.span) return [];
    if (edge && span < 1000 && ps.length < 40) continue;
    return corners(ps).map(([x, y]) => [F.ux(x), F.uy(y)]);
  }
  return [];
}
const corners = (ps: Pt[]): Pt[] => { const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), min = (a: number[]) => a.reduce((p, q) => Math.min(p, q)), max = (a: number[]) => a.reduce((p, q) => Math.max(p, q)); return [[min(xs), min(ys)], [max(xs), max(ys)]]; };
