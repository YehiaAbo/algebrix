// The problem changes and the work follows: a given or the first line edited on the page (or a number
// nudged on the stage with Alt ↑ ↓) plays your steps again on it, on the stage, in the tree and on the
// page. A step that can't be taken again stops it there and says so. What a given said before stays as a
// branch of the tree; a changed first line is one undo away. The engine of it: engine/again.ts.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, find, key, neg, num, replace } from '../engine/ast';
import { More, playAgain, sameIds, sameKind } from '../engine/again';
import { leadPositive } from '../engine/isolate';
import { Lean } from '../engine/moves';
import { toText } from '../engine/print';
import { exchange, familyOf, remember, stepFrom } from './sheet';
import { Slot, Step } from './shared';
import type { Kept } from './pageport';
import { ensureIds, keepLine } from './tree';
import { sound } from './sound';
import type { App } from './app';

/** the work as it was before the problem started changing, so a number typed digit by digit (1, then 12)
 *  is one change. It ends with the next move of your own */
const BEFORE = new WeakMap<App, Map<string, Before>>();
/** the work and every case that came out of it, what the page had of it, and what it was last played on */
type Before = { family: Slot[]; page: Kept; on?: string };
const before = (a: App) => { let m = BEFORE.get(a); if (!m) BEFORE.set(a, m = new Map<string, Before>()); return m; };
/** the problem a work is played on: its first line, and what is given */
const problem = (first: Eq | null, facts: Lean[]) => [first ? key(first) : '', ...facts.map(f => `${f.at} ${key(f.eq)}`)].join('\n');
/** what the page had of a work, for undo and redo over a change of its problem */
const PAGE_WAS = new WeakMap<Slot, Kept>();
/** undo (or redo) went over a change of the problem: the page says it as it was then too */
export function restored(this: App, was: Slot) {
  const s = this.slot!, page = PAGE_WAS.get(s);
  if (!page || s === was) return;
  this.pagePort.replayed(s, page, new Map(s.steps.map(st => [st.id!, st.id!])), s.steps[0].eq);
  const other = PAGE_WAS.get(was);
  if (other) other.wrote = page.wrote;
}
/** your own move: the problem as it stands now is what the next change is measured from */
export function fromHere(this: App) { before(this).clear(); }

/** Tab's and C's moves for a line that isn't on the stage, for the replay to look through (and to have them warm) */
export function menusOn(a: App): More {
  return (e, sel) => {
    // the app as it would be on that line: the same everything, another equation
    const there = Object.create(a) as App;
    for (const [k, value] of Object.entries({ eq: e, sel, base: e })) Object.defineProperty(there, k, { value, writable: true });
    return [false, true].flatMap(calc => (calc ? there.calcTechniques() : there.techniques())).flatMap(t => { const m = t.move; return m && !('error' in m) ? [{ id: `menu ${t.group ?? ''}${t.key} ${t.label.replace(/[−-]?\d+(?:[./]\d+)*/g, '#')}`, make: () => m }] : []; });
  };
}

/** what a given says now, when it is the same given with another number (never when it is just gone or moved) */
function saysNow(facts: Lean[], g: Lean): Eq | null {
  if (facts.some(f => key(f.eq) === key(g.eq))) return null;
  const f = facts.find(x => x.at === g.at);
  return f && sameKind(f.eq, g.eq) ? f.eq : null;
}

/** the page was written on: every work whose problem says something else now follows it */
export function follow(this: App) {
  if (this.mode === 'write') return;
  for (const s of [...this.slots]) {
    if (!s.uid || s.origin && s.from) continue;
    const latex = this.pagePort.page.first(s.uid);
    if (latex === null) continue;
    const past = before(this).get(s.uid), was = past?.family[0] ?? s, start = this.pagePort.readOnce(latex), facts = this.pagePort.said(s);
    const first = start && key(start) !== key(was.steps[0].eq) && sameKind(start, was.steps[0].eq) ? start : null;
    if (past?.on === problem(first, facts)) continue;
    const k = first ? 1 : was.steps.findIndex(st => st.given?.some(g => saysNow(facts, g)));
    if (k > 0 || (s !== was && !same(s, was))) this.rework(s, first, facts, false);
  }
}
const same = (a: Slot, b: Slot) => key(a.steps[0].eq) === key(b.steps[0].eq) && a.steps.length === b.steps.length && a.steps.every((st, i) => key(st.eq) === key(b.steps[i].eq));

/** a work played again: the work, the cases of its splits (each with its own), which step each old one is
 *  now, and where it had to stop */
interface Played { now: Slot; cases: Slot[]; became: Map<string, string>; stopped?: { label: string; why: string } }

/** a work from another first line, or (first null) from the first step that leans on a given that says
 *  something else now. all: the work and every case that came out of it, as they were */
