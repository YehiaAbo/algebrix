// Lines in the plane: curves, the two sides of an equation, regions, points, and where they meet.
// Each draws itself from its shape (scene.ts); a line that has just changed draws part of the way
// from what it was. What the picture says (where the sides meet) goes back to the list as facts.
import { Eq, Node, evaluate, key, relOf, isIneq, oneToOne } from '../engine/ast';
import { compile } from '../engine/compile';
import { Pt } from './frame';
import { stretches, together, values, where } from './answers';
import { point, say } from './numbers';
import { Pen, css, hue } from './paint';
import { Patient } from './patient';
import { Fn1, Fn2, Special, contour, curve, meets, specials, zeros } from './sample';
import { Way, nearest } from './walk';
import { Line, Plan, Shape, isFree, plane, shapeOf, sideOf, strict } from './scene';

type Values = Record<string, number>;
/** something the pointer can catch: a point worth a look, and the words for it */
export interface Spot { x: number; y: number; text: string; line: string }
/** a curve the pointer can run along, and the keys walk. at: its point by this place on the canvas */
export interface Track { line: string; color: string; way: Way; at: (px: number, py: number) => Pt | null }

/** what a line was before it changed, and how far it is on its way (0 to 1) */
export interface Before { shape: Shape; eq: Eq; values: Values; t: number }

export interface Plane {
  pen: Pen; plan: Plan; lines: Line[]; values: Values; work: Patient; sig: string;
  /** the line drawn bolder, because the list points at it */
  hot: string | null;
  before: (id: string) => Before | null;
  /** the lines are answers to one question, each by itself: where they cross means nothing */
  apart?: boolean;
}
export interface Drawn { spots: Spot[]; tracks: Track[]; facts: Map<string, string> }

/** f as drawn: itself when quick, else smooth between samples taken in the background. real: f itself */
function fn1(P: Plane, n: Node, letter: string, values = P.values): { f: Fn1; real: Fn1; every: number } | null {
  const f = compile(n, [letter], values), F = P.pen.F, id = `${key(n)} ${letter} ${sigOf(values)}${P.sig}`;
  if (P.work.quick(id, () => f(F.ux(F.W * 0.37)))) return { f, real: f, every: 2 };
  const g = P.work.smooth1(id, f, F);
  return g && { f: g, real: f, every: 4 };
}
const sigOf = (v: Values) => Object.entries(v).map(([k, x]) => `${k}=${x}`).join();

const pieces = (P: Plane, n: Node, swapped = false, values = P.values): { ps: Pt[][]; f: Fn1; real: Fn1; quick: boolean } | null => {
  const [h, v] = plane(P.plan.axes), g = fn1(P, n, swapped ? v : h, values);
  return g && { ps: curve(g.f, P.pen.F, { swapped, every: g.every }), f: g.f, real: g.real, quick: g.every === 2 };
};

/** a curve on its way from another: each height part of the way between the two */
function mixed(P: Plane, from: Node, was: Values, to: Fn1, t: number, letter: string): Fn1 | null {
  const a = fn1(P, from, letter, was);
  if (!a) return null;
  return x => { const p = a.f(x), q = to(x); return Number.isFinite(p) && Number.isFinite(q) ? p + (q - p) * t : Number.isFinite(q) ? q : NaN; };
}

export function drawPlane(P: Plane): Drawn {
  const { plan, pen } = P, [h, v] = plane(plan.axes), out: Drawn = { spots: [], tracks: [], facts: new Map() };
  // the line on the stage last, over the others
  const order = [...P.lines].sort((a, b) => +!!a.main - +!!b.main);
  for (const l of order) {
    const s = shapeOf(l, plan);
    if (!s) continue;
    if (l.aim) { if (s.k === 'curve') { const g = pieces(P, s.of, s.swapped); if (g) pen.pieces(g.ps, css('--sel'), { width: 1.75, dash: [2, 5] }); } continue; }
    if (s.k === 'point') { drawPoint(P, l, s.at, out); continue; }
    if (s.k === 'sides') { drawSides(P, l, s, out); continue; }
    if (s.k === 'curve') { drawCurve(P, l, s, out); continue; }
    drawLevel(P, l, h, v, out);
  }
  if (!plan.sides && !P.apart) meetings(P, h, v, out);
  return out;
}

const width = (P: Plane, l: Line) => (l.main || l.own ? 2.75 : 2.25) + (P.hot === l.id ? 1 : 0);

