// The page as the paper itself: the document set by the TeX layout (tex/layout.ts) exactly as pdflatex
// sets it, and written on in place. A caret stands between letters of the typeset lines; keys change
// the document (edit.ts) and the pages are set again. Maths is written in place, in the same drawing
// as the set page: ` switches between words and maths, and the formula's tree (mathed/) takes the
// keys while the caret is in it. Nothing here decides a length: the layout does.
import { BREAK, Doc, MBlock, PBlock, DEFAULT_CLASS, blockId, blockOf, numbering, shownLines } from './model';
import type { Checked } from './port';
import { claims, Claim } from './steps';
import { layout, wants, mathSize, paperFont, forgetPages, Page, PAPER, TEXT, Draw, relayoutPar, relayoutPars } from './tex/layout';
import { measure } from './tex/metrics';
import { measurer, drawPage, patchPage, settle, setPaperPt, setPaperFont, setDocMacros, setMathRefs, fontsReady } from './tex/render';
import { stops, find, Stop } from './tex/caret';
import { Pos, insertRef, linkRange, start, end, normal, writable, runsOf, setMath, HEAD_IDS, isHead, compare, ordered, styleRange, wordAt, toFlat, fromFlat } from './edit';
import { flat, headRuns, plain } from './front';
import { marked } from './mathed/edit';
import { Choice } from './mathed/words';
import { definitionsOf } from './latexin';
import * as keysPart from './paperkeys';
import * as mathPart from './papermath';
import * as dropPart from './paperdrop';
import { figureLands, figureParts, flow, landings, rowsOf } from './paperink';
import { PaperPlay } from './paperplay';
import { PaperHost, sigOf, spots, Writing, said, handRows, SIGS, slide, claimKey, RANK, motion } from './papertools';

export class Paper {
  readonly el: HTMLElement;
  pagesEl: HTMLElement;
  caretEl: HTMLElement;
  input: HTMLTextAreaElement;
  private pages: Page[] = [];
  all: Stop[] = [];
  px = 1;
  pos: Pos | null = null;
  /** the column the caret keeps while it moves up and down */
  goal: number | null = null;
  writing: Writing | null = null;
  private ready = false;
  /** the other end of the selection (the caret is one end), or none */
  anchor: Pos | null = null;
  selEl: HTMLElement;
  /** a derivation clicked: picked whole (outlined), the toolbar shows its steps and its work */
  picked: string | null = null;
  private pickEl: HTMLElement;
  /** maths brought over from the stage, in hand over the paper (paperdrop.ts) */
  held: dropPart.Held | null = null;
  stopsOf() { return this.drawn.map(d => d.stops); }
  topsOf() { return this.pages.map(p => p.blocks); }
  /** the menu right above a formula being written: what the word before the caret can become */
  sugEl: HTMLElement;
  sugKey = '';
  sugTimer = 0;
  /** maths measured once per formula and size, for the life of the paper */
  private measure = measurer();
  private primed = -1;
  private countWas = -1;
  priming: { list: [string, boolean][]; done: number; el: HTMLElement } | null = null;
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

