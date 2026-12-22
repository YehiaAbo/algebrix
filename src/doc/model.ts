// The page: what a document is, as data. Pure (no DOM, no engine), so it is unit tested and the
// page's look and Algebrix can both change without touching it.
//
// A document is a flat list of blocks: paragraphs (runs of words, bold or italic, and inline maths),
// headings, maths blocks (a line you typed, plus the lines you kept from working on it in
// Algebrix, each with the move that made it), and box heads (Theorem, Definition, Example…). A
// block inside a box carries the box's id; a block in a list carries the list kind. Flat keeps the
// editor simple (one block after another) and maps straight onto LaTeX environments.
// Maths is stored as LaTeX, the one format both sides speak.
import { AND, headRuns } from './front';

/** href: the words are a link */
/** f: typewriter (\texttt, \verb, \url), small capitals (\textsc), sans serif (\textsf) or slanted (\textsl) */
export type FontTag = 'tt' | 'sc' | 'sf' | 'sl';
/** LaTeX's sizes for words, \tiny to \Huge (\normalsize is no size) */
export const SIZES = ['tiny', 'scriptsize', 'footnotesize', 'small', 'normalsize', 'large', 'Large', 'LARGE', 'huge', 'Huge'] as const;
export type TextSize = Exclude<(typeof SIZES)[number], 'normalsize'>;
/** gap: the room under a line it ends by hand (\\[2pt]), or how wide its space is (\hspace{1cm}; * first: \hspace*).
 *  sw: its marks were switched on ({\em words}): no room after its last letter, which \emph{words} leaves */
