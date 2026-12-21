// Live graph of the current equation. One variable: the two sides as curves, their
// crossing is the solution (it never moves while you work). Two variables: the
// solution curve itself. Three variables: the solution surface in 3D. Both curve and
// surface stay the same at every step: visual proof that no move broke anything.
// Desmos-style handling: drag to pan (or turn, in 3D), scroll to zoom at the cursor,
// double-click to reset, hover a curve or a point to read its coordinates.
import { Eq, Node, Int, Lim, evaluate, symbols, relOf, isIneq, holds, walk, num, key, defsSig, oneToOne, isMatrix } from '../engine/ast';
import { toText } from '../engine/print';
import { asPrime } from '../engine/leibniz';
import { mathMark, upgradeMath } from './mathlabel';
import { substitute } from '../engine/calculus';
import { VennPic, vennPicture, drawVenn, bitsOf } from './venn';
import { MatPic, Pen, matrixPicture, matrixCaption, blend, drawLines, drawMap, planeFaces, crossLine } from './matrixgraph';

/** what decides the colours: theme, look, and the system's dark mode */
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const themeKey = () => { const d = document.documentElement; return `${d.className}|${document.body.className}|${d.dataset.theme ?? ''}|${d.dataset.look ?? ''}|${d.dataset.accent ?? ''}|${darkMq.matches}`; };
/** a CSS colour, remembered until the theme changes: getComputedStyle in a frame forces the
 *  page's styles to be worked out right there, and the graph asks for colours every frame */
const cssMemo = new Map<string, string>();
let cssTheme = '';
const css = (name: string) => {
  const t = themeKey();
  if (t !== cssTheme) { cssMemo.clear(); cssTheme = t; }
  let v = cssMemo.get(name);
  if (v === undefined) { v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); cssMemo.set(name, v); }
  return v;
};
const ease = (t: number) => 1 - Math.pow(1 - t, 3);

type View = { cx: number; cy: number; span: number };
/** c: its own colour (a plane of a system); else by height */
type Quad = { p: [number, number, number][]; n: number[]; c?: number[] };

/** a number to picture: ∫ₐᵇ f dx as the area under f, lim x→a f as the point f heads for */
function calcPicture(eq: Eq): Int | Lim | null {
  if (relOf(eq) !== 'expr') return null;
  let pic: Int | Lim | null = null;
  walk(eq.lhs, n => {
    if (pic) return;
    if (n.k === 'int' && n.lo && n.hi && symbols(n.arg).every(s => s === n.v) && !Number.isNaN(evaluate(n.lo, {})) && !Number.isNaN(evaluate(n.hi, {}))) pic = n;
    if (n.k === 'lim' && symbols(n.arg).every(s => s === n.v)) pic = n;
  });
  return pic;
}

/** + C and C₁, C₂: constants of integration, not axes */
const isConst = (v: string) => /^C(_\d+)?$/.test(v);
/** the letters to graph against */
const plotVars = (eq: Eq) => symbols(eq).filter(v => !isConst(v));
/** y′ = f(x, y): the letters x, y and y′, when it is a first-order differential equation */
function odeVars(vars: string[]): { x: string; y: string; p: string } | null {
  const p = vars.find(v => v.endsWith('′'));
  if (!p || vars.some(v => v.endsWith('″')) || vars.length !== 3) return null;
  const y = p.slice(0, -1);
  const x = vars.find(v => v !== p && v !== y);
  return vars.includes(y) && x ? { x, y, p } : null;
}
/** eq with every constant of integration set to c */
const withConst = (eq: Eq, c: number): Eq => { const cs = symbols(eq).filter(isConst); return cs.reduce<Eq>((e, v) => substitute(e, v, num(c)) as Eq, eq); };

const hasVector = (eq: Eq) => { let f = false; walk(eq, n => { if (n.k === 'vec' || n.k === 'grad' || n.k === 'mat') f = true; }); return f; };

export class Graph {
  private ctx: CanvasRenderingContext2D;
  eq: Eq | null = null;
  private others: Eq[] = [];
  private view: View = { cx: 0, cy: 0, span: 10 };
  private raf = 0;
  private viewRaf = 0;
  /** curve morph between steps (1 variable): samples taken before the step, and progress */
  private morph: { l: number[]; r: number[]; t: number } | null = null;
  private last: { l: number[]; r: number[] } | null = null;
  /** samples already worked out, by what and where: animation frames and repeats reuse them */
  private memo = new Map<string, unknown>();
  private jobs = new Map<string, number>();
  private viewKey() { return `${this.view.cx}|${this.view.cy}|${this.view.span}|${this.W}|${this.H}`; }
  private cached<T>(k: string, f: () => T): T {
    if (this.memo.has(k)) return this.memo.get(k) as T;
    const v = f();
    if (this.memo.size > 80) this.memo.clear();
    this.memo.set(k, v);
    return v;
  }
  /** ms for one evaluation: x² is microseconds, an integral at every point is milliseconds */
  private cost(k: string, f: () => unknown): number {
    return this.cached('cost ' + k, () => { const t0 = performance.now(); for (let i = 0; i < 3; i++) f(); return Math.max(0.0005, (performance.now() - t0) / 3); });
  }
  /** a grid of samples. Cheap ones are worked out now; slow ones fill in over the next frames,
   *  so the keys never freeze, and the graph redraws when they are done. */
  private sampleGrid(key0: string, n: number, m: number, f: (i: number, j: number) => number): number[][] | null {
    // the grid size is part of what was sampled: a grid kept from another size would be read past its end
    const k = `${n}x${m} ${key0}`;
    const hit = this.memo.get(k) as number[][] | undefined;
    if (hit) return hit;
    if (this.jobs.has(k)) return null;
    // a view panned or zoomed away from: its unfinished samples are no use now
    const here = this.viewKey();
    for (const [j, t] of this.jobs) if (!j.endsWith(here)) { clearTimeout(t); this.jobs.delete(j); }
    const F: number[][] = Array.from({ length: m + 1 }, () => []);
    let at = 0;
    const total = (n + 1) * (m + 1);
    const run = (budget: number) => {
      const t0 = performance.now();
      for (; at < total; at++) {
        if ((at & 7) === 0 && performance.now() - t0 > budget) return false;
        const j = Math.floor(at / (n + 1)), i = at % (n + 1);
        F[j][i] = f(i, j);
      }
      return true;
    };
    if (run(20)) { this.cached(k, () => F); return F; }
    const slice = () => {
      if (!this.jobs.has(k)) return;
      if (run(12)) { this.jobs.delete(k); this.cached(k, () => F); this.render(); }
      else this.jobs.set(k, window.setTimeout(slice, 0));
    };
    this.jobs.set(k, window.setTimeout(slice, 0));
    return null;
  }
  private stopJobs() { for (const t of this.jobs.values()) clearTimeout(t); this.jobs.clear(); }
  private fade = 1;
  /** said under the graph after its own note (the app's warnings, like an answer that fails the original) */
  extra = '';
  /** the view was moved to frame an area or a limit */
  private framed = false;
  private mouse: { x: number; y: number } | null = null;
  private drag: { x: number; y: number; moved: boolean } | null = null;
  // 3D
  private yaw = -0.7;
  private pitch = 0.45;
  private r3 = 5;
  private mesh: { quads: Quad[]; key: string; vars: string[] } | null = null;
  private W = 0;
  private H = 0;

