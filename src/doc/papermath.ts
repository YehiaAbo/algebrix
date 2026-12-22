// Writing maths on the paper: formulas opened in place, their rows, commutative diagrams, and the menu of symbols.
// Methods of Paper, kept in their own file; paper.ts puts them on Paper.prototype.
import { MBlock, PBlock, MathRun, blockId, blockOf } from './model';
import { mathHtml } from './tex/render';
import { Pos, insertMath, start, end, normal, writable } from './edit';
import { MathEdit, marked } from './mathed/edit';
import { suggest as wordsFor, now, ends } from './mathed/words';
import { ownWords } from './latexin';
import katex from 'katex';
import { readCD, cdLatex } from './diagram';
import { escapeHtml as esc } from '../ui/shared';
import type { Paper } from './paper';
import { cellAt, partOf, ARROWS, rowOf, growTo, setPart, arrowLook, setRow, CdAt, partAt, CdEdit, handRows, markAt, cellNo, trimCD, arrowNo, motion } from './papertools';

/** a formula in the words opens for writing: a new one at the caret ($), or the one at run `run` */
export function openMath(this: Paper, run?: number, at: 'start' | 'end' = 'end') {
  const doc = this.h.doc();
  if (!this.pos) return;
  if (run === undefined) {
    const b = blockOf(doc, this.pos!.id);
    if (b?.k !== 'p') return;
    this.pos = insertMath(doc, this.pos);
    run = this.pos.run;
    this.h.changed();
    // (drawn once, by write)
  }
  const b = blockOf(doc, this.pos!.id) as PBlock;
  const r = b.runs[run] as MathRun;
  this.write(b.id, run, r.latex, at);
}

/** \\ or Shift+Enter: a new row under the one being written; what was after the caret goes with it */
export function newRow(this: Paper) {
  const w = this.writing!, b = blockOf(this.h.doc(), w.id);
  if (b?.k !== 'math' || !handRows(b)) return;
  const k = w.row ?? 0, ed = w.e;
  let rest = '';
  if (!ed.caret.path.length && !ed.anchor) {
    const t = new MathEdit('');
    t.root = ed.root.splice(ed.caret.i);
    rest = t.latex;
  }
  w.cmd = null; w.env = undefined; w.sug = null; w.auto = null;
  ed.tidy();
  setRow(b, k, ed.latex);
  b.lines.splice(k, 0, { latex: rest, rule: '' });
  this.h.changed(true);
  this.goRow(k + 1, 'start', false);
}

/** ⌫ on an empty row: it goes, and the caret is at the end of the row above (the start of the next, for the first) */
export function dropRow(this: Paper) {
  const w = this.writing!, b = blockOf(this.h.doc(), w.id);
  if (b?.k !== 'math') return;
  const k = w.row ?? 0;
  if (k) b.lines.splice(k - 1, 1); else b.latex = b.lines.shift()!.latex;
  this.h.changed(true);
  this.goRow(Math.max(0, k - 1), k ? 'end' : 'start', false);
}

/** ⌫ at the start of a row: the row goes on the end of the row above */
export function joinRow(this: Paper) {
  const w = this.writing!, b = blockOf(this.h.doc(), w.id);
  if (b?.k !== 'math') return;
  const k = w.row ?? 0, rest = w.e.root;
  b.lines.splice(k - 1, 1);
  this.h.changed(true);
  this.goRow(k - 1, 'end', false);
  const at = w.e.root.length;
  w.e.root.push(...rest);
  w.e.caret = { path: [], i: at };
  this.sync();
}

/** to the row above (-1) or below (1) of the derivation being written: at x (where the caret was), or its start or end */
export function toRow(this: Paper, dir: -1 | 1, at: 'start' | 'end' | number): boolean {
  const w = this.writing!, b = blockOf(this.h.doc(), w.id);
  if (!w || w.run >= 0 || w.cd || b?.k !== 'math' || !handRows(b)) return false;
  const k = (w.row ?? 0) + dir;
  if (k < 0 || k > b.lines.length) return false;
  this.goRow(k, at);
  return true;
}

/** the formula becomes row k of the derivation (the row it leaves is kept, tidied) */
export function goRow(this: Paper, k: number, at: 'start' | 'end' | number, keep = true) {
  const w = this.writing!, b = blockOf(this.h.doc(), w.id);
  if (b?.k !== 'math') return;
  if (keep) {
    if (w.cmd && !w.env) { const name = w.cmd; if (this.mine()[name] !== undefined) w.e.take(0, this.mine()[name]); else w.e.command(name, true); }
    else if (w.cmd === null && w.sug && !w.auto) this.takeSug(w.sug.on);
    w.e.tidy();
    setRow(b, w.row ?? 0, w.e.latex);
  }
  w.cmd = null; w.env = undefined; w.sug = null; w.auto = null; w.kept = null; w.gap = null; w.noAuto = false;
  w.undo = []; w.redo = [];
  w.row = k;
  w.e = new MathEdit(rowOf(b, k));
  w.e.caret = { path: [], i: at === 'start' ? 0 : w.e.root.length };
  this.draw();
  // up and down keep the caret's place across, as in a text editor
  const el = this.pagesEl.querySelector<HTMLElement>('.tx-writing');
  if (typeof at === 'number' && el) { const r = el.getBoundingClientRect(); this.caretAt(at, r.top + r.height / 2); }
  this.sync();
}

