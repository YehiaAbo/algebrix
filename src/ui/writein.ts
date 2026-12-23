// Write it (?): the aimed piece becomes what you type, right where it stands. A menu asks for the name of
// a rule; here you write the next form of the piece, as on paper, and the line around it makes room and is
// never copied. Write the part you know: what is missing stands after it in colour as you type, (x + 3)²
// and then − 7 (engine/rest.ts). A ? anywhere is what you don't know there, and its value stands in its
// place (engine/holes.ts); a new letter is one too. ↓ goes through the usual forms, ? and all. Enter puts
// in what you see, Tab makes it yours to type on from. It lands only if it is equal. On the whole line it
// is the next line, held to the same solutions (engine/judge.ts, engine/holeline.ts).
// Name it (b) is written the same way: the piece becomes u, r², I(t), where it stands, and under the line
// is what that says. ↓ goes through the names it is likely to get (engine/names.ts).
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { LETS, Node, add, find, num, relOf, symbols, walk } from '../engine/ast';
import { Named, apartAt, rewriteAs } from '../engine/general';
import { formsFor } from '../engine/holeforms';
import { fillLine } from '../engine/holeline';
import { fillHoles, unknownsIn } from '../engine/holes';
import { nextLine } from '../engine/judge';
import { toLatex } from '../engine/latex';
import { Checked, isErr } from '../engine/moves';
import { parseEquation, parseExpr } from '../engine/parse';
import { worthBy } from '../engine/givens';
import { toText } from '../engine/print';
import { restOf, restOfLine } from '../engine/rest';
import type { Glyph, Hole } from '../render/layout';
import type { Transition } from '../render/stage';
import { field } from './mathfield';
import { mathLabel } from './mathlabel';
import { carryAim } from './nav';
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
  /** what is written there now, as far as it can be read: brackets stand round it only when that needs them */
  as?: Node;
  /** what it was, as the field writes it */
  was: string;
  /** what it comes to now, or why not (typing: nothing said yet) */
  now: Written | { no: string } | null;
  /** how long that took to work out the last time, ms: what is quick is there with the letter itself */
  took: number;
  timer?: number;
  /** b: the names it is likely to get, and the one in the line now, as the field writes it */
  names?: { all: string[]; at: number; now: string };
  /** the usual forms gone through so far (↓), and the one in the line now, as the field writes it */
  forms?: { more: ReturnType<typeof formsFor>; all: string[]; at: number; now: string };
}
/** a step that is what was written, with what had to be found for it */
interface Written {
  ok: Checked;
  /** the whole of it, to go on typing from */
  all: Node;
  /** what each ? is, then each new letter; the letters' names; and the pieces those are in it */
  values: Node[]; names: (string | null)[]; put: string[];
  /** what goes after the end (LaTeX) */
  tail: string;
  /** the fact it is so by, when it isn't always */
  since?: string;
  /** true, but it says little, or a new letter may be the start of a name (s for sin): shown only once the hand rests */
  dull?: boolean;
  /** b: the name, and what it stands for */
  named?: Named;
}
/** worked out faster than this it is there with the letter you typed; slower than LATE, once the hand stops, ms */
const QUICK = 9, LATE = 45, PAUSE = 120, REST = 500;

/** every piece of it: in a sum it melts into, its own name is gone */
const idsIn = (n: Node) => { const out = new Set<string>(); walk(n, m => { out.add(m.id); }); return out; };

/** ?: the aimed piece (the whole line when none is) opened where it stands. names (b): what it may be called */
export function openWriteIn(this: App, names?: string[]) {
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
  this.writeIn = { hole: { id: piece.id, w: 0, asc: 0, desc: 0 }, left, base: this.stage.baseline, piece, was: '', now: null, took: 0 };
  this.setMode('in');
  $('writein').hidden = false;
  F.setLatex(toLatex(piece));
  this.writeIn.was = F.value;
  if (names) { F.value = names[0]; this.writeIn.names = { all: names, at: 0, now: F.value }; }
  F.focus();
  F.select();
  this.fitWriteIn({ quick: true, wrote: { ids: idsIn(piece) } });
  if (names) this.settleWriteIn(); else this.showWriteIn();
  this.renderHints();
  sound.tick(2);
}

