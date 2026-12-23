// What the page (or another equation) says, put to use on the line you are on: x + y = 7 turns x + y
// into 7 wherever it is written, and a line that only hides x + y is first written with it. How to
// write it is found by matching values, not looked up in a list of identities, so x² + y², x⁴ + y⁴ and
// x/y + y/x are all the same move. Pure.
import { CONSTS, Eq, Node, add, children, cloneFresh as fresh, find, frac, key, mul, neg, num, pow, relOf, replace, sym, symbols, walk, withChildren, evaluate } from './ast';
import { alongAt, alongIn, putPath, saidOf } from './along';
import { compile } from './compile';
import { subIn } from './general';
import { Checked, CheckedResult, checked, isErr } from './moves';
import { toText } from './print';
import { newHints } from './simplify';

/** use: the fact itself, put in. write: the line written so that the facts show in it */
export interface GivenMove { kind: 'use' | 'write'; step: Checked; /** the facts it leans on, by their place in the list */ facts: number[] }

const letters = (n: Node) => symbols(n).filter(s => !(s in CONSTS));
/** a plain number or letters under + × ^ / √ and named functions: what can be matched by value */
const plain = (n: Node) => { let ok = true, size = 0; walk(n, m => { if (++size > 160 || m.struck || !['eq', 'num', 'sym', 'neg', 'add', 'mul', 'pow', 'frac', 'sqrt', 'fn'].includes(m.k)) ok = false; }); return ok; };

/** does this say something that can be put to use: an equality about at least one letter */
export const isFact = (e: Eq) => (relOf(e) === '=' || relOf(e) === 'def') && plain(e) && letters(e).length > 0 && key(e.lhs) !== key(e.rhs);

/** the same whichever way round its terms and factors are written */
function shape(n: Node): string {
  const kids = children(n).map(shape);
  if (!kids.length) return key(n);
  if (n.k === 'add' || n.k === 'mul') kids.sort();
  return `(${n.k === 'fn' ? n.name : n.k} ${kids.join(' ')})`;
}

/* ---------- putting a fact in ---------- */

const HOLE = '▢';
/** n with every A in it (also part of a longer sum or product: xy in 2xy) as a hole; hits: the ids of
 *  the pieces each hole took */
function around(n: Node, A: Node, id: string, hits: string[][]): Node {
  if (shape(n) === id) { hits.push([n.id]); return sym(HOLE); }
  if (n.k === A.k && (n.k === 'add' || n.k === 'mul')) {
    const parts = children(n), ids = parts.map(shape), want = children(A).map(shape), used = new Set<number>(), first = new Map<number, number[]>();
    for (;;) {
      const take: number[] = [];
      for (const w of want) { const i = ids.findIndex((x, j) => x === w && !used.has(j) && !take.includes(j)); if (i >= 0) take.push(i); }
      if (take.length < want.length) break;
      first.set(Math.min(...take), take);
      take.forEach(i => used.add(i));
    }
    if (first.size) {
      const rest = parts.flatMap((p, i) => { const t = first.get(i); if (t) hits.push(t.map(j => parts[j].id)); return t ? [sym(HOLE)] : used.has(i) ? [] : [around(p, A, id, hits)]; });
      return rest.length === 1 ? rest[0] : withChildren(n, rest);
    }
  }
  const kids = children(n);
  return kids.length ? withChildren(n, kids.map(c => around(c, A, id, hits))) : n;
}

/** the ways it goes in: the longer way of saying it for the other, x + y for 7, x² + 1 for u, never 7 for x + y */
const ways = (fact: Eq): [Node, Node][] => ([[fact.lhs, fact.rhs], [fact.rhs, fact.lhs]] as [Node, Node][])
  .filter(([A, B]) => letters(A).length > 0 && !letters(A).some(s => letters(B).includes(s)) && (letters(B).length > 0 || Number.isFinite(evaluate(B, {}))));

/** where the fact is written in the aimed piece (or the line): the side that goes (A) and what comes for
 *  it (B), the line with holes for A, and the pieces each hole took. Null when it isn't there */
export function givenAt(e: Eq, sel: string | null, fact: Eq): { B: Node; A: Node; at: Node; gone: Node; hits: string[][] } | null {
  if (!isFact(fact)) return null;
  const at = (sel && sel !== 'eq' ? find(e, sel) : null) ?? e;
  for (const [A, B] of ways(fact)) {
    const hits: string[][] = [], gone = around(at, A, shape(A), hits);
    if (hits.length) return { A, B, at, gone, hits };
  }
  return null;
}

