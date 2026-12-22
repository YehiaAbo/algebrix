// Matrices: reading and writing them every way people type them, row operations and the chains made
// of them, checked against an independent row reduction with exact fractions.
import { describe, expect, it } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import '../src/engine/calculus';
import { parseEquation as P } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { toLatex, latexToText } from '../src/engine/latex';
import { Eq, Mat, Node, evaluate, find, key, matrixValue, num } from '../src/engine/ast';
import { simplify, newHints } from '../src/engine/simplify';
import { Checked, checked, isErr } from '../src/engine/moves';
import * as X from '../src/engine/matrix';

const M = (s: string) => P(s, true);
const entry = (e: Eq, i: number, j: number) => { const at = X.matAt(e, null)!; return at.M.rows[i].items[j].id; };
const rowId = (e: Eq, i: number) => X.matAt(e, null)!.M.rows[i].id;
const labels = (r: Checked[] | { error: string }) => { if ('error' in r) throw new Error(r.error); return r.map(s => s.label); };
const last = (r: Checked[] | { error: string }) => { if ('error' in r) throw new Error(r.error); return r[r.length - 1]; };
const worked = (s: string) => toText(simplify(M(s).lhs, newHints()));
const ok = (e: Eq, r: ReturnType<typeof X.clearEntry>) => { const c = checked(e, r); if (isErr(c)) throw new Error(c.error); return c; };

describe('reading and writing', () => {
  const same: [string, string][] = [
    ['[1 2; 3 4]', '[1, 2; 3, 4]'], ['[1, 2; 3, 4]', '[1, 2; 3, 4]'], ['[[1,2],[3,4]]', '[1, 2; 3, 4]'],
    ['[1 2 | 3; 4 5 | 6]', '[1, 2 ¦ 3; 4, 5 ¦ 6]'], ['[1 -2 3]', '[1, −2, 3;]'], ['[x - 1 2; 3 4]', '[x − 1, 2; 3, 4]'],
    ['[1; 2; 3]', '[1; 2; 3]'], ['[1, 2]', '⟨1, 2⟩'], ['[x + 1]', 'x + 1'], ['[1 2;3 4]^T', '[1, 2; 3, 4]^T'],
    ['|[1 2;3 4]|', 'det[1, 2; 3, 4]'], ['det([1 2;3 4] - λ I)', 'det([1, 2; 3, 4] − λ[1, 0; 0, 1])'],
    ['[1/2 sin(x); ln x 4]', '[1/2, sin(x); ln(x), 4]'], ['[|x| 2; 3 4]', '[|x|, 2; 3, 4]'], ['3[1 2;3 4] + I', '3[1, 2; 3, 4] + [1, 0; 0, 1]'],
    ['\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '[1, 2; 3, 4]'], ['\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}', 'det[a, b; c, d]'],
  ];
  for (const [s, t] of same) it(s, () => {
    const e = M(s.includes('\\') ? latexToText(s) : s);
    expect(toText(e)).toBe(t);
    expect(key(M(toText(e, true)))).toBe(key(e));
    expect(key(M(latexToText(toLatex(e))))).toBe(key(e));
  });
  it('says which row is short', () => expect(() => M('[1 2; 3]')).toThrow(/Row 2 has 1 entry and row 1 has 2/));
});

