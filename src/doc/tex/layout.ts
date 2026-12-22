// A document set on pages exactly as pdflatex sets our .tex export (Overleaf's default: article, 10pt,
// letter paper). Every length below is LaTeX's own, read from article.cls / size10.clo / amsthm /
// amsmath and checked against pdflatex's box dumps (\tracingoutput) of the same document: TeX's
// vertical list (interline glue from \baselineskip, \lineskip and the depth before, \addvspace,
// penalties) and TeX's page builder (least cost c = b + p, ties to the later break).
// Pure: maths is measured by whoever calls (the page measures it in the DOM). Lengths in TeX points.
import { readCD } from '../diagram';
import { frontRuns, frontSize, wordsOf } from '../latexin';
import { AND, cut, fields, flat, headRuns, inRuns, placeIn } from '../front';
import { setCD } from './cd';
import { Folio, foliosOf, PageStyle } from './folio';
import { Plot, plotMaths, readPlot, setPlot } from './plot';
import { FontTag, SIZES, TextSize, DOTTED, QUAD, RULED, ruleInPt, withinList, Doc, PaperClass, DEFAULT_CLASS, Block, HBlock, Run, MBlock, BoxBlock, ImgBlock, numbering, titled, boxName, boxNumbered, italicKind, remarkKind, shownLines, fullRow, bareRows, relAt, kept, refText, pictureSize, texTitle } from '../model';
import { Face, measure, dimen, italicCorrection } from './metrics';
import { breakLines, ARTICLE, Piece, glueWidth, Item, MathSeg } from './para';
import { badness } from './para';

export const PAPER = { w: 614.295, h: 794.96999 };

export type { PaperClass };
export { DEFAULT_CLASS };

interface G { w: number; st: number; sh: number }
const g = (w: number, st = 0, sh = 0): G => ({ w, st, sh });
const plus = (a: G, b: G) => g(a.w + b.w, a.st + b.st, a.sh + b.sh);
/** a list's room at one depth (\@listi, \@listii, \@listiii; deeper ones keep the third's) */
interface ListRoom { topsep: G; parsep: G; itemsep: G; partopsep: G }
const LISTS: Record<10 | 11 | 12, [ListRoom, ListRoom]> = {
  10: [{ topsep: g(4, 2, 1), parsep: g(2, 1, 1), itemsep: g(2, 1, 1), partopsep: g(2, 1, 1) }, { topsep: g(2, 1, 1), parsep: g(0), itemsep: g(2, 1, 1), partopsep: g(1, 0, 1) }],
  11: [{ topsep: g(4.5, 2, 1), parsep: g(2, 1, 1), itemsep: g(2, 1, 1), partopsep: g(3, 1, 1) }, { topsep: g(2, 1, 1), parsep: g(0), itemsep: g(2, 1, 1), partopsep: g(1, 0, 1) }],
  12: [{ topsep: g(5, 2.5, 1), parsep: g(2.5, 1, 1), itemsep: g(2.5, 1, 1), partopsep: g(3, 2, 2) }, { topsep: g(2.5, 1, 1), parsep: g(0), itemsep: g(2.5, 1, 1), partopsep: g(1, 0, 1) }],
};
/** article's lengths at each size, from article.cls and size1x.clo as pdflatex reports them (letter
 *  paper): the text block, \baselineskip, \parindent, the fonts of each part, display and list skips */
const ARTICLE_SIZES = {
  10: { tw: 345, th: 550, odd: 62, top: 16, topskip: 10, bs: 12, pi: 15, rm: ['cmr10', 10], it: ['cmti10', 10], bf: ['cmbx10', 10],
    LARGE: ['cmr17', 17.28, 22], large: ['cmr12', 12, 14], sec: ['cmbx12', 14.4, 18], subsec: ['cmbx12', 12, 14],
    disp: g(10, 2, 5), dispShortBelow: g(6, 3, 3), topsep: g(8, 2, 4), parsep: g(4, 2, 1), partopsep: g(2, 1, 1), lm: 25, ls: 5, intext: g(12, 2, 2) },
  11: { tw: 360, th: 541.40024, odd: 54, top: 21, topskip: 11, bs: 13.6, pi: 17, rm: ['cmr10', 10.95], it: ['cmti10', 10.95], bf: ['cmbx10', 10.95],
    LARGE: ['cmr17', 17.28, 22], large: ['cmr12', 12, 14], sec: ['cmbx12', 14.4, 18], subsec: ['cmbx12', 12, 14],
    disp: g(11, 3, 6), dispShortBelow: g(6.5, 3.5, 3), topsep: g(9, 3, 5), parsep: g(4.5, 2, 1), partopsep: g(3, 1, 1), lm: 27.37506, ls: 5.475, intext: g(12, 2, 2) },
  12: { tw: 390, th: 548.5, odd: 39, top: 17, topskip: 12, bs: 14.5, pi: 17.62482, rm: ['cmr12', 12], it: ['cmti12', 12], bf: ['cmbx12', 12],
    LARGE: ['cmr17', 20.74, 25], large: ['cmr12', 14.4, 18], sec: ['cmbx12', 17.28, 22], subsec: ['cmbx12', 14.4, 18],
    disp: g(12, 3, 7), dispShortBelow: g(6.5, 3.5, 3), topsep: g(10, 4, 6), parsep: g(5, 2.5, 1), partopsep: g(3, 2, 2), lm: 29.3747, ls: 5.87494, intext: g(14, 4, 4) },
} as const;
/** amsart's, from amsart.cls as pdflatex reports them: the same text block at every size, skips that
 *  follow \baselineskip (\smallskipamount .175, \medskipamount .35 of it), the sizes of the title's
 *  parts (\footnotesize, \scriptsize) and \leftmargini (set from the width of "(13)") */
const AMS_SIZES = {
  10: { bs: 12, rm: ['cmr10', 10], it: ['cmti10', 10], bf: ['cmbx10', 10], sc: ['cmcsc10', 10],
    fn: ['cmr8', 8, 10], fnit: ['cmti8', 8], fnsep: 6.68999, script: ['cmr7', 7], lm: 34.77783 },
  11: { bs: 13, rm: ['cmr10', 10.95], it: ['cmti10', 10.95], bf: ['cmbx10', 10.95], sc: ['cmcsc10', 10.95],
    fn: ['cmr9', 9, 11], fnit: ['cmti9', 9], fnsep: 7.68994, script: ['cmr8', 8], lm: 36.4667 },
  12: { bs: 14, rm: ['cmr12', 12], it: ['cmti12', 12], bf: ['cmbx12', 12], sc: ['cmcsc10', 12],
    fn: ['cmr10', 10, 12], fnit: ['cmti10', 10], fnsep: 8.14003, script: ['cmr9', 9], lm: 37.88867 },
} as const;

/** each class's type sizes, \tiny to \Huge, with their \baselineskip (size1x.clo; amsart's \@typesizes) */
type Scale = readonly (readonly [number, number])[];
const ARTICLE_SCALE: Record<10 | 11 | 12, Scale> = {
  10: [[5, 6], [7, 8], [8, 9.5], [9, 11], [10, 12], [12, 14], [14.4, 18], [17.28, 22], [20.74, 25], [24.88, 30]],
  11: [[6, 7], [8, 9.5], [9, 11], [10, 12], [10.95, 13.6], [12, 14], [14.4, 18], [17.28, 22], [20.74, 25], [24.88, 30]],
  12: [[6, 7], [8, 9.5], [10, 12], [10.95, 13.6], [12, 14.5], [14.4, 18], [17.28, 22], [20.74, 25], [24.88, 30], [24.88, 30]],
};
const AMS_STEPS: Scale = [[6, 7], [7, 8], [8, 10], [9, 11], [10, 12], [10.95, 13], [12, 14], [14.4, 17], [17.28, 20], [20.74, 24], [24.88, 30], [24.88, 30]];
const scaleOf = (s: Scale) => Object.fromEntries(SIZES.map((z, i) => [z, s[i]])) as Record<TextSize, readonly [number, number]>;

/** how a class sets its footnotes */
interface Note {
  face: Face; bs: number; sep: number; skip: G; mark: Face; raise: number; after: number; indent: number; box: number; rule: { w: number; above: number; below: number };
  /** the mark at the note itself (set in \footnotesize, so a size smaller and raised by its measure), and
   *  the depth of the \strut that ends a note */
  foot: Face; footRaise: number; strutD: number;
}

/** the page's text block (set for the paper's class by layout()) */
export const TEXT = { left: 0, top: 0, width: 345, height: 550, footskip: 30, headheight: 12, headsep: 25, topm: 0 };
/** the paper's text fonts: Computer Modern, or Utopia when the preamble loads fourier (its T1 futs
 *  family, scripts/utopiafonts.py). Utopia is one design scaled, so each CM size maps to one face */
export const paperFont = (preamble = '') => /\\usepackage(\[[^\]]*\])?\{[^}]*\bfourier\b/.test(preamble) ? 'fut' : 'cm';
let FAM: 'cm' | 'fut' = 'cm';
const UTOPIA: [RegExp, string][] = [[/^cmcsc\d+$/, 'futrc'], [/^cmbxti\d+$/, 'futbi'], [/^cmbx\d+$/, 'futb'], [/^cmti\d+$/, 'futri'], [/^cmr\d+$/, 'futr']];
const fam = (name: string) => (FAM === 'fut' ? UTOPIA.find(([r]) => r.test(name))?.[1] ?? name : name) as Face['name'];
/** article's \small, which an abstract is set in */
const SMALL: Record<10 | 11 | 12, { rm: Face; bf: Face; bs: number; topsep: G }> = {
  10: { rm: { name: 'cmr9', size: 9 }, bf: { name: 'cmbx9', size: 9 }, bs: 11, topsep: g(4, 2, 2) },
  11: { rm: { name: 'cmr10', size: 10 }, bf: { name: 'cmbx10', size: 10 }, bs: 12, topsep: g(6, 2, 2) },
  12: { rm: { name: 'cmr10', size: 10.95 }, bf: { name: 'cmbx10', size: 10.95 }, bs: 13.6, topsep: g(9, 3, 5) },
};

/** the class's lengths, as layout() uses them */
let C: ReturnType<typeof article> = article(10);
let F = C.F;

const alpha = (n: number) => String.fromCharCode(96 + ((n - 1) % 26) + 1);
const roman = (n: number) => [['m', 1000], ['cm', 900], ['d', 500], ['cd', 400], ['c', 100], ['xc', 90], ['l', 50], ['xl', 40], ['x', 10], ['ix', 9], ['v', 5], ['iv', 4], ['i', 1]].reduce((s, [r, v]) => { while (n >= (v as number)) { s += r; n -= v as number; } return s; }, '');
function face(f: readonly [string, number, ...number[]]): Face { return { name: fam(f[0]), size: f[1] }; }
function thmKinds(pre: G, half: boolean) { return (kind: string) => (half && remarkKind(kind) ? g(pre.w / 2, pre.st / 2, pre.sh / 2) : pre); }

function article(pt: 10 | 11 | 12) {
  const z = ARTICLE_SIZES[pt];
  const F = {
    rm: face(z.rm), it: face(z.it), bf: face(z.bf), bfit: { name: fam('cmbxti10'), size: z.rm[1] } as Face,
    title: face(z.LARGE), large: face(z.large), sec: face(z.sec), subsec: face(z.subsec),
    sc: face(z.rm), fn: face(z.rm), fnit: face(z.it), script: face(z.rm),
  };
  const ex = dimen(F.rm, 'XHEIGHT'), em = dimen(F.rm, 'QUAD');
  // \footnotesize (size1x.clo), \footnotesep and \skip\footins; the mark is \textsuperscript in \sf@size
  // the marks' fonts and how high they stand (\textsuperscript's shift), as pdflatex sets \@makefnmark in
  // the text and in \footnotesize
  const fnz = ({ 10: [['cmr8', 8], 9.5, 6.65, 9, ['cmr7', 7], ['cmr6', 6], 3.6289, 2.8233], 11: [['cmr9', 9], 11, 7.7, 10, ['cmr8', 8], ['cmr6', 6], 3.9737, 3.8233], 12: [['cmr10', 10], 12, 8.4, 10.8, ['cmr8', 8], ['cmr7', 7], 4.3547, 3.6289] } as const)[pt];
  const note: Note = {
    face: face(fnz[0]), bs: fnz[1], sep: fnz[2], skip: g(fnz[3], 4, 2), mark: face(fnz[4]),
    foot: face(fnz[5]), footRaise: fnz[7], strutD: 0.3 * fnz[1],
    // \@makefnmark: a superscript (\scriptspace after it); \@makefntext: \hbox to 1.8em{\hss mark}
    raise: fnz[6], after: 0.5, indent: 0, box: 1.8,
    // \footnoterule: \kern-3pt \hrule .4\columnwidth \kern2.6pt
    rule: { w: 0.4 * z.tw, above: 3, below: 2.6 },
  };
  return {
    note,
    small: SMALL[pt],
    sizes: scaleOf(ARTICLE_SCALE[pt]),
    ams: false, flush: false, pt, F, ex, em, bs: +z.bs, single: +z.bs, parindent: +z.pi, topskip: +z.topskip, titleTopskip: +z.topskip, maxdepth: +z.topskip / 2,
    text: { left: 72.27 + z.odd, top: 72.27 + z.top + 12 + 25, width: +z.tw, height: +z.th, footskip: 30, headheight: 12, headsep: 25, topm: +z.top },
    titleBs: +z.LARGE[2], largeBs: +z.large[2], secBs: +z.sec[2], subsecBs: +z.subsec[2], fnBs: +z.bs, fnsep: 0,
    disp: z.disp, dispShortAbove: g(0, 3), dispShortBelow: z.dispShortBelow, jot: 3, leqno: false,
    topsep: z.topsep, partopsep: z.partopsep, list: (d: number): ListRoom => (d > 1 ? LISTS[pt][Math.min(d, 3) - 2] : { topsep: z.topsep, parsep: z.parsep, itemsep: z.parsep, partopsep: z.partopsep }), listindent: false, lm: +z.lm, margins: [1, 0.88, 0.748, 0.68].map(k => k * z.lm), ls: +z.ls, intext: z.intext,
    // \parskip 0pt plus 1pt; \lineskiplimit 0pt; \clubpenalty, \widowpenalty 150
    parskip: g(0, 1), parskipPkg: false, lsl: 0, club: 150, widow: 150,
    // amsthm: a theorem is set off by \topsep (a remark by half of it)
    thm: thmKinds(z.topsep, true),
    // enumerate's labels at each depth: 1. (a) i. A.
    olLabel: (n: number, d = 1) => [`${n}.`, `(${alpha(n)})`, `${roman(n)}.`, `${alpha(n).toUpperCase()}.`][d - 1],
  };
}

function amsart(pt: 10 | 11 | 12) {
  const z = AMS_SIZES[pt], bs: number = z.bs;
  const F = {
    rm: face(z.rm), it: face(z.it), bf: face(z.bf), bfit: { name: fam('cmbxti10'), size: z.rm[1] } as Face,
    title: face(z.bf), large: face(z.rm), sec: face(z.sc), subsec: face(z.bf),
    sc: face(z.sc), fn: face(z.fn), fnit: face(z.fnit), script: face(z.script),
  };
  const ex = dimen(F.rm, 'XHEIGHT'), em = dimen(F.rm, 'QUAD');
  const small = g(0.175 * bs, 0.175 * bs), med = g(0.35 * bs, 0.35 * bs);
  // amsart.cls: \@makefnmark raised .9ex in \sf@size, \@makefntext \indent\@makefnmark, \skip\footins
  // 7pt plus 11pt, \footnoterule \kern-.4pt \hrule 5pc \kern11pt \kern-\footnotesep
  const note: Note = {
    // (both marks in the text's \sf@size, which amsart's \footnotesize leaves as it was; .9ex of the size
    // they stand in)
    face: face(z.fn), bs: +z.fn[2], sep: +z.fnsep, skip: g(7, 11, 0), mark: face(z.script),
    foot: face(z.script), footRaise: 0.9 * 0.430555 * z.fn[1], strutD: 0.3 * +z.fn[2],
    raise: 0.9 * ex, after: 0, indent: 12, box: 0,
    rule: { w: 60, above: 0.4, below: 11 - z.fnsep },
  };
  return {
    note,
    sizes: scaleOf(AMS_STEPS.slice(pt - 10)),
    // amsart leaves LaTeX's \flushbottom on (article's oneside sets \raggedbottom)
    small: SMALL[pt],
    ams: true, flush: true, pt, F, ex, em, bs, single: bs, parindent: 12, topskip: 10, titleTopskip: 42, maxdepth: 4,
    // \textwidth 30pc, \textheight 584pt, centred on letter paper; \headheight 8pt, \headsep 14pt, \footskip 12pt
    text: { left: 72.27 + 54.8775, top: 72.27 + 22.215 + 8 + 14, width: 360, height: 584, footskip: 12, headheight: 8, headsep: 14, topm: 22.215 },
    titleBs: 14, largeBs: bs, secBs: bs, subsecBs: bs, fnBs: +z.fn[2], fnsep: +z.fnsep,
    disp: med, dispShortAbove: g(0, med.st), dispShortBelow: g(small.w, med.st), jot: bs / 4, leqno: true,
    topsep: small, partopsep: g(0), list: (d: number): ListRoom => ({ topsep: d > 1 ? g(0) : small, parsep: g(0), itemsep: g(0), partopsep: g(0) }), listindent: true, lm: +z.lm, margins: [+z.lm, ...['(m)', '(xiii)', '(M)'].map(s => measure(F.rm, s).w + 5)], ls: 5, intext: g(12, 6, 4),
    // \parskip 0pt; \lineskip and \lineskiplimit 1pt; no club or widow lines at all
    parskip: g(0), parskipPkg: false, lsl: 1, club: 10000, widow: 10000,
    // every theorem kind: .5\baselineskip plus .2 minus .2 of it, before and after
    thm: thmKinds(g(0.5 * bs, 0.2 * bs, 0.2 * bs), false),
    olLabel: (n: number, d = 1) => [`(${n})`, `(${alpha(n)})`, `(${roman(n)})`, `(${alpha(n).toUpperCase()})`][d - 1],
  };
}

/** \parskip, before a paragraph (twice: \par then \everypar, as LaTeX's lists leave it) */
const parskip = (v: VList) => { v.glue(C.parskip.w, C.parskip.st, C.parskip.sh); v.glue(0); };

/** \addvspace{-\parskip}, which a list's first line and a theorem's have in front (a \parskip of no height takes
 *  nothing off) */
