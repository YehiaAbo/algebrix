// Is this line what the line above says? A line written by hand under another is judged by what it
// claims, not by how it was reached: two expressions by their values; two equations by their
// solutions (each solution of the line above should solve this one, and the other way round); two
// inequalities by where they hold. A line that keeps the solutions is "same"; one that drops some
// (divided by x) "loses", one that picks some up (squared both sides) "gains", one that does both
// is "wrong"; and what can't be compared numerically is "unknown", never refused.
// Pure: LaTeX in, a verdict and the values that show it out (tests/judge.test.ts).
import { fromLatex } from './latex';
import { Eq, Env, Node, asVectors, eq, evaluate, symbols, EVAL } from './ast';
import { asSets, parseEquation } from './parse';
import { toText } from './print';
import { newHints } from './simplify';
import { counts } from './calculus';
import { agree, noVectors, vectorName } from './letters';
import type { Checked, CheckedResult } from './moves';
import { checkSets, counterexample, isSetEq, sameSet, spaceOf } from './sets';

export type Verdict =
  | { k: 'same' }
  | { k: 'loses' | 'gains' | 'wrong'; at: Env; /** in words, when a value isn't what shows it (an element in A but not in B) */ say?: string }
  | { k: 'unknown'; why: string };

let seed = 1;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const val = (n: Node, env: Env) => { try { return evaluate(n, env); } catch { return NaN; } };
const near = (a: number, b: number, size = 0) => Math.abs(a - b) <= 1e-6 * (1 + Math.abs(a) + Math.abs(b) + size);

/** is there a node in the tree that f says yes to */
const any = (n: unknown, f: (x: Record<string, unknown>) => boolean): boolean =>
  !!n && typeof n === 'object' && (f(n as Record<string, unknown>) || Object.values(n).some(v => any(v, f)));

/** what a line claims: its words (\text{by (2)}), spacing and the full stop at its end left out */
function read(latex: string): Eq | null {
  const s = latex.replace(/\\(?:text|mbox|textrm|textit)\s*\{[^{}]*\}/g, ' ').replace(/\\q?quad\b|\\[,;:!]|&/g, ' ').replace(/[.,;]\s*$/, '').trim();
  if (!s || /\\begin\b/.test(s)) return null;
  let e: Eq;
  try { e = fromLatex(s, true); } catch { return null; }
  // a command the reader doesn't know comes out as letters (\pm as p·m, \lfloor as l·f·o·o·r): a letter
  // the line never wrote means it was not understood, and what is not understood is not judged
  const wrote = new Set(s.replace(/\\[a-zA-Z]+/g, ' ').match(/[a-zA-Z]/g) ?? []);
  if (symbols(e as never).some(n => /^[a-zA-Z](?:_|$)/.test(n) && !wrote.has(n[0]))) return null;
  return e;
}

/** two sets, decided region by region; null when these aren't both sets */
function sets(a: Node, b: Node): Verdict | null {
  const e = asSets(eq(a, b));
  if (!isSetEq(e) || !spaceOf(e.lhs, e.rhs)) return null;
  return sameSet(e.lhs, e.rhs) ? { k: 'same' } : { k: 'wrong', at: {}, say: counterexample(e.lhs, e.rhs)?.text };
}

/** x = \pm 2 says x = 2 or x = −2: one equation with both as its solutions, (x − 2)(x + 2) = 0 */
function either(latex: string): string {
  const m = latex.match(/\\(?:pm|mp)\b/g);
  if (m?.length !== 1) return latex;
  let depth = 0, at = -1;
  for (let i = 0; i < latex.length && at < 0; i++) { const c = latex[i]; if (c === '{') depth++; else if (c === '}') depth--; else if (c === '=' && !depth) at = i; }
  if (at < 0) return latex;
  const l = latex.slice(0, at), r = latex.slice(at + 1).replace(/[.,;]\s*$/, '');
  const one = (sign: string) => r.replace(/\\(?:pm|mp)\b/, sign);
  return `(${l}-(${one('+')}))(${l}-(${one('-')}))=0`;
}

