// The page: a document you write like Google Docs, with maths you type like Desmos (never LaTeX),
// and maths you can pick up and work on in Algebrix. The derivation you keep comes back as lined-up
// lines, each with the move that made it, and the line you are on moves with the stage.
//
// It talks to Algebrix only through WorkPort (doc/port.ts). Maths is typed in ui/mathfield.ts's
// live field and stored as LaTeX (doc/model.ts); a .tex file comes in through doc/latexin.ts.
//
// Keys on the page: letters type. $ starts maths in a line of text ($ again, or → at its end, leaves
// it); $$ on an empty line makes a line of maths of its own; Enter in a line of maths adds the next
// line, lined up at its =. Ctrl+Enter works on the line in Algebrix; there, y keeps the line you are
// on, here. Ctrl+B, Ctrl+I, Ctrl+Z, Ctrl+Y as in any editor. Esc gives the keyboard back.
import { Doc, Block, Run, PBlock, MBlock, BoxBlock, BOXES, blockId, readDoc, tidyRuns, docLatex, bodyLatex, boxName, boxNumbered, relAt, lhsOf } from './model';
import { readLatex, collapse } from './latexin';
import { WorkPort, PageEvents, Suggestion } from './port';
import { mathField, MathField } from '../ui/mathfield';

const STORE = 'algebrix.page';
/** an Algebrix document file: the page and the work behind it, together */
interface DocFile { algebrix: 1; doc: Doc; work?: unknown }
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ICON: Record<string, string> = {
  undo: '<path d="M7 8H13a4 4 0 0 1 0 8H9"/><path d="M9.5 5.5 7 8l2.5 2.5"/>',
  redo: '<path d="M13 8H7a4 4 0 0 0 0 8h4"/><path d="M10.5 5.5 13 8l-2.5 2.5"/>',
  ul: '<circle cx="5" cy="6" r="1.1"/><circle cx="5" cy="10" r="1.1"/><circle cx="5" cy="14" r="1.1"/><path d="M8.5 6H16M8.5 10H16M8.5 14H16"/>',
  ol: '<path d="M4 5h1.2v3M4 8h2.4M4 12.2c.4-.6 2-.7 2 .3 0 .8-2 1.4-2 2.3h2.2"/><path d="M8.5 6H16M8.5 10H16M8.5 14H16"/>',
  box: '<rect x="3.5" y="4" width="13" height="12" rx="2"/><path d="M6.5 7.5h4"/><path d="M6.5 10.5h7M6.5 13h5"/>',
};
const svg = (k: string) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICON[k]}</svg>`;

/** where the cursor is, for the toolbar and the menus */
type Where = { kind: 'text'; el: HTMLElement } | { kind: 'math'; el: HTMLElement; f: MathField; row: number; inline: boolean } | null;
type Sug = { from: number; to: number; items: Suggestion[]; i: number; f: MathField };
type Item = { label: string; keys?: string; run: () => void; on?: boolean } | 'sep';

export class Page implements PageEvents {
  doc: Doc;
  readonly el: HTMLElement;
  private sheet: HTMLElement;
  private code: HTMLTextAreaElement;
  private tools: HTMLElement;
  private pop: HTMLElement;
  private titleEl: HTMLInputElement;
  private savedEl: HTMLElement;
  /** inline maths spans and maths rows, and their fields */
  private fields = new Map<HTMLElement, MathField>();
  private stops = new Map<string, () => void>();
  private where: Where = null;
  private sug: Sug | null = null;
  private saveTimer = 0;
  private history: string[] = [];
  private hi = -1;
  view: 'visual' | 'code' = 'visual';
  /** the block you last wrote in: where a line from the stage lands */
  private lastAt = '';
  /** where this document is stored. STORE itself is a page with no work yet (and the one page of v82):
   *  the first work it meets takes it */
  private key = STORE;

  constructor(host: HTMLElement, private port: WorkPort) {
    this.el = host;
    host.classList.add('page');
    host.innerHTML = `
      <div class="page-bar">
        <div class="page-top">
          <span class="page-icon" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M5 2.5h7l3.5 3.5v11.5H5z"/><path d="M12 2.5V6h3.5M7.5 10h5M7.5 12.5h5M7.5 15h3"/></svg></span>
          <div class="page-tt">
            <input class="page-title" aria-label="Title" spellcheck="false" placeholder="Untitled">
            <nav class="page-menus">${['File', 'Edit', 'View', 'Insert', 'Format', 'Help'].map(m => `<button type="button" data-m="${m}">${m}</button>`).join('')}<span class="page-saved">Saved</span></nav>
          </div>
          <div class="page-view" role="tablist"><button type="button" data-v="visual" class="on">Visual</button><button type="button" data-v="code">LaTeX</button></div>
        </div>
        <div class="page-tools"></div>
      </div>
      <div class="page-scroll"><div class="page-paper"><div class="page-sheet"></div></div><textarea class="page-code" spellcheck="false" hidden></textarea></div>
      <div class="page-pop" hidden></div>
      <input type="file" class="page-file" accept=".algebrix,.tex,.txt,.json,text/x-tex,text/plain" hidden>`;
    this.sheet = host.querySelector('.page-sheet')!;
    this.code = host.querySelector('.page-code')!;
    this.tools = host.querySelector('.page-tools')!;
    this.pop = host.querySelector('.page-pop')!;
    this.titleEl = host.querySelector('.page-title')!;
    this.savedEl = host.querySelector('.page-saved')!;
    this.doc = readDoc(this.load());
    // keys typed on the page are the page's: the stage's single-letter moves must not see them
    host.addEventListener('keydown', e => { e.stopPropagation(); this.pageKey(e); });
    host.addEventListener('keyup', e => e.stopPropagation());
    this.titleEl.addEventListener('input', () => { this.doc.title = this.titleEl.value || 'Untitled'; this.sheet.dataset.title = this.doc.title; this.save(); if (this.titleEl.value.trim()) this.port.named(this.titleEl.value.trim()); });
    this.titleEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); this.focusBlock(0, 'start'); } if (e.key === 'Escape') this.release(); });
    host.querySelectorAll<HTMLButtonElement>('.page-menus button').forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); this.openMenu(b); }));
    host.querySelectorAll<HTMLButtonElement>('.page-view button').forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); this.setView(b.dataset.v as 'visual' | 'code'); }));
    host.querySelector<HTMLInputElement>('.page-file')!.addEventListener('change', e => this.openFile((e.target as HTMLInputElement).files?.[0]));
    this.sheet.addEventListener('focusin', () => this.track());
    this.sheet.addEventListener('focusout', () => requestAnimationFrame(() => { if (!this.sheet.contains(document.activeElement)) { this.where = null; this.markBox(null); this.drawTools(); } }));
    document.addEventListener('selectionchange', () => { if (this.where?.kind === 'text') this.drawTools(); });
    document.addEventListener('mousedown', e => { if (!this.pop.hidden && !this.pop.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.page-menus')) this.closePop(); });
    // clicking the empty paper under the last block writes at the end
    host.querySelector('.page-paper')!.addEventListener('mousedown', e => { if (e.target === this.sheet || (e.target as HTMLElement).classList.contains('page-paper')) { e.preventDefault(); this.focusBlock(this.doc.blocks.length - 1, 'end'); } });
    this.code.addEventListener('input', () => { this.savedEl.textContent = 'Editing LaTeX…'; });
    try { this.zoom = Number(localStorage.getItem(STORE + '.zoom')) || 0; } catch { /* fit */ }
    this.render();
    this.remember();
    this.setZoom(this.zoom);
    // the moving line of linked maths is drawn by Algebrix in pixels: when the paper changes size it is drawn again
    let w = 0;
    new ResizeObserver(([e]) => {
      const nw = Math.round(e.contentRect.width);
      if (!w || Math.abs(nw - w) < 2) { w = nw; return; }
      w = nw;
      if (this.doc.blocks.some(b => b.k === 'math' && b.work) && !this.sheet.contains(document.activeElement)) this.render();
    }).observe(this.el.querySelector('.page-paper')!);
    // a page narrower than its paper (while you work on the stage) shows the whole paper smaller, never
    // cut at the sides and never reflowed; at a chosen zoom it shows the paper's middle, where maths sits
    const scroller = host.querySelector<HTMLElement>('.page-scroll')!;
    new ResizeObserver(() => this.fitPaper()).observe(scroller);
  }

  /* ---------- storage and history ---------- */

  private load(key = this.key): string | null { try { return localStorage.getItem(key); } catch { return null; } }
  private save() {
    clearTimeout(this.saveTimer);
    this.savedEl.textContent = 'Saving…';
    this.saveTimer = window.setTimeout(() => this.flush(), 300);
  }
  /** write the document now */
  private flush() {
    clearTimeout(this.saveTimer);
    try { localStorage.setItem(this.key, JSON.stringify(this.doc)); this.savedEl.textContent = 'Saved'; } catch { this.savedEl.textContent = 'Not saved (storage is off)'; }
    this.remember();
  }

  /** the page of another work (key is where it is stored): this one is saved, that one opens, with
   *  its own undo. A work that has no page yet takes the page written before any work existed */
  use(key: string) {
    if (key === this.key) return;
    if (this.saveTimer) this.flush();
    const there = this.load(key);
    if (!there && this.key === STORE) { try { localStorage.removeItem(STORE); } catch { /* fine */ } }
    else this.doc = readDoc(there);
    this.key = key;
    this.history = []; this.hi = -1;
    try { localStorage.setItem(key, JSON.stringify(this.doc)); } catch { /* this session only */ }
    this.remember();
    this.render();
    this.el.querySelector<HTMLElement>('.page-scroll')!.scrollTop = 0;
    this.drawTools();
  }
  /** a step for Ctrl+Z: the page as it is now, if it changed */
  private remember() {
    const s = JSON.stringify(this.doc);
    if (this.history[this.hi] === s) return;
    this.history = this.history.slice(0, this.hi + 1);
    this.history.push(s);
    if (this.history.length > 200) this.history.shift();
    this.hi = this.history.length - 1;
  }
  undo(dir: -1 | 1 = -1) {
    clearTimeout(this.saveTimer);
    this.remember();
    const to = this.hi + dir;
    if (to < 0 || to >= this.history.length) return;
    this.hi = to;
    this.doc = JSON.parse(this.history[to]);
    try { localStorage.setItem(this.key, this.history[to]); } catch { /* the page lives this session */ }
    this.render();
    this.focusBlock(this.doc.blocks.length - 1, 'end');
  }

  /* ---------- drawing the blocks ---------- */

  render() {
    for (const s of this.stops.values()) s();
    this.stops.clear();
    this.fields.clear();
    this.titleEl.value = this.doc.title === 'Untitled' ? '' : this.doc.title;
    this.sheet.dataset.title = this.doc.title;
    this.sheet.replaceChildren(...this.doc.blocks.map(b => this.blockEl(b)));
    this.decorate();
  }

  /** the size maths is drawn at on this paper, in pixels: the text's size, as TeX sets display maths */
  private mathPx() { return Math.max(8, parseFloat(getComputedStyle(this.sheet).fontSize) || 15); }

  /** the paper's zoom: fit the column (0), or a size where 100% is a letter page 816px wide */
  zoom = 0;
  setZoom(z: number) {
    this.zoom = z;
    try { localStorage.setItem(STORE + '.zoom', String(z)); } catch { /* this session only */ }
    this.el.querySelector<HTMLElement>('.page-paper')!.style.width = z ? `${Math.round(816 * z)}px` : '';
    this.fitPaper();
    this.drawTools();
  }

  private fitPaper() {
    const scroller = this.el.querySelector<HTMLElement>('.page-scroll')!, paper = this.el.querySelector<HTMLElement>('.page-paper')!;
    paper.style.zoom = '';
    if (!this.zoom) {
      const room = scroller.clientWidth - 32, w = paper.offsetWidth;
      if (w > room && room > 0) paper.style.zoom = String(room / w);
      return;
    }
    const over = scroller.scrollWidth - scroller.clientWidth;
    if (over > 0) scroller.scrollLeft = over / 2;
  }

  /** boxes drawn round their blocks, numbers on boxes and numbered lists */
  private decorate() {
    let n = 0, li = 0, lastList: string | undefined;
    const els = [...this.sheet.children] as HTMLElement[];
    els.forEach((el, i) => {
      const b = this.doc.blocks[i];
      if (!b) return;
      const next = this.doc.blocks[i + 1];
      el.classList.toggle('inbox', !!b.box);
      el.classList.toggle('box-last', !!b.box && next?.box !== b.box);
      el.dataset.kind = b.box ? (this.doc.blocks.find(x => x.id === b.box) as BoxBlock | undefined)?.kind ?? '' : '';
      el.classList.toggle('ul', b.list === 'ul');
      el.classList.toggle('ol', b.list === 'ol');
      const listKey = b.list ? `${b.list}|${b.box ?? ''}` : undefined;
      if (b.list === 'ol') { li = listKey === lastList ? li + 1 : 1; el.dataset.n = b.label ?? `${li}.`; } else delete el.dataset.n;
      lastList = listKey;
      if (b.k === 'box') { if (boxNumbered(b.kind)) n++; el.dataset.head = boxNumbered(b.kind) ? `${boxName(b.kind)} ${n}` : boxName(b.kind); }
    });
  }

  private blockEl(b: Block): HTMLElement {
    if (b.k === 'math') return this.mathBlockEl(b);
    const el = document.createElement(b.k === 'h' ? (b.level === 2 ? 'h3' : 'h2') : 'div');
    el.className = `pb ${b.k === 'box' ? 'box-head' : b.k}`;
    el.dataset.id = b.id;
    el.contentEditable = 'true';
    el.spellcheck = false;
    if (b.k === 'h') el.textContent = b.text;
    else if (b.k === 'box') el.textContent = b.title;
    else for (const r of b.runs) el.append(r.t === 'math' ? this.inlineMath(r.latex) : marked(r));
    el.addEventListener('keydown', e => this.textKey(e, el));
    el.addEventListener('input', () => this.readBlock(el));
    el.addEventListener('beforeinput', e => {
      // pasted text comes in as plain text (LaTeX in it is read as LaTeX), so the page keeps its look
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
        const t = e.dataTransfer?.getData('text/plain');
        if (t == null) return;
        e.preventDefault();
        if (/\\(?:begin|section|\[)|\$\$/.test(t) && b.k === 'p') return this.pasteLatex(el, t);
        if (/\$[^$]+\$/.test(t) && b.k === 'p') {
          for (const r of readLatex(t).blocks.flatMap(x => (x.k === 'p' ? x.runs : []))) insertAtCaret(r.t === 'math' ? this.inlineMath(r.latex) : document.createTextNode(r.s));
          return this.readBlock(el);
        }
        document.execCommand('insertText', false, t.replace(/\n+/g, ' '));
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
    const f = mathField(host, { onKey: e => this.mathKey(e, span, f, -1) });
    f.setLatex(latex);
    this.fields.set(span, f);
    host.addEventListener('input', () => { this.readBlock(span.parentElement!); this.suggest(f); });
    return span;
  }

  private mathBlockEl(b: MBlock): HTMLElement {
    const el = document.createElement('div');
    el.className = 'pb math';
    el.dataset.id = b.id;
    if (b.work && !this.port.has(b.work)) b.work = undefined;
    // the lines: each a live field you can still write in, lined up at its =, the move or note beside it
    const all = [{ latex: b.latex, rule: '' }, ...b.lines];
    all.forEach((r, i) => el.append(this.rowField(el, b, i, r.latex, r.rule)));
    if (b.work) {
      // tied to its work on the stage: under the lines, the line the stage is on now, moving with it
      el.classList.add('linked');
      const px = this.mathPx();
      const live = document.createElement('div');
      live.className = 'pl live';
      const box = document.createElement('div');
      box.className = 'pl-math';
      const rule = document.createElement('span');
      rule.className = 'pl-rule';
      live.append(box, rule);
      el.append(live);
      this.stops.set(b.id, this.port.live(b.work, box, px, cur => {
        const rows = [b.latex, ...b.lines.map(l => l.latex)];
        const last = workable(rows, rows.length - 1);
        // the line you are on, unless it is the one you last kept (or the one the work started from)
        live.classList.toggle('same', cur.latex === last || cur.latex === b.from);
        // set as the book would under the line above: = the rest
        const eqX = Number(box.dataset.eqx);
        box.style.clipPath = lhsOf(cur.latex) && lhsOf(cur.latex) === lhsOf(last) && Number.isFinite(eqX) ? bareClip(eqX, px) : '';
        rule.textContent = cur.rule;
        this.alignRows(el);
      }));
    }
    requestAnimationFrame(() => this.alignRows(el));
    return el;
  }

  private rowField(el: HTMLElement, b: MBlock, i: number, latex: string, rule: string): HTMLElement {
    const row = document.createElement('div');
    row.className = 'pl';
    const host = document.createElement('div');
    host.className = 'pm-line';
    const note = document.createElement('span');
    note.className = 'pl-rule';
    note.textContent = rule;
    row.append(host, note);
    const f = mathField(host, { onKey: e => this.mathKey(e, row, f, i), placeholder: i ? '' : 'maths' });
    f.setLatex(latex);
    this.fields.set(row, f);
    host.addEventListener('input', () => {
      const k = [...el.children].indexOf(row);
      if (k === 0) b.latex = f.latex(); else if (b.lines[k - 1]) b.lines[k - 1].latex = f.latex();
      this.save();
      this.suggest(f);
      this.alignRows(el);
    });
    return row;
  }

  /** the rows of a maths block lined up at their = (or ≤, <, …), the way align does; the moving line too */
  private alignRows(el: HTMLElement) {
    const rows = [...el.querySelectorAll<HTMLElement>(':scope > .pl > .pm-line')];
    const live = el.querySelector<HTMLElement>(':scope > .pl.live:not(.same) > .pl-math');
    const px = parseFloat(getComputedStyle(el).fontSize) || 15;
    rows.forEach(r => (r.style.marginLeft = ''));
    if (live) live.style.marginLeft = '';
    if (rows.length + (live ? 1 : 0) < 2) return;
    // measured on screen, set in the page's own pixels: the paper may be drawn smaller (fitPaper)
    const z = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
    const at = rows.map(r => { const x = relX(r); return x === null ? null : x / z; });
    // the stage draws the moving line: its = is centred at eqx, about 0.39em from its left edge
    const liveAt = live && live.dataset.eqx ? Number(live.dataset.eqx) - 0.39 * px : null;
    const left = Math.max(0, ...at.map(x => x ?? 0), liveAt ?? 0);
    rows.forEach((r, i) => { r.style.marginLeft = `${Math.max(0, left - (at[i] ?? left))}px`; });
    if (live && liveAt !== null) live.style.marginLeft = `${Math.max(0, left - liveAt)}px`;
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
    else if (b.k === 'box') b.title = el.textContent ?? '';
    else if (b.k === 'p') {
      const runs: Run[] = [];
      const walk = (node: Node, marks: { b?: true; i?: true }) => node.childNodes.forEach(n => {
        // the editor writes a space at the end of a line as a no-break space: it is a space
        if (n.nodeType === Node.TEXT_NODE) runs.push({ t: 'text', s: (n.textContent ?? '').replace(/ /g, ' '), ...marks });
        else if (n instanceof HTMLElement && n.classList.contains('pm')) runs.push({ t: 'math', latex: this.fields.get(n)?.latex() ?? '' });
        else if (n instanceof HTMLElement && n.tagName !== 'BR') {
          const bold = /^(B|STRONG)$/.test(n.tagName) || /bold|[6-9]00/.test(n.style.fontWeight);
          const ital = /^(I|EM)$/.test(n.tagName) || n.style.fontStyle === 'italic';
          walk(n, { ...marks, ...(bold ? { b: true as const } : {}), ...(ital ? { i: true as const } : {}) });
        }
      });
      walk(el, {});
      b.runs = tidyRuns(runs);
    }
    this.save();
  }

  /* ---------- moving between blocks ---------- */

  private index(el: Element) { return [...this.sheet.children].indexOf(el.closest('.pb')!); }

  focusBlock(i: number, where: 'start' | 'end') {
    const el = this.sheet.children[Math.max(0, Math.min(i, this.sheet.children.length - 1))] as HTMLElement | undefined;
    if (!el) return;
    if (el.classList.contains('math')) {
      const rows = [...el.querySelectorAll<HTMLElement>(':scope > .pl:not(.live)')];
      const f = this.fields.get(rows[where === 'start' ? 0 : rows.length - 1]);
      if (f) { f.focus(); f.caretAt(where === 'start' ? 0 : f.latex().length); }
      return;
    }
    el.focus();
    if (el.isContentEditable) caretTo(el, where);
  }

  /** a new block after this one, written in straight away */
  private insertAfter(el: Element | null, b: Block, focus = true): HTMLElement {
    const i = el ? this.index(el) + 1 : this.doc.blocks.length;
    this.doc.blocks.splice(i, 0, b);
    const node = this.blockEl(b);
    this.sheet.insertBefore(node, this.sheet.children[i] ?? null);
    this.decorate();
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
    this.decorate();
    this.save();
  }

  /** a block turned into another kind (or moved into a box or a list), in place */
  private replaceBlock(el: HTMLElement, b: Block, where: 'start' | 'end' = 'end') {
    const i = this.index(el);
    this.stops.get(this.doc.blocks[i].id)?.();
    this.doc.blocks[i] = b;
    const node = this.blockEl(b);
    el.replaceWith(node);
    this.decorate();
    this.focusBlock(i, where);
    this.save();
  }

  /** a fresh line after this block: in the same box, and in the same list unless told not to */
  private next(b: Block, keepList = true): PBlock {
    return { id: blockId(), k: 'p', runs: [], ...(b.box ? { box: b.box } : {}), ...(keepList && b.list && b.k !== 'box' ? { list: b.list } : {}) };
  }

  /* ---------- keys ---------- */

  /** keys anywhere on the page: undo, redo, bold, italic */
  private pageKey(e: KeyboardEvent) {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape' && !this.pop.hidden) { e.preventDefault(); this.closePop(); return; }
    if (!mod) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(-1); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); this.undo(1); }
    else if ((k === 'b' || k === 'i') && this.where?.kind === 'text') { e.preventDefault(); document.execCommand(k === 'b' ? 'bold' : 'italic'); this.readBlock(this.where.el); this.drawTools(); }
    else if (k === 's') { e.preventDefault(); this.save(); }
  }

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
      const empty = !el.textContent && !el.querySelector('.pm');
      // Enter on an empty list item ends the list; on an empty last line of a box, leaves the box
      if (empty && b.list) return this.replaceBlock(el, { ...b, list: undefined, label: undefined } as Block, 'start');
      if (empty && b.box && b.k === 'p' && this.doc.blocks[this.index(el) + 1]?.box !== b.box) return this.replaceBlock(el, { ...b, box: undefined } as Block, 'start');
      // Enter on a box's title goes to its first line when that line is still empty
      const nx = this.doc.blocks[this.index(el) + 1];
      if (b.k === 'box' && nx?.box === b.id && nx.k === 'p' && !nx.runs.length) return this.focusBlock(this.index(el) + 1, 'start');
      if (b.k !== 'p' || atEnd) return void this.insertAfter(el, this.next(b, b.k === 'p'));
      // the rest of the line moves down into a new one, maths and all
      const r = sel.getRangeAt(0);
      r.setEndAfter(el.lastChild ?? el);
      const rest = r.extractContents();
      this.readBlock(el);
      const node = this.insertAfter(el, this.next(b), false);
      node.append(rest);
      this.readBlock(node);
      node.focus();
      caretTo(node, 'start');
      return;
    }
    if (e.key === 'Backspace' && atStart && sel.isCollapsed) {
      const i = this.index(el);
      const prev = this.sheet.children[i - 1] as HTMLElement | undefined;
      // first a list item stops being one, a heading becomes text, an empty box head lets its box go
      if (b.list) { e.preventDefault(); return this.replaceBlock(el, { ...b, list: undefined, label: undefined } as Block, 'start'); }
      if (b.k === 'h') { e.preventDefault(); return this.replaceBlock(el, { id: b.id, k: 'p', runs: [{ t: 'text', s: b.text }], ...(b.box ? { box: b.box } : {}) }, 'start'); }
      if (b.k === 'box') { if (el.textContent) return; e.preventDefault(); for (const x of this.doc.blocks) if (x.box === b.id) delete x.box; this.removeBlock(el); this.render(); this.focusBlock(i, 'start'); return; }
      if (!prev) return;
      e.preventDefault();
      const pb = this.blockOf(prev)!;
      const empty = !el.textContent && !el.querySelector('.pm');
      if (pb.k !== 'p' || pb.box !== b.box) { if (empty) { this.removeBlock(el); } this.focusBlock(i - 1, 'end'); return; }
      // this line joins the one above
      const mark = prev.childNodes.length;
      prev.append(...el.childNodes);
      this.readBlock(prev);
      this.removeBlock(el);
      prev.focus();
      caretAfterChild(prev, mark);
      return;
    }
    // # and a space at the start of a line: a heading; - or 1. and a space: a list (as in Docs)
    if (e.key === ' ' && b.k === 'p' && !el.querySelector('.pm')) {
      const t = el.textContent;
      if (t === '#' || t === '##') { e.preventDefault(); return this.replaceBlock(el, { id: b.id, k: 'h', text: '', ...(t === '##' ? { level: 2 as const } : {}), ...(b.box ? { box: b.box } : {}) }, 'start'); }
      if (t === '-' || t === '*' || t === '1.') { e.preventDefault(); return this.replaceBlock(el, { ...b, runs: [], list: t === '1.' ? 'ol' : 'ul' }, 'start'); }
    }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowLeft') && atStart) { const i = this.index(el); if (i > 0) { e.preventDefault(); this.focusBlock(i - 1, 'end'); } else if (e.key === 'ArrowUp') { e.preventDefault(); this.titleEl.focus(); } return; }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowRight') && atEnd) { const i = this.index(el); if (i < this.sheet.children.length - 1) { e.preventDefault(); this.focusBlock(i + 1, 'start'); } return; }
    // arrows into a piece of maths in the text
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && sel.isCollapsed) {
      const m = mathBeside(sel, e.key === 'ArrowRight' ? 1 : -1);
      if (m) { e.preventDefault(); const f = this.fields.get(m)!; f.focus(); f.caretAt(e.key === 'ArrowRight' ? 0 : f.latex().length); }
    }
  }

  /** a key in a maths field: inline (row −1) or a row of a maths block. True when it is taken here */
  private mathKey(e: KeyboardEvent, el: HTMLElement, f: MathField, row: number): boolean {
    const S = this.sug?.f === f ? this.sug : null;
    if (S && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { S.i = (S.i + (e.key === 'ArrowDown' ? 1 : -1) + S.items.length) % S.items.length; this.drawTools(); return true; }
    if (S && e.key === 'Tab') { this.takeSuggestion(S.i); return true; }
    if (S && e.key === 'Escape') { this.sug = null; this.drawTools(); return true; }
    if ((e.ctrlKey || e.metaKey) && /^[zZyY]$/.test(e.key)) { this.pageKey(e); return true; }
    const latex = f.latex(), before = f.before();
    const atEnd = before.length >= latex.length, atStart = before.length === 0;
    if (e.key === 'Escape') { this.release(); return true; }
    if (row < 0) {
      const para = el.parentElement!;
      // $ in an empty piece of maths that is all of its line: that line becomes a line of maths
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { this.workOnInline(el); return true; }
      if (e.key === '$' && !latex && para.childNodes.length === 1) { const pb = this.blockOf(para)!; this.replaceBlock(para, { id: pb.id, k: 'math', latex: '', lines: [], ...(pb.box ? { box: pb.box } : {}) }, 'start'); return true; }
      if (e.key === '$' || e.key === 'Enter' || (e.key === 'ArrowRight' && atEnd) || (e.key === 'Tab' && atEnd)) { this.leaveMath(el, 1); return true; }
      if (e.key === 'ArrowLeft' && atStart) { this.leaveMath(el, -1); return true; }
      if (e.key === 'Backspace' && !latex) { const at = [...para.childNodes].indexOf(el); el.remove(); this.fields.delete(el); this.readBlock(para); para.focus(); caretAfterChild(para, at); return true; }
      return false;
    }
    // a row of a maths block
    const block = el.parentElement!, b = this.blockOf(block) as MBlock;
    const rows = [...block.querySelectorAll<HTMLElement>(':scope > .pl:not(.live)')], k = rows.indexOf(el), i = this.index(block);
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { this.workOn(block, k); return true; }
    if (e.key === 'Enter') {
      // an empty last line ends the maths; otherwise the next line, lined up with this one
      if (!latex && k === rows.length - 1 && k > 0) { b.lines.pop(); el.remove(); this.fields.delete(el); this.save(); this.insertAfter(block, this.next(b)); return true; }
      const at = relAt(latex);
      b.lines.splice(k, 0, { latex: at > 0 ? latex.slice(at, at + 1) : '', rule: '' });
      const nr = this.rowField(block, b, k + 1, b.lines[k].latex, '');
      el.after(nr);
      const nf = this.fields.get(nr)!;
      nf.focus(); nf.caretAt(nf.latex().length);
      this.alignRows(block);
      this.save();
      return true;
    }
    if (e.key === 'Backspace' && !latex) {
      if (rows.length === 1) { this.replaceBlock(block, { id: b.id, k: 'p', runs: [], ...(b.box ? { box: b.box } : {}) }, 'start'); return true; }
      if (k === 0) { const nx = b.lines.shift()!; b.latex = nx.latex; } else b.lines.splice(k - 1, 1);
      el.remove(); this.fields.delete(el);
      const to = this.fields.get(rows[Math.max(0, k - 1)] === el ? rows[k + 1] : rows[Math.max(0, k - 1)]);
      to?.focus(); to?.caretAt(to.latex().length);
      this.alignRows(block); this.save();
      return true;
    }
    if ((e.key === 'ArrowUp' || (e.key === 'ArrowLeft' && atStart)) && (e.key === 'ArrowUp' || atStart)) {
      if (k > 0) { const p = this.fields.get(rows[k - 1])!; p.focus(); p.caretAt(e.key === 'ArrowUp' ? Math.min(before.length, p.latex().length) : p.latex().length); return true; }
      if (i > 0) { this.focusBlock(i - 1, 'end'); return true; }
      return false;
    }
    if ((e.key === 'ArrowDown' || (e.key === 'ArrowRight' && atEnd)) && (e.key === 'ArrowDown' || atEnd)) {
      if (k < rows.length - 1) { const nx = this.fields.get(rows[k + 1])!; nx.focus(); nx.caretAt(e.key === 'ArrowDown' ? Math.min(before.length, nx.latex().length) : 0); return true; }
      if (i < this.sheet.children.length - 1) this.focusBlock(i + 1, 'start'); else this.insertAfter(block, this.next(b));
      return true;
    }
    return false;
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
    this.track();
  }

  /* ---------- the toolbar and the menus ---------- */

  /** what the cursor is in, for the toolbar */
  private track() {
    const a = document.activeElement as HTMLElement | null;
    const pb = a?.closest<HTMLElement>('.pb');
    if (!pb || !this.sheet.contains(pb)) return;
    const row = a!.closest<HTMLElement>('.pl, .pm');
    const f = row ? this.fields.get(row) : undefined;
    if (f && row) this.where = { kind: 'math', el: row, f, row: row.classList.contains('pm') ? -1 : [...pb.children].indexOf(row), inline: row.classList.contains('pm') };
    else this.where = { kind: 'text', el: pb };
    if (this.sug && this.sug.f !== f) this.sug = null;
    this.lastAt = pb.dataset.id ?? '';
    this.markBox(pb);
    this.drawTools();
  }

  /** the box the cursor is in shows a thin rule in the margin, so you see where it ends */
  private markBox(pb: HTMLElement | null) {
    const box = pb ? this.blockOf(pb)?.box : undefined;
    this.sheet.querySelectorAll<HTMLElement>('.pb.inbox').forEach(el => el.classList.toggle('here', !!box && this.blockOf(el)?.box === box && !el.classList.contains('box-head')));
  }

  private suggest(f: MathField) {
    const got = this.port.suggest(f.before(), f.latex());
    const items = got?.items.slice(0, 4);
    const same = got && this.sug && items!.map(s => s.name).join() === this.sug.items.map(s => s.name).join();
    this.sug = got ? { ...got, items: items!, i: same ? this.sug!.i : 0, f } : null;
    this.drawTools();
  }

  private takeSuggestion(i: number) {
    const S = this.sug;
    if (!S) return;
    this.sug = null;
    S.f.splice(S.from, S.to, S.items[i].tex);
    this.drawTools();
  }

  /** the toolbar, like a document's: what you can do where the cursor is. It never covers the page */
  private drawTools() {
    const w = this.where;
    const btn = (key: string, label: string, title: string, on = false, off = false) => `<button type="button" data-k="${key}" title="${esc(title)}"${on ? ' class="on"' : ''}${off ? ' disabled' : ''}>${label}</button>`;
    const sep = '<i></i>';
    let h = btn('undo', svg('undo'), 'Undo (Ctrl+Z)', false, this.hi <= 0) + btn('redo', svg('redo'), 'Redo (Ctrl+Y)', false, this.hi >= this.history.length - 1) + sep
      + `<button type="button" class="drop" data-k="zoom" title="Zoom">${this.zoom ? `${Math.round(this.zoom * 100)}%` : 'Fit'}<span class="caret">▾</span></button>` + sep;
    if (this.view === 'code') {
      h += '<span class="tip">The page as LaTeX. Edit it here; Visual reads it back.</span>';
    } else if (w?.kind === 'math') {
      if (this.sug) h += this.sug.items.map((s, i) => `<button type="button" class="sug${i === this.sug!.i ? ' on' : ''}" data-s="${i}" title="↓ ↑ pick, Tab takes it"><b>${esc(s.look)}</b><span>${esc(s.name)}</span></button>`).join('');
      else h += btn('/', 'a/b', 'Fraction: /') + btn('^', '<em>x</em>²', 'Power: ^') + btn('_', '<em>x</em>₁', 'Subscript: _') + btn('sqrt', '√', 'Root: sqrt') + btn('int', '∫', 'Integral: int') + btn('sum', 'Σ', 'Sum: sum') + btn('lim', 'lim', 'Limit: lim') + btn('pd', '∂', 'Partial: ∂/∂x');
      const linked = !w.inline && !!(this.blockOf(w.el) as MBlock | undefined)?.work;
      h += sep + btn('work', `${linked ? 'To its work' : 'Work on it'} <kbd>Ctrl</kbd><kbd>↵</kbd>`, 'Pick this maths up onto the stage and work on it. Back here: Ctrl+Enter on the stage');
    } else {
      const b = w ? this.blockOf(w.el) : undefined;
      const style = b?.k === 'h' ? (b.level === 2 ? 'Heading 2' : 'Heading 1') : b?.k === 'box' ? `${boxName(b.kind)} title` : 'Normal text';
      const bold = w ? document.queryCommandState('bold') : false, ital = w ? document.queryCommandState('italic') : false;
      h += `<button type="button" class="drop" data-k="style" title="Text style">${esc(style)}<span class="caret">▾</span></button>` + sep
        + btn('b', '<b>B</b>', 'Bold (Ctrl+B)', bold, b?.k !== 'p') + btn('i', '<em class="it">I</em>', 'Italic (Ctrl+I)', ital, b?.k !== 'p') + sep
        + btn('$', '<em>x</em>', 'Maths in the line ($)', false, b?.k !== 'p') + btn('$$', '<em>x</em>=', 'A line of maths ($$)') + sep
        + btn('ul', svg('ul'), 'Bulleted list (- and a space)', b?.list === 'ul') + btn('ol', svg('ol'), 'Numbered list (1. and a space)', b?.list === 'ol') + sep
        + `<button type="button" class="drop" data-k="boxes" title="Theorem, definition, example…">${svg('box')}<span>${b?.box ? esc(boxName((this.doc.blocks.find(x => x.id === b.box) as BoxBlock).kind)) : 'Box'}</span><span class="caret">▾</span></button>`;
    }
    this.tools.innerHTML = h;
    this.tools.querySelectorAll<HTMLButtonElement>('button').forEach(x => x.addEventListener('mousedown', ev => { ev.preventDefault(); this.toolClick(x); }));
  }

  private toolClick(x: HTMLButtonElement) {
    const w = this.where;
    if (x.dataset.s) return this.takeSuggestion(Number(x.dataset.s));
    const k = x.dataset.k!;
    if (k === 'undo') return this.undo(-1);
    if (k === 'redo') return this.undo(1);
    if (k === 'style') return this.openPop(x, [
      { label: 'Normal text', run: () => this.setStyle('p') }, { label: 'Heading 1', keys: '#', run: () => this.setStyle('h1') }, { label: 'Heading 2', keys: '##', run: () => this.setStyle('h2') }]);
    if (k === 'boxes') return this.openPop(x, this.boxItems());
    if (k === 'zoom') return this.openPop(x, this.zoomItems());
    if (w?.kind === 'math') {
      if (k === 'work') return w.inline ? this.workOnInline(w.el) : this.workOn(w.el.closest<HTMLElement>('.pb')!, w.row);
      w.f.focus();
      w.f.typeText(k === 'pd' ? '∂/∂x(' : k === 'lim' ? 'lim ' : k);
      return;
    }
    if (k === 'b' || k === 'i') { if (w?.kind === 'text') { w.el.focus(); document.execCommand(k === 'b' ? 'bold' : 'italic'); this.readBlock(w.el); this.drawTools(); } return; }
    if (k === '$') return this.insertInline();
    if (k === '$$') return this.insertMathLine();
    if (k === 'ul' || k === 'ol') return this.toggleList(k);
  }

  private zoomItems(): Item[] {
    return [{ label: 'Fit to width', run: () => this.setZoom(0), on: !this.zoom }, 'sep', ...[0.75, 1, 1.25, 1.5].map(z => ({ label: `${z * 100}%`, run: () => this.setZoom(z), on: this.zoom === z }))];
  }

  private boxItems(): Item[] {
    const w = this.where, b = w ? this.blockOf(w.el) : undefined;
    return [...BOXES.map(x => ({ label: x.name, run: () => this.insertBox(x.kind) })), ...(b?.box ? ['sep' as const, { label: 'Leave the box', run: () => this.leaveBox() }] : [])];
  }

  private setStyle(s: 'p' | 'h1' | 'h2') {
    const w = this.where;
    if (w?.kind !== 'text') return;
    const b = this.blockOf(w.el)!;
    const text = w.el.textContent ?? '';
    const common = { id: b.id, ...(b.box ? { box: b.box } : {}) };
    if (s === 'p') this.replaceBlock(w.el, b.k === 'p' ? b : { ...common, k: 'p', runs: text ? [{ t: 'text', s: text }] : [] });
    else this.replaceBlock(w.el, { ...common, k: 'h', text: b.k === 'p' ? text : (b as { text?: string; title?: string }).text ?? (b as BoxBlock).title ?? '', ...(s === 'h2' ? { level: 2 as const } : {}) });
  }

  private toggleList(kind: 'ul' | 'ol') {
    const w = this.where;
    if (w?.kind !== 'text') return;
    const b = this.blockOf(w.el)!;
    if (b.k === 'box') return;
    this.replaceBlock(w.el, { ...b, list: b.list === kind ? undefined : kind, label: undefined } as Block);
  }

  private insertInline() {
    const w = this.where;
    if (w?.kind !== 'text') return;
    w.el.focus();
    const span = this.inlineMath('');
    insertAtCaret(span);
    this.readBlock(w.el);
    this.fields.get(span)!.focus();
  }

  private insertMathLine() {
    const at = this.where ? this.where.el.closest('.pb') : this.sheet.lastElementChild;
    const b = at ? this.blockOf(at) : undefined;
    this.insertAfter(at, { id: blockId(), k: 'math', latex: '', lines: [], ...(b?.box ? { box: b.box } : {}) });
  }

  /** a box (Theorem, Definition…) after where you are: its title, then a line inside it */
  private insertBox(kind: string) {
    const w = this.where;
    const at = w ? w.el.closest('.pb') : this.sheet.lastElementChild;
    const cur = at ? this.blockOf(at) : undefined;
    const id = blockId();
    // an empty line becomes the box's first line; otherwise the box goes after it
    const empty = cur?.k === 'p' && !cur.runs.length && !cur.box;
    const head: BoxBlock = { id, k: 'box', kind, title: '', box: id };
    const body: PBlock = { id: blockId(), k: 'p', runs: [], box: id };
    const i = at ? this.index(at) + (empty ? 0 : 1) : this.doc.blocks.length;
    this.doc.blocks.splice(i, empty ? 1 : 0, head, body);
    this.render();
    grow(this.sheet.children[i] as HTMLElement);
    this.focusBlock(i, 'start');
    this.save();
  }

  private leaveBox() {
    const w = this.where;
    if (w?.kind !== 'text') return;
    const b = this.blockOf(w.el)!;
    if (!b.box || b.k === 'box') return;
    this.replaceBlock(w.el, { ...b, box: undefined } as Block);
  }

  private openMenu(b: HTMLButtonElement) {
    const m = b.dataset.m!;
    const items: Record<string, Item[]> = {
      File: [
        { label: 'New document', run: () => { this.port.fresh(); this.focusBlock(0, 'start'); } },
        { label: 'Your documents…', keys: 'w', run: () => this.port.library() },
        { label: 'Open a file (.algebrix or .tex)…', run: () => this.el.querySelector<HTMLInputElement>('.page-file')!.click() },
        'sep',
        { label: 'Save as an Algebrix file', run: () => this.downloadDoc() },
        { label: 'Download as .tex', run: () => this.downloadTex() },
        { label: 'Print, or save as PDF', keys: 'Ctrl+P', run: () => this.print() },
      ],
      Edit: [
        { label: 'Undo', keys: 'Ctrl+Z', run: () => this.undo(-1) },
        { label: 'Redo', keys: 'Ctrl+Y', run: () => this.undo(1) },
      ],
      View: [
        { label: 'Visual', run: () => this.setView('visual'), on: this.view === 'visual' },
        { label: 'LaTeX code', run: () => this.setView('code'), on: this.view === 'code' },
        'sep', ...this.zoomItems(),
      ],
      Insert: [
        { label: 'Maths in the line', keys: '$', run: () => this.insertInline() },
        { label: 'Line of maths', keys: '$$', run: () => this.insertMathLine() },
        'sep',
        ...BOXES.map(x => ({ label: x.name, run: () => this.insertBox(x.kind) })),
        'sep',
        { label: 'Bulleted list', keys: '- space', run: () => this.toggleList('ul') },
        { label: 'Numbered list', keys: '1. space', run: () => this.toggleList('ol') },
      ],
      Format: [
        { label: 'Normal text', run: () => this.setStyle('p') },
        { label: 'Heading 1', keys: '# space', run: () => this.setStyle('h1') },
        { label: 'Heading 2', keys: '## space', run: () => this.setStyle('h2') },
        'sep',
        { label: 'Bold', keys: 'Ctrl+B', run: () => { if (this.where?.kind === 'text') { this.where.el.focus(); document.execCommand('bold'); this.readBlock(this.where.el); } } },
        { label: 'Italic', keys: 'Ctrl+I', run: () => { if (this.where?.kind === 'text') { this.where.el.focus(); document.execCommand('italic'); this.readBlock(this.where.el); } } },
        'sep',
        { label: 'Leave the box', run: () => this.leaveBox() },
      ],
      Help: [
        { label: '$ maths in a line, $$ a line of maths', run: () => {} },
        { label: 'Enter in maths: the next line, lined up', run: () => {} },
        { label: 'Ctrl+Enter: work on it on the stage', run: () => {} },
        { label: 'On the stage, y keeps the line here', run: () => {} },
        { label: 'Esc: keys back to the stage', run: () => {} },
      ],
    };
    if (this.pop.dataset.m === m && !this.pop.hidden) return this.closePop();
    this.openPop(b, items[m]);
    this.pop.dataset.m = m;
    b.classList.add('on');
  }

  private openPop(anchor: HTMLElement, items: Item[]) {
    this.closePop();
    const p = this.pop;
    p.innerHTML = items.map((it, i) => it === 'sep' ? '<hr>' : `<button type="button" data-i="${i}"${it.on ? ' class="on"' : ''}><span>${esc(it.label)}</span>${it.keys ? `<kbd>${esc(it.keys)}</kbd>` : ''}</button>`).join('');
    p.querySelectorAll<HTMLButtonElement>('button').forEach(x => x.addEventListener('mousedown', ev => { ev.preventDefault(); const it = items[Number(x.dataset.i)]; this.closePop(); if (it !== 'sep') it.run(); }));
    p.hidden = false;
    const r = anchor.getBoundingClientRect(), host = this.el.getBoundingClientRect();
    p.style.left = `${Math.max(6, Math.min(r.left - host.left, host.width - p.offsetWidth - 6))}px`;
    p.style.top = `${r.bottom - host.top + 4}px`;
    p.animate([{ opacity: 0, transform: 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: 140, easing: 'cubic-bezier(.3,.6,.2,1)' });
  }

  private closePop() {
    this.pop.hidden = true;
    delete this.pop.dataset.m;
    this.el.querySelectorAll('.page-menus button.on').forEach(b => b.classList.remove('on'));
  }

  /* ---------- views: the paper, or its LaTeX ---------- */

  setView(v: 'visual' | 'code') {
    if (v === this.view) return;
    if (v === 'code') {
      this.code.value = collapse(bodyLatex(this.doc.blocks), this.doc.preamble);
      this.code.hidden = false;
      this.el.querySelector<HTMLElement>('.page-paper')!.hidden = true;
    } else {
      // the LaTeX you wrote is read back into the page
      const was = collapse(bodyLatex(this.doc.blocks), this.doc.preamble);
      if (this.code.value !== was) {
        const d = readLatex(`${this.doc.preamble ?? ''}\n\\begin{document}\n${this.code.value}\n\\end{document}`, this.doc.title);
        // what the LaTeX can't say (work on the stage) stays where the same maths still is
        for (const nb of d.blocks) if (nb.k === 'math') { const old = this.doc.blocks.find(o => o.k === 'math' && o.latex === nb.latex && o.work) as MBlock | undefined; if (old) nb.work = old.work; }
        this.doc = { ...this.doc, blocks: d.blocks };
        this.render();
        this.save();
      }
      this.code.hidden = true;
      this.el.querySelector<HTMLElement>('.page-paper')!.hidden = false;
    }
    this.view = v;
    this.el.querySelectorAll<HTMLButtonElement>('.page-view button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
    this.drawTools();
    if (v === 'code') this.code.focus();
  }

  /** LaTeX pasted into a line: read as blocks of the page, after this one */
  private pasteLatex(el: HTMLElement, t: string) {
    const d = readLatex(t.includes('\\begin{document}') ? t : `${this.doc.preamble ?? ''}\n\\begin{document}\n${t}\n\\end{document}`);
    const i = this.index(el) + 1;
    const b = this.blockOf(el)!;
    for (const x of d.blocks) if (b.box && !x.box) x.box = b.box;
    this.doc.blocks.splice(i, 0, ...d.blocks);
    this.render();
    this.save();
    this.focusBlock(i + d.blocks.length - 1, 'end');
  }

  /** a file opens as a document of its own: an Algebrix file with its work (each equation where you
   *  left it), or a .tex as a new document; the page you were on stays as it was */
  private async openFile(file?: File) {
    if (!file) return;
    const text = await file.text();
    let got: DocFile | null = null;
    try { const j = JSON.parse(text); if (j?.algebrix === 1 && j.doc) got = j; } catch { /* LaTeX */ }
    const doc = got ? readDoc(JSON.stringify(got.doc)) : readLatex(text, file.name.replace(/\.(tex|txt)$/i, ''));
    if (got?.work) this.port.restore(got.work); else this.port.fresh();
    this.doc = doc;
    this.render();
    this.flush();
    if (doc.title && doc.title !== 'Untitled') this.port.named(doc.title);
    this.el.querySelector<HTMLElement>('.page-scroll')!.scrollTop = 0;
    (this.el.querySelector('.page-file') as HTMLInputElement).value = '';
  }

  /* ---------- working on maths in Algebrix ---------- */

  private workOn(el: HTMLElement, row = 0) {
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
    this.save();
    this.replaceBlock(el, b);
    this.port.focus(r.work);
  }

  /** a piece of maths in a line of text, worked on: it is worked out under its paragraph */
  private workOnInline(span: HTMLElement) {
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

  private refused(el: HTMLElement, why: string) {
    const t = el.closest<HTMLElement>('.pb') ?? el;
    t.classList.remove('refused'); void t.offsetWidth; t.classList.add('refused');
    t.title = why;
  }

  /** Ctrl+Enter on the stage: back to the page, at this work's lines */
  showWork(work: string): boolean {
    const i = this.doc.blocks.findIndex(b => b.k === 'math' && b.work === work);
    if (i < 0) return false;
    (this.sheet.children[i] as HTMLElement).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    this.focusBlock(i, 'end');
    return true;
  }

  /** y on the stage: the line you are on goes onto the page under the lines before it */
  keep(work: string, first: { latex: string }, path: { latex: string; rule: string }[]) {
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
    }
    const b = this.doc.blocks[i] as MBlock;
    const rows = [b.latex, ...b.lines.map(l => l.latex)];
    let last = workable(rows, rows.length - 1);
    // the steps after the last line the page has: the whole way here, as you would write it on paper
    let j = path.length - 1;
    while (j >= 0 && path[j].latex !== last) j--;
    const next = j >= 0 || last === b.from ? path.slice(j + 1) : path.slice(-1);
    let added = 0;
    for (const line of next) {
      if (line.latex === last || line.latex === b.from) continue;
      // a book writes a line with the same left side as the line above as = the rest
      const at = relAt(line.latex);
      b.lines.push({ latex: at > 0 && lhsOf(line.latex) === lhsOf(last) ? line.latex.slice(at) : line.latex, rule: line.rule });
      last = line.latex;
      added++;
    }
    if (!added && !fresh) return 0;
    this.save();
    let node: HTMLElement;
    if (fresh) { this.render(); node = this.sheet.children[i] as HTMLElement; }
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
    return added + (fresh ? 1 : 0);
  }

  release() {
    (document.activeElement as HTMLElement | null)?.blur();
    this.where = null;
    this.drawTools();
    this.port.release();
  }

  /* ---------- out ---------- */

  latex() { return docLatex(this.doc, tex => collapse(tex, this.doc.preamble)); }

  private fileName() { return (this.doc.title || 'page').replace(/[^\w\- ]+/g, '').trim() || 'page'; }
  private downloadTex() { download(new Blob([this.latex()], { type: 'application/x-tex' }), `${this.fileName()}.tex`); }
  /** the document and its work in one file: open it later (or elsewhere) and every equation is where you left it */
  private downloadDoc() {
    const f: DocFile = { algebrix: 1, doc: this.doc, work: this.port.snapshot() };
    download(new Blob([JSON.stringify(f)], { type: 'application/json' }), `${this.fileName()}.algebrix`);
  }

  /** the browser's print (Save as PDF): only the paper prints, black on white */
  private print() {
    if (this.view === 'code') this.setView('visual');
    document.body.classList.add('printing-page');
    const done = () => { document.body.classList.remove('printing-page'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);
  }
}

/* ---------- helpers ---------- */

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** a run of text with its marks, as the editor shows it */
function marked(r: { s: string; b?: true; i?: true }): Node {
  let n: Node = document.createTextNode(r.s);
  if (r.i) { const e = document.createElement('i'); e.append(n); n = e; }
  if (r.b) { const e = document.createElement('b'); e.append(n); n = e; }
  return n;
}

/** where the first = (or other relation) of a maths field sits from its left edge, if it has one */
function relX(host: HTMLElement): number | null {
  const left = host.getBoundingClientRect().left;
  const root = host.querySelector('.mq-root-block');
  if (!root) return null;
  for (const c of root.children) {
    const t = (c.textContent ?? '').trim();
    if (/^(=|<|>|≤|≥|≠|≈)$/.test(t)) return c.getBoundingClientRect().left - left;
  }
  return null;
}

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
  if (edge === 'start') all.setEnd(r.startContainer, r.startOffset); else all.setStart(r.endContainer, r.endOffset);
  const frag = all.cloneContents();
  return !frag.textContent && !frag.querySelector?.('.pm');
}

function insertAtCaret(node: Node) {
  const s = getSelection()!;
  if (!s.rangeCount) return;
  const r = s.getRangeAt(0);
  r.deleteContents();
  r.insertNode(node);
  r.setStartAfter(node);
  r.collapse(true);
  s.removeAllRanges(); s.addRange(r);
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
function grow(el: HTMLElement | undefined) {
  if (!el) return;
  const h = el.offsetHeight;
  el.animate([{ height: '0px', opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.3,.6,.2,1)' });
}

/** a drawn line shown from its relation on (its left side left out, as under the same left side above) */
const bareClip = (eqX: number, px: number) => `inset(-50% -50% -50% ${Math.max(0, eqX - px * 0.55)}px)`;

/** a line of maths as an equation Algebrix can read: the left side of the line above it when it starts
 *  at =, and the full stop or comma that ends a displayed line in a book left off */
export function workable(rows: string[], k: number): string {
  let latex = rows[k].trim().replace(/(?:\\[,;!: ]|\\quad|\\qquad|~|\s)*[.,;]\s*$/, '').trim();
  if (relAt(latex) === 0) for (let j = k - 1; j >= 0; j--) { const l = lhsOf(rows[j]); if (l) { latex = `${l}${latex}`; break; } }
  return latex;
}