  constructor(private canvas: HTMLCanvasElement, private note: HTMLElement) {
    this.ctx = canvas.getContext('2d')!;
    // the canvas size, kept from the observer: reading clientWidth in a frame after the stage has
    // changed forces the whole page's layout right there, every frame of a curve morph
    // and its size in device pixels, so the drawing buffer matches the screen pixel for pixel
    // (a fractional CSS width scaled to a whole buffer, or an old density, draws soft)
    let raf = 0;
    const ro = new ResizeObserver(es => {
      const e = es[es.length - 1], d = e.devicePixelContentBoxSize?.[0];
      this.box = { w: e.contentRect.width, h: e.contentRect.height, pw: d ? d.inlineSize : 0, ph: d ? d.blockSize : 0 };
      cancelAnimationFrame(raf); raf = requestAnimationFrame(() => this.render());
    });
    try { ro.observe(canvas, { box: 'device-pixel-content-box' }); } catch { ro.observe(canvas); }
    // moved to a screen with another pixel density (or the page zoomed)
    const watch = () => matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener('change', () => { this.box = null; this.render(); watch(); }, { once: true });
    watch();
    canvas.addEventListener('pointerdown', e => {
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
      const r = canvas.getBoundingClientRect();
      this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
      if (this.drag) {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 2) this.drag.moved = true;
        this.drag.x = e.clientX; this.drag.y = e.clientY;
        if (this.is3d()) {
          this.yaw -= dx * 0.008;
          this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy * 0.008));
        } else {
          const s = this.scale();
          this.view.cx -= dx / s; this.view.cy += dy / s;
        }
        cancelAnimationFrame(this.viewRaf);
        canvas.style.cursor = 'grabbing';
      }
      this.render();
    });
    const end = () => { this.drag = null; canvas.style.cursor = ''; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', () => { this.mouse = null; this.render(); });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      const f = Math.exp(e.deltaY * 0.0015);
      if (this.is3d()) { this.r3 = clamp(this.r3 * f, 1, 100); this.mesh = null; return this.render(); }
      const r = canvas.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      const [ux, uy] = this.toUnits(px, py);
      const span = clamp(this.view.span * f, 0.05, 2000);
      // keep the point under the cursor fixed
      const s = this.W / (2 * span);
      this.view = { span, cx: ux - (px - this.W / 2) / s, cy: uy + (py - this.H / 2) / s };
      cancelAnimationFrame(this.viewRaf);
      this.render();
    }, { passive: false });
    canvas.addEventListener('dblclick', () => this.reset());
  }

  zoom(f: number) {
    if (this.is3d()) { this.r3 = clamp(this.r3 * f, 1, 100); this.mesh = null; return this.render(); }
    this.animateView({ ...this.view, span: clamp(this.view.span * f, 0.05, 2000) });
  }

  reset() {
    if (this.is3d()) {
      const from = { yaw: this.yaw, pitch: this.pitch }, t0 = performance.now();
      this.r3 = 5; this.mesh = null;
      const tick = () => {
        const t = ease(Math.min(1, (performance.now() - t0) / 380));
        this.yaw = from.yaw + (-0.7 - from.yaw) * t; this.pitch = from.pitch + (0.45 - from.pitch) * t;
        this.render();
        if (t < 1) this.viewRaf = requestAnimationFrame(tick);
      };
      cancelAnimationFrame(this.viewRaf); tick();
      return;
    }
    this.animateView({ cx: 0, cy: 0, span: 10 });
  }

  /** a new picture of an area or a limit: bring its part of the curve into view */
  private frame(eq: Eq) {
    const p = plotVars(eq).length === 0 ? calcPicture(eq) : null;
    if (!p) {
      // one letter: make sure where the sides cross is in view (3x + 7 = 22 meets at y = 22,
      // 3x + 5 = 2x − 7 at x = −12): look near first, then further out, and frame the nearest
      const vs = plotVars(eq);
      if (vs.length === 1 && relOf(eq) === '=') {
        const v = vs[0], f = (x: number) => evaluate(eq.lhs, { [v]: x }) - evaluate(eq.rhs, { [v]: x });
        const ratio = (this.H || 1) / (this.W || 1);
        for (const reach of [10, 100, 1000]) {
          const step = reach / 200;
          let best: number | null = null;
          for (let a = -reach; a < reach; a += step) {
            const fa = f(a), fb = f(a + step);
            if (!(fa * fb <= 0 && Number.isFinite(fa + fb)) || (best !== null && Math.abs(a) >= Math.abs(best))) continue;
            const m = bisectRoot(f, a, a + step);
            if (m !== null) best = m;
          }
          if (best === null) continue;
          const y = evaluate(eq.lhs, { [v]: best });
          if (!Number.isFinite(y)) break;
          // already comfortably in the usual view: leave it
          if (Math.abs(best) < 8.5 && Math.abs(y) < 0.85 * 10 * ratio) break;
          this.framed = true;
          this.animateView({ cx: best / 2, cy: y / 2, span: Math.max(10, Math.abs(best) / 2 + 2, (Math.abs(y) / 2 + 2) / ratio) });
          return;
        }
      }
      // back from a framed view to an ordinary graph: the usual view again
      if (this.framed) { this.framed = false; this.animateView({ cx: 0, cy: 0, span: 10 }); }
      return;
    }
    this.framed = true;
    const f = (x: number) => evaluate(p.arg, { [p.v]: x });
    let a: number, b: number;
    if (p.k === 'int') { a = evaluate(p.lo!, {}); b = evaluate(p.hi!, {}); if (!Number.isFinite(a) || !Number.isFinite(b)) return; }
    else { const t = evaluate(p.to, {}); if (!Number.isFinite(t)) return; a = t - 2; b = t + 2; }
    if (a > b) [a, b] = [b, a];
    const ys = Array.from({ length: 41 }, (_, i) => f(a + (b - a) * i / 40)).filter(Number.isFinite);
    const span = Math.max(0.5, (b - a) * 0.8);
    const lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
    const halfH = span * (this.H || 1) / (this.W || 1);
    const cy = hi - lo < 2 * halfH ? (lo + hi) / 2 : clamp((lo + hi) / 2, lo + halfH * 0.8, hi - halfH * 0.8);
    this.animateView({ cx: (a + b) / 2, cy, span });
  }

  private animateView(to: View) {
    cancelAnimationFrame(this.viewRaf);
    const from = { ...this.view }, t0 = performance.now();
    const tick = () => {
      const t = ease(Math.min(1, (performance.now() - t0) / 320));
      // zoom geometrically so it feels even
      this.view = { cx: from.cx + (to.cx - from.cx) * t, cy: from.cy + (to.cy - from.cy) * t, span: from.span * Math.pow(to.span / from.span, t) };
      this.render();
      if (t < 1) this.viewRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  /** the equation whose curve is drawn in the plane: a step that keeps the same solutions
   *  (sameSet) keeps the curve it already has, so it isn't sampled again on every move */
  private plotEq: Eq | null = null;
  draw(eq: Eq, animate: boolean, others: Eq[] = this.others, sameSet = false) {
    const pic = matrixPicture(eq);
    if (pic) { this.venn = null; this.stopJobs(); this.eq = eq; this.others = others; this.last = null; return this.drawMatrix(pic, animate); }
    const venn = vennPicture(eq, this.aimed);
    if (venn) { this.stopJobs(); this.eq = eq; this.others = others; this.last = null; this.mat = null; return this.drawSets(venn, animate); }
    const left = !!this.mat || !!this.venn;
    this.mat = null; this.venn = null;
    // dy/dx and dy = … dx draw like y′: the same slope field
    eq = asPrime(eq);
    const fresh = left || !this.eq || symbols(this.eq).join() !== symbols(eq).join();
    if (!sameSet || fresh || !this.plotEq) this.plotEq = eq;
    if (!this.eq || key(this.eq) !== key(eq)) this.stopJobs();
    this.eq = eq;
    this.others = others;
    // a curve in the plane that keeps the same points: nothing to morph, so no frames spent on it
    const still = sameSet && !fresh && symbols(eq).length >= 2;
    const morph = animate && !still && this.last ? { ...this.last, t: 0 } : null;
    // nothing new to animate: draw, and let a fade or morph already under way finish
    if (!morph && !fresh) return this.render();
    cancelAnimationFrame(this.raf);
    this.morph = morph;
    if (fresh) { this.fade = 0; this.frame(eq); }
    const t0 = performance.now();
    const tick = () => {
      const t = Math.min(1, (performance.now() - t0) / 300);
      if (this.morph) this.morph.t = ease(t);
      if (fresh) this.fade = ease(t);
      this.render();
      if (t < 1) this.raf = requestAnimationFrame(tick);
      else this.morph = null;
    };
    tick();
  }

  private is3d() { return this.venn ? false : this.mat ? this.mat.kind === 'planes' : !!this.eq && plotVars(this.eq).length === 3 && !odeVars(plotVars(this.eq)) && !plotVars(this.eq).some(v => v.endsWith('″')); }
  private scale() { return this.W / (2 * this.view.span); }
  private toUnits(px: number, py: number): [number, number] {
    const s = this.scale();
    return [this.view.cx + (px - this.W / 2) / s, this.view.cy - (py - this.H / 2) / s];
  }

  private render() {
    let eq = this.eq;
    if (!eq) return;
    const dpr = window.devicePixelRatio || 1;
    const b = this.box ?? (this.box = { w: this.canvas.clientWidth, h: this.canvas.clientHeight, pw: 0, ph: 0 });
    const W = b.w, H = b.h;
    if (!W || !H) return;
    const pw = b.pw || Math.round(W * dpr), ph = b.ph || Math.round(H * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
    this.W = W; this.H = H;
    const c = this.ctx;
    c.setTransform(pw / W, 0, 0, ph / H, 0, 0);
    c.clearRect(0, 0, W, H);
    // nothing to drag or zoom in a diagram of sets
    this.note.parentElement?.classList.toggle('diagram', !!this.venn);
    if (this.mat) return this.renderMatrix(this.mat);
    if (this.venn) return this.renderSets(this.venn);
    const full = eq;
    const vars = plotVars(eq);
    const family = symbols(eq).some(isConst);
    // + C: a whole family of curves; drawn with C = 0 where one curve is wanted
    if (family) eq = withConst(eq, vars.length === 2 ? 1 : 0);
    const ode = odeVars(vars);
    if (ode) return this.renderSlopes(eq, ode);
    // y″ with y′ and y is three letters, but not a surface: it is solved, not plotted
    const second = vars.some(v => v.endsWith('″'));
    if (vars.length === 3 && !hasVector(eq) && !second) return this.render3d(eq, vars);
    this.last = null;
    const s = this.scale();
    const X = (x: number) => W / 2 + (x - this.view.cx) * s, Y = (y: number) => H / 2 - (y - this.view.cy) * s;
    const ux = (px: number) => this.toUnits(px, 0)[0], uy = (py: number) => this.toUnits(0, py)[1];
    const vector = hasVector(eq);
    const pic = vars.length === 0 && !vector ? calcPicture(eq) : null;
    if (pic) {
      c.globalAlpha = this.fade;
      this.renderPicture(pic, X, Y, ux, uy);
      c.globalAlpha = 1;
      return;
    }
    if (vars.length === 0 || vars.length > 3 || vector || second) {
      this.grid(X, Y, ux, uy, 'x', 'y');
      let lim2 = false;
      walk(eq, n => { if (n.k === 'lim' && n.v.includes(',')) lim2 = true; });
      this.captionText = lim2 ? 'A limit in two letters: e tries lines and curves through the point, and small circles round it. Different values along two paths mean there is no limit.' : vector ? (isMatrix(eq.lhs) || isMatrix(eq.rhs) ? 'A picture comes with a 2 by 2 matrix, or a system in two or three letters.' : 'Vectors are not graphed. Split into components (e) to see each one.') : vars.length === 0 ? (relOf(eq) !== 'expr' && holds(eq, {}) !== null ? `No letters left: ${toText(eq)} is ${holds(eq, {}) ? 'always' : 'never'} true.` : 'No letters, so nothing to graph.') : vars.some(v => v.endsWith('″')) ? 'A second-order equation: solve it (e) to see its family of solutions.' : `${vars.length} variables. The graph shows up to three.`;
      return;
    }
    c.globalAlpha = this.fade;
    if (vars.length === 1) this.render1(eq, vars[0], X, Y, ux);
    else this.render2(eq, vars, X, Y, ux, uy, family ? full : null);
    c.globalAlpha = 1;
  }

  private render1(eq: Eq, v: string, X: (x: number) => number, Y: (y: number) => number, ux: (p: number) => number) {
    const { W } = this, c = this.ctx;
    const K = `1 ${key(eq)}${defsSig.v} ${v} ${this.viewKey()}`;
    // an integral at every point is slow: fewer points then, so a key press never freezes
    const per = this.cost(K, () => evaluate(eq.lhs, { [v]: ux(W * 0.37) }) + evaluate(eq.rhs, { [v]: ux(W * 0.37) }));
    const N = Math.max(60, Math.min(Math.ceil(W / 1.5), Math.floor(120 / per)));
    const { xs, l, r, roots, same } = this.cached(K, () => {
      const xs = Array.from({ length: N + 1 }, (_, i) => ux((i / N) * W));
      const sample = (n: Node) => xs.map(x => evaluate(n, { [v]: x }));
      const l = sample(eq.lhs), r = sample(eq.rhs);
      const f = (x: number) => evaluate(eq.lhs, { [v]: x }) - evaluate(eq.rhs, { [v]: x });
      const roots: number[] = [];
      // the same curve on both sides (I′(t) = 1/(t + 1)): it holds for every value, no crossings to mark
      const both = l.map((y, i) => [y, r[i]]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
      const same = relOf(eq) === '=' && both.length > 20 && both.filter(([a, b]) => Math.abs(a - b) <= 1e-6 * (1 + Math.abs(a))).length >= 0.9 * both.length;
      const steps = per > 0.2 ? 30 : 60;
      if (!same) for (const i of findRoots(i => l[i] - r[i], N)) {
        const m = bisectRoot(f, xs[Math.floor(i)], xs[Math.min(N, Math.ceil(i + 1e-9))], steps);
        if (m === null) continue;
        const x0 = Math.round(m * 1e9) / 1e9;
        if (!roots.some(x => Math.abs(x - x0) < 1e-6)) roots.push(x0);
      }
      return { xs, l, r, roots, same };
    });
    this.last = { l, r };
    const rel = relOf(eq);
    // a lone expression or a definition is one curve: y = it
    const single = rel === 'expr' ? 'l' : rel === 'def' ? 'r' : null;
    const blank = single && (single === 'l' ? l : r).every(y => !Number.isFinite(y));
    let note = blank ? 'Nothing to draw yet: an indefinite integral is only known up to + C. Work it out (e) and its curve appears.'
      : single ? `The graph of <b>${rel === 'def' ? (eq.lhs.k === 'call' ? mathMark(`y = ${eq.lhs.name}(${v})`) : 'y = it') : toText(eq.lhs).length <= 28 ? escapeText(eq.lhs, 'y = ') : 'y = it'}</b>. Rewriting never changes it. Grey dots: zeros, peaks and dips (hover one).`
      : isIneq(eq) ? `Shaded where it holds. The boundary is where the sides meet${roots.length ? `, <b>${v} ${roots.every(exact) ? '=' : '≈'} ${roots.slice(0, 3).map(fmt).join(', ')}</b>` : ''}.`
      : rel === '≟' ? 'The two sides are the same curve everywhere. That is what you are proving.'
      : same ? `The two sides are the same curve: it holds for every ${v} where both are defined.`
      : roots.length
      ? `Sides cross at <b>${v} ${roots.every(exact) ? '=' : '≈'} ${roots.slice(0, 3).map(fmt).join(', ')}</b>${roots.length > 3 ? '…' : ''}. ${roots.length > 1 ? 'Those points never move' : 'That point never moves'} while the steps are reversible.`
      // one side has no value anywhere (a divergent ∫, a limit that doesn't exist): say that, not "never cross"
      : [l, r].some(ys => ys.every(y => !Number.isFinite(y))) ? `The ${l.every(y => !Number.isFinite(y)) ? 'left' : 'right'} side has no finite value for any ${v}: an integral that diverges, or a limit that doesn't exist.`
      : 'The two sides never cross in view. Drag or scroll to look around.';
    if (this.extra) note += ` <span class="graph-warn">${this.extra}</span>`;
    this.caption = note;
    this.grid(X, Y, ux, (py: number) => this.toUnits(0, py)[1], v, '');
    if (isIneq(eq)) {
      c.fillStyle = css('--graph-a'); c.globalAlpha = 0.14 * this.fade;
      xs.forEach((x, i) => { if (holds(eq, { [v]: x })) c.fillRect((i / N) * this.W - 0.5, 0, this.W / N + 1, this.H); });
      c.globalAlpha = this.fade;
    }
    const m = this.morph && this.morph.l.length === l.length ? this.morph : null;
    const lerp = (a: number[] | undefined, b: number[]) => (m && a ? b.map((y, i) => (Number.isFinite(a[i]) && Number.isFinite(y) ? a[i] + (y - a[i]) * m.t : y)) : b);
    const A = css('--graph-a'), B = css('--graph-b');
    if (single !== 'r') this.curve(lerp(m?.l, l), N, Y, A);
    if (single !== 'l') this.curve(lerp(m?.r, r), N, Y, single ? A : B);
    if (m && m.t < 1) return;
    // a one-to-one function of yours: its inverse alongside, as the mirror image in y = x
    const F = rel === 'def' && eq.lhs.k === 'call' ? eq.lhs.name.replace(/⁻¹$/, '') : '';
    if (F && oneToOne(F)) {
      const partner = eq.lhs.k === 'call' && eq.lhs.name.endsWith('⁻¹') ? F : `${F}⁻¹`;
      c.save(); c.setLineDash([5, 5]); c.strokeStyle = css('--faint'); c.lineWidth = 1;
      const lo = Math.max(ux(0), this.toUnits(0, this.H)[1]), hi = Math.min(ux(W), this.toUnits(0, 0)[1]);
      c.beginPath(); c.moveTo(X(lo), Y(lo)); c.lineTo(X(hi), Y(hi)); c.stroke(); c.restore();
      c.save(); c.strokeStyle = B; c.lineWidth = 2; c.globalAlpha = 0.7 * this.fade; c.beginPath();
      let pen = false;
      r.forEach((y, i) => { if (!Number.isFinite(y) || Math.abs(y) > 1e6) { pen = false; return; } if (pen) c.lineTo(X(y), Y(xs[i])); else c.moveTo(X(y), Y(xs[i])); pen = true; });
      c.stroke(); c.restore();
      this.caption += ` Its inverse <b>${mathMark(partner)}</b> is the mirror image in ${mathMark('y = x')} (dashed).`;
    }
    if (single) roots.length = 0;
    const pts = roots.map(x0 => ({ x: x0, y: evaluate(eq.lhs, { [v]: x0 }) })).filter(p => Number.isFinite(p.y));
    // one curve: its points of interest in grey, like Desmos (zeros, the y-intercept, peaks and dips)
    if (single) pts.push(...interesting((x: number) => evaluate(single === 'l' ? eq.lhs : eq.rhs, { [v]: x }), xs, single === 'l' ? l : r));
    for (const p of pts) this.dot(X(p.x), Y(p.y), single ? css('--faint') : css('--ink'));
    // hover: a point near the cursor, else trace the nearest curve
    const ms = this.mouse;
    if (!ms || this.drag?.moved) return;
    const near = pts.find(p => Math.hypot(X(p.x) - ms.x, Y(p.y) - ms.y) < 12);
    if (near) return this.label(X(near.x), Y(near.y), `(${fmt(near.x)}, ${fmt(near.y)})`);
    const x = ux(ms.x);
    const cand = [{ y: evaluate(eq.lhs, { [v]: x }), col: A }, { y: evaluate(eq.rhs, { [v]: x }), col: B }]
      .filter(o => Number.isFinite(o.y))
      .map(o => ({ ...o, d: Math.abs(Y(o.y) - ms.y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (cand && cand.d < 24) {
      this.dot(X(x), Y(cand.y), cand.col, true);
      this.label(X(x), Y(cand.y), `(${fmt(x)}, ${fmt(cand.y)})`);
    }
    void c;
  }

  /** ∫ₐᵇ f dx: f with the area shaded. lim x→a f: f, and a ring where it heads. */
  private renderPicture(p: Int | Lim, X: (x: number) => number, Y: (y: number) => number, ux: (p: number) => number, uy: (p: number) => number) {
    const { W } = this, c = this.ctx;
    this.grid(X, Y, ux, uy, p.v, '');
    const N = Math.ceil(W / 1.5);
    const xs = Array.from({ length: N + 1 }, (_, i) => ux((i / N) * W));
    const f = (x: number) => evaluate(p.arg, { [p.v]: x });
    const ys = xs.map(f);
    const A = css('--graph-a');
    const value = evaluate(p, {});
    if (p.k === 'int') {
      const a = evaluate(p.lo!, {}), b = evaluate(p.hi!, {});
      const lo = Math.max(Math.min(a, b), ux(0)), hi = Math.min(Math.max(a, b), ux(W));
      if (hi > lo) {
        c.fillStyle = A; c.globalAlpha = 0.18 * this.fade;
        c.beginPath(); c.moveTo(X(lo), Y(0));
        const n = Math.max(2, Math.ceil((X(hi) - X(lo)) / 2));
        for (let i = 0; i <= n; i++) { const x = lo + (hi - lo) * i / n, y = f(x); c.lineTo(X(x), Number.isFinite(y) ? Y(y) : Y(0)); }
        c.lineTo(X(hi), Y(0)); c.closePath(); c.fill();
        c.globalAlpha = this.fade;
      }
      this.curve(ys, N, Y, A);
      this.caption = `The shaded area under <b>${escapeText(p.arg, 'y = ')}</b> from ${fmt(a)} to ${fmt(b)}${Number.isFinite(value) ? `: <b>${exact(value) ? '=' : '≈'} ${fmt(value)}</b>` : ''}. Area below the axis counts as negative.`;
    } else {
      this.curve(ys, N, Y, A);
      const to = evaluate(p.to, {});
      if (Number.isFinite(to) && Number.isFinite(value)) this.dot(X(to), Y(value), A, true);
      if (!Number.isFinite(to) && Number.isFinite(value)) {
        c.strokeStyle = A; c.setLineDash([6, 5]); c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(0, Y(value)); c.lineTo(W, Y(value)); c.stroke(); c.setLineDash([]);
      }
      this.caption = Number.isFinite(value)
        ? `As ${p.v} → ${Number.isFinite(to) ? fmt(to) : to > 0 ? '∞' : '−∞'}, <b>${escapeText(p.arg, 'y = ')}</b> heads for <b>${fmt(value)}</b>${Number.isFinite(to) ? ' (the ring), whether or not it gets there' : ' (the dashed line)'}.`
        : `As ${p.v} → ${Number.isFinite(to) ? fmt(to) : '∞'}, the curve doesn't settle on one value.`;
    }
    const ms = this.mouse;
    if (ms && !this.drag?.moved) {
      const x = ux(ms.x), y = f(x);
      if (Number.isFinite(y) && Math.abs(Y(y) - ms.y) < 24) { this.dot(X(x), Y(y), A, true); this.label(X(x), Y(y), `(${fmt(x)}, ${fmt(y)})`); }
    }
  }

  /** y′ = f(x, y): a dash of slope f at each grid point; hover draws the solution through it */
  private renderSlopes(eq: Eq, o: { x: string; y: string; p: string }) {
    const { W, H } = this, c = this.ctx;
    const s = this.scale();
    const X = (x: number) => W / 2 + (x - this.view.cx) * s, Y = (y: number) => H / 2 - (y - this.view.cy) * s;
    const ux = (px: number) => this.toUnits(px, 0)[0], uy = (py: number) => this.toUnits(0, py)[1];
    this.grid(X, Y, ux, uy, o.x, o.y);
    // y′ from the equation as typed: it is linear in y′, so two looks give it
    const F = (x: number, y: number, p: number) => evaluate(eq, { [o.x]: x, [o.y]: y, [o.p]: p });
    const slope = (x: number, y: number) => {
      const f0 = F(x, y, 0), f1 = F(x, y, 1);
      const p = -f0 / (f1 - f0);
      return Number.isFinite(p) && Math.abs(F(x, y, 2) - (2 * f1 - f0)) < 1e-6 * (1 + Math.abs(f0) + Math.abs(f1)) ? p : NaN;
    };
    c.globalAlpha = this.fade;
    c.strokeStyle = css('--muted'); c.lineWidth = 1.4; c.lineCap = 'round';
    c.beginPath();
    const gap = 26, len = 8;
    for (let py = gap / 2; py < H; py += gap) for (let px = gap / 2; px < W; px += gap) {
      const m = slope(ux(px), uy(py));
      if (!Number.isFinite(m)) continue;
      const a = Math.atan(m), dx = Math.cos(a) * len, dy = -Math.sin(a) * len;
      c.moveTo(px - dx, py - dy); c.lineTo(px + dx, py + dy);
    }
    c.globalAlpha = 0.55 * this.fade; c.stroke(); c.globalAlpha = this.fade;
    this.caption = `The slope field of the equation: each dash has the slope ${o.p} has there. Hover to draw the solution through a point; solving (e) gives all of them.`;
    const ms = this.mouse;
    if (!ms || this.drag?.moved) return;
    // the solution through the cursor, both ways, by Runge-Kutta
    const h = (2 * this.view.span) / 300;
    const A = css('--graph-a');
    c.strokeStyle = A; c.lineWidth = 2.5; c.lineJoin = 'round';
    for (const dir of [1, -1]) {
      let x = ux(ms.x), y = uy(ms.y);
      c.beginPath(); c.moveTo(X(x), Y(y));
      for (let i = 0; i < 400; i++) {
        const k1 = slope(x, y), k2 = slope(x + dir * h / 2, y + dir * h / 2 * k1), k3 = slope(x + dir * h / 2, y + dir * h / 2 * k2), k4 = slope(x + dir * h, y + dir * h * k3);
        const dy = dir * h * (k1 + 2 * k2 + 2 * k3 + k4) / 6;
        if (!Number.isFinite(dy)) break;
        x += dir * h; y += dy;
        if (Math.abs(Y(y)) > 3 * H || X(x) < -10 || X(x) > W + 10) break;
        c.lineTo(X(x), Y(y));
      }
      c.stroke();
    }
    this.dot(ms.x, ms.y, A, true);
  }

  private render2(eq: Eq, vars: string[], X: (x: number) => number, Y: (y: number) => number, ux: (p: number) => number, uy: (p: number) => number, family: Eq | null = null) {
    if (!family && this.plotEq) eq = this.plotEq;
    const hx = vars.includes('x') ? 'x' : vars[0];
    const vy = vars.includes('y') && hx !== 'y' ? 'y' : vars.find(n => n !== hx)!;
    this.grid(X, Y, ux, uy, hx, vy);
    // a general solution: one faint curve for each C, the bold one is C = 1
    if (family) {
      for (const k of [-2, -1, 0, 2, 3]) this.implicit(withConst(family, k), hx, vy, ux, uy, css('--graph-a'), 0.3);
      this.implicit(eq, hx, vy, ux, uy, css('--graph-a'), 1);
      this.caption = 'A whole family: one curve for each value of the constant. The bold one is C = 1; the faint ones C = −2, −1, 0, 2, 3.';
      return;
    }
    const extra = this.others.filter(o => symbols(o).every(v => v === hx || v === vy) && symbols(o).length > 0);
    for (const o of extra) this.implicit(o, hx, vy, ux, uy, css('--graph-b'), 0.75);
    if (isIneq(eq)) {
      // shade the region where it holds; a strict inequality gets a dashed boundary
      const K = `in ${key(eq)}${defsSig.v} ${hx} ${vy} ${this.viewKey()}`;
      const per = this.cost(K, () => holds(eq, { [hx]: ux(this.W * 0.37), [vy]: uy(this.H * 0.61) }));
      const c = this.ctx, cell = Math.max(4, Math.ceil(Math.sqrt(this.W * this.H * per / 1500)));
      const n = Math.ceil(this.W / cell), m = Math.ceil(this.H / cell);
      const G = this.sampleGrid(K, n, m, (i, j) => (holds(eq, { [hx]: ux(i * cell + cell / 2), [vy]: uy(j * cell + cell / 2) }) ? 1 : 0));
      c.fillStyle = css('--graph-a'); c.globalAlpha = 0.13 * this.fade;
      if (G) for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) if (G[j][i]) c.fillRect(i * cell, j * cell, cell, cell);
      c.globalAlpha = this.fade;
    }
    this.implicit(eq, hx, vy, ux, uy, css('--graph-a'), 1, relOf(eq) === '<' || relOf(eq) === '>');
    // where the curves cross, every equation holds: mark those points and name them
    const meet = !isIneq(eq) && extra.length ? crossings(eq, extra.filter(o => !isIneq(o)), hx, vy, [ux(0), ux(this.W)], [uy(this.H), uy(0)]) : [];
    for (const q of meet) this.dot(X(q[0]), Y(q[1]), css('--ink'));
    const pt = (q: number[]) => `(${fmt(q[0])}, ${fmt(q[1])})`;
    this.caption = isIneq(eq) ? 'Shaded: every point where it holds. A dashed edge is not included.' : extra.length
      ? meet.length
        ? `They cross at <b>${meet.slice(0, 3).map(pt).join(', ')}</b>${meet.length > 3 ? '…' : ''}${meet.every(q => exact(q[0]) && exact(q[1])) ? '' : ' (about)'}: there every equation holds at once.`
        : `Your equation is the bold curve. Where it crosses the others, all of them hold at once.`
      : `Every point on the curve solves the equation. It stays the same curve at every step.`;
    const ms = this.mouse;
    if (ms && !this.drag?.moved) {
      const [x, y] = [ux(ms.x), uy(ms.y)];
      this.label(ms.x, ms.y, `(${fmt(x)}, ${fmt(y)})`, true);
    }
    void X; void Y;
  }

  // ---------- 3D ----------

  private render3d(eq: Eq, vars: string[]) {
    const vz = vars.includes('z') ? 'z' : vars[2];
    const [vx, vy] = vars.filter(v => v !== vz);
    const R = this.r3;
    const key = `${JSON.stringify(eq)}|${R}`;
    if (!this.mesh || this.mesh.key !== key) this.mesh = { quads: surface(eq, vx, vy, vz, R), key, vars: [vx, vy, vz] };
    const { quads } = this.mesh;
    this.scene3d([vx, vy, vz], quads);
    this.caption = quads.length
      ? `Every point on the surface solves the equation. Drag to turn it, scroll to zoom.`
      : `No part of the surface is in view. Scroll out to look further.`;
  }

  /** the box, its axes and the faces in it, far to near; `over` draws on top (where planes meet) */
  private scene3d([vx, vy, vz]: string[], quads: Quad[], over?: (proj: (p: [number, number, number]) => { x: number; y: number }) => void) {
    const { W, H } = this, c = this.ctx, R = this.r3;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const S = Math.min(W, H) * 0.3 / R;
    // world (x, y, z-up) -> camera: yaw about z, then pitch about the screen's x axis
    const proj = (p: [number, number, number]) => {
      const x1 = p[0] * cy - p[1] * sy, y1 = p[0] * sy + p[1] * cy;
      const depth = y1 * cp - p[2] * sp, up = p[2] * cp + y1 * sp;
      const k = 1 / (1 + depth / (R * 7)); // gentle perspective
      return { x: W / 2 + x1 * S * k, y: H / 2 + 10 - up * S * k, d: depth };
    };
    c.globalAlpha = this.fade;
    // back half of the box first, then surface, then the front edges
    const box: [number, number, number][] = [];
    for (const a of [-R, R]) for (const b of [-R, R]) for (const d of [-R, R]) box.push([a, b, d]);
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const bp = box.map(proj);
    const drawEdges = (front: boolean) => {
      c.strokeStyle = css('--axis'); c.lineWidth = 1; c.globalAlpha = this.fade * (front ? 0.3 : 0.8);
      c.beginPath();
      for (const [i, j] of edges) {
        if ((bp[i].d + bp[j].d < 0) !== front) continue;
        c.moveTo(bp[i].x, bp[i].y); c.lineTo(bp[j].x, bp[j].y);
      }
      c.stroke(); c.globalAlpha = this.fade;
    };
    drawEdges(false);
    // floor grid
    c.strokeStyle = css('--grid'); c.beginPath();
    const step = niceStep(R / 2.5);
    for (let g = Math.ceil(-R / step) * step; g <= R + 1e-9; g += step) {
      let a = proj([g, -R, -R]), b = proj([g, R, -R]); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
      a = proj([-R, g, -R]); b = proj([R, g, -R]); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
    }
    c.stroke();
    // axes through the origin
    c.strokeStyle = css('--axis'); c.lineWidth = 1.25; c.beginPath();
    const ax: [[number, number, number], [number, number, number], string][] = [[[-R, 0, 0], [R, 0, 0], vx], [[0, -R, 0], [0, R, 0], vy], [[0, 0, -R], [0, 0, R], vz]];
    for (const [a, b] of ax) { const p = proj(a), q = proj(b); c.moveTo(p.x, p.y); c.lineTo(q.x, q.y); }
    c.stroke();
    // surface, far to near
    const A = hexRgb(css('--graph-a')), Bc = hexRgb(css('--graph-b'));
    const L = norm([0.4, -0.5, 0.9]);
    // grid lines on the surface (constant x and constant y), computed per triangle so they hide correctly
    const gs = niceStep(R / 4);
    const faces = quads.map(q => {
      const ps = q.p.map(proj);
      const d = ps.reduce((s, p) => s + p.d, 0) / ps.length;
      const n = norm(q.n);
      const lit = 0.55 + 0.45 * Math.abs(dot(n, L));
      const h = (q.p.reduce((s, p) => s + p[2], 0) / q.p.length + R) / (2 * R);
      const segs: { x: number; y: number }[][] = [];
      if (!q.c) for (const ax of [0, 1]) {
        const vs = q.p.map(p => p[ax]);
        for (let lv = Math.ceil(Math.min(...vs) / gs) * gs; lv <= Math.max(...vs); lv += gs) {
          const hits: [number, number, number][] = [];
          for (let a = 0; a < 3; a++) {
            const P = q.p[a], Q = q.p[(a + 1) % 3];
            if ((P[ax] - lv) * (Q[ax] - lv) < 0) { const u = (lv - P[ax]) / (Q[ax] - P[ax]); hits.push([P[0] + (Q[0] - P[0]) * u, P[1] + (Q[1] - P[1]) * u, P[2] + (Q[2] - P[2]) * u]); }
          }
          if (hits.length === 2) segs.push(hits.map(proj));
        }
      }
      return { ps, d, lit, h, segs, c: q.c };
    }).sort((a, b) => b.d - a.d);
    c.lineWidth = 0.75;
    for (const f of faces) {
      const col = (f.c ?? mix(mix(A, Bc, clamp(f.h, 0, 1) * 0.6), [255, 255, 255], 0.3)).map(v => Math.round(v * f.lit));
      c.fillStyle = f.c ? `rgba(${col.join(',')},0.72)` : `rgb(${col.join(',')})`;
      c.beginPath(); c.moveTo(f.ps[0].x, f.ps[0].y);
      for (let i = 1; i < f.ps.length; i++) c.lineTo(f.ps[i].x, f.ps[i].y);
      c.closePath(); c.fill();
      if (f.segs.length) {
        c.strokeStyle = `rgba(${col.map(v => Math.round(v * 0.62)).join(',')},0.55)`;
        c.beginPath();
        for (const [a, b] of f.segs) { c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); }
        c.stroke();
      }
    }
    over?.(proj);
    c.globalAlpha = this.fade;
    drawEdges(true);
    c.font = `italic 14px ${css('--math-font')}`; c.fillStyle = css('--ink'); c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const [, b, name] of ax) { const q = proj(b.map(v => v * 1.12) as [number, number, number]); c.fillText(name, q.x, q.y); }
    c.font = `11px ${css('--ui-font')}`; c.fillStyle = css('--muted');
    c.fillText(`${fmt(-R)} to ${fmt(R)}`, W - 52, H - 14);
    c.globalAlpha = 1;
  }

  /* ---------- a matrix: lines, planes, or the grid it makes (ui/matrixgraph.ts) ---------- */

  private mat: MatPic | null = null;
  private matFrom: { rows: number[][]; t: number } | null = null;

  /** a new step of a matrix: from the picture there was, turning about the solution */
  private drawMatrix(pic: MatPic, animate: boolean) {
    const was = this.mat;
    const kin = !!was && was.kind === pic.kind && was.rows.length === pic.rows.length;
    this.mat = pic;
    const sameSpot = kin && (pic.kind === 'map' || JSON.stringify(was!.at?.map(v => v.toFixed(6))) === JSON.stringify(pic.at?.map(v => v.toFixed(6))));
    // typed fresh: a map starts from the plain grid, so you see what the matrix does to it
    const from = kin && animate ? was!.rows : pic.kind === 'map' && !kin ? [[1, 0], [0, 1]] : null;
    if (!sameSpot || !kin) this.frameMatrix(pic);
    cancelAnimationFrame(this.raf);
    this.matFrom = from ? { rows: from, t: 0 } : null;
    if (!kin) this.fade = 0;
    const t0 = performance.now(), len = pic.kind === 'map' && !kin ? 700 : 520;
    const tick = () => {
      const t = Math.min(1, (performance.now() - t0) / len);
      if (this.matFrom) this.matFrom.t = t * t * (3 - 2 * t);
      this.fade = Math.max(this.fade, Math.min(1, t * 2));
      this.render();
      if (t < 1) this.raf = requestAnimationFrame(tick); else { this.matFrom = null; this.fade = 1; }
    };
    if (from || !kin) tick(); else this.render();
  }

  private frameMatrix(P: MatPic) {
    const at = P.at ?? [0, 0, 0], far = Math.max(...at.map(Math.abs));
    if (P.kind === 'planes') { this.r3 = Math.max(5, Math.ceil(far * 1.6)); return; }
    const ratio = (this.H || 1) / (this.W || 1);
    if (P.kind === 'map') { const m = Math.max(1, ...[0, 1].map(j => Math.hypot(P.rows[0][j], P.rows[1][j]))); this.framed = true; this.animateView({ cx: 0, cy: 0, span: Math.max(3, m * 1.7) }); return; }
    this.framed = true;
    this.animateView({ cx: at[0] / 2, cy: at[1] / 2, span: Math.max(6, Math.abs(at[0]) / 2 + 3, (Math.abs(at[1]) / 2 + 3) / ratio) });
  }

  private renderMatrix(P: MatPic) {
    const c = this.ctx, rows = this.matFrom ? blend(this.matFrom.rows, P.rows, this.matFrom.t, P.kind === 'map') : P.rows;
    const colors = [css('--graph-a'), css('--graph-b'), css('--good')];
    this.caption = matrixCaption(P, fmt) + (this.extra ? ` <span class="graph-warn">${this.extra}</span>` : '');
    if (P.kind === 'planes') {
      const quads: Quad[] = rows.flatMap((r, i) => { const col = mix(hexRgb(colors[i % 3]), [255, 255, 255], 0.12); return planeFaces(r, this.r3).map(p => ({ p, n: r.slice(0, 3), c: col })); });
      return this.scene3d(P.names, quads, proj => {
        c.strokeStyle = css('--ink'); c.lineWidth = 1.5; c.globalAlpha = this.fade * 0.75;
        for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) { const s = crossLine(rows[i], rows[j], this.r3); if (!s) continue; const [a, b] = s.map(proj); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); }
        if (!P.at) return;
        const q = proj(P.at as [number, number, number]);
        c.globalAlpha = this.fade; c.beginPath(); c.arc(q.x, q.y, 5, 0, 7); c.fillStyle = css('--ink'); c.fill(); c.strokeStyle = css('--desk'); c.lineWidth = 2; c.stroke();
      });
    }
    const { W, H } = this, s = this.scale();
    const X = (x: number) => W / 2 + (x - this.view.cx) * s, Y = (y: number) => H / 2 - (y - this.view.cy) * s;
    const ux = (px: number) => this.toUnits(px, 0)[0], uy = (py: number) => this.toUnits(0, py)[1];
    this.grid(X, Y, ux, uy, P.names[0], P.names[1]);
    const pen: Pen = { c, X, Y, x0: ux(0), x1: ux(W), y0: uy(H), y1: uy(0), colors, ink: css('--ink'), faint: css('--faint'), desk: css('--desk'), font: `14px ${css('--math-font')}`, text: fmt };
    if (P.kind === 'map') drawMap(rows, pen, this.fade); else drawLines(P, rows, pen, this.fade);
  }

  /* ---------- sets: a Venn diagram that shades what is aimed at (ui/venn.ts) ---------- */

  private venn: VennPic | null = null;
  private aimed: string | null = null;
  /** how full each region is now, and where it is going */
  private poured: { fill: number[]; odd: number[] } | null = null;

  /** the aim moved: a diagram shades the new piece */
  aimAt(id: string | null) {
    if (this.aimed === id) return;
    this.aimed = id;
    if (!this.venn || !this.eq) return;
    const pic = vennPicture(this.eq, id);
    if (pic) this.drawSets(pic, true);
  }

  private drawSets(pic: VennPic, animate: boolean) {
    const kin = !!this.venn && this.venn.letters.join() === pic.letters.join(), n = pic.letters.length;
    const from = kin && this.poured ? this.poured : { fill: bitsOf(0, n), odd: bitsOf(0, n) }, to = { fill: bitsOf(pic.shade, n), odd: bitsOf(pic.odd, n) };
    this.venn = pic;
    cancelAnimationFrame(this.raf);
    this.morph = null;
    if (!kin) this.fade = 0;
    const still = kin && !animate && [0, 1].every(k => (k ? to.odd : to.fill).every((v, i) => v === (k ? from.odd : from.fill)[i]));
    const t0 = performance.now(), go = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
    const tick = () => {
      const t = still ? 1 : Math.min(1, (performance.now() - t0) / 340), s = 1 - Math.pow(1 - t, 3);
      this.poured = { fill: go(from.fill, to.fill, s), odd: go(from.odd, to.odd, s) };
      this.fade = Math.max(this.fade, Math.min(1, t * 2));
      this.render();
      if (t < 1) this.raf = requestAnimationFrame(tick);
    };
    tick();
  }

  private renderSets(P: VennPic) {
    this.caption = P.note;
    if (!P.letters.length) return;
    const { fill, odd } = this.poured ?? { fill: bitsOf(P.shade, P.letters.length), odd: bitsOf(P.odd, P.letters.length) };
    drawVenn(this.ctx, P, this.W, this.H, fill, odd, { a: css(P.odd ? '--graph-b' : '--graph-a'), ink: css('--ink'), muted: css('--muted'), odd: css('--amber'), font: css('--math-font') }, this.fade);
  }

  // ---------- 2D pieces ----------

  /** the grid, axes and labels: the same from frame to frame while the view stands still, so they
   *  are drawn once into their own canvas and copied in (a step's curve morph redraws only curves) */
  private gridCache: { key: string; img: HTMLCanvasElement } | null = null;
  private box: { w: number; h: number; pw: number; ph: number } | null = null;
  /** the caption under the graph, written only when it changes (render runs every frame of a morph) */
  private html = '';
  private set caption(v: string) { if (v !== this.html) { this.html = v; this.note.innerHTML = v; upgradeMath(this.note, 14); } }
  private get caption(): string { return this.html; }
  private set captionText(v: string) { this.caption = v.replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  private grid(X: (x: number) => number, Y: (y: number) => number, ux: (p: number) => number, uy: (p: number) => number, xl: string, yl: string) {
    const { W, H } = this, pw = this.canvas.width, ph = this.canvas.height;
    const theme = themeKey();
    const key = [W, H, pw, ph, this.view.cx, this.view.cy, this.view.span, xl, yl, theme].join('|');
    if (this.gridCache?.key !== key) {
      const img = this.gridCache?.img ?? document.createElement('canvas');
      img.width = pw; img.height = ph;
      const g = img.getContext('2d')!;
      g.setTransform(pw / W, 0, 0, ph / H, 0, 0);
      this.drawGrid(g, X, Y, ux, uy, xl, yl);
      this.gridCache = { key, img };
    }
    const c = this.ctx;
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
    c.drawImage(this.gridCache.img, 0, 0);
    c.restore();
    c.globalAlpha = 1;
  }

  private drawGrid(c: CanvasRenderingContext2D, X: (x: number) => number, Y: (y: number) => number, ux: (p: number) => number, uy: (p: number) => number, xl: string, yl: string) {
    const { W, H } = this;
    const step = niceStep(this.view.span / 5);
    const minor = step / (String(step / Math.pow(10, Math.floor(Math.log10(step)))).startsWith('2') ? 4 : 5);
    const lines = (st: number) => {
      c.beginPath();
      for (let x = Math.ceil(ux(0) / st) * st; x <= ux(W); x += st) { c.moveTo(Math.round(X(x)) + 0.5, 0); c.lineTo(Math.round(X(x)) + 0.5, H); }
      for (let y = Math.ceil(uy(H) / st) * st; y <= uy(0); y += st) { c.moveTo(0, Math.round(Y(y)) + 0.5); c.lineTo(W, Math.round(Y(y)) + 0.5); }
      c.stroke();
    };
    c.lineWidth = 1;
    c.strokeStyle = css('--grid'); lines(minor);
    c.strokeStyle = css('--grid-major') || css('--grid'); lines(step);
    c.strokeStyle = css('--axis'); c.lineWidth = 1.25;
    c.beginPath();
    c.moveTo(Math.round(X(0)) + 0.5, 0); c.lineTo(Math.round(X(0)) + 0.5, H);
    c.moveTo(0, Math.round(Y(0)) + 0.5); c.lineTo(W, Math.round(Y(0)) + 0.5);
    c.stroke();
    // labels with a halo, pinned to the edge when the axis is off screen
    c.font = `11.5px ${css('--ui-font')}`;
    c.lineWidth = 3; c.strokeStyle = css('--desk'); c.fillStyle = css('--graph-label') || css('--muted');
    const halo = (t: string, x: number, y: number) => { c.strokeText(t, x, y); c.fillText(t, x, y); };
    c.textAlign = 'center'; c.textBaseline = 'top';
    const ly = Math.min(H - 16, Math.max(4, Y(0) + 4));
    for (let x = Math.ceil(ux(0) / step) * step; x <= ux(W); x += step) if (Math.abs(x) > step / 1e6 && X(x) > 14 && X(x) < W - 14) halo(fmt(x), X(x), ly);
    c.textAlign = 'right'; c.textBaseline = 'middle';
    const lx = Math.min(W - 6, Math.max(30, X(0) - 5));
    for (let y = Math.ceil(uy(H) / step) * step; y <= uy(0); y += step) if (Math.abs(y) > step / 1e6 && Y(y) > 10 && Y(y) < H - 10) halo(fmt(y), lx, Y(y));
    c.font = `italic 13px ${css('--math-font')}`;
    c.fillStyle = css('--ink');
    c.textAlign = 'right'; c.textBaseline = 'bottom';
    halo(xl, W - 6, Math.min(H - 4, Math.max(16, Y(0) - 4)));
    if (yl) { c.textAlign = 'left'; c.textBaseline = 'top'; halo(yl, Math.min(W - 16, Math.max(4, X(0) + 6)), 6); }
  }

  private curve(ys: number[], N: number, Y: (y: number) => number, color: string) {
    const { W, H } = this, c = this.ctx;
    c.strokeStyle = color; c.lineWidth = 2.5; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    let pen = false;
    ys.forEach((y, i) => {
      const py = Y(y);
      if (!Number.isFinite(py) || py < -H || py > 2 * H) { pen = false; return; }
      const px = (i / N) * W;
      if (pen && Math.abs(py - Y(ys[i - 1])) > H) pen = false;
      pen ? c.lineTo(px, py) : c.moveTo(px, py);
      pen = true;
    });
    c.stroke();
  }

  private dot(x: number, y: number, color: string, hollow = false) {
    const c = this.ctx;
    c.beginPath(); c.arc(x, y, hollow ? 5 : 4.5, 0, Math.PI * 2);
    c.fillStyle = hollow ? css('--desk') : color; c.fill();
    c.strokeStyle = hollow ? color : css('--desk'); c.lineWidth = hollow ? 2.5 : 2; c.stroke();
  }

  private label(x: number, y: number, text: string, faint = false) {
    const { W } = this, c = this.ctx;
    c.font = `500 12px ${css('--ui-font')}`;
    const w = c.measureText(text).width + 14, h = 22;
    let bx = x + 10, by = y - h - 8;
    if (bx + w > W - 4) bx = x - w - 10;
    if (by < 4) by = y + 10;
    c.globalAlpha = faint ? 0.8 : 1;
    c.fillStyle = css('--bg');
    c.strokeStyle = css('--line');
    c.lineWidth = 1;
    c.beginPath(); c.roundRect(bx, by, w, h, 6); c.fill(); c.stroke();
    c.fillStyle = css('--ink'); c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(text, bx + 7, by + h / 2 + 0.5);
    c.globalAlpha = 1;
  }

  private implicit(eq: Eq, hx: string, vy: string, ux: (p: number) => number, uy: (p: number) => number, color: string, alpha: number, dashed = false) {
    const { W, H } = this, c = this.ctx;
    const K = `2 ${key(eq)}${defsSig.v} ${hx} ${vy} ${this.viewKey()}`;
    const per = this.cost(K, () => evaluate(eq, { [hx]: ux(W * 0.37), [vy]: uy(H * 0.61) }));
    // about 1.5 s of work at most, done in the background when it is that slow
    const n = Math.max(30, Math.min(150, Math.floor(Math.sqrt((1500 / per) * W / H)))), m = Math.round(n * H / W);
    const F = this.sampleGrid(K, n, m, (i, j) => evaluate(eq, { [hx]: ux(i / n * W), [vy]: uy(j / m * H) }));
    if (!F) return;
    c.strokeStyle = color; c.lineWidth = alpha < 1 ? 2 : 2.5; c.lineCap = 'round';
    c.globalAlpha = alpha * this.fade;
    c.beginPath();
    const px = (i: number) => i / n * W, py = (j: number) => j / m * H;
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const v = [F[j][i], F[j][i + 1], F[j + 1][i + 1], F[j + 1][i]];
      if (!v.every(Number.isFinite)) continue;
      const pts: [number, number][] = [];
      const edge = (a: number, b: number, x0: number, y0: number, x1: number, y1: number) => {
        if ((a < 0) !== (b < 0)) { const t = a / (a - b); pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]); }
      };
      edge(v[0], v[1], px(i), py(j), px(i + 1), py(j));
      edge(v[1], v[2], px(i + 1), py(j), px(i + 1), py(j + 1));
      edge(v[3], v[2], px(i), py(j + 1), px(i + 1), py(j + 1));
      edge(v[0], v[3], px(i), py(j), px(i), py(j + 1));
      if (pts.length < 2) continue;
      if (dashed && (i + j) % 6 < 3) continue;
      // skip poles: a sign change through infinity, not through zero
      const mid = evaluate(eq, { [hx]: ux(px(i + 0.5)), [vy]: uy(py(j + 0.5)) });
      if (Math.abs(mid) > 4 * Math.max(...v.map(Math.abs))) continue;
      c.moveTo(...pts[0]); c.lineTo(...pts[1]);
      if (pts.length === 4) { c.moveTo(...pts[2]); c.lineTo(...pts[3]); }
    }
    c.stroke();
    c.globalAlpha = this.fade;
  }
}

