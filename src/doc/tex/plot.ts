// A graph on the page: a pgfplots axis read from its LaTeX and set as pdflatex sets it (the same box, the
// same ticks, the same places for its labels). A drawing with something here it doesn't know isn't read at
// all: it keeps its place on the page and its source, rather than being drawn wrong. Pure: the measure is
// given (tests/plot.test.ts).
import { bare, closeOf, colour, options, pgfmath, splitAt } from './pgfmath';

export type Pt = [number, number];
type M = (latex: string) => { w: number; h: number; d: number };
/** what to draw, y down from the top of the picture */
export interface PlotMath { k: 'math'; x: number; y: number; latex: string; w: number; h: number; d: number; /** reading upward */ turn?: true }
/** c: its colour. fill: filled, not drawn along. alpha: how much of it shows. in: only what is inside this box does */
export interface PlotPath { k: 'path'; x: number; y: number; d: string; lw: number; dash?: string; c?: string; fill?: true; alpha?: number; in?: [number, number] }
export interface PlotBox { w: number; h: number; draws: (PlotMath | PlotPath)[] }

interface Look { c?: string; fill?: string; opacity: number; fillOpacity: number; lw: number; dash?: string; mark?: string; size: number; line: boolean; smooth: boolean; markFill?: string; from?: string; to?: string }
interface Item { k: 'plot' | 'draw' | 'node'; look: Look; pts: Pt[][]; closed?: boolean; text?: string; anchor?: string; shift?: string }
type Side = 'box' | 'middle' | 'low' | 'high' | 'none';
interface Tick { at: number; text: string }
export interface Plot {
  w: number; h: number; x: [number, number]; y: [number, number]; lines: [Side, Side]; arrows: boolean; arrow: string; grid: boolean;
  ticks: [Tick[], Tick[]]; font: string; labels: { x?: string; y?: string; title?: string }; items: Item[]; clip: boolean;
}

/* ---------- reading ---------- */

const LW: Record<string, number> = { 'ultra thin': 0.1, 'very thin': 0.2, thin: 0.4, semithick: 0.6, thick: 0.8, 'very thick': 1.2, 'ultra thick': 1.6 };
const DASH: Record<string, (lw: number) => string> = {
  solid: () => '', dashed: () => '3 3', 'densely dashed': () => '3 2', 'loosely dashed': () => '3 6', dotted: lw => `${lw} 2`, 'densely dotted': lw => `${lw} 1`, 'loosely dotted': lw => `${lw} 4`,
  dashdotted: lw => `3 2 ${lw} 2`, 'dash dot': lw => `3 2 ${lw} 2`,
};
const UNIT: Record<string, number> = { cm: 28.45274, mm: 2.845274, in: 72.27, pt: 1, bp: 1.00375, em: 10.00002, ex: 4.30554 };
const length = (s: string): number | null => { const m = /^(-?[\d.]+)\s*(cm|mm|in|pt|bp|em|ex)?$/.exec(s.trim()); return m ? Number(m[1]) * (UNIT[m[2] ?? 'pt']) : null; };
const number = (s: string): number | null => { const f = pgfmath(s), v = f ? f({}) : NaN; return Number.isFinite(v) ? v : null; };
const no = (): never => { throw new Error('not read'); };
const must = <T>(v: T | null | undefined): T => (v === null || v === undefined ? no() : v);

