// The part of the plane a graph shows: from units to pixels and back, zooming at a point, and the view
// that holds what is worth seeing. Pure.

/** span: half the width in units. tall: how many times longer a unit is upward than across (1: a circle is round) */
export interface View { cx: number; cy: number; span: number; tall: number }
export type Pt = [number, number];
export const HOME: View = { cx: 0, cy: 0, span: 10, tall: 1 };

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const SPAN: [number, number] = [1e-3, 1e6];

/** one view at one size: everything drawn in a frame shares it */
export class Frame {
  readonly sx: number;
  readonly sy: number;
  constructor(readonly view: View, readonly W: number, readonly H: number) { this.sx = W / (2 * view.span); this.sy = this.sx * view.tall; }
  X = (x: number) => this.W / 2 + (x - this.view.cx) * this.sx;
  Y = (y: number) => this.H / 2 - (y - this.view.cy) * this.sy;
  ux = (px: number) => this.view.cx + (px - this.W / 2) / this.sx;
  uy = (py: number) => this.view.cy - (py - this.H / 2) / this.sy;
  get x0() { return this.ux(0); }
  get x1() { return this.ux(this.W); }
  get y0() { return this.uy(this.H); }
  get y1() { return this.uy(0); }
  get key() { const v = this.view; return `${v.cx}|${v.cy}|${v.span}|${v.tall}|${this.W}|${this.H}`; }
}

/** f times as much in view, the point under (px, py) staying where it is; along one axis only, if asked */
export function zoomAt(F: Frame, px: number, py: number, f: number, axis?: 'x' | 'y'): View {
  const { view: v } = F, x = F.ux(px), y = F.uy(py);
  const span = axis === 'y' ? v.span : clamp(v.span * f, ...SPAN);
  const tall = axis === 'x' ? v.tall * span / v.span : axis === 'y' ? v.tall / f : v.tall;
  const G = new Frame({ cx: 0, cy: 0, span, tall }, F.W, F.H);
  return { span, tall, cx: x - (px - F.W / 2) / G.sx, cy: y + (py - F.H / 2) / G.sy };
}

/** on the way from one view to another: zoom is even when it is a steady factor, not a steady amount */
export function between(a: View, b: View, t: number): View {
  const mix = (p: number, q: number) => p + (q - p) * t, geo = (p: number, q: number) => p * Math.pow(q / p, t);
  return { cx: mix(a.cx, b.cx), cy: mix(a.cy, b.cy), span: geo(a.span, b.span), tall: geo(a.tall, b.tall) };
}

/** The view that shows these points (where sides meet, turning points, corners of a closed curve):
 *  the usual one when they sit well inside it, else one around them and the origin's axes when near.
 *  A unit is as tall as it is wide unless that would squash the curve flat. close: these points are
 *  all there is to see (an area, arrows), so they fill the view however small; apart: each axis has a
 *  scale of its own (the terms of a sum) */
export function fit(pts: Pt[], W: number, H: number, close = false, apart = false): View {
  const ps = pts.filter(p => p.every(Number.isFinite)), ratio = (H || 1) / (W || 1), least = close ? 0.05 : 1;
  if (!ps.length || !close && ps.every(([x, y]) => Math.abs(x) <= 0.86 * HOME.span && Math.abs(y) <= 0.86 * HOME.span * ratio)) return HOME;
  const range = (k: 0 | 1) => {
    let lo = Math.min(...ps.map(p => p[k])), hi = Math.max(...ps.map(p => p[k]));
    // the axis stays in view when it is not much further than the points themselves
    const w = hi - lo, reach = Math.max(w, 0.6 * Math.max(Math.abs(lo), Math.abs(hi)), 2 * least);
    if (lo > 0 && lo < 2 * reach) lo = 0;
    if (hi < 0 && -hi < 2 * reach) hi = 0;
    const pad = Math.max((hi - lo) * 0.18, least);
    return [lo - pad, hi + pad];
  };
  const [xl, xh] = range(0), [yl, yh] = range(1);
  let span = Math.max((xh - xl) / 2, least), tall = 1;
  const up = (yh - yl) / 2, room = span * ratio;
  // zoom out for the height, unless that would shrink the curve to a sliver: then stretch the axis
  if (apart || up / ratio > Math.max(4 * span, 40)) tall = room / up;
  else span = Math.max(span, up / ratio);
  return { cx: (xl + xh) / 2, cy: (yl + yh) / 2, span, tall };
}
