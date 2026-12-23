// What is under an ∫ or a Σ written the way a rule wants it: a fraction in parts, a square completed, powers of sin
// and cos brought down; and the pieces of it that could be your u. Each one is a move on the inside of
// the sign, checked like any other. Pure.
import { Eq, Node, children, evaluate, key, symbols, walk, withChildren } from './ast';
import { times } from './calcmoves';
import { dependsOn } from './calculus';
import { fillHoles } from './holes';
import { nil, parts, powers, waves } from './holeforms';
import { Checked, isErr } from './moves';
import { toText } from './print';
import { signAt, swap } from './signs';

export type Inside = 'int' | 'sum' | 'lim' | 'deriv';

/** is there a sin, cos or tan in it */
function wavy(n: Node): boolean { let yes = false; walk(n, m => { yes ||= m.k === 'fn' && ['sin', 'cos', 'tan'].includes(m.name); }); return yes; }

/** a way to write the inside that a book has a name for, and the key C gives it */
export interface Shape { key: 'a' | 'q' | 'w'; name: string; move: Checked }
/** the ones that change it. (Multiplying out and splitting a fraction are algebra: Tab has them, on the inside) */
export function insideShapes(e: Eq, sel: string | null, k: Inside): Shape[] {
  const T = signAt(e, sel, k);
  if (!T) return [];
  const f = T.arg, v = T.v, out: Shape[] = [], seen = new Set([key(f)]);
  const fill = (key1: Shape['key'], name: string, at: Node, form: string) => {
    const r = fillHoles(at, form, [...symbols(e), v], 6);
    if ('error' in r) return;
    // cos(2x)/2, not (1/2) cos(2x)
    const half = (t: Node): Node => (t.k === 'mul' ? times(...t.factors) : t.k === 'neg' || t.k === 'add' ? withChildren(t, children(t).map(half)) : t), to = key1 === 'w' ? half(r.form) : r.form, m = swap(e, at, to, name);
    if (isErr(m) || seen.has(key(m.eq)) || toText(to) === toText(at)) return;
    seen.add(key(m.eq));
    out.push({ key: key1, name, move: m });
  };
  if (f.k === 'frac') parts(f, v).forEach(t => fill('a', /^\?/.test(t) && !/^\?\//.test(t) && t.split('/').length === 2 ? 'long division' : 'partial fractions', f, t));
  waves(f).forEach(t => fill('w', /^\?(?:sin|cos)[^+]*$/.test(t) && f.k === 'mul' ? 'double angle' : f.k === 'add' ? 'as one wave' : 'lower the powers', f, t));
  // (beside something else too: x sin² x)
  if (f.k === 'mul') for (const x of f.factors) if (x.k === 'pow' && !f.factors.some(y => y !== x && wavy(y))) waves(x).forEach(t => fill('w', 'lower the powers', x, t));
  // a square completed where it stands: under a root, in a bottom, in a power
  let square: Node | null = null;
  walk(f, n => { if (square || n === f || n.k !== 'add') return; const c = powers(n, v); if (c?.length === 3 && !nil(c[1]) && c.every(x => !symbols(x).length)) square = n; });
  if (square) { const q = square as Node, a = powers(q, v)![2]; fill('q', 'complete the square', q, `${evaluate(a, {}) === 1 ? '' : '?'}(${v} + ?)^2 + ?`); }
  return out;
}

/** the pieces of the inside that could be your u: what stands in a root, a function, a power or a bottom */
export function innerPieces(f: Node, v: string): Node[] {
  const out = new Map<string, Node>(), inside = (n: Node) => { if (dependsOn(n, v) && !(n.k === 'sym') && !(n.k === 'mul' && n.factors.filter(x => dependsOn(x, v)).length === 1 && n.factors.some(x => x.k === 'sym' && x.name === v)) && !out.has(key(n))) out.set(key(n), n); };
  const look = (n: Node) => {
    if (n.k === 'sqrt') { inside(n.arg); inside(n); }
    else if (n.k === 'fn') { inside(n.arg); inside(n); }
    else if (n.k === 'pow') { inside(n.base); if (dependsOn(n.exp, v)) { inside(n.exp); inside(n); } }
    else if (n.k === 'frac') inside(n.den);
    children(n).forEach(look);
  };
  look(f);
  return [...out.values()];
}