/** the options that say how something looks. False for one that says something else */
function looks(L: Look, k: string, v: string): boolean {
  if (k in LW && !v) L.lw = LW[k];
  else if (k === 'line width') L.lw = must(length(v));
  else if (k in DASH && !v) L.dash = k;
  else if (k === 'color' || (k === 'draw' && v && v !== 'none')) L.c = must(colour(v));
  else if (k === 'draw') L.line = v !== 'none';
  else if (k === 'fill') L.fill = v === 'none' ? undefined : v ? must(colour(v)) : 'pen';
  else if (k === 'fill opacity') L.fillOpacity = must(number(v));
  else if (k === 'opacity') L.opacity = must(number(v));
  else if (/^(<-|<->|->|stealth-|-stealth|-latex|stealth-stealth|-|-Stealth|-to)$/.test(k)) { const [a, b] = [k.slice(0, k.lastIndexOf('-')), k.slice(k.lastIndexOf('-') + 1)]; L.from = a.replace('<-', '<') || undefined; L.to = b || undefined; if (k === '<-') L.from = '<'; }
  else if (!v && colour(k)) L.c = colour(k)!;
  else return false;
  return true;
}
const plain = (): Look => ({ opacity: 1, fillOpacity: 1, lw: 0.4, size: 2, line: true, smooth: false });

