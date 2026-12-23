// The calculus hub (C): derivatives a rule at a time, limits, both sides, critical points.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { find, relOf, key, Eq, Node, Sum, sym, symbols, walk, num, cloneFresh, eq as mkEq, grad, findPath, replace } from '../engine/ast';
import { toText } from '../engine/print';
import { parseExpr } from '../engine/parse';
import { odeKind, separate, linearSteps, generalSolution } from '../engine/ode';
import { isErr, Checked, CheckedResult, checked } from '../engine/moves';
import { expandAll } from '../engine/rewrite';
import { simplify, newHints } from '../engine/simplify';
import { frac } from '../engine/ast';
import { formsFor } from '../engine/forms';
import { asPrime, hasDifferentials, integrateDifferentials, toDifferentials, letters, slopeVar } from '../engine/leibniz';
import { tidy } from '../engine/isolate';
import { asQuotient, conjugateLim, divideHighest, expLog, lhopital, limTarget, plugIn } from '../engine/limits';
import { criticalOf, levelsOff, valueThere } from '../engine/extremes';
import { derivStep, finishCalc, hasCalc, calcVar, bothSides, heldStill, hiddenHeight, slopeOfHeight, definitionForm, calcVars, gradStep, crossStep, dotStep, hasCross, gradientZero, lagrange, components } from '../engine/calcmoves';
import { ratioTest, taylor } from '../engine/seriesmoves';
import { asCurve, crossingOf, newtonStep, nextGuess } from '../engine/newton';
import { slopeAlong, surfaceOf, tangentPlane, volumeUnder } from '../engine/surfaces';
import { tangentLine, touchedBy } from '../engine/tangent';
import { overPath } from '../engine/fields';
import { waysFor, Way } from '../engine/ways';
import { bothVar, differentialsBoth, integrateBoth, ratesChain } from '../engine/general';
import { knownSum, sumForms } from '../engine/sums';
import { leadingStep } from '../engine/leading';
import { writeOutDots, moreTerms, fewerTerms, foldBack, crossOut, foldTerms } from '../engine/series';
import { ms } from './prefs';
import { isInf } from '../engine/small';
import { otherHalf } from '../engine/tricks';
import { sound } from './sound';
import * as sheet from './sheet';
import { here } from './tree';
import { newtonFace, planeFace, tangentFace, volumeFace } from './calcsigns';
import { Tech } from './shared';
import type { App } from './app';

/** the sections of the C hub, in order, with an example of what to type for each */
export const CALC_GROUPS: { name: string; example: string }[] = [
  { name: 'Derivatives', example: 'an expression like x^2 sin(x), or d/dx (…)' },
  { name: 'Integrals', example: 'int x^2 dx, or int_0^1 x^2 dx' },
  { name: 'Sums', example: 'sum_{n=1}^∞ 1/n^2' },
  { name: 'Products', example: 'prod_{k=1}^5 k' },
  { name: 'Limits', example: 'lim x->0 sin(x)/x' },
  { name: 'Applications', example: 'y = x^2 - 4x + 3: where it is level, the line that touches it, the area under it' },
  { name: 'Differential equations', example: "y' = x y, or y'' + 4y = cos(x)" },
  { name: 'Vectors', example: 'a path <cos(t), sin(t)>, an arrow <3, 4>, or a field <-y, x>' },
  { name: 'Matrices', example: '[1 2; 3 4], or [1 2 | 5; 3 4 | 6]' },
];