/** a line of maths opens for writing over itself */
export function openBlock(this: Paper, b: MBlock, el?: HTMLElement | null, was?: CdAt, from: 'start' | 'end' = 'end') {
  this.pos = null;
  const w = this.writing;
  // the diagram being written: the place clicked in it, as it stands now
  const cd = w?.cd && w.id === b.id ? w.cd.cd : readCD(b.latex);
  // a derivation: the row clicked (or the first or last, by where the caret comes from)
  if (!cd) {
    const row = !b.lines.length || !handRows(b) ? 0 : el?.dataset.run !== undefined ? Math.min(Number(el.dataset.run), b.lines.length) : from === 'start' ? 0 : b.lines.length;
    return this.write(b.id, -1, rowOf(b, row), from, undefined, row);
  }
  // a diagram: the object (or label) clicked, else the first object
  const at: CdAt = partAt(cd, el) ?? (was && cd.rows[was.r]?.[was.c] && (was.k === undefined || cd.rows[was.r][was.c].arrows[was.k]) ? was : { r: 0, c: 0 });
  if (w?.cd && w.id === b.id) return this.cdGo(at, 'end');
  this.write(b.id, -1, partOf(cd, at), 'end', { cd, at });
}

/** a click by an empty place of the diagram being written (its +), or close by an object */
export function nearCell(this: Paper, e: MouseEvent): HTMLElement | null {
  let best: HTMLElement | null = null, bd = 14;
  this.pagesEl.querySelectorAll<HTMLElement>('.tx-ghost.tx-cdon, .tx-m[data-cell]').forEach(el => {
    const r = ((el.querySelector('path') as Element | null) ?? el).getBoundingClientRect();
    const dx = Math.max(r.left - e.clientX, 0, e.clientX - r.right), dy = Math.max(r.top - e.clientY, 0, e.clientY - r.bottom);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = el; }
  });
  return best;
}

/** the diagram as written with the part being written put in (its marked formula while drawn) */
export function cdWith(this: Paper, d: CdEdit, latex: string): string {
  const cd = structuredClone(d.cd);
  setPart(cd, d.at, latex);
  return cdLatex(cd);
}

/** the diagram written on: another object or label becomes the formula (the caret at its start or end) */
export function cdGo(this: Paper, at: CdAt, caret: 'start' | 'end') {
  const w = this.writing!, d = w.cd!;
  setPart(d.cd, d.at, w.e.latex);
  d.at = at;
  const e = new MathEdit(partOf(d.cd, at));
  e.caret = { path: [], i: caret === 'start' ? 0 : e.root.length };
  w.e = e; w.cmd = null; w.sug = null; w.auto = null; w.undo = []; w.redo = [];
  this.cdSave();
}

/** the diagram's change kept (one undo step for the page) and drawn */
export function cdSave(this: Paper) {
  const w = this.writing!, d = w.cd!, doc = this.h.doc(), b = blockOf(doc, w.id);
  if (b?.k === 'math') b.latex = cdLatex(d.cd);
  this.h.changed(true);
  this.draw();
  this.reveal();
}

/** an arrow drawn by Alt+arrows: the first press takes the arrow that leaves that way (or a new one),
 *  each press after moves its tip a cell; letting Alt go puts it down and its label is written next */
export function cdGrab(this: Paper, dr: number, dc: number) {
  const w = this.writing!, d = w.cd!;
  setPart(d.cd, d.at, w.e.latex);
  const cell = cellAt(d.cd, d.at.r, d.at.c);
  if (!d.grab) {
    if (d.at.k !== undefined) d.grab = { k: d.at.k };
    else {
      let k = cell.arrows.findIndex(a => Math.sign(a.dy) === dr && Math.sign(a.dx) === dc);
      if (k < 0) { cell.arrows.push({ dx: dc, dy: dr, above: '', below: '', kind: 'to', rest: [] }); k = cell.arrows.length - 1; }
      d.grab = { k };
      growTo(d, d.at.r + cell.arrows[k].dy, d.at.c + cell.arrows[k].dx);
      return this.cdSave();
    }
  }
  const a = cell.arrows[d.grab.k];
  if (!a) { d.grab = null; return; }
  a.dx += dc; a.dy += dr;
  growTo(d, d.at.r + a.dy, d.at.c + a.dx);
  this.cdSave();
}

/** Alt let go: the arrow drawn is put down (back on its own cell it goes) and its label is next */
export function cdDrop(this: Paper) {
  const w = this.writing, d = w?.cd;
  if (!d?.grab) return;
  const cell = cellAt(d.cd, d.at.r, d.at.c), k = d.grab.k, a = cell.arrows[k];
  d.grab = null;
  if (!a) return;
  if (!a.dx && !a.dy) {
    cell.arrows.splice(k, 1);
    if (d.at.k !== undefined) { d.at = { r: d.at.r, c: d.at.c }; w!.e = new MathEdit(cell.obj); w!.e.caret = { path: [], i: w!.e.root.length }; }
    trimCD(d.cd);
    return this.cdSave();
  }
  if (d.at.k === k) return this.cdSave();
  this.cdGo({ r: d.at.r, c: d.at.c, k, side: a.below && !a.above ? 'below' : 'above' }, 'end');
}