/** The solution surface of a 3-variable equation, by marching tetrahedra: sample the
 *  equation (lhs − rhs) on a 3D grid, split each cube into six tetrahedra, and put a
 *  triangle (or two) wherever the sign changes. Seamless for any implicit surface. */
export function surface(eq: Eq, vx: string, vy: string, vz: string, R: number, n = 30): Quad[] {
  const g = (i: number) => -R + (2 * R * i) / n;
  const N = n + 1;
  const F = new Float64Array(N * N * N);
  const env: Record<string, number> = {};
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let k = 0; k < N; k++) {
    env[vx] = g(i); env[vy] = g(j); env[vz] = g(k);
    F[(i * N + j) * N + k] = evaluate(eq, env);
  }
  const at = (p: number[]) => { env[vx] = p[0]; env[vy] = p[1]; env[vz] = p[2]; return evaluate(eq, env); };
  const TETS = [[0, 1, 3, 7], [0, 3, 2, 7], [0, 2, 6, 7], [0, 6, 4, 7], [0, 4, 5, 7], [0, 5, 1, 7]];
  const out: Quad[] = [];
  const P: [number, number, number][] = Array.from({ length: 8 }, () => [0, 0, 0]);
  const V = new Array<number>(8);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    let ok = true, neg = 0;
    for (let c = 0; c < 8; c++) {
      const a = i + (c & 1), b = j + ((c >> 1) & 1), d = k + ((c >> 2) & 1);
      const v = F[(a * N + b) * N + d];
      if (!Number.isFinite(v)) { ok = false; break; }
      V[c] = v; if (v < 0) neg++;
      P[c][0] = g(a); P[c][1] = g(b); P[c][2] = g(d);
    }
    if (!ok || neg === 0 || neg === 8) continue;
    const big = Math.max(...V.map(Math.abs));
    for (const t of TETS) {
      const ins = t.filter(c => V[c] < 0), outs = t.filter(c => V[c] >= 0);
      if (!ins.length || !outs.length) continue;
      const cut = (a: number, b: number): [number, number, number] => {
        const u = V[a] / (V[a] - V[b]);
        return [P[a][0] + (P[b][0] - P[a][0]) * u, P[a][1] + (P[b][1] - P[a][1]) * u, P[a][2] + (P[b][2] - P[a][2]) * u];
      };
      const tris: [number, number, number][][] = [];
      if (ins.length === 1 || outs.length === 1) {
        const [lone, rest] = ins.length === 1 ? [ins[0], outs] : [outs[0], ins];
        tris.push(rest.map(r => cut(lone, r)));
      } else {
        const [a, b] = ins, [c, d] = outs;
        const q = [cut(a, c), cut(a, d), cut(b, d), cut(b, c)];
        tris.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]);
      }
      for (const tri of tris) {
        // a sign change through a pole (like 1/x) isn't a surface
        const m = [0, 1, 2].map(ax => (tri[0][ax] + tri[1][ax] + tri[2][ax]) / 3);
        if (Math.abs(at(m)) > 0.5 * big) continue;
        // smooth shading: the normal is the equation's gradient, not the facet's
        const e = (2 * R) / n / 4;
        const grad = [0, 1, 2].map(ax => { const p1 = [...m], p2 = [...m]; p1[ax] += e; p2[ax] -= e; return at(p1) - at(p2); });
        out.push({ p: tri, n: grad.every(Number.isFinite) && grad.some(v => v) ? grad : cross(sub(tri[1], tri[0]), sub(tri[2], tri[0])) });
      }
    }
  }
  return out;
}

