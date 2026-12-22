// What the paper's files share: rows and cells, what a check says, spots on the page. 
import { Doc, MBlock, kept } from './model';
import type { Checked } from './port';
import { Claim } from './steps';
import { Page, Draw } from './tex/layout';
import { MathEdit } from './mathed/edit';
import { prefs } from '../ui/prefs';
import { Choice } from './mathed/words';
import katex from 'katex';
import { readCD, CD, Cell, Arrow, Kind } from './diagram';

/** the page moves as you write (Settings: Writing motion), and never when the system asks for less motion */
export const motion = () => prefs.motion !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches;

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
  /** the row the stage went back to, when it stands on one that is on the paper already (0: the first) */
  here?(id: string): number | undefined;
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
  /** why a key did nothing */
  say?(why: string): void;
  /** a derivation (block id) is playing: its n-th row is there (0: it starts with its first; last: the final
   *  one); null: it is over, or was cut short */
  played?(at: { id: string; n: number; last: boolean } | null): void;
}

/** a formula being written: the paragraph's run, or a whole line of maths (run -1); cmd: a \name
 *  being typed, not yet a command */
export interface Writing {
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
export const handRows = (b: MBlock) => !kept(b) && !b.show && !readCD(b.latex);
export const rowOf = (b: MBlock, k: number) => (k ? b.lines[k - 1]?.latex ?? '' : b.latex);
export function setRow(b: MBlock, k: number, latex: string) { if (k && b.lines[k - 1]) b.lines[k - 1].latex = latex; else b.latex = latex; }

export const claimKey = (c: Claim) => `${c.rel ?? ''}\u0001${c.a}\u0001${c.b}`;
export const RANK: Record<Checked['k'], number> = { unknown: 0, same: 1, gains: 2, loses: 3, wrong: 4 };
/** values as a reader writes them: x = 2, y = −1.5 */
function values(at?: Record<string, number>): string {
  const n = (v: number) => (Number.isInteger(v) ? String(v) : String(+v.toPrecision(3))).replace('-', '−');
  return Object.entries(at ?? {}).slice(0, 3).map(([k, v]) => `${k.length > 1 && !k.includes('_') ? k : k.replace(/_\{?(\w+)\}?/, (_, s: string) => s)} = ${n(v)}`).join(', ');
}
/** what a mark says (short, on the page) and its sentence (on hover) */
export function said(c: Claim, v: Checked): { text: string; title: string } {
  // the values set as maths, as the paper sets them
  const tex = Object.entries(v.at ?? {}).slice(0, 3).map(([k, n]) => `${k.replace(/_(\w{2,})/, '_{$1}')} = ${Number.isInteger(n) ? n : +n.toPrecision(3)}`).join(',\\ ');
  const at = katex.renderToString(tex, { throwOnError: false });
  if (v.k === 'same') return { text: '✓', title: c.rel ? 'Algebrix checked this: the two sides agree at every value it tried.' : 'Algebrix checked this: it has the same solutions as the line above.' };
  const some = Object.keys(v.at ?? {}).length > 0;
  // sets: the element that is in one and not the other
  const say = v.say;
  if (say) return { text: `not equal: ${say}`, title: `There can be ${say}: it is in only one of the two sides.` };
  // (letters that are no number, 𝐮 and 𝐯, are not named)
  if (!some && !c.rel) return v.k === 'loses' ? { text: 'loses a solution', title: 'Something solves the line above but not this one.' } : v.k === 'gains' ? { text: 'gains a solution', title: 'Something solves this line but not the one above.' } : { text: `doesn't follow`, title: `This line doesn't follow from the one above.` };
  if (c.rel === '⇒') return { text: some ? `doesn't follow: <i>${at}</i> solves the line above` : `doesn't follow`, title: `${some ? values(v.at) : 'Something'} solves the line above but not this one, so this line doesn't follow from it.` };
  if (c.rel) return { text: `${c.rel === '=' ? 'not equal' : 'false'}${some ? ` <i>at ${at}</i>` : ''}`, title: some ? `At ${values(v.at)} the two sides ${c.rel === '=' ? 'have different values' : `don't satisfy ${c.rel}`}.` : `The two sides ${c.rel === '=' ? 'are not equal' : `don't satisfy ${c.rel}`}.` };
  if (v.k === 'loses') return { text: `loses <i>${at}</i>`, title: `${values(v.at)} solves the line above but not this one: a solution was lost (divided by something that can be 0?).` };
  if (v.k === 'gains') return { text: `gains <i>${at}</i>`, title: `${values(v.at)} solves this line but not the one above: a solution came in (squared both sides, or multiplied by something that can be 0?).` };
  return { text: `doesn't follow: <i>${at}</i> solves the line above`, title: `${values(v.at)} solves the line above but not this one, and this one has solutions the line above doesn't.` };
}

/** a diagram's object (row r, column c), or a label of the k-th arrow out of it */
export interface CdAt { r: number; c: number; k?: number; side?: 'above' | 'below' }
/** grab: the arrow Alt+arrows are drawing (its tip moves with each press, Alt let go puts it down) */
export interface CdEdit { cd: CD; at: CdAt; grab?: { k: number } | null }

/** the looks an arrow can have, in the order ↑↓ goes through them (the menu above its label) */
export const ARROWS: { kind: Kind; dash?: 'dashed'; look: string; name: string }[] = [
  { kind: 'to', look: '\\longrightarrow', name: 'map' }, { kind: 'hook', look: '\\hookrightarrow', name: 'into' },
  { kind: 'onto', look: '\\twoheadrightarrow', name: 'onto' }, { kind: 'tail', look: '\\rightarrowtail', name: 'mono' },
  { kind: 'maps', look: '\\longmapsto', name: 'maps to' }, { kind: 'to', dash: 'dashed', look: '\\dashrightarrow', name: 'dashed' },
  { kind: 'eq', look: '=\\!=', name: 'equal' }, { kind: 'imp', look: '\\Longrightarrow', name: '2-cell' },
  { kind: 'line', look: '\\rule[0.25em]{1.6em}{0.04em}', name: 'line' }, { kind: 'both', look: '\\longleftrightarrow', name: 'both' },
];
export const arrowLook = (a: Arrow) => Math.max(0, ARROWS.findIndex(x => x.kind === a.kind && (x.dash ?? null) === (a.dash === 'dashed' ? 'dashed' : null)));
const emptyCell = (): Cell => ({ obj: '', arrows: [] });
/** the cell at r, c (rows and cells made up to it) */
export function cellAt(cd: CD, r: number, c: number): Cell {
  while (cd.rows.length <= r) cd.rows.push([]);
  const row = cd.rows[r];
  while (row.length <= c) row.push(emptyCell());
  return row[c];
}
/** the object or label a drawn element of the diagram is */
export function partAt(cd: CD, el?: HTMLElement | SVGElement | null): CdAt | null {
  if (!el) return null;
  const n = el.dataset.cell !== undefined ? Number(el.dataset.cell) : -1, an = el.dataset.arrow !== undefined ? Number(el.dataset.arrow) : -1;
  let i = 0, ai = 0, at: CdAt | null = null;
  cd.rows.forEach((row, r) => row.forEach((cell, c) => {
    if (i++ === n) at = { r, c };
    cell.arrows.forEach((_, k) => { if (ai++ === an) at = { r, c, k, side: el.dataset.side === 'below' ? 'below' : 'above' }; });
  }));
  return at;
}
export const partOf = (cd: CD, at: CdAt) => { const cell = cellAt(cd, at.r, at.c); return at.k === undefined ? cell.obj : cell.arrows[at.k]?.[at.side ?? 'above'] ?? ''; };
export function setPart(cd: CD, at: CdAt, latex: string) {
  const cell = cellAt(cd, at.r, at.c);
  if (at.k === undefined) cell.obj = latex; else if (cell.arrows[at.k]) cell.arrows[at.k][at.side ?? 'above'] = latex;
}
/** the cell's number as the page draws them (row after row), and the arrow's */
export const cellNo = (cd: CD, at: CdAt) => cd.rows.slice(0, at.r).reduce((n, r) => n + r.length, 0) + at.c;
export const arrowNo = (cd: CD, at: CdAt) => cd.rows.flatMap((row, i) => row.map((cell, j) => (i < at.r || (i === at.r && j < at.c) ? cell.arrows.length : 0))).reduce((a, b) => a + b, 0) + (at.k ?? 0);
/** rows and columns put in front (the arrows go from where they are: their ends move with them) */
export function growTo(d: CdEdit, r: number, c: number) {
  const cd = d.cd;
  if (r < 0) { cd.rows.unshift(...Array.from({ length: -r }, (): Cell[] => [])); d.at.r -= r; }
  if (c < 0) { for (const row of cd.rows) row.unshift(...Array.from({ length: -c }, emptyCell)); d.at.c -= c; }
  cellAt(cd, Math.max(0, r), Math.max(0, c));
  // every row as long as the longest (an arrow may end anywhere in it)
  const C = Math.max(...cd.rows.map(x => x.length));
  for (let i = 0; i < cd.rows.length; i++) cellAt(cd, i, C - 1);
}
/** empty rows and columns at the edges that no arrow reaches go (what is kept is what was drawn) */
export function trimCD(cd: CD) {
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
export const SIGS = new WeakMap<Page, string>();
export function sigOf(d: Draw): string {
  const at = `${d.k}${d.x.toFixed(2)},${d.y.toFixed(2)}`;
  if (d.k === 'text') return `${at}${d.rise ?? ''}${d.face.name}${d.face.size}${d.id}${d.from}.${d.at}${d.href ?? ''}${d.live ? 'L' : ''}|${d.s}`;
  if (d.k === 'math') return `${at}${d.w.toFixed(2)}${d.id}${d.from}${d.display ? 'D' : ''}${d.live ? 'L' : ''}${d.part ? JSON.stringify(d.part) : ''}|${d.latex}`;
  if (d.k === 'img') return `${at}${d.w},${d.h}${d.id}${d.src.length}${d.src.slice(-32)}`;
  if (d.k === 'path') return `${at}${d.lw}${d.dash ?? ''}${d.under ?? ''}${d.c ?? ''}${d.fill ?? ''}${d.alpha ?? ''}${d.id}|${d.d}`;
  return `${at}${d.w},${d.h}${'id' in d ? d.id : ''}${'part' in d ? d.part : ''}`;
}

/** where each word and formula of a page stands (from its own style: no layout read), by a key that
 *  stays the same when the page is set again: the block, the word and which time it comes */
export function spots(page: HTMLElement): Map<string, [number, number]> {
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
export function slide(page: HTMLElement, was: Map<string, [number, number]>, lines = false) {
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

/** a place marked in the drawn formula (mathed marked()): the left edge of #id, or the right edge of
 *  #id-e; as tall as a bracket in that place's size, standing on its baseline */
export function markAt(root: ParentNode, id: string): { x: number; top: number; height: number; el: HTMLElement; end: boolean } | null {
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