export interface TextRun { t: 'text'; s: string; b?: true; i?: true; u?: true; f?: FontTag; href?: string; gap?: string; sw?: true; size?: TextSize }
/** a formula; src: what was typed for it on the paper (plain keys, read as maths by doc/auto.ts), so typing on after it goes on writing it */
export interface MathRun { t: 'math'; latex: string; src?: string; size?: TextSize }
/** a reference to a numbered thing by its label: drawn as its number, (3) or Theorem 2 */
/** bare: \ref written with no word before it (Theorems \ref{a} and \ref{b}): the page shows the number alone */
export interface RefRun { t: 'ref'; to: string; bare?: true }
/** what a reference shows: Theorem 2, (3), or the number alone for a bare \ref (2, 3) */
export const refText = (text: string, bare?: boolean) => (bare ? text.replace(/^[^\d(]*\(?|\)$/g, '') || text : text);
/** a footnote: its mark where it stands, its words (and maths) at the foot of the page */
export interface NoteRun { t: 'note'; runs: Run[] }
export type Run = TextRun | MathRun | RefRun | NoteRun;

/** a kept line of a derivation: the maths and the move that made it (or the note beside it) */
/** hide: left out of the paper by hand; minor: a tidying step (simplify, arrange), left out in Key */
/** live: the line the stage is on now, drawn under the kept ones on the paper (never saved) */
/** off, label, tag: a row's own number in a display numbered row by row (align) */
export interface Line { latex: string; rule: string; hide?: true; minor?: true; live?: true; off?: true; label?: string; tag?: string }

interface Common {
  id: string;
  /** the box (its head's id) this block is inside */
  box?: string;
  /** a bulleted or numbered list item; label is a fixed label like (a); depth: a list inside a list (2, 3, 4) */
  list?: 'ul' | 'ol' | 'dl' | 'bib';
  label?: string;
  /** a \bibitem (list 'bib'): its key, and the widest label the bibliography is set for ({99}) */
  bib?: { key: string; widest: string };
  depth?: 2 | 3 | 4;
  /** what was written above it to steer the page, as it came (\bigskip, \vspace{1cm}, \newpage): the room or the page it makes */
  above?: string;
  /** a blank line stood before it where the page writes none: it doesn't go on from the paragraph above
   *  (words after a display, a display or a list after words) */
  apart?: true;
  /** in the item of a list above it, this deep, and no item itself: an item's second paragraph, its display */
  within?: number;
  /** in a \begin{quote} (or quotation), in from both sides */
  quote?: 'quote' | 'quotation';
}
/** center: set as \begin{center} sets it (each line centred), or as flushleft and flushright do */
/** flush: its first line starts at the margin (\noindent); qed: \qedhere, the proof's □ on this paragraph's last line (its proof ends in a list) */
/** size: the paragraph ended in it, so its lines are that size's distance apart ({\Large … \par}) */
export type PBlock = Common & { k: 'p'; runs: Run[]; center?: true | 'left' | 'right'; flush?: true; qed?: true; size?: TextSize };
/** star: \section* (no number); label: what \ref{…} to it says */
/** level 3: \paragraph, a bold head run into its paragraph; app: the first section after \appendix (A, B, …) */
export type HBlock = Common & { k: 'h'; text: string; level?: 1 | 2 | 3; star?: true; app?: true; /** its words as the file styles them, when it does (front.ts headRuns) */ src?: Run[] };
/** work: the equation on the stage these lines are tied to; from: the line it started from, as Algebrix wrote it */
/** since: how many lines it had when the work began: the ones after them were kept from it. row: the line
 *  worked on, when it isn't the first; of: the formula of a sentence it was opened from (its block, which
 *  formula there, and what it said), so a change there reaches the work */
/** num: it carries a number, (1), and label is how references name it */
/** show: which kept lines the paper shows: every one (by default), the key moves, or only the final line */
/** long: an align of one row, or a split in an equation: never the smaller room above and below that a short line before gives */
/** rule: what a file has written beside the first row (a line's own is on it) */
/** edit: (only while drawn, never saved) the row being written, set whole so the caret can stand anywhere in it */
export type MBlock = Common & { k: 'math'; latex: string; rule?: string; lines: Line[]; work?: string; from?: string; since?: number; row?: number; of?: { id: string; n: number; was: string }; num?: true; label?: string; show?: 'key' | 'final'; edit?: number; cap?: Run[]; capBelow?: true; tag?: string; each?: true; off?: true; long?: true };
/** the head of a box: Theorem (its title), Definition, Example, Exercise, Proof… */
export type BoxBlock = Common & { k: 'box'; kind: string; title: string; label?: string };
/** a figure: the picture (a data URL; empty when a .tex named a file the page doesn't have), the file
 *  name it goes out as, its width as a share of the line, and its caption */
/** w: share of the text width; opts: \includegraphics's options as written (width=4in,height=3.5in), its
 *  size on the paper and out again; ar: the picture's height over its width, once it is known */
/** tex: a drawing in LaTeX (a TikZ picture), kept as written and written out as it came in: a plot is drawn
 *  (tex/plot.ts), any other has its place shown; bare: one that stood on its own, not in a figure (no number,
 *  no figure around it); of: a picture of the graph, the work it is from and what it shows */
export type ImgBlock = Common & { k: 'img'; src: string; file: string; w: number; caption: Run[]; label?: string; opts?: string; ar?: number; tex?: string; bare?: true; of?: string };
/** a \rule as long as the line (or a part of it), in points; the text block of article where nobody says how wide the line is */
export const ruleInPt = (latex: string, width = 345) =>
  latex.includes('\\rule') ? latex.replace(/([\d.]*)\s*\\(?:text|line|column)width\b/g, (_, n: string) => `${Number(n || 1) * width}pt`) : latex;
/** a TeX length in pt (4in, 3.5cm, .5\textwidth with the text width given), or null */
export function texLength(s: string, textwidth: number): number | null {
  const m = /^\s*([\d.]*)\s*(in|cm|mm|pt|bp|pc|em|ex|\\(?:textwidth|linewidth|columnwidth|hsize))\s*$/.exec(s);
  if (!m) return null;
  const n = m[1] === '' ? 1 : Number(m[1]);
  const u: Record<string, number> = { in: 72.27, cm: 28.4528, mm: 2.84528, pt: 1, bp: 1.00375, pc: 12, em: 10, ex: 4.3 };
  return n * (u[m[2]] ?? textwidth);
}
/** the size \includegraphics gives a picture: its options, its own shape, else its share of the text width */
export function pictureSize(b: ImgBlock, textwidth: number): { w: number; h: number } {
  const opt = (k: string) => { const m = new RegExp(`(?:^|,)\\s*${k}\\s*=\\s*([^,]+)`).exec(b.opts ?? ''); return m ? texLength(m[1], textwidth) : null; };
  const scale = Number(/(?:^|,)\s*scale\s*=\s*([\d.]+)/.exec(b.opts ?? '')?.[1] ?? NaN);
  let w = opt('width'), h = opt('height');
  const ar = b.ar ?? 0.62;
  if (w === null && h === null) { w = Number.isFinite(scale) && b.ar ? Math.min(textwidth, scale * 400) : b.w * textwidth; h = w * ar; }
  else if (w === null) w = h! / ar;
  else if (h === null) h = w * ar;
  // (keepaspectratio: the largest that fits both)
  if (/keepaspectratio/.test(b.opts ?? '') && b.ar) { const s = Math.min(w!, h! / ar); w = s; h = s * ar; }
  return { w: w!, h: h! };
}
export type Block = PBlock | HBlock | MBlock | BoxBlock | ImgBlock;

/** the class a paper is set in: LaTeX's article (Overleaf's default, 10pt) or the AMS's amsart, at 10, 11 or 12pt */
export interface PaperClass { cls: 'article' | 'amsart'; pt: 10 | 11 | 12 }
export const DEFAULT_CLASS: PaperClass = { cls: 'article', pt: 10 };
/** untitled: a file with no \maketitle, so nothing stands over its text */
export interface Doc { v: 1; title: string; blocks: Block[]; preamble?: string; author?: string; date?: string; paper?: PaperClass; untitled?: true }
/** the title, author and date are set over the text (\maketitle; a preamble with no \title has none to set) */
export const titled = (d: Doc) => !d.untitled && (!d.preamble || /\\title\s*(?:\[[^\]]*\]\s*)?\{/.test(d.preamble));

let n = 0;
export const blockId = () => `b${Date.now().toString(36)}${(n++).toString(36)}`;

export const newDoc = (): Doc => ({ v: 1, title: 'Untitled', blocks: [{ id: blockId(), k: 'p', runs: [] }] });

/** the boxes a page offers, in the order the menus list them, and the name each is shown with */
export const BOXES: { kind: string; name: string; numbered: boolean }[] = [
  { kind: 'theorem', name: 'Theorem', numbered: true },
  { kind: 'definition', name: 'Definition', numbered: true },
  { kind: 'lemma', name: 'Lemma', numbered: true },
  { kind: 'corollary', name: 'Corollary', numbered: true },
  { kind: 'example', name: 'Example', numbered: true },
  { kind: 'exercise', name: 'Exercise', numbered: true },
  { kind: 'remark', name: 'Remark', numbered: false },
  { kind: 'proof', name: 'Proof', numbered: false },
];
/** the theorem kinds a preamble declares: \newtheorem{defi}{Definition} is shown "Definition", a starred one
 *  carries no number, and each has its \theoremstyle (plain: italic words; definition, remark: upright) */
let THM = new Map<string, { name: string; star: boolean; style: string }>(), thmFor = '';
export function theoremsOf(pre = '') {
  if (pre === thmFor) return THM;
  thmFor = pre;
  THM = new Map();
  let style = 'plain';
  for (const m of pre.replace(/(?<!\\)%.*$/gm, '').matchAll(/\\theoremstyle\s*\{([^}]*)\}|\\(?:newtheorem|spnewtheorem)(\*?)\s*\{([^}]+)\}\s*(?:\[[^\]]*\]\s*)?\{([^}]*)\}/g)) {
    if (m[1] !== undefined) { style = m[1].trim(); continue; }
    THM.set(m[3].trim(), { name: m[4].trim().replace(/\\[a-zA-Z]+\s*|[{}]/g, ''), star: m[2] === '*', style });
  }
  return THM;
}
/** a box kind as it is shown: as the preamble names it, a known one by its name, any other (exer, ex) as it reads */
export const boxName = (kind: string) => THM.get(kind)?.name || (BOXES.find(b => b.kind === kind)?.name ?? ({ ex: 'Example', exer: 'Exercise', thm: 'Theorem', defn: 'Definition', def: 'Definition', lem: 'Lemma', cor: 'Corollary', prop: 'Proposition', proposition: 'Proposition' } as Record<string, string>)[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1));
export const boxNumbered = (kind: string) => (THM.has(kind) ? !THM.get(kind)!.star : !/^(proof|remark|abstract|verbatim|quote|quotation)$/.test(kind.replace(/\*$/, '')) && !kind.endsWith('*'));
/** a theorem's words in italic (its style plain), not upright (definition, remark) */
export const italicKind = (kind: string) => (THM.has(kind) ? THM.get(kind)!.style === 'plain' : kind === 'theorem' || kind === 'lemma' || kind === 'corollary');
/** \theoremstyle{remark}: its head in italics, less room around it */
export const remarkKind = (kind: string) => (THM.has(kind) ? THM.get(kind)!.style === 'remark' : kind === 'remark');