describe('row operations by hand', () => {
  it('0 on an entry clears it with the row that fits, and the aim stays on it', () => {
    const e = M('[1 2 | 5; 3 4 | 6]'), id = entry(e, 1, 0), r = ok(e, X.clearEntry(e, id));
    expect([r.label, toText(r.eq), r.select]).toEqual(['R₂ − 3R₁', '[1, 2 ¦ 5; 0, −2 ¦ −9]', id]);
    expect(r.hints.flights).toHaveLength(3);
  });
  it('says what it would add before you do it', () => { const e = M('[1 2; -3 4]'); expect(X.clearingText(e, entry(e, 1, 0))).toBe('+3R1'); });
  it('a typed operation: any multiples of other rows', () => {
    const e = M('[1 2; 3 4; 5 6]'), r = ok(e, X.typedRowOp(e, rowId(e, 2), '-', P(X.rowText('2R1 + r2'), true).lhs));
    expect(toText(r.eq)).toBe('[1, 2; 3, 4; 0, −2]');
  });
  it('× and ÷ on a row', () => {
    const e = M('[2 4; 3 5]');
    expect(toText(ok(e, X.typedRowOp(e, rowId(e, 0), '/', num(2))).eq)).toBe('[1, 2; 3, 5]');
    expect(checked(e, X.typedRowOp(e, rowId(e, 0), '*', num(0)))).toMatchObject({ error: expect.stringMatching(/isn’t a row operation/) });
  });
  it('refuses what would not be a row operation, saying why', () => {
    const e = M('[1 2; 3 4]');
    expect(X.typedRowOp(e, rowId(e, 0), '+', num(3))).toMatchObject({ error: expect.stringMatching(/Say which row/) });
    expect(X.typedRowOp(e, rowId(e, 0), '+', P(X.rowText('3R1'), true).lhs)).toMatchObject({ error: expect.stringMatching(/is this row/) });
    const s = M('[1 2; 3 4] + [1 0; 0 1]');
    expect(X.clearEntry(s, (s.lhs as { terms: Mat[] }).terms[0].rows[1].items[0].id)).toMatchObject({ error: expect.stringMatching(/not the value/) });
  });
  it('swap past the row above; a swap turns the sign of a determinant', () => {
    const e = M('det[1 2; 3 4]'), id = entry(e, 1, 0), r = ok(e, X.swapRow(e, id, -1)!);
    expect(toText(r.eq)).toBe('−det[3, 4; 1, 2]');
    expect(toText(ok(r.eq, X.swapRow(r.eq, id, 1)!).eq)).toBe('det[1, 2; 3, 4]');
  });
  it('a factor of a row comes out of a determinant', () => {
    const e = M('det[2 4; 3 5]');
    expect(toText(ok(e, X.typedRowOp(e, rowId(e, 0), '/', num(2))).eq)).toBe('2 det[1, 2; 3, 5]');
  });
  it('both sides of A x = b move together', () => {
    const e = M('[1 2; 3 4]⟨x, y⟩ = ⟨5, 6⟩');
    expect(toText(ok(e, X.clearEntry(e, entry(e, 1, 0))).eq)).toBe('[1, 2; 0, −2]⟨x, y⟩ = ⟨5, −9⟩');
  });
});

