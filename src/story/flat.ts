// The pictures with two or more letters: a system whose lines turn about their solution as rows are
// added, a matrix that carries the plane's grid with it, the level curves of f(x, y) with the way up,
// a differential equation's slopes with solutions running along them, and a field that carries dust.
import { Eq, Node } from '../engine/ast';
import { compile } from '../engine/compile';
import { drawMap, eigen } from '../graph/arrows';
import { drawSlopes } from '../graph/calculus';
import { Frame, Pt, View } from '../graph/frame';
import { MatPic, blend, crossLine, drawLines, planeFaces } from '../graph/matrix';
import { css, hue, Pen } from '../graph/paint';
import { contour } from '../graph/sample';
import { EYE, Face, P3, drawSpace, facing, mix as mixAll, rgb } from '../graph/space';
import { blockFaces } from '../graph/arrows';
import { Scene, dot, mix, name, part, shape, stroke } from './scene';

const axes = (c: CanvasRenderingContext2D, F: Frame) => { stroke(c, [[0, F.Y(0)], [F.W, F.Y(0)]], css('--axis'), 1.1); stroke(c, [[F.X(0), 0], [F.X(0), F.H]], css('--axis'), 1.1); };

/* ---------- matrices ---------- */

/** P turning into Q (a row operation, an inverse), or P by itself. how: eigen: only the lines it keeps */
export function matrixScene(P: MatPic, Q: MatPic | null, words: string, how: 'turn' | 'area' | 'keeps' | 'back' | 'mirror' = 'turn'): Scene | null {
  const flat = P.kind === 'lines' || P.kind === 'map', columns = P.kind === 'map' || P.kind === 'solid';
  if (P.kind === 'arrows') return null;
  const unit = P.rows.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  const target = how === 'back' ? unit : how === 'mirror' ? P.rows.map((r, i) => r.map((_, j) => P.rows[j]?.[i] ?? 0)) : Q && Q.rows.length === P.rows.length && Q.rows[0].length === P.rows[0].length ? Q.rows : P.rows;
  const far = columns ? Math.max(1, ...P.rows.flat().map(Math.abs)) * 1.5 : P.at ? Math.max(3, ...P.at.map(Math.abs)) * 1.5 : 5;
  return {
    base: `matrix ${P.kind} ${P.rows.join('|')}`, say: words, ms: how === 'turn' ? 1200 : 1400,
    draw(c, W, H, t, i) {
      const go = part(t, 0, 0.9), rows = blend(P.rows, target, go, columns);
      if (flat) {
        const at = P.kind === 'lines' && P.at ? P.at : [0, 0], off = P.kind === 'lines' ? 0.35 : 0, view: View = { cx: at[0] * off, cy: at[1] * off, span: far * Math.max(1, W / H) * 0.72, tall: 1 }, F = new Frame(view, W, H), pen = new Pen(c, F, 1);
        c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
        axes(c, F);
        if (P.kind === 'lines') {
          // each line opens from the solution
          const open = part(i, 0, 1), P0 = P.at ? [F.X(P.at[0]), F.Y(P.at[1])] : [W / 2, H / 2];
          c.save(); c.beginPath(); c.arc(P0[0], P0[1], 6 + open * (W + H), 0, 7); c.clip(); drawLines({ ...P, at: null }, rows, pen); c.restore();
          rows.forEach((r, k) => { const at = edgeOf(r, F); if (at) name(c, `R${'₁₂₃₄₅₆'[k] ?? ''}`, at[0], at[1], hue(k), 13, part(i, 0.6, 1)); });
          if (P.at) { dot(c, P0[0], P0[1], css('--ink'), 4.5); if (t > 0.9) name(c, `(${P.at.map(x => +x.toPrecision(4)).join(', ').replace(/-/g, '−')})`, P0[0] + 10, P0[1] + (P0[1] < H / 2 ? 15 : -14), css('--ink'), 13, part(t, 0.9, 1), 'left'); }
        } else {
          const e = part(i, 0, 1), shown = i < 1 ? blend(unit, P.rows, e, true) : rows;
          if (how === 'keeps') { for (const v of eigen(P.rows)) { const L = 3 * F.view.span / (Math.hypot(...v.dir) || 1); stroke(c, [[F.X(-v.dir[0] * L), F.Y(-v.dir[1] * L)], [F.X(v.dir[0] * L), F.Y(v.dir[1] * L)]], css('--ink'), 2.5, go); } }
          drawMap(shown, pen);
          if (how === 'area') { const q = (x: number, y: number): Pt => [F.X(P.rows[0][0] * x + P.rows[0][1] * y), F.Y(P.rows[1][0] * x + P.rows[1][1] * y)]; shape(c, [q(0, 0), q(1, 0), q(1, 1), q(0, 1)], hue(2), 0.45 * go); const m = q(0.5, 0.5); name(c, 'det', m[0], m[1], css('--ink'), 14, part(t, 0.4, 0.9)); }
        }
        c.restore();
        return;
      }
      const eye = { ...EYE, yaw: facing(P.kind === 'planes' ? P.rows : blockFaces(P.rows, 1).map(f => f.n)), r: far }, R = eye.r;
      const faces: Face[] = P.kind === 'solid'
        ? blockFaces(i < 1 ? blend(unit, P.rows, part(i, 0, 1), true) : rows).map(f => ({ ...f, c: mixAll(rgb(hue(3)), [255, 255, 255], 0.12) }))
        : rows.flatMap((r, k) => planeFaces(r, R, 8).map((p): Face => ({ p, n: r.slice(0, 3), c: mixAll(rgb(hue(k)), [255, 255, 255], 0.12) })));
      drawSpace(c, W, H, eye, [], faces, 1, at => {
        if (P.kind !== 'planes') return;
        for (let a = 0; a < rows.length; a++) for (let b = a + 1; b < rows.length; b++) { const l = crossLine(rows[a], rows[b], R); if (l) stroke(c, l.map((p): Pt => { const q = at(p); return [q.x, q.y]; }), css('--ink'), 1.3, 0.7); }
        if (P.at) { const q = at(P.at as P3); dot(c, q.x, q.y, css('--ink'), 4.5); }
      });
    },
  };
}

