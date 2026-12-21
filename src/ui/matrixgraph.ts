// What a matrix looks like in the graph pane. A system in two letters is a line for each row, in three
// a plane for each: a row operation turns one of them about the solution, which never moves, until
// they lie along the axes and the answer can be read off. A 2 by 2 matrix by itself is the grid it
// makes of the plane. Pure geometry (matrixPicture, blend, planeFaces) and the 2D drawing;
// graph.ts owns the canvas, the view and the 3D scene.
import { Eq, Node, evaluate, symbols, relOf } from '../engine/ast';
import { system } from '../engine/matrix';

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

export interface Pen { c: CanvasRenderingContext2D; X: (x: number) => number; Y: (y: number) => number; x0: number; x1: number; y0: number; y1: number; colors: string[]; ink: string; faint: string; desk: string; font: string; text: (n: number) => string }

export function drawLines(P: MatPic, rows: number[][], p: Pen, alpha: number) {
  const { c, X, Y } = p;
  rows.forEach(([a, b, k], i) => {
    if (Math.hypot(a, b) < EPS) return;
    const [u, v] = Math.abs(b) >= Math.abs(a) ? [[p.x0, (k - a * p.x0) / b], [p.x1, (k - a * p.x1) / b]] : [[(k - b * p.y0) / a, p.y0], [(k - b * p.y1) / a, p.y1]];
    c.strokeStyle = p.colors[i % p.colors.length]; c.lineWidth = 2.25; c.globalAlpha = alpha;
    c.beginPath(); c.moveTo(X(u[0]), Y(u[1])); c.lineTo(X(v[0]), Y(v[1])); c.stroke();
  });
  if (P.at) dot(p, P.at[0], P.at[1], `(${p.text(P.at[0])}, ${p.text(P.at[1])})`, alpha);
  c.globalAlpha = 1;
}

function dot(p: Pen, x: number, y: number, label: string, alpha: number) {
  const { c, X, Y } = p;
  c.globalAlpha = alpha;
  c.beginPath(); c.arc(X(x), Y(y), 5, 0, 7); c.fillStyle = p.ink; c.fill(); c.lineWidth = 2; c.strokeStyle = p.desk; c.stroke();
  if (!label) return;
  c.font = p.font; c.textAlign = 'left'; c.textBaseline = 'bottom'; c.lineWidth = 4; c.lineJoin = 'round';
  c.strokeText(label, X(x) + 9, Y(y) - 7); c.fillText(label, X(x) + 9, Y(y) - 7);
}

/** a 2 by 2 matrix as what it does to the plane: the grid it makes, where the two unit arrows go, and
 *  the square between them, whose area is the determinant */
