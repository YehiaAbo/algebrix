// References, links and pictures on the page: picking what to point at, and bringing files in.
// Methods of Page, kept in their own file; page.ts puts them on Page.prototype.
import { unzip, mainTex, findPicture, ZipFile } from './unzip';
import { PBlock, MBlock, BoxBlock, ImgBlock, blockId, newLabel } from './model';
import { readLatex } from './latexin';
import { plainWords } from './front';
import { escapeHtml as esc } from '../ui/shared';
import type { Page } from './page';
import { insertAtCaret, download, marked, shrink, zip } from './pagetools';

/** @ in a line: every line of maths, theorem-like box and figure, to refer to */
/** the picker at the caret: in a block (el), or on the paper (null) */
export function openPicker(this: Page, el: HTMLElement | null) {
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

export function firstWords(this: Page, box: string) {
  const p = this.doc.blocks.find(b => b.box === box && b.k === 'p') as PBlock | undefined;
  return (p?.runs ?? []).map(r => (r.t === 'text' ? r.s : '…')).join('').slice(0, 60);
}

export function pickerItems(this: Page) {
  const P = this.picker!, q = P.q.toLowerCase();
  // what you might type for each: its number, its words, and the short names LaTeX writers use
  const also = { eq: 'equation eq', box: 'thm', fig: 'fig' };
  return q ? P.items.filter(x => `${x.num} ${x.text} ${x.to ?? ''} ${also[x.kind]}`.toLowerCase().includes(q)) : P.items;
}

export function drawPicker(this: Page) {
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
export function pickerKey(this: Page, e: KeyboardEvent): boolean {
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

export function closePicker(this: Page) {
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
export function pick(this: Page) {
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
export function toggleNumber(this: Page, el: HTMLElement) {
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
/** the address asked for in the toolbar; on the paper (href given) the paper says what it links */
export function askLink(this: Page, href?: string) {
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
export function applyLink(this: Page, url: string | null) {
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
export async function addPictures(this: Page, files: File[], after: Element | null, into?: ImgBlock) {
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
export async function openZip(this: Page, file: File) {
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
  if (doc.title && doc.title !== 'Untitled') this.port.named(plainWords(doc.title));
  this.el.querySelector<HTMLElement>('.page-scroll')!.scrollTop = 0;
  (this.el.querySelector('.page-file') as HTMLInputElement).value = '';
}

/** the page as Overleaf takes it: main.tex and every picture beside it, in one .zip */
export function downloadZip(this: Page) {
  const files: { name: string; data: Uint8Array }[] = [{ name: 'main.tex', data: new TextEncoder().encode(this.latex()) }];
  // (a picture named without its extension, as \includegraphics{octants} allows, goes in with it)
  for (const b of this.doc.blocks) if (b.k === 'img' && b.src.startsWith('data:')) files.push({ name: /\.\w{2,4}$/.test(b.file) ? b.file : `${b.file}.${b.src.startsWith('data:image/png') ? 'png' : 'jpg'}`, data: Uint8Array.from(atob(b.src.split(',')[1]), c => c.charCodeAt(0)) });
  download(new Blob([zip(files) as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), `${this.fileName()}.zip`);
}
