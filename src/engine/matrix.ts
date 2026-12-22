// Matrices by general moves: row operations (swap, scale, add a multiple of a row), each checked as
// "the new matrix is E times the old one" with E the elementary matrix of the operation; products,
// sums, powers, transposes, determinants and inverses entry by entry; and the chains built from
// them (row reduction one column at a time, an inverse beside the identity, reading the solution
// of a system off its last column). Pure: no DOM.
import {
  Node, Eq, Mat, Row, Env, num, sym, add, mul, neg, frac, pow, fn, vec, eq, mat, rowOf, shape, find, findPath, replace,
  cloneFresh, evaluate, symbols, key, walk, isMatrix, isVector, isTransposed, matrixValue, timesMatrix, determinant, relOf, newId, MATRICES,
  children as kids,
} from './ast';
import { simplify, newHints, Hints, MATRIX } from './simplify';
import { expandAll, standardOrder } from './rewrite';
import { negate, isNeg, absOf, gcd } from './terms';
import { reduced, factorMany } from './multipoly';
import { toText } from './print';
import { substitute } from './calculus';
import { MoveResult, CheckedResult, Checked, checked, isErr, neverZero, sampleIn } from './moves';

export type RowOp =
  | { k: 'swap'; i: number; j: number }
  /** over: said as ÷ this, for by = 1/over */
  | { k: 'scale'; i: number; by: Node; over?: Node }
  | { k: 'add'; to: number; from: number; by: Node };

const SUBS = '₀₁₂₃₄₅₆₇₈₉';
/** R₂: a row by its number, as it is called on paper */
export const rowName = (i: number) => 'R' + [...String(i + 1)].map(d => SUBS[Number(d)]).join('');

/** an entry tidied: worked out, like terms together, one reduced fraction when letters are divided,
 *  a product of sums multiplied out when that helps */
export function tidyEntry(n: Node, h: Hints = newHints()): Node {
  const s = simplify(n, h);
  if (!symbols(s).length) return s;
  let over = false;
  walk(s, m => { if (m.k === 'frac' && symbols(m.den).length) over = true; });
  if (over) return reduced(s, true) ?? s;
  const x = simplify(expandAll(s, h), h);
  const size = (m: Node) => { let c = 0; walk(m, () => { c++; }); return c; };
  // c² − ac − bc + ab is (c − a)(c − b): shorter as a product, so it stays one
  const f = symbols(x).length > 1 ? factorMany(x) : null;
  const best = size(x) <= size(s) ? x : s;
  return f && size(f) < size(best) ? f : best;
}

/** 0 whatever the letters are (a letter you said is positive is tried where it is) */
export function isZero(n: Node): boolean {
  if (n.k === 'num') return n.v === 0;
  const vs = symbols(n);
  let seen = 0;
  for (let i = 0; i < (vs.length ? 14 : 1); i++) {
    const v = evaluate(n, Object.fromEntries(vs.map(w => [w, sampleIn(w, i)])));
    if (!Number.isFinite(v)) continue;
    if (Math.abs(v) > 1e-9) return false;
    seen++;
  }
  return seen > 0;
}
const value = (n: Node) => (symbols(n).length ? NaN : evaluate(n, {}));

/** the matrix the aim is in, with the entry (i, j) or the row i it is on */
export interface Spot { M: Mat; i: number | null; j: number | null }
export function matAt(e: Eq, sel: string | null): Spot | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  if (path) {
    for (let p = path.length - 1; p >= 0; p--) {
      const M = path[p];
      if (M.k !== 'mat') continue;
      const i = M.rows.findIndex(r => r === path[p + 1]);
      if (i < 0) return { M, i: null, j: null };
      const j = M.rows[i].items.findIndex(x => x === path[p + 2]);
      return { M, i, j: j < 0 ? null : j };
    }
    // aimed around just one matrix (det A as a whole, a bracket around it)
    const inside = mats(path[path.length - 1]);
    return inside.length === 1 ? { M: inside[0], i: null, j: null } : null;
  }
  const all = mats(e);
  if (all.length === 1) return { M: all[0], i: null, j: null };
  // a system A X = B: its rows are the rows of A
  const S = system(e);
  return S ? { M: S.A, i: null, j: null } : null;
}
function mats(n: Node): Mat[] { const out: Mat[] = []; walk(n, m => { if (m.k === 'mat') out.push(m); }); return out; }

/** A X = B with A and B written out: a row operation does the same to both */
export function system(e: Eq): { A: Mat; X: Node[]; B: Mat | Extract<Node, { k: 'vec' }>; side: 'lhs' | 'rhs' } | null {
  if (relOf(e) !== '=') return null;
  for (const side of ['lhs', 'rhs'] as const) {
    const L = e[side], B = side === 'lhs' ? e.rhs : e.lhs;
    if (L.k !== 'mul' || L.factors[0].k !== 'mat' || (B.k !== 'mat' && B.k !== 'vec')) continue;
    const rows = B.k === 'mat' ? B.rows.length : B.items.length;
    if (rows === L.factors[0].rows.length) return { A: L.factors[0], X: L.factors.slice(1), B, side };
  }
  return null;
}

/** where a row operation on M is allowed, and what it keeps */
type Role = 'alone' | 'det' | 'system' | 'named';
function roleOf(e: Eq, M: Mat): Role | null {
  const rel = relOf(e);
  if (rel === 'expr' && e.lhs === M) return 'alone';
  const path = findPath(e, M.id) ?? [], up = path[path.length - 2];
  if (up?.k === 'fn' && up.name === 'det') return 'det';
  const S = system(e);
  if (S && S.A === M) return 'system';
  if (rel === '=' && (e.lhs === M || e.rhs === M)) return 'named';
  return null;
}
const WHERE = 'A row operation keeps the solutions of a system, not the value of an expression, so it works on a matrix by itself, in A x = b, or inside a determinant.';

const same = (n: Node, v: number) => n.k === 'num' && n.v === v;
/** a·k, plainly */
const times = (k: Node, a: Node): Node => (same(k, 1) ? a : same(k, -1) ? negate(a) : mul([cloneFresh(k), a]));

/** one operation on the rows. Entries keep their ids, so each number changes where it stands */
function operate(rows: Row[], op: RowOp, h: Hints, wave = 0): Row[] {
  const keepId = (n: Node, was: Node): Node => {
    if (n.id === was.id) return n;
    let inside = false;
    walk(n, m => { if (m.id === was.id) inside = true; });
    return inside ? n : { ...n, id: was.id };
  };
  switch (op.k) {
    case 'swap': h.passes = [rows[Math.min(op.i, op.j)].id, rows[Math.max(op.i, op.j)].id]; return rows.map((r, i) => (i === op.i ? rows[op.j] : i === op.j ? rows[op.i] : r));
    case 'scale': return rows.map((r, i) => (i !== op.i ? r : { ...r, items: r.items.map((x, j) => {
      if (isZero(x)) return x;
      const n = keepId(tidyEntry(times(op.by, x)), x);
      h.flights.push({ from: x.id, to: n.id, was: x.id, at: wave + j });
      return n;
    }) }));
    case 'add': {
      const from = rows[op.from];
      return rows.map((r, i) => (i !== op.to ? r : { ...r, items: r.items.map((x, j) => {
        const p = from.items[j];
        if (isZero(p)) return x;
        const n = keepId(tidyEntry(add([x, times(op.by, cloneFresh(p))])), x);
        h.flights.push({ from: p.id, to: n.id, was: x.id, carry: tidyEntry(times(op.by, cloneFresh(p))), at: wave + j });
        return n;
      }) }));
    }
  }
}

/** the elementary matrix of an operation, as numbers: what it multiplies the matrix by, on the left */
function elementary(n: number, op: RowOp, env: Env): number[][] {
  const E: number[][] = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  if (op.k === 'swap') [E[op.i], E[op.j]] = [E[op.j], E[op.i]];
  else if (op.k === 'scale') E[op.i][op.i] = evaluate(op.by, env);
  else E[op.to][op.from] = evaluate(op.by, env);
  return E;
}