/** what a label (or '#'+id, for one with no label yet) is called on the page: (3), Theorem 2, Figure 1 */
export interface Numbered { text: string; kind: 'eq' | 'box' | 'fig' | 'sec' | 'tab'; id: string }
/** a \tag as the page shows it: (⋆) for \tag{$\star$} */
const TAG_SYM: Record<string, string> = { star: '⋆', ast: '∗', dagger: '†', ddagger: '‡', S: '§', P: '¶', prime: '′', natural: '♮', sharp: '♯', flat: '♭' };
const tagText = (t: string) => t.replace(/\$/g, '').replace(/\\([a-zA-Z]+)\s*/g, (x, c: string) => TAG_SYM[c] ?? x).replace(/[{}]/g, '');
export function numbering(blocks: Block[], pre = ''): Map<string, Numbered> {
  const m = new Map<string, Numbered>();
  theoremsOf(pre);
  // the counters the preamble sets up: \newtheorem{lemma}[theorem]{Lemma} counts with theorem;
  // \newtheorem{theorem}{Theorem}[section] is numbered 1.1, 1.2 in each section; \numberwithin{equation}{section}
  // the same for equations. A page with none: its boxes count together, 1, 2, 3
  const share = new Map<string, string>(), within = new Set<string>();
  for (const d of pre.matchAll(/\\newtheorem\s*\{([^}]+)\}\s*(?:\[([^\]]+)\])?\s*\{[^}]*\}\s*(?:\[([^\]]+)\])?/g)) {
    share.set(d[1].trim(), (d[2] ?? d[1]).trim());
    if (d[3]?.trim() === 'section') within.add(d[1].trim());
  }
  const eqWithin = /\\numberwithin\s*\{equation\}\s*\{section\}/.test(pre);
  const count = new Map<string, number>();
  const next = (c: string) => { const n = (count.get(c) ?? 0) + 1; count.set(c, n); return n; };
  let sec = 0, sub = 0, fig = 0, tab = 0, app = false;
  for (const b of blocks) {
    let n: Numbered | null = null;
    if (b.k === 'h' && b.app) { app = true; sec = 0; }
    if (b.k === 'h' && !b.star && b.level !== 3) {
      if (b.level === 2) sub++; else { sec++; sub = 0; for (const c of [...count.keys()]) if (within.has(c) || (c === 'eq' && eqWithin)) count.delete(c); }
      const s = app ? String.fromCharCode(64 + sec) : `${sec}`;
      n = { text: b.level === 2 ? `${s}.${sub}` : s, kind: 'sec', id: b.id };
    } else if (b.k === 'math' && b.cap) n = { text: `Table ${++tab}`, kind: 'tab', id: b.id };
    else if (b.k === 'math' && b.num && b.each) {
      // align: each row its own number (or its \tag), none on a \nonumber row; #id:k is row k's
      [{ off: b.off, label: b.label, tag: b.tag }, ...b.lines].forEach((r, k) => {
        if (r.off) return;
        const t: Numbered = { text: r.tag ? `(${tagText(r.tag)})` : `(${eqWithin && sec ? `${sec}.` : ''}${next('eq')})`, kind: 'eq', id: b.id };
        m.set(`#${b.id}:${k}`, t);
        if (k && r.label) m.set(r.label, t);
        n ??= t;
      });
    } else if (b.k === 'math' && b.num && b.tag) n = { text: `(${tagText(b.tag)})`, kind: 'eq', id: b.id };
    else if (b.k === 'math' && b.num) n = { text: `(${eqWithin && sec ? `${sec}.` : ''}${next('eq')})`, kind: 'eq', id: b.id };
    else if (b.k === 'box' && boxNumbered(b.kind)) {
      const c = share.get(b.kind) ?? (share.size ? b.kind : 'box');
      n = { text: `${boxName(b.kind)} ${within.has(c) && sec ? `${sec}.` : ''}${next(c)}`, kind: 'box', id: b.id };
    } else if (b.k === 'img' && !b.bare) n = { text: `Figure ${++fig}`, kind: 'fig', id: b.id };
    if (!n) continue;
    m.set('#' + b.id, n);
    if ((b.k === 'math' || b.k === 'box' || b.k === 'img' || b.k === 'h') && b.label) m.set(b.label, n);
  }
  return m;
}
/** the next free label of a kind: eq1, eq2… (thm, fig) */
export function newLabel(blocks: Block[], kind: string): string {
  let max = 0;
  for (const b of blocks) { const m = new RegExp(`^${kind}(\\d+)$`).exec((b as { label?: string }).label ?? ''); if (m) max = Math.max(max, Number(m[1])); }
  return `${kind}${max + 1}`;
}

