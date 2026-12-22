// A flat picture as LaTeX: a pen that writes down what it is told to draw, and that as a pgfplots axis. A
// curve goes out as its formula when LaTeX would draw the same one from it (sampled and compared), else as
// points. What it writes, the page draws (doc/tex/plot.ts).
import { DEFS, Node, paramsOf } from '../engine/ast';
import { pgfmath } from '../doc/tex/pgfmath';
import { labelTex } from '../ui/mathlabel';
import type { Frame, Pt } from './frame';
import { ticks } from './numbers';
import { HUES, Pen, Source, css, hue } from './paint';

type Ink = string;
type Mark =
  | { k: 'line'; ps: Pt[][]; ink: Ink; width: number; alpha: number; dash: string; of?: Source }
  | { k: 'fill'; ps: Pt[][]; ink: Ink; alpha: number; of?: Source }
  | { k: 'dots'; at: Pt[]; ink: Ink; ring: boolean; r: number }
  | { k: 'arrow'; from: Pt; to: Pt; ink: Ink }
  | { k: 'words'; at: Pt; text: string; anchor: string };

/** colours that print well, by xcolor's own names, with their place on the colour wheel */
const INKS: [Ink, number][] = [['blue!70!black', 0.67], ['orange!85!black', 0.08], ['green!50!black', 0.33], ['violet', 0.79], ['magenta!80!black', 0.86], ['brown', 0.09], ['teal', 0.5], ['red!80!black', 0]];
/** the graph's colours in those, each the nearest one still free: what is orange on the screen is orange on paper */
function printed(colors: string[]): Map<string, Ink> {
  const free = [...INKS], out = new Map<string, Ink>();
  for (const c of colors) {
    if (out.has(c) || !free.length) continue;
    const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), d = hi - Math.min(r, g, b) || 1;
    const at = ((hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d) / 6 + 1) % 1, off = (h: number) => Math.min(Math.abs(h - at), 1 - Math.abs(h - at));
    out.set(c, free.splice(free.reduce((k, [, h], i) => (off(h) < off(free[k][1]) - 0.01 ? i : k), 0), 1)[0][0]);
  }
  return out;
}

/** the pen that writes down */
export class Sketch extends Pen {
  readonly marks: Mark[] = [];
  names: [string, string] = ['', ''];
  angle: [boolean, boolean] = [false, false];
  /** what a colour of the screen is on paper */
  private readonly inks = new Map<string, Ink>([[css('--muted'), 'gray'], [css('--faint'), 'gray'], ...printed(HUES.map((_, i) => hue(i))), [css('--ink'), 'black']]);
  constructor(c: CanvasRenderingContext2D, F: Frame) { super(c, F, 1); }

