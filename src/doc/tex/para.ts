// A paragraph as TeX sets it (The TeXbook ch. 14, tex.web §813-890): boxes, glue and penalties, broken
// into lines by Knuth and Plass's total-fit algorithm with TeX's own badness, demerits and fitness
// classes, a first pass without hyphenation (\pretolerance) and a second with it (\tolerance).
// Pure: no DOM. Lengths in TeX points.
import { dimen, Face, measure, spaceGlue, sfcode } from './metrics';
import { hyphenPoints } from './hyphen';
import { BREAK, CTRL, DOTTED, FILL, QUAD, RULED, THIN, TIE } from '../model';

/** items of a formula carry `seg`, the index of the MathSeg they came from; its glue is never a breakpoint */
export type Item =
  | { t: 'box'; w: number; h: number; d: number; from: number; to: number; seg?: number }
  | { t: 'glue'; w: number; st: number; sh: number; fil?: boolean; /** \hfill: over any other stretch on its line */ fill?: true; /** what fills it (\hrulefill, \dotfill) */ lead?: 'rule' | 'dots'; from: number; to: number; seg?: number }
  | { t: 'pen'; w: number; p: number; flag: boolean; from: number; to: number; seg?: number };

/** an inline formula as TeX's mlist_to_hlist leaves it: pieces of its top level (`base`: which of the
 *  renderer's chunks), the maths glue between atoms (thick and medium spaces stretch and shrink; `sp`
 *  numbers the spaces), and the penalties after relations (\relpenalty 500) and binary operators
 *  (\binoppenalty 700), the only places a formula breaks */
export type MathSeg =
  | { k: 'box'; w: number; h: number; d: number; base: number }
  | { k: 'glue'; w: number; st: number; sh: number; sp: number }
  | { k: 'pen'; p: number };

/** what a paragraph is made of: text in a face, or something already set (maths, a reference) */
export type Piece =
  /** room: how wide its \quad is (\hspace); kept: at the start of a line too (\hspace*) */
  | { t: 'text'; s: string; face: Face; room?: number; kept?: true; /** boxed: a box as TeX sees it (\underline), no break in it and its spaces rigid */ boxed?: true; /** wide: \spaceskip, this many of the font's own spaces */ wide?: number; /** the room after its last letter where slanted (or bold) words end (\textit's \/) */ ic?: number }
  /** keepSf: the space after it counts as after what came before (LaTeX's \footnote keeps \spacefactor) */
  | { t: 'atom'; w: number; h: number; d: number; segs?: MathSeg[]; keepSf?: true; /** a heading's formula: drawn where the line sets it */ latex?: string }
  | { t: 'glue'; w: number; st: number; sh: number };

export interface Params {
  hsize: number; parindent: number; tolerance: number; pretolerance: number; linepenalty: number;
  hyphenpenalty: number; exhyphenpenalty: number; adjdemerits: number; doublehyphendemerits: number; finalhyphendemerits: number;
  /** \sfcode`\.=1000 (a bibliography): no wider space after a full stop */
  dotSf?: boolean;
  /** centred or flushed to one side: \leftskip or \rightskip takes what is left over, however much */
  ragged?: boolean;
}
/** LaTeX's article class at 10pt */
export const ARTICLE: Params = {
  hsize: 345, parindent: 15, tolerance: 200, pretolerance: 100, linepenalty: 10,
  hyphenpenalty: 50, exhyphenpenalty: 50, adjdemerits: 10000, doublehyphendemerits: 10000, finalhyphendemerits: 5000,
};

/** a set line: where it starts and ends in the items, and how much its glue stretched (r > 0) or shrank */
export interface Line { a: number; b: number; r: number; h: number; d: number; hyph: boolean; /** how wide each \hfill on it is */ fill: number }