/** a document read back from storage; anything unreadable is a fresh one */
export function readDoc(json: string | null): Doc {
  if (!json) return newDoc();
  try {
    const d = JSON.parse(json);
    if (d?.v !== 1 || !Array.isArray(d.blocks) || !d.blocks.length) return newDoc();
    return d as Doc;
  } catch { return newDoc(); }
}

/** neighbouring text runs with the same marks joined, empty ones dropped */
/** two pieces of text that read as one: the same marks */
export const sameMarks = (a: TextRun, b: TextRun) => !!a.b === !!b.b && !!a.i === !!b.i && !!a.u === !!b.u && a.f === b.f && a.href === b.href && a.gap === b.gap && a.sw === b.sw && a.size === b.size;
export function tidyRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (r.t === 'text' && !r.s) continue;
    const last = out[out.length - 1];
    if (r.t === 'text' && last?.t === 'text' && sameMarks(last, r)) last.s += r.s;
    else out.push({ ...r });
  }
  return out;
}

/* ---------- LaTeX out ---------- */

/** a line ended by hand inside a paragraph (\\), as a character of its words */
export const BREAK = '\u2028';
/** the spaces of words that are not a plain one, each a character too: ~ (no line ends there), \ (as wide after
 *  a full stop as anywhere), \quad (or, with its run's gap, \hspace), \, and \hfill, empty or filled with a rule
 *  (\hrulefill) or dots (\dotfill) */
export const TIE = '\u00a0', CTRL = '\u2005', QUAD = '\u2003', THIN = '\u2009', FILL = '\u2001', RULED = '\u2006', DOTTED = '\u2008';

