// The pictures with two or more letters: a system whose lines turn about their solution as rows are
// added, a matrix that carries the plane's grid with it, a differential equation's slopes with solutions running along them, and a field that carries dust.
import { Eq, Node } from '../engine/ast';
import { compile } from '../engine/compile';
import { drawMap, eigen } from '../graph/arrows';
import { drawSlopes } from '../graph/calculus';
import { Frame, Pt, View } from '../graph/frame';
import { MatPic, blend, crossLine, drawLines, planeFaces } from '../graph/matrix';
import { css, hue, Pen } from '../graph/paint';
import { EYE, Face, P3, drawSpace, facing, mix as mixAll, rgb } from '../graph/space';
import { blockFaces } from '../graph/arrows';
import { levelsOf } from '../graph/trail';
import { given } from './given';
import { Scene, arrow, dot, name, part, shape, stroke } from './scene';

const axes = (c: CanvasRenderingContext2D, F: Frame) => { stroke(c, [[0, F.Y(0)], [F.W, F.Y(0)]], css('--axis'), 1.1); stroke(c, [[F.X(0), 0], [F.X(0), F.H]], css('--axis'), 1.1); };

/* ---------- matrices ---------- */

/** the whole line through 0 this way */
const across = (c: CanvasRenderingContext2D, F: Frame, [x, y]: number[], width: number, alpha: number) => { const L = 3 * F.view.span / (Math.hypot(x, y) || 1); stroke(c, [[F.X(-x * L), F.Y(-y * L)], [F.X(x * L), F.Y(y * L)]], css('--ink'), width, alpha); };

/** A as three moves, P D P⁻¹: where the grid stands before and after each. null: too few directions of its own */
export function apart(A: number[][]): { at: number[][]; from: number; name: string }[] | null {
  const own = eigen(A).map(({ value, dir }) => ({ value, dir: dir.map(x => x / Math.hypot(...dir)) }));
  if (own.length < 2) return null;
  // the one nearest across is the first, both turned so that P only turns the plane, never flips it
  if (Math.abs(own[1].dir[0]) > Math.abs(own[0].dir[0])) own.reverse();
  const [u, v] = own.map(o => o.dir), s = u[0] < 0 ? -1 : 1, p = [u[0] * s, u[1] * s], q = p[0] * v[1] - p[1] * v[0] < 0 ? [-v[0], -v[1]] : v, D = p[0] * q[1] - q[0] * p[1];
  if (Math.abs(D) < 1e-6) return null;
  const back = [[q[1] / D, -q[0] / D], [-p[1] / D, p[0] / D]];
  return [{ at: A, from: 0, name: '' }, { at: [[1, 0], [0, 1]], from: 0.14, name: '' }, { at: back, from: 0.42, name: 'P⁻¹' }, { at: back.map((r, i) => r.map(x => x * own[i].value)), from: 0.68, name: 'D P⁻¹' }, { at: A, from: 0.96, name: 'P D P⁻¹' }];
}

/** the direction it takes to 0, one unit long. null: only 0 itself */
export function gone([u, v]: number[][]): number[] | null {
  if (Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-9) return null;
  const [a, b] = Math.hypot(...u) > Math.hypot(...v) ? u : v, l = Math.hypot(a, b);
  return l ? [-b / l, a / l] : null;
}

/** P turning into Q (a row operation, an inverse), or P by itself. how: keeps: the lines it only stretches;
 *  apart: onto those, along them, and back; lost: what it takes to 0 */
