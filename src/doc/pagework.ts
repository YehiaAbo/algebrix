// Maths going to the stage and back: opening a formula there, and writing its work under it.
// Methods of Page, kept in their own file; page.ts puts them on Page.prototype.
import { MBlock, blockId } from './model';
import type { WorkLine } from './port';
import type { Page } from './page';
import { Said, saidFor } from './givens';
import { asRow, lastLine, workable } from './pagetools';

export function workOn(this: Page, el: HTMLElement, row = 0) {
  const b = this.blockOf(el);
  if (b?.k !== 'math') return;
  if (b.work && this.port.has(b.work)) return this.port.focus(b.work);
  const rows = [b.latex, ...b.lines.map(l => l.latex)];
  const latex = workable(rows, Math.max(0, Math.min(row, rows.length - 1)));
  if (!latex) return;
  const r = this.port.open(latex);
  if ('error' in r) return this.refused(el, r.error);
  // every line stays as you wrote it; the lines you keep from here on go under them
  b.work = r.work;
  b.from = this.port.current(r.work)?.latex;
  b.since = b.lines.length;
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
  const r = this.port.open(latex);
  if ('error' in r) return this.refused(span, r.error);
  const pb = this.blockOf(para)!;
  // after the paragraph (and the rest of its run-in box line), inside the same box
  this.insertAfter(para, { id: blockId(), k: 'math', latex, lines: [], work: r.work, from: this.port.current(r.work)?.latex, ...(pb.box ? { box: pb.box } : {}) }, false);
  this.port.focus(r.work);
}

/** Ctrl+Enter on the paper: a line of maths is worked on in place; a formula in a sentence is
 *  worked out on a line of its own under its paragraph (the same as the blocks editor does) */
export function workFromPaper(this: Page, id: string, run: number) {
  const i = this.doc.blocks.findIndex(x => x.id === id), b = this.doc.blocks[i];
  if (!b) return;
  this.render();
  this.sheetFor(id);
  const el = this.sheet.querySelector<HTMLElement>(`.pb[data-id="${id}"]`);
  if (b.k === 'math') { if (el) this.workOn(el, Math.max(0, run)); return; }
  if (b.k !== 'p') return;
  const r0 = b.runs[run];
  if (r0?.t !== 'math') {
    // no formula in this line, but the lines right above it are being worked on: back to them
    const above = this.doc.blocks[i - 1];
    if (above?.k === 'math' && above.work && this.port.has(above.work)) return this.port.focus(above.work);
    return this.note('No maths here: put the caret beside a formula');
  }
  const latex = workable([r0.latex], 0);
  if (!latex) return this.note('Nothing to work on in this formula yet');
  // worked on already: its line under this paragraph, and its work, again
  const next = this.doc.blocks[i + 1];
  if (next?.k === 'math' && next.work && next.latex === latex && this.port.has(next.work)) return this.port.focus(next.work);
  const r = this.port.open(latex);
  if ('error' in r) { this.note(r.error); return; }
  this.doc.blocks.splice(i + 1, 0, { id: blockId(), k: 'math', latex, lines: [], work: r.work, from: this.port.current(r.work)?.latex, ...(b.box ? { box: b.box } : {}) });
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

/** y on the stage: the line you are on goes onto the page under the lines before it */
export function keep(this: Page, work: string, first: { latex: string }, path: (WorkLine & { minor?: boolean })[]) {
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
  this.save();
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
  if (this.view === 'visual') { this.fitPaper(true); this.paper.draw(); this.paper.show(b.id); }
  return added + (fresh ? 1 : 0);
}

export function release(this: Page) {
  (document.activeElement as HTMLElement | null)?.blur();
  this.where = null;
  this.drawTools();
  this.port.release();
}
