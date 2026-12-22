// The graph by the keys (Shift + V): you stand on it. On a curve, a point walks from stop to stop; the ends of
// an area and the arrows of a matrix are taken hold of and moved; a box turns; on a slope field the point is
// where a solution would start. What the keys do to the equations belongs to pane.ts.
import { compile } from '../engine/compile';
import { evaluate } from '../engine/ast';
import { Frame, Pt, clamp } from './frame';
import type { Pull, Scene } from './graph';
import { byColumn, column, inSpace } from './matrix';
import { niceStep, point } from './numbers';
import { Pen, css } from './paint';
import type { Drawn, Track } from './plane';
import { numberPicture } from './scene';
import { onward } from './walk';
import { ease } from '../render/stage';

/** the graph, as this needs it */
export interface Ground {
  readonly scene: Scene | null;
  readonly F: Frame;
  readonly drawn: Drawn;
  /** the step a point goes by: whole numbers unless you have zoomed in, parts of π along an angle */
  stepOf(axis: 0 | 1): number;
  /** the point of the pair stands here */
  pairAt: number | null;
  render(): void;
  /** this point comes into view, if it isn't */
  reveal(p: Pt): void;
  turn(yaw: number, pitch: number): void;
  pull(what: Pull, i: number, to: Pt): void;
  /** a solution starts here (or, from there, no more) */
  start(p: Pt): void;
  /** something was reached, here. landed: a point worth a look, not just the next step */
  felt(at: Pt, landed: boolean): void;
}

export type Foot = { k: 'curve'; i: number; at: Pt } | { k: 'pair' } | { k: 'field'; at: Pt } | { k: 'end' | 'column' | 'row'; i: number } | { k: 'along' } | { k: 'box' };
const PACE = 150;

export class Stand {
  foot: Foot | null = null;
  /** the way it is going round a closed curve, and which key takes it there */
  private heading: { d: Pt; dir: 1 | -1 } | null = null;
  /** the point on its way to where it stands: over these, this far */
  private way: { path: Pt[]; t: number } | null = null;
  private raf = 0;

  constructor(private g: Ground) {}

  /** up, somewhere worth standing (or at the point given). false: there is nothing here to stand on */
  begin(at?: { i: number; at: Pt }): boolean {
    const { g } = this, s = g.scene;
    this.end();
    if (!s || s.venn) return false;
    if (s.mat) this.foot = inSpace(s.mat) ? { k: 'box' } : { k: byColumn(s.mat) ? 'column' : 'row', i: 0 };
    else if (s.trails?.[0]?.k === 'path') this.foot = { k: 'along' };
    else if (s.trails?.[0]?.k === 'field' && s.trails[0].size === 2) this.foot = { k: 'field', at: [1, 1] };
    else if (s.plan.kind === 'space') this.foot = { k: 'box' };
    else if (s.plan.kind === 'slopes') this.foot = { k: 'field', at: [0, 1] };
    else if (s.plan.kind === 'area') { const e = this.ends(); this.foot = e ? { k: 'end', i: Number.isFinite(e[1]) ? 1 : 0 } : null; }
    else if (s.pair) this.foot = { k: 'pair' };
    else if (this.tracks.length) this.foot = at ? { k: 'curve', ...at } : this.first();
    if (!this.foot) return false;
    if (this.foot.k === 'curve') g.reveal(this.foot.at);
    g.render();
    return true;
  }
  end() { cancelAnimationFrame(this.raf); this.foot = this.heading = this.way = null; }

  private get tracks() { return this.g.drawn.tracks; }
  /** the points worth a look on a curve: this line's, that lie on it */
  private spots(t: Track): Pt[] {
    const { F, drawn } = this.g;
    return drawn.spots.filter(q => q.line === t.line || 'zero' in t.way).map((q): Pt => [q.x, q.y]).filter(p => { const on = t.at(F.X(p[0]), F.Y(p[1])); return !!on && Math.hypot(F.X(on[0]) - F.X(p[0]), F.Y(on[1]) - F.Y(p[1])) < 1.5; });
  }
  /** the curve of the stage's own line, at its point nearest the middle that is worth a look, or on a whole number */
  private first(): Foot | null {
    const { F } = this.g, i = Math.max(0, this.tracks.findIndex(t => t.line === 'main')), t = this.tracks[i];
    if (!t) return null;
    const inside = ([x, y]: Pt) => x >= F.x0 && x <= F.x1 && y >= F.y0 && y <= F.y1, mid = (p: Pt) => Math.hypot(F.X(p[0]) - F.W / 2, F.Y(p[1]) - F.H / 2);
    const at = this.spots(t).filter(inside).sort((a, b) => mid(a) - mid(b))[0] ?? this.beside(t, F.W / 2, F.H / 2);
    return at ? { k: 'curve', i, at } : null;
  }
  /** a point of the curve near this place, on a whole number when there is one */
  private beside(t: Track, px: number, py: number): Pt | null {
    const { F } = this.g, way = t.way;
    if ('zero' in way) { for (const [dx, dy] of [[0, 0], [80, 0], [-80, 0], [0, 80], [0, -80], [160, 80], [-160, -80], [160, -80], [-160, 80]]) { const p = t.at(px + dx, py + dy); if (p) return p; } return null; }
    const a = way.swapped ? 1 : 0, step = this.g.stepOf(a), at = way.swapped ? F.uy(py) : F.ux(px);
    for (const n of [0, 1, -1, 2, -2, 3, -3, 5, -5, 8, -8]) { const v = +(Math.round(at / step + n) * step).toFixed(12), h = way.f(v); if (Number.isFinite(h)) return way.swapped ? [h, v] : [v, h]; }
    return null;
  }

