// What C has for an ∫. The general moves (toolbox.ts): a letter of yours, by parts, one ∫ for each term, a number out, the
// inside another way, its ends. The piece you have selected is your u; with nothing selected, you say it. The ideas:
// what a book would try on this one (a trig letter, a reflection, a series), in a tab of their own.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, cloneFresh, dOf, eq as mkEq, find, frac, key, sym, symbols, walk } from '../engine/ast';
import { backwardsStep } from '../engine/backwards';
import { dependsOn, derivative } from '../engine/calculus';
import { cameBackFrom } from '../engine/cameback';
import { newD, restIn } from '../engine/halfway';
import { addAndTake, innerPieces, insideAs, insideShapes, topAndBottom } from '../engine/inside';
import { byParts, intStep, plugBounds, uCandidate } from '../engine/integrate';
import { knownIntegral } from '../engine/knownint';
import { isErr } from '../engine/moves';
import { toText } from '../engine/print';
import { otherOrder, polarFits, regionOf, toPolar } from '../engine/regions';
import { asRectangles, cutAt, eachTerm, endsSwapped, numberOut, ownLetter, ownParts, swapOut } from '../engine/signs';
import { tidy } from '../engine/small';
import { otherAxis } from '../engine/substitutions';
import { averaged, reflect, target } from '../engine/symmetry';
import { underD } from '../engine/under';
import { waysFor } from '../engine/ways';
import { Card, hands } from './calchands';
import { IDEAS } from './toolbox';
import type { App } from './app';

type Int = Extract<Node, { k: 'int' }>;
/** a u that only makes it worse: arcsines and logs that were not there */
const worse = (n: Node) => { let bad = false; walk(n, m => { if (m.k === 'fn' && (m.name === 'asin' || m.name === 'acos' || m.name === 'atan' || m.name === 'abs')) bad = true; }); return bad; };

