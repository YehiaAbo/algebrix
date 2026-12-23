// Math layout: turns a tree into positioned glyphs. Every glyph carries a stable
// key derived from node ids, and the ids of all nodes that own it, so the stage
// can animate glyphs between layouts and draw selection boxes.
import { Node, children, withChildren, crossHeld, FN_TEXT, beside, dOf, isDiff, isDiff2, isLeibniz2, dotted, setApart, runsOn, logBase } from '../engine/ast';
import { isNeg, absOf, signKey } from '../engine/terms';
import { alongIn } from '../engine/along';
import { ACCENTS, longName, nameParts, upright, wordUnder } from '../engine/letters';

export type GlyphKind = 'text' | 'sign' | 'eq' | 'bar' | 'paren' | 'rad' | 'int' | 'sum' | 'prod';
export interface Glyph {
  key: string;
  from?: string;
  kind: GlyphKind;
  /** for the relation glyph: =, <, >, ≤, ≥, ≟ (drawn by the same bars, so a flip animates) */
  rel?: string;
  text?: string;
  italic?: boolean;
  minus?: boolean;
  right?: boolean;
  /** a straight bar (absolute value) instead of a curved paren */
  straight?: boolean;
  /** a square bracket (a matrix) */
  square?: boolean;
  /** a 0 in a matrix, drawn softer so the shape of what is left stands out */
  soft?: boolean;
  /** the line through something crossed out (a bar glyph), and the glyphs it crosses */
  strike?: boolean;
  dim?: boolean;
  /** ∮: a ring round the middle of the ∫ */
  ring?: boolean;
  x: number; y: number; w: number; h: number;
  /** font size (px) the glyph is drawn at */
  s: number;
  /** text baseline (absolute y) */
  base?: number;
  owners: string[];
}
export interface Rect { x: number; y: number; w: number; h: number }
export interface Layout { glyphs: Glyph[]; w: number; asc: number; desc: number; boxes: Map<string, Rect>; eqX: number | null }

interface Box { w: number; asc: number; desc: number; gs: Glyph[] }

export const MATH_FONT = '"Algebrix Letters", "STIX Two Text", "STIX Two Math", "Cambria Math", "Times New Roman", serif';
let ctx: CanvasRenderingContext2D | null = null;
const cache = new Map<string, number>();
/** the math font in use: the --math-font token, so a look pack can swap it */
let font: string | null = null;
const mathFont = () => (font ??= getComputedStyle(document.documentElement).getPropertyValue('--math-font').trim() || MATH_FONT);
function measure(text: string, s: number, italic: boolean): number {
  const k = `${italic ? 'i' : 'n'}|${text}`;
  let w = cache.get(k);
  if (w === undefined) {
    ctx ??= document.createElement('canvas').getContext('2d')!;
    ctx.font = `${italic ? 'italic ' : ''}100px ${mathFont()}`;
    w = ctx.measureText(text).width / 100;
    cache.set(k, w);
  }
  return w * s;
}
export const clearMeasureCache = () => { cache.clear(); font = null; };
/** how tall a letter is */
function rise(t: string, s: number, italic: boolean): number {
  const k = `^${italic ? 'i' : 'n'}|${t}`;
  if (!cache.has(k)) {
    measure(t, 1, italic);
    ctx!.font = `${italic ? 'italic ' : ''}100px ${mathFont()}`;
    cache.set(k, ctx!.measureText(t).actualBoundingBoxAscent / 100);
  }
  return cache.get(k)! * s;
}

/** font ascent/descent as fractions of the size, for placing text baselines in the DOM */
export function fontMetrics() {
  ctx ??= document.createElement('canvas').getContext('2d')!;
  ctx.font = `100px ${mathFont()}`;
  const m = ctx.measureText('Hxy');
  return { A: (m.fontBoundingBoxAscent || 90) / 100, D: (m.fontBoundingBoxDescent || 25) / 100 };
}

const AXIS = 0.25;   // math axis above baseline (em)
const ASC = 0.70, DESC = 0.21;
const RULE = 0.052;  // stroke weight (em)

function shift(b: Box, dx: number, dy: number): Glyph[] {
  return b.gs.map(g => ({ ...g, x: g.x + dx, y: g.y + dy, base: g.base === undefined ? undefined : g.base + dy }));
}

/** Concatenate boxes horizontally on a shared baseline. */
function row(parts: (Box | number)[]): Box {
  let x = 0, asc = 0, desc = 0;
  const gs: Glyph[] = [];
  for (const p of parts) {
    if (typeof p === 'number') { x += p; continue; }
    gs.push(...shift(p, x, 0));
    x += p.w; asc = Math.max(asc, p.asc); desc = Math.max(desc, p.desc);
  }
  return { w: x, asc, desc, gs };
}

function text(t: string, s: number, key: string, owners: string[], italic: boolean, from?: string): Box {
  const w = measure(t, s, italic) + (italic ? 0.03 * s : 0);
  const g: Glyph = { key, from, kind: 'text', text: t, italic, x: 0, y: -ASC * s, w, h: (ASC + DESC) * s, s, base: 0, owners };
  return { w, asc: ASC * s, desc: DESC * s, gs: [g] };
}

function sign(minus: boolean, s: number, key: string, owners: string[]): Box {
  const w = 0.62 * s;
  const g: Glyph = { key, kind: 'sign', minus, x: 0, y: -(AXIS + 0.31) * s, w, h: 0.62 * s, s, owners };
  return { w, asc: (AXIS + 0.31) * s, desc: 0, gs: [g] };
}