/** ÷ 2 R₁, R₂ − 3R₁, R₁ ↔ R₂ */
export function opLabel(op: RowOp): string {
  if (op.k === 'swap') return `${rowName(Math.min(op.i, op.j))} ↔ ${rowName(Math.max(op.i, op.j))}`;
  const k = op.by, plain = (n: Node) => (n.k === 'frac' || n.k === 'add' ? `(${toText(n)})` : toText(n));
  if (op.k === 'scale') {
    if (same(k, -1)) return `−${rowName(op.i)}`;
    if (op.over) return `${rowName(op.i)} ÷ ${isNeg(op.over) || op.over.k === 'add' ? `(${toText(op.over)})` : toText(op.over)}`;
    if (k.k === 'frac' && (same(k.num, 1) || same(k.num, -1))) return `${isNeg(k) ? '−' : ''}${rowName(op.i)} ÷ ${plain(k.den)}`;
    return `${isNeg(k) ? '−' : ''}${plain(absOf(k))}${rowName(op.i)}`;
  }
  // −a − b is taken away as (a + b)
  const down = isNeg(k) || (k.k === 'add' && k.terms.every(isNeg)), a = k.k === 'add' && down ? add(k.terms.map(negate)) : absOf(k);
  return `${rowName(op.to)} ${down ? '−' : '+'} ${same(a, 1) ? '' : plain(a)}${rowName(op.from)}`;
}

/** one or more row operations on M, as one step. `keep`: letters that must not be 0 for it */
export function rowOps(e: Eq, M: Mat, ops: RowOp[], opts: { label?: string; select?: string | null } = {}): MoveResult {
  const role = roleOf(e, M);
  if (!role) return { error: WHERE };
  const n = M.rows.length;
  for (const op of ops) {
    const rows = op.k === 'swap' ? [op.i, op.j] : op.k === 'scale' ? [op.i] : [op.to, op.from];
    if (rows.some(i => i < 0 || i >= n)) return { error: `This matrix has ${n} row${n === 1 ? '' : 's'}.` };
    if (op.k === 'scale' && isZero(op.by)) return { error: 'Multiplying a row by 0 throws an equation away, so it isn’t a row operation.' };
    if (op.k !== 'swap' && op.k !== 'scale' && op.to === op.from) return { error: 'Add a multiple of another row, or multiply this one with . or /.' };
  }
  const h = newHints();
  let rows = M.rows;
  // the rows change one after another, each from its first column on
  ops.forEach((op, k) => { rows = operate(rows, op, h, 2 * k); });
  const M2: Mat = { ...M, rows };
  const conditions = [...new Set(ops.flatMap(op => (op.k === 'scale' && symbols(op.by).length && !neverZero(denOf(op.by)) ? [`${toText(denOf(op.by))} ≠ 0`] : [])))];
  const label = opts.label ?? ops.map(opLabel).join(', ');
  const beside = ops.map((op): [string, string] => [M.rows[op.k === 'swap' ? Math.max(op.i, op.j) : op.k === 'scale' ? op.i : op.to].id, opLabel(op)]);
  const select = opts.select === undefined ? null : opts.select;
  const E = (env: Env) => ops.map(op => elementary(n, op, env)).reduce((acc, m) => timesMatrix(m, acc)!);
  const pairs = (a: number[][] | null, b: number[][] | null): [number, number][] => (!a || !b || a.length !== b.length || a[0].length !== b[0].length ? [[NaN, NaN]] : a.flatMap((r, i) => r.map((x, j) => [x, b[i][j]] as [number, number])));
  const moved = (was: Node, now: Node) => (env: Env): [number, number][] => {
    const A = matrixValue(was, env), F = E(env);
    return Math.abs(determinant(F)) < 1e-12 ? [[NaN, NaN]] : pairs(matrixValue(now, env), A && timesMatrix(F, A));
  };
  if (role === 'det') {
    // exactly equal: a swap turns the sign, a factor of a row comes out in front, adding a row changes nothing
    const path = findPath(e, M.id)!, D = path[path.length - 2];
    const factors: Node[] = [];
    let minus = false;
    for (const op of ops) {
      if (op.k === 'swap') minus = !minus;
      if (op.k === 'scale') factors.push(simplify(frac(num(1), cloneFresh(op.by)), newHints()));
    }
    const k = simplify(factors.length ? mul([...factors, num(1)]) : num(1), newHints());
    const D2 = { ...D, arg: M2 } as Node;
    const lead = factors.length === 1 && !minus ? `${toText(k)} out of ${rowName((ops.find(o => o.k === 'scale') as { i: number }).i)}` : label;
    return { eq: inFront(e, D, D2, minus ? negate(k) : k), label: lead, hints: h, select, conditions, factor: () => 1, rule: 'row operation', beside };
  }
  if (role === 'system') {
    const S = system(e)!;
    const Bh = newHints(), cols = M.rows[0].items.length;
    let B2: Node;
    if (S.B.k === 'mat') { let rb = S.B.rows; ops.forEach((op, k) => { rb = operate(rb, op, Bh, 2 * k + cols); }); B2 = { ...S.B, rows: rb }; }
    else { let rb = S.B.items.map((x, i) => rowOf([x], `${S.B.id}r${i}`)); ops.forEach((op, k) => { rb = operate(rb, op, Bh, 2 * k + cols); }); B2 = { ...S.B, items: rb.map(r => r.items[0]) }; }
    h.flights.push(...Bh.flights);
    const next = replace(replace(e, M.id, M2), S.B.id, B2);
    return {
      eq: next, label, hints: h, select, conditions, factor: () => 1, rule: 'row operation', beside,
      check: env => [...moved(M, M2)(env), ...moved(S.B, B2)(env)],
    };
  }
  // by itself (or on the side of A = M): the next matrix has the same solutions, not the same value
  return { becomes: 'expr', eq: eq(M2, num(0), 'expr'), label, hints: h, select, conditions, factor: () => 1, rule: 'row operation', beside, check: moved(M, M2) };
}
const denOf = (n: Node): Node => (n.k === 'frac' ? n.den : n.k === 'neg' ? denOf(n.arg) : n);
/** k·D2 where D was, its number and sign taken together with what stands in front already:
 *  −(−det A) is det A, and 2·3 det A is 6 det A */
function inFront(e: Eq, D: Node, D2: Node, k: Node): Eq {
  const p = findPath(e, D.id)!;
  let top = p.length - 1;
  while (top > 1 && (p[top - 1].k === 'neg' || p[top - 1].k === 'mul')) top--;
  const T = p[top];
  if (same(k, 1)) return replace(e, D.id, D2);
  const others: Node[] = [];
  const gather = (n: Node, s: number): number => (n === D ? s : n.k === 'neg' ? gather(n.arg, -s) : n.k === 'mul' ? n.factors.reduce((a, f) => gather(f, a), s) : (others.push(n), s));
  const s = gather(T, 1);
  const c = simplify(mul([num(s), k, ...others.filter(n => !symbols(n).length)]), newHints()), rest = others.filter(n => symbols(n).length);
  const a = absOf(c), fs = [...(same(a, 1) ? [] : a.k === 'mul' ? a.factors : [a]), ...rest, D2];
  const out = fs.length === 1 ? fs[0] : mul(fs);
  return replace(e, T.id, isNeg(c) ? neg(out) : out);
}

/* ---------- 0 on an entry: which row to use, and how much of it ---------- */

/** the row that makes entry (i, j) 0 while spoiling the fewest zeros row i already has, and whose
 *  number there divides it best */
function pivotFor(M: Mat, i: number, j: number): number | null {
  const [n] = shape(M), at = (r: number, c: number) => M.rows[r].items[c];
  let best: number | null = null, low = Infinity;
  for (let r = 0; r < n; r++) {
    if (r === i || isZero(at(r, j))) continue;
    let cost = 0;
    // a zero of row i left of (or above in reading order) the aimed one that this row would fill
    M.rows[i].items.forEach((x, c) => { if (c !== j && isZero(x) && !isZero(at(r, c))) cost += c < j ? 100 : 10; });
    const p = value(at(r, j)), a = value(at(i, j));
    if (!Number.isFinite(p)) cost += 40;
    else if (Math.abs(p) !== 1) cost += Number.isFinite(a) && Number.isInteger(+(a / p).toFixed(9)) ? 2 : 6;
    // the row leading in this column is the natural one, and one above before one below
    const lead = M.rows[r].items.findIndex(x => !isZero(x));
    if (lead !== j) cost += 4;
    if (r > i) cost += 1;
    if (cost < low) { low = cost; best = r; }
  }
  return best;
}

/** what clears entry (i, j) with row r: −a/p */
const multipleFor = (M: Mat, i: number, j: number, r: number): Node => tidyEntry(negate(frac(cloneFresh(M.rows[i].items[j]), cloneFresh(M.rows[r].items[j]))));

/** 0: the aimed entry of a matrix made 0 with another row */
export function clearEntry(e: Eq, sel: string | null): MoveResult {
  const at = matAt(e, sel);
  if (!at) return { error: '0 makes an entry of a matrix 0. Type one like [1 2; 3 4].' };
  const { M, i, j } = at;
  if (i === null || j === null) return { error: 'Aim at the entry that should become 0 (the arrows walk the matrix).' };
  if (isZero(M.rows[i].items[j])) return { error: 'That entry is 0 already.' };
  if (!roleOf(e, M)) return { error: WHERE };
  const r = pivotFor(M, i, j);
  if (r === null) return { error: `Every other row has 0 in this column, so none can clear it.` };
  return rowOps(e, M, [{ k: 'add', to: i, from: r, by: multipleFor(M, i, j, r) }], { select: M.rows[i].items[j].id });
}

