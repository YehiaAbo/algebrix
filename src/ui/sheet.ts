// The work as data: the equations on the sheet, each with its steps and where you are in
// them. No drawing and no sound here, so the rules (undo skips automatic tidy steps,
// conditions add up, nine equations at most, nothing you tried is lost) are unit-tested on their own.
import { Eq, symbols, isIneq, key, relOf } from '../engine/ast';
import { hasCalc } from '../engine/calcmoves';
import { solveInequality } from '../engine/inequality';
import { direction, Checked, solvedFor } from '../engine/moves';
import { Link, Slot, Step } from './shared';
import type { Aim } from '../engine/again';
import { ensureIds, keepLine, linesOf, newId, switchLine } from './tree';

export interface Sheet { slots: Slot[]; cur: number }

export const MAX_EQUATIONS = 9;

/** the equation a case came out of (itself, when it isn't a case) */
export const homeOf = (s: Sheet, of: Slot): Slot => (of.origin && of.from ? s.slots.find(h => h.uid === of.from!.slot) : null) ?? of;

/** the line this one began with, once you are past it: it still holds (x + 1/x = 3, cubed, and put to use in what comes) */
export const firstLine = (s: Sheet): Eq | null => { const o = s.slots[s.cur], e = o && !o.focus && o.at > 0 ? o.steps[0].eq : null; return e && relOf(e) === '=' && !hasCalc(e) && key(e) !== key(eqOf(s, s.cur)) ? e : null; };

/** the other equations on the sheet, as facts about the one you are on: not another case of it (that is
 *  an alternative), nor a piece taken aside; and the line it began with */
export const sheetFacts = (s: Sheet): { at: string; eq: Eq; slot: number }[] =>
  s.slots.flatMap((o, j) => (j === s.cur ? [firstLine(s)].flatMap(e => (e && o.uid ? [{ at: `${o.uid}:start`, eq: e, slot: j }] : [])) : o.focus || !o.uid || areCases(s, s.cur, j) ? [] : [{ at: o.uid, eq: eqOf(s, j), slot: j }]));

export const eqOf = (s: Sheet, i: number): Eq => { const sl = s.slots[i]; return sl.steps[sl.at].eq; };

/** what an equation was before it was typed over (or changed in the graph's list), and what it became,
 *  so undo goes back past its start. Beside the slots, not in them: it is not saved */
interface Other { slot: Slot; at: number }
const WAS = new WeakMap<Slot, Other>(), THEN = new WeakMap<Slot, Other>();
/** an equation made from a step of this one and taken back by undo, and the place it had */
const MADE = new WeakMap<Slot, Other>();

/** a typed equation: added as a new one, or replacing the current one. Null, or why not.
 *  from: the step it came out of, when a move made it (a derivative, a limit…) */
export function place(s: Sheet, eq: Eq, asNew: boolean, from?: Link): string | null {
  const fresh = start(eq, from);
  if (asNew || !s.slots.length) {
    if (s.slots.length >= MAX_EQUATIONS) return 'Nine equations is the limit for now.';
    s.slots.push(fresh);
    s.cur = s.slots.length - 1;
  } else retype(s, s.cur, eq, fresh);
  return null;
}

const start = (eq: Eq, from?: Link): Slot => ({ steps: [{ eq, label: 'start', conditions: [], id: newId() }], at: 0, sel: null, uid: newId(), ...(from ? { from } : {}) });

/** equation i becomes this one, from its start; undo brings the old one back with all its steps */
export function retype(s: Sheet, i: number, eq: Eq, fresh = start(eq)): void {
  const old = s.slots[i];
  WAS.set(fresh, { slot: old, at: old.at });
  THEN.set(old, { slot: fresh, at: old.at });
  s.slots[i] = fresh;
}

/** a work and every case that came out of its splits, in their order */
export function familyOf(s: Sheet, slot: Slot): Slot[] {
  const own = s.slots.filter(c => c.origin && c.from?.slot === slot.uid);
  return [slot, ...own.flatMap(c => familyOf(s, c))];
}

