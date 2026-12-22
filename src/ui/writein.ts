// Write it (Shift + I): the aimed piece becomes what you type, right where it stands. A menu asks for
// the name of a rule; here you write the next form of the piece, as on paper, and the line around it
// makes room and is never copied. It lands only if it is equal. A ? stands for what you don't know
// yet ((x + ?)² − ?) and is filled in (engine/holes.ts). On the whole line it is the next line, held
// to the same solutions (engine/judge.ts).
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { LETS, Node, find, relOf, walk } from '../engine/ast';
import { apartAt, rewriteAs } from '../engine/general';
import { fillHoles } from '../engine/holes';
import { nextLine } from '../engine/judge';
import { toLatex } from '../engine/latex';
import { Checked, CheckedResult, isErr } from '../engine/moves';
import { toText } from '../engine/print';
import type { Glyph, Hole } from '../render/layout';
import type { Transition } from '../render/stage';
import { field } from './mathfield';
import { mathLabel } from './mathlabel';
import { sound } from './sound';
import { $ } from './shared';
import type { App } from './app';

export interface WriteIn {
  /** the room it takes in the line, in parts of the letters' size */
  hole: Hole;
  /** where its left edge stands, so the line makes room to the right as on paper */
  left: number;
  /** the line it stands on, which stays put however tall what is written gets */
  base: number;
  piece: Node;
  /** what it was, as the field writes it */
  was: string;
  /** what it comes to now: a step, or why not (typing: nothing said yet) */
  now: { ok: Checked; found: Node[] } | { no: string } | null;
  timer?: number;
}

/** every piece of it: in a sum it melts into, its own name is gone */
const idsIn = (n: Node) => { const out = new Set<string>(); walk(n, m => { out.add(m.id); }); return out; };

/** Shift + I, or Tab + =: the aimed piece (the whole line when none is) opened where it stands */
export function openWriteIn(this: App) {
  const e = this.eq;
  if (!e) return;
  const piece = this.sel && this.sel !== 'eq' ? find(e, this.sel) : relOf(e) === 'expr' ? e.lhs : e;
  if (!piece || !this.stage.box(piece.id)) return this.refuse('Aim at the piece you want to write differently.');
  if (this.hub) this.closeHub(false);
  const F = field('writein-field');
  this.sel = piece.k === 'eq' ? 'eq' : piece.id;
  // where its own letters start: the + of the sum before it and the brackets a product gives it stay out
  const outer = (g: Glyph) => (g.kind === 'sign' && !g.minus && g.owners[g.owners.length - 1] === piece.id) || (g.kind === 'paren' && (piece.k === 'add' || piece.k === 'neg' || piece.k === 'num') && g.owners[g.owners.length - 1] === piece.id);
  const left = this.stage.ox + Math.min(...this.stage.layout!.glyphs.filter(g => (piece.k === 'eq' || g.owners.includes(piece.id)) && !outer(g)).map(g => g.x));
  this.writeIn = { hole: { id: piece.id, w: 0, asc: 0, desc: 0 }, left, base: this.stage.baseline, piece, was: '', now: null };
  this.setMode('in');
  $('writein').hidden = false;
  F.setLatex(toLatex(piece));
  this.writeIn.was = F.value;
  F.focus();
  F.select();
  this.fitWriteIn({ quick: true, wrote: { ids: idsIn(piece) } });
  this.showWriteIn();
  this.renderHints();
  sound.tick(2);
}

/** the line makes room for what is written so far, and the field is set on its baseline */
export function fitWriteIn(this: App, tr: Transition = { quick: true }) {
  const W = this.writeIn;
  if (!W) return;
  const host = $('writein'), size = parseFloat(host.style.fontSize) || this.stage.layout!.glyphs[0].s;
  host.style.fontSize = `${size}px`;
  const box = (q: string) => host.querySelector(q)!.getBoundingClientRect(), root = box('.mq-root-block'), line = box('.base'), plain = box('.plain > span');
  const parts = [...host.querySelectorAll('.mq-root-block *')].filter(x => !x.childElementCount && !x.closest('.mq-cursor, .mq-textarea')).map(x => x.getBoundingClientRect()).filter(r => r.width && r.height);
  const top = Math.min(plain.top, ...parts.map(r => r.top)), bottom = Math.max(plain.bottom, ...parts.map(r => r.bottom));
  // the box around a letter is taller than the letter: that much is taken off both ends
  const over = (line.top - plain.top) / size - 0.7, under = (plain.bottom - line.top) / size - 0.21;
  W.hole = { id: W.hole.id, w: Math.max(0.5, root.width / size), asc: (line.top - top) / size - over, desc: (bottom - line.top) / size - under };
  this.renderMain(tr);
}