function drawCurve(P: Plane, l: Line, s: Shape & { k: 'curve' }, out: Drawn) {
  const { pen } = P, F = pen.F, [h, v] = plane(P.plan.axes), color = hue(l.hue), letter = s.swapped ? v : h, side = sideOf(l.eq);
  const g = pieces(P, s.of, s.swapped);
  // a general solution: the family it belongs to, faint behind the one its slider picks
  const free = Object.keys(P.values).filter(isFree);
  if (free.length && P.pen.fade) for (const c of [-3, -2, -1, 1, 2, 3]) { const f = pieces(P, s.of, s.swapped, { ...P.values, [free[0]]: P.values[free[0]] + c }); if (f && usesFree(l, free[0])) pen.pieces(f.ps, color, { width: 1.5, alpha: 0.28 }); }
  if (!g) return;
  const was = P.before(l.id), on = was && was.shape.k === 'curve' && !!was.shape.swapped === !!s.swapped ? mixed(P, was.shape.of, was.values, g.f, was.t, letter) : null;
  if (side) {
    // y < f(x): the part under the curve, wherever the curve is
    const below = (side < 0) === (l.eq.lhs.k === 'sym' && l.eq.lhs.name === (s.swapped ? h : v)), f = compile(s.of, [letter], P.values);
    pen.fill(contour(s.swapped ? (x, y) => x - f(y) : (x, y) => y - f(x), F, below ? -1 : 1).inside, color, 0.14);
  }
  pen.pieces(on ? curve(on, F, { swapped: s.swapped }) : g.ps, color, { width: width(P, l), dash: strict(l.eq) ? [7, 6] : undefined, of: { n: s.of, v: letter, given: P.values, swapped: s.swapped } });
  if (on) return;
  out.tracks.push({ line: l.id, color, way: { f: g.real, swapped: s.swapped }, at: (px, py) => { const t = s.swapped ? F.uy(py) : F.ux(px), w = g.f(t); return !Number.isFinite(w) ? null : s.swapped ? [w, t] : [t, w]; } });
  if (g.quick && !side) {
    const [lo, hi] = s.swapped ? [F.y0, F.y1] : [F.x0, F.x1];
    const sp = P.work.keep(`sp ${key(s.of)} ${sigOf(P.values)}${P.sig} ${lo} ${hi}`, () => specials(g.f, lo, hi));
    for (const p of sp) spot(out, l, s.swapped ? [p.y, p.x] : [p.x, p.y], WHAT[p.what]);
  }
  inverse(P, l, g.f, out);
}
const WHAT: Record<Special['what'], string> = { zero: '', start: '', peak: 'peak ', dip: 'dip ' };
const usesFree = (l: Line, c: string) => key(l.eq).includes(c);
const spot = (out: Drawn, l: Line, p: Pt, what = '') => out.spots.push({ x: p[0], y: p[1], text: what + point(p), line: l.id });

/** a one-to-one function you defined: its inverse beside it, the mirror image in y = x */
function inverse(P: Plane, l: Line, f: Fn1, out: Drawn) {
  const F = P.pen.F, name = relOf(l.eq) === 'def' && l.eq.lhs.k === 'call' ? l.eq.lhs.name : '', base = name.replace(/⁻¹$/, '');
  if (!base || !oneToOne(base)) return;
  const lo = Math.max(F.x0, F.y0), hi = Math.min(F.x1, F.y1);
  P.pen.pieces([[[F.X(lo), F.Y(lo)], [F.X(hi), F.Y(hi)]]], css('--faint'), { width: 1, dash: [5, 5] });
  P.pen.pieces(curve(f, F, { swapped: true }), hue(l.hue + 1), { width: 2, alpha: 0.75 });
  out.facts.set(l.id, `its mirror image is ${name === base ? `${base}⁻¹` : base}`);
}

/** an equation in one letter: each side a curve, the letter's value under every crossing, and a band
 *  where the sides run together. One value solved for is the one named; the others are quiet */