/** the next line judged against the line above it (both as LaTeX) */
export const judge = (prev: string, next: string, oneWay = false): Verdict => noVectors(() => after(prev, next, oneWay));
function after(prev: string, next: string, oneWay: boolean): Verdict {
  const v = judged(prev, next);
  // \implies: every solution above solves this line; picking up more is allowed
  if (oneWay && v.k === 'gains') return { k: 'same' };
  if (oneWay && v.k === 'wrong') return { k: 'loses', at: v.at };
  return v;
}

function judged(prev: string, next: string): Verdict {
  const a = read(either(prev)), b = read(either(next));
  if (!a || !b) return { k: 'unknown', why: 'could not read it' };
  return numbersOnly(asVectors([a, b], () => same(a, b)));
}
/** a vector has no one number to show: only the letters that do are named */
const numbersOnly = (v: Verdict): Verdict => ('at' in v ? { ...v, at: Object.fromEntries(Object.entries(v.at).filter(([w]) => !vectorName(w))) } : v);

/** do two lines say the same? */
function same(a: Eq, b: Eq): Verdict {
  const was = EVAL.anyFn;
  EVAL.anyFn = true;
  seed = 1;
  try {
    const ra = a.rel ?? '=', rb = b.rel ?? '=';
    if (ra === 'expr' && rb === 'expr') return sets(a.lhs, b.lhs) ?? values(a.lhs, b.lhs);
    // two equations between sets: what would break one is what would break the other
    if (ra === '=' && rb === '=' && (isSetEq(a) || isSetEq(b))) { const c = checkSets(a, b); return c === null ? { k: 'same' } : { k: 'unknown', why: 'not the same condition on the sets' }; }
    if (ra === '=' && rb === '=') return equations(a, b);
    if (ra !== 'expr' && rb !== 'expr' && ra !== '=' && rb !== '=') return inequalities(a, b);
    return { k: 'unknown', why: 'an equation and an expression' };
  } finally { EVAL.anyFn = was; }
}

/** one link of a chain (a = b = c, a ≤ b): a rel b wherever both sides have a value. A limit,
 *  sum or integral is worked out numerically, so it is held to a looser tolerance; an integral
 *  with no bounds is only known up to a constant (+ C), so it is not compared */
export const follows = (a: string, rel: string, b: string): Verdict => noVectors(() => chained(a, rel, b));
function chained(a: string, rel: string, b: string): Verdict {
  const p = read(a), q = read(b);
  if (!p || !q || p.rel !== 'expr' || q.rel !== 'expr') return { k: 'unknown', why: 'could not read it' };
  const set = rel === '=' ? sets(p.lhs, q.lhs) : null;
  if (set) return set;
  const tree = [p.lhs, q.lhs];
  if (any(tree, n => n.k === 'int' && !n.lo)) return { k: 'unknown', why: 'up to a constant' };
  return numbersOnly(asVectors(tree, () => link(p.lhs, rel, q.lhs)));
}
function link(l: Node, rel: string, r: Node): Verdict {
  const tree = [l, r];
  const loose = any(tree, n => n.k === 'int' || n.k === 'sum' || n.k === 'lim') ? 1e-4 : 1e-6;
  const fails = (e: Env) => {
    const x = val(l, e), y = val(r, e);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    const t = loose * (1 + Math.abs(x) + Math.abs(y)), d = x - y;
    return !(rel === '<' ? d < -t : rel === '>' ? d > t : rel === '≤' ? d <= t : rel === '≥' ? d >= -t : Math.abs(d) <= t);
  };
  const was = EVAL.anyFn;
  EVAL.anyFn = true;
  seed = 1;
  try {
    const vars = [...new Set([...symbols(l), ...symbols(r)])];
    const whole = counts(tree);
    let seen = 0, bad = 0, first: Env | null = null;
    for (let i = 0; i < 60 && seen < 24; i++) {
      const env = sample(vars, i, whole), f = fails(env);
      // (both sides about 0, e^{5x} and e^{6x} far to the left: that place tells them apart from nothing)
      if (f === null || (f === false && Math.max(Math.abs(val(l, env)), Math.abs(val(r, env))) < 1e-6 && vars.length)) continue;
      seen++;
      if (f) { bad++; first ??= env; }
      if (!vars.length) break;
    }
    if (!seen) return { k: 'unknown', why: 'no values to compare' };
    if (!bad) return { k: 'same' };
    // false almost everywhere: a slip. True on a region only (|x − 2||x + 2| < δ|x + 2| when |x − 2| < δ,
    // \sqrt{x^2} = x for x ≥ 0): it leans on something the paper said before, which isn't checked
    if (bad >= 0.9 * seen) return { k: 'wrong', at: nicer(vars, e => fails(e) === true, first!) };
    return { k: 'unknown', why: 'holds only where the paper says' };
  } finally { EVAL.anyFn = was; }
}

