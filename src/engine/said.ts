// What a simplification did, said as the sum it was: 7 − 3 = 4, 2x + 3x = 5x, x·x² = x³. Pure.
import { Eq, Node, add, children, key, mul } from './ast';
import { toText } from './print';

/** the smallest piece that is all that changed, before and after; null when more than one did */
function changed(a: Node, b: Node): [Node, Node] | null {
  const A = children(a), B = children(b);
  if (a.k === b.k && A.length && (a.k === 'add' || a.k === 'mul')) {
    // what both still have is left out of it, whatever order it is in now
    const rest = [...B], gone = A.filter(x => { const i = rest.findIndex(y => key(y) === key(x)); if (i < 0) return true; rest.splice(i, 1); return false; });
    if (gone.length === 1 && rest.length === 1) return changed(gone[0], rest[0]);
    if (gone.length > 1 && rest.length === 1) return [a.k === 'add' ? add(gone) : mul(gone), rest[0]];
    return [a, b];
  }
  if (a.k === b.k && A.length === B.length && A.length) {
    const off = A.flatMap((x, i) => (key(x) === key(B[i]) ? [] : [i]));
    if (off.length === 1) return changed(A[off[0]], B[off[0]]);
    if (a.k === 'eq') return null;
  }
  return [a, b];
}

/** the name of the step from `was` to `now`, when it can be said in a few signs */
export function said(was: Eq, now: Eq): string {
  const d = changed(was, now);
  if (!d || d[0].k === 'eq') return 'simplify';
  const [a, b] = d.map(n => toText(n));
  return a.length <= 16 && b.length <= 12 ? `${a} = ${b}` : 'simplify';
}