const unskip = (v: VList) => { if (C.parskip.w > 0) v.less(C.parskip); };
/** the room a \trivlist opens with */
const listRoom = (v: VList, r: G) => { const a = plus(r, C.parskip); v.addv(a.w, a.st, a.sh); unskip(v); };

/** something drawn on a page; y is the baseline (a rule's or picture's y is its top) */
export type Draw =
  | { k: 'text'; x: number; y: number; s: string; face: Face; id?: string; from?: number; to?: number; href?: string; at?: number; live?: true; atom?: true; /** a reference's words, this many letters in all: one step for the caret */ ref?: number; rise?: number }
  | { k: 'math'; x: number; y: number; latex: string; display: boolean; w: number; h: number; d: number; id?: string; from?: number; part?: MathPart; live?: true; cell?: number; arrow?: number; side?: 'above' | 'below' | 'mid'; turn?: true; /** its size, when it isn't the paper's */ pt?: MathPt }
  | { k: 'rule'; x: number; y: number; w: number; h: number }
  /** a line or curve (an SVG path in pt from x, y): a diagram's arrows, a plot; under: the paper's colour (a
   *  gap); c, fill, alpha, in: a plot's (plot.ts) */
  | { k: 'path'; x: number; y: number; d: string; lw: number; dash?: string; under?: number; id?: string; arrow?: number; cell?: number; c?: string; fill?: true; alpha?: number; in?: [number, number] }
  | { k: 'img'; x: number; y: number; w: number; h: number; src: string; file?: string; id: string }
  | { k: 'box'; x: number; y: number; w: number; h: number; id: string; part: string };

/** the sizes maths is set at: the paper's own (11 is 10.95pt), and those of its footnotes and abstract */
export type MathPt = 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 14 | 17 | 21 | 25;
/** the size of the maths among words in this font, when it isn't the paper's */
const mathAt = (base: Face): MathPt | undefined => { const pt = Math.round(base.size) as MathPt; return pt === C.pt ? undefined : pt; };

/** the part of an inline formula on one line: its chunks b0..b1, and each space's width as the line set
 *  it (spaces of those chunks not listed are dropped at the break) */
export interface MathPart { b0: number; b1: number; spaces: Record<number, number> }
/** a formula's box; an inline one also comes as segments (para.ts MathSeg) so it can stretch and break */
export type Measure = (latex: string, display: boolean, pt?: MathPt) => { w: number; h: number; d: number; segs?: MathSeg[] };
export interface Page { draws: Draw[]; blocks: { id: string; top: number; bottom: number }[]; /** \pagestyle and \thispagestyle (once) read on it */ styles?: { style: PageStyle; once: boolean }[] }
export interface Head { title: string; author: string; date: string }

/* ---------- the vertical list ---------- */

type V =
  | { t: 'box'; h: number; d: number; draws: Draw[]; id?: string; x?: number; notes?: V[][] }
  /** own: a paragraph's (\\[2pt]), not the space between its lines */
  /** fill: \vfill, which takes up the page's room to spare */
  | { t: 'glue'; w: number; st: number; sh: number; own?: true; fill?: true }
  /** flat: \addpenalty's before a skip and \newpage's, which take the depth of the line over it back out too */
  | { t: 'pen'; p: number; flat?: true }
  /** a \mark: nothing on the page, but \addvspace doesn't reach past it */
  | { t: 'mark' }
  /** \pagestyle, or \thispagestyle (once) */
  | { t: 'style'; style: PageStyle; once: boolean };

class VList {
  items: V[] = [];
  /** \prevdepth: -1000pt means no interline glue before the next box */
  prev = -1000;
  bs = 12; ls = 1; lsl = 0;
  glue(w: number, st = 0, sh = 0) { this.items.push({ t: 'glue', w, st, sh }); }
  pen(p: number) { this.items.push({ t: 'pen', p }); }
  /** LaTeX's \addvspace: a skip that doesn't add to one just before it, the larger of the two wins */
  addv(w: number, st = 0, sh = 0) {
    const last = this.items[this.items.length - 1];
    if (last?.t === 'glue') { if (last.w < w) { last.w = w; last.st = st; last.sh = sh; } return; }
    this.glue(w, st, sh);
  }
  /** the skip just put down, made this much smaller (\addvspace{-\parskip}) */
  less(by: G) {
    const last = this.items[this.items.length - 1];
    if (last?.t === 'glue') { last.w -= by.w; last.st -= by.st; last.sh -= by.sh; } else this.glue(-by.w, -by.st, -by.sh);
  }
  /** \addpenalty: the penalty goes before the skip that is already there */
  addpen(p: number) {
    const last = this.items[this.items.length - 1];
    if (last?.t === 'glue') { this.items.splice(this.items.length - 1, 0, { t: 'pen', p, ...(last.w ? { flat: true as const } : {}) }); return; }
    this.pen(p);
  }
  /** a box (a line, a display): the interline glue in front of it, as TeX appends it (§679) */
  box(h: number, d: number, draws: Draw[], id?: string) {
    if (this.prev > -1000) {
      const g = this.bs - this.prev - h;
      this.glue(g >= this.lsl ? g : this.ls);
    }
    this.items.push({ t: 'box', h, d, draws, id });
    this.prev = d;
  }
}

/* ---------- paragraphs ---------- */

/** a face at another size: that size's own design, as LaTeX's font tables choose it (cmr12 at 14.4pt, cmr17 from 17.28) */
const FACES = new Map<string, Face>();
const DESIGNS: Record<string, number[]> = { cmr: [5, 6, 7, 8, 9, 10, 12, 17], cmti: [8, 9, 10, 12], cmbx: [8, 9, 10, 12], cmtt: [8, 9, 10, 12], cmsl: [10, 12], cmss: [10, 12] };
function faceIn(f: Face, size: number): Face {
  if (Math.abs(f.size - size) < 0.01) return f;
  const k = `${f.name}@${size}`, had = FACES.get(k);
  if (had) return had;
  const family = /^(cmr|cmti|cmbx|cmtt|cmsl|cmss)\d+$/.exec(f.name)?.[1];
  // (10.95pt is still the 10pt design, 14.4pt the 12pt one)
  const design = family && DESIGNS[family].reduce((a, d) => (d <= size * 1.01 ? d : a));
  const face = { name: (family ? family + design : f.name) as Face['name'], size };
  FACES.set(k, face);
  return face;
}
const typewriter = (size: number) => faceIn({ name: 'cmtt10', size: 10 }, size);
const faceOf = (r: { b?: true; i?: true; f?: FontTag }, base: Face): Face => faceIn(faceAt(r, base), base.size);
const faceAt = (r: { b?: true; i?: true; f?: FontTag }, base: Face): Face =>
  !r.f && r.i && /^(?:cmbx\d|futb$)/.test(base.name) ? F.bfit :
  r.f === 'tt' ? typewriter(base.size) : r.f === 'sc' ? { name: fam('cmcsc10'), size: base.size } :
  r.f === 'sf' ? faceIn({ name: r.b ? 'cmssbx10' : 'cmss10', size: 10 }, base.size) : r.f === 'sl' ? faceIn({ name: 'cmsl10', size: 10 }, base.size) :
  /^cmti/.test(base.name) || base.name === 'futri' ? (r.b ? F.bfit : r.i ? F.rm : F.it) : r.b && r.i ? F.bfit : r.b ? F.bf : r.i ? F.it : base;

interface Place { run: number; at: number }
interface ParOpts { indent: boolean; afterHead?: boolean; beforeDisplay?: boolean; leadId?: string; base?: Face; lead?: Piece[]; leadDraw?: (x: number) => Draw[]; width?: number; left?: number; center?: true | 'left' | 'right'; sloppy?: boolean;
  /** which run of the head each piece of the lead is, and where in it (a run-in head is written on) */ leadAt?: (Place | null)[];
  /** what stands before the first line is this tall and deep */ first?: { h: number; d: number };
  /** no page ends inside it */ whole?: true;
  /** centred: how far apart its lines stand where no size is said */ bs?: number;
  /** \spaceskip (Piece.wide) */ wide?: number;
  /** its notes are \thanks: marked with signs, the mark over the space after it */ thanks?: true }

const BREAKS = new Map<string, ReturnType<typeof breakLines>>();

/** a paragraph's lines into the list (with \clubpenalty, \widowpenalty, \brokenpenalty between them);
 *  returns the last line's natural width (for the short display skips) */
/** a paragraph set once is set the same while its words, width and surroundings are the same: in a long
 *  book a key re-sets one paragraph, the others are replayed (their lines, penalties and notes) */
type ParOp = { p: number } | { g: number } | { h: number; d: number; draws: Draw[]; id?: string; notes?: V[][] };
const PARS = new Map<string, { ops: ParOp[]; w: number; notes: number }>();
/** how each paragraph of the last layout was set: a key in it sets it again alone (relayoutPar), and when
 *  its lines come out as tall and deep as before the pages around it stand as they are */
interface ParInfo { o: ParOpts; refs: Map<string, { text: string }>; bs: number; lsl: number; ls: number; prev: number; shape: string; plain: boolean; next?: { limit: number; short: boolean }; span: Span }
/** a paragraph's lines from its first baseline: the first line's height, each baseline, the last depth's end */
interface Span { h1: number; ys: number[]; end: number }
function spanOf(items: V[]): Span {
  const ys: number[] = [];
  let y = 0, h1 = 0;
  for (const it of items) {
    if (it.t === 'box') { if (!ys.length) { h1 = it.h; y = 0; } else y += it.h; ys.push(y); y += it.d; }
    else if (it.t === 'glue' && ys.length) y += it.w;
  }
  return { h1, ys, end: y };
}
/** a run that draws what isn't its own (a note's words at the foot, an underline, a rule in the room): its paragraph is set
 *  with the pages */
const loose = (r: Run) => r.t === 'note' || (r.t === 'text' && (!!r.u || r.s.includes(RULED) || r.s.includes(DOTTED)));
const PINFO = new Map<string, ParInfo>();
/** the paragraph set last (a display after it looks at how long its last line is) */
let lastPar = '';
const shapeOf = (items: V[]) => items.map(it => (it.t === 'box' ? `${it.h.toFixed(4)},${it.d.toFixed(4)}` : it.t === 'pen' ? `p${it.p}` : '')).filter(Boolean).join(';');

function paragraph(v: VList, id: string, runs: Run[], refs: Map<string, { text: string }>, m: Measure, o: ParOpts): number {
  const at0 = v.items.length, bs = v.bs, lsl = v.lsl, ls = v.ls, prev = v.prev;
  const w = paragraphSet(v, id, runs, refs, m, o);
  if (id && id !== 'thanks' && id !== 'address') {
    PINFO.set(id, { o, refs, bs, lsl, ls, prev, shape: shapeOf(v.items.slice(at0)), span: spanOf(v.items.slice(at0)), plain: !runs.some(loose) });
    lastPar = id;
  }
  return w;
}

/** how far a paragraph's first baseline moves when its first line is h1 tall instead: the glue in front of
 *  it is \\baselineskip less the depth above and its height, or \\lineskip when that is under \\lineskiplimit
 *  (TeX §679); nothing in front of it, its top stays */
function firstMove(info: ParInfo, h1: number): number {
  const g = (h: number) => (info.prev <= -1000 ? 0 : info.bs - info.prev - h >= info.lsl ? info.bs - info.prev - h : info.ls);
  return g(h1) + h1 - (g(info.span.h1) + info.span.h1);
}
const boxesOf = (items: V[]) => items.filter((x): x is Extract<V, { t: 'box' }> => x.t === 'box').map(x => x.draws);

/** the paragraph id set again with these words: each line's draws, where its baselines stand from the
 *  first one's, how far that first baseline moved (top), and how much lower (or higher) what follows it
 *  now starts (shift; 0 when its lines came out as tall and deep as before, and the pages around it
 *  stand). Null when it can't be told without setting the pages (a display after it that changes its skip) */
export function relayoutPar(id: string, runs: Run[], m: Measure): { lines: Draw[][]; ys: number[]; top: number; shift: number } | null {
  const info = PINFO.get(id);
  if (!info || !info.plain || runs.some(loose)) return null;
  const nv = new VList();
  nv.bs = info.bs; nv.lsl = info.lsl; nv.ls = info.ls;
  const w = setParagraph(nv, id, runs, info.refs, m, info.o);
  if (info.next && (w < info.next.limit) !== info.next.short) return null;
  const sp = spanOf(nv.items), shape = shapeOf(nv.items), same = shape === info.shape;
  const top = same ? 0 : firstMove(info, sp.h1);
  // (what follows a paragraph starts \baselineskip below its last baseline; the next key is told from here)
  const shift = same ? 0 : top + sp.ys[sp.ys.length - 1] - info.span.ys[info.span.ys.length - 1];
  info.shape = shape; info.span = sp;
  return { lines: boxesOf(nv.items), ys: sp.ys, top, shift };
}

/** paragraphs that stood where old ones did (Enter split one, Backspace joined two) set alone, one under
 *  the other at \baselineskip: each one's lines and baselines from the old first baseline, how far that
 *  moved, and the last baseline. A display after them keeps its skip, or null (lists, notes: null too) */
export function relayoutPars(old: string[], pars: { id: string; runs: Run[] }[], m: Measure): { pars: { id: string; lines: Draw[][]; ys: number[] }[]; top: number; last: number } | null {
  const first = PINFO.get(old[0]), lastOld = PINFO.get(old[old.length - 1]);
  if (!first || !lastOld || old.some(id => !PINFO.get(id)?.plain)) return null;
  const o0 = first.o;
  if (o0.width !== undefined || o0.left !== undefined || o0.center) return null;
  if (old.slice(1).some(id => { const o = PINFO.get(id)!.o; return !!(o.lead || o.leadDraw || o.leadId); })) return null;
  const out: { id: string; lines: Draw[][]; ys: number[] }[] = [];
  let y = 0, top = 0;
  for (const [n, p] of pars.entries()) {
    if (p.runs.some(loose)) return null;
    const end = n === pars.length - 1;
    // (the first keeps its head and indent; the new ones are the body's indented paragraphs; the last is
    // the one before a display, if the old last was)
    const o: ParOpts = { ...(n === 0 ? o0 : { indent: true, ...(o0.base ? { base: o0.base } : {}), ...(o0.sloppy ? { sloppy: true } : {}) }), beforeDisplay: end ? lastOld.o.beforeDisplay : undefined };
    if (!o.beforeDisplay) delete o.beforeDisplay;
    const nv = new VList();
    nv.bs = first.bs; nv.lsl = first.lsl; nv.ls = first.ls;
    const w = setParagraph(nv, p.id, p.runs, first.refs, m, o);
    if (end && lastOld.next && (w < lastOld.next.limit) !== lastOld.next.short) return null;
    const sp = spanOf(nv.items);
    if (!sp.ys.length) return null;
    if (n === 0) top = firstMove(first, sp.h1);
    const off = n === 0 ? top : y + first.bs;
    out.push({ id: p.id, lines: boxesOf(nv.items), ys: sp.ys.map(v => v + off) });
    y = off + sp.ys[sp.ys.length - 1];
    PINFO.set(p.id, { ...first, o, shape: shapeOf(nv.items), span: sp, next: end ? lastOld.next : undefined, ...(n ? { prev: 2 } : {}) });
  }
  return { pars: out, top, last: y };
}

function paragraphSet(v: VList, id: string, runs: Run[], refs: Map<string, { text: string }>, m: Measure, o: ParOpts): number {
  // (centred lines of several sizes stand at several distances: set each time)
  if (o.center && runs.some(r => r.t === 'text' && r.size)) return setParagraph(v, id, runs, refs, m, o);
  // (runs are edited in place: the key is what they say)
  const rk = JSON.stringify(runs);
  const hasNote = runs.some(r => r.t === 'note');
  const refsK = runs.map(r => (r.t === 'ref' ? refs.get(r.to)?.text ?? '?' : '')).join('|');
  const key = `${C.pt}${C.ams}${TEXT.width}|${C.parindent}|${id}|${hasNote ? noteNo : ''}|${o.indent}${o.afterHead ?? ''}${o.beforeDisplay ?? ''}${o.center ?? ''}${o.sloppy ? 's' : ''}|${o.leadId ?? ''}|${o.leadAt ? JSON.stringify(o.leadAt) : ''}|${o.base ? o.base.name + o.base.size : ''}|${o.width ?? ''}|${o.left ?? ''}|${o.lead ? JSON.stringify(o.lead) : ''}|${o.leadDraw ? JSON.stringify(o.leadDraw(o.left ?? 0)) : ''}|${refsK}|${rk}`;
  const had = PARS.get(key);
  if (had) {
    for (const op of had.ops) {
      if ('p' in op) v.pen(op.p);
      else if ('g' in op) v.items.push({ t: 'glue', w: op.g, st: 0, sh: 0, own: true });
      else { v.box(op.h, op.d, [...op.draws], op.id); if (op.notes) (v.items[v.items.length - 1] as Extract<V, { t: 'box' }>).notes = op.notes; }
    }
    noteNo += had.notes;
    return had.w;
  }
  const at = v.items.length, n0 = noteNo;
  const w = setParagraph(v, id, runs, refs, m, o);
  const ops: ParOp[] = [];
  for (const it of v.items.slice(at)) { if (it.t === 'pen') ops.push({ p: it.p }); else if (it.t === 'glue') { if (it.own) ops.push({ g: it.w }); } else if (it.t === 'box') ops.push({ h: it.h, d: it.d, draws: [...it.draws], id: it.id, ...(it.notes ? { notes: it.notes } : {}) }); }
  if (PARS.size > 30000) PARS.clear();
  PARS.set(key, { ops, w, notes: noteNo - n0 });
  return w;
}

/** what stands in an \hrulefill (a rule on the line) or a \dotfill (a full stop every .44em, those that fit in the
 *  middle of the room) */
function leaders(kind: 'rule' | 'dots', x: number, w: number, face: Face): Draw[] {
  if (kind === 'rule') return w > 0 ? [{ k: 'rule', x, y: -0.4, w, h: 0.4 }] : [];
  const each = 0.44 * dimen(face, 'QUAD'), n = Math.floor(w / each), from = x + (w - n * each) / 2 + (each - measure(face, '.').w) / 2;
  return Array.from({ length: Math.max(0, n) }, (_, k) => ({ k: 'text', x: from + k * each, y: 0, s: '.', face }));
}

