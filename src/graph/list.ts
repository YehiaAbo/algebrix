// The list beside the graph: a row for each line drawn, with its colour, its maths (click to change
// it) and what the picture says about it, and a slider for each letter that needs a value. It draws
// the rows it is given and reports what you do to them; what they mean is pane.ts.
import { Eq, evaluate, key } from '../engine/ast';
import { parseExpr } from '../engine/parse';
import { layout } from '../render/layout';
import { Stage } from '../render/stage';
import { MathField, mathField } from '../ui/mathfield';
import { fmt, say } from './numbers';

/** auto: set up for this picture and not touched since (another picture may set it up again) */
export interface Slider { v: number; lo: number; hi: number; step: number; auto?: string }
export interface Act { name: string; title: string; icon: 'up' | 'x' | 'in' }
export type RowView =
  /** on: drawn, hidden, or (null) not something to draw. two: its sides are two curves */
  | { k: 'maths'; id: string; hue: number; two?: boolean; on: boolean | null; eq: Eq | null; main?: boolean; fixed?: boolean; acts: Act[]; /** a word before the maths */ lead?: string }
  | { k: 'slider'; id: string; name: string; s: Slider; playing: boolean; acts: Act[] };

export interface ListHost {
  toggle(id: string): void;
  /** what is typed in a row, on every key and once at the end; an error to show, or null */
  typed(id: string, text: string, done: boolean): string | null;
  /** Enter in a row: on to the next one */
  next(id: string): void;
  /** the typing stopped (Esc, a click elsewhere, an empty row left) */
  left(id: string, by: 'esc' | 'away' | 'back'): void;
  act(id: string, name: string): void;
  slide(name: string, s: Partial<Slider>): void;
  play(name: string): void;
  over(id: string | null): void;
  add(): void;
}

const ICON: Record<Act['icon'], string> = {
  up: '<path d="M10 15V5M6 9l4-4 4 4"/>', x: '<path d="M6 6l8 8M14 6l-8 8"/>', in: '<path d="M4 10h9M9.5 6.5 13 10l-3.5 3.5M16 5v10"/>',
};
const svg = (d: string) => `<svg viewBox="0 0 20 20" aria-hidden="true">${d}</svg>`;
const SIZE = 16;
const plain = (t: string) => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
/** words in the app's face, maths in the maths face, a letter by itself leaning */
const factHtml = (t: string) => t.split(/(\s+|[(),;])/).map(w =>
  (/^[A-Za-z]{2,}:?$/.test(w) && !/^(ln|det|sin|cos)$/.test(w)) || /^\s*$/.test(w) || w === 'a' ? w
    : `<b>${plain(w).replace(/(?<![A-Za-z&])([a-zA-Zθλ])(?![A-Za-z])/g, '<i>$1</i>')}</b>`).join('');

interface Drawn { el: HTMLElement; sig: string; stage?: Stage; maths?: string }

export class GraphList {
  private rows = new Map<string, Drawn>();
  /** the row being typed in */
  private at: { id: string; field: MathField; el: HTMLElement } | null = null;

  constructor(private host: HTMLElement, private on: ListHost) {
    host.addEventListener('pointerover', e => { const r = (e.target as HTMLElement).closest<HTMLElement>('.gl-row'); on.over(r?.dataset.id ?? null); });
    host.addEventListener('pointerleave', () => on.over(null));
  }
  get editing() { return this.at?.id ?? null; }

  /** add: what the last row offers to add, or null for none */
  render(views: RowView[], add: string | null) {
    const keep = new Set(views.map(v => v.id));
    for (const [id, r] of this.rows) if (!keep.has(id)) { r.el.remove(); this.rows.delete(id); if (this.at?.id === id) this.at = null; }
    const before = this.host.querySelector<HTMLElement>('.gl-add') ?? this.host.appendChild(this.adder());
    before.hidden = !add;
    if (add) before.querySelector('.what')!.textContent = add;
    views.forEach((v, i) => {
      const r = this.rows.get(v.id) ?? this.make(v.id);
      if (v.k === 'maths') this.maths(r, v); else this.slider(r, v);
      const want = this.host.children[i];
      if (want !== r.el) this.host.insertBefore(r.el, want ?? before);
    });
  }