/** where a line's name goes: beside it, near the right or the top edge */
function edgeOf([a, b, k]: number[], F: Frame): Pt | null {
  const lies = Math.abs(b) * F.sy >= Math.abs(a) * F.sx;
  for (const s of lies ? [0.93, 0.07, 0.7] : [0.08, 0.92, 0.3]) {
    const x = lies ? F.ux(F.W * s) : (k - b * F.uy(F.H * (1 - s))) / a, y = lies ? (k - a * x) / b : F.uy(F.H * (1 - s)), X = F.X(x), Y = F.Y(y);
    if (X > 6 && X < F.W - 6 && Y > 6 && Y < F.H - 6) return lies ? [X, Y + (Y > 26 ? -12 : 12)] : [X + (X < F.W - 30 ? 13 : -13), Y];
  }
  return null;
}

/* ---------- f(x, y) ---------- */

export function levelScene(body: Node, [x, y]: string[], what: 'still' | 'up' | 'flat' | 'slice', words: string): Scene | null {
  const f = compile(body, [x, y]), span = 2.6;
  const h = 1e-4, gx = (a: number, b: number) => (f(a + h, b) - f(a - h, b)) / (2 * h), gy = (a: number, b: number) => (f(a, b + h) - f(a, b - h)) / (2 * h);
  const vals: number[] = []; for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) { const z = f(i / 8 * span, j / 8 * span * 0.7); if (Number.isFinite(z)) vals.push(z); }
  if (vals.length < 100) return null;
  vals.sort((p, q) => p - q);
  const levels = [...new Set([0.06, 0.18, 0.32, 0.46, 0.6, 0.74, 0.88].map(q => +vals[Math.floor(vals.length * q)].toPrecision(3)))];
  // the flat places, by Newton from a few starts
  const flat: Pt[] = [];
  if (what === 'flat') for (const a0 of [-1.6, -0.7, 0.1, 0.9, 1.7]) for (const b0 of [-1.3, -0.4, 0.3, 1.2]) {
    let a = a0, b = b0;
    for (let k = 0; k < 30; k++) { const p = gx(a, b), q = gy(a, b), H1 = 1e-3, xx = (gx(a + H1, b) - gx(a - H1, b)) / (2 * H1), xy = (gx(a, b + H1) - gx(a, b - H1)) / (2 * H1), yy = (gy(a, b + H1) - gy(a, b - H1)) / (2 * H1), D = xx * yy - xy * xy; if (Math.abs(D) < 1e-9) break; a -= (p * yy - q * xy) / D; b -= (q * xx - p * xy) / D; }
    if (Math.hypot(gx(a, b), gy(a, b)) < 1e-4 && Math.abs(a) < span && Math.abs(b) < span && !flat.some(z => Math.hypot(z[0] - a, z[1] - b) < 0.05)) flat.push([a, b]);
  }
  let size = '', lines: { line: number[]; k: number }[] = [];
  return {
    base: 'level', say: words, ms: 1300,
    draw(c, W, H, t, i) {
      const F = new Frame({ cx: 0, cy: 0, span, tall: 1 }, W, H), pen = new Pen(c, F, 1), go = part(t, 0, 1);
      if (size !== F.key) { size = F.key; lines = levels.map((z, k) => ({ line: contour((a, b) => f(a, b) - z, F).line, k })); }
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      axes(c, F);
      const low = rgb(hue(1)), high = rgb(hue(0));
      lines.forEach(({ line, k }) => { const e = part(i, k / 7 * 0.6, k / 7 * 0.6 + 0.4); if (e > 0) pen.segments(line, `rgb(${mixAll(low, high, k / 6).map(Math.round).join(',')})`, { width: 1.8, alpha: e * (what === 'slice' ? 1 - 0.55 * go : 1) }); });
      if (what === 'up' && go > 0) for (let a = -2; a <= 2; a++) for (let b = -1; b <= 1; b++) {
        const p = a * 1.05 + 0.3, q = b * 1.05 + 0.25, u = gx(p, q), v = gy(p, q), l = Math.hypot(u, v);
        if (!(l > 1e-6)) continue;
        const long = Math.min(26, 10 + 8 * Math.log1p(l)) * part(t, 0, 1), X = F.X(p), Y = F.Y(q), ex = X + u / l * long, ey = Y - v / l * long;
        stroke(c, [[X, Y], [ex, ey]], css('--ink'), 1.8); const s = Math.atan2(ey - Y, ex - X); shape(c, [[ex + 3 * Math.cos(s), ey + 3 * Math.sin(s)], [ex - 6 * Math.cos(s - 0.5), ey - 6 * Math.sin(s - 0.5)], [ex - 6 * Math.cos(s + 0.5), ey - 6 * Math.sin(s + 0.5)]], css('--ink'), 1);
      }
      if (what === 'flat') flat.forEach(([a, b], k) => { const e = part(t, 0.1 + k * 0.08, 0.5 + k * 0.08); if (e > 0) { c.save(); c.globalAlpha = 1 - 0.6 * e; stroke(c, Array.from({ length: 25 }, (_, q): Pt => [F.X(a) + Math.cos(q / 24 * 7) * mix(30, 9, e), F.Y(b) + Math.sin(q / 24 * 7) * mix(30, 9, e)]), css('--ink'), 1.5); c.restore(); dot(c, F.X(a), F.Y(b), css('--ink'), 4.5 * e); } });
      if (what === 'slice') {
        // walk along x with y held still: the hill underfoot is a curve of one letter
        const b = 0.6, xs = Array.from({ length: 80 }, (_, k) => -span + 2 * span * k / 79), zs = xs.map(a => f(a, b)), m = Math.max(...zs.filter(Number.isFinite).map(Math.abs)) || 1, e = part(t, 0.25, 1);
        stroke(c, [[0, F.Y(b)], [W * part(t, 0, 0.4), F.Y(b)]], css('--ink'), 1.6, 1, [5, 4]);
        stroke(c, xs.map((a, k): Pt => [F.X(a), F.Y(b) - zs[k] / m * H * 0.36 * e]).filter(p => p.every(Number.isFinite)), hue(2), 2.5, e);
      }
      name(c, x, W - 12, Math.min(H - 10, F.Y(0) + 11), css('--muted'), 13); name(c, y, F.X(0) + 11, 11, css('--muted'), 13);
      c.restore();
    },
  };
}

