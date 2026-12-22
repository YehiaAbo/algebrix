// A vector with letters in it, as what it draws. One letter: the path its tip runs along, with the arrow of its
// velocity where the letter's slider stands (and of its acceleration, once the work asks for it). As many letters
// as entries: a field, an arrow at every place, and the path something let go in it takes. Two letters into three
// entries: a surface. What each one is, how much of it to show, and the drawing in the plane and in space.
import { CALC, DEFS, Eq, Node, asVectors, eq as mkEq, num, relOf, symbols, vectorValue, walk } from '../engine/ast';
import { entries } from '../engine/calcmoves';
import { compile } from '../engine/compile';
import { unitAxis, vectorName } from '../engine/letters';
import { toText } from '../engine/print';
import type { Frame, Pt } from './frame';
import { bodyOf } from './made';
import { niceStep, point, say } from './numbers';
import { under } from './pair';
import { Pen, css, hue } from './paint';
import { contour } from './sample';
import { chosen, lettersOf } from './scene';
import { Face, P3, clip } from './space';

export interface Trail {
  k: 'path' | 'field' | 'sheet';
  of: Node;
  /** the letters it is drawn over: a path's one, a field's place, a surface's two */
  vs: string[];
  size: 2 | 3;
  /** 2 once the work is about a second derivative: the acceleration is drawn too */
  order: 1 | 2;
  /** the function a field is the gradient of: its level curves lie behind it */
  from?: Node;
  /** what is added up along a path (𝐅·d𝐫, or f ds when pull is false), from this value of its letter on */
  sum?: { of: Node; pull: boolean; start: number };
  /** a field that a path runs through: behind it */
  quiet?: true;
}
/** one in a picture: whose line it is, its other letters' values, how far its letter runs and where it stands */
export interface Shown extends Trail { id: string; hue: number; given: Record<string, number>; lo: number; hi: number; t: number; step: number }

/* ---------------- what a line draws ---------------- */

const XYZ = ['x', 'y', 'z'];
const lone = (n: Node) => mkEq(n, num(0), 'expr');
const some = (n: Node, p: (m: Node) => boolean) => { let f = false; walk(n, m => { if (p(m)) f = true; }); return f; };

/** how many entries n has, 0 when it is a number or names a vector nothing is known about */
function sizeOf(n: Node): number {
  if (some(n, m => (m.k === 'sym' && vectorName(m.name) && unitAxis(m.name) === null) || (m.k === 'call' && !DEFS.has(m.name) && !CALC.primeDef(m.name)) || m.k === 'mat')) return 0;
  const env = Object.fromEntries(lettersOf(lone(n)).map((v, i) => [v, 1.3 + 0.4 * i]));
  return asVectors([n], () => vectorValue(n, env))?.length ?? 0;
}
/** d/dt of something, taken off as often as it is there: what it is of, and how often */
function steepOf(n: Node): { of: Node; v: string; times: number } | null {
  let of = n, v = '', times = 0;
  for (;;) {
    let d: string | null = null;
    walk(of, m => { if (!d && m.k === 'deriv' && !m.partial && !m.under) d = m.v; });
    const next = d && (!v || d === v) ? under(of, 'deriv', d) : null;
    if (!next || !d) return times ? { of, v, times } : null;
    of = next; v = d; times++;
  }
}

/** what the line draws, or null when it isn't a vector with letters in it. first: the line the work came from,
 *  whose path stays while its derivatives are worked out */
