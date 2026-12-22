// Algebrix's side of the door to the page (doc/port.ts): the only file where the App and the page
// meet. The page asks through WorkPort; the App calls stageMoved after it draws a step and keep on y.
import { answersTex } from './answers';
import type { App } from './app';
import { Page } from '../doc/page';
import { WorkPort, Suggestion, Checked } from '../doc/port';
import { judge, follows } from '../engine/judge';
import { fromLatex, toLatex } from '../engine/latex';
import { Eq, key } from '../engine/ast';
import { isIdentity } from '../engine/goals';
import { layout } from '../render/layout';
import { Stage, Transition } from '../render/stage';
import { place } from './sheet';
import { notationAt, noteTex } from './notation';
import { sound } from './sound';
import { $ } from './shared';
import { pageFocus } from './panels';
import { works, PAGE } from './works';
import type { Slot } from './shared';

interface LiveView { host: HTMLElement; stage: Stage; size: number; onLine: (cur: { latex: string; rule: string }) => void; shown: string }

/** the equation a case came out of (itself, when it isn't a case) */
const homeOf = (a: App, s: Slot): Slot => (s.origin && s.from ? a.slots.find(h => h.uid === s.from!.slot) : null) ?? s;
/** the step of s its cases came out of */
const splitAt = (a: App, s: Slot): number => {
  const from = a.slots.find(c => c.origin && c.from?.slot === s.uid)?.from;
  return from ? s.steps.findIndex(st => st.id === from.step) : s.at;
};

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

  open(latex: string): { work: string } | { error: string } {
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
    a.entrance();
    a.save();
    a.say(`On the stage: work on it with your moves. y puts your steps on the page; Ctrl ↵ goes back there.`);
    return { work: a.slots[a.cur].uid! };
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
  private lineOf(work: string): { eq: Eq; latex: string; rule: string } | null {
    const i = this.slotOf(work);
    if (i < 0) return null;
    const s = this.app.slots[i], st = s.steps[s.at], all = answersTex(this.app, i);
    if (all) return { eq: st.eq, latex: all, rule: s.steps[splitAt(this.app, s) + 1]?.label ?? '' };
    return { eq: st.eq, latex: toLatex(st.eq), rule: s.at === 0 ? '' : st.label };
  }

  current(work: string) { return this.lineOf(work); }

  live(work: string, host: HTMLElement, size: number, onLine: (cur: { latex: string; rule: string }) => void) {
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
    v.onLine({ latex: c.latex, rule: c.rule });
  }

  /** the stage drew the current step of the current equation: the page's live lines follow it (and the
   *  equation it is a case of, whose line has every answer) */
  stageMoved(tr: Transition | null) {
    const a = this.app, s = a.slot;
    if (!s?.uid || a.preview || a.peek) return;
    for (const work of new Set([s.uid, homeOf(a, s).uid!])) for (const v of this.views.get(work) ?? []) this.show(v, work, work === s.uid ? tr : null);
  }

  /** y: the line you are on goes onto the page, with the steps that led there since the last line it has */
  keep() {
    const a = this.app, on = a.slot;
    if (!on?.uid) return;
    // with every case solved, the work goes on the page as you would write it: up to the split, then all the answers
    const all = answersTex(a), s = all ? homeOf(a, on) : on;
    // a tidying step (played by itself after a move, or a simplify) is minor: Key steps on the page leave it out
    const path = s.steps.slice(1, (all ? splitAt(a, s) : s.at) + 1).map(st => ({ latex: toLatex(st.eq), rule: st.label, minor: !!st.auto || /^(simplify|tidy|arrange|standard order|collect)/i.test(st.label) }));
    if (all) path.push({ latex: all, rule: this.lineOf(s.uid!)!.rule, minor: false });
    const n = this.page.keep(s.uid!, { latex: toLatex(s.steps[0].eq) }, path);
    if (n) { sound.tick(3); a.say(n > 1 ? `${n} lines on the page.` : 'On the page.'); }
    else a.refuse('That line is on the page already. Make a move, then y keeps the next one.');
  }

  suggest(before: string, latex: string) {
    const got = notationAt(before, latex);
    if (!got) return null;
    const items: Suggestion[] = got.items.map(n => ({ look: n.look, name: n.name, tex: noteTex(n) }));
    return { from: got.from, to: got.to, items };
  }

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

  check(a: string, b: string, rel?: string): Checked {
    const v = rel === '⇒' ? judge(a, b, true) : rel ? follows(a, rel, b) : judge(a, b);
    return v.k === 'unknown' || v.k === 'same' ? { k: v.k } : { k: v.k, at: v.at };
  }

  release() {
    $('stage').focus?.();
    this.app.say('Keys move maths again. Click the page to write.');
  }
}