/** keys that move about a diagram; false: the key is the formula's own */
export function cdKey(this: Paper, e: KeyboardEvent): boolean {
  const w = this.writing!, d = w.cd!, ed = w.e, at = d.at;
  const top = !ed.caret.path.length, atEnd = top && ed.caret.i === ed.root.length, atStart = top && ed.caret.i === 0;
  const go = (fn: () => void) => { e.preventDefault(); fn(); return true; };
  const v = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] } as Record<string, [number, number]>)[e.key];
  if (e.altKey && v && !e.ctrlKey && !e.metaKey) return go(() => this.cdGrab(v[0], v[1]));
  if (e.ctrlKey || e.metaKey || e.altKey || w.cmd !== null || w.sug || w.auto || ed.anchor) return false;
  const cell = cellAt(d.cd, at.r, at.c);
  if (at.k !== undefined) {
    const a = cell.arrows[at.k];
    if (!a) return false;
    // a label: ↑↓ the arrow's look, Tab its other side, Esc (or out at its ends) back to the object
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') return go(() => {
      const n = (arrowLook(a) + (e.key === 'ArrowDown' ? 1 : -1) + ARROWS.length) % ARROWS.length;
      a.kind = ARROWS[n].kind; if (ARROWS[n].dash) a.dash = 'dashed'; else delete a.dash;
      this.cdSave();
    });
    if (e.key === 'Tab') return go(() => {
      const side = at.side === 'below' ? 'below' : 'above', other = side === 'above' ? 'below' : 'above';
      setPart(d.cd, at, ed.latex);
      [a[side], a[other]] = [a[other], a[side]];
      d.at = { ...at, side: other };
      this.cdSave();
    });
    if (e.key === 'Escape' || e.key === 'Enter' || (e.key === 'ArrowLeft' && atStart) || (e.key === 'ArrowRight' && atEnd) || (e.key === 'Backspace' && !ed.root.length))
      return go(() => this.cdGo({ r: at.r, c: at.c }, 'end'));
    return false;
  }
  // an object: the arrows at its ends go to the next object that way (a new row or column past the
  // edge when this one has something in it; out of the diagram when it is empty)
  const move = (dr: number, dc: number, caret: 'start' | 'end') => go(() => {
    const r = at.r + dr, c = at.c + dc, C = Math.max(...d.cd.rows.map(x => x.length));
    if (r < 0 || c < 0 || r >= d.cd.rows.length || c >= C) {
      if (!ed.root.length && !cell.arrows.length) return this.close(true, dr + dc > 0 ? 1 : -1);
      setPart(d.cd, at, ed.latex);
      growTo(d, r, c);
    }
    this.cdGo({ r: d.at.r + (r < 0 ? 0 : dr), c: d.at.c + (c < 0 ? 0 : dc) }, caret);
  });
  if (e.key === 'ArrowRight' && atEnd) return move(0, 1, 'start');
  if (e.key === 'ArrowLeft' && atStart) return move(0, -1, 'end');
  if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && top) return move(e.key === 'ArrowUp' ? -1 : 1, 0, 'end');
  if (e.key === 'Tab') return go(() => {
    // Tab: the next object in reading order (a new one at the end of the row), Shift+Tab the one before
    const flat = d.cd.rows.flatMap((row, r) => row.map((_, c) => ({ r, c })));
    const i = flat.findIndex(p => p.r === at.r && p.c === at.c) + (e.shiftKey ? -1 : 1);
    if (i >= 0 && i < flat.length) return this.cdGo(flat[i], 'end');
    if (!e.shiftKey) { setPart(d.cd, at, ed.latex); cellAt(d.cd, at.r, at.c + 1); this.cdGo({ r: at.r, c: at.c + 1 }, 'end'); }
  });
  return false;
}

export function write(this: Paper, id: string, run: number, latex: string, at: 'start' | 'end', cd?: CdEdit, row?: number) {
  this.close(false);
  const e = new MathEdit(latex);
  e.caret = { path: [], i: at === 'start' ? 0 : e.root.length };
  this.writing = { id, run, e, cmd: null, sug: null, kept: null, undo: [], redo: [], ...(cd ? { cd } : {}), ...(row ? { row } : {}) };
  this.anchor = null;
  this.input.focus({ preventScroll: true });
  if (blockOf(this.h.doc(), id)?.k === 'p') this.fastId = id;
  this.draw();
  // the switch is seen: the corner ticks open out from the formula's ends (SMOOTH, never a plain fade)
  this.pagesEl.querySelectorAll('.tx-writing').forEach(el => {
    el.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3,.6,.2,1)', pseudoElement: '::before' });
    el.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.3,.6,.2,1)', pseudoElement: '::after' });
  });
  this.h.moved?.();
}

/** a click in the formula being written: the caret goes to the place nearest it. Each place the
 *  caret can stand is drawn off sight in the same size, all in one layout, and the nearest wins
 *  (across first, then up and down, so a click by a power's foot goes after it, not into it). */
export function caretAt(this: Paper, x: number, y: number) {
  const w = this.writing;
  const ms = [...this.pagesEl.querySelectorAll<HTMLElement>('.tx-writing')];
  if (!w || ms.length !== 1) return false;
  const m = ms[0], box = m.getBoundingClientRect();
  const places = w.e.places(), keep = w.e.caret;
  const probe = m.cloneNode(false) as HTMLElement;
  probe.classList.remove('tx-writing');
  probe.removeAttribute('data-id');
  Object.assign(probe.style, { visibility: 'hidden', pointerEvents: 'none' });
  const look = (l: string) => (w.cd ? mathHtml(w.cd.at.k !== undefined ? `\\scriptstyle ${l}` : l, false) : mathHtml(l, w.run < 0));
  probe.innerHTML = places.map(c => { w.e.caret = c; return `<span style="position:absolute;left:0;top:0">${look(marked(w.e))}</span>`; }).join('');
  w.e.caret = keep;
  m.after(probe);
  let best = -1, bestD = Infinity;
  [...probe.children].forEach((ch, n) => {
    const r = markAt(ch, 'tx-caret');
    if (!r) return;
    const o = (ch.firstElementChild ?? ch).getBoundingClientRect(), k = m.querySelector('.katex')?.getBoundingClientRect() ?? box;
    const cx = r.x - o.left + k.left, top = r.top - o.top + k.top;
    const dy = y < top ? top - y : y > top + r.height ? y - top - r.height : 0;
    const d = Math.abs(x - cx) + 2 * dy;
    if (d < bestD - 0.01) { bestD = d; best = n; }
  });
  probe.remove();
  if (best < 0) return false;
  w.e.caret = places[best];
  w.e.anchor = null;
  w.cmd = null;
  return true;
}

