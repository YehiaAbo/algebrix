// The graph's section and the stage: what the graph is told to draw, and what a change made in its
// list (a row typed over, a line or an arrow dragged, a slider's value put in) does to the equations.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, relOf, symbols } from '../engine/ast';
import { holdsForEvery, tryValue } from '../engine/general';
import { Ride, rideOf } from '../engine/along';
import { toLatex } from '../engine/latex';
import type { Around, PaneHost } from '../graph/pane';
import { say } from '../graph/numbers';
import { cycleGraph } from './panels';
import { ms, prefs } from './prefs';
import * as sheet from './sheet';
import { sound } from './sound';
import { escapeHtml, Slot } from './shared';
import { amount, renderAnswer } from './answers';
import type { App } from './app';

/** the equation shown and its neighbours; a piece taken aside is drawn by itself */
function around(app: App): Around {
  const { slot, cur } = app, start = slot?.steps[0], known = () => app.facts().map(f => f.eq);
  // (the path is where the work first says it, with its ends once they are said: every step after that is still about it)
  let ride: Ride | null = null;
  if (slot && !slot.focus) for (const st of slot.steps.slice(0, slot.at + 1)) if ((ride = rideOf(st.eq, known) ?? ride)?.ends) break;
  return {
    id: `${slot?.uid}|${start?.id}`, slot: Math.max(0, cur), from: slot?.focus ? undefined : slot?.origin ?? start?.eq,
    others: slot?.focus ? [] : app.slots.flatMap((s, i) => (i === cur || s.focus ? [] : [{ eq: app.eqOf(i), slot: i }])), ...(ride ? { ride } : {}),
  };
}

/** the graph is drawn once the move has played, not in the key press: its sampling would take the
 *  frames the move animates in (held m redraws it once, when you let go) */
let soon = 0, late: (() => void) | null = null;
export function drawGraph(this: App, animate: boolean, sameSet: boolean) {
  const eq = this.shown, at = around(this);
  clearTimeout(soon);
  late = null;
  if (animate || !this.graph.eq) return this.graph.draw(eq, animate, at, sameSet);
  late = () => { late = null; clearTimeout(soon); this.graph.draw(eq, false, at, sameSet); };
  soon = window.setTimeout(() => late?.(), ms(440));
}

export function graphHost(this: App): PaneHost {
  return {
    change: (i, eq, done, stay) => (stay ? changeAway(this, i, eq, done) : this.changeLine(i, eq, done)),
    add: eq => {
      const full = sheet.place(this, eq, true);
      if (full) return this.refuse(full);
      this.settle();
      this.entrance();
    },
    putIn: (v, x) => { this.closeModes(); this.putIn(v, say(x).replace(/−/g, '-').replace(/√(\d+)/g, 'sqrt($1)')); },
    go: i => { this.closeModes(); this.switchTo(i); },
    back: () => { (document.activeElement as HTMLElement | null)?.blur(); },
    changed: () => this.save(),
    felt: (x, landed) => sound.tick(landed ? 4 : 1, 2 * x / window.innerWidth - 1),
    stand: at => this.walkGraph(at),
    paper: () => this.graphToPaper(),
  };
}

/** equation i changed in the graph's list. While it is still moving the stage shows it; let go, it is
 *  the equation from here on, and u brings back what it was with every step */
export function changeLine(this: App, i: number, eq: Eq, done: boolean) {
  if (!this.slots[i]) return;
  if (!done) {
    if (i !== this.cur) return;
    this.preview = eq;
    this.renderMain({ quick: true });
    this.graph.draw(eq, false);
    return;
  }
  this.drop();
  this.preview = null;
  sheet.retype(this, i, eq);
  this.cur = i;
  this.settle();
  this.say('Changed. u brings back what it was, with its steps.');
}

/** the same from the picture of another line, whose vectors it names: that one stays where it is, and u takes
 *  the change back as long as nothing else was done since */
