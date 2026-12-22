// The one-liners every engine file uses. Pure.
import { Eq, Node, children, cloneFresh, frac, mul, num, pow, symbols, walk, withChildren } from './ast';
import { newHints, simplify } from './simplify';
import type { Rat } from './terms';

/** simplified, by the same rules as s on the stage */
export const tidy = (n: Node) => simplify(n, newHints());
/** is this letter anywhere in it */
export const has = (n: Node, v: string) => symbols(n).includes(v);
/** a copy with ids of its own, for a piece that shows up twice */
export const fresh = <T extends Node>(n: T): T => cloneFresh(n);
/** (3 cos t)² is 9 cos² t and (t²)² is t⁴: what putting something in leaves, not a form anyone chose */
export const openPowers = (n: Node): Node => {
  const m = children(n).length ? withChildren(n, children(n).map(openPowers)) : n;
  if (m.k !== 'pow' || m.exp.k !== 'num' || !Number.isInteger(m.exp.v)) return m;
  const by = m.exp.v, b = m.base;
  if (b.k === 'pow' && b.exp.k === 'num' && Number.isInteger(b.exp.v)) return pow(b.base, num(b.exp.v * by));
  return b.k === 'mul' ? tidy(mul(b.factors.map(f => openPowers(pow(f, num(by)))))) : m;
};
/** a letter for a substitution: in neither the equation nor the letters still waiting to be put back */
export const newLetter = (e: Eq, taken: string[] = []): string => {
  const used = new Set([...symbols(e), ...taken]);
  return ['u', 'w', 's', 't', 'q', 'p', 'r', 'z'].find(l => !used.has(l)) ?? 'u';
};
/** how much there is to read in it */
export const pieces = (n: Node | Eq): number => { let c = 0; walk(n, () => { c++; }); return c; };
/** a number, or this one */
export const isNum = (n: Node, v?: number) => n.k === 'num' && (v === undefined || n.v === v);
export const isZero = (n: Node) => isNum(n, 0);
export const isInf = (n: Node) => n.k === 'sym' && n.name === '∞';
/** a rational number as it is written */
export const written = (r: Rat): Node => (r.q === 1 ? num(r.p) : frac(num(r.p), num(r.q)));