function findRoots(f: (i: number) => number, N: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < N; i++) {
    const a = f(i), b = f(i + 1);
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    if (a === 0) { out.push(i); continue; }
    if ((a < 0) !== (b < 0) && Math.abs(a - b) < 1e6) out.push(i + a / (a - b));
  }
  return out;
}

/** the zero of f in [a, b] where f changes sign, or null when the change is a pole (1/(x − 1) at 1)
 *  and not a crossing: there f blows up instead of closing in on 0 */
function bisectRoot(f: (x: number) => number, a: number, b: number, steps = 60): number | null {
  const fa = f(a), fb = f(b);
  if (fa === 0) return a;
  for (let k = 0; k < steps && b - a > 1e-13; k++) { const m = (a + b) / 2; (f(a) < 0) === (f(m) < 0) ? (a = m) : (b = m); }
  const m = (a + b) / 2, fm = f(m);
  return Number.isFinite(fm) && Math.abs(fm) <= 1e-3 * Math.min(Math.abs(fa), Math.abs(fb)) + 1e-9 ? m : null;
}

function niceStep(raw: number) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / p;
  return (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10) * p;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sub = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
const dot = (a: number[], b: number[]) => a.reduce((s, v, i) => s + v * b[i], 0);
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: number[]) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);
function hexRgb(h: string): number[] {
  const m = h.replace('#', '');
  const v = m.length === 3 ? m.split('').map(x => x + x) : [m.slice(0, 2), m.slice(2, 4), m.slice(4, 6)];
  return v.map(x => parseInt(x, 16));
}

