// The page's toolbar and menus: what they hold, what each does, and what lights up where the caret is.
// Methods of Page, kept in their own file; page.ts puts them on Page.prototype.
import { Block, PBlock, MBlock, BoxBlock, ImgBlock, BOXES, blockId, blockOf, boxName } from './model';
import { MathField } from '../ui/mathfield';
import katex from 'katex';
import { escapeHtml as esc } from '../ui/shared';
import type { Page } from './page';
import { svg, insertAtCaret, Item, grow } from './pagetools';

/** what the cursor is in, for the toolbar */
export function track(this: Page) {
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
export function markBox(this: Page, pb: HTMLElement | null) {
  const box = pb ? this.blockOf(pb)?.box : undefined;
  this.sheet.querySelectorAll<HTMLElement>('.pb.inbox').forEach(el => el.classList.toggle('here', !!box && this.blockOf(el)?.box === box && !el.classList.contains('box-head')));
}

export function suggest(this: Page, f: MathField) {
  const got = this.port.suggest(f.before(), f.latex());
  const items = got?.items.slice(0, 4);
  const same = got && this.sug && items!.map(s => s.name).join() === this.sug.items.map(s => s.name).join();
  this.sug = got ? { ...got, items: items!, i: same ? this.sug!.i : 0, f } : null;
  this.drawTools();
}

export function takeSuggestion(this: Page, i: number) {
  const S = this.sug;
  if (!S) return;
  this.sug = null;
  S.f.splice(S.from, S.to, S.items[i].tex);
  this.drawTools();
}

/** the toolbar, like a document's: what you can do where the cursor is. It never covers the page */
export function drawTools(this: Page) {
  this.tools.innerHTML = this.toolsHtml();
  this.tools.querySelectorAll<HTMLButtonElement>('button').forEach(x => x.addEventListener('mousedown', ev => { ev.preventDefault(); this.toolClick(x); }));
  const inp = this.tools.querySelector<HTMLInputElement>('.link-in');
  inp?.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); this.applyLink(inp.value); } if (e.key === 'Escape') { e.preventDefault(); const onPaper = this.linking === 'paper'; this.linking = null; if (onPaper) this.paper.focus(); else this.where?.el.focus(); this.drawTools(); } });
}
export function toolsHtml(this: Page): string {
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
    // (on the paper a heading and the title take maths too)
    const inWords = b?.k === 'p' || onPaper && (!b || b.k === 'h');
    if (onPaper && !w) h += '<span class="mode" title="Writing words: ` switches to maths"><i></i>Words</span>' + sep;
    h += `<button type="button" class="drop" data-k="style" title="Text style">${esc(style)}<span class="caret">▾</span></button>` + sep
      + btn('b', '<b>B</b>', 'Bold (Ctrl+B)', bold, b?.k !== 'p') + btn('i', '<em class="it">I</em>', 'Italic (Ctrl+I)', ital, b?.k !== 'p') + btn('u', '<u class="un">U</u>', 'Underline (Ctrl+U)', under, b?.k !== 'p') + sep
      + btn('$', '<em>x</em>', 'Maths in the line ($)', false, !inWords) + btn('$$', '<em>x</em>=', 'A line of maths ($$)') + sep
      + btn('ul', svg('ul'), 'Bulleted list (- and a space)', b?.list === 'ul') + btn('ol', svg('ol'), 'Numbered list (1. and a space)', b?.list === 'ol') + sep
      + `<button type="button" class="drop" data-k="boxes" title="Theorem, definition, example…">${svg('box')}<span>${b?.box ? esc(boxName((blockOf(this.doc, b.box) as BoxBlock).kind)) : 'Box'}</span><span class="caret">▾</span></button>` + sep
      + btn('@', '@', 'Refer to an equation, theorem or figure (@)', false, b?.k !== 'p' && !(onPaper && b?.k === 'h')) + btn('k', svg('link'), inLink ? 'Change the link (Ctrl+K)' : 'Link (Ctrl+K)', inLink, b?.k !== 'p') + btn('pic', svg('pic'), 'Insert a picture (or paste or drop one)');
  }
  return h;
}

