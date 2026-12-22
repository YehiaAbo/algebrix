// What a matrix looks like in the graph pane. A system in two letters is a line for each row, in three
// a plane for each: a row operation turns one of them about the solution, which never moves, until
// they lie along the axes and the answer can be read off. A square matrix by itself is where it sends
// the unit arrows, and vectors are arrows too (arrows.ts draws those). Pure geometry (matrixPicture,
// blend, planeFaces) and the lines; graph.ts owns the canvas and the view, space.ts the box.
import { Eq, Node, Vec, evaluate, isMatrix, key, symbols, relOf, walk } from '../engine/ast';
import { system } from '../engine/matrix';
import { det3, eigen } from './arrows';
import type { Frame, Pt } from './frame';
import { point } from './numbers';
import { Pen, css, hue } from './paint';
import { P3, clip } from './space';

/** lines, planes: the rows of a system. map, solid: the columns of a square matrix, in the plane and in
 *  space. arrows: vectors, side by side as columns */
export interface MatPic { kind: 'lines' | 'planes' | 'map' | 'solid' | 'arrows'; rows: number[][]; names: string[]; /** the one point on all of them */ at: number[] | null; none: boolean;
  /** a product: its factors in the order they act, the one on the right first */ acts?: number[][][];
  /** the vector it is put to */ on?: number[] }
export const byColumn = (P: MatPic) => P.kind === 'map' || P.kind === 'solid' || P.kind === 'arrows';
export const inSpace = (P: MatPic) => P.kind === 'planes' || P.kind === 'solid' || (P.kind === 'arrows' && P.rows.length === 3);
export const column = (rows: number[][], j: number) => rows.map(r => r[j]);
/** where a matrix sends a vector */
export const sent = (rows: number[][], v: number[]) => rows.map(r => r.reduce((s, x, i) => s + x * v[i], 0));

const nums = (ns: Node[]) => { const vs = ns.map(n => (symbols(n).length ? NaN : evaluate(n, {}))); return vs.every(Number.isFinite) ? vs : null; };
const EPS = 1e-9;

