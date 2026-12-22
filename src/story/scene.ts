// One picture in C: what the thing you are working on looks like, and what a move does to it. A scene
// is drawn at a moment: `i` is how far it has come in (0 to 1), `t` how far the move has played.
import type { Pt } from '../graph/frame';
import { css } from '../graph/paint';

export interface Scene {
  /** the same key is the same picture before its move plays, so the next move starts from it as it stands */
  base: string;
  /** what the move does, in a few words; its maths is drawn as maths */
  say: string;
  /** how long the move takes to play */
  ms: number;
  draw(c: CanvasRenderingContext2D, W: number, H: number, t: number, i: number): void;
}

/** the part of t between a and b, eased: a scene in chapters */
export const part = (t: number, a: number, b: number) => { const u = Math.min(1, Math.max(0, (t - a) / (b - a))); return u * u * (3 - 2 * u); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** a line of small text that rolls from one to the other, as a counter does */
export function roll(c: CanvasRenderingContext2D, from: string, to: string, x: number, y: number, t: number, align: CanvasTextAlign = 'center', color = css('--muted')) {
  c.save();
  c.font = `${/^[a-zα-ω]$/.test(from) ? 'italic 13px' : '11.5px'} ${css('--math-font')}`; c.textAlign = align; c.textBaseline = 'middle'; c.fillStyle = color;
  const w = Math.max(c.measureText(from).width, c.measureText(to).width) + 4, x0 = align === 'left' ? x - 2 : align === 'right' ? x - w + 2 : x - w / 2;
  c.beginPath(); c.rect(x0, y - 8, w, 16); c.clip();
  if (from === to || t <= 0) c.fillText(from, x, y);
  else if (t >= 1) c.fillText(to, x, y);
  else { c.fillText(from, x, y - 15 * t); c.fillText(to, x, y + 15 * (1 - t)); }
  c.restore();
}

/** a straight or curved stroke */
export function stroke(c: CanvasRenderingContext2D, ps: Pt[], color: string, width = 2, alpha = 1, dash: number[] = []) {
  if (ps.length < 2 || alpha <= 0) return;
  c.save();
  c.strokeStyle = color; c.lineWidth = width; c.globalAlpha *= alpha; c.lineJoin = c.lineCap = 'round'; c.setLineDash(dash);
  c.beginPath(); ps.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
  c.restore();
}
export function shape(c: CanvasRenderingContext2D, ps: Pt[], color: string, alpha: number) {
  if (ps.length < 3 || alpha <= 0) return;
  c.save();
  c.fillStyle = color; c.globalAlpha *= alpha;
  c.beginPath(); ps.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill();
  c.restore();
}
export function dot(c: CanvasRenderingContext2D, x: number, y: number, color: string, r = 4, ring = false) {
  c.save();
  c.beginPath(); c.arc(x, y, r, 0, 7);
  c.fillStyle = ring ? css('--bg') : color; c.fill();
  c.strokeStyle = ring ? color : css('--bg'); c.lineWidth = 2; c.stroke();
  c.restore();
}
/** from a point, this far */
export function arrow(c: CanvasRenderingContext2D, [a, b]: Pt, [u, v]: Pt, color: string, alpha: number) {
  const l = Math.hypot(u, v);
  if (l < 2.5) return;
  const [p, q] = [u / l, v / l], z: Pt = [a + u, b + v];
  stroke(c, [[a, b], z], color, 2.4, alpha); stroke(c, [[z[0] - p * 6 - q * 4, z[1] - q * 6 + p * 4], z, [z[0] - p * 6 + q * 4, z[1] - q * 6 - p * 4]], color, 2.4, alpha);
}
/** a letter or a small formula beside something in the picture: letters lean, the rest stands */
export function name(c: CanvasRenderingContext2D, text: string, x: number, y: number, color = css('--ink'), size = 14, alpha = 1, align: 'left' | 'center' | 'right' = 'center', halo = true) {
  if (alpha <= 0) return;
  c.save();
  c.globalAlpha *= alpha; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = color; c.strokeStyle = css('--bg'); c.lineWidth = 4; c.lineJoin = 'round';
  const runs = text.match(/[A-Za-zα-ωθ]+|[^A-Za-zα-ωθ]+/g) ?? [], font = (r: string) => `${/^[A-Za-zα-ωθ]{1,2}$/.test(r) && r !== 'π' ? 'italic ' : ''}${size}px ${css('--math-font')}`;
  const wide = runs.map(r => { c.font = font(r); return c.measureText(r).width; }), w = wide.reduce((s, x) => s + x, 0);
  let at = align === 'left' ? x : align === 'right' ? x - w : x - w / 2;
  runs.forEach((r, k) => { c.font = font(r); if (halo) c.strokeText(r, at, y); c.fillText(r, at, y); at += wide[k]; });
  c.restore();
}
