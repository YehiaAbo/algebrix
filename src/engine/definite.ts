// Ways to do an integral when no rule, u-substitution or known name fits. Pure. Each is tried only
// where it leads somewhere: an average with its reflection that leaves a number, a half that is known.
import { Node, Eq, Int, walk } from './ast';
import { Checked, CheckedResult, isErr } from './moves';
import { averaged, flipped, fullTurn, halved } from './symmetry';
import { knownIntegral } from './knownint';
import { pairSplit, pairSub, quotientSub, rootSub, sameArea, Sub } from './substitutions';
import { bySeries, transformed } from './swaps';
import { halfAngle } from './trigint';
const first = (e: Eq): Int | null => { let T: Int | null = null; walk(e, n => { if (!T && n.k === 'int') T = n; }); return T; };
/** the move, when what it leaves can be finished in one of these ways */
const then = (r: CheckedResult, ways: ((e: Eq, T: Int) => boolean)[]): Checked | null => {
  const T = isErr(r) ? null : first(r.eq);
  return !isErr(r) && T && ways.some(w => w(r.eq, T)) ? r : null;
};
const known = (e: Eq, T: Int) => !!knownIntegral(e, T.id);
const paired = (e: Eq, T: Int) => !isErr(pairSub(e, T).move);
const halfTan = (e: Eq, T: Int) => !isErr(halfAngle(e, T.id).move);
const halfKnown = (e: Eq, T: Int) => !!then(halved(e, T.id), [known]);

/** the next step on the integral t, with the letter it brings in, if any */
export function trick(e: Eq, t: Node, taken: string[] = []): Sub | null {
  if (t.k !== 'int') return null;
  const symmetric = (): Sub | null => {
    const r = averaged(e, t.id);
    if (!isErr(r) && (r.constant || r.simpler)) return { move: r };
    const f = flipped(e, t.id);
    if (!isErr(f) && f.zero) return { move: f };
    const next = then(r, [known, halfKnown]) ?? then(f, [known, paired]) ?? then(halved(e, t.id), [known, halfTan]) ?? then(fullTurn(e, t.id), [halfTan]);
    return next && { move: next };
  };
  const ways: (() => Sub | null)[] = [
    () => (t.lo && t.hi ? symmetric() : null),
    () => { const move = t.lo && t.hi ? sameArea(e, t) : null; return move && { move }; },
    () => pairSub(e, t, taken),
    () => ({ move: pairSplit(e, t) }),
    () => quotientSub(e, t, taken),
    () => (t.lo && t.hi ? { move: transformed(e, t) } : null),
    () => (t.lo && t.hi ? { move: bySeries(e, t) } : null),
    () => rootSub(e, t, taken),
  ];
  for (const w of ways) { const s = w(); if (s && !isErr(s.move)) return s; }
  return null;
}
