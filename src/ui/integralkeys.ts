// What C has for an ∫: the tricks that go on this one, each filled in already and drawn with what it gives. One key takes
// it, and nothing is typed: your own u goes in C's box (=), your own form in ?, and algebra on the inside is Tab's (the
// user, 2026-12-23: "integral tricks and stuff", "there shouldn't be that much manual typing"). The maths: engine/tricks.ts.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, dOf, find, walk } from '../engine/ast';
import { backwardsStep } from '../engine/backwards';
import { dependsOn } from '../engine/calculus';
import { cameBackFrom } from '../engine/cameback';
import { newD, restIn } from '../engine/halfway';
import { insideShapes } from '../engine/inside';
import { byParts, intStep, plugBounds } from '../engine/integrate';
import { knownIntegral } from '../engine/knownint';
import { Checked, isErr } from '../engine/moves';
import { toText } from '../engine/print';
import { asOne, asTwo, isRadius, otherOrder, polarFits, regionOf, squaredUp, toPolar } from '../engine/regions';
import { asRectangles, eachTerm, numberOut, ownLetter } from '../engine/signs';
import { isInf } from '../engine/small';
import { otherAxis } from '../engine/substitutions';
import { averaged, reflect, target } from '../engine/symmetry';
import { byParameter, lettersFor, otherHalf, partsFor, partsToTheEnd } from '../engine/tricks';
import { underD } from '../engine/under';
import { waysFor } from '../engine/ways';
import { Card, stepper } from './calchands';
import { LAST } from './toolbox';
import type { App } from './app';

type Int = Extract<Node, { k: 'int' }>;