/** the body of the picture when it is one axis this page can draw; null otherwise */
export function readPlot(tex: string): Plot | null {
  try { return read(tex); } catch { return null; }
}
function read(tex: string): Plot | null {
  const src = tex.replace(/(?<!\\)%.*$/gm, ''), m = /^\s*\\begin\{tikzpicture\}\s*(\[[^\]]*\])?\s*\\begin\{axis\}\s*/.exec(src), end = /\\end\{axis\}\s*;?\s*\\end\{tikzpicture\}\s*$/.exec(src);
  if (!m || !end || (m[1] && m[1].length > 2)) return null;
  let i = m[0].length, opts = '';
  if (src[i] === '[') { const e = closeOf(src, i); if (e < 0) return null; opts = src.slice(i + 1, e); i = e + 1; }
  const body = src.slice(i, end.index);

  /* the axis */
  const A = { w: 240, h: 207, only: false, lines: ['box', 'box'] as [Side, Side], arrows: true, arrow: 'stealth', grid: false, font: '', clip: true, equal: '', enlarge: undefined as boolean | number | undefined, radians: false, marks: true, smooth: false };
  const lim: Record<string, number> = {}, labels: Plot['labels'] = {}, given: [string | null, string | null] = [null, null], names: [string[] | null, string[] | null] = [null, null], step: [number, number] = [0, 0];
  let domain: [string, string] = ['-5', '5'], samples = 25, only: [number, number] | null = null;
  const side = (v: string): Side => ({ box: 'box', middle: 'middle', center: 'middle', left: 'low', bottom: 'low', right: 'high', top: 'high', none: 'none' } as Record<string, Side>)[v] ?? no();
  const range = (v: string): [string, string] => { const p = v.split(':'); return p.length === 2 ? [p[0], p[1]] : no(); };
  for (const [k, v] of options(opts)) {
    if (k === 'width') A.w = must(length(v)); else if (k === 'height') A.h = must(length(v));
    else if (k === 'scale only axis') A.only = v !== 'false';
    else if (/^axis( [xy])? lines?\*?$/.test(k)) { const s = side(v); if (!k.includes(' y ')) A.lines[0] = s; if (!k.includes(' x ')) A.lines[1] = s; if (k.endsWith('*')) A.arrows = false; }
    else if (k === 'axis line style') { if (v === '->') A.arrow = 'to'; else if (v === '-') A.arrows = false; else if (v !== '-stealth') no(); }
    else if (k === 'xlabel') labels.x = v; else if (k === 'ylabel') labels.y = v; else if (k === 'title') labels.title = v;
    else if (/^[xy]m(in|ax)$/.test(k)) lim[k] = must(number(v));
    else if (k === 'domain') domain = range(v);
    else if (k === 'samples') samples = must(number(v));
    else if (k === 'restrict y to domain') only = range(v).map(s => must(number(s))) as [number, number];
    else if (k === 'xtick' || k === 'ytick') given[k === 'xtick' ? 0 : 1] = v === '\\empty' ? '' : v;
    else if (k === 'xticklabels' || k === 'yticklabels') names[k[0] === 'x' ? 0 : 1] = v === '\\empty' ? [] : splitAt(v, ',').map(bare);
    else if (k === 'xtick distance' || k === 'ytick distance') step[k[0] === 'x' ? 0 : 1] = must(number(v));
    else if (k === 'ticks') { if (v !== 'none') no(); given[0] = given[1] = ''; }
    else if (k === 'grid') { if (!['', 'major', 'none'].includes(v)) no(); A.grid = v !== 'none'; }
    else if (k === 'axis equal image') A.equal = 'image'; else if (k === 'axis equal') A.equal = 'limits';
    else if (k === 'tick label style' || k === 'ticklabel style') { const f = /^font=\\(tiny|scriptsize|footnotesize|small|normalsize)$/.exec(v); A.font = f ? `\\${f[1]} ` : no(); }
    else if (k === 'enlargelimits') A.enlarge = v === '' || v === 'true' ? true : v === 'false' ? false : must(number(v));
    else if (k === 'trig format plots') A.radians = v === 'rad';
    else if (k === 'no markers' || k === 'no marks') A.marks = false; else if (k === 'smooth') A.smooth = true;
    else if (k === 'clip') A.clip = v !== 'false';
    else if (!/^(unbounded coords|axis on top|scaled ticks|scaled [xy] ticks)$/.test(k)) no();
  }

  /* what is in it */
  const items: Item[] = [];
  let plots = 0, at = 0;
  const skip = () => { while (/\s/.test(body[at] ?? '')) at++; };
  const group = (open: string) => { skip(); if (body[at] !== open) return no(); const e = closeOf(body, at); if (e < 0) return no(); const s = body.slice(at + 1, e); at = e + 1; return s; };
  const maybe = (open: string) => { skip(); return body[at] === open ? group(open) : ''; };
  const word = (re: RegExp) => { skip(); const w = re.exec(body.slice(at)); if (!w || w.index) return null; at += w[0].length; return w; };
  const fun = (s: string) => must(pgfmath(bare(s.trim()), A.radians));
  const place = (s: string): Pt => { const c = splitAt(s.replace(/^\s*axis cs\s*:/, ''), ','); return c.length === 2 ? [must(number(c[0])), must(number(c[1]))] : no(); };
  while (skip(), at < body.length) {
    if (body[at] === ';') { at++; continue; }
    if (word(/^\\addplot(?![a-zA-Z0-9])/)) {
      const plus = !!word(/^\+/), own = body.slice(at).trimStart().startsWith('['), L = plain(), o = own ? group('[') : '';
      let dom = domain, n = samples, y: [number, number] | null = only;
      // no options: the next of pgfplots' own looks, marks and all
      if (!own || plus) {
        if (plots > 1) return null;
        Object.assign(L, plots ? { c: '#ff0000', mark: 'square*', markFill: '#cc0000' } : { c: '#0000ff', mark: '*', markFill: '#0000cc' });
        if (!A.marks) L.mark = undefined;
      }
      L.smooth = A.smooth;
      plots++;
      for (const [k, v] of options(o)) {
        if (looks(L, k, v)) continue;
        if (k === 'domain') dom = range(v); else if (k === 'samples') n = must(number(v)); else if (k === 'smooth') L.smooth = true;
        else if (k === 'mark') { if (!['*', 'o', 'square*', 'square', 'x', '+', 'none'].includes(v)) return null; L.mark = v === 'none' ? undefined : v; }
        else if (k === 'mark size') L.size = must(length(v));
        else if (k === 'only marks') { L.line = false; L.mark ??= '*'; }
        else if (k === 'no markers' || k === 'no marks') L.mark = undefined;
        else if (k === 'mark options') { for (const [p, q] of options(v)) if (p === 'fill') L.markFill = must(colour(q)); else if (p !== 'solid') return null; }
        else if (k === 'restrict y to domain') y = range(v).map(s => must(number(s))) as [number, number];
        else if (!/^(unbounded coords|forget plot|variable)$/.test(k)) return null;
      }
      const all: Pt[] = [];
      if (word(/^coordinates/)) for (const c of group('{').match(/\([^)]*\)/g) ?? []) { const [a, b] = c.slice(1, -1).split(','); all.push(/nan/.test(c) ? [NaN, NaN] : [must(number(a)), must(number(b))]); }
      else {
        const [lo, hi] = dom.map(s => must(number(s))), pair = body[skip(), at] === '(', [p, q] = pair ? splitAt(group('('), ',').map(fun) : [null, fun(group('{'))];
        if (!(n >= 2 && n <= 5000) || !q || (pair && !p)) return null;
        for (let j = 0; j < n; j++) { const t = lo + (hi - lo) * j / (n - 1), e = { x: t, t, y: t }; all.push([p ? p(e) : t, q(e)]); }
      }
      // a place with no value breaks the curve in two
      const pts: Pt[][] = [[]];
      for (const p of all) if (p.every(Number.isFinite) && !(y && (p[1] < y[0] || p[1] > y[1]))) pts[pts.length - 1].push(p); else if (pts[pts.length - 1].length) pts.push([]);
      const under = !!word(/^\\closedcycle/), closed = under || !!word(/^--\s*cycle/);
      // (\closedcycle goes back along the x axis: the part under the curve)
      if (under) for (const p of pts) if (p.length) p.push([p[p.length - 1][0], 0], [p[0][0], 0]);
      if (!word(/^;/)) return null;
      items.push({ k: 'plot', look: L, pts: pts.filter(p => p.length), closed });
    } else if (word(/^\\(draw|fill|filldraw|path)(?![a-zA-Z])/)) {
      const what = body.slice(0, at).match(/\\(\w+)$/)![1], L = plain();
      L.line = /draw/.test(what);
      if (/fill/.test(what)) L.fill = 'pen';
      for (const [k, v] of options(maybe('['))) if (!looks(L, k, v)) return null;
      const pts: Pt[][] = [[place(group('('))]];
      let closed = false;
      for (;;) {
        if (word(/^;/)) break;
        if (word(/^--/)) { if (word(/^cycle/)) closed = true; else pts[pts.length - 1].push(place(group('('))); } else pts.push([place(group('('))]);
      }
      items.push({ k: 'draw', look: L, pts, closed });
    } else if (word(/^\\node(?![a-zA-Z])/)) {
      const L = plain();
      let anchor = 'center', shift = '';
      for (const [k, v] of options(maybe('['))) {
        if (/^(above|below|left|right|(above|below) (left|right))$/.test(k) && !v) anchor = ({ above: 'south', below: 'north', left: 'east', right: 'west', 'above left': 'south east', 'above right': 'south west', 'below left': 'north east', 'below right': 'north west' } as Record<string, string>)[k];
        else if (k === 'anchor') anchor = v;
        else if (k === 'font') { const f = /^\\(tiny|scriptsize|footnotesize|small|normalsize)$/.exec(v); shift = f ? `\\${f[1]} ` : no(); }
        else if (!looks(L, k, v) || L.fill) return null;
      }
      if (!word(/^at/)) return null;
      const p = place(group('(')), text = group('{').trim();
      if (!word(/^;/)) return null;
      items.push({ k: 'node', look: L, pts: [[p]], text, anchor, shift });
    } else return null;
  }

  /* its limits and ticks */
  const seen = items.filter(q => q.k === 'plot').flatMap(q => q.pts.flat()), lims = ([0, 1] as const).map(a => {
    const n = 'xy'[a], lo = lim[`${n}min`], hi = lim[`${n}max`], v = seen.map(p => p[a]).filter(t => a || lo === undefined || t >= lo);
    if (!v.length && (lo === undefined || hi === undefined)) return no();
    let [p, q] = [lo ?? Math.min(...v), hi ?? Math.max(...v)];
    if (p === q) { p -= 1; q += 1; }
    const w = (q - p) * (typeof A.enlarge === 'number' ? A.enlarge : 0.1), wide = A.enlarge ?? A.lines[a] === 'box';
    if (wide && (lo === undefined || A.enlarge !== undefined)) p -= w;
    if (wide && (hi === undefined || A.enlarge !== undefined)) q += w;
    return [p, q] as [number, number];
  }) as [[number, number], [number, number]];
  let w = A.only ? A.w : A.w - 45, h = A.only ? A.h : A.h - 45;
  const per = [w / (lims[0][1] - lims[0][0]), h / (lims[1][1] - lims[1][0])];
  if (A.equal === 'image') { const s = Math.min(...per); w *= s / per[0]; h *= s / per[1]; }
  if (A.equal === 'limits') { const s = Math.min(...per); lims.forEach((l, a) => { const mid = (l[0] + l[1]) / 2, half = (a ? h : w) / s / 2; l[0] = mid - half; l[1] = mid + half; }); }
  const ticks = lims.map((l, a) => {
    const by = given[a];
    let list: number[];
    if (by === '') list = [];
    else if (by !== null) list = spread(by);
    else { const d = step[a] || apart(l, a ? h : w); list = []; for (let k = Math.ceil(l[0] / d - 1e-6); k * d <= l[1] + d * 1e-6 && list.length < 60; k++) list.push(k * d + 0); }
    // (from ten thousand on, pgfplots writes a power of ten beside the axis)
    if (list.some(t => Math.abs(t) >= 1e4) && !/scaled (?:[xy] )?ticks\s*=\s*false/.test(opts)) return no();
    return list.filter(t => t >= l[0] - 1e-9 * (1 + Math.abs(t)) && t <= l[1] + 1e-9 * (1 + Math.abs(t))).map((t, j) => ({ at: t, text: names[a] ? names[a]![j] ?? '' : `$${printed(t)}$` }));
  }) as [Tick[], Tick[]];
  return { w, h, x: lims[0], y: lims[1], lines: A.lines, arrows: A.arrows, arrow: A.arrow, grid: A.grid, ticks, font: A.font, labels, items, clip: A.clip };
}
/** {-2,-1,...,2} written out */
function spread(s: string): number[] {
  const p = splitAt(s, ','), dots = p.indexOf('...');
  if (dots < 0) return p.map(t => must(number(t)));
  const [a, b, z] = [must(number(p[0])), dots > 1 ? must(number(p[1])) : must(number(p[0])) + 1, must(number(p[dots + 1] ?? ''))], out: number[] = [];
  for (let k = 0; k < 200 && (b > a ? a + k * (b - a) <= z + 1e-9 : a + k * (b - a) >= z - 1e-9); k++) out.push(a + k * (b - a));
  return dots === p.length - 2 ? out : no();
}
/** how far apart its ticks are on an axis this long: 1, 2 or 5 times a power of ten, by pgfplots' own rule
 *  (one about every 35pt, and closer when there would be only one) */
