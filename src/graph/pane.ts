// The graph's section: the picture, and the list beside it that says what is drawn and lets you change
// it. The line on the stage is always there, with the equations it shares letters with; a system shows
// its rows, a square matrix its columns, a sum of vectors each of them. You add curves of your own, and a letter with no value gets a
// slider. A change to a row goes back to the stage through PaneHost.
import { Eq, Node, children, defsSig, eq as mkEq, evaluate, key, neg, num, relOf, symbols, walk, withChildren } from '../engine/ast';
import { substitute } from '../engine/calculus';
import { asPrime } from '../engine/leibniz';
import { toLatex } from '../engine/latex';
import { tangentLine, touchedBy } from '../engine/tangent';
import { parseEquation, parseExpr } from '../engine/parse';
import { Pt } from './frame';
import { Graph, Pull, Scene } from './graph';
import { GraphList, RowView, Slider } from './list';
import { exactly, niceStep, say, short } from './numbers';
import { bodyOf, madeName } from './made';
import { byColumn, column, madeTip, matrixPicture, vectorsIn } from './matrix';
import { unitAxis, vectorName } from '../engine/letters';
import { namedVector } from '../engine/vectors';
import { pairOf, soFar } from './pair';
import { addRow, pointNode, putColumn, putRow, readPoint, readRow, rowEquation } from './rows';
import { aimedCurve, fieldBehind, Line, Plan, integrand, isFree, joins, lettersOf, lone, numberPicture, overGround, planFor, plane, rootOf, shapeOf, slidersFor, unnamed } from './scene';
import type { Ride } from '../engine/along';
import { vectorIn } from '../engine/curves';
import { entries } from '../engine/calcmoves';
import { Shown, Trail, reachOf, trailOf } from './trail';
import { vennPicture } from './venn';
import { mathProse } from '../ui/mathlabel';

/** what the pane needs from the app */
export interface PaneHost {
  /** equation i becomes this one. done false: still being dragged or typed, so only shown */
  /** a line is this now. stay: it was changed from the picture of another line, which stays on the stage */
  change(slot: number, e: Eq, done: boolean, stay?: boolean): void;
  /** a new equation on the stage */
  add(e: Eq): void;
  /** put this value in for the letter, on the stage */
  putIn(letter: string, value: number): void;
  /** to equation i */
  go(slot: number): void;
  /** the keys go back to the stage */
  back(): void;
  /** something worth saving changed */
  changed(): void;
  /** something clicked into place at this x of the window. landed: a point worth a look, not just the next step */
  felt(x: number, landed: boolean): void;
  /** the keys come to the graph, to where a curve was clicked */
  stand(at?: { i: number; at: Pt }): void;
  /** the picture goes to the paper */
  paper(): void;
}
/** where the keys stand, for the stage: its letters' values as they are typed, the one to put into the equation
 *  (on a circle the rounder of the two), and the line that touches there */
export interface Here { slot: number | null; values: [string, string][]; put: [string, string]; touch: (() => Eq | { error: string }) | null }

/** the slider of a path with two ends: a third of the way along it */
function between(ends: [number, number]): Slider {
  const lo = Math.min(...ends), hi = Math.max(...ends), angle = ends.some(x => /π/.test(exactly(x) ?? '')), step = angle ? Math.PI / 24 : niceStep((hi - lo) / 100), way = Math.round((hi - lo) / 3 / step) * step;
  return { lo, hi, v: +(ends[0] + (ends[1] > ends[0] ? way : -way)).toFixed(12), step };
}

/** a plot of your own */
interface Own { id: string; text: string; eq: Eq | null; hue: number; on: boolean }
export interface GraphData { own: { text: string; hue: number; on: boolean }[]; sliders: Record<string, Slider>; off: string[] }

/** the equation shown, where it is on the sheet, its neighbours, and the problem it came from. ride: the path the work
 *  adds something up along */
export interface Around { id: string; slot: number; others: { eq: Eq; slot: number }[]; from?: Eq; ride?: Ride }

export class GraphPane {
  private graph: Graph;
  private list: GraphList;
  private main: Eq | null = null;
  private around: Around = { id: '', slot: 0, others: [] };
  private own: Own[] = [];
  private sliders = new Map<string, Slider>();
  private playing = new Map<string, { t0: number; from: number }>();
  private off = new Set<string>();
  private aim: string | null = null;
  private soon = 0;
  /** the axes a set of letters had when they came up: a step never turns the picture round */
  private axes = new Map<string, string[]>();
  /** said over the picture: the app's warning about an answer */
  extra = '';