function changeAway(app: App, i: number, eq: Eq, done: boolean) {
  if (!app.slots[i]) return;
  const at = around(app);
  if (!done) return app.graph.draw(app.shown, false, { ...at, others: at.others.map(o => (o.slot === i ? { ...o, eq } : o)) });
  sheet.retype(app, i, eq);
  app.settle();
  AWAY.set(app, { line: app.slots[i], step: app.step });
  app.say(`Equation ${i + 1} is changed. u brings back what it was.`);
}
const AWAY = new WeakMap<App, { line: Slot; step: unknown }>();
/** u right after a line was changed from here: true when that is what it took back */
export function undoAway(this: App): boolean {
  const last = AWAY.get(this), i = last ? this.slots.indexOf(last.line) : -1, cur = this.cur;
  AWAY.delete(this);
  if (i < 0 || last!.step !== this.step) return false;
  this.cur = i;
  sheet.undo(this);
  this.cur = cur;
  this.settle();
  this.say(`Equation ${i + 1} is what it was.`);
  return true;
}

/** the sheet changed from outside the stage: draw it all as it is now */
export function settle(this: App) {
  this.grouped = null;
  this.sel = null;
  if (this.mode !== 'solve') this.closeModes();
  sound.commit();
  this.renderAll({ quick: true }, true);
  this.save();
}

/** Shift + Y: a curve of your own in the graph, which opens if it is hidden */
export function addPlot(this: App) {
  this.closeModes();
  if (prefs.graphAt === 'hidden') cycleGraph('below');
  this.graph.add();
}

/* ---------- the graph by the keys ---------- */

/** keys pressed before the picture was still enough to stand on */
let early: KeyboardEvent[] | null = null;

/** Shift + V, or a click on a curve: the keys go to the graph, as v takes them to the tree */
export function walkGraph(this: App, at?: { i: number; at: [number, number] }) {
  this.lookAt(null);
  this.closeModes();
  if (prefs.graphAt === 'hidden') cycleGraph('below');
  this.setMode('walk');
  this.message = null;
  sound.tick(2);
  // (the graph is on the line you are on, even just after a move)
  late?.();
  const held: KeyboardEvent[] = early = [];
  this.graph.stand(at, on => {
    if (this.mode !== 'walk' || early !== held) return;
    early = null;
    // (nothing to walk on, it can still go on the page)
    if (!on && !this.graph.flat) { this.leaveGraph(false); return this.refuse('There is nothing to walk on in this picture.'); }
    this.renderHints();
    renderAnswer(this, null);
    held.forEach(e => this.key(e));
  });
}

/** back to the stage. keep: what was moved on the graph is the equation from here on (Esc: it is as it was) */
export function leaveGraph(this: App, keep: boolean) {
  const moved = this.preview;
  this.preview = null;
  this.graph.leave();
  this.setMode('solve');
  if (moved && keep) return this.changeLine(this.cur, moved, true);
  if (moved) { this.renderMain({ quick: true }); this.graph.draw(this.eq, false); } else renderAnswer(this, null);
  this.renderHints();
}

/** a key while you stand on the graph. false: not one of its keys, so it does on the stage what it always does */
export function walkKey(this: App, e: KeyboardEvent): boolean {
  const { keys } = this.graph, k = e.key, way = { ArrowLeft: [-1, 0], h: [-1, 0], H: [-1, 0], ArrowRight: [1, 0], l: [1, 0], L: [1, 0], ArrowUp: [0, 1], k: [0, 1], K: [0, 1], ArrowDown: [0, -1], j: [0, -1], J: [0, -1] }[k] as [-1 | 0 | 1, -1 | 0 | 1] | undefined;
  if (k === '[' || k === ']') return false;
  if (early && k !== 'Escape') { early.push(e); return true; }
  if (k === 'Escape' || k === 'V') this.leaveGraph(false);
  else if (k === 'y') this.graphToPaper();
  else if (!keys.foot) { this.leaveGraph(false); return false; }
  else if (way) keys.go(...way, e.shiftKey);
  else if (k === 'Tab') keys.next(e.shiftKey);
  else if (k === 'Enter') { if (!keys.start()) this.takeFromGraph(); }
  else if (k === 't' && this.graph.here?.touch) this.touchFromGraph();
  else { this.leaveGraph(true); return false; }
  if (this.mode === 'walk') { this.renderHints(); renderAnswer(this, null); }
  return true;
}

