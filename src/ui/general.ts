// The general moves in the app: b names the aimed piece, p puts a value into a statement that
// holds for every value, hold Tab + n subs a piece in from equation n, and C does calculus to both
// sides. Each is one step in the tree; the shortcuts in C are chains of these.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { find, symbols, LETS, isDiff, Node, key, replace, walk, Eq, eq, num, cloneFresh, runsIn } from '../engine/ast';
import { parseExpr } from '../engine/parse';
import { divideOut, polyTarget, factorGuess } from '../engine/polytools';
import { asFunction, namesFor } from '../engine/names';
import { newHints } from '../engine/simplify';
import { isInf } from '../engine/small';
import { toText } from '../engine/print';
import { isErr, Checked, CheckedResult, checked, setDomains } from '../engine/moves';
import { movingIn, newD, restIn } from '../engine/halfway';
import { cardMath } from './mathlabel';
import { nameIt, subIn, putValue, tryValue, pointOf, valueParts, valueVar, holdsForEvery, integrateBoth, differentialsBoth, bothVar, Named, separateChain, ratesChain, characteristicChain, brief, timesOne, putBack, standsFor, knownPositive } from '../engine/general';
import { mathLabel } from './mathlabel';
import { isRadius } from '../engine/regions';
import { uCandidate, uSub } from '../engine/integrate';
import { letters, asPrime } from '../engine/leibniz';
import { compareCoefficients } from '../engine/systems';
import { ms } from './prefs';
import * as sheet from './sheet';
import { sound } from './sound';
import { here } from './tree';
import { Slot, $ } from './shared';
import type { App } from './app';
import { field } from './mathfield';


/** every letter used in any equation, so a new name never collides */
export function lettersInUse(this: App): string[] {
  return [...new Set(this.slots.flatMap((_, j) => symbols(this.eqOf(j))))];
}

/** b: the aimed piece gets a name, written where it stands (ui/writein.ts). f then b: as a function */
export function openName(this: App, fn = false) {
  const P = this.sel && this.sel !== 'eq' ? find(this.eq, this.sel) : null;
  if (!P || P.k === 'eq') return this.refuse('Aim at the piece to name first (arrows, or Space), then press b.');
  if (isInf(P)) return this.refuse(`${toText(P)} is not a number, so nothing can stand for it. Aim at another piece.`);
  if (this.slots.length >= 9) return this.refuse('Nine equations is the limit for now.');
  const taken = new Set(this.lettersInUse());
  this.openWriteIn(fn ? [asFunction(P, taken)] : namesFor(this.eq, P, taken));
}

/** the aimed piece called what is written */
export function nameResult(this: App, text: string): Named | { error: string } {
  const others = this.slots.flatMap((_, j) => (j === this.cur ? [] : symbols(this.eqOf(j))));
  return nameIt(this.eq, this.sel, text, others);
}

/** what a letter stands for, as an equation of its own beside the one it was brought into */
export function addDefinition(this: App, def: Eq, named: Slot['named']) {
  this.slots.push({ steps: [{ eq: def, label: 'name', conditions: [] }], at: 0, sel: null, from: here(this.slot!), named });
  sound.commit();
  this.renderAll(null);
  this.save();
}