function parens(b: Box, s: number, id: string, owners: string[], from?: string, straight = false): Box {
  if (b.asc <= 0.82 * s && b.desc <= 0.3 * s) {
    // short content: the font's own parentheses look best
    const l = text(straight ? '|' : '(', s, `(${id}`, owners, false, from && `(${from}`);
    const r = text(straight ? '|' : ')', s, `)${id}`, owners, false, from && `)${from}`);
    return row([l, (straight ? 0.06 : 0.03) * s, b, (straight ? 0.06 : 0.03) * s, r]);
  }
  const top = Math.max(b.asc, ASC * s) + 0.08 * s, bot = Math.max(b.desc, DESC * s) + 0.08 * s;
  const w = 0.33 * s;
  const mk = (right: boolean): Glyph => ({ key: `${right ? ')' : '('}${id}`, from: from && `${right ? ')' : '('}${from}`, kind: 'paren', right, straight, x: 0, y: -top, w: straight ? w * 0.6 : w, h: top + bot, s, owners });
  const pw = straight ? w * 0.6 : w;
  const l: Box = { w: pw, asc: top, desc: bot, gs: [mk(false)] };
  const r: Box = { w: pw, asc: top, desc: bot, gs: [mk(true)] };
  return row([l, 0.02 * s, b, 0.02 * s, r]);
}

/** `bare`: false when a function's argument must keep its brackets, as in sin(x) x², which would read as sin(x·x²) */
interface Ctx { base: number; bare?: boolean; hole?: Hole }
/** room left in the line for a piece being written where it stands (ui/writein.ts), in parts of the letters' size */
export interface Hole { id: string; w: number; asc: number; desc: number }
const HOLE = 'hole';
export const holeOf = (lay: Layout): Glyph | undefined => lay.glyphs.find(g => g.key === HOLE);
function room(h: Hole, s: number, own: string[]): Box {
  const w = h.w * s, asc = h.asc * s, desc = h.desc * s;
  return { w, asc, desc, gs: [{ key: HOLE, kind: 'text', text: '', x: 0, y: -asc, w, h: asc + desc, s, base: 0, owners: [...own, h.id] }] };
}

/** accents, where Computer Modern has them: over a letter as tall as an x */
export const OVER: Record<string, string> = { bar: 'ˉ', hat: 'ˆ', tilde: '˜', dot: '˙', ddot: '¨', vec: '\ue0d7' };
const X_HEIGHT = 0.431;
/** a name as LaTeX sets it: Δ and the other capitals upright, the accent over the letter, what is under it small
 *  and lower (letters in italics, digits and signs upright), a star after it raised */
function named(name: string, s: number, id: string, me: string[], from?: string, own = 's'): Box {
  const p = nameParts(name), as = (k: string) => from && `${own}${from}${k}`;
  if (!p) return text(name, s, `${own}${id}`, me, true, as(''));
  const { delta, base, accent, sub, tail } = p, slanted = !upright(base), primes = tail.replace(/[⋆†]/g, ''), star = tail.slice(primes.length);
  // (a letter and its primes are one glyph, as long as nothing comes between them and they lean the same way)
  const apart = sub || accent || !slanted, lone = apart ? base : base + primes, letter = text(lone, s, `${own}${id}`, me, slanted, as(''));
  if (accent) {
    const up = Math.max(0, rise(base, s, slanted) - X_HEIGHT * s), over = text(OVER[ACCENTS[accent]], s, `${own}${id}^`, me, false, as('^'));
    // (TeX leans the accent with the letter)
    letter.gs.push(...shift(over, (letter.w - over.w) / 2 + (slanted ? 0.045 * s : 0), -up));
    letter.asc = Math.max(letter.asc, up + 0.72 * s);
  }
  const box = delta ? row([text('Δ', s, `${own}${id}Δ`, me, false, as('Δ')), letter]) : letter;
  if (!sub && (!apart || !primes) && !star) return box;
  const ss = 0.64 * s, drop = 0.24 * s, high = 0.36 * s;
  const under = row((sub.match(/[0-9]+|[+\-]|[^0-9+\-]+/g) ?? []).map((t, i) => text(t === '-' ? '−' : t, ss, `${own}${id}_${i || ''}`, me, /^[^0-9+\-,]/.test(t) && !wordUnder(sub), as(`_${i || ''}`))));
  const after = row([primes && apart ? text(primes, s, `${own}${id}'`, me, true, as("'")) : 0, star ? { ...shiftedUp(text(star === '⋆' ? '∗' : star, ss, `${own}${id}*`, me, false, as('*')), high) } : 0]);
  return {
    w: box.w + Math.max(under.w, after.w) + 0.02 * s, asc: Math.max(box.asc, after.asc), desc: Math.max(box.desc, sub ? drop + under.desc : 0),
    gs: [...box.gs, ...shift(under, box.w, drop), ...shift(after, box.w, 0)],
  };
}
/** ∫_C 𝐅·d𝐫, one letter with a long name: drawn as the integral it says, and aimed at as one piece */
function along(name: string, s: number, id: string, me: string[], c: Ctx, from?: string): Box {
  const A = alongIn(name)!, as = (k: string) => from && k + from, one = A.what.k === 'num' && A.what.v === 1;
  let made = 0;
  const ours = (n: Node): Node => { const m = { ...n, id: `${id}.${made++}`, from: undefined }; return children(m).length ? withChildren(m, children(m).map(ours)) : m; };
  const what = L(ours(A.what), s, [], c), body = A.by && (A.what.k === 'add' || A.what.k === 'neg') ? parens(what, s, id, me, from) : what;
  const top = Math.max(1.36 * s, body.asc + 0.2 * s), bot = Math.max(0.86 * s, body.desc + 0.2 * s), w = Math.min(0.85 * s, 0.32 * (top + bot));
  const sign: Glyph = { key: `i${id}`, from: as('i'), kind: 'int', ...(A.round ? { ring: true } : {}), x: 0, y: -top, w, h: top + bot, s, owners: me };
  const ss = Math.max(s * 0.6, c.base * 0.36), on = named(A.on, ss, id, me, from, 'ion'), low = bot - 0.05 * s;
  const op: Box = { w: Math.max(w, w * 0.62 + on.w), asc: top, desc: Math.max(bot, low + on.desc), gs: [sign, ...shift(on, w * 0.62, low)] };
  const d = A.by ? [A.dot ? text('·', s, `ip${id}`, me, false) : 0, A.dot ? 0.08 * s : 0.16 * s, text('d', s, `id${id}`, me, false, as('id')), 0.02 * s, named(A.by, s, id, me, from, 'iv')] : [];
  const all = row([op, 0.2 * s, ...(one ? [] : [body, A.dot ? 0.08 * s : 0]), ...d]);
  return { ...all, gs: all.gs.map(g => ({ ...g, owners: me })) };
}
const shiftedUp = (b: Box, by: number): Box => ({ ...b, asc: b.asc + by, desc: b.desc - by, gs: shift(b, 0, -by) });

