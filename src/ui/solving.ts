// Solving: isolate a variable, split into cases, check answers, domains, inverses.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { symbols, relOf, isIneq, DEFS, defsSig, add, key, holds, Eq, Node, walk, eq, call, sym, cloneFresh, frac, children, withChildren } from '../engine/ast';
import { solveInequality } from '../engine/inequality';
import { inverseFunction, unfold } from '../engine/goals';
import { polyOf } from '../engine/rewrite';
import { setDomains, Domain } from '../engine/moves';
import { toText } from '../engine/print';
import { sameEverywhere } from '../engine/general';
import { isLeibniz, ratesIn } from '../engine/leibniz';
import { isErr, solvedFor, checked, Checked, CheckedResult, introduced } from '../engine/moves';
import { newHints } from '../engine/simplify';
import { absorbConstant, shareExponential, renameConstant } from '../engine/ode';
import { negate } from '../engine/terms';
import { isolate, splitCases, tidy, Cases, leadPositive } from '../engine/isolate';
import { impossible } from '../engine/ranges';
import { worksIn } from '../engine/solve';
import { Family, families, everySolution } from '../engine/trig';
import { evaluate } from '../engine/ast';
import { sound } from './sound';
import { ms } from './prefs';
import { Slot, DOMAIN_TEXT } from './shared';
import { here } from './tree';
import { renderAnswer } from './answers';
import type { App } from './app';

export function solveFor(this: App, v: string) {
  const rel = relOf(this.eq);
  if (rel === 'expr') { this.refuse('An expression has nothing to solve. Add “= …” to make it an equation.'); return; }
  // a rate (12 + 8 dy/dt = 0): solved for like a letter, and it stays written dy/dt, and so do the others in the line
  const rates = ratesIn(this.eq);
  if (rates.includes(v)) {
    const there = (n: Node): Node => (isLeibniz(n) ? sym(toText(n), n.id) : withChildren(n, children(n).map(there)));
    const back = (n: Node): Node => { const r = n.k === 'sym' && rates.includes(n.name) ? n.name.split('/') : null; return r ? frac(sym(r[0]), sym(r[1]), n.id) : withChildren(n, children(n).map(back)); };
    const r = isolate(there(this.eq) as Eq, v);
    if (!Array.isArray(r)) { this.refuse(r.error); return; }
    if (!r.length) { this.refuse(`Already solved for ${v}.`); return; }
    this.play(r.map(s => ({ ...s, eq: back(s.eq) as Eq, select: null, focus: undefined })), () => this.say(`Solved for ${v}.`));
    return;
  }
  if (rel === '≟') { this.refuse('This holds for every value, so there is nothing to solve: prove it instead, one side at a time.'); return; }
  if (rel === 'def' && v === (this.eq.lhs.k === 'call' && this.eq.lhs.arg.k === 'sym' ? this.eq.lhs.arg.name : null)) { this.refuse(`This defines ${this.eq.lhs.k === 'call' ? this.eq.lhs.name : 'a function'}: there is nothing to solve for. p puts in a value; hold Tab + b for its inverse.`); return; }
  // true for every value of v (I′(t) = 1/(t + 1) when I is defined): a fact about a function, not
  // an equation that picks out some v, so there is nothing to solve
  if (rel === '=' && sameEverywhere(this.eq, v)) { const c = callName(this.eq); this.refuse(c ? `This holds for every ${v}: it says what ${c} is, so there is no ${v} to solve for. p puts in a value; C i integrates both sides.` : `This holds for every ${v} (both sides are the same), so every ${v} works.`); return; }
  if (settled(this, v)) { this.refuse(`Already solved: ${this.step!.answer}.`); return; }
  if (isIneq(this.eq)) {
    const Q = polyOf(add([this.eq.lhs, negate(this.eq.rhs)]));
    const linear = symbols(this.eq).length === 1 && !!Q && Q.c.length <= 2;
    if (!linear) {
      const s = solveInequality(this.eq, v);
      if ('error' in s) { this.refuse(s.error); return; }
      this.apply(introduced({ eq: this.eq, label: 'sign chart', hints: { absorbs: new Map(), flights: [] }, factor: () => 1, answer: s.text, rule: 'sign chart' }, 'an answer'), 1.1);
      return;
    }
  }
  // v inside a function you defined (g(x) = 7): its definition goes in first, then solve as usual
  const pre: Checked[] = [];
  let cur = this.eq;
  for (let i = 0; i < 6; i++) {
    let c: Node | null = null;
    walk(cur, n => { if (!c && n.k === 'call' && DEFS.has(n.name) && symbols(n.arg).includes(v)) c = n; });
    const u = c ? unfold(cur, (c as Node).id) : null;
    if (!u || isErr(u)) break;
    pre.push({ ...u, select: null });
    cur = u.eq;
  }
  const r = isolate(cur, v);
  if (!Array.isArray(r)) { if (pre.length) this.play(pre, () => this.refuse(r.error)); else this.refuse(r.error); return; }
  // nothing to isolate yet, like |2x − 1| = 5: straight to the cases
  if (!r.length && !pre.length) { if (solvedFor(this.eq) === v) this.refuse(`Already solved for ${v}.`); else this.afterSolve(v); return; }
  r.forEach(s => { s.select = null; s.focus = undefined; });
  const why = (r as { stuck?: string }).stuck;
  this.play([...pre, ...r], () => this.afterSolve(v, why));
}