  /** the grid is the paper's own */
  override ground(names: [string, string], angle: [boolean, boolean]) { this.names = names; this.angle = angle; return true; }
  private inkOf = (color: string): Ink => this.inks.get(color) ?? 'black';
  override pieces(ps: Pt[][], color: string, o: { width?: number; alpha?: number; dash?: number[]; of?: Source } = {}) {
    this.keepOff(ps, o.width);
    const d = o.dash, last = this.marks[this.marks.length - 1], now = { k: 'line' as const, ps, ink: this.inkOf(color), width: o.width ?? 2.5, alpha: o.alpha ?? 1, dash: !d?.length ? '' : d[0] < 3 ? 'dotted' : 'dashed', of: o.of };
    // lines alike, one after the other (a grid), are one line with breaks in it
    if (last?.k === 'line' && !last.of && !now.of && last.ink === now.ink && last.width === now.width && last.alpha === now.alpha && last.dash === now.dash) last.ps = [...last.ps, ...ps]; else this.marks.push(now);
  }
  override segments(s: number[], color: string, o: { width?: number; alpha?: number; dashed?: boolean } = {}) {
    this.pieces(chained(s), color, { width: o.width, alpha: o.alpha, dash: o.dashed ? [4, 4] : undefined });
  }
  override fill(ps: Pt[][], color: string, alpha: number, of?: Source) { this.marks.push({ k: 'fill', ps: ps.length > 1 ? outline(ps) : ps, ink: this.inkOf(color), alpha, of }); }
  override dot(x: number, y: number, color: string, { ring = false, r = 4.5 }: { ring?: boolean; r?: number } = {}) {
    const last = this.marks[this.marks.length - 1], ink = this.inkOf(color);
    if (last?.k === 'dots' && last.ink === ink && last.ring === ring && last.r === r) last.at.push([x, y]); else this.marks.push({ k: 'dots', at: [[x, y]], ink, ring, r });
  }
  override knob() {}
  override arrow(from: Pt, to: Pt, color: string) { this.marks.push({ k: 'arrow', from, to, ink: this.inkOf(color) }); }
  /** the labels where the screen has them: on that side of their point */
  override flush() {
    for (const { t, x, y, w, h } of this.placed()) {
      if (t.at) { this.marks.push({ k: 'words', at: [x + w / 2, y + h / 2], text: t.text, anchor: '' }); continue; }
      const mid = y + h / 2, up = mid < t.y - 6 ? 'above' : mid > t.y + 6 ? 'below' : '', side = x + w / 2 < t.x ? 'left' : 'right';
      this.marks.push({ k: 'words', at: [t.x, t.y], text: t.text, anchor: `${up} ${side}`.trim() });
    }
  }
}

/** bits of line in any order, as the lines they make up */
function chained(s: number[]): Pt[][] {
  const id = (x: number, y: number) => `${Math.round(x * 50)},${Math.round(y * 50)}`, ends = new Map<string, number[]>(), used = new Set<number>(), out: Pt[][] = [];
  for (let i = 0; i < s.length; i += 4) for (const k of [id(s[i], s[i + 1]), id(s[i + 2], s[i + 3])]) ends.set(k, [...ends.get(k) ?? [], i]);
  const grow = (line: Pt[]) => {
    for (;;) {
      const [x, y] = line[line.length - 1], i = ends.get(id(x, y))?.find(j => !used.has(j));
      if (i === undefined) return line;
      used.add(i);
      line.push(id(s[i], s[i + 1]) === id(x, y) ? [s[i + 2], s[i + 3]] : [s[i], s[i + 1]]);
    }
  };
  for (let i = 0; i < s.length; i += 4) {
    if (used.has(i)) continue;
    used.add(i);
    const on = grow([[s[i], s[i + 1]], [s[i + 2], s[i + 3]]]);
    out.push(grow(on.reverse()));
  }
  return out;
}

/** many small shapes that tile a region, as its edge: a side two of them share is inside it */
function outline(ps: Pt[][]): Pt[][] {
  const id = ([x, y]: Pt) => `${Math.round(x * 50)},${Math.round(y * 50)}`, rows = new Map<number, number[]>(), cols = new Map<number, number[]>();
  const put = (m: Map<number, number[]>, k: number, v: number) => { const r = Math.round(k * 50), l = m.get(r); if (l) l.push(v); else m.set(r, [v]); };
  for (const p of ps) for (const [x, y] of p) { put(rows, y, x); put(cols, x, y); }
  for (const m of [rows, cols]) for (const [k, l] of m) m.set(k, [...new Set(l)].sort((a, b) => a - b));
  const next = new Map<string, Pt[]>(), start: Pt[] = [];
  const side = (a: Pt, b: Pt) => {
    const back = next.get(id(b)), j = back?.findIndex(q => id(q) === id(a)) ?? -1;
    if (j >= 0) { back!.splice(j, 1); return; }
    next.set(id(a), [...next.get(id(a)) ?? [], b]);
    start.push(a);
  };
  for (const p of ps) {
    // all turned the same way round
    const area = p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0), q = area < 0 ? [...p].reverse() : p;
    q.forEach((a, i) => {
      const b = q[(i + 1) % q.length], flat = Math.abs(a[1] - b[1]) < 1e-6, up = Math.abs(a[0] - b[0]) < 1e-6;
      // a smaller neighbour's corner stands on this side: it is two sides
      const on = flat ? rows.get(Math.round(a[1] * 50))! : up ? cols.get(Math.round(a[0] * 50))! : [], [lo, hi] = flat ? [a[0], b[0]] : [a[1], b[1]];
      const cuts = on.filter(t => t > Math.min(lo, hi) + 0.03 && t < Math.max(lo, hi) - 0.03).map((t): Pt => (flat ? [t, a[1]] : [a[0], t]));
      if (lo > hi) cuts.reverse();
      [a, ...cuts, b].reduce((u, v) => { if (id(u) !== id(v)) side(u, v); return v; });
    });
  }
  const out: Pt[][] = [];
  for (const a of start) {
    const loop: Pt[] = [a];
    for (let at = a; ;) {
      const to = next.get(id(at))?.pop();
      if (!to) break;
      if (id(to) === id(a)) { out.push(loop); break; }
      // (out and straight back is no part of the edge)
      if (loop.length > 1 && id(loop[loop.length - 2]) === id(to)) loop.pop(); else loop.push(to);
      at = to;
    }
  }
  return out;
}

