// The letter a definite ∫, a Σ, a ∏, a lim or f(x)| runs over is only a name for what it runs over:
// ∫₀¹ x² dx is ∫₀¹ y² dy. So it can be called anything the piece doesn't use, and it never stands in the
// way: a piece with an x of its own goes into ∫ … dx, whose x is y from then on. Pure.
import { At, Eq, Int, Lim, Node, Sum, children, find, findPath, walk, withChildren } from './ast';

export type Runs = Int | Sum | Lim | At;
/** does n run over a letter of its own, which nothing outside it can see? */
export const runs = (n: Node): n is Runs => ((n.k === 'int' && !!n.lo && !!n.hi) || n.k === 'sum' || n.k === 'lim' || n.k === 'at') && !n.v.includes(',');

/** letters that go together: the next one is what a book would use */
const KIN = ['xyzwuv', 'uvwst', 'tsuvw', 'nkmjil', 'kjmnil', 'ijkmnl', 'rsρtq', 'θφψαβ'];
/** the letter this one is called instead */
export function nextLetter(v: string, taken: Set<string>): string {
  const kin = KIN.find(k => k[0] === v[0]) ?? KIN.find(k => k.includes(v[0])) ?? KIN[0];
  return [...kin, ...KIN.join('')].find(c => c !== v && !taken.has(c)) ?? 'q';
}

/** every letter in n, the ones it runs over too */
export function lettersIn(...ns: Node[]): Set<string> {
  const out = new Set<string>();
  for (const n of ns) walk(n, m => { if (m.k === 'sym') out.add(m.name); else if ('v' in m && typeof m.v === 'string') m.v.split(',').forEach(v => out.add(v)); });
  return out;
}

/** T with its letter called `to` */
export function called<T extends Runs>(T: T, to: string): T {
  const from = T.v;
  const go = (n: Node): Node => {
    if (n.k === 'sym') return n.name === from ? { ...n, name: to } : n;
    // (one inside it with the same letter has its own)
    if (runs(n) && n.v === from) return withChildren(n, children(n).map(c => (c === n.arg ? c : go(c))));
    const ks = children(n), next = ks.map(go), kept = next.some((c, i) => c !== ks[i]) ? withChildren(n, next) : n;
    return (kept.k === 'int' || kept.k === 'deriv') && kept.v === from ? { ...kept, v: to } : kept;
  };
  return { ...T, v: to, arg: go(T.arg) };
}
/** T with a letter none of the others uses, when it shares its own with them */
export function apartFrom<T extends Runs>(T: T, others: Node[]): T {
  const taken = lettersIn(...others);
  return taken.has(T.v) ? called(T, nextLetter(T.v, lettersIn(T, ...others))) : T;
}

/** what the letter at `id` is run over by, when it is the letter of an ∫, a Σ or a lim around it */
export function runBy(e: Eq, id: string | null): Runs | null {
  const at = id ? find(e, id) : null;
  if (at?.k !== 'sym') return null;
  const path = findPath(e, at.id)!;
  for (let i = path.length - 2; i >= 0; i--) { const n = path[i]; if (runs(n) && n.v === at.name && n.arg === path[i + 1]) return n; }
  return null;
}