  constructor(private side: HTMLElement, private host: PaneHost) {
    this.graph = new Graph(side.querySelector('canvas')!, {
      said: (facts, why) => { this.list.say(facts); this.note(why); },
      pull: (what, i, to, done) => this.pull(what, i, to, done),
      over: id => this.list.light(id),
      felt: (x, landed) => host.felt(x, landed),
      stand: (i, at) => host.stand({ i, at }),
    });
    this.list = new GraphList(side.querySelector('.gl')!, {
      toggle: id => { const o = this.own.find(p => p.id === id); if (o) o.on = !o.on; else if (!this.off.delete(id)) this.off.add(id); this.update(); host.changed(); },
      typed: (id, text, done) => this.typed(id, text, done),
      next: id => { if (id.startsWith('own') || id === 'newrow') this.add(); else host.back(); },
      left: (id, by) => { const o = this.own.find(p => p.id === id); if (o && (by === 'back' || !o.eq)) this.own = this.own.filter(p => p !== o); this.draft = null; this.adding = false; this.update(); host.changed(); if (by !== 'away') host.back(); },
      act: (id, name) => this.act(id, name),
      slide: (name, s) => this.slide(name, s),
      play: name => this.play(name),
      over: id => { if (this.graph.hot !== id) { this.graph.hot = id; this.graph.render(); } },
      add: () => this.add(),
    });
    side.querySelectorAll<HTMLElement>('[data-zoom]').forEach(b => b.addEventListener('click', () => (b.dataset.zoom === 'fit' ? this.graph.reset() : this.graph.zoom(b.dataset.zoom === 'in' ? 0.7 : 1.4))));
    side.querySelector('[data-walk]')!.addEventListener('click', () => host.stand());
    side.querySelector('[data-paper]')!.addEventListener('click', () => host.paper());
    side.querySelector('.gl-toggle')!.addEventListener('click', () => side.classList.toggle(side.classList.contains('narrow') ? 'open' : 'shut'));
    // narrow: the picture has the room until you ask for the list
    new ResizeObserver(es => { const w = es[es.length - 1].contentRect.width; if (w) requestAnimationFrame(() => side.classList.toggle('narrow', w < 430)); }).observe(side);
  }

  get eq() { return this.main; }

  /* ---------------- what is drawn ---------------- */

  /** the stage shows this now. animate: play the change. sameSet: the same solutions as before */
  draw(eq: Eq, animate: boolean, around: Around = this.around, sameSet = false) {
    this.main = eq;
    if (around.id !== this.around.id) this.draft = null;
    this.around = around;
    this.update(animate, sameSet);
  }
  /** the aim moved: a diagram of sets shades the new piece, a plane draws it as a curve of its own */
  aimAt(id: string | null) {
    if (this.aim === id) return;
    this.aim = id;
    if (this.main && this.graph.scene?.venn) return this.update(true);
    // not in the key press: an arrow held down walks the line without sampling a curve at every stop
    clearTimeout(this.soon);
    this.soon = window.setTimeout(() => { const s = this.graph.scene; if (this.main && s?.plan.kind === 'plane' && (s.lines.some(l => l.aim) || aimedCurve(this.main, this.aim, s.plan, s.values))) this.update(); }, 90);
  }
  zoom(f: number) { this.graph.zoom(f); }

  /** a row as it is being typed, drawn in place of what it was */
  private draft: { id: string; eq: Eq } | null = null;

  private update(animate = false, sameSet = false) {
    const main = this.draft?.id === 'main' ? this.draft.eq : this.main ?? this.own.find(o => o.eq)?.eq;
    if (!main) return;
    const s = this.scene(main);
    this.list.render(this.rows(s), s.venn || (s.mat && byColumn(s.mat)) ? null : !s.mat ? 'add a curve, a point or a value' : addRow(main, s.mat.rows[0]) ? 'add an equation' : null);
    this.graph.show(s, animate, sameSet);
  }

