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
import { pack, unpack, keep, fill } from './pics';
import { Doc, Block, Run, PBlock, MBlock, BoxBlock, ImgBlock, blockId, blockOf, readDoc, tidyRuns, docLatex, bodyLatex, boxName, relAt, lhsOf, numbering, Numbered, shownLines, PaperClass, DEFAULT_CLASS, refText } from './model';
import { readLatex, collapse, refront, withFront } from './latexin';
import { plainWords, rewritten } from './front';
import { CodeView } from './codeview';
import { WorkPort, WorkLine, PageEvents } from './port';
import { mathField, MathField } from '../ui/mathfield';
import { Paper } from './paper';
import { parse, latex } from './mathed/tree';
import * as barPart from './pagebar';
import * as refsPart from './pagerefs';
import * as workPart from './pagework';
import { keepSame, nameHtml, caretAtEdge, marked, STORE, idle, caretTo, Where, relX, asRow, lastLine, DocFile, mathBeside, Sug, bareClip, insertAtCaret, OPERATORS, noteEl, caretAfterChild, grow, download } from './pagetools';
import { motion } from './papertools';
import { ms } from '../ui/prefs';

/** where a tour's page is kept while it lasts */
const LENT = STORE + '.lent';

export class Page implements PageEvents {
  doc: Doc;
  readonly el: HTMLElement;
  sheet: HTMLElement;
  private code: HTMLTextAreaElement;
  tools: HTMLElement;
  pop: HTMLElement;
  private titleEl: HTMLInputElement;
  savedEl: HTMLElement;
  private pageNoEl!: HTMLButtonElement;
  /** inline maths spans and maths rows, and their fields */
  fields = new Map<HTMLElement, MathField>();
  stops = new Map<string, () => void>();
  where: Where = null;
  sug: Sug | null = null;
  private saveTimer = 0;
  history: string[] = [];
  hi = -1;
  /** the paper as pdflatex sets it, written on in place (visual); the blocks editor, which has every
   *  tool (blocks); or its LaTeX (code) */
  view: 'visual' | 'blocks' | 'code' = 'visual';
  paper!: Paper;
  /** the block you last wrote in: where a line from the stage lands */
  lastAt = '';
  /** where this document is stored. STORE itself is a page with no work yet (and the one page of v82):
   *  the first work it meets takes it */
  private key = STORE;