/** a name taken: the step in this equation, then the name as an equation of its own beside it */
export function addName(this: App, r: Named, opts: Parameters<App['apply']>[2] = {}) {
  // a function you already have, at some value, or another letter for an ∫ to run over
  if (r.alone) { this.apply(r.step, 1.05, opts); return; }
  // the equation itself becomes the definition (I = ∫ … turned into I(t) = ∫ …)
  if (r.inPlace) {
    if (!this.apply(r.step, 1.05, opts)) return;
    this.syncDefs();
    this.say(`${r.note ? r.note + '. ' : ''}${brief(r.def.lhs)} = ${brief(r.def.rhs)}. C d differentiates both sides; p puts in a value; ${toText(r.def.lhs).replace(/\(.*/, '')}(…) works in any equation.`);
    return;
  }
  // a bound letter (x in ∫₀¹ … dx) stays as it is here: only the name is new
  if (key(r.step.eq) !== key(this.eq) && !this.apply(r.step, 1.05, opts)) return;
  const kind = r.def.rel === 'def' ? 'fn' : r.letter ? 'letter' : r.def.lhs.k === 'sym' && symbols(r.def.rhs).length === 0 ? 'param' : 'expr';
  // a new letter for a piece of plain algebra is a note on the side, not an equation (user 2026-11-28);
  // with an integral here it stays an equation, for C k (du = … dx) and the u-substitution
  let integral = false;
  walk(this.eq, n => { if (n.k === 'int') integral = true; });
  if (kind === 'letter' && !integral && r.def.lhs.k === 'sym') {
    this.step.side = r.def;
    this.syncLets();
    this.renderAll(null);
    this.save();
    return this.say(`${brief(r.def.lhs)} = ${brief(r.def.rhs)} is kept on the side (left panel). Tab + u puts it back.`);
  }
  this.addDefinition(r.def, kind);
  this.syncLets();
  const n = this.slots.length;
  const what = `${brief(r.def.lhs)} = ${brief(r.def.rhs)}`;
  this.say(kind === 'param'
    ? `Equation ${n}: ${what}, the value you want in the end. This one now holds for every ${toText(r.def.lhs)}.`
    : kind === 'fn' ? `${r.note ? r.note + '. ' : ''}Equation ${n}: ${what}. C d differentiates both sides; p puts in a value.`
    : isRadius(this.eq) ? `Equation ${n}: ${what}. C p goes round: dx dy is r dr dθ.`
    // an integral half in the new letter: its d comes next, here
    : !isErr(newD(this.eq, null)) ? `Equation ${n}: ${what}. C k changes the d of the integral to go with it.`
    : !isErr(restIn(this.eq, null)) ? `Equation ${n}: ${what}, and the integral runs over it now. C x writes what is left of the old letter in it.`
    : kind === 'letter' ? `Equation ${n}: ${what}. Hold Tab + ${n} puts it back.`
    : `Equation ${n}: ${what}. Hold Tab + ${n} subs it in here.`);
}

/** p: put a value into a statement that holds for every value, as an equation of its own */
export function openValue(this: App) {
  // nothing to go by: the box opens empty, for x = 3, y = 4, dx/dt = 2 (a bare value is the first letter's)
  const guess = valueVar(this.eq, this.sel);
  const v = guess ?? symbols(this.eq).find(w => w !== 'C' && !isDiff(w));
  if (!v) return this.refuse('There is no letter here to put a value in for.');
  // on an equation that says which v works, a value is tried (true or false) instead of giving a new equation
  this.valueCheck = !holdsForEvery(this.eq, v);
  this.opKind = 'value';
  this.valueOf = v;
  this.closeHub(false);
  this.setMode('op');
  const input = field('op-input');
  input.value = guess ? '0' : '';
  $('op').hidden = false;
  this.place($('op'));
  input.focus();
  input.select();
  this.onOpType();
  this.renderHints();
}

export function commitValue(this: App) {
  const text = field('op-input').value;
  if (this.valueCheck) {
    const t = tryValue(this.eq, this.valueOf!, text);
    if ('error' in t) return this.refuse(t.error);
    this.closeOp();
    if (t.holds) sound.commit(); else sound.refuse();
    return this.say(t.text, t.holds === false);
  }
  this.putIn(this.valueOf!, text);
}

/** the equation at this value of v, as an equation of its own (p, and a slider's button) */
export function putIn(this: App, v: string, text: string) {
  const r = putValue(this.eq, v, text);
  if ('error' in r) return this.refuse(r.error);
  if (this.mode === 'op') this.closeOp();
  if (this.slots.length >= sheet.MAX_EQUATIONS) return this.refuse('Nine equations is the limit for now.');
  const parts = valueParts(text, v, this.eq);
  const at = 'error' in parts ? text.trim() : parts.map(([w, t]) => `${w} = ${t.trim().replace(/-/g, '−')}`).join(', ');
  this.slots.push({ steps: [{ eq: r, label: `at ${at}`, conditions: [], rule: 'put in a value', dir: '⇒' }], at: 0, sel: null, from: here(this.slot!) });
  this.cur = this.slots.length - 1;
  sound.commit();
  this.sel = null;
  this.stage.clear();
  this.renderAll(null);
  this.entrance();
  this.save();
  this.say(`Equation ${this.cur + 1}: at ${at}. s tidies it; Tab u unfolds a function.`);
}