/** the values that show it, as a reader would pick them: small whole numbers where they show it too */
function nicer(vars: string[], fails: (env: Env) => boolean, env: Env): Env {
  const C = [1, 2, -1, 3, -2, 0, 4, 5, -3, 0.5];
  for (let t = 0; t < C.length; t++) {
    const e: Env = {};
    vars.forEach((v, j) => { e[v] = C[(t + j) % C.length]; });
    if (fails(e)) return e;
  }
  return env;
}

/** random values for the letters (small first, then positive, then wide; whole ones for those that count) */
function sample(vars: string[], i: number, whole: Set<string>): Env {
  const env: Env = {};
  for (const v of vars) {
    if (whole.has(v)) { env[v] = 1 + Math.floor(rand() * 8); continue; }
    const x = i < 20 ? rand() * 9 - 4.5 : i < 40 ? rand() * 9 + 0.05 : rand() * 60 - 30;
    env[v] = Math.round(x * 1000) / 1000 + 0.137;
  }
  return agree(env);
}

/** two expressions: the same values wherever both have one */
function values(p: Node, q: Node): Verdict {
  const vars = [...new Set([...symbols(p), ...symbols(q)])], whole = counts([p, q]);
  let seen = 0;
  for (let i = 0; i < 60 && seen < 8; i++) {
    const env = sample(vars, i, whole), x = val(p, env), y = val(q, env);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    seen++;
    if (!near(x, y)) return { k: 'wrong', at: nicer(vars, e => { const a = val(p, e), b = val(q, e); return Number.isFinite(a) && Number.isFinite(b) && !near(a, b); }, env) };
    if (!vars.length) break;
  }
  return seen ? { k: 'same' } : { k: 'unknown', why: 'no values to compare' };
}

const diff = (e: Eq) => (env: Env) => val(e.lhs, env) - val(e.rhs, env);
const scale = (e: Eq) => (env: Env) => Math.abs(val(e.lhs, env)) + Math.abs(val(e.rhs, env));