/** f as pgfmath writes it, or null when it has no words for it */
function written(n: Node, names: Record<string, string>, over = 0): string | null {
  const put = (s: string, level: number) => (level < over ? `(${s})` : s), all = (ns: Node[], level: number) => { const s = ns.map(m => written(m, names, level)); return s.includes(null) ? null : s as string[]; };
  switch (n.k) {
    case 'num': return n.v < 0 ? put(String(n.v), 1) : /e/.test(String(n.v)) ? null : String(n.v);
    case 'sym': return names[n.name] ?? ({ π: 'pi', e: 'e' } as Record<string, string>)[n.name] ?? null;
    case 'neg': { const a = written(n.arg, names, 2); return a && put(`-${a}`, 1); }
    case 'add': { const t = all(n.terms, 1); return t && put(t.reduce((s, x) => (x[0] === '-' ? `${s} - ${x.slice(1)}` : `${s} + ${x}`)), 1); }
    case 'mul': { const t = all(n.factors, 2); return t && put(t.join('*'), 2); }
    case 'frac': { const a = written(n.num, names, 2), b = written(n.den, names, 3); return a && b && put(`${a}/${b}`, 2); }
    case 'sqrt': { const a = written(n.arg, names); return a && `sqrt(${a})`; }
    case 'pow': {
      if (n.base.k === 'sym' && n.base.name === 'e') { const a = written(n.exp, names); return a && `exp(${a})`; }
      // (an odd root of a negative number: LaTeX has none, so its sign goes in front)
      const e = n.exp, odd = e.k === 'frac' && e.den.k === 'num' && e.den.v % 2 === 1 && e.num.k === 'num' && Number.isInteger(e.num.v);
      const a = odd ? written(n.base, names) : written(n.base, names, 5), b = written(e, names, 5);
      if (odd) return a && b && put(`${(e.num as { v: number }).v % 2 ? `sign(${a})*` : ''}abs(${a})^${b}`, 2);
      return a && b && put(`${a}^${b}`, 4);
    }
    case 'fn': {
      const a = written(n.arg, names), as = ({ sin: 'sin(deg(', cos: 'cos(deg(', tan: 'tan(deg(', asin: 'rad(asin(', acos: 'rad(acos(', atan: 'rad(atan(', ln: 'ln(', log: 'log10(', abs: 'abs(' } as Record<string, string>)[n.name];
      return a && as ? `${as}${a}${as.split('(').slice(1).map(() => ')').join('')}` : null;
    }
    case 'call': {
      const d = DEFS.get(n.name), ps = d ? paramsOf(d) : [], a = ps.length === 1 ? written(n.arg, names, 5) : null;
      return a && written(d!.body, { ...names, [ps[0]]: a }, over);
    }
    default: return null;
  }
}

