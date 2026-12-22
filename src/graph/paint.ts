// The graph's pens: colours read from the page once per theme, strokes, dots, and labels that keep
// clear of each other and of the edge.
import type { Node } from '../engine/ast';
import { Frame, Pt } from './frame';
import { Ticks, ticks } from './numbers';

/** what decides the colours: theme, look, and the system's dark mode */
let dark: MediaQueryList | null = null;
export const themeKey = () => { const d = document.documentElement; dark ??= matchMedia('(prefers-color-scheme: dark)'); return `${d.className}|${document.body.className}|${d.dataset.theme ?? ''}|${d.dataset.look ?? ''}|${d.dataset.accent ?? ''}|${dark.matches}`; };
/** a CSS colour, remembered until the theme changes: getComputedStyle in a frame forces the page's
 *  styles to be worked out right there, and the graph asks for colours every frame */
const memo = new Map<string, string>();
let theme = '';
export function css(name: string): string {
  const t = themeKey();
  if (t !== theme) { memo.clear(); theme = t; }
  let v = memo.get(name);
  if (v === undefined) { v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); memo.set(name, v); }
  return v;
}
export const HUES = ['--graph-a', '--graph-b', '--graph-c', '--graph-d', '--graph-e', '--graph-f'];
export const hue = (i: number) => css(HUES[i % HUES.length]);

/** the formula a curve is drawn from: n in the letter v, the others given. swapped: it lies on its side, x = f(y) */
export interface Source { n: Node; v: string; given: Record<string, number>; swapped?: boolean }

interface Tag { x: number; y: number; text: string; color: string; loud: boolean; /** where it may go (its middle), best first; else round its point */ at?: Pt[] }

export class Pen {
  private tags: Tag[] = [];
  /** points along the curves drawn so far, which labels keep off */
  private ink: Pt[] = [];
  constructor(readonly c: CanvasRenderingContext2D, readonly F: Frame, readonly fade: number) { c.lineJoin = 'round'; c.lineCap = 'round'; }

  /** true when this pen has a grid of its own (figure.ts): none is drawn under it */
  ground(_names: [string, string], _angle: [boolean, boolean]) { return false; }

  pieces(ps: Pt[][], color: string, opts: { width?: number; alpha?: number; dash?: number[]; of?: Source } = {}) {
    const { c } = this;
    c.save();
    c.strokeStyle = color; c.lineWidth = opts.width ?? 2.5; c.globalAlpha = (opts.alpha ?? 1) * this.fade; c.setLineDash(opts.dash ?? []);
    c.beginPath();
    for (const p of ps) p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke(); c.restore();
    this.keepOff(ps, opts.width);
  }
  /** labels stay off these lines, unless they are thin */
  protected keepOff(ps: Pt[][], width = 2.5) {
    if (width >= 2) for (const p of ps) for (let i = 0; i < p.length; i++) { const [x, y] = p[i], q = p[i + 1]; this.ink.push([x, y]); if (q) for (let k = 1, n = Math.min(60, Math.hypot(q[0] - x, q[1] - y) / 10); k < n; k++) this.ink.push([x + (q[0] - x) * k / n, y + (q[1] - y) * k / n]); }
  }

  /** pairs of ends, as contour() gives them */
  segments(s: number[], color: string, opts: { width?: number; alpha?: number; dashed?: boolean } = {}) {
    const { c } = this;
    c.save();
    c.strokeStyle = color; c.lineWidth = opts.width ?? 2.5; c.globalAlpha = (opts.alpha ?? 1) * this.fade;
    c.beginPath();
    // short bits in no order can't take a dash pattern: leave gaps by where they are
    for (let i = 0; i < s.length; i += 4) { if (opts.dashed && Math.floor((s[i] + s[i + 1]) / 7) % 2) continue; c.moveTo(s[i], s[i + 1]); c.lineTo(s[i + 2], s[i + 3]); this.ink.push([s[i], s[i + 1]]); }
    c.stroke(); c.restore();
  }