/** where f is 0 along u (the other letters fixed): sign changes on a grid, then halved down */
function roots(f: (env: Env) => number, size: (env: Env) => number, u: string, env: Env): number[] {
  const out: number[] = [];
  const at = (x: number) => f({ ...env, [u]: x });
  // how big the sides are a step away: beside a pole both are huge, and huge numbers cancel to nothing
  const near = (x: number) => { const s = size({ ...env, [u]: x }); return Number.isFinite(s) ? s : 0; };
  // (from −60 to 60, a tenth apart: x = 25 is found as well as x = 2)
  const N = 1200, lo = -60.07, hi = 60.13;
  let x0 = lo, f0 = at(x0);
  for (let k = 1; k <= N; k++) {
    const x1 = lo + ((hi - lo) * k) / N, f1 = at(x1);
    if (Number.isFinite(f0) && Number.isFinite(f1)) {
      if (f0 === 0) out.push(x0);
      else if (f0 * f1 < 0) {
        let a = x0, b = x1, fa = f0;
        for (let j = 0; j < 60; j++) { const m = (a + b) / 2, fm = at(m); if (!Number.isFinite(fm)) break; if (fa * fm <= 0) b = m; else { a = m; fa = fm; } }
        const r = (a + b) / 2;
        // a sign change across a pole (1/x) is no root, nor is the pole itself, where both sides are endless
        const here = size({ ...env, [u]: r }), beside = 1 + near(x0) + near(x1);
        if (here < 1e6 * beside && Math.abs(at(r)) <= 1e-6 * (1 + Math.min(here, beside))) out.push(r);
      }
    }
    x0 = x1; f0 = f1;
  }
  return out;
}

/** places where an equation holds, found numerically: every one there is when it has one letter */
export function pointsOn(e: Eq, most = 24): Env[] {
  const vars = symbols(e), whole = counts([e]), out: Env[] = [];
  seed = 7;
  // each letter in turn is the one found, so an upright line (x = 3 in x and y) has its places too
  for (let i = 0; i < (vars.length > 1 ? 12 : 1) && out.length < most; i++) for (const u of vars) {
    const env = sample(vars.filter(v => v !== u), i, whole);
    for (const r of roots(diff(e), scale(e), u, env).slice(0, 4)) out.push({ ...env, [u]: r });
  }
  return out;
}

/** two equations: each one's solutions solve the other */
function equations(p: Eq, q: Eq): Verdict {
  const F = diff(p), G = diff(q), sF = scale(p), sG = scale(q);
  const vars = [...new Set([...symbols(p), ...symbols(q)])], whole = counts([p, q]);
  const holds = (h: (e: Env) => number, s: (e: Env) => number, env: Env) => { const v = h(env); return Number.isFinite(v) && Math.abs(v) <= 1e-6 * (1 + s(env)); };
  if (!vars.length) {
    const x = holds(F, sF, {}), y = holds(G, sG, {});
    return x === y ? { k: 'same' } : x ? { k: 'loses', at: {} } : { k: 'gains', at: {} };
  }
  // an identity (true for every value) on either line
  const always = (h: typeof F, s: typeof sF) => { let n = 0; for (let i = 0; i < 40 && n < 6; i++) { const env = sample(vars, i, whole), v = h(env); if (!Number.isFinite(v)) continue; n++; if (Math.abs(v) > 1e-6 * (1 + s(env))) return false; } return n > 0; };
  const idP = always(F, sF), idQ = always(G, sG);
  if (idP || idQ) {
    if (idP && idQ) return { k: 'same' };
    // one holds everywhere, the other somewhere: where the other fails
    for (let i = 0; i < 60; i++) { const env = sample(vars, i, whole); if (idP && !holds(G, sG, env) && Number.isFinite(G(env))) return { k: 'loses', at: env }; if (idQ && !holds(F, sF, env) && Number.isFinite(F(env))) return { k: 'gains', at: env }; }
    return { k: 'unknown', why: 'could not compare' };
  }
  // the letter to solve for: one in both lines, the one used most
  const count = (e: Eq, v: string) => JSON.stringify(e).split(`"name":"${v}"`).length - 1;
  const solve = vars.some(v => !whole.has(v)) ? vars.filter(v => !whole.has(v)) : vars, both = solve.filter(v => count(p, v) && count(q, v));
  const u = (both.length ? both : solve).sort((x, y) => count(p, y) + count(q, y) - count(p, x) - count(q, x))[0];
  const rest = vars.filter(v => v !== u);
  let lost: Env | null = null, gained: Env | null = null, found = 0;
  for (let i = 0; i < (rest.length ? 10 : 1); i++) {
    const env = sample(rest, i, whole);
    for (const r of roots(F, sF, u, env)) {
      const e = { ...env, [u]: r };
      if (!Number.isFinite(G(e))) continue;
      found++;
      if (!holds(G, sG, e)) lost ??= e;
    }
    for (const r of roots(G, sG, u, env)) {
      const e = { ...env, [u]: r };
      if (!Number.isFinite(F(e))) { gained ??= e; continue; }
      found++;
      if (!holds(F, sF, e)) gained ??= e;
    }
  }
  const round = (e: Env | null) => e && Object.fromEntries(Object.entries(e).map(([k, v]) => [k, Math.abs(v - Math.round(v)) < 1e-7 ? Math.round(v) : +v.toPrecision(6)]));
  if (lost && gained) return { k: 'wrong', at: round(lost)! };
  if (lost) return { k: 'loses', at: round(lost)! };
  if (gained) return { k: 'gains', at: round(gained)! };
  return found ? { k: 'same' } : { k: 'unknown', why: 'no real solutions to compare' };
}