/** the items of a paragraph. Positions (from, to) count characters through the pieces, an atom as one */
export function items(pieces: Piece[], p: Params, opts: { indent: boolean; hyphenate: boolean }): Item[] {
  const out: Item[] = [];
  if (opts.indent && p.parindent) out.push({ t: 'box', w: p.parindent, h: 0, d: 0, from: 0, to: 0 });
  let pos = 0, sf = 1000;
  let lastFace: Face | null = null;
  for (const pc of pieces) {
    if (pc.t === 'glue') { out.push({ t: 'glue', w: pc.w, st: pc.st, sh: pc.sh, from: pos, to: pos }); continue; }
    if (pc.t === 'atom' && pc.segs) {
      pc.segs.forEach((g, seg) => {
        const at = { from: pos, to: pos + 1, seg };
        out.push(g.k === 'box' ? { t: 'box', w: g.w, h: g.h, d: g.d, ...at } : g.k === 'glue' ? { t: 'glue', w: g.w, st: g.st, sh: g.sh, ...at } : { t: 'pen', w: 0, p: g.p, flag: false, ...at });
      });
      pos += 1; sf = 1000;
      continue;
    }
    if (pc.t === 'atom') {
      out.push({ t: 'box', w: pc.w, h: pc.h, d: pc.d, from: pos, to: pos + 1 });
      pos += 1; if (!pc.keepSf) sf = 1000;
      continue;
    }
    const face = pc.face;
    lastFace = face;
    // words and the spaces between them
    const re = /(\s+)|([^\s]+)/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(pc.s))) {
      const at = pos + m.index;
      if (m[1]) {
        for (const sp of m[1].matchAll(/[ \t\n\r]+|[\s\S]/g)) space(out, sp[0], at + sp.index, pc, sf, opts.indent);
        continue;
      }
      word(out, m[2], face, at, p, opts.hyphenate && !pc.boxed);
      if (pc.ic && !/\S/.test(pc.s.slice(re.lastIndex))) out.push({ t: 'box', w: pc.ic, h: 0, d: 0, from: at + m[2].length, to: at + m[2].length });
      for (const ch of m[2]) { const c = p.dotSf && ch === '.' ? 1000 : sfcode(ch); if (c) sf = c > 1000 && sf < 1000 ? 1000 : c; }
    }
    pos += pc.s.length;
    if (pc.boxed) sf = 1000;
  }
  // the end: no glue left over, then \penalty10000 \parfillskip \penalty-10000 (TeX §816)
  while (out.length && out[out.length - 1].t === 'glue') out.pop();
  out.push({ t: 'pen', w: 0, p: 10000, flag: false, from: pos, to: pos });
  out.push({ t: 'glue', w: 0, st: 1, sh: 0, fil: true, from: pos, to: pos });
  out.push({ t: 'pen', w: 0, p: -10000, flag: true, from: pos, to: pos });
  void lastFace;
  return out;
}

/** a space among the words: plain ones (one glue, TeX reads several as one, none at the very start), or one of its own */
function space(out: Item[], c: string, at: number, pc: Extract<Piece, { t: 'text' }>, sf: number, indented: boolean) {
  const prev = out[out.length - 1], here = { from: at, to: at + c.length }, none = { from: at, to: at };
  const nobreak: Item = { t: 'pen', w: 0, p: 10000, flag: false, ...none };
  if (c === BREAK) {
    // \\: \unskip \nobreak \hfil \break
    if (!out.length) return;
    if (prev.t === 'glue' && prev.seg === undefined && prev.to > prev.from && !prev.fil) out.pop();
    out.push(nobreak, { t: 'glue', w: 0, st: 1, sh: 0, fil: true, ...none }, { t: 'pen', w: 0, p: -10000, flag: false, ...none });
  } else if (c === TIE) out.push(nobreak, { t: 'glue', ...spaceGlue(pc.face, 1000), ...here });
  else if (c === CTRL) out.push({ t: 'glue', ...spaceGlue(pc.face, 1000), ...here });
  else if (c === THIN) out.push(nobreak, { t: 'glue', w: dimen(pc.face, 'QUAD') / 6, st: 0, sh: 0, ...here });
  else if (c === FILL) out.push({ t: 'glue', w: 0, st: 1, sh: 0, fil: true, fill: true, ...here });
  // (\leaders and a \kern0pt, so it stays at the end of a paragraph)
  else if (c === RULED || c === DOTTED) out.push({ t: 'glue', w: 0, st: 1, sh: 0, fil: true, fill: true, lead: c === RULED ? 'rule' : 'dots', ...here }, { t: 'box', w: 0, h: 0, d: 0, from: here.to, to: here.to });
  else if (c === QUAD) {
    if (pc.kept) out.push({ t: 'box', w: 0, h: 0, d: 0, ...none }, nobreak);
    out.push({ t: 'glue', w: pc.room ?? dimen(pc.face, 'QUAD'), st: 0, sh: 0, ...here });
  } else {
    // (none at the start, or after room the page put there itself; one after an \hspace adds to it)
    if (!prev || prev.t === 'glue' && prev.to === prev.from) return;
    if (prev.t === 'box' && prev.to === 0 && prev.from === 0 && out.length === 1 && indented) return;
    if (pc.boxed) { out.push(nobreak, { t: 'glue', w: spaceGlue(pc.face, sf).w, st: 0, sh: 0, ...here }); return; }
    // (\spaceskip in place of the font's own space, whatever stood before it)
    out.push({ t: 'glue', ...(pc.wide ? { w: pc.wide * dimen(pc.face, 'SPACE'), st: 0, sh: 0 } : spaceGlue(pc.face, sf)), ...here });
  }
}

