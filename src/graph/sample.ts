// Curves from functions: the pieces of y = f(x) with its jumps, poles and ends where they are, the
// points worth a look, and the line (and the region beside it) where f(x, y) changes sign. Pure.
import type { Frame, Pt } from './frame';

export type Fn1 = (x: number) => number;
export type Fn2 = (x: number, y: number) => number;

/** y = f(x) across the view, in pixels, as the pieces a pen would draw. Samples get closer where the
 *  curve bends or climbs; a pole or a jump ends a piece, and an end of the domain is found, not missed.
 *  Swapped: x = f(y). `every`: px between the first samples (more for a slow f, which isn't refined) */
export function curve(f: Fn1, F: Frame, opts: { swapped?: boolean; every?: number } = {}): Pt[][] {
  const { swapped = false, every = 2 } = opts;
  const len = swapped ? F.H : F.W, across = swapped ? F.uy : F.ux, up = swapped ? F.X : F.Y, far = (swapped ? F.W : F.H) * 4;
  const at = (p: number) => { const v = up(f(across(p))); return Number.isFinite(v) ? Math.max(-far, Math.min(far, v)) : NaN; };
  const out: Pt[][] = [];
  let now: Pt[] = [];
  const add = (p: number, v: number) => { now.push(swapped ? [v, p] : [p, v]); };
  const lift = () => { if (now.length > 1) out.push(now); now = []; };
  const off = (v: number) => (v <= -far * 0.25 ? -1 : v >= far * 0.5 ? 1 : 0);
  /** from (a, va), already drawn, to (b, vb); gap: how far apart the ends were one halving ago */
  const join = (a: number, va: number, b: number, vb: number, depth: number, gap: number): void => {
    const fa = Number.isFinite(va), fb = Number.isFinite(vb);
    if (!fa && !fb) return;
    if (fa !== fb) {
      // where the domain ends, to a hair
      let p = fa ? a : b, q = fa ? b : a, v = fa ? va : vb;
      for (let i = 0; i < 22 && every <= 2; i++) { const m = (p + q) / 2, vm = at(m); if (Number.isFinite(vm)) { p = m; v = vm; } else q = m; }
      // on the way there halfway points, each nearer the end: a log runs off downward in its last pixel
      const near: Pt[] = [];
      for (let u = fa ? a : b, i = 0; i < 24; i++) { u = (u + p) / 2; const vu = at(u); near.push([u, vu]); if (off(vu) || Math.abs(vu - v) < 0.25) break; }
      if (fa) { near.forEach(q => add(...q)); add(p, v); lift(); } else { add(p, v); near.reverse().forEach(q => add(...q)); add(b, vb); }
      return;
    }
    const d = Math.abs(vb - va), m = (a + b) / 2;
    if (depth <= 0) {
      // still as far apart as before the last halving (or off opposite edges): it jumps there
      if (d > 3 && d > 0.93 * gap || off(va) * off(vb) < 0) lift();
      add(b, vb);
      return;
    }
    if (off(va) && off(va) === off(vb)) return add(b, vb);
    const vm = at(m);
    if (Number.isFinite(vm) && d < 24 && Math.abs(vm - (va + vb) / 2) < 0.25) return add(b, vb);
    join(a, va, m, vm, depth - 1, d);
    join(m, vm, b, vb, depth - 1, d);
  };
  let p = -every, v = at(p);
  if (Number.isFinite(v)) add(p, v);
  for (; p < len + every; p += every) {
    const v1 = at(p + every);
    if (every > 2) { if (Number.isFinite(v1)) { if (off(v) * off(v1) < 0) lift(); add(p + every, v1); } else lift(); }
    else join(p, v, p + every, v1, 6, Infinity);
    v = v1;
  }
  lift();
  return out;
}

/** f near where it is 0: its slope at a point, and the point of f = 0 beside one. h: how far apart to look */
export function level(f: Fn2, h: number): { grad: (p: Pt) => Pt; back: (p: Pt) => Pt } {
  const grad = ([x, y]: Pt): Pt => [(f(x + h, y) - f(x - h, y)) / (2 * h), (f(x, y + h) - f(x, y - h)) / (2 * h)];
  return { grad, back: p => { for (let k = 0; k < 3; k++) { const g = grad(p), q = f(...p) / (g[0] ** 2 + g[1] ** 2); p = [p[0] - g[0] * q, p[1] - g[1] * q]; } return p; } };
}

