// A piece in hand: press on the aimed piece and drag, and it comes along; the line opens where it can
// be put down and shows what that makes (3 across the =, 3x onto 2x, x under the d). Where it lands is
// what says which move it is. A given or another equation is picked up the same way and put down on the
// piece it is about. The places: engine/carry.ts.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, children, find } from '../engine/ast';
import { Landing, factLandings, landings } from '../engine/carry';
import { matAt } from '../engine/matrix';
import { isErr } from '../engine/moves';
import { eliminate } from '../engine/systems';
import { toLatex } from '../engine/latex';
import { toText } from '../engine/print';
import type { Layout, Rect } from '../render/layout';
import { SMOOTH } from '../render/stage';
import type { Fact } from './givens';
import { mathLabel } from './mathlabel';
import { ms } from './prefs';
import { areCases } from './sheet';
import { sound } from './sound';
import { $ } from './shared';
import type { App } from './app';

interface Place {
  land: Landing | null;
  /** its middle, on the stage */
  x: number; y: number;
  /** where the pointer (or the middle of the piece) has to be for it, as the line stands before: the inner
   *  part of a piece it goes into, the strip between two rows. Without one the nearest place is taken */
  reach?: Rect;
}
export interface Carry {
  places: Place[];
  /** which of them it is over now (0: where it came from) */
  now: number;
  /** what is aimed at while it is there */
  at: string | null;
  el: HTMLElement;
  /** where it was, on the stage */
  from: Rect;
  /** the pointer when it was picked up, and how far it has gone since */
  grab: { x: number; y: number };
  gone: { x: number; y: number };
  /** as it was drawn when it was picked up */
  drawn: Element[];
  /** the smallest pieces it is made of; none for a given, which stays where it is written */
  leaves: string[];
  fact?: Fact;
  /** as the page would write it, and whether it is over the page now */
  latex: string;
  paged: boolean;
  /** the stage's corner on screen */
  corner: { x: number; y: number };
}

const leavesOf = (e: Eq, id: string) => { const out: string[] = [], n = find(e, id); const go = (m: NonNullable<typeof n>) => { const k = children(m); if (k.length) k.forEach(go); else out.push(m.id); }; if (n) go(n); return out; };
/** a number on its way out of a row of a matrix */
const out = (land: Landing | null) => !!land?.gap && 'before' in land.gap;
const mid = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** is this point of the stage on the aimed piece? */
export function overAim(this: App, x: number, y: number): boolean {
  if (this.mode !== 'solve' || !this.sel || this.sel === 'eq' || !this.eq) return false;
  const r = this.stage.box(this.sel);
  return !!r && x > r.x - 6 && x < r.x + r.w + 6 && y > r.y - 6 && y < r.y + r.h + 6;
}

/** a press that becomes a drag after a few pixels, or stays a click */
export function grab(this: App, e: MouseEvent, start: () => void, click: () => void) {
  // the browser would start a drag of its own (or select text), and then no more moves come
  e.preventDefault();
  const had = document.activeElement;
  if (had instanceof HTMLElement && had !== document.body) had.blur();
  const from = { x: e.clientX, y: e.clientY };
  let on = false;
  const move = (m: MouseEvent) => {
    if (!on) { if (Math.hypot(m.clientX - from.x, m.clientY - from.y) < 5) return; on = true; start(); }
    if (this.carry) this.carryTo(m.clientX - from.x, m.clientY - from.y);
  };
  const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); if (!on) click(); else if (this.carry) this.putDown(); };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
}

/** the aimed piece, off the line and into the hand */
export function pickUp(this: App, x: number, y: number) {
  const id = this.sel!, from = this.stage.box(id);
  if (!from) return;
  const places: Place[] = [{ land: null, ...mid(from) }];
  for (const land of landings(this.eq, id)) {
    // where it would stand in the line it makes
    const { lay, ox, oy } = this.setOut(land.step.eq), r = placeOf(lay, land.onto ? [land.at] : leavesOf(land.step.eq, land.at));
    if (r) places.push({ land, ...mid({ ...r, x: r.x + ox, y: r.y + oy }), reach: this.reachOf(land) });
  }
  this.hold({ places, now: 0, at: id, from, grab: { x, y }, gone: { x: 0, y: 0 }, leaves: leavesOf(this.eq, id), latex: toLatex(find(this.eq, id)!) }, this.stage.elements(id));
}