  /** of: the first and last points stand on the axis, and between them this curve runs */
  fill(ps: Pt[][], color: string, alpha: number, _of?: Source) {
    const { c } = this;
    c.save();
    c.fillStyle = color; c.globalAlpha = alpha * this.fade;
    c.beginPath();
    for (const p of ps) { p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); }
    c.fill(); c.restore();
  }

  dot(x: number, y: number, color: string, opts: { ring?: boolean; r?: number } = {}) {
    const { c } = this, { ring = false, r = ring ? 5 : 4.5 } = opts;
    c.save();
    c.globalAlpha = this.fade;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = ring ? css('--desk') : color; c.fill();
    c.strokeStyle = ring ? color : css('--desk'); c.lineWidth = ring ? 2.5 : 2; c.stroke();
    c.restore();
  }

  /** a dot to take hold of (none on paper) */
  knob(x: number, y: number, color: string, r: number) { this.dot(x, y, color, { ring: true, r }); }

  /** from one point to another. hot: its tip can be taken hold of */
  arrow([x0, y0]: Pt, [x1, y1]: Pt, color: string, hot = false) {
    const { c, fade } = this, l = Math.hypot(x1 - x0, y1 - y0);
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

  /** a label for this point, placed with the others once everything is drawn. loud: in a box, on top */
  tag(x: number, y: number, text: string, color = css('--ink'), loud = false) { this.tags.push({ x, y, text, color, loud }); }
  /** a label for a part of the picture, in the first of these places that is clear */
  name(at: Pt[], text: string) { this.tags.push({ x: 0, y: 0, text, color: css('--ink'), loud: false, at }); }

  /** where each label goes: the corner round its point with the least drawn under it, inside the view and
   *  clear of the others; one with no room is left out */
  protected placed(): { t: Tag; x: number; y: number; w: number; h: number }[] {
    const { c, F } = this, taken: [number, number, number, number][] = [], out: ReturnType<Pen['placed']> = [];
    for (const t of [...this.tags].sort((a, b) => +b.loud - +a.loud)) {
      const w = write(c, t.text, 0, 0, true) + 14, h = 22;
      const inside = ([x, y]: Pt): Pt => (t.loud ? [Math.max(4, Math.min(F.W - w - 4, x)), Math.max(4, Math.min(F.H - h - 4, y))] : [x, y]);
      const round = t.at?.map(([x, y]) => [x - w / 2, y - h / 2]) ?? [[t.x + 8, t.y - h - 6], [t.x - w - 8, t.y - h - 6], [t.x + 8, t.y + 6], [t.x - w - 8, t.y + 6], [t.x + 14, t.y - h / 2], [t.x - w - 14, t.y - h / 2]];
      const spots = round.map(p => inside(p as Pt))
        .filter(([x, y]) => x >= 2 && y >= 2 && x + w <= F.W - 2 && y + h <= F.H - 2 && !taken.some(([a, b, p, q]) => x < a + p && a < x + w && y < b + q && b < y + h));
      if (!spots.length) continue;
      const under = ([x, y]: Pt) => this.ink.reduce((n, [a, b]) => n + (a > x - 2 && a < x + w + 2 && b > y && b < y + h ? 1 : 0), 0);
      const [x, y] = t.loud ? spots[0] : spots.map(p => ({ p, n: under(p) })).sort((a, b) => a.n - b.n)[0].p;
      taken.push([x, y, w, h]);
      out.push({ t, x, y, w, h });
    }
    return out;
  }
  /** the labels, once everything is drawn */
  flush() {
    const { c } = this;
    c.save();
    c.globalAlpha = this.fade;
    for (const { t, x, y, w, h } of this.placed()) {
      if (t.loud) { c.fillStyle = css('--bg'); c.strokeStyle = css('--line'); c.lineWidth = 1; c.beginPath(); c.roundRect(x, y, w, h, 6); c.fill(); c.stroke(); }
      else { c.lineWidth = 4; c.strokeStyle = css('--desk'); write(c, t.text, x + 7, y + h / 2, false, true); }
      c.fillStyle = t.color;
      write(c, t.text, x + 7, y + h / 2);
    }
    c.restore();
    this.tags = []; this.ink = [];
  }
}