/** Tab + q on a polynomial: take out a factor you type, P = (x − 2)·Q + R */
export function openDivide(this: App) {
  const id = polyTarget(this.eq, this.sel);
  if (!id) return this.refuse('Aim at a sum (6x + 9, x³ − 2x − 4) or a number (12), then Tab + q takes out a factor you type.');
  this.opKind = 'divide';
  this.divideAt = id;
  this.closeHub(false);
  this.setMode('op');
  const input = field('op-input');
  input.value = factorGuess(find(this.eq, id)!);
  $('op').hidden = false;
  this.place($('op'));
  input.focus();
  input.select();
  this.onOpType();
  this.renderHints();
}

export function divideResult(this: App): CheckedResult {
  const text = field('op-input').value.trim();
  const target = this.divideAt ? find(this.eq, this.divideAt) : null;
  if (!target) return { error: 'Aim at a polynomial first.' };
  let d: Node;
  try { d = parseExpr(text); } catch (e) { return { error: (e as Error).message }; }
  const r = divideOut(target, d);
  if ('error' in r) return r;
  // what is left over says whether the factor was one: 0 left means its root is a root
  const left = r.k === 'add' ? toText(r.terms[r.terms.length - 1]) : null;
  return checked(this.eq, { eq: replace(this.eq, target.id, r), label: `take out ${toText(d)}${left ? `, ${left} left over` : ''}`, rule: 'take out a factor', hints: newHints(), factor: () => 1, select: r.id });
}

export function commitDivide(this: App) {
  const r = this.divideResult();
  if (isErr(r)) return this.refuse(r.error);
  this.closeOp();
  this.apply(r, 1.05);
}

/** Tab + m: multiply the aimed piece by A/A, A typed (e⁻ˣ, √x − 1, the conjugate…) */
export function openOne(this: App) {
  if (!this.sel || this.sel === 'eq') return this.refuse('Aim at the piece to multiply by 1 (a fraction, usually), then Tab + m.');
  this.opKind = 'one';
  this.oneAt = this.sel;
  this.closeHub(false);
  this.setMode('op');
  const input = field('op-input');
  input.value = '';
  $('op').hidden = false;
  this.place($('op'));
  input.focus();
  this.onOpType();
  this.renderHints();
}

export function oneResult(this: App): CheckedResult {
  const text = field('op-input').value.trim();
  if (!text) return { error: 'Type what goes on top and below: e^(-x), sqrt(x) - 1, …' };
  return timesOne(this.eq, this.oneAt, text);
}

export function commitOne(this: App) {
  const r = this.oneResult();
  if (isErr(r)) return this.refuse(r.error);
  this.closeOp();
  this.apply(r, 1.05);
}

/** what the box shows while you type, for b, p, Tab q, Tab m and Tab = */
export function onNameType(this: App) {
  const note = $('op-note'), symEl = $('op-sym');
  /** the line it gives, set as maths */
  const gives = (e: Eq) => { note.classList.add('made'); note.replaceChildren(cardMath(e, 15, 300, 40)); };
  if (this.opKind === 'one') {
    const r = this.oneResult();
    symEl.textContent = '× 1 as';
    $('op').classList.toggle('bad', isErr(r));
    note.textContent = isErr(r) ? r.error : `${r.label} · Enter`;
    this.peek = isErr(r) ? null : r.eq;
  } else if (this.opKind === 'divide') {
    const r = this.divideResult();
    symEl.textContent = 'take out';
    $('op').classList.toggle('bad', isErr(r));
    note.textContent = isErr(r) ? r.error : r.label.includes('left over') ? `${r.label.split(', ')[1]}: not a factor · Enter` : 'a factor, nothing left over · Enter';
    this.peek = isErr(r) ? null : r.eq;
  } else {
    const text = field('op-input').value;
    // "t = 0" names its own letter, so the box only shows "t =" before a bare value
    const point = text.split(',').length;
    const at = point > 1 ? pointOf(this.eq).slice(0, point) : [this.valueOf!];
    symEl.replaceChildren(...(/[=→>]/.test(text) ? ['put in'] : [...at.flatMap((w, i) => [i ? ', ' : '', mathLabel(w, 17)]), ' =']));
    if (this.valueCheck) {
      const t = text.trim() ? tryValue(this.eq, this.valueOf!, text) : { error: 'Type a value to try.' };
      $('op').classList.toggle('bad', 'error' in t);
      note.textContent = 'error' in t ? t.error : `${t.text} · Enter`;
    } else {
      const r = text.trim() ? putValue(this.eq, this.valueOf!, text) : { error: 'Type a value.' };
      $('op').classList.toggle('bad', 'error' in r);
      if ('error' in r) note.textContent = r.error; else gives(r);
    }
    this.peek = null;
  }
  this.renderMain({ quick: true });
}

