// The page as the paper itself: the document set by the TeX layout (tex/layout.ts) exactly as pdflatex
// sets it, and written on in place. A caret stands between letters of the typeset lines; keys change
// the document (edit.ts) and the pages are set again. Maths is written in place, in the same drawing
// as the set page: ` switches between words and maths, and the formula's tree (mathed/) takes the
// keys while the caret is in it. Nothing here decides a length: the layout does.
import { Doc, MBlock, PBlock, MathRun, DEFAULT_CLASS, blockId, kept, blockOf, numbering } from './model';
import type { Checked } from './port';
import { claims, Claim } from './steps';
import { layout, wants, mathSize, paperFont, forgetPages, Page, PAPER, TEXT, Draw, relayoutPar, relayoutPars } from './tex/layout';
import { measure } from './tex/metrics';
import { measurer, drawPage, patchPage, settle, setPaperPt, setPaperFont, setDocMacros, setMathRefs, fontsReady, mathHtml } from './tex/render';
import { stops, find, hit, vertical, lineEnd, Stop } from './tex/caret';
import { Pos, insert, insertMath, insertRef, linkRange, erase, split, step, start, end, normal, writable, runsOf, HEAD_IDS, isHead, shortcut, compare, ordered, eraseRange, styleRange, wordAt, rangeText, toFlat, fromFlat, insertRuns } from './edit';
import { MathEdit, marked } from './mathed/edit';
import { prefs } from '../ui/prefs';
/** the page moves as you write (Settings: Writing motion), and never when the system asks for less motion */
const motion = () => prefs.motion !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches;
import { parse, latex as latexOf } from './mathed/tree';
import { suggest, now, ends, Choice } from './mathed/words';
import { ownWords, readLatex, definitionsOf, takeDefs } from './latexin';
import katex from 'katex';
import { readCD, cdLatex, CD, Cell, Arrow, Kind } from './diagram';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

export interface PaperHost {
  doc(): Doc;
  /** the document changed (saved, and a step for undo) */
  changed(step?: boolean): void;
  /** Esc: keys go back to the stage */
  release(): void;
  /** the page's own undo (Ctrl+Z past the first key of a formula) */
  undo?(): void;
  operators: string;
  /** the caret moved (the toolbar shows what is under it) */
  moved?(): void;
  /** the pages were set again (how many there are may have changed) */
  drawn?(): void;
  /** the line the stage is on for a line of maths worked on there, if it is not one already kept */
  live?(id: string): { latex: string; rule: string } | null;
  /** Ctrl+K: the page asks for the address (the link there now, if any) */
  link?(href: string): void;
  /** @ typed: the page's picker of what can be referred to opens at the caret */
  refer?(): void;
  /** a key the page takes first (its picker's keys while it is open) */
  keyFirst?(e: KeyboardEvent): boolean;
  /** Ctrl+Enter on a formula: work on it on the stage (run -1: a line of maths; its row when it has several) */
  work?(id: string, run: number): void;
  /** the engine's word on a claim the paper makes (port.check): a rel b for every value, or line b
   *  says what line a says */
  check?(a: string, b: string, rel?: string): Checked;
}

/** a formula being written: the paragraph's run, or a whole line of maths (run -1); cmd: a \name
 *  being typed, not yet a command */
interface Writing {
  id: string; run: number; e: MathEdit; cmd: string | null;
  /** what the letters before the caret can become (the toolbar's chips), the one any other key takes */
  sug: { word: string; items: Choice[]; on: number } | null;
  /** \begin{ or \end{ typed: the letters going into w.cmd are an environment's name */
  env?: 'begin' | 'end';
  /** letters and caret where Esc kept the letters as typed: no chips there again */
  kept: string | null;
  /** the formula before each key (Ctrl+Z steps back one key at a time inside it), and the redos */
  undo: { root: string; caret: string }[];
  redo: { root: string; caret: string }[];
  /** a word that became maths at once (pi → π): the letters as they were, for ⌫ and the arrows */
  auto?: { root: string; caret: string; word: string; items: Choice[]; on: number } | null;
  /** ⌫ gave the letters back: they stay letters until a key that is not a letter */
  noAuto?: boolean;
  /** where the caret stood after a typed space (a d after it, behind an integral, is \,d) */
  gap?: string | null;
  /** a commutative diagram being written: the formula is one of its objects or labels */
  cd?: CdEdit;
  /** a line of maths with several rows: the row being written (0 is the first) */
  row?: number;
}

/** a line of maths whose rows are written on the paper (not one worked on on the stage, nor a diagram) */
const handRows = (b: MBlock) => !kept(b) && !b.show && !readCD(b.latex);
const rowOf = (b: MBlock, k: number) => (k ? b.lines[k - 1]?.latex ?? '' : b.latex);
function setRow(b: MBlock, k: number, latex: string) { if (k && b.lines[k - 1]) b.lines[k - 1].latex = latex; else b.latex = latex; }

const claimKey = (c: Claim) => `${c.rel ?? ''}\u0001${c.a}\u0001${c.b}`;
const RANK: Record<Checked['k'], number> = { unknown: 0, same: 1, gains: 2, loses: 3, wrong: 4 };
/** values as a reader writes them: x = 2, y = −1.5 */
function values(at?: Record<string, number>): string {
  const n = (v: number) => (Number.isInteger(v) ? String(v) : String(+v.toPrecision(3))).replace('-', '−');
  return Object.entries(at ?? {}).slice(0, 3).map(([k, v]) => `${k.length > 1 && !k.includes('_') ? k : k.replace(/_\{?(\w+)\}?/, (_, s: string) => s)} = ${n(v)}`).join(', ');
}
/** what a mark says (short, on the page) and its sentence (on hover) */
function said(c: Claim, v: Checked): { text: string; title: string } {
  // the values set as maths, as the paper sets them
  const tex = Object.entries(v.at ?? {}).slice(0, 3).map(([k, n]) => `${k} = ${Number.isInteger(n) ? n : +n.toPrecision(3)}`).join(',\\ ');
  const at = katex.renderToString(tex, { throwOnError: false });
  if (v.k === 'same') return { text: '✓', title: c.rel ? 'Algebrix checked this: the two sides agree at every value it tried.' : 'Algebrix checked this: it has the same solutions as the line above.' };
  const some = Object.keys(v.at ?? {}).length > 0;
  if (c.rel === '⇒') return { text: `doesn't follow: <i>${at}</i> solves the line above`, title: `${values(v.at)} solves the line above but not this one, so this line doesn't follow from it.` };
  if (c.rel) return { text: `${c.rel === '=' ? 'not equal' : 'false'}${some ? ` <i>at ${at}</i>` : ''}`, title: some ? `At ${values(v.at)} the two sides ${c.rel === '=' ? 'have different values' : `don't satisfy ${c.rel}`}.` : `The two sides ${c.rel === '=' ? 'are not equal' : `don't satisfy ${c.rel}`}.` };
  if (v.k === 'loses') return { text: `loses <i>${at}</i>`, title: `${values(v.at)} solves the line above but not this one: a solution was lost (divided by something that can be 0?).` };
  if (v.k === 'gains') return { text: `gains <i>${at}</i>`, title: `${values(v.at)} solves this line but not the one above: a solution came in (squared both sides, or multiplied by something that can be 0?).` };
  return { text: `doesn't follow: <i>${at}</i> solves the line above`, title: `${values(v.at)} solves the line above but not this one, and this one has solutions the line above doesn't.` };
}

/** a diagram's object (row r, column c), or a label of the k-th arrow out of it */
interface CdAt { r: number; c: number; k?: number; side?: 'above' | 'below' }
/** grab: the arrow Alt+arrows are drawing (its tip moves with each press, Alt let go puts it down) */
interface CdEdit { cd: CD; at: CdAt; grab?: { k: number } | null }

/** the looks an arrow can have, in the order ↑↓ goes through them (the menu above its label) */
const ARROWS: { kind: Kind; dash?: 'dashed'; look: string; name: string }[] = [
  { kind: 'to', look: '\\longrightarrow', name: 'map' }, { kind: 'hook', look: '\\hookrightarrow', name: 'into' },
  { kind: 'onto', look: '\\twoheadrightarrow', name: 'onto' }, { kind: 'tail', look: '\\rightarrowtail', name: 'mono' },
  { kind: 'maps', look: '\\longmapsto', name: 'maps to' }, { kind: 'to', dash: 'dashed', look: '\\dashrightarrow', name: 'dashed' },
  { kind: 'eq', look: '=\\!=', name: 'equal' }, { kind: 'imp', look: '\\Longrightarrow', name: '2-cell' },
  { kind: 'line', look: '\\rule[0.25em]{1.6em}{0.04em}', name: 'line' }, { kind: 'both', look: '\\longleftrightarrow', name: 'both' },
];
const arrowLook = (a: Arrow) => Math.max(0, ARROWS.findIndex(x => x.kind === a.kind && (x.dash ?? null) === (a.dash === 'dashed' ? 'dashed' : null)));
const emptyCell = (): Cell => ({ obj: '', arrows: [] });
/** the cell at r, c (rows and cells made up to it) */
function cellAt(cd: CD, r: number, c: number): Cell {
  while (cd.rows.length <= r) cd.rows.push([]);
  const row = cd.rows[r];
  while (row.length <= c) row.push(emptyCell());
  return row[c];
}
/** the object or label a drawn element of the diagram is */
function partAt(cd: CD, el?: HTMLElement | SVGElement | null): CdAt | null {
  if (!el) return null;
  const n = el.dataset.cell !== undefined ? Number(el.dataset.cell) : -1, an = el.dataset.arrow !== undefined ? Number(el.dataset.arrow) : -1;
  let i = 0, ai = 0, at: CdAt | null = null;
  cd.rows.forEach((row, r) => row.forEach((cell, c) => {
    if (i++ === n) at = { r, c };
    cell.arrows.forEach((_, k) => { if (ai++ === an) at = { r, c, k, side: el.dataset.side === 'below' ? 'below' : 'above' }; });
  }));
  return at;
}
const partOf = (cd: CD, at: CdAt) => { const cell = cellAt(cd, at.r, at.c); return at.k === undefined ? cell.obj : cell.arrows[at.k]?.[at.side ?? 'above'] ?? ''; };
function setPart(cd: CD, at: CdAt, latex: string) {
  const cell = cellAt(cd, at.r, at.c);
  if (at.k === undefined) cell.obj = latex; else if (cell.arrows[at.k]) cell.arrows[at.k][at.side ?? 'above'] = latex;
}
/** the cell's number as the page draws them (row after row), and the arrow's */
const cellNo = (cd: CD, at: CdAt) => cd.rows.slice(0, at.r).reduce((n, r) => n + r.length, 0) + at.c;
const arrowNo = (cd: CD, at: CdAt) => cd.rows.flatMap((row, i) => row.map((cell, j) => (i < at.r || (i === at.r && j < at.c) ? cell.arrows.length : 0))).reduce((a, b) => a + b, 0) + (at.k ?? 0);
/** rows and columns put in front (the arrows go from where they are: their ends move with them) */
function growTo(d: CdEdit, r: number, c: number) {
  const cd = d.cd;
  if (r < 0) { cd.rows.unshift(...Array.from({ length: -r }, (): Cell[] => [])); d.at.r -= r; }
  if (c < 0) { for (const row of cd.rows) row.unshift(...Array.from({ length: -c }, emptyCell)); d.at.c -= c; }
  cellAt(cd, Math.max(0, r), Math.max(0, c));
  // every row as long as the longest (an arrow may end anywhere in it)
  const C = Math.max(...cd.rows.map(x => x.length));
  for (let i = 0; i < cd.rows.length; i++) cellAt(cd, i, C - 1);
}
/** empty rows and columns at the edges that no arrow reaches go (what is kept is what was drawn) */
function trimCD(cd: CD) {
  const used = (r: number, c: number) => !!cd.rows[r]?.[c]?.obj.trim() || !!cd.rows[r]?.[c]?.arrows.length
    || cd.rows.some((row, i) => row.some((cell, j) => cell.arrows.some(a => i + a.dy === r && j + a.dx === c)));
  const C = () => Math.max(0, ...cd.rows.map(x => x.length));
  const rowUsed = (r: number) => Array.from({ length: C() }, (_, c) => used(r, c)).some(Boolean);
  const colUsed = (c: number) => cd.rows.some((_, r) => used(r, c));
  while (cd.rows.length > 1 && !rowUsed(cd.rows.length - 1)) cd.rows.pop();
  while (cd.rows.length > 1 && !rowUsed(0)) cd.rows.shift();
  while (C() > 1 && !colUsed(C() - 1)) for (const row of cd.rows) row.length = Math.min(row.length, C() - 1);
  while (C() > 1 && !colUsed(0)) for (const row of cd.rows) row.shift();
  // a row's empty cells at its end are not written
  for (let r = 0; r < cd.rows.length; r++) while (cd.rows[r].length > 1 && !used(r, cd.rows[r].length - 1)) cd.rows[r].pop();
}

/** what a drawing is, as a short string: two pages with the same strings look the same (a picture by its
 *  size and source length, not its whole data) */
const SIGS = new WeakMap<Page, string>();
function sigOf(d: Draw): string {
  const at = `${d.k}${d.x.toFixed(2)},${d.y.toFixed(2)}`;
  if (d.k === 'text') return `${at}${d.rise ?? ''}${d.face.name}${d.face.size}${d.id}${d.from}.${d.at}${d.href ?? ''}${d.live ? 'L' : ''}|${d.s}`;
  if (d.k === 'math') return `${at}${d.w.toFixed(2)}${d.id}${d.from}${d.display ? 'D' : ''}${d.live ? 'L' : ''}${d.part ? JSON.stringify(d.part) : ''}|${d.latex}`;
  if (d.k === 'img') return `${at}${d.w},${d.h}${d.id}${d.src.length}${d.src.slice(-32)}`;
  if (d.k === 'path') return `${at}${d.lw}${d.dash ?? ''}${d.under ?? ''}${d.id}|${d.d}`;
  return `${at}${d.w},${d.h}${'id' in d ? d.id : ''}${'part' in d ? d.part : ''}`;
}

/** where each word and formula of a page stands (from its own style: no layout read), by a key that
 *  stays the same when the page is set again: the block, the word and which time it comes */
function spots(page: HTMLElement): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>(), seen = new Map<string, number>();
  for (const el of page.children as HTMLCollectionOf<HTMLElement>) {
    const k = el.classList.contains('tx-m') ? `m${el.dataset.id}|${el.textContent}` : el.classList.contains('tx-t') ? `t${el.dataset.id}|${el.textContent}` : '';
    if (!k) continue;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    out.set(`${k}#${n}`, [parseFloat(el.style.left), parseFloat(el.style.top)]);
  }
  return out;
}
/** each word and formula that moved slides from its old place (SMOOTH); a page that changed wholesale
 *  (more than 400 pieces moving) is set at once */
function slide(page: HTMLElement, was: Map<string, [number, number]>, lines = false) {
  const now = spots(page), moves: [HTMLElement, number, number][] = [];
  const els = [...page.children as HTMLCollectionOf<HTMLElement>].filter(e => e.classList.contains('tx-m') || e.classList.contains('tx-t'));
  let i = 0;
  for (const [k, [x, y]] of now) {
    const el = els[i++], w = was.get(k);
    if (!w || !el) continue;
    const dx = w[0] - x, dy = w[1] - y;
    // (lines: only what changed lines slides; a word pushed along its line by a letter stands at once)
    if (lines ? Math.abs(dy) > 0.5 : Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) moves.push([el, dx, dy]);
  }
  if (moves.length > 400) return;
  for (const [el, dx, dy] of moves) el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.3,.6,.2,1)' });
}