export function trailOf(e: Eq, first?: Eq): Trail | null {
  const body = bodyOf(e), size = body ? sizeOf(body) : 0;
  if (!body || (size !== 2 && size !== 3)) return null;
  const path = (of: Node, v: string, order: number): Trail | null => (sizeOf(of) === size ? { k: 'path', of, vs: [v], size, order: order > 1 ? 2 : 1 } : null);
  const own = steepOf(body), was = first && first !== e ? bodyOf(first) : null, asked = was && steepOf(was);
  if (own) return path(own.of, own.v, own.times);
  // 𝐫″(t) = … is about the path of 𝐫
  if (relOf(e) === 'def' && e.lhs.k === 'call' && e.lhs.arg.k === 'sym') {
    const marks = /[′″‴]+$/.exec(e.lhs.name)?.[0] ?? '', d = marks && DEFS.get(e.lhs.name.slice(0, -marks.length));
    if (d && !d.param.includes(',')) return path(d.body, d.param, marks.length * (marks[0] === '″' ? 2 : 1));
  }
  const L = lettersOf(lone(body)).filter(v => unitAxis(v) === null);
  if (asked && L.every(v => v === asked.v || lettersOf(lone(asked.of)).includes(v))) return path(asked.of, asked.v, asked.times);
  const make = (k: Trail['k'], vs: string[]): Trail => ({ k, of: body, vs, size, order: 1 });
  const field = (vs: string[]) => {
    const f = was && size === 2 && first && relOf(first) !== '=' && !sizeOf(was) && lettersOf(lone(was)).every(v => vs.includes(v)) ? was : null;
    return { ...make('field', vs), ...(f ? { from: f } : body.k === 'grad' && !body.op && size === 2 ? { from: body.arg } : {}) };
  };
  if (relOf(e) === 'def' && e.lhs.k === 'call') {
    const ps = e.lhs.arg.k === 'vec' ? e.lhs.arg.items.map(p => toText(p)) : [toText(e.lhs.arg)];
    return ps.length === 1 ? make('path', ps) : ps.length === size ? field(ps) : ps.length === 2 ? make('sheet', ps) : null;
  }
  if (!L.length) return null;
  const place = XYZ.filter(v => L.includes(v)), runs = L.filter(v => !chosen(v));
  if (place.length > 1 && runs.every(v => place.includes(v))) {
    // ⟨x, y, x² + y²⟩ is a surface over the floor
    const over = body.k === 'vec' && size === 3 && place.length === 2 && body.items.slice(0, 2).every((x, i) => x.k === 'sym' && x.name === XYZ[i]);
    return over ? make('sheet', place) : field(XYZ.slice(0, size));
  }
  if (size === 3 && (runs.length === 2 || (L.length === 2 && L.includes('r') && L.includes('θ')))) return make('sheet', runs.length === 2 ? runs : ['r', 'θ']);
  const v = ['t', 'θ', 's', 'τ', 'λ'].find(w => L.includes(w)) ?? runs[0];
  return v ? make('path', [v]) : null;
}

/* ---------------- where it is ---------------- */

type Way = (...xs: number[]) => number[];
/** its place, its velocity and its acceleration at a value of its letter (the last two for a path) */
export interface Mover { at: Way; vel: Way; acc: Way; sum?: Summed }
/** what is added up along a path: what is there (𝐅, or the one number f), as much of it as counts there, how much it
 *  comes to by then, and the longest 𝐅 there is on the way */
interface Summed { there: Way; gain: (t: number) => number; upTo: (t: number) => number; most: number }
export function mover(T: Trail, given: Record<string, number>): Mover {
  const es = entries(T.of), v = T.vs[0];
  const all = (ns: (Node | null)[]): Way | null => { if (ns.some(n => !n)) return null; const fs = ns.map(n => compile(n!, T.vs, given)); return (...xs) => fs.map(f => f(...xs)); };
  const at = (es && all(es)) ?? ((...xs: number[]) => asVectors([T.of], () => vectorValue(T.of, { ...given, ...Object.fromEntries(T.vs.map((w, i) => [w, xs[i]])) })) ?? Array(T.size).fill(NaN));
  if (T.k !== 'path') return { at, vel: at, acc: at };
  const near = (f: Way, h: number): Way => x => { const a = f(x - h), b = f(x + h); return a.map((p, i) => (b[i] - p) / (2 * h)); };
  const d1 = es?.map(x => CALC.partialOf(x, v)) ?? [null], vel = all(d1) ?? near(at, 1e-4);
  return { at, vel, acc: all(d1.map(x => x && CALC.partialOf(x, v))) ?? near(vel, 1e-3), ...(T.sum ? { sum: summed(T, T.sum, vel, given) } : {}) };
}
function summed(T: Trail, { of, pull, start }: NonNullable<Trail['sum']>, vel: Way, given: Record<string, number>): Summed {
  const fs = (pull ? entries(of)! : [of]).map(n => compile(n, T.vs, given)), there: Way = t => fs.map(f => f(t));
  const gain = (t: number) => { const f = there(t), v = vel(t); return pull ? f.reduce((s, x, i) => s + x * v[i], 0) : f[0] * Math.hypot(...v); };
  // (Simpson's rule: what every book's path gives comes out exact to the digits that are shown)
  const upTo = (t: number) => { const n = 400, h = (t - start) / n; let s = gain(start) + gain(t); for (let i = 1; i < n; i++) s += gain(start + i * h) * (i % 2 ? 4 : 2); return (s * h) / 3; };
  return { there, gain, upTo, most: 0 };
}