/** row `from` put down on row `to`: as much of it as makes `to` 0 in column j */
export function clearWith(e: Eq, M: Mat, from: number, to: number, j: number): MoveResult {
  if (isZero(M.rows[from].items[j]) || isZero(M.rows[to].items[j])) return { error: `There is nothing to clear in ${rowName(to)} with ${rowName(from)}.` };
  return rowOps(e, M, [{ k: 'add', to, from, by: multipleFor(M, to, j, from) }], { select: M.rows[to].items[j].id });
}

/** row i carried to row `to`'s place, past the ones between: one swap after another */
export function moveRow(e: Eq, M: Mat, i: number, to: number, select: string): MoveResult {
  const d = Math.sign(to - i);
  return rowOps(e, M, Array.from({ length: Math.abs(to - i) }, (_, k): RowOp => ({ k: 'swap', i: i + d * k, j: i + d * (k + 1) })), { select });
}

/** entry (i, j) taken out of its row: the row over it, with it in front of a determinant */
export function takeOut(e: Eq, M: Mat, i: number, j: number): MoveResult {
  const x = M.rows[i].items[j];
  if (isZero(x) || same(x, 1)) return { error: `There is nothing to take out of ${rowName(i)} there.` };
  return rowOps(e, M, [{ k: 'scale', i, by: simplify(frac(num(1), cloneFresh(x)), newHints()), over: cloneFresh(x) }], { select: x.id });
}

/** the multiple of a row that clears the aimed entry, as text for the box: 3R1 */
export function clearingText(e: Eq, sel: string | null, ascii = true): string {
  const at = matAt(e, sel);
  if (!at || at.i === null) return '';
  const { M, i } = at, j = at.j ?? M.rows[i].items.findIndex(x => !isZero(x));
  const r = j < 0 || isZero(M.rows[i].items[j]) ? null : pivotFor(M, i, j);
  if (r === null) return '';
  const k = multipleFor(M, i, j, r), a = absOf(k), t = same(a, 1) ? '' : a.k === 'frac' || a.k === 'add' ? `(${toText(a, ascii)})` : toText(a, ascii);
  return `${isNeg(k) ? '-' : '+'}${t}R${r + 1}`;
}

/** what is typed for a row operation, R1, r1 and R_1 all read as row 1 */
export const rowText = (s: string) => s.replace(/(^|[^A-Za-z\\])[Rr]_?[{(]?(\d+)[)}]?/g, '$1R_$2');
/** the aimed row changed by what is typed: + 3R1, − R2/2, × 3, ÷ −2 */
export function typedRowOp(e: Eq, sel: string | null, op: string, arg: Node): MoveResult {
  const at = matAt(e, sel);
  if (!at) return { error: 'Aim at a row of a matrix first.' };
  const { M } = at, i = at.i;
  if (i === null) return { error: 'Aim at a row (or an entry in it): the operation is done to that row.' };
  const rows = symbols(arg).map(s => /^[Rr]_?(\d+)$/.exec(s)).filter(Boolean).map(m => Number(m![1]) - 1);
  const select = sel;
  if (op === '*' || op === '/') {
    if (rows.length) return { error: 'Rows are added, not multiplied: + 3R1.' };
    return rowOps(e, M, [op === '*' ? { k: 'scale', i, by: arg } : { k: 'scale', i, by: simplify(frac(num(1), arg), newHints()), over: arg }], { select });
  }
  if (!rows.length) return { error: `Say which row: ${op === '-' ? '−' : '+'} 3R1 adds 3 times row 1 to this one.` };
  // linear in the rows: the multiple of each is what is left with that row 1 and the others 0
  const ops: RowOp[] = [];
  const names = symbols(arg).filter(s => /^[Rr]_?\d+$/.test(s));
  const put = (n: Node, on: string | null): Node => (n.k === 'sym' && names.includes(n.name) ? num(n.name === on ? 1 : 0) : n.k === 'num' || n.k === 'sym' ? n : mapKids(n, m => put(m, on)));
  if (!isZero(put(arg, null))) return { error: 'Only multiples of rows can be added to a row.' };
  for (const [q, name] of names.entries()) {
    const by = tidyEntry(put(cloneFresh(arg), name));
    if (rows[q] === i) return { error: `${rowName(i)} is this row. Add a multiple of another one, or use . to multiply it.` };
    ops.push({ k: 'add', to: i, from: rows[q], by: op === '-' ? negate(by) : by });
  }
  return rowOps(e, M, ops, { select });
}
function mapKids(n: Node, f: (m: Node) => Node): Node {
  switch (n.k) {
    case 'add': return add(n.terms.map(f)); case 'mul': return mul(n.factors.map(f)); case 'neg': return neg(f(n.arg));
    case 'frac': return frac(f(n.num), f(n.den)); case 'pow': return pow(f(n.base), f(n.exp)); default: return n;
  }
}

/** Shift + ↑ ↓: the aimed row past the one above or below */
export function swapRow(e: Eq, sel: string | null, dir: -1 | 1): MoveResult | null {
  const at = matAt(e, sel);
  if (!at || at.i === null || !sel || !find(at.M, sel)) return null;
  const j = at.i + dir;
  if (j < 0 || j >= at.M.rows.length) return { error: dir < 0 ? 'That is the top row already.' : 'That is the bottom row already.' };
  return rowOps(e, at.M, [{ k: 'swap', i: at.i, j }], { select: sel });
}

/* ---------- row reduction, one column at a time ---------- */

/** leading column of each row (−1: all zeros) */
export const leads = (M: Mat): number[] => M.rows.map(r => r.items.findIndex(x => !isZero(x)));
export function isReduced(M: Mat): boolean {
  const ls = leads(M);
  return ls.every((l, i) => (l < 0 ? ls.slice(i).every(x => x < 0) : (i === 0 || ls[i - 1] < l) && value(M.rows[i].items[l]) === 1 && M.rows.every((r, k) => k === i || isZero(r.items[l]))));
}

const intOf = (n: Node) => { const v = value(n); return Number.isInteger(v) ? v : null; };

/** the next thing a careful person would do to M on the way to its reduced form (columns before
 *  `until` only), or null when it is there */
function nextOps(M: Mat, until: number, down: boolean): RowOp[] | null {
  const [n] = shape(M), at = (r: number, c: number) => M.rows[r].items[c];
  let r = 0;
  for (let c = 0; c < until && r < n; c++) {
    const cand = Array.from({ length: n - r }, (_, k) => r + k).filter(i => !isZero(at(i, c)));
    if (!cand.length) continue;
    const p = at(r, c), v = value(p);
    const cleared = M.rows.every((_, i) => i === r || (down && i < r) || isZero(at(i, c)));
    if (cleared && (down ? !isZero(p) : v === 1)) { r++; continue; }
    // a 1 (or −1) in the column, or the easiest number there, goes on top
    const cost = (i: number) => { const x = value(at(i, c)); return Number.isNaN(x) ? 50 : Math.abs(x) === 1 ? (x === 1 ? 0 : 1) : Number.isInteger(x) ? 5 + Math.min(20, Math.abs(x)) : 40; };
    const best = cand.reduce((a, b) => (cost(b) < cost(a) ? b : a));
    if (isZero(p) || cost(best) + 1 < cost(r)) {
      if (cost(best) <= 1 || isZero(p)) return [{ k: 'swap', i: r, j: best }];
    }
    if (!down && v !== 1) {
      if (v === -1) return [{ k: 'scale', i: r, by: num(-1) }];
      // a row that is all multiples of its leading number divides cleanly
      const ints = M.rows[r].items.map(intOf);
      const clean = Number.isInteger(v) && ints.every(x => x !== null && x % v === 0);
      if (clean) return [{ k: 'scale', i: r, by: frac(num(v < 0 ? -1 : 1), num(Math.abs(v))), over: p }];
      // all whole numbers: R₁ − R₂ often makes the 1 without any fractions
      if (ints.every(x => x !== null) && intOf(p) !== null) {
        for (const i of cand) {
          if (i === r) continue;
          const q = intOf(at(i, c));
          if (q === null) continue;
          for (const m of [-1, 1, -2, 2, -3, 3]) {
            if (Math.abs(intOf(p)! + m * q) === 1) return [{ k: 'add', to: r, from: i, by: num(m) }];
            if (Math.abs(q + m * intOf(p)!) === 1) return [{ k: 'add', to: i, from: r, by: num(m) }];
          }
        }
      }
      return [{ k: 'scale', i: r, by: tidyEntry(frac(num(1), cloneFresh(p))), over: p }];
    }
    // the whole column at once: the same row, taken from each of the others
    const ops: RowOp[] = [];
    for (let i = 0; i < n; i++) if (i !== r && !(down && i < r) && !isZero(at(i, c))) ops.push({ k: 'add', to: i, from: r, by: multipleFor(M, i, c, r) });
    // a row whose numbers share a factor reads better without it, before it is used
    return ops.length ? ops : null;
  }
  return null;
}

