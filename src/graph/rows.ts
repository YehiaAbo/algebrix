// The rows of a system as the equations they are (2x + y − z = 8), the columns of a square matrix as
// the points its arrows reach, and putting a changed one back into the matrix on the stage. Pure.
import { Eq, Mat, Node, Row, eq as mkEq, evaluate, num, relOf, replace, rowOf, sym, symbols, vec } from '../engine/ast';
import { system } from '../engine/matrix';
import { parseEquation, parseExpr } from '../engine/parse';
import { vectorsIn } from './matrix';
import { fmt, exactly } from './numbers';

/** a number as an entry: a whole number, a fraction or a root by name, else its decimals */
export const entry = (v: number): Node => parseExpr((exactly(v) ?? fmt(v)).replace(/−/g, '-').replace(/√(\d+)/g, 'sqrt($1)'));
const plain = (v: number) => exactly(v) ?? fmt(v);

/** the numbers of a row as an equation in these letters; a row of zeros says 0 = its last entry */
export function rowEquation(row: number[], names: string[]): Eq {
  const text = names.map((n, i) => ({ n, c: row[i] })).filter(t => Math.abs(t.c) > 1e-12).map(({ n, c }, i) => {
    const a = plain(Math.abs(c)), k = a === '1' ? '' : /^\d+$/.test(a) ? a : `(${a})`;
    return `${c < 0 ? (i ? ' − ' : '−') : i ? ' + ' : ''}${k}${n}`;
  }).join('');
  return parseEquation(`${text || '0'} = ${plain(row[names.length])}`.replace(/√(\d+)/g, 'sqrt($1)'), true);
}

/** a typed equation as a row: its numbers in front of these letters and on the right. Or why it isn't one */
export function readRow(e: Eq, names: string[]): number[] | { error: string } {
  if (relOf(e) !== '=') return { error: 'A row is an equation, like 2x + y = 5.' };
  const odd = symbols(e).find(v => !names.includes(v));
  if (odd) return { error: `This system is in ${names.join(', ')}; ${odd} is not one of them.` };
  const f = (xs: number[]) => { const env = Object.fromEntries(names.map((n, i) => [n, xs[i]])); return evaluate(e.lhs, env) - evaluate(e.rhs, env); };
  const at0 = f(names.map(() => 0)), row = names.map((_, i) => f(names.map((_, j) => (i === j ? 1 : 0))) - at0), t = names.map((_, i) => 0.7 + 1.3 * i);
  if (![...row, at0].every(Number.isFinite) || Math.abs(f(t) - at0 - row.reduce((s, c, i) => s + c * t[i], 0)) > 1e-7) return { error: `Only ${names.join(', ')} with numbers in front: no powers or products.` };
  return [...row, -at0].map(v => (Math.abs(v - Math.round(v)) < 1e-9 ? Math.round(v) || 0 : v));
}

/** entries with these numbers; one that stays the same keeps its node, one that changes keeps its place */
const renew = (olds: Node[], vals: number[]): Node[] => olds.map((o, i) => (evaluate(o, {}) === vals[i] ? o : { ...entry(vals[i]), id: o.id }));
const swapRow = (M: Mat, i: number, r: Row): Mat => ({ ...M, rows: M.rows.map((q, j) => (j === i ? r : q)) });

/** the system with row i changed to these numbers; null when it isn't written as a matrix */
export function putRow(e: Eq, i: number, vals: number[]): Eq | null {
  if (e.lhs.k === 'mat' && e.lhs.bar && relOf(e) === 'expr') return { ...e, lhs: swapRow(e.lhs, i, { ...e.lhs.rows[i], items: renew(e.lhs.rows[i].items, vals) }) };
  const S = system(e);
  if (!S) return null;
  const { A, B } = S, left = swapRow(A, i, { ...A.rows[i], items: renew(A.rows[i].items, vals.slice(0, -1)) }), last = vals.slice(-1);
  const right = B.k === 'mat' ? swapRow(B, i, { ...B.rows[i], items: renew(B.rows[i].items, last) }) : { ...B, items: B.items.map((x, j) => (j === i ? renew([x], last)[0] : x)) };
  return replace(replace(e, A.id, left), B.id, right);
}

/** the system with another row: these numbers under the others */
export function addRow(e: Eq, vals: number[]): Eq | null {
  if (e.lhs.k !== 'mat' || !e.lhs.bar || relOf(e) !== 'expr') return null;
  return { ...e, lhs: { ...e.lhs, rows: [...e.lhs.rows, rowOf(vals.map(entry))] } };
}

/** a square matrix with column j sent to this point, or the j-th vector pointing there */
export function putColumn(e: Eq, j: number, to: number[]): Eq | null {
  const M = e.lhs.k === 'mat' ? e.lhs : e.lhs.k === 'fn' && e.lhs.arg.k === 'mat' ? e.lhs.arg : null;
  const v = M ? null : vectorsIn(e)[j];
  if (v) return replace(e, v.id, { ...v, items: renew(v.items, to) });
  return M && replace(e, M.id, { ...M, rows: M.rows.map((r, i) => ({ ...r, items: r.items.map((x, c) => (c === j ? renew([x], [to[i]])[0] : x)) })) });
}

/** a typed point, (2, 1) or 2, 1, as its n numbers */
export function readPoint(text: string, n = 2): number[] | { error: string } {
  const parts = text.trim().replace(/^[([⟨<]\s*|\s*[)\]⟩>]$/g, '').split(/[,;]/);
  try { const v = parts.map(t => evaluate(parseExpr(t), {})); if (v.length === n && v.every(Number.isFinite)) return v; } catch { /* said below */ }
  return { error: n === 2 ? 'Two numbers, like (2, 1).' : 'Three numbers, like (2, 1, 0).' };
}
/** a point as a line of its own, or as what a letter is: u = ⟨2, 1⟩ */
export const pointNode = (p: number[], name?: string): Eq => (name ? mkEq(sym(name), vec(p.map(entry))) : mkEq(vec(p.map(entry)), num(0), 'expr'));