function drawSides(P: Plane, l: Line, s: Shape & { k: 'sides' }, out: Drawn) {
  const { pen } = P, F = pen.F, h = P.plan.axes[0], L = pieces(P, s.l), R = pieces(P, s.r), colors = [hue(0), hue(1)];
  if (!L || !R) return;
  const was = P.before(l.id), from = was?.shape.k === 'sides' ? was : null, W = from?.shape as (Shape & { k: 'sides' }) | undefined;
  const draw = (g: typeof L, n: Node, a: Node | undefined, color: string) => {
    const on = a && from ? mixed(P, a, from.values, g!.f, from.t, h) : null;
    pen.pieces(on ? curve(on, F) : g!.ps, color, { width: width(P, l), of: { n, v: h, given: P.values } });
  };
  const xs = Array.from({ length: 301 }, (_, i) => F.x0 + (F.x1 - F.x0) * i / 300), f = (x: number) => L.f(x) - R.f(x), side = sideOf(l.eq);
  const { roots, parts, says } = P.work.keep(`sides ${key(l.eq)} ${l.root ?? ''} ${sigOf(P.values)}${P.sig} ${F.x0} ${F.x1}`, () => {
    const a = xs.map(L.f), b = xs.map(R.f), both = xs.filter((_, i) => Number.isFinite(a[i]) && Number.isFinite(b[i])).length;
    const same = both > 20 && a.filter((y, i) => Math.abs(y - b[i]) <= 1e-6 * (1 + Math.abs(y))).length >= 0.9 * both;
    const real = (x: number) => L.real(x) - R.real(x), parts = same || side || !L.quick || !R.quick ? [] : together(real, xs);
    const roots = same ? [] : zeros(real, xs, a.map((y, i) => y - b[i])).filter(x => !parts.some(p => x > p.lo - 1e-6 && x < p.hi + 1e-6));
    const blank = a.every(y => !Number.isFinite(y)) ? 'left' : b.every(y => !Number.isFinite(y)) ? 'right' : '';
    const says = relOf(l.eq) === '≟' || same ? 'both sides are one curve' : blank ? `the ${blank} side has no value: it diverges`
      : side ? (L.quick && R.quick && where(h, real, side, strict(l.eq), roots, F.x0, F.x1)) || 'shaded where it holds'
      : l.root !== undefined ? values(h, real, [l.root]) : parts.length ? stretches(h, parts, roots)
      : roots.length ? values(h, real, roots) : 'the sides do not meet in view';
    return { roots, parts, says };
  });
  if (side) {
    // shaded where it holds
    pen.fill(contour(f, F, side).inside, hue(l.hue), 0.12);
  }
  draw(R, s.r, W?.r, colors[1]); draw(L, s.l, W?.l, colors[0]);
  if (from && from.t < 1) return;
  for (const g of [{ ...L, color: colors[0] }, { ...R, color: colors[1] }]) out.tracks.push({ line: l.id, color: g.color, way: { f: g.real }, at: px => { const x = F.ux(px), y = g.f(x); return Number.isFinite(y) ? [x, y] : null; } });
  for (const p of parts) {
    const lo = Math.max(p.lo, F.x0), hi = Math.min(p.hi, F.x1), run = Array.from({ length: 121 }, (_, i): Pt => { const x = lo + (hi - lo) * i / 120; return [F.X(x), F.Y(L.f(x))]; });
    pen.pieces([run.filter(q => Number.isFinite(q[1]))], css('--ink'), { width: 4.5 });
    for (const [x, on] of [[p.lo, p.from], [p.hi, p.to]] as const) if (Number.isFinite(x)) pen.dot(F.X(x), F.Y(L.f(on ? x : (lo + hi) / 2)), css('--ink'), { ring: !on });
  }
  const pts = roots.map(x => [x, L.f(x)] as Pt).filter(p => Number.isFinite(p[1]));
  for (const [x, y] of pts) {
    if (l.root !== undefined && Math.abs(x - l.root) > 1e-6 * (1 + Math.abs(x))) { pen.dot(F.X(x), F.Y(y), css('--faint')); spot(out, l, [x, y]); continue; }
    if (pts.length <= 4) pen.pieces([[[F.X(x), F.Y(y)], [F.X(x), F.Y(0)]]], css('--ink'), { width: 1.25, alpha: 0.45, dash: [4, 4] });
    pen.dot(F.X(x), F.Y(y), css('--ink'));
    if ((pts.length <= 4 || l.root !== undefined) && !side) pen.tag(F.X(x), F.Y(y), `${h} = ${say(x)}`);
    spot(out, l, [x, y]);
  }
  out.facts.set(l.id, says);
}

