// The one-liners every engine file uses. Pure.
import { Eq, Node, cloneFresh, frac, num, symbols } from './ast';
import { newHints, simplify } from './simplify';
import type { Rat } from './terms';

/** simplified, by the same rules as s on the stage */
export const tidy = (n: Node) => simplify(n, newHints());
/** is this letter anywhere in it */
export const has = (n: Node, v: string) => symbols(n).includes(v);
/** a copy with ids of its own, for a piece that shows up twice */
export const fresh = <T extends Node>(n: T): T => cloneFresh(n);
/** a letter for a substitution: in neither the equation nor the letters still waiting to be put back */
export const newLetter = (e: Eq, taken: string[] = []): string => {
  const used = new Set([...symbols(e), ...taken]);
  return ['u', 'w', 's', 't', 'q', 'p', 'r', 'z'].find(l => !used.has(l)) ?? 'u';
};
/** a number, or this one */
export const isNum = (n: Node, v?: number) => n.k === 'num' && (v === undefined || n.v === v);
export const isZero = (n: Node) => isNum(n, 0);
export const isInf = (n: Node) => n.k === 'sym' && n.name === '∞';
/** a rational number as it is written */
export const written = (r: Rat): Node => (r.q === 1 ? num(r.p) : frac(num(r.p), num(r.q)));
