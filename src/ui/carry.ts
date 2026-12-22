// A piece in hand: press on the aimed piece and drag, and it comes along; the line opens where it can
// be put down and shows what that makes (3 across the =, 3x onto 2x, x under the d). Where it lands is
// what says which move it is. A given or another equation is picked up the same way and put down on the
// piece it is about. The places: engine/carry.ts.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, children, find } from '../engine/ast';
import { Landing, factLandings, landings } from '../engine/carry';
import { isErr } from '../engine/moves';
import { eliminate } from '../engine/systems';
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

interface Place { land: Landing | null; /** its middle, on the stage */ x: number; y: number; /** the piece it is put down on, as the line stands before */ onto?: Rect }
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
}

const leavesOf = (e: Eq, id: string) => { const out: string[] = [], n = find(e, id); const go = (m: NonNullable<typeof n>) => { const k = children(m); if (k.length) k.forEach(go); else out.push(m.id); }; if (n) go(n); return out; };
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
    const onto = land.onto ? this.stage.box(land.onto) ?? undefined : undefined;
    if (r) places.push({ land, ...mid({ ...r, x: r.x + ox, y: r.y + oy }), onto });
  }
  this.hold({ places, now: 0, at: id, from, grab: { x, y }, gone: { x: 0, y: 0 }, leaves: leavesOf(this.eq, id) }, this.stage.elements(id));
}

/** the line of another equation, taken from the tree */
export function pickLine(this: App, col: number, eq: Eq, drawn: HTMLElement, e: MouseEvent) {
  if (col === this.cur) return;
  const f = this.facts().find(x => x.slot === col);
  this.pickFact({ eq, at: f?.at ?? '', slot: col }, drawn, e);
}

/** a given (or the line of another equation) picked up: it goes onto the pieces it is about */
export function pickFact(this: App, f: Fact, drawn: HTMLElement, e: MouseEvent) {
  if (this.mode === 'hub') this.closeHub(true);
  if (this.mode !== 'solve' || !this.eq) return;
  const S = $('stage').getBoundingClientRect(), r = drawn.getBoundingClientRect(), from = { x: r.left - S.left, y: r.top - S.top, w: r.width, h: r.height };
  const places: Place[] = [{ land: null, ...mid(from) }];
  for (const land of factLandings(this.eq, f.eq)) { const onto = this.stage.box(land.onto!); if (onto) places.push({ land, ...mid(onto), onto }); }
  // on the = : the two lines together, so that a letter they share is gone
  const both = eliminate(this.eq, f.eq, 1), sign = this.stage.layout!.glyphs.find(g => g.key === 'eq');
  if (!isErr(both) && sign && (f.slot === undefined || !areCases(this, this.cur, f.slot))) {
    const onto = { x: sign.x + this.stage.ox - 8, y: sign.y + this.stage.oy - 14, w: sign.w + 16, h: sign.h + 28 };
    places.push({ land: { step: { ...both, label: both.label.replace(/equation 1$/, f.slot === undefined ? toText(f.eq) : `equation ${f.slot + 1}`) }, at: 'eq', onto: 'eq' }, ...mid(onto), onto });
  }
  const copy = drawn.cloneNode(true) as HTMLElement;
  Object.assign(copy.style, { position: 'absolute', left: `${from.x}px`, top: `${from.y}px`, margin: '0' });
  this.hold({ places, now: 0, at: this.sel, from, grab: { x: e.clientX - S.left, y: e.clientY - S.top }, gone: { x: 0, y: 0 }, leaves: [], fact: f }, [copy]);
  this.touch(f);
}

function placeOf(lay: Layout, ids: string[]): Rect | null {
  const rs = ids.map(id => lay.boxes.get(id)).filter((r): r is Rect => !!r);
  if (!rs.length) return null;
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
  return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
}

const copies = (els: Element[]) => els.map(g => { const k = g.cloneNode(true) as Element; k.classList.remove('carried', 'landing'); return k; });

