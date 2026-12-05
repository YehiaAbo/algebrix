// Algebrix's side of the door to the page (doc/port.ts): the only file where the App and the page
// meet. The page asks through WorkPort; the App calls stageMoved after it draws a step and keep on y.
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
    const full = place(a, eq, a.slots.length > 0);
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

  private eqOf(work: string): { eq: Eq; rule: string } | null {
    const i = this.slotOf(work);
    if (i < 0) return null;
    const s = this.app.slots[i];
    const st = s.steps[s.at];
    return { eq: st.eq, rule: s.at === 0 ? '' : st.label };
  }

  current(work: string) {
    const c = this.eqOf(work);
    return c ? { latex: toLatex(c.eq), rule: c.rule } : null;
  }

  live(work: string, host: HTMLElement, size: number, onLine: (cur: { latex: string; rule: string }) => void) {
    const v: LiveView = { host, stage: new Stage(host), size, onLine, shown: '' };
    host.classList.add('mini');
    let set = this.views.get(work);
    if (!set) this.views.set(work, set = new Set());
    set.add(v);
    const c = this.eqOf(work);
    if (c) this.show(v, c.eq, c.rule, null);
    return () => { set!.delete(v); };
  }

  private show(v: LiveView, eq: Eq, rule: string, tr: Transition | null) {
    const k = key(eq) + '|' + rule;
    if (k === v.shown) return;
    v.shown = k;
    const lay = layout(eq, v.size);
    v.host.style.width = `${lay.w}px`;
    v.host.style.height = `${lay.asc + lay.desc}px`;
    v.host.dataset.eqx = lay.eqX === null ? '' : String(lay.eqX);
    // the same move as on the stage, the same pieces travelling, only smaller
    v.stage.show(lay, 0, 0, tr);
    v.onLine({ latex: toLatex(eq), rule });
  }

  /** the stage drew the current step of the current equation: the page's live lines follow it */
  stageMoved(tr: Transition | null) {
    const a = this.app, s = a.slot;
    if (!s?.uid || a.preview || a.peek) return;
    const set = this.views.get(s.uid);
    if (!set?.size) return;
    const st = s.steps[s.at];
    for (const v of set) this.show(v, st.eq, s.at === 0 ? '' : st.label, tr);
  }

  /** y: the line you are on goes onto the page, with the steps that led there since the last line it has */
  keep() {
    const a = this.app, s = a.slot;
    if (!s?.uid) return;
    // a tidying step (played by itself after a move, or a simplify) is minor: Key steps on the page leave it out
    const path = s.steps.slice(1, s.at + 1).map(st => ({ latex: toLatex(st.eq), rule: st.label, minor: !!st.auto || /^(simplify|tidy|arrange|standard order|collect)/i.test(st.label) }));
    const n = this.page.keep(s.uid, { latex: toLatex(s.steps[0].eq) }, path);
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
