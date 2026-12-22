// f(x, y) in C: the ground as ridge lines, one for every y held still, each hiding what stands behind
// it. ∂ is a walk along one of them, the gradient points up the slope, a plane comes down flat against
// it at a point, and a box is filled with columns up to it.
import { Node } from '../engine/ast';
import { compile } from '../engine/compile';
import type { Pt } from '../graph/frame';
import { css, hue } from '../graph/paint';
import { levelPlaces } from '../graph/sample';
import { mix as mixAll, rgb } from '../graph/space';
import { Scene, dot, mix, name, part, shape, stroke } from './scene';

/** what a move does to the hill. point: where a plane touches; box: from, to along each letter */
export type OnHill = { k: 'still' } | { k: 'up' } | { k: 'flat' } | { k: 'walk'; along: 0 | 1 } | { k: 'touch'; at?: Pt } | { k: 'fill'; box?: number[] };

const ROWS = 17, STEPS = 72;

export function hillScene(body: Node, [x, y]: string[], on: OnHill, say: string): Scene | null {
  const f = compile(body, [x, y]), at = on.k === 'touch' ? on.at : null, box = on.k === 'fill' ? on.box : null;
  // the ground: around the middle, unless a point typed lies outside it; around a box typed
  let A = 2.6, B = 2.2, cx = 0, cy = 0;
  if (at && (Math.abs(at[0]) > 2 || Math.abs(at[1]) > 1.7)) [cx, cy] = at;
  if (box) { const [a, b, c, d] = box; cx = (a + b) / 2; cy = (c + d) / 2; A = Math.abs(b - a) * 0.95 || 1; B = Math.abs(d - c) * 0.95 || 1; }
  const zs = Array.from({ length: ROWS }, (_, j) => Array.from({ length: STEPS + 1 }, (_, i) => f(cx + A * (2 * i / STEPS - 1), cy + B * (2 * j / (ROWS - 1) - 1))));
  const all = zs.flat().filter(Number.isFinite).sort((p, q) => p - q);
  if (all.length < 200) return null;
  const lo = all[Math.floor(all.length * 0.05)], hi = all[Math.floor(all.length * 0.95)], half = (hi - lo) / 2 || 1, mid = (hi + lo) / 2;
  /** a height as −1 to 1; the few far out are pressed together rather than cut off */
  const soft = (z: number) => { const s = (z - mid) / half, a = Math.abs(s); return a <= 1 ? s : Math.sign(s) * (1 + 0.3 * (1 - Math.exp((1 - a) / 0.3))); };
  const h = 1e-4, gx = (a: number, b: number) => (f(a + h, b) - f(a - h, b)) / (2 * h), gy = (a: number, b: number) => (f(a, b + h) - f(a, b - h)) / (2 * h);
  /** of these places, the one where the walk (or the plane) has the most to show */
  const best = <T>(from: T[], of: (p: T) => number) => from.map(p => ({ p, m: of(p) })).reduce((a, b) => (Number.isFinite(b.m) && !(a.m >= b.m * 0.98) ? b : a)).p;
  const spread = (g: (u: number) => number) => { const v = [-0.8, -0.5, -0.2, 0.1, 0.4, 0.7].map(u => soft(g(u))); return Math.max(...v) - Math.min(...v); };
  const bw = best([-0.12, -0.5, 0.4], q => spread(u => f(cx + A * u, cy + B * q))) * B + cy, aw = best([0.16, 0.5, -0.4], p => spread(u => f(cx + A * p, cy + B * u))) * A + cx;
  const here: Pt = at ?? best<Pt>([[0.25, -0.2], [0.45, -0.45], [-0.45, -0.4]], ([p, q]) => Math.hypot(gx(cx + A * p, cy + B * q) * A, gy(cx + A * p, cy + B * q) * B) / half).map((q, k) => (k ? cy + B * q : cx + A * q)) as Pt;
  const flats = on.k === 'flat' ? levelPlaces(f, [cx, cy], [A, B]) : [];

  return {
    base: `hill ${cx} ${cy} ${A} ${B}`, say, ms: on.k === 'walk' ? 1700 : 1300,
    draw(c, W, H, t, i) {
      const low = rgb(hue(1)), high = rgb(hue(0)), ink = css('--ink'), ground = css('--bg');
      const tint = (s: number) => `rgb(${mixAll(low, high, Math.min(1, Math.max(0, (s + 1) / 2))).map(Math.round).join(',')})`;
      /** the ground point (a, b), lifted by s (−1 to 1) */
      const spot = (a: number, b: number, s: number, up = 1): Pt => {
        const u = (a - cx) / A, v = ((b - cy) / B + 1) / 2, far = mix(1, 0.7, v);
        return [W / 2 + u * W * 0.45 * far, H * (0.9 - 0.38 * v) - (s + 1) / 2 * H * 0.47 * far * up];
      };
      const on3 = (a: number, b: number): Pt => spot(a, b, soft(f(a, b)));
      const quiet = on.k === 'walk' ? 1 - 0.62 * part(t, 0, 0.3) : on.k === 'touch' || on.k === 'fill' ? 1 - 0.4 * part(t, 0, 0.4) : 1;
      const walk = on.k === 'walk' ? on.along : -1;
      const columns = on.k === 'fill' ? boxes(box ?? [cx - A * 0.3, cx + A * 0.5, cy - B * 0.6, cy + B * 0.4]) : [];
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      for (let j = ROWS - 1; j >= 0; j--) {
        const b = cy + B * (2 * j / (ROWS - 1) - 1), rise = part(i, 0.45 * j / ROWS, 0.45 * j / ROWS + 0.55), foot = spot(cx, b, -1)[1];
        const g = c.createLinearGradient(0, spot(cx, b, -1)[1], 0, spot(cx, b, 1)[1]);
        g.addColorStop(0, tint(-1)); g.addColorStop(1, tint(1));
        // in front of the columns the ground is only its lines, so they are seen standing
        const open = columns.length > 0 && t > 0 && b < columns[0].b1;
        // the runs of it that have a height
        let run: Pt[] = [];
        const flush = () => {
          if (run.length > 1) {
            if (!open) shape(c, [...run, [run[run.length - 1][0], foot + 3], [run[0][0], foot + 3]], ground, 1);
            c.save(); c.globalAlpha = (open ? 0.42 : 1) * quiet * mix(0.95, 0.5, j / ROWS) * Math.min(1, rise * 3); c.strokeStyle = g; c.lineWidth = 1.5; c.lineJoin = 'round';
            c.beginPath(); run.forEach((p, k) => (k ? c.lineTo(...p) : c.moveTo(...p))); c.stroke(); c.restore();
          }
          run = [];
        };
        zs[j].forEach((z, k) => { if (Number.isFinite(z)) run.push(spot(cx + A * (2 * k / STEPS - 1), b, soft(z), rise)); else flush(); });
        flush();
        // a walk across the ridges, or a column, stands on the ground here: what comes nearer hides its foot
        const b1 = cy + B * (2 * (j - 1) / (ROWS - 1) - 1);
        if (walk === 1 && j) stroke(c, Array.from({ length: 6 }, (_, k): Pt => on3(aw, mix(b, b1, k / 5))).filter(p => p.every(Number.isFinite)), hue(2), 2.6, part(t, 0.02 * (ROWS - j), 0.02 * (ROWS - j) + 0.2));
        for (const C of columns) if (C.b0 >= b1 && C.b0 < b) column(C);
      }
      if (walk === 0) stroke(c, Array.from({ length: STEPS + 1 }, (_, k): Pt => on3(cx + A * (2 * k / STEPS - 1), bw)).filter(p => p.every(Number.isFinite)).slice(0, Math.ceil((STEPS + 1) * part(t, 0, 0.45))), hue(2), 2.6);
      if (walk >= 0) step(part(t, 0.35, 1), part(t, 0.3, 0.42));
      if (on.k === 'up') arrows(part(t, 0, 0.9));
      flats.forEach((p, k) => { const e = part(t, 0.05 + k * 0.08, 0.5 + k * 0.08), q = on3(...p); if (e > 0) { ring(q, mix(34, 13, e), 0.9 * e); dot(c, q[0], q[1], ink, 4.2 * e); } });
      if (on.k === 'touch') touch(here);
      // each letter by the edge it runs along
      const [X, Y] = spot(cx + A, cy - B, -1), [U] = spot(cx + A, cy + B * 0.3, -1), z = f(cx + A, cy + B * 0.3), V = spot(cx + A, cy + B * 0.3, Number.isFinite(z) ? soft(z) : -1)[1];
      name(c, x, Math.min(W - 8, X + 11), Y, css('--muted'), 13, part(i, 0.5, 1)); name(c, y, U + 14, V - 7, css('--muted'), 13, part(i, 0.5, 1));
      c.restore();

      /** the slope underfoot, a short straight edge carried along the walk */
      function step(go: number, e: number) {
        const s = mix(-0.75, 0.42, go), a = walk === 0 ? cx + A * s : aw, b = walk === 0 ? bw : cy - B * s, z = f(a, b), m = walk === 0 ? gx(a, b) : gy(a, b);
        if (!Number.isFinite(z) || !Number.isFinite(m) || e <= 0) return;
        const end = (d: number): Pt => { const q = walk === 0 ? spot(a + d, b, (z + m * d - mid) / half) : spot(a, b + d, (z + m * d - mid) / half); return q; }, p = spot(a, b, soft(z)), d = 1e-2, q = end(d), o = end(-d), l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1, ux = (q[0] - o[0]) / l * 30 * e, uy = (q[1] - o[1]) / l * 30 * e;
        stroke(c, [[p[0] - ux, p[1] - uy], [p[0] + ux, p[1] + uy]], ink, 2.2); dot(c, p[0], p[1], ink, 4.2);
      }
      function arrows(e: number) {
        if (e <= 0) return;
        for (let p = -2; p <= 2; p++) for (let q = -1; q <= 1; q++) {
          const a = cx + A * (p * 0.38 + 0.04), b = cy + B * (q * 0.55 + 0.06), u = gx(a, b), v = gy(a, b), l = Math.hypot(u / half * A, v / half * B);
          if (!(l > 0.02)) continue;
          // along the ground's own steepest way, so it lies on the slope
          const n = Math.hypot(u, v), long = Math.min(0.62, 0.22 + 0.2 * Math.log1p(l)) * e, path = Array.from({ length: 9 }, (_, k): Pt => on3(a + u / n * long * k / 8 * A / 2.6, b + v / n * long * k / 8 * A / 2.6)).filter(P => P.every(Number.isFinite));
          if (path.length < 9) continue;
          const [Q, P] = [path[8], path[6]], s = Math.atan2(Q[1] - P[1], Q[0] - P[0]);
          stroke(c, path, ink, 1.8); dot(c, path[0][0], path[0][1], ink, 2.2);
          shape(c, [[Q[0] + 4 * Math.cos(s), Q[1] + 4 * Math.sin(s)], [Q[0] - 6 * Math.cos(s - 0.5), Q[1] - 6 * Math.sin(s - 0.5)], [Q[0] - 6 * Math.cos(s + 0.5), Q[1] - 6 * Math.sin(s + 0.5)]], ink, 1);
        }
      }
      function touch([a, b]: Pt) {
        const z = f(a, b), p = gx(a, b), q = gy(a, b), e = part(t, 0.05, 0.4), lean = part(t, 0.3, 1);
        if (![z, p, q].every(Number.isFinite) || e <= 0) return;
        // it comes in level and leans until it lies along both slopes
        const w = A * 0.36 * e, d = B * 0.42 * e, on = (u: number, v: number): Pt => spot(a + u, b + v, (z + (p * u + q * v) * lean - mid) / half - (soft(z) === (z - mid) / half ? 0 : (z - mid) / half - soft(z)));
        const sheet = [on(-w, -d), on(w, -d), on(w, d), on(-w, d)];
        shape(c, sheet, hue(2), 0.34); stroke(c, [...sheet, sheet[0]], hue(2), 1.8);
        stroke(c, [on(-w, 0), on(w, 0)], hue(2), 1, 0.6); stroke(c, [on(0, -d), on(0, d)], hue(2), 1, 0.6);
        const P = on(0, 0); dot(c, P[0], P[1], ink, 4.2);
      }
      function ring([X, Y]: Pt, r: number, alpha: number) { stroke(c, Array.from({ length: 33 }, (_, q): Pt => [X + Math.cos(q / 32 * 2 * Math.PI) * r, Y + Math.sin(q / 32 * 2 * Math.PI) * r * 0.34]), ink, 1.5, alpha); }
      function boxes([a0, a1, b0, b1]: number[]) {
        const n = 7, m = 5, out: { a0: number; a1: number; b0: number; b1: number; e: number }[] = [];
        for (let q = m - 1; q >= 0; q--) for (let p = 0; p < n; p++) out.push({ a0: mix(a0, a1, p / n), a1: mix(a0, a1, (p + 1) / n), b0: mix(b0, b1, q / m), b1: mix(b0, b1, (q + 1) / m), e: part(t, 0.05 + 0.5 * (p + q * 1.3) / (n + m * 1.3), 0.5 + 0.5 * (p + q * 1.3) / (n + m * 1.3)) });
        return out;
      }
      /** one column, from the floor (height 0 when it is in sight) up to the ground above it */
      function column({ a0, a1, b0, b1, e }: { a0: number; a1: number; b0: number; b1: number; e: number }) {
        const z = f((a0 + a1) / 2, (b0 + b1) / 2);
        if (!Number.isFinite(z) || e <= 0) return;
        const floor = Math.max(-1, Math.min(1, soft(0))), top = mix(floor, soft(z), e), front = [spot(a0, b0, floor), spot(a1, b0, floor), spot(a1, b0, top), spot(a0, b0, top)], lid = [spot(a0, b0, top), spot(a1, b0, top), spot(a1, b1, top), spot(a0, b1, top)], col = z < 0 ? hue(1) : hue(2);
        shape(c, front, ground, 1); shape(c, front, col, 0.42); shape(c, lid, ground, 1); shape(c, lid, col, 0.72);
        stroke(c, [...front, front[0]], ground, 0.8, 0.7); stroke(c, [...lid, lid[0]], ground, 0.8, 0.7);
      }
    },
  };
}