/** the formula's caret where KaTeX drew it, and the formula tinted: you see you are in maths */
export function placeMath(this: Paper) {
  const w = this.writing!;
  this.selEl.replaceChildren();
  const cd = w.cd, cn = cd ? String(cellNo(cd.cd, cd.at)) : '', an = cd ? String(arrowNo(cd.cd, cd.at)) : '';
  const ms = [...this.pagesEl.querySelectorAll<HTMLElement>('.tx-m')].filter(m => m.dataset.id === w.id && (w.run < 0 ? m.dataset.run === undefined || m.dataset.run === String(w.row ?? 0) : m.dataset.run === String(w.run))
    && (!cd || (cd.at.k === undefined ? m.dataset.cell === cn : m.dataset.arrow === an && m.dataset.side === (cd.at.side ?? 'above'))));
  // in a diagram: the arrow being drawn, or the one whose label is written, in the accent
  const grab = cd?.grab ? String(arrowNo(cd.cd, { ...cd.at, k: cd.grab.k })) : cd && cd.at.k !== undefined ? an : null;
  this.pagesEl.querySelectorAll<SVGElement>('.tx-path').forEach(p => p.classList.toggle('tx-grab', grab !== null && p.dataset.id === w.id && p.dataset.arrow === grab));
  this.pagesEl.querySelectorAll<SVGElement>('.tx-ghost').forEach(p => p.classList.toggle('tx-cdon', !!cd && p.dataset.id === w.id));
  this.pagesEl.querySelectorAll('.tx-writing').forEach(m => { if (!ms.includes(m as HTMLElement)) m.classList.remove('tx-writing'); });
  ms.forEach(m => m.classList.add('tx-writing'));
  const r = markAt(this.pagesEl, 'tx-caret');
  this.caretEl.classList.add('tx-mcaret');
  this.caretEl.hidden = !r || document.activeElement !== this.input;
  if (!r) return;
  // what was just typed rises into its place, as the stage's pieces travel (SMOOTH, not a fade)
  if (this.rise) {
    this.rise = false;
    const typed = motion() ? (r.end ? r.el : r.el.previousElementSibling) as HTMLElement | null : null;
    typed?.animate([{ transform: 'translateY(.22em) scale(.86)' }, { transform: 'none' }], { duration: 140, easing: 'cubic-bezier(.3,.6,.2,1)' });
  }
  const o = this.el.getBoundingClientRect(), z = o.width / (this.el.offsetWidth || 1);
  const left = (r.x - o.left) / z, top = (r.top - o.top) / z;
  Object.assign(this.caretEl.style, { left: `${left}px`, top: `${top}px`, height: `${Math.max(4, r.height / z)}px` });
  Object.assign(this.input.style, { left: `${left}px`, top: `${top}px` });
  this.caretEl.classList.toggle('b2');
  // a selection in the formula: one band from the caret to its other end, as tall as the taller
  const q = markAt(this.pagesEl, 'tx-sel-end');
  if (q) {
    const x0 = Math.min(r.x, q.x), x1 = Math.max(r.x, q.x);
    const y0 = Math.min(r.top, q.top), y1 = Math.max(r.top + r.height, q.top + q.height), band = document.createElement('div');
    band.style.cssText = `left:${(x0 - o.left) / z}px;top:${(y0 - o.top) / z}px;width:${(x1 - x0) / z}px;height:${(y1 - y0) / z}px`;
    this.selEl.replaceChildren(band);
  }
  this.drawSugs(ms, left);
  this.h.moved?.();
}

/** the menu above the formula: one card a choice, the first (or the one the arrows are on) lit.
 *  It sits above the line, starting at the word it replaces, and never covers the formula. */
