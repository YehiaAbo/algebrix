// Shift + an arrow pushes the piece you hold. Right after a push the opposite key takes it back, whatever the push was
// (user, 2026-12-23: "if you click the key to make it do the opposite … you should always be able to go back like that"),
// as many pushes as were made in a row. Aim at something else and an arrow means what it means there.
import { Eq, key } from '../engine/ast';
import { CheckedResult, introduced, isErr } from '../engine/moves';
import { shiftSideways, shiftVertical } from '../engine/levels';
import { newHints } from '../engine/simplify';
import type { App } from './app';
import type { Slot, Step, StepFx } from './shared';

export type Way = 'slideL' | 'slideR' | 'lift' | 'drop';
const OTHER: Record<Way, Way> = { slideL: 'slideR', slideR: 'slideL', lift: 'drop', drop: 'lift' };
/** a push made: where it left you, and the line (and the piece aimed) it was made on */
export interface Pushed { way: Way; slot: Slot; at: number; sel: string | null; eq: Eq; held: string | null; fx: StepFx }

/** the push this key would take back: the last one, when nothing else happened since */
export function pushBack(this: App, way: Way): Pushed | null {
  const last = this.pushes[this.pushes.length - 1];
  return last && last.way === OTHER[way] && last.slot === this.slot && last.at === this.at && last.sel === this.sel ? last : null;
}

export function push(this: App, way: Way) {
  const back = this.pushBack(way), eq = this.eq, held = this.sel, slot = this.slot;
  const r: CheckedResult = way === 'lift' || way === 'drop' ? shiftVertical(eq, held, way === 'lift' ? -1 : 1) : shiftSideways(eq, held, way === 'slideL' ? -1 : 1);
  if (back) {
    this.pushes.pop();
    // (a push that is its own way back plays as itself)
    if (!isErr(r) && key(r.eq) === key(back.eq)) return this.apply(r);
    return this.apply(introduced({ eq: back.eq, label: 'back as it was', hints: newHints(), factor: () => 1, select: back.held }, 'a line it was before'), 0.95, { along: { ...this.travel([{ fx: back.fx } as Step], []), quick: false } });
  }
  const last = this.pushes[this.pushes.length - 1];
  if (last && (last.slot !== slot || last.at !== this.at || last.sel !== held)) this.pushes = [];
  if (!this.apply(r) || isErr(r)) return false;
  this.pushes.push({ way, slot: this.slot!, at: this.at, sel: this.sel, eq, held, fx: { absorbs: [...r.hints.absorbs], flights: r.hints.flights.map(f => ({ ...f })), ...(r.hints.passes ? { passes: r.hints.passes } : {}) } });
  return true;
}