/** one step towards the reduced form of the matrix here */
export function reduceStep(e: Eq, sel: string | null = null): MoveResult {
  const at = matAt(e, sel);
  if (!at) return { error: 'Aim at a matrix to reduce it.' };
  const [, cols] = shape(at.M);
  const ops = nextOps(at.M, at.M.bar ?? cols, false);
  if (!ops) return { error: isReduced(at.M) || at.M.bar ? 'This is reduced already.' : 'Nothing left to reduce here.' };
  return rowOps(e, at.M, ops);
}

/** aimed at an entry: make it the leading 1 of its row and clear the rest of its column */
export function pivotHere(e: Eq, sel: string | null): Checked[] | { error: string } {
  const at = matAt(e, sel);
  if (!at || at.i === null || at.j === null) return { error: 'Aim at an entry to pivot on it.' };
  const { M, i, j } = at, p = M.rows[i].items[j];
  if (isZero(p)) return { error: 'A 0 can’t lead a row: swap in a row with a number there (Shift + ↑ ↓).' };
  const out: Checked[] = [];
  let cur = e;
  const role = roleOf(e, M);
  if (value(p) !== 1 && role !== 'det') {
    const r = checked(cur, rowOps(cur, M, [{ k: 'scale', i, by: tidyEntry(frac(num(1), cloneFresh(p))), over: p }], { select: p.id }));
    if (isErr(r)) return r;
    out.push(r); cur = r.eq;
  }
  const M1 = find(cur, M.id) as Mat;
  const ops: RowOp[] = M1.rows.flatMap((r, k) => (k === i || isZero(r.items[j]) ? [] : [{ k: 'add', to: k, from: i, by: multipleFor(M1, k, j, i) } as RowOp]));
  if (ops.length) {
    const r = checked(cur, rowOps(cur, M1, ops, { select: M1.rows[i].items[j].id }));
    if (isErr(r)) return r;
    out.push(r);
  }
  return out.length ? out : { error: 'This entry already leads, with 0 everywhere else in its column.' };
}

/** all the way: every step to the reduced matrix, then what it says (for a system) */
export function reduceAll(e: Eq, sel: string | null = null): Checked[] | { error: string } {
  const at = matAt(e, sel);
  if (!at) return { error: 'Aim at a matrix to reduce it.' };
  if (!roleOf(e, at.M)) return { error: WHERE };
  const out: Checked[] = [];
  let cur = e;
  for (let k = 0; k < 40; k++) {
    const M = find(cur, at.M.id) as Mat, ops = nextOps(M, M.bar ?? shape(M)[1], false);
    if (!ops) break;
    const r = checked(cur, rowOps(cur, M, ops));
    if (isErr(r)) return out.length ? out : r;
    out.push(r); cur = r.eq;
  }
  const last = readSolution(cur);
  if (last && !isErr(last)) { const r = checked(cur, last); if (!isErr(r)) out.push(r); }
  return out.length ? out : { error: last && isErr(last) ? last.error : 'This is reduced already.' };
}

/* ---------- a system, both ways ---------- */

const XYZ = ['x', 'y', 'z', 'w'];
/** names for the columns of a matrix that has none */
const columnNames = (M: Mat, k: number) => M.vars ?? (k <= 3 ? XYZ.slice(0, k) : Array.from({ length: k }, (_, j) => `x_${j + 1}`));

/** linear equations as one augmented matrix, a row each: the letters over their columns */
export function asMatrix(es: Eq[]): { eq: Eq; vars: string[] } | { error: string } {
  const all = [...new Set(es.flatMap(q => symbols(q)))];
  const lin = es.map(q => add([q.lhs, neg(q.rhs)]));
  // the unknowns: what every equation is linear in (a letter in just one coefficient stays a number)
  const at = (n: Node, env: Record<string, Node>): Node => (n.k === 'sym' && n.name in env ? cloneFresh(env[n.name]) : children1(n, m => at(m, env)));
  const linearIn = (v: string) => lin.every(q => { const d0 = at(q, { [v]: num(0) }), d1 = at(q, { [v]: num(1) }), d2 = at(q, { [v]: num(2) }); return isZero(add([d2, neg(mul([num(2), d1])), d0])); });
  const order = (a: string, b: string) => { const r = (v: string) => { const i = ['x', 'y', 'z', 'w'].indexOf(v); return i < 0 ? 9 : i; }; return r(a) - r(b) || a.localeCompare(b, undefined, { numeric: true }); };
  let vars = all.filter(linearIn).sort(order);
  // x, y, z when they are there: a, b, k beside them are numbers you haven't said yet
  const usual = vars.filter(v => /^(?:[xyzwuv]|x_\d+)$/.test(v));
  if (usual.length) vars = usual;
  if (!vars.length || es.some(q => relOf(q) !== '=')) return { error: 'These aren’t linear equations in the same letters.' };
  const zero = Object.fromEntries(vars.map(v => [v, num(0)]));
  const rows = lin.map(q => {
    const c0 = at(q, zero);
    return [...vars.map(v => tidyEntry(add([at(q, { ...zero, [v]: num(1) }), neg(cloneFresh(c0))]))), tidyEntry(neg(cloneFresh(c0)))].map(cloneFresh);
  });
  // no x·y left over: the letters have to be linear together, not just one at a time
  const back = lin.every((q, i) => isZero(add([q, neg(add([...vars.map((v, j) => mul([cloneFresh(rows[i][j]), sym(v)])), neg(cloneFresh(rows[i][vars.length]))]))])));
  if (!back) return { error: 'These aren’t linear equations: two of the letters are multiplied together.' };
  return { eq: eq(mat(rows, { bar: vars.length, vars }), num(0), 'expr'), vars };
}
function children1(n: Node, f: (m: Node) => Node): Node {
  switch (n.k) {
    case 'num': case 'sym': return n;
    case 'fn': return fn(n.name, f(n.arg)); case 'sqrt': return { ...n, id: newId(), arg: f(n.arg) };
    case 'add': case 'mul': case 'neg': case 'frac': case 'pow': return mapKids(n, f);
    default: return n;
  }
}

/** a reduced augmented matrix read as what it says about its letters: the point, or a line of them,
 *  or that there is none */
export function readSolution(e: Eq): MoveResult | null {
  if (relOf(e) !== 'expr' || e.lhs.k !== 'mat' || !e.lhs.bar) return null;
  const M = e.lhs, k = M.bar!, [, cols] = shape(M);
  if (cols - k !== 1) return null;
  const A = mat(M.rows.map(r => r.items.slice(0, k)));
  const ls = leads(M);
  const none = ls.findIndex(l => l === k);
  if (!isReduced(A)) return { error: 'Reduce it first (e), then the answer can be read off.' };
  if (none >= 0) {
    const c = M.rows[none].items[k];
    return { eq: e, label: 'no solution', hints: newHints(), factor: () => 1, check: () => [[1, 1]], answer: `no solution: row ${none + 1} says 0 = ${toText(c)}`, rule: 'read the answer', select: M.rows[none].id };
  }
  const vars = columnNames(M, k);
  const free = vars.map((_, j) => j).filter(j => !ls.includes(j));
  const names = free.length === 1 ? ['t'] : free.map((_, q) => 'st'[q] ?? `t_${q + 1}`);
  const taken = new Set([...symbols(M), ...vars]);
  const param = (q: number) => { let s = names[q]; while (taken.has(s)) s += '′'; return s; };
  const items = vars.map((_, j) => {
    const f = free.indexOf(j);
    if (f >= 0) return sym(param(f)) as Node;
    const r = M.rows[ls.indexOf(j)];
    return tidyEntry(add([cloneFresh(r.items[k]), ...free.map((c, q) => negate(mul([cloneFresh(r.items[c]), sym(param(q))])))]));
  });
  const V = vec(vars.map(v => sym(v))), W = vec(items);
  const next = eq(V, W, '=');
  return {
    becomes: '=', eq: next, label: 'read the answer', hints: newHints(), select: null, factor: () => 1, rule: 'read the answer',
    answer: vars.map((v, j) => `${v} = ${toText(items[j])}`).join(', '),
    // it satisfies every row, whatever the free letters are
    check: env => M.rows.map(r => [r.items.slice(0, k).reduce((s, c, j) => s + evaluate(c, env) * evaluate(items[j], env), 0), evaluate(r.items[k], env)]),
  };
}