/** the line's answer is said under it (x ∈ [1, 2], x ≈ 0.739085): there is no x = to go on to */
const settled = (app: App, v: string) => new RegExp(`^${v} [∈≈=]`).test(app.step?.answer ?? '');

/** the answers that repeat, from the step that took sin⁻¹: null when there was none */
export function familiesOf(steps: { eq: Eq; label: string }[], answer: Eq, v: string): Family[] | null {
  const peeled = steps.find(st => /^(sin|cos|tan)⁻¹ both sides$/.test(st.label));
  return peeled ? families(peeled.eq, answer, v) : null;
}

/** a C the person typed is theirs, not a constant of integration to rename */
export const ownC = (app: App) => symbols(app.slot?.origin ?? app.steps[0].eq).includes('C');

/** after isolating: split into cases and solve each one, or say where it got stuck */
export function afterSolve(this: App, v: string, why?: string) {
  if (settled(this, v)) return;
  // solving means a finished answer: take what simplifies at the end
  if (solvedFor(this.eq) === v) {
    const { steps, cur } = lastTouches(this, this.eq);
    // sin x = 1/2: π/6 is one solution; say all of them
    const turns = familiesOf(this.steps, cur, v), every = turns && everySolution(this.slot!.origin ?? this.steps[0].eq, v, turns)?.text;
    if (every) { if (steps.length) steps[steps.length - 1].answer = every; else steps.push(introduced({ eq: cur, label: 'every solution', hints: newHints(), factor: () => 1, select: null, answer: every }, 'an answer')); }
    if (steps.length) this.play(steps);
    return;
  }
  // |y| = e^(g + C) from a differential equation: one family y = C e^g, not two cases
  const ab = absorbConstant(this.eq, v);
  if (!isErr(ab)) { this.apply(ab, 1.15); return; }
  // rename 2C to C before splitting, so both cases carry the same plain C
  if (symbols(this.eq).includes('C') && !ownC(this)) { const rc = renameConstant(this.eq); if (!isErr(rc)) { this.play([{ ...rc, auto: true }], () => this.afterSolve(v)); return; } }
  if (splitCases(this.eq, v)) { this.split(v); return; }
  // the letter cancelled: what's left is a plain fact, true or false
  const always = !symbols(this.eq).length && relOf(this.eq) !== 'expr' ? holds(this.eq, {}) : null;
  if (always !== null) {
    // one case of several: this case is empty, the others may not be
    const aCase = !!this.slot?.origin && this.slots.length > 1;
    this.say(always ? `${v} cancelled out, and ${toText(this.eq)} is always true: every ${v} works.` : aCase ? `${v} cancelled out, and ${toText(this.eq)} is never true, so this case has no solution. The other case is the next equation in the tree (Alt + →).` : `${v} cancelled out, and ${toText(this.eq)} is never true: no ${v} works, so there is no solution.`, !always);
    return;
  }
  const no = impossible(this.eq, v);
  this.say(no ?? why ?? `Got as far as I could isolating ${v}. Try a form (hold Tab) or a function (hold f).`, true);
}

/** what a solved line still wants: 2C is just C; an exponential bottom over a sum reads better shared
 *  out (e^x/3 + Ce^(−2x)); nothing left to simplify; and a sum reads from its plus term (C − x², not −x² + C) */
function lastTouches(app: App, solved: Eq): { steps: Checked[]; cur: Eq } {
  const steps: Checked[] = [];
  let cur = solved;
  const take = (r: CheckedResult | null, label?: string) => { if (r && !isErr(r) && key(r.eq) !== key(cur)) { steps.push({ ...r, auto: true, ...(label ? { label } : {}) }); cur = r.eq; } };
  if (!ownC(app)) take(renameConstant(cur));
  take(shareExponential(cur));
  take(tidy(cur), 'simplify');
  take(checked(cur, { eq: leadPositive(cur), label: 'simplify', hints: newHints(), factor: () => 1, select: null }));
  return { steps, cur };
}

