// The graph's canvas: the view and how it moves, the pointer, and what is drawn for the scene it is
// given. The pictures are drawn next door (plane.ts, calculus.ts, space.ts, matrix.ts, venn.ts);
// what the scene is of, its list and its sliders belong to pane.ts.
// Drag pans (or turns, in 3D), scroll zooms at the pointer, Shift + drag stretches one axis, a double
// click frames it again. Hover reads a curve or a point, a click keeps the point's label.
import { Eq, Int, evaluate, key, walk } from '../engine/ast';
import { compile } from '../engine/compile';
import { Frame, HOME, Pt, View, between, clamp, fit, zoomAt } from './frame';
import { niceStep, point, say } from './numbers';
import { Pen, css, drawGrid, hue, nameAxes, themeKey } from './paint';
import { Patient } from './patient';
import { Before, Drawn, Spot, drawPlane } from './plane';
import { drawLimit, drawSlopes, drawSum } from './calculus';
import { Outline, drawArea, drawReshaped, endAt, reshape, worth } from './area';
import { Pair, drawPair, inView, restAt } from './pair';
import { EYE, Eye, Face, P3, drawSpace, facing, flatWay, mix, rgb, surface, touching } from './space';
import { Field, Line, Plan, asSurface, numberPicture, plane, shapeOf } from './scene';
import { drawMade, madeFaces } from './made';
import { Box, Mover, Shown, drawField, drawField3, drawPath, levelsOf, mover, pathFact, runOf, sheetFaces, trailSpots, valueAt } from './trail';
import { MatPic, blend, byColumn, column, crossLine, drawLines, inSpace, madeTip, matrixFact, planeFaces, rowAt, sent, swing, times } from './matrix';
import { blockCorners, blockFaces, drawMap, tipAt } from './arrows';
import { VennPic, bitsOf, drawVenn } from './venn';
import { spotsToFit } from './framing';
import { Sketch, figureTex } from './figure';
import { Foot, Ground, Stand } from './stand';
import { ease } from '../render/stage';

export interface Scene {
  /** the problem on the stage: another one frames the view again, a step of the same one doesn't */
  id: string;
  main: Eq; lines: Line[]; plan: Plan; values: Record<string, number>;
  mat: MatPic | null; venn: VennPic | null;
  /** a curve and its slope, or the area under it so far */
  pair?: Pair | null;
  /** the slope field this line solves, drawn behind it */
  field?: Field | null;
  /** vectors with letters in them: paths, fields of arrows, surfaces. The first is the stage's when it is one */
  trails?: Shown[];
  /** functions the lines use, as text: a curve remembered under the old ones is worked out again */
  sig: string;
}

/** what can be taken hold of: a line of a system, the tip of a matrix's arrow, an end of an area, the point on a path */
export type Pull = 'row' | 'column' | 'bound' | 'along';

/** what the graph tells its pane */
export interface GraphHost {
  /** what each line says now (where it meets, an area), and why there is no picture */
  said(facts: Map<string, string>, why: string): void;
  /** the pointer took hold of one of these, and moved it here */
  pull(what: Pull, i: number, to: Pt, done: boolean): void;
  /** the pointer is on this line (or none) */
  over(line: string | null): void;
  /** something clicked into place at this x of the window. landed: a point worth a look */
  felt(x: number, landed: boolean): void;
  /** a curve was clicked: stand there */
  stand(track: number, at: Pt): void;
}

const MORPH = 320, RESHAPE = 950, TRACE = 1150;

export class Graph implements Ground {
  scene: Scene | null = null;
  private c: CanvasRenderingContext2D;
  private view: View = HOME;
  private eye: Eye = { ...EYE };
  private work = new Patient(() => this.render());
  private fade = 1;
  /** the line the list points at, drawn bolder */
  hot: string | null = null;

  constructor(private canvas: HTMLCanvasElement, private host: GraphHost) {
    this.c = canvas.getContext('2d')!;
    this.watchSize();
    this.watchPointer();
  }

  /* ---------------- size ---------------- */