/** where the hand has to be for a landing that is not just the nearest place */
export function reachOf(this: App, land: Landing): Rect | undefined {
  const box = (id?: string) => (id ? this.stage.box(id) : null), T = box(land.onto), row = land.onto && matAt(this.eq, land.onto);
  if (T && row && row.i !== null) return grown(box(row.M.id) ?? T, 30, 0, T.y + T.h * 0.12, T.h * 0.76);
  if (T) return grown(T, -T.w * 0.22, 12);
  if (!land.gap) return undefined;
  if ('before' in land.gap) { const M = box(land.gap.before); return M ? { x: M.x - 280, y: M.y - 20, w: 280 - 12, h: M.h + 40 } : undefined; }
  const A = box(land.gap.above), B = box(land.gap.below), one = A ?? B;
  if (!one) return undefined;
  const top = A ? A.y + A.h * 0.88 : one.y - one.h * 0.9, low = B ? B.y + B.h * 0.12 : one.y + one.h * 1.9;
  return grown(one, 30, 0, top, low - top);
}
const grown = (r: Rect, dx: number, dy: number, y = r.y, h = r.h): Rect => ({ x: r.x - dx, y: y - dy, w: r.w + 2 * dx, h: h + 2 * dy });

/** a line taken from the tree: onto the piece it is about (another equation's), or onto the page */
export function pickLine(this: App, col: number, eq: Eq, drawn: HTMLElement, e: MouseEvent) {
  const f = this.facts().find(x => x.slot === col);
  this.pickFact({ eq, at: f?.at ?? '', slot: col }, drawn, e);
}

/** a given (or the line of another equation) picked up: it goes onto the pieces it is about */
export function pickFact(this: App, f: Fact, drawn: HTMLElement, e: MouseEvent) {
  if (this.mode === 'hub') this.closeHub(true);
  if (this.mode !== 'solve' || !this.eq) return;
  const S = $('stage').getBoundingClientRect(), r = drawn.getBoundingClientRect(), from = { x: r.left - S.left, y: r.top - S.top, w: r.width, h: r.height };
  const places: Place[] = [{ land: null, ...mid(from) }];
  // (a line of the equation you are on has nothing to say about it: it goes onto the page)
  const other = f.slot !== this.cur;
  if (other) for (const land of factLandings(this.eq, f.eq)) { const onto = this.stage.box(land.onto!); if (onto) places.push({ land, ...mid(onto), reach: grown(onto, onto.w * 0.2, 12) }); }
  // on the = : the two lines together, so that a letter they share is gone
  const both = eliminate(this.eq, f.eq, 1), sign = this.stage.layout!.glyphs.find(g => g.key === 'eq');
  if (other && !isErr(both) && sign && (f.slot === undefined || !areCases(this, this.cur, f.slot))) {
    const reach = { x: sign.x + this.stage.ox - 8, y: sign.y + this.stage.oy - 14, w: sign.w + 16, h: sign.h + 28 };
    places.push({ land: { step: { ...both, label: both.label.replace(/equation 1$/, f.slot === undefined ? toText(f.eq) : `equation ${f.slot + 1}`) }, at: 'eq', onto: 'eq' }, ...mid(reach), reach });
  }
  const copy = drawn.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { position: 'absolute', left: `${from.x}px`, top: `${from.y}px`, margin: '0' });
  this.hold({ places, now: 0, at: this.sel, from, grab: { x: e.clientX - S.left, y: e.clientY - S.top }, gone: { x: 0, y: 0 }, leaves: [], fact: f, latex: toLatex(f.eq) }, [copy]);
  this.touch(f);
}

function placeOf(lay: Layout, ids: string[]): Rect | null {
  const rs = ids.map(id => lay.boxes.get(id)).filter((r): r is Rect => !!r);
  if (!rs.length) return null;
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
  return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
}

const copies = (els: Element[]) => els.map(g => { const k = g.cloneNode(true) as Element; k.classList.remove('carried', 'landing'); return k; });