describe('all the way', () => {
  const systems: [string, string | RegExp][] = [
    ['[1 2 | 5; 3 4 | 6]', 'x = −4, y = 9/2'],
    ['[2 1 -1 | 8; -3 -1 2 | -11; -2 1 2 | -3]', 'x = 2, y = 3, z = −1'],
    ['[1 2 3 | 4; 2 4 6 | 8; 1 1 1 | 1]', 'x = −2 + t, y = 3 − 2t, z = t'],
    ['[1 1 | 2; 1 1 | 3]', 'no solution: row 2 says 0 = 1'],
    ['[1 a | 1; a 1 | 1]', 'x = 1/(a + 1), y = 1/(a + 1)'],
    ['[1 2 1 0 | 3; 2 4 0 6 | 4; 1 2 0 3 | 2]', 'x_1 = 2 − 2s − 3t, x_2 = s, x_3 = 1 + 3t, x_4 = t'],
  ];
  for (const [s, want] of systems) it(s, () => expect(last(X.reduceAll(M(s))).answer).toBe(want));
  it('does a whole column in one step, and avoids fractions while it can', () => {
    expect(labels(X.reduceAll(M('[2 1 -1 | 8; -3 -1 2 | -11; -2 1 2 | -3]')))).toEqual(['R₁ + R₂', '−R₁', 'R₂ + 3R₁, R₃ + 2R₁', '−R₂', 'R₃ − R₂', '−R₃', 'R₁ + R₃, R₂ − R₃', 'read the answer']);
  });
  it('equations become a matrix with their letters over the columns', () => {
    const r = X.asMatrix([P('x + 2y - z = 4'), P('2x = y + 1'), P('z - x = 3k')]);
    if ('error' in r) throw new Error(r.error);
    expect([toText(r.eq), r.vars]).toEqual(['[1, 2, −1 ¦ 4; 2, −1, 0 ¦ 1; −1, 0, 1 ¦ 3k]', ['x', 'y', 'z']]);
    expect(X.asMatrix([P('x y = 1'), P('x + y = 2')])).toHaveProperty('error');
  });
  it('A x = b beside its column', () => { const e = M('[1 2;3 4]⟨x, y⟩ = ⟨5, 6⟩'); expect(toText(ok(e, X.augment(e)).eq)).toBe('[1, 2 ¦ 5; 3, 4 ¦ 6]'); });
  it('an inverse beside the identity, and none for a singular matrix', () => {
    const e = M('[1 2; 3 5]^-1'), r = X.inverseSteps(e);
    expect(labels(r)).toEqual(['beside the identity', 'R₂ − 3R₁', '−R₂', 'R₁ − 2R₂', 'the inverse is on the right']);
    expect(toText(last(r).eq)).toBe('[−5, 2; 3, −1]');
    expect(X.inverseSteps(M('[1 2; 2 4]^-1'))).toMatchObject({ error: expect.stringMatching(/no inverse/) });
  });
  it('determinants by rows', () => {
    const r = X.detSteps(M('det[1 1 1; a b c; a^2 b^2 c^2]'));
    expect(toText(last(r).eq)).toBe('(b − a)(a − c)(b − c)');
    expect(worked('det[1 2 3 4;2 3 4 1;3 4 1 2;4 1 2 3]')).toBe('160');
  });
  it('eigenvectors: (A − λI)v = 0 for a value that is one, what its answer says, and A = P D P⁻¹', () => {
    const A = M('[2 1;1 2]').lhs as Mat, sys = (l: string) => { const e = X.eigenSystem(A, M(l).lhs); return 'error' in e ? e.error : toText(e); };
    expect(sys('3')).toBe('[−1, 1 ¦ 0; 1, −1 ¦ 0]');
    expect(sys('2')).toMatch(/not an eigenvalue/);
    const said = (s: string) => X.eigenvectorsSaid(M(s)).map(v => v.map(x => toText(x)).join());
    expect(said('<x,y> = <-t,t>')).toEqual(['−1,1']);
    expect(said('<x,y,z> = <s-t,s,2t>')).toEqual(['1,1,0', '−1,0,2']);
    expect(said('<x,y> = <1,2>')).toEqual([]);
    const at = (l: string, v: string) => ({ l: M(l).lhs, v: X.eigenvectorsSaid(M(v))[0] });
    expect(toText(X.diagonalised(A, [at('1', '<x,y> = <-t,t>'), at('3', '<x,y> = <t,t>')])!)).toBe('[2, 1; 1, 2] = [−1, 1; 1, 1][1, 0; 0, 3][−1, 1; 1, 1]^(−1)');
    expect(X.diagonalised(A, [at('1', '<x,y> = <-t,t>')])).toBeNull();
    expect(X.diagonalised(A, [at('1', '<x,y> = <-t,t>'), at('1', '<x,y> = <2t,-2t>')])).toBeNull();
    expect(['3', '-2', '1', '-1', '0'].map(l => X.lessI(M(l).lhs))).toEqual(['A − 3I', 'A + 2I', 'A − I', 'A + I', 'A']);
  });
  it('eigenvalues: det(A − λI) = 0, and rank', () => {
    const c = X.characteristic(M('[2 1;1 2]').lhs as Mat) as Eq;
    expect(toText(c)).toBe('det[2 − λ, 1; 1, 2 − λ] = 0');
    expect(X.rankOf(M('[1 2 3;2 4 6;1 1 1]').lhs as Mat)).toBe(2);
  });
});