const first = (r: CheckedResult, or: () => CheckedResult): CheckedResult => { const s = isErr(r) ? or() : r; return isErr(s) ? r : s; };
export function calcTechniques(this: App): Tech[] {
  const eq = this.eq;
  const aimed = this.sel && this.sel !== 'eq' ? find(eq, this.sel) : null;
  const v = calcVar(eq, aimed?.k === 'sym' ? aimed.name : null);
  const rel = relOf(eq);
  const out: Tech[] = [];
  // lead: what C opens on (the piece in progress, or the first thing to do with this one).
  // A shortcut is a chain of the general moves (it plays each one into the tree); the rest are
  // single facts: one rule, definition or theorem, where you aimed.
  const add = (group: string, t: Omit<Tech, 'group'>) => out.push(Object.assign(t, { group })); // (not a copy: a move may be worked out when asked for)
  // a path, an arrow or a field: cards of its own
  if (this.vectorTechniques(add) || this.curveTechniques(add)) return out;
  const isFn = rel === 'expr' || rel === 'def';
  const isEq = rel === '=' || rel === 'def';
  // z = f(x, y): a height over a plane, with slopes, a gradient and a plane that touches it
  const S = hasCalc(eq) ? null : surfaceOf(eq), high = S && rel === '=';
  const vs = isFn || S ? calcVars(eq) : [];
  const field = rel === 'expr' && eq.lhs.k === 'vec' && !hasCalc(eq);
  const multi = (vs.length >= 2 || !!high) && !hasCalc(eq) && !field;
  const fresh = isFn && !hasCalc(eq) && !!v && !multi && !field;
  const diffs = hasDifferentials(eq);
  const slopes = !!letters(eq) && !diffs;
  // dy/dx and dy = … dx are read as y′ for choosing a method
  const ode = hasCalc(eq) ? null : odeKind(asPrime(eq), slopeVar(eq));
  const bv = bothVar(eq, this.sel);

  // Derivatives
  let rate = false;
  walk(eq, n => { if (n.k === 'deriv' && !n.under) rate = true; });
  if (rate) {
    const r = derivStep(eq, this.sel);
    add('Derivatives', { lead: true, key: 'd', label: isErr(r) ? 'next rule' : r.label, ok: !isErr(r), move: r, run: () => this.apply(derivStep(this.eq, this.sel), 1.1) });
    const def = definitionForm(eq, this.sel);
    add('Derivatives', { key: 'h', label: 'definition (h → 0)', ok: !!def, move: def ?? undefined, run: () => { const d = definitionForm(this.eq, this.sel); if (d) this.apply(d, 1.15); } });
  } else if (multi) {
    const pv = aimed?.k === 'sym' && vs.includes(aimed.name) ? aimed.name : vs[0];
    if (high) for (const w of [pv, ...vs.filter(w => w !== pv)].slice(0, 3)) add('Derivatives', { lead: w === pv, near: w !== pv, key: w === pv ? 'd' : w, label: `∂/∂${w}`, ok: true, makes: () => slopeAlong(surfaceOf(eq)!, w), run: () => this.addWork(slopeAlong(surfaceOf(this.eq)!, w), `partial derivative in ${w}`) });
    // y changing along with x after all: the slope along a path on it
    const along = high && bv ? bothSides(eq, bv, []) : null;
    if (along && !isErr(along)) add('Derivatives', { key: 'c', label: `d/d${bv}, everything changing with ${bv}`, ok: true, move: along, run: () => this.apply(bothSides(this.eq, bothVar(this.eq, this.sel)!, []), 1.1) });
  } else if (!fresh && isEq && !field && !diffs) {
    const r = bv ? bothSides(eq, bv) : { error: '' };
    add('Derivatives', { key: 'd', label: `d/d${bv ?? 'x'} both sides`, ok: !isErr(r), why: isErr(r) ? r.error || undefined : undefined, move: r, run: () => this.apply(bothSides(this.eq, bothVar(this.eq, this.sel)!), 1.1) });
    // the constants of it changing too, when that is what is meant
    const held = bv ? heldStill(eq, bv) : [], every = held.length ? bothSides(eq, bv!, []) : null;
    if (every && !isErr(every)) add('Derivatives', { key: 'c', label: `d/d${bv}, ${held.join(', ')} changing too`, ok: true, move: every, run: () => this.apply(bothSides(this.eq, bothVar(this.eq, this.sel)!, []), 1.1) });
    // x³ + y³ + z³ = 6xyz: z is a height over x and y, with a slope along each while the other is held
    const H = hiddenHeight(eq);
    for (const w of H?.vs.slice(0, 3) ?? []) add('Derivatives', { key: w === 't' ? '' : w, near: true, label: `∂${H!.name}/∂${w}, ${H!.vs.filter(u => u !== w).join(', ')} held still`, ok: true, move: slopeOfHeight(eq, w), run: () => this.apply(slopeOfHeight(this.eq, w), 1.1) });
  }
  if (isEq && !rate && !field && !diffs && (high || !multi)) {
    const rates = hasCalc(eq) || symbols(eq).length < 2 ? null : ratesChain(eq);
    if (Array.isArray(rates)) add('Derivatives', { key: 't', label: 'rates: every letter changes with t', shortcut: true, ok: true, move: rates[1], run: () => this.ratesShortcut() });
  }
  // y = x², x² + y² = 25: the line that touches it at a point (Shift + V finds one by walking there)
  const by = rate || field ? null : touchedBy(eq);
  if (by) add('Applications', { key: 'l', label: 'tangent line', ok: true, face: () => tangentFace(by), run: () => {}, ask: this.asks(`at ${by.join(', ')} =`, by.length > 1 ? 'a point on it' : 'a number, like 2', text => { const p = listed(text); return 'error' in p ? p : tangentLine(this.eq, p); }, 'line that touches it', true) });
  // x² = 2x + 3: the curve it is a crossing of, and Newton's method down its tangents, a line at a time
  const X = isEq ? crossingOf(eq) : null, more = isEq && !X ? nextGuess(eq, this.slots.flatMap(s => s.steps.map(t => t.eq))) : null;
  if (X) {
    add('Applications', { key: 'y', label: `its curve: ${X.v} where it crosses 0`, ok: true, makes: () => asCurve(X), run: () => this.addWork(asCurve(crossingOf(this.eq)!), 'curve of it') });
    add('Applications', { key: 'n', label: "Newton's method", ok: true, face: () => newtonFace(X.v), run: () => {}, ask: this.asks(`${X.v} is near`, 'a guess, like 2', text => { const p = listed(text); return 'error' in p ? p : p.length === 1 ? newtonStep(crossingOf(this.eq)!, p[0]) : { error: 'One number is enough, like 2.' }; }, 'next guess, where the tangent meets the axis', true) });
  }
  if (more) {
    const step = () => { const g = nextGuess(this.eq, this.slots.flatMap(s => s.steps.map(t => t.eq))); return g ? newtonStep(g.of, g.from, g.n) : { error: 'The equation it is a guess of is gone.' }; };
    add('Applications', { lead: true, key: 'n', label: "the next guess, by Newton's method", ok: true, makes: step, run: () => this.addWork(step(), 'next guess', true) });
  }
  // the differentials of both sides: u = x² gives du = 2x dx; y′ = f gives dy = f dx
  if (isEq && !diffs && !hasCalc(eq)) {
    const r = slopes ? toDifferentials(eq) : differentialsBoth(eq, this.moving());
    add('Derivatives', { key: 'k', label: slopes ? 'as differentials: dy = … dx' : 'differentials of both sides', ok: !isErr(r), move: r, run: () => (slopes ? this.apply(toDifferentials(this.eq), 1.1) : this.differentialsKey()) });
  }
  // A′ = 100 − 4x: where A peaks or bottoms out, as an equation of its own
  const L0 = isEq && !high && !hasCalc(eq) ? levelsOff(eq) : null;
  if (L0) add('Applications', { lead: true, key: 'm', label: `critical points (${L0.y}′ = 0)`, ok: true, makes: () => L0.eq, run: () => { const l = levelsOff(this.eq); if (l) this.addWork(l.eq, `critical points of ${l.y}`); } });
  // V = x(12 − 2x)²: the same in one go; and on x = 2, what V is there and whether it is a peak
  const run = isEq && rel === '=' && !high && !hasCalc(eq) && bv ? criticalOf(eq, bv) : { error: '' }, there = isEq && !high && !hasCalc(eq) ? valueThere(eq, this.slots.flatMap(s => s.steps.map(t => t.eq))) : null;
  if (!('error' in run)) add('Applications', { key: 'm', label: `critical points (slope = 0)`, shortcut: true, ok: true, makes: () => run, run: () => this.addWork(criticalOf(this.eq, bv!), 'critical points') });
  if (there) add('Applications', { lead: true, key: 'v', label: there.kind ? `${there.name} at this ${there.kind}` : `${there.name} there`, ok: true, makes: () => there.eq, run: () => this.addWork(there.eq, `value of ${there.name} there${there.kind ? `, a ${there.kind}` : ''}`) });
  if (fresh) add('Applications', { key: 'm', label: 'critical points (f′ = 0)', shortcut: true, ok: true, makes: () => criticalOf(eq, v!), run: () => this.addWork(criticalOf(this.eq, v!), 'critical points') });

  // Limits
  if (has(eq, 'lim')) {
    const p = plugIn(eq, this.sel), l = lhopital(eq, this.sel);
    add('Limits', { lead: true, key: 'p', label: 'plug in', ok: !isErr(p), why: isErr(p) ? p.error : undefined, move: p, run: () => this.apply(plugIn(this.eq, this.sel), 1.1) });
    add('Limits', { key: 'l', label: "L'Hôpital", ok: !isErr(l), why: isErr(l) ? l.error : undefined, move: l, run: () => this.apply(lhopital(this.eq, this.sel), 1.1) });
    // the other forms made ready for L'Hôpital: 0·∞ as a fraction, 1^∞ (0⁰, ∞⁰) with the power brought down
    const q = asQuotient(eq, this.sel), x = expLog(eq, this.sel), hp = divideHighest(eq, this.sel), cj = first(conjugateLim(eq, this.sel), () => otherHalf(eq, this.sel, 'lim'));
    add('Limits', { key: 'h', label: isErr(hp) ? '÷ highest power' : hp.label, ok: !isErr(hp), why: isErr(hp) ? hp.error : undefined, move: hp, run: () => this.apply(divideHighest(this.eq, this.sel), 1.1) });
    add('Limits', { key: 'j', label: isErr(cj) ? 'times the conjugate' : cj.label, ok: !isErr(cj), why: isErr(cj) ? cj.error : undefined, move: cj, run: () => this.apply(first(conjugateLim(this.eq, this.sel), () => otherHalf(this.eq, this.sel, 'lim')), 1.1) });
    add('Limits', { key: 'q', label: '0·∞ as a fraction', ok: !isErr(q), why: isErr(q) ? q.error : undefined, move: q, run: () => this.apply(asQuotient(this.eq, this.sel), 1.1) });
    const L = limTarget(eq, this.sel), lt: CheckedResult = L ? leadingStep(eq, L) : { error: 'No limit here.' };
    add('Limits', { key: 't', label: 'leading terms', ok: !isErr(lt), why: isErr(lt) ? lt.error : undefined, move: lt, run: () => this.apply(leadingStep(this.eq, limTarget(this.eq, this.sel)!), 1.1) });
    add('Limits', { key: 'g', label: 'power down: e^(g ln f)', ok: !isErr(x), why: isErr(x) ? x.error : undefined, move: x, run: () => this.apply(expLog(this.eq, this.sel), 1.1) });
    if (L) this.addWays(L, w => add('Limits', w));
  }

  // Integrals
  if (has(eq, 'int') || has(eq, 'at')) this.integralWork(eq, this.sel, add);
  else if (isEq && !diffs && bv) {
    const r = integrateBoth(eq, bv);
    add('Integrals', { key: 'i', label: `∫ both sides d${bv}`, ok: !isErr(r), why: isErr(r) ? r.error : undefined, move: r, run: () => this.integrateBothKey() });
  }

  // Σ and ∏: everything Tab has for one, and the written-out form with ⋯
  const sel = this.sel;
  const wo = writeOutDots(eq, sel), cross = crossOut(eq, sel);
  const writtenHere = [moreTerms(eq, sel, 'start'), moreTerms(eq, sel, 'end')].some(r => !isErr(r)) || !isErr(fewerTerms(eq, sel, 'start'));
  if (has(eq, 'sum') || !isErr(cross) || !isErr(foldTerms(eq, sel))) {
    const k = knownSum(eq, sel);
    const S0 = sumAt(eq, sel), tab = S0?.prod ? 'Products' : 'Sums';
    if (!isErr(wo) && S0 && !S0.dots) add(tab, { lead: true, key: 'x', label: S0.prod ? 'write the product out' : 'write the sum out', ok: true, move: wo, run: () => this.apply(writeOutDots(this.eq, this.sel), 1.1) });
    if (writtenHere) {
      for (const [key, end] of [['[', 'start'], [']', 'end']] as const) {
        const r = moreTerms(eq, sel, end);
        add(tab, { key, label: `one more term at the ${end}`, ok: !isErr(r), why: isErr(r) ? r.error : undefined, move: r, run: () => this.apply(moreTerms(this.eq, this.sel, end), 1.05) });
      }
      for (const [key, end] of [['{', 'start'], ['}', 'end']] as const) {
        const r = fewerTerms(eq, sel, end);
        if (!isErr(r)) add(tab, { key, label: `one fewer term at the ${end}`, ok: true, move: r, run: () => this.apply(fewerTerms(this.eq, this.sel, end), 0.95) });
      }
    }
    const fb = foldBack(eq, sel);
    if (!isErr(fb)) add(tab, { lead: writtenHere && isErr(cross), key: 'b', label: fb.label, ok: true, move: fb, run: () => this.apply(foldBack(this.eq, this.sel), 1.05) });
    add(tab, { lead: !isErr(cross), key: 'o', label: 'cross out what cancels', ok: !isErr(cross), why: isErr(cross) ? cross.error : undefined, move: cross, run: () => this.apply(crossOut(this.eq, this.sel), 1.1) });
    add(tab, { lead: isErr(wo) && isErr(cross), key: 'k', label: isErr(k) ? 'known sum' : k.label, ok: !isErr(k), why: isErr(k) ? k.error : undefined, move: k, run: () => this.apply(knownSum(this.eq, this.sel), 1.1) });
    // the general rewrites (Tab has them too): split, constants out, terms out, shift, as a limit, logs
    const SK: Record<string, string> = { 'split the sum': 's', 'split the product': 's', 'constant out': 'n', 'first term out': 'f', 'first factor out': 'f', 'last term out': 'l', 'last factor out': 'l', 'as a limit of partial sums': 'm', 'one log of a product': 'g', 'a sum of logs': 'g', 'one sum': 'j' };
    const host = S0 && !S0.dots ? S0 : null;
    if (host) for (const f of sumForms(host)) {
      const key = SK[f.name] ?? (f.name.startsWith('telescopes') ? 't' : !f.name.startsWith('shift') ? '' : f.name.includes('+') ? 'h' : 'H');
      if (!key) continue;
      const mk = (e2: Eq, sel2: string | null): CheckedResult => { const S = sumAt(e2, sel2); const g = S && sumForms(S).find(x => x.name === f.name); return S && g ? checked(e2, { eq: replace(e2, S.id, g.node), label: g.name, hints: newHints(), factor: () => 1, select: g.node.id, rule: g.name, conditions: g.conditions }) : { error: 'No sum here.' }; };
      const r = mk(eq, sel);
      add(tab, { key, label: f.name, ok: !isErr(r), move: r, run: () => this.apply(mk(this.eq, this.sel), 1.05) });
    }
    if (host) this.addWays(host, w => add(tab, w));
    if (S0 && !S0.prod && isInf(S0.hi)) add(tab, { key: 'r', label: 'ratio test', ok: true, at: 90, run: () => { this.say(ratioTest(this.eq, this.sel)); this.tour.check(); } });
  }
  if (fresh) add('Sums', { key: 't', label: 'Taylor polynomial', shortcut: true, ok: true, makes: () => { const t = taylor(eq, v!); return 'error' in t ? t : t.poly; }, run: () => { const t = taylor(this.eq, v!); if ('error' in t) return this.refuse(t.error); this.addWork(t.poly, `Taylor polynomial of degree 5 about ${v} = ${t.about}`); } });

  // more letters than one: its slopes all at once, the plane that touches it, what lies under it
  if (multi) {
    add('Derivatives', { key: 'n', label: 'gradient ∇', ok: true, makes: () => mkEq(grad(cloneFresh(body(eq)), vs), num(0), 'expr'), run: () => this.addWork(mkEq(grad(cloneFresh(body(this.eq)), vs), num(0), 'expr'), 'gradient') });
    add('Applications', { key: 'm', label: 'critical points (∇ = 0)', shortcut: true, ok: true, makes: () => gradientZero(eq), run: () => this.addWork(gradientZero(this.eq), 'critical points: every partial is 0') });
    if (S && vs.length <= 3) {
      const like = (n: number) => Array.from({ length: n }, (_, i) => (n > vs.length ? (i % 2 ? 1 + (i >> 1) : 0) : i + 1)).join(', ');
      if (vs.length > 1) add('Applications', { key: 'p', label: 'tangent plane', ok: true, face: vs.length === 2 ? () => planeFace : undefined, run: () => {}, ask: this.asks(`at ${vs.join(', ')} =`, `a point, like ${like(vs.length)}`, text => { const p = listed(text); return 'error' in p ? p : tangentPlane(surfaceOf(this.eq)!, p); }, 'tangent plane', true) });
      if (vs.length > 1) add('Applications', { key: 'a', label: `volume under it${vs.length === 2 ? '' : ' (a box)'}`, ok: true, face: vs.length === 2 ? () => volumeFace : undefined, run: () => {}, ask: this.asks(vs.map(v => `${v} from, to`).join(', '), `like ${like(2 * vs.length)}`, text => { const p = listed(text); return 'error' in p ? p : volumeUnder(surfaceOf(this.eq)!, p); }, 'volume under it') });
    }
    // the wall over a path
    const on = isFn ? overPath(eq, vs.length) : null;
    if (on && vs.length <= 3) add('Integrals', { key: 'w', ...this.alongCard(vs.length, () => overPath(this.eq, vs.length) ?? on, 'added up along') });
    const j = this.slots.findIndex((_, i) => i !== this.cur && !('error' in lagrange(eq, this.eqOf(i))));
    // (k is the differentials of both sides for an equation: z = f gives dz = … dx + … dy)
    if (!high || j >= 0) add('Applications', { key: high ? 'l' : 'k', label: j >= 0 ? `Lagrange condition, with (${j + 1})` : 'Lagrange (type a constraint first)', ok: j >= 0, run: () => this.addWork(lagrange(this.eq, this.eqOf(j)), `Lagrange condition with equation ${j + 1}`) });
  }
  if (has(eq, 'grad')) add('Derivatives', { lead: true, key: 'n', label: 'work out ∇', ok: true, run: () => this.apply(gradStep(this.eq, this.sel), 1.1) });
  if (hasCross(eq)) { const r = crossStep(eq, sel); add('Vectors', { lead: true, key: 'o', label: 'cross product', ok: !isErr(r), why: isErr(r) ? r.error : undefined, move: r, run: () => this.apply(crossStep(this.eq, this.sel), 1.1) }); }
  else if (hasDot(eq)) add('Vectors', { lead: true, key: 'o', label: 'dot product', ok: true, run: () => this.apply(dotStep(this.eq, this.sel), 1.1) });
  if (!isErr(components(eq).first)) add('Vectors', { lead: true, key: 's', label: 'split into components', ok: true, run: () => this.splitComponents() });

  // Differential equations
  if (diffs && !hasCalc(eq)) {
    const r = integrateDifferentials(eq);
    add('Differential equations', { lead: true, key: 'i', label: 'integrate both sides', ok: !isErr(r), move: r, run: () => this.apply(integrateDifferentials(this.eq), 1.1) });
  }
  if (ode && ode !== 'second') {
    const linear = linearSteps(asPrime(eq), slopeVar(eq));
    add('Differential equations', { lead: true, key: 's', label: 'separate the variables', shortcut: true, ok: ode === 'separable', move: ode === 'separable' ? separate(asPrime(eq), slopeVar(eq)) : undefined, run: () => this.separateShortcut() });
    add('Differential equations', { lead: true, key: 'f', label: 'integrating factor', shortcut: true, ok: Array.isArray(linear), move: Array.isArray(linear) ? linear[linear.length - 1] : undefined, run: () => this.integratingFactor() });
  } else if (ode === 'second') {
    add('Differential equations', { lead: true, key: 'r', label: 'try y = e^(rx)', shortcut: true, ok: true, run: () => this.characteristicShortcut() });
    add('Differential equations', { key: 'g', label: 'general solution (a theorem)', ok: true, run: () => this.addWork(generalSolution(asPrime(this.eq), slopeVar(this.eq)), 'general solution, checked in the equation', true) });
  }

  this.matrixTechniques(add);
  this.ownTechniques(add);
  this.signTechniques(add, out);
  this.placeCards(out);
  return out;
}