export class Paper {
  readonly el: HTMLElement;
  private pagesEl: HTMLElement;
  private caretEl: HTMLElement;
  private input: HTMLTextAreaElement;
  private pages: Page[] = [];
  private all: Stop[] = [];
  private px = 1;
  pos: Pos | null = null;
  /** the column the caret keeps while it moves up and down */
  private goal: number | null = null;
  private writing: Writing | null = null;
  private ready = false;
  /** the other end of the selection (the caret is one end), or none */
  anchor: Pos | null = null;
  private selEl: HTMLElement;
  /** a derivation clicked: picked whole (outlined), the toolbar shows its steps and its work */
  picked: string | null = null;
  private pickEl: HTMLElement;
  /** the menu right above a formula being written: what the word before the caret can become */
  private sugEl: HTMLElement;
  private sugKey = '';
  private sugTimer = 0;
  /** maths measured once per formula and size, for the life of the paper */
  private measure = measurer();
  private primed = -1;
  private countWas = -1;
  private priming: { list: [string, boolean][]; done: number; el: HTMLElement } | null = null;
  private primeAsync(list: [string, boolean][]) {
    if (this.priming) { this.priming.list = list; this.priming.done = 0; return; }
    const el = document.createElement('div');
    el.className = 'tx-busy';
    el.innerHTML = '<span><b></b><i></i></span>';
    this.el.prepend(el);
    this.priming = { list, done: 0, el };
    const step = () => {
      const P = this.priming!, t0 = performance.now();
      while (P.done < P.list.length && performance.now() - t0 < 40) { this.measure.prime(P.list.slice(P.done, P.done + 150)); P.done += 150; }
      P.el.querySelector('b')!.textContent = `Setting the maths: ${Math.min(P.done, P.list.length).toLocaleString()} of ${P.list.length.toLocaleString()} formulas`;
      P.el.style.setProperty('--done', String(Math.min(1, P.done / P.list.length)));
      if (P.done < P.list.length) { setTimeout(step, 0); return; }
      P.el.remove();
      this.priming = null;
      this.primed = -1;
      this.draw();
    };
    step();
  }