  private make(id: string): Drawn {
    const el = document.createElement('div');
    el.className = 'gl-row';
    el.dataset.id = id;
    const r: Drawn = { el, sig: '' };
    this.rows.set(id, r);
    return r;
  }
  private adder() {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'gl-add';
    b.title = 'Draw something of your own beside it (Shift + Y)';
    b.innerHTML = '<span class="plus">+</span><span class="what"></span>';
    b.addEventListener('click', () => this.on.add());
    return b;
  }

  private maths(r: Drawn, v: RowView & { k: 'maths' }) {
    const { el } = r, sig = `${v.hue}|${!!v.two}|${v.on}|${v.main}|${v.fixed}|${v.lead}|${v.acts.map(a => a.name)}`;
    if (r.sig !== sig) {
      if (!r.sig) {
        el.innerHTML = '<button type="button" class="gl-dot"></button><div class="gl-math"></div><div class="gl-acts"></div><div class="gl-fact" hidden></div>';
        el.querySelector('.gl-dot')!.addEventListener('click', () => this.on.toggle(v.id));
        el.querySelector('.gl-math')!.addEventListener('click', () => { if (!el.classList.contains('fixed')) this.edit(v.id); });
      }
      r.sig = sig;
      el.classList.toggle('main', !!v.main);
      el.classList.toggle('off', v.on === false);
      el.classList.toggle('fixed', !!v.fixed);
      const dot = el.querySelector<HTMLButtonElement>('.gl-dot')!;
      dot.style.setProperty('--hue', `var(--graph-${'abcdef'[v.hue % 6]})`);
      dot.classList.toggle('two', !!v.two);
      dot.disabled = v.on === null;
      dot.title = v.on === null ? '' : v.on ? 'Hide it' : 'Show it';
      el.querySelector<HTMLElement>('.gl-math')!.dataset.lead = v.lead ?? '';
      this.acts(el.querySelector('.gl-acts')!, v.id, v.acts);
    }
    if (this.at?.id === v.id) return;
    const box = el.querySelector<HTMLElement>('.gl-math')!, maths = v.eq ? key(v.eq) + document.documentElement.dataset.look + document.documentElement.dataset.theme : '';
    if (r.maths === maths && r.stage) return;
    box.title = v.fixed ? '' : 'Click to change it';
    if (!v.eq) { box.textContent = ''; r.stage = undefined; r.maths = maths; return; }
    this.draw(r, box, v.eq);
    r.maths = maths;
  }

  /** the row's maths, its pieces gliding to their new places as the steps go */
  private draw(r: Drawn, box: HTMLElement, eq: Eq) {
    const room = Math.max(90, box.clientWidth || 150);
    let lay = layout(eq, SIZE);
    if (lay.w > room) lay = layout(eq, Math.max(11, SIZE * room / lay.w));
    let mini = box.querySelector<HTMLElement>('.mini');
    const fresh = !mini || !r.stage;
    if (!mini || !r.stage) { mini = document.createElement('div'); mini.className = 'mini'; box.replaceChildren(mini); r.stage = new Stage(mini); }
    mini.style.width = `${lay.w}px`; mini.style.height = `${lay.asc + lay.desc}px`;
    box.classList.toggle('long', lay.w > room + 1);
    r.stage.show(lay, 0, 0, fresh ? null : { quick: true });
  }

  private acts(host: HTMLElement, id: string, acts: Act[]) {
    host.replaceChildren(...acts.map(a => {
      const b = document.createElement('button');
      b.type = 'button'; b.title = a.title; b.dataset.act = a.name; b.innerHTML = svg(ICON[a.icon]);
      b.addEventListener('click', () => this.on.act(id, a.name));
      return b;
    }));
  }

