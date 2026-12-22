// Algebrix's side of the door to the page (doc/port.ts): the only file where the App and the page
// meet. The page asks through WorkPort; the App calls stageMoved after it draws a step and keep on y.
import { answersTex } from './answers';
import type { App } from './app';
import { Page } from '../doc/page';
import { WorkPort, WorkLine, Suggestion, Checked } from '../doc/port';
import { judge, follows } from '../engine/judge';
import { fromLatex, toLatex } from '../engine/latex';
import { Eq, key, relOf } from '../engine/ast';
import { isIdentity } from '../engine/goals';
import type { Lean } from '../engine/moves';
import { layout } from '../render/layout';
import { Stage, Transition } from '../render/stage';
import { homeOf, place } from './sheet';
import { notationAt, noteTex } from './notation';
import { labelTex } from './mathlabel';
import { sound } from './sound';
import { Flight, fly } from './flight';
import { treeOf } from './tree';
import type { Mark } from './treeview';
import { ms } from './prefs';
import { motion } from '../doc/papertools';
import { $ } from './shared';
import { pageFocus } from './panels';
import { works, PAGE } from './works';
import type { Slot, Step } from './shared';

/** step i is an expression that equals the one before it (a row operation makes another matrix, not the
 *  same one) */
const equals = (steps: Step[], i: number): { equal?: true } => {
  const a = steps[i - 1]?.eq, b = steps[i].eq;
  return a && relOf(a) === 'expr' && relOf(b) === 'expr' && !(a.lhs.k === 'mat' && b.lhs.k === 'mat') ? { equal: true } : {};
};

interface LiveView { host: HTMLElement; stage: Stage; size: number; onLine: (cur: WorkLine) => void; shown: string }

/** the step of s its cases came out of */
const splitAt = (a: App, s: Slot): number => {
  const from = a.slots.find(c => c.origin && c.from?.slot === s.uid)?.from;
  return from ? s.steps.findIndex(st => st.id === from.step) : s.at;
};

/** a step as the page writes it. id: the step's (or 'answers': the line after a split, with every answer) */
type StepLine = WorkLine & { id: string; minor?: boolean };
/** what the page had of a work when its problem started changing: the steps, and the page's own lines.
 *  wrote, then: what it was made to say last, and the steps that said it */
export interface Kept { path: StepLine[]; lines: string; wrote: string | null; then: StepLine[] }

export class PagePort implements WorkPort {
  page: Page;
  private views = new Map<string, Set<LiveView>>();

  constructor(private app: App, host: HTMLElement) {
    this.page = new Page(host, this);
    // writing on the page widens it; going back to the stage gives the stage the room
    host.addEventListener('focusin', () => pageFocus(true));
    host.addEventListener('focusout', () => requestAnimationFrame(() => { if (!host.contains(document.activeElement)) pageFocus(false); }));
  }

  private slotOf(work: string) { return this.app.slots.findIndex(s => s.uid === work); }

  draw(latex: string, size: number) {
    let eq: Eq;
    try { eq = fromLatex(latex, true); } catch { return null; }
    const lay = layout(eq, size);
    const el = document.createElement('div');
    el.className = 'mini';
    el.style.width = `${lay.w}px`;
    el.style.height = `${lay.asc + lay.desc}px`;
    new Stage(el).show(lay, 0, 0, null);
    return { el, eqX: lay.eqX, w: lay.w };
  }

  /** the line coming over from the page: the stage's own shows when it is there */
  private coming: (Flight & { eq: Eq }) | null = null;

  open(latex: string, from?: DOMRect | null): { work: string } | { error: string } {
    let eq: Eq;
    try { eq = fromLatex(latex, true); } catch (e) {
      const why = `Algebrix can't read that maths yet: ${(e as Error).message}`;
      this.app.refuse(why);
      return { error: why };
    }
    if (isIdentity(eq)) eq = { ...eq, rel: '≟' };
    const a = this.app;
    a.closeModes();
    // the sample a new work opens with makes way
    const full = place(a, eq, a.slots.length > 0 && !a.untouched);
    if (full) { a.refuse(full); return { error: full }; }
    a.writing = 'edit';
    a.setMode('solve');
    sound.commit();
    a.stage.clear();
    a.renderAll(null);
    if (from?.width && motion()) this.come(from); else a.entrance();
    a.save();
    a.say(`On the stage: work on it with your moves. y puts your steps on the page; Ctrl ↵ goes back there.`);
    return { work: a.slots[a.cur].uid! };
  }

