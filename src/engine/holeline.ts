// A whole line written in a form, with ? (or a new letter) where you don't know yet: x² + 6x + 2 = 0 as
// (x + ?)² = ?, 3x + 2y = 7 as y = ?x + ? or x/? + y/? = 1, PV = nRT as V/T = ?. The two lines need not have
// equal sides, only the same answers, so the form is held to the line in three ways, quickest first:
// one is so many times the other; one ? alone is what is left when the line has been used; and at places
// where the line holds, the form holds too. Whatever comes out is judged like any line you write. Pure.
import { CONSTS, EVAL, Eq, Env, Node, add, cloneFresh as fresh, evaluate, eq as mkEq, mul, frac, neg, num, relOf, sym, symbols } from './ast';
import { substitute } from './calculus';
import { compile } from './compile';
import { Filled, Gap, exactNumber, fillHoles, gapOf, inLetters, neat, numbers, settled, undo, unknownsIn } from './holes';
import { isolate } from './isolate';
import { lineAfter, pointsOn } from './judge';
import { CheckedResult, isErr, sampleIn, solvedFor } from './moves';
import { parseEquation } from './parse';
import { toText } from './print';
import { coeffsIn } from './rewrite';

export type FilledLine = Omit<Filled, 'form'> & { step: Exclude<CheckedResult, { error: string }>; };

const less = (a: Node, b: Node) => add([...(a.k === 'add' ? a.terms : [a]).map(t => fresh(t)), ...(b.k === 'add' ? b.terms : [b]).map(t => neg(fresh(t)))]);

/** the form with every unknown filled in, so that it says what the line says; or why not */
export function fillLine(e: Eq, text: string): FilledLine | { error: string } {
  const was = EVAL.anyFn;
  // (f(x) = … : a function nobody has said more about is some function)
  EVAL.anyFn = true;
  try { return filled(e, text); } finally { EVAL.anyFn = was; }
}
function filled(e: Eq, text: string): FilledLine | { error: string } {
  if (!/[=<>≤≥]/.test(text)) return oneSide(e, text);
  let F: Eq, U;
  try { U = unknownsIn(text, symbols(e), t => symbols(parseEquation(t))); if ('error' in U) return U; F = parseEquation(U.text); } catch (err) { return { error: (err as Error).message }; }
  const { names, shown } = U;
  if (!names.length) return { error: 'There is no ? in that.' };
  let why = '', after: FilledLine | null = null;
  const always = isAlways(e);
  /** the first set of values that makes it a line that follows */
  const take = (values: Node[] | null, sure = false): FilledLine | null => {
    if (!values) return null;
    const l = settled(F.lhs, names, values), r = settled(F.rhs, names, values), next = mkEq(l.is, r.is, F.rel), step = lineAfter(e, next, sure);
    if (isErr(step)) { why ||= step.error; return null; }
    // y = y follows from anything, and says nothing
    if (!always && isAlways(next)) return null;
    const line = { step, values, names: shown, put: [...l.put, ...r.put] };
    // one that only follows (x² = 9 from x = 3) is kept for when nothing says quite the same
    if (step.implies) { after ??= line; return null; }
    return line;
  };
  // (in what the form does not have already, if it can be: x² = 9 for x = 3, not x² = x² − x + 3)
  const first = ({ apart, mixed }: { apart: Node[]; mixed: Node[] }): FilledLine | null => {
    for (const v of apart) { const l = take([v]); if (l) return l; }
    if (after) return after;
    for (const v of mixed) { const l = take([v]); if (l) return l; }
    return null;
  };
  const L = less(e.lhs, e.rhs), f = less(F.lhs, F.rhs), K = '⟦k⟧';
  // the line itself, or so many times it: x²/? + y²/? − 1 is k(4x² + 9y² − 36)
  const once = numbers(gapOf(L, f, names), names, 0, 8);
  const scaled = once.values ? once : numbers(gapOf(num(0), less(f, mul([sym(K), L])), [...names, K]), [...names, K], 1);
  const met = take(once.values, true) ?? take(scaled.values, true) ?? (names.length === 1 ? first(alone(e, F, names[0])) : null) ?? take(numbers(along(e, F, names), names).values)
    ?? take(inLetters(L, mul([f, sym(K)]), [K, ...names])?.slice(1) ?? null);
  if (met ?? after) return (met ?? after)!;
  const v = F.lhs.k === 'sym' && F.rhs.k === 'sym' && names.includes(F.rhs.name) ? F.lhs.name : null;
  if (v) return { error: several(e, v) };
  return { error: once.many || scaled.many ? 'More than one way to fill that in: give one of the ? a value.' : why || `Nothing in place of ? makes that say ${toText(e)}.` };
}