  private scene(line: Eq): Scene {
    const vectors = this.trailScene(line);
    if (vectors) return vectors;
    const shown = unnamed(line), { others, id, from } = this.around, given = this.given(), pair = pairOf(shown, from), field = pair ? null : fieldBehind(shown, from);
    // dy/dx and dy = … dx draw like y′: the same slope field. While an equation in y′ is being solved the
    // field stays, and what solves it is drawn along it
    const main = pair ? soFar(pair, shown) : field ? (field.over ? shown : field.eq) : integrand(shown) ?? asPrime(shown);
    const root = rootOf(main, from);
    const mainLine: Line = { id: 'main', eq: root === null ? main : from!, hue: this.around.slot, main: true, ...(root === null ? {} : { root }) };
    // letters inside a matrix are chosen with sliders, the unknowns beside it are not
    const inside = arrowLetters(main) ?? matrixLetters(main), values: Record<string, number> = {};
    for (const v of inside) values[v] = given.get(v) ?? this.value(v).v;
    const at = inside.length ? inside.reduce<Eq>((e, v) => substitute(e, v, num(values[v])) as Eq, main) : main;
    const mat = matrixPicture(this.filled(at)), venn = mat ? null : vennPicture(main, this.aim);
    if (mat || venn) return { id, main, mat, venn, values, lines: [], plan: { kind: 'plane', axes: mat?.names ?? [] }, sig: defsSig.v };
    const letters = [...lettersOf(main)].sort().join(), plan: Plan = pair ? { kind: 'plane', axes: [pair.v], sides: true } : field?.over ? { kind: 'plane', axes: field.axes.slice(0, 2) } : planFor(main, others.map(o => o.eq), this.axes.get(letters));
    if (!pair && !field && (plan.kind === 'plane' || plan.kind === 'space')) this.axes.set(letters, plan.axes);
    const mine = this.own.filter(o => o.eq).map((o): Line => ({ id: o.id, eq: o.eq!, hue: o.hue, own: true }));
    const known = [...lettersOf(main), ...mine.flatMap(l => lettersOf(l.eq)), ...given.keys()];
    const beside = plan.kind === 'plane' || plan.kind === 'space' ? others.map(o => ({ ...o, eq: overGround(o.eq, plan) })).filter(o => joins(o.eq, plan.axes, known) && !(plan.sides && relOf(o.eq) !== 'expr')).map((o): Line => ({ id: `slot${o.slot}`, eq: o.eq, hue: o.slot })) : [];
    const curves: Line[] = pair ? [{ id: 'pair', eq: mkEq(pair.of, num(0), 'expr'), hue: this.around.slot + 1 }] : [];
    const lines = [...(this.main ? [mainLine] : []), ...curves, ...beside, ...mine];
    if (plan.kind !== 'none') for (const v of slidersFor(lines, plan.axes)) values[v] = given.get(v) ?? this.value(v, pair ? 0 : 1).v;
    const aimed = main === shown ? aimedCurve(main, this.aim, plan, values) : null;
    return { id, main, mat, venn, values, plan, pair, field: field?.over ? field : null, lines: [...lines.filter(l => this.shown(l.id)), ...(aimed && this.shown('main') ? [aimed] : [])], sig: defsSig.v };
  }
  /** a vector with letters in it: a path, a field of arrows or a surface, with the lines beside it that are over the same axes */
  private trailScene(line: Eq): Scene | null {
    const { others, id, from } = this.around, R = this.draft?.id === 'main' ? undefined : this.around.ride;
    const T: Trail | null = R ? { k: 'path', of: R.r, vs: [R.v], size: entries(R.r)!.length as 2 | 3, order: 1, ...(R.ends ? { sum: { of: R.of, pull: R.pull, start: R.ends[0] } } : {}) } : trailOf(this.filled(line), from && this.filled(from));
    if (!T) return null;
    const given = this.given(), axes = ['x', 'y', 'z'].slice(0, T.size), values: Record<string, number> = {}, trails: Shown[] = [], lines: Line[] = [];
    const put = (t: Trail, of: { id: string; hue: number }) => {
      const free = lettersOf(mkEq(t.of, num(0), 'expr')).filter(v => !t.vs.includes(v) && unitAxis(v) === null);
      for (const v of free) values[v] ??= given.get(v) ?? this.value(v).v;
      const mine = Object.fromEntries(free.map(v => [v, values[v]])), v = t.vs[0], s = t.k === 'path' ? this.along(t, mine, t === T ? R?.ends : undefined) : { lo: 0, hi: 0, v: 0, step: 1 };
      if (t.k === 'path') values[v] = s.v;
      if (this.shown(of.id)) trails.push({ ...t, ...of, given: mine, lo: s.lo, hi: s.hi, t: s.v, step: s.step });
    };
    put(T, { id: 'main', hue: this.around.slot });
    // ∫_C 𝐅·d𝐫: the field its path runs through, by the line that says it when there is one
    const is = (e: Eq, n?: Node) => { const w = n && vectorIn(e); return !!w && key(w) === key(n!); }, says = R?.there && others.find(o => is(o.eq, R.there));
    if (R?.there && R.pull) put({ k: 'field', of: R.there, vs: axes, size: T.size, order: 1, ...(this.shown('main') ? { quiet: true as const } : {}) }, { id: says ? `slot${says.slot}` : 'field', hue: says?.slot ?? this.around.slot });
    const known = [...Object.keys(values), ...given.keys()];
    for (const o of [...others.filter(o => !R || (o !== says && !is(o.eq, R.r))).map(o => ({ id: `slot${o.slot}`, hue: o.slot, eq: o.eq, own: false })), ...this.own.filter(o => o.eq).map(o => ({ id: o.id, hue: o.hue, eq: o.eq!, own: true }))]) {
      const t = trailOf(this.filled(o.eq));
      if (t ? t.size === T.size && t.k !== 'field' : false) put(t!, o);
      else if (!t && (o.own || joins(o.eq, axes, known)) && this.shown(o.id)) lines.push({ id: o.id, eq: o.eq, hue: o.hue, own: o.own });
    }
    const plan: Plan = { kind: T.size === 3 ? 'space' : 'plane', axes };
    for (const v of slidersFor(lines, axes)) values[v] ??= given.get(v) ?? this.value(v).v;
    return { id, main: line, mat: null, venn: null, values, plan, trails, lines, sig: defsSig.v };
  }
  /** the slider a path runs along, its ends where the path is worth seeing until you say otherwise */
  private along(t: Trail, given: Record<string, number>, ends?: [number, number]): Slider {
    const v = t.vs[0], s = this.sliders.get(v), auto = `${t.k} ${key(t.of)}${ends ? ` ${ends}` : ''}`;
    if (s && ((s.auto === undefined && !ends) || s.auto === auto)) return s;
    const r = ends ? between(ends) : reachOf(t, given), now: Slider = { ...(s?.auto && s.lo === r.lo && s.hi === r.hi ? { ...s } : r), auto };
    this.sliders.set(v, now);
    return now;
  }
  private shown(id: string) { const o = this.own.find(p => p.id === id); return o ? o.on : !this.off.has(id); }

