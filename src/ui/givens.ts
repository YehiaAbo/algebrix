// What the page says, in hand: the givens of the problem you are on sit under the equation, lit when
// they are written in it, and ; puts them to use (click one and it flies in). Another equation on the
// stage is a given too. The maths of it: engine/givens.ts; what the page says: doc/givens.ts.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { eq, key } from '../engine/ast';
import { alongAt, alongIn, saidOf } from '../engine/along';
import { GivenMove, givenAt, givenMoves, isFact, useGiven } from '../engine/givens';
import { Lean, isErr } from '../engine/moves';
import { toText } from '../engine/print';
import { homeOf, sheetFacts } from './sheet';
import { cardMath } from './mathlabel';
import { ms } from './prefs';
import { SMOOTH } from '../render/stage';
import { sound } from './sound';
import { $, Tech } from './shared';
import type { App } from './app';

/** a given: slot: the equation on the stage it is, when it isn't from the page */
export interface Fact extends Lean { slot?: number }

/** what may be put to use on the line you are on: what the page says first, then the other equations */
export function facts(this: App): Fact[] {
  const s = this.slot;
  if (!s || s.focus) return [];
  const out: Fact[] = [], seen = new Set<string>();
  const add = (f: Fact) => { const k = key(f.eq); if (!seen.has(k)) { seen.add(k); out.push(f); } };
  this.pagePort.said(homeOf(this, s)).forEach(add);
  sheetFacts(this).forEach(add);
  // (a field, a path and how far it goes are something to use only where there is a curve to put them in, or were)
  const n = this.eq && alongAt(this.eq, this.sel), about = new Set(n ? saidOf(alongIn(n.name)!, out.map(f => f.eq)).used : []), used = leaning(this);
  return out.filter((f, i) => isFact(f.eq) || about.has(i) || used.has(f.at));
}

/** the givens the steps up to here lean on, by where they are written */
const leaning = (a: App) => new Map((a.slot?.steps.slice(0, a.at + 1) ?? []).flatMap(st => st.given ?? []).map(g => [g.at, g.eq]));

/* ---------- the givens under the equation ---------- */

export function renderGivens(this: App) {
  const host = $('givens'), all = this.mode === 'write' ? [] : this.facts().filter(f => f.slot === undefined);
  host.hidden = !all.length;
  if (!all.length) return;
  const used = leaning(this), line = this.eq;
  const sig = all.map(f => `${f.at}=${key(f.eq)}`).join('|') + `|${document.documentElement.dataset.look}`;
  if (host.dataset.sig !== sig) {
    host.dataset.sig = sig;
    host.innerHTML = '<span class="gv-name">Given</span><span class="gv-row"></span><span class="gv-key"><kbd>;</kbd>use one</span>';
    // 0 ≤ t ≤ 2π is two things said, and one to look at
    const other = (f: Fact, k: 0 | 1) => (/^(?:[^:]*:){3}[01]$/.test(f.at) ? all.find(x => x !== f && x.at === f.at.slice(0, -1) + k) : undefined);
    host.querySelector('.gv-row')!.replaceChildren(...all.filter(f => !other(f, 0)).map(f => {
      const b = document.createElement('button');
      b.className = 'given'; b.type = 'button'; b.dataset.at = f.at; b.title = 'What the page says. Click to use it here';
      const end = other(f, 1);
      b.append(cardMath(end ? eq(f.eq, end.eq.rhs, '≤') : f.eq, 17, 220, 40));
      b.insertAdjacentHTML('beforeend', '<svg class="gv-tick" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-6"/></svg>');
      // a click puts it in; dragged, it goes where it is put down
      b.addEventListener('mousedown', ev => { ev.preventDefault(); this.grab(ev, () => this.pickFact(f, b.querySelector<HTMLElement>('.mini')!, ev), () => this.takeFact(f.at)); });
      b.addEventListener('mouseenter', () => this.touch(f));
      b.addEventListener('mouseleave', () => this.touch(null));
      return b;
    }));
  }
  this.touch(null);
  for (const b of host.querySelectorAll<HTMLElement>('.given')) {
    const f = all.find(x => x.at === b.dataset.at)!;
    b.classList.toggle('live', !!line && !!givenAt(line, null, f.eq));
    b.classList.toggle('used', used.has(f.at));
  }
}