function setParagraph(v: VList, id: string, runs: Run[], refs: Map<string, { text: string }>, m: Measure, o: ParOpts): number {
  const base = o.base ?? F.rm, pt = mathAt(base), width = o.width ?? TEXT.width;
  const tex = (s: string) => ruleInPt(s, width);
  const at = (r: Extract<Run, { t: 'math' }>) => { const z = r.size ? mathAt(sized(r)) : pt; return z ? { pt: z } : {}; };
  const pieces: Piece[] = [...(o.lead ?? [])];
  const src: ({ run: number; at: number } | null)[] = [];
  const marks: (Run | null)[] = [];
  /** the footnotes' marks among the pieces: their numbers */
  const noteAt = new Map<number, number>();
  const lead = pieces.length;
  for (let i = 0; i < lead; i++) { src.push(null); marks.push(null); }
  /** the face and the maths size of words set in \Large and the like */
  const sized = (r: Run) => ((r.t === 'text' || r.t === 'math') && r.size ? faceIn(base, C.sizes[r.size][0]) : base);
  runs.forEach((r, ri) => {
    if (r.t === 'text') { pieces.push({ t: 'text', s: r.s.replace(/\n/g, ' '), face: faceOf(r, sized(r)), ...(r.u && measure(faceOf(r, sized(r)), r.s).w <= width ? { boxed: true as const } : {}), ...(o.wide ? { wide: o.wide } : {}), ...(r.gap && r.s === QUAD ? { room: len(r.gap.replace('*', '')) ?? 0, ...(r.gap[0] === '*' ? { kept: true as const } : {}) } : {}) }); src.push({ run: ri, at: 0 }); marks.push(r); }
    else if (r.t === 'math') { const x = m(tex(r.latex), false, r.size ? mathAt(sized(r)) : pt); pieces.push({ t: 'atom', ...x }); src.push({ run: ri, at: 0 }); marks.push(r); }
    else if (r.t === 'note') {
      const n = o.thanks ? ++thanksNo : ++noteNo, mk = o.thanks ? { ...m(thanksMark(n), false, pt), w: 0 } : measure(C.note.mark, String(n));
      pieces.push(o.thanks ? { t: 'atom', w: 0, h: mk.h, d: 0, keepSf: true } : { t: 'atom', w: mk.w + C.note.after, h: mk.h + C.note.raise, d: 0, keepSf: true }); src.push({ run: ri, at: 0 }); marks.push(r);
      noteAt.set(pieces.length - 1, n);
    }
    else { const n = refs.get(r.to); pieces.push({ t: 'text', s: (n ? refText(n.text, r.bare) : '??').replace(/ /g, ' '), face: base }); src.push({ run: ri, at: 0 }); marks.push(r); }
  });
  // \textit, \textbf and \emph put \/ between a letter and what comes after it, where they start and end: the letter's
  // italic correction, unless slanted words or a . or , come next. A switch ({\em …}) puts none
  const set = (i: number) => { const r = marks[i]; return r?.t === 'text' && !r.sw && !!(r.b || r.i || r.f); };
  pieces.forEach((p, i) => {
    const next = pieces[i + 1], w = p.t === 'text' && i >= lead && /(\S+)\s*$/.exec(p.s);
    if (!w || !next || next.t === 'glue' || p.t !== 'text' || !set(i) && !set(i + 1)) return;
    if (next.t === 'text' ? next.face === p.face || dimen(next.face, 'SLANT') || /^[.,]/.test(next.s) : p.face === base) return;
    p.ic = measure(p.face, w[1]).ic;
  });
  const left = o.left ?? 0;
  // the same words at the same width break the same way: a key in one paragraph re-breaks only that one
  const bk = `${C.pt}${C.ams}|${width}|${C.parindent}|${o.indent}${o.sloppy ? 's' : ''}${o.center ? 'c' : ''}|${JSON.stringify(pieces)}`;
  let br = BREAKS.get(bk);
  if (!br) { br = breakLines(pieces, { ...ARTICLE, hsize: width, parindent: C.parindent, ...(o.sloppy ? { tolerance: 9999, dotSf: true } : {}), ragged: !!o.center }, { indent: o.indent }); if (BREAKS.size > 30000) BREAKS.clear(); BREAKS.set(bk, br); }
  const { items, lines } = br;
  // where each piece starts, in item positions
  const starts: number[] = [];
  let pos = 0;
  for (const p of pieces) { starts.push(pos); pos += p.t === 'atom' ? 1 : p.t === 'glue' ? 0 : p.s.length; }
  const pieceAt = (at: number) => { let k = 0; while (k + 1 < starts.length && starts[k + 1] <= at) k++; return k; };
  let lastW = 0;
  const own = v.bs;
  lines.forEach((ln, li) => {
    const draws: Draw[] = [], lineNotes: V[][] = [];
    let under = null as { pk: number; rule: Extract<Draw, { k: 'rule' }> } | null;
    let x = left, { h, d } = li === 0 && o.first || { h: 0, d: 0 };
    if (li === 0 && o.leadDraw) draws.push(...o.leadDraw(left));
    // the formula being drawn on this line, piece by piece
    let fm: { pk: number; draw: Extract<Draw, { k: 'math' }> } | null = null;
    for (let k = ln.a; k < ln.b; k++) {
      const it: Item = items[k];
      if (it.seg !== undefined) {
        const pk = pieceAt(it.from), pc = pieces[pk] as Extract<Piece, { t: 'atom' }>, g = pc.segs![it.seg];
        if (!fm || fm.pk !== pk) {
          const r = runs[src[pk]!.run] as Extract<Run, { t: 'math' }>;
          fm = { pk, draw: { k: 'math', x, y: 0, latex: tex(r.latex), display: false, w: 0, h: 0, d: 0, id, from: src[pk]!.run, part: { b0: Infinity, b1: -1, spaces: {} }, ...at(r) } };
          draws.push(fm.draw);
        }
        const dr = fm.draw, part = dr.part!;
        if (g.k === 'glue' && it.t === 'glue') { const w = glueWidth(it, ln.r); part.spaces[g.sp] = w; x += w; }
        else if (g.k === 'box') {
          part.b0 = Math.min(part.b0, g.base); part.b1 = Math.max(part.b1, g.base);
          x += g.w; dr.h = Math.max(dr.h, g.h); dr.d = Math.max(dr.d, g.d);
          h = Math.max(h, g.h); d = Math.max(d, g.d);
        }
        dr.w = x - dr.x;
        continue;
      }
      if (it.t === 'glue') {
        const w = glueWidth(it, ln.r, ln.fill), pc = it.lead && pieces[pieceAt(it.from)];
        if (pc && pc.t === 'text') { draws.push(...leaders(it.lead!, x, w, pc.face)); if (it.lead === 'rule') h = Math.max(h, 0.4); }
        x += w; continue;
      }
      if (it.t === 'pen') continue;
      if (it.from === it.to) { x += it.w; continue; }
      const pk = pieceAt(it.from), pc = pieces[pk];
      // the lead (a theorem's head) is drawn as it is set, without a source position
      if (pk < lead) {
        const on = o.leadAt?.[pk];
        if (pc.t === 'text') draws.push({ k: 'text', x, y: 0, s: pc.s.slice(it.from - starts[pk], it.to - starts[pk]), face: pc.face, id: o.leadId ?? id, ...(on ? { from: on.run, at: on.at + it.from - starts[pk] } : {}) });
        else if (pc.t === 'atom' && pc.latex) draws.push({ k: 'math', x, y: 0, latex: pc.latex, display: false, w: it.w, h: it.h, d: it.d, ...(on ? { id: o.leadId ?? id, from: on.run } : {}), ...(pt ? { pt } : {}) });
        x += it.w; h = Math.max(h, it.h); d = Math.max(d, it.d); continue;
      }
      const nn = noteAt.get(pk);
      if (nn !== undefined) {
        // a footnote's mark, raised; its words go to the foot of the page this line is on
        const words = (runs[src[pk]!.run] as Extract<Run, { t: 'note' }>).runs;
        if (o.thanks) { const latex = thanksMark(nn), b = m(latex, false, pt); draws.push({ k: 'math', x, y: 0, latex, display: false, w: b.w, h: b.h, d: b.d, ...(pt ? { pt } : {}) }); }
        else draws.push({ k: 'text', x, y: 0, rise: C.note.raise, s: String(nn), face: C.note.mark, id, from: src[pk]!.run, at: 0, atom: true });
        lineNotes.push(footnote(nn, words, refs, m, o.thanks && thanksMark(nn)));
      } else if (pc.t === 'atom') {
        const r = runs[src[pk]!.run] as Extract<Run, { t: 'math' }>;
        draws.push({ k: 'math', x, y: 0, latex: tex(r.latex), display: false, w: it.w, h: it.h, d: it.d, id, from: src[pk]!.run, ...at(r) });
      } else if (pc.t === 'text') {
        const mk = marks[pk] as Run;
        draws.push({ k: 'text', x, y: 0, s: pc.s.slice(it.from - starts[pk], it.to - starts[pk]), face: pc.face, id, from: src[pk]!.run, at: it.from - starts[pk], ...(mk.t === 'text' && mk.href ? { href: mk.href } : mk.t === 'ref' ? { ref: pc.s.length } : {}) });
        // \underline: one rule under the run's words and the spaces between them, 3 rule widths under
        // the deepest letter of the run
        if (mk.t === 'text' && mk.u) {
          if (under?.pk === pk) under.rule.w = x + it.w - under.rule.x;
          else { under = { pk, rule: { k: 'rule', x, y: measure(pc.face, pc.s).d + 1.2, w: it.w, h: 0.4 } }; draws.push(under.rule); }
        } else under = null;
      }
      if (pc.t !== 'text') under = null;
      x += it.w;
      h = Math.max(h, it.h); d = Math.max(d, it.d);
    }
    // the hyphen of a broken word
    const brk = items[ln.b];
    if (ln.hyph && brk.t === 'pen') {
      const pk = pieceAt(brk.from - 1), pc = pieces[pk];
      if (pc.t === 'text') { draws.push({ k: 'text', x, y: 0, s: '-', face: pc.face, id }); x += brk.w; }
    }
    // between lines: \interlinepenalty 0, \clubpenalty 150 after the first, \widowpenalty 150 before the last,
    // \brokenpenalty 100 after a hyphen (TeX §890)
    if (li > 0) {
      let p = 0;
      if (li === 1) p += o.afterHead ? 10000 : C.club;
      // \displaywidowpenalty (50) before a display
      if (li === lines.length - 1) p += o.beforeDisplay ? 50 : C.widow;
      if (lines[li - 1].hyph) p += 100;
      if (p || o.whole) v.pen(o.whole ? 10000 : Math.min(p, 10000));
    }
    // an empty paragraph still has a place to write: where its first word would start
    if (!runs.length && li === 0 && id !== o.leadId) draws.push({ k: 'text', x, y: 0, s: '', face: base, id, from: 0, at: 0 });
    if (o.center) { const sh = (left + width - x) / (o.center === true ? 2 : o.center === 'right' ? 1 : Infinity); if (sh > 0) for (const dr of draws) dr.x += sh; }
    // the \\ that ends this line, if one does; centred, it ends a paragraph, whose lines are as far apart as the size there says
    const by = brk.t === 'pen' && brk.p <= -10000 && li < lines.length - 1 ? marks[pieceAt(brk.from)] : null, hand = by?.t === 'text' ? by : null;
    if (o.center) v.bs = !hand ? own : hand.size ? C.sizes[hand.size][1] : o.bs ?? C.bs;
    v.box(h, d, draws, id);
    if (lineNotes.length) (v.items[v.items.length - 1] as Extract<V, { t: 'box' }>).notes = lineNotes;
    // \\[2pt]: that much more under the line (its \vadjust, before the penalty and the glue between lines)
    const gap = hand?.gap ? len(hand.gap) : null;
    if (gap) v.items.push({ t: 'glue', w: gap, st: 0, sh: 0, own: true });
    lastW = x - left;
  });
  return lastW;
}

/** the footnotes so far (layout() starts them again at 1) */
let noteNo = 0;
/** the \thanks so far, and the signs that mark them (\@fnsymbol) */
let thanksNo = 0;
const thanksMark = (n: number) => `{}^{${['*', '\\dagger', '\\ddagger', '\\mathsection', '\\mathparagraph', '\\|', '**', '\\dagger\\dagger', '\\ddagger\\ddagger'][(n - 1) % 9]}}`;

/** the \strut at a note's end: .7 of its \baselineskip above the line, .3 below (a line under another is as low either way) */
const strut = (lines: { h: number; d: number }[]) => {
  const last = lines[lines.length - 1], d = C.note.strutD;
  last.d = Math.max(last.d, d);
  if (lines.length === 1) last.h = Math.max(last.h, d * 7 / 3);
};

/** a footnote as LaTeX's \@footnotetext sets it: \footnotesize, its mark first, the first line at least
 *  \footnotesep tall and the last a \strut deep. Its words are not places to write on the paper */
function footnote(n: number, runs: Run[], refs: Map<string, { text: string }>, m: Measure, sign?: string): V[] {
  const N = C.note, nv = new VList();
  nv.bs = N.bs; nv.lsl = C.lsl;
  const pt = mathAt(N.face), mk = sign ? m(sign, false, pt) : measure(N.foot, String(n)), after = sign ? 0 : N.after;
  const at = N.box ? N.box * dimen(N.face, 'QUAD') - mk.w - after : N.indent;
  const markDraw: Draw = sign ? { k: 'math', x: at, y: 0, latex: sign, display: false, w: mk.w, h: mk.h, d: mk.d, ...(pt ? { pt } : {}) } : { k: 'text', x: at, y: 0, rise: N.footRaise, s: String(n), face: N.foot };
  paragraph(nv, '', runs.filter(r => r.t !== 'note'), refs, m, {
    indent: false, base: N.face,
    lead: [{ t: 'glue', w: at + mk.w + after, st: 0, sh: 0 }],
    leadDraw: () => [markDraw],
  });
  const boxes = nv.items.filter((x): x is Extract<V, { t: 'box' }> => x.t === 'box');
  if (boxes.length) { boxes[0].h = Math.max(boxes[0].h, N.sep, (sign ? 0 : N.footRaise) + mk.h); strut(boxes); }
  for (const b of boxes) for (const d of b.draws) { delete (d as { id?: string }).id; delete (d as { from?: number }).from; }
  return nv.items;
}

/** the arguments of a title-page command in the preamble (\thanks{…}, \address[opt]{…}), in order */
const front = (pre: string, name: string): string[] => fields(pre, name).map(f => f.src);

/** a \thanks note: \footnotesize, indented, no mark */
function thanksNote(s: string, refs: Map<string, { text: string }>, m: Measure): V[] {
  const N = C.note, nv = new VList();
  nv.bs = N.bs; nv.lsl = C.lsl;
  paragraph(nv, 'thanks', wordsOf(s), refs, m, { indent: false, base: N.face, lead: [{ t: 'glue', w: C.parindent, st: 0, sh: 0 }] });
  const boxes = nv.items.filter((x): x is Extract<V, { t: 'box' }> => x.t === 'box');
  if (boxes.length) { boxes[0].h = Math.max(boxes[0].h, N.sep); strut(boxes); }
  for (const b of boxes) for (const d of b.draws) { delete (d as { id?: string }).id; delete (d as { from?: number }).from; }
  return nv.items;
}

/** amsart's end of the document: each \address in small capitals, each \email after "E-mail address:",
 *  \footnotesize, a \bigskip before the first */
function addresses(v: VList, pre: string, refs: Map<string, { text: string }>, m: Measure) {
  if (!/\\(?:address|curraddr|email|urladdr)\b/.test(pre)) return;
  const fn = C.note.face, sc = { name: fam('cmcsc10'), size: fn.size } as Face, tt = typewriter(fn.size);
  v.bs = C.fnBs;
  const line = (lead: Piece[], runs: Run[], base: Face, skip: boolean) => {
    // (\bigskip as \footnotesize has it)
    if (skip) v.addv(0.7 * C.fnBs, 0.7 * C.fnBs);
    parskip(v);
    const at = v.items.length;
    paragraph(v, 'address', runs, refs, m, { indent: false, base, lead: [{ t: 'glue', w: C.parindent, st: 0, sh: 0 }, ...lead] });
    for (const it of v.items.slice(at)) if (it.t === 'box') { delete it.id; for (const d of it.draws) { delete (d as { id?: string }).id; delete (d as { from?: number }).from; } }
  };
  // (in the order written: each \address after a \bigskip, \email and \urladdr on the lines after it;
  // Email address\/: the italic correction before the colon)
  const label = (s: string): Piece[] => [{ t: 'text', s, face: F.fnit }, { t: 'glue', w: italicCorrection(F.fnit, s[s.length - 1]), st: 0, sh: 0 }, { t: 'text', s: ': ', face: fn }];
  let k = 0;
  for (const m of pre.matchAll(/\\(address|curraddr|email|urladdr)\b/g)) {
    const arg = front(pre.slice(m.index), m[1])[0];
    if (arg === undefined) continue;
    if (m[1] === 'address') line([], wordsOf(arg.replace(/\\\\/g, ', ')), sc, true);
    else if (m[1] === 'curraddr') line(label('Current address'), wordsOf(arg.replace(/\\\\/g, ', ')), fn, !k);
    else line(label(m[1] === 'email' ? 'Email address' : 'URL'), [{ t: 'text', s: arg.trim() }], tt, !k);
    k++;
  }
  v.bs = C.bs;
}

/* ---------- the page's measures from the preamble ---------- */

/** a length as TeX reads it (6.5in, -0.5 in, 2cm, 30pc), in pt, or null */
function len(s: string): number | null {
  const m = /^\s*([+-]?)\s*(\d*\.?\d+|\d+\.)\s*(in|cm|mm|pt|bp|pc|dd|cc|sp|em|ex)\b/.exec(s);
  if (!m) return null;
  const u: Record<string, number> = { in: 72.27, cm: 72.27 / 2.54, mm: 72.27 / 25.4, pt: 1, bp: 72.27 / 72, pc: 12, dd: 1238 / 1157, cc: 12 * 1238 / 1157, sp: 1 / 65536, em: C.em, ex: C.ex };
  return (m[1] === '-' ? -1 : 1) * parseFloat(m[2]) * u[m[3]];
}

/** the room or the new page asked for above a block (\bigskip, \vspace{1cm plus 2pt}, \newpage), as TeX puts
 *  it on the list; true when a new page starts */