/** A X = B as [A | B], for a column X of letters or one letter standing for the whole column */
export function augment(e: Eq): MoveResult {
  const S = system(e);
  if (!S) return { error: 'This needs a matrix times a column equal to a column, like [1 2; 3 4]⟨x, y⟩ = ⟨5, 6⟩.' };
  const cols = shape(S.A)[1];
  const X = S.X.length === 1 ? S.X[0] : null;
  const entries = X?.k === 'vec' ? X.items : X?.k === 'mat' && shape(X)[1] === 1 ? X.rows.map(r => r.items[0]) : null;
  // one letter for the whole column: its entries are called x₁, x₂, …
  const vars = entries?.every(x => x.k === 'sym') ? entries.map(x => (x as { name: string }).name) : X?.k === 'sym' ? Array.from({ length: cols }, (_, j) => `${X.name}_${j + 1}`) : undefined;
  const right = S.B.k === 'mat' ? S.B.rows.map(r => r.items) : S.B.items.map(x => [x]);
  const M = mat(S.A.rows.map((r, i) => ({ ...r, items: [...r.items, ...right[i]] })), { bar: cols, vars });
  return {
    becomes: 'expr', eq: eq(M, num(0), 'expr'), label: 'as an augmented matrix', hints: newHints(), select: null, factor: () => 1, rule: 'augmented matrix',
    check: env => { const A = matrixValue(S.A, env), B = matrixValue(S.B, env), W = matrixValue(M, env); return !A || !B || !W ? [[NaN, NaN]] : W.flatMap((r, i) => r.map((x, j) => [x, j < cols ? A[i][j] : B[i][j - cols]] as [number, number])); },
  };
}

/* ---------- entry by entry: products, sums, powers, transposes ---------- */

/** a matrix's entries as pieces (a vector beside one is a column), or null */
function entries(n: Node, asRow = false): Node[][] | null {
  if (n.k === 'mat') return n.rows.map(r => r.items);
  if (n.k === 'vec') return asRow ? [n.items] : n.items.map(x => [x]);
  if (n.k === 'sym' && MATRICES.has(n.name)) return entries(MATRICES.get(n.name)!);
  if (n.k === 'neg') { const a = entries(n.arg); return a && a.map(r => r.map(x => neg(x))); }
  if (isTransposed(n)) { const a = entries((n as { base: Node }).base); return a && a[0].map((_, j) => a.map(r => r[j])); }
  return null;
}

/** two neighbours multiplied: each entry a row of the first times a column of the second. work: as
 *  the sum it is (1·5 + 2·6), or worked out */
export function product(a: Node, b: Node, work = false): Node | { error: string } {
  const A = entries(a, b.k === 'mat' && a.k === 'vec' && b.rows.length === (a.items.length) && !(b.rows.length === 1)), B = entries(b);
  if (!A || !B) return { error: 'Write both matrices out first.' };
  if (A[0].length !== B.length) return { error: `A ${A.length} × ${A[0].length} matrix can’t multiply a ${B.length} × ${B[0].length} one: the ${A[0].length} column${A[0].length === 1 ? '' : 's'} of the first and the ${B.length} row${B.length === 1 ? '' : 's'} of the second have to match.` };
  const out = A.map(r => B[0].map((_, j) => {
    const terms = r.map((x, k) => mul([cloneFresh(x), cloneFresh(B[k][j])].flatMap(f => (f.k === 'mul' ? f.factors : [f]))));
    const s = terms.length === 1 ? terms[0] : add(terms);
    return work ? tidyEntry(s) : s;
  }));
  // a row times a column is one number
  if (out.length === 1 && out[0].length === 1) return out[0][0];
  // a matrix times a vector ⟨…⟩ is a vector again
  if (b.k === 'vec' && out[0].length === 1) return vec(out.map(r => r[0]));
  if (a.k === 'vec' && out.length === 1) return vec(out[0]);
  return mat(out);
}

/** the first two neighbours in a product that are both matrices (or a matrix and a vector) */
function pair(fs: Node[]): number {
  const is = (f: Node) => isMatrix(f) || isVector(f);
  for (let i = 0; i + 1 < fs.length; i++) if (is(fs[i]) && is(fs[i + 1]) && (isMatrix(fs[i]) || isMatrix(fs[i + 1])) && entries(fs[i]) && entries(fs[i + 1])) return i;
  return -1;
}
/** M with every entry through f */
const each = (M: Node[][], like: Node, f: (x: Node) => Node): Node => (like.k === 'vec' ? vec(M.map(r => f(r[0]))) : mat(M.map(r => r.map(f)), like.k === 'mat' ? { bar: like.bar, vars: like.vars } : {}, like.k === 'mat' ? like.id : undefined));

/** one matrix step on the piece n: what `work` makes of a sum, a multiple, a product, a power or a
 *  transpose of matrices written out. Null when there is nothing of that kind to do */
export function matrixStep(n: Node, work: boolean): { node: Node; label: string } | { error: string } | null {
  const T = (x: Node) => (work ? tidyEntry(x) : x);
  if (isTransposed(n)) {
    const b = (n as { base: Node }).base, a = entries(b);
    if (!a) return null;
    return { node: mat(a[0].map((_, j) => a.map(r => r[j]))), label: 'transpose' };
  }
  if (n.k === 'pow' && isMatrix(n.base)) {
    const a = entries(n.base), p = n.exp.k === 'num' ? n.exp.v : n.exp.k === 'neg' && n.exp.arg.k === 'num' ? -n.exp.arg.v : NaN;
    if (!a || !Number.isInteger(p)) return null;
    if (a.length !== a[0].length) return { error: 'Only a square matrix has powers: its rows and columns have to match.' };
    if (p === 0) return { node: identity(a.length), label: 'A⁰ = I' };
    if (p === 1) return { node: n.base, label: 'A¹ = A' };
    if (p === -1) return inverseOf(n.base);
    if (p < -1) return { node: pow(pow(n.base, num(-1)), num(-p)), label: 'A⁻ⁿ = (A⁻¹)ⁿ' };
    if (!work) return p > 4 ? null : { node: mul(Array.from({ length: p }, (_, i) => (i ? cloneFresh(n.base) : n.base))), label: 'written out' };
    if (p > 40) return null;
    let cur: Node = n.base;
    for (let i = 1; i < p; i++) { const r = product(cur, n.base, true); if ('error' in r) return r; cur = r; }
    return { node: cur, label: `multiplied ${p - 1} time${p === 2 ? '' : 's'}` };
  }
  if (n.k === 'mul' && isMatrix(n)) {
    // the numbers and letters in front go in, once the matrices are one
    const scal = n.factors.filter(f => !isMatrix(f) && !isVector(f)), ms = n.factors.filter(f => isMatrix(f) || isVector(f));
    const i = pair(ms);
    if (i >= 0) {
      const p = product(ms[i], ms[i + 1], work);
      if ('error' in p) return p;
      const rest = [...scal, ...ms.slice(0, i), p, ...ms.slice(i + 2)];
      return { node: rest.length === 1 ? rest[0] : mul(rest, n.id), label: 'rows times columns' };
    }
    if (ms.length === 1 && scal.length) {
      const a = entries(ms[0]);
      if (!a) return null;
      const k = scal.length === 1 ? scal[0] : mul(scal);
      return { node: each(a, ms[0], x => T(mul([cloneFresh(k), x].flatMap(f => (f.k === 'mul' ? f.factors : [f]))))), label: `${toText(k)} into every entry` };
    }
    return null;
  }
  if (n.k === 'frac' && isMatrix(n.num)) {
    const a = entries(n.num);
    return a && { node: each(a, n.num, x => T(frac(x, cloneFresh(n.den)))), label: 'every entry divided' };
  }
  if (n.k === 'neg' && isMatrix(n.arg)) {
    const a = entries(n.arg);
    return a && { node: each(a, n.arg, x => T(negate(x))), label: 'the minus into every entry' };
  }
  if (n.k === 'add' && isMatrix(n)) {
    const ts = n.terms.map(t => ({ t, a: entries(t.k === 'neg' ? t.arg : t), minus: t.k === 'neg' })).filter(x => x.a);
    if (ts.length < 2) return null;
    const [r, c] = [ts[0].a!.length, ts[0].a![0].length];
    if (ts.some(x => x.a!.length !== r || x.a![0].length !== c)) return { error: `Only matrices of the same size add: these are ${ts.map(x => `${x.a!.length} × ${x.a![0].length}`).join(' and ')}.` };
    const sum = mat(ts[0].a!.map((row, i) => row.map((_, j) => T(add(ts.map(x => (x.minus ? negate(x.a![i][j]) : x.a![i][j])))))));
    const rest = n.terms.filter(t => !ts.some(x => x.t === t));
    return { node: rest.length ? { ...n, terms: [sum, ...rest] } : sum, label: 'entry by entry' };
  }
  return null;
}

