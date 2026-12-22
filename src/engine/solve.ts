// Solve an equation completely, the way e + i does in the app: isolate the variable,
// split into cases where it branches, and keep only answers that work in the original.
// Used by the "done enough" problem set to measure the algebra engine.
import { Eq, Node, evaluate, symbols, relOf, isIneq, add, neg, walk } from './ast';
import { solvedFor, Checked } from './moves';
import { simplify, newHints } from './simplify';
import { isolate, splitCases, tidy } from './isolate';
import { impossible } from './ranges';
import { solveInequality } from './inequality';
import { Family, Rule, families, everySolution } from './trig';

/** an equation true for no value at all (0 = 7 once the letter has cancelled): that case is empty */
const never = (e: Eq) => { const s = simplify(add([e.lhs, neg(e.rhs)]), newHints()); return !symbols(s).length && Math.abs(evaluate(s, {})) > 1e-9; };

/** does v = x solve e as it was given? undefined: a side has no value there (0⁰ is none, though a
 *  computer says 1) */
export function worksIn(e: Eq, v: string, x: number): 'yes' | 'no' | 'undefined' {
  const at = { [v]: x };
  let zeroToZero = false;
  walk(e, n => { if (n.k === 'pow' && symbols(n.exp).includes(v) && evaluate(n.base, at) === 0 && evaluate(n.exp, at) === 0) zeroToZero = true; });
  const L = evaluate(e.lhs, at), R = evaluate(e.rhs, at);
  if (zeroToZero || !Number.isFinite(L) || !Number.isFinite(R)) return 'undefined';
  return Math.abs(L - R) <= 1e-7 * (1 + Math.abs(L) + Math.abs(R)) ? 'yes' : 'no';
}

/** every: all the angles that solve a trig equation, when there are more than values says */
export interface Solved { values: number[]; text?: string; steps: number; every?: { text: string; rules: Rule[] } }

export function solveAll(e: Eq, v: string): Solved | { error: string } {
  if (isIneq(e)) {
    const s = solveInequality(e, v);
    return 'error' in s ? s : { values: [], text: s.text, steps: 1 };
  }
  if (relOf(e) !== '=') return { error: 'Not an equation.' };
  const values: number[] = [], fams: Family[] = [], alone: Node[] = [];
  let text: string | undefined;
  let steps = 0;
  const visit = (cur: Eq, depth: number): string | null => {
    if (depth > 4) return 'too many cases';
    const r = solvedFor(cur) === v ? [] : isolate(cur, v);
    // a case with no real answers (x² + 3 = 0) adds none; the other cases still count
    if (!Array.isArray(r)) return depth && /no real/.test(r.error) ? null : depth && /cancel/.test(r.error) && never(cur) ? null : r.error;
    steps += r.length;
    if ((r as { stuck?: string }).stuck && depth && (/no real/.test((r as { stuck?: string }).stuck!) || never((r as Checked[]).at(-1)?.eq ?? cur))) return null;
    if (!depth && /no real/.test((r as { stuck?: string }).stuck ?? '')) return (r as { stuck?: string }).stuck!;
    // the answer is a set (every x from 1 to 2)
    const last = (r as Checked[]).at(-1);
    text = last?.answer;
    if (last?.points) { values.push(...last.points); return null; }
    if (text) return depth ? 'a case with a set for its answer' : null;
    let end = r.length ? r[r.length - 1].eq : cur;
    const t = tidy(end);
    if (t) end = t.eq;
    const no = solvedFor(end) === v ? null : impossible(end, v);
    if (no) return depth ? null : no;
    if (solvedFor(end) === v) {
      const other = end.lhs.k === 'sym' && end.lhs.name === v ? end.rhs : end.lhs;
      if (symbols(other).length) return `ended with ${v} in terms of ${symbols(other).join(', ')}`;
      const x = evaluate(other, {});
      values.push(x);
      const peeled = r.find(st => /^(sin|cos|tan)⁻¹ both sides$/.test(st.label));
      if (peeled) fams.push(...families(peeled.eq, end, v) ?? []);
      else if (worksIn(e, v, x) === 'yes') alone.push(other);
      return null;
    }
    const c = splitCases(end, v);
    if (!c) return 'stuck';
    for (const part of [c.first.eq, ...c.rest]) { const err = visit(part, depth + 1); if (err) return err; }
    return null;
  };
  const err = visit(e, 0);
  if (err) return { error: err };
  const good = values.filter(x => worksIn(e, v, x) === 'yes');
  const uniq = [...new Set(good.map(x => Math.round(x * 1e9) / 1e9))].sort((a, b) => a - b);
  const every = fams.length ? everySolution(e, v, fams, alone) : null;
  return { values: uniq, steps, ...(text ? { text } : {}), ...(every ? { every } : {}) };
}