  /** the stage's line flies in from where it stands on the page */
  private come(from: DOMRect) {
    const { stage } = this.app, lay = stage.layout, host = $('stage'), at = stage.box('eq');
    if (!lay || !at) return;
    const copy = document.createElement('div');
    copy.className = 'mini';
    Object.assign(copy.style, { width: `${at.w}px`, height: `${at.h}px`, color: 'var(--ink)' });
    copy.dataset.w = String(at.w);
    new Stage(copy).show(lay, stage.ox - at.x, stage.oy - at.y, null);
    host.classList.add('awaits');
    this.coming = { eq: this.app.eq, ...fly(copy, from, () => this.placeOnStage(), () => { this.coming = null; host.classList.remove('awaits'); sound.tick(3); }) };
  }
  private placeOnStage(): DOMRect | null {
    const r = this.app.stage.box('eq'), h = $('stage').getBoundingClientRect();
    return r && new DOMRect(h.left + r.x, h.top + r.y, r.w, r.h);
  }

  focus(work: string) {
    const i = this.slotOf(work);
    if (i < 0) return;
    (document.activeElement as HTMLElement | null)?.blur();
    if (i !== this.app.cur) this.app.switchTo(i);
    this.app.say('Back on the stage: keys are moves again. y puts your steps on the page; Ctrl ↵ goes back there.');
  }

  has(work: string) { return this.slotOf(work) >= 0; }

  /** where a work stands: its step, and what the page writes for it. An equation split into cases is
   *  written with every answer once they are all found (x = 1 or x = 3), not with the one case you are on */
  private lineOf(work: string): (WorkLine & { eq: Eq }) | null {
    const i = this.slotOf(work);
    if (i < 0) return null;
    const s = this.app.slots[i], st = s.steps[s.at], all = answersTex(this.app, i);
    if (all) return { eq: st.eq, latex: all, rule: labelTex(s.steps[splitAt(this.app, s) + 1]?.label ?? '') };
    return { eq: st.eq, latex: toLatex(st.eq), rule: s.at === 0 ? '' : labelTex(st.label), ...equals(s.steps, s.at) };
  }

  current(work: string) { return this.lineOf(work); }

  live(work: string, host: HTMLElement, size: number, onLine: (cur: WorkLine) => void) {
    const v: LiveView = { host, stage: new Stage(host), size, onLine, shown: '' };
    host.classList.add('mini');
    let set = this.views.get(work);
    if (!set) this.views.set(work, set = new Set());
    set.add(v);
    this.show(v, work, null);
    return () => { set!.delete(v); };
  }

  private show(v: LiveView, work: string, tr: Transition | null) {
    const c = this.lineOf(work);
    if (!c) return;
    const k = `${key(c.eq)}|${c.latex}|${c.rule}`;
    if (k === v.shown) return;
    v.shown = k;
    const lay = layout(c.eq, v.size);
    v.host.style.width = `${lay.w}px`;
    v.host.style.height = `${lay.asc + lay.desc}px`;
    v.host.dataset.eqx = lay.eqX === null ? '' : String(lay.eqX);
    // the same move as on the stage, the same pieces travelling, only smaller
    v.stage.show(lay, 0, 0, tr);
    v.onLine({ latex: c.latex, rule: c.rule, ...(c.equal ? { equal: c.equal } : {}) });
  }

  /** the stage drew the current step of the current equation: the page's live lines follow it (and the
   *  equation it is a case of, whose line has every answer) */
  stageMoved(tr: Transition | null) {
    const a = this.app, s = a.slot;
    // (drawn again where it is, as the columns change width, it is still on its way)
    if (this.coming && this.coming.eq !== a.eq) this.coming.finish();
    if (!s?.uid || a.preview || a.peek) return;
    for (const work of new Set([s.uid, homeOf(a, s).uid!])) for (const v of this.views.get(work) ?? []) this.show(v, work, work === s.uid ? tr : null);
  }