describe('products and rules', () => {
  const values: [string, string][] = [
    ['[1 2;3 4][5 6;7 8]', '[19, 22; 43, 50]'], ['[1 1;1 0]^10', '[89, 55; 55, 34]'], ['2[1 2;3 4] - [0 1;1 0]', '[2, 3; 5, 8]'],
    ['[1 2 3;4 5 6]^T', '[1, 4; 2, 5; 3, 6]'], ['[1 2 3][4;5;6]', '32'], ['tr[1 2;3 4]', '5'], ['det[a b;c d]', 'ad − bc'],
  ];
  for (const [s, t] of values) it(`${s} = ${t}`, () => expect(worked(s)).toBe(t));
  it('AB is not BA, and sizes that do not fit are left alone', () => {
    expect(worked('[1 2;3 4][0 1;0 0]')).not.toBe(worked('[0 1;0 0][1 2;3 4]'));
    expect(worked('[1 2;3 4][1 2 3]')).toBe('[1, 2; 3, 4][1, 2, 3;]');
  });
  it('m takes a matrix across as its inverse, on the side it stood', () => {
    const e = M('[1 2;3 4]x = [5;6]'), r = ok(e, X.acrossInverse(e, (e.lhs as { factors: Node[] }).factors[0].id)!);
    expect(toText(r.eq)).toBe('x = [1, 2; 3, 4]^(−1)[5; 6]');
    const s = M('[1 2;2 4]x = [5;6]');
    expect(checked(s, X.acrossInverse(s, (s.lhs as { factors: Node[] }).factors[0].id)!)).toMatchObject({ error: expect.stringMatching(/no inverse/) });
  });
  it('forms: d, a number in front, the transpose and determinant rules', () => {
    const names = (s: string) => X.matrixForms(M(s), null).map(f => `${f.name} → ${toText(f.next)}`);
    expect(names('[2 4;6 8]')).toContain('a number out in front → 2[1, 2; 3, 4]');
    expect(names('([1 2;3 4][5 6;7 8])^T')).toContain('(AB)ᵀ = BᵀAᵀ → [5, 6; 7, 8]^T[1, 2; 3, 4]^T');
    expect(names('det([1 2;3 4][5 6;7 8])')).toContain('det(AB) = det A det B → det[1, 2; 3, 4] det[5, 6; 7, 8]');
  });
});

/* ---------- against an independent reduction with exact fractions ---------- */

type Q = [bigint, bigint];
const g = (a: bigint, b: bigint): bigint => (b ? g(b, a % b) : a < 0n ? -a : a);
const q = (n: bigint, d = 1n): Q => { const k = (g(n, d) || 1n) * (d < 0n ? -1n : 1n); return [n / k, d / k]; };
const sub = (a: Q, b: Q) => q(a[0] * b[1] - b[0] * a[1], a[1] * b[1]), times = (a: Q, b: Q) => q(a[0] * b[0], a[1] * b[1]), over = (a: Q, b: Q) => q(a[0] * b[1], a[1] * b[0]);
function rref(A: number[][], cols: number): Q[][] {
  const m = A.map(r => r.map(x => q(BigInt(x))));
  let r = 0;
  for (let c = 0; c < cols && r < m.length; c++) {
    const p = m.findIndex((row, i) => i >= r && row[c][0] !== 0n);
    if (p < 0) continue;
    [m[r], m[p]] = [m[p], m[r]];
    const v = m[r][c]; m[r] = m[r].map(x => over(x, v));
    m.forEach((row, i) => { if (i !== r) { const f = row[c]; m[i] = row.map((x, j) => sub(x, times(f, m[r][j]))); } });
    r++;
  }
  return m;
}
const grid = (rows: number, cols: number) => fc.array(fc.array(fc.integer({ min: -6, max: 6 }), { minLength: cols, maxLength: cols }), { minLength: rows, maxLength: rows });
const text = (A: number[][], bar?: number) => `[${A.map(r => (bar ? `${r.slice(0, bar).join(' ')} | ${r.slice(bar).join(' ')}` : r.join(' '))).join('; ')}]`;
const steps = (r: Checked[] | { error: string }) => ('error' in r ? [] : r);

