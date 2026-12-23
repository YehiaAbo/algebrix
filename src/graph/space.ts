// Three letters: surfaces in a box you can turn. A letter given as a function of the others is a sheet
// of quads over them; any other equation is found where it balances, by marching tetrahedra. Planes of
// a system come as faces ready made.
import { Eq, symbols } from '../engine/ast';
import { Pt, clamp } from './frame';
import { fmt, niceStep } from './numbers';
import { css, themeKey } from './paint';
import { soon, timed } from './patient';
import { levelPlaces } from './sample';

export type P3 = [number, number, number];
/** c: its own colour (one of several surfaces, a plane); else shaded by height */
export interface Face { p: P3[]; n: number[]; c?: number[] }
export interface Eye { yaw: number; pitch: number; /** half the box's side */ r: number }
export const EYE: Eye = { yaw: -0.7, pitch: 0.45, r: 5 };

/** where to stand so that no plane is seen edge on, and no side of the box either */
export function facing(normals: number[][]): number {
  const ns = normals.filter(n => Math.hypot(n[0], n[1], n[2]) > 1e-9).map(norm), sp = Math.sin(EYE.pitch), cp = Math.cos(EYE.pitch);
  const worst = (yaw: number) => Math.min(...ns.map(n => Math.abs((n[0] * Math.sin(yaw) + n[1] * Math.cos(yaw)) * cp - n[2] * sp)));
  const turns = Array.from({ length: 48 }, (_, i) => EYE.yaw + ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 24).filter(y => Math.abs(Math.sin(2 * y)) > 0.7);
  // the usual side unless another shows them clearly better
  return ns.length ? turns.reduce((best, y) => (worst(y) > worst(best) + 0.05 ? y : best), EYE.yaw) : EYE.yaw;
}

const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
export function rgb(h: string): number[] {
  const m = h.replace('#', ''), v = m.length === 3 ? [...m].map(x => x + x) : [m.slice(0, 2), m.slice(2, 4), m.slice(4, 6)];
  return v.map(x => parseInt(x, 16));
}

/** the part of a polygon with coordinate w between −R and R */
export function clip(poly: P3[], w: number, R: number): P3[] {
  for (const s of [1, -1]) {
    const cut: P3[] = [];
    poly.forEach((A, i) => {
      const B = poly[(i + 1) % poly.length], a = R - s * A[w], b = R - s * B[w];
      if (a >= 0) cut.push(A);
      if (a * b < 0) { const f = a / (a - b); cut.push([A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f]); }
    });
    if (cut.length < 3) return [];
    poly = cut;
  }
  return poly;
}

/** the equation as a surface inside the box; nothing when it would hold up the key that asked for it */
export const surface = (e: Eq, axes: string[], values: Record<string, number>, R: number): Face[] => soon(() => faces(e, axes, values, R), () => []);
function faces(e: Eq, axes: string[], values: Record<string, number>, R: number): Face[] {
  for (const [a, b] of [[e.lhs, e.rhs], [e.rhs, e.lhs]]) if (a.k === 'sym' && axes.includes(a.name) && !symbols(b).includes(a.name)) {
    const w = axes.indexOf(a.name), [u, v] = [0, 1, 2].filter(i => i !== w);
    return sheet(timed(b, [axes[u], axes[v]], values), u, v, w, R);
  }
  return balance(e, axes, values, R);
}

/** the way a sheet faces, when it is a plane: its faces all face alike */
export function flatWay(faces: Face[]): number[] | null {
  if (!faces.length) return null;
  const n = norm(faces[0].n);
  return faces.every(f => Math.abs(dot(norm(f.n), n)) > 1 - 1e-6) ? n : null;
}

/** where one height over the plane touches another: level with it, at the same height (a tangent plane) */
export function touching(a: Eq, b: Eq, axes: string[], values: Record<string, number>, R: number): P3[] {
  const height = (e: Eq) => { const f = e.lhs.k === 'sym' && e.lhs.name === axes[2] ? e.rhs : e.rhs.k === 'sym' && e.rhs.name === axes[2] ? e.lhs : null; return f && !symbols(f).includes(axes[2]) ? timed(f, [axes[0], axes[1]], values) : null; };
  const f = height(a), g = height(b);
  if (!f || !g) return [];
  return soon(() => levelPlaces((x, y) => f(x, y) - g(x, y), [0, 0], [R, R]).filter(([x, y]) => Math.abs(f(x, y) - g(x, y)) < 1e-6 * (1 + Math.abs(f(x, y))) && Math.abs(f(x, y)) <= R).map(([x, y]): P3 => [x, y, f(x, y)]), () => []);
}