/** the fact's one side for its other, wherever it is written in the aimed piece (or the line) */
export function useGiven(e: Eq, sel: string | null, fact: Eq): CheckedResult {
  const w = givenAt(e, sel, fact);
  if (w) {
    const { A, B, at, gone, hits } = w, hints = newHints(), came: string[] = [];
    // what it stood for goes into what comes
    let k = 0;
    const filled = (n: Node): Node => {
      if (n.k === 'sym' && n.name === HOLE) { const b = fresh(B); came.push(b.id); for (const id of hits[k++] ?? []) { const was = find(at, id); if (was) walk(was, m => { hints.absorbs.set(m.id, b.id); }); } return b; }
      return children(n).length ? withChildren(n, children(n).map(filled)) : n;
    };
    const put = filled(gone), next = at === e ? put as Eq : replace(e, at.id, put) as Eq;
    const sides = (n: Node): Node[] => (n.k === 'eq' ? [n.lhs, n.rhs] : [n]);
    return checked(e, {
      eq: next, label: `given ${toText(fact)}`, rule: 'use a given', hints, factor: () => 1, select: came.length === 1 ? came[0] : null,
      // the line is the same with A in the holes, and the new one is that with B: the fact is what joins them
      check: env => sides(gone).flatMap((g, i): [number, number][] => { const v = (n: Node) => evaluate(g, { ...env, [HOLE]: evaluate(n, env) }); return [[evaluate(sides(at)[i], env), v(A)], [evaluate(sides(put)[i], env), v(B)]]; }),
    });
  }
  return { error: `${toText(fact)} is not written here.` };
}

/* ---------- writing a piece with the facts ---------- */

/** a small steady source of numbers, so the same piece always gets the same answer */
function* numbers(): Generator<number> { let s = 20261222; for (;;) { s = (s * 1103515245 + 12345) % 2147483648; yield (s / 2147483648) * 1.9 + 0.35; } }
/** the fraction this number is, when it is a simple one */
function simple(x: number): [number, number] | null {
  for (let q = 1; q <= 24; q++) { const p = Math.round(x * q); if (Math.abs(x * q - p) < 1e-6 * q) return Math.abs(p) <= 5000 ? [p, q] : null; }
  return null;
}
/** exponents of k things adding up to at most d, the lowest first */
function powers(k: number, d: number): number[][] {
  const out: number[][] = [];
  const go = (left: number, at: number[]) => { if (at.length === k) { out.push(at); return; } for (let e = 0; e <= left; e++) go(left - e, [...at, e]); };
  go(d, []);
  return out.sort((a, b) => a.reduce((s, x) => s + x, 0) - b.reduce((s, x) => s + x, 0));
}
/** c with rows·c = right, taking as few of the later columns as it can; null when there is none */
function solve(rows: number[][], right: number[]): number[] | null {
  const m = rows.map((r, i) => [...r, right[i]]), n = rows[0].length, lead: number[] = [];
  let r = 0;
  for (let c = 0; c < n && r < m.length; c++) {
    let p = r;
    for (let i = r; i < m.length; i++) if (Math.abs(m[i][c]) > Math.abs(m[p][c])) p = i;
    if (Math.abs(m[p][c]) < 1e-9) continue;
    [m[r], m[p]] = [m[p], m[r]];
    for (let i = 0; i < m.length; i++) if (i !== r) { const k = m[i][c] / m[r][c]; if (k) for (let j = c; j <= n; j++) m[i][j] -= k * m[r][j]; }
    lead.push(c); r++;
  }
  const big = Math.max(1, ...right.map(Math.abs));
  if (m.slice(r).some(row => Math.abs(row[n]) > 1e-6 * big)) return null;
  const out = new Array(n).fill(0);
  lead.forEach((c, i) => { out[c] = m[i][n] / m[i][c]; });
  return out;
}

/** P as a sum of products of these pieces, over a power of one of them if need be: x² + y² with x + y
 *  and xy is (x + y)² − 2xy, and x/y + y/x is that over xy */
