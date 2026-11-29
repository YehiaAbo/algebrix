// The page as the paper itself: the document set by the TeX layout (tex/layout.ts) exactly as pdflatex
// sets it, and written on in place. A caret stands between letters of the typeset lines; keys change
// the document (edit.ts) and the pages are set again. Maths opens a live MathQuill box over the
// formula it writes. Nothing here decides a length: the layout does.
import { Doc, MBlock, PBlock, MathRun, DEFAULT_CLASS, blockId } from './model';
import { layout, mathSize, Page, PAPER, TEXT } from './tex/layout';
import { measurer, drawPage, settle, setPaperPt, fontsReady, mathPt } from './tex/render';
import { stops, find, hit, vertical, lineEnd, Stop } from './tex/caret';
import { Pos, insert, insertMath, erase, split, step, start, end, normal, writable, runsOf, HEAD_IDS, plainBrackets, shortcut } from './edit';
import { mathField, MathField } from '../ui/mathfield';

export interface PaperHost {
  doc(): Doc;
  /** the document changed (saved, and a step for undo) */
  changed(): void;
  /** Esc: keys go back to the stage */
  release(): void;
  operators: string;
}

/** a formula being written: the paragraph's run, or a whole line of maths (run -1) */
interface Writing { id: string; run: number; f: MathField; box: HTMLElement }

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
    this.el.append(this.pagesEl, this.caretEl, this.input);
    host.append(this.el);
    this.input.addEventListener('keydown', e => this.key(e));
    this.input.addEventListener('input', () => { const s = this.input.value; this.input.value = ''; if (s && this.pos) this.type(s); });
    this.input.addEventListener('blur', () => { if (!this.writing) this.caretEl.hidden = true; });
    this.input.addEventListener('focus', () => this.place());
    this.pagesEl.addEventListener('mousedown', e => this.click(e));
    void fontsReady().then(() => { this.ready = true; this.draw(); });
    // the paper fills its column: a new width sets the same pages at a new scale
    let w = 0;
    new ResizeObserver(() => { const nw = this.el.clientWidth; if (nw && Math.abs(nw - w) > 0.5) { w = nw; this.draw(); } }).observe(this.el);
  }

  /* ---------- setting the pages ---------- */

  /** the pages set again from the document, and the caret put back on them */
  draw() {
    if (!this.ready) return;
    const doc = this.h.doc(), cls = doc.paper ?? DEFAULT_CLASS;
    setPaperPt(...mathSize(cls));
    this.pages = layout(doc, measurer(), cls);
    this.all = stops(this.pages);
    // the whole page across the column; on a narrower one the type stays readable (13.6px at 10pt) and
    // the margins give way, the column centred on the lines, never cutting them
    const col = this.el.clientWidth || PAPER.w;
    this.px = Math.max(col / PAPER.w, Math.min(1.36, col / (TEXT.width + 48)));
    this.pagesEl.style.marginLeft = `${Math.min(0, col / 2 - (TEXT.left + TEXT.width / 2) * this.px)}px`;
    this.pagesEl.replaceChildren(...this.pages.map(p => drawPage(p, this.px)));
    settle(this.pagesEl);
    this.placeholders(doc);
    if (this.pos && !writable(doc).includes(this.pos.id)) this.pos = null;
    if (this.pos) this.pos = normal(doc, this.pos);
    this.place();
    if (this.writing) this.cover(this.writing);
  }

  /** an empty title, author or date says what goes there, faintly (it is not on the paper: it never prints) */
  private placeholders(doc: Doc) {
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

  /** the caret where its place is drawn (and the hidden box keys go to, beside it) */
  private place() {
    const s = this.pos && this.stopOf(this.pos);
    const show = !!s && document.activeElement === this.input;
    this.caretEl.hidden = !show;
    if (!s) return;
    const pg = this.pagesEl.children[s.page] as HTMLElement | undefined;
    const top = (pg?.offsetTop ?? 0) + (s.y - s.h) * this.px, left = (pg?.offsetLeft ?? 0) + s.x * this.px;
    Object.assign(this.caretEl.style, { left: `${left}px`, top: `${top}px`, height: `${(s.h + s.d) * this.px}px` });
    Object.assign(this.input.style, { left: `${left}px`, top: `${top}px` });
    // blink from the start again after a move
    this.caretEl.classList.remove('on'); void this.caretEl.offsetWidth; this.caretEl.classList.add('on');
  }

  /** a place's stop; a place at the end of a line's words (before the space) when it has two */
  private stopOf(p: Pos): Stop | undefined {
    return find(this.all, p) ?? find(this.all, normal(this.h.doc(), p));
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
  get active() { return document.activeElement === this.input || !!this.writing; }

  /* ---------- keys and the mouse ---------- */

  private edit(p: Pos) { this.pos = p; this.goal = null; this.h.changed(); this.draw(); }

  private type(s: string) {
    if (!this.pos) return;
    if (s === '$') return this.openMath();
    const doc = this.h.doc();
    this.edit(shortcut(doc, this.pos, s) ?? insert(doc, this.pos, s.replace(/\n/g, ' ')));
  }

  private key(e: KeyboardEvent) {
    const doc = this.h.doc(), p = this.pos;
    if (!p) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return; // undo, menus: the page's
    const go = (q: Pos | Stop | undefined, keepGoal = false) => {
      e.preventDefault();
      if (!q) return;
      this.pos = { id: q.id, run: q.run, at: q.at };
      if (!keepGoal) this.goal = null;
      this.place();
      this.caretEl.scrollIntoView({ block: 'nearest' });
    };
    switch (e.key) {
      case 'ArrowLeft': case 'ArrowRight': {
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        // into a formula next to the caret: its box opens at that end
        const q = normal(doc, p), runs = (doc.blocks.find(b => b.id === p.id) as PBlock | undefined)?.runs;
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
      case 'Backspace': case 'Delete': e.preventDefault(); return this.edit(erase(doc, p, e.key === 'Backspace' ? -1 : 1));
      case 'Enter': e.preventDefault(); return this.edit(split(doc, p));
      case 'Escape': e.preventDefault(); this.input.blur(); return this.h.release();
      case 'Tab': e.preventDefault(); return;
    }
  }

  private click(e: MouseEvent) {
    const pg = (e.target as HTMLElement).closest('.tx-page') as HTMLElement | null;
    if (!pg) return;
    e.preventDefault();
    const m = (e.target as HTMLElement).closest('.tx-m') as HTMLElement | null;
    const doc = this.h.doc();
    // a formula clicked: its box opens (a line of maths, or a formula in the words)
    if (m?.dataset.id) {
      const b = doc.blocks.find(x => x.id === m.dataset.id);
      if (b?.k === 'math' && !b.lines.length) return this.openBlock(b);
      if (b?.k === 'p' && m.dataset.run !== undefined) { this.pos = { id: b.id, run: Number(m.dataset.run), at: 0 }; return this.openMath(Number(m.dataset.run), 'end'); }
    }
    const r = pg.getBoundingClientRect(), z = r.width / (pg.offsetWidth || 1);
    const page = [...this.pagesEl.children].indexOf(pg);
    const s = hit(this.all, page, (e.clientX - r.left) / z / this.px, (e.clientY - r.top) / z / this.px);
    if (s) this.focus(s);
  }

  /* ---------- maths ---------- */

  /** a formula in the words opens for writing: a new one at the caret ($), or the one at run `run` */
  private openMath(run?: number, at: 'start' | 'end' = 'end') {
    const doc = this.h.doc();
    if (!this.pos) return;
    if (run === undefined) {
      const b = doc.blocks.find(x => x.id === this.pos!.id);
      if (b?.k !== 'p') return;
      this.pos = insertMath(doc, this.pos);
      run = this.pos.run;
      this.h.changed();
      this.draw();
    }
    const b = doc.blocks.find(x => x.id === this.pos!.id) as PBlock;
    const r = b.runs[run] as MathRun;
    this.write(b.id, run, r.latex, at);
  }

  /** a line of maths opens for writing over itself */
  openBlock(b: MBlock) { this.pos = null; this.write(b.id, -1, b.latex, 'end'); }

  private write(id: string, run: number, latex: string, at: 'start' | 'end') {
    this.close(false);
    const box = document.createElement('div');
    box.className = 'tx-field';
    const host = document.createElement('span');
    box.append(host);
    this.el.append(box);
    const f = mathField(host, { onKey: e => this.mathKey(e), operators: this.h.operators });
    f.setLatex(latex);
    this.writing = { id, run, f, box };
    host.addEventListener('input', () => {
      const w = this.writing;
      if (!w) return;
      const doc = this.h.doc(), b = doc.blocks.find(x => x.id === w.id);
      if (b?.k === 'p' && b.runs[w.run]?.t === 'math') (b.runs[w.run] as MathRun).latex = plainBrackets(w.f.latex());
      else if (b?.k === 'math') b.latex = plainBrackets(w.f.latex());
      this.h.changed();
      this.draw();
    });
    this.cover(this.writing);
    this.caretEl.hidden = true;
    f.focus();
    f.caretAt(at === 'start' ? 0 : f.latex().length);
  }

  /** the box over its formula: the formula's own place on the paper, at its size */
  private cover(w: Writing) {
    const el = [...this.pagesEl.querySelectorAll<HTMLElement>('.tx-m')].find(m => m.dataset.id === w.id && (w.run < 0 || m.dataset.run === String(w.run)));
    const fs = mathPt() * this.px;
    w.box.style.fontSize = `${fs}px`;
    // a formula with nothing in it yet isn't set: its box opens where the caret stood
    if (!el) { Object.assign(w.box.style, { left: this.caretEl.style.left, top: this.caretEl.style.top, minHeight: this.caretEl.style.height }); return; }
    const r = el.getBoundingClientRect(), o = this.el.getBoundingClientRect(), z = o.width / (this.el.offsetWidth || 1);
    Object.assign(w.box.style, { left: `${(r.left - o.left) / z}px`, top: `${(r.top - o.top) / z}px`, minHeight: `${r.height / z}px` });
  }

  private mathKey(e: KeyboardEvent): boolean {
    const w = this.writing;
    if (!w) return false;
    if ((e.ctrlKey || e.metaKey) && /^[zZyY]$/.test(e.key)) return false;
    const latex = w.f.latex(), before = w.f.before();
    const atEnd = before.length >= latex.length, atStart = before.length === 0;
    const doc = this.h.doc(), b = doc.blocks.find(x => x.id === w.id);
    // $$ on an empty line: a line of maths of its own
    if (e.key === '$' && !latex && b?.k === 'p' && b.runs.length === 1) {
      this.writing = null; w.box.remove();
      const m: MBlock = { id: b.id, k: 'math', latex: '', lines: [], ...(b.box ? { box: b.box } : {}) };
      doc.blocks[doc.blocks.indexOf(b)] = m;
      this.h.changed(); this.draw(); this.openBlock(m);
      return true;
    }
    // Enter after a line of maths writes on under it (a new paragraph when words don't follow)
    if (e.key === 'Enter' && b?.k === 'math' && latex.trim()) {
      const i = doc.blocks.indexOf(b), next = doc.blocks[i + 1];
      if (next?.k !== 'p' || next.list) doc.blocks.splice(i + 1, 0, { id: blockId(), k: 'p', runs: [], ...(b.box ? { box: b.box } : {}) });
    }
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === '$' || (e.key === 'ArrowRight' && atEnd) || e.key === 'Tab') { this.close(true, 1); return true; }
    if (e.key === 'ArrowLeft' && atStart) { this.close(true, -1); return true; }
    if (e.key === 'Backspace' && !latex) { this.close(true, -1); return true; }
    return false;
  }

  /** the box closes: an empty formula goes; the caret stands after it (dir 1) or before it (-1) */
  private close(back: boolean, dir: -1 | 1 = 1) {
    const w = this.writing;
    if (!w) return;
    this.writing = null;
    w.box.remove();
    const doc = this.h.doc(), b = doc.blocks.find(x => x.id === w.id);
    let p: Pos | null = null;
    if (b?.k === 'p' && w.run >= 0) {
      const empty = !w.f.latex().trim();
      if (empty) { b.runs.splice(w.run, 1); this.h.changed(); }
      p = empty ? normal(doc, { id: b.id, run: Math.max(0, w.run - 1), at: Infinity }) : normal(doc, { id: b.id, run: w.run, at: dir > 0 ? 1 : 0 });
      if (empty && w.run === 0) p = start(doc, b.id);
    } else if (b?.k === 'math' && !w.f.latex().trim() && !b.lines.length) {
      // an empty line of maths goes back to being an empty line
      doc.blocks[doc.blocks.indexOf(b)] = { id: b.id, k: 'p', runs: [], ...(b.box ? { box: b.box } : {}) };
      this.h.changed();
      p = start(doc, b.id);
    } else if (b?.k === 'math') {
      const ids = writable(doc), i = doc.blocks.indexOf(b);
      const next = doc.blocks.slice(i + 1).find(x => ids.includes(x.id)), prev = doc.blocks.slice(0, i).reverse().find(x => ids.includes(x.id));
      p = dir > 0 && next ? start(doc, next.id) : prev ? end(doc, prev.id) : null;
    }
    this.draw();
    if (back && p) this.focus(p);
  }
}

export { end as endOf };
