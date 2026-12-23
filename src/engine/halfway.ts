// A new letter in an integral, by hand. b names the inside (u = x + 1) and the integral is then half in
// each letter; the rest of it follows one piece at a time, as on paper: dx = du/g′, then what is left of
// x written in u. (C u plays the same moves in one go.) Pure.
import { Eq, Int, LETS, Node, cloneFresh, eq, evaluate, findPath, int, key, num, replace, runsIn, sym, symbols, walk } from './ast';
import { dependsOn, substitute } from './calculus';
import { changeVariable, differentialsBoth } from './general';
import { endOf, fresh, powersOf, withKids } from './integrate';
import { CheckedResult, checked, isErr } from './moves';
import { toText } from './print';
import { newHints } from './simplify';
import { solvedForm } from './systems';
import { tidy } from './small';

const one = () => 1;

/** the aimed integral, or the one around the aim, or the first that ok says yes to */
function intWhere(e: Eq, sel: string | null, ok: (T: Int) => boolean): Int | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) ?? [] : [], all: Int[] = path.filter((n): n is Int => n.k === 'int').reverse();
  walk(e, n => { if (n.k === 'int') all.push(n); });
  return all.find(ok) ?? null;
}

/** the letters that change along a name (u = x² + a²): u, and what the integral it was made in runs over; undefined
 *  when no line here has such an integral, so that any of them may */
export function movingIn(def: Eq, lines: Eq[]): string[] | undefined {
  if (def.lhs.k !== 'sym') return;
  const w = def.lhs.name, inside = symbols(def.rhs), over = new Set<string>();
  for (const e of lines) walk(e, n => { if (n.k === 'int') over.add(n.v); });
  const v = inside.find(z => over.has(z)) ?? (over.has(w) ? runsIn(inside) : undefined);
  return v ? [w, v] : undefined;
}

/** ∫ … dx with u = g(x) already in it: dx = du/g′, so the integral is against du. (Named the other way
 *  round, x = sin θ, dx is cos θ dθ.) What is left of x stays, to be written in u next */
export function newD(e: Eq, sel: string | null): CheckedResult {
  const T = intWhere(e, sel, I => !!nameOf(I));
  if (!T) return { error: 'No integral here is half in another letter. Name a piece of it first (b).' };
  const [w, E] = nameOf(T)!, def = eq(sym(w), cloneFresh(E)), old = w === T.v ? runsIn(symbols(E)) : w, d = differentialsBoth(def, [T.v, old]);
  if (isErr(d)) return d;
  // ∫ … dx, u = g(x): dx in du. ∫ … dx, x = h(θ): dx in dθ. The other letters of the name are held still
  const swap = (e0: Eq, I: Int) => changeVariable(e0, I, d.eq, 'd' + T.v, 'd' + old, toText(def));
  if (!T.lo || !T.hi || w === T.v) return swap(e, T);
  // between bounds only one letter can run, so what is left of x is written in u in the same step
  const open = int(T.v, fresh(T.arg)), a = swap(eq(open, num(0), 'expr'), open);
  if (isErr(a) || !symbols(a.eq).includes(T.v)) return swap(e, T);
  const b = restIn(a.eq, null);
  if (isErr(b) || b.eq.lhs.k !== 'int') return b;
  const next = replace(e, T.id, int(w, fresh(b.eq.lhs.arg), endOf(E, T.v, T.lo), endOf(E, T.v, T.hi))) as Eq;
  return checked(e, { eq: next, label: `${a.label}, ${b.label}`, hints: newHints(), factor: one, select: null, rule: 'sub in', ties: { [w]: E } });
}
/** the name that ties the letter an integral runs over to another one written in it: u = g(x) in ∫ … dx,
 *  or x = h(θ) once x itself is gone from the inside */
function nameOf(T: Int): [string, Node] | null {
  const inside = symbols(T.arg);
  for (const [w, E] of LETS) if (w !== T.v && inside.includes(w) && dependsOn(E, T.v)) return [w, E];
  const E = LETS.get(T.v);
  return E && !inside.includes(T.v) && inside.includes(runsIn(symbols(E))) ? [T.v, E] : null;
}

/** ∫ … du with some x still in it, u = g(x): the x that is left, written in u (x = u − 1; x² = u − 1 for
 *  u = x² + 1, where only even powers are left) */
export function restIn(e: Eq, sel: string | null): CheckedResult {
  const left = (T: Int) => { const E = LETS.get(T.v); return E ? symbols(T.arg).find(z => z === runsIn(symbols(E))) : undefined; };
  const T = intWhere(e, sel, I => !!left(I));
  if (!T) return { error: 'Nothing of the old letter is left in the integral.' };
  const u = T.v, x = left(T)!, g = LETS.get(u)!;
  // the pieces it is written as: x², x⁴, or x itself
  const swapG = (n: Node): Node => (key(n) === key(g) ? sym(u) : withKids(n, swapG));
  const h = solvedForm(eq(sym(u), cloneFresh(g)), [x])?.expr;
  const squares = evenIn(T.arg, x) ? solvedSquare(g, u, x) : null;
  const tries: [Node, string][] = [];
  if (squares) tries.push([tidy(evenOut(T.arg, x, squares)), `${x}² = ${toText(squares)}`]);
  tries.push([tidy(powersOf(swapG(fresh(T.arg)), g, x, u)), `the rest in ${u}`]);
  if (h) tries.push([tidy(substitute(T.arg, x, tidy(h))), `${x} = ${toText(tidy(h))}`]);
  for (const [arg, label] of tries) {
    if (dependsOn(arg, x)) continue;
    const next = replace(e, T.id, { ...T, arg }) as Eq;
    // the insides match at each x, on both sides of 0: x = √(u − 1) is wrong for the negative ones
    const check = (env: Record<string, number>): [number, number][] => [1, -1].map(s => {
      const at = { ...env, [x]: s * Math.abs(env[x] ?? 0.3 + 0.7 * (Object.values(env)[0] ?? 0.53)) };
      at[u] = evaluate(g, at);
      return [evaluate(arg, at), evaluate(T.arg, at)];
    });
    const r = checked(e, { eq: next, label, hints: newHints(), factor: one, select: null, rule: 'sub in', check });
    if (!isErr(r)) return r;
  }
  return { error: `Some ${x} is left that ${u} = ${toText(g)} can't write. Another name may do better.` };
}

/** is x only here in even powers */
function evenIn(n: Node, x: string): boolean {
  if (n.k === 'sym') return n.name !== x;
  if (n.k === 'pow' && n.base.k === 'sym' && n.base.name === x) return n.exp.k === 'num' && n.exp.v % 2 === 0;
  let ok = true;
  withKids(n, c => { ok &&= evenIn(c, x); return c; });
  return ok;
}
/** x² for u = a x² + b: (u − b)/a */
function solvedSquare(g: Node, u: string, x: string): Node | null {
  const sq = '□', G = evenIn(g, x) ? evenOut(g, x, sym(sq)) : null;
  return G ? solvedForm(eq(sym(u), G), [sq])?.expr ?? null : null;
}
/** its even powers of x with s for x² */
const evenOut = (n: Node, x: string, s: Node): Node =>
  n.k === 'pow' && n.base.k === 'sym' && n.base.name === x && n.exp.k === 'num' ? (n.exp.v === 2 ? cloneFresh(s) : { ...n, base: cloneFresh(s), exp: num(n.exp.v / 2) }) : withKids(n, c => evenOut(c, x, s));