  constructor(host: HTMLElement, readonly h: PaperHost) {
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
    this.playing = new PaperPlay(this.el, this.pagesEl, h.played);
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
    new ResizeObserver(() => { const nw = this.el.clientWidth; if (nw && Math.abs(nw - w) > 0.5) { w = nw; this.draw(); const h = this.held; if (h) this.holdOver(h.x, h.y, h.latex); } }).observe(this.el);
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
  /** how much of the paper's width, as it is drawn, its lines take with a little air each side */
  textShare(): number { return Math.min(1, (TEXT.width + 30) * this.px / (this.el.clientWidth || PAPER.w)); }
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
  fastId: string | null = null;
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

  /** kept: lines went onto the paper from the stage, or off it (they move, as the stage's line does) */
  draw(kept = false) {
    if (!this.ready) return;
    const doc = this.h.doc(), cls = doc.paper ?? DEFAULT_CLASS;
    setPaperFont(paperFont(doc.preamble));
    setPaperPt(...mathSize(cls, doc.preamble));
    // (the preamble's own macros, for KaTeX to expand: what was set with others is set again)
    if (setDocMacros(definitionsOf(doc.preamble))) forgetPages();
    const set = this.withLive(this.withHeld(this.withWriting(doc)));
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
    // the lines the stage is working on, as they stand before this change
    const works = motion() && !rescaled && (this.liveMoved || kept) ? set.blocks.filter(b => b.k === 'math' && b.work).map(b => [b.id, rowsOf(this.pagesEl, b.id)] as const).filter(([, rows]) => rows.length) : [];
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
    // a step on the stage: its line goes there in its pieces, as on the stage, and its name rises into place
    for (const [id, rows] of works) flow(this.pagesEl, id, rows);
    this.playing.redrawn();
    this.lightHere(set);
    this.lightHeld();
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
    if (w.run >= 0) {
      // (a formula among words: a paragraph's, a heading's, the title's)
      const now = { ...doc, blocks: doc.blocks.map(b => (b.id !== w.id ? b : b.k === 'p' ? { ...b, runs: b.runs.map(r => ({ ...r })) } : { ...b })) };
      setMath(now, w.id, w.run, m);
      return now;
    }
    return {
      ...doc, blocks: doc.blocks.map(b => b.id !== w.id ? b
        : b.k === 'math' ? (w.cd ? { ...b, latex: this.cdWith(w.cd, m) }
          : !b.lines.length ? { ...b, latex: m }
          : (k => ({ ...b, ...(k ? { lines: b.lines.map((l, i) => (i === k - 1 ? { ...l, latex: m } : l)) } : { latex: m }), edit: k }))(w.row ?? 0))
        : b),
    };
  }

  /** the document as set, with the stage's live line under each line of maths worked on there */
  private liveKey = '';
  /** the row the stage went back to is in its colour, as the line under them is while it goes on */
  private lightHere(doc: Doc) {
    const lit = new Set<Element>();
    for (const b of doc.blocks) {
      const k = b.k === 'math' && b.work ? this.h.here?.(b.id) : undefined;
      if (k === undefined || b.k !== 'math') continue;
      const row = k ? shownLines(b).indexOf(k - 1) + 1 : 0;
      if (row || !k) this.pagesEl.querySelectorAll(`.tx-m[data-id="${b.id}"]`).forEach(e => { if (((e as HTMLElement).dataset.run ?? '0') === String(row)) lit.add(e); });
    }
    const turn = (e: Element, on: boolean) => {
      e.classList.toggle('tx-here', on);
      if (motion()) e.animate([{ color: `var(--${on ? 'ink' : 'sel'})` }, { color: `var(--${on ? 'sel' : 'ink'})` }], { duration: 220, easing: 'ease-out' });
    };
    this.pagesEl.querySelectorAll('.tx-here').forEach(e => { if (!lit.has(e)) turn(e, false); });
    lit.forEach(e => { if (!e.classList.contains('tx-here')) turn(e, true); });
  }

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
  place() {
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
  stopOf(p: Pos): Stop | undefined {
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
    // nothing written yet after a \\ (TeX sets no line there): the caret stands where it would be
    const r = best && runsOf(this.h.doc(), q.id)[q.run];
    if (best && r?.t === 'text' && r.s.slice(best.at, q.at).includes(BREAK)) {
      const xs = mine.filter(s => !isHead(q.id) || s.page === best!.page && Math.abs(s.y - best!.y) < 0.5).map(s => s.x), a = Math.min(...xs), b = Math.max(...xs);
      return { ...best, at: q.at, x: isHead(q.id) ? (a + b) / 2 : a, y: best.y + 1.2 * best.h / 0.75 };
    }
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

  private playing: PaperPlay;
  /** the derivation the caret is in, or that is picked, played from its first row; a call without one says no */
  playHere(): boolean {
    const id = this.picked ?? this.writing?.id ?? this.pos?.id;
    return !!id && this.playing.play(id);
  }
  play(id: string) { return this.playing.play(id); }

  /** the rows of a line of maths, for a copy of each to fly to from the stage */
  landings(id: string) { return landings(this.pagesEl, id); }
  figureLands(id: string) { return figureLands(this.pagesEl, id); }
  showFigure(id: string) { figureParts(this.pagesEl, id)[0]?.closest('.tx-page')?.querySelector(`.tx-path[data-id="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
  /** where a formula stands on screen (its row, when it has several; its first line, when it breaks) */
  placeOf(id: string, run: number): DOMRect | null {
    const at = [...this.pagesEl.querySelectorAll<HTMLElement>(`.tx-m[data-id="${id}"]`)].filter(e => run < 0 || (e.dataset.run ?? '0') === String(run));
    const rs = at.map(e => e.getBoundingClientRect()).filter((r, _, all) => Math.abs(r.top - all[0].top) < all[0].height);
    if (!rs.length) return null;
    const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top));
    return new DOMRect(l, t, Math.max(...rs.map(r => r.right)) - l, Math.max(...rs.map(r => r.bottom)) - t);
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
  pend: { at: string; b?: boolean; i?: boolean; u?: boolean } | null = null;

  style(key: 'b' | 'i' | 'u') {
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
    const at = toFlat(doc, normal(doc, p)), keep = b.box ? { box: b.box } : {};
    if (c === 'ul' || c === 'ol') { if (b.k !== 'p') return; b.list = b.list === c ? undefined : c; }
    else if (c === 'p') { if (b.k === 'p') return; doc.blocks[i] = { id: b.id, k: 'p', runs: b.text ? headRuns(b) : [], ...keep }; }
    else { if (b.k === 'h' && (b.level === 2) === (c === 'h2')) return; const runs = b.k === 'h' ? headRuns(b) : b.runs; doc.blocks[i] = { id: b.id, k: 'h', text: flat(runs), ...(plain(runs) ? {} : { src: runs }), ...(c === 'h2' ? { level: 2 as const } : {}), ...keep }; }
    this.edit(fromFlat(doc, b.id, at), true);
  }

  /** the caret kept in view, in the next frame: the page is laid out once there, for this and the paint,
   *  not once more inside the key */
  revealing = 0;


  /** a key was just typed in the formula: it rises into place when drawn */
  rise = false;

  /** what the toolbar shows while maths is written: null in words */
  get maths(): { sug: { word: string; items: Choice[]; on: number } | null } | null {
    return this.writing ? { sug: this.writing.sug } : null;
  }

}

/* the paper's methods kept in other files */
type Part<M> = { [K in keyof M]: M[K] };
export interface Paper extends Part<typeof keysPart>, Part<typeof mathPart>, Part<typeof dropPart> {}
for (const part of [keysPart, mathPart, dropPart]) Object.assign(Paper.prototype, part);