  constructor(host: HTMLElement, private h: PaperHost) {
    this.el = document.createElement('div');
    this.el.className = 'tx-paper';
    this.pagesEl = document.createElement('div');
    this.pagesEl.className = 'tx-pages';
    this.caretEl = document.createElement('div');
    this.caretEl.className = 'tx-caret';
    this.caretEl.hidden = true;
    this.input = document.createElement('textarea');
    this.input.className = 'tx-input';
    this.input.setAttribute('aria-label', 'Write on the paper');
    this.input.spellcheck = false;
    this.selEl = document.createElement('div');
    this.selEl.className = 'tx-sel';
    this.pickEl = document.createElement('div');
    this.pickEl.className = 'tx-pick';
    this.pickEl.hidden = true;
    this.sugEl = document.createElement('div');
    this.sugEl.className = 'tx-sugs';
    this.sugEl.hidden = true;
    // a choice clicked: taken, and the keys stay on the paper
    this.sugEl.addEventListener('mousedown', e => {
      e.preventDefault();
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-i]');
      if (b) this.mathTake(Number(b.dataset.i));
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-k]');
      if (k) this.arrowTake(Number(k.dataset.k));
    });
    this.el.append(this.pagesEl, this.selEl, this.pickEl, this.caretEl, this.sugEl, this.input);
    host.append(this.el);
    this.input.addEventListener('keydown', e => { this.keyAt = performance.now(); this.key(e); });
    this.input.addEventListener('input', () => { const s = this.input.value; this.input.value = ''; if (s && (this.pos || this.writing)) this.type(s); });
    this.input.addEventListener('blur', () => { this.caretEl.hidden = true; this.cdDrop(); });
    this.input.addEventListener('keyup', e => { if (e.key === 'Alt' && this.writing?.cd?.grab) { e.preventDefault(); this.cdDrop(); } });
    this.input.addEventListener('focus', () => this.place());
    this.pagesEl.addEventListener('mousedown', e => this.click(e));
    this.pagesEl.addEventListener('dblclick', e => this.word(e));
    // a link on the paper: a click writes there, as on any word; Ctrl+click opens it
    this.pagesEl.addEventListener('click', e => {
      const a = (e.target as HTMLElement).closest?.('a');
      if (!a) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) window.open(a.href, '_blank', 'noopener');
    });
    this.input.addEventListener('copy', e => this.copy(e, false));
    this.input.addEventListener('cut', e => this.copy(e, true));
    this.input.addEventListener('paste', e => { e.preventDefault(); this.paste(e.clipboardData?.getData('text/plain') ?? ''); });
    void fontsReady().then(() => { this.ready = true; this.draw(); });
    // the paper fills its column: a new width sets the same pages at a new scale
    let w = 0;
    window.addEventListener('beforeprint', () => this.printing(true));
    window.addEventListener('afterprint', () => this.printing(false));
    // a scroll draws the pages that come into view (once a frame)
    let rq = 0;
    document.addEventListener('scroll', e => { if (!rq && e.target instanceof Node && e.target.contains(this.el)) rq = requestAnimationFrame(() => { rq = 0; this.realize(); }); }, { capture: true, passive: true });
    new ResizeObserver(() => { const nw = this.el.clientWidth; if (nw && Math.abs(nw - w) > 0.5) { w = nw; this.draw(); } }).observe(this.el);
  }

  /* ---------- setting the pages ---------- */

  /** each page as last drawn: what is on it, its element and its caret stops (an unchanged page is kept) */
  private drawn: { sig: string; el: HTMLElement; stops: Stop[]; real: boolean }[] = [];
  /** the pages near what is on screen: only these are drawn; the others are blank sheets of the same
   *  size (a book of 600 pages is a few pages of elements, so a key or a scroll lays out a few pages) */
  private near(n: number, also = -1): (i: number) => boolean {
    const sc = this.el.closest<HTMLElement>('.page-scroll') ?? this.el.parentElement;
    if (!sc || !n || this.everyPage) return () => true;
    const sr = sc.getBoundingClientRect(), pr = this.pagesEl.getBoundingClientRect();
    const z = pr.width / (this.pagesEl.offsetWidth || 1) || 1, step = (PAPER.h * this.px + 16) * z;
    const lo = Math.floor((sr.top - pr.top) / step) - 1, hi = Math.floor((sr.bottom - pr.top) / step) + 1;
    return i => (i >= lo && i <= hi) || i === also;
  }
  /** where the caret is on screen, when it is shown */
  caretRect(): DOMRect | null { return this.caretEl.hidden || !this.caretEl.style.top ? null : this.caretEl.getBoundingClientRect(); }
  /** the page in the middle of what is on screen (from 1), and how many pages there are */
  where(): { at: number; of: number } {
    const n = this.pages.length, sc = this.el.closest<HTMLElement>('.page-scroll'), kids = this.pagesEl.children;
    if (!n || !sc || !kids.length) return { at: 0, of: n };
    // the page under a line a third of the way down the view (each page's own box: CSS zoom and the gaps
    // between pages are in it), found by halving
    const sr = sc.getBoundingClientRect(), y = sr.top + sr.height / 3;
    let lo = 0, hi = Math.min(n, kids.length) - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (kids[mid].getBoundingClientRect().top <= y) lo = mid; else hi = mid - 1; }
    return { at: lo + 1, of: n };
  }
  /** page k (from 1) brought to the top of the view */
  goPage(k: number) {
    const i = Math.max(0, Math.min(this.pages.length, k) - 1), el = this.pagesEl.children[i] as HTMLElement | undefined;
    // the caret goes there too (to the first block that starts on that page), so typing goes on there
    const doc = this.h.doc(), ids = new Set(writable(doc)), prev = new Set(this.pages[i - 1]?.blocks.map(b => b.id) ?? []);
    const b = this.pages[i]?.blocks.find(x => ids.has(x.id) && !prev.has(x.id)) ?? this.pages[i]?.blocks.find(x => ids.has(x.id));
    if (b) { this.pos = start(doc, b.id); this.place(); }
    el?.scrollIntoView({ block: 'start' });
  }
  /** a block's place on the paper: the caret at its start (or the next block it can stand in), in view */
  showBlock(id: string) {
    const doc = this.h.doc(), ids = writable(doc), at = doc.blocks.findIndex(b => b.id === id);
    const to = ids.includes(id) ? id : doc.blocks.slice(Math.max(0, at)).find(b => ids.includes(b.id))?.id;
    if (!to) return;
    this.pos = start(doc, to);
    this.input.focus({ preventScroll: true });
    this.place();
    this.caretEl.scrollIntoView({ block: 'center' });
  }
  /** printing: every page drawn, for as long as the print lasts */
  private everyPage = false;
  printing(on: boolean) { this.everyPage = on; this.realize(); }
  private shell(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'tx-page tx-shell';
    el.style.width = `${PAPER.w * this.px}px`;
    el.style.height = `${PAPER.h * this.px}px`;
    return el;
  }
  /** after a scroll: the pages come into view are drawn, those far from it are blank again */
  private realize() {
    if (!this.pages.length || this.drawnPx !== this.px) return;
    const near = this.near(this.pages.length, this.caretPage()), far = this.near(this.pages.length);
    let any = false;
    const fresh: HTMLElement[] = [];
    this.drawn.forEach((d, i) => {
      if (!d.real && near(i)) { const el = drawPage(this.pages[i], this.px); d.el.replaceWith(el); d.el = el; d.real = true; fresh.push(el); any = true; }
      else if (d.real && !near(i) && !far(i - 3) && !far(i + 3)) { const el = this.shell(); d.el.replaceWith(el); d.el = el; d.real = false; any = true; }
    });
    for (const el of fresh) settle(el);
    if (any) { const doc = this.h.doc(); this.placeholders(doc); this.checks(doc); }
  }
  private caretPage(): number {
    const s = this.pos && this.stopOf(this.pos);
    return s ? s.page : -1;
  }
  private drawnPx = 0;
  private left = 0;

  /** the pages set again from the document, and the caret put back on them. Only a page whose
   *  contents changed is drawn again: a key in one paragraph costs one page, however long the paper */
  /** the paragraph a key just changed, when nothing else did (set by type, Backspace and maths in a line) */
  private fastId: string | null = null;
  private fullTimer = 0;
  private lastBlocks: Doc['blocks'] | null = null;
  /** the paragraph id set again on its own: its lines' draws in place of the old ones on the pages it
   *  is on. False when anything else changed or its lines don't stand as they did */
  private patchPar(set: Doc, id: string): boolean {
    const prev = this.lastBlocks, now = set.blocks;
    if (!prev || prev.length !== now.length) return false;
    let i = -1;
    for (let k = 0; k < now.length; k++) if (now[k] !== prev[k]) { if (now[k].id !== id || i >= 0) return false; i = k; }
    if (i < 0) i = now.findIndex(b => b.id === id);
    const b = now[i];
    if (b?.k !== 'p') return false;
    const got = relayoutPar(id, b.runs, this.measure);
    if (!got) return false;
    const { lines, ys, top, shift } = got;
    const idOf = (d: Draw) => (d as { id?: string }).id;
    // its lines on the pages, by their baselines
    const at: { pi: number; y: number }[] = [];
    this.pages.forEach((pg, pi) => {
      if (!pg.blocks.some(x => x.id === id)) return;
      const ys = [...new Set(pg.draws.filter(d => idOf(d) === id).map(d => d.y))].sort((a, c) => a - c);
      for (const y of ys) at.push({ pi, y });
    });
    if (!at.length) return false;
    if (shift || at.length !== lines.length) {
      // a line more or fewer: the paragraph is set on its page and what follows it there moves down
      // (or up) by as much, as a word processor does; the pages are set again once you stop typing
      const pi = at[0].pi, pg = this.pages[pi];
      if (at.some(x => x.pi !== pi)) return false;
      const k = pg.blocks.findIndex(x => x.id === id), after = new Set(pg.blocks.slice(k + 1).map(x => x.id));
      if (now.some(x => after.has(x.id) && x.k === 'p' && x.runs.some(r => r.t === 'note'))) return false;
      const y0 = at[0].y + top, was = at[at.length - 1].y, end = Math.max(was, ...pg.blocks.slice(k + 1).map(x => x.bottom));
      const moves = (d: Draw) => { const di = idOf(d); return di ? after.has(di) : d.y > was && d.y <= end + 1; };
      const draws: Draw[] = [];
      for (const d of pg.draws) if (idOf(d) !== id) draws.push(moves(d) ? ({ ...d, y: d.y + shift } as Draw) : d);
      lines.forEach((ds, n) => { for (const d of ds) if (idOf(d) === id) draws.push({ ...d, x: d.x + TEXT.left, y: d.y + y0 + ys[n] } as Draw); });
      this.pages[pi] = { draws, blocks: pg.blocks.map((x, n) => (n === k ? { ...x, bottom: x.bottom + shift } : n > k ? { ...x, top: x.top + shift, bottom: x.bottom + shift } : x)) };
      return true;
    }
    const fresh = new Map<number, Draw[]>();
    lines.forEach((ds, k) => {
      const { pi, y } = at[k];
      const list = fresh.get(pi) ?? fresh.set(pi, []).get(pi)!;
      for (const d of ds) if (idOf(d) === id) list.push({ ...d, x: d.x + TEXT.left, y: d.y + y } as Draw);
    });
    for (const [pi, ds] of fresh) { const pg = this.pages[pi]; this.pages[pi] = { draws: [...pg.draws.filter(d => idOf(d) !== id), ...ds], blocks: pg.blocks }; }
    return true;
  }

  /** Enter in a paragraph, or Backspace joining two: the paragraphs that changed (one more or one fewer)
   *  set again alone on their page, what follows there moved by the height they gained or lost; the
   *  pages are set again once you stop typing */
  private patchPars(set: Doc, id: string): boolean {
    const prev = this.lastBlocks, now = set.blocks;
    if (!prev || Math.abs(prev.length - now.length) > 1) return false;
    let a = 0;
    while (a < prev.length && a < now.length && prev[a] === now[a]) a++;
    let t = 0;
    while (t < prev.length - a && t < now.length - a && prev[prev.length - 1 - t] === now[now.length - 1 - t]) t++;
    let s = a, e = now.length - t;
    const k = now.findIndex(b => b.id === id);
    if (k < 0) return false;
    s = Math.min(s, k); e = Math.max(e, k + 1);
    const olds = prev.slice(s, prev.length - (now.length - e)), news = now.slice(s, e);
    if (!olds.length || news.length > 3 || olds.length > 3) return false;
    // (in a theorem or a proof too: the same box for all of them, its first paragraph keeping the head)
    if (news.some(b => b.k !== 'p' || b.list || b.box !== olds[0].box || b.center || b.bib) || olds.some(b => b.k !== 'p' || b.box !== olds[0].box)) return false;
    const got = relayoutPars(olds.map(b => b.id), news.map(b => ({ id: b.id, runs: (b as PBlock).runs })), this.measure);
    if (!got) return false;
    const idOf = (d: Draw) => (d as { id?: string }).id;
    const gone = new Set(olds.map(b => b.id)), pi = this.pages.findIndex(pg => pg.blocks.some(x => x.id === olds[0].id));
    if (pi < 0 || this.pages.some((pg, i) => i !== pi && pg.blocks.some(x => gone.has(x.id)))) return false;
    const pg = this.pages[pi];
    const ys = pg.draws.filter(d => gone.has(idOf(d) ?? '')).map(d => d.y);
    if (!ys.length) return false;
    const y0 = Math.min(...pg.draws.filter(d => idOf(d) === olds[0].id).map(d => d.y)), was = Math.max(...ys);
    // (got's baselines are from the old first one: the new first may stand lower, a taller first line)
    const ks = pg.blocks.map((x, n) => (gone.has(x.id) ? n : -1)).filter(n => n >= 0), k0 = ks[0], k1 = ks[ks.length - 1];
    const after = new Set(pg.blocks.slice(k1 + 1).map(x => x.id));
    if (now.some(x => after.has(x.id) && x.k === 'p' && x.runs.some(r => r.t === 'note'))) return false;
    const end = Math.max(was, ...pg.blocks.slice(k1 + 1).map(x => x.bottom)), shift = y0 + got.last - was;
    const moves = (d: Draw) => { const di = idOf(d); return di ? after.has(di) : d.y > was && d.y <= end + 1; };
    const draws: Draw[] = [];
    for (const d of pg.draws) if (!gone.has(idOf(d) ?? '')) draws.push(moves(d) ? ({ ...d, y: d.y + shift } as Draw) : d);
    const blocks = pg.blocks.slice(0, k0);
    got.pars.forEach((p, n) => {
      for (const [line, ds] of p.lines.entries()) for (const d of ds) if (idOf(d) === p.id) draws.push({ ...d, x: d.x + TEXT.left, y: d.y + y0 + p.ys[line] } as Draw);
      blocks.push({ id: p.id, top: (n ? y0 + p.ys[0] - 10 : pg.blocks[k0].top), bottom: y0 + p.ys[p.ys.length - 1] + 3 });
    });
    for (const x of pg.blocks.slice(k1 + 1)) blocks.push({ ...x, top: x.top + shift, bottom: x.bottom + shift });
    this.pages[pi] = { draws, blocks };
    // (the block-to-page index is made again for the next look)
    this.spotPages = null;
    return true;
  }

  draw() {
    if (!this.ready) return;
    const doc = this.h.doc(), cls = doc.paper ?? DEFAULT_CLASS;
    setPaperFont(paperFont(doc.preamble));
    setPaperPt(...mathSize(cls));
    // (the preamble's own macros, for KaTeX to expand: what was set with others is set again)
    if (setDocMacros(definitionsOf(doc.preamble))) forgetPages();
    const set = this.withLive(this.withWriting(doc));
    // (a \eqref written inside maths says the number its label has now)
    if (set.blocks.length < 3000 || !this.fastId) setMathRefs(numbering(set.blocks, set.preamble));
    const fast = this.fastId;
    this.fastId = null;
    clearTimeout(this.fullTimer);
    // a key in one paragraph: that paragraph alone is set again, and when its lines stand as before
    // only its own draws change; the whole book is set once you stop typing
    const quick = !!fast && this.pages.length > 0 && !this.everyPage && (this.patchPar(set, fast) || this.patchPars(set, fast));
    // (a copy: Enter and Backspace splice the blocks in place)
    this.lastBlocks = set.blocks.slice();
    if (quick) this.fullTimer = window.setTimeout(() => this.draw(), 450);
    else {
    if (set.blocks.length !== this.primed) {
      // a book pasted or opened: its formulas measured a few hundred at a time while the page says how
      // far it has got (the browser stays with you), then the pages are set once
      const miss = this.measure.missing(wants(set));
      if (miss.length > 300) return this.primeAsync(miss);
      this.primed = set.blocks.length;
      this.measure.prime(miss);
    }
    this.pages = layout(set, this.measure, cls);
    // (the bar's Page X of N, read after this frame's drawing)
    if (this.pages.length !== this.countWas) { this.countWas = this.pages.length; requestAnimationFrame(() => this.h.drawn?.()); }
    }
    // the whole page across the column; on a narrower one the type stays readable (13.6px at 10pt) and
    // the margins give way, the column centred on the lines, never cutting them
    const col = this.el.clientWidth || PAPER.w;
    this.px = Math.max(col / PAPER.w, Math.min(1.36, col / (TEXT.width + 48)));
    this.left = Math.min(0, col / 2 - (TEXT.left + TEXT.width / 2) * this.px);
    this.pagesEl.style.marginLeft = `${this.left}px`;
    const rescaled = this.px !== this.drawnPx;
    if (rescaled) { this.drawn = []; this.drawnPx = this.px; }
    const fresh: HTMLElement[] = [], moved = new Map<number, Map<string, [number, number]>>();
    const was = motion() ? this.caretSpot() : null;
    const near = this.near(this.pages.length, this.caretPage());
    const next = this.pages.map((p, i) => {
      // (a page the builder kept is the same object: its string is not made again)
      let sig = SIGS.get(p);
      if (sig === undefined) { sig = `${cls.cls}${cls.pt}|${p.draws.map(sigOf).join('\n')}`; SIGS.set(p, sig); }
      const had = this.drawn[i];
      if (had?.sig === sig && (had.real || !near(i))) return had;
      const st = had?.sig === sig ? had.stops : stops([p]).map(s => ({ ...s, page: i }));
      if (!near(i)) return { sig, el: had && !had.real ? had.el : this.shell(), stops: st, real: false };
      // the page there already is drawn again in place (a key changes a few of its elements)
      const at = this.pagesEl.children[i] as HTMLElement | undefined;
      let el: HTMLElement;
      if (had?.real && at === had.el && !rescaled) {
        // (a page patched in place: what moved on it slides there, when the page moves as you write)
        if (motion()) moved.set(i, spots(at));
        patchPage(at, p, this.px); el = at;
      } else el = drawPage(p, this.px);
      fresh.push(el);
      return { sig, el, stops: st, real: true };
    });
    // the living page: what was on a page set again slides from where it stood to where it stands now
    const before = new Map<number, Map<string, [number, number]>>();
    next.forEach((d, i) => { const at = this.pagesEl.children[i] as HTMLElement | undefined; if (at && at !== d.el && !rescaled && d.real && !at.classList.contains('tx-shell')) before.set(i, spots(at)); });
    next.forEach((d, i) => { const at = this.pagesEl.children[i]; if (at !== d.el) { if (at) at.replaceWith(d.el); else this.pagesEl.append(d.el); } });
    if (motion()) { before.forEach((w, i) => slide(next[i].el, w)); moved.forEach((w, i) => slide(next[i].el, w, !this.writing)); }
    while (this.pagesEl.children.length > next.length) this.pagesEl.lastElementChild!.remove();
    this.all = this.joined(next);
    this.drawn = next;
    for (const el of fresh) settle(el);
    // the live line came in with a step: it rises into place (SMOOTH), as the stage's pieces travel
    if (this.liveMoved) this.pagesEl.querySelectorAll('.tx-live').forEach(e => e.animate([{ transform: 'translateY(4px)', opacity: 0.5 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.3,.6,.2,1)' }));
    this.placeholders(doc);
    if (!quick) this.checks(doc);
    if (this.pos && !isHead(this.pos.id) && !/^[ph]$/.test(blockOf(doc, this.pos.id)?.k ?? '')) this.pos = null;
    if (this.pos) this.pos = normal(doc, this.pos);
    this.place();
    // the caret glides with the words when its line moved (a word wrapped to the next line, a line came
    // in above); along a line it stands at once, as a caret does
    const now = was && this.caretSpot();
    if (was && now && !this.caretEl.hidden && Math.abs(now[1] - was[1]) > 2) this.caretEl.animate([{ transform: `translate(${was[0] - now[0]}px,${was[1] - now[1]}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.3,.6,.2,1)' });
    if (this.picked) this.drawPick();
  }
  /** where the caret is drawn now (its style: no layout read) */
  private caretSpot(): [number, number] | null {
    if (this.caretEl.hidden || !this.caretEl.style.top) return null;
    return [parseFloat(this.caretEl.style.left), parseFloat(this.caretEl.style.top)];
  }

  /** the document as drawn while a formula is written: its caret and empty slots in it */
  private withWriting(doc: Doc): Doc {
    const w = this.writing;
    if (!w) return doc;
    const e = w.e;
    let m: string;
    if (w.cmd !== null) {
      // a \name being typed shows as typewriter words at the caret until it is a command
      const row = e.row(), i = e.caret.i;
      row.splice(i, 0, { k: 'text', cmd: 'texttt', s: '\\textbackslash{}' + w.cmd });
      e.caret.i++;
      m = marked(e);
      row.splice(i, 1);
      e.caret.i--;
    } else m = marked(e);
    return {
      ...doc, blocks: doc.blocks.map(b => b.id !== w.id ? b
        : b.k === 'math' && w.run < 0 ? (w.cd ? { ...b, latex: this.cdWith(w.cd, m) }
          : !b.lines.length ? { ...b, latex: m }
          : (k => ({ ...b, ...(k ? { lines: b.lines.map((l, i) => (i === k - 1 ? { ...l, latex: m } : l)) } : { latex: m }), edit: k }))(w.row ?? 0))
        : b.k === 'p' ? { ...b, runs: b.runs.map((r, i) => i === w.run && r.t === 'math' ? { ...r, latex: m } : r) } : b),
    };
  }

  /** the document as set, with the stage's live line under each line of maths worked on there */
  private liveKey = '';
  private withLive(doc: Doc): Doc {
    let key = '';
    const blocks = doc.blocks.map(b => {
      const l = b.k === 'math' && b.work ? this.h.live?.(b.id) : null;
      if (!l || b.k !== 'math') return b;
      key += `${b.id}${l.latex}|`;
      return { ...b, lines: [...b.lines, { latex: l.latex, rule: l.rule, live: true as const }] };
    });
    this.liveMoved = key !== this.liveKey;
    this.liveKey = key;
    return key ? { ...doc, blocks } : doc;
  }
  private liveMoved = false;

  /** an empty title, author or date says what goes there, faintly (it is not on the paper: it never prints) */
  private placeholders(doc: Doc) {
    this.pagesEl.querySelectorAll('.tx-ph').forEach(e => e.remove());
    const say = { title: 'Title', author: 'Author', date: 'Date' };
    for (const id of HEAD_IDS) {
      const r = runsOf(doc, id)[0];
      const s = r?.t === 'text' && !r.s && this.all.find(x => x.id === id);
      const pg = s && this.pagesEl.children[s.page];
      if (!s || !pg) continue;
      const sz = s.h / 0.75, el = document.createElement('span');
      el.className = 'tx-ph';
      el.textContent = say[id];
      el.style.cssText = `left:${s.x * this.px}px;top:${(s.y - 0.78 * sz) * this.px}px;font-size:${sz * this.px}px`;
      pg.append(el);
    }
  }

  /** what the engine said of each claim the paper makes (rel, a, b), and the claims still to ask about */
  private verdicts = new Map<string, Checked>();
  private asks: Claim[] = [];
  private askTimer = 0;
  /** when the last key was pressed on the paper */
  private keyAt = 0;

  /** beside each row of a derivation, the engine's word on it: a faint tick when it follows from the
   *  row above, the values that show it doesn't when it doesn't (amber: a note in the margin, never a
   *  wall). Asked after a pause in the typing, a few at a time; not the paper's, so it never prints */
  private checks(doc: Doc) {
    const had = new Map<string, HTMLElement>();
    this.pagesEl.querySelectorAll<HTMLElement>('.tx-chk').forEach(e => had.set(e.dataset.k!, e));
    const keep = new Set<HTMLElement>(), asks: Claim[] = [];
    // the functions the page defines: f(x) = … as a line of maths or in a sentence
    const defined = new Set<string>();
    for (const b of doc.blocks) for (const l of b.k === 'math' ? [b.latex, ...b.lines.map(x => x.latex)] : b.k === 'p' ? b.runs.flatMap(r => (r.t === 'math' ? [r.latex] : [])) : []) {
      const m = /^\s*([a-zA-Z])\s*\([^()=]*\)\s*(?:&\s*)?(?:=|:=|\\coloneqq)/.exec(l);
      if (m) defined.add(m[1]);
    }
    const useOf = defined.size ? new RegExp(`(?<![\\\\a-zA-Z])[${[...defined].join('')}]\\s*(?:\\^\\{?-1\\}?)?\\s*(?:\\(|\\\\left)`) : null;
    if (this.h.check) for (const b of doc.blocks) {
      if (b.k !== 'math' || !handRows(b) || /^\s*\\begin\{tabular/.test(b.latex)) continue;
      // (only what is on a page drawn now: a book's other thousand derivations are asked about when
      // their pages are scrolled to, so the engine never works on what you can't see)
      if (!this.pagesOf(b.id).some(i => this.drawn[i]?.real)) continue;
      const rows = new Map<number, { c: Claim; v: Checked }[] | null>();
      // a function the page defines (f(x) = x^2 above) is that function, which the engine doesn't
      // know here: what uses it is not judged (one it doesn't define is any function, and is)
      const mine = (c: Claim) => !!useOf?.test(c.a + ' ' + c.b);
      const rs = [b.latex, ...b.lines.map(l => l.latex)], ck = rs.join('\u0001');
      let cs = this.claimed.get(ck);
      if (!cs) { cs = claims(rs); if (this.claimed.size > 20000) this.claimed.clear(); this.claimed.set(ck, cs); }
      for (const c of cs.filter(c => !mine(c))) {
        const v = this.verdicts.get(claimKey(c));
        if (!v) { asks.push(c); rows.set(c.row, null); continue; }
        if (rows.get(c.row) !== null) (rows.get(c.row) ?? rows.set(c.row, []).get(c.row)!).push({ c, v });
      }
      // the marks of a block stand in one column, after its widest row (on each page it is on)
      const spots = new Map([...rows.keys()].map(r => [r, this.rowSpot(b.id, r)]));
      const col = new Map<number, number>();
      for (const sp of spots.values()) if (sp) col.set(sp.page, Math.max(col.get(sp.page) ?? 0, sp.x));
      for (const [row, vs] of rows) {
        // a row's word is its worst claim's; a soft step (rows that may be a system) only when it keeps
        // some solutions; a tick only when every claim in the row was checked
        // (an arrow that keeps only some solutions, tan θ = −1/√3 ⇒ θ = 11π/6, picks one the words chose)
        const seen = vs?.filter(x => x.v.k !== 'unknown' && !(x.c.soft && x.v.k === 'wrong') && !(x.c.rel === '⇒' && x.v.k === 'loses'));
        if (!seen?.length) continue;
        const worst = seen.reduce((a, x) => (RANK[x.v.k] > RANK[a.v.k] ? x : a));
        if (worst.v.k === 'same' && seen.length < vs!.length) continue;
        const sp = spots.get(row);
        // (marks only on the pages drawn: a page scrolled to gets its marks then)
        if (!sp || !this.drawn[sp.page]?.real) continue;
        const spot = { ...sp, x: col.get(sp.page) ?? sp.x };
        const { text, title } = said(worst.c, worst.v), key = `${b.id}|${row}|${worst.v.k}|${text}`;
        let el = had.get(key);
        if (!el) {
          el = document.createElement('span');
          el.className = `tx-chk ${worst.v.k === 'same' ? 'same' : 'off'}`;
          el.dataset.k = key;
          el.dataset.id = b.id;
          el.dataset.row = String(row);
          el.innerHTML = text;
        } else had.delete(key);
        el.title = title;
        const pg = this.pagesEl.children[spot.page];
        // (a long note wraps inside the page's edge rather than running off it)
        Object.assign(el.style, { left: `${(spot.x + 9) * this.px}px`, top: `${(spot.y - 7.1) * this.px}px`, fontSize: `${7.6 * this.px}px`, maxWidth: `${Math.max(60, PAPER.w - spot.x - 18) * this.px}px` });
        if (el.parentElement !== pg) pg?.append(el);
        keep.add(el);
      }
    }
    had.forEach(e => { if (!keep.has(e)) e.remove(); });
    // the claims not yet asked about: after a pause in the typing (each key would ask again), a few at a time
    this.asks = asks;
    clearTimeout(this.askTimer);
    if (asks.length) this.askSoon(420);
  }
  /** the engine asked in the browser's spare time, and never while you are typing */
  private askSoon(wait: number) {
    clearTimeout(this.askTimer);
    this.askTimer = window.setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(d => this.ask(d), { timeout: 1500 }) : this.ask()), wait);
  }

  private claimed = new Map<string, Claim[]>();
  private spotPages: unknown = null;
  private onPages = new Map<string, number[]>();

  private ask(d?: IdleDeadline) {
    if (performance.now() - this.keyAt < 400) return this.askSoon(400);
    const t0 = performance.now();
    while (this.asks.length && (d && !d.didTimeout ? d.timeRemaining() > 3 : performance.now() - t0 < 8)) {
      const c = this.asks.shift()!, k = claimKey(c);
      if (!this.verdicts.has(k)) this.verdicts.set(k, this.h.check!(c.a, c.b, c.rel));
    }
    this.checks(this.h.doc());
    if (this.asks.length) this.askSoon(16);
  }

  /** where row k of a line of maths ends on the page (its last drawn piece, and the move beside it), at its baseline */
  /** the pages a block is drawn on (found once for each setting of the pages) */
  private pagesOf(id: string): number[] {
    if (this.spotPages !== this.pages) {
      this.spotPages = this.pages; this.onPages = new Map();
      this.pages.forEach((p, i) => { for (const b of p.blocks) { const l = this.onPages.get(b.id) ?? []; if (l[l.length - 1] !== i) l.push(i); this.onPages.set(b.id, l); } });
    }
    return this.onPages.get(id) ?? [];
  }
  private rowSpot(id: string, row: number): { page: number; x: number; y: number } | null {
    for (const i of this.pagesOf(id)) {
      const ds = this.pages[i].draws.filter(d => d.k === 'math' && d.id === id && (d.from ?? 0) === row && !d.part);
      if (!ds.length) continue;
      const y = ds[0].y;
      const x = Math.max(...this.pages[i].draws.map(d => (d.k === 'math' || d.k === 'text') && d.id === id && Math.abs(d.y - y) < 0.01 ? d.x + (d.k === 'math' ? d.w : measure(d.face, d.s).w) : -1));
      return { page: i, x, y };
    }
    return null;
  }

  /** the caret where its place is drawn (and the hidden box keys go to, beside it) */
  private place() {
    this.el.classList.toggle('tx-maths', !!this.writing);
    if (!this.writing) { this.sugEl.hidden = true; this.sugKey = ''; }
    if (this.writing) return this.placeMath();
    this.caretEl.classList.remove('tx-mcaret');
    this.drawSel();
    const s = this.pos && this.stopOf(this.pos);
    const show = !!s && document.activeElement === this.input;
    this.caretEl.hidden = !show;
    if (!s) return;
    // pages stack with a 16px gap (.tx-pages): where a page is follows from its number, with no layout read
    const top = s.page * (PAPER.h * this.px + 16) + (s.y - s.h) * this.px, left = this.left + s.x * this.px;
    Object.assign(this.caretEl.style, { left: `${left}px`, top: `${top}px`, height: `${(s.h + s.d) * this.px}px` });
    Object.assign(this.input.style, { left: `${left}px`, top: `${top}px` });
    // blink from the start again after a move: two identical blinks taken in turn restart it without a layout read
    this.caretEl.classList.toggle('b2');
    this.h.moved?.();
  }

  /** bold and italic where the caret writes: the words just before it */
  marks(): { b: boolean; i: boolean; u: boolean; href?: string } {
    const doc = this.h.doc();
    if (!this.pos || !doc.blocks.some(x => x.id === this.pos!.id)) return { b: false, i: false, u: false };
    const q = normal(doc, this.pos), runs = runsOf(doc, q.id), r = q.at > 0 ? runs[q.run] : runs[q.run - 1] ?? runs[q.run];
    const m = r?.t === 'text' ? { b: !!r.b, i: !!r.i, u: !!r.u, href: r.href } : { b: false, i: false, u: false };
    // bold or italic switched for what is typed next: the toolbar shows it lit (or not) already
    const pend = this.pend?.at === q.id + ':' + toFlat(doc, q) ? this.pend : null;
    return { ...m, b: pend?.b ?? m.b, i: pend?.i ?? m.i, u: pend?.u ?? m.u };
  }

  /** the selection as a band over each line it covers, under the caret */
  private drawSel() {
    const doc = this.h.doc();
    let a = this.anchor, b = this.pos;
    if (!a || !b || compare(doc, a, b) === 0) { if (this.selEl.firstChild) this.selEl.replaceChildren(); return; }
    [a, b] = ordered(doc, a, b);
    const sa = this.stopOf(a), sb = this.stopOf(b);
    if (!sa || !sb) return;
    // where a stop stands in reading order (one made up past a dropped space: the stop it was made from)
    const index = (t: Stop) => { const n = this.all.indexOf(t); return n >= 0 ? n : this.all.findIndex(x => x.id === t.id && x.run === t.run && x.y === t.y && x.x <= t.x && !this.all.some(y => y !== x && y.id === t.id && y.run === t.run && y.y === t.y && y.x > x.x && y.x <= t.x)); };
    const i = index(sa), j = index(sb);
    if (i < 0 || j < 0) return;
    const rects: HTMLElement[] = [];
    for (let k = i; k <= j;) {
      // one line: the stops that share its page and baseline
      const first = this.all[k];
      let m = k;
      while (m + 1 < this.all.length && this.all[m + 1].page === first.page && Math.abs(this.all[m + 1].y - first.y) < 0.5) m++;
      const x0 = k === i ? sa.x : first.x, x1 = m >= j ? sb.x : this.all[m].x;
      const h = Math.max(...this.all.slice(k, m + 1).map(s => s.h)), d = Math.max(...this.all.slice(k, m + 1).map(s => s.d));
      const r = document.createElement('div');
      r.style.cssText = `left:${this.left + x0 * this.px}px;top:${first.page * (PAPER.h * this.px + 16) + (first.y - h) * this.px}px;width:${Math.max(2, (x1 - x0) * this.px)}px;height:${(h + d) * this.px}px`;
      rects.push(r);
      k = m + 1;
    }
    this.selEl.replaceChildren(...rects);
  }

  /** a place's stop; a place at the end of a line's words (before the space) when it has two */
  /** every stop of the book in order (half a million in a long one): only the pages that changed are
   *  spliced in, rather than the list made again for every key */
  private allV = 0;
  private joined(next: { stops: Stop[] }[]): Stop[] {
    this.allV++;
    const old = this.drawn;
    if (old.length !== next.length || !this.all.length) return next.flatMap(d => d.stops);
    const changed: number[] = [];
    for (let i = 0; i < next.length; i++) if (old[i].stops !== next[i].stops) changed.push(i);
    if (changed.length > 24 || changed.some(i => next[i].stops.length > 20000)) return next.flatMap(d => d.stops);
    const at: number[] = [];
    let n = 0;
    for (const d of old) { at.push(n); n += d.stops.length; }
    if (n !== this.all.length) return next.flatMap(d => d.stops);
    for (const i of changed.reverse()) this.all.splice(at[i], old[i].stops.length, ...next[i].stops);
    return this.all;
  }
  private idsOf = -1;
  private byId = new Map<string, Stop[]>();
  private stopOf(p: Pos): Stop | undefined {
    // (the stops of each block, found once for each setting of the pages: a book has a million)
    if (this.idsOf !== this.allV) { this.idsOf = this.allV; this.byId = new Map(); }
    const q = normal(this.h.doc(), p);
    for (const id of [p.id, q.id]) if (!this.byId.has(id)) {
      // (on the pages the block is set on; the title, author and date are on the first)
      if (this.spotPages !== this.pages) this.rowSpot('', 0);
      const on = this.onPages.get(id) ?? [0];
      this.byId.set(id, on.flatMap(i => this.drawn[i]?.stops.filter(s => s.id === id) ?? []));
    }
    const mine = this.byId.get(q.id) ?? [], got = find(this.byId.get(p.id) ?? [], p) ?? find(mine, q);
    if (got) return got;
    // a space at the end of a paragraph isn't set (TeX drops it): the caret stands a space past the last letter
    let best: Stop | undefined;
    for (const s of mine) if (s.id === q.id && s.run === q.run && s.at <= q.at && (!best || s.at > best.at)) best = s;
    // a space straight after a formula isn't a stop of its own either: the caret stands where the formula ends
    if (!best && q.at === 0) for (const s of mine) if (s.id === q.id && s.run === q.run - 1 && (!best || s.at > best.at)) best = s;
    if (best && best.run !== q.run) return best;
    return best && { ...best, at: q.at, x: best.x + (q.at - best.at) * 0.333 * (best.h / 0.75) };
  }

  /** writing starts here: the caret at a place, the keys to the paper */
  focus(p?: Pos) {
    const doc = this.h.doc();
    const ids = writable(doc);
    this.pos = normal(doc, p ?? this.pos ?? end(doc, ids[ids.length - 1]));
    this.input.focus({ preventScroll: true });
    this.place();
    this.caretEl.scrollIntoView({ block: 'nearest' });
  }
  /** the caret into block i (at its start or end); by a line of maths or a picture, beside it */
  focusBlock(i: number, where: 'start' | 'end') {
    const doc = this.h.doc(), ids = writable(doc);
    const b = doc.blocks[Math.max(0, Math.min(i, doc.blocks.length - 1))];
    if (!b) return this.focus(end(doc, 'title'));
    if (ids.includes(b.id)) return this.focus(where === 'start' ? start(doc, b.id) : end(doc, b.id));
    const j = doc.blocks.indexOf(b);
    const after = doc.blocks.slice(j + 1).find(x => ids.includes(x.id)), before = doc.blocks.slice(0, j).reverse().find(x => ids.includes(x.id));
    const q = where === 'end' ? (after ? start(doc, after.id) : before && end(doc, before.id)) : (before ? end(doc, before.id) : after && start(doc, after.id));
    this.focus(q);
  }
  /** Ctrl+K: the selection (or the word at the caret) is what the address the page asks for links */
  askLink() {
    const doc = this.h.doc(), p = this.pos;
    if (!p || !this.h.link) return;
    this.linkAt = this.anchor ? [this.anchor, p] : wordAt(doc, p);
    this.h.link(this.marks().href ?? '');
  }
  /** what Ctrl+K links: the selection, or the word at the caret */
  private linkAt: [Pos, Pos] | null = null;
  /** the address the page asked for goes on (or, null, the link comes off) */
  link(href: string | null) {
    const at = this.linkAt;
    this.linkAt = null;
    if (at) this.edit(linkRange(this.h.doc(), at[0], at[1], href), true);
    this.focus();
  }

  /** a reference put in at the caret (from the page's @ picker) */
  refer(to: string) {
    if (!this.pos) return;
    this.takeSel();
    this.focus();
    this.edit(insertRef(this.h.doc(), this.pos!, to), true);
  }
  /** the caret on screen: where a picker opens */
  get caret(): HTMLElement { return this.caretEl; }

  /** a derivation picked whole (or none): outlined round all its lines */
  pick(id: string | null) {
    this.picked = id;
    this.drawPick();
    this.h.moved?.();
  }
  private drawPick() {
    const id = this.picked;
    const parts = id ? [...this.pagesEl.querySelectorAll<HTMLElement>('.tx-m, .tx-t')].filter(e => e.dataset.id === id) : [];
    this.pickEl.hidden = !parts.length;
    if (!parts.length) return;
    // one box round its lines, from where they were set (no layout read beyond their rects)
    const host = this.el.getBoundingClientRect(), rs = parts.map(e => e.getBoundingClientRect());
    const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top)), r = Math.max(...rs.map(r => r.right)), b = Math.max(...rs.map(r => r.bottom));
    Object.assign(this.pickEl.style, { left: `${l - host.left - 8}px`, top: `${t - host.top - 6}px`, width: `${r - l + 16}px`, height: `${b - t + 12}px` });
  }

  /** a block brought into view (lines kept from the stage land there) */
  show(id: string) {
    const el = [...this.pagesEl.querySelectorAll<HTMLElement>('.tx-m')].filter(m => m.dataset.id === id).pop();
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  get active() { return document.activeElement === this.input || !!this.writing; }

  /** bold or italic over the selection, or over the word at the caret; the selection stays */
  /** bold or italic switched with nothing selected and the caret not inside a word: what you type next
   *  takes it (switched again, it goes off), as in a word processor */
  private pend: { at: string; b?: boolean; i?: boolean; u?: boolean } | null = null;

  private style(key: 'b' | 'i' | 'u') {
    const doc = this.h.doc(), p = this.pos;
    if (!p) return;
    const had = !!this.anchor, [a, b] = had ? [this.anchor!, p] : wordAt(doc, p);
    const fa = toFlat(doc, normal(doc, a)), fb = toFlat(doc, normal(doc, b)), fc = toFlat(doc, normal(doc, p));
    if (!had && !(fa < fc && fc < fb)) {
      const at = p.id + ':' + fc, q = normal(doc, p), r = runsOf(doc, p.id)[q.run];
      const cur = this.pend?.at === at && this.pend[key] !== undefined ? this.pend[key]! : !!(r?.t === 'text' && r[key]);
      this.pend = { ...(this.pend?.at === at ? this.pend : {}), at, [key]: !cur };
      return this.h.moved?.();
    }
    const fp = toFlat(doc, normal(doc, p)), [na, nb] = styleRange(doc, a, b, key);
    this.edit(had ? nb : fromFlat(doc, p.id, fp), true);
    if (had) { this.anchor = na; this.place(); }
  }

  /** the page's Insert and Format menus, at the caret: the same as their keys */
  command(c: 'inline' | 'line' | 'b' | 'i' | 'u' | 'p' | 'h1' | 'h2' | 'ul' | 'ol' | `grid:${string}`) {
    const doc = this.h.doc();
    // a commutative diagram: the line of maths being written (if empty) becomes one, else a new line
    if (c === 'grid:tikzcd') {
      const w = this.writing, b0 = w ? blockOf(doc, w.id) : undefined;
      if (w && b0?.k === 'math' && w.run < 0 && !w.e.root.length && !w.cd) {
        this.writing = null;
        b0.latex = '\\begin{tikzcd}\n\\end{tikzcd}';
        this.h.changed(true); this.draw();
        return this.openBlock(b0);
      }
      if (w) this.close(true, 1);
      this.command('line');
      if (this.writing?.run === -1 && !this.writing.e.root.length) this.command('grid:tikzcd');
      return;
    }
    if (this.writing && c.startsWith('grid:')) { this.writing.e.command(c.slice(5)); return this.sync(); }
    if (!this.writing) this.focus();
    const p = this.pos;
    if (!p) return;
    const i = doc.blocks.findIndex(x => x.id === p.id), b = doc.blocks[i];
    if (c === 'b' || c === 'i' || c === 'u') return this.style(c);
    if (c === 'inline') { if (this.takeSel()) this.edit(this.pos!); return this.openMath(); }
    if (c === 'line' || c.startsWith('grid:')) {
      if (!b || HEAD_IDS.includes(b.id as never)) return;
      const m: MBlock = { id: blockId(), k: 'math', latex: '', lines: [], ...(b.box ? { box: b.box } : {}) };
      // an empty line becomes the line of maths; otherwise it goes after this one
      if (b.k === 'p' && !b.runs.length && !b.list) { m.id = b.id; doc.blocks[i] = m; } else doc.blocks.splice(i + 1, 0, m);
      this.h.changed(true); this.draw(); this.openBlock(m);
      if (c.startsWith('grid:')) this.command(c);
      return;
    }
    if (!b || HEAD_IDS.includes(b.id as never) || (b.k !== 'p' && b.k !== 'h')) return;
    const text = b.k === 'h' ? b.text : b.runs.map(r => (r.t === 'text' ? r.s : '')).join('');
    const at = toFlat(doc, normal(doc, p)), keep = b.box ? { box: b.box } : {};
    if (c === 'ul' || c === 'ol') { if (b.k !== 'p') return; b.list = b.list === c ? undefined : c; }
    else if (c === 'p') { if (b.k === 'p') return; doc.blocks[i] = { id: b.id, k: 'p', runs: text ? [{ t: 'text', s: text }] : [], ...keep }; }
    else { if (b.k === 'h' && (b.level === 2) === (c === 'h2')) return; doc.blocks[i] = { id: b.id, k: 'h', text, ...(c === 'h2' ? { level: 2 as const } : {}), ...keep }; }
    this.edit(fromFlat(doc, b.id, Math.min(at, text.length)), true);
  }

  /* ---------- keys and the mouse ---------- */

  private edit(p: Pos, step = false) {
    this.pos = p; this.anchor = null; this.goal = null;
    this.h.changed(step);
    this.draw();
    if (document.activeElement === this.input) this.reveal();
  }
  /** the caret kept in view, in the next frame: the page is laid out once there, for this and the paint,
   *  not once more inside the key */
  private revealing = 0;
  private reveal() {
    if (this.revealing) return;
    this.revealing = requestAnimationFrame(() => { this.revealing = 0; this.caretEl.scrollIntoView({ block: 'nearest' }); });
  }
  /** the selection taken out, if there is one; the caret where it was */
  private takeSel(): boolean {
    const doc = this.h.doc(), a = this.anchor, p = this.pos;
    this.anchor = null;
    if (!a || !p || compare(doc, a, p) === 0) return false;
    this.pos = eraseRange(doc, a, p);
    return true;
  }

  private type(s: string) {
    if (this.writing) return this.mathType(s);
    if (!this.pos) return;
    const had = this.takeSel();
    // ` (or $) switches to maths: a formula opens at the caret
    if (s === '`' || s === '$') { if (had) this.edit(this.pos); return this.openMath(); }
    if (s === '@' && this.h.refer) { if (had) this.edit(this.pos); return this.h.refer(); }
    const doc = this.h.doc();
    const short = shortcut(doc, this.pos, s);
    if (short) return this.edit(short);
    const from = this.pos, pend = this.pend?.at === from.id + ':' + toFlat(doc, normal(doc, from)) ? this.pend : null;
    this.pend = null;
    const to = insert(doc, from, s.replace(/\n/g, ' '));
    // bold or italic switched before typing: the new words take it (or lose it)
    if (pend) {
      const fa = toFlat(doc, normal(doc, from)), fb = toFlat(doc, normal(doc, to)), id = from.id;
      for (const k of ['b', 'i', 'u'] as const) {
        if (pend[k] === undefined) continue;
        const a0 = fromFlat(doc, id, fa), b0 = fromFlat(doc, id, fb);
        styleRange(doc, a0, b0, k, pend[k]);
      }
      return this.edit(fromFlat(doc, id, fb), true);
    }
    if (!had && to.id === from.id) this.fastId = from.id;
    this.edit(to, /[\s.,;:!?]$/.test(s));
  }

  private key(e: KeyboardEvent) {
    // (while a pasted book's maths is being measured, the paper is not yet set: keys wait)
    if (this.priming) { e.preventDefault(); return; }
    if (this.h.keyFirst?.(e)) return;
    // a picked derivation: Ctrl+Enter goes to its work, Esc lets it go; any other key writes on as usual
    if (this.picked) {
      const id = this.picked;
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); this.pick(null); return this.h.work?.(id, -1); }
      if (['Shift', 'Control', 'Meta', 'Alt'].includes(e.key)) return;
      this.pick(null);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return; }
    }
    if (this.writing) return this.mathKey(e);
    const doc = this.h.doc(), p = this.pos;
    if (!p) return;
    const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (mod && k === 'k' && this.h.link) { e.preventDefault(); e.stopPropagation(); return this.askLink(); }
    if (mod && k === 'a') {
      e.preventDefault();
      // the title, author or date you are in; else the whole body
      const ids = writable(doc).filter(id => HEAD_IDS.includes(p.id as never) ? id === p.id : !HEAD_IDS.includes(id as never));
      this.anchor = start(doc, ids[0]); this.pos = end(doc, ids[ids.length - 1]);
      return this.place();
    }
    if (mod && (k === 'b' || k === 'i' || k === 'u') && !e.shiftKey) {
      e.preventDefault(); e.stopPropagation();
      return this.style(k as 'b' | 'i' | 'u');
    }
    // Ctrl+Enter beside a formula: work on it on the stage, as from inside it
    if (mod && e.key === 'Enter') {
      e.preventDefault(); e.stopPropagation();
      const q = normal(doc, this.pos!), runs = runsOf(doc, q.id);
      const m = runs[q.run]?.t === 'math' ? q.run : q.at === 0 && runs[q.run - 1]?.t === 'math' ? q.run - 1 : -1;
      const near = m >= 0 ? m : runs.findIndex(r => r.t === 'math');
      this.h.work?.(q.id, near);
      return;
    }
    if (mod || e.altKey) return; // undo, copy, menus: the page's and the browser's
    const go = (q: Pos | Stop | undefined, keepGoal = false) => {
      e.preventDefault();
      // nowhere to go (End at the line's end): a selection still ends there, it is never left to be typed over
      if (!q) { if (!e.shiftKey && this.anchor) { this.anchor = null; this.place(); } return; }
      // Shift moves one end of a selection; without it a selection ends
      if (e.shiftKey) this.anchor ??= p; else this.anchor = null;
      this.pos = { id: q.id, run: q.run, at: q.at };
      if (!keepGoal) this.goal = null;
      this.place();
      this.reveal();
    };
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowRight': {
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        // ← or → on a selection: the caret to that end of it
        if (this.anchor && !e.shiftKey) { const [a, b] = ordered(doc, this.anchor, p); return go(dir < 0 ? a : b); }
        if (e.shiftKey) return go(step(doc, p, dir));
        // into a formula next to the caret: its box opens at that end
        const q = normal(doc, p), runs = (blockOf(doc, p.id) as PBlock | undefined)?.runs;
        const r = runs?.[q.run], nb = runs?.[q.run + dir];
        if (r?.t === 'text' && (dir > 0 ? q.at === r.s.length : q.at === 0) && nb?.t === 'math') { e.preventDefault(); return this.openMath(q.run + dir, dir < 0 ? 'end' : 'start'); }
        return go(step(doc, p, dir));
      }
      case 'ArrowUp': case 'ArrowDown': {
        const s = this.stopOf(p);
        if (!s) return;
        this.goal ??= s.x;
        const to = vertical(this.all, s, e.key === 'ArrowUp' ? -1 : 1, this.goal);
        return go(to, true);
      }
      case 'Home': case 'End': { const s = this.stopOf(p); return go(s && lineEnd(this.all, s, e.key === 'Home' ? -1 : 1)); }
      case 'Backspace': case 'Delete': {
        e.preventDefault();
        if (this.takeSel()) return this.edit(this.pos!, true);
        const to = erase(doc, p, e.key === 'Backspace' ? -1 : 1);
        // (two paragraphs joined, or letters gone: the pages around are patched, see patchPars)
        this.fastId = to.id;
        return this.edit(to);
      }
      case 'Enter': { e.preventDefault(); const had = this.takeSel(), from = this.pos!.id; const to = split(doc, this.pos!); if (!had) this.fastId = from; return this.edit(to, true); }
      case 'Escape': e.preventDefault(); if (this.anchor) { this.anchor = null; return this.place(); } this.input.blur(); return this.h.release();
      case 'Tab': e.preventDefault(); return;
    }
  }

  /** the place under the mouse */
  private at(e: MouseEvent): Stop | undefined {
    const pg = (e.target as HTMLElement).closest?.('.tx-page') as HTMLElement | null
      ?? [...this.pagesEl.children].find(c => { const r = c.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; }) as HTMLElement | undefined ?? null;
    if (!pg) return undefined;
    const r = pg.getBoundingClientRect(), z = r.width / (pg.offsetWidth || 1);
    const page = [...this.pagesEl.children].indexOf(pg);
    return hit(this.all, page, (e.clientX - r.left) / z / this.px, (e.clientY - r.top) / z / this.px);
  }

  /** press: the caret there (Shift: the selection to there); drag: select; a formula clicked without a
   *  drag opens to be written */
  private click(e: MouseEvent) {
    if (e.button !== 0 || !(e.target as HTMLElement).closest('.tx-page')) return;
    e.preventDefault();
    // another place in the diagram being written: written there (the diagram stays open)
    const w = this.writing;
    if (w?.cd) {
      const el = ((e.target as HTMLElement).closest('.tx-m') as HTMLElement | null) ?? this.nearCell(e);
      const b = el?.dataset.id === w.id ? blockOf(this.h.doc(), w.id) : undefined;
      if (b?.k === 'math' && el && (el.dataset.cell !== undefined || el.dataset.arrow !== undefined)) {
        if (el.classList.contains('tx-writing')) this.snap(); else this.openBlock(b, el);
        if (this.caretAt(e.clientX, e.clientY)) this.sync();
        this.input.focus({ preventScroll: true });
        // dragged from an object to another place: an arrow between them, its label next
        const d = this.writing?.cd, from = d && d.at.k === undefined ? { ...d.at } : null;
        if (!d || !from) return;
        let k = -1;
        const move = (m: MouseEvent) => {
          const t = partAt(d.cd, this.nearCell(m));
          if (!t || t.k !== undefined) return;
          const cell = cellAt(d.cd, from.r, from.c), dx = t.c - from.c, dy = t.r - from.r;
          if (k < 0 && !dx && !dy) return;
          if (k < 0) { cell.arrows.push({ dx, dy, above: '', below: '', kind: 'to', rest: [] }); k = cell.arrows.length - 1; d.grab = { k }; }
          const a = cell.arrows[k];
          if (a.dx === dx && a.dy === dy) return;
          a.dx = dx; a.dy = dy;
          this.cdSave();
        };
        const up = () => {
          window.removeEventListener('mousemove', move);
          window.removeEventListener('mouseup', up);
          if (k >= 0) this.cdDrop();
        };
        window.addEventListener('mousemove', move);
        window.addEventListener('mouseup', up);
        return;
      }
    }
    // in the formula being written: the caret goes where you clicked, and you keep writing
    if (this.writing && (e.target as HTMLElement).closest('.tx-writing')) {
      this.snap();
      if (this.caretAt(e.clientX, e.clientY)) { this.input.focus({ preventScroll: true }); this.sync(); }
      return;
    }
    const doc = this.h.doc(), s = this.at(e);
    if (!s) return;
    const was = this.pos;
    if (this.picked) this.pick(null);
    this.close(false);
    if (e.shiftKey && was) this.anchor ??= was; else this.anchor = null;
    // where in the formula the click landed, taken before the page takes the room: the paper slides
    // while the columns trade width (.42s), so by the mouseup the screen point is somewhere else
    const hitEl = ((e.target as HTMLElement).closest('.tx-m') as HTMLElement | null) ?? this.nearCell(e);
    const hb = hitEl?.getBoundingClientRect(), hit = hb && hb.width && hb.height ? { fx: (e.clientX - hb.left) / hb.width, fy: (e.clientY - hb.top) / hb.height } : undefined;
    this.focus(s);
    const from = { x: e.clientX, y: e.clientY }, down = e.shiftKey ? this.anchor : { id: s.id, run: s.run, at: s.at };
    let dragged = false;
    const move = (m: MouseEvent) => {
      if (!dragged && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 4) return;
      dragged = true;
      const t = this.at(m);
      if (!t) return;
      this.anchor = down; this.pos = { id: t.id, run: t.run, at: t.at };
      this.place();
    };
    const up = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      if (this.anchor && compare(doc, this.anchor, this.pos!) === 0) { this.anchor = null; this.place(); }
      if (dragged || e.shiftKey) return;
      // a formula clicked: its box opens (a line of maths, or a formula in the words)
      const m = ((e.target as HTMLElement).closest('.tx-m') as HTMLElement | null) ?? this.nearCell(e);
      const b = m?.dataset.id ? blockOf(doc, m.dataset.id) : undefined;
      if (b?.k === 'math' && (!b.lines.length || handRows(b))) { this.openBlock(b, m); if (this.caretAt(e.clientX, e.clientY, hit)) this.sync(); return; }
      if (b?.k === 'math') return this.pick(b.id);
      if (b?.k === 'p' && m!.dataset.run !== undefined) { this.pos = { id: b.id, run: Number(m!.dataset.run), at: 0 }; this.openMath(Number(m!.dataset.run), 'end'); if (this.caretAt(e.clientX, e.clientY, hit)) this.sync(); }
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  /** a double click: the word */
  private word(e: MouseEvent) {
    if ((e.target as HTMLElement).closest('.tx-m')) return;
    const s = this.at(e);
    if (!s) return;
    e.preventDefault();
    const [a, b] = wordAt(this.h.doc(), s);
    this.anchor = a; this.pos = b;
    this.place();
  }

  /* ---------- copy and paste ---------- */

  private copy(e: ClipboardEvent, cut: boolean) {
    // in a formula: what is selected, as LaTeX
    const w = this.writing;
    if (w) {
      e.preventDefault();
      const sel = w.e.selected();
      if (!sel.length) return;
      e.clipboardData?.setData('text/plain', latexOf(sel));
      if (cut) { this.snap(); w.e.cut(); this.sync(true); }
      return;
    }
    const doc = this.h.doc(), a = this.anchor, p = this.pos;
    if (!a || !p) return;
    e.preventDefault();
    e.clipboardData?.setData('text/plain', rangeText(doc, a, p));
    if (cut && this.takeSel()) this.edit(this.pos!, true);
  }

  /** text pasted at the caret: $…$ is maths as it says, the rest is words; a line break starts a
   *  paragraph. In a formula, the text is LaTeX and goes in at the caret as its tree. */
  private paste(t: string) {
    const w = this.writing;
    if (w) {
      this.snap();
      const atoms = parse(t.trim().replace(/^\$+|\$+$/g, ''));
      w.e.cut();
      for (const a of atoms) w.e.insert(a);
      return this.sync(true);
    }
    if (!this.pos) return;
    this.takeSel();
    // LaTeX source (from a paper, Overleaf, a .tex): typeset as the page sets a file
    if (/\\[a-zA-Z]+|\\\[|\$\$/.test(t)) return this.pasteTex(t);
    const doc = this.h.doc();
    let p = this.pos;
    t.replace(/\r\n?/g, '\n').split('\n').forEach((line, li) => {
      if (li) p = split(doc, p);
      for (const [k, piece] of line.split(/(\$[^$]+\$)/).entries()) {
        if (k % 2) {
          const m = insertMath(doc, p, piece.slice(1, -1));
          p = blockOf(doc, m.id)?.k === 'p' ? { ...m, at: 1 } : insert(doc, p, piece);
        } else if (piece) p = insert(doc, p, piece);
      }
    });
    this.edit(p, true);
  }

  /** LaTeX pasted on the paper: one paragraph goes in at the caret (its words keep their bold and
   *  italic, its formulas are formulas); more (sections, theorems, displays, lists) splits the
   *  paragraph at the caret and goes between. The paste's own \newcommands join the document's. */
  private pasteTex(t: string) {
    const doc = this.h.doc();
    // a whole document (from \documentclass to \end{document}) pasted on a blank page is that document:
    // its class and size, preamble, title and author, as Overleaf sets it
    if (/\\documentclass\b/.test(t) && t.includes('\\begin{document}') && doc.blocks.every(b => b.k === 'p' && !b.runs.length)) {
      const d = readLatex(t);
      for (const k of ['preamble', 'author', 'date', 'paper'] as const) delete doc[k];
      Object.assign(doc, { title: d.title, blocks: d.blocks }, d.preamble !== undefined ? { preamble: d.preamble } : {}, d.author !== undefined ? { author: d.author } : {}, d.date !== undefined ? { date: d.date } : {}, d.paper ? { paper: d.paper } : {});
      const first = writable(doc).find(id => !HEAD_IDS.includes(id as never));
      return this.edit(first ? start(doc, first) : this.pos!, true);
    }
    // (its definitions, in its preamble or among its words, join the document's preamble: the page draws
    // its maths with them, and they go out with the file)
    const frag = readLatex(t.includes('\\begin{document}') ? t : `${doc.preamble ?? ''}\n\\begin{document}\n${t}\n\\end{document}`);
    const fresh = takeDefs(frag.preamble ?? '')[1].map(d => d.trim()).filter(d => !(doc.preamble ?? '').includes(d));
    if (fresh.length && doc.preamble) doc.preamble += '\n' + fresh.join('\n');
    const blocks = frag.blocks.filter(b => !(b.k === 'p' && !b.runs.length));
    let p = this.pos!;
    if (!blocks.length) return;
    const one = blocks[0];
    if (blocks.length === 1 && one.k === 'p' && !one.list && !one.box) return this.edit(insertRuns(doc, p, one.runs), true);
    const cur = blockOf(doc, p.id);
    const after = split(doc, p);
    for (const x of blocks) if (cur?.box && !x.box) x.box = cur.box;
    doc.blocks.splice(doc.blocks.findIndex(b => b.id === after.id), 0, ...blocks);
    // the halves the caret split, when nothing was on one side, go
    const empty = (b: typeof cur) => b?.k === 'p' && !b.runs.length && !b.list;
    if (empty(cur) && doc.blocks.length > 1) doc.blocks.splice(doc.blocks.indexOf(cur!), 1);
    const nb = blockOf(doc, after.id);
    if (empty(nb) && doc.blocks.indexOf(nb!) < doc.blocks.length - 1) doc.blocks.splice(doc.blocks.indexOf(nb!), 1);
    const ids = writable(doc), last = [...blocks].reverse().find(b => ids.includes(b.id));
    p = last ? end(doc, last.id) : doc.blocks.some(b => b.id === after.id) ? after : end(doc, ids[ids.length - 1]);
    this.h.changed(true);
    this.edit(p, true);
  }

  /* ---------- maths ---------- */

  /** a formula in the words opens for writing: a new one at the caret ($), or the one at run `run` */
  private openMath(run?: number, at: 'start' | 'end' = 'end') {
    const doc = this.h.doc();
    if (!this.pos) return;
    if (run === undefined) {
      const b = blockOf(doc, this.pos!.id);
      if (b?.k !== 'p') return;
      this.pos = insertMath(doc, this.pos);
      run = this.pos.run;
      this.h.changed();
      // (drawn once, by write)
    }
    const b = blockOf(doc, this.pos!.id) as PBlock;
    const r = b.runs[run] as MathRun;
    this.write(b.id, run, r.latex, at);
  }

  /** \\ or Shift+Enter: a new row under the one being written; what was after the caret goes with it */
  private newRow() {
    const w = this.writing!, b = blockOf(this.h.doc(), w.id);
    if (b?.k !== 'math' || !handRows(b)) return;
    const k = w.row ?? 0, ed = w.e;
    let rest = '';
    if (!ed.caret.path.length && !ed.anchor) {
      const t = new MathEdit('');
      t.root = ed.root.splice(ed.caret.i);
      rest = t.latex;
    }
    w.cmd = null; w.env = undefined; w.sug = null; w.auto = null;
    ed.tidy();
    setRow(b, k, ed.latex);
    b.lines.splice(k, 0, { latex: rest, rule: '' });
    this.h.changed(true);
    this.goRow(k + 1, 'start', false);
  }

  /** ⌫ on an empty row: it goes, and the caret is at the end of the row above (the start of the next, for the first) */
  private dropRow() {
    const w = this.writing!, b = blockOf(this.h.doc(), w.id);
    if (b?.k !== 'math') return;
    const k = w.row ?? 0;
    if (k) b.lines.splice(k - 1, 1); else b.latex = b.lines.shift()!.latex;
    this.h.changed(true);
    this.goRow(Math.max(0, k - 1), k ? 'end' : 'start', false);
  }

  /** ⌫ at the start of a row: the row goes on the end of the row above */
  private joinRow() {
    const w = this.writing!, b = blockOf(this.h.doc(), w.id);
    if (b?.k !== 'math') return;
    const k = w.row ?? 0, rest = w.e.root;
    b.lines.splice(k - 1, 1);
    this.h.changed(true);
    this.goRow(k - 1, 'end', false);
    const at = w.e.root.length;
    w.e.root.push(...rest);
    w.e.caret = { path: [], i: at };
    this.sync();
  }

  /** to the row above (-1) or below (1) of the derivation being written: at x (where the caret was), or its start or end */
  private toRow(dir: -1 | 1, at: 'start' | 'end' | number): boolean {
    const w = this.writing!, b = blockOf(this.h.doc(), w.id);
    if (!w || w.run >= 0 || w.cd || b?.k !== 'math' || !handRows(b)) return false;
    const k = (w.row ?? 0) + dir;
    if (k < 0 || k > b.lines.length) return false;
    this.goRow(k, at);
    return true;
  }

  /** the formula becomes row k of the derivation (the row it leaves is kept, tidied) */
  private goRow(k: number, at: 'start' | 'end' | number, keep = true) {
    const w = this.writing!, b = blockOf(this.h.doc(), w.id);
    if (b?.k !== 'math') return;
    if (keep) {
      if (w.cmd && !w.env) { const name = w.cmd; if (this.mine()[name] !== undefined) w.e.take(0, this.mine()[name]); else w.e.command(name, true); }
      else if (w.cmd === null && w.sug && !w.auto) this.takeSug(w.sug.on);
      w.e.tidy();
      setRow(b, w.row ?? 0, w.e.latex);
    }
    w.cmd = null; w.env = undefined; w.sug = null; w.auto = null; w.kept = null; w.gap = null; w.noAuto = false;
    w.undo = []; w.redo = [];
    w.row = k;
    w.e = new MathEdit(rowOf(b, k));
    w.e.caret = { path: [], i: at === 'start' ? 0 : w.e.root.length };
    this.draw();
    // up and down keep the caret's place across, as in a text editor
    const el = this.pagesEl.querySelector<HTMLElement>('.tx-writing');
    if (typeof at === 'number' && el) { const r = el.getBoundingClientRect(); this.caretAt(at, r.top + r.height / 2); }
    this.sync();
  }

  /** a line of maths opens for writing over itself */
  openBlock(b: MBlock, el?: HTMLElement | null, was?: CdAt, from: 'start' | 'end' = 'end') {
    this.pos = null;
    const w = this.writing;
    // the diagram being written: the place clicked in it, as it stands now
    const cd = w?.cd && w.id === b.id ? w.cd.cd : readCD(b.latex);
    // a derivation: the row clicked (or the first or last, by where the caret comes from)
    if (!cd) {
      const row = !b.lines.length || !handRows(b) ? 0 : el?.dataset.run !== undefined ? Math.min(Number(el.dataset.run), b.lines.length) : from === 'start' ? 0 : b.lines.length;
      return this.write(b.id, -1, rowOf(b, row), from, undefined, row);
    }
    // a diagram: the object (or label) clicked, else the first object
    const at: CdAt = partAt(cd, el) ?? (was && cd.rows[was.r]?.[was.c] && (was.k === undefined || cd.rows[was.r][was.c].arrows[was.k]) ? was : { r: 0, c: 0 });
    if (w?.cd && w.id === b.id) return this.cdGo(at, 'end');
    this.write(b.id, -1, partOf(cd, at), 'end', { cd, at });
  }

  /** a click by an empty place of the diagram being written (its +), or close by an object */
  private nearCell(e: MouseEvent): HTMLElement | null {
    let best: HTMLElement | null = null, bd = 14;
    this.pagesEl.querySelectorAll<HTMLElement>('.tx-ghost.tx-cdon, .tx-m[data-cell]').forEach(el => {
      const r = ((el.querySelector('path') as Element | null) ?? el).getBoundingClientRect();
      const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = el; }
    });
    return best;
  }

  /** the diagram as written with the part being written put in (its marked formula while drawn) */
  private cdWith(d: CdEdit, latex: string): string {
    const cd = structuredClone(d.cd);
    setPart(cd, d.at, latex);
    return cdLatex(cd);
  }

  /** the diagram written on: another object or label becomes the formula (the caret at its start or end) */
  private cdGo(at: CdAt, caret: 'start' | 'end') {
    const w = this.writing!, d = w.cd!;
    setPart(d.cd, d.at, w.e.latex);
    d.at = at;
    const e = new MathEdit(partOf(d.cd, at));
    e.caret = { path: [], i: caret === 'start' ? 0 : e.root.length };
    w.e = e; w.cmd = null; w.sug = null; w.auto = null; w.undo = []; w.redo = [];
    this.cdSave();
  }

  /** the diagram's change kept (one undo step for the page) and drawn */
  private cdSave() {
    const w = this.writing!, d = w.cd!, doc = this.h.doc(), b = blockOf(doc, w.id);
    if (b?.k === 'math') b.latex = cdLatex(d.cd);
    this.h.changed(true);
    this.draw();
    this.reveal();
  }

  /** an arrow drawn by Alt+arrows: the first press takes the arrow that leaves that way (or a new one),
   *  each press after moves its tip a cell; letting Alt go puts it down and its label is written next */
  private cdGrab(dr: number, dc: number) {
    const w = this.writing!, d = w.cd!;
    setPart(d.cd, d.at, w.e.latex);
    const cell = cellAt(d.cd, d.at.r, d.at.c);
    if (!d.grab) {
      if (d.at.k !== undefined) d.grab = { k: d.at.k };
      else {
        let k = cell.arrows.findIndex(a => Math.sign(a.dy) === dr && Math.sign(a.dx) === dc);
        if (k < 0) { cell.arrows.push({ dx: dc, dy: dr, above: '', below: '', kind: 'to', rest: [] }); k = cell.arrows.length - 1; }
        d.grab = { k };
        growTo(d, d.at.r + cell.arrows[k].dy, d.at.c + cell.arrows[k].dx);
        return this.cdSave();
      }
    }
    const a = cell.arrows[d.grab.k];
    if (!a) { d.grab = null; return; }
    a.dx += dc; a.dy += dr;
    growTo(d, d.at.r + a.dy, d.at.c + a.dx);
    this.cdSave();
  }

  /** Alt let go: the arrow drawn is put down (back on its own cell it goes) and its label is next */
  private cdDrop() {
    const w = this.writing, d = w?.cd;
    if (!d?.grab) return;
    const cell = cellAt(d.cd, d.at.r, d.at.c), k = d.grab.k, a = cell.arrows[k];
    d.grab = null;
    if (!a) return;
    if (!a.dx && !a.dy) {
      cell.arrows.splice(k, 1);
      if (d.at.k !== undefined) { d.at = { r: d.at.r, c: d.at.c }; w!.e = new MathEdit(cell.obj); w!.e.caret = { path: [], i: w!.e.root.length }; }
      trimCD(d.cd);
      return this.cdSave();
    }
    if (d.at.k === k) return this.cdSave();
    this.cdGo({ r: d.at.r, c: d.at.c, k, side: a.below && !a.above ? 'below' : 'above' }, 'end');
  }

  /** keys that move about a diagram; false: the key is the formula's own */
  private cdKey(e: KeyboardEvent): boolean {
    const w = this.writing!, d = w.cd!, ed = w.e, at = d.at;
    const top = !ed.caret.path.length, atEnd = top && ed.caret.i === ed.root.length, atStart = top && ed.caret.i === 0;
    const go = (fn: () => void) => { e.preventDefault(); fn(); return true; };
    const v = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } as Record<string, [number, number]>)[e.key];
    if (e.altKey && v && !e.ctrlKey && !e.metaKey) return go(() => this.cdGrab(v[0], v[1]));
    if (e.ctrlKey || e.metaKey || e.altKey || w.cmd !== null || w.sug || w.auto || ed.anchor) return false;
    const cell = cellAt(d.cd, at.r, at.c);
    if (at.k !== undefined) {
      const a = cell.arrows[at.k];
      if (!a) return false;
      // a label: ↑↓ the arrow's look, Tab its other side, Esc (or out at its ends) back to the object
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return go(() => {
        const n = (arrowLook(a) + (e.key === 'ArrowDown' ? 1 : -1) + ARROWS.length) % ARROWS.length;
        a.kind = ARROWS[n].kind; if (ARROWS[n].dash) a.dash = 'dashed'; else delete a.dash;
        this.cdSave();
      });
      if (e.key === 'Tab') return go(() => {
        const side = at.side === 'below' ? 'below' : 'above', other = side === 'above' ? 'below' : 'above';
        setPart(d.cd, at, ed.latex);
        [a[side], a[other]] = [a[other], a[side]];
        d.at = { ...at, side: other };
        this.cdSave();
      });
      if (e.key === 'Escape' || e.key === 'Enter' || (e.key === 'ArrowLeft' && atStart) || (e.key === 'ArrowRight' && atEnd) || (e.key === 'Backspace' && !ed.root.length))
        return go(() => this.cdGo({ r: at.r, c: at.c }, 'end'));
      return false;
    }
    // an object: the arrows at its ends go to the next object that way (a new row or column past the
    // edge when this one has something in it; out of the diagram when it is empty)
    const move = (dr: number, dc: number, caret: 'start' | 'end') => go(() => {
      const r = at.r + dr, c = at.c + dc, C = Math.max(...d.cd.rows.map(x => x.length));
      if (r < 0 || c < 0 || r >= d.cd.rows.length || c >= C) {
        if (!ed.root.length && !cell.arrows.length) return this.close(true, dr + dc > 0 ? 1 : -1);
        setPart(d.cd, at, ed.latex);
        growTo(d, r, c);
      }
      this.cdGo({ r: d.at.r + (r < 0 ? 0 : dr), c: d.at.c + (c < 0 ? 0 : dc) }, caret);
    });
    if (e.key === 'ArrowRight' && atEnd) return move(0, 1, 'start');
    if (e.key === 'ArrowLeft' && atStart) return move(0, -1, 'end');
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && top) return move(e.key === 'ArrowUp' ? -1 : 1, 0, 'end');
    if (e.key === 'Tab') return go(() => {
      // Tab: the next object in reading order (a new one at the end of the row), Shift+Tab the one before
      const flat = d.cd.rows.flatMap((row, r) => row.map((_, c) => ({ r, c })));
      const i = flat.findIndex(p => p.r === at.r && p.c === at.c) + (e.shiftKey ? -1 : 1);
      if (i >= 0 && i < flat.length) return this.cdGo(flat[i], 'end');
      if (!e.shiftKey) { setPart(d.cd, at, ed.latex); cellAt(d.cd, at.r, at.c + 1); this.cdGo({ r: at.r, c: at.c + 1 }, 'end'); }
    });
    return false;
  }

  private write(id: string, run: number, latex: string, at: 'start' | 'end', cd?: CdEdit, row?: number) {
    this.close(false);
    const e = new MathEdit(latex);
    e.caret = { path: [], i: at === 'start' ? 0 : e.root.length };
    this.writing = { id, run, e, cmd: null, sug: null, kept: null, undo: [], redo: [], ...(cd ? { cd } : {}), ...(row ? { row } : {}) };
    this.anchor = null;
    this.input.focus({ preventScroll: true });
    if (blockOf(this.h.doc(), id)?.k === 'p') this.fastId = id;
    this.draw();
    // the switch is seen: the corner ticks open out from the formula's ends (SMOOTH, never a plain fade)
    this.pagesEl.querySelectorAll('.tx-writing').forEach(el => {
      el.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3,.6,.2,1)', pseudoElement: '::before' });
      el.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3,.6,.2,1)', pseudoElement: '::after' });
    });
    this.h.moved?.();
  }

  /** a click in the formula being written: the caret goes to the place nearest it. Each place the
   *  caret can stand is drawn off sight in the same size, all in one layout, and the nearest wins
   *  (across first, then up and down, so a click by a power's foot goes after it, not into it). */
  private caretAt(x: number, y: number, hit?: { fx: number; fy: number }) {
    const w = this.writing;
    const ms = [...this.pagesEl.querySelectorAll<HTMLElement>('.tx-writing')];
    if (!w || ms.length !== 1) return false;
    const m = ms[0], box = m.getBoundingClientRect();
    // the click as a share of the formula it hit, put back where the formula is now
    if (hit) { x = box.left + hit.fx * box.width; y = box.top + hit.fy * box.height; }
    const places = w.e.places(), keep = w.e.caret;
    const probe = m.cloneNode(false) as HTMLElement;
    probe.classList.remove('tx-writing');
    probe.removeAttribute('data-id');
    Object.assign(probe.style, { visibility: 'hidden', pointerEvents: 'none' });
    const look = (l: string) => (w.cd ? mathHtml(w.cd.at.k !== undefined ? `\\scriptstyle ${l}` : l, false) : mathHtml(l, w.run < 0));
    probe.innerHTML = places.map(c => { w.e.caret = c; return `<span style="position:absolute;left:0;top:0">${look(marked(w.e))}</span>`; }).join('');
    w.e.caret = keep;
    m.after(probe);
    let best = -1, bestD = Infinity;
    [...probe.children].forEach((ch, n) => {
      const r = markAt(ch, 'tx-caret');
      if (!r) return;
      const o = (ch.firstElementChild ?? ch).getBoundingClientRect(), k = m.querySelector('.katex')?.getBoundingClientRect() ?? box;
      const cx = r.x - o.left + k.left, top = r.top - o.top + k.top;
      const dy = y < top ? top - y : y > top + r.height ? y - top - r.height : 0;
      const d = Math.abs(x - cx) + 2 * dy;
      if (d < bestD - 0.01) { bestD = d; best = n; }
    });
    const log = (globalThis as { __caretAtLog?: unknown[] }).__caretAtLog;
    if (log) log.push({ x, y, hit, box: [box.left, box.top, box.width, box.height], k: m.querySelector('.katex')?.getBoundingClientRect().toJSON(), best, c: [...probe.children].map(ch => { const r = markAt(ch, 'tx-caret'); const o = (ch.firstElementChild ?? ch).getBoundingClientRect(); return r && [r.x - o.left, r.top - o.top, r.height, r.end]; }) });
    probe.remove();
    if (best < 0) return false;
    w.e.caret = places[best];
    w.e.anchor = null;
    w.cmd = null;
    return true;
  }

  /** the formula's caret where KaTeX drew it, and the formula tinted: you see you are in maths */
  private placeMath() {
    const w = this.writing!;
    this.selEl.replaceChildren();
    const cd = w.cd, cn = cd ? String(cellNo(cd.cd, cd.at)) : '', an = cd ? String(arrowNo(cd.cd, cd.at)) : '';
    const ms = [...this.pagesEl.querySelectorAll<HTMLElement>('.tx-m')].filter(m => m.dataset.id === w.id && (w.run < 0 ? m.dataset.run === undefined || m.dataset.run === String(w.row ?? 0) : m.dataset.run === String(w.run))
      && (!cd || (cd.at.k === undefined ? m.dataset.cell === cn : m.dataset.arrow === an && m.dataset.side === (cd.at.side ?? 'above'))));
    // in a diagram: the arrow being drawn, or the one whose label is written, in the accent
    const grab = cd?.grab ? String(arrowNo(cd.cd, { ...cd.at, k: cd.grab.k })) : cd && cd.at.k !== undefined ? an : null;
    this.pagesEl.querySelectorAll<SVGElement>('.tx-path').forEach(p => p.classList.toggle('tx-grab', grab !== null && p.dataset.id === w.id && p.dataset.arrow === grab));
    this.pagesEl.querySelectorAll<SVGElement>('.tx-ghost').forEach(p => p.classList.toggle('tx-cdon', !!cd && p.dataset.id === w.id));
    this.pagesEl.querySelectorAll('.tx-writing').forEach(m => { if (!ms.includes(m as HTMLElement)) m.classList.remove('tx-writing'); });
    ms.forEach(m => m.classList.add('tx-writing'));
    const r = markAt(this.pagesEl, 'tx-caret');
    this.caretEl.classList.add('tx-mcaret');
    this.caretEl.hidden = !r || document.activeElement !== this.input;
    if (!r) return;
    // what was just typed rises into its place, as the stage's pieces travel (SMOOTH, not a fade)
    if (this.rise) {
      this.rise = false;
      const typed = motion() ? (r.end ? r.el : r.el.previousElementSibling) as HTMLElement | null : null;
      typed?.animate([{ transform: 'translateY(.22em) scale(.86)' }, { transform: 'none' }], { duration: 140, easing: 'cubic-bezier(.3,.6,.2,1)' });
    }
    const o = this.el.getBoundingClientRect(), z = o.width / (this.el.offsetWidth || 1);
    const left = (r.x - o.left) / z, top = (r.top - o.top) / z;
    Object.assign(this.caretEl.style, { left: `${left}px`, top: `${top}px`, height: `${Math.max(4, r.height / z)}px` });
    Object.assign(this.input.style, { left: `${left}px`, top: `${top}px` });
    this.caretEl.classList.toggle('b2');
    // a selection in the formula: one band from the caret to its other end, as tall as the taller
    const q = markAt(this.pagesEl, 'tx-sel-end');
    if (q) {
      const x0 = Math.min(r.x, q.x), x1 = Math.max(r.x, q.x);
      const y0 = Math.min(r.top, q.top), y1 = Math.max(r.top + r.height, q.top + q.height), band = document.createElement('div');
      band.style.cssText = `left:${(x0 - o.left) / z}px;top:${(y0 - o.top) / z}px;width:${(x1 - x0) / z}px;height:${(y1 - y0) / z}px`;
      this.selEl.replaceChildren(band);
    }
    this.drawSugs(ms, left);
    this.h.moved?.();
  }

  /** the menu above the formula: one card a choice, the first (or the one the arrows are on) lit.
   *  It sits above the line, starting at the word it replaces, and never covers the formula. */
  private drawSugs(ms: HTMLElement[], caretX: number) {
    const w = this.writing, s = w?.sug;
    if (w?.cd && w.cd.at.k !== undefined && !s && ms.length) return this.drawArrows(ms);
    if (!w || !s || !ms.length) { this.sugEl.hidden = true; this.sugKey = ''; clearTimeout(this.sugTimer); return; }
    const auto = !!w.auto, key = (auto ? 'auto|' : '') + s.word + '|' + s.items.map(i => i[0]).join('|');
    if (key !== this.sugKey) {
      const look = (t: string) => katex.renderToString(t.replace(/\{\}/g, '{\\square}').replace(/\[\]/g, '[\\square]'), { throwOnError: false, output: 'html', strict: 'ignore', displayMode: false });
      this.sugEl.innerHTML = '<div class="sg-row">' + s.items.map(([t, name], i) => `<button type="button" data-i="${i}" title="${esc(name)}"><span class="sg-look">${look(t)}</span><span class="sg-name">${esc(name)}</span></button>`).join('') + '</div>'
        + `<div class="tx-sugs-k">${auto ? '←→ other forms · ⌫ back to letters' : '←→ choose · Tab takes · Esc keeps'}</div>`;
      const fresh = this.sugEl.hidden;
      this.sugKey = key;
      clearTimeout(this.sugTimer);
      const show = () => {
        this.sugEl.hidden = false;
        if (fresh) this.sugEl.animate([{ transform: 'translateY(6px) scale(.97)' }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.3,.6,.2,1)' });
      };
      // a word that may still grow (in → int, a capital R) shows its menu only when you pause on it, so
      // fast typing never flickers through ∈ on the way to ∫; a word already made maths shows at once
      if (auto || !fresh) show();
      else {
        this.sugEl.hidden = true;
        this.sugTimer = window.setTimeout(() => { if (this.sugKey === key && this.writing?.sug) { show(); this.placeMath(); } }, 320);
        return;
      }
    }
    this.sugEl.querySelectorAll<HTMLElement>('[data-i]').forEach((b, i) => b.classList.toggle('on', i === s.on));
    // above the line the formula stands on, from where the word starts
    const o = this.el.getBoundingClientRect(), z = o.width / (this.el.offsetWidth || 1);
    const top = Math.min(...ms.map(m => m.getBoundingClientRect().top));
    const h = this.sugEl.offsetHeight, wd = this.sugEl.offsetWidth;
    const x = Math.max(4, Math.min(this.el.clientWidth - wd - 4, caretX - 14));
    Object.assign(this.sugEl.style, { left: `${x}px`, top: `${(top - o.top) / z - h - 8}px` });
  }

  /** over an arrow whose label is written: its looks, the one it has lit (↑↓ or a click changes it) */
  private drawArrows(ms: HTMLElement[]) {
    const d = this.writing!.cd!, a = cellAt(d.cd, d.at.r, d.at.c).arrows[d.at.k!];
    if (!a) return;
    const key = 'arrows';
    if (this.sugKey !== key) {
      const look = (t: string) => katex.renderToString(t, { throwOnError: false, output: 'html', strict: 'ignore' });
      this.sugEl.innerHTML = '<div class="sg-row tx-arrows">' + ARROWS.map((x, i) => `<button type="button" data-k="${i}" title="${esc(x.name)}"><span class="sg-look">${look(x.look)}</span></button>`).join('') + '</div>'
        + '<div class="tx-sugs-k"><b class="tx-arrow-name"></b> · ↑↓ another arrow · Tab label to the other side · Alt+arrows move its end · Esc back</div>';
      const fresh = this.sugEl.hidden;
      this.sugKey = key;
      this.sugEl.hidden = false;
      if (fresh) this.sugEl.animate([{ transform: 'translateY(6px) scale(.97)' }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.3,.6,.2,1)' });
    }
    const on = arrowLook(a);
    this.sugEl.querySelectorAll<HTMLElement>('[data-k]').forEach((b, i) => b.classList.toggle('on', i === on));
    this.sugEl.querySelector('.tx-arrow-name')!.textContent = ARROWS[on].name;
    const o = this.el.getBoundingClientRect(), z = o.width / (this.el.offsetWidth || 1);
    const paths = [...this.pagesEl.querySelectorAll<SVGElement>('.tx-path.tx-grab')];
    const rs = [...ms, ...paths].map(m => m.getBoundingClientRect());
    const top = Math.min(...rs.map(r => r.top)), mid = (Math.min(...rs.map(r => r.left)) + Math.max(...rs.map(r => r.right))) / 2;
    const h = this.sugEl.offsetHeight, wd = this.sugEl.offsetWidth;
    const x = Math.max(4, Math.min(this.el.clientWidth - wd - 4, (mid - o.left) / z - wd / 2));
    Object.assign(this.sugEl.style, { left: `${x}px`, top: `${(top - o.top) / z - h - 8}px` });
  }

  /** an arrow's look picked in its menu */
  private arrowTake(i: number) {
    const d = this.writing?.cd, a = d && d.at.k !== undefined ? cellAt(d.cd, d.at.r, d.at.c).arrows[d.at.k] : undefined;
    if (!a) return;
    a.kind = ARROWS[i].kind; if (ARROWS[i].dash) a.dash = 'dashed'; else delete a.dash;
    this.cdSave();
  }

  /** the formula as it is, kept before a key changes it */
  private snap() {
    const w = this.writing!;
    const now = { root: JSON.stringify(w.e.root), caret: JSON.stringify(w.e.caret) };
    const last = w.undo[w.undo.length - 1];
    if (last && last.root === now.root && last.caret === now.caret) return;
    w.undo.push(now);
    if (w.undo.length > 300) w.undo.shift();
    w.redo = [];
  }
  /** Ctrl+Z (back) or Ctrl+Y (forward) inside the formula; false when there is nothing to step to */
  private step(back: boolean): boolean {
    const w = this.writing!, from = back ? w.undo : w.redo, to = back ? w.redo : w.undo;
    const s = from.pop();
    if (!s) return false;
    to.push({ root: JSON.stringify(w.e.root), caret: JSON.stringify(w.e.caret) });
    w.e.root = JSON.parse(s.root);
    w.e.caret = JSON.parse(s.caret);
    w.e.anchor = null;
    w.cmd = null;
    this.sync();
    return true;
  }

  /** a key was just typed in the formula: it rises into place when drawn */
  private rise = false;

  /** the formula written back into the document, and set again */
  private sync(step = false) {
    const w = this.writing;
    if (!w) return;
    const doc = this.h.doc(), b = blockOf(doc, w.id), latex = w.e.latex;
    if (b?.k === 'p' && b.runs[w.run]?.t === 'math') { const r = b.runs[w.run] as MathRun; r.latex = latex; delete r.src; }
    else if (b?.k === 'math' && w.cd) { setPart(w.cd.cd, w.cd.at, latex); b.latex = cdLatex(w.cd.cd); }
    else if (b?.k === 'math') setRow(b, w.row ?? 0, latex);
    this.suggest();
    this.h.changed(step);
    if (b?.k === 'p') this.fastId = w.id;
    this.draw();
    this.reveal();
  }

  /** the document's own words (its \newcommand macros) */
  private mine() { return ownWords(this.h.doc().preamble); }

  /** the chips for the letters before the caret, if they are a word */
  private suggest() {
    const w = this.writing;
    if (!w || w.auto) return;
    // letters given back by ⌫ stay letters: no menu on them until a key that is not a letter
    const L = w.cmd === null && !w.e.anchor && !w.noAuto && !w.e.inText() ? w.e.letters() : '';
    const s = L ? suggest(L, this.mine()) : null;
    const sig = L + JSON.stringify(w.e.caret);
    w.sug = s && w.kept !== sig ? { ...s, on: w.sug?.word === s.word ? w.sug.on : 0 } : null;
  }

  /** chip i taken: its word becomes its maths */
  private takeSug(i: number) {
    const w = this.writing!, s = w.sug!;
    w.e.take(s.word.length, s.items[i][0]);
    w.sug = null;
  }

  /** what the toolbar shows while maths is written: null in words */
  get maths(): { sug: { word: string; items: Choice[]; on: number } | null } | null {
    return this.writing ? { sug: this.writing.sug } : null;
  }
  /** a chip clicked in the toolbar */
  mathTake(i: number) {
    const w = this.writing;
    if (!w?.sug) return;
    this.snap();
    // a word already made maths: the form clicked takes its place
    if (w.auto) {
      const a = w.auto;
      w.e.root = JSON.parse(a.root); w.e.caret = JSON.parse(a.caret); w.e.anchor = null;
      w.e.take(a.word.length, a.items[i][0]);
      w.auto = null; w.sug = null;
      return this.sync(true);
    }
    this.takeSug(i);
    this.sync(true);
  }
  /** a maths button in the toolbar: a key (^ _ /) or a piece of LaTeX with slots to fill */
  mathInsert(k: string) {
    const w = this.writing;
    if (!w) return;
    this.snap();
    if (k === '^' || k === '_' || k === '/') w.e.key(k); else w.e.take(0, k);
    this.input.focus({ preventScroll: true });
    this.sync(true);
  }

  /** characters typed in a formula: into its tree; \name becomes a command when the name ends */
  private mathType(s: string) {
    const w = this.writing!;
    this.snap();
    for (const c of s) {
      const letter = /[a-zA-Z]/.test(c);
      // a word that became maths at once: any key but the menu's own lets its menu go
      if (w.auto) { w.auto = null; w.sug = null; }
      if (!letter) w.noAuto = false;
      // chips showing: a letter goes on with the word, any other key (a space, a digit, a sign) takes
      // the first and then does what it does (sin2x is sin 2x: a digit is maths, never a pick)
      // a subscript after a word with an operator among its forms (inf_x): the operator, as in LaTeX
      if (w.cmd === null && w.sug && !letter) this.takeSug(c === '_' && !w.sug.on ? Math.max(0, w.sug.items.findIndex(([t]) => /^\\(inf|sup|lim|max|min|limsup|liminf)$/.test(t))) : w.sug.on);
      // a word waiting (in, sin) and a letter that can't go on with it: the word, then the letter
      else if (w.cmd === null && w.sug && ends(w.e.letters(), w.sug.word, c, this.mine())) this.takeSug(w.sug.on);
      if (w.cmd !== null) {
        if (/[a-zA-Z]/.test(c)) { w.cmd += c; continue; }
        const name = w.cmd;
        w.cmd = null;
        // \begin{pmatrix} … \end{pmatrix} as LaTeX types it: the name in braces is the environment's
        if ((name === 'begin' || name === 'end') && c === '{') { w.cmd = ''; w.env = name; continue; }
        if (w.env) {
          const env = w.env; w.env = undefined;
          if (env === 'begin' && name === 'tikzcd') { this.command('grid:tikzcd'); return; }
          if (env === 'begin') w.e.command(name, true);
          else w.e.leave(name);
          if (c === '}') continue;
        }
        // \ and a sign: the control symbols LaTeX has (\{ \, \|); any other sign is just itself
        if (!name) {
          // \\ ends a row: in a matrix its row, in a line of maths the line (a derivation's next row)
          if (c === '\\') { if (w.run < 0 && !w.cd && !w.e.inEnv()) this.newRow(); else w.e.key('newrow'); continue; }
          if (c === '{') { w.e.bracket('\\{'); continue; }
          if (c === '}') { w.e.closeBracket('\\}'); continue; }
          if ('{},;:!| #%&$_'.includes(c)) { if (c !== ' ') w.e.insert({ k: 'sym', t: '\\' + c }); continue; }
        }
        else if (name === 'left' && '([|.'.includes(c)) { w.e.openDelim(c); continue; }
        else if (this.mine()[name] !== undefined) w.e.take(0, this.mine()[name]);
        // \frac12 (a character right after the name) is TeX's one-token reading; \frac then a space is the structure, Tab between its slots
        else w.e.command(name, c !== ' ');
        if (c === ' ') continue;
      }
      if (c === '`' || c === '$') {
        // `` (or $$) on an empty line: a line of maths of its own
        const doc = this.h.doc(), b = blockOf(doc, w.id);
        if (!w.e.root.length && b?.k === 'p' && b.runs.length === 1) {
          this.writing = null;
          const m: MBlock = { id: b.id, k: 'math', latex: '', lines: [], ...(b.box ? { box: b.box } : {}) };
          doc.blocks[doc.blocks.indexOf(b)] = m;
          this.h.changed();
          return this.openBlock(m);
        }
        this.close(true, 1);
        return;
      }
      if (c === '\\') { w.cmd = ''; continue; }
      if (c === '\n') continue;
      // the differential after an integral, typed with a space before it, as books set it: f(x)\,dx
      if (c === 'd' && w.gap === JSON.stringify(w.e.caret) && w.e.row().slice(0, w.e.caret.i).some(a => a.k === 'sym' && /^\\i*o?int$/.test(a.t))) w.e.insert({ k: 'sym', t: '\\,' });
      w.gap = null;
      w.e.key(c);
      if (c === ' ') w.gap = JSON.stringify(w.e.caret);
      this.rise = c !== ' ';
      this.suggest();
      // a word with nothing else it could become is maths the moment it is typed (pi, sqrt, theta),
      // as in Desmos; its menu stays open on the other forms (←→), and ⌫ gives the letters back
      const n = w.cmd === null && letter && !w.noAuto && !w.e.inText() ? now(w.e.letters(), this.mine()) : null;
      if (n) {
        const back = { root: JSON.stringify(w.e.root), caret: JSON.stringify(w.e.caret) };
        this.snap();
        w.e.take(n.word.length, n.items[0][0]);
        w.auto = { ...back, word: n.word, items: n.items, on: 0 };
        w.sug = n.items.length > 1 ? { ...n, on: 0 } : null;
      }
    }
    this.sync();
  }

  /** keys on a formula being written (characters come as typed text: mathType) */
  private mathKey(e: KeyboardEvent) {
    const w = this.writing!, ed = w.e;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const { id, run } = w, row = w.row ?? 0; this.close(true, 1); return this.h.work?.(id, run < 0 && row ? row : run); }
    // undo and redo step through the formula's keys; past its first key they are the page's
    if (mod && /^[zZyY]$/.test(e.key)) {
      const back = /^[zZ]$/.test(e.key) && !e.shiftKey;
      e.preventDefault(); e.stopPropagation();
      if (this.step(back)) return;
      if (!back) return;
      // in a diagram: its last change undone, and you go on writing it where you were
      if (w.cd) {
        const { id } = w, at = w.cd.at;
        this.writing = null;
        this.h.undo?.();
        const b = blockOf(this.h.doc(), id);
        if (b?.k === 'math' && readCD(b.latex)) this.openBlock(b, null, at);
        return;
      }
      this.close(true, 1);
      return this.h.undo?.();
    }
    if (w.cd && this.cdKey(e)) return;
    // a selection in the formula: Shift+arrows grow it, Ctrl+A takes the whole formula
    if (mod && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); e.stopPropagation(); w.cmd = null; ed.selectAll(); return this.sync(); }
    if (e.shiftKey && !mod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      w.cmd = null; w.sug = null;
      if (e.key === 'Home' || e.key === 'End') { const n = e.key === 'Home' ? 0 : ed.row().length; if (!ed.anchor) ed.anchor = { ...ed.caret }; ed.caret = { path: ed.caret.path, i: n }; if (ed.anchor.i === n) ed.anchor = null; }
      else ed.select(e.key === 'ArrowLeft' ? -1 : 1);
      return this.sync();
    }
    if (mod || e.altKey) return;
    const done0 = (fn: () => void) => { e.preventDefault(); fn(); };
    if (ed.anchor && (e.key.startsWith('Arrow') || e.key === 'Escape' || e.key === 'Home' || e.key === 'End')) {
      return done0(() => { if (e.key.startsWith('Arrow')) ed.key(e.key); else ed.anchor = null; this.sync(); });
    }
    if (w.auto) {
      const a = w.auto, back = () => { w.e.root = JSON.parse(a.root); w.e.caret = JSON.parse(a.caret); w.e.anchor = null; };
      // the other forms of what the word became, in its place (the formula shows each as you go)
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && a.items.length > 1) return done0(() => {
        a.on = (a.on + (e.key === 'ArrowRight' ? 1 : -1) + a.items.length) % a.items.length;
        back();
        w.e.take(a.word.length, a.items[a.on][0]);
        if (w.sug) w.sug.on = a.on;
        this.rise = true;
        this.sync();
      });
      // ⌫ at once: the letters as typed (they stay letters until a key that is not a letter)
      if (e.key === 'Backspace') return done0(() => { this.snap(); back(); w.auto = null; w.sug = null; w.noAuto = true; this.sync(); });
      if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Enter') return done0(() => { w.auto = null; w.sug = null; this.placeMath(); });
      w.auto = null; w.sug = null;
    }
    if (w.sug) {
      const s = w.sug;
      // the arrows move between the choices while the menu is open; a lone capital (R, N) is
      // mostly a variable, so there they still move the caret (as R^2 then → must leave the power)
      if (e.key.startsWith('Arrow') && !this.sugEl.hidden) return done0(() => { s.on = (s.on + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + s.items.length) % s.items.length; this.placeMath(); });
      // a menu not shown yet (you didn't pause): the word is taken and the key does what it always does
      if (this.sugEl.hidden && (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Enter')) { this.snap(); this.takeSug(s.on); w.sug = null; }
      else {
        if (e.key === 'Escape') return done0(() => { w.kept = w.e.letters() + JSON.stringify(w.e.caret); w.sug = null; this.placeMath(); });
        if (e.key === 'Tab' || e.key === 'Enter') return done0(() => { this.snap(); this.takeSug(s.on); this.sync(true); });
      }
    }
    const pending = w.cmd !== null;
    const top = !ed.caret.path.length, atEnd = top && ed.caret.i === ed.root.length, atStart = top && ed.caret.i === 0;
    const doc = this.h.doc(), b = blockOf(doc, w.id);
    const done = (fn: () => void) => { e.preventDefault(); fn(); };
    switch (e.key) {
      case 'Backspace':
        this.snap();
        if (pending) return done(() => { w.cmd = w.cmd!.length ? w.cmd!.slice(0, -1) : null; if (w.cmd === '') w.cmd = ''; this.sync(); });
        // an empty row of a derivation goes, and you are at the end of the row above
        if (!ed.root.length && w.run < 0 && !w.cd && b?.k === 'math' && b.lines.length && handRows(b)) return done(() => this.dropRow());
        // at the start of a row: it joins the row above (the caret where they meet), as lines of text do
        if (atStart && !ed.anchor && (w.row ?? 0) > 0 && !w.cd && b?.k === 'math' && handRows(b)) return done(() => this.joinRow());
        if (!ed.root.length) return done(() => this.close(true, -1));
        return done(() => { ed.key('Backspace'); this.sync(); });
      case 'Escape': return done(() => { if (pending) { w.cmd = null; w.env = undefined; return this.sync(); } this.close(true, 1); });
      case 'Enter': case 'Tab':
        // Shift+Enter (as \\ does): the next row of a derivation, lined up at its =
        if (e.key === 'Enter' && e.shiftKey && w.run < 0 && !w.cd && !ed.inEnv() && b?.k === 'math' && handRows(b)) return done(() => { if (pending) this.mathType(' '); this.newRow(); });
        if (pending) return done(() => this.mathType(' '));
        if (e.key === 'Tab' && !top) return done(() => { ed.key('Tab'); this.sync(); });
        if (e.key === 'Enter' && ed.inEnv()) return done(() => { this.snap(); ed.key('newrow'); this.sync(); });
        // Enter after a line of maths writes on under it (a new paragraph when words don't follow)
        if (e.key === 'Enter' && b?.k === 'math' && ed.root.length) {
          const i = doc.blocks.indexOf(b), next = doc.blocks[i + 1];
          if (next?.k !== 'p' || next.list) doc.blocks.splice(i + 1, 0, { id: blockId(), k: 'p', runs: [], ...(b.box ? { box: b.box } : {}) });
        }
        return done(() => this.close(true, 1));
      case 'ArrowRight': if (pending) return done(() => this.mathType(' ')); if (atEnd) return done(() => { if (!this.toRow(1, 'start')) this.close(true, 1); }); return done(() => { ed.key('ArrowRight'); this.sync(); });
      case 'ArrowLeft': if (atStart && !pending) return done(() => { if (!this.toRow(-1, 'end')) this.close(true, -1); }); return done(() => { if (pending) w.cmd = null; ed.key('ArrowLeft'); this.sync(); });
      // up and down inside the formula (a fraction's top and bottom); at its edge, the row above or below
      case 'ArrowUp': case 'ArrowDown': return done(() => {
        const was = JSON.stringify(ed.caret), x = markAt(this.pagesEl, 'tx-caret')?.x;
        ed.key(e.key);
        if (JSON.stringify(ed.caret) === was && this.toRow(e.key === 'ArrowUp' ? -1 : 1, x ?? 'end')) return;
        this.sync();
      });
      case 'Delete': this.snap(); return done(() => { ed.key('Delete'); this.sync(); });
      case 'Home': return done(() => { ed.anchor = null; ed.caret = { path: [], i: 0 }; this.sync(); });
      case 'End': return done(() => { ed.anchor = null; ed.caret = { path: [], i: ed.root.length }; this.sync(); });
    }
  }

  /** the formula closes: an empty one goes; the caret stands after it (dir 1) or before it (-1) */
  private close(back: boolean, dir: -1 | 1 = 1) {
    const w = this.writing;
    if (!w) return;
    // a \command or a word still being typed is what was meant: \rangle, sin, then out
    if (w.cmd && !w.env) { const name = w.cmd; w.cmd = null; if (this.mine()[name] !== undefined) w.e.take(0, this.mine()[name]); else w.e.command(name, true); }
    else if (w.cmd === null && w.sug && !w.auto) this.takeSug(w.sug.on);
    w.cmd = null; w.env = undefined;
    // scripts left empty go (x^{} is x): what is kept is what was written (and a \command the
    // closing key ended, \rangle$, is in it)
    w.e.tidy();
    if (w.cd) { setPart(w.cd.cd, w.cd.at, w.e.latex); w.cd.grab = null; trimCD(w.cd.cd); const b = blockOf(this.h.doc(), w.id); if (b?.k === 'math') b.latex = cdLatex(w.cd.cd); this.h.changed(); }
    else this.sync();
    // a derivation's empty rows go (an empty first row: the next is first)
    const b1 = blockOf(this.h.doc(), w.id);
    if (b1?.k === 'math' && w.run < 0 && !w.cd && b1.lines.length && handRows(b1)) {
      b1.lines = b1.lines.filter(l => l.latex.trim());
      if (!b1.latex.trim() && b1.lines.length) b1.latex = b1.lines.shift()!.latex;
    }
    this.writing = null;
    this.pagesEl.querySelectorAll('.tx-writing, .tx-cdon, .tx-grab').forEach(m => m.classList.remove('tx-writing', 'tx-cdon', 'tx-grab'));
    const doc = this.h.doc(), b = blockOf(doc, w.id);
    const empty = w.cd ? !w.cd.cd.rows.some(r => r.some(c => c.obj.trim() || c.arrows.length)) : b1?.k === 'math' && w.run < 0 ? !b1.latex.trim() && !b1.lines.length : !w.e.root.length;
    if (empty && w.cd) { const b0 = blockOf(this.h.doc(), w.id); if (b0?.k === 'math') b0.latex = ''; }
    let p: Pos | null = null;
    if (b?.k === 'p' && w.run >= 0) {
      if (empty) { b.runs.splice(w.run, 1); }
      p = empty ? normal(doc, { id: b.id, run: Math.max(0, w.run - 1), at: Infinity }) : normal(doc, { id: b.id, run: w.run, at: dir > 0 ? 1 : 0 });
      if (empty && w.run === 0) p = start(doc, b.id);
    } else if (b?.k === 'math' && empty && !b.lines.length) {
      // an empty line of maths goes back to being an empty line
      doc.blocks[doc.blocks.indexOf(b)] = { id: b.id, k: 'p', runs: [], ...(b.box ? { box: b.box } : {}) };
      p = start(doc, b.id);
    } else if (b?.k === 'math') {
      const ids = writable(doc), i = doc.blocks.indexOf(b);
      const next = doc.blocks.slice(i + 1).find(x => ids.includes(x.id)), prev = doc.blocks.slice(0, i).reverse().find(x => ids.includes(x.id));
      p = dir > 0 && next ? start(doc, next.id) : prev ? end(doc, prev.id) : null;
    }
    this.h.changed(true);
    if (b?.k === 'p') this.fastId = b.id;
    this.draw();
    if (back && p) this.focus(p);
    else if (back) this.place();
  }
}

/** a place marked in the drawn formula (mathed marked()): the left edge of #id, or the right edge of
 *  #id-e; as tall as a bracket in that place's size, standing on its baseline */
function markAt(root: ParentNode, id: string): { x: number; top: number; height: number; el: HTMLElement; end: boolean } | null {
  const l = root.querySelector<HTMLElement>('#' + id), el = l ?? root.querySelector<HTMLElement>('#' + id + '-e');
  if (!el) return null;
  const r = el.getBoundingClientRect(), fs = parseFloat(getComputedStyle(el).fontSize) || 16;
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  el.append(probe);
  const base = probe.getBoundingClientRect().top;
  probe.remove();
  return { x: l ? r.left : r.right, top: base - 0.75 * fs, height: fs, el, end: !l };
}

export { end as endOf };
