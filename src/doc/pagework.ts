// Maths going to the stage and back: opening a formula there, and writing its work under it.
// Methods of Page, kept in their own file; page.ts puts them on Page.prototype.
import { readLatex } from './latexin';
import { ImgBlock, MBlock, MathRun, blockId, relAt, shownLines } from './model';
import type { WorkLine } from './port';
import type { Page } from './page';
import { runsOf } from './edit';
import { Said, saidFor } from './givens';
import { asRow, lastLine, workable } from './pagetools';
import { motion } from './papertools';
import type { Landing } from './paperink';

/** at: where it stands on the paper, when that is what you see */
export function workOn(this: Page, el: HTMLElement, row = 0, at: DOMRect | null = null) {
  const b = this.blockOf(el);
  if (b?.k !== 'math') return;
  if (b.work && this.port.has(b.work)) return this.port.focus(b.work);
  const rows = [b.latex, ...b.lines.map(l => l.latex)];
  const latex = workable(rows, Math.max(0, Math.min(row, rows.length - 1)));
  if (!latex) return;
  const r = this.port.open(latex, at ?? el.querySelectorAll('.pm-line')[row]?.getBoundingClientRect());
  if ('error' in r) return this.refused(el, r.error);
  // every line stays as you wrote it; the lines you keep from here on go under them
  b.work = r.work;
  b.from = this.port.current(r.work)?.latex;
  b.since = b.lines.length;
  if (row > 0) b.row = Math.min(row, rows.length - 1);
  this.writeOn();
  this.save();
  this.replaceBlock(el, b);
  this.port.focus(r.work);
}

/** a piece of maths in a line of text, worked on: it is worked out under its paragraph */
export function workOnInline(this: Page, span: HTMLElement) {
  const f = this.fields.get(span), para = span.closest<HTMLElement>('.pb');
  const latex = f ? workable([f.latex()], 0) : '';
  if (!latex || !para) return;
  const r = this.port.open(latex, span.getBoundingClientRect());
  if ('error' in r) return this.refused(span, r.error);
  const pb = this.blockOf(para)!;
  // after the paragraph (and the rest of its run-in box line), inside the same box
  const n = [...para.querySelectorAll('.pm')].indexOf(span);
  this.insertAfter(para, { id: blockId(), k: 'math', latex, lines: [], work: r.work, from: this.port.current(r.work)?.latex, of: { id: pb.id, n, was: f!.latex() }, ...(pb.box ? { box: pb.box } : {}) }, false);
  this.port.focus(r.work);
}

/** Ctrl+Enter on the paper: a line of maths is worked on in place; a formula in a sentence is
 *  worked out on a line of its own under its paragraph (the same as the blocks editor does) */
export function workFromPaper(this: Page, id: string, run: number) {
  const i = this.doc.blocks.findIndex(x => x.id === id), b = this.doc.blocks[i];
  const runs = runsOf(this.doc, id), r0 = runs[run], none = 'No maths here: put the caret beside a formula';
  if (!b) return this.note(r0 ? 'A title stays as it is: write the formula in a paragraph to work on it' : none);
  const at = this.paper.placeOf(id, run);
  this.render();
  this.sheetFor(id);
  const el = this.sheet.querySelector<HTMLElement>(`.pb[data-id="${id}"]`);
  if (b.k === 'math') { if (el) this.workOn(el, Math.max(0, run), at); return; }
  if (b.k !== 'p' && b.k !== 'h') return;
  if (r0?.t !== 'math') {
    // no formula in this line, but the lines right above it are being worked on: back to them
    const above = this.doc.blocks[i - 1];
    if (above?.k === 'math' && above.work && this.port.has(above.work)) return this.port.focus(above.work);
    return this.note(none);
  }
  const latex = workable([r0.latex], 0);
  if (!latex) return this.note('Nothing to work on in this formula yet');
  // worked on already: its line under this paragraph, and its work, again
  const next = this.doc.blocks[i + 1];
  if (next?.k === 'math' && next.work && next.latex === latex && this.port.has(next.work)) return this.port.focus(next.work);
  const r = this.port.open(latex, at);
  if ('error' in r) { this.note(r.error); return; }
  const n = runs.slice(0, run).filter(r => r.t === 'math').length;
  this.doc.blocks.splice(i + 1, 0, { id: blockId(), k: 'math', latex, lines: [], work: r.work, from: this.port.current(r.work)?.latex, ...(b.k === 'p' ? { of: { id: b.id, n, was: r0.latex }, ...(b.box ? { box: b.box } : {}) } : {}) });
  this.writeOn();
  this.save(); this.remember(); this.render();
  this.port.focus(r.work);
}

