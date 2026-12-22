// What every term has of the letter, taken out: √x ln x = ½x ln x is ln x(√x − ½x) = 0, which splits into
// cases where dividing by ln x would lose one. Pure.
import { Node, Eq, num, mul, add, frac, pow, eq, key, relOf } from './ast';
import { negate, fresh } from './terms';
import { simplify, newHints } from './simplify';
import { factorCommon } from './rewrite';
import { Checked, checked, isErr } from './moves';
import { has, isNum, tidy } from './small';

/** ln(x)³/a − ln(x)²/b as ln(x)²(ln(x)/a − 1/b): what every term has of the letter, taken out from over
 *  the numbers under it */
function commonPiece(n: Extract<Node, { k: 'add' }>, v: string): Node | null {
  const parts = n.terms.map(t => {
    const still: Node[] = [], mine: { base: Node; p: number }[] = [];
    const read = (m: Node): void => {
      if (!has(m, v)) still.push(fresh(m));
      else if (m.k === 'neg') { still.push(num(-1)); read(m.arg); }
      else if (m.k === 'mul') m.factors.forEach(read);
      else if (m.k === 'frac' && !has(m.den, v)) { still.push(frac(num(1), fresh(m.den))); read(m.num); }
      else if (m.k === 'pow' && m.exp.k === 'num' && Number.isInteger(m.exp.v) && m.exp.v > 0) mine.push({ base: m.base, p: m.exp.v });
      else mine.push({ base: m, p: 1 });
    };
    read(t);
    return { still, mine };
  });
  const powerIn = (i: number, b: Node) => parts[i].mine.reduce((s, m) => s + (key(m.base) === key(b) ? m.p : 0), 0);
  const raised = (b: Node, p: number) => (p === 1 ? fresh(b) : pow(fresh(b), num(p)));
  const shared = parts[0].mine.filter((m, i, all) => all.findIndex(o => key(o.base) === key(m.base)) === i)
    .map(m => ({ base: m.base, p: Math.min(...parts.map((_, i) => powerIn(i, m.base))) })).filter(m => m.p);
  if (!shared.length) return null;
  const rest = parts.map(({ still, mine }) => {
    const left = mine.map(m => ({ ...m }));
    for (const s of shared) { let p = s.p; for (const m of left) if (key(m.base) === key(s.base)) { const d = Math.min(p, m.p); m.p -= d; p -= d; } }
    return tidy(mul([...still, ...left.filter(m => m.p).map(m => raised(m.base, m.p)), num(1)]));
  });
  return mul([...shared.map(s => raised(s.base, s.p)), add(rest)]);
}

/** A·F = B·F, or A·F − B·F = 0, as F(A − B) = 0 when F has the letter in it */
export function sharedFactor(e: Eq, v: string): Checked[] | null {
  if (relOf(e) !== '=') return null;
  const there = isNum(e.rhs, 0), zero = there ? null : checked(e, { eq: eq(simplify(add([fresh(e.lhs), negate(fresh(e.rhs))]), newHints()), num(0)), label: 'everything on one side', hints: newHints(), factor: () => 1, select: null });
  if (zero && isErr(zero)) return null;
  const from = zero?.eq ?? e;
  const h = newHints(), f = from.lhs.k === 'add' ? factorCommon(from.lhs, h) ?? commonPiece(from.lhs, v) : null;
  if (!f || f.k !== 'mul' || f.factors.filter(x => has(x, v)).length < 2) return null;
  const out = checked(from, { eq: eq(f, num(0)), label: 'factor', hints: h, factor: () => 1, select: null });
  return isErr(out) ? null : zero ? [zero, out] : [out];
}
