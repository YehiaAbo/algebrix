// Taking a piece in hand: every place it can be put down, and what the line is then. Each is a general
// move (across the =, along its sum or product, out of an ∫ or under its d, up or down a power or a
// fraction, into a like term, through a bracket), found by trying it: where the piece lands says which
// move it was, so nothing has to be named. Pure.
import { Eq, Node, add, children, find, findPath, mul, replace } from './ast';
import { Checked, CheckedResult, MoveName, applyMove, checked, isErr } from './moves';
import { group, ungroup } from './select';
import { newHints, simplify } from './simplify';
import { toText } from './print';
import { useGiven, givenAt } from './givens';
import { moveAny } from './wrap';
import { clearWith, isZero, matAt, moveRow, takeOut } from './matrix';

export interface Landing {
  step: Checked;
  /** the piece where it is then (or what it became) */
  at: string;
  /** the piece of the line as it is now that it is put down on, when it goes into something */
  onto?: string;
  /** between two rows of a matrix, or before all of it: where a row goes that goes into nothing */
  gap?: { above?: string; below?: string } | { before: string };
}

/** several slides as one step: the piece went from here to there, whatever it passed */
function together(e: Eq, chain: Checked[]): CheckedResult {
  const last = chain[chain.length - 1];
  if (chain.length === 1) return last;
  const named = chain.filter(r => r.label !== 'reorder');
  return checked(e, {
    eq: last.eq, label: named.length ? named[named.length - 1].label : 'reorder', rule: last.rule, select: last.select, hints: newHints(),
    factor: env => chain.reduce((f, r) => f * r.factor(env), 1), conditions: chain.flatMap(r => r.conditions ?? []),
  });
}

/** every place the piece can be put down, the line as it is now left out */
export function landings(e: Eq, id: string): Landing[] {
  const P = find(e, id), out: Landing[] = [], seen = new Set([toText(e)]);
  if (!P || P.k === 'eq') return out;
  const put = (r: CheckedResult | null, onto?: string, gap?: Landing['gap']) => {
    if (!r || isErr(r)) return;
    const k = toText(ungroup(r.eq)), at = r.select && find(r.eq, r.select) ? r.select : find(r.eq, id) ? id : null;
    if (seen.has(k) || !at) return;
    seen.add(k);
    out.push({ step: { ...r, select: at }, at, onto, gap });
  };
  if (rowLandings(e, id, put)) return out;
  // into a neighbour first: a like term, an equal base, a bracket it goes through
  const path = findPath(e, id)!, home = path[path.length - 2];
  if (home && (home.k === 'add' || home.k === 'mul') && P.k !== home.k) for (const T of children(home)) if (T.id !== id) put(into(e, home, P, T), T.id);
  // along the line, as far as it goes either way
  for (const dir of ['slideL', 'slideR'] as MoveName[]) {
    const chain: Checked[] = [];
    let at: string | null = id;
    for (let k = 0; k < 9 && at; k++) {
      const r = applyMove(dir, chain.length ? chain[chain.length - 1].eq : e, at);
      if (isErr(r) || (r.select === null || r.select === undefined)) break;
      chain.push(r);
      at = r.select;
      put(together(e, chain));
    }
  }
  for (const dir of ['lift', 'drop'] as MoveName[]) put(applyMove(dir, e, id));
  put(moveAny(e, id));
  return out;
}

/** a row of a matrix (or an entry of one, for its column): onto another row it clears that column there,
 *  between two rows it is moved there, and out in front of the matrix the number comes out of the row */
function rowLandings(e: Eq, id: string, put: (r: CheckedResult, onto?: string, gap?: Landing['gap']) => void): boolean {
  const spot = matAt(e, id);
  if (!spot || spot.i === null || !find(spot.M, id)) return false;
  const { M, i } = spot, rows = M.rows, j = spot.j ?? rows[i].items.findIndex(x => !isZero(x));
  if (j >= 0) {
    rows.forEach((r, k) => { if (k !== i) put(checked(e, clearWith(e, M, i, k, j)), r.id); });
    put(checked(e, takeOut(e, M, i, j)), undefined, { before: M.id });
  }
  rows.forEach((r, k) => { if (k !== i) put(checked(e, moveRow(e, M, i, k, id)), undefined, k < i ? { above: rows[k - 1]?.id, below: r.id } : { above: r.id, below: rows[k + 1]?.id }); });
  return true;
}
/** P put down on T, its neighbour in one sum or product: what the two make, when they make one thing (or
 *  P goes through the bracket T is) */
function into(e: Eq, home: Node, P: Node, T: Node): CheckedResult | null {
  const kids = children(home), rest = kids.filter(k => k !== P), i = rest.indexOf(T);
  const next = [...rest.slice(0, i + 1), P, ...rest.slice(i + 1)], beside = replace(e, home.id, home.k === 'add' ? add(next, home.id) : mul(next, home.id)) as Eq;
  const g = group(beside, [T.id, P.id]);
  if ('error' in g) return null;
  const pair = find(g.eq, g.id)!, name = `${toText(T)} and ${toText(P)}`;
  if (home.k === 'mul' && (T.k === 'add') !== (P.k === 'add')) {
    const r = applyMove('distribute', g.eq, g.id);
    return isErr(r) || !r.select ? null : checked(e, { ...r, eq: ungroup(r.eq) });
  }
  const hints = newHints(), one = simplify(pair, hints);
  // two things that stay two things are only next to each other
  if (one.k === pair.k && children(one).length >= children(pair).length) return null;
  // 2x − 2x is nothing, and nothing is not written; the aim goes to what is left
  const gone = kids.length > 2 && one.k === 'num' && one.v === (home.k === 'add' ? 0 : 1), left = rest.filter(k => k !== T);
  const now = left.length === 1 ? left[0] : home.k === 'add' ? add(left, home.id) : mul(left, home.id);
  const eq = gone ? replace(e, home.id, now) as Eq : ungroup(replace(g.eq, g.id, one) as Eq);
  return checked(e, { eq, label: name, rule: 'combine', select: gone ? now.id : one.id, hints, factor: () => 1 });
}

/** a fact in hand (x = 3, r² = x² + y²): each piece of the line it can be put down on */
export function factLandings(e: Eq, fact: Eq): Landing[] {
  const w = givenAt(e, null, fact), out: Landing[] = [];
  for (const ids of w?.hits ?? []) {
    const r = useGiven(e, null, fact);
    if (isErr(r)) break;
    out.push({ step: r, at: r.select ?? 'eq', onto: ids[0] });
  }
  return out;
}
