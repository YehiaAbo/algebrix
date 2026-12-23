// The algebra hub (Tab): techniques by key, and forms to browse and apply.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Card, Section, MenuSpec, MenuState, Effect, cardsOf, cardFor, menuKey, menuRelease, pickCard } from './menu/model';
import { tabsEl, cardsEl, packed, rectsOf, cardAt } from './menu/view';
import { find, symbols, relOf, DEFS, Eq, Node, key, num, eq as mkEq } from '../engine/ast';
import { unfold, fold } from '../engine/goals';
import { applyMove, isErr, solvedFor } from '../engine/moves';
import { formsFor } from '../engine/forms';
import { newHints } from '../engine/simplify';
import { polyTarget } from '../engine/polytools';
import { splitCases, quadraticFormula } from '../engine/isolate';
import { eliminate, compareCoefficients } from '../engine/systems';
import { walk } from '../engine/ast';
import { sound } from './sound';
import { $, Tech, Hub, escapeHtml, varHtml } from './shared';
import { fitting, keysOf } from '../engine/letters';
import { solvable } from '../engine/leibniz';
import type { Form } from '../engine/forms';
import { areCases, firstLine } from './sheet';
import { useGiven } from '../engine/givens';
import { appearsIn } from '../engine/general';
import { CALC_GROUPS } from './calc';
import { Lens } from './lens';
import { sceneFor, Told } from '../story/pick';
import { givensScene } from '../story/givens';
import { calcVar } from '../engine/calcmoves';
import { nextSign } from '../engine/levels';
import { SIGNS, written } from './calcsigns';
import { calcForms } from './calcforms';
import type { App } from './app';
import { mathLabel, cardMath, roomFor, stepShown, mathProse } from './mathlabel';
import { crossOut } from '../engine/series';
import { mathField, field } from './mathfield';
import { doNothing, subIn } from '../engine/general';
import { parseExpr } from '../engine/parse';
import { toText } from '../engine/print';

export function techniques(this: App): Tech[] {
  const eq = this.eq;
  const aimed = this.sel && this.sel !== 'eq' ? find(eq, this.sel) : null;
  const vars = symbols(eq);
  const aimVar = aimed?.k === 'sym' && vars.includes(aimed.name) ? aimed.name : vars.length === 1 ? vars[0] : null;
  const out: Tech[] = relOf(eq) === 'expr' ? [] : [{
    key: 'i', label: aimVar ? `solve for ${aimVar}` : 'solve for a letter', ok: vars.length > 0 && !(aimVar && solvedFor(eq) === aimVar), asks: !aimVar,
    run: () => (aimVar ? this.solveFor(aimVar) : this.askVar()),
  }];
  out.push({ key: 'a', label: 'split into cases', ok: !!splitCases(eq), run: () => this.split() });
  const qerr = (v: string) => { const r = quadraticFormula(eq, v); return 'error' in r ? r.error : ''; };
  const qv = aimVar ?? vars.find(v => !qerr(v)) ?? vars.find(v => qerr(v).startsWith('b² − 4ac'));
  const q = qv ? quadraticFormula(eq, qv) : null;
  if (q && !('error' in q)) out.push({ key: 'g', label: `quadratic formula for ${qv}`, ok: true, run: () => this.split(undefined, q) });
  // b² − 4ac below 0 is worth hearing, not a silent "doesn't apply"
  else if (q && q.error.startsWith('b² − 4ac')) out.push({ key: 'g', label: `quadratic formula for ${qv}`, ok: true, run: () => this.refuse(q.error) });
  const hasCall = (() => { let c = false; walk(eq, n => { if (n.k === 'call' && DEFS.has(n.name)) c = true; }); return c; })();
  // u both ways: a call unfolds into its body; a piece written like a function you defined folds into it
  // (aimed at a call, or nothing aimed with a call here: unfold comes first)
  const folded = !DEFS.size || aimed?.k === 'call' || (!aimed && hasCall) ? null : fold(eq, this.sel);
  if (folded && !isErr(folded)) out.push({ key: 'u', label: `${folded.label}`, ok: true, run: () => this.apply(fold(this.eq, this.sel), 1.1) });
  else if (hasCall) out.push({ key: 'u', label: 'unfold the function', ok: true, run: () => this.apply(unfold(this.eq, this.sel), 1.1) });
  if (relOf(eq) === 'def') out.push({ key: 'b', label: 'inverse function', ok: true, run: () => this.addInverse() });
  // a name kept on the side (u = x² + 1) goes back in, shown as what it makes
  const vs = symbols(eq);
  for (const d of this.sideNames()) {
    if (d.lhs.k !== 'sym' || !vs.includes(d.lhs.name)) continue;
    const move = subIn(eq, d, this.sel, `${toText(d)}`);
    if (isErr(move)) continue;
    const k = out.some(t => t.key === 'u') ? '' : 'u';
    out.push({ key: k, label: `put back ${toText(d)}`, ok: true, move, run: () => this.applyTidy(subIn(this.eq, d, this.sel, toText(d)), 1.15) });
  }
  // a piece by itself on the side, and back again (user 2026-11-28)
  if (this.sel && this.sel !== 'eq' && !this.slot?.focus && !(relOf(eq) === 'expr' && this.sel === eq.lhs.id)) out.push({ key: '', label: 'work on it on the side', ok: true, run: () => this.focusAside() });
  for (const a of this.asideFor(this.cur)) {
    const k = out.some(t => t.key === 'u') ? '' : 'u';
    out.push({ key: k, label: `put back from (${a.from + 1})`, ok: true, move: a.move, run: () => { const m = this.asideFor(this.cur).find(b => b.from === a.from); if (m) this.applyTidy(m.move, 1.15); } });
  }
  const F = this.slot?.focus, srcAt = F ? this.slots.findIndex(s => s.uid === F.slot) : -1;
  if (srcAt >= 0) {
    const back = this.asideFor(srcAt).find(b => b.from === this.cur);
    if (back) out.push({ key: '', label: `put it back into (${srcAt + 1})`, ok: true, run: () => { const side = this.cur; this.switchTo(srcAt); const m = this.asideFor(srcAt).find(b => b.from === side); if (m) this.applyTidy(m.move, 1.15); } });
  }
  // q on a fraction is long division (a form); on a polynomial it takes out a factor you type
  if (aimed?.k !== 'frac' && polyTarget(eq, this.sel)) out.push({ key: 'q', label: 'take out a factor', ok: true, run: () => this.openDivide() });
  // an identity in x with unknown coefficients (1 = A(x + 2) + B(x + 1)): one equation per power
  const cv = relOf(eq) === '=' ? (aimVar && !isErr(compareCoefficients(eq, aimVar).first) ? aimVar : ['x', 't', ...vars].find(w => vars.includes(w) && !isErr(compareCoefficients(eq, w).first))) : undefined;
  if (cv) out.push({ key: 'e', label: `compare coefficients of ${cv}`, ok: true, run: () => this.compareKey(cv) });
  // pieces that add to 0 (a factor over itself), and a telescoping ⋯: crossed out, then gone
  if (!isErr(crossOut(eq, this.sel))) out.push({ key: 'o', label: 'cross out what cancels', ok: true, run: () => this.apply(crossOut(this.eq, this.sel), 1.1) });
  // the form you want, typed: it goes in only if it is equal
  if (aimed || relOf(eq) === 'expr') out.push({ key: '=', label: 'rewrite as…', ok: true, run: () => this.openWriteIn() });
  // any piece times A/A: e⁻ˣ on top and below, a conjugate, a missing factor
  if (aimed) out.push({ key: 'm', label: 'multiply by 1…', ok: true, run: () => this.openOne() });
  this.slots.forEach((_, j) => {
    // the line this one began with, where a side of it is written: x + 1/x is 3 all the way down
    const began = j === this.cur ? firstLine(this) : null, back = began && useGiven(eq, this.sel, began);
    if (began && back && !isErr(back)) out.push({ key: String(j + 1), label: `sub in ${toText(began)}, its first line`, ok: true, move: back, run: () => { const e = firstLine(this); if (e) this.apply(useGiven(this.eq, this.sel, e), 1.2); } });
    if (j === this.cur || this.slots[j].focus || this.slot?.focus) return;
    // a shared letter, a letter an integral here runs over, or a side of it written here (I(0) = 0)
    const shares = appearsIn(eq, this.eqOf(j));
    // another case of the same split is an alternative, not something that also holds
    const alt = areCases(this, this.cur, j);
    // what comes in, and what it makes, so the card says it all without looking away (user 2026-11-28)
    const move = shares && !alt ? subIn(eq, this.eqOf(j), this.sel, `Equation ${j + 1}`) : undefined;
    out.push({ key: String(j + 1), label: alt ? `(${j + 1}) is another case` : `sub in ${toText(this.eqOf(j))}`, ok: shares && !alt && !!move && !isErr(move), why: move && isErr(move) ? move.error : undefined, move, run: () => this.substituteFrom(j) });
  });
  const sys = this.systemAsMatrix();
  if (sys) out.push({ key: 'j', label: `equations ${sys.from.map(i => i + 1).join(', ')} as one matrix`, ok: true, makes: () => sys.eq, run: () => { const s = this.systemAsMatrix(); if (s) this.addWork(s.eq, `system of equations ${s.from.map(i => i + 1).join(', ')} as a matrix`); } });
  const partner = this.slots.findIndex((_, j) => j !== this.cur && !areCases(this, this.cur, j) && !isErr(eliminate(eq, this.eqOf(j), j + 1, aimVar ?? undefined)));
  const elim = partner >= 0 ? eliminate(eq, this.eqOf(partner), partner + 1, aimVar ?? undefined) : undefined;
  if (this.slots.length > 1) out.push({
    key: 'k', label: partner >= 0 ? `eliminate${aimVar ? ' ' + aimVar : ''} with ${toText(this.eqOf(partner))}` : 'eliminate with another equation', ok: partner >= 0, move: elim,
    run: () => {
      this.flyFrom(partner);
      const r = eliminate(this.eq, this.eqOf(partner), partner + 1, aimVar ?? undefined);
      this.apply(r, 1.1);
      if (!isErr(r)) this.thenCollect();
    },
  });
  return out;
}