/* ---------- sub in ---------- */

/** hold Tab + n: a piece of this equation replaced using equation n */
export function substituteFrom(this: App, j: number) {
  if (sheet.areCases(this, this.cur, j)) return this.refuse(`Equation ${j + 1} is another case of the same split: one or the other holds, not both, so it can't go into this one.`);
  const r = subIn(this.eq, this.eqOf(j), this.sel, `Equation ${j + 1}`);
  if (!isErr(r)) this.flyFrom(j);
  this.applyTidy(r, 1.2);
}

/* ---------- calculus to both sides ---------- */

/** C + i on an equation with no integral to work out: ∫ … dv of both sides */
export function integrateBothKey(this: App) {
  const v = bothVar(this.eq, this.sel);
  if (!v) return this.refuse('Aim at the letter to integrate by.');
  this.apply(integrateBoth(this.eq, v), 1.1);
}

/** C + k: take the differential of both sides (u = x² gives du = 2x dx) */
export function differentialsKey(this: App) {
  this.apply(differentialsBoth(this.eq, this.moving()), 1.1);
}

/** the letters that change along equation i: all of them, but with u named in an ∫ over x, those two */
export function moving(this: App, i = this.cur): string[] | undefined {
  return this.slots[i]?.named === 'letter' ? movingIn(this.eqOf(i), this.slots.map((_, k) => this.eqOf(k))) : undefined;
}

/** named letters in force, for the safety net and for putting them back at the end:
 *  u → x² (a letter named from a piece); x → sin θ (a letter set to an expression) */
export function syncLets(this: App) {
  LETS.clear();
  this.slots.forEach(s => {
    if (s.named !== 'letter' && s.named !== 'expr') return;
    const n = standsFor(s.steps[0].eq);
    if (n) LETS.set(n.letter, n.is);
  });
  for (const d of this.sideNames()) if (d.lhs.k === 'sym') LETS.set(d.lhs.name, d.rhs);
  this.syncDomains();
}

const positives = new WeakMap<Eq, string | null>();
/** what each letter can be: what you said on the left, and what a line says of itself (I = ∫ e^(−x²) dx) */
export function syncDomains(this: App) {
  const says = this.slots.map(s => s.steps[0].eq).map(e => { if (!positives.has(e)) positives.set(e, knownPositive(e)); return positives.get(e)!; }).filter(Boolean) as string[];
  this.known = { ...Object.fromEntries(says.map(v => [v, 'positive' as const])), ...this.domains };
  setDomains(this.known);
}

/** the names kept on the side (b on a piece of algebra), from the steps up to where each equation is */
export function sideNames(this: App): Eq[] {
  const out: Eq[] = [];
  this.slots.forEach(s => s.steps.slice(0, s.at + 1).forEach(st => { if (st.side) out.push(st.side); }));
  return out;
}

/** the letters named from a piece (u = x²), to put back once the work in u is done */
export function namedLetters(this: App): Record<string, Node> {
  const out: Record<string, Node> = {};
  this.slots.forEach(s => { if (s.named === 'letter' && s.steps[0].eq.lhs.k === 'sym') out[s.steps[0].eq.lhs.name] = s.steps[0].eq.rhs; });
  return out;
}


/** a step in another equation, without going there (a shortcut working on two equations) */
export function stepIn(this: App, j: number, r: Checked) {
  const keep = this.cur;
  this.cur = j;
  sheet.addStep(this, r, {});
  this.cur = keep;
  sound.move(1.1);
  this.renderTree();
  this.save();
}