/** the less common ways that apply to this ∫, limit or Σ, each a card (engine/ways.ts) */
export function addWays(this: App, t: Node, add: (w: Omit<Tech, 'group'>) => void) {
  for (const w of waysFor(this.eq, t, this.lettersInUse())) add({ key: w.key, label: w.name, ok: true, move: w.move, run: () => this.takeWay(w) });
}

/** one of them, taken; a letter it brings in gets an equation of its own, for putting it back later */
export function takeWay(this: App, w: Way) {
  if (w.u && this.slots.length >= 9) return this.refuse('Nine equations is the limit for now.');
  if (this.apply(w.move, 1.1) && w.u && w.g) this.addDefinition(mkEq(sym(w.u), cloneFresh(w.g)), 'letter');
}

/** numbers typed with commas between them (or "0 to 1") */
export function listed(text: string): Node[] | { error: string } {
  try { return text.split(/,|\bto\b/).map(t => t.trim()).filter(Boolean).map(t => parseExpr(t.replace(/^(-?)inf(inity)?$/i, '$1∞'))); } catch (err) { return { error: (err as Error).message }; }
}

const hasDot = (n: Node) => { let f = false; walk(n, m => { if (m.k === 'mul' && m.factors.filter(x => x.k === 'vec').length === 2) f = true; }); return f; };
const has = (n: Node, k: string) => { let f = false; walk(n, m => { if (m.k === k) f = true; }); return f; };
const body = (e: Eq) => (e.rel === 'def' ? e.rhs : relOf(e) === '=' ? surfaceOf(e)?.f ?? e.lhs : e.lhs);