function steer(v: VList, tex: string): boolean {
  let page = false;
  const skip = (w: number, st = 0, sh = 0, fill = false) => {
    v.items.push({ t: 'glue', w, st, sh, ...(fill ? { fill: true as const } : {}) });
    // (\vspace's \vskip 0pt after it: a list or a theorem after it adds its own room)
    v.glue(0);
  };
  const [bw, bst, bsh] = C.ams ? [0.7 * C.bs, 0.7 * C.bs, 0] : [12, 4, 4];
  for (const m of tex.matchAll(/\\([a-zA-Z]+)(\*?)\s*(?:\[(\d)\]|\{([^{}]*)\}|(-?[\d.]+[^\n\\]*|(?:height|width|depth)[^\n\\]*))?/g)) {
    const [, name, star, n, arg, bare] = m;
    if (/pagestyle$/.test(name)) {
      // (nothing of it on the list: the skips round it still meet)
      let k = v.items.length;
      while (k && v.items[k - 1].t === 'glue') k--;
      const style = /^(?:plain|empty|headings|fancy)$/.exec(arg ?? '')?.[0] as PageStyle | undefined;
      if (style) v.items.splice(k, 0, { t: 'style', style, once: name[0] === 't' });
    }
    else if (/page$/.test(name)) { v.items.push({ t: 'pen', p: -10000, flat: true }); page = true; }
    else if (name === 'hrule') {
      // (nothing between it and the lines over and under it)
      const size = (k: string) => { const p = new RegExp(`${k}(.*)`).exec(bare ?? ''); return p ? len(p[1]) : null; }, h = size('height') ?? 0.4, d = size('depth') ?? 0;
      v.items.push({ t: 'box', h, d, draws: [{ k: 'rule', x: 0, y: -h, w: size('width') ?? TEXT.width, h: h + d }] });
      v.prev = -1000;
    }
    else if (name === 'pagebreak') v.pen(-[0, 51, 151, 301, 10000][Number(n ?? 4)]);
    else if (/skip$/.test(name) && name !== 'vskip') { const k = { smallskip: 0.25, medskip: 0.5 }[name] ?? 1; skip(k * bw, k * bst, k * bsh); }
    else {
      // (\vspace* stays at the top of a page: a rule of no height in front)
      if (star) { v.items.push({ t: 'box', h: 0, d: 0, draws: [] }); v.pen(10000); }
      const by = arg ?? bare ?? '', of = (k: string) => { const p = new RegExp(`${k}(.*)`).exec(by); return p ? len(p[1]) ?? 0 : 0; };
      // (.5\baselineskip, 0.1\textheight)
      const part = /^\s*(-?)([\d.]*)\s*\\(baselineskip|textheight|textwidth|linewidth|parindent)\b/.exec(by);
      if (part) skip((part[1] ? -1 : 1) * Number(part[2] || 1) * { baselineskip: C.bs, textheight: TEXT.height, parindent: C.parindent, textwidth: TEXT.width, linewidth: TEXT.width }[part[3]]!);
      else if (name === 'vfill' || /\\(?:fill|stretch)/.test(by)) skip(0, 0, 0, true); else skip(len(by) ?? 0, of('plus'), of('minus'));
    }
  }
  return page;
}

/** the text block a preamble asks for: \textwidth 6.5in, \setlength{\oddsidemargin}{0in}, \addtolength,
 *  \usepackage[margin=1in]{geometry}; on letter paper (8.5in × 11in), \hoffset and \voffset 0 */
function geometry(pre: string) {
  pre = pre.replace(/(^|[^\\])%.*$/gm, '$1');
  const PW = 8.5 * 72.27, PH = 11 * 72.27, hd = TEXT.headheight + TEXT.headsep;
  const g = { textwidth: TEXT.width, textheight: TEXT.height, oddsidemargin: TEXT.left - 72.27, topmargin: TEXT.topm, hoffset: 0, voffset: 0, headheight: TEXT.headheight, headsep: TEXT.headsep, footskip: TEXT.footskip };
  const re = /\\(setlength|addtolength)\s*\{?\s*\\(textwidth|textheight|oddsidemargin|topmargin|hoffset|voffset|headheight|headsep|footskip)\s*\}?\s*\{([^{}]*)\}|\\(textwidth|textheight|oddsidemargin|topmargin|hoffset|voffset|headheight|headsep|footskip)\s*=?\s*([+-]?\s*[\d.]+\s*[a-z]{2})/g;
  for (const m of pre.matchAll(re)) {
    const k = (m[2] ?? m[4]) as keyof typeof g, x = len(m[3] ?? m[5]);
    if (x !== null) g[k] = m[1] === 'addtolength' ? g[k] + x : x;
  }
  // the geometry package: margins and the body (top and bottom are to the body, the head left out)
  const geo = /\\usepackage\s*\[([^\]]*)\]\s*\{geometry\}|\\geometry\s*\{([^{}]*)\}/g;
  for (const m of pre.matchAll(geo)) {
    const o: Record<string, number> = {};
    for (const kv of (m[1] ?? m[2]).split(',')) { const [k, v] = kv.split('=').map(x => x.trim()); const x = v ? len(v) : null; if (x !== null) o[k] = x; }
    const L = o.left ?? o.lmargin ?? o.inner ?? o.hmargin ?? o.margin, R = o.right ?? o.rmargin ?? o.outer ?? o.hmargin ?? o.margin;
    const T = o.top ?? o.tmargin ?? o.vmargin ?? o.margin, B = o.bottom ?? o.bmargin ?? o.vmargin ?? o.margin;
    const W = o.textwidth ?? o.width, H = o.textheight ?? o.height;
    if (W !== undefined) { g.textwidth = W; g.oddsidemargin = (L ?? (R !== undefined ? PW - W - R : (PW - W) / 2)) - 72.27; }
    else if (L !== undefined || R !== undefined) { const l = L ?? R!, r = R ?? L!; g.textwidth = PW - l - r; g.oddsidemargin = l - 72.27; }
    if (H !== undefined) { g.textheight = H; g.topmargin = (T ?? (B !== undefined ? PH - H - B : (PH - H) / 2)) - 72.27 - hd; }
    else if (T !== undefined || B !== undefined) { const t = T ?? B!, b = B ?? T!; g.textheight = PH - t - b; g.topmargin = t - 72.27 - hd; }
  }
  if (g.textwidth > 50) TEXT.width = g.textwidth;
  if (g.textheight > 50) TEXT.height = g.textheight;
  TEXT.left = 72.27 + g.oddsidemargin + g.hoffset;
  TEXT.top = 72.27 + g.topmargin + g.headheight + g.headsep + g.voffset;
  TEXT.headheight = g.headheight; TEXT.headsep = g.headsep; TEXT.footskip = g.footskip;
}

/** how far apart the lines stand, times the class's own: \linespread, \baselinestretch, setspace's commands (which
 *  leave the footnotes as they are, and move the displays too) */
function leading(pre: string, pt: 10 | 11 | 12): { k: number; setspace: boolean } {
  const setspace = /\\usepackage\s*(?:\[[^\]]*\])?\s*\{setspace\}/.test(pre);
  const named: Record<string, number> = { singlespacing: 1, onehalfspacing: { 10: 1.25, 11: 1.213, 12: 1.241 }[pt], doublespacing: { 10: 1.667, 11: 1.618, 12: 1.655 }[pt] };
  let k = 1;
  for (const m of pre.matchAll(/\\(?:linespread|setstretch|renewcommand\s*\{?\\baselinestretch\}?)\s*\{\s*([\d.]+)\s*\}|\\?\b(singlespacing|onehalfspacing|doublespacing)\b/g)) k = m[1] ? Number(m[1]) : setspace ? named[m[2]] : k;
  return { k: k > 0.3 && k < 5 ? k : 1, setspace };
}
/** a skip as a preamble writes it: 6pt plus 2pt minus 1pt, .5\baselineskip */
function skipOf(s: string): G | null {
  const one = (x: string) => { const m = /^\s*([+-]?[\d.]*)\s*\\(baselineskip|parindent|parskip)\b/.exec(x); return m ? (m[1] === '' || m[1] === '+' ? 1 : m[1] === '-' ? -1 : Number(m[1])) * { baselineskip: C.bs, parindent: C.parindent, parskip: C.parskip.w }[m[2]]! : /^\s*\\z@/.test(x) ? 0 : len(x); };
  const w = one(s), st = /plus(.*)/.exec(s), sh = /minus(.*)/.exec(s);
  return w === null ? null : g(w, (st && one(st[1])) || 0, (sh && one(sh[1])) || 0);
}
/** the paragraphs a preamble asks for: \setlength{\parindent}{0pt}, \parskip=1em, the parskip package, how far apart
 *  the lines stand */
function paragraphs(pre: string) {
  pre = pre.replace(/(^|[^\\])%.*$/gm, '$1');
  for (const m of pre.matchAll(/\\(setlength|addtolength)\s*\{?\s*\\(parindent|parskip)\s*\}?\s*\{([^{}]*)\}|\\(parindent|parskip)\s*=?\s*((?:[+-]?\s*[\d.]+\s*(?:[a-z]{2}|\\baselineskip)|\\z@)(?:\s*(?:plus|minus)\s*[\d.]+\s*[a-z]{2})*)|\\usepackage\s*(?:\[([^\]]*)\])?\s*\{parskip\}/g)) {
    const [, how, a, x, b, y, opts] = m, name = a ?? b;
    if (!name) {
      // parskip.sty: half a line between paragraphs, none of the lists' own room (their items are as far apart), and
      // a head as near as ever
      const at = (k: string) => skipOf(new RegExp(`(?:^|,)\\s*${k}\\s*=\\s*([^,]+)`).exec(opts ?? '')?.[1] ?? '');
      C.parskip = at('skip') ?? g(0.5 * C.bs, 2); C.parindent = at('indent')?.w ?? 0;
      if (C.parskip.w <= 0) continue;
      const none = g(0), room: ListRoom = { topsep: none, parsep: C.parskip, itemsep: none, partopsep: none }, deep = C.list(4);
      C.parskipPkg = true; C.topsep = C.partopsep = none; C.thm = () => none; C.list = d => (d < 4 ? room : deep);
      continue;
    }
    const w = skipOf(x ?? y);
    if (!w) continue;
    const add = how === 'addtolength';
    if (name === 'parindent') C.parindent = w.w + (add ? C.parindent : 0); else C.parskip = add ? plus(C.parskip, w) : w;
  }
  const { k, setspace } = leading(pre, C.pt);
  if (k === 1) return;
  C.bs *= k; C.titleBs *= k; C.largeBs *= k; C.secBs *= k; C.subsecBs *= k;
  C.small = { ...C.small, bs: C.small.bs * k };
  C.sizes = Object.fromEntries(Object.entries(C.sizes).map(([z, [size, bs]]) => [z, [size, bs * k]])) as unknown as typeof C.sizes;
  if (!setspace) { C.fnBs *= k; C.note = { ...C.note, bs: C.note.bs * k, strutD: C.note.strutD * k }; return; }
  // (\abovedisplayskip 1.5\abovedisplayskip: a dimension, so it neither stretches nor shrinks any more)
  const by = (x: G) => g(x.w * k);
  C.disp = by(C.disp); C.dispShortAbove = by(C.dispShortAbove); C.dispShortBelow = by(C.dispShortBelow);
}

/* ---------- the document ---------- */