/** a zero of f between a and b, where it changes sign; null at a pole, where f blows up instead */
export function bisect(f: Fn1, a: number, b: number): number | null {
  const fa = f(a), fb = f(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  for (let k = 0; k < 70 && b - a > 1e-15 * (1 + Math.abs(a)); k++) { const m = (a + b) / 2; if ((fa < 0) === (f(m) < 0)) a = m; else b = m; }
  const m = (a + b) / 2, fm = Math.min(Math.abs(f(a)), Math.abs(f(b)), Math.abs(f(m)));
  return fm <= 1e-3 * Math.min(Math.abs(fa), Math.abs(fb)) + 1e-9 ? settle(m, f) : null;
}
/** a whole number or a short decimal the search nearly hit is that number */
function settle(x: number, f: Fn1): number {
  const r = Math.round(x * 1e6) / 1e6;
  return Math.abs(x - r) < 1e-9 * (1 + Math.abs(x)) && Math.abs(f(r)) <= Math.abs(f(x)) + 1e-12 ? r : x;
}

/** where a dip or a peak of f is, between a and b */
function turn(f: Fn1, a: number, b: number, peak: boolean): number {
  const g = (Math.sqrt(5) - 1) / 2;
  for (let k = 0; k < 60; k++) { const p = b - g * (b - a), q = a + g * (b - a); if (peak ? f(p) > f(q) : f(p) < f(q)) b = q; else a = p; }
  // golden section stops at half the digits (the curve is flat there): the slope's own zero has them all
  const m = (a + b) / 2, h = 1e-4 * (1 + Math.abs(m)), slope = (x: number) => (f(x - 2 * h) - 8 * f(x - h) + 8 * f(x + h) - f(x + 2 * h)) / (12 * h);
  const s = bisect(slope, m - h, m + h), x = s !== null && Math.abs(s - m) < h ? s : m;
  const r = Math.round(x * 1e5) / 1e5;
  return Math.abs(x - r) < 1e-7 * (1 + Math.abs(x)) ? r : x;
}

export interface Special { x: number; y: number; what: 'zero' | 'start' | 'peak' | 'dip' }
/** the zeros of f, where it meets the axis, and its peaks and dips, between lo and hi */
export function specials(f: Fn1, lo: number, hi: number, n = 400): Special[] {
  const out: Special[] = [], dx = (hi - lo) / n, xs = Array.from({ length: n + 1 }, (_, i) => lo + i * dx), ys = xs.map(f);
  const add = (x: number, what: Special['what']) => { const y = f(x); if (Number.isFinite(y) && !out.some(p => Math.abs(p.x - x) < dx * 0.5)) out.push({ x, y: what === 'zero' ? 0 : y, what }); };
  const wide = Math.max(...ys.filter(Number.isFinite).map(Math.abs), 1e-9);
  for (const x of zeros(f, xs, ys)) add(x, 'zero');
  for (let i = 1; i < n; i++) {
    const d = ys[i] - ys[i - 1], e = ys[i + 1] - ys[i];
    if (!Number.isFinite(d) || !Number.isFinite(e) || d === 0 || (d > 0) === (e > 0) || Math.abs(d) + Math.abs(e) > 0.5 * wide + Math.abs(ys[i])) continue;
    add(turn(f, xs[i - 1], xs[i + 1], d > 0), d > 0 ? 'peak' : 'dip');
  }
  if (lo < 0 && hi > 0) add(0, 'start');
  return out.slice(0, 24);
}

/** the zeros of f on these samples: where it crosses, and where it only touches (x² = 2x − 1) */
export function zeros(f: Fn1, xs: number[], ys = xs.map(f)): number[] {
  const out: number[] = [], add = (x: number | null) => { if (x !== null && !out.some(o => Math.abs(o - x) < 1e-7 * (1 + Math.abs(x)))) out.push(x); };
  const wide = Math.max(...ys.filter(Number.isFinite).map(Math.abs).filter(v => v < 1e6), 1e-9);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = ys[i], b = ys[i + 1], c = ys[i + 2];
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (a === 0) add(xs[i]);
    else if (b !== 0 && (a < 0) !== (b < 0)) add(bisect(f, xs[i], xs[i + 1]));
    else if (Number.isFinite(c) && (a < 0) === (c < 0) && Math.abs(b) <= Math.abs(a) && Math.abs(b) <= Math.abs(c) && Math.abs(b) < 0.05 * wide) {
      const x = turn(f, xs[i], xs[i + 2], a < 0);
      if (Math.abs(f(x)) < 1e-9 * wide) add(x);
    }
  }
  if (ys[ys.length - 1] === 0) add(xs[xs.length - 1]);
  return out.sort((p, q) => p - q);
}