/* ---------- differential equations and fields ---------- */

export function slopesScene(e: Eq, letters: string[], words: string): Scene {
  return {
    base: 'slopes', say: words, ms: 1500,
    draw(c, W, H, t, i) {
      const F = new Frame({ cx: 0, cy: 0, span: 4, tall: 1 }, W, H), pen = new Pen(c, F, part(i, 0, 1)), given = Object.fromEntries('abkCmrg'.split('').map(l => [l, 1]));
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      axes(c, F); drawSlopes(pen, e, letters, given, []);
      if (t > 0) { c.save(); c.beginPath(); c.arc(F.X(0), F.Y(0), part(t, 0, 1) * W * 0.75, 0, 7); c.clip(); for (const q of [[0, 1], [0, 0.35], [0, -0.7], [0, 1.9]] as Pt[]) solution(c, F, e, letters, given, q); c.restore(); }
      c.restore();
    },
  };
}
function solution(c: CanvasRenderingContext2D, F: Frame, e: Eq, [x, y, p]: string[], given: Record<string, number>, from: Pt) {
  const L = compile(e.lhs, [x, y, p], given), R = compile(e.rhs, [x, y, p], given), m = (a: number, b: number) => { const f0 = L(a, b, 0) - R(a, b, 0), f1 = L(a, b, 1) - R(a, b, 1); return -f0 / (f1 - f0); };
  for (const d of [1, -1]) {
    let [a, b] = from; const h = d * 0.03, ps: Pt[] = [[F.X(a), F.Y(b)]];
    for (let k = 0; k < 160; k++) { const k1 = m(a, b), k2 = m(a + h / 2, b + h / 2 * k1); if (!Number.isFinite(k2)) break; a += h; b += h * k2; if (Math.abs(b) > 9) break; ps.push([F.X(a), F.Y(b)]); }
    stroke(c, ps, hue(0), 2.1);
  }
}