  /** e with the vectors other lines name put in: 𝐮 × 𝐯 beside 𝐮 = ⟨2, 1, 0⟩ */
  private filled(e: Eq): Eq {
    return this.around.others.reduce((m, o) => { const d = namedVector(o.eq); return d && symbols(m).includes(d.name) ? substitute(m, d.name, d.of) as Eq : m; }, e);
  }
  /** the letters the arrows go by, where a line names them */
  private names(): (string | undefined)[] {
    const by = new Map([...this.around.others.map(o => o.eq), this.main!].flatMap(e => namedVector(e) ?? []).map(d => [key(d.of), d.name]));
    return vectorsIn(this.filled(this.main!)).map(v => by.get(key(v)));
  }
  /** the line the j-th arrow is written in, with it pointing to `to` instead */
  private aimed(j: number, to: number[]): { slot: number; eq: Eq } | null {
    const main = this.main!, own = { slot: this.around.slot, eq: main };
    if (this.graph.scene?.mat?.kind !== 'arrows') { const e = putColumn(main, j, to); return e && { ...own, eq: e }; }
    const V = vectorsIn(this.filled(main))[j];
    for (const { slot, eq } of V ? [own, ...this.around.others] : []) {
      const i = vectorsIn(eq).findIndex(v => key(v) === key(V)), e = i < 0 ? null : putColumn(eq, i, to);
      if (e) return { slot, eq: e };
    }
    return null;
  }
  /** letters another equation gives a number: a = 3 beside y = ax² needs no slider */
  private given(): Map<string, number> {
    const out = new Map<string, number>();
    for (const { eq } of this.around.others) {
      const v = lone(eq), side = v && eq.lhs.k === 'sym' && eq.lhs.name === v ? eq.rhs : eq.lhs;
      const x = v && number(side);
      if (v && typeof x === 'number') out.set(v, x);
    }
    return out;
  }