export function hold(this: App, c: Omit<Carry, 'el' | 'drawn' | 'paged' | 'corner'>, els: Element[]) {
  const S = $('stage').getBoundingClientRect(), el = document.createElement('div');
  el.className = 'hand';
  el.innerHTML = `<div class="hand-lift" style="transform-origin:${c.grab.x}px ${c.grab.y}px"></div><div class="hand-name"></div>`;
  Object.assign(el.style, { left: `${S.left}px`, top: `${S.top}px` });
  const drawn = copies(els);
  el.firstElementChild!.append(...copies(drawn));
  document.body.append(el);
  this.carry = { ...c, el, drawn, paged: false, corner: { x: S.left, y: S.top } };
  this.setMode('carry');
  $('hover').classList.remove('on');
  $('stage').querySelectorAll('.bubble').forEach(b => b.remove());
  this.nameHand();
  this.dimCarried();
  this.renderHints();
  sound.tick(1);
}

/** the pointer has gone this far: the piece with it, and the line to what it makes there */
export function carryTo(this: App, dx: number, dy: number) {
  const c = this.carry!;
  c.gone = { x: dx, y: dy };
  c.el.style.transform = `translate(${dx}px, ${dy}px)`;
  const p = { x: c.grab.x + dx, y: c.grab.y + dy }, m = { x: mid(c.from).x + dx, y: mid(c.from).y + dy };
  const inside = (r: Rect, q: { x: number; y: number }) => q.x > r.x && q.x < r.x + r.w && q.y > r.y && q.y < r.y + r.h;
  // well above or below the line it is nowhere, and goes home when let go
  const off = !c.fact && Math.abs(m.y - mid(c.from).y) > 170;
  const away = (P: Place, i: number) => {
    // between pieces: the nearest place (the one it is over holds a little).
    // Its own place lets go soon: what is pulled out of a root or a power is out, whichever way it went
    if (off) return i ? Infinity : 0;
    if (P.reach) return inside(P.reach, p) ? -2 : !P.land!.gap && inside(P.reach, m) ? -1 : Infinity;
    const d = Math.hypot(P.x - m.x, (P.y - m.y) * 1.2);
    return !i && !c.fact && d > Math.max(56, c.from.w * 0.6) ? 1e6 : d * (i === c.now ? 0.85 : 1);
  };
  // over the page it is on its way there: the line on the stage is as it was, and the page opens for it
  const wide = this.pagePort.over(c.corner.x + p.x, c.corner.y + p.y, c.latex), paged = !!wide, was = c.paged;
  c.paged = paged;
  if (paged !== was) { this.overPage(wide); sound.tick(paged ? 2 : 1); }
  const far = c.places.map(away), now = paged ? 0 : far.indexOf(Math.min(...far));
  if (now === c.now) return this.nameHand();
  c.now = now;
  const land = c.places[now].land;
  this.peek = land?.step.eq ?? null;
  c.at = land?.at ?? this.sel;
  const h = land?.step.hints;
  this.renderMain(h ? { quick: true, absorbs: h.absorbs, flights: h.flights, passes: h.passes } : { quick: true });
  // the graph too: both sides change, and where they meet stays
  this.graph.draw(this.shown, true);
  // in the hand it is what it would be there: the 3 that goes across the = turns to − 3 as it passes.
  // Over the piece it goes into it stands off a little, so what the two make can be read
  const lift = c.el.firstElementChild as HTMLElement, box = land && !land.onto && !out(land) ? this.stage.box(land.at) : null;
  const next = box ? copies(this.stage.elements(land!.at)) as HTMLElement[] : copies(c.drawn) as HTMLElement[];
  if (box) for (const g of next) Object.assign(g.style, { left: `${parseFloat(g.style.left) + mid(c.from).x - mid(box).x}px`, top: `${parseFloat(g.style.top) + mid(c.from).y - mid(box).y}px` });
  lift.replaceChildren(...next);
  const row = !!land?.step.beside && !out(land);
  c.el.classList.toggle('over', !!land?.onto && !row);
  c.el.classList.toggle('rowed', row);
  const name = c.el.lastElementChild as HTMLElement;
  name.replaceChildren(...(land ? [mathLabel(land.step.label, 13)] : []));
  this.nameHand();
  sound.tick(land ? 3 : 1);
}

