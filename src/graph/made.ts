// What the vectors of an expression make, drawn with them: a sum is where they lead end to end, a dot product the
// shadow one throws along the other, a cross product the area between two and the arrow square on both, and
// 𝐚·(𝐛 × 𝐜) the block all three span. madeOf, tipOf, shadow and madeFact are pure; drawMade draws.
import { Eq, Node, Vec, evaluate, key, relOf, symbols } from '../engine/ast';
import { blockFaces, det3 } from './arrows';
import type { Pt } from './frame';
import { Pen, css, hue } from './paint';
import type { P3 } from './space';

/** of: the columns it is made of. In a sum, each with how many times it is taken */
export type Made = { k: 'sum'; of: [column: number, times: number][] } | { k: 'dot' | 'cross'; of: [number, number] } | { k: 'block'; of: [number, number, number] };

const column = (rows: number[][], j: number) => rows.map(r => r[j]);
const dot = (u: number[], v: number[]) => u.reduce((s, x, i) => s + x * v[i], 0);
const crossOf = (u: number[], v: number[]) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];

/** the expression with vectors in it: a line by itself, what a letter or 𝐫(t) is said to be (w = u × v), or where
 *  ⟨x, y⟩ is. Null when it is none of these */
export function bodyOf(e: Eq): Node | null {
  const rel = relOf(e), named = (n: Node, of: Node) => n.k === 'sym' || (n.k === 'vec' && n.items.every((x, i) => x.k === 'sym' && x.name === 'xyz'[i]) && !symbols(of).some(v => 'xyz'.includes(v)));
  return rel === 'expr' ? e.lhs : rel === 'def' ? (e.lhs.k === 'call' ? e.rhs : null) : rel !== '=' ? null : named(e.lhs, e.rhs) ? e.rhs : named(e.rhs, e.lhs) ? e.lhs : null;
}

/** what e makes of its vectors `vs` (each of them once, in the order they are written) */
export function madeOf(e: Eq, vs: Vec[]): Made | null {
  const n = bodyOf(e), at = (m: Node) => (m.k === 'vec' ? vs.findIndex(v => key(v) === key(m)) : -1);
  if (!n) return null;
  const all = <T extends number[]>(is: T): T | null => (is.every(i => i >= 0) && new Set(is).size === is.length ? is : null);
  if (n.k === 'cross') { const of = all<[number, number]>([at(n.a), at(n.b)]); return of && vs[0].items.length === 3 ? { k: 'cross', of } : null; }
  if (n.k === 'mul') {
    if (n.factors.length !== 2) return null;
    const X = n.factors.find(f => f.k === 'cross'), other = n.factors.find(f => f !== X)!;
    if (X?.k === 'cross') { const of = all<[number, number, number]>([at(other), at(X.a), at(X.b)]); return of && { k: 'block', of }; }
    const of = all<[number, number]>([at(n.factors[0]), at(n.factors[1])]);
    return of && { k: 'dot', of };
  }
  if (n.k !== 'add') return null;
  const of = n.terms.map((t): [number, number] | null => {
    let m = t, k = 1;
    if (m.k === 'neg') { k = -1; m = m.arg; }
    if (m.k === 'mul') { const v = m.factors.filter(f => f.k === 'vec'), rest = m.factors.filter(f => f.k !== 'vec'); if (v.length !== 1 || rest.some(f => symbols(f).length)) return null; for (const f of rest) k *= evaluate(f, {}); m = v[0]; }
    const i = at(m);
    return i < 0 || !Number.isFinite(k) ? null : [i, k];
  });
  return of.every(Boolean) ? { k: 'sum', of: of as [number, number][] } : null;
}

/** where the arrow it makes points: the sum, the cross product. Null when it makes a number */
export function tipOf(M: Made, rows: number[][]): number[] | null {
  if (M.k === 'sum') return rows.map(r => M.of.reduce((s, [j, k]) => s + k * r[j], 0));
  return M.k === 'cross' ? crossOf(column(rows, M.of[0]), column(rows, M.of[1])) : null;
}
/** the foot of u's shadow on the line of v (null: v has no line) */
export const shadow = (u: number[], v: number[]): number[] | null => { const d = dot(v, v); return d > 1e-12 ? v.map(x => (x * dot(u, v)) / d) : null; };

/** what it is called beside its arrow */
export const madeName = (M: Made) => (M.k === 'sum' ? 'sum' : 'cross product');