/** C + f: the integrating factor method, every step played */
export function integratingFactor(this: App) {
  const s = linearSteps(asPrime(this.eq), slopeVar(this.eq));
  if (!Array.isArray(s)) return this.refuse(s.error);
  this.play(s, () => this.say('Now integrate the right side: C + i, or e to finish and solve for the function.'));
}

/** e on a differential equation: the method that fits, then solve */
export function solveOde(this: App) {
  // already in differentials and separated: integrate both sides, then finish
  if (hasDifferentials(this.eq)) { const r = integrateDifferentials(this.eq); if (!isErr(r)) return this.play([r], () => this.finishCalculus()); }
  const k = odeKind(asPrime(this.eq), slopeVar(this.eq));
  if (k === 'second') return this.addWork(generalSolution(asPrime(this.eq), slopeVar(this.eq)), 'general solution (with a particular solution when the right side isn’t 0), checked in the equation', true);
  if (k === 'separable') { const r = separate(asPrime(this.eq), slopeVar(this.eq)); if (isErr(r)) return this.refuse(r.error); return this.play([r], () => this.finishCalculus()); }
  const s = linearSteps(asPrime(this.eq), slopeVar(this.eq));
  if (!Array.isArray(s)) return this.refuse(s.error);
  this.play(s, () => this.finishCalculus());
}