/** maths on the canvas: a letter by itself leans, numbers and names stand up. Gives its width */
export function write(c: CanvasRenderingContext2D, text: string, x: number, y: number, measure = false, halo = false): number {
  c.textAlign = 'left'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  let w = 0;
  for (const run of text.match(/[A-Za-zα-ωθ]+|[^A-Za-zα-ωθ]+/g) ?? []) {
    c.font = `${/^[A-Za-zα-ωθ]$/.test(run) && run !== 'π' && run !== 'e' ? 'italic ' : ''}14px ${css('--math-font')}`;
    if (!measure) { if (halo) c.strokeText(run, x + w, y + 0.5); else c.fillText(run, x + w, y + 0.5); }
    w += c.measureText(run).width;
  }
  return w;
}

/** The grid, the axes and their numbers. angle: which axes are angles, numbered in parts of π */
export function drawGrid(c: CanvasRenderingContext2D, F: Frame, angle: [boolean, boolean]) {
  const { W, H } = F, tx = ticks(W / F.sx / Math.max(3, W / 62), angle[0]), ty = ticks(H / F.sy / Math.max(3, H / 52), angle[1]);
  const even = Math.abs(F.view.tall - 1) < 1e-6 && !angle[0] && !angle[1];
  // the same step both ways while a unit is square, so the grid is too
  if (even) Object.assign(ty, tx);
  const each = (t: Ticks, step: number, lo: number, hi: number, f: (v: number) => void) => { for (let k = Math.ceil(lo / step); k <= hi / step + 1e-9; k++) f(k * step); void t; };
  const lines = (sx: number, sy: number) => {
    c.beginPath();
    each(tx, sx, F.x0, F.x1, x => { const p = Math.round(F.X(x)) + 0.5; c.moveTo(p, 0); c.lineTo(p, H); });
    each(ty, sy, F.y0, F.y1, y => { const p = Math.round(F.Y(y)) + 0.5; c.moveTo(0, p); c.lineTo(W, p); });
    c.stroke();
  };
  c.lineWidth = 1;
  c.strokeStyle = css('--grid'); lines(tx.minor, ty.minor);
  c.strokeStyle = css('--grid-major') || css('--grid'); lines(tx.step, ty.step);
  c.strokeStyle = css('--axis'); c.lineWidth = 1.25;
  const ax = Math.round(F.X(0)) + 0.5, ay = Math.round(F.Y(0)) + 0.5;
  c.beginPath(); c.moveTo(ax, 0); c.lineTo(ax, H); c.moveTo(0, ay); c.lineTo(W, ay); c.stroke();
  // numbers with a halo, pinned to the edge when the axis is off screen
  c.font = `11.5px ${css('--ui-font')}`;
  c.lineWidth = 3; c.lineJoin = 'round'; c.strokeStyle = css('--desk'); c.fillStyle = css('--graph-label') || css('--muted');
  const halo = (t: string, x: number, y: number) => { c.strokeText(t, x, y); c.fillText(t, x, y); };
  c.textAlign = 'center'; c.textBaseline = 'top';
  const ly = Math.min(H - 16, Math.max(4, F.Y(0) + 4));
  each(tx, tx.step, F.x0, F.x1, x => { if (Math.abs(x) > tx.step / 1e6 && F.X(x) > 14 && F.X(x) < W - 22) halo(tx.text(x), F.X(x), ly); });
  c.textAlign = 'right'; c.textBaseline = 'middle';
  const lx = Math.min(W - 6, Math.max(30, F.X(0) - 5));
  each(ty, ty.step, F.y0, F.y1, y => { if (Math.abs(y) > ty.step / 1e6 && F.Y(y) > 22 && F.Y(y) < H - 10) halo(ty.text(y), lx, F.Y(y)); });
}
/** the letters of the axes, at their ends, on the side a curve leaves free */
export function nameAxes(pen: Pen, [h, v]: [string, string]) {
  const { W, H } = pen.F, y = Math.min(H - 14, Math.max(14, pen.F.Y(0))), x = Math.min(W - 14, Math.max(14, pen.F.X(0)));
  if (h) pen.name([[W - 15, y - 12], [W - 15, y + 12], [W - 15, y - 30]], h);
  if (v) pen.name([[x + 12, 14], [x - 12, 14], [x + 12, 34]], v);
}
