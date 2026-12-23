// The end of a Σ or a ∏ pushed with Shift + ↑ ↓: raise the start and the first term falls out in front of it, lower
// the top end and the last falls out behind; pushed the other way it takes the term beside it back in. Pure.
import { Eq, Node, Sum, add, evaluate, key, mul, num, replace, symbols } from './ast';
import { substitute } from './calculus';
import { simplify, newHints } from './simplify';
import { fresh, isInf, isNum, tidy } from './small';
import { toText } from './print';

const step = (n: Node, d: number) => tidy(add([fresh(n), num(d)]));
const termAt = (S: Sum, at: Node) => tidy(substitute(fresh(S.arg), S.v, at));
/** the same term, however it is written (n = 0 of 2ⁿ is 1) */
const same = (a: Node, b: Node) => key(a) === key(b) || key(simplify(fresh(a), newHints())) === key(simplify(fresh(b), newHints())) || (!symbols(a).length && !symbols(b).length && Math.abs(evaluate(a, {}) - evaluate(b, {})) < 1e-12);

/** path: from the equation down to the end that is pushed (dir −1 is up). null when it isn't an end of a Σ or ∏ */
export function pushEnd(e: Eq, path: Node[], dir: -1 | 1): { eq: Eq; label: string; select: string; into?: [string, string][] } | { error: string } | null {
  const end = path[path.length - 1], S = path[path.length - 2];
  if (S?.k !== 'sum' || S.dots || (end !== S.lo && end !== S.hi)) return null;
  const start = end === S.lo, sign = S.prod ? '∏' : 'Σ', name = S.prod ? 'factor' : 'term', which = start ? 'first' : 'last', k = S.prod ? 'mul' : 'add';
  if (isInf(end)) return { error: `It never ends, so there is no last ${name} to take out.` };
  const host = path[path.length - 3], row: Node[] = host?.k === k ? (host.k === 'add' ? host.terms : (host as Extract<Node, { k: 'mul' }>).factors) : [S];
  const put = (line: Node[], S2: Sum, at: Node, label: string) => {
    const all = line.length === 1 ? line[0] : k === 'add' ? add(line, host?.k === k ? host.id : undefined) : mul(line, host?.k === k ? host.id : undefined);
    return { eq: replace(e, host?.k === k ? host.id : S.id, all) as Eq, label, select: at.id };
  };
  const with_ = (at: Node): Sum => ({ ...S, ...(start ? { lo: at } : { hi: at }) });
  if ((start && dir === -1) || (!start && dir === 1)) {
    // out: at one term there is nothing to leave behind
    if (!symbols(S.lo).length && !symbols(S.hi).length && !isInf(S.hi) && evaluate(S.hi, {}) - evaluate(S.lo, {}) < 1) return { error: `One ${name} is all there is in it: s works it out.` };
    const at = step(end, start ? 1 : -1), S2 = with_(at), t = termAt(S, end);
    return put(row.flatMap(p => (p !== S ? [p] : start ? [t, S2] : [S2, t])), S2, at, `the ${which} ${name} out of the ${sign}`);
  }
  // in: the term it would start (or end) with has to be there, unless it is nothing
  const at = step(end, start ? -1 : 1), t = termAt(S, at), S2 = with_(at), there = row.find(p => p !== S && same(p, t));
  if (there) return { ...put(row.flatMap(p => (p === there ? [] : p === S ? [S2] : [p])), S2, at, `${toText(there)} into the ${sign}`), into: [[there.id, S.arg.id]] };
  if (isNum(simplify(fresh(t), newHints()), S.prod ? 1 : 0)) return put(row.map(p => (p === S ? S2 : p)), S2, at, `${start ? 'from' : 'to'} ${toText(at)}: that ${name} is ${S.prod ? 1 : 0}`);
  return { error: `At ${S.v} = ${toText(at)} the ${name} is ${toText(t)}. Put it beside the ${sign} and this end takes it in.` };
}