  /** what the page says in the problem this work is part of, read as equations. Work that came out of
   *  other work (a new equation made from it) is still part of its problem */
  said(of: Slot): Lean[] {
    const a = this.app, seen = new Set<Slot>();
    for (let s: Slot | undefined = of; s && !seen.has(s); s = s.from && a.slots.find(o => o.uid === s!.from!.slot)) {
      seen.add(s);
      const got = s.uid ? this.page.said(s.uid) : null;
      if (got) return got.flatMap(({ at, latex }) => { const eq = this.readOnce(latex); return eq ? [{ at, eq }] : []; });
    }
    return [];
  }
  private reading = new Map<string, Eq | null>();
  /** a formula of the page as an equation (or null), read once */
  readOnce(latex: string): Eq | null {
    if (!this.reading.has(latex)) { let eq: Eq | null = null; try { eq = fromLatex(latex, true); } catch { /* maths the stage can't read stays on the page */ } this.reading.set(latex, eq); }
    return this.reading.get(latex)!;
  }

  /** the page changed: what it says under the equation follows */
  written() {
    clearTimeout(this.later);
    // once you pause: it reads the problem's formulas again, and the work follows what they say now
    this.later = window.setTimeout(() => { this.app.follow(); this.app.renderGivens(); if (this.app.eq) this.app.drawGraph(false, true); this.markTree(); }, 160);
  }
  private later = 0;

  /** the steps of this work as the page writes them: up to the one it is on, or all of them (whole). With
   *  every case solved it goes as you would write it: up to the split, then all the answers */
  linesOf(s: Slot, whole = false): StepLine[] {
    const a = this.app, all = answersTex(a, a.slots.indexOf(s)), end = all ? splitAt(a, s) : whole ? s.steps.length - 1 : s.at;
    // a tidying step (played by itself after a move, or a simplify) is minor: Key steps on the page leave it out
    const path: StepLine[] = s.steps.slice(1, end + 1).map((st, i) => ({ id: st.id ?? '', latex: toLatex(st.eq), rule: labelTex(st.label), ...equals(s.steps, i + 1), minor: !!st.auto || /^(simplify|tidy|arrange|reorder|standard order|collect)/i.test(st.label) || (st.rule === 'simplify' && st.label.includes(' = ')) }));
    if (all) path.push({ id: 'answers', latex: all, rule: this.lineOf(s.uid!)!.rule, minor: false });
    return path;
  }

  /** what the page has of this work, before the work is played again */
  kept(s: Slot): Kept { return { path: this.linesOf(s, true), lines: this.page.kept(s.uid!), wrote: null, then: [] }; }
  /** the work was played again (ui/again.ts): what the page kept from it follows. was: the page before the
   *  first change; became: which step each old one is now; first: its first line, when the stage changed it */
  replayed(s: Slot, was: Kept, became: Map<string, string>, first: Eq | null) {
    const uid = s.uid!, latex = first ? toLatex(first) : this.page.first(uid);
    if (latex === null) return;
    // written on since, or undone: what the page says now is what follows
    const there = this.page.kept(uid), touched = was.wrote !== null && was.wrote !== there;
    const now = this.linesOf(s, true), of = (id?: string) => now.find(l => l.id === id);
    this.page.rewrite(uid, { latex, from: toLatex(s.steps[0].eq) }, touched ? there : was.lines, line => {
      const old = was.path.find(l => l.latex === line), then = touched ? was.then.find(l => l.latex === line) : undefined;
      return old || then ? (old && of(old.id === 'answers' ? old.id : became.get(old.id))) ?? of(then?.id) ?? null : undefined;
    });
    was.then = now;
    was.wrote = this.page.kept(uid);
  }