const turns = (n: Node, v: string) => some(n, m => m.k === 'fn' && ['sin', 'cos', 'tan', 'sec', 'csc', 'cot'].includes(m.name) && symbols(m.arg).includes(v));
const span = (ps: number[][]) => Math.max(...ps.flat().filter(Number.isFinite).map(Math.abs), 0);
/** how far its letter runs before you say: once round when that closes it, a few turns of a spiral, else −5 to 5.
 *  And where it stands: at a point with something to see */
export function reachOf(T: Trail, given: Record<string, number>): { lo: number; hi: number; v: number; step: number } {
  const v = T.vs[0], { at } = mover(T, given), P = Math.PI;
  if (!turns(T.of, v)) return { lo: -5, hi: 5, v: 1, step: 0.1 };
  const round = [1, 2, 2 * P, 4 * P].find(p => [0, 0.37, 1.1].every(x => { const a = at(x), b = at(x + p); return a.every((q, i) => Math.abs(q - b[i]) < 1e-9); }));
  if (round) { const angle = round > 2; return { lo: 0, hi: round, v: angle ? P / 3 : round / 6, step: angle ? P / 24 : round / 100 }; }
  const hi = [2 * P, P].find(p => span([at(p), at(p * 0.9), at(p * 0.8), at(-p), at(-0.9 * p)]) < 60) ?? P / 2;
  return { lo: at(-hi / 2).every(Number.isFinite) ? -hi : 0, hi, v: P / 3, step: P / 24 };
}
/** the part of a surface's letter that is drawn: once round, or the middle */
function reach(T: Trail, v: string): [number, number] {
  if (!turns(T.of, v)) return [-3, 3];
  const { at } = mover(T, {}), i = T.vs.indexOf(v), put = (x: number) => at(...T.vs.map((_, j) => (j === i ? x : 1.1)));
  return put(0.4).every((q, j) => !(Math.abs(q - put(0.4 + 2 * Math.PI)[j]) > 1e-9)) ? [0, 2 * Math.PI] : [-Math.PI, Math.PI];
}

const POINTS = 720;
/** its points from one end to the other */
export const runOf = (T: Shown, m: Mover): number[][] => Array.from({ length: POINTS + 1 }, (_, i) => m.at(T.lo + ((T.hi - T.lo) * i) / POINTS));

/** the places a view should hold: all of a path that goes round, the middle of one that runs away, and its arrow */
export function trailSpots(T: Shown): number[][] {
  const O = Array(T.size).fill(0);
  // (a field behind a path shows what is round the path)
  if (T.quiet) return [];
  if (T.k === 'field') return T.size === 2 ? [[-4, -4], [4, 4]] : [[4, 4, 4]];
  const m = mover(T, T.given);
  if (T.k === 'sheet') {
    const [[a, b], [c, d]] = T.vs.map(v => reach(T, v)), ps = Array.from({ length: 121 }, (_, i) => m.at(a + ((b - a) * (i % 11)) / 10, c + ((d - c) * Math.floor(i / 11)) / 10)), wide = span(ps.map(p => p.slice(0, 2)));
    // (one that climbs away is cut off where the box ends)
    return ps.map(p => p.map(x => Math.min(Math.max(x, -1.2 * wide), 1.2 * wide)));
  }
  const run = runOf(T, m), all = turns(T.of, T.vs[0]), k = all ? 0 : Math.round(POINTS * 0.3), at = m.at(T.t), v = m.vel(T.t);
  return [O, ...run.slice(k, POINTS + 1 - k).filter((_, i) => i % 6 === 0), at, at.map((x, i) => x + v[i])].filter(p => p.every(Number.isFinite));
}

