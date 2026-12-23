// The Integrals tab of C as a workbench: what you can do with an ∫, a line for each kind of move. Work it out, bring in
// a letter, by parts, write the inside another way, move the ∫ itself around. Every line has a card that is yours to
// fill in (your u, your cut, your factor on top and bottom), so nothing waits for Algebrix to think of it. On a line with
// no ∫ yet the same moves are there over it, and taking one puts the ∫ over the line first.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, dOf, eq as mkEq, key, num, sym, walk } from '../engine/ast';
import { backwardsStep } from '../engine/backwards';
import { dependsOn } from '../engine/calculus';
import { cameBackFrom } from '../engine/cameback';
import { newD, restIn } from '../engine/halfway';
import { addAndTake, innerPieces, insideAs, insideShapes, topAndBottom } from '../engine/inside';
import { byParts, intStep, plugBounds, uCandidate, uSub } from '../engine/integrate';
import { knownIntegral } from '../engine/knownint';
import { CheckedResult, isErr } from '../engine/moves';
import { parseExpr } from '../engine/parse';
import { toText } from '../engine/print';
import { otherOrder, polarFits, regionOf, toPolar } from '../engine/regions';
import { asRectangles, cutAt, eachTerm, endsSwapped, numberOut, ownLetter, ownParts } from '../engine/signs';
import { otherAxis } from '../engine/substitutions';
import { averaged, reflect, target } from '../engine/symmetry';
import { underD } from '../engine/under';
import { waysFor } from '../engine/ways';
import { Card, PLUS, TIMES, hands } from './calchands';
import type { App } from './app';

type Int = Extract<Node, { k: 'int' }>;
const line = (s: string) => mkEq(parseExpr(s), num(0), 'expr');
const drawn = (r: CheckedResult) => (isErr(r) ? null : r.eq);
/** a u that only makes it worse: arcsines and logs that were not there */
const worse = (n: Node) => { let bad = false; walk(n, m => { if (m.k === 'fn' && (m.name === 'asin' || m.name === 'acos' || m.name === 'atan' || m.name === 'abs')) bad = true; }); return bad; };

