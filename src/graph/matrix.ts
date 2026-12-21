// What a matrix looks like in the graph pane. A system in two letters is a line for each row, in three
// a plane for each: a row operation turns one of them about the solution, which never moves, until
// they lie along the axes and the answer can be read off. A 2 by 2 matrix by itself is the grid it
// makes of the plane. Pure geometry (matrixPicture, blend, planeFaces) and the 2D drawing;
// graph.ts owns the canvas and the view, space.ts the box the planes stand in.
import { Eq, Node, evaluate, symbols, relOf } from '../engine/ast';
import { system } from '../engine/matrix';
import type { Frame, Pt } from './frame';
import { point } from './numbers';
import { Pen, css, hue } from './paint';
import { P3, clip } from './space';

export interface MatPic { kind: 'lines' | 'planes' | 'map'; rows: number[][]; names: string[]; /** the one point on all of them */ at: number[] | null; none: boolean }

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
    if (M.k !== 'mat') return null;
    const cols = M.rows[0].items.length;
    if (M.bar && cols - M.bar === 1) return make(M.rows.map(r => nums(r.items)), M.vars ?? XYZ.slice(0, M.bar));
    if (M.bar || M.rows.length !== 2 || cols !== 2) return null;
    const rows = M.rows.map(r => nums(r.items));
    return rows.every(Boolean) ? { kind: 'map', rows: rows as number[][], names: ['x', 'y'], at: null, none: false } : null;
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

/** a 2 by 2 matrix as what it does to the plane: the grid it makes, where the two unit arrows go, and
 *  the square between them, whose area is the determinant */
export function drawMap(rows: number[][], pen: Pen, hot = -1) {
  const { F } = pen, [[a, b], [d, e]] = rows, n = 12, colors = [hue(0), hue(1)];
  const at = (x: number, y: number): Pt => [F.X(a * x + b * y), F.Y(d * x + e * y)];
  for (let i = -n; i <= n; i++) {
    pen.pieces([[at(-n, i), at(n, i)]], colors[0], { width: 1, alpha: i ? 0.32 : 0.7 });
    pen.pieces([[at(i, -n), at(i, n)]], colors[1], { width: 1, alpha: i ? 0.32 : 0.7 });
  }
  pen.fill([[at(0, 0), at(1, 0), at(1, 1), at(0, 1)]], hue(2), 0.22);
  // the directions it only stretches
  for (const v of eigen(rows)) { const L = 4 * F.view.span / (Math.hypot(...v.dir) || 1), q = (s: number): Pt => [F.X(v.dir[0] * L * s), F.Y(v.dir[1] * L * s)]; pen.pieces([[q(-1), q(1)]], css('--ink'), { width: 1.25, alpha: 0.7, dash: [5, 5] }); }
  arrow(pen, a, d, colors[0], hot === 0); arrow(pen, b, e, colors[1], hot === 1);
}
function arrow({ c, F, fade }: Pen, x: number, y: number, color: string, hot: boolean) {
  const [x0, y0, x1, y1] = [F.X(0), F.Y(0), F.X(x), F.Y(y)], l = Math.hypot(x1 - x0, y1 - y0);
  c.save();
  c.globalAlpha = fade; c.strokeStyle = c.fillStyle = color; c.lineWidth = 2.75;
  if (l > 3) {
    const u = (x1 - x0) / l, v = (y1 - y0) / l, h = Math.min(11, l * 0.4);
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - u * h * 0.8, y1 - v * h * 0.8); c.stroke();
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - u * h - v * h * 0.5, y1 - v * h + u * h * 0.5); c.lineTo(x1 - u * h + v * h * 0.5, y1 - v * h - u * h * 0.5); c.closePath(); c.fill();
  }
  // its tip can be taken hold of
  if (hot || l <= 3) { c.globalAlpha = fade * 0.3; c.beginPath(); c.arc(x1, y1, 13, 0, 7); c.fill(); }
  c.restore();
}
/** the arrow whose tip is under this point, or −1 */
export function tipAt(rows: number[][], F: Frame, px: number, py: number, near = 15): number {
  const d = [0, 1].map(j => Math.hypot(F.X(rows[0][j]) - px, F.Y(rows[1][j]) - py)), j = d[0] <= d[1] ? 0 : 1;
  return d[j] < near ? j : -1;
}

/** real eigenvalues of a 2 by 2 matrix with their directions (none for a turn, none singled out for kI) */
export function eigen([[a, b], [d, e]]: number[][]): { value: number; dir: number[] }[] {
  const t = a + e, D = a * e - b * d, q = t * t / 4 - D;
  if (q < -EPS || (Math.abs(b) < EPS && Math.abs(d) < EPS && Math.abs(a - e) < EPS)) return [];
  const r = Math.sqrt(Math.max(0, q));
  return (r < 1e-7 ? [t / 2] : [t / 2 + r, t / 2 - r]).map(value => {
    const u = [b, value - a], v = [value - e, d];
    return { value, dir: Math.hypot(...u) > Math.hypot(...v) ? u : v };
  });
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
  const one = P.kind === 'lines' ? 'line' : 'plane', live = P.rows.filter(r => r.slice(0, -1).some(x => Math.abs(x) > EPS));
  if (P.none) return 'no solution';
  if (P.at) return `meet at (${P.at.map(text).join(', ')})`;
  // planes that are all the same plane share the whole of it, not just a line
  const lead = live[0], same = !!lead && live.every(r => r.every((x, i) => r.every((y, j) => Math.abs(x * lead[j] - y * lead[i]) < 1e-7)));
  return same || live.length < 2 ? `every point of the ${one}` : 'share a whole line';
}