  private note(why: string) {
    const el = this.side.querySelector<HTMLElement>('.graph-note')!, t = this.extra || why;
    if (el.dataset.says !== t) { el.dataset.says = t; el.replaceChildren(mathProse(t, 12.5)); }
    el.hidden = !t;
    el.classList.toggle('warn', !!this.extra);
  }

  /* ---------------- the rows ---------------- */

  private rows(s: Scene): RowView[] {
    const out: RowView[] = [], main = this.main, { slot, others } = this.around;
    if (s.mat && main) {
      const M = s.mat, lettered = Object.keys(s.values).length > 0, tip = madeTip(M), names = M.kind === 'arrows' ? this.names() : [];
      if (byColumn(M)) out.push(...M.rows[0].map((_, j): RowView => ({ k: 'maths', id: `column${j}`, hue: j, on: null, eq: pointNode(column(M.rows, j), names[j]), fixed: lettered, acts: [], ...(M.kind === 'arrows' ? {} : { lead: `column ${j + 1}` }) })), ...(tip ? [{ k: 'maths', id: 'made', hue: M.rows[0].length, on: null, eq: pointNode(tip), fixed: true, acts: [], lead: madeName(M.made!) } as RowView] : []), { k: 'maths', id: 'matrix', hue: M.kind === 'map' ? 2 : 3, on: null, eq: null, fixed: true, acts: [] });
      else {
        const loose = !lettered && !!putRow(main, 0, M.rows[0]);
        out.push(...M.rows.map((r, i): RowView => ({ k: 'maths', id: `row${i}`, hue: i, on: null, eq: rowEquation(r, M.names), fixed: !loose, acts: [] })), ...(this.adding ? [{ k: 'maths', id: 'newrow', hue: M.rows.length, on: null, eq: null, acts: [] } as RowView] : []), { k: 'maths', id: 'matrix', hue: 0, on: null, eq: null, fixed: true, acts: [] });
      }
    } else if (main) out.push({ k: 'maths', id: 'main', main: true, hue: slot, two: s.plan.sides && relOf(main) === '=', on: s.venn || s.plan.kind === 'none' ? null : this.shown('main'), eq: s.pair ? main : integrand(main) ?? main, acts: [], ...(!s.pair && integrand(main) ? { fixed: true, lead: 'inside ∫' } : {}) });
    if (s.pair) out.push({ k: 'maths', id: 'pair', hue: slot + 1, on: this.shown('pair'), eq: mkEq(s.pair.of, num(0), 'expr'), fixed: true, acts: [], lead: s.pair.ask === 'slope' ? 'the curve' : 'inside ∫' });
    if (s.venn) out.push({ k: 'maths', id: 'sets', hue: 0, on: null, eq: null, fixed: true, acts: [] });
    if (!s.mat && !s.venn) {
      const known = Object.keys(s.values);
      for (const o of others) if ((s.trails ? s.trails.some(t => t.id === `slot${o.slot}`) || (!this.shown(`slot${o.slot}`) && !!trailOf(this.filled(o.eq))) : false) || (joins(o.eq, s.plan.axes, known) && !s.plan.sides)) out.push({ k: 'maths', id: `slot${o.slot}`, hue: o.slot, on: this.shown(`slot${o.slot}`), eq: o.eq, acts: [{ name: 'go', title: 'Work on this one', icon: 'up' }] });
    }
    const given = this.given();
    for (const v of Object.keys(s.values)) if (!given.has(v)) out.push({ k: 'slider', id: `slider ${v}`, name: v, s: this.value(v), playing: this.playing.has(v), acts: isFree(v) ? [] : [{ name: 'in', title: `Put this value in for ${v} on the stage`, icon: 'in' }] });
    if (!s.mat && !s.venn) for (const o of this.own) {
      const line: Line | null = o.eq && { id: o.id, eq: o.eq, hue: o.hue, own: true };
      out.push({ k: 'maths', id: o.id, hue: o.hue, on: line && canDraw(line, s.plan) ? o.on : null, eq: o.eq, acts: [{ name: 'up', title: 'Put it on the stage', icon: 'up' }, { name: 'x', title: 'Take it away', icon: 'x' }] });
    }
    return out;
  }

  private act(id: string, name: string) {
    const o = this.own.find(p => p.id === id);
    if (name === 'edit') return this.edit(id);
    if (name === 'go') return this.host.go(+id.slice(4));
    if (name === 'in') { const v = id.slice(7); return this.host.putIn(v, this.value(v).v); }
    if (!o) return;
    this.own = this.own.filter(p => p !== o);
    if (name === 'up' && o.eq) this.host.add(o.eq);
    this.update();
    this.host.changed();
  }

