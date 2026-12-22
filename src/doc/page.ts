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
import { unzip, mainTex, findPicture, ZipFile } from './unzip';
import { pack, unpack, keep, fill } from './pics';
import { Doc, Block, Run, PBlock, MBlock, BoxBlock, ImgBlock, BOXES, blockId, blockOf, readDoc, tidyRuns, docLatex, bodyLatex, boxName, relAt, lhsOf, numbering, newLabel, Numbered, shownLines, PaperClass, DEFAULT_CLASS, refText } from './model';
import { readLatex, collapse } from './latexin';
import { CodeView } from './codeview';
import { WorkPort, PageEvents, Suggestion } from './port';
import { mathField, MathField } from '../ui/mathfield';
import { Paper } from './paper';
import { parse, latex } from './mathed/tree';
import katex from 'katex';

/** what a paper writes upright besides sin, ln, lim…: \det A, \max, \ker T (inf is ∞ when typed, so not here) */
const OPERATORS = 'det dim ker max min gcd lcm deg arg sup hom Pr lg arcsec arccsc arccot sech csch coth';

const STORE = 'algebrix.page';
/** run when the browser has a spare moment (at the latest after wait ms) */
const idle = (f: () => void, wait = 2000) => ('requestIdleCallback' in window ? requestIdleCallback(() => f(), { timeout: wait }) : setTimeout(f, 0));
/** an Algebrix document file: the page and the work behind it, together */
interface DocFile { algebrix: 1; doc: Doc; work?: unknown }
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ICON: Record<string, string> = {
  undo: '<path d="M7 8H13a4 4 0 0 1 0 8H9"/><path d="M9.5 5.5 7 8l2.5 2.5"/>',
  redo: '<path d="M13 8H7a4 4 0 0 0 0 8h4"/><path d="M10.5 5.5 13 8l-2.5 2.5"/>',
  ul: '<circle cx="5" cy="6" r="1.1"/><circle cx="5" cy="10" r="1.1"/><circle cx="5" cy="14" r="1.1"/><path d="M8.5 6H16M8.5 10H16M8.5 14H16"/>',
  ol: '<path d="M4 5h1.2v3M4 8h2.4M4 12.2c.4-.6 2-.7 2 .3 0 .8-2 1.4-2 2.3h2.2"/><path d="M8.5 6H16M8.5 10H16M8.5 14H16"/>',
  link: '<path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-1 1"/><path d="M11.5 8.5a3 3 0 0 0-4.2 0L5 10.8A3 3 0 0 0 9.2 15l1-1"/>',
  pic: '<rect x="3" y="4.5" width="14" height="11" rx="1.5"/><circle cx="7.5" cy="8.5" r="1.3"/><path d="M3.5 14l4-3.5 3 2.5 2.5-2 3.5 3"/>',
  box: '<rect x="3.5" y="4" width="13" height="12" rx="2"/><path d="M6.5 7.5h4"/><path d="M6.5 10.5h7M6.5 13h5"/>',
};
const svg = (k: string) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICON[k]}</svg>`;

/** where the cursor is, for the toolbar and the menus */
type Where = { kind: 'text'; el: HTMLElement } | { kind: 'math'; el: HTMLElement; f: MathField; row: number; inline: boolean } | null;
type Sug = { from: number; to: number; items: Suggestion[]; i: number; f: MathField };
export type Item = { label: string; keys?: string; run: () => void; on?: boolean } | 'sep';

export class Page implements PageEvents {
  doc: Doc;
  readonly el: HTMLElement;
  private sheet: HTMLElement;
  private code: HTMLTextAreaElement;
  private tools: HTMLElement;
  private pop: HTMLElement;
  private titleEl: HTMLInputElement;
  private savedEl: HTMLElement;
  private pageNoEl!: HTMLButtonElement;
  /** inline maths spans and maths rows, and their fields */
  private fields = new Map<HTMLElement, MathField>();
  private stops = new Map<string, () => void>();
  private where: Where = null;
  private sug: Sug | null = null;
  private saveTimer = 0;
  private history: string[] = [];
  private hi = -1;
  /** the paper as pdflatex sets it, written on in place (visual); the blocks editor, which has every
   *  tool (blocks); or its LaTeX (code) */
  view: 'visual' | 'blocks' | 'code' = 'visual';
  private paper!: Paper;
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
        <div class="page-tools"></div><button type="button" class="page-more" title="The other tools" aria-label="The other tools">⋯</button>
      </div>
      <div class="page-scroll"><div class="page-paper"><div class="page-sheet"></div></div><textarea class="page-code" spellcheck="false" hidden></textarea></div>
      <div class="page-at"><button type="button" class="page-no" title="Go to a page" hidden></button><input class="page-go" type="text" inputmode="numeric" aria-label="Go to page" hidden></div>
      <div class="page-pop" hidden></div>
      <input type="file" class="page-pics" accept="image/*" multiple hidden>
      <input type="file" class="page-file" accept=".algebrix,.tex,.txt,.json,.zip,text/x-tex,text/plain,application/zip" hidden>`;
    this.sheet = host.querySelector('.page-sheet')!;
    this.code = host.querySelector('.page-code')!;
    this.codeView = new CodeView(this.code);
    this.tools = host.querySelector('.page-tools')!;
    // narrow, the tools that don't fit are on a second row
    host.querySelector('.page-more')!.addEventListener('mousedown', e => { e.preventDefault(); this.tools.classList.toggle('open'); });
    this.pop = host.querySelector('.page-pop')!;
    this.titleEl = host.querySelector('.page-title')!;
    this.savedEl = host.querySelector('.page-saved')!;
    // the page you are on, of how many: click it and type a page to go there
    this.pageNoEl = host.querySelector('.page-no')!;
    const go = host.querySelector<HTMLInputElement>('.page-go')!;
    this.pageNoEl.addEventListener('click', () => { go.value = String(this.paper.where().at); go.hidden = false; this.pageNoEl.hidden = true; go.focus(); go.select(); });
    const done = () => { go.hidden = true; this.pageNoEl.hidden = false; this.showPageNo(); };
    go.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); const k = parseInt(go.value, 10); if (k > 0) this.paper.goPage(k); done(); this.paper.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); done(); this.paper.focus(); }
    });
    go.addEventListener('blur', () => { if (!go.hidden) done(); });
    this.doc = unpack(this.load());
    void fill(this.doc).then(got => { if (got) this.render(); });
    const paperHost = host.querySelector<HTMLElement>('.page-paper')!;
    paperHost.classList.add('on-paper');
    this.sheet.hidden = true;
    this.paper = new Paper(paperHost, { doc: () => this.doc, changed: step => this.paperChanged(step), moved: () => this.paperMoved(), drawn: () => this.showPageNo(), work: (id, run) => this.workFromPaper(id, run), refer: () => this.openPicker(null), link: href => this.askLink(href), keyFirst: e => !!this.picker && this.pickerKey(e), live: id => this.liveLines.get(id) ?? null, release: () => this.release(), undo: () => this.undo(-1), operators: OPERATORS, check: (a, b, rel) => this.port.check?.(a, b, rel) ?? { k: 'unknown' } });
    // keys typed on the page are the page's: the stage's single-letter moves must not see them
    host.addEventListener('keydown', e => { e.stopPropagation(); this.pageKey(e); });
    host.addEventListener('keyup', e => e.stopPropagation());
    // a save still waiting is written when the window goes (it waits for a pause in the typing)
    window.addEventListener('pagehide', () => { if (this.saveTimer) this.flush(); });
    this.titleEl.addEventListener('input', () => { this.doc.title = this.titleEl.value || 'Untitled'; this.sheet.dataset.title = this.doc.title; this.save(); if (this.titleEl.value.trim()) this.port.named(this.titleEl.value.trim()); });
    this.titleEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); this.focusBlock(0, 'start'); } if (e.key === 'Escape') this.release(); });
    host.querySelectorAll<HTMLButtonElement>('.page-menus button').forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); this.openMenu(b); }));
    host.querySelectorAll<HTMLButtonElement>('.page-view button').forEach(b => b.addEventListener('mousedown', e => { e.preventDefault(); this.setView(b.dataset.v as 'visual' | 'code'); }));
    host.querySelector<HTMLInputElement>('.page-file')!.addEventListener('change', e => this.openFile((e.target as HTMLInputElement).files?.[0]));
    host.querySelector<HTMLInputElement>('.page-pics')!.addEventListener('change', e => { const inp = e.target as HTMLInputElement; void this.addPictures([...inp.files ?? []], this.here()).then(() => { inp.value = ''; }); });
    // pictures pasted or dropped onto the page become figures (dropped on a waiting figure: its picture)
    this.sheet.addEventListener('paste', e => {
      const files = [...e.clipboardData?.files ?? []].filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      void this.addPictures(files, (e.target as HTMLElement).closest('.pb'));
    });
    this.sheet.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
    this.sheet.addEventListener('drop', e => {
      const files = [...e.dataTransfer?.files ?? []].filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      const at = (e.target as HTMLElement).closest('.pb'), b = at ? this.blockOf(at) : undefined;
      void this.addPictures(files, at ?? this.sheet.lastElementChild, b?.k === 'img' && !b.src ? b : undefined);
    });
    // a link opens with Ctrl (or Cmd) held, as in a document editor; a plain click writes in it
    this.sheet.addEventListener('click', e => {
      const a = (e.target as HTMLElement).closest?.('a');
      if (a && (e.ctrlKey || e.metaKey)) { e.preventDefault(); window.open(a.href, '_blank', 'noopener'); }
    });
    this.sheet.addEventListener('focusin', () => this.track());
    this.sheet.addEventListener('focusout', () => requestAnimationFrame(() => { if (!this.sheet.contains(document.activeElement) && !this.tools.contains(document.activeElement)) { if (this.picker) { this.picker = null; this.closePop(); } this.where = null; this.markBox(null); this.drawTools(); } }));
    document.addEventListener('selectionchange', () => { if (this.where?.kind === 'text' && !this.linking) this.drawTools(); });
    document.addEventListener('mousedown', e => { if (!this.pop.hidden && !this.pop.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('.page-menus, .page-tools button.drop')) this.closePop(); });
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
    let pq = 0;
    scroller.addEventListener('scroll', () => { if (!pq) pq = requestAnimationFrame(() => { pq = 0; this.showPageNo(); }); }, { passive: true });
  }

  /* ---------- storage and history ---------- */

  private load(key = this.key): string | null { try { return localStorage.getItem(key); } catch { return null; } }
  /** the page changed since its LaTeX was last written out */
  private codeStale = true;
  private save() {
    this.codeStale = true;
    clearTimeout(this.saveTimer);
    this.savedEl.textContent = 'Saving…';
    // written in a pause, not between two keys: a long book is megabytes of text to write
    this.saveTimer = window.setTimeout(() => idle(() => { if (this.saveTimer) this.flush(); }), 700);
  }
  /** write the document now */
  private flush() {
    clearTimeout(this.saveTimer); this.saveTimer = 0;
    void keep(this.doc);
    const s = pack(this.doc);
    try { localStorage.setItem(this.key, s); this.savedEl.textContent = 'Saved'; } catch { this.savedEl.textContent = this.doc.blocks.some(b => b.k === 'img' && b.src) ? 'Not saved: storage is full (pictures take room). Save as an Algebrix file' : 'Not saved (storage is off)'; }
    this.remember(s);
  }

  /** the page of another work (key is where it is stored): this one is saved, that one opens, with
   *  its own undo. A work that has no page yet takes the page written before any work existed */
  use(key: string) {
    if (key === this.key) return;
    if (this.saveTimer) this.flush();
    const there = this.load(key);
    if (!there && this.key === STORE) { try { localStorage.removeItem(STORE); } catch { /* fine */ } }
    else { this.doc = unpack(there); void fill(this.doc).then(got => { if (got) this.render(); }); }
    this.key = key;
    this.history = []; this.hi = -1;
    try { localStorage.setItem(key, pack(this.doc)); } catch { /* this session only */ }
    this.remember();
    this.render();
    this.el.querySelector<HTMLElement>('.page-scroll')!.scrollTop = 0;
    this.drawTools();
  }
  /** a step for Ctrl+Z: the page as it is now, if it changed */
  private remember(s = pack(this.doc)) {
    // (pictures as keys; the steps kept to about 60 MB of text: a long book keeps fewer of them)
    if (this.history[this.hi] === s) return;
    this.history = this.history.slice(0, this.hi + 1);
    this.history.push(s);
    let size = this.history.reduce((a, h) => a + h.length, 0);
    while (this.history.length > 200 || (this.history.length > 2 && size > 60e6)) size -= this.history.shift()!.length;
    this.hi = this.history.length - 1;
  }
  undo(dir: -1 | 1 = -1) {
    clearTimeout(this.saveTimer); this.saveTimer = 0;
    this.remember();
    const to = this.hi + dir;
    if (to < 0 || to >= this.history.length) return;
    this.hi = to;
    this.doc = unpack(this.history[to]);
    try { localStorage.setItem(this.key, this.history[to]); } catch { /* the page lives this session */ }
    this.render();
    if (this.view === 'visual') return this.paper.focus();
    this.focusBlock(this.doc.blocks.length - 1, 'end');
  }

  /** the line each worked-on line of maths is on now on the stage (the paper draws it under the kept ones) */
  private liveLines = new Map<string, { latex: string; rule: string } | null>();
  private liveDraw = 0;

  /** the toolbar follows the paper's caret, drawn again only when what it shows would change */
  private toolsKey = '';
  private paperMoved() {
    const b = this.paperBlock(), m = this.paper.marks();
    const pm = this.paper.maths;
    const key = (pm ? 'M' : 'W') + (b ? `${this.paper.picked ? 'P' : ''}${b.k === 'math' ? b.show + String(b.num) : ''}${b.id}${b.k}${b.k === 'h' ? b.level : ''}${b.list}${b.box}${m.b}${m.i}${m.href}${this.hi}` : '');
    if (key !== this.toolsKey) { this.toolsKey = key; this.drawTools(); }
  }
  private paperBlock(): Block | undefined { return this.view === 'visual' ? blockOf(this.doc, (this.paper.picked ?? this.paper.pos?.id)) : undefined; }
  /** a derivation picked on the paper: its block in the blocks behind the paper (drawn again first) */
  private pickedEl(): HTMLElement | null {
    const id = this.view === 'visual' ? this.paper.picked : null;
    if (!id) return null;
    // only that block is built behind the paper: drawing the whole paper again would also rebuild the
    // toolbar under the click that asked for it
    this.sheetFor(id);
    return this.sheet.querySelector<HTMLElement>(`.pb[data-id="${id}"]`);
  }

  /** a key on the paper changed the document: saved (and a step for undo), the title in the bar */
  private paperChanged(step = false) {
    requestAnimationFrame(() => this.showPageNo());
    const t = this.doc.title === 'Untitled' ? '' : this.doc.title;
    if (this.titleEl.value !== t) { this.titleEl.value = t; if (t.trim()) this.port.named(t.trim()); }
    this.save();
    // a word written, a line split, a guess flipped: a step for Ctrl+Z (after this key is drawn)
    if (step) idle(() => this.remember(), 150);
  }

  /* ---------- drawing the blocks ---------- */

  render() {
    this.codeStale = true;
    for (const s of this.stops.values()) s();
    this.stops.clear();
    this.fields.clear();
    this.titleEl.value = this.doc.title === 'Untitled' ? '' : this.doc.title;
    this.sheet.dataset.title = this.doc.title;
    // the blocks editor is built only while it is shown: on the paper a long book would build ten
    // thousand hidden blocks (and their maths fields) for every change
    if (this.view === 'blocks') this.buildSheet();
    else { this.sheetFor(); this.nums = numbering(this.doc.blocks, this.doc.preamble); }
    this.paper?.draw();
    if (this.pageNoEl) this.showPageNo();
  }

  private sheetStale = false;
  /** the LaTeX the code view was opened with (unchanged: nothing is read again) */
  private codeWas = '';
  private codeView!: CodeView;
  private buildSheet() {
    this.sheet.replaceChildren(...this.doc.blocks.map(b => this.blockEl(b)));
    this.sheetStale = false;
    this.decorate();
  }
  /** behind the paper, the one block Algebrix works on as the blocks editor draws it (the others stand
   *  as empty places, so positions still count): never ten thousand maths fields for one line */
  private sheetFor(id?: string) {
    if (this.view === 'blocks' && !this.sheetStale) return;
    // (and the lines tied to work on the stage, which Algebrix keeps drawing)
    const full = (b: Block) => b.id === id || (b.k === 'math' && !!b.work);
    if (!this.doc.blocks.some(full)) { this.sheet.replaceChildren(); this.sheetStale = true; return; }
    this.sheet.replaceChildren(...this.doc.blocks.map(b => {
      if (full(b)) return this.blockEl(b);
      const el = document.createElement('div'); el.className = 'pb'; el.dataset.id = b.id; return el;
    }));
    this.sheetStale = true;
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
    this.fitPaper(true);
    this.drawTools();
  }

  /** "Page 12 of 588" in the bar, for the paper (the page in the middle of the view) */
  private pageNoWas = '';
  private showPageNo() {
    const { at, of } = this.view === 'visual' ? this.paper.where() : { at: 0, of: 0 };
    const t = of > 1 ? `Page ${at} of ${of}` : '';
    if (t === this.pageNoWas) return;
    this.pageNoWas = t;
    this.pageNoEl.textContent = t;
    this.pageNoEl.hidden = !t;
  }

  private fitW = -1;
  private fitPaper(force = false) {
    const scroller = this.el.querySelector<HTMLElement>('.page-scroll')!, paper = this.el.querySelector<HTMLElement>('.page-paper')!;
    // (the column grows taller as pages are set: only a change of width can change the fit, and measuring
    // the paper again lays out every page of a long book)
    const cw = scroller.clientWidth;
    if (!force && cw === this.fitW) return;
    this.fitW = cw;
    // what you are looking at stays where it is when the paper's scale changes (the page widens as you
    // click into it): the caret, or the middle of the view, at the same place on screen
    const was = parseFloat(paper.style.zoom) || 1, sr = scroller.getBoundingClientRect(), cr = this.view === 'visual' ? this.paper.caretRect() : null;
    const ay = cr && cr.top >= sr.top && cr.bottom <= sr.bottom ? cr.top - sr.top : scroller.clientHeight / 2;
    const at = (scroller.scrollTop + ay) / was;
    paper.style.zoom = '';
    if (!this.zoom) {
      const room = scroller.clientWidth - 32, w = paper.offsetWidth;
      if (w > room && room > 0) paper.style.zoom = String(room / w);
      const now = parseFloat(paper.style.zoom) || 1;
      if (Math.abs(now - was) > 1e-3) scroller.scrollTop = at * now - ay;
      return;
    }
    const over = scroller.scrollWidth - scroller.clientWidth;
    if (over > 0) scroller.scrollLeft = over / 2;
  }

  /** boxes drawn round their blocks, numbers on boxes, numbered lines, figures and lists, and every
   *  reference showing the number of what it names */
  private decorate() {
    let li = 0, lastList: string | undefined;
    const nums = this.nums = numbering(this.doc.blocks, this.doc.preamble);
    const els = [...this.sheet.children] as HTMLElement[];
    const heads = new Map(this.doc.blocks.filter(b => b.k === 'box').map(b => [b.id, b]));
    els.forEach((el, i) => {
      const b = this.doc.blocks[i];
      if (!b) return;
      const next = this.doc.blocks[i + 1];
      el.classList.toggle('inbox', !!b.box);
      el.classList.toggle('box-last', !!b.box && next?.box !== b.box);
      el.dataset.kind = b.box ? (heads.get(b.box) as BoxBlock | undefined)?.kind ?? '' : '';
      el.classList.toggle('ul', b.list === 'ul');
      el.classList.toggle('ol', b.list === 'ol');
      const listKey = b.list ? `${b.list}|${b.box ?? ''}` : undefined;
      if (b.list === 'ol') { li = listKey === lastList ? li + 1 : 1; el.dataset.n = b.label ?? `${li}.`; } else delete el.dataset.n;
      lastList = listKey;
      if (b.k === 'box') el.dataset.head = nums.get('#' + b.id)?.text ?? boxName(b.kind);
      if (b.k === 'math') { const t = nums.get('#' + b.id)?.text; if (t) el.dataset.num = t; else delete el.dataset.num; }
      if (b.k === 'img') el.querySelector<HTMLElement>('.pcap')!.dataset.head = nums.get('#' + b.id)?.text ?? 'Figure';
    });
    this.sheet.querySelectorAll<HTMLElement>('.pref').forEach(r => this.drawRef(r));
  }
  /** what each label is called now (decorate keeps it) */
  private nums = new Map<string, Numbered>();

  /** a reference shows the number of what it names, or ?? (as LaTeX does) when that is gone */
  private drawRef(r: HTMLElement) {
    const n = this.nums.get(r.dataset.to ?? '');
    r.textContent = n ? refText(n.text, r.dataset.bare === '1') : '(??)';
    r.classList.toggle('missing', !n);
    r.title = n ? 'Click to go there' : `Nothing is labelled ${r.dataset.to} any more`;
  }

  private refEl(to: string, bare?: boolean): HTMLElement {
    const r = document.createElement('span');
    if (bare) r.dataset.bare = '1';
    r.className = 'pref';
    r.contentEditable = 'false';
    r.dataset.to = to;
    r.addEventListener('mousedown', e => { e.preventDefault(); this.goTo(to); });
    this.drawRef(r);
    return r;
  }

  /** words, links, maths and references, as the editor shows them */
  private fillRuns(el: HTMLElement, runs: Run[]) {
    for (const r of runs) el.append(this.runEl(r));
  }
  private runEl(r: Run): Node {
    return r.t === 'math' ? this.inlineMath(r.latex) : r.t === 'ref' ? this.refEl(r.to, r.bare) : r.t === 'note' ? noteEl(r) : marked(r);
  }

  /** Click on a reference: the page goes to what it names, which lights up for a moment */
  private goTo(label: string) {
    const n = this.nums.get(label);
    const el = n && this.sheet.querySelector<HTMLElement>(`.pb[data-id="${n.id}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.animate([{ backgroundColor: 'var(--sel-fill)' }, { backgroundColor: 'transparent' }], { duration: 1200, easing: 'cubic-bezier(.3,.6,.2,1)' });
  }

  private blockEl(b: Block): HTMLElement {
    if (b.k === 'math') return this.mathBlockEl(b);
    if (b.k === 'img') return this.figureEl(b);
    const el = document.createElement(b.k === 'h' ? ((b.level ?? 1) > 1 ? 'h3' : 'h2') : 'div');
    el.className = `pb ${b.k === 'box' ? 'box-head' : b.k}`;
    el.dataset.id = b.id;
    if (b.k === 'h') el.textContent = b.text;
    else if (b.k === 'box') el.textContent = b.title;
    else this.fillRuns(el, b.runs);
    this.editable(el, b);
    return el;
  }

  /** a line you write in: its keys, reading it back as you type, and what a paste brings */
  private editable(el: HTMLElement, b: Block) {
    el.contentEditable = 'true';
    el.spellcheck = false;
    el.addEventListener('keydown', e => this.textKey(e, el));
    el.addEventListener('input', () => this.readBlock(el));
    el.addEventListener('beforeinput', e => {
      // pasted text comes in as plain text (LaTeX in it is read as LaTeX), so the page keeps its look
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') {
        const t = e.dataTransfer?.getData('text/plain');
        if (t == null) return;
        e.preventDefault();
        // a web address pasted over words makes them a link
        const sel = getSelection();
        if (/^https?:\/\/\S+$/.test(t.trim()) && sel && !sel.isCollapsed) { document.execCommand('createLink', false, t.trim()); return this.readBlock(el); }
        if (/\\(?:begin|section|\[)|\$\$/.test(t) && b.k === 'p') return this.pasteLatex(el, t);
        if (/\$[^$]+\$/.test(t) && b.k === 'p') {
          for (const r of readLatex(t).blocks.flatMap(x => (x.k === 'p' ? x.runs : []))) insertAtCaret(this.runEl(r));
          return this.readBlock(el);
        }
        document.execCommand('insertText', false, t.replace(/\n+/g, ' '));
      }
    });
  }

  /** a figure: the picture (or, from a .tex, where it goes), a handle to size it, and its caption */
  private figureEl(b: ImgBlock): HTMLElement {
    const el = document.createElement('div');
    el.className = 'pb img';
    el.dataset.id = b.id;
    const frame = document.createElement('div');
    frame.className = 'pimg';
    frame.style.width = `${b.w * 100}%`;
    if (b.src && !b.src.startsWith("pic:")) {
      const img = document.createElement('img');
      img.src = b.src;
      img.alt = b.file;
      img.draggable = false;
      frame.append(img);
    } else {
      const ph = document.createElement('div');
      ph.className = 'pimg-missing';
      ph.textContent = `${b.file}: drop the picture here`;
      frame.append(ph);
    }
    const grip = document.createElement('span');
    grip.className = 'pimg-grip';
    grip.title = 'Drag to size it';
    frame.append(grip);
    grip.addEventListener('pointerdown', e => this.sizeFigure(e, el, frame, b));
    frame.addEventListener('mousedown', e => { if (e.target !== grip) { e.preventDefault(); this.focusCaption(el, 'start'); } });
    const cap = document.createElement('div');
    cap.className = 'pcap';
    this.fillRuns(cap, b.caption);
    this.editable(cap, b);
    el.append(frame, cap);
    return el;
  }

  private focusCaption(el: HTMLElement, where: 'start' | 'end') {
    const cap = el.querySelector<HTMLElement>('.pcap');
    if (!cap) return;
    cap.focus();
    caretTo(cap, where);
  }

  /** dragging a picture's corner: its width as a share of the line, in steps of 5%, both sides moving
   *  together since it is centred */
  private sizeFigure(e: PointerEvent, el: HTMLElement, frame: HTMLElement, b: ImgBlock) {
    e.preventDefault();
    const grip = e.target as HTMLElement;
    grip.setPointerCapture(e.pointerId);
    const line = el.getBoundingClientRect();
    const mid = line.left + line.width / 2;
    const move = (ev: PointerEvent) => {
      const w = Math.max(0.1, Math.min(1, Math.round((2 * Math.abs(ev.clientX - mid) / line.width) * 20) / 20));
      if (w === b.w) return;
      b.w = w; delete b.opts;
      frame.style.width = `${w * 100}%`;
      this.drawTools();
    };
    const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); this.save(); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
  }

  /** an inline piece of maths in a line of text: a live field the text flows around */
  private inlineMath(latex: string): HTMLElement {
    const span = document.createElement('span');
    span.className = 'pm';
    span.contentEditable = 'false';
    const host = document.createElement('span');
    span.append(host);
    const f = mathField(host, { onKey: e => this.mathKey(e, span, f, -1), operators: OPERATORS });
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
        // the paper draws the same line, set as TeX sets it
        const same = cur.latex === last || cur.latex === b.from;
        this.liveLines.set(b.id, same ? null : cur);
        if (this.view === 'visual' && !this.liveDraw) this.liveDraw = requestAnimationFrame(() => { this.liveDraw = 0; this.paper.draw(); });
      }));
    }
    this.markShown(el, b);
    requestAnimationFrame(() => this.alignRows(el));
    return el;
  }

  /** the lines the paper leaves out (Key, Final, or hidden by hand) stay here, faint, so you can
   *  bring them back; print and LaTeX leave them out */
  private markShown(el: HTMLElement, b: MBlock) {
    const shown = new Set(shownLines(b));
    [...el.querySelectorAll<HTMLElement>(':scope > .pl:not(.live)')].forEach((r, i) => {
      const off = i > 0 && !shown.has(i - 1);
      r.classList.toggle('off', off);
      r.title = off ? (b.lines[i - 1]?.hide ? 'Hidden from the paper: Show line in the toolbar brings it back' : `Left out in ${b.show === 'final' ? 'Final line' : 'Key steps'}`) : '';
    });
    if (b.show === 'final') el.dataset.show = 'final'; else if (b.show === 'key') el.dataset.show = 'key'; else delete el.dataset.show;
  }

  /** which steps of this derivation the paper shows */
  private setShowOnPaper(show: 'all' | 'key' | 'final') {
    const el = this.pickedEl();
    if (!el) return;
    this.setShow(el, show);
    this.remember();
    this.paper.draw();
  }

  private setShow(el: HTMLElement, show: 'all' | 'key' | 'final') {
    const b = this.blockOf(el);
    if (b?.k !== 'math') return;
    if (show === 'all') delete b.show; else b.show = show;
    this.markShown(el, b);
    this.alignRows(el);
    this.save();
    this.drawTools();
  }

  /** one line of a derivation out of the paper, or back in */
  private toggleLine(el: HTMLElement, row: number) {
    const b = this.blockOf(el);
    if (b?.k !== 'math' || row < 1 || !b.lines[row - 1]) return;
    const l = b.lines[row - 1];
    if (row === b.lines.length) return this.refused(el, 'The last line is where the work got to: it always shows. Undo on the stage or delete it to take it away.');
    if (l.hide) delete l.hide; else l.hide = true;
    this.markShown(el, b);
    this.save();
    this.drawTools();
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
    const f = mathField(host, { onKey: e => this.mathKey(e, row, f, i), placeholder: i ? '' : 'maths', operators: OPERATORS });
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
    return pb ? blockOf(this.doc, pb.dataset.id) : undefined;
  }

  private readBlock(el: HTMLElement) {
    const b = this.blockOf(el);
    if (!b) return;
    if (b.k === 'h') b.text = el.textContent ?? '';
    else if (b.k === 'box') b.title = el.textContent ?? '';
    else if (b.k === 'p') b.runs = this.readRuns(el);
    else if (b.k === 'img') b.caption = this.readRuns(el.closest('.pb')!.querySelector<HTMLElement>('.pcap')!);
    this.save();
  }

  private readRuns(el: HTMLElement): Run[] {
    const runs: Run[] = [];
    const walk = (node: Node, marks: { b?: true; i?: true; u?: true; href?: string }) => node.childNodes.forEach(n => {
      // the editor writes a space at the end of a line as a no-break space: it is a space
      if (n.nodeType === Node.TEXT_NODE) runs.push({ t: 'text', s: (n.textContent ?? '').replace(/\u00a0/g, ' '), ...marks });
      else if (n instanceof HTMLElement && n.classList.contains('pm')) runs.push({ t: 'math', latex: this.fields.get(n)?.latex() ?? '' });
      else if (n instanceof HTMLElement && n.classList.contains('pref')) runs.push({ t: 'ref', to: n.dataset.to ?? '', ...(n.dataset.bare ? { bare: true as const } : {}) });
      else if (n instanceof HTMLElement && n.classList.contains('pnote')) runs.push(JSON.parse(n.dataset.note ?? '{"t":"note","runs":[]}'));
      else if (n instanceof HTMLElement && n.tagName !== 'BR') {
        const bold = /^(B|STRONG)$/.test(n.tagName) || /bold|[6-9]00/.test(n.style.fontWeight);
        const ital = /^(I|EM)$/.test(n.tagName) || n.style.fontStyle === 'italic';
        const und = n.tagName === 'U' || /underline/.test(n.style.textDecoration);
        const href = n.tagName === 'A' ? n.getAttribute('href') ?? undefined : undefined;
        walk(n, { ...marks, ...(bold ? { b: true as const } : {}), ...(ital ? { i: true as const } : {}), ...(und ? { u: true as const } : {}), ...(href ? { href } : {}) });
      }
    });
    walk(el, {});
    return tidyRuns(runs);
  }

  /* ---------- moving between blocks ---------- */

  private index(el: Element) { return [...this.sheet.children].indexOf(el.closest('.pb')!); }

  focusBlock(i: number, where: 'start' | 'end') {
    if (this.view === 'visual') return this.paper.focusBlock(i, where);
    const el = this.sheet.children[Math.max(0, Math.min(i, this.sheet.children.length - 1))] as HTMLElement | undefined;
    if (!el) return;
    if (el.classList.contains('math')) {
      const rows = [...el.querySelectorAll<HTMLElement>(':scope > .pl:not(.live)')];
      const f = this.fields.get(rows[where === 'start' ? 0 : rows.length - 1]);
      if (f) { f.focus(); f.caretAt(where === 'start' ? 0 : f.latex().length); }
      return;
    }
    if (el.classList.contains('img')) return this.focusCaption(el, where);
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
    if (this.picker && this.pickerKey(e)) return;
    if (e.key === 'Escape') { e.preventDefault(); return this.release(); }
    if (e.key === '@' && (b.k === 'p' || b.k === 'img')) { e.preventDefault(); return this.openPicker(el); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && (b.k === 'p' || b.k === 'img')) { e.preventDefault(); return this.askLink(); }
    if (b.k === 'img') {
      // a caption: Enter writes on after the figure; Backspace in an empty one takes the figure away (Ctrl+Z brings it back)
      if (e.key === 'Enter') { e.preventDefault(); return void this.insertAfter(el.closest('.pb'), this.next(b, false)); }
      if (e.key === 'Backspace' && !el.textContent && !el.querySelector('.pm, .pref')) { e.preventDefault(); const i = this.index(el); this.removeBlock(el.closest('.pb') as HTMLElement); this.focusBlock(Math.max(0, i - 1), 'end'); return; }
    }
    if (e.key === '$' && (b.k === 'p' || b.k === 'img')) {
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
      // (a last line that is only the = Enter put there counts as empty: Enter twice leaves the maths)
      if (/^\s*(?:=|<|>|\\(?:le|ge|leq|geq|ne|neq))?\s*$/.test(latex) && k === rows.length - 1 && k > 0) { b.lines.pop(); el.remove(); this.fields.delete(el); this.save(); this.insertAfter(block, this.next(b)); return true; }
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
    else this.where = { kind: 'text', el: pb.classList.contains('img') ? pb.querySelector<HTMLElement>('.pcap')! : pb };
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
    this.tools.innerHTML = this.toolsHtml();
    this.tools.querySelectorAll<HTMLButtonElement>('button').forEach(x => x.addEventListener('mousedown', ev => { ev.preventDefault(); this.toolClick(x); }));
    const inp = this.tools.querySelector<HTMLInputElement>('.link-in');
    inp?.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); this.applyLink(inp.value); } if (e.key === 'Escape') { e.preventDefault(); const onPaper = this.linking === 'paper'; this.linking = null; if (onPaper) this.paper.focus(); else this.where?.el.focus(); this.drawTools(); } });
  }
  private toolsHtml(): string {
    const w = this.where;
    const btn = (key: string, label: string, title: string, on = false, off = false) => `<button type="button" data-k="${key}" title="${esc(title)}"${on ? ' class="on"' : ''}${off ? ' disabled' : ''}>${label}</button>`;
    const sep = '<i></i>';
    let h = btn('undo', svg('undo'), 'Undo (Ctrl+Z)', false, this.hi <= 0) + btn('redo', svg('redo'), 'Redo (Ctrl+Y)', false, this.hi >= this.history.length - 1) + sep
      + `<button type="button" class="drop" data-k="zoom" title="Zoom">${this.zoom ? `${Math.round(this.zoom * 100)}%` : 'Fit'}<span class="caret">▾</span></button>` + sep;
    const pm = this.view === 'visual' ? this.paper.maths : null;
    if (pm) {
      // writing maths on the paper: the mode, then the maths buttons (the word menu floats above the formula)
      const k = (t: string) => katex.renderToString(t.replace(/\{\}/g, '{\\square}').replace(/\[\]/g, '[\\square]'), { throwOnError: false, output: 'html', strict: 'ignore' });
      h += '<span class="mode maths" title="Writing maths: ` goes back to words"><i></i>Maths</span>' + sep;
      const mb = (t: string, look: string, title: string) => `<button type="button" data-mk="${esc(t)}" title="${esc(title)}">${look}</button>`;
      h += mb('/', k('\\frac{a}{b}'), 'Fraction: /') + mb('^', k('x^2'), 'Power: ^') + mb('_', k('x_1'), 'Subscript: _') + mb('\\sqrt{}', k('\\sqrt{x}'), 'Root: sqrt') + sep
        + mb('\\int_{}^{}', k('\\int'), 'Integral: int') + mb('\\sum_{}^{}', k('\\sum'), 'Sum: sum') + mb('\\lim_{}', k('\\lim'), 'Limit: lim') + mb('\\left( \\right)', k('()'), 'Brackets that grow: \\left(') + sep
        + mb('\\begin{pmatrix} & \\\\ & \\end{pmatrix}', k('\\begin{smallmatrix}a&b\\\\c&d\\end{smallmatrix}'), 'Matrix: matrix') + mb('\\begin{cases} & \\\\ & \\end{cases}', k('\\{'), 'Cases: cases') + mb('\\text{}', 'text', 'Words in the maths: text')
        + '<span class="hint"><kbd>`</kbd> words</span>';
    } else if (this.view === 'code') {
      h += '<span class="tip">The page as LaTeX. Edit it here; Visual reads it back.</span>';
    } else if (this.linking) {
      h += `<input class="link-in" placeholder="Paste or type a link, ↵" spellcheck="false">` + btn('link-ok', 'Apply', 'Make it a link (Enter)') + btn('link-off', 'Remove', 'No link');
    } else if (!w && this.view === 'visual' && this.paperBlock()?.k === 'math') {
      const mb = this.paperBlock() as MBlock;
      h += `<button type="button" class="drop" data-k="steps" title="Which steps the paper shows">${mb.show === 'final' ? 'Final line' : mb.show === 'key' ? 'Key steps' : 'All steps'}<span class="caret">▾</span></button>`
        + btn('num', '(1)', mb.num ? 'Numbered: references can name it (click to take the number off)' : 'Number this line, so the text can refer to it', !!mb.num)
        + sep + btn('work', `${mb.work && this.port.has(mb.work) ? 'To its work' : 'Work on it'} <kbd>Ctrl</kbd><kbd>↵</kbd>`, 'Pick this maths up onto the stage and work on it. Back here: Ctrl+Enter on the stage');
    } else if (w?.kind === 'math') {
      if (this.sug) h += this.sug.items.map((s, i) => `<button type="button" class="sug${i === this.sug!.i ? ' on' : ''}" data-s="${i}" title="↓ ↑ pick, Tab takes it"><b>${esc(s.look)}</b><span>${esc(s.name)}</span></button>`).join('');
      else h += btn('/', 'a/b', 'Fraction: /') + btn('^', '<em>x</em>²', 'Power: ^') + btn('_', '<em>x</em>₁', 'Subscript: _') + btn('sqrt', '√', 'Root: sqrt') + btn('int', '∫', 'Integral: int') + btn('sum', 'Σ', 'Sum: sum') + btn('lim', 'lim', 'Limit: lim') + btn('pd', '∂', 'Partial: ∂/∂x');
      const mb = w.inline ? undefined : this.blockOf(w.el) as MBlock | undefined;
      if (mb) h += sep + btn('num', '(1)', mb.num ? 'Numbered: references can name it (click to take the number off)' : 'Number this line, so the text can refer to it (@ in a line does it too)', !!mb.num);
      if (mb?.lines.length) {
        const r = w.row, l = mb.lines[r - 1];
        h += `<button type="button" class="drop" data-k="steps" title="Which steps the paper shows">${mb.show === 'final' ? 'Final line' : mb.show === 'key' ? 'Key steps' : 'All steps'}<span class="caret">▾</span></button>`;
        if (l && r < mb.lines.length) h += btn('hide', l.hide ? 'Show line' : 'Hide line', l.hide ? 'Put this line back on the paper' : 'Leave this line off the paper (it stays here, faint)', !!l.hide);
      }
      const linked = !!mb?.work;
      h += sep + btn('work', `${linked ? 'To its work' : 'Work on it'} <kbd>Ctrl</kbd><kbd>↵</kbd>`, 'Pick this maths up onto the stage and work on it. Back here: Ctrl+Enter on the stage');
    } else {
      const onPaper = this.view === 'visual', b = w ? this.blockOf(w.el) : this.paperBlock();
      if (b?.k === 'img') {
        h += `<button type="button" class="drop" data-k="width" title="Its width on the line (or drag its corner)">Width ${Math.round(b.w * 100)}%<span class="caret">▾</span></button>`
          + btn('repic', b.src ? 'Replace picture' : 'Add the picture', 'Choose a picture file') + sep
          + btn('$', '<em>x</em>', 'Maths in the caption ($)') + btn('@', '@ Refer', 'Refer to an equation, theorem or figure (@)') + btn('k', 'Link', 'Link (Ctrl+K)');
        return h;
      }
      const inLink = onPaper ? !!this.paper.marks().href : !!(getSelection()?.anchorNode?.parentElement?.closest('a'));
      const style = b?.k === 'h' ? (b.level === 2 ? 'Heading 2' : 'Heading 1') : b?.k === 'box' ? `${boxName(b.kind)} title` : 'Normal text';
      const m = onPaper ? this.paper.marks() : null;
      const bold = m ? m.b : w ? document.queryCommandState('bold') : false, ital = m ? m.i : w ? document.queryCommandState('italic') : false;
      const under = m ? m.u : w ? document.queryCommandState('underline') : false;
      if (onPaper && !w) h += '<span class="mode" title="Writing words: ` switches to maths"><i></i>Words</span>' + sep;
      h += `<button type="button" class="drop" data-k="style" title="Text style">${esc(style)}<span class="caret">▾</span></button>` + sep
        + btn('b', '<b>B</b>', 'Bold (Ctrl+B)', bold, b?.k !== 'p') + btn('i', '<em class="it">I</em>', 'Italic (Ctrl+I)', ital, b?.k !== 'p') + btn('u', '<u class="un">U</u>', 'Underline (Ctrl+U)', under, b?.k !== 'p') + sep
        + btn('$', '<em>x</em>', 'Maths in the line ($)', false, b?.k !== 'p') + btn('$$', '<em>x</em>=', 'A line of maths ($$)') + sep
        + btn('ul', svg('ul'), 'Bulleted list (- and a space)', b?.list === 'ul') + btn('ol', svg('ol'), 'Numbered list (1. and a space)', b?.list === 'ol') + sep
        + `<button type="button" class="drop" data-k="boxes" title="Theorem, definition, example…">${svg('box')}<span>${b?.box ? esc(boxName((blockOf(this.doc, b.box) as BoxBlock).kind)) : 'Box'}</span><span class="caret">▾</span></button>` + sep
        + btn('@', '@', 'Refer to an equation, theorem or figure (@)', false, b?.k !== 'p') + btn('k', svg('link'), inLink ? 'Change the link (Ctrl+K)' : 'Link (Ctrl+K)', inLink, b?.k !== 'p') + btn('pic', svg('pic'), 'Insert a picture (or paste or drop one)');
    }
    return h;
  }

  private toolClick(x: HTMLButtonElement) {
    const w = this.where;
    if (x.dataset.chip) return this.paper.mathTake(Number(x.dataset.chip));
    if (x.dataset.mk) return this.paper.mathInsert(x.dataset.mk);
    if (x.dataset.s) return this.takeSuggestion(Number(x.dataset.s));
    const k = x.dataset.k!;
    if (k === 'undo') return this.undo(-1);
    if (k === 'redo') return this.undo(1);
    if (k === 'style') return this.openPop(x, [
      { label: 'Normal text', run: () => this.setStyle('p') }, { label: 'Heading 1', keys: '#', run: () => this.setStyle('h1') }, { label: 'Heading 2', keys: '##', run: () => this.setStyle('h2') }]);
    if (k === 'boxes') return this.openPop(x, this.boxItems());
    if (k === 'zoom') return this.openPop(x, this.zoomItems());
    if (k === 'link-ok') return this.applyLink(this.tools.querySelector<HTMLInputElement>('.link-in')?.value ?? '');
    if (k === 'link-off') return this.applyLink(null);
    if (k === 'pic') return this.el.querySelector<HTMLInputElement>('.page-pics')!.click();
    if (k === 'width' && w?.kind === 'text') { const b = this.blockOf(w.el) as ImgBlock; return this.openPop(x, [0.25, 0.4, 0.5, 0.6, 0.75, 1].map(z => ({ label: `${z * 100}%`, on: b.w === z, run: () => { b.w = z; (w.el.closest('.pb')!.querySelector('.pimg') as HTMLElement).style.width = `${z * 100}%`; this.save(); this.drawTools(); } }))); }
    if (k === 'repic' && w?.kind === 'text') {
      const b = this.blockOf(w.el) as ImgBlock, inp = this.el.querySelector<HTMLInputElement>('.page-pics')!;
      const once = async () => { inp.removeEventListener('change', once, true); const f = inp.files?.[0]; if (f) { b.src = ''; await this.addPictures([f], null, b); } };
      inp.addEventListener('change', once, true);
      return inp.click();
    }
    if ((k === '@' || k === 'k') && this.view === 'visual') { this.paper.focus(); return k === '@' ? this.openPicker(null) : this.paper.askLink(); }
    if (k === '@' && w?.kind === 'text') { w.el.focus(); return this.openPicker(w.el); }
    if (k === 'k') { this.where?.el.focus(); return this.askLink(); }
    if (k === 'num' && w?.kind === 'math') return this.toggleNumber(w.el);
    const pe = !w && (k === 'steps' || k === 'num' || k === 'work') ? this.pickedEl() : null;
    if (pe) {
      const b = this.blockOf(pe) as MBlock;
      if (k === 'work') { this.paper.pick(null); return this.workOn(pe); }
      if (k === 'num') { this.toggleNumber(pe); this.remember(); this.paper.draw(); return; }
      return this.openPop(x, [{ label: 'All steps', on: !b.show, run: () => this.setShowOnPaper('all') }, { label: 'Key steps (no tidying)', on: b.show === 'key', run: () => this.setShowOnPaper('key') }, { label: 'Final line', on: b.show === 'final', run: () => this.setShowOnPaper('final') }]);
    }
    if (k === 'steps' && w?.kind === 'math') { const el = w.el.closest<HTMLElement>('.pb')!, b = this.blockOf(el) as MBlock; return this.openPop(x, [{ label: 'All steps', on: !b.show, run: () => this.setShow(el, 'all') }, { label: 'Key steps (no tidying)', on: b.show === 'key', run: () => this.setShow(el, 'key') }, { label: 'Final line', on: b.show === 'final', run: () => this.setShow(el, 'final') }]); }
    if (k === 'hide' && w?.kind === 'math') return this.toggleLine(w.el.closest<HTMLElement>('.pb')!, w.row);
    if (w?.kind === 'math') {
      if (k === 'work') return w.inline ? this.workOnInline(w.el) : this.workOn(w.el.closest<HTMLElement>('.pb')!, w.row);
      w.f.focus();
      w.f.typeText(k === 'pd' ? '∂/∂x(' : k === 'lim' ? 'lim ' : k);
      return;
    }
    if ((k === 'b' || k === 'i' || k === 'u') && this.view === 'visual') return this.paper.command(k);
    if (k === 'b' || k === 'i' || k === 'u') { if (w?.kind === 'text') { w.el.focus(); document.execCommand(k === 'b' ? 'bold' : k === 'i' ? 'italic' : 'underline'); this.readBlock(w.el); this.drawTools(); } return; }
    if (k === '$') return this.insertInline();
    if (k === '$$') return this.insertMathLine();
    if (k === 'ul' || k === 'ol') return this.toggleList(k);
  }

  private zoomItems(): Item[] {
    return [{ label: 'Fit to width', run: () => this.setZoom(0), on: !this.zoom }, 'sep', ...[0.75, 1, 1.25, 1.5].map(z => ({ label: `${z * 100}%`, run: () => this.setZoom(z), on: this.zoom === z }))];
  }

  private boxItems(): Item[] {
    const w = this.where, b = w ? this.blockOf(w.el) : this.paperBlock();
    return [...BOXES.map(x => ({ label: x.name, run: () => this.insertBox(x.kind) })), ...(b?.box ? ['sep' as const, { label: 'Leave the box', run: () => this.leaveBox() }] : [])];
  }

  /** where the menus put a new block: after the block being written in (on the paper, the caret's) */
  private here(): Element | null {
    return this.where?.el ?? this.sheet.lastElementChild;
  }
  /** where the caret is, as a place in the document's blocks (the paper's caret, or the blocks editor's) */
  private hereAt(): number {
    if (this.view === 'visual') { const id = this.paper.pos?.id, i = id ? this.doc.blocks.findIndex(b => b.id === id) : -1; return i < 0 ? this.doc.blocks.length - 1 : i; }
    const at = this.here()?.closest('.pb');
    return at ? this.index(at) : this.doc.blocks.length - 1;
  }

  private setStyle(s: 'p' | 'h1' | 'h2') {
    if (this.view === 'visual') return this.paper.command(s);
    const w = this.where;
    if (w?.kind !== 'text') return;
    const b = this.blockOf(w.el)!;
    const text = w.el.textContent ?? '';
    const common = { id: b.id, ...(b.box ? { box: b.box } : {}) };
    if (s === 'p') this.replaceBlock(w.el, b.k === 'p' ? b : { ...common, k: 'p', runs: text ? [{ t: 'text', s: text }] : [] });
    else this.replaceBlock(w.el, { ...common, k: 'h', text: b.k === 'p' ? text : (b as { text?: string; title?: string }).text ?? (b as BoxBlock).title ?? '', ...(s === 'h2' ? { level: 2 as const } : {}) });
  }

  private toggleList(kind: 'ul' | 'ol') {
    if (this.view === 'visual') return this.paper.command(kind);
    const w = this.where;
    if (w?.kind !== 'text') return;
    const b = this.blockOf(w.el)!;
    if (b.k === 'box') return;
    this.replaceBlock(w.el, { ...b, list: b.list === kind ? undefined : kind, label: undefined } as Block);
  }

  private insertInline() {
    if (this.view === 'visual') return this.paper.command('inline');
    const w = this.where;
    if (w?.kind !== 'text') return;
    w.el.focus();
    const span = this.inlineMath('');
    insertAtCaret(span);
    this.readBlock(w.el);
    this.fields.get(span)!.focus();
  }

  private insertMathLine() {
    if (this.view === 'visual') return this.paper.command('line');
    const at = this.where ? this.where.el.closest('.pb') : this.sheet.lastElementChild;
    const b = at ? this.blockOf(at) : undefined;
    this.insertAfter(at, { id: blockId(), k: 'math', latex: '', lines: [], ...(b?.box ? { box: b.box } : {}) });
  }

  /** a matrix or cases where the cursor is in maths (else on a new line of maths): & is the next cell, Enter a row */
  private insertGrid(env: string) {
    if (this.view === 'visual') return this.paper.command(`grid:${env}`);
    if (this.where?.kind !== 'math') this.insertMathLine();
    const w = this.where;
    if (w?.kind !== 'math') return;
    const at = w.f.before().length;
    w.f.splice(at, at, `\\begin{${env}}$\\end{${env}}`);
    w.f.focus();
  }

  /** a box (Theorem, Definition…) after where you are: its title, then a line inside it */
  private insertBox(kind: string) {
    const h = this.hereAt(), cur = this.doc.blocks[h];
    const id = blockId();
    // an empty line becomes the box's first line; otherwise the box goes after it
    const empty = cur?.k === 'p' && !cur.runs.length && !cur.box;
    const head: BoxBlock = { id, k: 'box', kind, title: '', box: id };
    const body: PBlock = { id: blockId(), k: 'p', runs: [], box: id };
    const i = cur ? h + (empty ? 0 : 1) : this.doc.blocks.length;
    this.doc.blocks.splice(i, empty ? 1 : 0, head, body);
    this.render();
    if (this.view === 'blocks') grow(this.sheet.children[i] as HTMLElement);
    this.focusBlock(i, 'start');
    this.save();
  }

  private leaveBox() {
    if (this.view === 'visual') {
      const b = blockOf(this.doc, this.paper.pos?.id);
      if (!b?.box || b.k === 'box') return;
      delete b.box;
      this.save(); this.remember(); this.render(); return this.paper.focus();
    }
    const w = this.where;
    if (w?.kind !== 'text') return;
    const b = this.blockOf(w.el)!;
    if (!b.box || b.k === 'box') return;
    this.replaceBlock(w.el, { ...b, box: undefined } as Block);
  }

  /** the menus over the page, by name (Ctrl K on the stage lists File and View too) */
  menus(): Record<string, Item[]> {
    return {
      File: [
        { label: 'New document', run: () => { this.port.fresh(); this.focusBlock(0, 'start'); } },
        { label: 'Your documents…', keys: 'w', run: () => this.port.library() },
        { label: 'Open a file (.algebrix, .tex or Overleaf .zip)…', run: () => this.el.querySelector<HTMLInputElement>('.page-file')!.click() },
        'sep',
        { label: 'Save as an Algebrix file', run: () => this.downloadDoc() },
        { label: 'Download as .tex', run: () => this.downloadTex() },
        { label: 'Download for Overleaf (.zip, with pictures)', run: () => this.downloadZip() },
        { label: 'Print, or save as PDF', keys: 'Ctrl+P', run: () => this.print() },
      ],
      Edit: [
        { label: 'Undo', keys: 'Ctrl+Z', run: () => this.undo(-1) },
        { label: 'Redo', keys: 'Ctrl+Y', run: () => this.undo(1) },
      ],
      View: [
        { label: 'Paper', run: () => this.setView('visual'), on: this.view === 'visual' },
        { label: 'Blocks (every tool)', run: () => this.setView('blocks'), on: this.view === 'blocks' },
        { label: 'LaTeX code', run: () => this.setView('code'), on: this.view === 'code' },
        'sep', ...this.zoomItems(),
      ],
      Insert: [
        { label: 'Maths in the line', keys: '$', run: () => this.insertInline() },
        { label: 'Line of maths', keys: '$$', run: () => this.insertMathLine() },
        { label: 'Matrix', keys: '& cell, Enter row', run: () => this.insertGrid('bmatrix') },
        { label: 'Cases', run: () => this.insertGrid('cases') },
        { label: 'Diagram (arrows between objects)', keys: 'Alt+arrows draw', run: () => this.insertGrid('tikzcd') },
        'sep',
        { label: 'Picture…', keys: 'paste or drop', run: () => this.el.querySelector<HTMLInputElement>('.page-pics')!.click() },
        { label: 'Reference to…', keys: '@', run: () => { if (this.view === 'visual') { this.paper.focus(); return this.openPicker(null); } if (this.where?.kind === 'text') { this.where.el.focus(); this.openPicker(this.where.el); } } },
        { label: 'Link', keys: 'Ctrl+K', run: () => { if (this.view === 'visual') { this.paper.focus(); return this.paper.askLink(); } this.where?.el.focus(); this.askLink(); } },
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
        { label: 'Bold', keys: 'Ctrl+B', run: () => { if (this.view === 'visual') return this.paper.command('b'); if (this.where?.kind === 'text') { this.where.el.focus(); document.execCommand('bold'); this.readBlock(this.where.el); } } },
        { label: 'Italic', keys: 'Ctrl+I', run: () => { if (this.view === 'visual') return this.paper.command('i'); if (this.where?.kind === 'text') { this.where.el.focus(); document.execCommand('italic'); this.readBlock(this.where.el); } } },
        'sep',
        { label: 'Leave the box', run: () => this.leaveBox() },
        'sep',
        ...([['article', 'Article (Overleaf’s default)'], ['amsart', 'AMS article (amsart)']] as const).map(([cls, label]) => ({ label, run: () => this.setPaper({ ...this.paperClass(), cls }), on: this.paperClass().cls === cls })),
        ...([10, 11, 12] as const).map(pt => ({ label: `${pt}pt`, run: () => this.setPaper({ ...this.paperClass(), pt }), on: this.paperClass().pt === pt })),
      ],
      Help: [
        { label: '$ maths in a line, $$ a line of maths', run: () => {} },
        { label: 'Enter in maths: the next line, lined up', run: () => {} },
        { label: 'Ctrl+Enter: work on it on the stage', run: () => {} },
        { label: 'On the stage, y keeps the line here', run: () => {} },
        { label: 'Esc: keys back to the stage', run: () => {} },
      ],
    };
  }

  private openMenu(b: HTMLButtonElement) {
    const m = b.dataset.m!;
    if (this.pop.dataset.m === m && !this.pop.hidden) return this.closePop();
    this.openPop(b, this.menus()[m]);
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
    // (skill motion: a popover grows from its trigger, ease-out, from .96 not 0)
    p.style.transformOrigin = 'top left';
    p.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'cubic-bezier(.23,1,.32,1)' });
  }

  private closePop() {
    this.pop.hidden = true;
    delete this.pop.dataset.m;
    this.el.querySelectorAll('.page-menus button.on').forEach(b => b.classList.remove('on'));
  }

  /* ---------- references, links, figures ---------- */

  /** the @ picker: what is open, where the reference goes, what you typed to narrow it */
  private picker: { at: Range; el: HTMLElement | null; i: number; q: string; items: { to: string | null; id: string; kind: 'eq' | 'box' | 'fig'; num: string; text: string; latex?: string }[] } | null = null;

  /** @ in a line: every line of maths, theorem-like box and figure, to refer to */
  /** the picker at the caret: in a block (el), or on the paper (null) */
  private openPicker(el: HTMLElement | null) {
    const s = getSelection();
    let at: Range;
    if (el) { if (!s?.rangeCount) return; at = s.getRangeAt(0).cloneRange(); } else { at = document.createRange(); at.selectNode(this.paper.caret); }
    const items: NonNullable<Page['picker']>['items'] = [];
    for (const b of this.doc.blocks) {
      const n = this.nums.get('#' + b.id);
      if (b.k === 'math' && b.latex.trim()) items.push({ to: b.label ?? null, id: b.id, kind: 'eq', num: n?.text ?? '', text: b.latex, latex: b.latex });
      else if (b.k === 'box' && n) items.push({ to: b.label ?? null, id: b.id, kind: 'box', num: n.text, text: b.title || this.firstWords(b.id) });
      else if (b.k === 'img') items.push({ to: b.label ?? null, id: b.id, kind: 'fig', num: n?.text ?? 'Figure', text: b.caption.map(r => (r.t === 'text' ? r.s : r.t === 'math' ? r.latex : '')).join('') || b.file });
    }
    this.picker = { at, el, i: 0, q: '', items };
    this.drawPicker();
  }

  private firstWords(box: string) {
    const p = this.doc.blocks.find(b => b.box === box && b.k === 'p') as PBlock | undefined;
    return (p?.runs ?? []).map(r => (r.t === 'text' ? r.s : '…')).join('').slice(0, 60);
  }

  private pickerItems() {
    const P = this.picker!, q = P.q.toLowerCase();
    // what you might type for each: its number, its words, and the short names LaTeX writers use
    const also = { eq: 'equation eq', box: 'thm', fig: 'fig' };
    return q ? P.items.filter(x => `${x.num} ${x.text} ${x.to ?? ''} ${also[x.kind]}`.toLowerCase().includes(q)) : P.items;
  }

  private drawPicker() {
    const P = this.picker;
    if (!P) return;
    const list = this.pickerItems();
    P.i = Math.max(0, Math.min(P.i, list.length - 1));
    const p = this.pop;
    p.innerHTML = `<div class="ref-q">${P.q ? `Refer to <b>${esc(P.q)}</b>` : 'Refer to… <span>type to narrow, ↵ picks</span>'}</div>`;
    if (!list.length) p.insertAdjacentHTML('beforeend', `<div class="ref-none">${P.items.length ? 'Nothing matches.' : 'Nothing to refer to yet: a line of maths ($$), a theorem or a figure.'}</div>`);
    list.forEach((x, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `ref-item${i === P.i ? ' on' : ''}`;
      const num = document.createElement('span');
      num.className = 'ref-num';
      num.textContent = x.num || 'gets a number';
      const look = document.createElement('span');
      look.className = 'ref-look';
      const drawn = x.latex ? this.port.draw(x.latex, 15) : null;
      if (drawn) look.append(drawn.el); else look.textContent = x.text;
      row.append(num, look);
      row.addEventListener('mousedown', ev => { ev.preventDefault(); P.i = i; this.pick(); });
      p.append(row);
    });
    if (p.hidden) {
      p.hidden = false;
      const r = P.at.getBoundingClientRect(), host = this.el.getBoundingClientRect();
      p.style.left = `${Math.max(6, Math.min(r.left - host.left, host.width - 320))}px`;
      p.style.top = `${r.bottom - host.top + 6}px`;
      // (skill motion: a popover grows from its trigger, ease-out, from .96 not 0)
    p.style.transformOrigin = 'top left';
    p.animate([{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 150, easing: 'cubic-bezier(.23,1,.32,1)' });
    }
    p.querySelector('.ref-item.on')?.scrollIntoView({ block: 'nearest' });
  }

  /** keys while the picker is open: ↑ ↓ choose, ↵ or Tab picks, letters narrow it, Esc leaves it */
  private pickerKey(e: KeyboardEvent): boolean {
    const P = this.picker!;
    const list = this.pickerItems();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); P.i = (P.i + (e.key === 'ArrowDown' ? 1 : -1) + Math.max(1, list.length)) % Math.max(1, list.length); this.drawPicker(); return true; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (list.length) this.pick(); else this.closePicker(); return true; }
    if (e.key === 'Escape') { e.preventDefault(); this.closePicker(); return true; }
    if (e.key === 'Backspace') { e.preventDefault(); if (P.q) { P.q = P.q.slice(0, -1); this.drawPicker(); } else this.closePicker(); return true; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); P.q += e.key; P.i = 0; this.drawPicker(); return true; }
    this.closePicker();
    return false;
  }

  private closePicker() {
    if (!this.picker) return;
    const { el, at } = this.picker;
    this.picker = null;
    this.closePop();
    if (!el) return this.paper.focus();
    el.focus();
    const s = getSelection()!;
    s.removeAllRanges(); s.addRange(at);
  }

  /** the reference goes in; what it names gets a label (and, a line of maths, its number) if it has none */
  private pick() {
    const P = this.picker!;
    const x = this.pickerItems()[P.i];
    if (!x) return;
    const b = this.doc.blocks.find(y => y.id === x.id) as MBlock | BoxBlock | ImgBlock;
    if (!b.label) b.label = newLabel(this.doc.blocks, x.kind === 'eq' ? 'eq' : x.kind === 'fig' ? 'fig' : 'thm');
    if (b.k === 'math') b.num = true;
    const { el, at } = P;
    this.picker = null;
    this.closePop();
    if (!el) { this.paper.refer(b.label); this.render(); return this.paper.focus(); }
    el.focus();
    const s = getSelection()!;
    s.removeAllRanges(); s.addRange(at);
    insertAtCaret(this.refEl(b.label));
    insertAtCaret(document.createTextNode('\u00a0'));
    this.readBlock(el);
    this.decorate();
  }

  /** a line of maths numbered, or not: references to it keep it numbered */
  private toggleNumber(el: HTMLElement) {
    const b = this.blockOf(el);
    if (b?.k !== 'math') return;
    if (b.num) {
      const used = !!b.label && this.doc.blocks.some(x => (x.k === 'p' ? x.runs : x.k === 'img' ? x.caption : []).some(r => r.t === 'ref' && r.to === b.label));
      if (used) { this.refused(el, 'Something refers to this line, so it keeps its number. Take the reference out first.'); return; }
      delete b.num;
    } else {
      b.num = true;
      if (!b.label) b.label = newLabel(this.doc.blocks, 'eq');
    }
    this.decorate();
    this.save();
    this.drawTools();
  }

  /** Ctrl+K: the toolbar asks for the address (it never covers the page) */
  private linking: Range | 'paper' | null = null;
  /** the address asked for in the toolbar; on the paper (href given) the paper says what it links */
  private askLink(href?: string) {
    const s = getSelection();
    if (href !== undefined) this.linking = 'paper';
    else {
      if (!s?.rangeCount || this.where?.kind !== 'text') return;
      this.linking = s.getRangeAt(0).cloneRange();
    }
    this.drawTools();
    const inp = this.tools.querySelector<HTMLInputElement>('.link-in');
    const a = href !== undefined ? null : (s!.anchorNode as HTMLElement | null)?.parentElement?.closest('a');
    if (inp) { inp.value = href ?? a?.getAttribute('href') ?? ''; inp.focus(); inp.select(); }
  }
  private applyLink(url: string | null) {
    const r = this.linking, w = this.where;
    this.linking = null;
    url = url?.trim() ?? '';
    if (url && !/^[a-z]+:/i.test(url)) url = `https://${url}`;
    if (r === 'paper') { this.paper.link(url || null); return this.drawTools(); }
    if (!r || w?.kind !== 'text') return this.drawTools();
    w.el.focus();
    const s = getSelection()!;
    s.removeAllRanges(); s.addRange(r);
    if (url) {
      if (s.isCollapsed) insertAtCaret(marked({ s: url.replace(/^https?:\/\//, ''), href: url }));
      else document.execCommand('createLink', false, url);
    } else document.execCommand('unlink');
    this.readBlock(w.el);
    this.drawTools();
  }

  /** pictures (from a file, a paste or a drop) become figures after the line given, or fill a
   *  figure that is waiting for its picture */
  private async addPictures(files: File[], after: Element | null, into?: ImgBlock) {
    for (const f of files.filter(f => f.type.startsWith('image/'))) {
      const src = await shrink(f);
      if (into && !into.src) { into.src = src; this.replaceBlock(this.sheet.querySelector<HTMLElement>(`.pb[data-id="${into.id}"]`)!, into); into = undefined; continue; }
      const used = new Set(this.doc.blocks.map(b => (b.k === 'img' ? b.file : '')));
      const ext = src.startsWith('data:image/png') ? 'png' : 'jpg';
      let base = f.name.replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'figure', file = `${base}.${ext}`;
      for (let k = 2; used.has(file); k++) file = `${base}-${k}.${ext}`;
      if (this.view !== 'blocks') {
        // on the paper: after the caret's block, in the document (no blocks editor to go through)
        const i = this.hereAt(), ab = this.doc.blocks[i];
        this.doc.blocks.splice(i + 1, 0, { id: blockId(), k: 'img', src, file, w: 0.6, caption: [], ...(ab?.box ? { box: ab.box } : {}) });
        this.render(); this.save();
        continue;
      }
      const at = after?.closest('.pb') ?? null, ab = at ? this.blockOf(at) : undefined;
      const b: ImgBlock = { id: blockId(), k: 'img', src, file, w: 0.6, caption: [], ...(ab?.box ? { box: ab.box } : {}) };
      after = this.insertAfter(at, b);
    }
  }

  /** an Overleaf project downloaded as a .zip: its main .tex (with the files it \inputs) as a new
   *  document, and each picture it shows found in the zip by the name the file gives it */
  private async openZip(file: File) {
    this.savedEl.textContent = 'Opening the zip…';
    let files: ZipFile[];
    try { files = await unzip(await file.arrayBuffer()); } catch { this.savedEl.textContent = 'That zip could not be read'; return; }
    const m = mainTex(files);
    if (!m) { this.savedEl.textContent = 'No .tex with \\documentclass in that zip'; return; }
    const doc = readLatex(m.tex, file.name.replace(/\.zip$/i, ''));
    const paths = [...(doc.preamble ?? '').matchAll(/\\graphicspath\s*\{((?:\s*\{[^}]*\})+)\s*\}/g)].flatMap(x => [...x[1].matchAll(/\{([^}]*)\}/g)].map(y => y[1]));
    const pics = doc.blocks.filter((b): b is ImgBlock => b.k === 'img');
    let n = 0;
    for (const b of pics) {
      this.savedEl.textContent = `Pictures ${++n} of ${pics.length}…`;
      const f = findPicture(files, b.file, m.dir, paths);
      if (!f) continue;
      const ext = f.name.split('.').pop()!.toLowerCase(), type = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'svg' ? 'image/svg+xml' : `image/${ext}`;
      const got = await shrink(new File([f.data as Uint8Array<ArrayBuffer>], f.name, { type }), true);
      b.src = got.src;
      if (got.ar) b.ar = got.ar;
      // (made a JPEG: the file says so, so the zip that goes back to Overleaf compiles)
      if (got.src.startsWith('data:image/jpeg') && /\.png$/i.test(b.file)) b.file = b.file.replace(/\.png$/i, '.jpg');
    }
    this.port.fresh();
    this.doc = doc;
    this.render();
    this.flush();
    if (doc.title && doc.title !== 'Untitled') this.port.named(doc.title);
    this.el.querySelector<HTMLElement>('.page-scroll')!.scrollTop = 0;
    (this.el.querySelector('.page-file') as HTMLInputElement).value = '';
  }

  /** the page as Overleaf takes it: main.tex and every picture beside it, in one .zip */
  private downloadZip() {
    const files: { name: string; data: Uint8Array }[] = [{ name: 'main.tex', data: new TextEncoder().encode(this.latex()) }];
    // (a picture named without its extension, as \includegraphics{octants} allows, goes in with it)
    for (const b of this.doc.blocks) if (b.k === 'img' && b.src.startsWith('data:')) files.push({ name: /\.\w{2,4}$/.test(b.file) ? b.file : `${b.file}.${b.src.startsWith('data:image/png') ? 'png' : 'jpg'}`, data: Uint8Array.from(atob(b.src.split(',')[1]), c => c.charCodeAt(0)) });
    download(new Blob([zip(files) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `${this.fileName()}.zip`);
  }

  /* ---------- the paper's class and size ---------- */

  private paperClass(): PaperClass { return this.doc.paper ?? DEFAULT_CLASS; }
  /** the paper set in another class or size; a file's own preamble says the same in its \documentclass */
  private setPaper(c: PaperClass) {
    this.doc.paper = c;
    if (this.doc.preamble) this.doc.preamble = this.doc.preamble.replace(/\\documentclass(?:\[([^\]]*)\])?\{[^}]*\}/, (_, o: string | undefined) => {
      const opts = (o ?? '').split(',').map(x => x.trim()).filter(x => x && !/^\d+pt$/.test(x));
      if (c.pt !== 10) opts.unshift(`${c.pt}pt`);
      return `\\documentclass${opts.length ? `[${opts.join(',')}]` : ''}{${c.cls}}`;
    });
    this.render();
    this.save();
    if (this.view === 'visual') this.paper.focus();
  }

  /* ---------- views: the paper, or its LaTeX ---------- */

  setView(v: 'visual' | 'blocks' | 'code') {
    if (v === this.view) return;
    let same = false;
    this.sheet.hidden = v !== 'blocks';
    this.paper.el.hidden = v !== 'visual';
    this.el.querySelector('.page-paper')!.classList.toggle('on-paper', v === 'visual');
    if (v === 'code') {
      // (the same text is not put in again: a book's LaTeX is laid out once, and its undo kept)
      const tex = this.codeStale || this.code.value !== this.codeWas ? collapse(bodyLatex(this.doc.blocks, this.doc.preamble), this.doc.preamble) : this.codeWas;
      this.codeStale = false;
      if (this.code.value !== tex || !this.codeView.ready) this.codeView.set(tex);
      this.codeWas = tex;
      this.codeView.hidden = false;
      this.el.querySelector<HTMLElement>('.page-paper')!.hidden = true;
      // (the caret's paragraph on the paper: its line in the LaTeX)
      const line = this.lineOf(this.paper.pos?.id ?? null, tex);
      requestAnimationFrame(() => (line >= 0 ? this.codeView.goLine(line) : this.code.focus({ preventScroll: true })));
    } else if (this.view === 'code') {
      // the LaTeX you wrote is read back into the page
      if (this.code.value !== this.codeWas) {
        const d = readLatex(`${this.doc.preamble ?? ''}\n\\begin{document}\n${this.code.value}\n\\end{document}`, this.doc.title);
        // what the LaTeX can't say (work on the stage) stays where the same maths still is
        for (const nb of d.blocks) if (nb.k === 'math') { const old = this.doc.blocks.find(o => o.k === 'math' && o.latex === nb.latex && o.work) as MBlock | undefined; if (old) nb.work = old.work; }
        this.doc = { ...this.doc, blocks: keepSame(this.doc.blocks, d.blocks) };
        this.save();
      } else same = v === 'visual';
      // (the LaTeX line the caret was on: that paragraph on the paper)
      this.backTo = this.blockAtLine(this.codeView.caretLine(), this.code.value);
      this.codeView.hidden = true;
      this.el.querySelector<HTMLElement>('.page-paper')!.hidden = false;
    }
    this.view = v;
    this.el.querySelectorAll<HTMLButtonElement>('.page-view button').forEach(b => b.classList.toggle('on', b.dataset.v === (v === 'blocks' ? 'visual' : v)));
    this.drawTools();
    this.fitPaper(true);
    this.showPageNo();
    if (v === 'visual' && this.backTo) { const id = this.backTo; this.backTo = null; requestAnimationFrame(() => this.paper.showBlock(id)); }
    // (the page set once, after it is shown: set while hidden it had no width, and every page was
    // drawn again at the wrong size and then again at the right one)
    else if (!same) this.render();
  }

  private backTo: string | null = null;
  /** the line (from 0) where a block's LaTeX starts in the view's text, or -1 */
  private lineOf(id: string | null, tex: string): number {
    const b = id ? this.doc.blocks.find(x => x.id === id) : undefined;
    if (!b) return -1;
    const probe = this.probe(b);
    if (!probe) return -1;
    const at = tex.indexOf(probe);
    return at < 0 ? -1 : tex.slice(0, at).split('\n').length - 1;
  }
  /** a piece of a block's LaTeX to find it by: its first words or its formula */
  private probe(b: Block): string {
    const one = collapse(bodyLatex([b], this.doc.preamble), this.doc.preamble).split('\n').map(l => l.trim()).find(l => l.length > 3 && !/^\\(?:begin|end)\{/.test(l)) ?? '';
    return one.slice(0, 48);
  }
  /** the block whose LaTeX holds a line of the view (the nearest before it) */
  private blockAtLine(line: number, tex: string): string | null {
    const lines = tex.split('\n');
    const upto = lines.slice(0, line + 1).join('\n').length;
    let best: string | null = null, bestAt = -1;
    for (const b of this.doc.blocks) {
      if (b.k === 'box') continue;
      const p = this.probe(b);
      if (!p) continue;
      const at = tex.lastIndexOf(p, upto);
      if (at > bestAt) { bestAt = at; best = b.id; }
    }
    return best;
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
    if (/\.zip$/i.test(file.name) || file.type === 'application/zip') return this.openZip(file);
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
    this.writeOn();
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

  /** Ctrl+Enter on the paper: a line of maths is worked on in place; a formula in a sentence is
   *  worked out on a line of its own under its paragraph (the same as the blocks editor does) */
  private workFromPaper(id: string, run: number) {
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
  private writeOn() {
    const last = this.doc.blocks[this.doc.blocks.length - 1];
    if (last && last.k !== 'p' && last.k !== 'h') this.doc.blocks.push({ id: blockId(), k: 'p', runs: [], ...(last.box ? { box: last.box } : {}) });
  }

  private refused(el: HTMLElement, why: string) {
    const t = el.closest<HTMLElement>('.pb') ?? el;
    t.classList.remove('refused'); void t.offsetWidth; t.classList.add('refused');
    t.title = why;
    this.note(why);
  }

  /** a short word in the bar, where Saved shows, for a few seconds: why something didn't happen */
  private noteTimer = 0;
  private note(why: string) {
    clearTimeout(this.noteTimer);
    this.savedEl.textContent = why;
    this.savedEl.classList.add('why');
    this.noteTimer = window.setTimeout(() => { this.savedEl.classList.remove('why'); this.savedEl.textContent = 'Saved'; }, 4500);
  }

  /** Ctrl+Enter on the stage: back to the page, at this work's lines */
  showWork(work: string): boolean {
    const i = this.doc.blocks.findIndex(b => b.k === 'math' && b.work === work);
    if (i < 0) return false;
    if (this.view === 'blocks') (this.sheet.children[i] as HTMLElement).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    this.focusBlock(i, 'end');
    return true;
  }

  /** y on the stage: the line you are on goes onto the page under the lines before it */
  keep(work: string, first: { latex: string }, path: { latex: string; rule: string; minor?: boolean }[]) {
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
      b.lines.push({ latex: at > 0 && lhsOf(line.latex) === lhsOf(last) ? line.latex.slice(at) : line.latex, rule: line.rule, ...(line.minor ? { minor: true as const } : {}) });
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
    if (this.view === 'visual') { this.paper.draw(); this.paper.show(b.id); }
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
  /** a formula through the maths tree, as typing or pasting it on the paper keeps it (scripts/fidelity.mjs) */
  mathTree(s: string) { return latex(parse(s)); }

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
function marked(r: { s: string; b?: true; i?: true; u?: true; href?: string }): Node {
  let n: Node = document.createTextNode(r.s);
  if (r.u) { const e = document.createElement('u'); e.append(n); n = e; }
  if (r.i) { const e = document.createElement('i'); e.append(n); n = e; }
  if (r.b) { const e = document.createElement('b'); e.append(n); n = e; }
  if (r.href) { const e = document.createElement('a'); e.href = r.href; e.title = `${r.href}  (Ctrl+click opens it)`; e.append(n); n = e; }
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

/** a picture made small enough to keep in the page: at most 1600px wide, PNG kept for drawings */
async function shrink(f: File): Promise<string>;
async function shrink(f: File, shape: true): Promise<{ src: string; ar?: number }>;
/** a picture as a data URL, at most 1600 px across (shape: and its height over its width). A large
 *  PNG from a zip of many becomes a JPEG on white, as it prints, so a book's figures fit in storage */
async function shrink(f: File, shape?: true): Promise<string | { src: string; ar?: number }> {
  const url = await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(f); });
  const img = new Image();
  await new Promise(ok => { img.onload = ok; img.onerror = ok; img.src = url; });
  const ar = img.naturalWidth ? img.naturalHeight / img.naturalWidth : undefined;
  const out = (src: string) => (shape ? { src, ...(ar ? { ar } : {}) } : src);
  const max = 1600;
  if (!img.naturalWidth || (img.naturalWidth <= max && f.size < (shape ? 300_000 : 600_000))) return out(url);
  const k = Math.min(1, max / img.naturalWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d')!;
  if (shape) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0, c.width, c.height);
  return out(f.type === 'image/png' && !shape ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88));
}

/** a .zip of files as they are (stored, not compressed): what Overleaf's upload takes */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (d: Uint8Array) => { let c = 0xffffffff; for (const x of d) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let off = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), c = crc(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint32(14, c, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, name.length, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, c, true); cd.setUint32(20, f.data.length, true); cd.setUint32(24, f.data.length, true); cd.setUint16(28, name.length, true); cd.setUint32(42, off, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    central.push(new Uint8Array(cd.buffer), name);
    off += 30 + name.length + f.data.length;
  }
  const size = central.reduce((n, x) => n + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of all) { out.set(x, at); at += x.length; }
  return out;
}

/** a footnote in the editor: its mark, its words on hover; kept whole (its runs ride along as data) */
function noteEl(r: Extract<Run, { t: 'note' }>): HTMLElement {
  const el = document.createElement('sup');
  el.className = 'pnote';
  el.contentEditable = 'false';
  el.dataset.note = JSON.stringify(r);
  el.textContent = '*';
  el.title = r.runs.map(x => (x.t === 'text' ? x.s : x.t === 'math' ? `$${x.latex}$` : '')).join('');
  return el;
}

/** a document read again from its LaTeX: the blocks that came back the same before and after the
 *  change are the blocks the page had (their ids, so what was set for them is set again at once) */
function keepSame(old: Block[], now: Block[]): Block[] {
  // (the same but for ids: a box's blocks name their head by an id that is new on every read)
  const key = (a: Block) => { const { id: _a, box: ba, ...x } = a; void _a; return (ba ? 'B' : '') + JSON.stringify(x); };
  const ko = old.map(key), kn = now.map(key);
  // (boxes name their blocks by the head's id: a kept head's blocks keep its id)
  let i = 0, j = 0;
  while (i < old.length && i < now.length && ko[i] === kn[i]) i++;
  while (j < old.length - i && j < now.length - i && ko[old.length - 1 - j] === kn[now.length - 1 - j]) j++;
  // between them (edits in several places): each new block takes the next old one that says the same, in order
  const match = new Map<number, number>(), left = new Map<string, number[]>();
  for (let k = i; k < old.length - j; k++) (left.get(ko[k]) ?? left.set(ko[k], []).get(ko[k])!).push(k);
  let last = i - 1;
  for (let k = i; k < now.length - j; k++) {
    const q = left.get(kn[k]);
    while (q?.length && q[0] <= last) q.shift();
    if (q?.length) { last = q.shift()!; match.set(k, last); }
  }
  const ids = new Map<string, string>();
  const out = now.map((b, k) => {
    const o = k < i ? old[k] : k >= now.length - j ? old[old.length - (now.length - k)] : match.has(k) ? old[match.get(k)!] : null;
    if (o) { if (b.id !== o.id) ids.set(b.id, o.id); return o; }
    return b;
  });
  // each block in the box its new reading puts it in, by the id that head has now
  const heads = new Set(out.filter(b => b.k === 'box').map(b => b.id));
  return out.map((b, k) => {
    const want = now[k].box === undefined ? undefined : ids.get(now[k].box!) ?? now[k].box;
    if (b.box === want || (want && !heads.has(want))) return b;
    return { ...b, box: want } as Block;
  });
}