  /** what the picture says about a row, under its maths */
  say(facts: Map<string, string>) {
    for (const [id, r] of this.rows) {
      const el = r.el.querySelector<HTMLElement>('.gl-fact');
      // why a row can't be read stays until it can
      if (!el || r.el.classList.contains('bad')) continue;
      const t = facts.get(id) ?? '';
      if (el.dataset.t === t) continue;
      el.dataset.t = t;
      el.hidden = !t;
      el.innerHTML = factHtml(t);
    }
  }
  /** the row of the line under the pointer in the picture */
  light(id: string | null) { for (const [k, r] of this.rows) r.el.classList.toggle('lit', k === id); }

  /* ---------------- typing in a row ---------------- */

  edit(id: string, tex?: string) {
    const r = this.rows.get(id);
    if (!r || this.at?.id === id) return;
    this.stop('away');
    const box = r.el.querySelector<HTMLElement>('.gl-math')!, el = document.createElement('div');
    box.replaceChildren(el);
    r.stage = undefined; r.maths = '';
    r.el.classList.add('typing');
    const field = mathField(el, { matrices: false, placeholder: 'y = x^2', onKey: e => this.key(id, e) });
    this.at = { id, field, el: r.el };
    if (tex) field.setLatex(tex);
    el.addEventListener('input', () => this.error(r.el, this.on.typed(id, field.value, false), false));
    el.addEventListener('focusout', () => window.setTimeout(() => { if (this.at?.field === field && !el.contains(document.activeElement)) this.finish('away'); }, 0));
    field.focus();
    if (tex) field.select();
    r.el.scrollIntoView({ block: 'nearest' });
  }
  private error(el: HTMLElement, why: string | null, loud: boolean) {
    el.classList.toggle('bad', !!why);
    const f = el.querySelector<HTMLElement>('.gl-fact')!;
    if (why && loud) { f.textContent = why; f.dataset.t = why; f.hidden = false; }
  }
  private key(id: string, e: KeyboardEvent): boolean {
    const { field } = this.at!;
    if (e.key === 'Enter' || e.key === 'ArrowDown') { if (this.finish('away') && e.key === 'Enter') this.on.next(id); else if (e.key === 'ArrowDown') this.step(id, 1); return true; }
    if (e.key === 'ArrowUp') { if (this.finish('away')) this.step(id, -1); return true; }
    if (e.key === 'Escape') { this.finish('esc'); return true; }
    if (e.key === 'Backspace' && field.latex() === '') { this.stop('back'); return true; }
    return false;
  }
  /** ↑ ↓: the next row of maths that can be typed in */
  private step(id: string, d: 1 | -1) {
    const all = [...this.host.querySelectorAll<HTMLElement>('.gl-row:not(.fixed) .gl-math')].map(m => m.closest<HTMLElement>('.gl-row')!), i = all.findIndex(r => r.dataset.id === id), to = all[i + d];
    if (to) this.on.act(to.dataset.id!, 'edit'); else if (d > 0) this.on.add(); else this.on.left(id, 'away');
  }
  /** what was typed is taken; false when it can't be read (the row stays open, saying why) */
  private finish(by: 'esc' | 'away'): boolean {
    const at = this.at;
    if (!at) return true;
    const text = at.field.value.trim();
    if (text) {
      const why = this.on.typed(at.id, text, true);
      if (why && by !== 'esc') { this.error(at.el, why, true); return false; }
    }
    this.stop(by);
    return true;
  }
  private stop(by: 'esc' | 'away' | 'back') {
    const at = this.at;
    if (!at) return;
    this.at = null;
    at.field.blur();
    at.el.classList.remove('typing', 'bad');
    at.el.querySelector('.gl-math')!.replaceChildren();
    this.on.left(at.id, at.field.latex() === '' ? 'back' : by);
  }

