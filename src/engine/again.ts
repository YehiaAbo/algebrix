// A step taken again on another line: the problem changed (20 became 26, xy = 10 became xy = 12), and
// the work done on it plays through once more. A step remembers where the aim was and what was typed;
// the move itself is found again by trying the moves on the old line until one gives the old next line,
// and that one, no other, is made on the new line. So whatever a key, a menu or a rule did plays again
// without having been written down, and a step that can't be found stops the replay there. Pure.
import { Eq, Node, children, key, relOf, symbols, withChildren } from './ast';
import { formsFor } from './forms';
import { givenMoves, useGiven } from './givens';
import { eliminate } from './systems';
import { isolate, leadPositive, quadraticFormula, splitCases, tidy, Cases } from './isolate';
import { Checked, CheckedResult, Lean, MoveName, MoveResult, applyMove, checked, isErr } from './moves';
import { parseExpr } from './parse';
import { toText } from './print';
import { group, ungroup } from './select';
import { absOf } from './terms';
import { Wrap, moveAny, wrapBoth } from './wrap';

/** where the aim was: child by child from the top; to: the last of a run of neighbours taken together */
export interface Aim { path: number[]; to?: number }
/** a step as it was taken. typed: what was typed to both sides (+7, /2, sqrt) */
export interface Past { eq: Eq; label: string; aim?: Aim | null; typed?: string; given?: Lean[] }

export const pathOf = (e: Node, id: string | null): number[] | null => {
  if (!id || id === 'eq') return [];
  const go = (n: Node, at: number[]): number[] | null => { if (n.id === id) return at; const ks = children(n); for (let i = 0; i < ks.length; i++) { const r = go(ks[i], [...at, i]); if (r) return r; } return null; };
  return go(e, []);
};
const nodeAt = (e: Node, path: number[]): Node | null => { let n: Node | undefined = e; for (const i of path) n = n && children(n)[i]; return n ?? null; };

/** the same aim on this line: the line (a run of neighbours made one piece in it) and the piece's id */
export function aimOn(e: Eq, aim: Aim | null | undefined): { eq: Eq; sel: string | null } {
  if (!aim?.path.length) return { eq: e, sel: null };
  const n = nodeAt(e, aim.path);
  if (!n) return { eq: e, sel: null };
  if (aim.to === undefined) return { eq: e, sel: n.id };
  const up = nodeAt(e, aim.path.slice(0, -1))!, ids = children(up).slice(aim.path[aim.path.length - 1], aim.to + 1).map(k => k.id);
  const g = group(e, ids);
  return 'error' in g ? { eq: e, sel: n.id } : { eq: g.eq, sel: g.id };
}

/** one way to make a step here. rest: the other cases it leaves */
export interface Way { id: string; make: () => MoveResult; rest?: () => Eq[] }
/** more ways than the engine knows by itself (the menus of the stage) */
export type More = (e: Eq, sel: string | null) => Way[];