  /** another equation of the system on the stage is being typed */
  private adding = false;
  /** a new row to type in (Shift + Y): a curve of your own, or one more equation for a system */
  add() {
    this.side.classList.add('open'); this.side.classList.remove('shut');
    const M = this.graph.scene?.mat;
    if (M) {
      if (!this.main || byColumn(M) || !addRow(this.main, M.rows[0])) return this.host.back();
      this.adding = true;
      this.update();
      return this.list.edit('newrow');
    }
    const used = new Set(this.own.map(o => o.hue)), hue = [2, 3, 4, 5, 1, 0].find(h => !used.has(h)) ?? 2 + (this.own.length % 4);
    const o: Own = { id: `own${++count}`, text: '', eq: null, hue, on: true };
    this.own.push(o);
    this.update();
    this.edit(o.id);
  }
  private edit(id: string) {
    const o = this.own.find(p => p.id === id), slot = id.startsWith('slot') ? this.around.others.find(q => `slot${q.slot}` === id)?.eq : null, M = this.graph.scene?.mat;
    const e = o ? o.eq : slot ?? (id === 'main' ? this.main : M && id.startsWith('row') ? rowEquation(M.rows[+id.slice(3)], M.names) : M && id.startsWith('column') ? pointNode(column(M.rows, +id.slice(6))) : null);
    this.list.edit(id, e ? toLatex(e) : undefined);
  }

  /** what is typed in a row: your own plots and the stage's lines are drawn as you type */
  private typed(id: string, text: string, done: boolean): string | null {
    if (!text.trim()) return null;
    const M = this.graph.scene?.mat;
    if (M && id.startsWith('column')) {
      const p = readPoint(text, M.rows.length);
      if ('error' in p) return p.error;
      const e = this.aimed(+id.slice(6), p);
      if (e) this.host.change(e.slot, e.eq, done);
      return null;
    }
    let eq: Eq;
    try { eq = parseEquation(text, true); } catch (e) { return (e as Error).message; }
    if (symbols(eq).includes('□')) return 'Fill in the □ first.';
    if (M && id.startsWith('row')) {
      const r = readRow(eq, M.names);
      if ('error' in r) return r.error;
      const e = putRow(this.main!, +id.slice(3), r);
      if (e) this.host.change(this.around.slot, e, done);
      return null;
    }
    if (M && id === 'newrow') {
      const r = readRow(eq, M.names);
      if ('error' in r) return r.error;
      if (done) { this.adding = false; this.host.change(this.around.slot, addRow(this.main!, r)!, true); }
      return null;
    }
    const o = this.own.find(p => p.id === id);
    if (o) {
      // a = 3 sets the slider
      const v = lone(eq), n = v && eq.lhs.k === 'sym' ? number(eq.rhs) : null;
      const axes = this.graph.scene ? plane(this.graph.scene.plan.axes) : ['x', 'y'];
      if (done && v && n !== null && !axes.includes(v) && !['x', 'y', 'z'].includes(v)) { this.own = this.own.filter(p => p !== o); this.slide(v, { v: n }); return null; }
      o.text = text; o.eq = eq;
      this.update(true);
      return null;
    }
    const slot = id === 'main' ? this.around.slot : +id.slice(4);
    if (done) { this.draft = null; if (key(eq) !== key(id === 'main' ? this.main! : this.around.others.find(q => q.slot === slot)!.eq)) this.host.change(slot, eq, true); }
    else if (id === 'main') { this.draft = { id, eq }; this.update(true); }
    return null;
  }