/** the whole document as pdflatex would set it: the pages and what is drawn on each */
export function layout(doc: Doc & Partial<Head>, m: Measure, cls: PaperClass = doc.paper ?? DEFAULT_CLASS): Page[] {
  FAM = paperFont(doc.preamble);
  C = cls.cls === 'amsart' ? amsart(cls.pt) : article(cls.pt); F = C.F;
  Object.assign(TEXT, C.text);
  geometry(doc.preamble ?? '');
  if (!C.ams) C.note.rule.w = 0.4 * TEXT.width;
  paragraphs(doc.preamble ?? '');
  // [leqno], [reqno]: an option of the class or of amsmath
  const side = /\\(?:documentclass|usepackage)\s*\[[^\]]*\b([lr])eqno\b/.exec(doc.preamble ?? '');
  if (side) C.leqno = side[1] === 'l';
  PINFO.clear(); lastPar = '';
  // (\today as LaTeX writes it: December 5, 2026)
  const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  HEAD.date = NO_LINE;
  const v = new VList();
  v.bs = C.bs; v.lsl = C.lsl;
  const refs = new Map<string, { text: string }>(numbering(doc.blocks, doc.preamble)).set('\\today', { text: today });
  noteNo = 0; thanksNo = 0;
  if (!titled(doc)) C.titleTopskip = C.topskip;
  else if (C.ams) {
    amsTitle(v, doc, refs, m);
    // \subjclass, \keywords and each \thanks: amsart sets them at the foot of the first page, with no mark, after the date
    const pre = doc.preamble ?? '', year = /\\subjclass\s*\[([^\]]*)\]/.exec(pre)?.[1] ?? '2020', stop = (s: string) => s.trim() + (/[.?!]$/.test(s.trim()) ? '' : '.');
    const enspace = `\\hspace{${dimen(F.fn, 'QUAD') / 2}pt}`, thanks = [
      ...front(pre, 'subjclass').map(s => `${year}\\textit{ Mathematics Subject Classification.}${enspace}${stop(s)}`),
      ...front(pre, 'keywords').map(s => `\\textit{Key words and phrases.}${enspace}${stop(s)}`),
      ...front(pre, 'thanks').map(stop),
    ];
    const tb = v.items.find((x): x is Extract<V, { t: 'box' }> => x.t === 'box' && x.id === 'title');
    if (tb && thanks.length) tb.notes = thanks.map(t => thanksNote(t, refs, m));
  }
  else {
  // \maketitle (article, no titlepage): \null \vskip 2em, \LARGE title, \vskip 1.5em, \large author in a
  // tabular, \vskip 1em, \large date (its \par after the group: the normal \baselineskip), the end of
  // the center (\topsep + \partopsep), \vskip 1.5em
  v.box(0, 0, []);
  v.glue(2 * C.em);
  listRoom(v, plus(C.topsep, C.partopsep));
  parskip(v);
  const last = frontSize(doc, 'title');
  v.bs = last ? C.sizes[last][1] : C.titleBs;
  centred(v, 'title', frontRuns(doc, 'title'), F.title, C.titleBs, refs, m);
  v.glue(1.5 * C.em);
  parskip(v);
  v.bs = C.largeBs;
  authors(v, frontRuns(doc, 'author'), refs, m);
  v.glue(C.em);
  if ((doc.date ?? '').trim()) {
    parskip(v);
    v.bs = C.bs;
    centred(v, 'date', frontRuns(doc, 'date'), F.large, C.largeBs, refs, m);
    v.pen(-51);
    v.glue(C.topsep.w + C.partopsep.w, C.topsep.st + C.partopsep.st, C.topsep.sh + C.partopsep.sh);
  } else {
    // {\large \@date} with no date sets nothing: \end{center}'s \addvspace{\topsep+\partopsep} then
    // meets the \vskip 1em and keeps the larger. The place to write the date stands where its line would
    // be, on the author's line, taking no room
    const a = [...v.items].reverse().find(x => x.t === 'box');
    if (a?.t === 'box') a.draws.push({ k: 'text', x: TEXT.width / 2, y: a.d + C.em + 0.7 * C.largeBs, s: '', face: F.large, id: 'date', from: 0, at: 0 });
    v.bs = C.bs;
    v.addpen(-51);
    v.addv(C.topsep.w + C.partopsep.w, C.topsep.st + C.partopsep.st, C.topsep.sh + C.partopsep.sh);
  }
  v.glue(1.5 * C.em);
  // (the notes \@thanks puts in here: what comes next adds its own room to this one)
  if (thanksNo) v.items.push({ t: 'mark' });
  }
  /** past \appendix: amsart says Appendix A. */
  let inApp = false;
  /** an amsart subsection's head, waiting for the paragraph it runs into */
  /** a run-in head waiting for its paragraph */
  let runIn: { id: string; lead: Piece[]; at: (Place | null)[] } | null = null;
  const riOpts = (ri: NonNullable<typeof runIn>) => ({ lead: ri.lead, leadId: ri.id, leadAt: ri.at });
  const flushRunIn = () => {
    if (!runIn) return;
    const ri = runIn; runIn = null;
    parskip(v);
    paragraph(v, ri.id, [], refs, m, { indent: false, afterHead: true, ...riOpts(ri) });
  };
  let afterHead = false, inPar = false, afterDisplay = false, lastW = 0;
  /** where a box (theorem) is: its kind, and whether its first paragraph is still to come */
  let box: { b: BoxBlock; first: boolean; /** verbatim: the room under it */ add?: G } | null = null;
  /** the lists open here, outermost first (a list inside an item is one deeper) */
  const lists: { kind: 'ul' | 'ol' | 'dl' | 'bib'; n: number; add: G | null }[] = [];
  /** labels (a theorem's head) waiting for the first line of the list that starts right after them */
  type Held = { lead: Piece[]; draws: () => Draw[] };
  let held: Held | null = null;
  /** the quote open here: how deep in lists it stands (it is a list too, those inside it one deeper), how far in it
   *  is on both sides, the room under it */
  let quote = null as { kind: Block['quote']; in: number; side: number; add: G } | null;
  const level = (d: number) => d + (quote && d > quote.in ? 1 : 0);
  const parsepAt = (l: number): G => (l ? C.list(l).parsep : C.parskip);
  const marginAt = (l: number) => C.margins[Math.min(l, 4) - 1];
  /** where the text of an item d lists deep starts, inside the quote if that is open round it */
  const leftOf = (d: number) => { let x = quote && d >= quote.in ? quote.side : 0; for (let k = 1; k <= d; k++) x += marginAt(level(k)); return x; };

  /** the \begin{center} open here: the room under it */
  let centring: G | null = null;
  /** a list's (a quote's) room above its first paragraph: \topsep, with \partopsep when it starts a paragraph of
   *  its own, and the \parskip outside less the one inside; none right after a head. Returns what goes under it */
  const openTrivlist = (b: Block, P: ReturnType<typeof C.list>, up: G, inside: G): G => {
    const pt = inPar && !b.apart ? g(0) : P.partopsep, add = g(P.topsep.w + pt.w, P.topsep.st + pt.st, P.topsep.sh + pt.sh);
    if (!afterHead) { v.addpen(-51); v.addv(add.w + up.w, add.st + up.st, add.sh + up.sh); v.less(inside); }
    else v.less(g(inside.w - up.w, inside.st - up.st, inside.sh - up.sh));
    afterHead = false; inPar = true;
    return add;
  };
  const blocks = doc.blocks;
  const endBox = () => {
    if (!box) return;
    if (box.b.kind === 'proof') qed(v, lastW, afterDisplay, inPar);
    // \endtrivlist: \addvspace{\topsep} with a \penalty-51 in front (remark style: half)
    if (!(box.b.kind === 'abstract' && C.ams)) v.addpen(-51);
    const t = C.thm(box.b.kind), pt = C.partopsep;
    if (box.add) v.addv(box.add.w, box.add.st, box.add.sh);
    else if (box.b.kind === 'proof') v.addv(6 + pt.w, 6 + pt.st, pt.sh);
    else if (box.b.kind === 'abstract' && C.ams) { amsAbstract(v, false); if (box.b === blocks[0] && titled(doc)) underTitle(v); }
    else if (box.b.kind === 'abstract') v.addv(C.small.topsep.w + pt.w, C.small.topsep.st + pt.st, C.small.topsep.sh + pt.sh);
    else v.addv(t.w, t.st, t.sh);
    box = null; inPar = false; afterDisplay = false;
  };
  /** \endtrivlist: a skip already there (a display's) gives up the \parskip outside for the one inside, then
   *  \addvspace */
  const endTrivlist = (add: G, inside: G, outside: G) => {
    const last = v.items[v.items.length - 1];
    if (last?.t === 'glue' && last.w > 0) v.less(g(outside.w - inside.w, outside.st - inside.st, outside.sh - inside.sh));
    v.addpen(-51); v.addv(add.w, add.st, add.sh); afterDisplay = false;
  };
  const endList = (to = 0) => {
    while (lists.length > to) {
      const { add } = lists.pop()!, d = lists.length;
      if (add) endTrivlist(add, parsepAt(level(d + 1)), parsepAt(quote && quote.in === d ? d + 1 : level(d)));
      inPar = false;
    }
  };
  const quoteSep = (b: Pick<Block, 'quote'>, d: number): G => (b.quote === 'quotation' ? g(0, 1) : parsepAt(d + 1));
  const openQuote = (b: Block, d: number) => {
    quote = { kind: b.quote, in: d, side: C.ams && b.quote === 'quotation' ? 36 : marginAt(d + 1), add: openTrivlist(b, C.list(d + 1), parsepAt(d), quoteSep(b, d)) };
  };
  const endQuote = () => { if (quote) { endTrivlist(quote.add, quoteSep({ quote: quote.kind }, quote.in), parsepAt(quote.in)); quote = null; inPar = false; } };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (box && b.box !== box.b.id) { endList(); endQuote(); endBox(); }
    v.bs = b.k === 'p' && b.size ? C.sizes[b.size][1] : C.bs;
    /** the letters of a paragraph here (a theorem's are slanted) */
    const words = box && italicBody(box.b.kind) ? F.it : F.rm;
    // lists deeper than this item end (all of them, for anything that is not an item)
    const depth = b.list ? b.depth ?? 1 : withinList(blocks, i), other = !!b.list && lists[depth - 1]?.kind !== b.list;
    if (lists.length > depth || (lists.length === depth && other)) endList(other ? depth - 1 : depth);
    if (quote && quote.kind !== b.quote) endQuote();
    /** the same paragraph goes on after a display */
    const cont = afterDisplay && !b.apart;
    afterDisplay = false;
    if (b.above && !runIn && !box?.first && steer(v, b.above)) afterHead = false;
    if (b.k === 'box') {
      endBox();
      if (runIn) { flushRunIn(); afterHead = false; }
      if (b.kind === 'abstract' && C.ams) {
        amsAbstract(v, true);
        v.bs = C.note.bs;
        box = { b, first: true }; afterHead = false; inPar = false;
        if (blocks[i + 1]?.box !== b.id) paragraph(v, b.id, [], refs, m, { indent: false, left: 36, width: TEXT.width - 72, ...amsAbstractName() });
        continue;
      }
      box = { b, first: true };
      if (b.kind === 'verbatim') box.add = openTrivlist(b, C.list(1), C.parskip, C.parskip);
      else if (!afterHead) {
        // \begin{theorem}: \addvspace{\topsep} (remark: half of it), \penalty-51 before it (none right after a head)
        v.addpen(-51);
        // the proof is a trivlist with \topsep 6pt plus 6pt, after a paragraph (\partopsep, \parskip); article's
        // abstract has its name in a \begin{center}
        const t = b.kind === 'abstract' ? plus(C.topsep, C.partopsep) : C.thm(b.kind), pt = C.partopsep;
        if (b.kind === 'proof') listRoom(v, plus(g(6, 6), pt)); else { v.addv(t.w, t.st, t.sh); if (!C.parskipPkg) unskip(v); }
      }
      afterHead = false; inPar = false;
      // a box with nothing in it still shows its head
      if (blocks[i + 1]?.box !== b.id) theoremPar(v, b, [], refs, m, true);
      continue;
    }
    if (b.k === 'h') {
      endBox(); endList(); flushRunIn();
      const level = b.level ?? 1;
      // \section* has no number (and leaves the count where it was); after \appendix they are A, B
      const num = refs.get('#' + b.id)?.text ?? '';
      if (b.app) inApp = true;
      if (level === 3) {
        // \paragraph runs into its paragraph: article's in bold after 3.25ex plus 1ex minus .2ex, then 1em;
        // amsart's in the text's own face with no skip, then an interword space
        if (!afterHead) { v.addpen(-300); if (!C.ams) v.addv(3.25 * C.ex, C.ex, 0.2 * C.ex); }
        parskip(v);
        const head = headPieces(b, C.ams ? F.rm : F.bf, refs, m);
        runIn = { id: b.id, lead: [...head.pieces, ...(C.ams ? [fullStop(b, F.rm)] : []), { t: 'glue', w: C.ams ? measure(F.rm, ' ').w : C.em, st: 0, sh: 0 }], at: head.at };
        afterHead = true; inPar = false;
        continue;
      }
      if (C.ams) {
        // amsart's \@startsection: \addpenalty{-300}, \addvspace{.7\linespacing plus \linespacing} (subsection
        // .5 plus .7); a section centred in small caps, "1." and an \enspace before its title, then .5\linespacing;
        // a subsection runs into its paragraph: "1.1." upright, \enspace, the title in bold with a full stop, .5em
        if (!afterHead) {
          v.addpen(-300);
          if (level === 1) v.addv(0.7 * C.bs, C.bs); else v.addv(0.5 * C.bs, 0.7 * C.bs);
        }
        if (level === 1) {
          parskip(v);
          // (the number is \textup: upright roman, and so is its \enspace)
          heading(v, b, num && `${inApp ? 'Appendix ' : ''}${num}.`, F.rm, 0.5 * C.em, F.sec, refs, m, true);
          v.pen(10000);
          v.glue(0.5 * C.bs);
          afterHead = true; inPar = false;
        } else {
          const head = headPieces(b, F.bf, refs, m), enspace: Piece = { t: 'glue', w: 0.5 * C.em, st: 0, sh: 0 };
          const pre: Piece[] = num ? [{ t: 'text', s: `${num}.`, face: F.rm }, enspace] : [];
          runIn = { id: b.id, lead: [...pre, ...head.pieces, fullStop(b, F.bf), enspace], at: [...pre.map(() => null), ...head.at] };
          afterHead = true; inPar = false;
        }
        continue;
      }
      const face = level === 1 ? F.sec : F.subsec, near = C.parskipPkg ? C.parskip : g(0);
      // \@startsection: \addpenalty\@secpenalty (-300), \addvspace{beforeskip}; the head in its own size;
      // \penalty10000, \vskip afterskip; the next paragraph not indented and kept with the head. Right
      // after another head (\if@nobreak) the penalty and the skip before are left out.
      if (!afterHead) {
        v.addpen(-300);
        // 3.5ex plus 1ex minus .2ex (subsection: 3.25ex)
        v.addv((level === 1 ? 3.5 : 3.25) * C.ex - near.w, C.ex - near.st, 0.2 * C.ex - near.sh);
      }
      parskip(v);
      v.bs = level === 1 ? C.secBs : C.subsecBs;
      heading(v, b, num, face, dimen(face, 'QUAD'), face, refs, m);
      v.bs = C.bs;
      v.pen(10000);
      // 2.3ex plus .2ex (subsection: 1.5ex)
      v.glue((level === 1 ? 2.3 : 1.5) * C.ex - near.w, 0.2 * C.ex - near.st, -near.sh);
      afterHead = true; inPar = false;
      continue;
    }
    if (b.k !== 'p' || b.list || box) flushRunIn();
    if (b.k === 'math' && b.cap) {
      // a table float, set where it was written: its caption, Table 1: …, above or below it
      const cap = () => caption(v, b.id, refs.get('#' + b.id)?.text ?? 'Table', b.cap!, refs, m);
      v.addv(C.intext.w, C.intext.st, C.intext.sh);
      if (!b.capBelow) { cap(); v.glue(C.ams ? 12 : 10); }
      display(v, b, refs, m, null);
      if (b.capBelow) { v.glue(C.ams ? 12 : 10); cap(); }
      v.addv(C.intext.w, C.intext.st, C.intext.sh);
      inPar = false;
      continue;
    }
    // the left edge of the item it is in
    const deep = Math.min(depth, lists.length), opens = !!b.quote && !quote;
    if (opens) openQuote(b, deep);
    const left = leftOf(deep), right = quote?.side ?? 0;
    // a theorem that opens with a formula, a table or a picture: its head has the line above to itself
    if (box?.first && (b.k === 'math' || b.k === 'img')) { box.first = false; lastW = theoremPar(v, box.b, [], refs, m, true); inPar = true; }
    if (b.k === 'math' && isTable(b)) {
      // \begin{center}\begin{tabular}: the table on a centred line of its own, \topsep above and below
      const up = parsepAt(level(deep)), P = C.list(level(deep) || 1);
      const add = openTrivlist(b, { ...P, parsep: up }, up, up);
      v.glue(up.w, up.st, up.sh);
      indented(v, left, right, () => { const x = m(b.latex, true); v.box(x.h, x.d, [{ k: 'math', x: (TEXT.width - x.w) / 2, y: 0, latex: b.latex, display: true, w: x.w, h: x.h, d: x.d, id: b.id }], b.id); return 0; });
      v.addpen(-51); v.addv(add.w, add.st, add.sh);
      inPar = false;
      continue;
    }
    if (b.k === 'math') {
      // (one apart right after \item is still on its label's line)
      const before = blocks[i - 1], label = before?.k === 'p' && !!before.list && !before.runs.length && !!b.within;
      // (right under a head, or a list, a quote or centred lines with no blank line between, the paragraph the display
      // starts has no indent, so no line of its own)
      const bare = afterHead ? !C.ams : !!before && !b.apart && !b.above && before.box === b.box && (before.k === 'p' || before.k === 'math' && isTable(before) && !before.cap);
      lastW = indented(v, left, right, () => display(v, b, refs, m, inPar && (!b.apart || label) ? lastW : bare ? -Infinity : null));
      // the text after a display goes on in the same paragraph (no indent)
      inPar = true; afterDisplay = true; afterHead = false;
      continue;
    }
    if (b.k === 'img') {
      figure(v, b, refs, m);
      inPar = false;
      continue;
    }
    // a paragraph (in a list, a box, or on its own)
    if (b.list) {
      const ps = parsepAt(level(depth));
      // (a list right at the start of a theorem: its first label on the head's own line)
      if (box?.first) { box.first = false; parskip(v); held = { lead: rigid(theoremHead(box.b, refs, m)), draws: () => [] }; }
      // (or on the line a quote starts)
      if (opens) { const s = quoteSep(b, deep); v.glue(s.w, s.st, s.sh); v.glue(0); held ??= { lead: [], draws: () => [] }; }
      const on: Held | null = held; held = null;
      if (lists.length >= depth) { const is = C.list(level(depth)).itemsep; v.addpen(-51); v.addv(is.w, is.st, is.sh); }
      // (one inside the item above: deeper, with its own labels and room)
      while (lists.length < depth) {
        const l = level(lists.length + 1), P = C.list(l);
        // (\@noparlist: one that starts on the line of the label before it has no room of its own, above or below)
        lists.push({ kind: b.list, n: 0, add: on ? null : openTrivlist(b, P, parsepAt(l - 1), P.parsep) });
      }
      const L = lists[depth - 1];
      L.n++;
      if (!on) { v.glue(ps.w, ps.st, ps.sh); v.glue(0); }
      // (labels go by how deep the lists of this kind are: an enumerate inside an itemize is 1., 2.;
      // \item[x] in an itemize says x in place of the bullet)
      const kd = lists.slice(0, depth).filter(l => l.kind === b.list).length || 1;
      // (\textbullet, a bold \textendash, \textasteriskcentered, \textperiodcentered: all but the dash are
      // cmsy10's, the maths font's)
      const mark = !b.label && b.list === 'ul' ? ([['\\bullet', 0.5], null, ['\\ast', 0.5], ['\\cdot', 0.27778]] as const)[kd - 1] : null, lf = !b.label && b.list === 'ul' ? F.bf : C.ams ? F.rm : words;
      const label = b.label ?? (b.list === 'ul' ? '–' : C.olLabel(L.n, kd));
      // the label right-aligned \labelsep before the item's text, \leftmargin in
      const lw = mark ? mark[1] * F.rm.size : measure(lf, label).w;
      const left = leftOf(depth);
      // description: the label in bold from the list's own left edge (\itemindent -\leftmargin), then
      // \labelsep, and the item's text runs on after it
      // thebibliography: amsart's in \footnotesize; \labelsep .5em; \leftmargin the widest label ([99]) and
      // \labelsep; a label wider than that pushes the first line on (\item[…] in its natural width)
      if (b.list === 'bib') {
        const bf = C.ams ? C.note.face : F.rm, sep = 0.5 * dimen(bf, 'QUAD');
        const lw = measure(bf, `[${b.bib?.widest ?? '9'}]`).w, lm = lw + sep;
        const lab = `[${b.label ?? L.n}]`, w = measure(bf, lab).w;
        if (C.ams) v.bs = C.fnBs;
        paragraph(v, b.id, (b as Extract<Block, { k: 'p' }>).runs, refs, m, {
          indent: false, width: TEXT.width - lm, left: lm, base: bf, sloppy: true,
          // (the label is a box: its spaces don't stretch with the line)
          lead: [{ t: 'glue', w: -lm + Math.max(0, lw - w), st: 0, sh: 0 }, ...lab.split(' ').flatMap((x, k): Piece[] => [...(k ? [{ t: 'glue' as const, w: dimen(bf, 'SPACE'), st: 0, sh: 0 }] : []), { t: 'text', s: x, face: bf }]), { t: 'glue', w: sep, st: 0, sh: 0 }],
        });
        v.bs = C.bs;
        inPar = false;
        continue;
      }
      if (b.list === 'dl') {
        // (amsart's \descriptionlabel stands 12pt out and ends in a colon)
        paragraph(v, b.id, (b as Extract<Block, { k: 'p' }>).runs, refs, m, {
          indent: false, width: TEXT.width - left - right, left,
          lead: [{ t: 'glue', w: C.ams ? -12 : -marginAt(level(depth)), st: 0, sh: 0 }, ...(b.label ? [{ t: 'text', s: b.label + (C.ams ? ':' : ''), face: F.bf }] as Piece[] : []), { t: 'glue', w: C.ls, st: 0, sh: 0 }],
        });
        inPar = false;
        continue;
      }
      const out = on ? on.lead.reduce((a: number, p: Piece) => a + (p.t === 'text' ? measure(p.face, p.s).w : p.w), 0) : 0;
      const labels = (): Draw[] => [...(on?.draws() ?? []), mark ? { k: 'math', x: left + out - C.ls - lw, y: 0, latex: mark[0], display: false, w: lw, h: 0.44444 * F.rm.size, d: 0 } : { k: 'text', x: left + out - C.ls - lw, y: 0, s: label, face: lf }];
      const { runs, qed: ends } = b as Extract<Block, { k: 'p' }>, next = blocks[i + 1];
      // \item \begin{enumerate} \item: both labels on one line, the inner item's
      if (!runs.length && next?.list && (next.depth ?? 1) === depth + 1 && !next.above) {
        if (on) v.glue(0);
        held = { lead: on?.lead ?? [], draws: () => [...labels(), { k: 'text', x: left + out, y: 0, s: '', face: words, id: b.id, from: 0, at: 0 }] };
        continue;
      }
      lastW = paragraph(v, b.id, runs, refs, m, {
        indent: false, width: TEXT.width - left - right, left, beforeDisplay: goesOn(next), base: words, leadDraw: labels,
        ...(on?.lead.length ? { lead: [{ t: 'glue', w: -left, st: 0, sh: 0 }, ...on.lead, { t: 'glue', w: left, st: 0, sh: 0 }] as Piece[] } : {}),
      });
      if (ends) qed(v, left + lastW, false, true);
      inPar = true;
      continue;
    }
    // more of the item above, or a quote: in from the side, \parsep between paragraphs
    if (left || b.quote) {
      const qn: boolean = b.quote === 'quotation', ps = b.quote ? quoteSep(b, deep) : parsepAt(level(deep));
      if (!cont) { v.glue(ps.w, ps.st, ps.sh); v.glue(0); }
      const runs = (b as Extract<Block, { k: 'p' }>).runs;
      lastW = paragraph(v, b.id, runs, refs, m, {
        indent: !cont && !opens && C.listindent && !(b as Extract<Block, { k: 'p' }>).flush, left, width: TEXT.width - left - right, beforeDisplay: goesOn(blocks[i + 1]), base: words,
        ...(qn && !cont && !C.ams ? { lead: [{ t: 'glue', w: 1.5 * C.em, st: 0, sh: 0 }] as Piece[] } : {}),
      });
      inPar = true;
      continue;
    }
    // an abstract: amsart's in \footnotesize, 3pc in from both sides, "Abstract." in small caps before its
    // first paragraph; article's "Abstract" centred in bold over a quotation
    if (box?.b.kind === 'abstract' && b.k === 'p') {
      const first = box.first, bs = v.bs;
      box.first = false;
      if (C.ams) {
        v.bs = C.note.bs;
        lastW = paragraph(v, b.id, b.runs, refs, m, { indent: !first, base: F.fn, left: 36, width: TEXT.width - 72, ...(first ? amsAbstractName() : {}) });
      } else {
        if (first) parskip(v);
        // \small: its name centred, half an em drawn back under it, then a quotation
        // (the centring still has the paper's own \topsep, the quotation \small's)
        const S = C.small, em = dimen(S.rm, 'QUAD'), add = g(C.topsep.w + C.partopsep.w, C.topsep.st + C.partopsep.st, C.topsep.sh + C.partopsep.sh);
        v.bs = S.bs;
        if (first) { centred(v, box.b.id, [{ t: 'text', s: 'Abstract' }], S.bf, S.bs, refs, m); v.glue(-0.5 * dimen(S.bf, 'QUAD')); v.glue(0); v.addpen(-51); v.addv(add.w, add.st, add.sh); v.less(g(0, 1)); }
        v.glue(0, 1); v.glue(0);
        lastW = paragraph(v, b.id, b.runs, refs, m, { indent: false, base: S.rm, lead: [{ t: 'glue', w: 1.5 * em, st: 0, sh: 0 }], left: C.lm, width: TEXT.width - 2 * C.lm });
      }
      v.bs = bs;
      inPar = true;
      continue;
    }
    // verbatim: each line as it is, in typewriter (every character .525em, the spaces kept)
    if (box?.b.kind === 'verbatim' && b.k === 'p') {
      box.first = false;
      const line = b.runs.map(r => (r.t === 'text' ? r.s : '')).join('').replace(/\t/g, '        ');
      const tt = typewriter(F.rm.size), cw = measure(tt, 'x').w;
      const draws: Draw[] = [...line.matchAll(/\S+/g)].map(w => ({ k: 'text' as const, x: w.index! * cw, y: 0, s: w[0], face: tt, id: b.id }));
      v.box(0.694 * tt.size, 0.222 * tt.size, draws, b.id);
      inPar = false;
      continue;
    }
    if (box && box.first) {
      box.first = false;
      lastW = theoremPar(v, box.b, (b as Extract<Block, { k: 'p' }>).runs, refs, m, false, b.id);
      inPar = true;
      continue;
    }
    const runs = (b as Extract<Block, { k: 'p' }>).runs;
    if ((b as Extract<Block, { k: 'p' }>).center) {
      // \begin{center}: a trivlist (\addvspace{\topsep + \partopsep} on both sides), its lines centred
      // (\partopsep when it starts a paragraph of its own; more centred words go on in the same one)
      const on = (x: Block | undefined) => x?.k === 'p' && x.center === (b as Extract<Block, { k: 'p' }>).center && !x.apart && !x.above && x.box === b.box;
      if (!on(b) || !centring) { centring = openTrivlist(b, { ...C.list(1), parsep: C.parskip }, C.parskip, C.parskip); }
      parskip(v);
      lastW = paragraph(v, b.id, runs, refs, m, { indent: false, center: (b as Extract<Block, { k: 'p' }>).center, base: words });
      if (!on(blocks[i + 1])) { v.addpen(-51); v.addv(centring.w, centring.st, centring.sh); centring = null; inPar = false; }
      afterHead = false;
      continue;
    }
    if (cont) {
      // after a display: the same paragraph goes on, not indented
      lastW = paragraph(v, b.id, runs, refs, m, { indent: false, beforeDisplay: goesOn(blocks[i + 1]), base: words });
      inPar = true; afterHead = false;
      continue;
    }
    parskip(v);
    const ri = runIn; runIn = null;
    lastW = paragraph(v, b.id, runs, refs, m, {
      indent: !ri && !(b as Extract<Block, { k: 'p' }>).flush && (!afterHead || C.ams), afterHead, beforeDisplay: goesOn(blocks[i + 1]), base: words,
      ...(ri ? riOpts(ri) : {}),
    });
    afterHead = false; inPar = true;
  }
  flushRunIn(); endList(); endQuote(); endBox();
  if (C.ams) addresses(v, doc.preamble ?? '', refs, m);
  const folios = foliosOf(doc.preamble ?? '');
  HEAD.own = C.ams && !folios.style;
  const set = pages(v, `${C.pt}${C.ams}${TEXT.width}x${TEXT.height}@${TEXT.left},${TEXT.top},${TEXT.headsep},${TEXT.footskip}|${JSON.stringify(HEAD)}`);
  return HEAD.own ? set : dress(set, doc, folios, refs, m);
}