/** a line of maths last on the page gets a paragraph after it, so the paper can write on under it */
export function writeOn(this: Page) {
  const last = this.doc.blocks[this.doc.blocks.length - 1];
  if (last && last.k !== 'p' && last.k !== 'h') this.doc.blocks.push({ id: blockId(), k: 'p', runs: [], ...(last.box ? { box: last.box } : {}) });
}

export function refused(this: Page, el: HTMLElement, why: string) {
  const t = el.closest<HTMLElement>('.pb') ?? el;
  t.classList.remove('refused'); void t.offsetWidth; t.classList.add('refused');
  t.title = why;
  this.note(why);
}
export function note(this: Page, why: string) {
  clearTimeout(this.noteTimer);
  this.savedEl.textContent = why;
  this.savedEl.classList.add('why');
  this.noteTimer = window.setTimeout(() => { this.savedEl.classList.remove('why'); this.savedEl.textContent = 'Saved'; }, 4500);
}

/** Ctrl+Enter on the stage: back to the page, at this work's lines */
export function showWork(this: Page, work: string): boolean {
  const i = this.doc.blocks.findIndex(b => b.k === 'math' && b.work === work);
  if (i < 0) return false;
  if (this.view === 'blocks') (this.sheet.children[i] as HTMLElement).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  this.focusBlock(i, 'end');
  return true;
}

/** what the page says in the problem this work belongs to (doc/givens.ts) */
export function said(this: Page, work: string): Said[] | null {
  const b = this.doc.blocks.find(x => x.k === 'math' && x.work === work);
  return b ? saidFor(this.doc, b.id) : null;
}

const blockOfWork = (p: Page, work: string) => p.doc.blocks.find((x): x is MBlock => x.k === 'math' && x.work === work);
/** the formula of the sentence this work was opened from */
const sourceOf = (p: Page, b: MBlock): MathRun | null => {
  const s = b.of && p.doc.blocks.find(x => x.id === b.of!.id);
  if (s?.k !== 'p') return null;
  const all = s.runs.filter((r): r is MathRun => r.t === 'math');
  // a formula written in front of it moves it along: it is the one that still says what it said
  if (all[b.of!.n]?.latex !== b.of!.was) { const n = all.findIndex(r => r.latex === b.of!.was); if (n >= 0) b.of!.n = n; }
  return all[b.of!.n] ?? null;
};

/** the line this work starts from, as it is written now: in the sentence it came from, if that was changed */
export function first(this: Page, work: string): string | null {
  const b = blockOfWork(this, work);
  if (!b) return null;
  const s = sourceOf(this, b);
  if (s && s.latex !== b.of!.was) return workable([s.latex], 0);
  return workable([b.latex, ...b.lines.map(l => l.latex)], b.row ?? 0);
}

/** the lines kept from this work, as text */
export function kept(this: Page, work: string): string {
  const b = blockOfWork(this, work);
  return b ? JSON.stringify(b.lines.slice(b.since ?? 0)) : '[]';
}

/** the work was played again: the lines it had (as kept() gave them) say what their step says now. now:
 *  that step's line; null when there is no such step any more, undefined for a line that never was one */
export function rewrite(this: Page, work: string, start: { latex: string; from: string }, had: string, now: (line: string) => WorkLine | null | undefined) {
  const b = blockOfWork(this, work);
  if (!b) return;
  b.lines.splice(b.since ?? 0, b.lines.length, ...JSON.parse(had) as MBlock['lines']);
  // read before anything changes: = 18 is 3x = 18
  const from = b.since ?? 0, says = b.lines.slice(from).map((_, k) => now(lastLine(b, from + k + 1)));
  if (b.row) b.lines[b.row - 1].latex = start.latex; else b.latex = start.latex;
  b.from = start.from;
  const s = sourceOf(this, b);
  if (s && workable([s.latex], 0) !== start.latex) { s.latex = start.latex; delete s.src; }
  if (s) b.of!.was = s.latex;
  b.lines.splice(from).forEach((l, k) => {
    const line = says[k];
    if (line) b.lines.push({ ...l, latex: asRow(line, lastLine(b)), rule: line.rule });
    else if (line === undefined) b.lines.push(l);
  });
  this.save();
  again(this, b);
}
/** a line of maths whose kept lines changed, drawn again */
function again(p: Page, b: MBlock) {
  if (p.view === 'visual') return p.liveAgain(b);
  const old = p.sheet.querySelector<HTMLElement>(`.pb[data-id="${b.id}"]`);
  if (!old) return;
  p.stops.get(b.id)?.();
  old.replaceWith(p.blockEl(b));
  p.decorate();
}