function apart([lo, hi]: [number, number], long: number): number {
  for (let least = 3; ; least++) {
    const d = (hi - lo) / Math.max(least, Math.floor(long / 35)), p = 10 ** Math.floor(Math.log10(d)), m = d / p, step = p * (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10);
    if (least > 16 || (Math.floor(lo / step + 1e-9) + 2) * step <= hi) return step;
  }
}
/** a tick's number: two decimals, thousands apart, as \pgfmathprintnumber has it */
function printed(t: number): string {
  const [a, b] = String(Math.abs(Math.round(t * 100) / 100)).split('.');
  return `${Math.round(t * 100) < 0 ? '-' : ''}${a.replace(/\B(?=(\d{3})+$)/g, '{,}')}${b ? `.${b}` : ''}`;
}

/* ---------- setting ---------- */

const f = (n: number) => +n.toFixed(3), see = (a: number) => (a < 1 ? { alpha: a } : {});
/** the size a tick's or a node's words are in, against the text's: at 10pt, cmr8 is 8pt wide in its em */
/** words with $maths$ as one formula */
const asMath = (s: string, font = ''): string => { const t = /^\$([^$]*)\$$/.exec(s); return font + (t ? t[1] : s.split('$').map((p, i) => (i % 2 ? p : p ? `\\text{${p}}` : '')).join('')); };