/** the value of its letter whose point is nearest to a place on the canvas, close to where it stands first */
export function valueAt(T: Shown, spot: (p: number[]) => Pt, px: number, py: number, near = true): { t: number; d: number } {
  const run = runOf(T, mover(T, T.given)), here = Math.round(((T.t - T.lo) / (T.hi - T.lo)) * POINTS), look = (from: number, to: number) => {
    let best = { t: T.t, d: Infinity };
    for (let i = Math.max(0, from); i <= Math.min(POINTS, to); i++) { if (!run[i].every(Number.isFinite)) continue; const [x, y] = spot(run[i]), d = Math.hypot(x - px, y - py); if (d < best.d) best = { t: T.lo + ((T.hi - T.lo) * i) / POINTS, d }; }
    return best;
  };
  const close = near ? look(here - 100, here + 100) : null, { t, d } = close && close.d < 60 ? close : look(0, POINTS);
  return { t: Math.min(T.hi, Math.max(T.lo, +(T.lo + Math.round((t - T.lo) / T.step) * T.step).toFixed(12))), d };
}

/* ---------------- a path ---------------- */

/** the run as pieces that can be drawn: cut where it leaves the box, where there is no value, and at a jump */
function piecesOf(run: number[][], far: number): number[][][] {
  const out: number[][][] = [[]], size = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]));
  run.forEach((p, i) => {
    const q = run[i - 1], ok = p.every(x => Number.isFinite(x) && Math.abs(x) <= far), jump = ok && q && run[i - 2] && size(p, q) > far * 0.25 && size(p, q) > 12 * size(q, run[i - 2]);
    if (!ok || jump) out.push([]);
    if (ok) out[out.length - 1].push(p);
  });
  return out.filter(p => p.length > 1);
}
/** what is said of the point it stands at */
export function pathFact(T: Shown, m: Mover): string {
  const p = m.at(T.t), v = m.vel(T.t), a = m.acc(T.t), clean = (q: number[]) => q.map(x => (Math.abs(x) < 1e-9 ? 0 : x));
  if (![...p, ...v].every(Number.isFinite)) return `nothing at ${T.vs[0]} = ${say(T.t)}`;
  if (m.sum) { const s = m.sum.upTo(T.t); return [`at ${point(clean(p))}`, Number.isFinite(s) ? `${say(Math.abs(s) < 1e-9 ? 0 : +s.toPrecision(12))} ${T.t === (T.sum!.start === T.lo ? T.hi : T.lo) ? 'in all' : 'so far'}` : 'it has no value on the way'].join('  ·  '); }
  return [`at ${point(clean(p))}`, `velocity ⟨${clean(v).map(say).join(', ')}⟩, speed ${say(Math.hypot(...v))}`, ...(T.order > 1 ? [`acceleration ⟨${clean(a).map(say).join(', ')}⟩`] : [])].join('  ·  ');
}

export interface Box { R: number; depth: (p: number[]) => number }
/** the path as far as it has come (grown: 0 to 1), the point on it and its arrows. was: the path it is on its way
 *  from. box: in space, how near a point is, and the floor its shadow falls on */