const fracSize = (s: number, c: Ctx) => Math.max(s * (s >= c.base * 0.9 ? 0.8 : 0.78), c.base * 0.42);

/** one box over another with a bar between, centred on the math axis */
function stack(a: Box, d: Box, s: number, id: string, me: string[], from?: string): Box {
  const pad = 0.1 * s;
  const w = Math.max(a.w, d.w) + 2 * pad;
  const gap = 0.14 * s, axis = AXIS * s, rule = RULE * s;
  const numBase = -axis - rule / 2 - gap - a.desc;
  const denBase = -axis + rule / 2 + gap + d.asc;
  const bar: Glyph = { key: `b${id}`, from: from && `b${from}`, kind: 'bar', x: 0.04 * s, y: -axis - rule / 2, w: w - 0.08 * s, h: rule, s, owners: me };
  const gs = [...shift(a, (w - a.w) / 2, numBase), bar, ...shift(d, (w - d.w) / 2, denBase)];
  return { w, asc: -numBase + a.asc, desc: denBase + d.desc, gs };
}

/** crossed out: the glyphs go faint and a stroke is drawn through them */
function struck(b: Box, id: string, owners: string[], s: number): Box {
  const pad = 0.06 * s;
  const line: Glyph = { key: `x${id}`, kind: 'bar', strike: true, x: -pad, y: -b.asc, w: b.w + 2 * pad, h: b.asc + b.desc, s, owners };
  return { ...b, gs: [...b.gs.map(g => ({ ...g, dim: true })), line] };
}

/** a matrix's entries on a grid, each column centred, between brackets (or bars, for a determinant).
 *  me: what owns the brackets. The rows own their entries, so a row can be aimed at */
function grid(n: Extract<Node, { k: 'mat' }>, s: number, me: string[], c: Ctx, id: string, from: string | undefined, straight: boolean): Box {
  const own = me.includes(n.id) ? me : [...me, n.id];
  const cells = n.rows.map(r => (r.k === 'row' ? r.items : [r]).map(x => {
    const b = termBox(x, L(x, s, [...own, r.id], c), s, [...own, r.id], c);
    const zero = x.k === 'num' && x.v === 0;
    return zero ? { ...b, gs: b.gs.map(g => ({ ...g, soft: true })) } : b;
  }));
  const cols = Math.max(...cells.map(r => r.length)), small = s / c.base;
  const widths = Array.from({ length: cols }, (_, j) => Math.max(0.5 * s, ...cells.map(r => r[j]?.w ?? 0)));
  const gapX = 0.86 * s, barAt = n.bar, heads = n.vars && small > 0.9 ? n.vars : null;
  const xs: number[] = [];
  let x = 0.2 * s;
  widths.forEach((w, j) => { if (j) x += gapX + (j === barAt ? 0.24 * s : 0); xs.push(x); x += w; });
  const wide = x + 0.2 * s;
  // rows a line apart, further when an entry is tall
  const ascs = cells.map(r => Math.max(ASC * s, ...r.map(b => b.asc))), descs = cells.map(r => Math.max(DESC * s, ...r.map(b => b.desc)));
  const ys: number[] = [];
  let y = 0;
  cells.forEach((_, i) => { if (i) y += Math.max(1.34 * s, descs[i - 1] + 0.32 * s + ascs[i]); ys.push(y); });
  const top0 = -ascs[0], bot0 = y + descs[descs.length - 1], pad = 0.16 * s;
  // centred on the maths axis, like a fraction
  const mid = (top0 + bot0) / 2, lift = -AXIS * s - mid;
  const gs: Glyph[] = [];
  cells.forEach((r, i) => r.forEach((b, j) => gs.push(...shift(b, xs[j] + (widths[j] - b.w) / 2, ys[i] + lift))));
  const top = -(top0 + lift) + pad, bot = bot0 + lift + pad;
  const bw = (straight ? 0.2 : 0.22) * s;
  const edge = (right: boolean): Box => ({ w: bw, asc: top, desc: bot, gs: [{ key: `${right ? ')' : '('}${id}`, from: from && `${right ? ')' : '('}${from}`, kind: 'paren', right, straight, square: !straight, x: 0, y: -top, w: bw, h: top + bot, s, owners: me }] });
  if (barAt && barAt < cols) gs.push({ key: `mb${n.id}`, from: n.from && `mb${n.from}`, kind: 'paren', straight: true, soft: true, x: xs[barAt] - gapX / 2 - 0.22 * s, y: -top + 0.02 * s, w: 0.2 * s, h: top + bot - 0.04 * s, s, owners: own });
  let asc = top;
  // the letters the columns stand for, small and faint over them
  if (heads) {
    const hs = 0.56 * s;
    heads.slice(0, cols).forEach((v, j) => {
      const b = L({ k: 'sym', id: `${n.id}v${j}`, name: v }, hs, own, c);
      gs.push(...shift(b, xs[j] + (widths[j] - b.w) / 2, -top - 0.2 * s).map(g => ({ ...g, soft: true })));
    });
    asc = top + 0.2 * s + 0.75 * hs;
  }
  return { ...row([edge(false), { w: wide, asc: top, desc: bot, gs }, edge(true)]), asc };
}