export function writeWith(P: Node, pieces: Node[]): Node | null {
  const vs = [...new Set([P, ...pieces].flatMap(letters))];
  if (!vs.length || vs.length > 5 || !letters(P).length) return null;
  const f = compile(P, vs), gs = pieces.map(g => compile(g, vs)), src = numbers();
  const pts: { p: number; g: number[] }[] = [];
  for (let tries = 0; pts.length < 60 && tries < 200; tries++) {
    const x = vs.map(() => src.next().value as number), p = f(...x), g = gs.map(h => h(...x));
    if ([p, ...g].every(Number.isFinite)) pts.push({ p, g });
  }
  if (pts.length < 60) return null;
  // over nothing first, then over one of them, its square, its cube
  const unders: [number, number][] = [[0, 0], ...pieces.flatMap((_, j) => [1, 2, 3].map((q): [number, number] => [j, q]))];
  for (const [j, q] of unders) for (let d = 1; d <= (pieces.length > 2 ? 3 : 5); d++) {
    const exps = powers(pieces.length, d);
    if (exps.length > 40) break;
    const val = (e: number[], g: number[]) => e.reduce((s, x, i) => s * Math.pow(g[i], x), 1), used = pts.slice(0, exps.length + 8);
    const cs = solve(used.map(({ g }) => exps.map(e => val(e, g))), used.map(({ p, g }) => p * Math.pow(g[j], q)));
    if (!cs) continue;
    const nice = cs.map(c => (Math.abs(c) < 1e-7 ? [0, 1] as [number, number] : simple(c)));
    if (!nice.every(Boolean)) continue;
    const terms = exps.map((e, i) => ({ e, c: nice[i]! })).filter(t => t.c[0]);
    if (!terms.length || terms.length > 7) continue;
    const back = ({ g }: { g: number[] }) => terms.reduce((s, t) => s + t.c[0] / t.c[1] * val(t.e, g), 0) / Math.pow(g[j], q);
    if (pts.some(pt => Math.abs(back(pt) - pt.p) > 1e-6 * (1 + Math.abs(pt.p)))) continue;
    // every piece has to be in it: with fewer, that is another choice
    if (pieces.some((_, i) => !(q && i === j) && !terms.some(t => t.e[i]))) return null;
    const top = built(terms.sort((a, b) => b.e.reduce((s, x) => s + x, 0) - a.e.reduce((s, x) => s + x, 0)), pieces);
    return q ? frac(top, raised(pieces[j], q)) : top;
  }
  return null;
}
const raised = (g: Node, k: number): Node => (k === 1 ? fresh(g) : pow(fresh(g), num(k)));
function built(terms: { e: number[]; c: [number, number] }[], pieces: Node[]): Node {
  const made = terms.map(({ e, c: [p, q] }) => {
    // xy times 2 is 2xy, one product; a fraction in front goes under
    const fs = e.flatMap((k, i) => (k ? (k === 1 && pieces[i].k === 'mul' ? children(pieces[i]).map(fresh) : [raised(pieces[i], k)]) : []));
    const n = Math.abs(p), all = n === 1 && fs.length ? fs : [num(n), ...fs], top = all.length === 1 ? all[0] : mul(all), t = q === 1 ? top : frac(top, num(q));
    return p < 0 ? neg(t) : t;
  });
  return made.length === 1 ? made[0] : add(made);
}

/** the piece at id as something it is only because of a fact: 3 for x + 1/x, or 18 for x³ + 1/x³, once x + 1/x = 3 is
 *  said. The step, and which fact; null when none of them makes it so */
export function worthBy(e: Eq, id: string, form: Node, facts: Eq[]): { step: Checked; of: number } | null {
  const P = find(e, id);
  if (!P || !plain(P) || !plain(form)) return null;
  for (const [i, f] of facts.entries()) for (const [A, B] of isFact(f) ? ways(f) : []) {
    if (A.k === 'sym' || !letters(P).every(v => letters(A).includes(v) || letters(form).includes(v))) continue;
    const W = shape(P) === shape(A) ? P : writeWith(P, [A]), at = W && around(W, A, shape(A), []);
    if (!at || !symbols(at).includes(HOLE)) continue;
    // (the piece with A in the holes, and what is written with B there)
    const v = (n: Node, env: Record<string, number>) => evaluate(at, { ...env, [HOLE]: evaluate(n, env) }), to = { ...fresh(form), id: P.id };
    const r = checked(e, { eq: replace(e, P.id, to) as Eq, label: `${toText(form)}, since ${toText(f)}`, rule: 'use a given', hints: newHints(), factor: () => 1, select: P.id, check: env => [[evaluate(P, env), v(A, env)], [evaluate(form, env), v(B, env)]] });
    if (!isErr(r)) return { step: r, of: i };
  }
  return null;
}