/** Gauss with pivoting: the point on every row, null when there isn't just one; none: they contradict */
export function meet(rows: number[][], n: number): { at: number[] | null; none: boolean } {
  const m = rows.map(r => [...r]);
  let r = 0;
  const lead: number[] = [];
  for (let c = 0; c < n && r < m.length; c++) {
    let p = r;
    for (let i = r; i < m.length; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    if (Math.abs(m[p][c]) < EPS) continue;
    [m[r], m[p]] = [m[p], m[r]];
    const d = m[r][c];
    m[r] = m[r].map(x => x / d);
    m.forEach((row, i) => { if (i !== r) { const k = row[c]; if (k) m[i] = row.map((x, j) => x - k * m[r][j]); } });
    lead.push(c); r++;
  }
  const none = m.slice(r).some(row => Math.abs(row[n]) > 1e-7);
  return { none, at: !none && r === n ? lead.map((_, i) => m[i][n]) : null };
}

/** the picture of this equation, if a matrix (or the answer read off one) is what it shows */
export function matrixPicture(e: Eq): MatPic | null {
  const rel = relOf(e);
  const make = (rows: (number[] | null)[], names: string[]): MatPic | null => {
    if (names.length !== 2 && names.length !== 3) return null;
    if (!rows.length || rows.some(r => !r)) return null;
    const rs = rows as number[][];
    if (rs[0].length !== names.length + 1) return null;
    return { kind: names.length === 2 ? 'lines' : 'planes', rows: rs, names, ...meet(rs, names.length) };
  };
  const XYZ = ['x', 'y', 'z'];
  if (rel === 'expr') {
    const M = e.lhs.k === 'fn' && e.lhs.name === 'det' ? e.lhs.arg : e.lhs;
    if (M.k !== 'mat') return workedOut(M) ?? arrowsPicture(e);
    const cols = M.rows[0].items.length;
    if (M.bar && cols - M.bar === 1) return make(M.rows.map(r => nums(r.items)), M.vars ?? XYZ.slice(0, M.bar));
    if (M.bar || cols > 3 || cols < 2 || M.rows.length !== cols) return null;
    const rows = M.rows.map(r => nums(r.items));
    return rows.every(Boolean) ? { kind: cols === 2 ? 'map' : 'solid', rows: rows as number[][], names: XYZ.slice(0, cols), at: null, none: false } : null;
  }
  const S = system(e);
  if (S) {
    const n = S.A.rows[0].items.length, B = S.B.k === 'mat' ? S.B.rows.map(r => r.items) : S.B.items.map(x => [x]);
    if (B[0].length !== 1) return null;
    const V = S.X.length === 1 ? S.X[0] : null, us = V?.k === 'vec' ? V.items : V?.k === 'mat' && V.rows.every(r => r.items.length === 1) ? V.rows.map(r => r.items[0]) : null;
    const X = us?.map(x => (x.k === 'sym' ? x.name : ''));
    return make(S.A.rows.map((r, i) => nums([...r.items, ...B[i]])), X?.every(Boolean) ? X : XYZ.slice(0, n));
  }
  // the answer: ⟨x, y⟩ = ⟨2, 3⟩ is x = 2 and y = 3; with a free letter, the line it runs along
  if (rel === '=' && e.lhs.k === 'vec' && e.rhs.k === 'vec' && e.lhs.items.every(x => x.k === 'sym') && e.lhs.items.length === e.rhs.items.length) {
    const names = e.lhs.items.map(x => (x as { name: string }).name), R = e.rhs.items, n = names.length;
    const free = symbols(e.rhs).filter(v => !names.includes(v));
    if (symbols(e.rhs).length !== free.length || free.length >= n || (n !== 2 && n !== 3)) return null;
    const point = (on: string | null) => R.map(x => evaluate(x, Object.fromEntries(free.map(v => [v, v === on ? 1 : 0]))));
    const p = point(null), ds = free.map(v => point(v).map((x, i) => x - p[i]));
    const twice = free.map(v => R.map(x => evaluate(x, Object.fromEntries(free.map(w => [w, w === v ? 2 : 0])))));
    if (twice.some((q, k) => q.some((x, i) => Math.abs(x - p[i] - 2 * ds[k][i]) > 1e-6)) || p.some(x => !Number.isFinite(x))) return null;
    // the rows it is the solution of: normals square to every direction it runs in
    const unit = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
    let normals: number[][];
    if (!ds.length) normals = unit;
    else if (n === 2) normals = [[-ds[0][1], ds[0][0]]];
    else if (ds.length === 2) { const [a, b] = ds; normals = [[a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]]; }
    else { const k = ds[0].reduce((b, x, i) => (Math.abs(x) > Math.abs(ds[0][b]) ? i : b), 0); normals = unit.filter((_, i) => i !== k).map((u, _q) => { const i = u.indexOf(1); return u.map((x, j) => (j === k ? -ds[0][i] / ds[0][k] : x)); }); }
    return make(normals.map(v => [...v, v.reduce((s, x, i) => s + x * p[i], 0)]), names);
  }
  return null;
}

/** an expression of square matrices of numbers, worked out: a sum, a product, a whole power, an inverse */
export function valueOf(n: Node): number[][] | null {
  if (n.k === 'mat') { const rows = n.bar ? [] : n.rows.map(r => nums(r.items)); return rows.length && rows.every((r): r is number[] => r?.length === rows.length) ? rows : null; }
  if (n.k === 'neg') { const a = valueOf(n.arg); return a && scaled(a, -1); }
  if (n.k === 'add') { const ts = n.terms.map(valueOf); return ts.every((t): t is number[][] => t?.length === ts[0]?.length) ? ts.reduce((a, b) => a.map((r, i) => r.map((x, j) => x + b[i][j]))) : null; }
  if (n.k === 'mul') { const by = acting(n.factors); return by && by.reduce((m, f) => times(f, m)); }
  if (n.k === 'pow' && n.exp.k !== 'sym') {
    const a = valueOf(n.base), k = nums([n.exp])?.[0] ?? NaN, b = a && k < 0 ? inverse(a) : a;
    return b && Number.isInteger(k) && k && Math.abs(k) <= 12 ? Array.from({ length: Math.abs(k) - 1 }).reduce<number[][]>(m => times(m, b), b) : null;
  }
  return null;
}
export const unit = (n: number) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
/** part of the way (0 to 1) through what m does to P. In the plane it turns while it stretches, so a
 *  quarter turn goes round and never through the middle */
export function swing(m: number[][], t: number, P: number[][]): number[][] {
  const flat = m.length === 2 ? m[0][0] * m[1][1] - m[0][1] * m[1][0] : -1, a = flat > 0 ? Math.atan2(m[1][0] - m[0][1], m[0][0] + m[1][1]) : 0;
  const turn = (w: number) => [[Math.cos(w), -Math.sin(w)], [Math.sin(w), Math.cos(w)]], S = a ? times(turn(-a), m) : m, part = S.map((r, i) => r.map((x, j) => (i === j ? 1 - t : 0) + x * t));
  return times(a ? times(turn(a * t), part) : part, P);
}
const scaled = (a: number[][], k: number) => a.map(r => r.map(x => k * x));
export const times = (a: number[][], b: number[][]) => a.map(r => b[0].map((_, j) => r.reduce((s, x, i) => s + x * b[i][j], 0)));
function inverse(a: number[][]): number[][] | null {
  const n = a.length, cols = a.map((_, j) => meet(a.map((r, i) => [...r, i === j ? 1 : 0]), n).at);
  return cols.every((c): c is number[] => !!c) ? a.map((_, i) => cols.map(c => c[i])) : null;
}
/** the factors in the order they act on a vector, the last one first. A number among them scales the end of it */
function acting(factors: Node[]): number[][][] | null {
  const out: number[][][] = [];
  let k = 1;
  for (const f of [...factors].reverse()) {
    const m = isMatrix(f) ? valueOf(f) : null, c = m || isMatrix(f) || f.k === 'vec' ? undefined : nums([f])?.[0];
    if (c !== undefined) { k *= c; continue; }
    if (!m || (out.length && out[0].length !== m.length)) return null;
    out.push(m);
  }
  if (out.length && k !== 1) out.push(scaled(unit(out[0].length), k));
  return out.length ? out : null;
}
/** AB, A², A⁻¹: where it sends the plane, one factor after the other; Av: the same, with v carried along */
function workedOut(n: Node): MatPic | null {
  const f = n.k === 'mul' ? n.factors : [n], v = f[f.length - 1], one = v.k === 'vec' ? v.items : v.k === 'mat' && v.rows.length > 1 && v.rows.every(r => r.items.length === 1) ? v.rows.map(r => r.items[0]) : null, on = one && nums(one);
  if (one && !on || one && f.length < 2) return null;
  const many = (one ? f.slice(0, -1) : f).flatMap(m => (m.k === 'pow' && m.exp.k === 'num' && m.exp.v > 1 && m.exp.v <= 5 ? Array<Node>(m.exp.v).fill(m.base) : [m])), acts = acting(many), rows = acts?.reduce((m, f) => times(f, m)), d = rows?.length;
  if (!acts || !rows || (d !== 2 && d !== 3) || (on && on.length !== d)) return null;
  return { kind: d === 2 ? 'map' : 'solid', rows, names: ['x', 'y', 'z'].slice(0, d), at: null, none: false, ...(acts.length > 1 ? { acts } : {}), ...(on ? { on } : {}) };
}

/** the vectors of numbers written in an expression, each once: ⟨1, 2⟩ + ⟨3, 1⟩ has two */
export function vectorsIn(e: Eq): Vec[] {
  const out: Vec[] = [];
  walk(e, n => { if (n.k === 'vec' && !out.some(v => key(v) === key(n))) out.push(n); });
  return out;
}
function arrowsPicture(e: Eq): MatPic | null {
  const cols = vectorsIn(e).map(v => nums(v.items)), n = cols[0]?.length;
  if ((n !== 2 && n !== 3) || cols.length > 6 || symbols(e).length || !cols.every((c): c is number[] => c?.length === n)) return null;
  return { kind: 'arrows', rows: Array.from({ length: n }, (_, i) => cols.map(c => c![i])), names: ['x', 'y', 'z'].slice(0, n), at: null, none: false };
}

/** between two steps: R₂ + t·k·R₁ is on the way from R₂ to R₂ + kR₁, so every line in between goes
 *  through the solution too. A scaled row is the same line and stays; swapped rows trade colours */
export function blend(a: number[][], b: number[][], t: number, map: boolean): number[][] {
  if (a.length !== b.length || t >= 1) return b;
  const near = (u: number[], v: number[]) => { const i = v.reduce((q, x, j) => (Math.abs(x) > Math.abs(v[q]) ? j : q), 0), k = v[i] ? u[i] / v[i] : 0; return Math.abs(k) > EPS && u.every((x, j) => Math.abs(x - k * v[j]) < 1e-7 * (1 + Math.abs(x))); };
  return b.map((v, i) => (!map && (near(a[i], v) || a.some((u, j) => j !== i && near(u, v))) ? v : v.map((x, j) => a[i][j] + (x - a[i][j]) * t)));
}

/** each row a line; where they all meet, the point and its name. hot: the row the pointer is on */
export function drawLines(P: MatPic, rows: number[][], pen: Pen, hot = -1) {
  const { F } = pen;
  rows.forEach((r, i) => { const s = across(r, F); if (s) pen.pieces([s.map(([x, y]): Pt => [F.X(x), F.Y(y)])], hue(i), { width: i === hot ? 3.5 : 2.5 }); });
  if (!P.at) return;
  const [x, y] = P.at;
  pen.dot(F.X(x), F.Y(y), css('--ink'));
  pen.tag(F.X(x), F.Y(y), point(P.at));
}
/** the line ax + by = k from edge to edge of the view */
function across([a, b, k]: number[], F: Frame): Pt[] | null {
  if (Math.hypot(a, b) < EPS) return null;
  return Math.abs(b) * F.sy >= Math.abs(a) * F.sx ? [[F.x0, (k - a * F.x0) / b], [F.x1, (k - a * F.x1) / b]] : [[(k - b * F.y0) / a, F.y0], [(k - b * F.y1) / a, F.y1]];
}
/** the row whose line passes within `near` pixels of this point, or −1 */
export function rowAt(rows: number[][], F: Frame, px: number, py: number, near = 9): number {
  let best = -1, d = near;
  rows.forEach(([a, b, k], i) => { const g = Math.hypot(a / F.sx, b / F.sy), q = g ? Math.abs(a * F.ux(px) + b * F.uy(py) - k) / g : Infinity; if (q < d) { d = q; best = i; } });
  return best;
}

/** the part of the plane a·p = k inside the box, in small pieces, so planes that cross sort by depth */
export function planeFaces([a, b, d, k]: number[], R: number, m = 14): P3[][] {
  const N = [a, b, d], w = N.reduce((q, x, i) => (Math.abs(x) > Math.abs(N[q]) ? i : q), 0);
  if (Math.hypot(a, b, d) < EPS) return [];
  const [u, v] = [0, 1, 2].filter(i => i !== w), g = (i: number) => -R + (2 * R * i) / m;
  const pt = (x: number, y: number) => { const q: P3 = [0, 0, 0]; q[u] = x; q[v] = y; q[w] = (k - N[u] * x - N[v] * y) / N[w]; return q; };
  return Array.from({ length: m * m }, (_, q) => { const i = Math.floor(q / m), j = q % m; return clip([pt(g(i), g(j)), pt(g(i + 1), g(j)), pt(g(i + 1), g(j + 1)), pt(g(i), g(j + 1))], w, R); }).filter(p => p.length > 2);
}

/** where two planes cross, inside the box: the ends of the segment, or null */
export function crossLine(p: number[], q: number[], R: number): P3[] | null {
  const d = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const w = d.reduce((b, x, i) => (Math.abs(x) > Math.abs(d[b]) ? i : b), 0);
  if (Math.abs(d[w]) < 1e-7) return null;
  const [u, v] = [0, 1, 2].filter(i => i !== w), D = p[u] * q[v] - p[v] * q[u];
  const o: number[] = [0, 0, 0];
  o[u] = (p[3] * q[v] - p[v] * q[3]) / D; o[v] = (p[u] * q[3] - p[3] * q[u]) / D;
  let lo = -Infinity, hi = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (Math.abs(o[i]) > R) return null; continue; }
    const a = (-R - o[i]) / d[i], b = (R - o[i]) / d[i];
    lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
  }
  if (hi <= lo) return null;
  return [lo, hi].map(t => o.map((x, i) => x + t * d[i]) as P3);
}

