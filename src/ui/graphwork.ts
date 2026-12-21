// The graph's section and the stage: what the graph is told to draw, and what a change made in its
// list (a row typed over, a line or an arrow dragged, a slider's value put in) does to the equations.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq } from '../engine/ast';
import type { Around, PaneHost } from '../graph/pane';
import { say } from '../graph/numbers';
import { cycleGraph } from './panels';
import { ms, prefs } from './prefs';
import * as sheet from './sheet';
import { sound } from './sound';
import type { App } from './app';

/** the equation shown and its neighbours; a piece taken aside is drawn by itself */
function around(app: App): Around {
  const { slot, cur } = app, start = slot?.steps[0];
  return {
    id: `${slot?.uid}|${start?.id}`, slot: Math.max(0, cur), from: slot?.focus ? undefined : slot?.origin ?? start?.eq,
    others: slot?.focus ? [] : app.slots.flatMap((s, i) => (i === cur || s.focus ? [] : [{ eq: app.eqOf(i), slot: i }])),
  };
}

/** the graph is drawn once the move has played, not in the key press: its sampling would take the
 *  frames the move animates in (held m redraws it once, when you let go) */
let soon = 0;
export function drawGraph(this: App, animate: boolean, sameSet: boolean) {
  const eq = this.shown, at = around(this);
  clearTimeout(soon);
  if (animate || !this.graph.eq) this.graph.draw(eq, animate, at, sameSet);
  else soon = window.setTimeout(() => this.graph.draw(eq, false, at, sameSet), ms(440));
}

export function graphHost(this: App): PaneHost {
  return {
    change: (i, eq, done) => this.changeLine(i, eq, done),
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