/** the u-substitution's moves without playing them: the reason one would fail, or null */
function dryUSub(named: Eq, def: Eq, letter: string): string | null {
  const had = LETS.get(letter);
  LETS.set(letter, def.rhs);
  try {
    const d = differentialsBoth(def, movingIn(def, [named]));
    if (isErr(d)) return d.error;
    const s = newD(named, null);
    if (isErr(s)) return s.error;
    // the shortcut promises an integral all in the new letter: x⁴ left in ∫ x⁴/(8√u) du is written in
    // u too, when it can be
    const rest = leftOver(s.eq, def, letter) ? restIn(s.eq, null) : s;
    return isErr(rest) ? rest.error : null;
  } finally { if (had) LETS.set(letter, had); else LETS.delete(letter); }
}

/** is some of the old letter still in the integral against the new one */
function leftOver(e: Eq, def: Eq, letter: string): boolean {
  let left = false;
  walk(e, n => { if (n.k === 'int' && n.v === letter) left ||= symbols(n.arg).includes(runsIn(symbols(def.rhs))); });
  return left;
}

/** C + u, the shortcut: name the inside u, take the differentials of u = g, sub them in, and write what
 *  is left of x in u. General steps, each in the tree; e then integrates in u and puts x back. */
export function uSubShortcut(this: App, then?: () => void, piece?: Node): boolean {
  const g = piece ?? uCandidate(this.eq, then ? null : this.sel);
  if (!g) { if (then) return false; const r = uSub(this.eq, this.sel).move; this.refuse(isErr(r) ? r.error : 'No inside function whose derivative is also there.'); return false; }
  if (this.slots.length >= 9) { if (!then) this.refuse('Nine equations is the limit for now.'); return false; }
  const taken = new Set(this.lettersInUse());
  const letter = ['u', 'w', 's', 'v', 'z'].find(c => !taken.has(c)) ?? 'q';
  const n = nameIt(this.eq, g.id, letter, [...taken]);
  if ('error' in n) { if (!then) this.refuse(n.error); return false; }
  // try all the moves first: a chain that stops halfway leaves the integral in two letters
  const tried = dryUSub(n.step.eq, n.def, letter);
  if (tried) { if (!then) this.refuse(tried); return false; }
  this.addName(n);
  const j = this.slots.length - 1;
  this.later(ms(560), () => {
    this.syncLets();
    const d = differentialsBoth(this.eqOf(j), this.moving(j));
    if (isErr(d)) return this.refuse(d.error);
    this.stepIn(j, d);
    this.later(ms(560), () => {
      this.sel = null;
      this.flyFrom(j);
      this.applyTidy(newD(this.eq, null), 1.2);
      const old = runsIn(symbols(n.def.rhs)), rest = leftOver(this.eq, n.def, letter);
      const done = () => {
        const moves = `name ${letter} = ${toText(n.def.rhs)}, its differentials, sub them in${rest ? `, then what is left of ${old}` : ''}`;
        const ends = (() => { let yes = false; walk(this.eq, m => { if (m.k === 'int' && m.v === letter && m.lo) yes = true; }); return yes; })();
        this.say(`One move at a time: ${moves}.${then ? '' : ends ? ` Its ends are in ${letter} too, so ${old} never has to come back.` : ` Shift + ↑ integrates it, and e puts ${old} back.`}`);
        if (then) this.later(ms(560), then);
      };
      if (!rest) return done();
      this.later(ms(560), () => { this.applyTidy(restIn(this.eq, null), 1.15); done(); });
    });
  });
  return true;
}

/** C + s, the shortcut: in differentials, then everything in y on the left */
export function separateShortcut(this: App) {
  const L = letters(asPrime(this.eq));
  if (!L) return this.refuse('Separating needs a first-order equation with y′ in it.');
  const steps = separateChain(this.eq, L.y, L.x);
  if (!Array.isArray(steps)) return this.refuse(steps.error);
  this.play(steps, () => this.say('Separated. C i integrates both sides.'));
}