/** a power stands as high as what it is on: up at the top of (x/2)², as render/layout.ts sets it */
function liftPowers(host: HTMLElement) {
  host.querySelectorAll<HTMLElement>('.mq-supsub.mq-sup-only').forEach(sup => {
    let on = sup.previousElementSibling;
    while (on?.classList.contains('mq-cursor')) on = on.previousElementSibling;
    if (!on?.matches('.mq-bracket-container, .mq-fraction, .mq-sqrt-container')) return;
    // (where the line runs, told by something of no size on it)
    const at = document.createElement('i');
    at.className = 'base';
    sup.before(at);
    const size = parseFloat(getComputedStyle(sup).fontSize) / 0.62, high = (at.getBoundingClientRect().top - on.getBoundingClientRect().top) / size;
    at.remove();
    sup.style.verticalAlign = `${(Math.max(0.51, high - 0.29) / 0.62).toFixed(3)}em`;
  });
}

/** the line makes room for what is written so far, and the field is set on its baseline */
export function fitWriteIn(this: App, tr: Transition = { quick: true }) {
  const W = this.writeIn;
  if (!W) return;
  const host = $('writein'), size = parseFloat(host.style.fontSize) || this.stage.layout!.glyphs[0].s, tail = host.querySelector('.mf-tail')?.textContent;
  try { const n = parseExpr(field('writein-field').value.replace(/\?/g, '1')); W.as = tail ? add([n, num(1)]) : n; } catch { /* half a word: as it was */ }
  host.style.fontSize = `${size}px`;
  // (what is still growing in is measured as big as it will be)
  const moving = host.getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => ({ a, at: a.currentTime }));
  moving.forEach(({ a }) => { a.currentTime = a.effect!.getComputedTiming().endTime! as number - 0.01; });
  liftPowers(host);
  const box = (q: string) => host.querySelector(q)!.getBoundingClientRect(), root = box('.mq-root-block'), line = box('.base'), plain = box('.plain > span');
  // the box around a letter is taller than the letter: that much is taken off both ends (an ∫ fills its own)
  const over = (line.top - plain.top) / size - 0.7, under = (plain.bottom - line.top) / size - 0.21;
  let top = plain.top + over * size, bottom = plain.bottom - under * size;
  for (const x of host.querySelectorAll('.mq-root-block *, .mf-tail *')) {
    if (x.childElementCount || x.closest('.mq-cursor, .mq-textarea')) continue;
    const r = x.getBoundingClientRect(), s = x.localName === 'big' ? 0 : parseFloat(getComputedStyle(x).fontSize);
    if (r.width && r.height) { top = Math.min(top, r.top + over * s); bottom = Math.max(bottom, r.bottom - under * s); }
  }
  moving.forEach(({ a, at }) => { a.currentTime = at; });
  W.hole = { id: W.hole.id, w: Math.max(0.5, (root.width + (host.querySelector<HTMLElement>('.mf-tail')?.offsetWidth ?? 0)) / size), asc: (line.top - top) / size, desc: (bottom - line.top) / size };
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
  clearTimeout(W.timer);
  if (W.took < QUICK) return this.settleWriteIn();
  this.fitWriteIn();
  const later = W.took < LATE ? 0 : PAUSE;
  W.now = null;
  $('writein').classList.toggle('late', later > 0);
  W.timer = window.setTimeout(() => { if (this.writeIn === W) this.settleWriteIn(); }, later);
}

/** what is written worked out, and shown */
export function settleWriteIn(this: App) {
  const W = this.writeIn!, before = !!W.now && 'ok' in W.now, t = performance.now();
  W.now = this.readWriteIn();
  W.took = performance.now() - t;
  if ('ok' in W.now && W.now.dull) W.timer = window.setTimeout(() => { if (this.writeIn === W && W.now && 'ok' in W.now) { W.now.dull = false; this.showWriteIn(); } }, REST);
  else if ('ok' in W.now && !before) sound.tick(4);
  this.showWriteIn();
}