  /* ---------------- sliders ---------------- */

  private slider(r: Drawn, v: RowView & { k: 'slider' }) {
    const { el } = r;
    if (!r.sig) {
      r.sig = 'slider';
      el.classList.add('slider');
      el.innerHTML = `<button type="button" class="gl-play">${svg('<path class="p" d="M7.5 5.5v9l7-4.5z"/><path class="s" d="M7.5 5.5v9M12.5 5.5v9"/>')}</button><label class="gl-name"><i></i> = <input class="gl-num val" inputmode="decimal" spellcheck="false"></label><div class="gl-acts"></div><div class="gl-track"><input class="gl-num lo" title="The lowest value" spellcheck="false"><input type="range"><input class="gl-num hi" title="The highest value" spellcheck="false"></div>`;
      el.querySelector('.gl-name i')!.innerHTML = v.name.replace(/_(.+)/, '<sub>$1</sub>');
      el.querySelector('.gl-play')!.addEventListener('click', () => this.on.play(v.name));
      const range = el.querySelector<HTMLInputElement>('input[type=range]')!;
      range.setAttribute('aria-label', `value of ${v.name}`);
      range.addEventListener('input', () => this.on.slide(v.name, { v: +range.value }));
      range.addEventListener('keydown', e => { if (e.key === 'Escape') { range.blur(); this.on.left(v.id, 'esc'); } else e.stopPropagation(); });
      for (const [cls, k] of [['val', 'v'], ['lo', 'lo'], ['hi', 'hi']] as const) this.number(el.querySelector<HTMLInputElement>(`.${cls}`)!, v.id, x => this.on.slide(v.name, { [k]: x }));
      this.acts(el.querySelector('.gl-acts')!, v.id, v.acts);
    }
    this.setSlider(v.id, v.s, v.playing);
  }
  setSlider(id: string, s: Slider, playing: boolean) {
    const el = this.rows.get(id)?.el;
    if (!el) return;
    const range = el.querySelector<HTMLInputElement>('input[type=range]')!;
    range.min = String(s.lo); range.max = String(s.hi); range.step = playing ? 'any' : String(s.step);
    if (+range.value !== s.v) range.value = String(s.v);
    range.style.setProperty('--at', `${(100 * (s.v - s.lo) / (s.hi - s.lo || 1)).toFixed(2)}%`);
    for (const [cls, x] of [['val', s.v], ['lo', s.lo], ['hi', s.hi]] as const) { const i = el.querySelector<HTMLInputElement>(`.${cls}`)!; if (i !== document.activeElement) { const t = playing && cls === 'val' ? fmt(Math.round(x * 100) / 100) : /π/.test(say(x)) ? say(x) : fmt(x); if (i.value !== t) i.value = t; if (cls === 'val') i.style.width = `${Math.max(2, t.length) + 1}ch`; } }
    el.classList.toggle('playing', playing);
    el.querySelector<HTMLElement>('.gl-play')!.title = playing ? 'Stop' : 'Run it back and forth';
  }
  /** a box for one number: 3, −1/2, pi/4 */
  private number(input: HTMLInputElement, id: string, take: (x: number) => void) {
    const read = () => { try { const x = evaluate(parseExpr(input.value.replace(/−/g, '-')), {}); return Number.isFinite(x) ? x : null; } catch { return null; } };
    input.addEventListener('focus', () => input.select());
    input.addEventListener('blur', () => { const x = read(); if (x !== null) take(x); });
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === 'Escape') { input.blur(); if (e.key === 'Escape') this.on.left(id, 'esc'); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const x = read(); if (x !== null) { take(+(x + (e.key === 'ArrowUp' ? 1 : -1) * 0.1 * (e.shiftKey ? 10 : 1)).toFixed(6)); } }
    });
  }
}