/** a work and its cases in the place of what they were: each where the one with its name stood, new ones
 *  after their work, and the ones that are no more gone. The work you are on stays the one you are on */
export function exchange(s: Sheet, out: Slot[], into: Slot[]): void {
  const on = s.slots[s.cur], of = new Map(into.map(x => [x.uid, x])), left = new Set(out), at0 = Math.max(0, s.slots.findIndex(x => left.has(x)));
  const next = s.slots.flatMap(x => { const y = left.has(x) ? of.get(x.uid) : x; if (left.has(x)) of.delete(x.uid); return y ? [y] : []; });
  next.splice(next.includes(into[0]) ? next.indexOf(into[0]) + 1 : at0, 0, ...of.values());
  s.slots.splice(0, s.slots.length, ...next);
  const at = s.slots.findIndex(x => x === on || x.uid === on.uid);
  s.cur = at >= 0 ? at : s.slots.indexOf(into[0]);
}

/** the cases that go with a work whose problem changed, before and after */
const FAMILY = new WeakMap<Slot, Slot[]>();
/** the problem of a work changed and it was played again: undo at its start brings it back as it was,
 *  with its cases, and redo there takes it forward again. Changed again before anything else is done,
 *  it is still one change */
export function remember(old: Slot, was: Slot[], now: Slot, are: Slot[]): void {
  WAS.set(now, { slot: old, at: old.at });
  THEN.set(old, { slot: now, at: old.at });
  FAMILY.set(old, was); FAMILY.set(now, are);
}
const take = (s: Sheet, to: Slot) => { const slot = s.slots[s.cur]; exchange(s, FAMILY.get(slot) ?? [slot], FAMILY.get(to) ?? [to]); };

/** take a move. The steps after the current one leave the line you're on but stay in the
 *  tree; a move that gives the same as a step already taken from here goes back to that step
 *  (out.again) instead of copying it. link: the step in another equation the move used */
export function addStep(s: Sheet, r: Checked, opts: { link?: Link | null; out?: { again: boolean; back?: number }; by?: By } = {}): Step {
  const slot = s.slots[s.cur];
  THEN.delete(slot); MADE.delete(slot);
  ensureIds(slot);
  const path = slot.steps.slice(0, slot.at + 1), k = key(r.eq);
  // back where you were a few steps ago (a reorder undone, x then ÷ x): go back to that step and
  // count it, so the tree doesn't grow a new branch for a round trip
  const back = slot.at > 0 && !opts.link ? path.findIndex(st => key(st.eq) === k) : -1;
  if (back >= 0 && back < slot.at) {
    const st = slot.steps[back];
    // the same equation, but its pieces as this move left them: 2·2 with the two 2s swapped looks
    // the same as before, yet the stage must slide the 2 you pushed, not the ones it had then
    st.eq = r.eq;
    st.back = (st.back ?? 0) + 1;
    slot.at = back;
    if (opts.out) opts.out.back = st.back;
    return st;
  }
  for (const line of linesOf(slot)) {
    const next = line[slot.at + 1];
    if (next && key(next.eq) === k && path.every((st, i) => line[i].id === st.id)) {
      next.eq = r.eq;
      // (one step back and forth on the same line is no news)
      if (opts.out) opts.out.again = line !== slot.steps;
      switchLine(slot, line);
      slot.at++;
      return next;
    }
  }
  const step = stepFrom(slot.steps[slot.at], r, opts);
  if (slot.steps.length > slot.at + 1) keepLine(slot, slot.steps);
  slot.steps = slot.steps.slice(0, slot.at + 1);
  slot.steps.push(step);
  slot.at++;
  return step;
}

/** how a step was taken, so it can be taken again when the problem changes (engine/again.ts) */
export interface By { aim?: Aim | null; typed?: string }

/** the step a move makes after this one: its conditions carry forward, and a one-variable inequality
 *  that is solved gets its answer written out */
