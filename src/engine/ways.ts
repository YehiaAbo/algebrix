// The less common ways to go on with an ∫, a limit or a Σ, by name: x = 3 sin θ, u = x − 1/x, twice one half,
// a Riemann sum, a sum taken as an integral. `e` tries them when the everyday rules run out (definite.ts,
// limits.ts); C lists the ones that apply, so nothing `e` can do is out of reach by hand. Pure.
import { Eq, Int, Node, Sum, key } from './ast';
import { Checked, CheckedResult, isErr } from './moves';
import { flipped, fullTurn, halved } from './symmetry';
import { limitWays } from './limits';
import { pairSplit, pairSub, quotientSub, rootSub, sameArea, Sub } from './substitutions';
import { bySeries, sumAsIntegral, transformed } from './swaps';
import { hasCalc } from './calcmoves';
import { quick, tiedIn, uCandidate, uSub } from './integrate';
import { tangent, trigRewrite, trigSub } from './trigint';
import { zetaSum } from './zeta';

/** name and key: what its card says. u and g: the letter it brings in and what it stands for, to put back later
 *  (an integral with bounds has nothing to put back) */
export interface Way { name: string; key: string; move: Checked; u?: string; g?: Node }
/** the ones with a key of their own on C, by their rule */
const KEYS: Record<string, string> = { 'trig substitution': 't', 'half-angle substitution': 'h', 'trig identity': 'w', series: 's', 'swap the order': 'z', symmetry: 'v', 'average with its reflection': 'x' };

/** the ways that apply to this piece of calculus, each with a different result. taken: letters in use elsewhere */
export function waysFor(e: Eq, t: Node, taken: string[] = []): Way[] {
  const found = t.k === 'int' ? intWays(e, t, taken) : t.k === 'lim' ? limitWays(e, t).map(plain) : t.k === 'sum' ? sumWays(e, t).map(plain) : [];
  const seen = new Set([key(e)]);
  return found.flatMap(({ move, u, g }): Way[] => {
    if (isErr(move) || seen.has(key(move.eq))) return [];
    seen.add(key(move.eq));
    return [{ name: nameOf(move.label), key: KEYS[move.rule ?? ''] ?? '', move, ...(u && g && !(t.k === 'int' && t.lo) ? { u, g } : {}) }];
  });
}

const plain = (move: CheckedResult): Sub => ({ move });
const NONE = { error: 'It doesn’t apply here.' };

function intWays(e: Eq, T: Int, taken: string[]): Sub[] {
  if (hasCalc(T.arg) || tiedIn(e, T) || quick(T.arg, T.v)) return [];
  const root = trigSub(e, T.id, false, taken), bounded = !!(T.lo && T.hi);
  // u = x² in x/(1 + x⁴), where no x² is written: C's own u card needs a piece to name
  const unseen = !uCandidate(e, T.id) ? uSub(e, T.id, taken) : null;
  return [
    ...(unseen ? [unseen] : []),
    plain(trigRewrite(e, T.id)),
    isErr(root.move) ? trigSub(e, T.id, true, taken) : root,
    tangent(e, T.id, taken),
    pairSub(e, T, taken), plain(pairSplit(e, T)), quotientSub(e, T, taken), rootSub(e, T, taken),
    ...(bounded ? [sameArea(e, T) ?? NONE, halved(e, T.id), flipped(e, T.id), fullTurn(e, T.id), transformed(e, T), bySeries(e, T)].map(plain) : []),
  ];
}

function sumWays(e: Eq, S: Sum): CheckedResult[] {
  return [zetaSum(e, S) ?? NONE, sumAsIntegral(e, S)];
}

/** a step's label says what was done and why; a card says only what: "x = 3 sin(θ)", "u = x − 1/x", "1/n as an integral" */
const nameOf = (label: string) => {
  const half = label.match(/^the same on both sides of (.*): twice one half$/);
  if (half) return half[1] === '0' ? 'even: twice one half' : 'twice one half';
  const sub = label.match(/^(?:trig |u-)substitution: (.*?)(?:, so |$)/);
  return sub ? sub[1] : label.split(/:|, (?:so|and|each|keeping|then) /)[0];
};
