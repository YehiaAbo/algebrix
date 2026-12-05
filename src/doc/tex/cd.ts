// A commutative diagram set as tikz-cd sets it: each object a node (its box, 1ex at the sides and
// .85ex above and below), centred in its column and on its row's baseline, columns 2.4em apart and rows
// 1.8em apart between the nodes' edges. An arrow runs from the edge of one node to the edge of the
// other along the line between their centres (at the maths axis), in rule-thick lines with Computer
// Modern heads; its labels are \scriptstyle, half an ex off the line on the side it goes (TikZ's auto).
// Pure: the measure is given (tests/cd.test.ts).
import type { CD, Arrow } from '../diagram';

export interface CdDraw { k: 'math'; x: number; y: number; latex: string; w: number; h: number; d: number; cell?: number; arrow?: number; side?: 'above' | 'below' | 'mid' }
export interface CdPath { k: 'path'; x: number; y: number; d: string; lw: number; dash?: string; under?: number; arrow?: number; cell?: number }
export interface CdBox { w: number; h: number; d: number; draws: (CdDraw | CdPath)[]; cells: { x: number; y: number; w: number; h: number; d: number }[] }
type M = (latex: string) => { w: number; h: number; d: number };

/** a TeX length in pt: 2.4em, 3pc, 18pt, 1cm; named tikz-cd seps (large, small) */
function len(v: string, em: number, ex: number, named: Record<string, number>): number | null {
  const t = v.trim();
  if (t in named) return named[t] * em;
  const m = /^(-?[\d.]+)\s*(em|ex|pt|pc|cm|mm|in|bp)$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]);
  return n * ({ em, ex, pt: 1, pc: 12, cm: 28.4528, mm: 2.84528, in: 72.27, bp: 72.27 / 72 } as Record<string, number>)[m[2]];
}
const ROWSEP: Record<string, number> = { huge: 3.6, large: 2.7, normal: 1.8, scriptsize: 1.35, small: 0.9, tiny: 0.45 };
const COLSEP: Record<string, number> = { huge: 4.8, large: 3.6, normal: 2.4, scriptsize: 1.8, small: 1.2, tiny: 0.6 };

const f = (n: number) => +n.toFixed(3);

/** the diagram's box (h above its baseline, d below, as tikz-cd's baseline=0pt: the middle of the
 *  matrix; a one-row diagram sits on its row's baseline) and what to draw, x from its left edge */