/** Enter: what was moved stays; on a curve, where you stand is put into its equation */
export function takeFromGraph(this: App) {
  const at = this.graph.here;
  this.leaveGraph(true);
  if (!at) return;
  if (at.slot === null) return this.refuse('This curve is only on the graph: type it on the stage to work with it.');
  if (at.slot !== this.cur) this.switchTo(at.slot);
  // (where it says which x works, a value is tried: true or false, as p does)
  const [v, x] = at.put, t = holdsForEvery(this.eq, v) ? null : tryValue(this.eq, v, x);
  if (!t) return this.putIn(v, x);
  if ('error' in t) return this.refuse(t.error);
  if (t.holds) sound.commit(); else sound.refuse();
  this.say(t.text, t.holds === false);
}

/** t: the line that touches the curve where you stand, as an equation of its own */
export function touchFromGraph(this: App) {
  const at = this.graph.here!, line = at.touch!();
  this.leaveGraph(true);
  if (at.slot !== null && at.slot !== this.cur) this.switchTo(at.slot);
  this.addWork(line, `line that touches it at ${at.values.map(p => p.join(' = ')).join(', ')}`, true);
}

/** y on the graph: the picture as you see it is a figure on the page, in LaTeX's own drawing (pgfplots) */
export function graphToPaper(this: App) {
  if (prefs.graphAt === 'hidden') cycleGraph('below');
  if (this.mode === 'walk') this.leaveGraph(true); else this.closeModes();
  late?.();
  this.graph.figure(f => {
    if (!f) return this.refuse('Only a flat picture can go on the page so far: a curve, a region, an area, arrows.');
    const { slot } = this, said = this.pagePort.figure(slot?.focus ? null : slot?.uid ?? null, f.tex, captionOf(f), f.from);
    if (said === 'same') return this.refuse('That picture is on the page already.');
    this.say(said === 'new' ? 'On the page, as LaTeX. Its words are yours to write.' : 'The picture on the page is this one now.');
  });
}
/** what a figure is of, in a few words to start from */
function captionOf({ of, kind, mat }: { of: Eq[]; kind: string; mat?: string }): string {
  const all = of.map(e => `$${toLatex(e)}$`), list = all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0] ?? '', e = of[0];
  if (!e) return '';
  if (mat && relOf(e) === 'expr') return mat === 'map' ? `What ${list} does to the plane.` : `${list}.`;
  if (kind === 'slopes') return `The slopes of ${list}.`;
  if (kind === 'area') return `The area ${all[0]}.`;
  if (kind !== 'plane') return `${list}.`;
  return of.length === 1 && symbols(e).length === 1 && !['expr', 'def'].includes(relOf(e)) ? `Where ${list}.` : `The graph${all.length > 1 ? 's' : ''} of ${list}.`;
}

/** the bar while you stand on the graph */
export function walkHints(this: App): string {
  const f = this.graph.keys.foot, cap = (k: string) => `<kbd${k.length > 1 ? ' class="wide"' : ''}>${k}</kbd>`, hint = (keys: string, what: string) => `<span class="hint">${keys} ${what}</span>`, sides = cap('←') + cap('→'), all = sides + cap('↑') + cap('↓');
  const on = '<span class="hint">On the graph</span>', back = (this.graph.flat ? hint(cap('y'), 'onto the page') : '') + hint(cap('Esc'), 'back');
  if (!f) return on + back;
  if (f?.k === 'box') return on + hint(all, 'turn it') + back;
  if (f?.k === 'pair') return on + hint(sides, 'walk') + back;
  if (f?.k === 'field') return on + hint(all, 'move') + hint(cap('Enter'), 'the solution through here') + back;
  if (f?.k !== 'curve') return on + hint(f?.k === 'end' ? sides : all, f?.k === 'end' ? 'move this end' : f?.k === 'row' ? 'move this line' : 'move this arrow') + hint(cap('Tab'), f?.k === 'end' ? 'the other end' : 'the next') + hint(cap('Enter'), 'keep it') + back;
  const at = this.graph.here, put = `<span class="ml">${escapeHtml(at ? amount(...at.put) : '')}</span>`, every = !!at && at.slot !== null && !!this.slots[at.slot] && holdsForEvery(this.eqOf(at.slot), at.put[0]);
  return on + hint(sides, 'walk') + hint(cap('Tab'), 'next point') + (at && at.slot !== null ? hint(cap('Enter'), every ? `put ${put} in` : `try ${put}`) : '') + (at?.touch ? hint(cap('t'), 'the line that touches it') : '') + back;
}