export function drawSugs(this: Paper, ms: HTMLElement[], caretX: number) {
  const w = this.writing, s = w?.sug;
  if (w?.cd && w.cd.at.k !== undefined && !s && ms.length) return this.drawArrows(ms);
  if (!w || !s || !ms.length) { this.sugEl.hidden = true; this.sugKey = ''; clearTimeout(this.sugTimer); return; }
  const auto = !!w.auto, key = (auto ? 'auto|' : '') + s.word + '|' + s.items.map(i => i[0]).join('|');
  if (key !== this.sugKey) {
    const look = (t: string) => katex.renderToString(t.replace(/\{\}/g, '{\\square}').replace(/\[\]/g, '[\\square]'), { throwOnError: false, output: 'html', strict: 'ignore', displayMode: false });
    this.sugEl.innerHTML = '<div class="sg-row">' + s.items.map(([t, name], i) => `<button type="button" data-i="${i}" title="${esc(name)}"><span class="sg-look">${look(t)}</span><span class="sg-name">${esc(name)}</span></button>`).join('') + '</div>'
      + `<div class="tx-sugs-k">${auto ? '←→ other forms · ⌫ back to letters' : '←→ choose · Tab takes · Esc keeps'}</div>`;
    const fresh = this.sugEl.hidden;
    this.sugKey = key;
    clearTimeout(this.sugTimer);
    const show = () => {
      this.sugEl.hidden = false;
      if (fresh) this.sugEl.animate([{ transform: 'translateY(6px) scale(.97)' }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.3,.6,.2,1)' });
    };
    // a word that may still grow (in → int, a capital R) shows its menu only when you pause on it, so
    // fast typing never flickers through ∈ on the way to ∫; a word already made maths shows at once
    if (auto || !fresh) show();
    else {
      this.sugEl.hidden = true;
      this.sugTimer = window.setTimeout(() => { if (this.sugKey === key && this.writing?.sug) { show(); this.placeMath(); } }, 320);
      return;
    }
  }
  this.sugEl.querySelectorAll<HTMLElement>('[data-i]').forEach((b, i) => b.classList.toggle('on', i === s.on));
  // above the line the formula stands on, from where the word starts
  const o = this.el.getBoundingClientRect(), z = o.width / (this.el.offsetWidth || 1);
  const top = Math.min(...ms.map(m => m.getBoundingClientRect().top));
  const h = this.sugEl.offsetHeight, wd = this.sugEl.offsetWidth;
  const x = Math.max(4, Math.min(this.el.clientWidth - wd - 4, caretX - 14));
  Object.assign(this.sugEl.style, { left: `${x}px`, top: `${(top - o.top) / z - h - 8}px` });
}

/** over an arrow whose label is written: its looks, the one it has lit (↑↓ or a click changes it) */
export function drawArrows(this: Paper, ms: HTMLElement[]) {
  const d = this.writing!.cd!, a = cellAt(d.cd, d.at.r, d.at.c).arrows[d.at.k!];
  if (!a) return;
  const key = 'arrows';
  if (this.sugKey !== key) {
    const look = (t: string) => katex.renderToString(t, { throwOnError: false, output: 'html', strict: 'ignore' });
    this.sugEl.innerHTML = '<div class="sg-row tx-arrows">' + ARROWS.map((x, i) => `<button type="button" data-k="${i}" title="${esc(x.name)}"><span class="sg-look">${look(x.look)}</span></button>`).join('') + '</div>'
      + '<div class="tx-sugs-k"><b class="tx-arrow-name"></b> · ↑↓ another arrow · Tab label to the other side · Alt+arrows move its end · Esc back</div>';
    const fresh = this.sugEl.hidden;
    this.sugKey = key;
    this.sugEl.hidden = false;
    if (fresh) this.sugEl.animate([{ transform: 'translateY(6px) scale(.97)' }, { transform: 'none' }], { duration: 160, easing: 'cubic-bezier(.3,.6,.2,1)' });
  }
  const on = arrowLook(a);
  this.sugEl.querySelectorAll<HTMLElement>('[data-k]').forEach((b, i) => b.classList.toggle('on', i === on));
  this.sugEl.querySelector('.tx-arrow-name')!.textContent = ARROWS[on].name;
  const o = this.el.getBoundingClientRect(), z = o.width / (this.el.offsetWidth || 1);
  const paths = [...this.pagesEl.querySelectorAll<SVGElement>('.tx-path.tx-grab')];
  const rs = [...ms, ...paths].map(m => m.getBoundingClientRect());
  const top = Math.min(...rs.map(r => r.top)), mid = (Math.min(...rs.map(r => r.left)) + Math.max(...rs.map(r => r.right))) / 2;
  const h = this.sugEl.offsetHeight, wd = this.sugEl.offsetWidth;
  const x = Math.max(4, Math.min(this.el.clientWidth - wd - 4, (mid - o.left) / z - wd / 2));
  Object.assign(this.sugEl.style, { left: `${x}px`, top: `${(top - o.top) / z - h - 8}px` });
}

/** an arrow's look picked in its menu */
export function arrowTake(this: Paper, i: number) {
  const d = this.writing?.cd, a = d && d.at.k !== undefined ? cellAt(d.cd, d.at.r, d.at.c).arrows[d.at.k] : undefined;
  if (!a) return;
  a.kind = ARROWS[i].kind; if (ARROWS[i].dash) a.dash = 'dashed'; else delete a.dash;
  this.cdSave();
}

/** the formula as it is, kept before a key changes it */
export function snap(this: Paper) {
  const w = this.writing!;
  const now = { root: JSON.stringify(w.e.root), caret: JSON.stringify(w.e.caret) };
  const last = w.undo[w.undo.length - 1];
  if (last && last.root === now.root && last.caret === now.caret) return;
  w.undo.push(now);
  if (w.undo.length > 300) w.undo.shift();
  w.redo = [];
}
/** Ctrl+Z (back) or Ctrl+Y (forward) inside the formula; false when there is nothing to step to */
export function step(this: Paper, back: boolean): boolean {
  const w = this.writing!, from = back ? w.undo : w.redo, to = back ? w.redo : w.undo;
  const s = from.pop();
  if (!s) return false;
  to.push({ root: JSON.stringify(w.e.root), caret: JSON.stringify(w.e.caret) });
  w.e.root = JSON.parse(s.root);
  w.e.caret = JSON.parse(s.caret);
  w.e.anchor = null;
  w.cmd = null;
  this.sync();
  return true;
}

/** the formula written back into the document, and set again */
export function sync(this: Paper, step = false) {
  const w = this.writing;
  if (!w) return;
  const doc = this.h.doc(), b = blockOf(doc, w.id), latex = w.e.latex;
  if (b?.k === 'p' && b.runs[w.run]?.t === 'math') { const r = b.runs[w.run] as MathRun; r.latex = latex; delete r.src; }
  else if (b?.k === 'math' && w.cd) { setPart(w.cd.cd, w.cd.at, latex); b.latex = cdLatex(w.cd.cd); }
  else if (b?.k === 'math') setRow(b, w.row ?? 0, latex);
  this.suggest();
  this.h.changed(step);
  if (b?.k === 'p') this.fastId = w.id;
  this.draw();
  this.reveal();
}

/** the document's own words (its \newcommand macros) */
export function mine(this: Paper) { return ownWords(this.h.doc().preamble); }

/** the chips for the letters before the caret, if they are a word */
export function suggest(this: Paper) {
  const w = this.writing;
  if (!w || w.auto) return;
  // letters given back by ⌫ stay letters: no menu on them until a key that is not a letter
  const L = w.cmd === null && !w.e.anchor && !w.noAuto && !w.e.inText() ? w.e.letters() : '';
  const s = L ? wordsFor(L, this.mine()) : null;
  const sig = L + JSON.stringify(w.e.caret);
  w.sug = s && w.kept !== sig ? { ...s, on: w.sug?.word === s.word ? w.sug.on : 0 } : null;
}

/** chip i taken: its word becomes its maths */
export function takeSug(this: Paper, i: number) {
  const w = this.writing!, s = w.sug!;
  w.e.take(s.word.length, s.items[i][0]);
  w.sug = null;
}
/** a chip clicked in the toolbar */
export function mathTake(this: Paper, i: number) {
  const w = this.writing;
  if (!w?.sug) return;
  this.snap();
  // a word already made maths: the form clicked takes its place
  if (w.auto) {
    const a = w.auto;
    w.e.root = JSON.parse(a.root); w.e.caret = JSON.parse(a.caret); w.e.anchor = null;
    w.e.take(a.word.length, a.items[i][0]);
    w.auto = null; w.sug = null;
    return this.sync(true);
  }
  this.takeSug(i);
  this.sync(true);
}
/** a maths button in the toolbar: a key (^ _ /) or a piece of LaTeX with slots to fill */
export function mathInsert(this: Paper, k: string) {
  const w = this.writing;
  if (!w) return;
  this.snap();
  if (k === '^' || k === '_' || k === '/') w.e.key(k); else w.e.take(0, k);
  this.input.focus({ preventScroll: true });
  this.sync(true);
}

/** characters typed in a formula: into its tree; \name becomes a command when the name ends */
export function mathType(this: Paper, s: string) {
  const w = this.writing!;
  this.snap();
  for (const c of s) {
    const letter = /[a-zA-Z]/.test(c);
    // a word that became maths at once: any key but the menu's own lets its menu go
    if (w.auto) { w.auto = null; w.sug = null; }
    if (!letter) w.noAuto = false;
    // chips showing: a letter goes on with the word, any other key (a space, a digit, a sign) takes
    // the first and then does what it does (sin2x is sin 2x: a digit is maths, never a pick)
    // a subscript after a word with an operator among its forms (inf_x): the operator, as in LaTeX
    if (w.cmd === null && w.sug && !letter) this.takeSug(c === '_' && !w.sug.on ? Math.max(0, w.sug.items.findIndex(([t]) => /^\\(inf|sup|lim|max|min|limsup|liminf)$/.test(t))) : w.sug.on);
    // a word waiting (in, sin) and a letter that can't go on with it: the word, then the letter
    else if (w.cmd === null && w.sug && ends(w.e.letters(), w.sug.word, c, this.mine())) this.takeSug(w.sug.on);
    if (w.cmd !== null) {
      if (/[a-zA-Z]/.test(c)) { w.cmd += c; continue; }
      const name = w.cmd;
      w.cmd = null;
      // \begin{pmatrix} … \end{pmatrix} as LaTeX types it: the name in braces is the environment's
      if ((name === 'begin' || name === 'end') && c === '{') { w.cmd = ''; w.env = name; continue; }
      if (w.env) {
        const env = w.env; w.env = undefined;
        if (env === 'begin' && name === 'tikzcd') { this.command('grid:tikzcd'); return; }
        if (env === 'begin') w.e.command(name, true);
        else w.e.leave(name);
        if (c === '}') continue;
      }
      // \ and a sign: the control symbols LaTeX has (\{ \, \|); any other sign is just itself
      if (!name) {
        // \\ ends a row: in a matrix its row, in a line of maths the line (a derivation's next row)
        if (c === '\\') { if (w.run < 0 && !w.cd && !w.e.inEnv()) this.newRow(); else w.e.key('newrow'); continue; }
        if (c === '{') { w.e.bracket('\\{'); continue; }
        if (c === '}') { w.e.closeBracket('\\}'); continue; }
        if ('{},;:!| #%&$_'.includes(c)) { if (c !== ' ') w.e.insert({ k: 'sym', t: '\\' + c }); continue; }
      }
      else if (name === 'left' && '([|.'.includes(c)) { w.e.openDelim(c); continue; }
      else if (this.mine()[name] !== undefined) w.e.take(0, this.mine()[name]);
      // \frac12 (a character right after the name) is TeX's one-token reading; \frac then a space is the structure, Tab between its slots
      else w.e.command(name, c !== ' ');
      if (c === ' ') continue;
    }
    if (c === '`' || c === '$') {
      // `` (or $$) on an empty line: a line of maths of its own
      const doc = this.h.doc(), b = blockOf(doc, w.id);
      if (!w.e.root.length && b?.k === 'p' && b.runs.length === 1) {
        this.writing = null;
        const m: MBlock = { id: b.id, k: 'math', latex: '', lines: [], ...(b.box ? { box: b.box } : {}) };
        doc.blocks[doc.blocks.indexOf(b)] = m;
        this.h.changed();
        return this.openBlock(m);
      }
      this.close(true, 1);
      return;
    }
    if (c === '\\') { w.cmd = ''; continue; }
    if (c === '\n') continue;
    // the differential after an integral, typed with a space before it, as books set it: f(x)\,dx
    if (c === 'd' && w.gap === JSON.stringify(w.e.caret) && w.e.row().slice(0, w.e.caret.i).some(a => a.k === 'sym' && /^\\i*o?int$/.test(a.t))) w.e.insert({ k: 'sym', t: '\\,' });
    w.gap = null;
    w.e.key(c);
    if (c === ' ') w.gap = JSON.stringify(w.e.caret);
    this.rise = c !== ' ';
    this.suggest();
    // a word with nothing else it could become is maths the moment it is typed (pi, sqrt, theta),
    // as in Desmos; its menu stays open on the other forms (←→), and ⌫ gives the letters back
    const n = w.cmd === null && letter && !w.noAuto && !w.e.inText() ? now(w.e.letters(), this.mine()) : null;
    if (n) {
      const back = { root: JSON.stringify(w.e.root), caret: JSON.stringify(w.e.caret) };
      this.snap();
      w.e.take(n.word.length, n.items[0][0]);
      w.auto = { ...back, word: n.word, items: n.items, on: 0 };
      w.sug = n.items.length > 1 ? { ...n, on: 0 } : null;
    }
  }
  this.sync();
}

/** keys on a formula being written (characters come as typed text: mathType) */
export function mathKey(this: Paper, e: KeyboardEvent) {
  const w = this.writing!, ed = w.e;
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const { id, run } = w, row = w.row ?? 0; this.close(true, 1); return this.h.work?.(id, run < 0 && row ? row : run); }
  // undo and redo step through the formula's keys; past its first key they are the page's
  if (mod && /^[zZyY]$/.test(e.key)) {
    const back = /^[zZ]$/.test(e.key) && !e.shiftKey;
    e.preventDefault(); e.stopPropagation();
    if (this.step(back)) return;
    if (!back) return;
    // in a diagram: its last change undone, and you go on writing it where you were
    if (w.cd) {
      const { id } = w, at = w.cd.at;
      this.writing = null;
      this.h.undo?.();
      const b = blockOf(this.h.doc(), id);
      if (b?.k === 'math' && readCD(b.latex)) this.openBlock(b, null, at);
      return;
    }
    this.close(true, 1);
    return this.h.undo?.();
  }
  if (w.cd && this.cdKey(e)) return;
  // a selection in the formula: Shift+arrows grow it, Ctrl+A takes the whole formula
  if (mod && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); e.stopPropagation(); w.cmd = null; ed.selectAll(); return this.sync(); }
  if (e.shiftKey && !mod && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) {
    e.preventDefault();
    w.cmd = null; w.sug = null;
    if (e.key === 'Home' || e.key === 'End') { const n = e.key === 'Home' ? 0 : ed.row().length; if (!ed.anchor) ed.anchor = { ...ed.caret }; ed.caret = { path: ed.caret.path, i: n }; if (ed.anchor.i === n) ed.anchor = null; }
    else ed.select(e.key === 'ArrowLeft' ? -1 : 1);
    return this.sync();
  }
  if (mod || e.altKey) return;
  const done0 = (fn: () => void) => { e.preventDefault(); fn(); };
  if (ed.anchor && (e.key.startsWith('Arrow') || e.key === 'Escape' || e.key === 'Home' || e.key === 'End')) {
    return done0(() => { if (e.key.startsWith('Arrow')) ed.key(e.key); else ed.anchor = null; this.sync(); });
  }
  if (w.auto) {
    const a = w.auto, back = () => { w.e.root = JSON.parse(a.root); w.e.caret = JSON.parse(a.caret); w.e.anchor = null; };
    // the other forms of what the word became, in its place (the formula shows each as you go)
    if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && a.items.length > 1) return done0(() => {
      a.on = (a.on + (e.key === 'ArrowRight' ? 1 : -1) + a.items.length) % a.items.length;
      back();
      w.e.take(a.word.length, a.items[a.on][0]);
      if (w.sug) w.sug.on = a.on;
      this.rise = true;
      this.sync();
    });
    // ⌫ at once: the letters as typed (they stay letters until a key that is not a letter)
    if (e.key === 'Backspace') return done0(() => { this.snap(); back(); w.auto = null; w.sug = null; w.noAuto = true; this.sync(); });
    if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Enter') return done0(() => { w.auto = null; w.sug = null; this.placeMath(); });
    w.auto = null; w.sug = null;
  }
  if (w.sug) {
    const s = w.sug;
    // the arrows move between the choices while the menu is open; a lone capital (R, N) is
    // mostly a variable, so there they still move the caret (as R^2 then → must leave the power)
    if (e.key.startsWith('Arrow') && !this.sugEl.hidden) return done0(() => { s.on = (s.on + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + s.items.length) % s.items.length; this.placeMath(); });
    // a menu not shown yet (you didn't pause): the word is taken and the key does what it always does
    if (this.sugEl.hidden && (e.key === 'Escape' || e.key === 'Tab' || e.key === 'Enter')) { this.snap(); this.takeSug(s.on); w.sug = null; }
    else {
      if (e.key === 'Escape') return done0(() => { w.kept = w.e.letters() + JSON.stringify(w.e.caret); w.sug = null; this.placeMath(); });
      if (e.key === 'Tab' || e.key === 'Enter') return done0(() => { this.snap(); this.takeSug(s.on); this.sync(true); });
    }
  }
  const pending = w.cmd !== null;
  const top = !ed.caret.path.length, atEnd = top && ed.caret.i === ed.root.length, atStart = top && ed.caret.i === 0;
  const doc = this.h.doc(), b = blockOf(doc, w.id);
  const done = (fn: () => void) => { e.preventDefault(); fn(); };
  switch (e.key) {
    case 'Backspace':
      this.snap();
      if (pending) return done(() => { w.cmd = w.cmd!.length ? w.cmd!.slice(0, -1) : null; if (w.cmd === '') w.cmd = ''; this.sync(); });
      // an empty row of a derivation goes, and you are at the end of the row above
      if (!ed.root.length && w.run < 0 && !w.cd && b?.k === 'math' && b.lines.length && handRows(b)) return done(() => this.dropRow());
      // at the start of a row: it joins the row above (the caret where they meet), as lines of text do
      if (atStart && !ed.anchor && (w.row ?? 0) > 0 && !w.cd && b?.k === 'math' && handRows(b)) return done(() => this.joinRow());
      if (!ed.root.length) return done(() => this.close(true, -1));
      return done(() => { ed.key('Backspace'); this.sync(); });
    case 'Escape': return done(() => { if (pending) { w.cmd = null; w.env = undefined; return this.sync(); } this.close(true, 1); });
    case 'Enter': case 'Tab':
      // Shift+Enter (as \\ does): the next row of a derivation, lined up at its =
      if (e.key === 'Enter' && e.shiftKey && w.run < 0 && !w.cd && !ed.inEnv() && b?.k === 'math' && handRows(b)) return done(() => { if (pending) this.mathType(' '); this.newRow(); });
      if (pending) return done(() => this.mathType(' '));
      if (e.key === 'Tab' && !top) return done(() => { ed.key('Tab'); this.sync(); });
      if (e.key === 'Enter' && ed.inEnv()) return done(() => { this.snap(); ed.key('newrow'); this.sync(); });
      // Enter after a line of maths writes on under it (a new paragraph when words don't follow)
      if (e.key === 'Enter' && b?.k === 'math' && ed.root.length) {
        const i = doc.blocks.indexOf(b), next = doc.blocks[i + 1];
        if (next?.k !== 'p' || next.list) doc.blocks.splice(i + 1, 0, { id: blockId(), k: 'p', runs: [], ...(b.box ? { box: b.box } : {}) });
      }
      return done(() => this.close(true, 1));
    case 'ArrowRight': if (pending) return done(() => this.mathType(' ')); if (atEnd) return done(() => { if (!this.toRow(1, 'start')) this.close(true, 1); }); return done(() => { ed.key('ArrowRight'); this.sync(); });
    case 'ArrowLeft': if (atStart && !pending) return done(() => { if (!this.toRow(-1, 'end')) this.close(true, -1); }); return done(() => { if (pending) w.cmd = null; ed.key('ArrowLeft'); this.sync(); });
    // up and down inside the formula (a fraction's top and bottom); at its edge, the row above or below
    case 'ArrowUp': case 'ArrowDown': return done(() => {
      const was = JSON.stringify(ed.caret), x = markAt(this.pagesEl, 'tx-caret')?.x;
      ed.key(e.key);
      if (JSON.stringify(ed.caret) === was && this.toRow(e.key === 'ArrowUp' ? -1 : 1, x ?? 'end')) return;
      this.sync();
    });
    case 'Delete': this.snap(); return done(() => { ed.key('Delete'); this.sync(); });
    case 'Home': return done(() => { ed.anchor = null; ed.caret = { path: [], i: 0 }; this.sync(); });
    case 'End': return done(() => { ed.anchor = null; ed.caret = { path: [], i: ed.root.length }; this.sync(); });
  }
}