export function drawMap(rows: number[][], p: Pen, alpha: number) {
  const { c, X, Y } = p, [[a, b], [d, e]] = rows;
  const at = (x: number, y: number): [number, number] => [X(a * x + b * y), Y(d * x + e * y)];
  const n = 12;
  c.lineWidth = 1;
  for (let i = -n; i <= n; i++) {
    c.globalAlpha = alpha * (i ? 0.32 : 0.7);
    c.strokeStyle = p.colors[0]; c.beginPath(); c.moveTo(...at(-n, i)); c.lineTo(...at(n, i)); c.stroke();
    c.strokeStyle = p.colors[1]; c.beginPath(); c.moveTo(...at(i, -n)); c.lineTo(...at(i, n)); c.stroke();
  }
  c.globalAlpha = alpha * 0.2; c.fillStyle = p.colors[2];
  c.beginPath(); c.moveTo(...at(0, 0)); c.lineTo(...at(1, 0)); c.lineTo(...at(1, 1)); c.lineTo(...at(0, 1)); c.closePath(); c.fill();
  // the directions it only stretches
  c.globalAlpha = alpha * 0.8; c.strokeStyle = p.ink; c.lineWidth = 1.25; c.setLineDash([5, 5]);
  for (const v of eigen(rows)) { const L = 40 / (Math.hypot(...v.dir) || 1); c.beginPath(); c.moveTo(X(-v.dir[0] * L), Y(-v.dir[1] * L)); c.lineTo(X(v.dir[0] * L), Y(v.dir[1] * L)); c.stroke(); }
  c.setLineDash([]);
  const arrow = (x: number, y: number, color: string) => {
    const [x0, y0] = [X(0), Y(0)], [x1, y1] = [X(x), Y(y)], l = Math.hypot(x1 - x0, y1 - y0);
    if (l < 3) return;
    const u = (x1 - x0) / l, v = (y1 - y0) / l, h = Math.min(11, l * 0.4);
    c.globalAlpha = alpha; c.strokeStyle = c.fillStyle = color; c.lineWidth = 2.75; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - u * h * 0.8, y1 - v * h * 0.8); c.stroke();
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - u * h - v * h * 0.5, y1 - v * h + u * h * 0.5); c.lineTo(x1 - u * h + v * h * 0.5, y1 - v * h - u * h * 0.5); c.closePath(); c.fill();
    c.lineCap = 'butt';
  };
  arrow(a, d, p.colors[0]); arrow(b, e, p.colors[1]);
  c.globalAlpha = 1;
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
export function planeFaces([a, b, d, k]: number[], R: number, m = 14): [number, number, number][][] {
  const N = [a, b, d], w = N.reduce((q, x, i) => (Math.abs(x) > Math.abs(N[q]) ? i : q), 0);
  if (Math.hypot(a, b, d) < EPS) return [];
  const [u, v] = [0, 1, 2].filter(i => i !== w), out: [number, number, number][][] = [], g = (i: number) => -R + (2 * R * i) / m;
  const pt = (x: number, y: number) => { const q: [number, number, number] = [0, 0, 0]; q[u] = x; q[v] = y; q[w] = (k - N[u] * x - N[v] * y) / N[w]; return q; };
  for (let i = 0; i < m; i++) for (let j = 0; j < m; j++) {
    let poly = [pt(g(i), g(j)), pt(g(i + 1), g(j)), pt(g(i + 1), g(j + 1)), pt(g(i), g(j + 1))];
    // cut off what sticks out of the top and bottom of the box
    for (const s of [1, -1]) {
      const cut: [number, number, number][] = [];
      poly.forEach((A, q) => {
        const B = poly[(q + 1) % poly.length], fa = R - s * A[w], fb = R - s * B[w];
        if (fa >= 0) cut.push(A);
        if (fa * fb < 0) { const f = fa / (fa - fb); cut.push([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f]); }
      });
      poly = cut;
      if (poly.length < 3) break;
    }
    if (poly.length > 2) out.push(poly);
  }
  return out;
}

/** where two planes cross, inside the box: the ends of the segment, or null */
export function crossLine(p: number[], q: number[], R: number): [number, number, number][] | null {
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
  return [lo, hi].map(t => o.map((x, i) => x + t * d[i]) as [number, number, number]);
}

/** the words under the picture */
export function matrixCaption(P: MatPic, fmt: (n: number) => string): string {
  if (P.kind === 'map') {
    const [[a, b], [d, e]] = P.rows, det = a * e - b * d, ev = eigen(P.rows);
    return `What the matrix does to the plane: the arrows are its columns, and the shaded square has area <b>|det| = ${fmt(Math.abs(det))}</b>${det < -EPS ? ', turned over' : Math.abs(det) < EPS ? ': the plane is squashed onto a line' : ''}.${ev.length ? ` Dashed: the directions it only stretches, by ${ev.map(v => fmt(v.value)).join(' and ')}.` : ''}`;
  }
  const one = P.kind === 'lines' ? 'line' : 'plane', live = P.rows.filter(r => r.slice(0, -1).some(x => Math.abs(x) > EPS)).length;
  if (P.none) return `Each row is a ${one}, and there is no point on all of them: no solution.`;
  if (P.at) return `Each row is a ${one}. They meet at <b class="nobr">(${P.at.map(fmt).join(', ')})</b>, and a row operation turns them about that point: it never moves.`;
  // planes that are all the same plane share the whole of it, not just a line
  const lead = P.rows.find(r => r.slice(0, -1).some(x => Math.abs(x) > EPS)), same = !!lead && P.rows.every(r => r.every((x, i) => r.every((y, j) => Math.abs(x * lead[j] - y * lead[i]) < 1e-7)));
  if (live < 2) return `The row is a ${one}: every point on it is a solution.`;
  return `Each row is a ${one}, and they ${same ? `are all the same ${one}` : 'share a whole line of points'}: every point they share is a solution.`;
}