/** a label as LaTeX: a letter or a number by itself is maths too */
const words = (s: string) => { const t = labelTex(s); return t.includes('$') ? t : `$${t.replace(/−/g, '-')}$`; };

/** the picture as LaTeX, `wide` cm across */
export function figureTex(pen: Sketch, wide = 8.5): string {
  const { F, marks } = pen, digits = (r: number) => Math.max(0, Math.ceil(-Math.log10(r / 4000))), dx = digits(F.x1 - F.x0), dy = digits(F.y1 - F.y0);
  const rx = (x: number) => String(+x.toFixed(dx) || 0), ry = (y: number) => String(+y.toFixed(dy) || 0), at = ([x, y]: Pt) => `(${rx(F.ux(x))}, ${ry(F.uy(y))})`, axis = (p: Pt) => at(p).replace('(', '(axis cs:');
  // the limits a little rounder than the window's
  const lim = [F.x0, F.x1, F.y0, F.y1].map((v, i) => String(+v.toFixed(Math.max(0, (i < 2 ? dx : dy) - 1)) || 0));
  const out: string[] = [], put = (opts: (string | false)[], what: string) => out.push(`\\addplot[${opts.filter(Boolean).join(', ')}] ${what};`);
  const thick = (w: number) => (w >= 4 ? 'very thick' : w >= 2 ? 'thick' : w >= 1.3 ? 'semithick' : 'thin');
  const run = (ps: Pt[][]) => { const s = ps.flatMap(p => { const q = fewer(p); return q.length > 1 ? [q.map(at).join(' ')] : []; }); return s.length ? `coordinates {${s.join(' (nan, nan) ')}}` : null; };

  for (const m of marks) {
    if (m.k === 'line') {
      const look = [m.ink, thick(m.width), m.dash, m.alpha < 1 && `opacity=${+m.alpha.toFixed(2)}`], ps = inside(m.ps, F), f = m.of && ps.length <= 8 ? formula(m.of) : null;
      const by = f && ps.map(p => sampled(p, f, m.of!, F));
      if (by && by.every(Boolean)) { by.forEach(b => put([...look, `domain=${b!.from}:${b!.to}`, b!.samples !== 101 && `samples=${b!.samples}`], m.of!.swapped ? `({${f}}, {x})` : `{${f}}`)); continue; }
      const oval = !m.dash && ps.length === 1 && ellipse(m.ps[0], F, rx, ry);
      if (oval) { put([...look, 'domain=0:360'], oval); continue; }
      const c = run(ps.filter(p => p.some(q => Math.hypot(q[0] - p[0][0], q[1] - p[0][1]) > 0.5)));
      if (c) put([...look, ps.length > 1 && 'unbounded coords=jump'], c);
    } else if (m.k === 'fill') {
      const look = [`fill=${m.ink}`, `fill opacity=${+m.alpha.toFixed(2)}`, 'draw=none'], f = m.of && formula(m.of);
      for (const p of m.ps) {
        if (Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0)) < 2) continue;
        // the part under a curve, from its formula
        const b = f && sampled(p.slice(1, -1), f, m.of!, F);
        if (b) put([...look, `domain=${b.from}:${b.to}`, b.samples !== 101 && `samples=${b.samples}`], `{${f}} \\closedcycle`);
        else put(look, `coordinates {${fewer([...p, p[0]]).slice(0, -1).map(at).join(' ')}} -- cycle`);
      }
    } else if (m.k === 'dots') put([m.ink, 'only marks', `mark size=${+(m.r * 0.38).toFixed(1)}pt`, m.ring && 'thick', m.ring && 'mark options={fill=white}'], `coordinates {${m.at.filter(([x, y]) => x > -1 && y > -1 && x < F.W + 1 && y < F.H + 1).map(at).join(' ')}}`);
    else if (m.k === 'arrow') out.push(`\\draw[-stealth, very thick, ${m.ink}] ${axis(m.from)} -- ${axis(m.to)};`);
    else out.push(`\\node[${m.anchor ? `${m.anchor}, ` : ''}font=\\small] at ${axis(m.at)} {${words(m.text)}};`);
  }

  // an axis of angles is numbered in parts of π
  const turns = (k: 0 | 1) => {
    if (!pen.angle[k]) return '';
    const lo = k ? F.y0 : F.x0, hi = k ? F.y1 : F.x1, T = ticks((hi - lo) / 6, true), n = Array.from({ length: Math.floor(hi / T.step) - Math.ceil(lo / T.step) + 1 }, (_, i) => (Math.ceil(lo / T.step) + i) * T.step);
    return `${'xy'[k]}tick={${n.map(v => +v.toFixed(4)).join(', ')}}, ${'xy'[k]}ticklabels={${n.map(v => words(T.text(v))).join(', ')}},`;
  };
  const opts = [
    `scale only axis, width=${wide}cm, height=${+(wide * F.H / F.W).toFixed(1)}cm,`,
    `axis lines=middle,${pen.names.map((s, k) => (s ? ` ${'xy'[k]}label=${words(s)},` : '')).join('')}`,
    `xmin=${lim[0]}, xmax=${lim[1]}, ymin=${lim[2]}, ymax=${lim[3]},`,
    turns(0), turns(1),
    'tick label style={font=\\footnotesize}, samples=101,',
  ].filter(Boolean);
  return `\\begin{tikzpicture}\n  \\begin{axis}[\n${opts.map(l => `    ${l}\n`).join('')}  ]\n${out.map(l => `    ${l}\n`).join('')}  \\end{axis}\n\\end{tikzpicture}`;
}

