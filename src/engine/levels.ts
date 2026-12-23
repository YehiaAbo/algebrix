// Shift ↑ / ↓ (user 2026-11-28): a piece on a level of the notation (above or below a bar, a bound)
// travels; a whole object aimed opens up one level with ↑ (Σ written out, ∫ and d/dx one rule) and
// closes back with ↓. Each step is the same checked move the C menu plays.
import { At, Eq, Grad, Node, Int, Deriv, Lim, Sum, find, findPath, children, walk, replace, cloneFresh, int, deriv, partial, add } from './ast';
import { applyMove, checked, CheckedResult, isErr } from './moves';
import { newHints } from './simplify';
import { writeOutDots, moreTerms, foldBack } from './series';
import { beforeRules, insideFirst, intStep, plugBounds, quick } from './integrate';
import { toText } from './print';
import { plugIn } from './limits';
import { ENDS_HOLD } from './nested';
import { otherOrder, polarFits, toPolar } from './regions';
import { derivStep, gradStep, isProductOfSums, multipliedOut } from './calcmoves';
import { dependsOn } from './calculus';

const holdsDots = (n: Node) => (n.k === 'add' || n.k === 'mul') && (n.k === 'add' ? n.terms : n.factors).some(t => t.k === 'sum' && t.dots);
const isInf = (n: Node | undefined) => !!n && n.k === 'sym' && n.name === '∞';

/** ↑ (dir −1) opens the aimed object one level, ↓ (dir 1) closes it; null when it is not one */
function openClose(e: Eq, sel: string | null, dir: -1 | 1): CheckedResult | null {
  const node = sel ? find(e, sel) : null;
  if (!node) return null;
  const up = dir === -1;
  if (holdsDots(node) || (node.k === 'sum' && node.dots)) {
    if (!up) return foldBack(e, sel);
    const D = (node.k === 'sum' ? node : (node.k === 'add' ? node.terms : (node as Extract<Node, { k: 'mul' }>).factors).find(t => t.k === 'sum' && t.dots)) as Extract<Node, { k: 'sum' }>;
    return moreTerms(e, sel, isInf(D.hi) ? 'start' : 'end');
  }
  const closed = (what: string) => ({ error: `${what} is as closed as it gets: Shift + ↑ opens it up, one step at a time.` });
  if (node.k === 'sum') return up ? writeOutDots(e, sel) : closed(node.prod ? 'This ∏' : 'This Σ');
  // a ∫ or d/dx aimed, or a piece still holding one (what the last ↑ left): the first one, one pure rule
  const t = nextSign(node);
  if (!t) return null;
  // [F] from a to b left by the last ∫: ↑ puts the bounds in, F(b) − F(a)
  if (t.k === 'at') return up ? aimAt(e, node, plugBounds(e, t.id)) : closed('This');
  if (!up) return closed(t.k === 'int' ? 'This integral' : t.k === 'lim' ? 'This limit' : t.k === 'grad' ? 'This ∇' : 'This derivative');
  if (t.k === 'grad') return aimAt(e, node, gradStep(e, t.id));
  const r = aimAt(e, node, t.k === 'lim' ? plugIn(e, t.id) : pureRule(e, t));
  if (!isErr(r) || t.k !== 'int') return r;
  // (x² + y² in it: no rule in x and y, but there is one in r)
  const round = toPolar(e, t.id);
  return !isErr(round) && polarFits(round) ? { error: 'No rule fits in these letters. C p goes round it instead, with r and θ.' } : r;
}

/** the sign of calculus in a piece to do next: the first one, but in ∫∫ what is inside comes first, and its bounds */
export function nextSign(node: Node): Int | Deriv | Lim | At | Grad | null {
  const first = (n: Node, ks: string[]) => { let hit: Node | null = null; walk(n, m => { if (!hit && ks.includes(m.k)) hit = m; }); return hit as Node | null; };
  let t = first(node, ['int', 'deriv', 'lim', 'grad']) ?? first(node, ['at']);
  // (∫ of a derivative is read off as it stands)
  while (t?.k === 'int') { const inside = first(t.arg, ['int']) ?? first(t.arg, ['at']) ?? first(t.arg, ['lim']) ?? (t.arg.k === 'deriv' ? null : first(t.arg, ['deriv'])); if (!inside) break; t = inside; }
  // (a limit of a derivative, as L'Hôpital leaves it: the derivative first)
  if (t?.k === 'lim') t = first(t.arg, ['deriv']) ?? t;
  return t as Int | Deriv | Lim | At | Grad | null;
}

/** the sign a piece fills: the whole of what stands under an ∫, a lim, a d/dx or a Σ */
function signOver(e: Eq, sel: string | null): Int | Deriv | Lim | Sum | null {
  const path = sel ? findPath(e, sel) : null, over = path?.[path.length - 2], n = path?.[path.length - 1];
  return over && n && 'arg' in over && over.arg === n && ['int', 'lim', 'deriv', 'sum'].includes(over.k) ? over as Int | Deriv | Lim | Sum : null;
}