/** where eq and one of the others both hold in view, by Newton's method from a grid of starts (cached) */
const crossCache = new Map<string, number[][]>();
function crossings(eq: Eq, others: Eq[], hx: string, vy: string, [x0, x1]: number[], [y0, y1]: number[]): number[][] {
  const k = [defsSig.v, toText(eq), ...others.map(o => toText(o)), x0, x1, y0, y1].join('|');
  const hit = crossCache.get(k);
  if (hit) return hit;
  const out: number[][] = [];
  const F = (e: Eq) => (x: number, y: number) => evaluate(e.lhs, { [hx]: x, [vy]: y }) - evaluate(e.rhs, { [hx]: x, [vy]: y });
  const f = F(eq), tol = 1e-9 * (Math.abs(x1 - x0) + Math.abs(y1 - y0));
  for (const o of others) {
    const g = F(o);
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
      let x = x0 + ((x1 - x0) * i) / 8, y = y0 + ((y1 - y0) * j) / 8;
      for (let n = 0; n < 40; n++) {
        const h = 1e-6 * (1 + Math.abs(x) + Math.abs(y));
        const a = f(x, y), b = g(x, y);
        const fx = (f(x + h, y) - a) / h, fy = (f(x, y + h) - a) / h, gx = (g(x + h, y) - b) / h, gy = (g(x, y + h) - b) / h;
        const det = fx * gy - fy * gx;
        if (!Number.isFinite(det) || Math.abs(det) < 1e-14) break;
        const dx = (a * gy - b * fy) / det, dy = (b * fx - a * gx) / det;
        x -= dx; y -= dy;
        if (Math.abs(dx) + Math.abs(dy) < tol) break;
      }
      if (!(x >= x0 && x <= x1 && y >= y0 && y <= y1)) continue;
      if (!(Math.abs(f(x, y)) < 1e-7 && Math.abs(g(x, y)) < 1e-7)) continue;
      // a whole number or short decimal that Newton nearly hit is that number
      const sn = (t: number) => (Math.abs(t * 1000 - Math.round(t * 1000)) < 1e-6 ? Math.round(t * 1000) / 1000 : t);
      const q = [sn(x), sn(y)];
      if (!out.some(p => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) < 1e-5 * (1 + Math.abs(x1 - x0)))) out.push(q);
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  if (crossCache.size > 50) crossCache.clear();
  crossCache.set(k, out);
  return out;
}

