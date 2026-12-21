// The sets part of the app: e proves an identity by named laws (or takes a set to its shortest form),
// the bar says what the keys do there, and the letters that name sets are kept in sync.
import { EMPTY, relOf, isSet, find } from '../engine/ast';
import { SETS } from '../engine/parse';
import { checked, isErr, Checked } from '../engine/moves';
import { canon, counterexample, emptyText, isSetEq, sameSet, setAt, setLetters, solveSets } from '../engine/sets';
import { toText } from '../engine/print';
import type { App } from './app';
import { escapeHtml } from './shared';

/** the letters the equations here use as sets, so |A| typed next to them counts A */
export function syncSets(this: App) {
  SETS.clear();
  for (let i = 0; i < this.slots.length; i++) for (const v of setLetters(this.eqOf(i))) SETS.add(v);
}

/** e with sets here: true when it had something to do (or said why not) */
export function solveSetKey(this: App): boolean {
  const e = this.eq;
  if (!isSetEq(e)) return false;
  if (relOf(e) === '≟' && canon(e.lhs) === canon(e.rhs)) { this.refuse('Both sides are the same already: proved.'); return true; }
  const steps = solveSets(e);
  if (!steps) return false;
  if ('error' in steps) { this.refuse(steps.error); return true; }
  const ready: Checked[] = [];
  let cur = e;
  for (const m of steps) { const r = checked(cur, m); if (isErr(r)) { this.refuse(r.error); return true; } ready.push(r); cur = r.eq; }
  this.select(null, true);
  const last = cur;
  // what the answer says, in words: B ∖ A = ∅ is “everything in B is in A”
  this.play(ready, relOf(e) !== '=' ? undefined : () => this.say(relOf(last) === '=' && last.rhs.k === 'sym' && last.rhs.name === EMPTY ? `So it is true exactly when ${emptyText(last.lhs)}.` : `So it is true exactly when ${toText(last.lhs)} and ${toText(last.rhs)} are the same set.`), 720);
  return true;
}

/** what is said when a line about sets is put on the stage */
export function setWelcome(this: App): string | null {
  const e = this.eq, rel = relOf(e);
  if (!isSetEq(e)) return null;
  if (rel === 'expr') return 'Aim at a piece to see it in the diagram. Tab has the laws that fit it, s tidies, e finds the shortest form.';
  if (rel === '≟' || sameSet(e.lhs, e.rhs)) return 'True for every choice of these sets. Prove it with Tab, one side at a time, or press e for a short proof by named laws.';
  const c = counterexample(e.lhs, e.rhs);
  return c ? `Not true for all sets: ${c.text} is only in ${c.side === 'lhs' ? 'the left' : 'the right'} side. e says exactly when it is true.` : null;
}

/** the bar while a piece of a set is aimed */
export function setHints(this: App): string | null {
  if (!this.slots.length) return null;
  const e = this.eq, node = this.sel && this.sel !== 'eq' ? find(e, this.sel) : null, at = setAt(e, this.sel);
  if (!at && !(isSetEq(e) && (!this.sel || this.sel === 'eq'))) return null;
  if (node && !isSet(node) && node.k !== 'sym') return null;
  const parts = [`<span class="what" data-text="${node ? escapeHtml(toText(node)) : ''}">${node ? escapeHtml(toText(node)) : this.sel === 'eq' ? 'whole equation' : 'nothing aimed'}</span>`];
  const hint = (keys: string, text: string) => parts.push(`<span class="hint">${keys} ${escapeHtml(text)}</span>`);
  if (!this.sel) hint('<kbd class="wide">Space</kbd>', 'aim');
  hint('<kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd>', 'walk');
  if (at) hint('<kbd>Tab</kbd>', 'the laws that fit it');
  hint('<kbd>s</kbd>', 'tidy');
  hint('<kbd>e</kbd>', relOf(e) === '≟' ? 'prove it' : relOf(e) === 'expr' ? 'shortest form' : 'when is it true?');
  parts.push('<span class="spacer"></span><span class="hint dim"><kbd>u</kbd> undo</span><span class="hint dim"><kbd>?</kbd> manual</span>');
  return parts.join('');
}