const TEXT_ESC: Record<string, string> = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '%': '\\%', '#': '\\#', '_': '\\_', '^': '\\^{}', '~': '\\~{}', [BREAK]: '\\\\\n', [TIE]: '~', [CTRL]: '\\ ', [QUAD]: '\\quad ', [THIN]: '\\,', [FILL]: '\\hfill ', [RULED]: '\\hrulefill ', [DOTTED]: '\\dotfill ' };
/** a \rule on its own in a line of words, kept as a formula (what it draws is the same) and written out bare */
const RULE = /^\\rule\s*(?:\[[^\]]*\])?\s*\{[^{}]*\}\s*\{[^{}]*\}$/;
// what a move's name may hold that plain LaTeX text can't take (pdflatex stops at −): as maths
const TEXT_MATH: Record<string, string> = { '−': '-', '·': '$\\cdot$', '×': '$\\times$', '÷': '$\\div$', '±': '$\\pm$', '≠': '$\\neq$', '≤': '$\\le$', '≥': '$\\ge$', '→': '$\\to$', '∞': '$\\infty$', '√': '$\\surd$', '∫': '$\\int$', 'Σ': '$\\Sigma$', '∏': '$\\prod$', '∂': '$\\partial$', '∇': '$\\nabla$', 'π': '$\\pi$', 'θ': '$\\theta$', 'α': '$\\alpha$', 'β': '$\\beta$', 'λ': '$\\lambda$', '′': "'", '⋯': '$\\cdots$', '…': '\\dots{}', '⁻¹': '$^{-1}$', '²': '$^2$', '³': '$^3$', 'ⁿ': '$^n$', '₀': '$_0$', '₁': '$_1$', '₂': '$_2$', '⇔': '$\\Leftrightarrow$', '⇒': '$\\Rightarrow$' };
/** a title's words with its $…$ maths kept as maths (a heading, a theorem's note) */
export const texTitle = (s: string) => s.split(/(\$[^$]*\$)/).map((p, k) => (k % 2 ? p : texText(p))).join('');
export const texText = (s: string) => s.replace(/[\\{}$&%#_^~\u2028\u00a0\u2005\u2003\u2009\u2001\u2006\u2008]/g, c => TEXT_ESC[c]).replace(/⁻¹|[−·×÷±≠≤≥→∞√∫Σ∏∂∇πθαβλ′⋯…²³ⁿ₀₁₂⇔⇒]/g, c => TEXT_MATH[c]);

/** lines kept from work on the stage (set as a book sets them: = the rest under the same left side),
 *  not rows written by hand or read from a file (set as they were written) */
export const kept = (b: MBlock) => !!(b.work || b.from || b.lines.some(l => l.minor || l.hide || l.live));

/** the first = (or ≤ ≥ < >) not inside braces: where a line of a derivation lines up */
export function relAt(latex: string): number {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    const c = latex[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0) {
      if (c === '=' || c === '<' || c === '>') return i;
      if (c === '\\' && /^\\(?:le|ge|leq|geq|ne|neq)(?![a-zA-Z])/.test(latex.slice(i))) return i;
    }
  }
  return -1;
}

/** the side before the relation, when there is one: what a line of a derivation may leave out */
export function lhsOf(latex: string): string {
  const at = relAt(latex);
  return at > 0 ? latex.slice(0, at).trim() : '';
}

/** the lines (indexes into lines) the paper shows: a line hidden by hand never; in Key the tidying
 *  steps neither; in Final only the last. The last line always shows: it is where the work got to */
export function shownLines(b: Pick<MBlock, 'lines' | 'show'>): number[] {
  const n = b.lines.length;
  if (!n) return [];
  // (under the stage's live line, the last kept line is still the last)
  const last = (i: number) => i === n - 1 || (i === n - 2 && !!b.lines[n - 1].live);
  return b.lines.map((_, i) => i).filter(i => last(i) || (b.show !== 'final' && !b.lines[i].hide && !(b.show === 'key' && b.lines[i].minor)));
}

/** a row of a derivation in full: one that starts at = takes the left side of the nearest row above
 *  that has one (what a book means by writing only = the rest) */
export function fullRow(rows: string[], k: number): string {
  if (relAt(rows[k].trim()) !== 0) return rows[k];
  for (let j = k - 1; j >= 0; j--) { const l = lhsOf(rows[j]); if (l) return `${l}${rows[k].trim()}`; }
  return rows[k];
}

/** the rows of a derivation as a book sets them: a row whose left side is the row above's says only
 *  "= the rest", lined up under the = above it */
export function bareRows(rows: string[]): boolean[] {
  return rows.map((r, i) => i > 0 && !!lhsOf(r) && lhsOf(r) === lhsOf(rows[i - 1]));
}

/** one line of an align*: lined up at its relation, the move that made it on the right */
function alignLine(latex: string, rule?: string, bare = false): string {
  const at = relAt(latex);
  const lhs = bare || at < 0 ? '' : latex.slice(0, at).trim();
  const body = at < 0 ? `&${latex}` : `${lhs ? lhs + ' ' : ''}&${latex.slice(at)}`;
  return rule ? `${body} && \\text{${texTitle(rule)}}` : body;
}

/** a switch over some words: {\Large words} (a space it starts with is no part of the command: \Large{} words) */
const group = (sw: string, s: string) => `{${sw}${/^\s/.test(s) ? '{}' : ' '}${s}}`;
const SWITCHED: Record<FontTag, string> = { tt: '\\ttfamily', sc: '\\scshape', sf: '\\sffamily', sl: '\\slshape' };

/** refs: what each label is, so a reference to a box says Theorem~\ref and one to an equation \eqref */
export function runsLatex(runs: Run[], refs?: Map<string, Numbered>, size?: TextSize): string {
  // words of one size go in one group
  const sizeOf = (r: Run) => (r.t === 'text' || r.t === 'math' ? r.size : size);
  const k = runs.findIndex(r => sizeOf(r) !== size);
  if (k >= 0) {
    const s = sizeOf(runs[k]);
    let e = k;
    while (e < runs.length && sizeOf(runs[e]) === s) e++;
    return runsLatex(runs.slice(0, k), refs, size) + group(`\\${s ?? 'normalsize'}`, runsLatex(runs.slice(k, e), refs, s)) + runsLatex(runs.slice(e), refs, size);
  }
  // so do words in one face switched on, with the maths among them: {\em so $x$ is}
  const j = runs.findIndex(r => r.t === 'text' && r.sw && !!(r.f || r.i || r.b));
  if (j >= 0) {
    const r = runs[j] as TextRun, face = (x: TextRun): TextRun => { const { b: _b, i: _i, f: _f, sw: _s, ...rest } = x; return rest; };
    let e = j + 1;
    for (let q = e; q < runs.length; q++) { const x = runs[q]; if (x.t === 'text') { if (x.b !== r.b || x.i !== r.i || x.f !== r.f || x.sw !== r.sw) break; e = q + 1; } else if (x.t !== 'math') break; }
    const inside = runs.slice(j, e).map(x => (x.t === 'text' ? face(x) : x));
    return runsLatex(runs.slice(0, j), refs, size) + group(`${r.b ? '\\bfseries' : ''}${r.i ? '\\em' : ''}${r.f ? SWITCHED[r.f] : ''}`, runsLatex(inside, refs, size)) + runsLatex(runs.slice(e), refs, size);
  }
  // (a reference to a section is tied to the word before it, as books write it: Section~\ref{…})
  return runs.map((r, i) => {
    const next = runs[i + 1];
    if (r.t === 'text' && next?.t === 'ref' && refs?.get(next.to)?.kind === 'sec' && / $/.test(r.s) && !r.b && !r.i && !r.u && !r.f && !r.href) return texText(r.s.slice(0, -1)) + '~';
    // (an empty formula writes nothing: $$ would open a display)
    if (r.t === 'math') return RULE.test(r.latex) ? r.latex : r.latex.trim() ? `$${r.latex}$` : '';
    if (r.t === 'note') return `\\footnote{${runsLatex(r.runs, refs)}}`;
    if (r.t === 'ref') {
      if (r.to === '\\today') return `\\today${next?.t === 'text' && /^[\sa-zA-Z]/.test(next.s) ? '{}' : ''}`;
      if (r.to.includes('\\and')) return AND;
      const n = refs?.get(r.to);
      if (r.bare) return `\\ref{${r.to}}`;
      if (n?.kind === 'eq') return `\\eqref{${r.to}}`;
      return n && n.kind !== 'sec' ? `${n.text.replace(/ [\d.]+$/, '')}~\\ref{${r.to}}` : `\\ref{${r.to}}`;
    }
    // (a \url: its address, as written)
    if (r.href && r.f === 'tt' && r.s === r.href && !r.b && !r.i && !r.u) return `\\url{${r.href.replace(/[%#]/g, c => '\\' + c)}}`;
    let s = texText(r.s);
    if (r.gap) s = r.s === BREAK ? `\\\\[${r.gap}]\n` : `\\hspace${r.gap.startsWith('*') ? '*' : ''}{${r.gap.replace('*', '')}}`;
    if (r.f) s = `\\text${r.f}{${s}}`;
    if (r.i) s = `\\emph{${s}}`;
    if (r.b) s = `\\textbf{${s}}`;
    if (r.u) s = `\\underline{${s}}`;
    if (r.href) s = `\\href{${r.href.replace(/[%#_&]/g, c => '\\' + c)}}{${s}}`;
    return s;
  }).join('');
}

function parLatex(b: PBlock, refs?: Map<string, Numbered>): string {
  // (centred lines are paragraphs each: only those after the last \\ of another size end in this one)
  const other = b.center && b.size ? b.runs.reduce((n, r, i) => (r.t === 'text' && r.s.includes(BREAK) && r.size !== b.size ? i + 1 : n), 0) : 0;
  const own = runsLatex(b.runs.slice(other), refs, b.size) + (b.qed ? '\\qedhere' : '');
  const s = runsLatex(b.runs.slice(0, other), refs) + (b.size ? `{\\${b.size} ${own}\\par}` : own);
  const env = b.center && (b.center === true ? 'center' : `flush${b.center}`);
  return env ? `\\begin{${env}}\n${s}\n\\end{${env}}` : s;
}

export function blockLatex(b: Block, refs?: Map<string, Numbered>): string {
  if (b.k === 'h') return `${b.app ? '\\appendix\n' : ''}\\${b.level === 3 ? 'paragraph' : b.level === 2 ? 'subsection' : 'section'}${b.star ? '*' : ''}{${runsLatex(headRuns(b), refs)}}${b.label ? `\\label{${b.label}}` : ''}`;
  if (b.k === 'p') return parLatex(b, refs);
  if (b.k === 'box') return '';
  if (b.k === 'img') {
    const label = b.label ? `\\label{${b.label}}` : '';
    const cap = b.caption.length ? `\n  \\caption{${runsLatex(b.caption, refs)}}${label}` : label ? `\n  ${label}` : '';
    if (b.tex && b.bare) return b.tex;
    return `\\begin{figure}[h]\n  \\centering\n  ${b.tex ?? `\\includegraphics[${b.opts ?? `width=${+b.w.toFixed(2)}\\textwidth`}]{${b.file}}`}${cap}\n\\end{figure}`;
  }
  const label = (b.num && b.label ? `\\label{${b.label}}` : '') + (b.num && b.tag ? `\\tag{${b.tag}}` : '');
  // a table goes out as it came in, centred
  if (/^\\begin\{tabular\*?\}/.test(b.latex.trim())) {
    // a table with a caption is a float, numbered Table 1, its caption where it was written
    if (!b.cap) return `\\begin{center}\n${b.latex.trim()}\n\\end{center}`;
    const cap = `  \\caption{${runsLatex(b.cap, refs)}}${b.label ? `\\label{${b.label}}` : ''}`;
    return `\\begin{table}[htbp]\n  \\centering\n${b.capBelow ? '' : cap + '\n'}${b.latex.trim()}\n${b.capBelow ? cap + '\n' : ''}\\end{table}`;
  }
  if (!b.lines.length && (b.long || b.rule)) { const env = `align${b.num ? '' : '*'}`; return `\\begin{${env}}\n  ${alignLine(b.latex, b.rule)}${label}\n\\end{${env}}`; }
  if (!b.lines.length) return b.num ? `\\begin{equation}${label}\n  ${b.latex}\n\\end{equation}` : `\\[\n  ${b.latex}\n\\]`;
  // the lines the paper shows, each in full, then set as a book sets them (= the rest under the same left
  // side); rows written by hand (or read from a file) go out as they were written
  const every = [b.latex, ...b.lines.map(l => l.latex)], shown = shownLines(b);
  const lines = shown.map(i => ({ latex: kept(b) ? fullRow(every, i + 1) : every[i + 1], rule: b.show === 'final' ? '' : b.lines[i].rule }));
  const all = [b.latex, ...lines.map(l => l.latex)], bare = kept(b) ? bareRows(all) : all.map(() => false);
  const rows = [alignLine(b.latex, b.show === 'final' ? '' : b.rule), ...lines.map((l, i) => alignLine(l.latex, l.rule, bare[i + 1]))]
    // a row with no relation over one that starts at = is that row's left side: (x+1)^2 & then &= …
    .map((r, k) => (relAt(all[k]) < 0 && relAt((all[k + 1] ?? '').trim()) === 0 && r.startsWith('&') && !r.includes('&&') ? `${r.slice(1)} &` : r));
  // numbered row by row (align): each row its \label, \tag or \nonumber
  if (b.num && b.each) {
    const meta = [{ off: b.off, label: b.label, tag: b.tag }, ...shown.map(i => b.lines[i])];
    return `\\begin{align}\n  ${rows.map((r, k) => { const x = meta[k]; return r + (x.off ? ' \\nonumber' : `${x.label ? ` \\label{${x.label}}` : ''}${x.tag ? ` \\tag{${x.tag}}` : ''}`); }).join(' \\\\\n  ')}\n\\end{align}`;
  }
  const inside = b.long ? 'split' : 'aligned';
  // a numbered derivation carries one number, as a book numbers one display: aligned inside equation
  if (b.num) return `\\begin{equation}${label}\n\\begin{${inside}}\n  ${rows.join(' \\\\\n  ')}\n\\end{${inside}}\n\\end{equation}`;
  return `\\begin{align*}\n  ${rows.join(' \\\\\n  ')}\n\\end{align*}`;
}

/** how deep in the lists open above it blocks[i] stands when it is no item itself: as it was read, or a
 *  display between two items of a list, which is in the item above it (0: in none) */
export function withinList(blocks: Block[], i: number): number {
  const b = blocks[i];
  if (b.within || b.k !== 'math') return b.within ?? 0;
  const item = (x: Block | undefined) => (x?.k === 'p' && x.list && x.list !== 'bib' && x.box === b.box ? x : null);
  let j = i - 1, k = i + 1;
  while (j >= 0 && blocks[j].k === 'math' && !blocks[j].within) j--;
  while (k < blocks.length && blocks[k].k === 'math') k++;
  const before = item(blocks[j]), after = item(blocks[k]);
  if (!after || !(before || blocks[j]?.within)) return 0;
  const from = before ? before.depth ?? 1 : blocks[j].within!, to = after.depth ?? 1;
  return before && from === to && before.list !== after.list ? 0 : Math.min(from, to);
}

/** the end of an environment whose paragraph the words or the display after it go on with */
const AROUND = /\\end\{(?:enumerate|itemize|description|center|flushleft|flushright|quote|quotation|verbatim)\}$/;
/** the body: blocks in order, boxes as environments, runs of list items as itemize/enumerate */
export function bodyLatex(blocks: Block[], pre = ''): string {
  const refs = numbering(blocks, pre);
  const out: string[] = [];
  let box: { id: string; kind: string } | null = null;
  // the lists open, outermost first (an item one deeper opens a list inside the item above)
  const lists: ('ul' | 'ol' | 'dl' | 'bib')[] = [];
  const env = (l: 'ul' | 'ol' | 'dl' | 'bib') => (l === 'ol' ? 'enumerate' : l === 'dl' ? 'description' : l === 'bib' ? 'thebibliography' : 'itemize');
  const endList = (to = 0) => { while (lists.length > to) out.push(`\\end{${env(lists.pop()!)}}`); };
  let quote: Block['quote'];
  const endQuote = () => { if (quote) out.push(`\\end{${quote}}`); quote = undefined; };
  const endBox = () => { endList(); endQuote(); if (box) out.push(`\\end{${box.kind}}`); box = null; };
  for (const [at, b] of blocks.entries()) {
    if (box && b.box !== box.id) endBox();
    if (b.k === 'box') {
      endBox();
      if (b.above) out.push('\u0004' + b.above);
      box = { id: b.id, kind: b.kind };
      out.push(`${b.apart ? '\u0003' : ''}\\begin{${b.kind}}${b.title.trim() ? `[${texTitle(b.title.trim())}]` : ''}${b.label ? `\\label{${b.label}}` : ''}`);
      continue;
    }
    // verbatim: its lines as they are
    if (box?.kind === 'verbatim' && b.k === 'p') { out.push('\u0002' + b.runs.map(r => (r.t === 'text' ? r.s : '')).join('')); continue; }
    // (a display between two items of a list is in the item above it: the list stays open)
    const d = b.list ? b.depth ?? 1 : withinList(blocks, at);
    if (lists.length > d || (d && b.list && lists.length === d && lists[d - 1] !== b.list)) endList(d && b.list && lists[d - 1] !== b.list ? d - 1 : d);
    if (b.quote !== quote) endQuote();
    if (b.above) out.push('\u0004' + b.above);
    if (b.quote && !quote) { quote = b.quote; out.push(`${b.apart ? '\u0003' : ''}\\begin{${quote}}`); }
    const body = blockLatex(b, refs);
    if (b.list === 'bib') {
      // thebibliography writes its own heading (References): the one shown before it is that heading
      if (!lists.length) { const h = out[out.length - 1]; if (/^\\section\*\{(?:References|Bibliography)\}$/.test(h ?? '')) out.pop(); lists.push('bib'); out.push(`\\begin{thebibliography}{${b.bib?.widest ?? '9'}}`); }
      out.push(`\\bibitem${b.label ? `[${b.label}]` : ''}{${b.bib?.key ?? b.id}} ${body}`);
      continue;
    }
    if (b.list) {
      while (lists.length < d) { lists.push(b.list); out.push(`${b.apart ? '\u0003' : ''}\\begin{${env(b.list)}}`); }
      out.push(`\\item${b.label ? `[${b.label}]` : ''} ${body}`);
      continue;
    }
    // (centred lines one after another are paragraphs of one environment)
    const over = blocks[at - 1], end = /\n\\end\{(?:center|flushleft|flushright)\}$/;
    if (b.k === 'p' && b.center && !b.apart && !b.above && over?.k === 'p' && over.center === b.center && over.box === b.box && end.test(out[out.length - 1] ?? '')) {
      out.push(out.pop()!.replace(end, '\n') + body.slice(body.indexOf('\n')));
      continue;
    }
    if (body.trim()) out.push((b.apart ? '\u0003' : '') + (b.k === 'p' && b.flush ? '\\noindent ' : '') + body);
  }
  endBox();
  // as the page sets them: a display, a list, a quote or centred words belong to the paragraph before them
  // (no blank line, so no \parskip or \partopsep), and the text after a display goes on in the same
  // paragraph; \u0003 marks what stands apart, \u0004 the room asked for above a block
  const bare = (t: string) => t.replace(/^\u0003/, '');
  const starts = (t: string, re: RegExp) => re.test(bare(t));
  const display = (t: string) => starts(t, /^\\\[|^\\begin\{(?:equation|align\*?)\}/);
  const inner = (t: string) => starts(t, /^\\begin\{(?:enumerate|itemize|description|quote|quotation|verbatim|center|flushleft|flushright)\}/);
  const words = (t: string) => !starts(t, /^\\(?:begin|end|section|subsection|bibitem)\b/) && !display(t);
  let tex = '';
  out.forEach((s, i) => {
    const gap = (): string => {
      if (!i) return '';
      const up = out[i - 1][0] === '\u0004' && i > 1, prev = up ? out[i - 2] : out[i - 1];
      // (the room is joined to both where they are one paragraph)
      if (s[0] === '\u0004') { const n = out[i + 1] ?? ''; return words(prev) && (display(n) || inner(n)) && n[0] !== '\u0003' ? '\n' : '\n\n'; }
      // (nothing between a box's \begin and its first paragraph, or its last and \end: a blank line there
      // would set the head, "Proof.", as a paragraph of its own)
      if (s.startsWith('\\end{') || s.startsWith('\u0002')) return '\n';
      if (starts(prev, /^\\begin\{/) && !display(prev) && !prev.includes('\n')) return '\n';
      if (s[0] === '\u0003') return '\n\n';
      // (a display right after a list, a quote or centred lines starts no line of its own)
      if (display(s) && AROUND.test(prev)) return '\n';
      return ((display(s) || inner(s)) && (words(prev) || display(prev))) || (display(prev) && words(s)) ? '\n' : '\n\n';
    };
    const sep = gap(), prev = out[i - 1] ?? '';
    // (right after an environment, with no blank line, a paragraph isn't indented)
    if (s.startsWith('\\noindent ') && AROUND.test(prev)) tex += '\n' + s.slice(10);
    else tex += sep + s;
  });
  return tex.replace(/\n\n(\\(?:bib)?item|\\end\{(?:enumerate|itemize|description|thebibliography)\})/g, '\n$1').replace(/(\\begin\{(?:enumerate|itemize|description|thebibliography)\}(?:\{[^}]*\})?)\n\n/g, '$1\n').replace(/[\u0002-\u0004]/g, '');
}

/** the preamble the page is drawn from: the paper's class and size, amsmath, amssymb and amsthm with the
 *  page's theorem kinds; graphicx and hyperref only when there are pictures or links (as Overleaf's
 *  new project, letter paper and the class's own margins) */
export function defaultPreamble(d: Doc): string {
  const p = d.paper ?? DEFAULT_CLASS;
  const pkgs = ['\\usepackage{amsmath, amssymb, amsthm}'];
  if (d.blocks.some(b => b.k === 'img' && !b.tex)) pkgs.push('\\usepackage{graphicx}');
  if (hasLinks(d)) pkgs.push('\\usepackage{hyperref}');
  return `\\documentclass${p.pt === 10 ? '' : `[${p.pt}pt]`}{${p.cls}}
${pkgs.join('\n')}
${THEOREMS}
\\title{${frontTex(d.title === 'Untitled' ? '' : d.title)}}
\\author{${frontTex(d.author ?? '')}}
\\date{${frontTex(d.date ?? '')}}`;
}
/** the title, the authors or the date in LaTeX */
const frontTex = (s: string) => s.split(/(\\(?:and|today)\b)/).map((p, k) => (k % 2 ? p : texTitle(p))).join('');
const hasLinks = (d: Doc) => d.blocks.some(b => (b.k === 'p' ? b.runs : b.k === 'img' ? b.caption : []).some(r => r.t === 'text' && r.href));
const THEOREMS = `\\newtheorem{theorem}{Theorem}
\\newtheorem{lemma}[theorem]{Lemma}
\\newtheorem{corollary}[theorem]{Corollary}
\\theoremstyle{definition}
\\newtheorem{definition}[theorem]{Definition}
\\newtheorem{example}[theorem]{Example}
\\newtheorem{exercise}[theorem]{Exercise}
\\theoremstyle{remark}
\\newtheorem*{remark}{Remark}`;

/** the whole document as a .tex file that compiles as it is (Overleaf, pdflatex); a page opened from
 *  a .tex keeps that file's preamble, so its own commands and theorem styles still work */
export function docLatex(d: Doc, body: (tex: string) => string = s => s): string {
  let pre = d.preamble ?? defaultPreamble(d);
  const tex = bodyLatex(d.blocks, d.preamble);
  // the packages this page uses that the preamble doesn't load yet (its own, or the default one):
  // pictures, links, and mathtools for a diagram's side labels and hooked arrows
  const has = (pkg: string) => new RegExp(`\\\\usepackage(\\[[^\\]]*\\])?\\{[^}]*\\b${pkg}\\b`).test(pre);
  const needs: string[] = [];
  if (d.preamble && d.blocks.some(b => b.k === 'img' && !b.tex) && !has('graphicx')) needs.push('graphicx');
  if (d.preamble && hasLinks(d) && !has('hyperref')) needs.push('hyperref');
  if (/\\(?:mathllap|mathrlap|xhook(?:left|right)arrow|xmapsto)\b/.test(tex) && !has('mathtools')) needs.push('mathtools');
  // diagrams go out as written: tikz-cd's, and xy-pic's \xymatrix from a paper that had one
  if (tex.includes('\\begin{tikzcd}') && !has('tikz-cd')) needs.push('tikz-cd');
  if (/\\begin\{(?:semilog[xy]|loglog)?axis\}/.test(tex) && !has('pgfplots')) needs.push('pgfplots');
  else if (tex.includes('\\begin{tikzpicture}') && !has('tikz') && !has('pgfplots') && !has('tikz-cd')) needs.push('tikz');
  if (/\\xymatrix\b/.test(tex) && !/\\usepackage(\[[^\]]*\])?\{xy\}/.test(pre)) needs.push('[all]{xy');
  if (needs.length) pre += '\n' + needs.map(n => (n.startsWith('[') ? `\\usepackage${n}}` : `\\usepackage{${n}}`) + (n === 'pgfplots' ? '\n\\pgfplotsset{compat=1.18}' : '')).join('\n');
  // amsart sets its abstract with \maketitle: it is written before it
  const abs = /\\documentclass\s*(?:\[[^\]]*\])?\s*\{amsart\}/.test(pre) ? /\\begin\{abstract\}[\s\S]*?\\end\{abstract\}\n?/.exec(tex) : null;
  const rest = abs ? tex.slice(0, abs.index) + tex.slice(abs.index + abs[0].length) : tex;
  return `${pre}

\\begin{document}
${abs ? body(abs[0].trimEnd()) + '\n' : ''}${titled(d) ? '\\maketitle\n' : ''}
${body(rest)}

\\end{document}
`;
}

/** a block by its id, without walking a long book's blocks on every key: each id's place is kept, and
 *  checked before it is used (blocks are spliced in and out in place), found again when it moved */
const PLACE = new WeakMap<Block[], Map<string, number>>();
export function blockOf(doc: Doc, id: string | undefined): Block | undefined {
  if (id === undefined) return undefined;
  const bs = doc.blocks;
  let m = PLACE.get(bs);
  const i = m?.get(id);
  if (i !== undefined && bs[i]?.id === id) return bs[i];
  // (moved or new: the places are taken again; an id that isn't there costs one walk)
  m = new Map(); bs.forEach((b, k) => m!.set(b.id, k)); PLACE.set(bs, m);
  const k = m.get(id);
  return k === undefined ? undefined : bs[k];
}