/** the height f over a grid of the two other letters */
function sheet(f: (a: number, b: number) => number, u: number, v: number, w: number, R: number, n = 44): Face[] {
  const g = (i: number) => -R + (2 * R * i) / n, d = R / n / 2, out: Face[] = [];
  const pt = (x: number, y: number): P3 => { const p: P3 = [0, 0, 0]; p[u] = x; p[v] = y; p[w] = f(x, y); return p; };
  const G = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => pt(g(i), g(j))));
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const q = [G[i][j], G[i + 1][j], G[i + 1][j + 1], G[i][j + 1]], hs = q.map(p => p[w]), x = g(i + 0.5), y = g(j + 0.5), lo = Math.min(...hs), hi = Math.max(...hs), m = f(x, y);
    // through a pole the middle isn't between the corners
    if (!hs.every(Number.isFinite) || !Number.isFinite(m) || (hi - lo > R && (m > hi + (hi - lo) || m < lo - (hi - lo)))) continue;
    const p = clip(q, w, R), N = [0, 0, 0];
    if (p.length < 3) continue;
    N[u] = f(x - d, y) - f(x + d, y); N[v] = f(x, y - d) - f(x, y + d); N[w] = 2 * d;
    out.push({ p, n: N });
  }
  return out;
}

/** Where the two sides balance: sample them on a grid, split each cube into six tetrahedra, and put a
 *  triangle (or two) wherever the sign changes. Seamless for any equation */
function balance(e: Eq, axes: string[], values: Record<string, number>, R: number, n = 32): Face[] {
  const L = timed(e.lhs, axes, values), Rh = timed(e.rhs, axes, values), at = (x: number, y: number, z: number) => L(x, y, z) - Rh(x, y, z);
  const g = (i: number) => -R + (2 * R * i) / n, N = n + 1, S = new Float64Array(N * N * N);
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) S[(i * N + j) * N + k] = at(g(i), g(j), g(k));
  const TETS = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]];
  const out: Face[] = [], P: P3[] = Array.from({ length: 8 }, () => [0, 0, 0]), V = new Array<number>(8), d = (2 * R) / n / 4;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    let ok = true, neg = 0, big = 0;
    for (let c = 0; c < 8; c++) {
      const a = i + (c & 1), b = j + ((c >> 1) & 1), q = k + ((c >> 2) & 1), v = S[(a * N + b) * N + q];
      if (!Number.isFinite(v)) { ok = false; break; }
      V[c] = v; if (v < 0) neg++; if (Math.abs(v) > big) big = Math.abs(v);
      P[c][0] = g(a); P[c][1] = g(b); P[c][2] = g(q);
    }
    if (!ok || neg === 0 || neg === 8) continue;
    const cut = (a: number, b: number): P3 => { const u = V[a] / (V[a] - V[b]); return [P[a][0] + (P[b][0] - P[a][0]) * u, P[a][1] + (P[b][1] - P[a][1]) * u, P[a][2] + (P[b][2] - P[a][2]) * u]; };
    for (const t of TETS) {
      const ins = t.filter(c => V[c] < 0), outs = t.filter(c => V[c] >= 0);
      if (!ins.length || !outs.length) continue;
      const tris: P3[][] = [];
      if (ins.length === 1 || outs.length === 1) { const [one, rest] = ins.length === 1 ? [ins[0], outs] : [outs[0], ins]; tris.push(rest.map(r => cut(one, r))); }
      else { const [a, b] = ins, [p, q] = outs, s = [cut(a, p), cut(a, q), cut(b, q), cut(b, p)]; tris.push([s[0], s[1], s[2]], [s[0], s[2], s[3]]); }
      for (const tri of tris) {
        // a sign change through a pole (like 1/x) isn't a surface
        const [x, y, z] = [0, 1, 2].map(ax => (tri[0][ax] + tri[1][ax] + tri[2][ax]) / 3);
        if (Math.abs(at(x, y, z)) > 0.5 * big) continue;
        // smooth shading: the normal is the equation's gradient, not the facet's
        const grad = [at(x + d, y, z) - at(x - d, y, z), at(x, y + d, z) - at(x, y - d, z), at(x, y, z + d) - at(x, y, z - d)];
        out.push({ p: tri, n: grad.every(Number.isFinite) && grad.some(v => v) ? grad : cross(sub(tri[1], tri[0]), sub(tri[2], tri[0])) });
      }
    }
  }
  return out;
}