  /** a line of a system or an arrow of a matrix, dragged to where it goes through `to` */
  private pull(what: Pull, i: number, [x, y]: Pt, done: boolean) {
    if (what === 'bound') return this.pullBound(i, x, done);
    if (what === 'along') { const v = this.graph.scene!.trails![i].vs[0]; if (this.value(v).v === x) return; this.graph.felt([x, 0], done); return this.slide(v, { v: x }); }
    const M = this.graph.scene?.mat;
    if (!M || !this.main || Object.keys(this.graph.scene!.values).length) return;
    const snap = (v: number) => { const s = this.graph.grain; return +(Math.round(v / s) * s).toFixed(6); };
    if (what === 'column') { const e = this.aimed(i, [snap(x), snap(y)]); return this.moved(e?.eq ?? null, x, done, e?.slot); }
    const [a, b] = M.rows[i], whole = [a, b].every(Number.isInteger), k = a * x + b * y, e = putRow(this.main, i, [a, b, whole ? Math.round(k) : Math.round(k * 2) / 2]);
    this.moved(e, x, done);
  }
  /** the line on the stage is this now, if that is any different: a click at each step on the way */
  private moved(e: Eq | null, x: number, done: boolean, slot = this.around.slot) {
    if (!e || !done && key(e) === key(slot === this.around.slot ? this.main! : this.around.others.find(o => o.slot === slot)!.eq)) return;
    if (!done) this.graph.felt([x, 0], false);
    this.host.change(slot, e, done, slot !== this.around.slot);
  }

  /** an end of an integral's area, dragged: the bound on the stage */
  private pullBound(i: number, x: number, done: boolean) {
    const pic = this.main && numberPicture(this.main), old = pic?.k === 'int' && (i ? pic.hi : pic.lo);
    if (!old || pic?.k !== 'int') return;
    const at = this.graph.snapped(x), now = { ...(at < 0 ? neg(parseExpr(plainly(-at))) : parseExpr(plainly(at))), id: old.id } as Node;
    const put = (n: Node): Node => (n === old ? now : children(n).length ? withChildren(n, children(n).map(put)) : n);
    this.moved(put(this.main!) as Eq, x, done);
  }

  /* ---------------- the keys (Shift + V) ---------------- */

  /** once the picture is still: stand on it, or where it was clicked. then(false): there is nothing to stand on */
  stand(at: { i: number; at: Pt } | undefined, then: (on: boolean) => void) { this.graph.settled(() => then(this.graph.keys.begin(at))); }
  leave() { this.graph.keys.end(); this.graph.render(); }
  /** the picture for the paper, once it is still: its LaTeX and what it is of. Null: it isn't a flat one */
  figure(then: (f: { tex: string; of: Eq[]; kind: Plan['kind']; mat?: string; from: DOMRect } | null) => void) {
    this.graph.settled(() => { const s = this.graph.scene, tex = this.graph.figure(); const of = s?.lines.filter(l => !l.aim).map(l => l.eq); then(s && tex ? { tex, of: of!.length ? of! : [s.main], kind: s.plan.kind, mat: s.mat?.kind, from: this.graph.place } : null); });
  }
  /** a picture the paper can have */
  get flat() { return this.graph.flat; }
  get keys() { return this.graph.keys; }
  get here(): Here | null {
    const { foot } = this.graph, s = this.graph.scene, t = foot?.k === 'curve' ? this.graph.drawn.tracks[foot.i] : null, line = t && s!.lines.find(l => l.id === t.line);
    if (foot?.k !== 'curve' || !t || !line) return null;
    const [h, v] = plane(s!.plan.axes), says = foot.at.map(typed), level = 'zero' in t.way, up = !level && (t.way as { swapped?: boolean }).swapped;
    const values: [string, string][] = level ? [[h, says[0]], [v, says[1]]] : [up ? [v, says[1]] : [h, says[0]]];
    // (its letters on sliders, as they stand)
    const eq = Object.entries(s!.values).reduce<Eq>((e, [n, x]) => substitute(e, n, parseExpr(typed(x))) as Eq, line.eq), by = s!.plan.sides && line.main ? null : touchedBy(eq);
    return { put: level && !short(foot.at[0]) && short(foot.at[1]) ? values[1] : values[0], slot: line.main ? this.around.slot : line.id.startsWith('slot') ? +line.id.slice(4) : null, values, touch: by && (() => tangentLine(eq, (by.length > 1 ? by.map(b => (b === h ? says[0] : says[1])) : [values[0][1]]).map(parseExpr))) };
  }

  /* ---------------- sliders ---------------- */