/** each piece of maths it has, for the page to measure in one go */
export const plotMaths = (P: Plot): string[] => [...P.ticks.flat().map(t => asMath(t.text, P.font)), ...[P.labels.x, P.labels.y, P.labels.title].filter((l): l is string => !!l).map(l => asMath(l)), ...P.items.flatMap(q => (q.text ? [asMath(q.text, q.shift)] : []))];

/** the picture's box and what to draw in it. em: the text's (not the label's own, smaller one): the space round
 *  each label is a third of it, and half the pen round that */
export function setPlot(P: Plot, m: M, em: number): PlotBox {
  const { w, h } = P, X = (x: number) => (x - P.x[0]) / (P.x[1] - P.x[0]) * w, Y = (y: number) => h - (y - P.y[0]) / (P.y[1] - P.y[0]) * h, draws: PlotBox['draws'] = [];
  let l = 0, t = 0, r = w, b = h;
  const path = (d: string, o: Partial<PlotPath> = {}) => draws.push({ k: 'path', x: 0, y: 0, d, lw: 0.4, ...o });
  const label = (text: string, x: number, y: number, anchor: string, font = '', c?: string) => {
    const latex = asMath(text, font), q = m(c ? `\\color{${c}}${latex}` : latex), sep = em / 3 + 0.2, W = q.w + 2 * sep, H = q.h + q.d + 2 * sep;
    const left = /west/.test(anchor) ? x : /east/.test(anchor) ? x - W : x - W / 2, top = /north/.test(anchor) ? y : /south/.test(anchor) ? y - H : y - H / 2;
    draws.push({ k: 'math', x: left + sep, y: top + sep + q.h, latex: c ? `\\color{${c}}${latex}` : latex, w: q.w, h: q.h, d: q.d });
    l = Math.min(l, left); t = Math.min(t, top); r = Math.max(r, left + W); b = Math.max(b, top + H);
    return { left, top, right: left + W, bottom: top + H };
  };
  const inside = P.clip ? { in: [w, h] as [number, number] } : {};
  const zero = [Math.min(w, Math.max(0, X(0))), Math.min(h, Math.max(0, Y(0)))];
  // where each axis runs: its place, whether it has a twin on the other side, and on which side its numbers stand
  const [sx, sy] = P.lines, ax = sx === 'middle' ? zero[1] : sx === 'high' ? 0 : h, ay = sy === 'middle' ? zero[0] : sy === 'high' ? w : 0, T = 4.26791;
  if (P.grid) path([...P.ticks[0].map(q => `M${f(X(q.at))} 0L${f(X(q.at))} ${f(h)}`), ...P.ticks[1].map(q => `M0 ${f(Y(q.at))}L${f(w)} ${f(Y(q.at))}`)].join(''), { c: '#bfbfbf' });
  const tick: string[] = [];
  const cross = (v: number, on: boolean) => on && Math.abs(v) < 0.5;
  if (sx !== 'none') for (const q of P.ticks[0]) { const x = X(q.at); if (cross(x - zero[0], sy === 'middle' && sx === 'middle')) continue; tick.push(sx === 'box' ? `M${f(x)} ${f(h)}v${-T}M${f(x)} 0v${T}` : `M${f(x)} ${f(ax - T / 2)}v${T}`); }
  if (sy !== 'none') for (const q of P.ticks[1]) { const y = Y(q.at); if (cross(y - zero[1], sy === 'middle' && sx === 'middle')) continue; tick.push(sy === 'box' ? `M0 ${f(y)}h${T}M${f(w)} ${f(y)}h${-T}` : `M${f(ay - T / 2)} ${f(y)}h${T}`); }
  if (tick.length) path(tick.join(''), { lw: 0.2, c: '#808080' });
  // the axes themselves, an arrow at the end of each that doesn't go round
  if (sx === 'box' || sy === 'box') path(sx === sy ? `M0 0H${f(w)}V${f(h)}H0Z` : sx === 'box' ? `M0 0H${f(w)}M0 ${f(h)}H${f(w)}` : `M0 0V${f(h)}M${f(w)} 0V${f(h)}`);
  const run = (a: Pt, z: Pt) => arrowed([a, z], plain(), undefined, P.arrows ? P.arrow : undefined).forEach(q => draws.push(q));
  if (sx !== 'box' && sx !== 'none') run([0, ax], [w, ax]);
  if (sy !== 'box' && sy !== 'none') run([ay, h], [ay, 0]);

  /* the numbers, then the names of the axes */
  let low = h, west = 0;
  if (sx !== 'none') for (const q of P.ticks[0]) { const x = X(q.at); if (!q.text || cross(x - zero[0], sy === 'middle' && sx === 'middle')) continue; const at = sx === 'box' ? h : sx === 'high' ? ax - T / 2 : ax + T / 2; low = Math.max(low, label(q.text, x, at, sx === 'high' ? 'south' : 'north', P.font).bottom); }
  if (sy !== 'none') for (const q of P.ticks[1]) { const y = Y(q.at); if (!q.text || cross(y - zero[1], sy === 'middle' && sx === 'middle')) continue; const at = sy === 'box' ? 0 : sy === 'high' ? ay + T / 2 : ay - T / 2; west = Math.min(west, label(q.text, at, y, sy === 'high' ? 'west' : 'east', P.font).left); }

  for (const q of P.items) {
    const L = q.look, ink = L.c ?? '#000000', dash = L.dash ? DASH[L.dash](L.lw) || undefined : undefined, px = q.pts.map(p => p.map(([x, y]): Pt => [X(x), Y(y)]));
    if (q.k === 'node') { label(q.text!, px[0][0][0], px[0][0][1], q.anchor!, q.shift, L.c); continue; }
    if (L.fill) path(px.map(p => trace(p, L.smooth) + 'Z').join(''), { c: L.fill === 'pen' ? ink : L.fill, fill: true, ...see(L.fillOpacity * L.opacity), ...inside });
    if (L.line) for (const p of px) {
      if (p.length < 2) continue;
      const o = { lw: L.lw, c: L.c, dash, ...see(L.opacity), ...inside };
      if (q.closed) path(trace(p, L.smooth) + 'Z', o);
      else if (L.from || L.to) arrowed(p, L, L.from, L.to).forEach(a => draws.push({ ...a, ...inside }));
      else path(trace(p, L.smooth), o);
    }
    if (L.mark) for (const p of px) for (const [x, y] of p) {
      if (P.clip && (x < -0.01 || y < -0.01 || x > w + 0.01 || y > h + 0.01)) continue;
      const s = L.size, round = `M${f(x - s)} ${f(y)}a${s} ${s} 0 1 0 ${2 * s} 0a${s} ${s} 0 1 0 ${-2 * s} 0Z`, square = `M${f(x - s)} ${f(y - s)}h${2 * s}v${2 * s}h${-2 * s}Z`;
      const d = L.mark === 'x' ? `M${f(x - s)} ${f(y - s)}l${2 * s} ${2 * s}M${f(x - s)} ${f(y + s)}l${2 * s} ${-2 * s}` : L.mark === '+' ? `M${f(x - s)} ${f(y)}h${2 * s}M${f(x)} ${f(y - s)}v${2 * s}` : /^square/.test(L.mark) ? square : round;
      if (L.mark.endsWith('*')) path(d, { c: L.markFill ?? (L.fill && L.fill !== 'pen' ? L.fill : ink), fill: true });
      path(d, { lw: L.lw, c: L.c });
    }
  }
  // the axes' names: at the arrows, or beyond the numbers along a box
  if (P.labels.x) label(P.labels.x, sx === 'middle' ? w : w / 2, sx === 'middle' ? ax : low, sx === 'middle' ? 'south east' : 'north');
  if (P.labels.y) {
    if (sy === 'middle') label(P.labels.y, ay, 0, 'north west');
    else { const q = m(asMath(P.labels.y)), sep = em / 3, x = west - sep - q.d; draws.push({ k: 'math', x, y: h / 2 + q.w / 2, latex: asMath(P.labels.y), w: q.w, h: q.h, d: q.d, turn: true }); l = Math.min(l, west - q.h - q.d - 2 * sep); }
  }
  if (P.labels.title) label(P.labels.title, w / 2, 0 - 6, 'south');
  for (const q of draws) { q.x = f(q.x - l); q.y = f(q.y - t); }
  return { w: r - l, h: b - t, draws };
}