export type Project = (p: P3) => { x: number; y: number; d: number };
const corners = (R: number) => Array.from({ length: 8 }, (_, i): P3 => [i & 4 ? R : -R, i & 2 ? R : -R, i & 1 ? R : -R]);

/** From the box to the canvas: x to the right, y away, z up; yaw turns about z, pitch about the
 *  screen's own x. The box fills the canvas and stays whole however it is turned */
function project(W: number, H: number, { yaw, pitch, r: R }: Eye): Project {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), turned = (cy: number, sy: number) => (p: P3) => {
    const x = p[0] * cy - p[1] * sy, y = p[0] * sy + p[1] * cy, d = y * cp - p[2] * sp, k = 1 / (1 + d / (R * 8));
    return { x: x * k, y: -(p[2] * cp + y * sp) * k, d };
  };
  // its extent over a whole turn, so it doesn't breathe while you turn it
  const all = Array.from({ length: 12 }, (_, i) => turned(Math.cos(i * Math.PI / 24), Math.sin(i * Math.PI / 24))).flatMap(at => corners(R).map(at));
  const top = Math.min(...all.map(p => p.y)), low = Math.max(...all.map(p => p.y)), wide = Math.max(...all.map(p => Math.abs(p.x)));
  const S = Math.min((W - 48) / (2 * wide), (H - 40) / (low - top)), at = turned(Math.cos(yaw), Math.sin(yaw)), mid = (top + low) / 2;
  return p => { const q = at(p); return { x: W / 2 + q.x * S, y: H / 2 + (q.y - mid) * S - 2, d: q.d }; };
}

/** the box, its axes and the faces in it, far to near; over draws on top (where planes meet) */
export function drawSpace(c: CanvasRenderingContext2D, W: number, H: number, eye: Eye, names: string[], faces: Face[], fade: number, over?: (at: Project) => void) {
  const { r: R } = eye, at = project(W, H, eye), corner = corners(R);
  c.save();
  c.globalAlpha = fade; c.lineJoin = 'round'; c.lineCap = 'round';
  const line = (a: P3, b: P3) => { const p = at(a), q = at(b); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); };
  const edges = (front: boolean) => {
    c.strokeStyle = css('--axis'); c.lineWidth = 1; c.globalAlpha = fade * (front ? 0.3 : 0.8);
    c.beginPath();
    for (let i = 0; i < 8; i++) for (const b of [1, 2, 4]) if (!(i & b) && (at(corner[i]).d + at(corner[i | b]).d < 0) === front) line(corner[i], corner[i | b]);
    c.stroke(); c.globalAlpha = fade;
  };
  edges(false);
  const step = niceStep(R / 2.5);
  c.strokeStyle = css('--grid-major'); c.beginPath();
  for (let g = Math.ceil(-R / step) * step; g <= R + 1e-9; g += step) { line([g, -R, -R], [g, R, -R]); line([-R, g, -R], [R, g, -R]); }
  c.stroke();
  c.strokeStyle = css('--axis'); c.lineWidth = 1.25; c.beginPath();
  line([-R, 0, 0], [R, 0, 0]); line([0, -R, 0], [0, R, 0]); line([0, 0, -R], [0, 0, R]);
  c.stroke();
  paintFaces(c, faces, at, R, fade);
  over?.(at);
  c.globalAlpha = fade;
  edges(true);
  nameEdges(c, at, R, names);
  c.restore();
}