/** the field over the room the line left it (after every drawing of the stage) */
export function placeWriteIn(this: App) {
  const W = this.writeIn, g = W && this.stage.hole();
  if (!W || !g) return;
  const host = $('writein');
  host.style.fontSize = `${g.s}px`;
  host.style.left = `${g.x}px`;
  const line = host.querySelector<HTMLElement>('.base')!;
  host.style.top = `${g.base! - line.offsetTop}px`;
}

export function onWriteIn(this: App) {
  const W = this.writeIn;
  if (!W) return;
  this.fitWriteIn();
  clearTimeout(W.timer);
  const text = field('writein-field').value, before = W.now && 'ok' in W.now;
  // a ? is searched for, so it waits for the hand to stop a moment
  if (text.includes('?')) W.timer = window.setTimeout(() => { if (this.writeIn === W) { W.now = this.readWriteIn(); this.showWriteIn(); if ('ok' in W.now) sound.tick(4); } }, 140);
  W.now = text.includes('?') ? null : this.readWriteIn();
  if (W.now && 'ok' in W.now && !before) sound.tick(4);
  this.showWriteIn();
}

/** what is written, held against the piece it stands for */
export function readWriteIn(this: App): NonNullable<WriteIn['now']> {
  const W = this.writeIn!, F = field('writein-field'), text = F.value.trim(), e = this.eq;
  if (!text) return { no: 'Type what it becomes.' };
  if (text === W.was) return { no: '' };
  if (W.piece.k === 'eq') { const r = nextLine(e, text); return isErr(r) ? { no: r.error } : { ok: r, found: [] }; }
  let form: Node | string = text, found: Node[] = [];
  if (text.includes('?')) {
    const f = fillHoles(W.piece, text);
    if ('error' in f) return { no: f.error };
    form = f.form; found = f.values;
  }
  // a name on the side (t = x + 1/x) stands for something, so only the check itself knows
  const at = typeof form === 'string' && ![...LETS.keys()].some(l => text.includes(l)) ? apartAt(W.piece, form) : null;
  if (at) return { no: at };
  const r: CheckedResult = rewriteAs(e, W.piece.id, form);
  return isErr(r) ? { no: r.error } : { ok: r, found };
}

/** what is said about it: the box closes in its colour when it holds, the ? found are named under the line */
export function showWriteIn(this: App, asked = false) {
  const W = this.writeIn, note = $('writein-note'), now = W?.now ?? null, ok = !!now && 'ok' in now;
  $('sel').classList.toggle('open', !!W);
  $('sel').classList.toggle('holds', ok);
  if (!W) { note.hidden = true; return; }
  const says = ok ? now.found.map(n => `? = ${toText(n)}`) : asked && now && 'no' in now && now.no ? [now.no] : [];
  note.classList.toggle('no', !ok);
  if (note.dataset.says !== says.join('|')) { note.dataset.says = says.join('|'); note.replaceChildren(...says.map(t => { const s = document.createElement('span'); s.append(mathLabel(t)); return s; })); }
  note.hidden = !says.length;
  if (says.length) this.place(note);
  this.renderHints();
}

export function writeInKey(this: App, e: KeyboardEvent): boolean {
  if (e.key === 'Escape') { this.closeWriteIn(); return true; }
  if (e.key !== 'Enter' || e.shiftKey) return false;
  this.commitWriteIn();
  return true;
}

export function commitWriteIn(this: App) {
  const W = this.writeIn!;
  clearTimeout(W.timer);
  const now = this.readWriteIn();
  W.now = now;
  if ('no' in now) {
    if (!now.no) return this.closeWriteIn();
    this.showWriteIn(true);
    $('writein').animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3,.7,.3,1)' });
    return sound.refuse();
  }
  const from = this.stage.hole();
  this.shutWriteIn();
  const put = now.ok.select ? find(now.ok.eq, now.ok.select)! : now.ok.eq;
  this.apply(now.ok, 1.05, { wrote: { ids: idsIn(put), x: from?.x, base: from?.base, fresh: now.found.map(n => n.id) } });
}

/** the bar while it is open */
export function writeInHints(this: App): string {
  const now = this.writeIn?.now;
  return `<span class="aside">${now && 'ok' in now ? 'Equal. <kbd class="wide">Enter</kbd> puts it in.' : 'Type what it becomes, with <kbd>?</kbd> for what you don’t know yet.'}</span><span class="hint"><kbd>Esc</kbd> as it was</span>`;
}

/** Esc: as it was */
export function closeWriteIn(this: App) {
  const W = this.writeIn, from = this.stage.hole();
  if (!W) return;
  this.shutWriteIn();
  this.renderMain({ quick: true, wrote: { ids: idsIn(W.piece), x: from?.x, base: from?.base } });
}
/** the field put away; whoever calls it draws the line */
export function shutWriteIn(this: App) {
  clearTimeout(this.writeIn?.timer);
  this.writeIn = null;
  this.showWriteIn();
  $('writein').hidden = true;
  field('writein-field').blur();
  this.giveBackRoom();
  this.setMode('solve');
  this.renderHints();
}