/** what Shift ↑ does to the aimed piece (or, with none, the line) when it opens up rather than travels, in a few words; null when it
 *  can't be told without working it out. Nothing is worked out here: the bar asks on every aim */
export function opensAs(e: Eq, sel: string | null): string | null {
  const node = sel && sel !== 'eq' ? find(e, sel) : e, over = signOver(e, sel);
  const n = !node ? null : node.k === 'sum' ? node : nextSign(node) ?? over;
  if (!n) return null;
  if (n.k === 'sum') return 'written out';
  if (n.k === 'at') return 'the bounds go in';
  if (n.k === 'lim') return `${n.v} is ${toText(n.to)}`;
  if (n.k === 'grad') return n.op ? null : 'one slope for each letter';
  const first = n.k === 'int' ? beforeRules(n.arg) : null;
  if (first) return first.label;
  if (n.arg.k === 'add' && !(n.k === 'int' && !dependsOn(n.arg, n.v))) return n.k === 'int' ? 'one ∫ for each term' : 'one d/dx for each term';
  return n.k === 'deriv' ? 'one rule of it' : n.k === 'int' ? quick(n.arg, n.v)?.label ?? (isProductOfSums(n) ? 'multiplied out' : null) : null;
}

/** one rule, nothing more: over a sum it only splits (sum rule), once sin² + cos² in it is 1; otherwise the rule C plays */
function pureRule(e: Eq, T: Int | Deriv): CheckedResult {
  // (nothing in it moves with θ: it comes out whole, 1/4 − 0 of it for every θ)
  if (T.arg.k === 'add' && (T.k !== 'int' || dependsOn(T.arg, T.v))) {
    const first = T.k === 'int' ? insideFirst(e, T) : null;
    if (first) return first;
    const parts = T.arg.terms.map(t => (T.k === 'int' ? int(T.v, cloneFresh(t), T.lo && cloneFresh(T.lo), T.hi && cloneFresh(T.hi)) : (T.partial ? partial : deriv)(T.v, cloneFresh(t), T.dep)));
    const label = T.k === 'int' ? 'split over +: ∫(f + g) = ∫f + ∫g' : 'sum rule: (f + g)′ = f′ + g′';
    return checked(e, { eq: replace(e, T.id, add(parts)) as Eq, label, hints: newHints(), factor: () => 1, select: null, rule: 'sum rule' });
  }
  if (T.k !== 'int') return derivStep(e, T.id);
  const r = intStep(e, T.id);
  return isErr(r) ? multipliedOut(e, T) ?? r : r;
}

/** is there a sign to open on the other side of the line from the piece at id? */
const leftBeside = (e: Eq, id: string | null | undefined) => { const at = id ? findPath(e, id)?.[1] : null; return !!at && [e.lhs, e.rhs].some(s => s !== at && !!nextSign(s)); };

/** Shift ← / →: along, out or in; and one ∫ past another whose letter its ends hold cuts the region the other way */
export function shiftSideways(e: Eq, sel: string | null, dir: -1 | 1): CheckedResult {
  const travel = applyMove(dir === -1 ? 'slideL' : 'slideR', e, sel);
  if (!isErr(travel) || !travel.error.startsWith(ENDS_HOLD)) return travel;
  const cut = otherOrder(e, sel, dir === -1 ? 'inner' : 'outer');
  return isErr(cut) ? travel : { ...cut, select: sel };
}

/** Shift ↑ / ↓: travel when the piece can, else open or close it */
export function shiftVertical(e: Eq, sel: string | null, dir: -1 | 1): CheckedResult {
  const travel = applyMove(dir === -1 ? 'lift' : 'drop', e, sel);
  if (!isErr(travel)) return travel;
  // nothing aimed: the line's own first sign. All that stands under a sign: the sign over it
  const none = !sel || sel === 'eq' || sel === e.id, up = dir === -1;
  const oc = none ? (up ? openClose(e, nextSign(e)?.id ?? null, dir) : null) : openClose(e, sel, dir) ?? (up ? openClose(e, signOver(e, sel)?.id ?? null, dir) : null);
  // the whole line stays aimed while each side has a sign to open
  if (oc) return none && !isErr(oc) && (sel || leftBeside(oc.eq, oc.select)) ? { ...oc, select: 'eq' } : oc;
  // a worked-out piece with nothing left to open: say that, not why it cannot travel
  const node = sel && sel !== 'eq' ? find(e, sel) : null;
  if (node && /none of those/.test(travel.error) && (node.k === 'add' || !isErr(applyMove('simplify', e, node.id)))) return { error: 'Nothing in here opens up any further. s tidies it.' };
  return travel;
}

/** keep the aim where the object was, so the next ↑ works on what it became */
function aimAt(e: Eq, was: Node, r: CheckedResult): CheckedResult {
  if (isErr(r)) return r;
  const path = findPath(e, was.id);
  if (!path) return r;
  let at: Node = r.eq;
  for (let i = 1; i < path.length; i++) {
    const k = children(path[i - 1]).indexOf(path[i]);
    const next: Node | undefined = children(at)[k];
    if (!next) return r;
    at = next;
  }
  return { ...r, select: at.id };
}