  /** y: the line you are on goes onto the page, with the steps that led there since the last line it has */
  keep() {
    const a = this.app, on = a.slot;
    if (!on?.uid) return;
    const s = answersTex(a) ? homeOf(a, on) : on;
    // gone back to a line before the last one the page has: that line is left out, or put back
    const has = this.page.linesFrom(s.uid!), all = this.linesOf(s, true), now = s.at ? all[s.at - 1]?.latex : null;
    const last = has ? all.findIndex(l => l.latex === has[has.length - 1].latex) : -1;
    if (now && s === on && last >= s.at) return this.choose(s, now);
    const fresh = this.page.first(s.uid!) === null, path = this.linesOf(s), n = this.page.keep(s.uid!, { latex: toLatex(s.steps[0].eq) }, path);
    if (n) {
      if (fresh) this.send(s, path); else sound.tick(3);
      a.say(n > 1 ? `${n} lines on the page.` : 'On the page.');
    } else a.refuse('That line is on the page already. Make a move, then y keeps the next one.');
  }

  /** a line of the work off the page, or onto it where it belongs */
  choose(s: Slot, latex: string) {
    const a = this.app, on = this.page.choose(s.uid!, latex, this.linesOf(s, true));
    if (on === null) return a.refuse('The last line on the page always shows: it is where the work got to.');
    sound.tick(on ? 3 : 1, 0.6);
    a.say(on ? 'That line is on the page.' : `Left out of the page. ${s === a.slot && toLatex(a.eq) === latex ? 'y' : 'Its dot'} puts it back.`);
    this.markTree();
  }
  /** the mark beside a step of the tree: its line on the page, or not */
  pressMark(col: number, id: string) {
    const s = this.app.slots[col], i = s.steps.findIndex(st => treeOf(s).vis.get(st.id!) === id && this.marked(s)?.get(id) !== 'stays');
    const line = i > 0 ? this.linesOf(s, true).filter(l => treeOf(s).vis.get(l.id) === id).pop() : undefined;
    if (line) this.choose(s, line.latex);
  }
  /** which steps of a work the page has the line of */
  private marked(s: Slot): Map<string, Mark> | null {
    const has = s.uid ? this.page.linesFrom(s.uid) : null;
    if (!has) return null;
    const { vis } = treeOf(s), lines = this.linesOf(s, true), out = new Map<string, Mark>(), last = has[has.length - 1].latex;
    const upTo = lines.map(l => l.latex).lastIndexOf(last);
    out.set(vis.get(s.steps[0].id!)!, 'stays');
    lines.slice(0, upTo + 1).forEach((l, i) => { if (vis.has(l.id)) out.set(vis.get(l.id)!, i === upTo ? 'stays' : has.some(h => h.latex === l.latex && h.shown) ? 'on' : 'off'); });
    return out;
  }
  markTree() {
    const all = new Map<string, Map<string, Mark>>();
    for (const s of this.app.slots) { const m = this.marked(s); if (m) all.set(s.uid!, m); }
    this.app.tree.mark(all);
    this.app.treeBig.view.mark(all);
  }

  /** the first time work goes onto the page, its lines fly there: each from its place in the tree, the one
   *  you are on from the stage */
  private send(s: Slot, path: StepLine[]) {
    const a = this.app, col = a.slots.indexOf(s), lines = this.page.landed(s.uid!), vis = treeOf(s).vis;
    const ids = [s.steps[0].id!, ...path.map(l => l.id)];
    if (!lines.length) sound.tick(3);
    lines.forEach((l, i) => {
      const id = i === lines.length - 1 ? null : vis.get(ids[Math.min(i, ids.length - 1)]), from = (id && a.tree.rectOf(col, id)) || this.placeOnStage();
      if (from) fly(l.copy, from, l.place, () => { l.land(); if (i < 4) sound.tick(1 + i, 0.6); }, Math.min(ms(70), ms(420) / lines.length) * i); else l.land();
    });
  }

  /** the graph's picture onto the page, as LaTeX: from its place on screen to its place there. A picture of
   *  the same thing from this work is drawn anew instead of twice */
  figure(work: string | null, tex: string, caption: string, from: DOMRect): 'new' | 'again' | 'same' {
    const got = this.page.figure(work, tex, caption);
    if (got.done === 'same') return 'same';
    if (got.land) { const l = got.land; fly(l.copy, from, l.place, () => { l.land(); sound.tick(4); }); } else sound.tick(3);
    return got.done;
  }