/** the pages with their heads and feet on (one that says the same as last time is the same page) */
const DRESSED = new WeakMap<Page, { key: string; page: Page }>();
function dress(raw: Page[], doc: Doc, folios: ReturnType<typeof foliosOf>, refs: Map<string, { text: string }>, m: Measure): Page[] {
  const heads = new Map(doc.blocks.flatMap(b => (b.k === 'h' && !b.star && (b.level ?? 1) < 3 ? [[b.id, b] as const] : [])));
  let style: PageStyle = folios.style ?? 'plain', left = '', right = '';
  return raw.map((page, i) => {
    const no = i + 1;
    let once: PageStyle | null = i || !titled(doc) ? null : 'plain';
    for (const s of page.styles ?? []) if (s.once) once = s.style; else style = s.style;
    // \leftmark: the last section begun by the end of the page; \rightmark: the first subsection on it, or the one it opens in
    let first: string | null = null;
    for (const { id } of page.blocks) {
      const h = heads.get(id);
      if (!h) continue;
      const mark = `${refs.get('#' + id)?.text ?? ''}\\hspace{1em}${texTitle(h.text)}`;
      if ((h.level ?? 1) === 1) { left = mark; right = ''; } else right = mark;
      first ??= right;
    }
    const says = { no: String(no), of: String(raw.length), left, right: first ?? right }, now = once ?? style;
    const key = JSON.stringify([now, says, now === 'fancy' ? folios.fancy : now === 'plain' ? folios.plain : 0, C.pt]), was = DRESSED.get(page);
    if (was?.key === key) return was.page;
    const out = { ...page, draws: [...page.draws, ...folioDraws(now, folios.fancy, folios.plain, says, refs, m)] };
    DRESSED.set(page, { key, page: out });
    return out;
  });
}

/** a page's head and foot */
function folioDraws(style: PageStyle, fancy: Folio, plain: Folio | null, says: { no: string; of: string; left: string; right: string }, refs: Map<string, { text: string }>, m: Measure): Draw[] {
  const headY = TEXT.top - TEXT.headsep, footY = TEXT.top + TEXT.height + TEXT.footskip, face = C.ams ? F.script : F.rm, w = measure(face, says.no).w;
  const number = (x: number, y: number): Draw => ({ k: 'text', x: TEXT.left + x, y, s: says.no, face });
  if (style === 'empty') return [];
  // the page number, centred \footskip below the text
  if (style === 'plain' && !plain) return [number((TEXT.width - w) / 2, footY)];
  const upper = (s: string) => s.split(/(\$[^$]*\$|\\[a-zA-Z]+(?:\{[^{}]*\})?)/).map((p, k) => (k % 2 ? p : p.toUpperCase())).join('');
  const say = (s: string) => s.replace(/\\nouppercase\s*\{?\s*\\(left|right)mark\s*\}?/g, (_, k: 'left' | 'right') => says[k])
    .replace(/\\leftmark(?![a-zA-Z])/g, () => upper(says.left)).replace(/\\rightmark(?![a-zA-Z])/g, () => says.right)
    .replace(/\\thepage(?![a-zA-Z])(?:\{\})?/g, says.no).replace(/\\pageref\*?\s*\{LastPage\}/g, says.of);
  const lines = (tex: string, at: true | 'left' | 'right') => {
    const nv = new VList();
    nv.bs = C.single; nv.lsl = C.lsl;
    if (tex.trim()) paragraph(nv, '', wordsOf(say(tex)), refs, m, { indent: false, center: at });
    let y = 0, last = 0;
    const set = nv.items.flatMap(it => { if (it.t === 'glue') y += it.w; if (it.t !== 'box') return []; y += last + it.h; last = it.d; return [{ y, h: it.h, d: it.d, draws: it.draws }]; });
    return { set, h: set.length > 1 ? set[0].h : set.length ? Math.max(set[0].h, 0.7 * C.single) : 0, top: set[0]?.y ?? 0, end: set[set.length - 1]?.y ?? 0, d: set.length ? Math.max(last, 0.3 * C.single) : 0 };
  };
  const out: Draw[] = [], sides = ['left', true, 'right'] as const;
  // (nothing here is a place to write: no block's, so a click goes to the page)
  const put = (l: ReturnType<typeof lines>, y: number) => { for (const x of l.set) for (const d of x.draws) { const { id: _i, from: _f, at: _a, ...rest } = d as Extract<Draw, { k: 'text' }>; out.push({ ...rest, x: d.x + TEXT.left, y: d.y + y + x.y } as Draw); } };
  if (style === 'headings') {
    // \rightmark slanted at the left, the number at the right
    const l = lines(`\\textsl{${upper(says.left)}}`, 'left');
    put(l, headY - l.end);
    return [...out, number(TEXT.width - w, headY)];
  }
  const f = style === 'plain' ? plain! : fancy;
  // fancyhdr: three boxes side by side, those of the head standing on its rule and those of the foot hanging from theirs
  const head = f.head.map((t, k) => lines(t, sides[k])), foot = f.foot.map((t, k) => lines(t, sides[k])), deep = Math.max(...head.map(h => h.d));
  // (a head taller than \headheight hangs from its top, down towards the text)
  const base = headY + Math.max(0, Math.max(...head.map(h => h.h + h.end - h.top)) + deep - TEXT.headheight);
  for (const h of head) put(h, base - deep - h.end);
  for (const x of foot) put(x, footY - x.top);
  if (f.headRule) out.push({ k: 'rule', x: TEXT.left, y: base, w: TEXT.width, h: f.headRule });
  if (f.footRule) out.push({ k: 'rule', x: TEXT.left, y: footY - C.single - f.footRule, w: TEXT.width, h: f.footRule });
  return out;
}

const NO_LINE: OneLine = { draws: [], w: 0, h: 0, d: 0 };
/** what the running heads and the first page's footnote show (set by layout()) */
const HEAD = { title: NO_LINE, author: NO_LINE, date: NO_LINE, /** amsart's own heads: no \pagestyle asked for others */ own: false };

/** words in capitals (a letter whose capital is two, ß, stays: the caret counts letters) */
const capitals = (runs: Run[]): Run[] => runs.filter(r => r.t !== 'note').map(r => (r.t === 'text' ? { ...r, s: [...r.s].map(c => (c.toUpperCase().length === c.length ? c.toUpperCase() : c)).join('') } : r));
/** \@upprep: the space between words in amsart's capitals */
const WIDE = 1.3;

/** amsart's list of authors: A, A and B, A, B, and C. With where each run is written (the words between are not) */
function listed(runs: Run[]): { runs: Run[]; at: (Place | null)[] } {
  const own = inRuns(flat(runs)), each = cut(runs, /\s*\\and\s*/), out: { runs: Run[]; at: (Place | null)[] } = { runs: [], at: [] };
  each.forEach((a, k) => {
    if (k) { out.runs.push({ t: 'text', s: each.length < 3 ? ' and ' : k === each.length - 1 ? ', and ' : ', ' }); out.at.push(null); }
    out.at.push(...placesIn(own, a.runs, a.at)); out.runs.push(...a.runs);
  });
  return out;
}

/** amsart's \maketitle: the title centred in bold capitals (\topskip 42pt on this page), the authors in
 *  \footnotesize capitals 30pt under it, then 34pt less a \baselineskip; the date goes to a footnote */
function amsTitle(v: VList, doc: Doc & Partial<Head>, refs: Map<string, { text: string }>, m: Measure) {
  const pre = doc.preamble ?? '', title = frontRuns(doc, 'title'), names = listed(frontRuns(doc, 'author'));
  // the running heads: the short title and names where \title[…] and \author[…] give them
  const short = fields(pre, 'title').pop()?.short, given = fields(pre, 'author').map(f => f.short);
  const line = (runs: Run[], wide?: number) => unplaced(oneLine(capitals(runs).map(r => (r.t === 'text' ? { ...r, s: r.s.replace(/\u2028/g, ' ') } : r)), F.script, refs, m, '', wide));
  const date = frontRuns(doc, 'date'), on = placesIn(inRuns(flat(date)), date);
  if (date.length) { const l = oneLine([...date, { t: 'text', s: /[.?!]\s*$/.test(flat(date)) ? '' : '.' }], F.fn, refs, m, 'date'); HEAD.date = { ...l, draws: placed(l.draws, on) }; }
  HEAD.title = line(short ? wordsOf(short) : title, WIDE);
  HEAD.author = line(given.length && given.every(x => x) ? listed(given.flatMap((x, i): Run[] => [...(i ? [{ t: 'text' as const, s: AND }] : []), ...wordsOf(x!)])).runs : names.runs);
  v.bs = C.titleBs;
  const author = !!names.runs.length;
  // (where an empty author or date would be written, so a caret can stand there)
  const under = (id: 'author' | 'date', y: number) => (v.items[v.items.length - 1] as Extract<V, { t: 'box' }>).draws.push({ k: 'text', x: TEXT.width / 2, y, s: '', face: F.fn, id, from: 0, at: 0 });
  const undated = !(doc.date ?? '').trim();
  centred(v, 'title', capitals(title), F.title, C.titleBs, refs, m, WIDE);
  if (!author) { under('author', 30); if (undated) under('date', 40); }
  v.pen(-51);
  if (author) {
    v.glue(30 - C.fnBs);
    v.bs = C.fnBs;
    centred(v, 'author', capitals(names.runs), F.fn, C.fnBs, refs, m, undefined, names.at);
    if (undated) under('date', 15);
    v.pen(-51);
  }
  v.glue(C.topsep.w, C.topsep.st);
  v.bs = C.bs;
  if (!(doc.blocks[0]?.k === 'box' && doc.blocks[0].kind === 'abstract')) underTitle(v);
}
/** amsart's room under its title (or the abstract there). \markboth after it: the skip above the first section
 *  adds to this one */
const underTitle = (v: VList) => { v.glue(34 - C.bs); v.items.push({ t: 'mark' }); };

/** amsart's abstract, a box of its own whose top is 20pt under the last line, in \Small 3pc in from both sides,
 *  with that size's \smallskipamount above and below. `begin`: above its words, else under them */
function amsAbstract(v: VList, begin: boolean) {
  const last = v.items[v.items.length - 1], room = 0.175 * C.note.bs;
  if (begin) {
    const was = last?.t === 'glue' ? last : g(0);
    v.glue(20 - was.w - v.bs, -was.st, -was.sh);
    v.box(0, 0, []); v.prev = -1000;
    v.glue(room);
  } else {
    v.glue(room); v.prev = 0;
    v.bs = C.bs;
  }
}
/** its name, in small caps before its first words */
const amsAbstractName = () => ({ lead: [{ t: 'text', s: 'Abstract.', face: { name: fam('cmcsc10'), size: F.fn.size } as Face }, { t: 'glue', w: 5, st: 0, sh: 0 }] as Piece[] });

const italicBody = italicKind;

const NO_REFS = new Map<string, { text: string }>();

/** where each run set starts among those the caret goes through (`from`: how many letters stand before the first) */
const placesIn = (own: Run[], runs: Run[], from = 0): (Place | null)[] =>
  runs.map(r => { const here = from; from += flat([r]).length; return r.t === 'note' ? null : placeIn(own, here); });
/** draws that say their place by that, not by the run they were set from (none: no place to write) */
const placed = (draws: Draw[], at: (Place | null)[]): Draw[] => draws.map((d): Draw => {
  if (!('from' in d) || d.from === undefined) return d;
  const on = at[d.from];
  if (!on) return d.k === 'text' && !d.s ? d : unplaced({ draws: [d] }).draws[0];
  return d.k === 'text' ? { ...d, from: on.run, at: on.at + (d.at ?? 0) } : { ...d, from: on.run } as Draw;
});

/** a heading on lines of its own: \@hangfrom puts its number before the first, and the rest stand under its words */
function heading(v: VList, b: HBlock, num: string, numFace: Face, gap: number, base: Face, refs: Map<string, { text: string }>, m: Measure, center?: true) {
  const nm = measure(numFace, num), hang = num ? nm.w + gap : 0, n = v.items.length, runs = b.text ? headRuns(b) : [];
  setParagraph(v, b.id, runs, refs, m, { indent: false, base, left: hang, width: TEXT.width - hang, whole: true, first: nm, ...(center ? { center } : {}) });
  const at = placesIn(inRuns(b.text), runs), lines = v.items.slice(n).filter((x): x is Extract<V, { t: 'box' }> => x.t === 'box');
  for (const l of lines) l.draws = placed(l.draws, at);
  if (num && lines[0]) lines[0].draws.unshift({ k: 'text', x: Math.min(...lines[0].draws.map(d => d.x)) - hang, y: 0, s: num, face: numFace, id: b.id });
}

/** \@addpunct: amsart's run-in heads end in a full stop */
const fullStop = (b: HBlock, face: Face): Piece => ({ t: 'text', s: /[.?!:;,]$/.test(b.text) ? '' : '.', face });

/** a run-in head's words and formulas, for the front of the paragraph it runs into */
function headPieces(b: HBlock, base: Face, refs: Map<string, { text: string }>, m: Measure): { pieces: Piece[]; at: (Place | null)[] } {
  const runs = headRuns(b), pieces = runs.map((r): Piece => {
    if (r.t === 'math') { const { w, h, d } = m(r.latex, false, mathAt(base)); return { t: 'atom', latex: r.latex, w, h, d }; }
    if (r.t === 'text') return { t: 'text', s: r.s, face: faceOf(r, base) };
    return { t: 'text', s: r.t === 'ref' ? refText(refs.get(r.to)?.text ?? '??', r.bare) : '', face: base };
  });
  return { pieces, at: placesIn(inRuns(b.text), runs) };
}

const unplaced = <T extends { draws: Draw[] }>(l: T): T => ({ ...l, draws: l.draws.map(d => { const { id: _i, from: _f, ...rest } = d as Extract<Draw, { k: 'text' }>; return rest as Draw; }) });

/** the title, the authors or the date, centred: `bs` how far apart its lines are (the last as v.bs says) */
function centred(v: VList, id: string, runs: Run[], base: Face, bs: number, refs: Map<string, { text: string }>, m: Measure, wide?: number, at = placesIn(inRuns(flat(runs)), runs)) {
  const n = v.items.length;
  setParagraph(v, id, runs, refs, m, { indent: false, center: true, base, bs, thanks: true, ...(wide ? { wide } : {}) });
  for (const x of v.items.slice(n)) if (x.t === 'box') x.draws = placed(x.draws, at);
}

/** words and maths on one line, however long (the draws from x = 0) */
interface OneLine { draws: Draw[]; w: number; h: number; d: number; notes?: V[][] }
function oneLine(runs: Run[], base: Face, refs: Map<string, { text: string }>, m: Measure, id = '', wide?: number): OneLine {
  const nv = new VList(), w = setParagraph(nv, id, runs, refs, m, { indent: false, width: 1e5, base, thanks: true, ...(wide ? { wide } : {}) });
  const b = nv.items.find((x): x is Extract<V, { t: 'box' }> => x.t === 'box');
  return b ? { draws: b.draws, w, h: b.h, d: b.d, ...(b.notes ? { notes: b.notes } : {}) } : NO_LINE;
}