/** every move for the ∫ of this line. add: the tab it goes on, and its card */
export function integralWork(this: App, eq: Eq, sel: string | null, add: (tab: string, t: Card) => void) {
  const I = 'Integrals', { step, says } = hands(this, eq, sel, add);
  const T = target(eq, sel) as Int | null, x = T?.v ?? 'x', inner = hasDeriv(eq), inD = !!T && !!dOf(T), ends = !!(T?.lo && T.hi), over = regionOf(eq, sel);

  /* on the way: there only when they are next */
  // the integral this work started from, back again after by parts twice: solved for like an unknown
  const before = () => this.steps.slice(0, this.slot!.at).map(s => s.eq);
  step(I, 'o', 'it came back: solve for it', e => cameBackFrom(e, before()) ?? { error: 'It is not back yet.' }, { lead: true, pitch: 1.15 });
  // half in a letter you named: dx as du, then what is left of x, a piece at a time
  const half = [newD, restIn].some(go => step(I, 'k', null, go, { lead: true, tidies: true, pitch: 1.15 }));
  // a factor under the d: the aimed one, or the one that is the d of something written beside it
  step(I, 'd', null, (e, s) => underD(e, s) ?? { error: 'Nothing here is the d of the rest.' }, { lead: true });
  if (hasAt(eq)) step(I, 'p', 'plug in the bounds', plugBounds, { lead: true });
  const r = intStep(eq, sel);
  step(I, 'i', null, intStep, { lead: !inner, ...(T ? { off: true } : {}) });
  if (!T) return;

  /* yours to choose: the piece you have selected, or what you type */
  const taken = this.lettersInUse(), at = pieceIn(T, sel), free = ['u', 'w', 's', 'p'].find(c => c !== x && !taken.includes(c) && !symbols(eq).includes(c)) ?? 'q';
  const parts = (e: Eq, s: string | null) => byParts(e, s);
  if (inD) step(I, 'b', 'by parts', parts);
  else {
    if (at && at.k !== 'sym') {
      // its d is there as well (x dx with x² + 1): the steps one by one, as by hand. Else in one go
      const text = `${free} = ${toText(at)}`, got = ownLetter(eq, T.id, text, taken), d = derivative(at, x), rest = d && tidy(frac(cloneFresh(T.arg), d));
      const easy = !!rest && toText(rest).length < toText(T.arg).length && !dependsOn(swapOut(rest, at, sym(free)), x);
      add(I, { key: 'u', label: 'this piece as a letter', shape: mkEq(sym(free), at), ...('error' in got ? { ok: false, why: got.error } : { ok: true, move: got.move }), run: () => (easy ? void this.uSubShortcut() : this.takeOwnFrom(ownLetter(this.eq, T.id, text, this.lettersInUse()))) });
    } else { const fits = uCandidate(eq, sel); says(I, 'u', 'a letter for a piece', `${free} =`, `${x}^2 + 1`, (e, s, text) => ownLetter(e, s, /=/.test(text) ? text : `${free} = ${text}`, this.lettersInUse()), fits ? { bare: () => void this.uSubShortcut(), pic: t => ({ label: t && /=/.test(t) ? t : `${free} = ${t ?? toText(fits)}` }) } : { pic: t => (t ? { label: /=/.test(t) ? t : `${free} = ${t}` } : null) }); }
    says(I, 's', `${x} as something`, `${x} =`, '3 sin(θ)', (e, s, text) => ownLetter(e, s, `${x} = ${text}`, this.lettersInUse()), { pic: t => (t ? { label: `${x} = ${t}` } : null) });
    if (at && T.arg !== at) step(I, 'b', 'by parts, with this as u', parts, { shape: mkEq(sym('u'), at), off: true });
    else says(I, 'b', 'by parts', 'u =', x, ownParts, { bare: () => this.apply(byParts(this.eq, this.sel), 1.1), pic: t => { const r = t ? null : byParts(eq, sel); return t ? { label: `by parts: u = ${t}`, rule: 'by parts' } : r && !isErr(r) ? { label: r.label, rule: 'by parts' } : null; } });
  }
  step(I, 'l', 'one for each term', (e, s) => eachTerm(e, s, 'int'), { near: true, off: true });
  step(I, 'n', 'the number out', (e, s) => numberOut(e, s, 'int'), { near: true, off: true });
  says(I, '.', 'top and bottom ×', 'times', `1 - ${x}`, (e, s, text) => topAndBottom(e, s, 'int', text));
  says(I, '+', 'add and subtract', 'add', '1', (e, s, text) => addAndTake(e, s, 'int', text));
  says(I, '?', 'in your form', 'as', `? + ?/(${x} + 1)`, (e, s, text) => insideAs(e, s, 'int', text));
  if (ends) {
    says(I, 'm', 'cut in two', `at ${x} =`, '1', (e, s, text) => cutAt(e, s, 'int', text));
    step(I, 'r', 'from the other end', reflect, { pitch: 1.05, off: true });
    step(I, 'j', 'ends swapped', endsSwapped);
  }
  if (over) step(I, 'y', null, otherOrder, { lead: isErr(r) });

  /* ideas: what a book would try on this one */
  const letters = new Set(at ? [key(at)] : []);
  if (!half) step(IDEAS, 'k', null, (e, s) => knownIntegral(e, s) ?? { error: 'It has no name.' });
  // no rule for it as it stands: its answer read backwards, when it is made of its own pieces
  if (isErr(r)) step(IDEAS, 'g', 'read backwards', backwardsStep);
  const ways = inD ? [] : waysFor(eq, T, taken);
  for (const w of ways) { if (w.g) letters.add(key(w.g)); add(IDEAS, { key: w.key, label: w.name, ok: true, move: w.move, run: () => this.takeWay(w) }); }
  if (!inD) {
    const size = toText(T).length;
    let n = 0;
    for (const p of innerPieces(T.arg, x)) {
      const text = `${free} = ${toText(p)}`, got = n > 1 || letters.has(key(p)) ? { error: '' } : ownLetter(eq, sel, text, taken);
      if ('error' in got || worse(got.move.eq) || toText(target(got.move.eq, null) ?? got.move.eq).length > size * 1.5 + 6) continue;
      n++;
      add(IDEAS, { key: '', label: got.move.label, ok: true, move: got.move, run: () => this.takeOwnFrom(ownLetter(this.eq, this.sel, text, this.lettersInUse())) });
    }
    if (T.arg.k === 'mul') for (const { id } of T.arg.factors.filter(f => dependsOn(f, x) && f !== at)) step(IDEAS, '', null, e => byParts(e, id));
  }
  for (const s of insideShapes(eq, sel, 'int').slice(0, 3)) step(IDEAS, '', s.name, (e, s0) => insideShapes(e, s0, 'int').find(q => q.name === s.name)?.move ?? { error: 'That is gone.' });
  // two integrals over a region: polar where it helps
  const polar = over ? toPolar(eq, sel) : { error: '' };
  if (!isErr(polar) && polarFits(polar)) step(IDEAS, hasAt(eq) ? '' : 'p', 'polar: r and θ', toPolar);
  if (ends) {
    // (its mirror image tells nothing new about a region: the two ways of cutting it do)
    const avg = averaged(eq, sel);
    if (!isErr(avg) && (!over || avg.constant || avg.simpler)) step(IDEAS, 'v', null, averaged);
    // the same area with x and y changing places, when the inside can be undone
    if (isErr(r) && !over) step(IDEAS, 'y', 'read along the other axis', (e, s) => { const J = target(e, s); return J ? otherAxis(e, J) : { error: 'There is no ∫ here.' }; });
    step(IDEAS, 'z', 'as rectangles', asRectangles);
  }
}
/** what is selected inside the ∫, when it has its letter in it */
function pieceIn(T: Int, sel: string | null): Node | null {
  const n = sel && sel !== 'eq' && sel !== T.id ? find(T.arg, sel) : null;
  return n && dependsOn(n, T.v) ? n : null;
}
const hasDeriv = (e: Node) => { let f = false; walk(e, n => { if (n.k === 'deriv') f = true; }); return f; };
const hasAt = (e: Node) => { let f = false; walk(e, n => { if (n.k === 'at') f = true; }); return f; };