/** every move for the ∫ of this line, each on the line it belongs to */
export function integralWork(this: App, eq: Eq, sel: string | null, put: (t: Card) => void) {
  const out: Card[] = [], add = (row: string, t: Card) => { t.row = row; out.push(t); put(t); };
  const T = target(eq, sel) as Int | null, x = T?.v ?? 'x', inner = hasDeriv(eq), inD = !!T && !!dOf(T);
  const { step, says, surely } = hands(this, eq, sel, add);

  /* work it out */
  const W = 'Work it out';
  // the integral this work started from, back again after by parts twice: solved for like an unknown
  const before = () => this.steps.slice(0, this.slot!.at).map(s => s.eq);
  step(W, 'o', 'it came back: solve for it', e => cameBackFrom(e, before()) ?? { error: 'It is not back yet.' }, { lead: true, pitch: 1.15 });
  // half in a letter you named: dx as du, then what is left of x, a piece at a time
  const half = [['k', newD], ['x', restIn]].some(([k, go]) => step(W, k as string, null, go as typeof newD, { lead: true, tidies: true, pitch: 1.15 }));
  const r = intStep(eq, sel);
  step(W, 'i', null, intStep, { lead: !inner });
  step(W, half || out.some(t => t.key === 'k') ? '' : 'k', null, (e, s) => knownIntegral(e, s) ?? { error: 'It has no name.' }, { lead: true });
  // a factor under the d: the aimed one, or the one that is the d of something written beside it
  step(W, 'd', null, (e, s) => underD(e, s) ?? { error: 'Nothing here is the d of the rest.' }, { lead: true });
  // no rule for it as it stands: its answer read backwards, when it is made of its own pieces
  if (isErr(r)) step(W, 'g', 'read backwards', backwardsStep);
  if (hasAt(eq)) step(W, 'p', 'plug in the bounds', plugBounds, { lead: true });
  if (!T) return;

  /* bring in a letter */
  const S = 'Substitute', taken = this.lettersInUse(), u = inD ? null : uCandidate(eq, sel), letters = new Set<string>();
  if (u) { letters.add(key(u)); add(S, { key: 'u', label: `u = ${toText(u)}`, shortcut: true, ok: true, move: uSub(eq, sel).move, run: () => this.uSubShortcut() }); }
  const ways = inD ? [] : waysFor(eq, T, taken);
  for (const w of ways) if (w.u) { if (w.g) letters.add(key(w.g)); add(S, { key: w.key, label: w.name, ok: true, move: w.move, run: () => this.takeWay(w) }); }
  if (!inD) {
    const size = toText(T).length;
    let n = 0;
    for (const p of innerPieces(T.arg, x)) {
      if (n > 1 || letters.has(key(p))) continue;
      const w = x === 'u' ? 'w' : 'u', text = `${w} = ${toText(p)}`, got = ownLetter(eq, sel, text, taken);
      if ('error' in got || worse(got.move.eq) || toText(target(got.move.eq, null) ?? got.move.eq).length > size * 1.5 + 6) continue;
      n++;
      add(S, { key: '', label: got.move.label, ok: true, move: got.move, run: () => { const g = ownLetter(this.eq, this.sel, text, this.lettersInUse()); if ('error' in g) return this.refuse(g.error); this.takeOwn(g); } });
    }
    const w = x === 'u' ? 'w' : 'u';
    says(S, 's', 'your own letter', `${w} =`, `${x}^2 + 1, or ${x} = 3 sin(θ)`, () => mkEq(parseExpr(w), parseExpr('□')), (e, s, text) => ownLetter(e, s, text, this.lettersInUse()));
  }

  /* by parts, with each factor as u: the card shows where each one leads */
  const P = 'By parts', b = byParts(eq, sel);
  step(P, 'b', isErr(b) ? null : b.label.replace(/^by parts: /, ''), byParts);
  if (!inD && T.arg.k === 'mul') for (const f of T.arg.factors.filter(f => dependsOn(f, x))) {
    const o = byParts(eq, f.id);
    if (!isErr(o) && (isErr(b) || key(o.eq) !== key(b.eq))) { const id = f.id; add(P, { key: '', label: o.label.replace(/^by parts: /, ''), ok: true, move: o, run: () => this.apply(byParts(this.eq, id), 1.1) }); }
  }
  says(P, 'w', 'your own u', 'u =', x, () => line(x === 'u' || x === 'v' ? 'f g - int g df' : 'u v - int v du'), ownParts);

  /* the inside, written another way */
  const I = 'Rewrite it';
  for (const s of insideShapes(eq, sel, 'int').slice(0, 3)) add(I, { key: '', label: s.name, ok: true, move: s.move, run: () => { const now = insideShapes(this.eq, this.sel, 'int').find(q => q.name === s.name); if (now) this.apply(now.move, 1.1); } });
  const inside = (l: string) => /series|sin²|cos²|tan²|sec²/.test(l);
  for (const w of ways) if (!w.u && inside(w.name)) add(I, { key: w.key, label: w.name, ok: true, move: w.move, run: () => this.takeWay(w) });
  says(I, '.', 'top and bottom ×', 'times', `1 - ${x}`, () => TIMES, (e, s, text) => topAndBottom(e, s, 'int', text));
  says(I, '+', 'add and subtract', 'add', '1', () => PLUS, (e, s, text) => addAndTake(e, s, 'int', text));
  says(I, '?', 'in your form', 'as', `? + ?/(${x} + 1)`, () => mkEq({ ...T, arg: sym('□') }, num(0), 'expr'), (e, s, text) => insideAs(e, s, 'int', text));

  /* the ∫ itself, moved around */
  const M = 'Move it', over = regionOf(eq, sel), avg = averaged(eq, sel);
  // two integrals over a region: the other order, and polar where it helps
  if (over) {
    step(M, 'y', null, otherOrder, { lead: isErr(r) });
    const polar = toPolar(eq, sel);
    if (!isErr(polar) && polarFits(polar)) step(M, hasAt(eq) ? '' : 'p', 'polar: r and θ', toPolar, { lead: true });
  }
  if (T.arg.k === 'add') step(M, 'l', 'one for each term', (e, s) => eachTerm(e, s, 'int'), { near: true });
  step(M, 'n', 'the number out', (e, s) => numberOut(e, s, 'int'), { near: true });
  for (const w of ways) if (!w.u && !inside(w.name)) add(M, { key: w.key, label: w.name, ok: true, move: w.move, run: () => this.takeWay(w) });
  if (T.lo && T.hi) {
    // (its mirror image tells nothing new about a region: the two ways of cutting it do)
    if (!isErr(avg) && (!over || avg.constant || avg.simpler)) step(M, 'v', null, averaged, { lead: !inner && (!!avg.constant || !!avg.simpler) });
    if (!over) step(M, 'r', null, reflect, { pitch: 1.05 });
    says(M, 'm', 'cut in two', `at ${x} =`, '1', () => drawn(cutAt(eq, sel, 'int', x === 'c' ? 'b' : 'c')), (e, s, text) => cutAt(e, s, 'int', text));
    surely(M, 'j', 'ends swapped', endsSwapped);
    // the same area with x and y changing places, when the inside can be undone
    if (isErr(r) && !over) step(M, 'y', 'read along the other axis', (e, s) => { const J = target(e, s); return J ? otherAxis(e, J) : { error: 'There is no ∫ here.' }; });
    step(M, 'z', 'as rectangles', asRectangles, { near: true });
  }
}
const hasDeriv = (e: Node) => { let f = false; walk(e, n => { if (n.k === 'deriv') f = true; }); return f; };
const hasAt = (e: Node) => { let f = false; walk(e, n => { if (n.k === 'at') f = true; }); return f; };