function formula(s: Source): string | null {
  const names = Object.fromEntries(Object.entries(s.given).map(([k, v]) => [k, v < 0 ? `(${v})` : String(v)]));
  return written(s.n, { ...names, [s.v]: 'x' });
}
/** where this piece of the curve runs, and how many samples LaTeX needs to draw it as it is here; null when
 *  the formula says something else there (a root of a negative number is one place it does) */
function sampled(p: Pt[], text: string, s: Source, F: Frame): { from: string; to: string; samples: number } | null {
  const f = pgfmath(text);
  if (!f || p.length < 2) return null;
  const along = (q: Pt) => (s.swapped ? F.uy(q[1]) : F.ux(q[0])), up = (q: Pt) => (s.swapped ? q[0] : q[1]), y = (x: number) => { const v = f({ x }); return v === null ? NaN : s.swapped ? F.X(v) : F.Y(v); };
  const px = 1 / (s.swapped ? F.sy : F.sx), step = 10 ** Math.floor(Math.log10((s.swapped ? F.y1 - F.y0 : F.x1 - F.x0) / 1000));
  /** the line g goes through q, or beside it by less than you can see */
  const through = (g: (x: number) => number, q: Pt, hair: number) => { const x = along(q), t = up(q); return Math.abs(g(x) - t) < hair || (g(x - hair * px) - t) * (g(x + hair * px) - t) <= 0; };
  const tips = [p[0], p[p.length - 1]].sort((u, v) => along(u) - along(v));
  let fine = step;
  const [a, b] = tips.map((q, i) => {
    const out = i ? 1 : -1, t = up(q);
    let x = along(q);
    // where it runs off all but straight up, a hair along is far up: to where the picture has it
    if (!(Math.abs(y(x) - t) < 3)) {
      let [on, off] = [x - out * px, x + out * px];
      const side = Math.sign(y(on) - t);
      for (let k = 0; k < 40; k++) { const m = (on + off) / 2; if (Math.sign(y(m) - t) === side) on = m; else off = m; }
      x = on;
    }
    // in the fewest digits that say so
    for (let s = step; s >= step / 1000; s /= 10) {
      fine = Math.min(fine, s);
      for (const v of [Math.round(x / s) * s, (i ? Math.floor(x / s) : Math.ceil(x / s)) * s]) if (Math.abs(y(v) - t) < 3) return v;
    }
    return NaN;
  });
  if (!(b > a)) return null;
  const within = (x: number) => Math.min(b, Math.max(a, x)), held = p.filter(q => along(q) >= a && along(q) <= b);
  if (!held.every(q => through(x => y(within(x)), q, tips.includes(q) ? 3 : 0.6))) return null;
  const say = (v: number) => String(+v.toFixed(Math.max(0, -Math.round(Math.log10(fine)))) || 0);
  for (const samples of [2, 101, 201, 401]) {
    const h = (b - a) / (samples - 1), ys = Array.from({ length: samples }, (_, i) => y(a + h * i));
    const line = (x: number) => { const t = (within(x) - a) / h, i = Math.min(samples - 2, Math.floor(t)); return ys[i] + (ys[i + 1] - ys[i]) * (t - i); };
    if (held.every(q => through(line, q, tips.includes(q) ? 3 : 0.4))) return { from: say(a), to: say(b), samples };
  }
  return null;
}

