// What you do by hand to what is under an ∫, a Σ or a limit so that it goes: multiply top and bottom by something,
// add something and take it away, write it in a form with ? (holes.ts), split a fraction into parts, complete a
// square, multiply it out; and the pieces of it that could be your u. Each one is the general move, on the inside
// of the sign, checked like any other. Pure.
import { Eq, Node, add, children, cloneFresh as fresh, evaluate, frac, key, mul, neg, symbols, walk } from './ast';
import { dependsOn } from './calculus';
import { rewriteAs } from './general';
import { fillHoles } from './holes';
import { nil, parts, powers, waves } from './holeforms';
import { CheckedResult, isErr } from './moves';
import { toText } from './print';
import { expandAll } from './rewrite';
import { newHints, simplify } from './simplify';
import { signAt, swap, typed } from './signs';

export type Inside = 'int' | 'sum' | 'lim' | 'deriv';
const NONE = { error: 'There is no sign here to look under.' };

/** the inside times g/g: 1/(1 + sin x) with 1 − sin x on both */
export function topAndBottom(e: Eq, sel: string | null, k: Inside, text: string): CheckedResult {
  const T = signAt(e, sel, k), g = typed(text);
  if (!T) return NONE;
  if ('error' in g) return g;
  if (nil(g)) return { error: 'Anything but 0.' };
  const f = T.arg, times = (a: Node) => (a.k === 'num' && a.v === 1 ? fresh(g) : mul([...(a.k === 'mul' ? a.factors : [a]).map(fresh), fresh(g)]));
  return swap(e, f, f.k === 'frac' ? frac(times(f.num), times(f.den)) : frac(times(f), fresh(g)), `top and bottom times ${toText(g)}`, symbols(g).length ? [`${toText(g)} ≠ 0`] : undefined);
}

/** the inside, or its top, with g added and taken away: x/(x + 1) as (x + 1 − 1)/(x + 1) */
export function addAndTake(e: Eq, sel: string | null, k: Inside, text: string): CheckedResult {
  const T = signAt(e, sel, k), g = typed(text);
  if (!T) return NONE;
  if ('error' in g) return g;
  if (nil(g)) return { error: 'Anything but 0.' };
  const f = T.arg, on = f.k === 'frac' ? f.num : f, minus = g.k === 'add' ? g.terms.map(t => (t.k === 'neg' ? fresh(t.arg) : neg(fresh(t)))) : [g.k === 'neg' ? fresh(g.arg) : neg(fresh(g))];
  return swap(e, on, add([...(on.k === 'add' ? on.terms : [on]).map(fresh), ...(g.k === 'add' ? g.terms.map(fresh) : [fresh(g)]), ...minus]), `add ${toText(g)} and take it away`);
}

/** the inside in the form you write, with ? where you don't know yet */
export function insideAs(e: Eq, sel: string | null, k: Inside, text: string): CheckedResult {
  const T = signAt(e, sel, k);
  if (!T) return NONE;
  if (!text.includes('?')) return rewriteAs(e, T.arg.id, text);
  const r = fillHoles(T.arg, text, [...symbols(e), T.k === 'deriv' ? T.v : T.v]);
  return 'error' in r ? r : rewriteAs(e, T.arg.id, r.form);
}

/** the ways to write the inside that a book would try, those that change it */
export function insideShapes(e: Eq, sel: string | null, k: Inside): { name: string; move: CheckedResult & { eq: Eq } }[] {
  const T = signAt(e, sel, k);
  if (!T) return [];
  const f = T.arg, v = T.v, out: { name: string; move: CheckedResult & { eq: Eq } }[] = [], seen = new Set([key(f)]);
  const put = (name: string, at: Node, to: Node) => {
    const m = swap(e, at, to, name);
    if (isErr(m) || seen.has(key(m.eq)) || toText(to) === toText(at)) return;
    seen.add(key(m.eq));
    out.push({ name, move: m });
  };
  const fill = (name: string, at: Node, form: string) => { const r = fillHoles(at, form, [...symbols(e), v], 6); if (!('error' in r)) put(name, at, r.form); };
  if (f.k === 'frac') parts(f, v).forEach(t => fill(/^\?/.test(t) && !/^\?\//.test(t) && t.split('/').length === 2 ? 'divided out' : 'in parts', f, t));
  waves(f).forEach(t => fill(/^\?(?:sin|cos)[^+]*$/.test(t) && f.k === 'mul' ? 'double angle' : f.k === 'add' ? 'as one wave' : 'powers brought down', f, t));
  // a square completed where it stands: under a root, in a bottom, in a power
  let square: Node | null = null;
  walk(f, n => { if (square || n === f || n.k !== 'add') return; const c = powers(n, v); if (c?.length === 3 && !nil(c[1]) && c.every(x => !symbols(x).length)) square = n; });
  if (square) { const q = square as Node, a = powers(q, v)![2]; fill('square completed', q, `${evaluate(a, {}) === 1 ? '' : '?'}(${v} + ?)^2 + ?`); }
  // multiplied out, when there is a sum in a product or a small power of one
  const packed = (n: Node): boolean => (n.k === 'mul' && n.factors.some(x => x.k === 'add')) || (n.k === 'pow' && n.base.k === 'add' && n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v > 1 && n.exp.v < 7);
  const loose = f.k === 'frac' ? (packed(f.num) ? f.num : null) : packed(f) ? f : null;
  if (loose) put('multiplied out', loose, simplify(expandAll(fresh(loose), newHints()), newHints()));
  // one fraction as a sum of them, over the same bottom
  if (f.k === 'frac' && f.num.k === 'add') put('one over each term', f, add(f.num.terms.map(t => (t.k === 'neg' ? neg(frac(fresh(t.arg), fresh(f.den))) : frac(fresh(t), fresh(f.den))))));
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