/** f(x, y) = 0, as a line with the part where it holds shaded beside it */
function drawLevel(P: Plane, l: Line, h: string, v: string, out: Drawn) {
  const { pen } = P, F = pen.F, color = hue(l.hue), side = sideOf(l.eq);
  const g = level(P, l.eq, h, v, P.values);
  if (!g) return;
  const free = Object.keys(P.values).filter(isFree)[0];
  if (free && usesFree(l, free)) for (const c of [-3, -2, -1, 1, 2, 3]) { const k = level(P, l.eq, h, v, { ...P.values, [free]: P.values[free] + c }); if (k) pen.segments(contour(k, F).line, color, { width: 1.5, alpha: 0.28 }); }
  const was = P.before(l.id), a = was?.shape.k === 'level' ? level(P, was.eq, h, v, was.values) : null;
  const f = a && was ? blendTo(a, g, was.t) : g;
  const c = P.work.keep(a ? `now ${Math.random()}` : `level ${key(l.eq)} ${h}${v} ${sigOf(P.values)}${P.sig} ${F.key}`, () => contour(f, F, side));
  if (side) pen.fill(c.inside, color, 0.14);
  pen.segments(c.line, color, { width: width(P, l), dashed: strict(l.eq) });
  if (a) return;
  const L = compile(l.eq.lhs, [h, v], P.values), R = compile(l.eq.rhs, [h, v], P.values), zero: Fn2 = (x, y) => L(x, y) - R(x, y);
  out.tracks.push({ line: l.id, color, way: { zero }, at: (px, py) => nearest(zero, [F.ux(px), F.uy(py)], 1 / F.sx) });
}
const blendTo = (a: Fn2, b: Fn2, t: number): Fn2 => (x, y) => { const p = a(x, y), q = b(x, y); return p + (q - p) * t; };

function level(P: Plane, e: Eq, h: string, v: string, values: Values): Fn2 | null {
  const L = compile(e.lhs, [h, v], values), R = compile(e.rhs, [h, v], values), f: Fn2 = (x, y) => L(x, y) - R(x, y), F = P.pen.F;
  const id = `${key(e)} ${h}${v} ${sigOf(values)}${P.sig}`;
  return P.work.quick(id, () => f(F.ux(F.W * 0.37), F.uy(F.H * 0.61))) ? f : P.work.smooth2(id, f, F);
}

function drawPoint(P: Plane, l: Line, at: Node[], out: Drawn) {
  const F = P.pen.F, p = at.map(n => evaluate(n, P.values)) as Pt;
  if (!p.every(Number.isFinite)) return;
  P.pen.dot(F.X(p[0]), F.Y(p[1]), hue(l.hue), { r: 5.5 });
  spot(out, l, p);
}

/** where two lines cross, both hold: marked, and named when they are what is on the stage */
function meetings(P: Plane, h: string, v: string, out: Drawn) {
  const F = P.pen.F, eqs = P.lines.filter(l => !l.aim && !isIneq(l.eq) && relOf(l.eq) !== 'def' && ['curve', 'level'].includes(shapeOf(l, P.plan)?.k ?? ''));
  const zero = (l: Line): Fn2 | null => { const s = shapeOf(l, P.plan)!; if (s.k !== 'curve') return level(P, l.eq, h, v, P.values); const g = fn1(P, s.of, s.swapped ? v : h); return g && (s.swapped ? (x, y) => x - g.f(y) : (x, y) => y - g.f(x)); };
  if (eqs.length < 2 || P.lines.some(l => (P.before(l.id)?.t ?? 1) < 1)) return;
  const fs = eqs.map(zero), found: string[] = [];
  for (let i = 0; i < eqs.length; i++) for (let j = i + 1; j < eqs.length; j++) {
    const a = eqs[i], b = eqs[j], f = fs[i], g = fs[j];
    if (!f || !g) continue;
    const at = P.work.keep(`meet ${key(a.eq)} ${key(b.eq)} ${sigOf(P.values)}${P.sig} ${F.key}`, () => meets(f, g, F));
    const loud = !a.own && !b.own;
    for (const p of at) {
      P.pen.dot(F.X(p[0]), F.Y(p[1]), loud ? css('--ink') : css('--faint'));
      if (loud && at.length <= 4) P.pen.tag(F.X(p[0]), F.Y(p[1]), point(p));
      spot(out, a.main ? a : b, p);
    }
    if (loud) found.push(...at.slice(0, 4).map(point));
  }
  const main = eqs.find(l => l.main);
  if (main && found.length) out.facts.set(main.id, `meet at ${[...new Set(found)].slice(0, 4).join(', ')}`);
}
