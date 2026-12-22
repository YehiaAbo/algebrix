// Arrows: a vector as where it points, a square matrix as where it sends the unit arrows. In the plane
// the matrix is the grid it makes too, in space the block its three columns span, whose volume is the
// determinant. Pure geometry (eigen, det3, blockFaces) and the drawing.
import type { Frame, Pt } from './frame';
import { Pen, css, hue } from './paint';
import type { P3 } from './space';

/** a 2 by 2 matrix as what it does to the plane: the grid it makes, where the two unit arrows go, and
 *  the square between them, whose area is the determinant */
export function drawMap(rows: number[][], pen: Pen, hot = -1, kept = true) {
  const { F } = pen, [[a, b], [d, e]] = rows, n = 12;
  const at = (x: number, y: number): Pt => [F.X(a * x + b * y), F.Y(d * x + e * y)];
  for (let i = -n; i <= n; i++) {
    pen.pieces([[at(-n, i), at(n, i)]], hue(0), { width: 1, alpha: i ? 0.32 : 0.7 });
    pen.pieces([[at(i, -n), at(i, n)]], hue(1), { width: 1, alpha: i ? 0.32 : 0.7 });
  }
  pen.fill([[at(0, 0), at(1, 0), at(1, 1), at(0, 1)]], hue(2), 0.22);
  // the directions it only stretches
  if (kept) for (const v of eigen(rows)) { const L = 4 * F.view.span / (Math.hypot(...v.dir) || 1), q = (s: number): Pt => [F.X(v.dir[0] * L * s), F.Y(v.dir[1] * L * s)]; pen.pieces([[q(-1), q(1)]], css('--ink'), { width: 1.25, alpha: 0.7, dash: [5, 5] }); }
  drawArrows(rows, pen, hot);
}

/** each column an arrow from the middle of the plane */
export function drawArrows(rows: number[][], pen: Pen, hot = -1) {
  const { F } = pen;
  rows[0].forEach((x, j) => arrow(pen, [F.X(0), F.Y(0)], [F.X(x), F.Y(rows[1][j])], hue(j), hot === j));
}

/** from one point of the canvas to another. hot: its tip can be taken hold of */
export function arrow({ c, fade }: Pen, [x0, y0]: Pt, [x1, y1]: Pt, color: string, hot = false) {
  const l = Math.hypot(x1 - x0, y1 - y0);
  c.save();
  c.globalAlpha = fade; c.strokeStyle = c.fillStyle = color; c.lineWidth = 2.75;
  if (l > 3) {
    const u = (x1 - x0) / l, v = (y1 - y0) / l, h = Math.min(11, l * 0.4);
    c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1 - u * h * 0.8, y1 - v * h * 0.8); c.stroke();
    c.beginPath(); c.moveTo(x1, y1); c.lineTo(x1 - u * h - v * h * 0.5, y1 - v * h + u * h * 0.5); c.lineTo(x1 - u * h + v * h * 0.5, y1 - v * h - u * h * 0.5); c.closePath(); c.fill();
  }
  if (hot || l <= 3) { c.globalAlpha = fade * 0.3; c.beginPath(); c.arc(x1, y1, 13, 0, 7); c.fill(); }
  c.restore();
}

/** the arrow whose tip is under this point, or −1 */
export function tipAt(rows: number[][], F: Frame, px: number, py: number, near = 15): number {
  let best = -1, d = near;
  rows[0].forEach((x, j) => { const q = Math.hypot(F.X(x) - px, F.Y(rows[1][j]) - py); if (q < d) { d = q; best = j; } });
  return best;
}

/** real eigenvalues of a 2 by 2 matrix with their directions (none for a turn, none singled out for kI) */
export function eigen([[a, b], [d, e]]: number[][]): { value: number; dir: number[] }[] {
  const t = a + e, D = a * e - b * d, q = t * t / 4 - D, EPS = 1e-9;
  if (q < -EPS || (Math.abs(b) < EPS && Math.abs(d) < EPS && Math.abs(a - e) < EPS)) return [];
  const r = Math.sqrt(Math.max(0, q));
  return (r < 1e-7 ? [t / 2] : [t / 2 + r, t / 2 - r]).map(value => {
    const u = [b, value - a], v = [value - e, d];
    return { value, dir: Math.hypot(...u) > Math.hypot(...v) ? u : v };
  });
}

export const det3 = ([a, b, c]: number[][]) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);

/** the corners of the block three columns span: every sum of some of them */
export const blockCorners = (rows: number[][]) => Array.from({ length: 8 }, (_, i) => rows.map(r => (i & 1 ? r[0] : 0) + (i & 2 ? r[1] : 0) + (i & 4 ? r[2] : 0)) as P3);

/** its six sides in small pieces, so that they sort by depth. Each: the pieces, and its normal */
export function blockFaces(rows: number[][], m = 6): { p: P3[]; n: number[] }[] {
  const cols = [0, 1, 2].map(j => rows.map(r => r[j])), out: { p: P3[]; n: number[] }[] = [];
  for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) {
    const [u, v, w] = [cols[i], cols[j], cols[k]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.hypot(...n) < 1e-9) continue;
    const at = (s: number, t: number, far: number) => u.map((x, a) => x * s / m + v[a] * t / m + w[a] * far) as P3;
    for (const far of [0, 1]) for (let s = 0; s < m; s++) for (let t = 0; t < m; t++) out.push({ p: [at(s, t, far), at(s + 1, t, far), at(s + 1, t + 1, far), at(s, t + 1, far)], n });
  }
  return out;
}