/** each letter beside an edge of the box that faces you, with its two ends in numbers */
function nameEdges(c: CanvasRenderingContext2D, at: Project, R: number, names: string[]) {
  const mid = at([0, 0, 0]), taken: Pt[] = [];
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = css('--desk');
  names.slice(0, 3).forEach((name, ax) => {
    const [u, v] = [0, 1, 2].filter(i => i !== ax), pt = (t: number, a: number, b: number): P3 => { const p: P3 = [0, 0, 0]; p[ax] = t; p[u] = a; p[v] = b; return p; };
    // x and y along the floor, on the side nearer the bottom; z up the edge furthest to the left
    const sides = (ax === 2 ? [[-R, -R], [-R, R], [R, -R], [R, R]] : [[-R, -R], [R, -R]]).map(([a, b]) => { const m = at(pt(0, a, b)); return { a, b, m, k: ax === 2 ? m.x : -m.y }; });
    const { a, b, m } = sides.reduce((p, q) => (q.k < p.k ? q : p)), l = Math.hypot(m.x - mid.x, m.y - mid.y) || 1, out = ax === 2 ? [-1, 0] : [(m.x - mid.x) / l, Math.max(0.5, (m.y - mid.y) / l)];
    const put = (t: number, text: string, gap: number) => {
      const q = at(pt(t, a, b)), x = q.x + out[0] * gap, y = q.y + out[1] * gap;
      if (taken.some(([p, r]) => Math.abs(p - x) < 16 && Math.abs(r - y) < 12)) return;
      taken.push([x, y]); c.strokeText(text, x, y); c.fillText(text, x, y);
    };
    c.font = `11px ${css('--ui-font')}`; c.fillStyle = css('--graph-label') || css('--muted');
    put(-R * 0.94, fmt(-R), 11); put(R * 0.94, fmt(R), 11);
    c.font = `italic 14px ${css('--math-font')}`; c.fillStyle = css('--ink');
    put(0, name, 13);
  });
}

const LIGHT = norm([0.4, -0.5, 0.9]);
function paintFaces(c: CanvasRenderingContext2D, faces: Face[], at: Project, R: number, fade: number) {
  const [A, B] = tint(), gs = niceStep(R / 4);
  const seen = faces.map(q => {
    const ps = q.p.map(at), low = q.p.reduce((s, p) => s + p[2], 0) / q.p.length, l = Math.abs(dot(norm(q.n), LIGHT));
    return { q, ps, d: ps.reduce((s, p) => s + p.d, 0) / ps.length, col: q.c ? mix([0, 0, 0], q.c, 0.82 + 0.18 * l) : mix([0, 0, 0], mix(A, B, clamp((low + R) / (2 * R), 0, 1)), 0.7 + 0.3 * l) };
  }).sort((a, b) => b.d - a.d);
  c.globalAlpha = fade;
  for (const { q, ps, col } of seen) {
    const k = col.map(Math.round);
    c.fillStyle = q.c ? `rgba(${k},0.5)` : `rgb(${k})`;
    c.beginPath(); ps.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.closePath(); c.fill();
    // the seam between two faces would let the background through
    if (!q.c) { c.strokeStyle = c.fillStyle; c.lineWidth = 0.8; c.stroke(); }
    // lines of equal x and of equal y on the surface, cut per face so they hide as it does
    c.strokeStyle = `rgba(${k.map(v => Math.round(v * 0.6))},${q.c ? 0.35 : 0.6})`; c.lineWidth = 0.75;
    c.beginPath();
    for (const ax of [0, 1]) {
      const vs = q.p.map(p => p[ax]);
      for (let lv = Math.ceil(Math.min(...vs) / gs) * gs; lv <= Math.max(...vs); lv += gs) {
        const hits: P3[] = [];
        q.p.forEach((P, a) => { const Q = q.p[(a + 1) % q.p.length]; if ((P[ax] < lv) !== (Q[ax] < lv)) hits.push(mix(P, Q, (lv - P[ax]) / (Q[ax] - P[ax])) as P3); });
        if (hits.length === 2) { const [a, b] = hits.map(at); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
      }
    }
    c.stroke();
  }
}
let tinted = { theme: '', two: [[0, 0, 0], [0, 0, 0]] };
/** a lone surface has its row's colour, darker at the bottom and lighter at the top */
function tint() { const t = themeKey(); if (tinted.theme !== t) { const a = rgb(css('--graph-a')); tinted = { theme: t, two: [mix(a, [0, 0, 0], 0.22), mix(a, [255, 255, 255], 0.62)] }; } return tinted.two; }