export function hold(this: App, c: Omit<Carry, 'el' | 'drawn'>, els: Element[]) {
  const S = $('stage').getBoundingClientRect(), el = document.createElement('div');
  el.className = 'carry';
  el.innerHTML = `<div class="carry-lift" style="transform-origin:${c.grab.x}px ${c.grab.y}px"></div><div class="carry-name"></div>`;
  Object.assign(el.style, { left: `${S.left}px`, top: `${S.top}px` });
  const drawn = copies(els);
  el.firstElementChild!.append(...copies(drawn));
  Object.assign((el.lastElementChild as HTMLElement).style, { left: `${mid(c.from).x}px`, top: `${c.from.y - 12}px` });
  document.body.append(el);
  this.carry = { ...c, el, drawn };
  this.setMode('carry');
  $('hover').classList.remove('on');
  $('stage').querySelectorAll('.bubble').forEach(b => b.remove());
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
  const inside = (r: Rect, q: { x: number; y: number }, by: number) => q.x > r.x + r.w * by && q.x < r.x + r.w * (1 - by) && q.y > r.y - 12 && q.y < r.y + r.h + 12;
  // well above or below the line it is nowhere, and goes home when let go
  const off = !c.fact && Math.abs(m.y - mid(c.from).y) > 170;
  const away = (P: Place, i: number) => {
    // on a piece: its middle part; between pieces: the nearest place (the one it is over holds a little).
    // Its own place lets go soon: what is pulled out of a root or a power is out, whichever way it went
    if (off) return i ? Infinity : 0;
    if (P.onto) return inside(P.onto, p, c.fact ? -0.2 : 0.2) || inside(P.onto, m, c.fact ? 0 : 0.28) ? -1 : Infinity;
    const d = Math.hypot(P.x - m.x, (P.y - m.y) * 1.2);
    return !i && !c.fact && d > Math.max(56, c.from.w * 0.6) ? 1e6 : d * (i === c.now ? 0.85 : 1);
  };
  const far = c.places.map(away), now = far.indexOf(Math.min(...far));
  if (now === c.now) return;
  c.now = now;
  const land = c.places[now].land;
  this.peek = land?.step.eq ?? null;
  c.at = land?.at ?? this.sel;
  this.renderMain({ quick: true });
  // in the hand it is what it would be there: the 3 that goes across the = turns to − 3 as it passes.
  // Over the piece it goes into it stands off a little, so what the two make can be read
  const lift = c.el.firstElementChild as HTMLElement, box = land && !land.onto ? this.stage.box(land.at) : null;
  const next = box ? copies(this.stage.elements(land!.at)) as HTMLElement[] : copies(c.drawn) as HTMLElement[];
  if (box) for (const g of next) Object.assign(g.style, { left: `${parseFloat(g.style.left) + mid(c.from).x - mid(box).x}px`, top: `${parseFloat(g.style.top) + mid(c.from).y - mid(box).y}px` });
  lift.replaceChildren(...next);
  c.el.classList.toggle('over', !!land?.onto);
  const name = c.el.lastElementChild as HTMLElement;
  name.replaceChildren(...(land ? [mathLabel(land.step.label, 13)] : []));
  sound.tick(land ? 3 : 1);
}

/** while it is in hand its place in the line shows it faint, and hides it as it lands */
export function dimCarried(this: App, landing = false) {
  const c = this.carry;
  for (const el of $('stage').querySelectorAll('.carried, .landing')) el.classList.remove('carried', 'landing');
  if (!c || !c.leaves.length) return;
  if (c.places[c.now].land?.onto) return;
  for (const id of c.leaves) for (const el of this.stage.elements(id)) el.classList.add(landing ? 'landing' : 'carried');
  if (c.at) for (const el of this.stage.elements(c.at)) el.classList.add(landing ? 'landing' : 'carried');
}

/** let go: it flies the last bit into its place, and the step is taken; back (or nowhere): it goes home */
export function putDown(this: App, back = false) {
  const c = this.carry!, P = back ? c.places[0] : c.places[c.now], land = P.land;
  this.peek = null;
  this.setMode('solve');
  if (land) {
    const f = c.fact;
    this.apply(f ? { ...land.step, ...(f.at ? { given: [{ at: f.at, eq: f.eq }] } : {}) } : land.step, 1.1);
    if (land.at === 'eq') this.thenCollect();
  } else { c.now = 0; c.at = this.sel; this.renderMain({ quick: true }); this.renderHints(); }
  this.touch(null);
  const to = (land && !P.onto && this.stage.box(land.at)) || (P.onto && land && this.stage.box(land.at)) || c.from;
  const into = !!land?.onto, k = into ? 0.55 : 1, T = mid(to), F = mid(c.from);
  this.dimCarried(true);
  this.carry = null;
  const hidden = [...$('stage').querySelectorAll('.landing')];
  c.el.lastElementChild!.remove();
  const lift = c.el.firstElementChild as HTMLElement;
  c.el.classList.remove('over');
  lift.style.scale = '1';
  lift.style.transformOrigin = `${F.x}px ${F.y}px`;
  lift.animate([{ scale: 1.08 }, { scale: k, ...(into ? { opacity: 1, offset: 0.7 } : {}) }, ...(into ? [{ scale: k * 0.8, opacity: 0 }] : [])], { duration: ms(230), easing: SMOOTH, fill: 'forwards' });
  const a = c.el.animate([{ transform: `translate(${c.gone.x}px, ${c.gone.y}px)` }, { transform: `translate(${T.x - F.x}px, ${T.y - F.y}px)` }], { duration: ms(230), easing: SMOOTH, fill: 'forwards' });
  a.onfinish = () => { c.el.remove(); hidden.forEach(el => el.classList.remove('landing')); };
}