/** a line through the points, or smooth through them as pgf draws it (tension .55) */
function trace(p: Pt[], smooth: boolean): string {
  if (!smooth || p.length < 3) return p.map(([x, y], i) => `${i ? 'L' : 'M'}${f(x)} ${f(y)}`).join('');
  const k = 0.2775 * 0.55, by = (i: number, s: number): Pt => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], e = i === 0 || i === p.length - 1 ? 0 : k * s; return [p[i][0] + (b[0] - a[0]) * e, p[i][1] + (b[1] - a[1]) * e]; };
  return `M${f(p[0][0])} ${f(p[0][1])}` + p.slice(1).map((q, i) => { const a = by(i, 1), b = by(i + 1, -1); return `C${f(a[0])} ${f(a[1])} ${f(b[0])} ${f(b[1])} ${f(q[0])} ${f(q[1])}`; }).join('');
}

/** a line that ends in an arrow: the line stops where the head begins. The heads are pgf's own */
function arrowed(p: Pt[], L: Look, from?: string, to?: string): PlotPath[] {
  const a = 0.28 + 0.3 * L.lw, out: PlotPath[] = [], q = p.map(v => [...v] as Pt), dash = L.dash ? DASH[L.dash](L.lw) || undefined : undefined;
  const head = (tip: Pt, next: Pt, kind: string) => {
    const s = Math.hypot(tip[0] - next[0], tip[1] - next[1]) || 1, u = (tip[0] - next[0]) / s, v = (tip[1] - next[1]) / s, full = /stealth|latex|Stealth/.test(kind), far = full ? 5 * a : 0.21 + 0.625 * L.lw;
    const at = (x: number, y: number) => `${f(tip[0] + u * (x * a - far) - v * y * a)} ${f(tip[1] + v * (x * a - far) + u * y * a)}`;
    out.push(full ? { k: 'path', x: 0, y: 0, d: `M${at(5, 0)}L${at(-3, 4)}L${at(0, 0)}L${at(-3, -4)}Z`, lw: 0, c: L.c, fill: true } : { k: 'path', x: 0, y: 0, d: `M${at(-3, 4)}C${at(-2.75, 2.5)} ${at(0, 0.25)} ${at(0.75, 0)}C${at(0, -0.25)} ${at(-2.75, -2.5)} ${at(-3, -4)}`, lw: 0.8 * L.lw, c: L.c });
    tip[0] -= u * far; tip[1] -= v * far;
  };
  if (to) head(q[q.length - 1], p[p.length - 2], to);
  if (from) head(q[0], p[1], from);
  return [{ k: 'path', x: 0, y: 0, d: trace(q, false), lw: L.lw, c: L.c, dash }, ...out];
}