  /** kept from the observer: reading clientWidth in a frame after the stage has changed would force
   *  the whole page's layout right there. In device pixels too, so the drawing is sharp */
  private box = { w: 0, h: 0, pw: 0, ph: 0 };
  private watchSize() {
    let raf = 0;
    const ro = new ResizeObserver(es => {
      const e = es[es.length - 1], d = e.devicePixelContentBoxSize?.[0], dpr = window.devicePixelRatio || 1, { width: w, height: h } = e.contentRect;
      const first = !this.box.w && w > 0;
      // (an emulated screen reports it in CSS pixels)
      const real = d && Math.abs(d.inlineSize / (w * dpr) - 1) < 0.1;
      this.box = { w, h, pw: real ? d.inlineSize : Math.round(w * dpr), ph: real ? d.blockSize : Math.round(h * dpr) };
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { if (first && this.scene) this.view = this.framed(this.scene) ?? HOME; this.render(); });
    });
    try { ro.observe(this.canvas, { box: 'device-pixel-content-box' }); } catch { ro.observe(this.canvas); }
    const watch = () => matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { const d = window.devicePixelRatio; this.box = { ...this.box, pw: Math.round(this.box.w * d), ph: Math.round(this.box.h * d) }; this.render(); watch(); }, { once: true });
    watch();
  }
  /** the step a dragged point snaps to: whole numbers unless you have zoomed in */
  get grain() { const s = this.F.sx; return s < 9 ? 5 : s < 90 ? 1 : s < 260 ? 0.5 : 0.1; }
  get F() { return new Frame(this.view, this.box.w || 1, this.box.h || 1); }

  /* ---------------- what is shown ---------------- */

  /** a new scene. animate: a line that changed moves from what it was; else it is just drawn.
   *  still: the change kept every solution, so a curve in two letters is where it was */
  show(next: Scene, animate: boolean, still = false) {
    const was = this.scene, sameKind = !!was && kindOf(was) === kindOf(next) && was.plan.axes.join() === next.plan.axes.join();
    const other = !was || was.id !== next.id || !sameKind;
    this.scene = next;
    // the same line again (the aim moved) while its picture is still on its way: it goes on
    if (was && !other && (this.shape || this.traced < 1) && key(was.main) === key(next.main)) return;
    if (!was || was.sig !== next.sig || other) this.work.stop();
    if (other) { this.pins = []; this.through = []; this.keys.end(); }
    if (next.mat) return this.showMatrix(next.mat, sameKind ? was!.mat : null, animate, other);
    if (next.venn) return this.showSets(next.venn, sameKind ? was!.venn : null, animate);
    if (next.trails?.length) return this.showTrails(next, sameKind ? was! : null, animate, other);
    // a plane among surfaces is looked at from a side that shows it, unless you turned the box yourself
    const side = next.plan.kind === 'space' ? this.sideOf(next) : EYE.yaw;
    if (other && next.plan.kind === 'space') this.eye = { ...EYE, yaw: side };
    const swing = !other && !this.moved && next.plan.kind === 'space' ? { from: this.eye.yaw, to: side } : null, turns = !!swing && Math.abs(swing.to - swing.from) > 1e-6;
    this.before.clear();
    this.shape = null; this.traced = 1;
    const of = animate && was?.plan.kind === 'area' && !was.mat && !was.venn && this.area ? [numberPicture(was.main) as Int, this.area] as [Int, Int] : null, ends = of && reshape(...of);
    if (of && ends) {
      const shape = this.shape = { of, ends, t: 0 };
      this.go(this.framed(next), RESHAPE);
      return this.play(RESHAPE, t => { shape.t = t * t * (3 - 2 * t); }, () => { if (this.shape === shape) this.shape = null; });
    }
    if (next.pair && (other || !was?.pair || key(was.pair.of) !== key(next.pair.of))) {
      this.fade = 1; this.at = null;
      if (other) this.view = this.framed(next) ?? HOME;
      return this.play(TRACE, t => { this.traced = t; });
    }
    if (animate && sameKind) for (const l of next.lines) {
      const old = was!.lines.find(o => o.id === l.id), shape = old && shapeOf(old, was!.plan);
      if (old && shape && key(old.eq) !== key(l.eq) && !(still && shape.k !== 'sides')) this.before.set(l.id, { shape, eq: old.eq, values: was!.values, t: 0 });
    }
    if (!sameKind) this.fade = 0;
    if (other || !this.holds(next)) this.go(this.framed(next));
    if (sameKind && !this.before.size && !turns) return this.render();
    this.play(turns ? MORPH * 1.6 : MORPH, t => { if (turns) this.eye.yaw = swing!.from + (swing!.to - swing!.from) * ease(t); for (const b of this.before.values()) b.t = ease(t); if (!sameKind) this.fade = ease(t); }, () => this.before.clear());
  }

  private raf = 0;
  private before = new Map<string, Before>();
  /** draws every frame for `len` ms; step sets what changes with t (0 to 1) */
  private play(len: number, step: (t: number) => void, end: () => void = () => {}) {
    cancelAnimationFrame(this.raf);
    const t0 = performance.now();
    const tick = () => {
      const t = Math.min(1, (performance.now() - t0) / len);
      step(t);
      if (t < 1) this.raf = requestAnimationFrame(tick); else end();
      this.render();
    };
    tick();
  }

  /* ---------------- the view ---------------- */

  private viewRaf = 0;
  private go(to: View | null, len = 340) {
    if (!to || !this.box.w) return;
    cancelAnimationFrame(this.viewRaf);
    const from = this.view, t0 = performance.now();
    if (from === to) return;
    const tick = () => {
      const t = Math.min(1, (performance.now() - t0) / len);
      this.view = t < 1 ? between(from, to, len > 340 ? t * t * (3 - 2 * t) : ease(t)) : to;
      this.render();
      if (t < 1) this.viewRaf = requestAnimationFrame(tick);
    };
    tick();
  }
  /** the view that shows what matters in this scene; null for a box or a diagram */
  private framed(s: Scene): View | null {
    if (s.venn || s.plan.kind === 'none' || is3d(s)) return null;
    const { kind } = s.plan;
    return fit(this.toFit(s), this.box.w, this.box.h, s.mat ? byColumn(s.mat) : !!s.trails?.length || kind === 'area' || kind === 'sum', !s.mat && kind === 'sum');
  }
  private toFit(s: Scene): Pt[] {
    if (s.mat || s.trails?.length) return spotsToFit(s, this.box.w, this.box.h);
    return this.work.keep(`fit ${s.lines.map(l => key(l.eq)).join()} ${JSON.stringify(s.values)} ${s.sig} ${this.box.w}|${this.box.h}`, () => spotsToFit(s, this.box.w, this.box.h));
  }
  /** after a step: are the points that matter still in view? (x² = 50 meets far above x² − 50 = 0) */
  private holds(s: Scene): boolean {
    if (this.moved || s.venn || s.mat || s.plan.kind !== 'plane' || is3d(s)) return true;
    const F = this.F, ps = this.toFit(s);
    return !ps.length || ps.some(([x, y]) => x > F.x0 && x < F.x1 && y > F.y0 && y < F.y1);
  }
  /** you moved the view yourself: steps leave it alone */
  private moved = false;

  zoom(f: number) {
    this.moved = true;
    if (is3d(this.scene)) return this.reach(f);
    this.go(zoomAt(this.F, this.box.w / 2, this.box.h / 2, f));
  }
  private reach(f: number) { this.eye.r = clamp(this.eye.r * f, 0.5, 1000); this.meshes.clear(); this.render(); }

  /** frame it again */
  reset() {
    this.moved = false;
    if (!is3d(this.scene)) return this.go(this.scene ? this.framed(this.scene) : HOME);
    const from = { ...this.eye }, to = this.scene!.mat ? this.eyeFor(this.scene!.mat) : { ...EYE, yaw: this.sideOf(this.scene!), ...(this.scene!.trails?.length ? { r: this.trailReach(this.scene!) } : {}) };
    this.meshes.clear();
    this.play(380, t => { const e = ease(t); this.eye = { yaw: from.yaw + (to.yaw - from.yaw) * e, pitch: from.pitch + (to.pitch - from.pitch) * e, r: to.r }; });
  }

  /* ---------------- the pointer ---------------- */

  private mouse: Pt | null = null;
  private pins: Spot[] = [];
  /** the points of a slope field whose solutions are drawn */
  private through: Pt[] = [];
  /** the scene last drawn: not yet the one shown while the graph is only opening */
  private onCanvas: Scene | null = null;
  drawn: Drawn = { spots: [], tracks: [], facts: new Map() };

  private watchPointer() {
    const { canvas } = this;
    let drag: { x: number; y: number; moved: boolean; pull: ReturnType<Graph['grabbed']>; axis?: 'x' | 'y' } | null = null;
    const here = (e: { clientX: number; clientY: number }): Pt => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !this.scene || this.scene.venn) return;
      const [px, py] = here(e), F = this.F;
      // Shift: the axis nearer the pointer stretches
      const axis = e.shiftKey && !is3d(this.scene) ? (Math.abs(py - clamp(F.Y(0), 0, F.H)) < Math.abs(px - clamp(F.X(0), 0, F.W)) ? 'x' : 'y') : undefined;
      drag = { x: e.clientX, y: e.clientY, moved: false, pull: axis ? null : this.grabbed(px, py), axis };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      const [px, py] = this.mouse = here(e);
      if (!drag) { this.look(px, py); this.render(); return this.reached(); }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) <= 3) return;
      drag.moved = true; drag.x = e.clientX; drag.y = e.clientY;
      canvas.style.cursor = drag.pull?.what === 'bound' ? 'ew-resize' : 'grabbing';
      const F = this.F;
      if (drag.pull?.what === 'along') return this.host.pull('along', drag.pull.i, [this.valueNear(drag.pull.i, px, py), 0], false);
      if (drag.pull) return this.host.pull(drag.pull.what, drag.pull.i, [F.ux(px), F.uy(py)], false);
      cancelAnimationFrame(this.viewRaf);
      this.moved = true;
      if (is3d(this.scene)) { this.eye.yaw -= dx * 0.008; this.eye.pitch = clamp(this.eye.pitch + dy * 0.008, -1.45, 1.45); }
      else if (drag.axis) this.view = zoomAt(F, F.X(0), F.Y(0), Math.exp((drag.axis === 'x' ? -dx : dy) * 0.008), drag.axis);
      else this.view = { ...this.view, cx: this.view.cx - dx / F.sx, cy: this.view.cy + dy / F.sy };
      this.render();
    });
    const up = (e: PointerEvent) => {
      if (!drag) return;
      const { moved, pull } = drag, [px, py] = here(e);
      drag = null;
      canvas.style.cursor = '';
      if (pull?.what === 'along') { if (moved) this.host.pull('along', pull.i, [this.valueNear(pull.i, px, py), 0], true); }
      else if (pull && moved) this.host.pull(pull.what, pull.i, [this.F.ux(px), this.F.uy(py)], true);
      else if (!moved && e.type === 'pointerup') this.click(px, py);
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointerleave', () => { this.mouse = null; this.look(-99, -99); this.render(); });
    canvas.addEventListener('wheel', e => {
      if (!this.scene || this.scene.venn) return;
      e.preventDefault();
      this.moved = true;
      // a pinch on a trackpad comes as a small wheel with Ctrl held
      const f = Math.exp(clamp(e.deltaY || e.deltaX, -120, 120) * (e.ctrlKey ? 0.01 : 0.0018));
      if (is3d(this.scene)) return this.reach(f);
      cancelAnimationFrame(this.viewRaf);
      this.view = zoomAt(this.F, ...here(e), f, e.shiftKey ? 'x' : e.altKey ? 'y' : undefined);
      this.render();
    }, { passive: false });
    canvas.addEventListener('dblclick', () => this.reset());
  }

  /** the integral whose area is drawn */
  private get area(): Int | null { const s = this.scene, n = s && s.plan.kind === 'area' && !s.mat && !s.venn ? numberPicture(s.main) : null; return n?.k === 'int' ? n : null; }
  /** where a dragged end goes: whole numbers, closer in when zoomed in; parts of π along an angle */
  snapped(x: number): number {
    const s = this.scene, step = s && anAngle(s, s.plan.axes[0]) ? Math.PI / 12 : this.grain;
    return +(Math.round(x / step) * step).toFixed(12);
  }

  /** the row, the arrow or the end of an area under the pointer, which a drag would move */
  private grabbed(px: number, py: number): { what: Pull; i: number } | null {
    const M = this.scene?.mat, area = this.area, on = this.scene?.trails?.findIndex(T => T.k === 'path' && this.offPoint(T, px, py) < 16) ?? -1;
    if (on >= 0) return { what: 'along', i: on };
    if (area && !this.shape) { const i = endAt(area, this.F, px, py); return i < 0 ? null : { what: 'bound', i }; }
    if (!M || inSpace(M)) return null;
    const i = byColumn(M) ? tipAt(M.rows, this.F, px, py) : rowAt(M.rows, this.F, px, py);
    return i < 0 ? null : { what: byColumn(M) ? 'column' : 'row', i };
  }
  private hold = -1;
  private get held() { return this.keys.held >= 0 ? this.keys.held : this.hold; }
  private look(px: number, py: number) {
    const g = this.grabbed(px, py);
    this.hold = g?.i ?? -1;
    this.canvas.style.cursor = g ? (g.what === 'bound' ? 'ew-resize' : 'move') : this.scene?.venn ? 'default' : '';
    if (this.scene?.mat) this.host.over(g ? `${g.what}${g.i}` : null);
  }
  private near(px: number, py: number): Spot | null {
    const F = this.F;
    return this.drawn.spots.map(s => ({ s, d: Math.hypot(F.X(s.x) - px, F.Y(s.y) - py) })).filter(o => o.d < 14).sort((a, b) => a.d - b.d)[0]?.s ?? null;
  }
  private click(px: number, py: number) {
    const F = this.F, same = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(F.X(a.x) - F.X(b.x), F.Y(a.y) - F.Y(b.y)) < 14;
    if (this.flows) {
      const p = { x: F.ux(px), y: F.uy(py) }, i = this.through.findIndex(([x, y]) => same(p, { x, y }));
      // near a grid crossing, that crossing: y(0) = 1 is what one means
      const snap = (v: number, s: number) => { const r = Math.round(v * 2) / 2; return Math.abs(r - v) * s < 9 ? r : Math.round(v * 100) / 100; };
      if (i >= 0) this.through.splice(i, 1); else return this.start([snap(p.x, F.sx), snap(p.y, F.sy)]);
      return this.render();
    }
    const s = this.near(px, py);
    // on a path: its point comes here
    const along = this.scene?.trails?.map((T, i) => ({ i, T, ...(T.k === 'path' ? valueAt(T, this.spot, px, py, false) : { t: 0, d: 99 }) })).filter(o => o.d < 20).sort((a, b) => a.d - b.d)[0];
    if (along) return this.host.pull('along', along.i, [along.t, 0], true);
    if (!s) {
      // on a curve, away from the points worth a look: you stand there
      const i = this.drawn.tracks.map((t, i) => ({ i, p: t.at(px, py) })).filter((o): o is { i: number; p: Pt } => !!o.p && Math.hypot(F.X(o.p[0]) - px, F.Y(o.p[1]) - py) < 24).sort((a, b) => Math.hypot(F.X(a.p[0]) - px, F.Y(a.p[1]) - py) - Math.hypot(F.X(b.p[0]) - px, F.Y(b.p[1]) - py))[0];
      return i && !this.scene?.pair ? this.host.stand(i.i, i.p) : undefined;
    }
    const at = this.pins.findIndex(p => same(p, s));
    if (at >= 0) this.pins.splice(at, 1); else this.pins.push(s);
    this.render();
  }

  /** the point worth a look the pointer is at: it clicks in once, as you come to it */
  private met = '';
  private reached() {
    const s = this.mouse && !is3d(this.scene) ? this.near(...this.mouse) : null, now = s ? `${s.line} ${s.x} ${s.y}` : '';
    if (s && now !== this.met) this.felt([s.x, s.y], true);
    this.met = now;
  }

  /* ---------------- the keys ---------------- */

  /** where the keys stand on it (Shift + V) */
  readonly keys = new Stand(this);
  /** once nothing is on its way to somewhere else: a curve half way between two has no points to stand on */
  settled(fn: () => void, frames = 90) { if (frames && (this.before.size || this.fade < 1 || this.shape || this.turning || this.onCanvas !== this.scene)) requestAnimationFrame(() => this.settled(fn, frames - 1)); else fn(); }
  get flat() { const s = this.scene; return !!s && !s.venn && !is3d(s) && (!!s.mat || s.plan.kind !== 'none'); }
  /** where it is on screen */
  get place() { return this.canvas.getBoundingClientRect(); }
  get foot(): Foot | null { return this.keys.foot; }
  stepOf(axis: 0 | 1): number {
    const s = this.scene, turn = s && !s.mat && anAngle(s, axis ? plane(s.plan.axes)[1] : s.plan.axes[0]);
    return turn ? [1, 2, 3, 6, 12].map(k => k * Math.PI / 12).find(x => x * this.F.sx >= 22) ?? Math.PI : this.grain;
  }
  get pairAt() { return this.at; }
  /** (moved while the answer is still being drawn, it is all there) */
  set pairAt(x: number | null) { if (this.traced < 1) { cancelAnimationFrame(this.raf); this.traced = 1; } this.at = x; }
  reveal([x, y]: Pt) {
    const { F } = this, px = F.X(x), py = F.Y(y), mx = Math.min(70, F.W * 0.2), my = Math.min(50, F.H * 0.2), dx = px - clamp(px, mx, F.W - mx), dy = py - clamp(py, my, F.H - my);
    if (!dx && !dy) return;
    this.moved = true;
    this.go({ ...this.view, cx: this.view.cx + dx / F.sx, cy: this.view.cy - dy / F.sy }, 200);
  }
  /** the box turns this much more, from wherever it is on its way */
  private facing: { yaw: number; pitch: number } | null = null;
  turn(yaw: number, pitch: number) {
    const from = { ...this.eye }, to = this.facing = { yaw: (this.facing?.yaw ?? from.yaw) + yaw, pitch: clamp((this.facing?.pitch ?? from.pitch) + pitch, -1.45, 1.45) };
    this.moved = true;
    this.play(180, t => { const e = ease(t); this.eye = { ...from, yaw: from.yaw + (to.yaw - from.yaw) * e, pitch: from.pitch + (to.pitch - from.pitch) * e }; }, () => { this.facing = null; });
  }
  pull(what: Pull, i: number, to: Pt) { this.host.pull(what, i, to, false); }
  /** (the way through it runs out from there) */
  start(p: Pt) {
    const i = this.through.findIndex(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-9);
    if (i >= 0) { this.through.splice(i, 1); return this.render(); }
    this.through.push(p);
    this.play(620, t => { this.sown = t * t * (3 - 2 * t); }, () => { this.sown = 1; });
  }
  felt([x]: Pt, landed: boolean) { const r = this.canvas.getBoundingClientRect(); this.host.felt(r.left + (is3d(this.scene) ? r.width / 2 : clamp(this.F.X(x), 0, r.width)), landed); }

  /* ---------------- drawing ---------------- */

  private grids: { key: string; img: HTMLCanvasElement } | null = null;
  /** the grid and its numbers stay the same from frame to frame while the view stands still: drawn
   *  once on a canvas of their own and copied in */
  private grid(pen: Pen, names: [string, string], angle: [boolean, boolean]) {
    if (pen.ground(names, angle)) return;
    const { F } = pen, { pw, ph } = this.box, k = [F.key, pw, ph, angle, themeKey()].join('|');
    if (this.grids?.key !== k) {
      const img = this.grids?.img ?? document.createElement('canvas');
      img.width = pw; img.height = ph;
      const g = img.getContext('2d')!;
      g.setTransform(pw / F.W, 0, 0, ph / F.H, 0, 0);
      drawGrid(g, F, angle);
      this.grids = { key: k, img };
    }
    const { c } = this;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.grids.img, 0, 0); c.restore();
    nameAxes(pen, names);
  }

  render() {
    const s = this.scene, { w: W, h: H, pw, ph } = this.box, { canvas, c } = this;
    if (!s || !W || !H) return;
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    c.setTransform(pw / W, 0, 0, ph / H, 0, 0);
    c.clearRect(0, 0, W, H);
    const F = this.F, pen = new Pen(c, F, this.fade);
    this.drawn = s.mat ? this.drawMatrix(s.mat, pen) : s.venn ? this.drawSets(s.venn) : this.drawPlan(s, pen);
    if (!is3d(s) && !s.venn) this.drawPointer(pen, s);
    this.keys.draw(pen);
    this.onCanvas = s;
    pen.flush();
    this.host.said(this.drawn.facts, s.mat || s.venn ? '' : s.plan.why ?? '');
  }

  /** the picture as it stands, as LaTeX. Null for one with nothing flat to draw */
  figure(): string | null {
    const s = this.scene;
    if (!s || !this.flat || !this.box.w) return null;
    const pen = new Sketch(this.c, this.F);
    if (s.mat) this.drawMatrix(s.mat, pen); else this.drawPlan(s, pen);
    this.drawPins(pen);
    pen.flush();
    return figureTex(pen);
  }

  private drawPlan(s: Scene, pen: Pen): Drawn {
    const { plan } = s, { F } = pen, out: Drawn = { spots: [], tracks: [], facts: new Map() };
    if (plan.kind === 'space') return this.drawSurfaces(s, pen);
    if (s.trails?.length) return this.drawTrails(s, pen);
    const slopes = plan.kind === 'slopes', [h, v] = plane(plan.axes);
    // the up axis has a name only when a line uses it as a letter
    const named = plan.axes.length > 1 || s.lines.some(l => l.own && !l.main && has(l.eq, v));
    this.grid(pen, [h, named ? v : ''], [anAngle(s, h), named && anAngle(s, v)]);
    if (plan.kind === 'none') return out;
    const pic = numberPicture(s.main);
    if (plan.kind === 'area' && pic?.k === 'int') return this.shape ? this.drawShape(pen, pic, s.lines[0]?.id ?? '') : drawArea(pen, this.work, pic, s.lines[0]?.id ?? '', this.held);
    if (plan.kind === 'limit' && pic?.k === 'lim') return drawLimit(pen, this.work, pic, s.lines[0]?.id ?? '');
    if (plan.kind === 'sum' && pic?.k === 'sum') return drawSum(pen, pic, s.lines[0]?.id ?? '');
    if (slopes) {
      const foot = this.foot, over: Pt[] = foot?.k === 'field' ? [foot.at] : this.mouse ? [[F.ux(this.mouse[0]), F.uy(this.mouse[1])]] : [];
      drawSlopes(pen, s.main, plan.axes, s.values, [...this.through, ...over], false, over.length ? 1 : this.sown);
      out.facts.set(s.lines[0]?.id ?? '', this.through.length ? `through ${this.through.map(point).join(', ')}` : 'click a point for the solution through it');
      return out;
    }
    if (s.field) drawSlopes(pen, s.field.eq, s.field.axes, s.values, [], true);
    const all = (lines: Line[]) => drawPlane({ pen, plan, lines, values: s.values, work: this.work, sig: s.sig, hot: this.hot, apart: !!s.field, before: id => this.before.get(id) ?? null });
    return s.pair ? this.drawTwo(s, s.pair, pen, all) : all(s.lines);
  }

  /* ---------------- a curve and its slope, an area and its shape ---------------- */

  /** where the point stands between visits of the pointer, and how much of the answer has been traced */
  private at: number | null = null;
  private traced = 1;
  private drawTwo(s: Scene, p: Pair, pen: Pen, draw: (lines: Line[]) => Drawn): Drawn {
    const { F, c } = pen, main = s.lines.find(l => l.main), rest = s.lines.filter(l => l !== main), out = draw(rest);
    // coming up, the point runs along the curve and its slope (or the area) draws the answer behind it
    const f = compile(p.of, [p.v], s.values), g = main ? compile(main.eq.lhs, [p.v], s.values) : f;
    if (this.at === null || this.traced < 1) this.at = this.work.keep(`rest ${key(p.of)} ${s.sig} ${F.key}`, () => restAt(p, F, f, g));
    const run = clamp(this.traced / 0.8, 0, 1), [lo, hi] = this.traced < 1 ? this.work.keep(`run ${key(p.of)} ${s.sig} ${F.key}`, () => inView(F, f, g)) : [0, 0];
    const sweep = lo + (hi - lo) * (run * run * (3 - 2 * run)), home = clamp((this.traced - 0.8) / 0.2, 0, 1);
    if (this.mouse && this.traced >= 1) this.at = this.nearSpot(out, F.ux(this.mouse[0]));
    const x = this.traced < 0.8 ? sweep : sweep + (this.at - sweep) * ease(home);
    if (main) {
      c.save(); c.beginPath(); c.rect(0, 0, this.traced < 0.8 ? F.X(sweep) : F.W, F.H); c.clip();
      const found = draw([main]);
      c.restore();
      out.spots.push(...found.spots); out.tracks.push(...found.tracks);
      const says = drawPair(pen, p, x, f, g, [hue(main.hue + 1), hue(main.hue)]);
      if (says) out.facts.set(main.id, says);
    }
    return out;
  }
  /** by a peak or a zero the point goes to it; elsewhere to a round number a few pixels away */
  private nearSpot(d: Drawn, x: number): number {
    const { F } = this, s = d.spots.map(q => q.x).sort((a, b) => Math.abs(a - x) - Math.abs(b - x))[0], step = niceStep(4 / F.sx);
    return s !== undefined && Math.abs(s - x) * F.sx < 8 ? s : +(Math.round(x / step) * step).toFixed(9);
  }

  /** an area on its way to the shape a substitution gives it */
  private shape: { of: [Int, Int]; ends: [Outline, Outline]; t: number } | null = null;
  private drawShape(pen: Pen, n: Int, line: string): Drawn {
    const { of, ends, t } = this.shape!;
    drawReshaped(pen, this.work, of, ends, t);
    return { spots: [], tracks: [], facts: new Map([[line, `area ${worth(evaluate(n, {}))}`]]) };
  }

  /** the points you clicked keep their labels */
  private drawPins(pen: Pen) {
    const { F } = pen;
    for (const p of this.pins) {
      // a pinned point goes where its curve takes it
      const now = this.drawn.spots.filter(q => q.line === p.line).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      if (!now) continue;
      Object.assign(p, now);
      pen.dot(F.X(now.x), F.Y(now.y), css('--ink'));
      pen.tag(F.X(now.x), F.Y(now.y), now.text, css('--ink'), true);
    }
  }
  private drawPointer(pen: Pen, s: Scene) {
    const { F } = pen;
    this.drawPins(pen);
    if (!this.mouse || this.flows || s.pair || this.shape || this.canvas.style.cursor === 'grabbing') return;
    const [px, py] = this.mouse, spot = this.near(px, py);
    const run = this.drawn.tracks.map(t => ({ t, p: t.at(px, py) })).filter((o): o is { t: typeof o.t; p: Pt } => !!o.p).map(o => ({ ...o, d: Math.hypot(F.X(o.p[0]) - px, F.Y(o.p[1]) - py) })).sort((a, b) => a.d - b.d)[0];
    const on = spot || (run && run.d < 24);
    // the points worth a look show on the curve you are on
    for (const q of this.drawn.spots) if (on && q.line === (spot?.line ?? run?.t.line)) pen.dot(F.X(q.x), F.Y(q.y), css('--faint'), { r: 4 });
    if (spot) { pen.dot(F.X(spot.x), F.Y(spot.y), css('--ink')); pen.tag(F.X(spot.x), F.Y(spot.y), spot.text, css('--ink'), true); }
    else if (on) { pen.dot(F.X(run.p[0]), F.Y(run.p[1]), run.t.color, { ring: true }); pen.tag(F.X(run.p[0]), F.Y(run.p[1]), `(${say(+run.p[0].toPrecision(4))}, ${say(+run.p[1].toPrecision(4))})`, css('--ink'), true); }
    if (!s.mat) this.host.over(on ? spot?.line ?? run.t.line : null);
  }

  /* ---------------- three letters ---------------- */

  private meshes = new Map<string, Face[]>();
  /** a line's surface, made once for these values and this box; its name among the meshes */
  private mesh(l: Scene['lines'][number], s: Scene): string {
    const e = l.main ? asSurface(l.eq, s.plan.axes) : l.eq, k = `${key(e)} ${s.plan.axes} ${JSON.stringify(s.values)} ${s.sig} ${this.eye.r}`;
    if (!this.meshes.has(k)) this.meshes.set(k, surface(e, s.plan.axes, s.values, this.eye.r));
    return k;
  }
  /** where to stand for this scene: a plane beside another surface is not seen edge on */
  private sideOf(s: Scene): number {
    return s.lines.length < 2 || s.trails?.length ? EYE.yaw : facing(s.lines.map(l => flatWay(this.meshes.get(this.mesh(l, s))!)).filter((n): n is number[] => !!n));
  }
  private drawSurfaces(s: Scene, pen: Pen): Drawn {
    const { axes } = s.plan, trails = s.trails ?? [], many = s.lines.length + trails.length > 1, faces: Face[] = [], used = new Set<string>();
    for (const l of s.lines) {
      const k = this.mesh(l, s);
      used.add(k);
      const col = many ? mix(rgb(hue(l.hue)), [255, 255, 255], 0.12) : undefined;
      for (const f of this.meshes.get(k)!) faces.push(col ? { ...f, c: col } : f);
    }
    for (const T of trails) if (T.k === 'sheet') {
      const k = `${this.movedBy(T).key} ${this.eye.r}`, col = trails.length + s.lines.length > 1 ? mix(rgb(hue(T.hue)), [255, 255, 255], 0.12) : undefined;
      used.add(k);
      if (!this.meshes.has(k)) this.meshes.set(k, sheetFaces(T, this.movedBy(T), this.eye.r));
      for (const f of this.meshes.get(k)!) faces.push(col ? { ...f, c: col } : f);
    }
    for (const k of [...this.meshes.keys()]) if (!used.has(k)) this.meshes.delete(k);
    // where a plane touches a surface, seen through it
    const touch = s.lines.flatMap((l, i) => s.lines.slice(i + 1).flatMap(o => touching(asSurface(l.eq, axes), asSurface(o.eq, axes), axes, s.values, this.eye.r)));
    const facts = new Map(faces.length || trails.length ? [] : [[s.lines[0]?.id ?? '', 'none of it is in view']]);
    drawSpace(this.c, this.box.w, this.box.h, this.eye, axes, faces, this.fade, at => {
      const spot = this.spot = (p: number[]): Pt => { const q = at(p as P3); return [q.x, q.y]; }, box: Box = { R: this.eye.r, depth: p => at(p as P3).d };
      for (const T of trails) if (T.k === 'field') drawField3(pen, spot, T, this.movedBy(T), box);
      this.paths(s, pen, spot, facts, box);
      for (const P of touch) { const q = at(P); this.c.beginPath(); this.c.arc(q.x, q.y, 4.5, 0, 7); this.c.fillStyle = css('--ink'); this.c.fill(); this.c.strokeStyle = css('--desk'); this.c.lineWidth = 2; this.c.stroke(); }
    });
    return { spots: [], tracks: [], facts };
  }

  /* ---------------- vectors with letters in them ---------------- */

  /** where a point of the picture is on the canvas, as last drawn */
  private spot: (p: number[]) => Pt = () => [-99, -99];
  /** how much of the last way let go in a field is there */
  private sown = 1;
  /** the stage's path as it was, on its way to what it is now */
  private past: { run: number[][]; k: number } | null = null;
  /** a click starts something here that is carried along (a solution of y′ = …, a way through a field) */
  private get flows() { const s = this.scene; return !!s && !s.mat && !s.venn && (s.plan.kind === 'slopes' || (!is3d(s) && s.trails?.[0]?.k === 'field')); }

  private movers = new Map<string, Mover & { key: string }>();
  private movedBy(T: Shown): Mover & { key: string } {
    const k = `${T.k} ${key(T.of)} ${T.vs} ${T.sum ? `${key(T.sum.of)} ${T.sum.start}` : ''} ${JSON.stringify(T.given)} ${this.scene?.sig}`;
    if (this.movers.size > 24) this.movers.clear();
    if (!this.movers.has(k)) this.movers.set(k, { ...mover(T, T.given), key: k });
    return this.movers.get(k)!;
  }
  private trailReach(s: Scene): number {
    const far = s.trails!.flatMap(T => trailSpots(T).flat()).filter(Number.isFinite).map(Math.abs);
    return Math.max(1, Math.ceil(Math.max(...far) * 1.08), ...(s.lines.length ? [EYE.r] : []));
  }
  /** a path comes up drawn by its own point, which then goes to where its letter stands; a step of the work carries
   *  each of its points to the new one */
  private showTrails(next: Scene, was: Scene | null, animate: boolean, other: boolean) {
    const T = next.trails![0], old = was?.trails?.[0], kin = !other && old?.k === T.k && old.size === T.size, same = kin && key(old.of) === key(T.of);
    this.past = null;
    if (same) return this.render();
    if (is3d(next)) { if (other || !this.moved) this.eye = { ...(other ? { ...EYE } : this.eye), r: this.trailReach(next) }; } else if (other || !this.moved) this.go(this.framed(next));
    if (kin && T.k === 'path') {
      if (!animate) return this.render();
      const run = runOf(old, this.movedBy(old));
      this.traced = 1;
      return this.play(MORPH * 1.4, t => { this.past = { run, k: ease(t) }; }, () => { this.past = null; });
    }
    if (!was) this.fade = 0;
    this.traced = T.k === 'path' ? 0 : 1;
    this.play(T.k === 'path' ? 1500 : MORPH, t => { if (T.k === 'path') this.traced = t; this.fade = Math.max(this.fade, Math.min(1, t * (T.k === 'path' ? 5 : 1))); });
  }
  private paths(s: Scene, pen: Pen, spot: (p: number[]) => Pt, facts: Map<string, string>, box?: Box) {
    s.trails?.forEach((T, i) => {
      if (T.k !== 'path') return;
      const m = this.movedBy(T);
      drawPath(pen, spot, T, m, i ? 1 : this.traced, i ? null : this.past, box);
      facts.set(T.id, pathFact(T, m));
    });
  }
  private drawTrails(s: Scene, pen: Pen): Drawn {
    const { F } = pen, spot = this.spot = ([x, y]: number[]): Pt => [F.X(x), F.Y(y)], fields = s.trails!.filter(T => T.k === 'field');
    this.grid(pen, [s.plan.axes[0], s.plan.axes[1]], [false, false]);
    const foot = this.foot, over: Pt[] = foot?.k === 'field' ? [foot.at] : this.mouse && this.flows ? [[F.ux(this.mouse[0]), F.uy(this.mouse[1])]] : [];
    for (const T of fields) {
      const m = this.movedBy(T), first = T === fields[0], levels = T.from ? this.work.keep(`levels ${key(T.from)} ${m.key} ${F.key}`, () => levelsOf(T.from!, T.vs, T.given, F)) : [];
      drawField(pen, T, m, levels, first ? [...this.through, ...over] : [], over.length ? 1 : this.sown);
    }
    const out: Drawn = s.lines.length ? drawPlane({ pen, plan: s.plan, lines: s.lines, values: s.values, work: this.work, sig: s.sig, hot: this.hot, apart: true, before: id => this.before.get(id) ?? null }) : { spots: [], tracks: [], facts: new Map() };
    for (const T of fields) {
      // (behind a path: what it does where the path's point stands)
      const on = s.trails![0], p = over[0] ?? (on.k === 'path' ? this.movedBy(on).at(on.t) : undefined), v = p && this.movedBy(T).at(...p).map(x => +x.toPrecision(3));
      out.facts.set(T.id, v?.every(Number.isFinite) ? `⟨${v.map(say).join(', ')}⟩ here` : this.through.length ? `the way from ${this.through.map(point).join(', ')}` : 'click a point for the way through it');
    }
    this.paths(s, pen, spot, out.facts);
    return out;
  }
  /** how far this place is from the point that stands on a path */
  private offPoint(T: Shown, px: number, py: number): number { const [x, y] = this.spot(this.movedBy(T).at(T.t)); return Math.hypot(x - px, y - py); }
  private valueNear(i: number, px: number, py: number): number { return valueAt(this.scene!.trails![i], this.spot, px, py).t; }

  /* ---------------- a matrix ---------------- */

  private turning: { rows: number[][]; by?: number[][]; t: number } | null = null;
  /** how much of what the vectors make is there (0 to 1); and, once it is worked out, the vectors it was made of on their way back */
  private grown = 1;
  private folding: { rows: number[][]; t: number } | null = null;
  private get rows() { const m = this.scene!.mat!, { turning: T } = this; return !T ? m.rows : T.by ? swing(T.by, T.t, T.rows) : blend(T.rows, m.rows, T.t, byColumn(m)); }

  /** a step of a matrix: from the picture there was, turning about the solution */
  private showMatrix(m: MatPic, was: MatPic | null, animate: boolean, other: boolean) {
    // another problem's matrix isn't this one on its way (one let go of a drag is the same picture)
    const kin = !!was && !(other && String(was.rows) !== String(m.rows)) && was.kind === m.kind && was.rows.length === m.rows.length && was.rows[0].length === m.rows[0].length, plain = byColumn(m) && !kin;
    // typed fresh: the unit arrows (and the grid or the cube they make) go where the matrix sends them,
    // and vectors grow from the middle
    const from = kin && animate ? was!.rows : plain ? m.rows.map((r, i) => r.map((_, j) => (m.kind !== 'arrows' && i === j ? 1 : 0))) : null;
    // the sum worked out: its arrow is the one there already, and what it was made of folds away
    const tip = !kin && !other && animate && was && inSpace(was) === inSpace(m) && m.kind === 'arrows' && m.rows[0].length === 1 ? madeTip(was) : null, done = !!tip && m.rows.every(([x], i) => Math.abs(x - tip[i]) < 1e-9);
    this.grown = 1; this.folding = null; this.turning = null;
    if (done) {
      this.folding = { rows: was!.rows, t: 0 };
      return this.play(480, t => { if (this.folding) this.folding.t = t * t * (3 - 2 * t); }, () => { this.folding = null; });
    }
    if (inSpace(m)) { if (other || !kin) this.eye = this.eyeFor(m); } else if (other) this.go(this.framed(this.scene!));
    this.turning = from ? { rows: from, t: 0 } : null;
    if (!kin) this.fade = 0;
    if (!from && kin) return this.render();
    if (plain && m.kind !== 'arrows') {
      // what it does to the unit arrows, a product one factor after the other
      const acts = m.acts ?? [m.rows], n = acts.length, at = acts.reduce<number[][][]>((ps, f) => [...ps, times(f, ps[ps.length - 1])], [from!]);
      return this.play(n > 1 ? 720 * n : 700, t => { const i = Math.min(n - 1, Math.floor(t * n)), u = Math.min(1, (t * n - i) * (n > 1 ? 1.15 : 1)); this.turning = { rows: at[i], by: acts[i], t: u * u * (3 - 2 * u) }; this.fade = Math.max(this.fade, Math.min(1, t * 2 * n)); }, () => { this.turning = null; });
    }
    // then what they make, once they are there to make it
    if (plain && m.made) {
      this.grown = 0;
      const S = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
      return this.play(1150, t => { if (this.turning) this.turning.t = S(t / 0.55); this.grown = S((t - 0.45) / 0.55); this.fade = Math.max(this.fade, Math.min(1, t * 3)); }, () => { this.turning = null; this.grown = 1; });
    }
    this.play(plain ? 700 : 520, t => { if (this.turning) this.turning.t = t * t * (3 - 2 * t); this.fade = Math.max(this.fade, Math.min(1, t * 2)); }, () => { this.turning = null; });
  }
  /** where to stand for a picture in space: far enough for the solution or the arrows, and no plane edge on */
  private eyeFor(m: MatPic): Eye {
    const far = m.kind === 'solid' ? blockCorners(m.rows).flat() : m.kind === 'arrows' ? [...m.rows.flat(), ...madeTip(m) ?? []] : m.at ?? [0], r = Math.ceil(Math.max(...far.map(Math.abs)) * (byColumn(m) ? 1.15 : 1.6));
    return { ...EYE, yaw: facing(m.kind === 'planes' ? m.rows : m.kind === 'solid' ? blockFaces(m.rows, 1).map(f => f.n) : m.made ? madeFaces(m.made, m.rows, 1, 1).map(f => f.n) : []), r: byColumn(m) ? Math.max(1, r) : Math.max(EYE.r, r) };
  }

  /** the vectors, what they make, and what the one there now was made of */
  private arrows(m: MatPic, rows: number[][], pen: Pen, spot: (p: number[]) => Pt, hot: number) {
    const O = rows.map(() => 0), { folding: G } = this, tip = madeTip(m);
    if (G) G.rows[0].forEach((_, j) => pen.arrow(spot(O), spot(column(G.rows, j).map(x => x * (1 - G.t))), hue(j)));
    const from = G ? rgb(hue(G.rows[0].length)) : null;
    rows[0].forEach((_, j) => pen.arrow(spot(O), spot(column(rows, j)), from ? `rgb(${mix(from, rgb(hue(j)), G!.t).map(Math.round)})` : hue(j), hot === j));
    if (m.made) drawMade(m.made, rows, pen, spot, this.grown, tip ? point(tip) : undefined);
  }

  private drawMatrix(m: MatPic, pen: Pen): Drawn {
    const { rows } = this, facts = new Map([['matrix', matrixFact(m, m.kind === 'map' ? worthShort : say)]]);
    if (inSpace(m) && byColumn(m)) {
      const hot = this.hot?.startsWith('column') ? +this.hot.slice(6) : -1, col = mix(rgb(hue(3)), [255, 255, 255], 0.12);
      drawSpace(this.c, this.box.w, this.box.h, this.eye, m.names, (m.kind === 'solid' ? blockFaces(rows) : m.made ? madeFaces(m.made, rows, this.grown) : []).map((f): Face => ({ ...f, c: col })), this.fade, at => {
        const spot = (p: number[]): Pt => { const q = at(p as P3); return [q.x, q.y]; };
        this.arrows(m, rows, pen, spot, hot);
        if (m.on) pen.arrow(spot([0, 0, 0]), spot(sent(rows, m.on)), css('--ink'));
      });
      return { spots: [], tracks: [], facts };
    }
    if (m.kind === 'planes') {
      const hot = this.hot?.startsWith('row') ? +this.hot.slice(3) : -1, R = this.eye.r;
      const faces = rows.flatMap((r, i): Face[] => { const col = mix(rgb(hue(i)), [255, 255, 255], i === hot ? 0.35 : 0.12); return planeFaces(r, R).map(p => ({ p, n: r.slice(0, 3), c: col })); });
      drawSpace(this.c, this.box.w, this.box.h, this.eye, m.names, faces, this.fade, at => {
        for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { const l = crossLine(rows[i], rows[j], R); if (l) pen.pieces([l.map((p): Pt => { const q = at(p); return [q.x, q.y]; })], css('--ink'), { width: 1.5, alpha: 0.75 }); }
        if (!m.at) return;
        const q = at(m.at as P3);
        pen.dot(q.x, q.y, css('--ink'), { r: 5 });
        pen.tag(q.x, q.y, point(m.at), css('--ink'), true);
      });
      return { spots: [], tracks: [], facts };
    }
    const hot = this.held >= 0 ? this.held : this.hot ? +this.hot.replace(/\D/g, '') : -1;
    this.grid(pen, [m.names[0], m.names[1]], [false, false]);
    if (m.kind === 'map') { drawMap(rows, pen, hot); if (m.on) { const [x, y] = sent(rows, m.on), { F } = pen; pen.arrow([F.X(0), F.Y(0)], [F.X(x), F.Y(y)], css('--ink')); if (!this.turning) pen.tag(F.X(x), F.Y(y), point([x, y])); } } else if (m.kind === 'arrows') this.arrows(m, rows, pen, ([x, y]) => [pen.F.X(x), pen.F.Y(y)], hot); else drawLines(m, rows, pen, hot);
    return { spots: [], tracks: [], facts };
  }

  /* ---------------- sets ---------------- */

  /** how full each region is */
  private poured: { fill: number[]; odd: number[] } | null = null;
  private showSets(v: VennPic, was: VennPic | null, animate: boolean) {
    const kin = !!was && was.letters.join() === v.letters.join(), n = v.letters.length, zero = bitsOf(0, n);
    const from = kin && this.poured ? this.poured : { fill: zero, odd: zero }, to = { fill: bitsOf(v.shade, n), odd: bitsOf(v.odd, n) };
    const still = kin && !animate && [...from.fill, ...from.odd].every((x, i) => x === [...to.fill, ...to.odd][i]);
    const mixAll = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
    if (!kin) this.fade = 0;
    this.play(still ? 1 : 340, t => { const s = ease(t); this.poured = { fill: mixAll(from.fill, to.fill, s), odd: mixAll(from.odd, to.odd, s) }; this.fade = Math.max(this.fade, Math.min(1, t * 2)); });
  }
  private drawSets(v: VennPic): Drawn {
    const { fill, odd } = this.poured ?? { fill: bitsOf(v.shade, v.letters.length), odd: bitsOf(v.odd, v.letters.length) };
    if (v.letters.length) drawVenn(this.c, v, this.box.w, this.box.h, fill, odd, { a: hue(v.odd ? 1 : 0), ink: css('--ink'), muted: css('--muted'), odd: css('--amber'), font: css('--math-font') }, this.fade);
    return { spots: [], tracks: [], facts: new Map(v.fact ? [['sets', v.fact]] : []) };
  }
}