export const identity = (n: number): Mat => mat(Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => num(i === j ? 1 : 0))));

// what s does to matrices: every sum, multiple, product, power, transpose and determinant that can be
// worked out is, innermost first (simplify walks the tree and asks here at each matrix)
MATRIX.step = (n, h) => {
  if (n.k === 'mat') return null;
  if (n.k === 'fn') return n.arg.k !== 'mat' ? null : n.name === 'det' ? detValue(n.arg) : trace(n.arg);
  const r = matrixStep(n, true);
  if (!r || 'error' in r) return null;
  // every number goes where it ends up: row i of the first and column j of the second meet at (i, j)
  if (n.k === 'mul') {
    const ms = n.factors.filter(f => isMatrix(f) || isVector(f)), i = pair(ms);
    const out = r.node.k === 'mat' ? r.node : r.node.k === 'mul' ? r.node.factors.find((f): f is Mat => f.k === 'mat' && !n.factors.includes(f)) : undefined;
    const A = i >= 0 ? entries(ms[i]) : null, B = i >= 0 ? entries(ms[i + 1]) : null;
    if (A && B && out && out.rows.length === A.length && A.length * B[0].length <= 16) out.rows.forEach((row, p) => row.items.forEach((x, q) => { A[p].forEach(a => h.flights.push({ from: a.id, to: x.id })); B.forEach(b => h.flights.push({ from: b[q].id, to: x.id })); }));
  }
  return r.node;
};

export const trace = (M: Mat): Node | null => (M.rows.length === M.rows[0].items.length ? tidyEntry(add(M.rows.map((r, i) => cloneFresh(r.items[i])))) : null);

/* ---------- determinants ---------- */

const minor = (M: Mat, i: number, j: number): Mat => mat(M.rows.filter((_, r) => r !== i).map(r => r.items.filter((_, c) => c !== j).map(cloneFresh)));

/** ad − bc, its letters taken from where they stand */
export function det2(M: Mat): Node {
  const [[a, b], [c, d]] = M.rows.map(r => r.items);
  return add([mul([cloneFresh(a), cloneFresh(d)].flatMap(flat1)), negate(mul([cloneFresh(b), cloneFresh(c)].flatMap(flat1)))]);
}
const flat1 = (f: Node): Node[] => (f.k === 'mul' ? f.factors : [f]);

/** the determinant along a row or a column: each entry with its sign, times what is left without its row and column */
export function cofactors(M: Mat, line: { row?: number; col?: number }): Node {
  const n = M.rows.length;
  const terms: Node[] = [];
  for (let k = 0; k < n; k++) {
    const i = line.row ?? k, j = line.col ?? k, a = M.rows[i].items[j];
    if (isZero(a)) continue;
    const t = mul([...flat1(cloneFresh(a)), fn('det', minor(M, i, j))]);
    terms.push((i + j) % 2 ? negate(t) : t);
  }
  return terms.length === 0 ? num(0) : terms.length === 1 ? terms[0] : add(terms);
}
/** the row or column with the most zeros (the first row when it is a draw) */
export function easiestLine(M: Mat): { row?: number; col?: number } {
  const n = M.rows.length;
  let best: { row?: number; col?: number } = { row: 0 }, top = -1;
  for (let k = 0; k < n; k++) {
    const r = M.rows[k].items.filter(isZero).length, c = M.rows.filter(q => isZero(q.items[k])).length;
    if (r > top) { top = r; best = { row: k }; }
    if (c > top) { top = c; best = { col: k }; }
  }
  return best;
}
export const isTriangular = (M: Mat) => { const n = M.rows.length; const low = M.rows.every((r, i) => r.items.every((x, j) => j >= i || isZero(x))), up = M.rows.every((r, i) => r.items.every((x, j) => j <= i || isZero(x))); return n > 1 && (low || up); };

/** the determinant worked out: exact numbers any size, letters up to 4 × 4 */
export function detValue(M: Mat): Node | null {
  const n = M.rows.length;
  if (n !== M.rows[0].items.length) return null;
  if (n === 1) return M.rows[0].items[0];
  if (n === 2) return ordered(tidyEntry(det2(M)));
  if (n > (symbols(M).length ? 4 : 7)) return null;
  const line = easiestLine(M);
  const terms: Node[] = [];
  for (let k = 0; k < n; k++) {
    const i = line.row ?? k, j = line.col ?? k, a = M.rows[i].items[j];
    if (isZero(a)) continue;
    const d = detValue(minor(M, i, j));
    if (!d) return null;
    const t = tidyEntry(mul([cloneFresh(a), d]));
    terms.push((i + j) % 2 ? negate(t) : t);
  }
  if (!terms.length) return num(0);
  const out = tidyEntry(add(terms));
  return ordered(out);
}

/** λ² − 4λ + 3: a polynomial in one letter, highest power first */
const ordered = (n: Node): Node => (symbols(n).length === 1 ? standardOrder(n) ?? n : n);

/** a determinant by rows: steps to a triangle, then the diagonal multiplied */
export function detSteps(e: Eq, sel: string | null = null): Checked[] | { error: string } {
  const at = matAt(e, sel);
  if (!at) return { error: 'Aim at a determinant.' };
  const out: Checked[] = [];
  let cur = e;
  const [n, cols] = shape(at.M);
  if (n !== cols) return { error: `Only a square matrix has a determinant: this one is ${n} × ${cols}.` };
  const push = (r: CheckedResult) => { if (isErr(r)) return false; out.push(r); cur = r.eq; return true; };
  for (let k = 0; k < 20 && n > 2; k++) {
    const M = find(cur, at.M.id) as Mat;
    if (isTriangular(M)) break;
    const ops = nextOps(M, n, true);
    if (!ops || !push(checked(cur, rowOps(cur, M, ops)))) break;
  }
  const M = find(cur, at.M.id) as Mat, D = findPath(cur, M.id)!.at(-2)!;
  const done = isTriangular(M) ? { node: diagonal(M), label: 'a triangle: multiply the diagonal' } : n === 2 ? { node: det2(M), label: 'ad − bc' } : { node: cofactors(M, easiestLine(M)), label: 'by minors' };
  push(checked(cur, { eq: replace(cur, D.id, done.node), label: done.label, hints: newHints(), factor: () => 1, select: null }));
  return out;
}
export const diagonal = (M: Mat): Node => mul(M.rows.flatMap((r, i) => flat1(cloneFresh(r.items[i]))));

/* ---------- inverses ---------- */

/** A⁻¹: for 2 × 2 the swap-and-sign formula over the determinant, else worked out by elimination */
export function inverseOf(A: Node): { node: Node; label: string } | { error: string } {
  const a = entries(A);
  if (!a) return { error: 'Write the matrix out first.' };
  const n = a.length;
  if (n !== a[0].length) return { error: `Only a square matrix can have an inverse: this one is ${n} × ${a[0].length}.` };
  const M = A.k === 'mat' ? A : mat(a.map(r => r.map(cloneFresh)));
  if (n <= 4 || !symbols(M).length) { const d = detValue(M); if (d && isZero(d)) return { error: 'Its determinant is 0, so it has no inverse.' }; }
  if (n === 2) {
    const [[p, q], [r, s]] = a, d = detValue(M)!;
    const adj = mat([[cloneFresh(s), negate(cloneFresh(q))], [negate(cloneFresh(r)), cloneFresh(p)]]);
    // a determinant of ±1 leaves no fraction to write in front
    if (Math.abs(value(d)) === 1) return { node: value(d) === 1 ? adj : each(entries(adj)!, adj, x => tidyEntry(negate(x))), label: 'swap the diagonal, turn the other signs' };
    return { node: isNeg(d) ? neg(mul([frac(num(1), absOf(d)), adj])) : mul([frac(num(1), d), adj]), label: 'swap the diagonal, turn the other signs, over the determinant' };
  }
  const steps = inverseSteps(eq(pow(M, num(-1)), num(0), 'expr'));
  if (isErr(steps as never) || !Array.isArray(steps)) return { error: (steps as { error: string }).error };
  return { node: cloneFresh(steps[steps.length - 1].eq.lhs), label: 'by row reduction' };
}