  private value(v: string, start = 1): Slider {
    let s = this.sliders.get(v);
    if (!s) { s = /^[mnN]$/.test(v) ? { v: 2, lo: 0, hi: 10, step: 1 } : { v: start, lo: -5, hi: 5, step: 0.1, auto: '' }; this.sliders.set(v, s); }
    return s;
  }
  private slide(name: string, p: Partial<Slider>) {
    const was = this.value(name), s = { ...was, ...p }, angle = (x: number) => /π/.test(exactly(x) ?? '');
    if (p.lo !== undefined || p.hi !== undefined) delete s.auto;
    if (p.v !== undefined) { this.playing.delete(name); if (!angle(s.v)) s.v = +s.v.toFixed(6); }
    // (the knob's own value at an end is that end, not a hair past it: 6.28318530717959 is 2π)
    for (const end of [s.lo, s.hi]) if (Math.abs(s.v - end) < 1e-9) s.v = end;
    // a value typed past an end moves the end
    if (p.lo === undefined && s.v < s.lo) s.lo = Math.floor(s.v);
    if (p.hi === undefined && s.v > s.hi) s.hi = Math.ceil(s.v);
    if (s.hi <= s.lo) return this.update();
    s.v = Math.min(s.hi, Math.max(s.lo, s.v));
    if (s.lo !== was.lo || s.hi !== was.hi) s.step = s.step === 1 ? 1 : angle(s.hi) ? Math.PI / 24 : niceStep((s.hi - s.lo) / 100);
    this.sliders.set(name, s);
    this.update();
    this.host.changed();
  }

  /** back and forth between the ends, four seconds each way */
  private play(name: string) {
    const s = this.value(name);
    if (this.playing.has(name)) { this.playing.delete(name); s.v = +(Math.round(s.v / s.step) * s.step).toFixed(6); this.update(); this.host.changed(); return; }
    this.playing.set(name, { t0: performance.now(), from: (s.v - s.lo) / (s.hi - s.lo) });
    this.update();
    if (this.playing.size === 1) requestAnimationFrame(() => this.tick());
  }
  private tick() {
    if (!this.playing.size || !this.main && !this.own.length) return;
    for (const [name, p] of this.playing) {
      const s = this.value(name), u = (p.from + (performance.now() - p.t0) / 4000) % 2, w = u < 1 ? u : 2 - u;
      s.v = s.lo + (s.hi - s.lo) * w;
      this.list.setSlider(`slider ${name}`, s, true);
    }
    const main = this.main ?? this.own.find(o => o.eq)?.eq;
    if (main) this.graph.show(this.scene(main), false);
    requestAnimationFrame(() => this.tick());
  }

  /* ---------------- saving ---------------- */

  get data(): GraphData | undefined {
    const own = this.own.filter(o => o.eq).map(o => ({ text: o.text, hue: o.hue, on: o.on }));
    return own.length || this.sliders.size || this.off.size ? { own, sliders: Object.fromEntries(this.sliders), off: [...this.off] } : undefined;
  }
  set data(d: GraphData | undefined) {
    this.playing.clear(); this.axes.clear();
    this.own = (d?.own ?? []).flatMap(o => { try { return [{ ...o, id: `own${++count}`, eq: parseEquation(o.text, true) }]; } catch { return []; } });
    this.sliders = new Map(Object.entries(d?.sliders ?? {}));
    this.off = new Set(d?.off ?? []);
  }
}

let count = 0;
const canDraw = (l: Line, p: Plan) => p.kind === 'space' || (p.kind === 'plane' && !!shapeOf(l, p));
/** the letters inside vectors written out, where only those are there: ⟨a, 1⟩ + ⟨1, 2⟩ */
function arrowLetters(e: Eq): string[] | null {
  const n = bodyOf(e), L = n ? lettersOf(mkEq(n, num(0), 'expr')).filter(v => unitAxis(v) === null) : [];
  let arrows = false, other = false;
  if (n) walk(n, m => { if (m.k === 'vec') arrows = true; if (m.k === 'mat' || m.k === 'call') other = true; });
  return arrows && !other && L.length && !L.some(vectorName) ? L : null;
}
/** the letters that stand for entries: every letter in a matrix, not the unknowns it multiplies */
function matrixLetters(e: Eq): string[] {
  const out = new Set<string>();
  walk(e, n => { if (n.k === 'mat' && n.rows.some(r => r.items.length > 1)) symbols(n).forEach(v => out.add(v)); });
  return [...out];
}
/** a value said the way it is typed */
const plainly = (x: number) => say(x).replace(/√(\d+)/g, 'sqrt($1)').replace(/−/g, '-');
/** the same, with digits enough to work from where it has no short name */
const typed = (x: number) => (exactly(x) !== null || short(x) ? plainly(x) : String(+x.toPrecision(8)));
/** what a side with no letters is worth */
const number = (n: Node) => { const f = symbols(n).length ? NaN : evaluate(n, {}); return Number.isFinite(f) ? f : null; };