/** a whole number, or a short decimal, that fmt shows exactly */
const exact = (x: number) => Math.abs(x * 1000 - Math.round(x * 1000)) < 1e-9;

const fmt = (x: number) => {
  const a = Math.abs(x);
  const r = a >= 100 ? Math.round(x * 10) / 10 : a >= 1 ? Math.round(x * 1000) / 1000 : Math.round(x * 10000) / 10000;
  return (r < 0 ? '−' : '') + Math.abs(r).toString();
};

/** where one curve is worth a look: zeros, the y-intercept, and peaks and dips (at most a dozen) */
function interesting(f: (x: number) => number, xs: number[], ys: number[]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const N = xs.length - 1;
  const push = (x: number) => { const y = f(x); if (Number.isFinite(y) && !out.some(p => Math.abs(p.x - x) < (xs[1] - xs[0]) * 3)) out.push({ x: Math.round(x * 1e9) / 1e9, y }); };
  for (const i of findRoots(i => ys[i], N)) {
    const m = bisectRoot(f, xs[Math.floor(i)], xs[Math.min(N, Math.ceil(i + 1e-9))]);
    if (m !== null) push(m);
  }
  if (xs[0] < 0 && xs[N] > 0) push(0);
  for (let i = 1; i < N; i++) {
    const d0 = ys[i] - ys[i - 1], d1 = ys[i + 1] - ys[i];
    if (!Number.isFinite(d0) || !Number.isFinite(d1) || d0 === 0 || (d0 > 0) === (d1 > 0)) continue;
    // a smooth turn, not a pole or a corner jump: golden-section search on the bracket
    if (Math.abs(d0) + Math.abs(d1) > Math.abs(ys[i]) + 1e3) continue;
    let a = xs[i - 1], b = xs[i + 1];
    const peak = d0 > 0, g = (Math.sqrt(5) - 1) / 2;
    for (let k = 0; k < 50; k++) {
      const m1 = b - g * (b - a), m2 = a + g * (b - a);
      (peak ? f(m1) > f(m2) : f(m1) < f(m2)) ? (b = m2) : (a = m1);
    }
    push((a + b) / 2);
  }
  return out.slice(0, 12);
}

/** an expression in a note, drawn as maths (see upgradeMath) */
function escapeText(n: Node, before = '') {
  return mathMark(before + toText(n));
}