const worthShort = (n: number) => { const t = worth(n); return t.length > 18 ? say(n) : t; };
const kindOf = (s: Scene) => (s.mat ? s.mat.kind : s.venn ? 'sets' : s.trails?.length ? `${s.trails[0].k} ${s.trails[0].size}` : s.plan.kind);
export const is3d = (s: Scene | null) => !!s && !s.venn && (s.mat ? inSpace(s.mat) : s.plan.kind === 'space');
const has = (e: Eq, v: string) => { let f = false; walk(e, n => { if (n.k === 'sym' && n.name === v) f = true; }); return f; };
/** is this letter an angle here: inside a sine, a cosine or a tangent by itself (sin x, cos 2x, not sin x²) */
function anAngle(s: Scene, v: string): boolean {
  let yes = false, no = false;
  for (const l of s.lines) walk(l.eq, n => { if (n.k !== 'fn') return; const t = ['sin', 'cos', 'tan'].includes(n.name); if (t && (n.arg.k === 'sym' ? n.arg.name === v : n.arg.k === 'mul' && n.arg.factors.every(f => f.k === 'num' || (f.k === 'sym' && f.name === v)) && has(n as unknown as Eq, v))) yes = true; if (t && has(n as unknown as Eq, 'π')) no = true; });
  return yes && !no;
}