export function matrixScene(P: MatPic, Q: MatPic | null, words: string, how: 'turn' | 'area' | 'keeps' | 'back' | 'mirror' | 'apart' | 'lost' = 'turn'): Scene | null {
  const flat = P.kind === 'lines' || P.kind === 'map', columns = P.kind === 'map' || P.kind === 'solid';
  if (P.kind === 'arrows') return null;
  const unit = P.rows.map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  const target = how === 'back' ? unit : how === 'mirror' ? P.rows.map((r, i) => r.map((_, j) => P.rows[j]?.[i] ?? 0)) : Q && Q.rows.length === P.rows.length && Q.rows[0].length === P.rows[0].length ? Q.rows : P.rows;
  const lost = how === 'lost' && P.kind === 'map' ? gone(P.rows) : null;
  const steps = P.kind !== 'map' ? null : how === 'apart' ? apart(P.rows) : how === 'lost' ? [{ at: P.rows, from: 0, name: '' }, { at: unit, from: 0.3, name: '' }, { at: P.rows, from: 0.95, name: '' }] : null;
  if (how === 'apart' && !steps) return null;
  const far = columns ? Math.max(1, ...P.rows.flat().map(Math.abs)) * 1.5 : P.at ? Math.max(3, ...P.at.map(Math.abs)) * 1.5 : 5;
  return {
    base: `matrix ${P.kind} ${P.rows.join('|')}`, say: words, ms: how === 'apart' ? 3600 : how === 'lost' ? 2400 : how === 'turn' ? 1200 : 1400,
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
          if (how === 'keeps') for (const v of eigen(P.rows)) across(c, F, v.dir, 2.5, go);
          if (steps && t > 0) {
            const next = steps.findIndex(s => t < s.from), k = next < 0 ? steps.length - 1 : Math.max(1, next), [was, to] = [steps[k - 1], steps[k]], M = blend(was.at, to.at, part(t, was.from, to.from), true);
            drawMap(M, pen, -1, false);
            const by = ([x, y]: number[]) => M.map(r => r[0] * x + r[1] * y);
            if (how === 'apart') for (const v of eigen(P.rows)) across(c, F, by(v.dir), 2, 0.9);
            // every point of the line slides into 0; where nothing is lost, only 0 stays put
            if (how === 'lost') { if (lost) across(c, F, lost, 2, 0.35); for (let q = -6; q <= 6; q++) if (lost || !q) { const [x, y] = by(lost ? lost.map(z => z * q) : [0, 0]); dot(c, F.X(x), F.Y(y), css('--ink'), 4); } }
            name(c, to.name, 12, 15, css('--ink'), 15, part(t, was.from, was.from + 0.06), 'left');
          } else drawMap(shown, pen);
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

/* ---------- differential equations and fields ---------- */

export function slopesScene(e: Eq, letters: string[], words: string): Scene {
  return {
    base: 'slopes', say: words, ms: 1500,
    draw(c, W, H, t, i) {
      const F = new Frame({ cx: 0, cy: 0, span: 4, tall: 1 }, W, H), pen = new Pen(c, F, part(i, 0, 1)), values = { ...given(e.lhs, letters), ...given(e.rhs, letters) };
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      axes(c, F); drawSlopes(pen, e, letters, values, []);
      if (t > 0) { c.save(); c.beginPath(); c.arc(F.X(0), F.Y(0), part(t, 0, 1) * W * 0.75, 0, 7); c.clip(); for (const q of [[0, 1], [0, 0.35], [0, -0.7], [0, 1.9]] as Pt[]) solution(c, F, e, letters, values, q); c.restore(); }
      c.restore();
    },
  };
}
/** y″ = … let go from a height: its curve comes out behind it as it goes up and down (or away) */
export function swingScene(e: Eq, y: string, x: string, words: string): Scene | null {
  const names = [x, y, `${y}′`, `${y}″`], values = { ...given(e.lhs, names), ...given(e.rhs, names) }, L = compile(e.lhs, names, values), R = compile(e.rhs, names, values), f = (a: number, b: number, v: number, w: number) => L(a, b, v, w) - R(a, b, v, w);
  const pull = (a: number, b: number, v: number) => { const f0 = f(a, b, v, 0), f1 = f(a, b, v, 1); return -f0 / (f1 - f0); };
  const h = 0.05, ps: Pt[] = [[0, 1]];
  for (let k = 0, v = 0; k < 280; k++) {
    const [a, b] = ps[k], w = pull(a, b, v), v2 = v + h / 2 * w, w2 = pull(a + h / 2, b + h / 2 * v, v2);
    if (!Number.isFinite(w2) || Math.abs(b + h * v2) > 6) break;
    v += h * w2; ps.push([a + h, b + h * v2]);
  }
  if (ps.length < 20) return null;
  const far = Math.max(...ps.map(p => Math.abs(p[1]))) * 1.12, low = Math.min(0, ...ps.map(p => p[1])) < -0.05 * far ? -far : -0.12 * far;
  return {
    base: `swing ${ps.length} ${far}`, say: words, ms: 2600,
    draw(c, W, H, t, i) {
      const X0 = 40, X = (a: number) => X0 + a / ps[ps.length - 1][0] * (W - X0 - 14), Y = (b: number) => 12 + (far - b) / (far - low) * (H - 24), n = ps.length - 1;
      stroke(c, [[0, Y(0)], [W, Y(0)]], css('--axis'), 1.1); stroke(c, [[X0, 0], [X0, H]], css('--axis'), 1.1, 0.7);
      const u = part(t, 0, 1) * n, k = Math.min(n - 1, Math.floor(u)), at: Pt = [ps[k][0] + (ps[k + 1][0] - ps[k][0]) * (u - k), ps[k][1] + (ps[k + 1][1] - ps[k][1]) * (u - k)], line = ps.map(([a, b]): Pt => [X(a), Y(b)]);
      stroke(c, line.slice(0, Math.floor(part(i, 0, 1) * n) + 1), hue(0), 2, t > 0 ? 0.3 : 1);
      if (t > 0) stroke(c, [...line.slice(0, k + 1), [X(at[0]), Y(at[1])]], hue(0), 2.4);
      stroke(c, [[20, Y(at[1])], [X(at[0]), Y(at[1])]], css('--muted'), 1.1, part(t, 0, 0.1), [3, 4]);
      dot(c, 20, Y(at[1]), hue(1), 6 * part(i, 0.3, 1) + 0.01); if (t > 0) dot(c, X(at[0]), Y(at[1]), hue(0), 3.4);
      name(c, y, X0 + 11, 10, css('--muted'), 13, part(i, 0.6, 1)); name(c, x, W - 10, Y(0) - 10, css('--muted'), 13, part(i, 0.6, 1));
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
 *  (divergence) and turns where the field goes round (curl). levels: the heights of the f it is the gradient of (from) */
export function fieldScene(items: Node[], names: string[], what: 'still' | 'swell' | 'spin' | 'levels', words: string, from: Node | null = null): Scene | null {
  const [P, Q] = items.map(n => compile(n, names)), z = [0, 0, 0].slice(2);
  if (!P || !Q || !Number.isFinite(P(0.5, 0.5, ...z)) || !Number.isFinite(Q(0.5, 0.5, ...z))) return null;
  return {
    base: 'field', say: words, ms: 1900,
    draw(c, W, H, t, i) {
      const F = new Frame({ cx: 0, cy: 0, span: 2.4, tall: 1 }, W, H);
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip(); axes(c, F);
      let most = 0; const at: [number, number, number, number][] = [];
      for (let a = -2.1; a <= 2.2; a += 0.6) for (let b = -1.5; b <= 1.6; b += 0.6) { const u = P(a, b, ...z), v = Q(a, b, ...z); if (Number.isFinite(u + v)) { at.push([a, b, u, v]); most = Math.max(most, Math.hypot(u, v)); } }
      for (const [a, b, u, v] of at) { const k = 20 * part(i, 0, 1) / (most || 1), X = F.X(a), Y = F.Y(b), l = Math.hypot(u, v) * k; if (l < 1) continue; arrow(c, [X - (u * k) / 2, Y + (v * k) / 2], [u * k, -v * k], hue(1), 0.85); }
      if (what === 'levels' && from) {
        // spreading out from the middle, each crossed straight on by the arrows
        const far = Math.hypot(W, H) * 0.55 * part(t, 0, 1);
        for (const line of levelsOf(from, names, given(from, names), F)) for (let k = 0; k + 3 < line.length; k += 4) if (Math.hypot(line[k] - W / 2, line[k + 1] - H / 2) < far) stroke(c, [[line[k], line[k + 1]], [line[k + 2], line[k + 3]]], hue(0), 1.7, 0.9);
      }
      // the dust, carried by the field (Runge-Kutta in small steps)
      const [cx, cy] = [0.7, 0.45], n = 28, T = (what === 'still' || what === 'levels' ? 0 : t) * 0.9 / Math.max(0.6, most / 2.4), steps = 24;
      const ring = Array.from({ length: n }, (_, k): Pt => { let a = cx + 0.42 * Math.cos(k / n * 2 * Math.PI), b = cy + 0.42 * Math.sin(k / n * 2 * Math.PI); for (let s = 0; s < steps && T; s++) { const h = T / steps, u = P(a, b, ...z), v = Q(a, b, ...z), u2 = P(a + h / 2 * u, b + h / 2 * v, ...z), v2 = Q(a + h / 2 * u, b + h / 2 * v, ...z); a += h * u2; b += h * v2; } return [F.X(a), F.Y(b)]; });
      if (what === 'swell' || what === 'spin') { shape(c, ring, hue(0), 0.2); ring.forEach(([X, Y], k) => dot(c, X, Y, k === 0 && what === 'spin' ? css('--ink') : hue(0), k === 0 && what === 'spin' ? 4 : 2.8)); }
      c.restore();
    },
  };
}