export function setCD(cd: CD, m: M, em: number, ex: number): CdBox {
  let rowSep = 1.8 * em, colSep = 2.4 * em;
  for (const o of cd.opts.split(',').map(s => s.trim())) {
    const kv = /^(row sep|column sep|sep)\s*=\s*(.+)$/.exec(o) ?? /^(row sep|column sep|sep)\s*=?\s*$/.exec(o);
    if (!kv) { if (o in COLSEP) { rowSep = ROWSEP[o] * em; colSep = COLSEP[o] * em; } continue; }
    const r = len(kv[2] ?? 'normal', em, ex, kv[1] === 'row sep' ? ROWSEP : COLSEP);
    if (r === null) continue;
    if (kv[1] !== 'column sep') rowSep = kv[1] === 'sep' ? len(kv[2], em, ex, ROWSEP) ?? r : r;
    if (kv[1] !== 'row sep') colSep = r;
  }
  const axis = 0.25 * em, rule = 0.04 * em, xsep = ex, ysep = 0.85 * ex;
  const R = cd.rows.length, C = Math.max(1, ...cd.rows.map(r => r.length));
  const boxes = cd.rows.map(r => Array.from({ length: C }, (_, j) => (r[j]?.obj.trim() ? m(r[j].obj) : { w: 0, h: 0, d: 0 })));
  // columns: each centred on one x; rows on one baseline
  const half = Array.from({ length: C }, (_, j) => Math.max(...boxes.map(r => r[j].w / 2 + xsep)));
  const up = boxes.map(r => Math.max(...r.map(b => b.h + ysep))), down = boxes.map(r => Math.max(...r.map(b => b.d + ysep)));
  const X: number[] = [], Y: number[] = [];
  half.forEach((hw, j) => X.push(j ? X[j - 1] + half[j - 1] + colSep + hw : hw));
  up.forEach((u, i) => Y.push(i ? Y[i - 1] + down[i - 1] + rowSep + u : u));
  const draws: (CdDraw | CdPath)[] = [], cells: CdBox['cells'] = [];
  const node = (i: number, j: number) => {
    const b = boxes[i]?.[j] ?? { w: 0, h: 0, d: 0 };
    return { cx: X[j], cy: Y[i] - axis, l: X[j] - b.w / 2 - xsep, r: X[j] + b.w / 2 + xsep, t: Y[i] - b.h - ysep, b: Y[i] + b.d + ysep };
  };
  let n = 0;
  cd.rows.forEach((row, i) => row.forEach((c, j) => {
    const b = boxes[i][j], k = n++;
    cells.push({ x: X[j] - b.w / 2, y: Y[i], w: b.w, h: b.h, d: b.d });
    if (c.obj.trim()) draws.push({ k: 'math', x: X[j] - b.w / 2, y: Y[i], latex: c.obj, w: b.w, h: b.h, d: b.d, cell: k });
    // an empty place: a small + shown only while the diagram is written (a place to click or go to)
    else { const cx = X[j], cy = Y[i] - axis, r = 0.5 * ex; draws.push({ k: 'path', x: 0, y: 0, d: `M${f(cx - r)} ${f(cy)}L${f(cx + r)} ${f(cy)}M${f(cx)} ${f(cy - r)}L${f(cx)} ${f(cy + r)}`, lw: rule, cell: k }); }
  }));
  // arrows after the objects (a crossing over arrow's gap is drawn under it, over what came before)
  let ai = 0;
  cd.rows.forEach((row, i) => row.forEach((c, j) => c.arrows.forEach(a => {
    const id = ai++;
    const ti = i + a.dy, tj = j + a.dx;
    if (ti < 0 || tj < 0 || ti >= R || tj >= C || (!a.dx && !a.dy)) return;
    arrow(node(i, j), node(ti, tj), a, id);
  })));

  function arrow(s: ReturnType<typeof node>, t: ReturnType<typeof node>, a: Arrow, id: number) {
    const ang = Math.atan2(t.cy - s.cy, t.cx - s.cx), bend = ((a.bend ?? 0) * Math.PI) / 180;
    // leaves and arrives at the edges, turned by the bend (TikZ's bend left: out at +angle, in mirrored)
    const out = ang - bend, inn = ang + Math.PI + bend;
    const edge = (nd: typeof s, th: number) => {
      const dx = Math.cos(th), dy = Math.sin(th);
      const hw = nd.r - nd.cx, hu = nd.cy - nd.t, hd = nd.b - nd.cy;
      const ky = dy < 0 ? hu / -dy : dy > 0 ? hd / dy : Infinity, kx = dx ? hw / Math.abs(dx) : Infinity;
      const k = Math.min(kx, ky);
      return [nd.cx + dx * k, nd.cy + dy * k];
    };
    let [x0, y0] = edge(s, out), [x1, y1] = edge(t, inn);
    // shift left: the whole arrow moved .56ex to its left per step
    if (a.shift) { const k = a.shift * 0.56 * ex, nx = Math.sin(ang), ny = -Math.cos(ang); x0 += nx * k; y0 += ny * k; x1 += nx * k; y1 += ny * k; }
    const L = Math.hypot(x1 - x0, y1 - y0);
    // the curve: TikZ's to[bend] with looseness 1 (controls .3915 of the length out along each end's direction)
    const c = 0.3915 * L;
    const c0 = [x0 + Math.cos(out) * c, y0 + Math.sin(out) * c], c1 = [x1 + Math.cos(inn) * c, y1 + Math.sin(inn) * c];
    const curved = !!a.bend;
    const at = (u: number) => {
      if (!curved) return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u];
      const v = 1 - u;
      return [v * v * v * x0 + 3 * v * v * u * c0[0] + 3 * v * u * u * c1[0] + u * u * u * x1, v * v * v * y0 + 3 * v * v * u * c0[1] + 3 * v * u * u * c1[1] + u * u * u * y1];
    };
    const dirAt = (u: number) => { const [p, q] = [at(Math.max(0, u - 0.001)), at(Math.min(1, u + 0.001))]; return Math.atan2(q[1] - p[1], q[0] - p[0]); };
    if (!a.phantom) {
      const endDir = dirAt(1), startDir = dirAt(0);
      // a hook stands on the line's start: the line begins where the hook comes back to it
      if ((a.kind === 'hook' || a.kind === 'hook2') && !curved) { const L = 3.6 * rule; x0 += Math.cos(startDir) * L; y0 += Math.sin(startDir) * L; }
      const line = curved
        ? `M${f(x0)} ${f(y0)}C${f(c0[0])} ${f(c0[1])} ${f(c1[0])} ${f(c1[1])} ${f(x1)} ${f(y1)}`
        : `M${f(x0)} ${f(y0)}L${f(x1)} ${f(y1)}`;
      const dash = a.dash === 'dashed' ? `${f(7 * rule)} ${f(4 * rule)}` : a.dash === 'dotted' ? `0 ${f(2 * rule * 2)}` : undefined;
      if (a.cross) draws.push({ k: 'path', x: 0, y: 0, d: line, lw: 1.5 * ex, under: 1, arrow: id });
      if (a.kind === 'eq' || a.kind === 'imp') {
        // two lines, as = is drawn: the gap between them that of the equals sign
        const g = 0.5 * (2 * (0.367 * em - axis - rule)) + rule / 2;
        for (const side of [1, -1]) {
          const off = (p: number[], th: number) => [p[0] + Math.sin(th) * g * side, p[1] - Math.cos(th) * g * side];
          const back = a.kind === 'imp' ? 0.6 * ex : 0;
          const p0 = off([x0, y0], startDir), p1 = off([x1 - Math.cos(endDir) * back, y1 - Math.sin(endDir) * back], endDir);
          const q0 = curved ? off(c0, startDir) : null, q1 = curved ? off(c1, endDir) : null;
          draws.push({ k: 'path', x: 0, y: 0, d: curved ? `M${f(p0[0])} ${f(p0[1])}C${f(q0![0])} ${f(q0![1])} ${f(q1![0])} ${f(q1![1])} ${f(p1[0])} ${f(p1[1])}` : `M${f(p0[0])} ${f(p0[1])}L${f(p1[0])} ${f(p1[1])}`, lw: rule, dash, arrow: id });
        }
        if (a.kind === 'imp') draws.push({ k: 'path', x: 0, y: 0, d: implies(x1, y1, endDir, ex), lw: rule, arrow: id });
      } else {
        draws.push({ k: 'path', x: 0, y: 0, d: line, lw: rule, dash, arrow: id });
        const tip = (x: number, y: number, th: number) => cmTo(x, y, th, rule);
        if (a.kind !== 'line') draws.push({ k: 'path', x: 0, y: 0, d: tip(x1, y1, endDir), lw: rule, arrow: id });
        if (a.kind === 'onto') draws.push({ k: 'path', x: 0, y: 0, d: tip(x1 - Math.cos(endDir) * 3.6 * rule, y1 - Math.sin(endDir) * 3.6 * rule, endDir), lw: rule, arrow: id });
        if (a.kind === 'both') draws.push({ k: 'path', x: 0, y: 0, d: tip(x0, y0, startDir + Math.PI), lw: rule, arrow: id });
        if (a.kind === 'tail') draws.push({ k: 'path', x: 0, y: 0, d: tip(x0 + Math.cos(startDir) * 6.2 * rule, y0 + Math.sin(startDir) * 6.2 * rule, startDir), lw: rule, arrow: id });
        if (a.kind === 'maps') { const w = 8.2 * rule / 2, nx = Math.sin(startDir), ny = -Math.cos(startDir); draws.push({ k: 'path', x: 0, y: 0, d: `M${f(x0 + nx * w)} ${f(y0 + ny * w)}L${f(x0 - nx * w)} ${f(y0 - ny * w)}`, lw: rule, arrow: id }); }
        if (a.kind === 'hook' || a.kind === 'hook2') draws.push({ k: 'path', x: 0, y: 0, d: hook(x0, y0, startDir, rule, a.kind === 'hook' ? 1 : -1), lw: rule, arrow: id });
      }
    }
    // labels: \scriptstyle, at the middle, half an ex off the line on their side
    const u = 0.5, [mx, my] = at(u), th = dirAt(u);
    for (const [t, side] of [[a.above, 1], [a.below, -1]] as const) {
      if (!t) continue;
      const lab = `\\scriptstyle ${t}`, b = m(lab);
      // the side: left of the way it goes (y is down: left of (cos, sin) is (sin, -cos))
      const nx = Math.sin(th) * side, ny = -Math.cos(th) * side;
      const gap = 0.5 * ex;
      // TikZ's auto anchor: the node's side facing the line (a corner unless the line is level or upright)
      const hw = b.w / 2 + gap, hu = b.h + gap, hd = b.d + gap, midY = (hd - hu) / 2;
      const anchorX = Math.abs(nx) < 0.01 ? 0 : nx > 0 ? -hw : hw, anchorY = Math.abs(ny) < 0.01 ? midY : ny > 0 ? -hu : hd;
      // the label's baseline centre placed so that anchor sits on the line's middle
      const cx = mx - anchorX, cy = my - anchorY;
      draws.push({ k: 'math', x: cx - b.w / 2, y: cy, latex: lab, w: b.w, h: b.h, d: b.d, arrow: id, side: side > 0 ? 'above' : 'below' });
    }
    if (a.mid !== undefined && a.mid !== '') {
      const [px, py] = at(a.pos ?? 0.5);
      const lab = a.phantom ? a.mid : `\\scriptstyle ${a.mid}`, b = m(lab);
      // a description sits on the line, which stops for it; a phantom's label stands where the arrow would be
      if (!a.phantom) draws.push({ k: 'path', x: 0, y: 0, d: `M${f(px - b.w / 2 - 0.5 * ex)} ${f(py)}L${f(px + b.w / 2 + 0.5 * ex)} ${f(py)}`, lw: b.h + b.d + ex, under: 1, arrow: id });
      draws.push({ k: 'math', x: px - b.w / 2, y: py + (b.h - b.d) / 2, latex: lab, w: b.w, h: b.h, d: b.d, arrow: id, side: 'mid' });
    }
  }

  // the box: everything drawn, from the left; the baseline at the matrix's middle (one row: its baseline)
  const top0 = Y[0] - up[0], bot0 = Y[R - 1] + down[R - 1];
  const base = R === 1 ? Y[0] : (top0 + bot0) / 2;
  let x0 = 0, x1 = X[C - 1] + half[C - 1], y0 = top0, y1 = bot0;
  for (const d of draws) {
    if (d.k === 'math') { x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x + d.w); y0 = Math.min(y0, d.y - d.h); y1 = Math.max(y1, d.y + d.d); }
    else if (!d.under && d.cell === undefined) for (const [, a, b] of d.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)) { x0 = Math.min(x0, +a); x1 = Math.max(x1, +a); y0 = Math.min(y0, +b); y1 = Math.max(y1, +b); }
  }
  for (const d of draws) { d.x -= x0; d.y -= base; }
  for (const c of cells) { c.x -= x0; c.y -= base; }
  return { w: x1 - x0, h: base - y0, d: y1 - base, draws, cells };
}