/** what is written, held against the piece it stands for: as it is, with its unknowns filled in, or with the rest of it */
export function readWriteIn(this: App): NonNullable<WriteIn['now']> {
  const W = this.writeIn!, text = field('writein-field').value.trim(), e = this.eq, here = symbols(e), piece = W.piece;
  if (!text) return { no: 'Type what it becomes.' };
  if (text === W.was) return { no: '' };
  if (text.includes('□')) return { no: 'Fill in the empty box, or put a ? there.' };
  const none = { values: [] as Node[], names: [], put: [], tail: '' }, unsure = text.includes('?');
  if (W.names) {
    const r = this.nameResult(text);
    return 'error' in r ? { no: r.error } : { ok: r.step, all: piece, ...none, named: r };
  }
  if (piece.k === 'eq') {
    const whole = /[=<>≤≥]/.test(text), r = unsure || !whole ? null : nextLine(e, text);
    if (r && !isErr(r)) return { ok: r, all: r.eq, ...none };
    const full = unsure || newLetters(text, here) ? fillLine(e, text) : null;
    if (full && !('error' in full)) return { ok: full.step, all: full.step.eq, values: full.values, names: full.names, put: full.put, tail: '', dull: full.dull || full.names.some(n => n) };
    const more = restOfLine(e, text);
    if (more) return { ok: more.filled.step, all: more.filled.step.eq, values: more.filled.values, names: more.filled.names, put: more.filled.put, tail: more.tail, dull: more.filled.names.some(n => n) };
    return { no: r ? r.error : full ? full.error : 'Write both sides of the line.' };
  }
  const as = (form: Node | string) => rewriteAs(e, piece.id, form);
  // a name on the side (t = x + 1/x) stands for something, so only the check itself knows
  const at = unsure ? null : [...LETS.keys()].some(l => text.includes(l)) ? null : apartAt(piece, text);
  const r = unsure || at ? null : as(text);
  // 3 for x + 1/x is so because of what else is known: another line, the page, or the line this one began with
  const by = at || (r && isErr(r)) ? this.knownBy(piece, text) : null;
  if (by) return { ...none, ...by };
  // (∫ x eˣ dx written as x eˣ − eˣ is so but for its C)
  const c = r && !isErr(r) && piece.k === 'int' ? restOf(piece, text, here) : null;
  if (r && !isErr(r) && c?.tail !== '+C') return { ok: r, all: r.select ? find(r.eq, r.select)! : r.eq, ...none };
  const full = unsure || newLetters(text, here) ? fillHoles(piece, text, here) : null;
  if (full && !('error' in full)) { const s = as(full.form); if (!isErr(s)) return { ok: s, all: full.form, values: full.values, names: full.names, put: full.put, tail: '', dull: full.dull || full.names.some(n => n) }; }
  const more = c ?? restOf(piece, text, here);
  if (more) { const s = as(more.filled.form); if (!isErr(s)) return { ok: s, all: more.filled.form, values: more.filled.values, names: more.filled.names, put: more.filled.put, tail: more.tail, dull: more.filled.names.some(n => n) }; }
  return { no: full && 'error' in full ? full.error : at ?? (r && isErr(r) ? r.error : 'That is not equal to it.') };
}
/** the piece as what is written, by one of the facts: x + 1/x as 3 */
export function knownBy(this: App, piece: Node, text: string): Pick<Written, 'ok' | 'all' | 'since'> | null {
  const facts = this.facts(), form = (() => { try { return parseExpr(text); } catch { return null; } })();
  const r = form && facts.length ? worthBy(this.eq, piece.id, form, facts.map(f => f.eq)) : null;
  if (!r) return null;
  const { at, eq } = facts[r.of];
  return { ok: { ...r.step, given: [{ at, eq }] }, all: find(r.step.eq, piece.id)!, since: toText(eq) };
}
/** letters that stand nowhere in the line: they are to be found, A/(x − 1) + B/(x + 1) */
function newLetters(text: string, here: string[]): boolean {
  const U = (() => { try { return unknownsIn(text, here, t => symbols(parseEquation(t, true))); } catch { return null; } })();
  return !!U && !('error' in U) && U.names.length > 0;
}

/** what is found stands in the line; the aim closes round it in its colour when it holds; the letters are named under the line */
export function showWriteIn(this: App, asked = false) {
  const W = this.writeIn, note = $('writein-note'), F = field('writein-field'), now = W?.now ?? null, is = now && 'ok' in now && !(now.dull && !asked) ? now : null;
  $('sel').classList.toggle('open', !!W);
  $('sel').classList.toggle('holds', !!is);
  if (!W) { note.hidden = true; F.shown([]); return; }
  if (now) {
    $('writein').classList.remove('late');
    const asFound = (v: Node) => ({ tex: toLatex(v), sum: v.k === 'add' });
    const play = F.shown(is ? is.values.filter((_, i) => !is.names[i]).map(asFound) : [], is?.tail);
    this.fitWriteIn();
    play();
  }
  const says = is?.named ? [toText(is.named.def)] : is?.since ? [is.since] : is ? is.values.flatMap((v, i) => (is.names[i] ? [`${is.names[i]} = ${toText(v)}`] : [])) : asked && now && 'no' in now && now.no ? [now.no] : [];
  note.classList.toggle('no', !is);
  if (note.dataset.says !== says.join('|')) { note.dataset.says = says.join('|'); note.replaceChildren(...says.map(t => { const s = document.createElement('span'); s.append(mathLabel(t)); return s; })); }
  note.hidden = !says.length;
  if (says.length) this.place(note);
  this.renderHints();
}

