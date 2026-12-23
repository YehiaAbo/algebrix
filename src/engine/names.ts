// What a piece is likely to be called: the names b offers, the likeliest first. Pure.
import { CONSTS, DEFS, Eq, Node, findPath, symbols, walk } from './ast';
import { lettersIn, nextLetter, runBy } from './dummy';
import { isNum } from './small';
import { toText } from './print';

const first = (cs: string[], taken: Set<string>, or: string) => cs.find(c => !taken.has(c)) ?? or;

/** a function named after a free capital, of the piece's first number when it has one (I(5): the 5
 *  becomes the letter), else of its first letter (F(x)) */
export function asFunction(P: Node, taken: Set<string>): string {
  const F = ['I', 'F', 'G', 'J', 'K', 'P', 'Q'].find(c => !taken.has(c) && !DEFS.has(c)) ?? 'H';
  let n: Node | null = null;
  walk(P, m => { if (!n && m.k === 'num' && m.v !== 0 && m.v !== 1) n = m; });
  const v = symbols(P).find(c => c.length === 1 && !(c in CONSTS));
  return n ? `${F}(${toText(n)})` : `${F}(${v ?? 't'})`;
}

/** the squares of two or more letters added up, as in x² + y² (−1: with a minus on every one); 0 for anything else */
function radius(P: Node): { size: number; sign: 1 | -1 } | null {
  if (P.k !== 'add') return null;
  const away = P.terms.every(t => t.k === 'neg'), of = P.terms.map(t => (away && t.k === 'neg' ? t.arg : t)).map(t => (t.k === 'pow' && t.base.k === 'sym' && isNum(t.exp, 2) ? t.base.name : null));
  return of.every(Boolean) && new Set(of).size === of.length ? { size: of.length, sign: away ? -1 : 1 } : null;
}

/** the names for the piece P of e: r² for x² + y², u for most, u² for what stands under a root, t for a number */
export function namesFor(e: Eq, P: Node, taken: Set<string>): string[] {
  const over = runBy(e, P.id);
  if (over) return [nextLetter(over.v, lettersIn(over))];
  if (!symbols(P).some(c => !(c in CONSTS))) return [first(['t', 's', 'a', 'k'], taken, 'q')];
  const u = first(['u', 'w', 'v', 's', 'z'], taken, 'q'), out: string[] = [], R = radius(P), up = findPath(e, P.id)?.at(-2);
  if (R) out.push(`${R.sign < 0 ? '-' : ''}${first(R.size > 2 ? ['ρ', 'r', 's'] : ['r', 'ρ', 's'], taken, u)}^2`);
  out.push(u);
  if (!R && (up?.k === 'sqrt' || (up?.k === 'pow' && up.base.id === P.id && up.exp.k === 'frac' && isNum(up.exp.den, 2)))) out.push(`${u}^2`);
  return R ? out : [...out, asFunction(P, taken)];
}