  /** the two ends of an integral's area */
  private ends(): [number, number] | null { const n = this.g.scene && numberPicture(this.g.scene.main); return n?.k === 'int' && n.lo && n.hi ? [evaluate(n.lo, {}), evaluate(n.hi, {})] : null; }

  /** ← → ↑ ↓. fine: a tenth of a step */
  go(x: -1 | 0 | 1, y: -1 | 0 | 1, fine = false) {
    const { g } = this, f = this.foot;
    if (!f) return;
    const step = (a: 0 | 1) => +(g.stepOf(a) * (fine && (f.k === 'curve' || f.k === 'pair' || f.k === 'field') ? 0.1 : 1)).toPrecision(12);
    if (f.k === 'box') return g.turn(x * 0.22, y * 0.16);
    if (f.k === 'along') {
      const T = g.scene!.trails![0], turn = T.step * 24 === Math.PI, by = fine ? T.step : turn ? 2 * T.step : niceStep((T.hi - T.lo) / 20);
      // (↑ and ↓ turn the box it is in)
      if (y && T.size === 3) return g.turn(0, y * 0.16);
      return g.pull('along', 0, [clamp(+(T.t + (x || y) * by).toFixed(12), T.lo, T.hi), 0]);
    }
    if (f.k === 'curve') {
      const t = this.tracks[f.i];
      if (!t) return;
      if (y && !('swapped' in t.way && t.way.swapped)) return this.over(y);
      const dir = (x || y) as 1 | -1, zero = 'zero' in t.way, d = this.heading, on = d && (d.dir === dir ? d.d : [-d.d[0], -d.d[1]] as Pt);
      const s = onward(t.way, this.spots(t), f.at, dir, step(zero || !(t.way as { swapped?: boolean }).swapped ? 0 : 1), 1 / g.F.sx, zero ? on ?? undefined : undefined);
      if (!s) return;
      this.heading = s.heading ? { d: s.heading, dir } : null;
      return this.walk(s.path);
    }
    if (f.k === 'pair') {
      const p = g.scene!.pair!, h = compile(p.of, [p.v], g.scene!.values), at = g.pairAt ?? 0;
      const s = x && onward({ f: h }, g.drawn.spots.map((q): Pt => [q.x, q.y]), [at, h(at)], x, step(0), 1 / g.F.sx);
      return s ? this.walk(s.path) : undefined;
    }
    if (f.k === 'field') { const p = f.at, q: Pt = [+(p[0] + x * step(0)).toFixed(9), +(p[1] + y * step(1)).toFixed(9)]; return this.walk([[(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], q]); }
    const to = this.moved(f, x * step(0), y * step(1));
    if (to) g.pull(f.k === 'end' ? 'bound' : f.k, f.i, to);
  }
  /** where an end, an arrow or a line goes when it is moved this much */
  private moved(f: { k: Foot['k']; i: number }, dx: number, dy: number): Pt | null {
    if (f.k === 'end') { const at = this.ends()?.[f.i]; return dx && at !== undefined && Number.isFinite(at) ? [at + dx, 0] : null; }
    const m = this.g.scene?.mat;
    if (!m) return null;
    if (f.k === 'column') { const [x, y] = column(m.rows, f.i); return [x + dx, y + dy]; }
    const [a, b, k] = m.rows[f.i], n = (k ?? 0) / (a * a + b * b);
    return Number.isFinite(n) ? [a * n + dx, b * n + dy] : null;
  }

  /** ↑ ↓ on a curve: the next one up or down, at the same x */
  private over(y: 1 | -1) {
    const { g } = this, f = this.foot as Foot & { k: 'curve' }, { F } = g, px = F.X(f.at[0]), py = F.Y(f.at[1]);
    const next = this.tracks.map((t, i) => ({ i, p: i === f.i ? null : t.at(px, py - y * 30) })).filter((o): o is { i: number; p: Pt } => !!o.p && (o.p[1] - f.at[1]) * y >= -1e-9).sort((a, b) => (a.p[1] - b.p[1]) * y)[0];
    if (!next) return;
    this.heading = null;
    const from = f.at;
    f.i = next.i;
    this.walk([[from[0], (from[1] + next.p[1]) / 2], next.p]);
  }

  /** Tab: the next point worth a look; the other end; the next arrow */
  next(back = false) {
    const { g } = this, f = this.foot;
    if (!f) return;
    if (f.k === 'end') { const e = this.ends(); if (e && Number.isFinite(e[1 - f.i])) f.i = 1 - f.i; }
    else if (f.k === 'column' || f.k === 'row') { const n = f.k === 'row' ? g.scene!.mat!.rows.length : g.scene!.mat!.rows[0].length; f.i = (f.i + (back ? n - 1 : 1)) % n; }
    else if (f.k === 'curve') {
      const t = this.tracks[f.i], ps = t ? this.spots(t).sort((a, b) => a[0] - b[0] || a[1] - b[1]) : [], here = (p: Pt) => p[0] - f.at[0] || p[1] - f.at[1];
      const others = ps.filter(p => Math.hypot(...[p[0] - f.at[0], p[1] - f.at[1]]) > 1e-9), to = back ? [...others].reverse().find(p => here(p) < 0) ?? others[others.length - 1] : others.find(p => here(p) > 0) ?? others[0];
      if (!to) return;
      this.heading = null;
      // along the curve when it is a height; round another one, straight there
      const w = t.way, on = 'zero' in w ? [] : Array.from({ length: 15 }, (_, k): Pt => { const a = w.swapped ? 1 : 0, v = f.at[a] + (to[a] - f.at[a]) * (k + 1) / 16; return w.swapped ? [w.f(v), v] : [v, w.f(v)]; }).filter(p => p.every(Number.isFinite));
      return this.walk([...on, to]);
    } else return;
    g.felt([0, 0], true);
    g.render();
  }

  /** Enter on a slope field: the solution through here */
  start(): boolean { const f = this.foot; if (f?.k !== 'field') return false; this.g.start(f.at); this.g.felt(f.at, true); return true; }

  /** the point goes along the curve to its next stop, from wherever it is on its way there */
  private walk(path: Pt[]) {
    const { g } = this, f = this.foot!, to = path[path.length - 1], from = this.here() ?? to, t0 = performance.now();
    if (f.k === 'curve' || f.k === 'field') f.at = to;
    this.way = { path: [from, ...path], t: 0 };
    g.reveal(to);
    g.felt(to, g.drawn.spots.some(q => Math.hypot(q.x - to[0], q.y - to[1]) < 1e-6));
    cancelAnimationFrame(this.raf);
    const tick = () => {
      if (!this.way) return;
      this.way.t = Math.min(1, (performance.now() - t0) / PACE);
      if (this.foot?.k === 'pair') g.pairAt = this.here()![0];
      if (this.way.t >= 1) this.way = null;
      g.render();
      if (this.way) this.raf = requestAnimationFrame(tick);
    };
    tick();
  }
  /** where the point is drawn now */
  private here(): Pt | null {
    if (this.way) { const { path, t } = this.way, u = ease(t) * (path.length - 1), k = Math.min(path.length - 2, Math.floor(u)), r = u - k; return [0, 1].map(j => path[k][j] + (path[k + 1][j] - path[k][j]) * r) as Pt; }
    const f = this.foot;
    return f?.k === 'curve' || f?.k === 'field' ? f.at : f?.k === 'pair' && this.g.pairAt !== null ? [this.g.pairAt, 0] : null;
  }
  /** the end, arrow or line held, to be drawn as held; −1: none */
  get held() { const f = this.foot; return f && (f.k === 'end' || f.k === 'column' || f.k === 'row') ? f.i : -1; }

  draw(pen: Pen) {
    const f = this.foot, { F } = pen, p = this.here();
    if (!p || f?.k !== 'curve' && f?.k !== 'field') return;
    const [x, y] = [F.X(p[0]), F.Y(p[1])];
    // its two shadows on the axes
    if (f.k === 'curve') pen.pieces([[[x, y], [x, F.Y(0)]], [[x, y], [F.X(0), y]]], css('--ink'), { width: 1.25, alpha: 0.4, dash: [4, 4] });
    pen.dot(x, y, css('--ink'), { ring: true, r: 6.5 });
    // (its name holds still while the point is on its way)
    pen.tag(x, y, point(f.at), css('--ink'), true);
  }
}