/** the lines the page has from this work, as the stage says them, and whether the paper shows each.
 *  Null: none, or only the line it started from */
export function linesFrom(this: Page, work: string): { latex: string; shown: boolean }[] | null {
  const b = blockOfWork(this, work), from = b?.since ?? 0;
  if (!b || b.lines.length <= from) return null;
  const seen = new Set(shownLines(b));
  return [{ latex: b.from ?? b.latex, shown: true }, ...b.lines.slice(from).map((_, k) => ({ latex: lastLine(b, from + k + 1), shown: seen.has(from + k) }))];
}

/** one line of the work left out of the paper, or put (back) there where it belongs. path: every step of
 *  the work. Whether it shows now, or null when it has to: the last line is where the work got to */
export function choose(this: Page, work: string, latex: string, path: (WorkLine & { minor?: boolean })[]): boolean | null {
  const b = blockOfWork(this, work), from = b?.since ?? 0;
  if (!b) return null;
  const says = b.lines.map((_, k) => lastLine(b, k + 1)), at = says.lastIndexOf(latex), step = path.findIndex(l => l.latex === latex);
  if (at === says.length - 1 || (at < from && step < 0)) return null;
  this.remember();
  const seen = new Set(shownLines(b)), on = !seen.has(at);
  // chosen by hand from here on: what Key steps or Final line leaves out is left out line by line
  if (b.show) { b.lines.forEach((l, i) => { if (seen.has(i)) delete l.hide; else l.hide = true; }); delete b.show; }
  if (at >= from) { if (on) delete b.lines[at].hide; else b.lines[at].hide = true; }
  else {
    // after the nearest step before it that is there; the line after it says its left side again if it has to
    const before = path.slice(0, step).map(l => says.lastIndexOf(l.latex)).filter(k => k >= from), k = before.length ? before[before.length - 1] + 1 : from;
    const above = k ? says[k - 1] : lastLine(b, 0), next = b.lines[k];
    if (next) next.latex = asRow({ latex: says[k], ...(relAt(b.latex) < 0 && next.latex.trim().startsWith('=') ? { equal: true as const } : {}) }, latex);
    b.lines.splice(k, 0, { latex: asRow(path[step], above), rule: path[step].rule });
  }
  this.save(); this.remember();
  again(this, b);
  return on;
}