/** article's authors: each a \begin{tabular}[t]{c}, its lines centred in it, \hskip 1em plus .17fil between one and
 *  the next, as many side by side as fit */
function authors(v: VList, runs: Run[], refs: Map<string, { text: string }>, m: Measure) {
  const gap = dimen(F.large, 'QUAD'), sep = 6, up = 0.7 * C.largeBs, down = 0.3 * C.largeBs;
  const own = inRuns(flat(runs)), tabs = cut(runs, /\s*\\and\s*/).map(a => {
    const rows = cut(a.runs, /\u2028/, a.at).map(l => {
      const o = oneLine(l.runs, F.large, refs, m, 'author');
      // (a line with nothing on it: a place to write)
      return { ...o, draws: l.runs.length ? placed(o.draws, placesIn(own, l.runs, l.at)) : placed(o.draws, [placeIn(own, l.at)]) };
    });
    return { rows, w: Math.max(...rows.map(r => r.w)) + 2 * sep };
  });
  v.bs = C.largeBs; v.ls = gap / 2;
  for (let i = 0; i < tabs.length;) {
    let j = i + 1, w = tabs[i].w;
    while (j < tabs.length && w + gap + tabs[j].w <= TEXT.width) w += gap + tabs[j++].w;
    const fil = (TEXT.width - w) / (2 + 0.17 * (j - i - 1)), draws: Draw[] = [], notes: V[][] = [];
    let x = fil, h = 0, d = 0;
    for (const t of tabs.slice(i, j)) {
      let y = 0, last = 0;
      t.rows.forEach((r, k) => {
        if (k) y += last + Math.max(up, r.h); else h = Math.max(h, up, r.h);
        last = Math.max(down, r.d);
        for (const e of r.draws) draws.push({ ...e, x: e.x + x + (t.w - r.w) / 2, y: e.y + y } as Draw);
        notes.push(...r.notes ?? []);
      });
      d = Math.max(d, y + last);
      x += t.w + gap + 0.17 * fil;
    }
    v.box(h, d, draws, 'author');
    if (notes.length) (v.items[v.items.length - 1] as Extract<V, { t: 'box' }>).notes = notes;
    i = j;
  }
  v.ls = 1;
}

/** amsthm's head: Theorem 1 (Heine). in bold, the note upright; Remark 2. in italics, its number upright;
 *  Proof. in italics, or what \begin{proof}[Proof of Theorem 1] says in its place */
function theoremHead(b: BoxBlock, refs: Map<string, { text: string }>, m: Measure): Piece[] {
  const title = b.title.trim(), lead: Piece[] = [];
  // (maths in it is set as maths, drawn where the line puts it)
  const say = (s: string, face: Face) => s.split(/(\$[^$]*\$)/).forEach((part, k) => {
    if (!part) return;
    if (k % 2) { const latex = part.slice(1, -1), x = m(latex, false); lead.push({ t: 'atom', w: x.w, h: x.h, d: x.d, latex }); }
    else lead.push({ t: 'text', s: part, face });
  });
  if (b.kind === 'proof') {
    say(title || boxName(b.kind), F.it);
    lead.push({ t: 'text', s: '.', face: F.it }, { t: 'glue', w: C.ls, st: 0, sh: 0 });
    // (its label is a box: the spaces in it don't stretch)
    return rigid(lead);
  }
  const remark = remarkKind(b.kind), face = remark ? F.it : F.bf, name = (boxNumbered(b.kind) ? refs.get('#' + b.id)?.text : undefined) ?? boxName(b.kind);
  const num = remark ? /\S*\d\S*$/.exec(name)?.[0] ?? '' : '';
  // (\textup after slanted letters: their \/ first)
  const words = name.slice(0, name.length - num.length).trimEnd();
  if (num) lead.push({ t: 'text', s: words, face, ic: measure(face, words).ic }, { t: 'text', s: `${name.slice(words.length, name.length - num.length)}`, face }, { t: 'text', s: num, face: F.rm });
  else say(name, face);
  // (the space before the note is the head's, the note itself upright; its spaces stretch with the line's)
  if (title) { say(' ', face); say(`(${title})`, F.rm); }
  // \thm@headsep: 5pt plus 1pt minus 1pt
  lead.push({ t: 'text', s: '.', face }, { t: 'glue', w: 5, st: 1, sh: 1 });
  return lead;
}
/** pieces set in a box of their own: no space or glue among them stretches with the line */
const rigid = (pieces: Piece[]): Piece[] => pieces.flatMap((p): Piece[] => p.t === 'glue' ? [{ ...p, st: 0, sh: 0 }] : p.t !== 'text' ? [p]
  : p.s.split(/( +)/).filter(Boolean).map((s): Piece => s[0] === ' ' ? { t: 'glue', w: s.length * dimen(p.face, 'SPACE'), st: 0, sh: 0 } : { ...p, s }));

/** a theorem's first paragraph, on the line of its head */
function theoremPar(v: VList, b: BoxBlock, runs: Run[], refs: Map<string, { text: string }>, m: Measure, empty: boolean, id = b.id): number {
  const lead = theoremHead(b, refs, m);
  parskip(v);
  const body: Run[] = empty ? [] : runs;
  return paragraph(v, id, body, refs, m, {
    indent: false, base: italicBody(b.kind) ? F.it : F.rm,
    lead,
  });
}

/** amsthm's \openbox: .77778em wide, .675em tall, the open box .6em across; at the right margin */
const OPENBOX = { w: 0.77778, h: 0.675, in: 0.6 };
const openBox = (): Draw => ({ k: 'box', x: TEXT.width - (OPENBOX.w + OPENBOX.in) / 2 * C.em, y: -OPENBOX.h * C.em, w: OPENBOX.in * C.em, h: OPENBOX.h * C.em, id: 'qed', part: 'qed' });
const QEDHERE = /\\qedhere(?![a-zA-Z])/;

/** the end of a proof: an open box (amsthm's \openbox, rules) at the right of its last line; on a line of
 *  its own under a display or a list, or when that line has no room left. lastW: how far the last line goes */
function qed(v: VList, lastW: number, display: boolean, words: boolean) {
  for (let k = v.items.length - 1; k >= 0; k--) {
    const it = v.items[k];
    if (it.t !== 'box') continue;
    // (\qedhere put it on the last formula or item)
    if (it.draws.some(d => 'id' in d && d.id === 'qed')) return;
    const box = openBox(), s = OPENBOX.w * C.em, hgt = OPENBOX.h * C.em;
    // (amsthm: \leavevmode\unskip\penalty9999 \hbox{}\nobreak\hfill\quad □)
    if (display || !words || lastW + C.em + s > TEXT.width) { if (!display && !words) parskip(v); v.box(hgt, 0, [box]); return; }
    it.draws.push(box);
    return;
  }
}

/** how far in from the margin what is being set stands (inside a list's item, a quote) */
let inset = 0;
/** where an equation's number starts: at the right, or the left (amsart's at the page's own margin, even in a list) */
const numberAt = (w: number) => (!C.leqno ? TEXT.width - w : C.ams ? -inset : 0);

/** something set inside a list's item or a quote: in a text block that much narrower, then moved in from the left */
function indented(v: VList, left: number, right: number, set: () => number): number {
  if (!left) return set();
  const at = v.items.length, was = TEXT.width;
  TEXT.width -= left + right; inset = left;
  try { return set(); } finally {
    TEXT.width = was; inset = 0;
    for (const it of v.items.slice(at)) if (it.t === 'box') it.draws = it.draws.map(d => ({ ...d, x: d.x + left }));
  }
}