function L(n: Node, s: number, own: string[], c: Ctx): Box {
  if (c.hole?.id === n.id) return room(c.hole, s, own);
  if (n.struck) return struck(L0({ ...n, struck: false }, s, own, c), n.id, [...own, n.id], s);
  return L0(n, s, own, c);
}

function L0(n: Node, s: number, own: string[], c: Ctx): Box {
  const me = [...own, n.id];
  const from = n.from;
  switch (n.k) {
    case 'num': {
      const digits = text(String(Math.abs(n.v)), s, `n${n.id}`, me, false, from && `n${from}`);
      return n.v < 0 ? row([sign(true, s, `sg${n.id}`, me), 0.04 * s, digits]) : digits;
    }
    case 'sym': {
      // a differential: an upright d, then the letter
      // d²y: an upright d, a raised 2, then the letter
      if (isDiff2(n.name)) {
        const d = text('d', s, `sd${n.id}`, me, false, from && `sd${from}`), es = Math.max(s * 0.62, c.base * 0.36);
        const two = text('2', es, `sd2${n.id}`, me, false, from && `sd2${from}`), rise = Math.max(0.44 * s, d.asc - 0.5 * es * ASC);
        const up: Box = { w: two.w, asc: rise + two.asc, desc: 0, gs: shift(two, 0, -rise) };
        return row([d, 0.015 * s, up, 0.03 * s, text(n.name.slice(2), s, `s${n.id}`, me, true, from && `s${from}`)]);
      }
      if (longName(n.name)) return along(n.name, s, n.id, me, c, from);
      if (isDiff(n.name)) return row([text('d', s, `sd${n.id}`, me, false, from && `sd${from}`), 0.02 * s, named(n.name.slice(1), s, n.id, me, from)]);
      return named(n.name, s, n.id, me, from);
    }
    case 'eq': {
      const l = L(n.lhs, s, me, c);
      if (n.rel === 'expr') return termBox(n.lhs, l, s, me, c);
      const r = L(n.rhs, s, me, c);
      const w = 0.66 * s;
      const g: Glyph = { key: 'eq', kind: 'eq', rel: n.rel === 'def' ? '=' : n.rel ?? '=', x: 0, y: -(AXIS + 0.13) * s, w, h: 0.26 * s, s, owners: me };
      return row([termBox(n.lhs, l, s, me, c), 0.3 * s, { w, asc: (AXIS + 0.13) * s, desc: 0, gs: [g] }, 0.3 * s, termBox(n.rhs, r, s, me, c)]);
    }
    case 'add': {
      const parts: (Box | number)[] = [];
      // a group (a sum inside a sum, from a partial selection) lays out inline; its pieces belong to it too
      const flat = n.terms.flatMap(t => (t.k === 'add' && c.hole?.id !== t.id ? t.terms.map(u => ({ t: u, own: [...me, t.id] })) : [{ t, own: me }]));
      flat.forEach(({ t, own }, i) => {
        // a term being written holds its own minus; a plus before it stays the sum's
        if (c.hole?.id === t.id) { if (i) parts.push(0.2 * s, ...(isNeg(t) ? [] : [sign(false, s, `sg${signKey(t)}`, own), 0.2 * s])); parts.push(room(c.hole, s, own)); return; }
        const tOwn = t.k === 'neg' ? [...own, t.id] : own;
        const inner = { ...absOf(t), struck: false };
        // a whole sum taken away keeps its brackets: − (a + b), and so does a negative: − (−2x), never − −2x
        const body = (inner.k === 'add' || isNeg(inner)) && isNeg(t) ? parens(L(inner, s, tOwn, c), s, inner.id, tOwn, inner.from) : L(inner, s, tOwn, c);
        const neg = isNeg(t);
        const seg: (Box | number)[] = [];
        if (i === 0) {
          if (neg) seg.push(sign(true, s, `sg${signKey(t)}`, [...own, t.id]), 0.04 * s);
        } else {
          parts.push(0.2 * s);
          seg.push(sign(neg, s, `sg${signKey(t)}`, [...own, t.id]), 0.2 * s);
        }
        seg.push(body);
        // a term crossed out is crossed out with its sign, as on paper
        parts.push(t.struck ? struck(row(seg), t.id, [...own, t.id], s) : row(seg));
      });
      return row(parts);
    }
    case 'mul': {
      const parts: (Box | number)[] = [];
      let drawn = 0;
      n.factors.forEach((f, i) => {
        if (i === 0 && f.k === 'num' && Math.abs(f.v) === 1 && n.factors.length > 1 && n.factors[1].k !== 'num' && n.factors[1].k !== 'frac') {
          if (f.v < 0) { parts.push(sign(true, s, `sg${n.id}`, me), 0.04 * s); }
          return;
        }
        // sin x x² reads as sin(x·x²): a function with more factors after it keeps its brackets
        const shut = (f.k === 'fn' || (f.k === 'pow' && f.base.k === 'fn')) && i < n.factors.length - 1;
        let b = L(f, s, me, shut ? { base: c.base, bare: false } : c);
        const wrap = f.k === 'add' || (drawn > 0 && isNeg(f)) || f.k === 'neg' || f.k === 'cross' || setApart(f, n.factors) || runsOn(f, n.factors[i + 1]);
        if (wrap) b = parens(b, s, f.id, [...me, f.id], f.from);
        const prev = n.factors[i - 1];
        if (drawn > 0) {
          // a thin space around a differential (x dx) and dy/dx, as in print
          const diff = (m?: Node) => !!m && ((m.k === 'sym' && isDiff(m.name)) || isLeibniz2(m) || (m.k === 'frac' && m.num.k === 'sym' && isDiff(m.num.name) && m.den.k === 'sym' && isDiff(m.den.name)));
          const dot = f.k === 'num' || (f.k === 'frac' && prev?.k === 'frac') || dotted(prev, f) || (f.k === 'pow' && f.base.k === 'num');
          if (dot) parts.push(0.1 * s, text('·', s, `d${f.id}`, me, false), 0.1 * s);
          else parts.push(((f.k === 'fn' && f.name !== 'abs') || (f.k === 'pow' && f.base.k === 'fn' && f.base.name !== 'abs') || diff(f) || diff(prev) || (prev?.k === 'int' && f.k === 'int') ? 0.16 : wrap || prev?.k === 'add' ? 0.02 : f.k === 'mat' && prev?.k === 'mat' ? 0.14 : 0.05) * s);
        }
        parts.push(b);
        drawn++;
      });
      return row(parts);
    }
    case 'neg': {
      const b = L(n.arg, s, me, c);
      const wrap = n.arg.k === 'add' || n.arg.k === 'neg' || (n.arg.k === 'num' && n.arg.v < 0);
      return row([sign(true, s, `sg${signKey(n)}`, me), 0.04 * s, wrap ? parens(b, s, n.arg.id, me) : b]);
    }
    case 'frac': {
      // ln(a)/ln(2) is log₂(a): drawn that way, its pieces still the ln on top and the ln below
      const lb = logBase(n);
      if (lb) {
        const top = [...me, n.num.id], bot = [...me, n.den.id];
        const name = text('log', s, `f${n.num.id}`, top, false, from && `f${from}`);
        const ss = 0.64 * s, drop = 0.24 * s;
        const b = L(lb.base, ss, bot, { base: c.base });
        const sub: Box = { w: b.w, asc: 0, desc: drop + b.desc, gs: shift(b, 0, drop) };
        const a = L(lb.arg, s, top, { base: c.base });
        const simple = lb.arg.k === 'sym' || (lb.arg.k === 'num' && lb.arg.v >= 0);
        return row([name, 0.02 * s, sub, simple ? 0.1 * s : 0.04 * s, simple ? a : parens(a, s, n.num.id, top, n.num.from)]);
      }
      const ss = fracSize(s, c);
      return stack(L(n.num, ss, me, c), L(n.den, ss, me, c), s, n.id, me, from);
    }
    case 'deriv': {
      if (n.under) return row([text('d', s, `du${n.id}`, me, false, from && `du${from}`), 0.02 * s, parens(L(n.arg, s, me, c), s, n.id, me, from)]);
      // d/dx as a small fraction, then what is differentiated
      const ss = fracSize(s, c);
      const d = n.partial ? '∂' : 'd';
      const top = text(d, ss, `dd${n.id}`, me, false, from && `dd${from}`);
      const bot = row([text(d, ss, `de${n.id}`, me, false, from && `de${from}`), 0.02 * ss, text(n.v, ss, `dv${n.id}`, me, true, from && `dv${from}`)]);
      const op = stack(top, bot, s, n.id, me, from);
      const a = L(n.arg, s, me, c);
      const bare = n.arg.k === 'sym' || n.arg.k === 'num' || n.arg.k === 'call' || (n.arg.k === 'fn' && n.arg.name !== 'abs');
      return row([op, 0.06 * s, bare ? a : parens(a, s, n.id, me, from)]);
    }
    case 'int': {
      // ∫ as tall as what it integrates, bounds at its top and bottom right, then f and dx
      // against d(g) (engine/under.ts): what is beside it, then d and what is under it
      const D = dOf(n), f = beside(n), lone = !!D && f.k === 'num' && f.v === 1;
      const a = L(f, s, me, c);
      const wrap = f.k === 'add' || f.k === 'neg';
      const body = wrap ? parens(a, s, n.id, me, from) : a;
      // taller than what it holds, like a typeset ∫, and slanted
      // nested integrals all stand as tall as the innermost one's inside
      let core: Node = f;
      while (core.k === 'int') core = core.arg;
      const sized = core === f ? body : L(core, s, me, c);
      // centred on the math axis like a typeset one, never shorter than TeX's display ∫ (2.2 em)
      const half = Math.max(sized.asc - AXIS * s, sized.desc + AXIS * s) + 0.25 * s;
      const top = Math.max(half + AXIS * s, 1.36 * s), bot = Math.max(half - AXIS * s, 0.86 * s);
      // as wide as the typeset sign is for its height, within reason
      const w = Math.min(0.85 * s, Math.max(0.5 * s, 0.32 * (top + bot)));
      const sign: Glyph = { key: `i${n.id}`, from: from && `i${from}`, kind: 'int', x: 0, y: -top, w, h: top + bot, s, owners: me };
      let op: Box = { w, asc: top, desc: bot, gs: [sign] };
      if (n.lo && n.hi) {
        const ss = Math.max(s * 0.6, c.base * 0.36);
        const hi = L(n.hi, ss, me, c), lo = L(n.lo, ss, me, c);
        const bw = Math.max(hi.w, lo.w);
        op = { w: w + 0.1 * s + bw, asc: Math.max(top, top - 0.1 * s + hi.asc), desc: Math.max(bot, bot + lo.desc - 0.1 * s), gs: [sign, ...shift(hi, w + 0.1 * s, -top + hi.asc - 0.05 * s), ...shift(lo, w * 0.55, bot - lo.desc + 0.05 * s)] };
      }
      if (D) {
        const of = n.arg === D ? [...me, D.id] : [...me, n.arg.id, D.id];
        const dg = row([text('d', s, `id${n.id}`, of, false, from && `id${from}`), 0.02 * s, parens(L(D.arg, s, of, c), s, D.id, of)]);
        return row(lone ? [op, 0.2 * s, dg] : [op, 0.2 * s, body, 0.16 * s, dg]);
      }
      const dx = row([text('d', s, `id${n.id}`, me, false, from && `id${from}`), 0.02 * s, text(n.v, s, `iv${n.id}`, me, true, from && `iv${from}`)]);
      return row([op, 0.2 * s, body, 0.16 * s, dx]);
    }
    case 'vec': {
      // ⟨a, b, c⟩
      const parts: (Box | number)[] = [text('⟨', s, `vl${n.id}`, me, false, from && `vl${from}`), 0.06 * s];
      n.items.forEach((it, i) => {
        if (i) parts.push(text(',', s, `vc${n.id}.${i}`, me, false), 0.22 * s);
        parts.push(L(it, s, me, c));
      });
      parts.push(0.06 * s, text('⟩', s, `vr${n.id}`, me, false, from && `vr${from}`));
      return row(parts);
    }
    case 'row': return row(n.items.flatMap((it, i) => (i ? [0.86 * s, L(it, s, me, c)] : [L(it, s, me, c)])));
    case 'mat': return grid(n, s, me, c, n.id, from, false);
    case 'set': {
      if (n.op === '{}') {
        const parts: (Box | number)[] = [text('{', s, `sl${n.id}`, me, false, from && `sl${from}`), 0.05 * s];
        n.args.forEach((it, i) => { if (i) parts.push(text(',', s, `vc${it.id}`, me, false), 0.22 * s); parts.push(L(it, s, me, c)); });
        parts.push(0.05 * s, text('}', s, `sr${n.id}`, me, false, from && `sr${from}`));
        return row(parts);
      }
      const held = (a: Node) => (a.k === 'set' && a.op !== '{}' && (a.op !== 'ᶜ' || n.op === 'ᶜ') ? parens(L(a, s, me, c), s, a.id, [...me, a.id], a.from) : L(a, s, me, c));
      if (n.op === 'ᶜ') {
        const b = held(n.args[0]), es = Math.max(s * 0.62, c.base * 0.36), t = text('c', es, `sc${n.id}`, me, true, from && `sc${from}`), rise = Math.max(0.44 * s, b.asc - 0.5 * es * ASC);
        return { w: b.w + 0.04 * s + t.w, asc: Math.max(b.asc, rise + t.asc), desc: b.desc, gs: [...b.gs, ...shift(t, b.w + 0.04 * s, -rise)] };
      }
      // the sign before a piece travels with it
      return row(n.args.flatMap((a, i) => (i ? [0.2 * s, text(n.op, s, `so${a.id}`, me, false, a.from && `so${a.from}`), 0.2 * s, held(a)] : [held(a)])));
    }
    case 'cross': {
      const [a, b] = crossHeld(n), side = (m: Node, held: boolean) => (held ? parens(L(m, s, me, c), s, m.id, [...me, m.id], m.from) : L(m, s, me, c));
      return row([side(n.a, a), 0.2 * s, text('×', s, `x${n.id}`, me, false, from && `x${from}`), 0.2 * s, side(n.b, b)]);
    }
    case 'grad': {
      const a = L(n.arg, s, me, c);
      const bare = n.arg.k === 'sym' || n.arg.k === 'call' || (!!n.op && n.arg.k === 'vec');
      const sign = text(n.op === 'div' ? '∇·' : n.op === 'curl' ? '∇×' : '∇', s, `gn${n.id}`, me, false, from && `gn${from}`);
      return row([sign, 0.04 * s, bare ? a : parens(a, s, n.id, me, from)]);
    }
    case 'sum': {
      // written out: the terms in the middle (or the rest, to ∞) are ⋯
      if (n.dots) return text('⋯', s, `D${n.id}`, me, false, from && `D${from}`);
      // Σ or ∏ as TeX sets them in display: 1.4 em tall on the axis, the top bound above and
      // "n = lo" below, both centred
      const top = 0.95 * s, bot = 0.45 * s, gw = (n.prod ? 1.177 : 1.343) * 0.9 * s;
      const sign: Glyph = { key: `S${n.id}`, from: from && `S${from}`, kind: n.prod ? 'prod' : 'sum', x: 0, y: -top, w: gw, h: top + bot, s, owners: me };
      const ss = Math.max(s * 0.6, c.base * 0.36);
      const hi = L(n.hi, ss, me, c);
      const lo = row([text(n.v, ss, `Sv${n.id}`, me, true), 0.04 * ss, text('=', ss, `Se${n.id}`, me, false), 0.04 * ss, L(n.lo, ss, me, c)]);
      const w = Math.max(gw, hi.w, lo.w);
      const hiY = -(top + 0.12 * s + hi.desc), loY = bot + 0.12 * s + lo.asc;
      const op: Box = { w, asc: -hiY + hi.asc, desc: loY + lo.desc, gs: [{ ...sign, x: (w - gw) / 2 }, ...shift(hi, (w - hi.w) / 2, hiY), ...shift(lo, (w - lo.w) / 2, loY)] };
      const a = L(n.arg, s, me, c);
      return row([op, 0.18 * s, n.arg.k === 'add' || n.arg.k === 'neg' ? parens(a, s, n.id, me, from) : a]);
    }
    case 'at': {
      // F, then a bar with the bounds at its top and bottom: F|ₐᵇ
      const a = L(n.arg, s, me, c);
      const body = n.arg.k === 'add' || n.arg.k === 'neg' ? parens(a, s, n.id, me, from) : a;
      const top = Math.max(body.asc, ASC * s) + 0.1 * s, bot = Math.max(body.desc, DESC * s) + 0.1 * s;
      const bw = 0.2 * s;
      const bar: Glyph = { key: `a${n.id}`, from: from && `a${from}`, kind: 'paren', straight: true, right: true, x: 0, y: -top, w: bw, h: top + bot, s, owners: me };
      const ss = Math.max(s * 0.6, c.base * 0.36);
      const hi = L(n.hi, ss, me, c), lo = L(n.lo, ss, me, c);
      const tail: Box = { w: bw + Math.max(hi.w, lo.w), asc: top + 0.05 * s, desc: bot + 0.05 * s, gs: [bar, ...shift(hi, bw, -top + hi.asc - 0.05 * s), ...shift(lo, bw, bot - lo.desc + 0.05 * s)] };
      return row([body, 0.04 * s, tail]);
    }
    case 'lim': {
      // "lim" with "x → a" small underneath, then what the limit is of
      const word = text('lim', s, `lm${n.id}`, me, false, from && `lm${from}`);
      const ss = Math.max(s * 0.6, c.base * 0.36);
      const side = n.side ? [text(n.side === '+' ? '⁺' : '⁻', ss, `ls${n.id}`, me, false)] : [];
      // two letters: (x, y) → (0, 0)
      const two = n.v.includes(',') && n.to.k === 'vec' ? n.to.items : null;
      const point = two ? row([text('(', ss, `lp${n.id}`, me, false), ...two.flatMap((t, i) => i ? [text(',', ss, `lc${n.id}${i}`, me, false), 0.12 * ss, L(t, ss, me, c)] : [L(t, ss, me, c)]), text(')', ss, `lq${n.id}`, me, false)]) : null;
      const [va, vb] = n.v.split(',');
      const vars = two ? row([text('(', ss, `lo${n.id}`, me, false), text(va, ss, `lv${n.id}`, me, true, from && `lv${from}`), text(',', ss, `lk${n.id}`, me, false), 0.12 * ss, text(vb, ss, `lw${n.id}`, me, true), text(')', ss, `lz${n.id}`, me, false)]) : null;
      const sub = row([vars ?? text(n.v, ss, `lv${n.id}`, me, true, from && `lv${from}`), 0.04 * ss, text('→', ss, `la${n.id}`, me, false, from && `la${from}`), 0.04 * ss, point ?? L(n.to, ss, me, c), ...side]);
      const w = Math.max(word.w, sub.w);
      const drop = word.desc + 0.08 * s + sub.asc;
      const op: Box = { w, asc: word.asc, desc: drop + sub.desc, gs: [...shift(word, (w - word.w) / 2, 0), ...shift(sub, (w - sub.w) / 2, drop)] };
      const a = L(n.arg, s, me, c);
      const wrap = n.arg.k === 'add' || n.arg.k === 'neg' || n.arg.k === 'lim';
      return row([op, 0.2 * s, wrap ? parens(a, s, n.id, me, from) : a]);
    }
    case 'pow': {
      const fb = n.base;
      if (fb.k === 'fn' && fb.name !== 'abs' && fb.name !== 'fact' && n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v > 0) {
        // sin(x)² is written sin² x: the power sits on the name, never after the x where it would read as sin(x²)
        const fme = [...me, fb.id], ffrom = fb.from;
        const name = text(FN_TEXT[fb.name] ?? fb.name, s, `f${fb.id}`, fme, false, ffrom && `f${ffrom}`);
        const es = Math.max(s * 0.62, c.base * 0.36);
        const e = L(n.exp, es, me, { base: c.base });
        const rise = Math.max(0.44 * s, name.asc - 0.5 * es * ASC);
        const head: Box = { w: name.w + 0.03 * s + e.w, asc: Math.max(name.asc, rise + e.asc), desc: name.desc, gs: [...name.gs, ...shift({ ...e, gs: shift(e, 0, -rise) }, name.w + 0.03 * s, 0)] };
        const a = L(fb.arg, s, fme, { base: c.base });
        const simple = c.bare !== false && (fb.arg.k === 'sym' || (fb.arg.k === 'num' && fb.arg.v >= 0));
        return simple ? row([head, 0.12 * s, a]) : row([head, 0.04 * s, parens(a, s, fb.id, fme, ffrom)]);
      }
      let b = L(n.base, s, me, c);
      if (!((n.base.k === 'sym' && !longName(n.base.name)) || (n.base.k === 'num' && n.base.v >= 0) || n.base.k === 'sqrt' || n.base.k === 'mat' || (n.base.k === 'fn' && (n.base.name === 'abs' || n.base.name === 'fact')))) b = parens(b, s, n.base.id, me);
      const es = Math.max(s * 0.62, c.base * 0.36);
      const e = L(n.exp, es, me, c);
      const rise = Math.max(0.44 * s, b.asc - 0.5 * es * ASC);
      const eb = { ...e, gs: shift(e, 0, -rise) };
      const gap = n.base.k === 'sym' ? 0.015 * s : 0.04 * s;
      return { w: b.w + gap + e.w, asc: Math.max(b.asc, rise + e.asc), desc: b.desc, gs: [...b.gs, ...shift(eb, b.w + gap, 0)] };
    }
    case 'sqrt': {
      const a = L(n.arg, s, me, c);
      const top = Math.max(a.asc, ASC * s) + 0.14 * s;
      const lead = 0.6 * s;
      const w = lead + a.w + 0.1 * s;
      const rad: Glyph = { key: `r${n.id}`, from: from && `r${from}`, kind: 'rad', x: 0, y: -top, w, h: top + a.desc + 0.06 * s, s, owners: me };
      return { w, asc: top + 0.03 * s, desc: a.desc + 0.06 * s, gs: [rad, ...shift(a, lead, 0)] };
    }
    case 'call': {
      // f(x, y): the inputs with commas, no ⟨ ⟩ (the vector is only how they are held)
      const v = n.arg;
      const a = v.k === 'vec' ? row(v.items.flatMap((it, i) => i ? [text(',', s, `vc${v.id}.${i}`, me, false), 0.22 * s, L(it, s, me, c)] : [L(it, s, me, c)])) : L(n.arg, s, me, c);
      const name = named(n.name, s, n.id, me, from, 'f');
      return row([name, 0.04 * s, parens(a, s, n.id, me, from)]);
    }
    case 'fn': {
      const bare = c.bare !== false;
      if (!bare) c = { base: c.base };
      const a = L(n.arg, s, me, c);
      if (n.name === 'abs' || n.name === 'card') return parens(a, s, n.id, me, from, true);
      // the determinant of a matrix written out: its entries between bars
      if (n.name === 'det' && n.arg.k === 'mat') return grid(n.arg, s, me, c, n.id, from, true);
      if (n.name === 'fact') {
        const simple = n.arg.k === 'sym' || (n.arg.k === 'num' && n.arg.v >= 0);
        return row([simple ? a : parens(a, s, n.id, me, from), 0.02 * s, text('!', s, `f${n.id}`, me, false, from && `f${from}`)]);
      }
      const name = text(FN_TEXT[n.name] ?? n.name, s, `f${n.id}`, me, false, from && `f${from}`);
      const simple = bare && (n.arg.k === 'sym' || (n.arg.k === 'num' && n.arg.v >= 0));
      // ln|x − 1|: the bars already hold it, so no brackets around them
      const barred = n.arg.k === 'fn' && n.arg.name === 'abs';
      return simple ? row([name, 0.12 * s, a]) : barred || n.arg.k === 'mat' ? row([name, 0.06 * s, a]) : row([name, 0.04 * s, parens(a, s, n.id, me, from)]);
    }
  }
}