export function stepFrom(prev: Step, r: Checked, opts: { link?: Link | null; by?: By } = {}): Step {
  const renamed = prev.conditions.map(c => (r.rename ?? []).reduce((t, [a, b]) => t.split(a).join(b), c));
  const conditions = [...new Set([...renamed, ...(r.conditions ?? [])])];
  let answer = r.answer;
  const sv = solvedFor(r.eq);
  if (!answer && isIneq(r.eq) && sv && symbols(r.eq).length === 1) { const a = solveInequality(r.eq, sv); if (!('error' in a)) answer = a.text; }
  const step: Step = { eq: r.eq, label: r.label, conditions, auto: r.auto, rule: r.rule ?? r.label, dir: direction(r), answer, id: newId(), ...(opts.link ? { link: opts.link } : {}), ...(r.given?.length ? { given: r.given } : {}), ...(opts.by?.aim ? { aim: opts.by.aim } : {}), ...(opts.by?.typed !== undefined ? { typed: opts.by.typed } : {}) };
  if (r.hints.absorbs.size || r.hints.flights.length || r.hints.passes) step.fx = { absorbs: [...r.hints.absorbs], flights: r.hints.flights.map(f => ({ ...f })), ...(r.hints.passes ? { passes: r.hints.passes } : {}) };
  return step;
}

/** back one step, past any automatic tidy steps; from the original, to what it was typed over. False
 *  when there is nothing before it */
export function undo(s: Sheet): boolean {
  const slot = s.slots[s.cur];
  if (slot.at === 0) {
    const old = WAS.get(slot);
    if (old) take(s, old.slot);
    return !!old || unmade(s, slot);
  }
  while (slot.at > 1 && slot.steps[slot.at].auto) slot.at--;
  slot.at--;
  return true;
}

/** an equation a move made out of another (a derivative, an arc length) goes back into it, unless something
 *  came out of this one too */
function unmade(s: Sheet, slot: Slot): boolean {
  const home = s.slots.findIndex(o => o !== slot && o.uid === slot.from?.slot);
  if (home < 0 || slot.origin || slot.steps[0].label.startsWith('case ') || s.slots.some(o => o.from?.slot === slot.uid)) return false;
  const back = s.slots[home], at = s.slots.indexOf(slot);
  MADE.set(back, { slot, at });
  s.slots.splice(at, 1);
  s.cur = s.slots.indexOf(back);
  return true;
}

/** forward one step, through any automatic tidy steps that follow it. False at the end. */
export function redo(s: Sheet): boolean {
  const slot = s.slots[s.cur], then = THEN.get(slot), made = MADE.get(slot);
  if (then && then.at === slot.at) { take(s, then.slot); return true; }
  if (made && made.slot.from!.step === slot.steps[slot.at].id && s.slots.length < MAX_EQUATIONS) {
    MADE.delete(slot);
    s.cur = Math.min(made.at, s.slots.length);
    s.slots.splice(s.cur, 0, made.slot);
    return true;
  }
  if (slot.at >= slot.steps.length - 1) return false;
  slot.at++;
  while (slot.at < slot.steps.length - 1 && slot.steps[slot.at + 1].auto) slot.at++;
  return true;
}

/** remove the current equation; the one after it (or before, at the end) becomes current */
export function removeCurrent(s: Sheet): boolean {
  if (s.slots.length < 2) return false;
  s.slots.splice(s.cur, 1);
  s.cur = Math.min(s.cur, s.slots.length - 1);
  return true;
}

/** are equations i and j cases of one split (u = A or u = B)? Cases are alternatives, not a
 *  system, so one can't be put into the other. A case starts with the label "case n" and
 *  comes from a step of the equation that was split (which goes on as the first case). */
export function areCases(s: Sheet, i: number, j: number): boolean {
  const a = s.slots[i], b = s.slots[j];
  if (!a || !b || i === j) return false;
  const isCase = (sl: Slot) => !!sl.from && sl.steps[0].label.startsWith('case ');
  if (isCase(b) && b.from!.slot === a.uid) return true;
  if (isCase(a) && a.from!.slot === b.uid) return true;
  return isCase(a) && isCase(b) && a.from!.slot === b.from!.slot && a.from!.step === b.from!.step;
}