export function drawPath(pen: Pen, spot: (p: number[]) => Pt, T: Shown, m: Mover, grown: number, was: { run: number[][]; k: number } | null, box?: Box) {
  const color = hue(T.hue), mixed = (p: number[], i: number) => { const q = was?.run[i]; return q && q.length === p.length ? p.map((x, j) => q[j] + (x - q[j]) * was!.k) : p; };
  const run = runOf(T, m).map(mixed), far = box ? box.R * 1.0001 : 1e4, trace = Math.min(1, grown / 0.8), seen = trace < 1 ? run.slice(0, Math.max(2, Math.ceil(trace * POINTS) + 1)) : run, ps = piecesOf(seen, far);
  if (box) {
    // its shadow on the floor says how high it is
    pen.pieces(ps.map(p => p.map(q => spot([q[0], q[1], -box.R]))), css('--ink'), { width: 1.5, alpha: 0.16 });
    // what is nearer is stronger
    const bits = ps.flatMap(p => Array.from({ length: Math.ceil((p.length - 1) / 9) }, (_, i) => p.slice(i * 9, i * 9 + 10))).map(b => ({ b, d: box.depth(b[b.length >> 1]) / (box.R * 1.75) })).sort((a, b) => b.d - a.d);
    for (const { b, d } of bits) pen.pieces([b.map(spot)], color, { width: 2.7 - 0.7 * d, alpha: Math.min(1, 0.78 - 0.34 * d) });
  } else pen.pieces(ps.map(p => p.map(spot)), color);
  const home = Math.max(0, (grown - 0.8) / 0.2), ease = home * home * (3 - 2 * home), t = trace < 1 ? T.lo + (T.hi - T.lo) * trace : T.hi + (T.t - T.hi) * ease;
  const at = Math.round(((t - T.lo) / (T.hi - T.lo)) * POINTS), P = was ? run[at] : m.at(t), v = m.vel(t), a = m.acc(t);
  if (!P?.every(x => Number.isFinite(x) && Math.abs(x) <= far)) return;
  const [x, y] = spot(P), O = spot(P.map(() => 0)), tip = (d: number[]) => spot(P.map((p, i) => p + d[i]));
  if (m.sum) {
    // as far as it has come, stronger; there what the field does, and as much of it as goes the path's way
    const from = T.sum!.start === T.lo ? 0 : POINTS, done = run.slice(Math.min(from, at), Math.max(from, at) + 1);
    pen.pieces(piecesOf(done, far).map(p => p.map(spot)), color, { width: 4.5 });
    if (T.sum!.pull && v.every(Number.isFinite) && Math.hypot(...v)) {
      const f = m.sum.there(t), wide = Math.max(...P.map((_, i) => { const xs = run.filter((_, k) => k % 12 === 0).map(q => q[i]).filter(Number.isFinite); return Math.max(...xs) - Math.min(...xs); }));
      const most = m.sum.most ||= Math.max(...Array.from({ length: 61 }, (_, i) => Math.hypot(...m.sum!.there(T.lo + ((T.hi - T.lo) * i) / 60))).filter(Number.isFinite), 1e-9), k = (0.42 * wide) / most;
      const l2 = v.reduce((s, q) => s + q * q, 0), on = f.reduce((s, q, i) => s + q * v[i], 0) / l2, full = tip(f.map(q => q * k)), shadow = tip(v.map(q => q * on * k));
      if (f.every(Number.isFinite)) {
        pen.pieces([[full, shadow]], css('--ink'), { width: 1.25, alpha: 0.5, dash: [3, 4] });
        pen.pieces([[[x, y], shadow]], hue(T.hue + 2), { width: 6 });
        pen.arrow([x, y], full, hue(T.hue + 1));
      }
    }
    pen.dot(x, y, color, { ring: true, r: 6 });
    return;
  }
  pen.pieces([[O, [x, y]]], css('--ink'), { width: 1.25, alpha: 0.4, dash: [4, 4] });
  if (box) pen.pieces([[[x, y], spot([P[0], P[1], -box.R])]], css('--ink'), { width: 1.25, alpha: 0.3, dash: [2, 5] });
  if (T.order > 1 && a.every(Number.isFinite)) pen.arrow([x, y], tip(a), hue(T.hue + 2));
  if (v.every(Number.isFinite)) pen.arrow([x, y], tip(v), hue(T.hue + 1));
  pen.dot(x, y, color, { ring: true, r: 6 });
}

/* ---------------- a field ---------------- */

/** the level curves of what a field is the gradient of: at round heights, as contour() gives them */
export function levelsOf(n: Node, vs: string[], given: Record<string, number>, F: Frame): number[][] {
  const f = compile(n, vs, given), hs = Array.from({ length: 169 }, (_, i) => f(F.x0 + ((F.x1 - F.x0) * (i % 13)) / 12, F.y0 + ((F.y1 - F.y0) * Math.floor(i / 13)) / 12)).filter(Number.isFinite).sort((a, b) => a - b);
  if (hs.length < 9) return [];
  const lo = hs[4], hi = hs[hs.length - 5], step = niceStep((hi - lo) / 9 || 1);
  return Array.from({ length: Math.min(24, Math.floor((hi - lo) / step) + 1) }, (_, i) => contour((x, y) => f(x, y) - (Math.ceil(lo / step) + i) * step, F).line);
}