/** A side of the equation is laid out like a one-term sum: a negative side gets a leading sign. */
function termBox(n: Node, laid: Box, s: number, own: string[], c: Ctx = { base: s }): Box {
  if (n.k === 'add' || !isNeg(n) || c.hole?.id === n.id) return laid;
  const tOwn = n.k === 'neg' ? [...own, n.id] : own;
  const body = L(absOf(n), s, tOwn, c);
  return row([sign(true, s, `sg${signKey(n)}`, [...own, n.id]), 0.04 * s, body]);
}

export function layout(n: Node, s: number, hole?: Hole): Layout {
  const c: Ctx = { base: s, hole };
  const raw = L(n, s, [], c);
  const b = n.k === 'eq' ? raw : termBox(n, raw, s, [], c);
  const gs = shift(b, 0, b.asc);
  const boxes = new Map<string, Rect>();
  for (const g of gs) {
    for (const id of g.owners) {
      const r = boxes.get(id);
      if (!r) boxes.set(id, { x: g.x, y: g.y, w: g.w, h: g.h });
      else {
        const x2 = Math.max(r.x + r.w, g.x + g.w), y2 = Math.max(r.y + r.h, g.y + g.h);
        r.x = Math.min(r.x, g.x); r.y = Math.min(r.y, g.y); r.w = x2 - r.x; r.h = y2 - r.y;
      }
    }
  }
  const eqG = gs.find(g => g.key === 'eq');
  return { glyphs: gs, w: b.w, asc: b.asc, desc: b.desc, boxes, eqX: eqG ? eqG.x + eqG.w / 2 : null };
}