describe('random matrices', () => {
  test.prop([fc.tuple(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 2, max: 5 })).chain(([r, c]) => grid(r, c))], { numRuns: 150, seed: 20261221 })('the reduced form is the reduced form', A => {
    const e = M(text(A));
    if (e.lhs.k !== 'mat') return;
    const out = steps(X.reduceAll(e)), R = matrixValue((out.length ? out[out.length - 1].eq : e).lhs, {})!;
    rref(A, A[0].length).forEach((row, i) => row.forEach((x, j) => expect(R[i][j]).toBeCloseTo(Number(x[0]) / Number(x[1]), 8)));
  });
  test.prop([grid(3, 4)], { numRuns: 150, seed: 20261221 })('the answer read off satisfies the system it came from', A => {
    const e = M(text(A, 3)), out = X.reduceAll(e);
    const R = rref(A, 3), none = R.some(r => r.slice(0, 3).every(x => x[0] === 0n) && r[3][0] !== 0n);
    const end = steps(out)[steps(out).length - 1];
    if (none) { expect(end ? end.answer : (out as { error: string }).error).toMatch(/no solution/); return; }
    const V = end.eq.rhs as Extract<Node, { k: 'vec' }>;
    for (const env of [{ s: 1.25, t: -2, t_1: 3, t_2: 0.5, t_3: -1 }, { s: 0, t: 7, t_1: 1, t_2: 2, t_3: 4 }]) A.forEach(r => expect(r.slice(0, 3).reduce((s, x, j) => s + x * evaluate(V.items[j], env), 0)).toBeCloseTo(r[3], 7));
  });
  test.prop([fc.integer({ min: 2, max: 4 }).chain(n => grid(n, n))], { numRuns: 150, seed: 20261221 })('the determinant by rows, by minors and by numbers agree, and A A⁻¹ is the identity', A => {
    const e = M(`det${text(A)}`), v = evaluate(e.lhs, {}), out = steps(X.detSteps(e));
    expect(evaluate((out.length ? out[out.length - 1].eq : e).lhs, {})).toBeCloseTo(v, 6);
    expect(evaluate(X.detValue(X.matAt(e, null)!.M)!, {})).toBeCloseTo(v, 6);
    const inv = X.inverseOf(X.matAt(e, null)!.M);
    if (Math.abs(v) < 1e-9) { expect(inv).toHaveProperty('error'); return; }
    if ('error' in inv) throw new Error(inv.error);
    const I = matrixValue(simplify({ ...(M(`${text(A)}[1 0; 0 1]`).lhs as Extract<Node, { k: 'mul' }>), factors: [X.matAt(e, null)!.M, inv.node] }, newHints()), {})!;
    I.forEach((r, i) => r.forEach((x, j) => expect(x).toBeCloseTo(i === j ? 1 : 0, 6)));
  });
  test.prop([grid(3, 4), fc.integer({ min: 0, max: 2 }), fc.integer({ min: 0, max: 3 })], { numRuns: 150, seed: 20261221 })('0 makes the aimed entry 0 or says why it can’t', (A, i, j) => {
    const e = M(text(A)), id = entry(e, i, j), r = checked(e, X.clearEntry(e, id));
    if (isErr(r)) { expect(A[i][j] === 0 || A.every((row, k) => k === i || row[j] === 0)).toBe(true); return; }
    expect(evaluate(find(r.eq, id) as Node, {})).toBe(0);
    expect(rref(matrixValue(r.eq.lhs, {})!.map(row => row.map(x => Math.round(x * 5040 * 5040))), 4).map(String)).toEqual(rref(A, 4).map(String));
  });
});