/** two inequalities: where each holds */
function inequalities(p: Eq, q: Eq): Verdict {
  const vars = [...new Set([...symbols(p), ...symbols(q)])], whole = counts([p, q]);
  const holds = (e: Eq, env: Env): boolean | null => {
    const l = val(e.lhs, env), r = val(e.rhs, env);
    if (!Number.isFinite(l) || !Number.isFinite(r)) return null;
    const d = l - r, tol = 1e-9 * (1 + Math.abs(l) + Math.abs(r));
    switch (e.rel) { case '<': return d < -tol; case '>': return d > tol; case '≤': return d <= tol; case '≥': return d >= -tol; default: return null; }
  };
  let lost: Env | null = null, gained: Env | null = null, n = 0;
  for (let i = 0; i < 300; i++) {
    const env = sample(vars, i % 60, whole), x = holds(p, env), y = holds(q, env);
    if (x === null || y === null) continue;
    n++;
    if (x && !y) lost ??= env;
    if (y && !x) gained ??= env;
  }
  const L = lost && nicer(vars, e => holds(p, e) === true && holds(q, e) === false, lost);
  const G = gained && nicer(vars, e => holds(q, e) === true && holds(p, e) === false, gained);
  if (L && G) return { k: 'wrong', at: L };
  if (L) return { k: 'loses', at: L };
  if (G) return { k: 'gains', at: G };
  return n ? { k: 'same' } : { k: 'unknown', why: 'no values to compare' };
}

/** the next line written by hand under e: a step when it keeps every solution (one that picks some up is a
 *  one-way step), or what it gets wrong. Judged by the solutions above rather than by a factor, since
 *  how it was reached is not said: that is its check, so it counts as a checked move. */
export function nextLine(e: Eq, text: string): CheckedResult {
  let next: Eq;
  try { next = parseEquation(text); } catch (err) { return { error: (err as Error).message }; }
  return lineAfter(e, next);
}
/** sure: known to be so many times the line, so no values to compare (some f(x)) is no objection */
export function lineAfter(e: Eq, next: Eq, sure = false): CheckedResult {
  const v = noVectors(() => numbersOnly(asVectors([e, next], () => same(e, next)))), at = 'at' in v ? Object.entries(v.at).map(([l, x]) => `${l} = ${String(+x.toFixed(3)).replace('-', '−')}`).join(', ') : '';
  if (v.k === 'unknown' && !sure) return { error: `No way to tell if that says the same: ${v.why}` };
  if (v.k === 'loses' || v.k === 'wrong') return { error: `That loses an answer: ${at} fits the line, not what you wrote.` };
  return { eq: next, label: `written: ${toText(next)}`, rule: 'written', hints: newHints(), factor: () => 1, select: null, implies: v.k === 'gains' } as unknown as Checked;
}
