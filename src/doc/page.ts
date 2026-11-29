// The page: a document you write like Google Docs, with maths you type like Desmos (never LaTeX),
// and maths you can pick up and work on in Algebrix. The derivation you keep comes back as lined-up
// lines, each with the move that made it, and the line you are on moves with the stage.
//
// It talks to Algebrix only through WorkPort (doc/port.ts). Maths is typed in ui/mathfield.ts's
// live field and stored as LaTeX (doc/model.ts).
//
// Keys on the page: letters type. $ starts maths in a line of text ($ again, or → at its end, leaves
// it); $$ on an empty line makes a line of maths of its own. Ctrl+Enter on a line of maths works on it
// in Algebrix; there, y keeps the line you are on, here. Esc gives the keyboard back to the stage.
import { Doc, Block, Run, Line, blockId, readDoc, tidyRuns, docLatex } from './model';
import { WorkPort, PageEvents, Suggestion } from './port';
import { mathField, MathField } from '../ui/mathfield';

const STORE = 'algebrix.page';
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** the menu above: what it shows for where the cursor is */
type Ctx = { kind: 'text'; el: HTMLElement } | { kind: 'math'; el: HTMLElement; f: MathField; display: boolean; sug: { from: number; to: number; items: Suggestion[]; i: number } | null } | { kind: 'work'; el: HTMLElement };

export class Page implements PageEvents {
  doc: Doc;
  readonly el: HTMLElement;
  private sheet: HTMLElement;
  private ctxEl: HTMLElement;
  private titleEl: HTMLInputElement;
  private fields = new Map<HTMLElement, MathField>();
  private stops = new Map<string, () => void>();
  private ctx: Ctx | null = null;
  private saveTimer = 0;