/** arrows of a field in the plane, with a ring of dust in it: it swells where the field spreads
 *  (divergence) and turns where the field goes round (curl) */
export function fieldScene(items: Node[], names: string[], what: 'still' | 'swell' | 'spin', words: string): Scene | null {
  const [P, Q] = items.map(n => compile(n, names)), z = [0, 0, 0].slice(2);
  if (!P || !Q || !Number.isFinite(P(0.5, 0.5, ...z)) || !Number.isFinite(Q(0.5, 0.5, ...z))) return null;
  return {
    base: 'field', say: words, ms: 1900,
    draw(c, W, H, t, i) {
      const F = new Frame({ cx: 0, cy: 0, span: 2.4, tall: 1 }, W, H);
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip(); axes(c, F);
      let most = 0; const at: [number, number, number, number][] = [];
      for (let a = -2.1; a <= 2.2; a += 0.6) for (let b = -1.5; b <= 1.6; b += 0.6) { const u = P(a, b, ...z), v = Q(a, b, ...z); if (Number.isFinite(u + v)) { at.push([a, b, u, v]); most = Math.max(most, Math.hypot(u, v)); } }
      for (const [a, b, u, v] of at) { const k = 20 * part(i, 0, 1) / (most || 1), X = F.X(a), Y = F.Y(b), l = Math.hypot(u, v) * k; if (l < 1) continue; stroke(c, [[X, Y], [X + u * k, Y - v * k]], hue(1), 1.6, 0.85); dot(c, X + u * k, Y - v * k, hue(1), 2.6); }
      // the dust, carried by the field (Runge-Kutta in small steps)
      const [cx, cy] = [0.7, 0.45], n = 28, T = (what === 'still' ? 0 : t) * 0.9 / Math.max(0.6, most / 2.4), steps = 24;
      const ring = Array.from({ length: n }, (_, k): Pt => { let a = cx + 0.42 * Math.cos(k / n * 2 * Math.PI), b = cy + 0.42 * Math.sin(k / n * 2 * Math.PI); for (let s = 0; s < steps && T; s++) { const h = T / steps, u = P(a, b, ...z), v = Q(a, b, ...z), u2 = P(a + h / 2 * u, b + h / 2 * v, ...z), v2 = Q(a + h / 2 * u, b + h / 2 * v, ...z); a += h * u2; b += h * v2; } return [F.X(a), F.Y(b)]; });
      if (what !== 'still') { shape(c, ring, hue(0), 0.2); ring.forEach(([X, Y], k) => dot(c, X, Y, k === 0 && what === 'spin' ? css('--ink') : hue(0), k === 0 && what === 'spin' ? 4 : 2.8)); }
      c.restore();
    },
  };
}