/** line: pairs of ends in pixels. inside: outlines of the parts where f has the sign asked for */
export interface Contour { line: number[]; inside: Pt[][] }

/** Where f(x, y) = 0 in view. Cells are split only where the line may pass, so it is as sharp as a
 *  4-pixel grid would make it for a tenth of the work. side: also fill where f is < 0 or > 0 */
export function contour(f: Fn2, F: Frame, side: -1 | 0 | 1 = 0): Contour {
  const line: number[] = [], inside: Pt[][] = [];
  const at = (px: number, py: number) => f(F.ux(px), F.uy(py));
  const ok = (v: number) => (side < 0 ? v < 0 : v > 0);
  /** where the edge from p to q crosses zero; null at a pole */
  const cut = (p: Pt, a: number, q: Pt, b: number): Pt | null => {
    let lo = 0, hi = 1, fl = a, fh = b;
    for (let k = 0; k < 4; k++) {
      const t = k < 3 ? lo + (hi - lo) * Math.min(0.95, Math.max(0.05, fl / (fl - fh))) : (lo + hi) / 2, v = at(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t);
      if (!Number.isFinite(v)) return null;
      if ((v < 0) === (fl < 0)) { lo = t; fl = v; } else { hi = t; fh = v; }
    }
    if (Math.min(Math.abs(fl), Math.abs(fh)) > 0.9 * Math.min(Math.abs(a), Math.abs(b)) + 1e-12) return null;
    const t = lo + (hi - lo) * (fl === fh ? 0.5 : fl / (fl - fh));
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  const cell = (x: number, y: number, w: number, h: number, v: number[], depth: number): void => {
    const good = v.filter(Number.isFinite).length, neg = v.filter(a => a < 0).length, m = at(x + w / 2, y + h / 2);
    const mixed = good === 4 ? neg > 0 && neg < 4 : good > 0;
    // the line may still pass inside when the middle is nearer to zero than the slope could carry it
    const slope = good === 4 ? Math.max(Math.abs(v[1] - v[0]), Math.abs(v[2] - v[3]), Math.abs(v[3] - v[0]), Math.abs(v[2] - v[1])) : 0;
    const maybe = mixed || (good === 4 && ((m < 0) !== (v[0] < 0) || Math.abs(m) < slope)) || (good === 0 && Number.isFinite(m));
    if (maybe && depth > 0) {
      const a = w / 2, b = h / 2, n = at(x + a, y), e = at(x + w, y + b), s = at(x + a, y + h), o = at(x, y + b);
      cell(x, y, a, b, [v[0], n, m, o], depth - 1); cell(x + a, y, a, b, [n, v[1], e, m], depth - 1);
      cell(x + a, y + b, a, b, [m, e, v[2], s], depth - 1); cell(x, y + b, a, b, [o, m, s, v[3]], depth - 1);
      return;
    }
    if (good < 4) return;
    const P: Pt[] = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
    if (!neg || neg === 4) { if (side && ok(v[0])) inside.push(P); return; }
    const hits: Pt[] = [], poly: Pt[] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (side && ok(v[i])) poly.push(P[i]);
      if ((v[i] < 0) === (v[j] < 0)) continue;
      const c = cut(P[i], v[i], P[j], v[j]);
      if (c) { hits.push(c); poly.push(c); }
    }
    if (side && poly.length > 2) inside.push(poly);
    if (hits.length === 2) line.push(...hits[0], ...hits[1]);
    // both diagonals cross: the middle says which corners belong together
    if (hits.length === 4) { const k = (m < 0) === (v[0] < 0) ? 0 : 1; for (const i of [k, k + 2]) line.push(...hits[i], ...hits[(i + 1) % 4]); }
  };
  const nx = Math.max(1, Math.round(F.W / 32)), ny = Math.max(1, Math.round(F.H / 32)), w = F.W / nx, h = F.H / ny;
  const G = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => at(i * w, j * h)));
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) cell(i * w, j * h, w, h, [G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]], 3);
  return { line, inside };
}