export function toolClick(this: Page, x: HTMLButtonElement) {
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

export function zoomItems(this: Page): Item[] {
  return [{ label: 'Fit to width', run: () => this.setZoom(0), on: !this.zoom }, 'sep', ...[0.75, 1, 1.25, 1.5].map(z => ({ label: `${z * 100}%`, run: () => this.setZoom(z), on: this.zoom === z }))];
}

export function boxItems(this: Page): Item[] {
  const w = this.where, b = w ? this.blockOf(w.el) : this.paperBlock();
  return [...BOXES.map(x => ({ label: x.name, run: () => this.insertBox(x.kind) })), ...(b?.box ? ['sep' as const, { label: 'Leave the box', run: () => this.leaveBox() }] : [])];
}

/** where the menus put a new block: after the block being written in (on the paper, the caret's) */
export function here(this: Page): Element | null {
  return this.where?.el ?? this.sheet.lastElementChild;
}
/** where the caret is, as a place in the document's blocks (the paper's caret, or the blocks editor's) */
export function hereAt(this: Page): number {
  if (this.view === 'visual') { const id = this.paper.pos?.id, i = id ? this.doc.blocks.findIndex(b => b.id === id) : -1; return i < 0 ? this.doc.blocks.length - 1 : i; }
  const at = this.here()?.closest('.pb');
  return at ? this.index(at) : this.doc.blocks.length - 1;
}

export function setStyle(this: Page, s: 'p' | 'h1' | 'h2') {
  if (this.view === 'visual') return this.paper.command(s);
  const w = this.where;
  if (w?.kind !== 'text') return;
  const b = this.blockOf(w.el)!;
  const text = w.el.textContent ?? '';
  const common = { id: b.id, ...(b.box ? { box: b.box } : {}) };
  if (s === 'p') this.replaceBlock(w.el, b.k === 'p' ? b : { ...common, k: 'p', runs: text ? [{ t: 'text', s: text }] : [] });
  else this.replaceBlock(w.el, { ...common, k: 'h', text: b.k === 'p' ? text : (b as { text?: string; title?: string }).text ?? (b as BoxBlock).title ?? '', ...(s === 'h2' ? { level: 2 as const } : {}) });
}

export function toggleList(this: Page, kind: 'ul' | 'ol') {
  if (this.view === 'visual') return this.paper.command(kind);
  const w = this.where;
  if (w?.kind !== 'text') return;
  const b = this.blockOf(w.el)!;
  if (b.k === 'box') return;
  this.replaceBlock(w.el, { ...b, list: b.list === kind ? undefined : kind, label: undefined } as Block);
}

export function insertInline(this: Page) {
  if (this.view === 'visual') return this.paper.command('inline');
  const w = this.where;
  if (w?.kind !== 'text') return;
  w.el.focus();
  const span = this.inlineMath('');
  insertAtCaret(span);
  this.readBlock(w.el);
  this.fields.get(span)!.focus();
}

export function insertMathLine(this: Page) {
  if (this.view === 'visual') return this.paper.command('line');
  const at = this.where ? this.where.el.closest('.pb') : this.sheet.lastElementChild;
  const b = at ? this.blockOf(at) : undefined;
  this.insertAfter(at, { id: blockId(), k: 'math', latex: '', lines: [], ...(b?.box ? { box: b.box } : {}) });
}

/** a matrix or cases where the cursor is in maths (else on a new line of maths): & is the next cell, Enter a row */
export function insertGrid(this: Page, env: string) {
  if (this.view === 'visual') return this.paper.command(`grid:${env}`);
  if (this.where?.kind !== 'math') this.insertMathLine();
  const w = this.where;
  if (w?.kind !== 'math') return;
  const at = w.f.before().length;
  w.f.splice(at, at, `\\begin{${env}}$\\end{${env}}`);
  w.f.focus();
}

/** a box (Theorem, Definition…) after where you are: its title, then a line inside it */
export function insertBox(this: Page, kind: string) {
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

export function leaveBox(this: Page) {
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
export function menus(this: Page): Record<string, Item[]> {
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
      'sep', { label: 'Play the derivation', keys: 'Alt+P', run: () => this.playDerivation() },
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

export function openMenu(this: Page, b: HTMLButtonElement) {
  const m = b.dataset.m!;
  if (this.pop.dataset.m === m && !this.pop.hidden) return this.closePop();
  this.openPop(b, this.menus()[m]);
  this.pop.dataset.m = m;
  b.classList.add('on');
}

export function openPop(this: Page, anchor: HTMLElement, items: Item[]) {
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

export function closePop(this: Page) {
  this.pop.hidden = true;
  delete this.pop.dataset.m;
  this.el.querySelectorAll('.page-menus button.on').forEach(b => b.classList.remove('on'));
}