/** x = ? where x can be more than one thing */
function several(e: Eq, v: string): string {
  const all = symbols(e).length === 1 ? [...new Set(pointsOn(e).map(p => exactNumber(p[v])).filter(n => n).map(n => toText(n!)))] : [];
  return all.length > 1 && all.length < 5 ? `${v} can be ${all.slice(0, -1).join(', ')} or ${all[all.length - 1]}. Press e to split it.` : `${v} is not one thing here. Press e to split it.`;
}

/** true whatever the letters are */
function isAlways(e: Eq): boolean {
  const vars = symbols(e);
  let seen = 0;
  for (let i = 0; i < 20 && seen < 6; i++) { const env = Object.fromEntries(vars.map((v, j) => [v, sampleIn(v, i * 3 + j)])), l = evaluate(e.lhs, env), r = evaluate(e.rhs, env); if (!Number.isFinite(l - r)) continue; seen++; if (relOf(e) !== '=' || Math.abs(l - r) > 1e-8 * (1 + Math.abs(l) + Math.abs(r))) return false; }
  return seen > 0;
}

/** (x + ?)² + ? written for a whole line: one side of it, the right one first */
function oneSide(e: Eq, text: string): FilledLine | { error: string } {
  let why = '';
  for (const side of ['rhs', 'lhs'] as const) {
    const r = fillHoles(e[side], text, symbols(e));
    if ('error' in r) { why ||= r.error; continue; }
    // (x² + 6x + 2 = 0 as (x + ?)²: 0 is (x − x)², which is no way to say 0)
    if (r.values.some(v => symbols(v).some(l => !symbols(e[side]).includes(l)))) continue;
    const step = lineAfter(e, { ...e, [side]: r.form });
    if (!isErr(step)) return { step, values: r.values, names: r.names, put: r.put, dull: r.dull };
  }
  return { error: why };
}

/** how far the form is from holding at places where the line does */
function along(e: Eq, F: Eq, names: string[]): Gap {
  const at = pointsOn(e), vars = symbols(e), l = compile(F.lhs, [...vars, ...names]), r = compile(F.rhs, [...vars, ...names]), places = at.map((p: Env) => vars.map(v => p[v]));
  return {
    enough: at.length > (symbols(e).length > 1 ? names.length + 2 : 0) || at.length >= names.length,
    off: h => places.map(xs => { const a = l(...xs, ...h), b = r(...xs, ...h); return (a - b) / (1 + Math.abs(a) + Math.abs(b)); }),
  };
}

/** the one ?, in the other letters: the other side of the form with the line taken off it as often as
 *  clears something (y − ½(3x + 2y − 7)), or with one letter written by the others. The shortest first */
function alone(e: Eq, F: Eq, name: string): { apart: Node[]; mixed: Node[] } {
  const mine = symbols(F.lhs).includes(name) ? F.lhs : F.rhs, other = mine === F.lhs ? F.rhs : F.lhs, L = less(e.lhs, e.rhs);
  const found: Node[] = [], letters = symbols(e).filter(v => !(v in CONSTS));
  const from = (m: Node, o: Node) => { const v = undo(o, m, name)?.[0]; if (v && !symbols(v).includes(name)) found.push(v); };
  // (against 0 the line itself, not its opposite: cos²x − cos x = 0 as cos x (cos x − 1) = 0)
  const times: Node[] = other.k === 'num' ? [num(-1), num(1)] : [num(1), num(-1)];
  for (const v of letters) {
    const o = coeffsIn(other, v), l = coeffsIn(L, v);
    if (o && l) for (let k = 1; k < Math.min(o.length, l.length); k++) if (o[k] && l[k]) times.push(neat(frac(o[k], l[k])));
  }
  for (const k of times) from(mine, neat(less(other, mul([k, L]))));
  for (const v of letters) {
    const steps = isolate(e, v), end = Array.isArray(steps) ? steps[steps.length - 1]?.eq : solvedFor(e) === v ? e : null;
    if (!end || solvedFor(end) !== v) continue;
    const is = end.lhs.k === 'sym' && end.lhs.name === v ? end.rhs : end.lhs;
    from(substitute(mine, v, is), neat(substitute(other, v, is)));
  }
  // x = 6x − x² − 6 does not say what x is
  const self = other.k === 'sym' ? other.name : null;
  const len = (n: Node) => toText(n).replace(/\s/g, '').length;
  const all = found.filter(v => !self || !symbols(v).includes(self)).sort((a, b) => len(a) - len(b)).filter((v, i, vs) => vs.findIndex(w => toText(w) === toText(v)) === i);
  const shares = (v: Node) => symbols(v).some(w => symbols(other).includes(w));
  return { apart: all.filter(v => !shares(v)).slice(0, 4), mixed: all.filter(shares).slice(0, 4) };
}