/** onto the page, or back off it: it goes down to the size it stands at there, and into the line */
export function overPage(this: App, wide: number) {
  const c = this.carry!;
  c.el.classList.toggle('paged', !!wide);
  (c.el.firstElementChild as HTMLElement).style.scale = wide ? String(Math.min(1, wide / c.from.w)) : '';
}

/** what it does there, over the hand; for a row it is said beside the row, and stays put */
export function nameHand(this: App) {
  const c = this.carry!, land = c.places[c.now].land, name = c.el.lastElementChild as HTMLElement, row = c.el.classList.contains('rowed') && this.stage.box(land!.at), all = this.stage.box('eq');
  const at = row && all ? { x: all.x + all.w + 14 - c.gone.x, y: row.y + row.h / 2 - c.gone.y } : { x: mid(c.from).x, y: c.from.y - 12 };
  name.style.left = `${at.x}px`;
  name.style.top = `${at.y}px`;
}

/** while it is in hand its place in the line shows it faint, and hides it as it lands */
export function dimCarried(this: App, landing = false) {
  const c = this.carry;
  for (const el of $('stage').querySelectorAll('.carried, .landing')) el.classList.remove('carried', 'landing');
  if (!c || !c.leaves.length) return;
  if (c.places[c.now].land?.onto || out(c.places[c.now].land)) return;
  for (const id of c.leaves) for (const el of this.stage.elements(id)) el.classList.add(landing ? 'landing' : 'carried');
  if (c.at) for (const el of this.stage.elements(c.at)) el.classList.add(landing ? 'landing' : 'carried');
}

/** let go: it flies the last bit into its place, and the step is taken; back (or nowhere): it goes home */
export function putDown(this: App, back = false) {
  const c = this.carry!, P = back ? c.places[0] : c.places[c.now], land = P.land;
  this.peek = null;
  this.setMode('solve');
  if (c.paged && !back) return this.toPage();
  if (c.paged) { this.pagePort.over(-1, -1, ''); this.overPage(0); }
  if (land) {
    const f = c.fact;
    this.apply(f ? { ...land.step, ...(f.at ? { given: [{ at: f.at, eq: f.eq }] } : {}) } : land.step, 1.1, { held: true });
    if (land.at === 'eq') this.thenCollect();
  } else { c.now = 0; c.at = this.sel; this.renderMain({ quick: true }); this.renderHints(); }
  this.touch(null);
  // a number taken out of a row goes where it was let go: it is in front now, or gone
  const away = out(land), to = away ? { ...c.from, x: c.from.x + c.gone.x, y: c.from.y + c.gone.y } : (land && this.stage.box(land.at)) || c.from;
  const into = !!land?.onto || away, k = into ? 0.55 : 1, T = mid(to), F = mid(c.from);
  this.dimCarried(true);
  this.carry = null;
  const hidden = [...$('stage').querySelectorAll('.landing')];
  c.el.lastElementChild!.remove();
  const lift = c.el.firstElementChild as HTMLElement;
  c.el.classList.remove('over', 'rowed');
  lift.style.scale = '1';
  lift.style.transformOrigin = `${F.x}px ${F.y}px`;
  lift.animate([{ scale: 1.08 }, { scale: k, ...(into ? { opacity: 1, offset: 0.7 } : {}) }, ...(into ? [{ scale: k * 0.8, opacity: 0 }] : [])], { duration: ms(230), easing: SMOOTH, fill: 'forwards' });
  const a = c.el.animate([{ transform: `translate(${c.gone.x}px, ${c.gone.y}px)` }, { transform: `translate(${T.x - F.x}px, ${T.y - F.y}px)` }], { duration: ms(230), easing: SMOOTH, fill: 'forwards' });
  a.onfinish = () => { c.el.remove(); hidden.forEach(el => el.classList.remove('landing')); };
}

/** let go over the page: it is written there, and the line on the stage stays */
export function toPage(this: App) {
  this.carry!.el.remove();
  this.carry = null;
  this.touch(null);
  this.renderMain({ quick: true });
  this.renderHints();
  if (this.pagePort.drop()) this.say('On the page. The line here stays.');
}