/** a word: one box, or boxes with discretionary hyphens between them where TeX may hyphenate */
function word(out: Item[], s: string, face: Face, at: number, p: Params, hyphenate: boolean) {
  const whole = measure(face, s);
  const cuts: { i: number; explicit: boolean }[] = [];
  // after an explicit hyphen TeX may always break (\exhyphenpenalty), and doesn't hyphenate further
  // (also after -- and ---, which end in a hyphen: TeX's dash ligatures)
  // a run of hyphens sets as — — … then – or - ; TeX may break after each of them
  for (let i = 0, run = 0; i < s.length - 1; i++) {
    run = s[i] === '-' ? run + 1 : 0;
    if (run && (s[i + 1] !== '-' || run % 3 === 0)) cuts.push({ i: i + 1, explicit: true });
  }
  if (hyphenate && !cuts.length) {
    // the letters of the word, without punctuation around them
    const m = /^([^A-Za-z]*)([A-Za-z]+)([^A-Za-z]*)$/.exec(s);
    if (m) for (const k of hyphenPoints(m[2])) cuts.push({ i: m[1].length + k, explicit: false });
  }
  if (!cuts.length) { out.push({ t: 'box', w: whole.w, h: whole.h, d: whole.d, from: at, to: at + s.length }); return; }
  let prevI = 0, prevW = 0;
  for (const c of cuts) {
    const wPrefix = measure(face, s.slice(0, c.i)).w;
    const part = s.slice(prevI, c.i), m = measure(face, part);
    out.push({ t: 'box', w: wPrefix - prevW, h: m.h, d: m.d, from: at + prevI, to: at + c.i });
    const hy = c.explicit ? 0 : measure(face, s.slice(0, c.i) + '-').w - wPrefix;
    out.push({ t: 'pen', w: hy, p: c.explicit ? p.exhyphenpenalty : p.hyphenpenalty, flag: true, from: at + c.i, to: at + c.i });
    prevI = c.i; prevW = wPrefix;
  }
  const last = measure(face, s.slice(prevI));
  out.push({ t: 'box', w: whole.w - prevW, h: last.h, d: last.d, from: at + prevI, to: at + s.length });
}

/* ---------- breaking: tex.web §813-890 ---------- */

const SP = 65536;
/** TeX's badness (§108), on lengths in scaled points */
export function badness(t: number, s: number): number {
  t = Math.round(t * SP); s = Math.round(s * SP);
  if (t === 0) return 0;
  if (s <= 0) return 10000;
  let r: number;
  if (t <= 7230584) r = Math.floor((t * 297) / s);
  else if (s >= 1663497) r = Math.floor(t / Math.floor(s / 297));
  else r = t;
  if (r > 1290) return 10000;
  return Math.floor((r * r * r + 0o400000) / 0o1000000);
}

interface Node { pos: number; line: number; fit: number; tot: number; prev: Node | null; w: number; st: number; sh: number; fil: number; flag: boolean; r: number }