/** C + t, the shortcut: the differentials of both sides, then ÷ dt */
export function ratesShortcut(this: App) {
  const steps = ratesChain(this.eq);
  if (!Array.isArray(steps)) return this.refuse(steps.error);
  this.play(steps, () => this.say('Every letter changes with time. p puts values in, like r = 3, dr/dt = 2.'));
}

/** C + r, the shortcut: try y = e^(rx), work out the slopes, take e^(rx) out and divide it away */
export function characteristicShortcut(this: App) {
  const L = letters(asPrime(this.eq));
  if (!L) return this.refuse('Needs y″, y′ and y.');
  const steps = characteristicChain(this.eq, L.y);
  if (!Array.isArray(steps)) return this.refuse(steps.error);
  // the trial is a question of its own (when does e^(rx) solve it?), so it goes in a new equation
  // and the differential equation stays as it is
  const [trial, ...rest] = steps;
  const problem = sheet.place(this, trial.eq, true, here(this.slot!));
  if (problem) return this.refuse(problem);
  this.slot!.steps[0].label = trial.label;
  sound.commit();
  this.sel = null;
  this.stage.clear();
  this.renderAll(null);
  this.entrance();
  this.save();
  this.later(ms(420), () => this.play(rest, () => this.say(`Equation ${this.cur + 1}: when e^(rx) solves it. e solves for r; each root gives e^(rx), and C g on equation 1 writes the general solution.`)));
}


/** Tab + e: compare coefficients of v. The first equation is the step here; the others go
 *  beside it as equations of their own, ready for Tab + k (eliminate) or sub in */
export function compareKey(this: App, v: string) {
  const r = compareCoefficients(this.eq, v);
  if (isErr(r.first)) return this.refuse(r.first.error);
  if (this.slots.length + r.rest.length > 9) return this.refuse('Nine equations is the limit for now.');
  const from = here(this.slot!);
  if (!this.apply(r.first, 1.1)) return;
  r.rest.forEach(q => this.slots.push({ steps: [{ eq: q, label: `coefficients of ${v}`, conditions: [], rule: 'compare coefficients', dir: '⇒' }], at: 0, sel: null, from }));
  sound.commit();
  this.renderAll(null);
  this.save();
  const n = r.rest.length + 1;
  this.say(n === 1 ? `One power of ${v} to match: this equation.` : `${n} equations, one for each power of ${v}: this one and ${r.rest.map((_, i) => this.slots.length - r.rest.length + i + 1).join(', ')}. Tab + k eliminates with another.`);
}

/** Tab: work on the aimed piece by itself, as an expression of its own linked to this one (user 2026-11-28) */
export function focusAside(this: App) {
  const piece = this.sel && this.sel !== 'eq' ? find(this.eq, this.sel) : null;
  if (!piece) return this.refuse('Aim at the piece you want to work on by itself.');
  if (this.slots.length >= 9) return this.refuse('Nine equations is the limit for now.');
  const src = here(this.slot!);
  const n = this.cur + 1;
  this.slots.push({ steps: [{ eq: eq(cloneFresh(piece), num(0), 'expr'), label: 'on the side', conditions: [] }], at: 0, sel: null, from: src, focus: { slot: src.slot, piece: piece.id } });
  this.cur = this.slots.length - 1;
  sound.commit();
  this.sel = null;
  this.stage.clear();
  this.renderAll(null);
  this.entrance();
  this.save();
  this.say(`${brief(piece)} on its own. Work on it with any move; Tab puts it back into equation ${n}.`);
}

/** the pieces taken aside from equation i that can go back now: where they go and what comes back */
export function asideFor(this: App, i: number): { from: number; piece: string; worked: Node; move: CheckedResult }[] {
  const uid = this.slots[i]?.uid;
  if (!uid) return [];
  const e = this.eqOf(i);
  return this.slots.flatMap((s, j) => {
    if (!s.focus || s.focus.slot !== uid) return [];
    const worked = this.eqOf(j).lhs;
    // what working on it assumed (x ≠ 1 from cancelling) holds where it goes back too
    const conds = s.steps.slice(0, s.at + 1).flatMap(st => st.conditions);
    const move = putBack(e, s.focus.piece, worked, [...new Set(conds)]);
    return isErr(move) || key(move.eq) === key(e) ? [] : [{ from: j, piece: s.focus.piece, worked, move }];
  });
}