/* ---------- what can be done now ---------- */

/** everything these facts can do to this line (or the piece aimed at; when they say nothing about it,
 *  the line), the most useful first */
export function givenMoves(e: Eq, facts: Eq[], sel: string | null): GivenMove[] {
  const out: GivenMove[] = [], seen = new Set([key(e)]);
  const take = (kind: GivenMove['kind'], r: CheckedResult, of: number[]) => { if (isErr(r) || seen.has(key(r.eq))) return false; seen.add(key(r.eq)); out.push({ kind, step: r, facts: of }); return true; };
  const ready = facts.map((f, i) => ({ f, i })).filter(({ f }) => isFact(f) && key(f) !== key(e));
  const direct = new Set<number>();
  // ∫_C 𝐅·d𝐫, when they say what 𝐅 is and where C goes
  const n = alongAt(e, sel), S = n && saidOf(alongIn(n.name)!, facts);
  if (n && S?.path && S.on && S.ends) take('use', putPath(e, n, S.on, S.path, ...S.ends), S.used);
  for (const { f, i } of ready) if (take('use', useGiven(e, sel, f), [i])) direct.add(i);
  // written with them: the biggest piece that can be, with the fewest facts
  const left = ready.map(({ f, i }) => ({ g: letters(f.rhs).length ? (letters(f.lhs).length ? null : f.rhs) : f.lhs, i })).filter((x): x is { g: Node; i: number } => !!x.g && x.g.k !== 'sym').slice(0, 7);
  const writes = left.length ? written(e, sel, left) : [];
  // when putting the facts in leaves none of their letters, there is nothing to write first
  const after = [...direct].reduce((q, i) => { const r = useGiven(q, null, facts[i]); return isErr(r) ? q : r.eq; }, e), done = direct.size > 0 && !letters(after).some(v => left.some(x => letters(x.g).includes(v)));
  if (!done) { const uses = out.splice(0); for (const w of writes) take('write', w.r, w.of); out.push(...uses); }
  // a fact written here neither whole nor hidden still gives one letter in terms of the others
  if (!sel || sel === 'eq') for (const { f, i } of ready) if (!direct.has(i) && !out.some(m => m.kind === 'write' && m.facts.includes(i)) && letters(f).some(v => letters(e).includes(v))) take('use', subIn(e, f, sel, toText(f)), [i]);
  return out.length || !sel || sel === 'eq' ? out.slice(0, 9) : givenMoves(e, facts, null);
}

/** the pieces of e that can be written with some of these, whole sides first */
function written(e: Eq, sel: string | null, left: { g: Node; i: number }[]): { r: CheckedResult; of: number[] }[] {
  const aimed = sel && sel !== 'eq' ? find(e, sel) : null, tries: Node[] = [];
  for (const side of aimed ? [aimed] : relOf(e) === 'expr' ? [e.lhs] : [e.lhs, e.rhs]) walk(side, n => { if (['add', 'mul', 'pow', 'frac'].includes(n.k) && letters(n).length && plain(n) && tries.length < 14) tries.push(n); });
  const sets: number[][] = left.map((_, k) => [k]);
  for (let a = 0; a < left.length; a++) for (let b = a + 1; b < left.length; b++) sets.push([a, b]);
  for (let a = 0; a < left.length && left.length <= 5; a++) for (let b = a + 1; b < left.length; b++) for (let c = b + 1; c < left.length; c++) sets.push([a, b, c]);
  const out: { r: CheckedResult; of: number[] }[] = [];
  for (const P of tries) {
    const mine = letters(P), id = shape(P), got: number[][] = [];
    if (left.some(x => shape(x.g) === id)) continue;
    for (const set of sets) {
      const gs = set.map(k => left[k].g), names = gs.flatMap(letters);
      // already done with fewer of them, or they are about other letters
      if (got.some(g => g.every(k => set.includes(k))) || !mine.every(v => names.includes(v)) || names.some(v => !mine.includes(v))) continue;
      const w = writeWith(P, gs);
      if (!w || shape(w) === id) continue;
      got.push(set);
      out.push({ of: set.map(k => left[k].i), r: checked(e, { eq: replace(e, P.id, w) as Eq, label: `with ${gs.map(g => toText(g)).join(' and ')}`, rule: 'written with the givens', hints: newHints(), factor: () => 1, select: null }) });
      if (out.length > 5) return out;
    }
    // the whole of it can be: its parts are not worth offering
    if (got.length) return out;
  }
  return out;
}