function played(a: App, was: Slot, first: Eq | null, facts: Lean[], all: Slot[], root: Eq | null): Played {
  const says = (g: Lean) => saysNow(facts, g), k = first ? 1 : was.steps.findIndex(st => st.given?.some(says));
  const problem = root ?? first ?? was.steps[0].eq, cases = all.filter(c => c.from?.slot === was.uid);
  if (k <= 0) {
    const own = cases.map(c => played(a, c, null, facts, all, problem));
    return { now: was, cases: own.flatMap(c => [c.now, ...c.cases]), became: new Map(was.steps.map(st => [st.id!, st.id!])), stopped: own.find(c => c.stopped)?.stopped };
  }
  const both = (e: Eq, t: string) => a.bothTyped(e, t), path = was.steps.slice(k);
  const from = first ? sameIds(first, was.steps[0].eq).eq : was.steps[k - 1].eq;
  const r = playAgain(was.steps[k - 1].eq, path, from, says, both, menusOn(a));
  // a changed first line is a new problem: its steps keep their places in the tree, and undo has the old
  // one. Another given is another way from the same start: a branch beside the way it went before
  const steps: Step[] = first ? [{ ...was.steps[0], eq: from }] : was.steps.slice(0, k);
  // (a tidying step with nothing left to tidy becomes none)
  const became = new Map(was.steps.slice(0, k).map(st => [st.id!, st.id!])), others = new Map<string, Eq[]>();
  for (const { at, step, rest } of r.done) {
    const o = path[at], last = steps[steps.length - 1];
    if (rest) others.set(was.steps[k + at - 1].id!, rest);
    steps.push({ ...stepFrom(last, { ...step, auto: o.auto }, { link: o.link, by: { aim: o.aim, typed: o.typed } }), ...(first ? { id: o.id } : {}) });
    became.set(o.id!, steps[steps.length - 1].id!);
  }
  // on the step it was on; the last one there is when that one is gone
  const on = steps.findIndex(st => st.id === became.get(was.steps[was.at].id!));
  const now: Slot = { ...was, steps, at: on >= 0 ? on : Math.min(was.at, steps.length - 1), alts: first ? undefined : [...(was.alts ?? [])] };
  now.sel = was.sel && find(steps[now.at].eq, was.sel) ? was.sel : null;
  if (!first) keepLine(now, was.steps);
  if (now.origin) now.origin = problem;
  // the cases of a split come along, each with its own steps; those of a split that can't be made go
  const own = cases.flatMap(c => {
    const at = c.from!.step, i = was.steps.findIndex(st => st.id === at), split = others.get(at);
    if (i < k - 1 || i < 0) return [played(a, c, null, facts, all, problem)];
    const mine = split?.[cases.filter(x => x.from!.step === at).indexOf(c)];
    if (!mine) return [];
    const p = played(a, c, leadPositive(mine), facts, all, problem);
    return [{ ...p, now: { ...p.now, from: { slot: was.uid!, step: became.get(at)! } } }];
  });
  const stopped = r.stopped ? { label: path[r.stopped.at].label, why: r.stopped.why } : own.find(c => c.stopped)?.stopped;
  return { now, cases: own.flatMap(c => [c.now, ...c.cases]), became, ...(stopped ? { stopped } : {}) };
}

/** work s played again from another first line, or with what the givens say now */
export function rework(this: App, s: Slot, first: Eq | null, facts: Lean[], here: boolean) {
  const all = before(this);
  this.slots.forEach(ensureIds);
  if (!all.has(s.uid!)) all.set(s.uid!, { family: familyOf(this, s), page: this.pagePort.kept(s) });
  const base = all.get(s.uid!)!, old = base.family[0];
  base.on = problem(first, facts);
  const r = played(this, old, first, facts, base.family, null);
  exchange(this, familyOf(this, s), [r.now, ...r.cases]);
  if (first) remember(old, base.family, r.now, [r.now, ...r.cases]);
  this.slots.forEach((_, j) => this.judge(j));
  this.pagePort.replayed(r.now, base.page, r.became, here ? r.now.steps[0].eq : null);
  if (first) { PAGE_WAS.set(old, base.page); PAGE_WAS.set(r.now, this.pagePort.kept(r.now)); }
  // as it was again: nothing is left to follow
  if (r.now === old) all.delete(s.uid!);
  this.message = null;
  this.renderAll({ quick: true }, true);
  this.save();
  sound.tick(r.stopped ? 1 : 4);
  if (r.stopped) this.say(`Your steps play again up to “${r.stopped.label}”. ${r.stopped.why} Go on from here.`, true);
  else if (r.now !== old && !here) this.say(first ? 'The problem changed, and your steps with it. Ctrl+Z puts it back.' : 'A given changed on the page: your steps play again with it. The way before is still in the tree.');
}

/** Alt ↑ ↓ on a number of the problem: one more or one less, and everything done to it since follows */
export function nudge(this: App, by: 1 | -1) {
  const s = this.slot, n = this.sel ? find(this.base, this.sel) : null;
  if (!s) return;
  const aimed: Node | null = n?.k === 'neg' && n.arg.k === 'num' ? n.arg : n;
  if (!aimed || aimed.k !== 'num') return this.refuse('Aim at a number of the problem: Alt ↑ and ↓ change it, and your steps follow.');
  const root = s.steps[0].eq, there = find(root, aimed.id);
  if (!there || there.k !== 'num' || there.v !== aimed.v || (s.origin && s.from)) return this.refuse(`${toText(aimed)} came out of your steps. Go back up to where the problem has the number (u, or the tree), and change it there.`);
  const v = there.v + by, first = replace(root, there.id, v < 0 ? neg(num(-v, there.id)) : num(v, there.id)) as Eq;
  ensureIds(s);
  const sel = this.sel;
  this.rework(s, first, this.pagePort.said(s), true);
  if (sel && find(this.base, sel)) this.select(sel, true);
}