/** A⁻¹ by rows: [A | I] reduced to [I | A⁻¹] */
export function inverseSteps(e: Eq): Checked[] | { error: string } {
  if (relOf(e) !== 'expr' || e.lhs.k !== 'pow' || e.lhs.base.k !== 'mat' || value(e.lhs.exp) !== -1) return { error: 'This needs the inverse of a matrix by itself, like [1 2; 3 4]^-1.' };
  const A = e.lhs.base, [n, cols] = shape(A);
  if (n !== cols) return { error: `Only a square matrix can have an inverse: this one is ${n} × ${cols}.` };
  const I = identity(n);
  const M = mat(A.rows.map((r, i) => ({ ...r, items: [...r.items, ...I.rows[i].items] })), { bar: n });
  const truth = (env: Env) => matrixValue(e.lhs, env);
  const first = checked(e, {
    eq: eq(M, num(0), 'expr'), label: 'beside the identity', hints: newHints(), factor: () => 1, select: null, rule: 'inverse by rows',
    check: env => { const V = matrixValue(A, env), W = matrixValue(M, env); return !V || !W ? [[NaN, NaN]] : W.flatMap((r, i) => r.map((x, j) => [x, j < n ? V[i][j] : i === j - n ? 1 : 0] as [number, number])); },
  });
  if (isErr(first)) return first;
  const out: Checked[] = [first];
  let cur = first.eq;
  for (let k = 0; k < 40; k++) {
    const N = cur.lhs as Mat, ops = nextOps(N, n, false);
    if (!ops) break;
    const r = checked(cur, rowOps(cur, N, ops));
    if (isErr(r)) return r;
    out.push(r); cur = r.eq;
  }
  const N = cur.lhs as Mat;
  if (!N.rows.every((r, i) => r.items.slice(0, n).every((x, j) => value(x) === (i === j ? 1 : 0)))) return { error: 'Its rows are not independent (a row reduces to 0), so it has no inverse.' };
  const B = mat(N.rows.map(r => ({ ...r, items: r.items.slice(n) })));
  const last = checked(cur, {
    eq: eq(B, num(0), 'expr'), label: 'the inverse is on the right', hints: newHints(), factor: () => 1, select: null, rule: 'inverse by rows',
    check: env => { const V = truth(env), W = matrixValue(B, env); return !V || !W ? [[NaN, NaN]] : W.flatMap((r, i) => r.map((x, j) => [x, V[i][j]] as [number, number])); },
  });
  if (isErr(last)) return last;
  return [...out, last];
}

/* ---------- what Tab and d offer ---------- */

export interface MatrixForm { name: string; chord: string; next: Eq; select?: string | null; becomes?: '=' | 'expr'; check?: (env: Env) => [number, number][] }
/** the piece of e the aim is on (a lone expression counts as aimed) */
const pieceAt = (e: Eq, sel: string | null): Node | null => (sel && sel !== 'eq' ? find(e, sel) : relOf(e) === 'expr' ? e.lhs : null);

/** d on matrices: one thing multiplied out or added, its numbers still showing */
export function openUp(e: Eq, sel: string | null): MoveResult | null {
  // aimed at an entry or a row: the matrix they are in, with what multiplies it
  const path = sel && sel !== 'eq' ? findPath(e, sel) ?? [] : [];
  const tried: Node[] = path.length ? [path[path.length - 1], ...[...path].reverse().slice(1).filter(n => n.k !== 'eq' && (isMatrix(n) || (n.k === 'fn' && (n.name === 'det' || n.name === 'tr')) || (n.k === 'mul' && n.factors.some(isMatrix))))] : relOf(e) === 'expr' ? [e.lhs] : [e.lhs, e.rhs];
  let why: { error: string } | null = null;
  for (const n of tried) {
    if (n.k === 'row' || n.k === 'mat') continue;
    const d = opened(n);
    if (d && !('error' in d)) return { eq: replace(e, n.id, d.node), label: d.label, hints: newHints(), factor: () => 1, select: sel ? d.at : null, rule: 'matrix' };
    if (d) why ??= d;
  }
  return why;
}
function opened(n: Node): { node: Node; label: string; at: string } | { error: string } | null {
  if (n.k === 'fn' && n.name === 'det' && n.arg.k === 'mat') {
    const M = n.arg, [r, c] = shape(M);
    if (r !== c) return { error: `Only a square matrix has a determinant: this one is ${r} × ${c}.` };
    const node = r === 1 ? M.rows[0].items[0] : isTriangular(M) && r > 2 ? diagonal(M) : r === 2 ? det2(M) : cofactors(M, easiestLine(M));
    return { node, label: r === 2 ? 'ad − bc' : isTriangular(M) ? 'a triangle: multiply the diagonal' : lineLabel(easiestLine(M)), at: node.id };
  }
  if (n.k === 'fn' && n.name === 'tr' && n.arg.k === 'mat') { const M = n.arg; if (M.rows.length !== M.rows[0].items.length) return { error: 'Only a square matrix has a trace.' }; const node = add(M.rows.map((r, i) => cloneFresh(r.items[i]))); return { node, label: 'add the diagonal', at: node.id }; }
  for (const c of n.k === 'mat' || n.k === 'row' ? [] : kids(n)) { const r = opened(c); if (r) return 'error' in r ? r : { ...r, node: replace(n, c.id, r.node) }; }
  const r = matrixStep(n, false);
  return r && !('error' in r) ? { ...r, at: r.node.id } : r;
}
const lineLabel = (l: { row?: number; col?: number }) => (l.row !== undefined ? `by minors along row ${l.row + 1}` : `by minors down column ${l.col! + 1}`);

/** the shared number of every entry in front: [2 4; 6 8] = 2[1 2; 3 4] */
function commonOut(M: Mat): Node | null {
  const xs = M.rows.flatMap(r => r.items), vs = xs.map(value);
  const dens = xs.map(x => (x.k === 'frac' && x.den.k === 'num' ? x.den.v : x.k === 'neg' && x.arg.k === 'frac' && x.arg.den.k === 'num' ? x.arg.den.v : 1));
  if (vs.some(v => !Number.isFinite(v))) return null;
  const D = dens.reduce((a, b) => (a * b) / (gcd(a, b) || 1), 1), ws = vs.map(v => Math.round(v * D));
  if (vs.some((v, i) => Math.abs(v * D - ws[i]) > 1e-9)) return null;
  const g = ws.reduce((a, b) => gcd(a, b), 0);
  if (!g || (g === 1 && D === 1)) return null;
  const k = D === 1 ? num(g) : simplify(frac(num(g), num(D)), newHints());
  if (same(k, 1)) return null;
  let q = 0;
  return mul([k, mat(M.rows.map(r => r.items.map(() => num(ws[q++] / g))), { bar: M.bar, vars: M.vars })]);
}

export function matrixForms(e: Eq, sel: string | null): MatrixForm[] {
  const out: MatrixForm[] = [];
  const at = pieceAt(e, sel);
  const put = (n: Node, name: string, chord: string, node: Node | null) => { if (node && key(node) !== key(n)) out.push({ name, chord, next: replace(e, n.id, node), select: sel ? node.id : null }); };
  const d = openUp(e, sel);
  if (d && !isErr(d)) out.push({ name: d.label, chord: 'd', next: d.eq, select: d.select });
  // the matrix aimed at, or the one the aim is inside
  const path = sel && sel !== 'eq' ? findPath(e, sel) ?? [] : at ? [at] : [];
  const D = [...path].reverse().find(n => n.k === 'fn' && n.name === 'det') as Extract<Node, { k: 'fn' }> | undefined;
  if (D?.arg.k === 'mat' && D.arg.rows.length > 2 && D.arg.rows.length === D.arg.rows[0].items.length) {
    // along the row aimed at, when that isn't the easiest one already
    const spot = matAt(e, sel), L = easiestLine(D.arg);
    if (spot?.i != null && L.row !== spot.i) put(D, lineLabel({ row: spot.i }), 'r', cofactors(D.arg, { row: spot.i }));
    else if (L.row !== 0) put(D, lineLabel({ row: 0 }), 'r', cofactors(D.arg, { row: 0 }));
  }
  const M = [...path].reverse().find((n): n is Mat => n.k === 'mat');
  if (M) put(M, 'a number out in front', 'f', commonOut(M));
  // rules that hold for any matrices, written out or named
  for (const n of path) {
    if (isTransposed(n) && n.k === 'pow') {
      const b = n.base, T = (x: Node) => (isTransposed(x) && x.k === 'pow' ? x.base : pow(x, sym('T')));
      if (b.k === 'mul') { const s = b.factors.filter(f => !isMatrix(f)), ms = b.factors.filter(isMatrix); if (ms.length > 1) put(n, '(AB)ᵀ = BᵀAᵀ', 't', mul([...s, ...[...ms].reverse().map(T)])); }
      if (b.k === 'add') put(n, '(A + B)ᵀ = Aᵀ + Bᵀ', 't', add(b.terms.map(x => (x.k === 'neg' ? neg(T(x.arg)) : T(x)))));
      if (isTransposed(b) && b.k === 'pow') put(n, '(Aᵀ)ᵀ = A', 't', b.base);
    }
    if (n.k === 'pow' && value(n.exp) === -1 && n.base.k === 'mul' && isMatrix(n.base)) {
      const ms = n.base.factors.filter(isMatrix), s = n.base.factors.filter(f => !isMatrix(f));
      if (ms.length > 1) put(n, '(AB)⁻¹ = B⁻¹A⁻¹', 't', mul([...s.map(x => frac(num(1), x)), ...[...ms].reverse().map(x => pow(x, num(-1)))]));
    }
    if (n.k === 'fn' && n.name === 'det' && isMatrix(n.arg)) {
      const a = n.arg;
      if (a.k === 'mul') {
        const ms = a.factors.filter(isMatrix), s = a.factors.filter(f => !isMatrix(f)), V = matrixValue(a, Object.fromEntries(symbols(a).map((v, i) => [v, 1.3 + i])));
        put(n, s.length ? 'det(kA) = kⁿ det A' : 'det(AB) = det A det B', 't', mul([...s.map(x => pow(x, num(V?.length ?? 2))), ...ms.map(x => fn('det', x))]));
      }
      if (a.k === 'pow') put(n, isTransposed(a) ? 'det Aᵀ = det A' : 'det Aⁿ = (det A)ⁿ', 't', isTransposed(a) ? fn('det', a.base) : value(a.exp) === -1 ? frac(num(1), fn('det', a.base)) : pow(fn('det', a.base), a.exp));
    }
  }
  const A = augment(e);
  if (!isErr(A)) out.push({ name: 'as an augmented matrix', chord: 'm', next: A.eq, becomes: 'expr', check: A.check });
  if (relOf(e) === 'expr' && e.lhs.k === 'mat' && e.lhs.bar) { const w = asProduct(e.lhs); if (w) out.push({ name: 'as A x = b', chord: 'm', next: w.eq, becomes: '=', check: w.check }); }
  return out;
}