/** the display b goes on in the paragraph before it (no blank line between them) */
const goesOn = (b: Block | undefined) => b?.k === 'math' && !b.apart && !isTable(b);
/** a table on its own, not a float with a caption */
const isTable = (b: MBlock) => !b.cap && /^\s*\\begin\{tabular/.test(b.latex);

/** a display: \[ \] or equation (one line), align* or equation+aligned (several), lined up at =.
 *  preW: how far the line before it goes; null when it starts a paragraph of its own (a blank line before
 *  it), -Infinity when that paragraph has no indent (it comes right under a section's title) */
/** amsmath's \strut@, in every row of an align */
const STRUT = { h: () => 0.7 * C.bs - 1.5 * C.lsl, d: () => 0.3 * C.bs + 0.5 * C.lsl };
function display(v: VList, b: MBlock, refs: Map<string, { text: string }>, m: Measure, preW: number | null): number {
  const fromPar = preW !== null && preW > -Infinity;
  if (!fromPar) parskip(v);
  if (preW === null) {
    // TeX (§1145): $$ in vertical mode starts a paragraph, so a line with nothing but the indent stands
    // over the display (amsmath's \[ is a plain $$ too)
    v.box(0, 0, []);
    preW = C.parindent;
  }
  const num = b.num ? refs.get('#' + b.id)?.text : undefined;
  // (its brackets count in the line's height and depth)
  const nm = num ? measure(F.rm, num) : { w: 0, h: 0, d: 0 }, numW = nm.w;
  const cd = !b.lines.length ? readCD(b.latex) : null;
  if (cd) {
    // a commutative diagram: set as tikz-cd sets it (cd.ts), centred, as a display
    const x = setCD(cd, l => m(l, false), C.em, C.ex);
    const shift = (TEXT.width - x.w) / 2;
    const D = C.disp;
    v.pen(10000);
    v.glue(D.w, D.st, D.sh);
    const draws: Draw[] = x.draws.map(d => d.k === 'math'
      ? { k: 'math', x: shift + d.x, y: d.y, latex: d.latex, display: false, w: d.w, h: d.h, d: d.d, id: b.id, ...(d.cell !== undefined ? { cell: d.cell } : {}), ...(d.arrow !== undefined ? { arrow: d.arrow } : {}), ...(d.side ? { side: d.side } : {}) }
      : { ...d, x: shift + d.x, id: b.id });
    if (num) draws.push({ k: 'text', x: numberAt(numW), y: 0, s: num, face: F.rm, id: b.id });
    v.box(x.h, x.d, draws, b.id);
    v.pen(0);
    v.glue(D.w, D.st, D.sh);
    return 0;
  }
  /** one line: a formula w wide, its drawing given where it starts */
  const line = (w: number, h: number, d: number, draw: (x: number) => Draw[]): number => {
    // (centred; when its number would come too near, in what the number leaves: TeX §1202)
    let shift = (TEXT.width - w) / 2;
    if (num && shift < 2 * numW) shift = (TEXT.width - w + (C.leqno ? numW : -numW)) / 2;
    // \abovedisplayshortskip when the line before ends 2em short of where the display starts
    // (a number on the left, amsart's default, rules the short skips out)
    const short = preW! + 2 * C.em < shift && !(num && C.leqno) && !b.long;
    // (the paragraph before: a key there that moves its last line across this mark sets the pages again)
    if (fromPar && PINFO.get(lastPar)) PINFO.get(lastPar)!.next = { limit: num && C.leqno || b.long ? -Infinity : shift - 2 * C.em, short };
    const D = C.disp, DS = C.dispShortBelow;
    v.pen(10000);
    if (short) v.glue(C.dispShortAbove.w, C.dispShortAbove.st); else v.glue(D.w, D.st, D.sh);
    const draws = draw(shift);
    if (num) draws.push({ k: 'text', x: numberAt(numW), y: 0, s: num, face: F.rm, id: b.id });
    if (QEDHERE.test(b.latex + b.lines.map(l => l.latex).join())) draws.push(openBox());
    // (a row of an align is a \strut tall at least)
    if (b.long) { h = Math.max(h, STRUT.h()); d = Math.max(d, STRUT.d()); }
    v.box(Math.max(h, nm.h), Math.max(d, nm.d), draws, b.id);
    v.pen(0);
    if (short) v.glue(DS.w, DS.st, DS.sh); else v.glue(D.w, D.st, D.sh);
    return -Infinity;
  };
  if (!b.lines.length && !b.rule) {
    const x = m(b.latex, true);
    return line(x.w, x.h, x.d, at => [{ k: 'math', x: at, y: 0, latex: b.latex, display: true, w: x.w, h: x.h, d: x.d, id: b.id }]);
  }
  // several lines: amsmath's align* (\openup\jot: rows 15pt apart, \lineskip 4pt, each row at least a
  // \strut tall), each row's left side right-aligned and its right side left-aligned at the &; the move
  // that made a row is a second column pair (&& \text{rule}). align spreads the pairs out: the same
  // space at the left margin, between the pairs and at the right margin.
  // (rows written by hand, or read from a file, are set as they were written: y = 3 under y = 2x keeps its y)
  const every = [b.latex, ...b.lines.map(l => l.latex)], shown = shownLines(b);
  const rows = [b.latex, ...shown.map(i => (kept(b) ? fullRow(every, i + 1) : every[i + 1]))];
  const rules = [b.show === 'final' ? '' : (b.rule ?? '').trim(), ...shown.map(i => (b.show === 'final' && !b.lines[i].live ? '' : b.lines[i].rule.trim()))];
  const live = [false, ...shown.map(i => !!b.lines[i].live)];
  // a row whose left side is the row above's shows only "= the rest" (as the export writes it)
  const bare = kept(b) ? bareRows(rows) : rows.map(() => false);
  // (a row with no relation over one that starts at =, (x+1)^2 then = x^2 + 2x + 1, is that row's left side)
  const asLeft = (r: string, k: number, s: { left: string; right: string }) => !s.left && relAt(s.right) < 0 && !s.right.startsWith('{}') && relAt((rows[k + 1] ?? '').trim()) === 0;
  let split = rows.map((r, k) => { const s = splitRow(r); return bare[k] ? { left: '', right: s.right } : asLeft(r, k, s) ? { left: s.right, right: '' } : s; });
  let L = split.map(s => (s.left ? m(s.left, true) : { w: 0, h: 0, d: 0 }));
  const R = split.map(s => m(`{}${s.right}`, true));
  // (unless, as the left side, it would push the rows out past the margins: then it stands where the
  // right sides start, as eqnarray's &&\frac{…}{…} does in a page read before {} marked it)
  if (L.reduce((a, x) => Math.max(a, x.w), 0) + Math.max(...R.map(x => x.w)) > TEXT.width && split.some((s, k) => s.left && !splitRow(rows[k]).left)) {
    split = rows.map((r, k) => { const s = splitRow(r); return bare[k] ? { left: '', right: s.right } : s; });
    L = split.map(s => (s.left ? m(s.left, true) : { w: 0, h: 0, d: 0 }));
    split.forEach((s, k) => { if (!s.left) R[k] = m(`{}${s.right}`, true); });
  }
  // a move's name: words and maths, no caret in it
  const T = rules.map(r => { const l = r ? unplaced(oneLine(inRuns(r), F.rm, NO_REFS, m)) : NO_LINE; return { ...l, draws: l.draws.map((d): Draw => (d.k === 'text' ? { ...d, id: b.id } : d)) }; });
  const lw = Math.max(...L.map(x => x.w)), rw = Math.max(...R.map(x => x.w)), tw = Math.max(...T.map(x => x.w));
  const pairs = rules.some(r => r) ? 2 : 1;
  // (one number for them all: equation round aligned, whose pairs stand \minalignsep apart)
  const inOne = !!num && !b.each;
  // (never nearer than \minalignsep; what no longer fits then runs out at the right, not at the left)
  const free = TEXT.width - lw - rw - tw, even = free / (pairs + 1), gap = inOne ? 10 : Math.max(even, 10);
  const from = Math.max(0, even < 10 && even > 0 ? (free - (pairs - 1) * gap) / 2 : even);
  /** each row's box, its drawing from x = left (where its left side starts) */
  const boxes = (left: number) => rows.map((_, k) => {
    // amsmath's \strut@: the \strutbox lowered by half \normallineskiplimit, its top cut by a whole one
    const h = Math.max(L[k].h, R[k].h, T[k].h, STRUT.h()), d = Math.max(L[k].d, R[k].d, T[k].d, STRUT.d());
    const draws: Draw[] = [];
    // the row being written is one formula (the caret goes anywhere in it), its = where the others' are
    if (b.edit === k) draws.push({ k: 'math', x: left + lw - L[k].w, y: 0, latex: split[k].left ? `${split[k].left}${split[k].right}` : `{}${split[k].right}`, display: true, w: L[k].w + R[k].w, h: Math.max(L[k].h, R[k].h), d: Math.max(L[k].d, R[k].d), id: b.id, from: k });
    else {
      if (split[k].left) draws.push({ k: 'math', x: left + lw - L[k].w, y: 0, latex: split[k].left, display: true, w: L[k].w, h: L[k].h, d: L[k].d, id: b.id, from: k });
      draws.push({ k: 'math', x: left + lw, y: 0, latex: `{}${split[k].right}`, display: true, w: R[k].w, h: R[k].h, d: R[k].d, id: b.id, from: k });
    }
    for (const d of T[k].draws) draws.push({ ...d, x: (d as { x: number }).x + left + lw + rw + gap } as Draw);
    if (live[k]) for (const d of draws) (d as { live?: true }).live = true;
    return { h, d, draws };
  });
  // \openup\jot: the rows \baselineskip and 3pt apart
  const bs = C.bs + C.jot, ls = 1 + C.jot, lsl = C.lsl + C.jot;
  if (inOne) {
    // the rows one \vcenter on the line of its number
    let y = 0, last = 0;
    const set = boxes(0).map((x, k) => { if (k) { const g = bs - last - x.h; y += last + (g >= lsl ? g : ls) + x.h; } last = x.d; return { ...x, y }; });
    const all = set[0].h + y + last, h = all / 2 + 0.25 * F.rm.size, up = h - set[0].h;
    return line(lw + rw + (pairs - 1) * (gap + tw), h, all - h, at => set.flatMap(x => x.draws.map(d => ({ ...d, x: (d as { x: number }).x + at, y: (d as { y: number }).y + x.y - up }) as Draw)));
  }
  v.pen(10000);
  v.glue(C.disp.w, C.disp.st, C.disp.sh);
  // (then \vskip-\lineskiplimit \vskip\normallineskiplimit)
  const was = { bs: v.bs, ls: v.ls, lsl: v.lsl };
  v.glue(-(C.lsl + C.jot)); if (C.lsl) v.glue(C.lsl);
  Object.assign(v, { bs, ls, lsl });
  boxes(from).forEach(({ h, d, draws }, k) => {
    // (align: each row its own number, on that row)
    const own = b.each ? refs.get(`#${b.id}:${k ? shown[k - 1] + 1 : 0}`)?.text : undefined, om = own ? measure(F.rm, own) : { w: 0, h: 0, d: 0 };
    if (own) draws.push({ k: 'text', x: numberAt(om.w), y: 0, s: own, face: F.rm, id: b.id });
    if (QEDHERE.test(rows[k])) draws.push(openBox());
    if (k) v.pen(10000);
    v.box(Math.max(h, om.h), Math.max(d, om.d), draws, b.id);
  });
  Object.assign(v, was);
  v.pen(10000); v.glue(0);
  v.pen(0);
  v.glue(C.disp.w, C.disp.st, C.disp.sh);
  return -Infinity;
}

/** the formulas a document will ask to be measured (most of them): measured together before it is set */
export function wants(doc: Doc): [string, boolean][] {
  const out: [string, boolean][] = [];
  for (const b of doc.blocks) {
    if (b.k === 'p') { for (const r of b.runs) if (r.t === 'math') out.push([r.latex, false]); }
    else if (b.k === 'img') { const p = b.tex && plotOf(b.tex); if (p) for (const l of plotMaths(p)) out.push([l, false]); }
    else if (b.k === 'math' && !/^\s*\\begin\{(?:tabular|tikzcd)/.test(b.latex)) {
      if (!b.lines.length && !b.rule) { out.push([b.latex, true]); continue; }
      for (const r of [b.rule ?? '', ...b.lines.map(l => l.rule)]) for (const [n] of r.matchAll(/\$[^$]+\$/g)) out.push([n.slice(1, -1), false]);
      for (const r of [b.latex, ...b.lines.map(l => l.latex)]) { const s = splitRow(r); if (s.left) out.push([s.left, true]); out.push([`{}${s.right}`, true]); }
    }
  }
  return out;
}

/** a row at its first relation: y | = (x+1)^2; a row that starts with = has no left side */
function splitRow(r: string): { left: string; right: string } {
  const at = relAt(r);
  if (at < 0) return { left: '', right: r };
  return { left: r.slice(0, at).trim(), right: r.slice(at).trim() };
}

/** a figure placed here ([h]): \intextsep above and below, the picture centred, its caption under it */
/** \@makecaption: "Table 1: words", centred when it fits on one line, else a paragraph the width of the
 *  text. amsart's: "FIGURE 1. words" (the head in small caps, a full stop and an \enspace), 3pc in from
 *  each side (\captionindent) */
function caption(v: VList, id: string, head: string, runs: Run[], refs: Map<string, { text: string }>, m: Measure) {
  const ind = C.ams ? 36 : 0, width = TEXT.width - 2 * ind;
  const o = C.ams
    ? { indent: false, width, lead: [{ t: 'text', s: head, face: { name: fam('cmcsc10'), size: F.rm.size } as Face }, { t: 'text', s: '.', face: F.rm }, { t: 'glue', w: 0.5 * C.em, st: 0, sh: 0 }] as Piece[] }
    : { indent: false };
  const body: Run[] = C.ams ? runs : [{ t: 'text', s: `${head}: ` }, ...runs];
  const trial = new VList(), w = paragraph(trial, id, body, refs, m, o);
  const one = trial.items.filter(x => x.t === 'box').length === 1;
  paragraph(v, id, body, refs, m, one ? { ...o, left: (TEXT.width - w) / 2, width: w + 0.01 } : { ...o, left: ind, width });
}

/** a TikZ picture as a plot, when it is one the page can set (read once) */
const PLOTS = new Map<string, Plot | null>();
export function plotOf(tex: string): Plot | null {
  let p = PLOTS.get(tex);
  if (p === undefined) { if (PLOTS.size > 200) PLOTS.clear(); PLOTS.set(tex, p = readPlot(tex)); }
  return p;
}

function figure(v: VList, b: ImgBlock, refs: Map<string, { text: string }>, m: Measure) {
  const plot = b.tex ? plotOf(b.tex) : null, set = plot && setPlot(plot, l => m(l, false), C.em), { w, h } = set ?? pictureSize(b, TEXT.width);
  v.addv(C.intext.w, C.intext.st, C.intext.sh);
  v.prev = -1000;
  if (set) { const left = (TEXT.width - w) / 2; v.items.push({ t: 'box', h, d: 0, draws: set.draws.map((d): Draw => (d.k === 'math' ? { ...d, display: false, x: left + d.x, y: d.y - h, id: b.id } : { ...d, x: left + d.x, y: d.y - h, id: b.id })), id: b.id }); }
  else v.items.push({ t: 'box', h, d: 0, draws: [{ k: 'img', x: (TEXT.width - w) / 2, y: -h, w, h, src: b.src, ...(b.src ? {} : { file: b.tex ? 'TikZ picture: drawn by LaTeX, kept as written' : b.file }), id: b.id }], id: b.id });
  v.prev = 0;
  if (b.caption.length) {
    // \abovecaptionskip: article 10pt, amsart 12pt
    v.glue(C.ams ? 12 : 10);
    caption(v, b.id, refs.get('#' + b.id)?.text ?? 'Figure', b.caption, refs, m);
  }
  v.addv(C.intext.w, C.intext.st, C.intext.sh);
}

/* ---------- pages: TeX's page builder (§980-1028) ---------- */

/** two drawings the same (the same object, or the same thing at the same place) */
function drawEq(a: Draw, b: Draw): boolean {
  if (a === b) return true;
  if (a.k !== b.k || a.x !== b.x || a.y !== b.y) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  for (const k in x) { const u = x[k], w = y[k]; if (u !== w && !(typeof u === 'object' && JSON.stringify(u) === JSON.stringify(w))) return false; }
  for (const k in y) if (!(k in x)) return false;
  return true;
}
function itemEq(a: V, b: V): boolean {
  if (a === b) return true;
  if (a.t !== b.t) return false;
  if (a.t === 'glue' && b.t === 'glue') return a.w === b.w && a.st === b.st && a.sh === b.sh && a.fill === b.fill;
  if (a.t === 'pen' && b.t === 'pen') return a.p === b.p && a.flat === b.flat;
  if (a.t === 'box' && b.t === 'box') {
    if (a.h !== b.h || a.d !== b.d || a.id !== b.id || a.draws.length !== b.draws.length || (a.notes || b.notes) && JSON.stringify(a.notes) !== JSON.stringify(b.notes)) return false;
    for (let i = 0; i < a.draws.length; i++) if (!drawEq(a.draws[i], b.draws[i])) return false;
    return true;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}
/** the pages last set: the list they were set from and, for each, where it started, ended and how far
 *  the builder looked. A page whose list up to there is unchanged is the same page: a key on page 300
 *  sets pages from 300 on, and only while they come out different */
/** (tests: set the next pages from nothing) */
export function forgetPages() { LAST = null; PARS.clear(); }
let LAST: { key: string; items: V[]; pages: { page: Page; start: number; end: number; seen: number }[] } | null = null;

function pages(v: VList, key = ''): Page[] {
  const out: Page[] = [];
  const all0 = v.items;
  let same = 0;
  const keep: { page: Page; start: number; end: number; seen: number }[] = [];
  // (and the end of the list unchanged: once a page starts where an old one did, in that unchanged end,
  // it and every page after it are the old ones, moved along the list)
  let tail = 0, delta = 0;
  const starts = new Map<number, number>();
  if (LAST && LAST.key === key) {
    const old = LAST.items, lim = Math.min(old.length, all0.length);
    while (same < lim && itemEq(old[same], all0[same])) same++;
    for (const p of LAST.pages) { if (p.seen >= same) break; keep.push(p); out.push(p.page); }
    delta = all0.length - old.length;
    while (tail < lim - same && itemEq(old[old.length - 1 - tail], all0[all0.length - 1 - tail])) tail++;
    LAST.pages.forEach((p, i) => starts.set(p.start, i));
  }
  const old = LAST;
  const made = keep.slice();
  // (the list is walked from at, never copied: a book of 600 pages is one pass)
  const all = v.items, n = all.length;
  let at = keep.length ? keep[keep.length - 1].end : 0, pageNo = keep.length;
  while (at < n) {
    const was = old ? starts.get(at - delta) : undefined;
    if (old && was !== undefined && was === pageNo && at - delta >= old.items.length - tail) {
      for (const p of old.pages.slice(was)) { made.push({ ...p, start: p.start + delta, end: p.end + delta, seen: p.seen + delta }); out.push(p.page); }
      at = n;
      break;
    }
    const start = at;
    // the top of a page: glue and penalties there are dropped; the first box gets \topskip
    while (at < n && all[at].t !== 'box') at++;
    if (at >= n) break;
    let total = 0, st = 0, sh = 0, fills = 0, best = -1, bestCost = Infinity, k = 0, lastD = 0, glueSet = 0, fillSet = 0, ended = true, flat = false;
    // amsart's date is a footnote on the first page: \skip\footins (7pt plus 11pt) and its line come off
    // the page; in the page's box the note also takes the rule's 11pt less \footnotesep
    const fn = !out.length && C.ams && HEAD.date.w > 0;
    if (fn) st = 11;
    const goal = TEXT.height - (fn ? 7 + C.fnBs : 0);
    const first = all[at] as Extract<V, { t: 'box' }>;
    const topskip = Math.max(0, (out.length ? C.topskip : C.titleTopskip) - first.h);
    total = topskip;
    // footnotes on this page (TeX §1008-1009): the first takes \skip\footins and the rule's net kerns off
    // the goal, each its height and depth; they are counted when the line with their mark comes
    let ins = 0, noteD = 0;
    // (on amsart's first page the date's note has taken the skip and the rule already)
    const N = C.note, insGoal = () => (ins ? (fn ? 0 : N.skip.w + N.rule.below - N.rule.above + 0.4) + ins : 0);
    for (; k <= n - at; k++) {
      const it = all[at + k];
      let pi: number | null = null;
      // the end of the document: \end{document}'s \clearpage, a forced break
      if (!it) pi = -10000;
      else if (it.t === 'pen') pi = it.p;
      else if (it.t === 'glue' && k > 0 && (all[at + k - 1].t === 'box' || all[at + k - 1].t === 'mark')) pi = 0;
      if (pi !== null && pi < 10000) {
        // the page's total leaves out the last box's depth, except what is beyond \maxdepth (half the \topskip)
        const t = total + Math.max(0, lastD - C.maxdepth) + insGoal();
        const st2 = st + (ins && !fn ? N.skip.st : 0), sh2 = sh + (ins && !fn ? N.skip.sh : 0);
        let b: number;
        if (t <= goal) b = fills ? 0 : badness(goal - t, st2);
        else if (t - goal <= sh2) b = badness(t - goal, sh2);
        else b = Infinity;
        let c: number;
        if (b === Infinity) c = Infinity;
        else if (pi <= -10000) c = pi;
        else if (b < 10000) c = b + pi;
        else c = 100000;
        if (c <= bestCost) {
          bestCost = c; best = k; ended = pi <= -10000; flat = !it || (it.t === 'pen' && !!it.flat);
          // the glue as the page's box sets it (LaTeX's \@makecol takes the last depth back out). Its height:
          // the total and the footnote. Shrunk when that is over \textheight; stretched to it under
          // amsart's \flushbottom, but not at the end, where \clearpage's \vfil takes up the rest
          // (footnotes stand under the last line's depth, and the last of them has its own taken back out)
          const nat = t + (fn ? 7 + (11 - C.fnsep) + 0.7 * C.fnBs : 0) + (ins && !fn ? (flat ? 0 : Math.min(lastD, C.maxdepth)) - noteD : 0);
          fillSet = fills ? Math.max(0, TEXT.height - nat) / fills : 0;
          glueSet = nat > TEXT.height ? -(nat - TEXT.height) / sh2 : C.flush && pi > -10000 && st2 > 0 && !fills ? (TEXT.height - nat) / st2 : 0;
        }
        if (c === Infinity || pi <= -10000) break;
      }
      if (!it) break;
      if (it.t === 'box') { total += lastD + it.h; lastD = it.d; for (const n of it.notes ?? []) { ins += vHeight(n); const z = n[n.length - 1]; noteD = z?.t === 'box' ? z.d : 0; } }
      else if (it.t === 'glue') { total += it.w; st += it.st; sh += it.sh; if (it.fill) fills++; }
    }
    const cut = best < 1 ? Math.max(1, Math.min(k, n - at)) : best;
    const page = drawPage(all.slice(at, at + cut), topskip, ++pageNo, best === cut ? glueSet : 0, best === cut ? fillSet : 0, !C.flush && !ended, best === cut && flat);
    const styles = all.slice(start, at + cut).flatMap(x => (x.t === 'style' ? [{ style: x.style, once: x.once }] : []));
    if (styles.length) page.styles = styles;
    out.push(page);
    made.push({ page: out[out.length - 1], start, end: at + cut, seen: at + Math.min(k, n - at) });
    at += cut;
  }
  LAST = { key, items: all, pages: made };
  if (!out.length) out.push(drawPage([], 0, 1));
  return out;
}

/** a vertical list's height and depth together */
const vHeight = (l: V[]) => l.reduce((a, x) => a + (x.t === 'box' ? x.h + x.d : x.t === 'glue' ? x.w : 0), 0);

/** a page's box: its glue set by `r`, of its stretch when positive, of its shrink when negative,
 *  and `fill` for each \vfill */
/** a page's lines and notes. r, fill: how its glue is set; ragged: \raggedbottom, and it didn't end by hand (\newpage
 *  and the end of the document fill it up) */
function drawPage(items: V[], topskip: number, no: number, r = 0, fill = 0, ragged = false, flat = false): Page {
  const draws: Draw[] = [], blocks: Page['blocks'] = [];
  let y = TEXT.top + topskip, lastD = 0, firstBox = true;
  for (const it of items) {
    if (it.t === 'glue') { y += it.w + (r > 0 ? r * it.st : r * it.sh) + (it.fill ? fill : 0); continue; }
    if (it.t !== 'box') continue;
    y += (firstBox ? 0 : lastD) + it.h;
    firstBox = false;
    for (const d of it.draws) draws.push({ ...d, x: d.x + TEXT.left, y: d.y + y } as Draw);
    if (it.id) {
      const b = blocks.find(x => x.id === it.id);
      if (b) b.bottom = y + it.d; else blocks.push({ id: it.id, top: y - it.h, bottom: y + it.d });
    }
    lastD = it.d;
  }
  // the footnotes of the lines on this page, at its foot: box 255 is the page goal tall (\vsize less the
  // insertions), then \skip\footins, \footnoterule and each note straight after the one before (its
  // \footnotesep strut keeps them apart): together \textheight. On a ragged page that isn't full they stand
  // right under its last line
  const notes = items.flatMap(it => (it.t === 'box' ? it.notes ?? [] : []));
  // amsart's first page has the date as its first footnote: the notes come after its line
  const dated = C.ams && no === 1 && HEAD.date.w > 0;
  let dateY = TEXT.top + TEXT.height;
  if (notes.length) {
    const N = C.note, net = -N.rule.above + 0.4 + N.rule.below;
    // (the last note's depth hangs below \textheight, as a box's last depth does)
    const lastNote = notes[notes.length - 1].filter(x => x.t === 'box').pop() as Extract<V, { t: 'box' }> | undefined;
    let ny = TEXT.top + TEXT.height + (lastNote?.d ?? 0) - notes.reduce((a, n) => a + vHeight(n), 0);
    if (ragged && !fill) ny = Math.min(ny, y + lastD - (flat ? Math.min(lastD, C.maxdepth) : 0) + N.skip.w + Math.min(r, 0) * N.skip.sh + net);
    if (dated) dateY = ny - 0.3 * C.fnBs;
    else {
      ny -= net;
      draws.push({ k: 'rule', x: TEXT.left, y: ny - N.rule.above, w: N.rule.w, h: 0.4 });
      ny += net;
    }
    for (const n of notes) {
      let first = true, nd = 0;
      for (const x of n) {
        if (x.t === 'glue') { ny += x.w; continue; }
        if (x.t !== 'box') continue;
        ny += (first ? 0 : nd) + x.h;
        first = false;
        for (const d of x.draws) draws.push({ ...d, x: d.x + TEXT.left, y: d.y + ny } as Draw);
        nd = x.d;
      }
      ny += nd;
    }
  }
  const s = String(no), foot = TEXT.top + TEXT.height + TEXT.footskip;
  if (C.ams && no === 1) {
    // amsart's first page: the number in \scriptsize at the foot, the date as a footnote at the bottom of the
    // text (\footnoterule 5pc wide; the note's line is a \footnotesize strut, \footnotesep from its top)
    if (HEAD.own) draws.push({ k: 'text', x: TEXT.left + (TEXT.width - measure(F.script, s).w) / 2, y: foot, s, face: F.script });
    if (HEAD.date.w) {
      const y = dateY, x0 = TEXT.left + C.parindent;
      const lab = measure(F.fnit, 'Date'), ic = italicCorrection(F.fnit, 'e'), colon = measure(F.fn, ':').w;
      const x1 = x0 + lab.w + ic + colon + dimen(F.fn, 'SPACE');
      draws.push(
        { k: 'rule', x: TEXT.left, y: y - 0.7 * C.fnBs - (11 - C.fnsep) - 0.4, w: 60, h: 0.4 },
        { k: 'text', x: x0, y, s: 'Date', face: F.fnit },
        { k: 'text', x: x0 + lab.w + ic, y, s: ':', face: F.fn },
        ...HEAD.date.draws.map((d): Draw => ({ ...d, x: d.x + x1, y: d.y + y } as Draw)),
      );
    }
  } else if (HEAD.own) {
    // later pages (amsart is two-sided): the running head in \scriptsize capitals, the authors on even
    // pages with the number at the left, the title on odd ones with the number at the right
    const y = TEXT.top - TEXT.headsep, even = no % 2 === 0;
    const t = even && HEAD.author.w ? HEAD.author : HEAD.title;
    for (const d of t.draws) draws.push({ ...d, x: d.x + TEXT.left + (TEXT.width - t.w) / 2, y } as Draw);
    draws.push({ k: 'text', x: TEXT.left + (even ? 0 : TEXT.width - measure(F.script, s).w), y, s, face: F.script });
  }
  return { draws, blocks };
}

/** the size the page's maths must be measured at for a class (render.ts setPaperPt): the type size and
 *  the class's \baselineskip there, which an array's rows follow */
export const mathSize = (cls: PaperClass, preamble = ''): [PaperClass['pt'], number] => [cls.pt, (cls.cls === 'amsart' ? AMS_SIZES : ARTICLE_SIZES)[cls.pt].bs * leading(preamble, cls.pt).k];