/** Computer Modern's arrow head (pgf's Computer Modern Rightarrow, as tikz-cd's cm to sets it), its tip at (x, y) */
function cmTo(x: number, y: number, th: number, lw: number): string {
  const len = 6.2 * lw, wid = 2.096774 * len, a = len - lw, b = wid - lw;
  const c = Math.cos(th), s = Math.sin(th);
  // the tip stands half a line width past its point (a round join)
  const ox = x - c * 0.5 * lw, oy = y - s * 0.5 * lw;
  const P = (u: number, v: number) => `${f(ox + c * u - s * v)} ${f(oy + s * u + c * v)}`;
  return `M${P(-a, 0.5 * b)}C${P(-0.81731 * a, 0.2 * b)} ${P(-0.41019 * a, 0.05833333 * b)} ${P(0, 0)}C${P(-0.41019 * a, -0.05833333 * b)} ${P(-0.81731 * a, -0.2 * b)} ${P(-a, -0.5 * b)}`;
}

/** the head of ⇒ over two lines */
function implies(x: number, y: number, th: number, ex: number): string {
  const c = Math.cos(th), s = Math.sin(th), L = 0.75 * ex, W = 0.75 * ex;
  const P = (u: number, v: number) => `${f(x + c * u - s * v)} ${f(y + s * u + c * v)}`;
  return `M${P(-L, W)}C${P(-0.6 * L, 0.45 * W)} ${P(-0.25 * L, 0.12 * W)} ${P(0, 0)}C${P(-0.25 * L, -0.12 * W)} ${P(-0.6 * L, -0.45 * W)} ${P(-L, -W)}`;
}

/** the hook at an arrow's start (↪), on the side given (1: above a rightward arrow) */
function hook(x: number, y: number, th: number, lw: number, side: number): string {
  const c = Math.cos(th), s = Math.sin(th), W = 10.8 * lw / 2, L = 3.6 * lw;
  const P = (u: number, v: number) => `${f(x + c * u - s * v)} ${f(y + s * u + c * v)}`;
  const v = -W * side;
  return `M${P(0, 0)}C${P(-L * 1.33, 0)} ${P(-L * 1.33, v)} ${P(0, v)}`;
}