export function writeInKey(this: App, e: KeyboardEvent): boolean {
  if (e.key === 'Escape') { this.closeWriteIn(); return true; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') return this.usualForm(e.key === 'ArrowDown' ? 1 : -1);
  if (e.key === 'Tab') return !e.shiftKey && this.takeFound();
  if (e.key !== 'Enter' || e.shiftKey) return false;
  this.commitWriteIn();
  return true;
}

/** ↓ and ↑ on a line you have not changed yet: the usual forms of it, each with its ? found, and back to what it was */
export function usualForm(this: App, by: 1 | -1): boolean {
  const W = this.writeIn!, F = field('writein-field'), N = W.names;
  if (F.value !== ((N ?? W.forms)?.now ?? W.was)) return false;
  if (N) {
    N.at = (N.at + by + N.all.length) % N.all.length;
    F.value = N.all[N.at];
    N.now = F.value;
    F.select();
    sound.tick(N.at + 1);
    this.settleWriteIn();
    return true;
  }
  const f = W.forms ??= { more: formsFor(this.eq, W.piece), all: [], at: -1, now: W.was }, to = f.at + by;
  while (to >= f.all.length) { const n = f.more.next(); if (n.done) break; if (n.value) f.all.push(n.value.latex); }
  if (to < -1 || to >= f.all.length) {
    if (!f.all.length) { W.now = { no: 'No usual form for this one: write the part you know.' }; this.showWriteIn(true); }
    sound.refuse();
    return true;
  }
  f.at = to;
  F.setLatex(to < 0 ? toLatex(W.piece) : f.all[to]);
  f.now = F.value;
  if (to < 0) F.select();
  sound.tick(to + 1);
  this.fitWriteIn();
  clearTimeout(W.timer);
  this.settleWriteIn();
  return true;
}

/** Tab: what was found is typed in, to go on from */
export function takeFound(this: App): boolean {
  const W = this.writeIn!, F = field('writein-field'), now = W.now;
  if (!now || !('ok' in now) || !(now.values.length || now.tail)) return false;
  F.setLatex(toLatex(now.all));
  sound.tick(3);
  this.fitWriteIn();
  this.settleWriteIn();
  return true;
}

export function commitWriteIn(this: App) {
  const W = this.writeIn!;
  clearTimeout(W.timer);
  const now = W.now = this.readWriteIn();
  if ('no' in now) {
    if (!now.no) return this.closeWriteIn();
    this.showWriteIn(true);
    $('writein').animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.3,.7,.3,1)' });
    return sound.refuse();
  }
  const from = this.stage.hole(), at = { x: from?.x, base: from?.base };
  this.shutWriteIn();
  if (now.named) {
    const id = carryAim(this.eq, now.named.step.eq, W.piece.id), put = id && find(now.named.step.eq, id);
    return this.addName(now.named, put ? { wrote: { ids: idsIn(put), ...at } } : {});
  }
  const put = now.ok.select ? find(now.ok.eq, now.ok.select)! : now.ok.eq;
  // (and the minus in front of what was found)
  walk(put, n => { if (n.k === 'neg' && now.put.includes(n.arg.id)) now.put.push(n.id); });
  this.apply(now.ok, 1.05, { wrote: { ids: idsIn(put), ...at, fresh: now.put } });
}
/** the bar while it is open */
export function writeInHints(this: App): string {
  const W = this.writeIn, now = W?.now, ok = !!now && 'ok' in now && !now.dull, found = ok && (now.values.length > 0 || !!now.tail);
  const key = (k: string, does: string) => `<span class="hint"><kbd${k.length > 1 ? ' class="wide"' : ''}>${k}</kbd> ${does}</span>`;
  if (W?.names) return `<span class="aside">Write what to call it: u, r², I(t).</span>${ok ? key('Enter', 'calls it that') : ''}${W.names.all.length > 1 && field('writein-field').value === W.names.now ? key('↓', 'other names') : ''}${key('Esc', 'as it was')}`;
  const usual = !W || field('writein-field').value === (W.forms?.now ?? W.was) ? key('↓', 'usual forms') : '';
  return `<span class="aside">${ok ? (found ? 'The rest is worked out.' : 'Equal.') : 'Write the part you know.'}</span>${ok ? key('Enter', 'puts it in') + (found ? key('Tab', 'type on from it') : '') : key('?', 'what you don’t know')}${usual}${key('Esc', 'as it was')}`;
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