/** [A | b] written as A x = b, with the letters over its columns (or x, y, z) */
function asProduct(M: Mat): { eq: Eq; check: (env: Env) => [number, number][] } | null {
  const k = M.bar!, [, cols] = shape(M);
  if (cols - k !== 1) return null;
  const A = mat(M.rows.map(r => ({ ...r, items: r.items.slice(0, k) }))), b = vec(M.rows.map(r => r.items[k]));
  const next = eq(mul([A, vec(columnNames(M, k).map(v => sym(v)))]), b);
  return { eq: next, check: env => { const W = matrixValue(M, env), a = matrixValue(A, env), c = matrixValue(b, env); return !W || !a || !c ? [[NaN, NaN]] : W.flatMap((r, i) => r.map((x, j) => [x, j < k ? a[i][j] : c[i][0]] as [number, number])); } };
}

/* ---------- eigenvalues, rank ---------- */

/** det(A − λI) = 0 for a square matrix, the equation its eigenvalues solve */
export function characteristic(A: Mat): Eq | { error: string } {
  const [n, m] = shape(A);
  if (n !== m) return { error: `Only a square matrix has eigenvalues: this one is ${n} × ${m}.` };
  const l = ['λ', 'μ', 't', 's'].find(v => !symbols(A).includes(v))!;
  return eq(fn('det', mat(A.rows.map((r, i) => r.items.map((x, j) => { const c = cloneFresh(x); return i !== j ? c : isZero(c) ? neg(sym(l)) : add([...(c.k === 'add' ? c.terms : [c]), neg(sym(l))]); })))), num(0));
}
/** (A − λI)v = 0 for one eigenvalue, as an augmented matrix ready to reduce */
export function eigenSystem(A: Mat, l: Node): Eq | { error: string } {
  const B = mat(A.rows.map((r, i) => r.items.map((x, j) => (i === j ? tidyEntry(add([cloneFresh(x), neg(cloneFresh(l))])) : cloneFresh(x))))), d = detValue(B);
  if (d && !isZero(d)) return { error: `${toText(l)} is not an eigenvalue: det(A − λI) is ${toText(d)} there, not 0.` };
  return eq(mat(B.rows.map(r => [...r.items, num(0)]), { bar: B.rows.length }), num(0), 'expr');
}

/** A − 3I, A + 2I, A − I, A: A less λ of the identity, as one writes it */
export const lessI = (l: Node): string => { const t = toText(l), back = t.startsWith('−') ? t.slice(1) : null; return t === '0' ? 'A' : back === null ? `A − ${t === '1' ? '' : t}I` : `A + ${back === '1' ? '' : back}I`; };

/** the eigenvectors a solved (A − λI)v = 0 says, ⟨x, y⟩ = ⟨−t, t⟩: one for each free letter, the others 0 */
export function eigenvectorsSaid(e: Eq): Node[][] {
  if (relOf(e) !== '=' || e.lhs.k !== 'vec' || e.rhs.k !== 'vec' || !e.lhs.items.every(x => x.k === 'sym')) return [];
  const own = symbols(e.lhs), free = symbols(e.rhs), { items } = e.rhs;
  return free.some(v => own.includes(v)) ? [] : free.map(t => items.map(x => tidyEntry(free.reduce((n, v) => substitute(n, v, num(v === t ? 1 : 0)), cloneFresh(x)))));
}
/** A = P D P⁻¹: the eigenvectors as columns, their eigenvalues down the diagonal in the same order. Null
 *  until there are as many independent ones as A has columns */
export function diagonalised(A: Mat, found: { l: Node; v: Node[] }[]): Eq | null {
  const n = A.rows.length;
  if (found.length !== n || found.some(f => f.v.length !== n)) return null;
  const P = mat(A.rows.map((_, i) => found.map(f => cloneFresh(f.v[i])))), D = mat(A.rows.map((_, i) => found.map((f, j) => (i === j ? cloneFresh(f.l) : num(0))))), d = detValue(P);
  return !d || isZero(d) ? null : eq(cloneFresh(A), mul([P, D, pow(cloneFresh(P), num(-1))]));
}

/** how many rows are left once it is reduced */
export function rankOf(M: Mat): number {
  let cur: Mat = M;
  for (let k = 0; k < 40; k++) { const ops = nextOps(cur, shape(cur)[1], true); if (!ops) break; for (const op of ops) cur = { ...cur, rows: operate(cur.rows, op, newHints()) }; }
  return leads(cur).filter(l => l >= 0).length;
}

/* ---------- A X = B solved with an inverse: a matrix crosses the = on the side it stands ---------- */

/** M X = B → X = M⁻¹ B, and X M = B → X = B M⁻¹ */
export function acrossInverse(e: Eq, sel: string | null): MoveResult | null {
  if (!sel || relOf(e) !== '=') return null;
  const n = find(e, sel);
  if (!n || !isMatrix(n)) return null;
  for (const s of ['lhs', 'rhs'] as const) {
    const P = e[s];
    if (P.k !== 'mul' || !P.factors.includes(n)) continue;
    const ms = P.factors.filter(f => isMatrix(f) || isVector(f) || symbols(f).length), k = P.factors.indexOf(n);
    const first = ms[0] === n && P.factors.slice(k + 1).length > 0, last = !first && ms[ms.length - 1] === n;
    if (!first && !last) return { error: 'It stands between two others. Only the matrix on an end of a product can cross the =.' };
    const inv = n.k === 'pow' && value(n.exp) === -1 ? n.base : pow(n, num(-1));
    const rest = P.factors.filter(f => f !== n), mine = rest.length === 1 ? rest[0] : { ...P, factors: rest };
    const o = e[s === 'lhs' ? 'rhs' : 'lhs'];
    const os = o.k === 'mul' ? o.factors : [o];
    const theirs = mul(first ? [inv, ...os] : [...os, inv]);
    const next = s === 'lhs' ? eq(mine, theirs) : eq(theirs, mine);
    return {
      eq: next, label: `× ${toText(n.k === 'mat' ? sym('A') : n)}⁻¹ on the ${first ? 'left' : 'right'}`, focus: n.id, select: inv.id, hints: newHints(), factor: () => 1, conditions: [], rule: 'inverse',
      // n times the new other side is the old other side, and the matrix does have an inverse
      check: env => { const a = matrixValue(mul(first ? [n, theirs] : [theirs, n]), env), b = matrixValue(o, env); return !a || !b || a.length !== b.length || a[0].length !== b[0].length ? [[NaN, NaN]] : a.flatMap((r, i) => r.map((x, j) => [x, b[i][j]] as [number, number])); },
      ifRefused: 'This matrix has no inverse (its determinant is 0), so it can’t be divided away. Reduce the system by rows instead (e).',
    };
  }
  return null;
}
