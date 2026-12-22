// Keys, the mouse, copy and paste on the paper.
// Methods of Paper, kept in their own file; paper.ts puts them on Paper.prototype.
import { BREAK, PBlock, blockOf } from './model';
import { PAPER } from './tex/layout';
import { hit, vertical, screenful, lineEnd, Stop } from './tex/caret';
import { Pos, insert, insertMath, erase, split, step, wordStep, start, end, normal, writable, runsOf, HEAD_IDS, isHead, shortcut, compare, ordered, eraseRange, styleRange, wordAt, rangeText, toFlat, fromFlat, insertRuns } from './edit';
import { parse, latex as latexOf } from './mathed/tree';
import { readLatex, takeDefs } from './latexin';
import type { Paper } from './paper';
import { partAt, handRows, cellAt } from './papertools';

const MAC = /Mac|iP(?:hone|ad)/.test(navigator.platform);

export function edit(this: Paper, p: Pos, step = false) {
  this.pos = p; this.anchor = null; this.goal = null;
  this.h.changed(step);
  this.draw();
  if (document.activeElement === this.input) this.reveal();
}
export function reveal(this: Paper) {
  if (this.revealing) return;
  this.revealing = requestAnimationFrame(() => { this.revealing = 0; this.caretEl.scrollIntoView({ block: 'nearest' }); });
}
/** the selection taken out, if there is one; the caret where it was */
export function takeSel(this: Paper): boolean {
  const doc = this.h.doc(), a = this.anchor, p = this.pos;
  this.anchor = null;
  if (!a || !p || compare(doc, a, p) === 0) return false;
  this.pos = eraseRange(doc, a, p);
  return true;
}