/** a vector equation: one equation for each entry, side by side in the tree */
export function splitComponents(this: App) {
  const c = components(this.eq);
  if (isErr(c.first)) return this.refuse(c.first.error);
  this.split(undefined, { first: c.first, rest: c.rest, why: 'one equation for each entry' });
}

/** letters named from a piece (u = x²), to put back once the work in u is done */
export function substitutions(this: App): Record<string, Node> {
  return this.namedLetters();
}

/** what a card asks for, the work it gives (shown as it is typed), and that work put on the sheet */
export function asks(this: App, prompt: string, hint: string, makes: (text: string) => Eq | { error: string }, why: string, done = false): Tech['ask'] {
  return { prompt, hint, makes, run: text => this.addWork(makes(text), why, done) };
}

/** a new equation to work on, next to this one (done: it is an answer, so there is no next rule to point at) */
export function addWork(this: App, e: Eq | { error: string }, why: string, done = false) {
  if ('error' in e) { this.refuse(e.error); return; }
  const problem = sheet.place(this, e, true, here(this.slot!));
  if (problem) { this.refuse(problem); return; }
  sound.commit();
  this.sel = null;
  this.stage.clear();
  this.renderAll(null);
  this.entrance();
  this.save();
  this.say(`Equation ${this.cur + 1}: the ${why}.${done ? '' : ' Shift + ↑ does the next rule, e all of it.'}`);
}