/** every trick for the ∫ of this line. add: the tab it goes on, and its card */
export function integralWork(this: App, eq: Eq, sel: string | null, add: (tab: string, t: Card) => void) {
  // the ∫ to work on: the aimed one, or of ∫∫ the one inside
  const outer = target(eq, sel) as Int | null, T = outer && innermost(outer), ends = !!(T?.lo && T.hi), taken = this.lettersInUse();
  // a second card for a key (another u, the other factor) has a number of its own
  const keys = new Set<string>(), own = (k: string) => { for (let i = 1; !k || keys.has(k); i++) k = String(i); keys.add(k); return k; };
  const put = (t: Card) => add('Integrals', { near: true, ...t, key: own(t.key) }), make = stepper(this, eq, sel, (_, t) => put(t)), step = make.bind(null, 'Integrals');

  /* on the way: there only when they are next */
  // the integral this work started from, back again after by parts twice: solved for like an unknown
  const before = () => this.steps.slice(0, this.slot!.at).map(s => s.eq);
  step('o', 'it came back: solve for it', e => cameBackFrom(e, before()) ?? { error: 'It is not back yet.' }, { lead: true, pitch: 1.15 });
  // half in a letter you named: dx as du, then what is left of x, a piece at a time
  const half = [newD, restIn].some(go => step('k', null, go, { lead: true, tidies: true, pitch: 1.15 }));
  if (has(eq, 'at')) step('p', 'plug in the bounds', plugBounds, { lead: true });
  // (a number let out is no way on by itself: the tricks go first)
  const r = intStep(eq, sel), stuck = isErr(r) || r.label === 'constant multiple';
  step('i', null, intStep, { lead: !has(eq, 'deriv'), near: false, ...(T ? { off: true } : {}), ...(stuck ? { at: LAST } : {}) });
  if (!T) return;

  /* your piece as u, or the ones that go */
  const at = pieceIn(T, sel), inD = !!dOf(T), letters = inD || (at && at.k === 'sym') ? [] : lettersFor(eq, T, taken, at), shapes = inD ? [] : insideShapes(eq, T.id, 'int'), ways = inD ? [] : waysFor(eq, T, taken);
  // (its d is there as well, x dx with x² + 1: the steps one by one, as by hand. Else in one go)
  for (const l of letters.slice(0, 3)) put({ key: 'u', label: l.move.label, ok: true, move: l.move, run: () => (l.whole && l.first ? void this.uSubShortcut(undefined, l.g) : this.takeOwnFrom(ownLetter(this.eq, T.id, l.text, this.lettersInUse()))) });
  step('d', null, (e, s) => underD(e, s) ?? { error: 'Nothing here is the d of the rest.' });
  // by parts: the piece you are on as the u, or each factor of it, unless a letter or a split does it outright
  if (inD || (at && T.arg !== at)) step('b', inD ? 'by parts' : null, (e, s) => byParts(e, s));
  else if (stuck && !letters.some(l => l.whole) && !shapes.some(s => s.key === 'a')) {
    // (beside a letter that works, only one that leaves less to do: not sin³ x cos² x, whose rest is twice as long)
    const plain = (m: Checked) => { const I = target(m.eq, null) as Int | null; return !letters.length || !I || toText(I.arg).length <= toText(T.arg).length * 1.5 + 4; };
    partsFor(eq, T).slice(0, 3).forEach((m, i) => plain(m) && step('b', null, e => partsFor(e, T)[i] ?? { error: 'That is gone.' }));
    const all = partsToTheEnd(eq, T.id);
    if (Array.isArray(all)) { const n = all.filter(s => s.rule === 'by parts').length; put({ key: 'm', label: `by parts ${n === 2 ? 'twice' : `${n} times`}${all.some(s => /came back/.test(s.label)) ? ', then solve for it' : ''}`, shortcut: true, ok: true, move: all[all.length - 1], run: () => { const now = partsToTheEnd(this.eq, null); if (Array.isArray(now)) this.play(now); } }); }
  }

  /* the inside as a rule wants it, a trig letter, and the ends */
  for (const s of shapes) if (isErr(r) || !r.label.includes(s.name)) step(s.key, s.name, e => insideShapes(e, T.id, 'int').find(q => q.name === s.name)?.move ?? { error: 'That is gone.' });
  if (!inD) step('j', null, otherHalf);
  // (with a rule for it, only the letters a book would name)
  // (tan(x/2) when no letter of its own does it)
  for (const w of ways) if ((stuck || w.key) && !(w.key === 'h' && letters.length) && (w.key !== 'x' || toText(w.move.eq).length < toText(eq).length * 1.6)) put({ key: w.key, label: w.name, ok: true, move: w.move, run: () => this.takeWay(w) });
  const over = regionOf(eq, sel), polar = over ? toPolar(eq, sel) : { error: '' };
  if (over) step('y', null, otherOrder, { lead: stuck });
  // (p until it is in r and θ: two integrals as one ∫∫, or one that has no formula by its square)
  if (!isErr(polar) && polarFits(polar)) step('p', 'polar: r and θ', toPolar, { lead: isRadius(eq) });
  else if (!over && ends) { step('p', null, asOne, { lead: true }); if (stuck) step('p', null, e => squaredUp(e, T.id)); }
  if (ends) {
    const avg = averaged(eq, T.id), zero = !isErr(avg) && avg.constant && !has(avg.eq, 'int');
    if (!isErr(avg) && (avg.constant || avg.simpler)) step('v', zero ? 'odd: the two halves cancel' : null, e => averaged(e, T.id), zero ? { lead: true, at: -1 } : {});
    if (!over && !isInf(T.lo!) && !isInf(T.hi!)) {
      step('r', null, e => reflect(e, T.id), { pitch: 1.05 });
      // the same area with x and y changing places, when the inside can be undone
      step('y', 'read along the other axis', e => { const J = target(e, T.id); return J ? otherAxis(e, J) : { error: 'There is no ∫ here.' }; });
      if (!stuck) step('', 'as rectangles', e => asRectangles(e, T.id));
    }
    if (stuck) step('f', null, e => byParameter(e, T.id, this.lettersInUse()));
  }

  /* one that is known, or read backwards; and what a sum or a number in it lets go of */
  if (!half) step('k', null, (e, s) => knownIntegral(e, s) ?? { error: 'It has no name.' });
  if (stuck) step('g', 'read backwards', backwardsStep);
  const two = over && step('l', null, asTwo, { push: ['⇧←', 'the inner ∫'] });
  step(two ? '' : 'l', 'one ∫ for each term', (e, s) => eachTerm(e, s, 'int'), two ? {} : { off: true });
  step('n', 'the number out', (e, s) => numberOut(e, s, 'int'), { off: true });
}
/** of an ∫ of an ∫, the one inside */
function innermost(T: Int): Int { let I = T; walk(T.arg, n => { if (n.k === 'int') I = n; }); return I; }
/** what is selected inside the ∫, when it has its letter in it */
function pieceIn(T: Int, sel: string | null): Node | null {
  const n = sel && sel !== 'eq' && sel !== T.id ? find(T.arg, sel) : null;
  return n && dependsOn(n, T.v) ? n : null;
}
const has = (e: Node, k: Node['k']) => { let f = false; walk(e, n => { if (n.k === k) f = true; }); return f; };