export function type(this: Paper, s: string) {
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

export function key(this: Paper, e: KeyboardEvent) {
  // (while a pasted book's maths is being measured, the paper is not yet set: keys wait)
  if (this.priming) { e.preventDefault(); return; }
  if (this.h.keyFirst?.(e)) return;
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyP') { e.preventDefault(); e.stopPropagation(); if (!this.playHere()) this.h.say?.('Alt+P plays the derivation the caret is in'); return; }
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
  // by words (Ctrl with ← → ⌫ Delete, Option on a Mac), to the paper's two ends (Ctrl + Home and End, ⌘ ↑ ↓)
  const words = /^(?:Arrow(?:Left|Right)|Backspace|Delete)$/.test(e.key) && (MAC ? e.altKey && !mod : e.ctrlKey && !e.altKey);
  const ends = mod && !e.altKey && (MAC ? /^Arrow(?:Up|Down)$/ : /^(?:Home|End)$/).test(e.key);
  if ((mod || e.altKey) && !words && !ends) return; // undo, copy, menus: the page's and the browser's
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
  if (ends) {
    const ids = writable(doc);
    return go(/Home|Up/.test(e.key) ? start(doc, ids[0]) : end(doc, ids[ids.length - 1]));
  }
  if (words) {
    const to = wordStep(doc, p, /Left|Back/.test(e.key) ? -1 : 1);
    if (e.key.startsWith('Arrow')) return go(to);
    // (at a paragraph's edge ⌫ and Delete do what they always do there)
    if (!this.anchor && to.id === p.id) this.anchor = to;
  }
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
    // a screen up or down, the line you are on kept in the middle
    case 'PageUp': case 'PageDown': {
      const s = this.stopOf(p), sc = this.el.closest('.page-scroll'), pt = this.pagesEl.children[0].getBoundingClientRect().height / PAPER.h;
      if (!s || !sc) return;
      this.goal ??= s.x;
      const dir = e.key === 'PageUp' ? -1 : 1;
      go(screenful(this.all, s, dir, 0.85 * sc.clientHeight / pt, this.goal) ?? lineEnd(this.all, s, dir), true);
      cancelAnimationFrame(this.revealing); this.revealing = 0;
      return this.caretEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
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
    case 'Enter': {
      e.preventDefault();
      const had = this.takeSel(), from = this.pos!.id;
      // a second line in the title, or an author's place under the name
      if (e.shiftKey && isHead(from)) return this.edit(insert(doc, this.pos!, BREAK));
      const to = split(doc, this.pos!);
      if (!had) this.fastId = from;
      return this.edit(to, true);
    }
    case 'Escape': e.preventDefault(); if (this.anchor) { this.anchor = null; return this.place(); } this.input.blur(); return this.h.release();
    case 'Tab': e.preventDefault(); return;
  }
}

/** the place under the mouse */
export function at(this: Paper, e: MouseEvent): Stop | undefined {
  const pg = (e.target as HTMLElement).closest?.('.tx-page') as HTMLElement | null
    ?? [...this.pagesEl.children].find(c => { const r = c.getBoundingClientRect(); return e.clientY >= r.top && e.clientY <= r.bottom; }) as HTMLElement | undefined ?? null;
  if (!pg) return undefined;
  const r = pg.getBoundingClientRect(), z = r.width / (pg.offsetWidth || 1);
  const page = [...this.pagesEl.children].indexOf(pg);
  return hit(this.all, page, (e.clientX - r.left) / z / this.px, (e.clientY - r.top) / z / this.px);
}

/** press: the caret there (Shift: the selection to there); drag: select; a formula clicked without a
 *  drag opens to be written */
export function click(this: Paper, e: MouseEvent) {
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
    if (b?.k === 'math' && (!b.lines.length || handRows(b))) { this.openBlock(b, m); if (this.caretAt(e.clientX, e.clientY)) this.sync(); return; }
    if (b?.k === 'math') return this.pick(b.id);
    if (m?.dataset.run !== undefined && writable(doc).includes(m.dataset.id!)) { this.pos = { id: m.dataset.id!, run: Number(m.dataset.run), at: 0 }; this.openMath(Number(m.dataset.run), 'end'); if (this.caretAt(e.clientX, e.clientY)) this.sync(); }
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}

/** a double click: the word */
export function word(this: Paper, e: MouseEvent) {
  if ((e.target as HTMLElement).closest('.tx-m')) return;
  const s = this.at(e);
  if (!s) return;
  e.preventDefault();
  const [a, b] = wordAt(this.h.doc(), s);
  this.anchor = a; this.pos = b;
  this.place();
}

/** text pasted at the caret: $…$ is maths as it says, the rest is words; a line break starts a
 *  paragraph. In a formula, the text is LaTeX and goes in at the caret as its tree. */
export function paste(this: Paper, t: string) {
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
        p = { ...m, at: 1 };
      } else if (piece) p = insert(doc, p, piece);
    }
  });
  this.edit(p, true);
}

/** LaTeX pasted on the paper: one paragraph goes in at the caret (its words keep their bold and
 *  italic, its formulas are formulas); more (sections, theorems, displays, lists) splits the
 *  paragraph at the caret and goes between. The paste's own \newcommands join the document's. */
export function pasteTex(this: Paper, t: string) {
  const doc = this.h.doc();
  // a whole document (from \documentclass to \end{document}) pasted on a blank page is that document:
  // its class and size, preamble, title and author, as Overleaf sets it
  if (/\\documentclass\b/.test(t) && t.includes('\\begin{document}') && doc.blocks.every(b => b.k === 'p' && !b.runs.length)) {
    const d = readLatex(t);
    for (const k of ['preamble', 'author', 'date', 'paper', 'untitled'] as const) delete doc[k];
    Object.assign(doc, { title: d.title, blocks: d.blocks }, d.preamble !== undefined ? { preamble: d.preamble } : {}, d.author !== undefined ? { author: d.author } : {}, d.date !== undefined ? { date: d.date } : {}, d.paper ? { paper: d.paper } : {}, d.untitled ? { untitled: d.untitled } : {});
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

export function copy(this: Paper, e: ClipboardEvent, cut: boolean) {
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