  /** a piece in hand over the page (ui/carry.ts), which leans in for it; and let go there */
  over(x: number, y: number, latex: string) {
    const wide = this.page.over(x, y, latex);
    pageFocus(!!wide);
    return wide;
  }
  drop(): boolean {
    const put = this.page.drop();
    if (put) sound.tick(3);
    this.leave();
    return put;
  }
  /** what the page leaned in for is over: a moment later the stage has its room back (unless you write there now) */
  private leave() {
    clearTimeout(this.leaving);
    this.leaving = window.setTimeout(() => { if (!this.app.carry && !$('page').contains(document.activeElement)) pageFocus(false); }, ms(900));
  }
  private leaving = 0;

  /** a tour writes on a page of its own */
  lend(words: string | null) { this.page.lend(words); }

  suggest(before: string, latex: string) {
    const got = notationAt(before, latex);
    if (!got) return null;
    const items: Suggestion[] = got.items.map(n => ({ look: n.look, name: n.name, tex: noteTex(n) }));
    return { from: got.from, to: got.to, items };
  }

  /** Alt+P on the stage: the lines the page has of this work, played there */
  play() { this.page.playDerivation(this.app.slot && homeOf(this.app, this.app.slot).uid); }

  /** Ctrl+Enter on the stage: back to the page, at the lines of the equation you are on */
  back() {
    const s = this.app.slot;
    if (s?.uid && this.page.showWork(s.uid)) { this.app.say('On the page, at its lines. Ctrl ↵ there goes back to the stage.'); return; }
    this.app.refuse('This equation is not on the page yet: y puts it there, where you last wrote.');
  }

  /** the App opened, made or first saved a work: the page shows that work's document */
  workChanged() {
    if (this.app.workId) this.page.use(PAGE + this.app.workId);
  }

  named(title: string) {
    const a = this.app;
    if (!a.workId) a.save();
    if (!a.workId) return;
    works.rename(a.workId, title);
    $('work-name').textContent = works.get(a.workId)?.name ?? title;
  }

  fresh() {
    this.app.newWork();
    // a work is stored from its first save: the new document has its own place straight away
    this.app.save();
    this.workChanged();
  }

  library() { this.app.closeModes(); this.app.library.open(); }

  snapshot() {
    const a = this.app;
    return { slots: a.slots, cur: a.cur, domains: a.domains };
  }

  restore(work: unknown) {
    const w = work as { slots?: Slot[]; cur?: number; domains?: Record<string, unknown> };
    if (!Array.isArray(w?.slots) || !w.slots.length) return this.fresh();
    const made = works.create<Slot>(w.slots);
    works.save<Slot>(made.id, { slots: w.slots, cur: w.cur ?? 0, domains: (w.domains ?? {}) as never });
    this.app.openWork(made.id);
  }

  /** a derivation plays on the page, which leans in for it: the stage and the graph go through the steps its
   *  lines are of, and come back to where you are with the last one */
  played(at: Parameters<NonNullable<WorkPort['played']>>[0]) {
    const a = this.app, col = at?.work && !at.last ? this.slotOf(at.work) : -1, s = a.slots[col];
    const line = s && at!.n ? this.linesOf(s, true).filter(l => l.latex === at!.latex).pop()?.id : s?.steps[0].id;
    a.lookAt((line && treeOf(s).vis.get(line)) ?? null, Math.max(0, col), true);
    if (!at) return this.leave();
    clearTimeout(this.leaving);
    pageFocus(true);
    if (at.last) sound.commit(); else if (at.n) sound.move(1 + 0.05 * at.n, { from: 0.6, to: 0.6 });
  }

  check(a: string, b: string, rel?: string): Checked {
    const v = rel === '⇒' ? judge(a, b, true) : rel ? follows(a, rel, b) : judge(a, b);
    return v.k === 'unknown' || v.k === 'same' ? { k: v.k } : { k: v.k, at: v.at };
  }

  release() {
    $('stage').focus?.();
    this.app.say('Keys move maths again. Click the page to write.');
  }
}