  constructor(host: HTMLElement, private port: WorkPort) {
    this.el = host;
    host.classList.add('page');
    host.innerHTML = `<div class="page-head"><input class="page-title" aria-label="Title" spellcheck="false"><span class="page-gap"></span><button type="button" data-x="tex" title="Download the page as a LaTeX file (opens in Overleaf)">.tex</button><button type="button" data-x="pdf" title="Print the page, or save it as a PDF">PDF</button></div><div class="page-ctx"></div><div class="page-scroll"><div class="page-sheet"></div></div>`;
    this.sheet = host.querySelector('.page-sheet')!;
    this.ctxEl = host.querySelector('.page-ctx')!;
    this.titleEl = host.querySelector('.page-title')!;
    this.doc = readDoc(this.load());
    // keys typed on the page are the page's: the stage's single-letter moves must not see them
    host.addEventListener('keydown', e => e.stopPropagation());
    host.addEventListener('keyup', e => e.stopPropagation());
    this.titleEl.addEventListener('input', () => { this.doc.title = this.titleEl.value || 'Untitled'; this.sheet.dataset.title = this.doc.title; this.save(); });
    this.titleEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); this.focusBlock(0, 'start'); } if (e.key === 'Escape') this.release(); });
    host.querySelector('[data-x="tex"]')!.addEventListener('click', () => this.downloadTex());
    host.querySelector('[data-x="pdf"]')!.addEventListener('click', () => this.print());
    this.sheet.addEventListener('focusin', () => this.updateCtx());
    this.sheet.addEventListener('focusout', () => requestAnimationFrame(() => { if (!this.sheet.contains(document.activeElement)) this.setCtx(null); }));
    // clicking the empty paper under the last block writes at the end
    this.sheet.addEventListener('mousedown', e => { if (e.target === this.sheet) { e.preventDefault(); this.focusBlock(this.doc.blocks.length - 1, 'end'); } });
    this.render();
    this.drawCtx();
  }

  /* ---------- storage ---------- */

  private load(): string | null { try { return localStorage.getItem(STORE); } catch { return null; } }
  private save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => { try { localStorage.setItem(STORE, JSON.stringify(this.doc)); } catch { /* storage off: the page lives this session */ } }, 250);
  }

  /* ---------- drawing the blocks ---------- */

  render() {
    for (const s of this.stops.values()) s();
    this.stops.clear();
    this.fields.clear();
    this.titleEl.value = this.doc.title === 'Untitled' ? '' : this.doc.title;
    this.titleEl.placeholder = 'Untitled';
    this.sheet.dataset.title = this.doc.title;
    this.sheet.replaceChildren(...this.doc.blocks.map(b => this.blockEl(b)));
  }

  private blockEl(b: Block): HTMLElement {
    if (b.k === 'math') return this.mathBlockEl(b);
    const el = document.createElement(b.k === 'h' ? 'h2' : 'div');
    el.className = `pb ${b.k}`;
    el.dataset.id = b.id;
    el.contentEditable = 'true';
    el.spellcheck = false;
    if (b.k === 'h') el.textContent = b.text;
    else for (const r of b.runs) el.append(r.t === 'text' ? document.createTextNode(r.s) : this.inlineMath(r.latex));
    el.addEventListener('keydown', e => this.textKey(e, el));
    el.addEventListener('input', () => this.readBlock(el));
    el.addEventListener('beforeinput', e => {
      // pasted or dropped rich text comes in as plain text: the page keeps its own look
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
        const t = e.dataTransfer?.getData('text/plain');
        if (t != null) { e.preventDefault(); document.execCommand('insertText', false, t.replace(/\n+/g, ' ')); }
      }
    });
    return el;
  }

  /** an inline piece of maths in a line of text: a live field the text flows around */
  private inlineMath(latex: string): HTMLElement {
    const span = document.createElement('span');
    span.className = 'pm';
    span.contentEditable = 'false';
    const host = document.createElement('span');
    span.append(host);
    const f = mathField(host, { onKey: e => this.mathKey(e, span, f, false) });
    f.setLatex(latex);
    this.fields.set(span, f);
    host.addEventListener('input', () => { this.readBlock(span.parentElement!); this.suggest(span, f); });
    host.addEventListener('focusin', () => this.setCtx({ kind: 'math', el: span, f, display: false, sug: null }));
    return span;
  }

  private mathBlockEl(b: Extract<Block, { k: 'math' }>): HTMLElement {
    const el = document.createElement('div');
    el.className = 'pb math';
    el.dataset.id = b.id;
    if (b.work && !this.port.has(b.work)) b.work = undefined;
    if (!b.work && !b.lines.length) {
      // a line you are still typing
      const host = document.createElement('div');
      host.className = 'pm-line';
      el.append(host);
      const f = mathField(host, { onKey: e => this.mathKey(e, el, f, true), placeholder: 'maths' });
      f.setLatex(b.latex);
      this.fields.set(el, f);
      host.addEventListener('input', () => { b.latex = f.latex(); this.save(); this.suggest(el, f); });
      host.addEventListener('focusin', () => this.setCtx({ kind: 'math', el, f, display: true, sug: null }));
      return el;
    }
    // a derivation: the line you typed and the lines you kept, lined up at their =, and the line
    // the stage is on now under them, moving with it
    el.tabIndex = 0;
    el.classList.add('derivation');
    const rows = [{ latex: b.latex, rule: '' }, ...b.lines];
    const drawn = rows.map(r => ({ r, d: this.port.draw(r.latex, 19) }));
    const left = Math.max(0, ...drawn.map(({ d }) => d?.eqX ?? 0));
    for (const { r, d } of drawn) el.append(this.rowEl(d, left, r.rule));
    if (b.work) {
      const live = document.createElement('div');
      live.className = 'pl live';
      const box = document.createElement('div');
      box.className = 'pl-math';
      const rule = document.createElement('span');
      rule.className = 'pl-rule';
      live.append(box, rule);
      el.append(live);
      const last = rows[rows.length - 1].latex;
      this.stops.set(b.id, this.port.live(b.work, box, 19, cur => {
        // the line you are on, unless it is the one you last kept
        live.classList.toggle('same', cur.latex === last);
        rule.textContent = cur.rule;
        box.style.marginLeft = '';
        const eqX = Number(box.dataset.eqx);
        if (Number.isFinite(eqX) && left) box.style.marginLeft = `${Math.max(0, left - eqX)}px`;
      }));
    }
    el.addEventListener('keydown', e => this.workKey(e, el, b));
    el.addEventListener('focus', () => this.setCtx({ kind: 'work', el }));
    el.addEventListener('dblclick', () => { if (b.work) this.port.focus(b.work); });
    return el;
  }

  private rowEl(d: { el: HTMLElement; eqX: number | null } | null, left: number, rule: string): HTMLElement {
    const row = document.createElement('div');
    row.className = 'pl';
    const box = document.createElement('div');
    box.className = 'pl-math';
    if (d) { box.append(d.el); if (left && d.eqX !== null) box.style.marginLeft = `${left - d.eqX}px`; }
    const r = document.createElement('span');
    r.className = 'pl-rule';
    r.textContent = rule;
    row.append(box, r);
    return row;
  }

  /* ---------- reading the page back ---------- */

  private blockOf(el: Element | null): Block | undefined {
    const pb = el?.closest<HTMLElement>('.pb');
    return pb ? this.doc.blocks.find(b => b.id === pb.dataset.id) : undefined;
  }

  private readBlock(el: HTMLElement) {
    const b = this.blockOf(el);
    if (!b) return;
    if (b.k === 'h') b.text = el.textContent ?? '';
    else if (b.k === 'p') {
      const runs: Run[] = [];
      el.childNodes.forEach(n => {
        // the editor writes a space at the end of a line as a no-break space: it is a space
        if (n.nodeType === Node.TEXT_NODE) runs.push({ t: 'text', s: (n.textContent ?? '').replace(/\u00a0/g, ' ') });
        else if (n instanceof HTMLElement && n.classList.contains('pm')) runs.push({ t: 'math', latex: this.fields.get(n)?.latex() ?? '' });
        else if (n instanceof HTMLElement && n.tagName !== 'BR') runs.push({ t: 'text', s: n.textContent ?? '' });
      });
      b.runs = tidyRuns(runs);
    }
    this.save();
  }

  /* ---------- moving between blocks ---------- */

  private index(el: Element) { return [...this.sheet.children].indexOf(el.closest('.pb')!); }

  focusBlock(i: number, where: 'start' | 'end') {
    const el = this.sheet.children[Math.max(0, Math.min(i, this.sheet.children.length - 1))] as HTMLElement | undefined;
    if (!el) return;
    const f = this.fields.get(el);
    if (f) { f.focus(); if (where === 'start') f.caretAt(0); else f.caretAt(f.latex().length); return; }
    el.focus();
    if (el.isContentEditable) caretTo(el, where);
  }

  /** a new block after this one, written in straight away */
  private insertAfter(el: Element | null, b: Block, focus = true): HTMLElement {
    const i = el ? this.index(el) + 1 : this.doc.blocks.length;
    this.doc.blocks.splice(i, 0, b);
    const node = this.blockEl(b);
    this.sheet.insertBefore(node, this.sheet.children[i] ?? null);
    grow(node);
    if (focus) this.focusBlock(i, 'start');
    this.save();
    return node;
  }

  private removeBlock(el: HTMLElement) {
    const i = this.index(el);
    const b = this.doc.blocks[i];
    if (!b) return;
    this.stops.get(b.id)?.();
    this.stops.delete(b.id);
    this.doc.blocks.splice(i, 1);
    el.remove();
    if (!this.doc.blocks.length) this.insertAfter(null, { id: blockId(), k: 'p', runs: [] });
    this.save();
  }

  /** a block turned into another kind, in place */
  private replaceBlock(el: HTMLElement, b: Block, where: 'start' | 'end' = 'end') {
    const i = this.index(el);
    this.stops.get(this.doc.blocks[i].id)?.();
    this.doc.blocks[i] = b;
    const node = this.blockEl(b);
    el.replaceWith(node);
    this.focusBlock(i, where);
    this.save();
  }

  /* ---------- keys ---------- */

  private textKey(e: KeyboardEvent, el: HTMLElement) {
    const b = this.blockOf(el)!;
    const sel = getSelection()!;
    const atStart = caretAtEdge(el, 'start'), atEnd = caretAtEdge(el, 'end');
    if (e.key === 'Escape') { e.preventDefault(); return this.release(); }
    if (e.key === '$' && b.k === 'p') {
      e.preventDefault();
      // $ on an empty line, then $ again: a line of maths of its own
      const span = this.inlineMath('');
      insertAtCaret(span);
      this.readBlock(el);
      this.fields.get(span)!.focus();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (b.k === 'h' || atEnd) return void this.insertAfter(el, { id: blockId(), k: 'p', runs: [] });
      // the rest of the line moves down into a new one, maths and all
      const r = sel.getRangeAt(0);
      r.setEndAfter(el.lastChild ?? el);
      const rest = r.extractContents();
      this.readBlock(el);
      const node = this.insertAfter(el, { id: blockId(), k: 'p', runs: [] }, false);
      node.append(rest);
      this.readBlock(node);
      node.focus();
      caretTo(node, 'start');
      return;
    }
    if (e.key === 'Backspace' && atStart && sel.isCollapsed) {
      const i = this.index(el);
      const prev = this.sheet.children[i - 1] as HTMLElement | undefined;
      if (b.k === 'h') { e.preventDefault(); return this.replaceBlock(el, { id: b.id, k: 'p', runs: [{ t: 'text', s: b.text }] }, 'start'); }
      if (!prev) return;
      e.preventDefault();
      const pb = this.blockOf(prev)!;
      if (pb.k === 'math') { if (!el.textContent && !el.querySelector('.pm')) { this.removeBlock(el); this.focusBlock(i - 1, 'end'); } else this.focusBlock(i - 1, 'end'); return; }
      // this line joins the one above
      const mark = prev.childNodes.length;
      prev.append(...el.childNodes);
      this.readBlock(prev);
      this.removeBlock(el);
      prev.focus();
      caretAfterChild(prev, mark);
      return;
    }
    // # and a space at the start of a line: a heading (as in Markdown)
    if (e.key === ' ' && b.k === 'p' && el.textContent === '#' && !el.querySelector('.pm')) { e.preventDefault(); return this.replaceBlock(el, { id: b.id, k: 'h', text: '' }, 'start'); }
    if ((e.key === 'ArrowUp' && atStart) || (e.key === 'ArrowLeft' && atStart)) { const i = this.index(el); if (i > 0) { e.preventDefault(); this.focusBlock(i - 1, 'end'); } else if (e.key === 'ArrowUp') { e.preventDefault(); this.titleEl.focus(); } return; }
    if ((e.key === 'ArrowDown' && atEnd) || (e.key === 'ArrowRight' && atEnd)) { const i = this.index(el); if (i < this.sheet.children.length - 1) { e.preventDefault(); this.focusBlock(i + 1, 'start'); } return; }
    // arrows into a piece of maths in the text
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && sel.isCollapsed) {
      const m = mathBeside(sel, e.key === 'ArrowRight' ? 1 : -1);
      if (m) { e.preventDefault(); const f = this.fields.get(m)!; f.focus(); f.caretAt(e.key === 'ArrowRight' ? 0 : f.latex().length); }
    }
  }

  /** a key in a maths field (inline in text, or a line of its own): true when it is taken here */
  private mathKey(e: KeyboardEvent, el: HTMLElement, f: MathField, display: boolean): boolean {
    const S = this.ctx?.kind === 'math' ? this.ctx.sug : null;
    if (S && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { S.i = (S.i + (e.key === 'ArrowDown' ? 1 : -1) + S.items.length) % S.items.length; this.drawCtx(); return true; }
    if (S && e.key === 'Tab') { this.takeSuggestion(S.i); return true; }
    if (S && e.key === 'Escape') { (this.ctx as { sug: unknown }).sug = null; this.drawCtx(); return true; }
    const latex = f.latex(), before = f.before();
    const atEnd = before.length >= latex.length, atStart = before.length === 0;
    if (e.key === 'Escape') { this.release(); return true; }
    if (!display) {
      // $ in an empty piece of maths that is all of its line: that line becomes a line of maths
      const para = el.parentElement!;
      if (e.key === '$' && !latex && para.childNodes.length === 1) { this.replaceBlock(para, { id: this.blockOf(para)!.id, k: 'math', latex: '', lines: [] }, 'start'); return true; }
      if (e.key === '$' || e.key === 'Enter' || (e.key === 'ArrowRight' && atEnd) || (e.key === 'Tab' && atEnd)) { this.leaveMath(el, 1); return true; }
      if (e.key === 'ArrowLeft' && atStart) { this.leaveMath(el, -1); return true; }
      if (e.key === 'Backspace' && !latex) { const para2 = el.parentElement!; const at = [...para2.childNodes].indexOf(el); el.remove(); this.fields.delete(el); this.readBlock(para2); para2.focus(); caretAfterChild(para2, at); return true; }
      return false;
    }
    const i = this.index(el);
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { this.workOn(el); return true; }
    if (e.key === 'Enter') { this.insertAfter(el, { id: blockId(), k: 'p', runs: [] }); return true; }
    if (e.key === 'Backspace' && !latex) { this.replaceBlock(el, { id: this.blockOf(el)!.id, k: 'p', runs: [] }, 'start'); return true; }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowLeft') && atStart && i > 0) { this.focusBlock(i - 1, 'end'); return true; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowRight') && atEnd) { if (i < this.sheet.children.length - 1) this.focusBlock(i + 1, 'start'); else this.insertAfter(el, { id: blockId(), k: 'p', runs: [] }); return true; }
    return false;
  }

  /** keys on a derivation (it is one block: you move past it, delete it, or go to its work) */
  private workKey(e: KeyboardEvent, el: HTMLElement, b: Extract<Block, { k: 'math' }>) {
    if (e.target !== el) return;
    const i = this.index(el);
    const go = () => e.preventDefault();
    if (e.key === 'Escape') { go(); return this.release(); }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && b.work) { go(); return this.port.focus(b.work); }
    if (e.key === 'Enter') { go(); return void this.insertAfter(el, { id: blockId(), k: 'p', runs: [] }); }
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { go(); if (i > 0) this.focusBlock(i - 1, 'end'); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { go(); if (i < this.sheet.children.length - 1) this.focusBlock(i + 1, 'start'); else this.insertAfter(el, { id: blockId(), k: 'p', runs: [] }); return; }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      go();
      // the last kept line goes first; with none left, the block goes
      if (b.lines.length) { b.lines.pop(); this.replaceBlock(el, b); return; }
      this.removeBlock(el);
      this.focusBlock(i - 1, 'end');
    }
  }

  /** out of an inline piece of maths, into the text on that side */
  private leaveMath(span: HTMLElement, dir: 1 | -1) {
    const para = span.parentElement!;
    para.focus();
    const r = document.createRange();
    if (dir > 0) r.setStartAfter(span); else r.setStartBefore(span);
    r.collapse(true);
    const s = getSelection()!;
    s.removeAllRanges(); s.addRange(r);
    this.updateCtx();
  }

  /* ---------- the menu above ---------- */

  private suggest(el: HTMLElement, f: MathField) {
    const got = this.port.suggest(f.before(), f.latex());
    if (this.ctx?.kind !== 'math' || this.ctx.el !== el) return;
    const same = got && this.ctx.sug && got.items.slice(0, 4).map(s => s.name).join() === this.ctx.sug.items.map(s => s.name).join();
    // four at most: the bar is narrow, and fewer choices are quicker to read
    this.ctx.sug = got ? { ...got, items: got.items.slice(0, 4), i: same ? this.ctx.sug!.i : 0 } : null;
    this.drawCtx();
  }

  private takeSuggestion(i: number) {
    if (this.ctx?.kind !== 'math' || !this.ctx.sug) return;
    const { f, sug } = this.ctx;
    this.ctx.sug = null;
    f.splice(sug.from, sug.to, sug.items[i].tex);
    this.drawCtx();
  }

  private updateCtx() {
    const a = document.activeElement;
    const pb = a?.closest<HTMLElement>('.pb');
    if (!pb || !this.sheet.contains(pb)) return;
    if (pb.isContentEditable && pb === a) this.setCtx({ kind: 'text', el: pb });
  }

  private setCtx(c: Ctx | null) {
    this.ctx = c;
    this.drawCtx();
  }

  /** the menu above where you are writing: fewer, bigger choices, for what you are typing now */
  private drawCtx() {
    const c = this.ctx, m = this.ctxEl;
    // a bar under the title, like a document's toolbar: it never covers what you wrote
    m.classList.toggle('idle', !c);
    if (!c) { m.innerHTML = '<span class="tip"><kbd>$</kbd> maths · <kbd>$</kbd><kbd>$</kbd> maths line · <kbd>#</kbd> heading · <kbd>y</kbd> keeps a line</span>'; return; }
    const btn = (key: string, label: string, title = '') => `<button type="button" data-k="${key}" title="${esc(title)}">${label}</button>`;
    if (c.kind === 'text') {
      const b = this.blockOf(c.el);
      m.innerHTML = btn('p', 'Text', 'Plain text') + btn('h', 'Heading', '# and a space') + '<i></i>' + btn('$', '<em>x</em> maths', 'Maths in the line: $') + btn('$$', 'maths line', 'A line of maths of its own: $$');
      m.querySelector(`[data-k="${b?.k === 'h' ? 'h' : 'p'}"]`)?.classList.add('on');
    } else if (c.kind === 'math') {
      if (c.sug) {
        m.innerHTML = c.sug.items.map((s, i) => `<button type="button" class="sug${i === c.sug!.i ? ' on' : ''}" data-s="${i}" title="↓ ↑ pick, Tab takes it"><b>${esc(s.look)}</b><span>${esc(s.name)}</span></button>`).join('');
      } else {
        m.innerHTML = btn('/', 'a/b', 'Fraction: /') + btn('^', '<em>x</em>²', 'Power: ^') + btn('sqrt', '√', 'Root: sqrt') + btn('int', '∫', 'Integral: int') + btn('sum', 'Σ', 'Sum: sum') + btn('lim', 'lim', 'Limit: lim')
          + (c.display ? '<i></i>' + btn('work', 'Work on it <kbd>Ctrl</kbd><kbd>↵</kbd>', 'Pick it up onto the stage and work on it') : '');
      }
    } else {
      const b = this.blockOf(c.el);
      m.innerHTML = (b?.k === 'math' && b.work ? btn('go', 'To its work <kbd>Ctrl</kbd><kbd>↵</kbd>', 'Its equation on the stage. There, y keeps the line you are on.') : '') + btn('del', b?.k === 'math' && b.lines.length ? 'Take off a line <kbd>⌫</kbd>' : 'Delete <kbd>⌫</kbd>');
    }
    m.querySelectorAll<HTMLButtonElement>('button').forEach(x => x.addEventListener('mousedown', ev => { ev.preventDefault(); this.ctxClick(x); }));
  }

  private ctxClick(x: HTMLButtonElement) {
    const c = this.ctx;
    if (!c) return;
    if (x.dataset.s && c.kind === 'math') return this.takeSuggestion(Number(x.dataset.s));
    const k = x.dataset.k!;
    if (c.kind === 'text') {
      const b = this.blockOf(c.el)!;
      if (k === 'h' && b.k === 'p') return this.replaceBlock(c.el, { id: b.id, k: 'h', text: c.el.textContent ?? '' });
      if (k === 'p' && b.k === 'h') return this.replaceBlock(c.el, { id: b.id, k: 'p', runs: [{ t: 'text', s: b.text }] });
      if (k === '$') { c.el.focus(); const span = this.inlineMath(''); insertAtCaret(span); this.readBlock(c.el); return this.fields.get(span)!.focus(); }
      if (k === '$$') return void this.insertAfter(c.el, { id: blockId(), k: 'math', latex: '', lines: [] });
    } else if (c.kind === 'math') {
      if (k === 'work') return this.workOn(c.el);
      c.f.focus();
      c.f.typeText(k === 'sqrt' || k === 'int' || k === 'sum' || k === 'lim' ? k + (k === 'lim' ? ' ' : '') : k);
    } else {
      const b = this.blockOf(c.el);
      if (k === 'go' && b?.k === 'math' && b.work) return this.port.focus(b.work);
      if (k === 'del') c.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    }
  }

  /* ---------- working on maths in Algebrix ---------- */

  private workOn(el: HTMLElement) {
    const b = this.blockOf(el);
    if (b?.k !== 'math') return;
    const f = this.fields.get(el);
    if (f) b.latex = f.latex();
    if (!b.latex.trim()) return;
    if (b.work && this.port.has(b.work)) return this.port.focus(b.work);
    const r = this.port.open(b.latex);
    if ('error' in r) { el.classList.remove('refused'); void el.offsetWidth; el.classList.add('refused'); el.title = r.error; return; }
    b.work = r.work;
    this.save();
    this.replaceBlock(el, b);
    this.port.focus(r.work);
  }

  /** y on the stage: the line you are on goes onto the page under the lines before it */
  keep(work: string, first: { latex: string }, line: { latex: string; rule: string }) {
    let i = this.doc.blocks.findIndex(b => b.k === 'math' && b.work === work);
    if (i < 0) {
      // work that did not start on the page: its first line comes too, at the end of the page
      const b: Block = { id: blockId(), k: 'math', latex: first.latex, lines: [], work };
      const last = this.doc.blocks[this.doc.blocks.length - 1];
      if (last?.k === 'p' && !last.runs.length) this.doc.blocks.splice(this.doc.blocks.length - 1, 0, b);
      else this.doc.blocks.push(b);
      i = this.doc.blocks.indexOf(b);
    }
    const b = this.doc.blocks[i] as Extract<Block, { k: 'math' }>;
    const lastLine = b.lines[b.lines.length - 1]?.latex ?? b.latex;
    if (lastLine === line.latex) return false;
    b.lines.push({ ...line } as Line);
    this.save();
    const old = this.sheet.querySelector<HTMLElement>(`.pb[data-id="${b.id}"]`);
    this.stops.get(b.id)?.();
    const node = this.blockEl(b);
    if (old) old.replaceWith(node); else this.sheet.insertBefore(node, this.sheet.children[i] ?? null);
    // the kept line lands: it was the moving line, now it is ink
    const kept = node.querySelectorAll('.pl:not(.live)');
    kept[kept.length - 1]?.animate([{ opacity: 0.45, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.3,.6,.2,1)' });
    node.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return true;
  }

  release() {
    (document.activeElement as HTMLElement | null)?.blur();
    this.setCtx(null);
    this.port.release();
  }

  /* ---------- out ---------- */

  latex() { return docLatex(this.doc); }

  private downloadTex() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([this.latex()], { type: 'application/x-tex' }));
    a.download = `${(this.doc.title || 'page').replace(/[^\w\- ]+/g, '').trim() || 'page'}.tex`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /** the browser's print (Save as PDF): only the paper prints, black on white */
  private print() {
    document.body.classList.add('printing-page');
    const done = () => { document.body.classList.remove('printing-page'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);
  }
}

/* ---------- carets in editable text ---------- */

function caretTo(el: HTMLElement, where: 'start' | 'end') {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(where === 'start');
  const s = getSelection()!;
  s.removeAllRanges(); s.addRange(r);
}

function caretAfterChild(el: HTMLElement, i: number) {
  const r = document.createRange();
  r.setStart(el, Math.min(i, el.childNodes.length));
  r.collapse(true);
  const s = getSelection()!;
  s.removeAllRanges(); s.addRange(r);
}

function caretAtEdge(el: HTMLElement, edge: 'start' | 'end'): boolean {
  const s = getSelection();
  if (!s?.rangeCount || !s.isCollapsed) return false;
  const r = s.getRangeAt(0), all = document.createRange();
  all.selectNodeContents(el);
  if (edge === 'start') { all.setEnd(r.startContainer, r.startOffset); } else { all.setStart(r.endContainer, r.endOffset); }
  const frag = all.cloneContents();
  return !frag.textContent && !frag.querySelector?.('.pm');
}

function insertAtCaret(node: Node) {
  const s = getSelection()!;
  if (!s.rangeCount) return;
  const r = s.getRangeAt(0);
  r.deleteContents();
  r.insertNode(node);
}

/** the inline maths right beside the caret on that side, if any */
function mathBeside(s: Selection, dir: 1 | -1): HTMLElement | null {
  const r = s.getRangeAt(0);
  let node: Node | null = null;
  const c = r.startContainer, o = r.startOffset;
  if (c.nodeType === Node.TEXT_NODE) {
    if (dir > 0 && o === (c.textContent ?? '').length) node = c.nextSibling;
    if (dir < 0 && o === 0) node = c.previousSibling;
  } else node = c.childNodes[dir > 0 ? o : o - 1] ?? null;
  return node instanceof HTMLElement && node.classList.contains('pm') ? node : null;
}

/** a new block grows in from nothing (height and ink together), never just appears */
function grow(el: HTMLElement) {
  const h = el.offsetHeight;
  el.animate([{ height: '0px', opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.3,.6,.2,1)' });
}