/** a case worked out without playing it: its steps go on its own line, and the cases it splits into
 *  come back as more lines (at most `room` of them) */
function workOut(app: App, slot: Slot, v: string, room: number): Slot[] {
  const end = () => slot.steps[slot.at].eq;
  const put = (st: { eq: Eq; label: string; conditions?: string[]; auto?: boolean }) => {
    slot.steps.push({ eq: st.eq, label: st.label, conditions: [...new Set([...slot.steps[slot.at].conditions, ...(st.conditions ?? [])])], auto: st.auto });
    slot.at++;
  };
  const r = isolate(end(), v);
  if (Array.isArray(r)) r.forEach(put);
  if (solvedFor(end()) === v) { lastTouches(app, end()).steps.forEach(put); return []; }
  const c = splitCases(end(), v);
  if (!c || c.rest.length > room) return [];
  const from = here(slot), conditions = slot.steps[slot.at].conditions;
  const others = c.rest.map((e, j): Slot => ({ steps: [{ eq: leadPositive(e), label: `case ${j + 2}`, conditions: [...conditions] }], at: 0, sel: null, origin: slot.origin, from }));
  put({ ...c.first, eq: leadPositive(c.first.eq) });
  let left = room - others.length;
  return [slot, ...others].flatMap((sl, i) => { const more = workOut(app, sl, v, left); left -= more.length; return i ? [sl, ...more] : more; });
}

/** does this case lead to an answer that fits the original? Only a plain number can fail it. */
function works(e: Eq, v: string, origin: Eq, deep = 4): boolean {
  if (relOf(origin) !== '=' || symbols(origin).some(s => s !== v)) return true;
  const r = isolate(e, v), end = Array.isArray(r) && r.length ? r[r.length - 1].eq : e;
  if (solvedFor(end) !== v) {
    const c = deep ? splitCases(end, v) : null;
    return !c || [c.first.eq, ...c.rest].some(x => works(x, v, origin, deep - 1));
  }
  const val = evaluate(end.lhs.k === 'sym' && end.lhs.name === v ? end.rhs : end.lhs, {});
  return worksIn(origin, v, val) === 'yes';
}

/** split this equation into cases; the others become new equations. With v, solve every case too. */
export function split(this: App, v?: string, cases?: Cases) {
  const c = cases ?? splitCases(this.eq, v);
  if (!c) { this.refuse('Splitting needs |something| = b, or a product = 0.'); return; }
  if (this.slots.length + c.rest.length > 9) { this.refuse('Nine equations is the limit for now.'); return; }
  const origin = this.slot!.origin ?? this.steps[0].eq;
  const at = this.cur;
  // the cases come out of the step you split
  const from = here(this.slot!);
  // each case reads from its plus term: y = √(C − x²)
  c.first.eq = leadPositive(c.first.eq);
  c.rest = c.rest.map(e => leadPositive(e));
  // land on a case that works: an extraneous root (from squaring, or outside a log) waits in the tree
  if (v && !works(c.first.eq, v, origin)) {
    const good = c.rest.findIndex(e => works(e, v, origin));
    if (good >= 0) [c.first.eq, c.rest[good]] = [c.rest[good], c.first.eq];
  }
  this.apply(c.first, 1.1);
  const others = c.rest.map((e, j): Slot => ({ steps: [{ eq: e, label: `case ${j + 2}`, conditions: [...this.step.conditions] }], at: 0, sel: null, origin, from }));
  let room = 9 - this.slots.length - others.length;
  const added = others.flatMap(slot => { const more = v ? workOut(this, slot, v, room) : []; room -= more.length; return [slot, ...more]; });
  this.slots.splice(at + 1, 0, ...added);
  added.forEach((_, j) => this.judge(at + 1 + j));
  if (!this.slot!.origin) this.slot!.origin = origin;
  // the other cases go straight into the tree, in view, and into what is said under the line
  renderAnswer(this, null);
  this.renderTree();
  this.renderRail();
  this.save();
  const nums = others.map(sl => this.slots.indexOf(sl) + 1).join(' and ');
  if (!c.rest.length) this.say('One repeated root, so there is only one case.');
  else this.say(`${c.why[0].toUpperCase()}${c.why.slice(1)}: the ${c.rest.length > 1 ? 'others are' : 'other is'} equation ${nums}.`);
  if (v && solvedFor(this.eq) !== v) this.later(ms(450), () => this.solveFor(v));
}