const NAMES: MoveName[] = ['simplify', 'distribute', 'factor', 'move', 'divide', 'multiply', 'slideL', 'slideR', 'swap', 'lift', 'drop'];
const WRAPS: Wrap[] = ['square', 'cube', 'recip', 'sqrt', 'cbrt', 'exp', 'ln', 'log', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan'];
const TIDYING = new Set(['simplify', 'tidy']);
/** a move's name without its numbers: complete the square in x is the same move whatever is in it */
const bare = (s: string) => s.replace(/[−-]?\d+(?:[./]\d+)*/g, '#');

function* ways(e: Eq, sel: string | null, more?: More): Generator<Way> {
  yield { id: 'across', make: () => moveAny(e, sel) };
  for (const n of NAMES) yield { id: n, make: () => applyMove(n, e, sel) };
  yield { id: 'tidy', make: () => tidy(e) ?? { error: '' } };
  if (relOf(e) !== 'expr') {
    for (const f of WRAPS) yield { id: `both ${f}`, make: () => wrapBoth(e, f) };
    const cases = (id: string, c: Cases | { error: string } | null): Way[] => (!c || 'error' in c ? [] : [c.first.eq, ...c.rest].map((_, i) => ({
      id: `${id} ${i}`, make: () => (i ? { ...c.first, eq: leadPositive(c.rest[i - 1]) } : { ...c.first, eq: leadPositive(c.first.eq) }),
      rest: () => [c.first.eq, ...c.rest].filter((_, j) => j !== i).map(q => leadPositive(q)),
    })));
    yield* cases('cases', splitCases(e));
    for (const v of symbols(e).slice(0, 4)) yield* cases(`quadratic ${v}`, quadraticFormula(e, v));
  }
  yield* named(formsFor(e, sel).map(f => ({ id: `${f.chord}|${bare(f.name)}`, make: () => f })));
  if (relOf(e) === '=') for (const v of symbols(e).slice(0, 4)) { const r = isolate(e, v); if (Array.isArray(r) && r.length) yield { id: `solve ${v}`, make: () => r[0] }; }
  if (more) yield* named(more(e, sel));
}
/** ways with the same name told apart by their place among them */
const named = (ws: Way[]): Way[] => { const n = new Map<string, number>(); return ws.map(w => { const k = n.get(w.id) ?? 0; n.set(w.id, k + 1); return k ? { ...w, id: `${w.id} ${k}` } : w; }); };

/** what was typed to both sides, for the new line: − 5 of 3x + 5 = 20 is − 7 of 3x + 7 = 20 */
export function retyped(typed: string, was: Eq, now: Eq, aim?: Aim | null): string {
  const m = /^\s*([-+−*×·/÷^]?)\s*(.+)$/.exec(typed);
  if (!m) return typed;
  let k: string;
  try { k = key(absOf(parseExpr(m[2]))); } catch { return typed; }
  const same = (p: number[]) => { const n = nodeAt(was, p); return !!n && key(absOf(n)) === k; };
  let at: number[] | null = aim?.path.length && same(aim.path) ? aim.path : null;
  if (!at) { const look = (n: Node, p: number[]) => { if (at) return; if (p.length && key(absOf(n)) === k) { at = p; return; } children(n).forEach((c, i) => look(c, [...p, i])); }; look(was, []); }
  const to = at && nodeAt(now, at);
  return to ? `${m[1]}(${toText(absOf(to), true)})` : typed;
}

/** idle: a tidying step with nothing left to tidy on this line (it is left out) */
export interface Replay { step: CheckedResult; rest?: Eq[]; idle?: boolean }

/** step (from `was`) taken again on `now`. facts: what a given it leans on says now. both: typed text as a move */
export function stepAgain(was: Eq, step: Past, now: Eq, facts: (l: Lean) => Eq | null, both: (e: Eq, text: string) => CheckedResult, more?: More): Replay {
  const goal = key(ungroup(step.eq)), hit = (r: MoveResult) => !isErr(r) && key(ungroup(r.eq)) === goal;
  const A = aimOn(was, step.aim), B = aimOn(now, step.aim);
  if (step.given?.length) {
    const olds = step.given.map(g => g.eq), news = step.given.map(g => facts(g) ?? g.eq), lean = step.given.map((g, i) => ({ at: g.at, eq: news[i] }));
    const put = (r: CheckedResult): Replay => ({ step: isErr(r) ? r : { ...r, given: lean } });
    // on the piece aimed at, or anywhere in the line; or the two lines added so a letter is gone
    const one = olds.length === 1 && [(e: Eq, sel: string | null, f: Eq) => useGiven(e, sel, f), (e: Eq, _: string | null, f: Eq) => useGiven(e, null, f), (e: Eq, _: string | null, f: Eq) => eliminate(e, f, 1)].find(way => hit(way(A.eq, A.sel, olds[0])));
    if (one) return put(one(B.eq, B.sel, news[0]));
    const old = givenMoves(A.eq, olds, A.sel), i = old.findIndex(m => hit(m.step));
    if (i >= 0) { const like = givenMoves(B.eq, news, B.sel).filter(m => m.kind === old[i].kind && m.facts.length === old[i].facts.length), nth = old.slice(0, i).filter(m => m.kind === old[i].kind && m.facts.length === old[i].facts.length).length; return put(like[nth]?.step ?? { error: 'What is given says nothing about this line any more.' }); }
  }
  if (step.typed !== undefined) {
    if (hit(both(A.eq, step.typed))) return { step: both(B.eq, retyped(step.typed, A.eq, B.eq, step.aim)) };
  }
  const tries = A.sel ? [[A, B], [{ eq: was, sel: null }, { eq: now, sel: null }]] : [[A, B]];
  for (const [a, b] of tries) for (const w of ways(a.eq, a.sel, more)) {
    let r: MoveResult;
    try { r = w.make(); } catch { continue; }
    if (!hit(r)) continue;
    for (const x of ways(b.eq, b.sel, more)) if (x.id === w.id) {
      const n = x.make();
      if (TIDYING.has(w.id) && (isErr(n) || key(ungroup(n.eq)) === key(ungroup(b.eq)))) return { step: { error: 'Nothing to tidy.' }, idle: true };
      return { step: isErr(n) ? n : checkedOnce(b.eq, n), ...(x.rest ? { rest: x.rest() } : {}) };
    }
    return { step: { error: whyNot(w.id, b.eq) } };
  }
  return { step: { error: 'This step was made by hand.' } };
}
/** why a move that was made can't be made here: the reason it gives itself, if it has one */
function whyNot(id: string, e: Eq): string {
  const q = /^quadratic (\S+)/.exec(id), r = q && quadraticFormula(e, q[1]);
  return r && 'error' in r ? r.error : 'That move does not apply here.';
}
/** (what a way makes went through the check where it was made; a menu's card is checked here) */
const checkedOnce = (e: Eq, r: Exclude<MoveResult, { error: string }>): CheckedResult => checked(e, r);

/** one step of the path played again. at: its place in the old path */
export interface Again { at: number; step: Checked; rest?: Eq[] }
/** the whole path played again from another line. done: the steps that could be; stopped: the first that couldn't, and why */
export function playAgain(was: Eq, path: Past[], now: Eq, facts: (l: Lean) => Eq | null, both: (e: Eq, text: string) => CheckedResult, more?: More): { done: Again[]; stopped?: { at: number; why: string } } {
  const done: Again[] = [];
  for (let i = 0; i < path.length; i++) {
    const r = stepAgain(was, path[i], now, facts, both, more);
    if (r.idle) { was = path[i].eq; continue; }
    if (isErr(r.step)) return { done, stopped: { at: i, why: r.step.error || 'That move does not apply here.' } };
    // the pieces keep the names they had, so the stage changes them where they stand
    const { eq, to } = sameIds(ungroup(r.step.eq), path[i].eq), id = (x: string) => to.get(x) ?? x, h = r.step.hints;
    // the same move keeps the name it had, unless the name says a number
    const name = bare(path[i].label) === path[i].label ? path[i].label : r.step.label;
    done.push({ at: i, step: { ...r.step, label: name, eq, select: null, hints: { ...h, absorbs: new Map([...h.absorbs].map(([a, b]) => [a, id(b)])), flights: h.flights.map(f => ({ ...f, to: id(f.to) })) } }, ...(r.rest ? { rest: r.rest } : {}) });
    was = path[i].eq; now = eq;
  }
  return { done };
}

/** the new line with the old line's names on the pieces that are the same piece, so on the stage a
 *  number that changed changes in place. The renames, for what refers to them */
export function sameIds(now: Eq, old: Eq): { eq: Eq; to: Map<string, string> } {
  const to = new Map<string, string>(), taken = new Set<string>();
  const pair = (n: Node, o: Node) => {
    if (n.k !== o.k) return;
    if (!taken.has(o.id)) { to.set(n.id, o.id); taken.add(o.id); }
    const a = children(n), b = children(o);
    if (a.length === b.length) a.forEach((c, i) => pair(c, b[i]));
  };
  pair(now, old);
  // a piece that kept its own name keeps it unless another took it
  let extra = 0;
  const free = (id: string) => { const t = to.get(id); if (t) return t; if (!taken.has(id)) { taken.add(id); return id; } const f = `${id}~${extra++}`; to.set(id, f); return f; };
  const go = (n: Node): Node => { const m = withChildren(n, children(n).map(go)); return n.k === 'eq' ? m : { ...m, id: free(n.id) } as Node; };
  return { eq: go(now) as Eq, to };
}

/** has only a number changed (7 for 5, 1/2 for 3), or one side: the same thing said again, not another */
export function sameKind(a: Eq, b: Eq): boolean {
  const shape = (n: Node): string => (n.k === 'num' || (n.k === 'neg' && n.arg.k === 'num') || (n.k === 'frac' && !symbols(n).length) || (!symbols(n).length && n.k !== 'eq') ? '#' : `${n.k}${n.k === 'sym' ? n.name : n.k === 'fn' ? n.name : ''}(${children(n).map(shape).join(' ')})`);
  return relOf(a) === relOf(b) && (shape(a) === shape(b) || (relOf(a) !== 'expr' && (key(a.lhs) === key(b.lhs) || key(a.rhs) === key(b.rhs))));
}