/** the arrow at each crossing of a grid, longer and brighter where the field is stronger, and the way through each
 *  of these points. sown: how much of the last of them is there */
export function drawField(pen: Pen, T: Shown, m: Mover, levels: number[][], through: Pt[], sown = 1) {
  const color = T.quiet ? css('--muted') : hue(T.hue), strong = T.quiet ? 0.62 : 1;
  const { F } = pen, step = niceStep(32 / F.sx), cell = step * F.sx, all: { at: Pt; v: Pt; size: number }[] = [];
  for (const line of levels) pen.segments(line, css('--ink'), { width: 1.1, alpha: 0.22 });
  for (let i = Math.ceil(F.x0 / step) - 1; i * step <= F.x1 + step; i++) for (let j = Math.ceil(F.y0 / step) - 1; j * step <= F.y1 + step; j++) {
    const [a, b] = m.at(i * step, j * step);
    if (Number.isFinite(a) && Number.isFinite(b)) all.push({ at: [i * step, j * step], v: [a, b], size: Math.hypot(a, b) });
  }
  const sizes = all.map(o => o.size).sort((a, b) => a - b), top = sizes[Math.floor(sizes.length * 0.96)] || 1, BANDS = 5;
  const shafts: Pt[][][] = Array.from({ length: BANDS }, () => []), heads: Pt[][][] = Array.from({ length: BANDS }, () => []);
  for (const { at, v, size } of all) {
    const k = Math.min(1, size / top), x = F.X(at[0]), y = F.Y(at[1]), u = v[0] * F.sx, w = -v[1] * F.sy, l = Math.hypot(u, w), band = Math.min(BANDS - 1, Math.floor(Math.sqrt(k) * BANDS));
    if (l < 1e-9 * F.sx) { heads[0].push([[x - 1, y - 1], [x + 1, y - 1], [x + 1, y + 1], [x - 1, y + 1]]); continue; }
    const len = cell * (0.22 + 0.62 * Math.sqrt(k)), p = u / l, q = w / l, h = Math.min(7, len * 0.42), tip: Pt = [x + p * len, y + q * len];
    shafts[band].push([[x, y], [tip[0] - p * h * 0.8, tip[1] - q * h * 0.8]]);
    heads[band].push([tip, [tip[0] - p * h - q * h * 0.45, tip[1] - q * h + p * h * 0.45], [tip[0] - p * h + q * h * 0.45, tip[1] - q * h - p * h * 0.45]]);
  }
  shafts.forEach((ps, i) => { const alpha = (0.28 + (0.6 * i) / (BANDS - 1)) * strong; pen.pieces(ps, color, { width: 1.4, alpha }); pen.fill(heads[i], color, alpha); });
  through.forEach((q, i) => {
    const c = hue(T.hue + 1 + i), grown = i === through.length - 1 ? sown : 1, ways = ([1, -1] as const).map(d => { const w = driven(m.at, F, q, d); return w.slice(0, Math.max(2, Math.ceil(w.length * grown))); });
    pen.pieces(ways, c);
    // which way it goes
    const on = ways[0];
    for (let k = 34; k < on.length; k += 60) { const [x1, y1] = on[k], [x0, y0] = on[k - 3], l = Math.hypot(x1 - x0, y1 - y0) || 1, p = (x1 - x0) / l, w = (y1 - y0) / l; pen.fill([[[x1 + p * 5, y1 + w * 5], [x1 - p * 4 - w * 5, y1 - w * 4 + p * 5], [x1 - p * 4 + w * 5, y1 - w * 4 - p * 5]]], c, 1); }
    pen.dot(F.X(q[0]), F.Y(q[1]), c, { ring: true });
  });
}
/** where something let go here is carried (or, back, came from): a few pixels at a time, until it leaves the view,
 *  comes to rest or is back where it began */