/** light up where a given is written in the line: that is what it would change */
export function touch(this: App, f: Fact | null) {
  const host = $('touch'), w = f && this.mode === 'solve' ? givenAt(this.eq, null, f.eq) : null;
  host.replaceChildren(...(w?.hits ?? []).flatMap(ids => {
    const r = this.boxOf(ids);
    if (!r) return [];
    const i = document.createElement('i');
    Object.assign(i.style, { left: `${r.x - 4}px`, top: `${r.y - 3}px`, width: `${r.w + 8}px`, height: `${r.h + 6}px` });
    return [i];
  }));
}

/** the box around these pieces as they stand on the stage */
export function boxOf(this: App, ids: string[]) {
  const rs = ids.map(id => this.stage.box(id)).filter((r): r is NonNullable<typeof r> => !!r);
  if (!rs.length) return null;
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y));
  return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y };
}

/* ---------- ; and taking one ---------- */

/** the cards of ; : every way the givens can be used on the line (or the piece aimed at) */
export function givenTechs(this: App): Tech[] {
  const all = this.facts();
  return givenMoves(this.eq, all.map(f => f.eq), this.sel).map((m, i): Tech => ({
    key: String(i + 1), group: 'Givens', ok: true, move: m.step,
    label: m.kind === 'use' ? toText(all[m.facts[0]].eq) : m.step.label,
    run: () => this.takeGiven(m, all),
  }));
}

/** a click on a given: straight in when it is written here, else ; with what it can do */
export function takeFact(this: App, at: string) {
  if (this.mode === 'hub') this.closeHub(true);
  if (this.mode !== 'solve') return;
  const all = this.facts(), i = all.findIndex(f => f.at === at), r = i < 0 ? null : useGiven(this.eq, null, all[i].eq);
  if (r && !isErr(r)) return this.takeGiven({ kind: 'use', step: r, facts: [i] }, all);
  this.openGivens(true);
}

export function openGivens(this: App, sticky: boolean) {
  if (!this.eq) return;
  if (!this.facts().length) return this.refuse('Nothing given yet. Write it on the page above this problem (x + y = 7), or press n and add it as another equation.');
  if (!this.givenTechs().length) return this.refuse('What is given is not in this line, and this line can’t be written with it.');
  this.openHub(sticky, true, true);
}

export function takeGiven(this: App, m: GivenMove, all: Fact[]) {
  const of = m.facts.map(i => all[i]), was = this.eq;
  // the given itself flies in, to every place it is written; a line written with some of them has them glow
  if (m.kind === 'use' && of[0].slot === undefined) this.flyGiven(of[0], (givenAt(was, this.sel, of[0].eq) ?? givenAt(was, null, of[0].eq))?.hits ?? []);
  if (m.kind === 'use' && of[0].slot !== undefined && of[0].slot !== this.cur) this.flyFrom(of[0].slot);
  if (m.kind === 'write') for (const f of of) this.chipOf(f)?.animate([{ transform: 'none', boxShadow: '0 0 0 0 var(--copy)' }, { transform: 'translateY(-3px)', boxShadow: '0 0 0 2px var(--copy)' }, { transform: 'none', boxShadow: '0 0 0 0 transparent' }], { duration: ms(520), easing: SMOOTH });
  this.apply({ ...m.step, given: of.map(({ at, eq }) => ({ at, eq })) }, m.kind === 'use' ? 1.25 : 0.9);
}

export function chipOf(this: App, f: Fact) { return $('givens').querySelector<HTMLElement>(`.given[data-at="${CSS.escape(f.at)}"]`); }

/** copies of a given fly from its place under the equation to where it goes in */
export function flyGiven(this: App, f: Fact, hits: string[][]) {
  const src = this.chipOf(f)?.querySelector<HTMLElement>('.mini');
  if (!src) return;
  const a = src.getBoundingClientRect(), stage = $('stage').getBoundingClientRect();
  hits.slice(0, 6).forEach((ids, k) => {
    const to = this.boxOf(ids);
    if (!to) return;
    const ghost = src.cloneNode(true) as HTMLElement;
    ghost.classList.add('fly');
    Object.assign(ghost.style, { position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, margin: '0', zIndex: '6' });
    document.body.append(ghost);
    const dx = stage.left + to.x + to.w / 2 - (a.left + a.width / 2), dy = stage.top + to.y + to.h / 2 - (a.top + a.height / 2);
    // up in an arc, as a card is laid down, and into the place it takes
    ghost.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.45}px, ${dy * 0.72 - 14}px) scale(1.5)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(1.15)`, opacity: 0 },
    ], { duration: ms(440), delay: ms(k * 50), easing: SMOOTH, fill: 'both' }).onfinish = () => ghost.remove();
  });
  sound.tick(3);
}