/** what the picture says, in a few words, with the numbers written as `text` writes them */
export function matrixFact(P: MatPic, text: (n: number) => string): string {
  if (P.kind === 'map') {
    const [[a, b], [d, e]] = P.rows, ev = eigen(P.rows);
    return [`det = ${text(a * e - b * d)}`, ...(ev.length ? [`λ = ${ev.map(v => text(v.value)).join(', ')}`] : [])].join('  ·  ');
  }
  if (P.kind === 'solid') { const d = det3(P.rows); return Math.abs(d) < EPS ? 'det = 0  ·  flat, no volume' : `det = ${text(d)}  ·  its volume${d < 0 ? ', turned over' : ''}`; }
  if (P.kind === 'arrows') {
    const [u, v, more] = P.rows[0].map((_, j) => column(P.rows, j)), lengths = Math.hypot(...u) * Math.hypot(...(v ?? u));
    if (!v) return `length ${text(Math.hypot(...u))}`;
    return more || !lengths ? '' : `${text((Math.acos(Math.max(-1, Math.min(1, u.reduce((s, x, i) => s + x * v[i], 0) / lengths))) * 180) / Math.PI)}° apart`;
  }
  const one = P.kind === 'lines' ? 'line' : 'plane', live = P.rows.filter(r => r.slice(0, -1).some(x => Math.abs(x) > EPS));
  if (P.none) return 'no solution';
  if (P.at) return `meet at (${P.at.map(text).join(', ')})`;
  // planes that are all the same plane share the whole of it, not just a line
  const lead = live[0], same = !!lead && live.every(r => r.every((x, i) => r.every((y, j) => Math.abs(x * lead[j] - y * lead[i]) < 1e-7)));
  return same || live.length < 2 ? `every point of the ${one}` : 'share a whole line';
}