/** e with calculus in it: every derivative and limit, one step after another, then the usual */
export function finishCalculus(this: App) {
  const { steps, stuck } = finishCalc(this.eq, this.substitutions());
  let tidied = false;
  const then = () => {
    if (stuck) return this.say(stuck, true);
    if (hasCalc(this.eq)) return;
    // 2(sin(x²)/2) left by a substitution reads sin(x²) before anything else
    const t0 = tidy(this.eq);
    if (!tidied && t0 && key(t0.eq) !== key(this.eq) && relOf(this.eq) === '=') { tidied = true; this.applyTidy({ ...t0, auto: true, label: 'simplify' }, 1.2); return this.later(ms(420), then); }
    if (!isErr(components(this.eq).first)) return this.splitComponents();
    const rel = relOf(this.eq);
    if (rel === 'expr' || rel === 'def') {
      // the tidiest of simplified and expanded: 1/(x + 1)², not 1/(x² + 2x + 1); never a longer expansion
      const len = (e: Eq) => toText(e).length, now = toText(this.eq), looksNew = (e: Eq) => toText(e) !== now;
      const cands: Checked[] = formsFor(this.eq, null).filter(x => (x.name === 'simplified' || x.name === 'expanded') && looksNew(x.eq));
      // a quotient rule's answer: multiply out the top only, so e^x/(1 + e^x)² keeps its bottom
      const side = rel === 'def' ? 'rhs' : 'lhs', L = this.eq[side];
      if (L.k === 'frac') {
        const h = newHints();
        let T = simplify(frac(expandAll(L.num, h), L.den, L.id), h);
        // −x² + 1 on top reads 1 − x²
        if (T.k === 'frac' && T.num.k === 'add' && T.num.terms[0].k === 'neg') {
          const ts = T.num.terms, i = ts.findIndex(t => t.k === 'num' && t.v > 0);
          if (i > 0) T = { ...T, num: { ...T.num, terms: [ts[i], ...ts.filter((_, j) => j !== i)] } };
        }
        const top = checked(this.eq, { eq: side === 'lhs' ? mkEq(T, this.eq.rhs, this.eq.rel) : mkEq(this.eq.lhs, T, this.eq.rel), label: 'simplified', hints: h, factor: () => 1, select: null });
        if (!isErr(top) && looksNew(top.eq)) cands.push(top);
      }
      const f = cands.sort((a, b) => len(a.eq) - len(b.eq))[0] as (Checked & { name?: string }) | undefined;
      if (f && !(f.name === 'expanded' && len(f.eq) > len(this.eq))) return this.apply(f, 1.15);
      const t = tidy(this.eq);
      if (t && looksNew(t.eq)) this.applyTidy({ ...t, auto: true, label: 'simplify' }, 1.2);
      return;
    }
    // already one function on its own (I′(t) = 1/(t + 1)): that is the answer
    const L = this.eq.lhs;
    if (L.k === 'call') { let again = false; walk(this.eq.rhs, n => { if (n.k === 'call' && n.name === L.name) again = true; }); if (!again) return; }
    // differentiated both sides: solve for the y′ that appeared
    const primed = symbols(this.eq).find(w => w.endsWith('′'));
    if (primed) return this.solveFor(primed);
    // a differential equation, integrated: solve for the function
    const fnOf = symbols(this.steps[0].eq).find(w => /[′″]$/.test(w))?.slice(0, -1) ?? letters(this.steps[0].eq)?.y;
    if (fnOf && symbols(this.eq).includes(fnOf)) return this.solveFor(fnOf);
    this.solveKey();
  };
  if (!steps.length) return then();
  // a u-substitution is played as the general moves it is made of (name u, its differentials,
  // sub them in), each in the tree, and then e carries on in u
  const iu = steps.findIndex(st => st.rule === 'u-substitution');
  if (iu >= 0 && this.slots.length < 8) {
    const go = () => { if (!this.uSubShortcut(() => this.finishCalculus())) this.play(steps.slice(iu) as Checked[], then); };
    if (iu === 0) return go();
    return this.play(steps.slice(0, iu) as Checked[], go);
  }
  this.play(steps as Checked[], then);
}


/** the Σ or ∏ the aim is on or in (else the first one) */
function sumAt(e: Eq, sel: string | null): Sum | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  let S = path ? ([...path].reverse().find(n => n.k === 'sum') as Sum | undefined) : undefined;
  if (!S) walk(e, n => { if (!S && n.k === 'sum' && !n.dots) S = n; });
  return S ?? null;
}