/** where f and g are both zero in view, by Newton's method from a grid of starts */
export function meets(f: Fn2, g: Fn2, F: Frame): Pt[] {
  const { x0, x1, y0, y1 } = F, out: Pt[] = [], tol = 1e-12 * (Math.abs(x1 - x0) + Math.abs(y1 - y0)), size = Math.abs(x1 - x0);
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
    let x = x0 + ((x1 - x0) * i) / 8, y = y0 + ((y1 - y0) * j) / 8;
    for (let n = 0; n < 40; n++) {
      const h = 1e-6 * (1 + Math.abs(x) + Math.abs(y)), a = f(x, y), b = g(x, y);
      const fx = (f(x + h, y) - a) / h, fy = (f(x, y + h) - a) / h, gx = (g(x + h, y) - b) / h, gy = (g(x, y + h) - b) / h, det = fx * gy - fy * gx;
      if (!Number.isFinite(det) || Math.abs(det) < 1e-14) break;
      const dx = (a * gy - b * fy) / det, dy = (b * fx - a * gx) / det;
      x -= dx; y -= dy;
      if (Math.abs(dx) + Math.abs(dy) < tol) break;
    }
    if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1) || !(Math.abs(f(x, y)) < 1e-7 && Math.abs(g(x, y)) < 1e-7)) continue;
    const touch = touching(f, g, [x, y], 1e-3 * size), tidy = (t: number) => { const r = Math.round(t * 1e4) / 1e4; return Math.abs(t - r) < (touch ? 1e-6 : 1e-8) * (1 + Math.abs(t)) ? r + 0 : t; };
    if (touch) [x, y] = touch;
    if (!out.some(p => Math.abs(p[0] - x) + Math.abs(p[1] - y) < 1e-5 * (1 + size))) out.push([tidy(x), tidy(y)]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** where f and g only touch, near p: both zero and running the same way there. Newton's method for their crossing
 *  is lost at such a point (it stops some way off, on either side), so it is found by those two instead. Null: they cross */
function touching(f: Fn2, g: Fn2, p: Pt, near: number): Pt | null {
  const h = 1e-4 * (1 + Math.hypot(...p)), F = level(f, h).grad, G = level(g, h).grad;
  const turn = (q: Pt) => { const a = F(q), b = G(q); return (a[0] * b[1] - a[1] * b[0]) / (Math.hypot(...a) * Math.hypot(...b)); };
  if (!(Math.abs(turn(p)) < 0.02)) return null;
  let q = p;
  for (let n = 0; n < 12; n++) {
    const a = f(...q), t = turn(q), A = F(q), T = level((x, y) => turn([x, y]), h).grad(q), det = A[0] * T[1] - A[1] * T[0];
    if (!(Math.abs(det) > 1e-9)) return null;
    q = [q[0] - (a * T[1] - t * A[1]) / det, q[1] - (t * A[0] - a * T[0]) / det];
  }
  return Math.hypot(q[0] - p[0], q[1] - p[1]) < near && Math.abs(f(...q)) < 1e-7 && Math.abs(g(...q)) < 1e-6 ? q : null;
}

/** where f(x, y) is level (both slopes 0) in the box around the middle, by Newton from a few starts */
export function levelPlaces(f: Fn2, [cx, cy]: Pt, [A, B]: Pt): Pt[] {
  const out: Pt[] = [], h = 1e-4, H = 1e-3;
  const gx: Fn2 = (a, b) => (f(a + h, b) - f(a - h, b)) / (2 * h), gy: Fn2 = (a, b) => (f(a, b + h) - f(a, b - h)) / (2 * h);
  for (const a0 of [-0.62, -0.27, 0.04, 0.35, 0.65]) for (const b0 of [-0.6, -0.18, 0.14, 0.55]) {
    let a = cx + A * a0, b = cy + B * b0;
    for (let k = 0; k < 30; k++) {
      const p = gx(a, b), q = gy(a, b), xx = (gx(a + H, b) - gx(a - H, b)) / (2 * H), xy = (gx(a, b + H) - gx(a, b - H)) / (2 * H), yy = (gy(a, b + H) - gy(a, b - H)) / (2 * H), D = xx * yy - xy * xy;
      if (Math.abs(D) < 1e-9) break;
      a -= (p * yy - q * xy) / D; b -= (q * xx - p * xy) / D;
    }
    if (Math.hypot(gx(a, b), gy(a, b)) < 1e-4 && Math.abs(a - cx) < A && Math.abs(b - cy) < B && !out.some(z => Math.hypot(z[0] - a, z[1] - b) < 0.05)) out.push([a, b]);
  }
  return out;
}