/** the formula closes: an empty one goes; the caret stands after it (dir 1) or before it (-1) */
export function close(this: Paper, back: boolean, dir: -1 | 1 = 1) {
  const w = this.writing;
  if (!w) return;
  // a \command or a word still being typed is what was meant: \rangle, sin, then out
  if (w.cmd && !w.env) { const name = w.cmd; w.cmd = null; if (this.mine()[name] !== undefined) w.e.take(0, this.mine()[name]); else w.e.command(name, true); }
  else if (w.cmd === null && w.sug && !w.auto) this.takeSug(w.sug.on);
  w.cmd = null; w.env = undefined;
  // scripts left empty go (x^{} is x): what is kept is what was written (and a \command the
  // closing key ended, \rangle$, is in it)
  w.e.tidy();
  if (w.cd) { setPart(w.cd.cd, w.cd.at, w.e.latex); w.cd.grab = null; trimCD(w.cd.cd); const b = blockOf(this.h.doc(), w.id); if (b?.k === 'math') b.latex = cdLatex(w.cd.cd); this.h.changed(); }
  else this.sync();
  // a derivation's empty rows go (an empty first row: the next is first)
  const b1 = blockOf(this.h.doc(), w.id);
  if (b1?.k === 'math' && w.run < 0 && !w.cd && b1.lines.length && handRows(b1)) {
    b1.lines = b1.lines.filter(l => l.latex.trim());
    if (!b1.latex.trim() && b1.lines.length) b1.latex = b1.lines.shift()!.latex;
  }
  this.writing = null;
  this.pagesEl.querySelectorAll('.tx-writing, .tx-cdon, .tx-grab').forEach(m => m.classList.remove('tx-writing', 'tx-cdon', 'tx-grab'));
  const doc = this.h.doc(), b = blockOf(doc, w.id);
  const empty = w.cd ? !w.cd.cd.rows.some(r => r.some(c => c.obj.trim() || c.arrows.length)) : b1?.k === 'math' && w.run < 0 ? !b1.latex.trim() && !b1.lines.length : !w.e.root.length;
  if (empty && w.cd) { const b0 = blockOf(this.h.doc(), w.id); if (b0?.k === 'math') b0.latex = ''; }
  let p: Pos | null = null;
  if (b?.k === 'p' && w.run >= 0) {
    if (empty) { b.runs.splice(w.run, 1); }
    p = empty ? normal(doc, { id: b.id, run: Math.max(0, w.run - 1), at: Infinity }) : normal(doc, { id: b.id, run: w.run, at: dir > 0 ? 1 : 0 });
    if (empty && w.run === 0) p = start(doc, b.id);
  } else if (b?.k === 'math' && empty && !b.lines.length) {
    // an empty line of maths goes back to being an empty line
    doc.blocks[doc.blocks.indexOf(b)] = { id: b.id, k: 'p', runs: [], ...(b.box ? { box: b.box } : {}) };
    p = start(doc, b.id);
  } else if (b?.k === 'math') {
    const ids = writable(doc), i = doc.blocks.indexOf(b);
    const next = doc.blocks.slice(i + 1).find(x => ids.includes(x.id)), prev = doc.blocks.slice(0, i).reverse().find(x => ids.includes(x.id));
    p = dir > 0 && next ? start(doc, next.id) : prev ? end(doc, prev.id) : null;
  }
  this.h.changed(true);
  if (b?.k === 'p') this.fastId = b.id;
  this.draw();
  if (back && p) this.focus(p);
  else if (back) this.place();
}