function driven(at: Way, F: Frame, q: Pt, dir: 1 | -1): Pt[] {
  const way = (x: number, y: number): Pt | null => { const [a, b] = at(x, y), l = Math.hypot(a * F.sx, b * F.sy); return l > 1e-9 && Number.isFinite(l) ? [(a / l) * dir, (b / l) * dir] : null; };
  const out: Pt[] = [[F.X(q[0]), F.Y(q[1])]], h = 3;
  let [x, y] = q;
  for (let i = 0; i < 1400; i++) {
    const a = way(x, y), b = a && way(x + (a[0] * h) / 2, y + (a[1] * h) / 2), c = b && way(x + (b[0] * h) / 2, y + (b[1] * h) / 2), d = c && way(x + c[0] * h, y + c[1] * h);
    if (!a || !b || !c || !d) break;
    x += (h * (a[0] + 2 * b[0] + 2 * c[0] + d[0])) / 6; y += (h * (a[1] + 2 * b[1] + 2 * c[1] + d[1])) / 6;
    const p: Pt = [F.X(x), F.Y(y)], back = i > 12 && Math.hypot(p[0] - out[0][0], p[1] - out[0][1]) < h * 0.8, still = i > 3 && Math.hypot(p[0] - out[out.length - 2]![0], p[1] - out[out.length - 2]![1]) < h * 0.5;
    out.push(back ? out[0] : p);
    if (back || still || p[0] < -60 || p[0] > F.W + 60 || p[1] < -60 || p[1] > F.H + 60) break;
  }
  return out;
}

/** a field in space: an arrow at each of 5 by 5 by 5 places, the near ones stronger */
export function drawField3(pen: Pen, spot: (p: number[]) => Pt, T: Shown, m: Mover, { R, depth }: Box) {
  const color = T.quiet ? css('--muted') : hue(T.hue), strong = T.quiet ? 0.6 : 1;
  const step = niceStep(R / 2.6), n = Math.floor((0.85 * R) / step), at = Array.from({ length: 2 * n + 1 }, (_, i) => (i - n) * step), all = at.flatMap(x => at.flatMap(y => at.map(z => ({ p: [x, y, z], v: m.at(x, y, z) })))).filter(o => o.v.every(Number.isFinite));
  const top = Math.max(...all.map(o => Math.hypot(...o.v)), 1e-9);
  for (const { p, v, d } of all.map(o => ({ ...o, d: depth(o.p) / (R * 1.75) })).sort((a, b) => b.d - a.d)) {
    const size = Math.hypot(...v), k = Math.sqrt(size / top) * 0.85 * step, a = spot(p), b = size ? spot(p.map((x, i) => x + (v[i] / size) * k)) : a, l = Math.hypot(b[0] - a[0], b[1] - a[1]), alpha = Math.min(1, 0.62 - 0.38 * d) * strong;
    if (l < 1.5) { pen.fill([[[a[0] - 1.5, a[1] - 1.5], [a[0] + 1.5, a[1] - 1.5], [a[0] + 1.5, a[1] + 1.5], [a[0] - 1.5, a[1] + 1.5]]], color, alpha); continue; }
    const u = (b[0] - a[0]) / l, w = (b[1] - a[1]) / l, h = Math.min(8, l * 0.45);
    pen.pieces([[a, [b[0] - u * h * 0.8, b[1] - w * h * 0.8]]], color, { width: 1.7 - 0.5 * d, alpha });
    pen.fill([[b, [b[0] - u * h - w * h * 0.45, b[1] - w * h + u * h * 0.45], [b[0] - u * h + w * h * 0.45, b[1] - w * h - u * h * 0.45]]], color, alpha);
  }
}

/* ---------------- a surface given by two letters ---------------- */

export function sheetFaces(T: Shown, m: Mover, R: number, n = 44): Face[] {
  const [[a, b], [c, d]] = T.vs.map(v => reach(T, v)), at = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => m.at(a + ((b - a) * i) / n, c + ((d - c) * j) / n) as P3)), out: Face[] = [];
  const less = (p: number[], q: number[]) => p.map((x, i) => x - q[i]);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = [at[i][j], at[i + 1][j], at[i + 1][j + 1], at[i][j + 1]];
    if (!q.flat().every(Number.isFinite)) continue;
    const p = [0, 1, 2].reduce<P3[]>((f, w) => (f.length ? clip(f, w, R) : f), q), [u, v] = [less(q[2], q[0]), less(q[3], q[1])], N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (p.length > 2 && Math.hypot(...N) > 1e-12) out.push({ p, n: N });
  }
  return out;
}