/** the best lines for the items, or null when none fits the tolerance (and `final` is false) */
function tryBreak(it: Item[], p: Params, tol: number, final: boolean, hsize: (line: number) => number): Node | null {
  const n = it.length;
  // totals before item i
  const W = [0], ST = [0], SH = [0], FIL = [0];
  for (const x of it) {
    W.push(W[W.length - 1] + (x.t === 'pen' ? 0 : x.w));
    ST.push(ST[ST.length - 1] + (x.t === 'glue' && !x.fil ? x.st : 0));
    SH.push(SH[SH.length - 1] + (x.t === 'glue' ? x.sh : 0));
    FIL.push(FIL[FIL.length - 1] + (x.t === 'glue' && x.fil ? x.st : 0));
  }
  /** totals after a break at i: what follows it up to the next box is dropped */
  const after = (i: number) => {
    let j = i;
    if (j < n && it[j].t === 'pen') j++;
    else if (j < n && it[j].t === 'glue') j++;
    while (j < n && it[j].t !== 'box' && !(it[j].t === 'pen' && (it[j] as { p: number }).p <= -10000)) j++;
    return j;
  };
  const start: Node = { pos: -1, line: 0, fit: 2, tot: 0, prev: null, w: 0, st: 0, sh: 0, fil: 0, flag: false, r: 0 };
  let active: Node[] = [start];
  let lastDeactivated: Node | null = null;
  for (let i = 0; i < n; i++) {
    const x = it[i];
    let pi = 0, flag = false;
    if (x.t === 'glue') { if (i === 0 || it[i - 1].t !== 'box' || x.seg !== undefined) continue; }
    else if (x.t === 'pen') { if (x.p >= 10000) continue; pi = x.p; flag = x.flag; }
    else continue;
    const fresh: (Node | null)[] = [null, null, null, null];
    const keep: Node[] = [];
    for (const a of active) {
      const width = W[i] - a.w + (x.t === 'pen' ? x.w : 0);
      const st = ST[i] - a.st, sh = SH[i] - a.sh, fil = FIL[i] - a.fil;
      const target = hsize(a.line);
      let b: number, fit: number, r: number;
      if (width < target) {
        if (fil > 0 || p.ragged) { b = 0; fit = 2; r = 0; }
        else { b = badness(target - width, st); r = st > 0 ? (target - width) / st : 0; fit = b > 99 ? 0 : b > 12 ? 1 : 2; }
      } else if (width > target) {
        if (target - width + sh < -1e-9) { b = 10001; r = -Infinity; fit = 3; }
        else { b = badness(width - target, sh); r = sh > 0 ? (target - width) / sh : 0; fit = b > 12 ? 3 : 2; }
      } else { b = 0; fit = 2; r = 0; }
      const forced = pi <= -10000;
      const deactivate = b > 10000 || forced;
      if (b <= tol) {
        let d = p.linepenalty + Math.min(b, 10000);
        d = Math.abs(d) >= 10000 ? 100000000 : d * d;
        if (pi > 0) d += pi * pi; else if (pi > -10000) d -= pi * pi;
        if (flag && a.flag) d += forced ? p.finalhyphendemerits : p.doublehyphendemerits;
        if (Math.abs(fit - a.fit) > 1) d += p.adjdemerits;
        const tot = a.tot + d;
        const cur = fresh[fit];
        // (of two as good, TeX keeps the later: §855)
        if (!cur || tot <= cur.tot) fresh[fit] = { pos: i, line: a.line + 1, fit, tot, prev: a, w: 0, st: 0, sh: 0, fil: 0, flag, r };
      }
      if (deactivate) lastDeactivated = a; else keep.push(a);
    }
    const j = after(i);
    for (const f of fresh) if (f) { f.w = W[j]; f.st = ST[j]; f.sh = SH[j]; f.fil = FIL[j]; keep.push(f); }
    active = keep;
    if (!active.length) {
      if (!final) return null;
      // nothing fits: an overfull line from the best node that just went away (TeX's last resort)
      const a = lastDeactivated!;
      const f: Node = { pos: i, line: a.line + 1, fit: 2, tot: a.tot + 100000000, prev: a, w: W[j], st: ST[j], sh: SH[j], fil: FIL[j], flag, r: -1 };
      active = [f];
    }
  }
  let best: Node | null = null;
  for (const a of active) if (a.pos === n - 1 && (!best || a.tot < best.tot)) best = a;
  return best;
}

/** the paragraph's lines: first without hyphenation, then with it, as TeX tries them */
export function breakLines(pieces: Piece[], p: Params, opts: { indent: boolean; hsize?: (line: number) => number }): { items: Item[]; lines: Line[] } {
  const hs = opts.hsize ?? (() => p.hsize);
  let it = items(pieces, p, { indent: opts.indent, hyphenate: false });
  let end = p.pretolerance >= 0 ? tryBreak(it, p, p.pretolerance, false, hs) : null;
  if (!end) {
    it = items(pieces, p, { indent: opts.indent, hyphenate: true });
    end = tryBreak(it, p, p.tolerance, true, hs);
  }
  const breaks: Node[] = [];
  for (let x = end; x && x.pos >= 0; x = x.prev) breaks.unshift(x);
  const lines: Line[] = [];
  let a = 0;
  for (const bk of breaks) {
    // the line runs from after the previous break (its discardables dropped) to the break
    while (a < bk.pos && it[a].t !== 'box' && a > 0) a++;
    let h = 0, d = 0, w = 0, fills = 0;
    for (let k = a; k < bk.pos; k++) {
      const x = it[k];
      if (x.t === 'box') { h = Math.max(h, x.h); d = Math.max(d, x.d); }
      if (x.t !== 'pen') w += x.w;
      if (x.t === 'glue' && x.fill) fills++;
    }
    const at = it[bk.pos];
    lines.push({ a, b: bk.pos, r: bk.r, h, d, hyph: at.t === 'pen' && at.flag && at.w > 0, fill: fills ? Math.max(0, hs(lines.length) - w) / fills : 0 });
    a = bk.pos + 1;
  }
  return { items: it, lines };
}

/** how wide a glue item is in a line set with ratio r, each \hfill on it `fill` wide */
export const glueWidth = (g: { w: number; st: number; sh: number; fil?: boolean; fill?: true }, r: number, fill = 0) =>
  g.fill ? g.w + fill : g.fil ? g.w : r >= 0 ? g.w + r * g.st : g.w + r * g.sh;