/** the parts of the lines inside the window (and a few pixels round it) */
function inside(ps: Pt[][], F: Frame, m = 4): Pt[][] {
  const out: Pt[][] = [];
  for (const p of ps) {
    let now: Pt[] = [];
    const end = () => { if (now.length > 1) out.push(now); now = []; };
    for (let i = 1; i < p.length; i++) {
      const [[x, y], [u, v]] = [p[i - 1], p[i]];
      let a = 0, b = 1;
      for (const [q, r] of [[x - u, x + m], [u - x, F.W + m - x], [y - v, y + m], [v - y, F.H + m - y]]) { const t = r / q; if (!q) { if (r < 0) b = -1; } else if (q < 0) a = Math.max(a, t); else b = Math.min(b, t); }
      if (a > b) { end(); continue; }
      const on = (t: number): Pt => [x + (u - x) * t, y + (v - y) * t];
      if (a > 0 || !now.length) { end(); now = [on(a)]; }
      now.push(on(b));
      if (b < 1) end();
    }
    end();
  }
  return out;
}
/** the same line with fewer points: none more than a hair away from it */
function fewer(p: Pt[], hair = 0.15): Pt[] {
  if (p.length < 3) return p;
  const keep = new Set([0, p.length - 1]), go = (a: number, b: number) => {
    const [x, y] = p[a], [u, v] = [p[b][0] - x, p[b][1] - y], l = Math.hypot(u, v);
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) { const d = l ? Math.abs((p[i][0] - x) * v - (p[i][1] - y) * u) / l : Math.hypot(p[i][0] - x, p[i][1] - y); if (d > far) { far = d; at = i; } }
    if (far > hair) { keep.add(at); go(a, at); go(at, b); }
  };
  go(0, p.length - 1);
  return [...keep].sort((a, b) => a - b).map(i => p[i]);
}
/** a circle or an ellipse with its axes straight, all of it in view: by its middle and its two radii */
function ellipse(p: Pt[], F: Frame, rx: (v: number) => string, ry: (v: number) => string): string | null {
  if (p.length < 12 || Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) > 1) return null;
  const [xs, ys] = [p.map(q => q[0]), p.map(q => q[1])], [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [cx, cy, a, c] = [(l + r) / 2, (t + b) / 2, (r - l) / 2, (b - t) / 2];
  if (l < 0 || t < 0 || r > F.W || b > F.H || p.some(([x, y]) => Math.abs(Math.hypot((x - cx) / a, (y - cy) / c) - 1) * Math.min(a, c) > 0.5)) return null;
  const near = (v: number, of: (v: number) => string) => { const w = Math.round(v * 20) / 20; return Math.abs(v - w) < (F.x1 - F.x0) / 1500 ? String(w || 0) : of(v); }, plus = (m: string, r: string, f: string) => `${m === '0' ? '' : `${m} + `}${r === '1' ? '' : `${r}*`}${f}(x)`;
  return `({${plus(near(F.ux(cx), rx), near(a / F.sx, rx), 'cos')}}, {${plus(near(F.uy(cy), ry), near(c / F.sy, ry), 'sin')}})`;
}