/** what Tab (or C) offers for what is aimed */
function buildHub(app: App, sticky: boolean, calc: boolean, given = false): Hub {
  const techs = given ? app.givenTechs() : calc ? app.calcTechniques() : app.techniques();
  // the calculus rules for the aimed piece come first; a key another form or technique needs stays theirs
  const algebra = calc ? [] : formsFor(app.eq, app.sel);
  const taken = new Set([...algebra.map(f => f.chord), ...techs.map(t => t.key)]);
  const cf = calc ? [] : calcForms(app.eq, app.sel);
  const seen = new Set<string>();
  // the general forms only: a sum's, an integral's or a limit's own moves are C's (user 2026-11-28). One card
  // per result, so what is both (partial fractions inside an ∫) is still here
  const forms = calc ? [] : [...cf.map(f => (taken.has(f.chord) ? { ...f, chord: '' } : f)), ...algebra].filter(f => {
    const k = key(f.eq);
    if (partOf(f) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { forms, techs, sticky, awaitVar: false, calc, given, menu: { section: 0, at: null, sticky, chordUsed: false } };
}

/** a card of Tab or C as Ctrl K lists it: what it makes, how to play it on the stage, how to take it */
export interface MenuEntry { key: string; name: string; /** the tab it is in */ words: string; makes: Node | null; move: Playable | null; take: () => void }

/** every card Tab or C has for what is aimed */
export function menuEntries(this: App, calc: boolean): MenuEntry[] {
  const h = buildHub(this, true, calc), spec = hubSpec(this, h);
  return spec.sections.flatMap((sec, section) => cardsOf(sec).map((card, at): MenuEntry => {
    const form = FORM.get(card), tech = TECH.get(card), move = form ?? (tech?.move && !isErr(tech.move) ? tech.move : null);
    const piece = form?.select ? find(form.eq, form.select) : null;
    return {
      key: card.key ?? '', name: card.label, words: sec.name, move, makes: form ? piece ?? form.eq : tech && !tech.ask ? (techShows(tech)?.n ?? null) : null,
      take: () => { showHub(this, h); this.hubEffect({ state: { ...h.menu, section, at }, effect: pickCard(card) }); },
    };
  }));
}

/** the key that opened this menu: held, it stays only as long; pressed again, it takes the card you are on */
export const openKeyOf = (h: Hub) => (h.given ? ';' : h.calc ? 'c' : 'tab');

/** given: the same menu as C, over what the problem says (;) */
export function openHub(this: App, sticky: boolean, calc = false, given = false) {
  this.flush();
  // a move's name from before goes: the menu opens over clear space
  document.querySelectorAll('#stage .bubble').forEach(b => b.remove());
  const h = buildHub(this, sticky, calc, given), under = calc || given || this.sel || !toCalc(this, h).length ? null : nextSign(this.eq);
  // nothing aimed, and Tab has nothing for the line itself: it looks under its ∫, lim or d/dx, and aims there
  if (under) {
    const was = this.sel;
    this.sel = under.arg.id;
    const inside = buildHub(this, sticky, false);
    this.sel = was;
    if (inside.forms.length) { this.select(under.arg.id, true); showHub(this, inside); return sound.labels(); }
  }
  showHub(this, h);
  sound.labels();
}

function showHub(app: App, h: Hub) {
  app.hub = h;
  if (h.calc) { const topic = calcTopic(app, h); h.menu.section = Math.max(0, hubSpec(app, h).sections.findIndex(sec => sec.name === topic)); }
  app.chordUsed = false;
  app.setMode('hub');
  if (app.slots.length > 1) app.renderTree();
  app.renderHub();
  app.renderHints();
}

/** y′, z_x, dy/dx */
const isSlope = (v: string) => /[′″‴]$|^[a-zA-Z]_[xyzt]+$|^d.+\/d.+$/.test(v);
export function askVar(this: App) {
  if (!this.hub) return;
  this.hub.awaitVar = true;
  // a slope in the line is what it is solved for: Enter takes it
  this.hub.letter = solvable(this.eq).find(isSlope);
  this.hub.sticky = true;
  this.hub.menu = { ...this.hub.menu, sticky: true };
  sound.tick(2);
  this.renderHub();
  this.renderHints();
}

export function hubKey(this: App, e: KeyboardEvent): unknown {
  const h = this.hub!;
  const k = e.key;
  if (h.calc) return this.calcKey(e);
  // the box has the keys while you type in it (Esc there goes back to the cards)
  if (h.typing) return;
  if (k === 'Escape') return this.closeHub(true);
  if (e.repeat) return;
  if (h.awaitVar) {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(k)) return;
    const vars = solvable(this.eq), was = h.pending ?? '';
    const pick = (v: string, rest = '') => { this.closeHub(false); this.unread = { keys: rest, till: performance.now() + 400 }; return this.solveFor(v); };
    if (k.length > 1 && vars.includes(k)) return pick(k);
    // ← → from one to the next, Enter takes it
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const left = was ? fitting(vars, was).left : vars, d = k === 'ArrowRight' ? 1 : -1, i = left.indexOf(h.letter ?? '');
      h.letter = left[(i < 0 ? (d > 0 ? 0 : left.length - 1) : i + d + left.length) % left.length];
      sound.tick(1); this.renderHub(); return this.renderHints();
    }
    if (k === 'Enter' && h.letter) return pick(h.letter);
    // typed as anywhere else (x1, theta, xbar, y'): taken as soon as only one is left
    const now = was + (k === '′' ? "'" : k), { left, whole } = k.length === 1 ? fitting(vars, now) : { left: [], whole: undefined };
    if (left.length === 1) return pick(left[0], whole === left[0] ? '' : keysOf(left[0]).slice(now.length));
    if (left.length) { h.pending = now; h.letter = undefined; sound.tick(1); this.renderHub(); return this.renderHints(); }
    // any other key: the letter as it stands
    const as = was && fitting(vars, was).whole;
    if (as) return pick(as);
    if (k === 'Tab') return this.closeHub(true);
    // a question never holds the keys hostage: any other key closes it and does its usual job
    this.closeHub(true);
    return this.key(e);
  }
  if ((k === '=' || k === 'm') && !e.ctrlKey && !e.metaKey) {
    if (!this.sel || this.sel === 'eq') { if (k === 'm' || relOf(this.eq) !== 'expr') return this.refuse('Aim at a piece first (arrows), then type what to do to it and undo: + n, × 2, ^2, ln.'); }
    // = starts from the piece as it is written (to change into the form you want); m from ×
    const P = this.sel && this.sel !== 'eq' ? find(this.eq, this.sel) : relOf(this.eq) === 'expr' ? this.eq.lhs : null;
    return this.hubType(k === 'm' ? '*' : P ? toText(P) : '');
  }
  const spec = hubSpec(this, h);
  // another equation's number subs it in (a technique card); any other number says why not
  if (/^[1-9]$/.test(k) && !cardFor(spec, 0, k)) return this.refuse(Number(k) - 1 === this.cur ? 'That’s this equation. Hold Tab and press another equation’s number.' : h.techs.find(t => t.key === k)?.why ?? (Number(k) <= this.slots.length ? `Equation ${k} shares nothing with this one.` : `There is no equation ${k}.`));
  const nav = /^Arrow/.test(k) || k === 'Enter' || k === 'Tab';
  if (nav && !cardsOf(spec.sections[0]).length) return this.refuse('No other forms here. Aim at something else.');
  const off = !nav && !cardFor(spec, 0, k) ? h.techs.find(t => t.key === k && !t.ok) : undefined;
  if (off) return this.refuse(off.why ?? `${off.label} doesn't apply here.`);
  if (!nav && !cardFor(spec, 0, k)) {
    // a tapped hub shows only the forms that apply: any other key is not on it, so it acts as it would with the hub shut (K28)
    if (h.sticky && h.menu.at === null && k.length === 1 && k !== 'f') { this.closeHub(true); return this.key(e); }
    if (k === 'f') { this.closeHub(false); return this.apply(applyMove('factor', this.eq, this.sel), 0.85); }
    if ('zdxswctolprhqvn'.includes(k)) return this.refuse('That form doesn\'t apply to what is aimed.');
    return;
  }
  return this.hubEffect(menuKey(spec, { ...h.menu, chordUsed: this.chordUsed }, k, rectsOf($('forms'))), e);
}

/** Tab's box: start typing in it (m starts it with ×) */
export function hubType(this: App, typed: string) {
  const h = this.hub!;
  h.typing = true;
  h.typed = typed || undefined;
  h.sticky = true;
  h.menu = { ...h.menu, sticky: true, at: null };
  sound.tick(2);
  this.renderHub();
  this.renderHints();
}

/** what the box would make, played on the equation as you type; the note says it or why not */
export function hubTyped(this: App) {
  const text = field('hub-input').value;
  const note = $('hub-note');
  const r = text.trim() ? doNothing(this.eq, this.sel, text) : null;
  note.classList.toggle('bad', !!r && isErr(r));
  // what it makes, drawn as maths (and where it holds), as the f box does; why not in words
  if (!r || isErr(r)) note.textContent = !r ? 'Enter applies' : r.error;
  else {
    const piece = r.select ? find(r.eq, r.select) : null;
    const parts: (HTMLElement | DocumentFragment)[] = [cardMath(piece ?? r.eq, 14, 220)];
    if (r.conditions?.length) parts.push(mathLabel(`where ${r.conditions.join(', ')}`, 11));
    parts.push(Object.assign(document.createElement('span'), { className: 'pal-then', textContent: 'Enter' }));
    note.replaceChildren(...parts);
  }
  this.peek = r && !isErr(r) ? r.eq : null;
  this.renderMain({ quick: true });
}

/** the form the arrows are on in Tab, if any */
export function browsedForm(this: App): Form | null {
  const h = this.hub;
  if (!h || h.calc || h.menu.at === null) return null;
  const c = cardsOf(hubSpec(this, h).sections[0])[h.menu.at];
  return (c && FORM.get(c)) ?? null;
}

/** a step a menu can show before it is taken */
export type Playable = Pick<Form, 'eq' | 'hints'>;

/** play a step on the stage without taking it; null puts the equation back */
export function playStep(this: App, m: Playable | null) {
  if (!m && !this.peek) return;
  this.peek = m?.eq ?? null;
  this.renderMain(m ? { quick: true, absorbs: m.hints.absorbs, flights: m.hints.flights, passes: m.hints.passes } : { quick: true });
  if (m) this.graph.draw(m.eq, true);
}

export function peekAt(this: App, form: Form) {
  this.playStep(form);
  this.renderHub();
}

export { cardMath } from './mathlabel';

/** the technique whose card you are on, if you are on one */
export function onCard(app: App): Tech | undefined {
  const h = app.hub, card = h && h.menu.at !== null ? cardsOf(hubSpec(app, h).sections[h.menu.section])[h.menu.at] : undefined;
  return card && TECH.get(card);
}

/** what a card does to the line, to play on the stage while you are on it: its step, or the sign it puts over the line */
function playOf(card: Card | null | undefined): Playable | null {
  const form = card && FORM.get(card), t = card && TECH.get(card);
  if (form) return form;
  if (!t?.ok) return null;
  if (t.move && !isErr(t.move)) return t.move;
  const n = SIGNS.includes(t.group as never) ? techShows(t)?.n as Node | Eq | undefined : undefined;
  return n ? { eq: n.k === 'eq' ? n : mkEq(n, num(0), 'expr'), hints: newHints() } : null;
}

/** C, browsing: the stage plays what the technique would do, as Tab does for forms */
export function peekTech(this: App, card: Card | null) {
  this.playStep(playOf(card));
  this.renderHub();
  this.renderHints();
}

export function closeHub(this: App, animateBack: boolean) {
  if (!this.hub) return;
  const peeked = !!this.peek;
  this.hub = null;
  this.peek = null;
  $('forms').hidden = true;
  this.setMode('solve');
  this.giveBackRoom();
  if (animateBack && peeked) { sound.undo(); this.renderAll({ quick: true }, true); }
  else { this.renderHints(); if (this.slots.length > 1) this.renderTree(); }
}

/* ---------- the calculus hub: sections like the f palette ---------- */

export function calcKey(this: App, e: KeyboardEvent) {
  const h = this.hub!;
  if (h.asking || h.typing) return;
  if (e.repeat && e.key !== 'Escape') return;
  const spec = hubSpec(this, h);
  const st = h.menu, sec = spec.sections[st.section];
  const nav = /^Arrow/.test(e.key) || e.key === 'Enter';
  if (e.key === '=' && !h.given && spec.sections.some(s => SIGNS.includes(s.name as never))) return this.calcType('');
  if (/^Arrow(Up|Down)$|^Enter$/.test(e.key) && !sec.rows.flat().length) return this.refuse(sec.empty ?? nothingHere(h));
  // only what applies is shown: a key whose step doesn't apply here still says why (this tab's own first, and never
  // another tab's card)
  const mine = nav ? undefined : h.techs.filter(t => t.at !== undefined && t.group === sec.name && t.key === e.key);
  if (mine?.length && !mine.some(t => t.ok)) return this.refuse(mine[0].why ?? `${mine[0].label} doesn't apply here.`);
  if (!nav && !cardFor(spec, st.section, e.key)) {
    const off = h.techs.find(t => t.key === e.key && !t.ok);
    if (off) return this.refuse(off.why ?? `${off.label} doesn't apply here.`);
    const there = spec.sections.find(s => cardsOf(s).some(c => c.key === e.key));
    if (there) return this.refuse(`${e.key} is “${cardsOf(there).find(c => c.key === e.key)!.label}”, in ${there.name}: ← → goes there.`);
  }
  this.hubEffect(menuKey(spec, { ...st, chordUsed: this.chordUsed }, e.key, rectsOf($('forms'))), e);
}

/** what a key, a click or the release did to Tab or C, carried out */
export function hubEffect(this: App, r: { state: MenuState; effect: Effect }, e?: KeyboardEvent) {
  const h = this.hub!;
  const was = h.menu;
  h.menu = r.state;
  h.sticky = r.state.sticky;
  const f = r.effect;
  switch (f.k) {
    case 'none':
      if (was.section !== r.state.section) sound.tick(1);
      if (was.section !== r.state.section || was.at !== r.state.at || was.sticky !== r.state.sticky) this.renderHub();
      return;
    case 'peek': {
      sound.tick(f.card && !h.calc ? 1 : f.card ? 2 : 1);
      const form = f.card && FORM.get(f.card);
      return form ? this.peekAt(form) : this.peekTech(f.card);
    }
    case 'run': {
      if (!TECH.get(f.card)?.asks) this.closeHub(false);
      return f.card.run();
    }
    case 'ask': {
      h.asking = TECH.get(f.card); h.sticky = true; h.menu = { ...r.state, sticky: true };
      sound.tick(2);
      return this.renderHub();
    }
    case 'refuse': return this.refuse(f.why);
    case 'close': return this.closeHub(true);
    case 'pass': this.closeHub(true); if (e) this.key(e); return;
  }
}

/** Tab or C let go: what was browsed applies, a chord closes it, a tap keeps it open */
export function hubRelease(this: App) {
  const h = this.hub!;
  if (h.asking || h.awaitVar || h.typing) return;
  this.hubEffect(menuRelease(hubSpec(this, h), { ...h.menu, chordUsed: this.chordUsed }));
}

/** a click on one of the cards */
export function hubClick(this: App, el: Element) {
  const h = this.hub!;
  const hit = cardAt(hubSpec(this, h), h.menu, el);
  if (hit) this.hubEffect({ state: { ...h.menu, at: hit.at }, effect: pickCard(hit.card) });
}

/** Tab is one compact menu: the general strategies, then a small labelled part for each kind of
 *  piece here that has forms of its own (Σ, ∫, d/dx, lim, trig), shown only when the equation has one
 *  (user 2026-11-28: no sub-menus unless they are needed, and the same for every kind) */
function partOf(f: Form): string {
  if (f.part) return f.part;
  if (/sum|product|term out|shift|telescop|Σ|∏|⋯|partial sums/.test(f.name)) return 'Σ';
  return '';
}

/** Tab's techniques: only what applies; = and m are the box on top */
const tabTechs = (h: Hub) => h.techs.filter(t => t.ok && t.key !== '=' && t.key !== 'm');
const shows = (t: Tech) => !!t.move && !isErr(t.move);

/** what each card stands for (the cards are built fresh with the menu) */
const TECH = new WeakMap<Card, Tech>();
const FORM = new WeakMap<Card, Form>();
const SPEC = new WeakMap<Hub, MenuSpec>();

const techCard = (t: Tech): Card => {
  const c: Card = { key: t.key, label: t.label, ok: t.ok, why: t.why, near: t.near, run: t.run, tag: t.shortcut ? 'chain' : undefined, ask: t.ask && { prompt: t.ask.prompt, hint: t.ask.hint, commit: t.ask.run } };
  TECH.set(c, t);
  return c;
};

/** what C says when it has nothing: what the line still needs, when there is something it could do */
const nothingHere = (h: Hub) => h.techs.find(t => t.lead && !t.ok && t.why)?.why ?? 'Nothing in C applies here. Try an integral, a Σ, a limit, or an expression in x.';

/** C's topic: the first Σ, ∫, lim or d/dx in the aimed piece (or the equation) that comes next (or at least has a step here) */
function calcTopic(app: App, h: Hub): string | undefined {
  const TOPIC: Record<string, string> = { int: 'Integrals', sum: 'Sums', lim: 'Limits', deriv: 'Derivatives' }, topicOf = (m: Node) => (m.k === 'sum' && m.prod ? 'Products' : TOPIC[m.k]);
  let topic: string | undefined;
  const look = (n: Node | Eq, lead: boolean) => { if (!topic) walk(n as Node, m => { const g = topicOf(m); if (!topic && g && h.techs.some(t => t.ok && (t.lead || !lead) && t.group === g)) topic = g; }); };
  const aimed = app.sel && app.sel !== 'eq' ? find(app.eq, app.sel) : null;
  for (const n of [aimed, app.eq]) if (n) { look(n, true); look(n, false); }
  return topic ?? (h.techs.find(t => t.lead && t.ok) ?? h.techs.find(t => t.ok))?.group;
}

/** C as f, with sub menus: the five signs of calculus are always there (user 2026-12-22), and a tab more for a
 *  differential equation, a vector or a matrix. In each, the same even grid: steps with nothing to draw yet are
 *  slim chips on top, two steps that make the same thing are one card */
function calcSections(app: App, h: Hub): Section[] {
  const all = CALC_GROUPS.map((g): Section => {
    const seen = new Set<string>();
    // (of two that make the same thing, the one with a key)
    const ts = h.techs.filter(t => t.group === g.name && t.ok).sort((a, b) => Number(!a.key) - Number(!b.key)).filter(t => {
      if (t.ask || (t.near && t.at === undefined)) return true;
      const s = techShows(t);
      if (!s) return true;
      const k = key(s.n as Eq) + s.note;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    // (the general moves of a sign always in the same order; else what comes next is first)
    ts.sort((a, b) => (a.at ?? -1) - (b.at ?? -1) || Number(!!b.lead) - Number(!!a.lead));
    // (what is drawn is worked out for the tab you are on) many cards: the ones that ask are chips, so the rest have room
    const card = (t: Tech) => (t.near ? !!t.face || !!t.makes || 'move' in t : !!t.face || !!techShows(t)), full = ts.filter(card).length > 9, chip = (t: Tech) => !card(t) || (full && !!t.here);
    return { name: g.name, live: ts.length > 0, rows: [ts.filter(chip).map(techCard), ts.filter(t => !chip(t)).map(techCard)], empty: ts.length ? undefined : h.techs.find(t => t.group === g.name && !t.ok && t.why)?.why ?? app.noGround() };
  }), sign = (s: Section) => SIGNS.includes(s.name as never);
  // a matrix or an arrow has its own moves, and no curve for a sign to go over
  const own = all.some(s => s.live && !sign(s)) && !all.some(s => s.live && sign(s));
  return all.filter(s => s.live || (sign(s) && !own));
}

/** the menu as cards of the menu model. C: one section per group. Tab: one section, the forms
 *  (in the order the arrows take them), then the techniques (drawn on the line above them) */
function hubSpec(app: App, h: Hub): MenuSpec {
  const had = SPEC.get(h);
  if (had) return had;
  const spec: MenuSpec = h.given ? { id: 'given', openKey: ';', sections: [{ name: 'Givens', live: true, rows: [[], h.techs.map(techCard)] }] } : h.calc
    ? { id: 'calc', openKey: 'c', sections: calcSections(app, h) }
    : { id: 'tab', openKey: 'Tab', sections: [{ name: 'Tab', rows: [
      // what has no result to show yet (it asks first: solve for a letter, take out a factor) is a slim chip
      // on one line, as f's inverse and make a function; the cards are for what you can see (user 2026-11-28)
      [...toCalc(app, h), ...tabTechs(h).filter(t => !shows(t))].map(techCard), [
      ...h.forms.map(form => {
        const c: Card = { key: form.chord || undefined, label: form.name, ok: true, run: () => app.apply(form, 1.15) };
        FORM.set(c, form);
        return c;
      }),
      // only what applies: a technique that can't be used here is left off (its key still says why);
      // = and m are the box on top
      ...tabTechs(h).filter(shows).map(techCard),
    ]] }] };
  SPEC.set(h, spec);
  return spec;
}

/** what a C card draws: the equation the step gives, or the new one it adds (worked out once) */
const SHOWN = new WeakMap<Tech, { n: Node; note: string } | null>();
const sideOf = (e: Eq): Node => (e.rel === 'expr' ? e.lhs : e);
/** what taking it writes */
const techMakes = (t: Tech): Node | undefined => techShows(t)?.n;
function techShows(t: Tech): { n: Node; note: string } | null {
  if (SHOWN.has(t)) return SHOWN.get(t)!;
  let out: { n: Node; note: string } | null = null;
  const face = t.face?.();
  if (face) out = { n: sideOf(face), note: t.here ? '' : 'as a new one' };
  else if (t.move && !isErr(t.move)) out = { n: stepShown(t.move, 84), note: '' };
  else if (t.makes) {
    try { const e = t.makes(); if (e && !('error' in e)) out = { n: sideOf(e as Eq), note: 'as a new one' }; } catch { out = null; }
  }
  SHOWN.set(t, out);
  return out;
}

/** Tab with no result to show: an integral's, a sum's or a matrix's own moves are C's (user 2026-11-28), so a chip goes there */
const OWN: Partial<Record<Node['k'], string>> = { int: 'an integral', sum: 'a sum', lim: 'a limit', deriv: 'a derivative', at: 'an integral', mat: 'a matrix', grad: 'a gradient' };
function toCalc(app: App, h: Hub): Tech[] {
  if (h.forms.length || tabTechs(h).some(shows)) return [];
  const aimed = app.sel && app.sel !== 'eq' ? find(app.eq, app.sel) : null;
  let own: string | undefined;
  walk(aimed ?? app.eq, n => { own ??= OWN[n.k]; });
  return own ? [{ key: 'c', label: `the moves of ${own}`, ok: true, run: () => app.openHub(true, true) }] : [];
}

const hasSign = (e: Eq) => SIGNS.some(t => written(e, t));
/** the picture of this section, and of the card browsed or pointed at (typed: with what it was given so far) */
function pictureOf(app: App, at: number | null, typed?: { text: string; eq: Eq }) {
  const h = app.hub!, sec = hubSpec(app, h).sections[h.menu.section], told = toldOf(sec, at, typed), name = pictured(app, sec.name, told?.key);
  // a sign that isn't in the line yet: the picture is of what it would go over
  const G = SIGNS.includes(name as never) && !written(app.eq, name) ? app.ground() : null, on = G && hasSign(app.eq) ? mkEq(G.f, num(0), 'expr') : app.eq;
  // Σ and ∏ of a line without one: its first few, as many as they may be
  const few = G && told?.key !== 't' && told?.key !== 'o' && (sec.name === 'Sums' || sec.name === 'Products') ? cardsOf(sec).map(c => TECH.get(c)!).find(t => t.key === (sec.name === 'Sums' ? 's' : 'p'))?.face?.() : undefined;
  if (few) return sceneFor(sec.name, few, null, null, told, []);
  return sceneFor(name, on, on === app.eq ? app.sel : null, G?.v ?? calcVar(app.eq, null), told, [...app.facts(), ...app.slots.flatMap(s => s.steps)].map(t => t.eq), app.steps[0]?.eq);
}

/** the mouse rests on a card of Tab or C: it plays on the line, and in C's picture, as browsing to it does; off the
 *  cards, the one browsed is back. (The menu stays put under the mouse, unless the line grew into it) */
export function hubHover(this: App, el: Element | null) {
  const h = this.hub;
  if (!h || h.given || h.asking || h.typing || h.awaitVar) return;
  const spec = hubSpec(this, h), at = (el && cardAt(spec, h.menu, el)?.at) ?? h.menu.at;
  if (at === (h.shown ?? null)) return;
  h.shown = at;
  if (h.calc && h.lens?.el.isConnected) h.lens.show(pictureOf(this, at));
  if (h.calc) showMade(this, at);
  clearTimeout(h.rest);
  h.rest = window.setTimeout(() => {
    if (this.hub !== h || h.shown !== at) return;
    this.playStep(playOf(at === null ? null : cardsOf(spec.sections[h.menu.section])[at]));
    const line = this.stage.box('eq'), menu = $('forms'), top = menu.offsetTop, bottom = top + menu.offsetHeight;
    if (line && line.y < bottom && line.y + line.h > top) this.place(menu);
  }, 60);
}

/** beside C's box: what the card you are on writes, in full */
function showMade(app: App, at: number | null) {
  const sec = hubSpec(app, app.hub!).sections[app.hub!.menu.section], c = at === null ? undefined : cardsOf(sec)[at];
  document.querySelector('.forms.calc .hub-eg')?.replaceChildren(...app.calcEgs(sec.name, c && techMakes(TECH.get(c)!)));
}

/** the tab whose pictures a card has: an application is about the slope or about the area */
function pictured(app: App, tab: string, key?: string): string {
  if (tab === 'Applications') return key && 'avgrynx'.includes(key) && app.ground()?.vs.length === 1 ? 'Integrals' : 'Derivatives';
  return tab;
}

/** a card in C, as its picture needs it told */
function toldOf(sec: Section, at: number | null, typed?: { text: string; eq: Eq }): Told | null {
  const t = at === null ? undefined : TECH.get(cardsOf(sec)[at]);
  if (!t) return null;
  const p = t.ask?.pic?.(typed?.text ?? null), m = t.move && !isErr(t.move) ? t.move : null;
  if (p) return { key: t.key, ...p };
  if (typed) return { key: t.key, label: t.label, typed: typed.text, eq: typed.eq, made: techMakes(t) };
  return { key: t.key, label: m?.label ?? t.label, rule: m?.rule, eq: m?.eq, made: techMakes(t) };
}

/** the size a card's maths reads well at, px */
const READ = 14;
/** where each card goes in `cols` columns `colW` wide so that its maths is read: the place, and the room in it */
function placed(ns: Node[], cols: number, colW: number, full = false): { at: string; line: number; room: number }[] {
  const room = (span: number) => span * (colW + 6) - 33;
  const need = ns.map(n => { const w = roomFor(n, READ); let s = 1; while (s < cols && room(s) < w) s++; return s; });
  return packed(need, cols, full).map(([line, col, span]) => ({ at: `${line} / ${col} / auto / span ${span}`, line, room: room(span) }));
}

/** C's cards: three to a line beside the picture, or four to a line where they are many and it gives them its place; one
 *  whose maths wouldn't be read in one column takes two, or the line. Each [columns, the room for one, px] */
const BESIDE = [3, 131] as const, MANY = [4, 136] as const;
function renderCalcHub(this: App, host: HTMLElement) {
  const h = this.hub!;
  const spec = hubSpec(this, h), st = h.menu, sec = spec.sections[st.section];
  host.classList.add('pal', 'tabmenu', 'calc');
  if (spec.sections.some(s => SIGNS.includes(s.name as never))) host.append(this.calcBox(sec.name));
  showMade(this, st.at);
  if (spec.sections.length > 1) host.append(tabsEl(spec, st));
  const drawn = sec.rows[1].filter(c => techShows(TECH.get(c)!)), nodes = new Set(drawn);
  // a sign over a long line is drawn as a book writes it, over f(x); on the card, the box says it in full
  const math1 = (c: Card, colW: number): Node => { const t = TECH.get(c)!, n = techShows(t)!.n; return t.brief && roomFor(n, READ) > colW - 27 ? sideOf(t.brief) : n; };
  const n = drawn.length, lay = ([most, colW]: readonly [number, number]) => { const cols = n === 1 || n === 2 || n === 4 ? 2 : most; return { cols, colW, at: placed(drawn.map(c => math1(c, colW)), cols, (colW + 6) * most / cols - 6, true) }; };
  const beside = lay(BESIDE), many = Math.max(0, ...beside.at.map(p => p.line)) > 4, { cols, colW, at: places } = many ? lay(MANY) : beside;
  const spots = new Map(places.map((p, i) => [drawn[i], p]));
  // the same cards as Tab: the key in the corner, what the step makes drawn as maths, its name under it
  const face = (c: Card) => {
    const t = TECH.get(c)!;
    const card = document.createElement('button');
    card.className = 'chip';
    card.dataset.k = t.key;
    if (t.key) card.innerHTML = `<kbd>${t.key}</kbd>${t.push ? `<span class="by-hand" title="or by hand: aim at ${t.push[1]}, then ${t.push[0]}">${t.push[0]}</span>` : ''}`;
    const label = document.createElement('span');
    label.className = 'cname';
    label.append(mathLabel(t.label + (t.ask && !/→$/.test(t.label) ? ' …' : ''), 11));
    if (t.shortcut) label.insertAdjacentHTML('beforeend', '<span class="short" title="a chain of general moves, each one in the tree">chain</span>');
    const shows = nodes.has(c) ? techShows(t) : null;
    if (!shows) { card.classList.add('tech'); card.append(label); return card; }
    const name = document.createElement('span');
    name.className = 'pal-name';
    name.append(label);
    // it goes beside this equation as a new one: a small + says so (the words took the name's room)
    if (shows.note) card.insertAdjacentHTML('beforeend', '<span class="makes" title="added as a new equation">+</span>');
    const { at, room } = spots.get(c)!;
    card.style.gridArea = at;
    // (a little air on the right as well: the key's corner is on the left)
    const math = cardMath(math1(c, colW), room > 150 ? 17 : 15, room - 6, 40, 11);
    // the key keeps its corner to itself, as far as the maths leaves room for that
    // (and tall maths that leaves none stands under it)
    const spare = room + 20 - parseFloat(math.style.width);
    math.style.marginLeft = `${Math.max(0, Math.min(20, spare))}px`;
    if (t.key && spare < 16 && parseFloat(math.style.height) > 28) card.style.paddingTop = '24px';
    card.append(math, name);
    return card;
  };
  const body = document.createElement('div');
  body.className = 'calc-body';
  // the picture of what you are working on, small beside them; the card you are on plays what it does to it
  if (!many) {
    h.lens ??= new Lens();
    h.lens.show(h.given ? givensScene(this.facts().map(f => f.eq), this.eq, st.at !== null) : pictureOf(this, st.at));
    body.append(h.lens.el);
  }
  host.append(body);
  if (cardsOf(sec).length) {
    const el = cardsEl(sec, st, face, 'pal-items');
    el.style.setProperty('--cols', String(cols));
    if (sec.rows[0].length) el.querySelector('.menu-line')!.classList.add('tab-chips');
    body.append(el);
  } else {
    body.insertAdjacentHTML('beforeend', '<div class="calc-empty"></div>');
    body.lastElementChild!.append(mathProse(sec.empty ?? nothingHere(h), 12));
  }
  if (h.typing) this.calcTypeReady();
  if (h.asking) {
    const ask = document.createElement('div');
    ask.className = 'pal-ask';
    ask.innerHTML = `<span>${escapeHtml(h.asking.ask!.prompt)}</span><span id="calc-input"></span><span class="op-note" id="calc-asked">${escapeHtml(h.asking.ask!.hint)}, ${h.asking.ask!.bare ? 'or Enter alone picks one' : 'Enter applies'}</span>`;
    host.append(ask);
  }
  if (h.asking) {
    const input = mathField($('calc-input'), {
      onKey: ev => {
        if (ev.key === 'Escape') { h.asking = undefined; this.renderHub(); return true; }
        if (ev.key !== 'Enter') return false;
        const { bare } = h.asking!.ask!;
        if (!input.value.trim() && bare) { this.closeHub(false); bare(); return true; }
        if (!input.value.trim()) { this.refuse(h.asking!.ask!.hint[0].toUpperCase() + h.asking!.ask!.hint.slice(1) + ', then Enter.'); return true; }
        const t = h.asking!, made = t.ask!.makes?.(input.value);
        // what is wrong with it is said with the menu still open, so it can be put right
        if (made && 'error' in made) { this.refuse(made.error); return true; }
        this.closeHub(false);
        t.ask!.run(input.value);
        return true;
      },
    });
    // what it gives, as it is typed: written out beside it, and in the picture
    const makes = h.asking.ask!.makes, note = $('calc-asked'), hint = note.textContent;
    if (makes) input.el.addEventListener('input', () => {
      const got = input.value.trim() ? makes(input.value) : null, shown = got && !('error' in got) ? got : null;
      note.classList.toggle('made', !!shown);
      if (shown) note.replaceChildren(cardMath(sideOf(shown), 16, 420, 44));
      else note.textContent = hint;
      h.lens!.show(pictureOf(this, st.at, shown ? { text: input.value, eq: shown } : undefined));
      this.place(host);
    });
    setTimeout(() => input.focus(), 0);
  }
}

export function renderHub(this: App) {
  const h = this.hub!;
  h.shown = h.menu.at;
  const host = $('forms');
  host.replaceChildren();
  host.className = 'forms hub';
  if (h.calc) {
    renderCalcHub.call(this, host);
    host.hidden = false;
    this.place(host);
    return;
  }
  if (h.awaitVar) {
    const left = fitting(solvable(this.eq), h.pending ?? '').left;
    const row = document.createElement('div');
    row.className = 'hub-row';
    row.innerHTML = `<span class="hub-title">Solve for</span>` + solvable(this.eq).map(v => `<button class="chip var${left.includes(v) ? '' : ' off'}${v === h.letter ? ' at' : ''}" data-k="${v}"><kbd><span class="nm">${varHtml(v)}</span></kbd></button>`).join('');
    host.append(row);
  } else {
    const spec = hubSpec(this, h), st = h.menu;
    host.classList.add('pal', 'tabmenu');
    // the box on top, as in the f menu: do something to the aimed piece and undo it, or rewrite it
    const box = document.createElement('div');
    box.className = 'pal-type' + (h.typing ? '' : ' idle');
    box.innerHTML = `<span class="pal-glyph">≡</span>${h.typing ? '<span id="hub-input" aria-label="what to do and undo"></span><span id="hub-note" class="pal-note"></span>' : `<span id="hub-idle" class="pal-ph" tabindex="0" role="textbox" aria-label="do and undo">do and undo, or rewrite as <kbd>=</kbd></span><span class="pal-note hub-eg"></span>`}`;
    host.append(box);
    // the examples as maths, what each one makes of the piece (□): a click types it
    const egs = box.querySelector('.hub-eg');
    if (egs) egs.replaceChildren(...([['□ + n − n', '+n'], ['(2□)/2', '*2'], ['(□^2)^(1/2)', '^2'], ['e^(ln(□))', 'ln']] as const).map(([show, typed]) => {
      const b = document.createElement('button');
      b.className = 'pal-eg';
      b.title = `type ${typed}`;
      b.append(cardMath(parseExpr(show), 14, 120));
      b.addEventListener('mousedown', ev => { ev.preventDefault(); this.hubType(typed); });
      return b;
    }));
    // one even grid of cards, as the f menu: the key in the corner, the maths, the name under it. Two cards share
    // the line, and one whose maths is long takes the room of two
    const drawn = (c: Card): Node | null => {
      const form = FORM.get(c), tm = TECH.get(c)?.move;
      if (form) return (form.select && find(form.eq, form.select)) || form.eq;
      return tm && !isErr(tm) ? stepShown(tm, 200) : null;
    };
    const made = cardsOf(spec.sections[0]).filter(drawn), cols = made.length === 4 ? 2 : Math.min(3, made.length);
    const spots = new Map(placed(made.map(c => drawn(c)!), cols, (480 + 6) / cols - 6).map((p, i) => [made[i], p]));
    const face = (c: Card) => {
      const card = document.createElement('button');
      card.dataset.k = c.key ?? '';
      card.className = 'chip';
      const n = drawn(c);
      if (c.key) card.innerHTML = `<kbd>${c.key}</kbd>`;
      const name = document.createElement('span');
      name.className = 'pal-name';
      name.append(mathLabel(c.label, 11));
      if (!n) { card.classList.add('tech'); card.append(mathLabel(c.label, 12)); return card; }
      const { at, room } = spots.get(c)!;
      card.style.gridArea = at;
      card.append(cardMath(n, room > 150 ? 18 : 15, room, 46, 11), name);
      return card;
    };
    if (cardsOf(spec.sections[0]).length) {
      const el = cardsEl(spec.sections[0], st, face, 'pal-items');
      el.style.setProperty('--cols', String(cols));
      const first = el.querySelector('.menu-line');
      const c0 = first && cardsOf(spec.sections[0])[Number(first.querySelector('[data-i]')?.getAttribute('data-i'))];
      if (c0 && !FORM.get(c0) && !shows(TECH.get(c0)!)) first!.classList.add('tab-chips');
      host.append(el);
    }
    else host.insertAdjacentHTML('beforeend', '<div class="calc-empty">Nothing to rewrite here. Aim at another piece with the arrows.</div>');
    if (h.typing) {
      const input = mathField($('hub-input'), {
        onKey: ev => {
          if (ev.key === 'Escape') { h.typing = false; this.peek = null; this.renderMain({ quick: true }); this.renderHub(); this.renderHints(); return true; }
          if (ev.key !== 'Enter') return false;
          const r = doNothing(this.eq, this.sel, input.value);
          if (isErr(r)) { this.refuse(r.error); return true; }
          this.closeHub(false);
          this.apply(r, 1.05);
          return true;
        },
        placeholder: '+ n, × 2, ^2, ln, or a form',
      });
      input.el.addEventListener('input', () => this.hubTyped());
      // what = starts from (the piece as written) is selected, so typing + 1 replaces it and editing keeps it
      const pre = h.typed;
      if (pre) { input.value = pre; h.typed = undefined; }
      setTimeout(() => { input.focus(); if (pre && pre !== '*') input.select(); }, 0);
    } else {
      const idle = document.getElementById('hub-idle');
      idle?.addEventListener('mousedown', ev => { ev.preventDefault(); this.hubType(''); });
    }
  }
  host.hidden = false;
  this.place(host);
  host.querySelector('.form-card.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