/** a solved slot: does its answer work in the equation it came from? */
export function judge(this: App, i: number): string | null {
  const slot = this.slots[i];
  const e = slot.steps[slot.at].eq;
  const v = solvedFor(e);
  slot.bad = undefined;
  if (!v) return null;
  const rhs = e.lhs.k === 'sym' && e.lhs.name === v ? e.rhs : e.lhs;
  const origin = slot.origin ?? slot.steps[0].eq;
  if (relOf(origin) !== '=' || relOf(e) !== '=') return null;
  if (symbols(rhs).length || symbols(origin).some(s => s !== v)) return null;
  const x = evaluate(rhs, {});
  // what it equals has no value at all (a divergent ∫): the rail says so; nothing to test
  if (!Number.isFinite(x)) return null;
  const dom = this.domains[v];
  const outside = dom === 'positive' ? !(x > 0) : dom === 'nonneg' ? !(x >= 0) : dom === 'integer' ? Math.abs(x - Math.round(x)) > 1e-9 : false;
  if (outside) { slot.bad = `${v} = ${toText(rhs)} isn't ${DOMAIN_TEXT[dom!]}, so it is left out.`; return slot.bad; }
  const works = worksIn(origin, v, x);
  if (works === 'yes') return null;
  slot.bad = `${v} = ${toText(rhs)} doesn't work in the original ${toText(origin).replace(/sqrt\(/g, '√(')}${works === 'undefined' ? ' (it is undefined there)' : ''}, so it is not a solution.`;
  return slot.bad;
}

/** what a letter can be (the rail's card, or a click on it): every answer is judged again */
export function setDomain(this: App, v: string, next: Domain) {
  if ((this.domains[v] ?? 'real') === next) return;
  if (next === 'real') delete this.domains[v]; else this.domains[v] = next;
  setDomains(this.domains);
  sound.tick(2);
  this.slots.forEach((_, i) => this.judge(i));
  this.renderRail();
  this.save();
  this.say(`${v} is now ${DOMAIN_TEXT[next].replace('number', 'a number').replace('real a number', 'any real number')}. Sign questions and answers follow it.`);
}

/** Tab + b on a definition, or - in the f menu for any function of yours: a new equation with
 *  its inverse written out (f⁻¹(x) = …), coming off the definition */
export function addInverse(this: App, F?: string) {
  const d = F ? DEFS.get(F) : null;
  if (F && !d) { this.refuse(`${F} isn't defined.`); return; }
  if (F && DEFS.has(`${F}⁻¹`)) { this.refuse(`${F}⁻¹ is already written out.`); return; }
  if (d && d.param.includes(',')) { this.refuse(`${F} takes ${d.param.split(',').length} inputs, so it has no inverse function.`); return; }
  const inv = inverseFunction(d ? eq(call(F!, sym(d.param)), cloneFresh(d.body), 'def') : this.eq);
  if ('error' in inv) { this.refuse(inv.error); return; }
  if (this.slots.length >= 9) { this.refuse('Nine equations is the limit for now.'); return; }
  const home = (F && this.slots.find(sl => sl.steps.some(st => st.eq.rel === 'def' && st.eq.lhs.k === 'call' && st.eq.lhs.name === F))) || this.slot!;
  this.slots.push({ steps: [{ eq: inv, label: 'inverse', conditions: [] }], at: 0, sel: null, from: here(home) });
  this.cur = this.slots.length - 1;
  sound.commit();
  this.stage.clear();
  this.renderAll(null);
  this.save();
  const name = inv.lhs.k === 'call' ? inv.lhs.name : 'f⁻¹';
  this.say(`Equation ${this.cur + 1} is ${name}: it undoes ${name.replace('⁻¹', '')}.`);
}

/** the function definitions in your equations, for evaluating f(…) everywhere */
export function syncDefs(this: App) {
  DEFS.clear();
  for (let i = 0; i < this.slots.length; i++) {
    // a definition stays in force while you work on it (I(t) = … then d/dt both sides): the last
    // one on the way to the current step
    const slot = this.slots[i];
    const e = [...slot.steps.slice(0, slot.at + 1).map(st => st.eq)].reverse().find(q => q.rel === 'def');
    const ps = e && e.lhs.k === 'call' ? (e.lhs.arg.k === 'vec' ? e.lhs.arg.items : [e.lhs.arg]) : [];
    if (e && e.lhs.k === 'call' && ps.length && ps.every(a => a.k === 'sym')) DEFS.set(e.lhs.name, { param: ps.map(a => (a as { name: string }).name).join(','), body: e.rhs });
  }
  defsSig.v = [...DEFS].map(([F, d]) => `${F}(${d.param})=${key(d.body)}`).join(';');
}

const callName = (e: Eq): string | null => { let n: string | null = null; walk(e, m => { if (!n && m.k === 'call') n = `${m.name}(…)`; }); return n; };