export function madeFact(M: Made, rows: number[][], text: (n: number) => string): string {
  const cols = M.of.map(o => column(rows, Array.isArray(o) ? o[0] : o)), size = (v: number[]) => Math.hypot(...v), [u, v] = cols;
  const apart = v && size(u) && size(v) ? `${text((Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (size(u) * size(v))))) * 180) / Math.PI)}° apart` : '';
  if (M.k === 'sum') return [`length ${text(size(tipOf(M, rows)!))}`, ...(cols.length === 2 && apart ? [apart] : [])].join('  ·  ');
  if (M.k === 'block') { const d = det3([0, 1, 2].map(i => cols.map(c => c[i]))); return Math.abs(d) < 1e-9 ? 'flat: all three lie in one plane' : `volume ${text(Math.abs(d))}${d < 0 ? ', turned over' : ''}`; }
  if (M.k === 'cross') { const a = size(crossOf(u, v)); return a < 1e-9 ? 'one line, so no area between them' : `area ${text(a)}, and the new arrow is that long`; }
  const d = dot(u, v);
  return !apart ? '' : Math.abs(d) < 1e-9 ? 'at right angles: no shadow, so 0' : `shadow ${text(d / size(v))} × length ${text(size(v))} = ${text(d)}  ·  ${apart}`;
}

/** the area between two (swept out as t goes to 1) and the block of three, in small pieces so they sort by depth */
export function madeFaces(M: Made, rows: number[][], t: number, m = 8): { p: P3[]; n: number[] }[] {
  if (M.k === 'block') return blockFaces([0, 1, 2].map(i => M.of.map((j, q) => rows[i][j] * (q ? 1 : t))));
  if (M.k !== 'cross') return [];
  const [u, v] = M.of.map(j => column(rows, j)), n = crossOf(u, v), at = (s: number, q: number) => u.map((x, i) => (x * s) / m + (v[i] * q * t) / m) as P3;
  return Math.hypot(...n) < 1e-9 || t < 0.01 ? [] : Array.from({ length: m * m }, (_, i) => { const s = Math.floor(i / m), q = i % m; return { p: [at(s, q), at(s + 1, q), at(s + 1, q + 1), at(s, q + 1)], n }; });
}

/** the rest of it, over the arrows themselves. spot: where a point is on the canvas; t: how much of it is there */
export function drawMade(M: Made, rows: number[][], pen: Pen, spot: (p: number[]) => Pt, t: number, tag?: string) {
  const O = rows.map(() => 0), part = (a: number[], b: number[], s = t) => a.map((x, i) => x + (b[i] - x) * s), faint = { width: 1.5, dash: [5, 5], alpha: 0.85 };
  const tip = tipOf(M, rows);
  if (M.k === 'sum') {
    // end to end, and for two of them the other way round too
    const legs = M.of.map(([j, k]) => ({ j, by: column(rows, j).map(x => x * k) }));
    for (const order of legs.length === 2 ? [legs, [...legs].reverse()] : [legs]) {
      let from = O;
      order.forEach(({ j, by }, i) => { const to = from.map((x, q) => x + by[q]); if (i || M.of.find(o => o[0] === j)![1] !== 1) pen.pieces([[spot(from), spot(part(from, to))]], hue(j), faint); from = to; });
    }
  }
  if (M.k === 'dot') {
    const [u, v] = M.of.map(j => column(rows, j)), foot = shadow(u, v);
    if (foot) {
      const [a, b] = M.of, drop = u.map((x, i) => foot[i] - x), far = Math.hypot(...drop), along = Math.hypot(...v), past = dot(foot, v) / (along * along);
      // the line of v goes on past its tip, or back through the middle, as far as the shadow does
      if (past > 1 || past < 0) pen.pieces([[spot(past > 1 ? v : O), spot(foot)]], hue(b), faint);
      pen.pieces([[spot(O), spot(part(O, foot))]], hue(a), { width: 9, alpha: 0.35 });
      if (far > 1e-9) {
        pen.pieces([[spot(u), spot(part(u, foot))]], css('--ink'), faint);
        const k = Math.min(0.12 * along, 0.3 * far), p = v.map(x => ((past > 0.5 ? -1 : 1) * x * k) / along), q = drop.map(x => (-x * k) / far), corner = (s: number, r: number) => spot(foot.map((x, i) => x + p[i] * s + q[i] * r));
        if (t > 0.98) pen.pieces([[corner(1, 0), corner(1, 1), corner(0, 1)]], css('--ink'), { width: 1.25, alpha: 0.7 });
      }
    }
  }
  if (!tip) return;
  const c = hue(rows[0].length), end = spot(part(O, tip));
  pen.arrow(spot(O), end, c);
  if (tag && t > 0.98) pen.tag(end[0], end[1], tag, c);
}