/** y on the stage: the line you are on goes onto the page under the lines before it */
export function keep(this: Page, work: string, first: { latex: string }, path: (WorkLine & { minor?: boolean })[]) {
  // its own step for Ctrl+Z, apart from what was typed just before and after
  this.remember();
  let i = this.doc.blocks.findIndex(b => b.k === 'math' && b.work === work);
  const fresh = i < 0;
  if (fresh) {
    // work that did not start on the page: its first line comes too, where you last wrote (an empty
    // line there becomes it), or at the end of the page
    const b: MBlock = { id: blockId(), k: 'math', latex: first.latex, lines: [], work, from: first.latex };
    let at = this.doc.blocks.findIndex(x => x.id === this.lastAt);
    if (at < 0) at = this.doc.blocks.length - 1;
    const there = this.doc.blocks[at];
    if (there?.box) b.box = there.box;
    if (there?.k === 'p' && !there.runs.length) this.doc.blocks.splice(at, 1, b);
    else this.doc.blocks.splice(at + 1, 0, b);
    i = this.doc.blocks.indexOf(b);
    this.lastAt = b.id;
    this.writeOn();
  }
  const b = this.doc.blocks[i] as MBlock;
  let last = lastLine(b);
  // the steps after the last line the page has: the whole way here, as you would write it on paper
  const none = b.lines.length <= (b.since ?? 0);
  let j = path.length - 1;
  while (j >= 0 && path[j].latex !== last) j--;
  const next = j >= 0 || none || last === b.from ? path.slice(j + 1) : path.slice(-1);
  let added = 0;
  for (const line of next) {
    if (line.latex === last || line.latex === b.from) continue;
    b.lines.push({ latex: asRow(line, last), rule: line.rule, ...(line.minor ? { minor: true as const } : {}) });
    last = line.latex;
    added++;
  }
  if (!added && !fresh) return 0;
  this.save(); this.remember();
  let node: HTMLElement;
  // (behind the paper the blocks are drawn again whole: keys on the paper change only the document)
  if (fresh || this.view === 'visual') { this.render(); this.sheetFor(b.id); node = this.sheet.children[i] as HTMLElement; }
  else {
    const old = this.sheet.querySelector<HTMLElement>(`.pb[data-id="${b.id}"]`)!;
    this.stops.get(b.id)?.();
    node = this.blockEl(b);
    old.replaceWith(node);
    this.decorate();
  }
  // the kept lines land: the moving line becomes ink, the ones before it settle in above it
  const kept = [...node.querySelectorAll<HTMLElement>(':scope > .pl:not(.live) > .pm-line')].slice(-Math.max(1, added));
  kept.forEach((r, k) => r.animate([{ opacity: 0.4, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: k * 60, fill: 'backwards', easing: 'cubic-bezier(.3,.6,.2,1)' }));
  node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  // on the paper the kept lines are set as TeX sets them, and shown
  if (this.view === 'visual') { this.fitPaper(true, true); this.paper.draw(true); this.paper.show(b.id); }
  return added + (fresh ? 1 : 0);
}

/** the lines the page has from this work, first to last, as places on the paper for them to land. Each is
 *  out of sight until it does */
export function landed(this: Page, work: string): Landing[] {
  const b = this.view === 'visual' && motion() ? blockOfWork(this, work) : null;
  return b ? this.paper.landings(b.id) : [];
}

/** the graph's picture as a figure (port.ts) */
export function figure(this: Page, work: string | null, tex: string, caption: string): { done: 'new' | 'again' | 'same'; land?: Landing } {
  const of = `${work ?? ''}|${caption}`, old = this.doc.blocks.find((b): b is ImgBlock => b.k === 'img' && b.of === of);
  if (old?.tex === tex) { if (this.view === 'visual') this.paper.showFigure(old.id); return { done: 'same' }; }
  this.remember();
  let b = old;
  if (b) b.tex = tex;
  else {
    let at = work ? this.doc.blocks.findIndex(x => x.k === 'math' && x.work === work) : -1;
    if (at < 0) at = this.doc.blocks.findIndex(x => x.id === this.lastAt);
    if (at < 0) at = this.doc.blocks.length - 1;
    const there = this.doc.blocks[at], runs = readLatex(caption).blocks[0];
    b = { id: blockId(), k: 'img', src: '', file: '', w: 0.7, caption: runs?.k === 'p' ? runs.runs : [], tex, of, ...(there?.box ? { box: there.box } : {}) };
    // (an empty line there makes way for it)
    this.doc.blocks.splice(there?.k === 'p' && !there.runs.length ? at : at + 1, there?.k === 'p' && !there.runs.length ? 1 : 0, b);
    // (and there is always a line to go on writing on)
    if (this.doc.blocks[this.doc.blocks.length - 1] === b) this.doc.blocks.push({ id: blockId(), k: 'p', runs: [] });
  }
  this.save(); this.remember(); this.render();
  if (this.view !== 'visual') return { done: old ? 'again' : 'new' };
  this.paper.showFigure(b.id);
  return { done: old ? 'again' : 'new', land: motion() && !old ? this.paper.figureLands(b.id) : undefined };
}

/** maths in hand over the paper: it opens where that would go */
export function over(this: Page, x: number, y: number, latex: string): number {
  return this.view === 'visual' ? this.paper.holdOver(x, y, latex) : 0;
}
/** let go there: written, and what y keeps next goes after it */
export function drop(this: Page): boolean {
  this.remember();
  const block = this.paper.letGo();
  if (block) this.lastAt = block;
  return !!block;
}

/** the n-th line a derivation shows, in full, and the work it was kept from */
export function rowOf(this: Page, id: string, n: number): { latex: string; work?: string } {
  const b = this.doc.blocks.find((b): b is MBlock => b.k === 'math' && b.id === id)!;
  return { latex: n ? lastLine(b, shownLines(b)[n - 1] + 1) : b.from ?? b.latex, work: b.work };
}
/** play a derivation: this work's, or the one the caret is in; else the last one worked on, or the first there is */
export function playDerivation(this: Page, work?: string) {
  if (this.view !== 'visual') this.setView('visual');
  const long = this.doc.blocks.filter((b): b is MBlock => b.k === 'math' && shownLines(b).length > 0);
  if (!work && this.paper.playHere()) return;
  if ([...long.filter(b => work && b.work === work), ...long.filter(b => b.id === this.lastAt), ...long].some(b => this.paper.play(b.id))) return;
  this.note('No derivation on the page yet: y on the stage keeps your steps here');
}

export function release(this: Page) {
  (document.activeElement as HTMLElement | null)?.blur();
  this.where = null;
  this.drawTools();
  this.port.release();
}
