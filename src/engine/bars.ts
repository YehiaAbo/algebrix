// An equation with several | | in it, done the way a book does: mark where each inside changes sign,
// and between two marks every bar opens with a known sign. Pure. Some stretches make the equation
// true all along (|x − 1| + |x − 2| = 1 on [1, 2]), so the answer can be a set, not only points.
import { Node, Eq, evaluate, symbols, walk, key, children, withChildren, eq } from './ast';
import { negate, fresh } from './terms';
import { simplify, newHints } from './simplify';
import { Piece, fmtNum, showPieces } from './inequality';
import { solveAll } from './solve';

const has = (n: Node, v: string) => symbols(n).includes(v);

/** points: the answers, when they are only points */
export interface Regions { label: string; text: string; points?: number[] }

/** the answer from the cases between the marks, when a plain split into two would not do: three or more
 *  bars, or an answer with a stretch in it (|x − 2| = 2 − x). Null when a case can't be solved */
export function barRegions(e: Eq, v: string): Regions | null {
  if (symbols(e).some(s => s !== v && s !== 'π' && s !== 'e')) return null;
  const insides: Node[] = [], roots: Node[] = [];
  walk(e, n => {
    if (n.k === 'fn' && n.name === 'abs' && has(n, v) && !insides.some(o => key(o) === key(n.arg))) insides.push(n.arg);
    if (n.k === 'sqrt' && has(n, v)) roots.push(n.arg);
  });
  if (!insides.length) return null;
  // the marks: where an inside is 0, and where a root starts to exist
  const marks: number[] = [];
  const zerosOf = (n: Node): boolean => {
    const s = solveAll(eq(fresh(n), { k: 'num', id: 'z', v: 0 } as Node), v);
    if ('error' in s || s.text) return 'error' in s && /no real/.test(s.error);
    marks.push(...s.values);
    return true;
  };
  if (!insides.every(zerosOf) || !roots.every(zerosOf)) return null;
  const at = [...new Set(marks.map(x => Math.round(x * 1e9) / 1e9))].sort((a, b) => a - b);
  if (!at.length || at.length > 12) return null;
  const f = (x: number) => evaluate(e.lhs, { [v]: x }) - evaluate(e.rhs, { [v]: x });
  const holds = (x: number) => Math.abs(f(x)) <= 1e-8 * (1 + Math.abs(evaluate(e.lhs, { [v]: x })));
  const pieces: Piece[] = [], points = new Set<number>();
  const ends = [-Infinity, ...at, Infinity];
  for (let i = 0; i + 1 < ends.length; i++) {
    const [lo, hi] = [ends[i], ends[i + 1]];
    const inside = [0.21, 0.5, 0.83].map(t => (lo === -Infinity ? hi - 1 - 5 * t : hi === Infinity ? lo + 1 + 5 * t : lo + t * (hi - lo)));
    if (!inside.every(x => Number.isFinite(f(x)))) continue;
    if (inside.every(holds)) { pieces.push({ lo, hi, loIn: lo !== -Infinity && holds(lo), hiIn: hi !== Infinity && holds(hi) }); continue; }
    // the letter cancels and leaves 0 = 2: nothing here
    if (inside.every(x => Math.abs(f(x) - f(inside[0])) < 1e-9)) continue;
    const open = (n: Node): Node => {
      if (n.k === 'fn' && n.name === 'abs' && has(n, v)) { const u = open(n.arg); return evaluate(n.arg, { [v]: inside[1] }) < 0 ? negate(fresh(u)) : fresh(u); }
      const ks = children(n);
      return ks.length ? withChildren(n, ks.map(open)) : n;
    };
    const here = open(e) as Eq, plain = eq(simplify(here.lhs, newHints()), simplify(here.rhs, newHints()));
    if (!has(plain, v)) continue;
    const s = solveAll(plain, v);
    if ('error' in s) { if (/no real|cancel/.test(s.error)) continue; return null; }
    for (const x of s.values) if (x >= lo && x <= hi && holds(x)) points.add(Math.round(x * 1e9) / 1e9);
  }
  if (insides.length < 3 && !pieces.length) return null;
  const covered = (x: number) => pieces.some(p => x >= p.lo && x <= p.hi);
  const all = [...pieces, ...[...points].filter(x => !covered(x)).map(x => ({ lo: x, hi: x, loIn: true, hiIn: true }))].sort((a, b) => a.lo - b.lo);
  const joined: Piece[] = [];
  for (const p of all) { const last = joined[joined.length - 1]; if (last && last.hi === p.lo && (last.hiIn || p.loIn)) { last.hi = p.hi; last.hiIn = p.hiIn; } else joined.push({ ...p }); }
  const only = joined.every(p => p.lo === p.hi);
  const text = !joined.length ? 'no solution' : only ? joined.map(p => `${v} = ${fmtNum(p.lo)}`).join(' or ')
    : joined.length === 1 && joined[0].lo === -Infinity && joined[0].hi === Infinity ? `every real ${v}` : `${v} ∈ ${showPieces(joined)}`;
  return { label: `cases between ${v} = ${at.map(fmtNum).join(', ')}, where the bars change sign`, text, ...(only ? { points: joined.map(p => p.lo) } : {}) };
}