  constructor(host: HTMLElement, readonly port: WorkPort) {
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
    this.doc = refront(unpack(this.load()));
    void fill(this.doc).then(got => { if (got) this.render(); });
    const paperHost = host.querySelector<HTMLElement>('.page-paper')!;
    paperHost.classList.add('on-paper');
    this.sheet.hidden = true;
    this.paper = new Paper(paperHost, { played: at => this.port.played?.(at && { n: at.n, last: at.last, ...this.rowOf(at.id, at.n) }), say: why => this.note(why), doc: () => this.doc, changed: step => this.paperChanged(step), moved: () => this.paperMoved(), drawn: () => this.showPageNo(), work: (id, run) => this.workFromPaper(id, run), refer: () => this.openPicker(null), link: href => this.askLink(href), keyFirst: e => !!this.picker && this.pickerKey(e), live: id => this.liveLines.get(id) ?? null, here: id => this.stands.get(id), release: () => this.release(), undo: () => this.undo(-1), operators: OPERATORS, check: (a, b, rel) => this.port.check?.(a, b, rel) ?? { k: 'unknown' } });
    // keys typed on the page are the page's: the stage's single-letter moves must not see them
    host.addEventListener('keydown', e => { e.stopPropagation(); this.pageKey(e); });
    host.addEventListener('keyup', e => e.stopPropagation());
    // a save still waiting is written when the window goes (it waits for a pause in the typing)
    window.addEventListener('pagehide', () => { if (this.saveTimer) this.flush(); });
    this.titleEl.addEventListener('input', () => { this.doc.title = rewritten(this.doc.title === 'Untitled' ? '' : this.doc.title, this.titleEl.value) || 'Untitled'; this.sheet.dataset.title = plainWords(this.doc.title); this.save(); if (this.titleEl.value.trim()) this.port.named(this.titleEl.value.trim()); });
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
  save() {
    this.codeStale = true;
    this.port.written();
    clearTimeout(this.saveTimer);
    this.savedEl.textContent = 'Saving…';
    // written in a pause, not between two keys: a long book is megabytes of text to write
    this.saveTimer = window.setTimeout(() => idle(() => { if (this.saveTimer) this.flush(); }), 700);
  }
  /** write the document now */
  flush() {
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
    else { this.doc = refront(unpack(there)); void fill(this.doc).then(got => { if (got) this.render(); }); }
    this.key = key;
    this.history = []; this.hi = -1;
    try { localStorage.setItem(key, pack(this.doc)); } catch { /* this session only */ }
    this.remember();
    this.render();
    this.el.querySelector<HTMLElement>('.page-scroll')!.scrollTop = 0;
    this.drawTools();
  }
  /** a page lent to a tour, with this sentence on it (null: yours again, as you left it) */
  lend(words: string | null) {
    const at = this.lent;
    if (words !== null) {
      this.lent ??= this.key;
      this.use(LENT);
      this.doc = { v: 1, title: 'Untitled', blocks: [{ id: blockId(), k: 'p', runs: [{ t: 'text', s: words }] }] };
      this.history = []; this.hi = -1; this.lastAt = '';
      this.remember();
      this.render();
    } else if (at !== null) {
      this.lent = null;
      this.use(at);
      try { localStorage.removeItem(LENT); } catch { /* fine */ }
    }
  }
  private lent: string | null = null;
  /** a step for Ctrl+Z: the page as it is now, if it changed */
  remember(s = pack(this.doc)) {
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

  /** where the stage is among the lines kept from it, when it went back to one before the last */
  private stands = new Map<string, number>();

  /** where the stage is now: on a line of its own under the kept ones (true), or on one of them */
  private follow(b: MBlock, cur: WorkLine | null): boolean {
    const n = b.lines.length, from = b.since ?? 0, last = lastLine(b);
    let at = !cur || cur.latex === last ? n : cur.latex === b.from ? b.row ?? 0 : -1;
    for (let k = n - 1; at < 0 && k > from; k--) if (lastLine(b, k) === cur!.latex) at = k;
    this.liveLines.set(b.id, at >= 0 ? null : { ...cur!, latex: cur!.equal ? asRow(cur!, last) : cur!.latex });
    if (at >= 0 && at < n && n > from) this.stands.set(b.id, at); else this.stands.delete(b.id);
    return at < 0;
  }

  /** the lines kept from the stage changed: the paper goes there from how it was */
  liveAgain(b: MBlock) {
    this.follow(b, b.work ? this.port.current(b.work) : null);
    this.paper.draw(true);
  }

  /** the toolbar follows the paper's caret, drawn again only when what it shows would change */
  private toolsKey = '';
  private paperMoved() {
    const b = this.paperBlock(), m = this.paper.marks();
    const pm = this.paper.maths;
    const key = (pm ? 'M' : 'W') + (b ? `${this.paper.picked ? 'P' : ''}${b.k === 'math' ? b.show + String(b.num) : ''}${b.id}${b.k}${b.k === 'h' ? b.level : ''}${b.list}${b.box}${m.b}${m.i}${m.href}${this.hi}` : '');
    if (key !== this.toolsKey) { this.toolsKey = key; this.drawTools(); }
  }
  paperBlock(): Block | undefined { return this.view === 'visual' ? blockOf(this.doc, (this.paper.picked ?? this.paper.pos?.id)) : undefined; }
  /** a derivation picked on the paper: its block in the blocks behind the paper (drawn again first) */
  pickedEl(): HTMLElement | null {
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
    const t = this.doc.title === 'Untitled' ? '' : plainWords(this.doc.title);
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
    this.titleEl.value = this.doc.title === 'Untitled' ? '' : plainWords(this.doc.title);
    this.sheet.dataset.title = plainWords(this.doc.title);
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
  sheetFor(id?: string) {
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
  /** force: the fit may be another though the column is as wide. glide: the paper goes there in one motion */
  fitPaper(force = false, glide = false) {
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
    const at = (scroller.scrollTop + ay) / was, stood = glide && motion() ? paper.getBoundingClientRect() : null;
    paper.style.zoom = '';
    if (!this.zoom) {
      // a narrower column shows the whole paper; while its lines are worked on on the stage, it leans in on
      // them: the margins go off its sides, the text never does
      const lean = this.view === 'visual' && this.doc.blocks.some(b => b.k === 'math' && !!b.work && this.port.has(b.work));
      const room = scroller.clientWidth - 32, w = paper.offsetWidth, text = lean ? w * this.paper.textShare() : w;
      if (w > room && room > 0) paper.style.zoom = String(Math.min(1, room / text));
      const now = parseFloat(paper.style.zoom) || 1;
      if (Math.abs(now - was) > 1e-3) scroller.scrollTop = at * now - ay;
      scroller.scrollLeft = Math.max(0, (scroller.scrollWidth - scroller.clientWidth) / 2);
      if (stood?.width && Math.abs(now / was - 1) > 0.01) {
        const r = paper.getBoundingClientRect();
        paper.animate([{ transformOrigin: '0 0', transform: `translate(${(stood.left - r.left) / now}px, ${(stood.top - r.top) / now}px) scale(${stood.width / r.width})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: ms(420), easing: 'cubic-bezier(.3,.6,.2,1)' });
      }
      return;
    }
    const over = scroller.scrollWidth - scroller.clientWidth;
    if (over > 0) scroller.scrollLeft = over / 2;
  }

  /** boxes drawn round their blocks, numbers on boxes, numbered lines, figures and lists, and every
   *  reference showing the number of what it names */
  decorate() {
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
  nums = new Map<string, Numbered>();

  /** a reference shows the number of what it names, or ?? (as LaTeX does) when that is gone */
  private drawRef(r: HTMLElement) {
    const n = this.nums.get(r.dataset.to ?? '');
    r.textContent = n ? refText(n.text, r.dataset.bare === '1') : '(??)';
    r.classList.toggle('missing', !n);
    r.title = n ? 'Click to go there' : `Nothing is labelled ${r.dataset.to} any more`;
  }

  refEl(to: string, bare?: boolean): HTMLElement {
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

  blockEl(b: Block): HTMLElement {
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
  inlineMath(latex: string): HTMLElement {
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
    const all = [{ latex: b.latex, rule: b.rule ?? '' }, ...b.lines];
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
        const last = lastLine(b);
        // the line you are on, unless the page has it
        const same = !this.follow(b, cur);
        live.classList.toggle('same', same);
        // set as the book would under the line above: = the rest
        const eqX = Number(box.dataset.eqx);
        box.style.clipPath = lhsOf(cur.latex) && lhsOf(cur.latex) === lhsOf(last) && Number.isFinite(eqX) ? bareClip(eqX, px) : '';
        rule.innerHTML = nameHtml(cur.rule);
        this.alignRows(el);
        // the paper draws the same line, set as TeX sets it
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
  setShowOnPaper(show: 'all' | 'key' | 'final') {
    const el = this.pickedEl();
    if (!el) return;
    this.setShow(el, show);
    this.remember();
    this.paper.draw();
  }

  setShow(el: HTMLElement, show: 'all' | 'key' | 'final') {
    const b = this.blockOf(el);
    if (b?.k !== 'math') return;
    if (show === 'all') delete b.show; else b.show = show;
    this.markShown(el, b);
    this.alignRows(el);
    this.save();
    this.drawTools();
  }

  /** one line of a derivation out of the paper, or back in */
  toggleLine(el: HTMLElement, row: number) {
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
    note.innerHTML = nameHtml(rule);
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

  blockOf(el: Element | null): Block | undefined {
    const pb = el?.closest<HTMLElement>('.pb');
    return pb ? blockOf(this.doc, pb.dataset.id) : undefined;
  }

  readBlock(el: HTMLElement) {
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

  index(el: Element) { return [...this.sheet.children].indexOf(el.closest('.pb')!); }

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
  insertAfter(el: Element | null, b: Block, focus = true): HTMLElement {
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
  replaceBlock(el: HTMLElement, b: Block, where: 'start' | 'end' = 'end') {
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


  /** the @ picker: what is open, where the reference goes, what you typed to narrow it */
  picker: { at: Range; el: HTMLElement | null; i: number; q: string; items: { to: string | null; id: string; kind: 'eq' | 'box' | 'fig'; num: string; text: string; latex?: string }[] } | null = null;

  /** Ctrl+K: the toolbar asks for the address (it never covers the page) */
  linking: Range | 'paper' | null = null;

  /* ---------- the paper's class and size ---------- */

  paperClass(): PaperClass { return this.doc.paper ?? DEFAULT_CLASS; }
  /** the paper set in another class or size; a file's own preamble says the same in its \documentclass */
  setPaper(c: PaperClass) {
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
    const doc = got ? refront(readDoc(JSON.stringify(got.doc))) : readLatex(text, file.name.replace(/\.(tex|txt)$/i, ''));
    if (got?.work) this.port.restore(got.work); else this.port.fresh();
    this.doc = doc;
    this.render();
    this.flush();
    if (doc.title && doc.title !== 'Untitled') this.port.named(plainWords(doc.title));
    this.el.querySelector<HTMLElement>('.page-scroll')!.scrollTop = 0;
    (this.el.querySelector('.page-file') as HTMLInputElement).value = '';
  }


  /** a short word in the bar, where Saved shows, for a few seconds: why something didn't happen */
  noteTimer = 0;

  /* ---------- out ---------- */

  latex() { return docLatex(withFront(this.doc), tex => collapse(tex, this.doc.preamble)); }
  /** a formula through the maths tree, as typing or pasting it on the paper keeps it (scripts/fidelity.mjs) */
  mathTree(s: string) { return latex(parse(s)); }

  fileName() { return plainWords(this.doc.title || 'page').replace(/[^\p{L}\p{N}\-_ ]+/gu, '').trim() || 'page'; }
  downloadTex() { download(new Blob([this.latex()], { type: 'application/x-tex' }), `${this.fileName()}.tex`); }
  /** the document and its work in one file: open it later (or elsewhere) and every equation is where you left it */
  downloadDoc() {
    const f: DocFile = { algebrix: 1, doc: this.doc, work: this.port.snapshot() };
    download(new Blob([JSON.stringify(f)], { type: 'application/json' }), `${this.fileName()}.algebrix`);
  }

  /** the browser's print (Save as PDF): only the paper prints, black on white */
  print() {
    if (this.view === 'code') this.setView('visual');
    document.body.classList.add('printing-page');
    const done = () => { document.body.classList.remove('printing-page'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(done, 1000);
  }
}

/* the page's methods kept in other files */
type Part<M> = { [K in keyof M]: M[K] };
export interface Page extends Part<typeof barPart>, Part<typeof refsPart>, Part<typeof workPart> {}
for (const part of [barPart, refsPart, workPart]) Object.assign(Page.prototype, part);
