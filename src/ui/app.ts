// The App: the equations being worked on, what is aimed, and everything drawn for them. What it does is
// in its parts (hub, keys, solving …), put on its prototype at the bottom of this file.

import { ALL, Eq, Node, find, findPath, children, symbols, call, sym, vec, relOf, key, isVector, evaluate, isDiff, replace, defsSig, DEFS } from '../engine/ast';
import { exactSteps } from '../engine/exact';
import { isIdentity, isProved } from '../engine/goals';
import { Domain } from '../engine/moves';
import { nextSign, opensAs, shiftSideways, shiftVertical } from '../engine/levels';
import { parseEquation, ParseError, setRedefining, SETS } from '../engine/parse';
import { toText } from '../engine/print';
import { applyMove, previewMove, isErr, CheckedResult, Checked, solvedFor } from '../engine/moves';
import { formsFor } from '../engine/forms';
import { pieces } from '../engine/small';
import { unlike } from '../engine/vectors';
import { moveAny } from '../engine/wrap';
import { WrapItem } from './fntabs';
import type { MenuState } from './menu/model';
import { simplifySpot, Spot } from '../engine/spot';
import { holeOf, layout, Rect } from '../render/layout';
import { Stage, Transition, SMOOTH } from '../render/stage';
import { GraphPane } from '../graph/pane';
import { Tour, toured } from './tour';
import { group, ungroup } from '../engine/select';
import { walk } from '../engine/ast';
import { sound } from './sound';
import { prefs, setPref, onPrefs, ms } from './prefs';
import { applyTheme, applyLook, applySpeed, applyAccent, isDark } from './appearance';
import { works } from './works';
import { initPanels, applyPanels } from './panels';
import { Library } from './library';
import { Settings } from './settings';
import { Finder } from './find';
import { Manual } from './manual';
import { allAnswers, renderAnswer } from './answers';
import { onRest } from './rest';
import { initMeter } from './fps';
import { Step, Slot, Mode, $, MOVE_KEYS, LABEL_CHARS, DOMAIN_TEXT, Hub, livePreview, varHtml, escapeHtml, whatHtml, setHtml, changedHtml, onResize, aimBox } from './shared';
import * as nav from './nav';
import { notationAt } from './notation';
import { field } from './mathfield';
import { toLatex } from '../engine/latex';
import * as sheet from './sheet';
import { hasCalc } from '../engine/calcmoves';
import { unknowns } from '../engine/calculus';
import { fitting, keysOf, longName } from '../engine/letters';
import { odeKind } from '../engine/ode';
import { letterCard, fnCard, mathEl, kindOf, eqRows } from './railinfo';
import { asPrime, hasDifferentials, ratesIn, slopeVar, solvable } from '../engine/leibniz';
import { TreeView, TreeBig, HeadInfo } from './treeview';
import { treeOf, goto, here, visibleAt, between } from './tree';
import { cameFrom } from '../engine/trace';
import type { Link } from './shared';
import type { NavView } from './nav';
import * as opsPart from './ops';
import * as hubPart from './hub';
import * as fnpalPart from './fnpal';
import * as solvingPart from './solving';
import * as keysPart from './keys';
import * as persistPart from './persist';
import * as calcPart from './calc';
import * as signsPart from './calcsigns';
import * as integralPart from './integralkeys';
import * as generalPart from './general';
import * as replayPart from './replay';
import * as matrixPart from './matrixkeys';
import * as vectorPart from './vectorkeys';
import { isSetEq } from '../engine/sets';
import * as setPart from './setkeys';
import * as graphPart from './graphwork';
import * as givensPart from './givens';
import * as againPart from './again';
import * as writeInPart from './writein';
import * as carryPart from './carry';
import * as pushPart from './push';
import type { Pushed } from './push';
import { Aim, pathOf } from '../engine/again';
import { goUnder, loneD, partsAt, placesFromD } from '../engine/under';
import { cardMath, mathLabel, mathProse, upgradeMath } from './mathlabel';
import { PagePort } from './pageport';
import { dropStruck } from '../engine/series';

export type { Slot };

/** what the stage opens with the first time */
const SAMPLE = '7y + 3x = 20';

export class App {
  slots: Slot[] = [];
  cur = 0;
  mode: Mode = 'write';
  memory = new Map<string, string>(); // parent id → child we came up from
  stage: Stage;
  graph: GraphPane;
  /** the page beside the stage, and the door to it (ui/pageport.ts) */
  pagePort!: PagePort;
  labels = new Map<string, string>();
  typed = '';
  message: { text: string; bad: boolean } | null = null;
  messageTimer = 0;
  preview: Eq | null = null;
  peek: Eq | null = null;
  /** the step of the tree under the pointer, which the stage shows meanwhile (ui/replay.ts) */
  looking: { slot: Slot; id: string } | null = null;
  hub: Hub | null = null;
  /** the notation cards under the typing box, and the one picked */
  nota: (NonNullable<ReturnType<typeof notationAt>> & { i: number }) | null = null;
  typingTimer = 0;
  writing: 'new' | 'edit' = 'edit';
  pending: { timer: number; run: () => void }[] = [];
  deleteArmed = 0;
  looseSel: string | null = null;
  /** while the tour runs, your own session isn't overwritten */
  noSave = false;
  /** what each variable may be (real by default); moves and answers respect it */
  domains: Record<string, Domain> = {};
  /** and with what the lines themselves say of a letter */
  known: Record<string, Domain> = {};
  /** a partial selection: the current step with a run of terms wrapped in a group node */
  grouped: { base: Eq; eq: Eq; id: string; anchor: string; head: string } | null = null;
  drag: { x: number; y: number; on: boolean } | null = null;
  tour: Tour;
  library: Library;
  settings: Settings;
  finder: Finder;
  manual: Manual;
  /** the workspace (card) being worked on */
  workId = '';
  resetArmed = 0;
  /** a key was pressed while Tab or f was held: letting go then closes the menu instead of pinning it open */
  chordUsed = false;
  /** the rest of a name that was taken before it was typed to the end (the 1 of x1): those keys are not moves */
  unread = { keys: '', till: 0 };
  /** the work tree across the top, and its big view (v) */
  tree: TreeView;
  treeBig: TreeBig;
  private treeSlots: Slot[] | null = null;
  /** the step of another equation the next move uses (set as a piece of it flies in) */
  linkNext: Link | null = null;
  /** what the small box is for: both sides (o), or putting in a value (p) */
  opKind: 'both' | 'value' | 'divide' | 'one' | 'row' = 'both';
  valueOf: string | null = null;
  /** p on an equation that says which value works: a typed value is tried, not put in */
  valueCheck = false;
  /** the polynomial Tab q takes a factor out of */
  divideAt: string | null = null;
  oneAt: string | null = null;
  /** the aim the tree is lit for */
  private traced: string | null = null;
  /** the piece being written where it stands (ui/writein.ts) */
  writeIn: writeInPart.WriteIn | null = null;
  /** the piece (or the given) in hand, on its way to where it is put down (ui/carry.ts) */
  carry: carryPart.Carry | null = null;
  /** the pushes made in a row with the piece still in hand (ui/push.ts) */
  pushes: Pushed[] = [];
  graphTimer = 0;
  /** Shift+P playing the steps back: where it stops, and the next beat */
  replaying: { to: number; timer: number } | null = null;

  pal = { menu: { section: 0, at: null, sticky: false, chordUsed: false } as MenuState, ask: null as WrapItem | null, started: '', startedTex: '', primes: 0 };
  constructor() {
    this.stage = new Stage($('stage'));
    onRest($('eqs'), el => { const col = Number(el.closest<HTMLElement>('.eq-row')?.dataset.col ?? -1); return this.slots[col] ? { key: String(col), at: col } : null; }, col => this.lookAt(col === null ? null : visibleAt(this.slots[col]), col ?? undefined));
    this.tree = new TreeView($('tree'), { size: 16, strip: true, pick: (c, id) => this.goStep(c, id), look: (c, id) => this.lookAt(id, c), open: (c, id) => this.openTree(c, id), take: (c, eq, el, e) => this.grab(e, () => this.pickLine(c, eq, el, e), () => {}), ink: (c, id) => this.pagePort.pressMark(c, id) });
    this.treeBig = new TreeBig((c, id) => this.goStep(c, id), (c, id) => this.pagePort.pressMark(c, id));
    onResize($('tree'), () => { if (!$('tree').hidden) this.renderTree(false); });
    this.graph = new GraphPane(document.querySelector<HTMLElement>('.side')!, this.graphHost());
    this.pagePort = new PagePort(this, $('page'));
    this.bind();
    let size = '';
    onResize($('stage'), () => {
      const st = $('stage'), next = `${st.clientWidth}x${st.clientHeight}`;
      if (next === size) return;
      size = next;
      // a move's animation is never cut short: the bottom bar growing a line after a move resizes
      // the stage, and redrawing then snapped every piece to its end. Wait for it, then glide.
      const running = st.getAnimations({ subtree: true }).filter(a => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity);
      if (!running.length) return this.renderMain(null);
      const n = this.renders;
      Promise.all(running.map(a => a.finished.catch(() => undefined))).then(() => { if (this.renders === n) this.renderMain({ quick: true }); });
    });
    this.tour = new Tour(this);
    const app = this;
    this.library = new Library({
      get workId() { return app.workId; },
      saveNow: () => this.save(),
      open: id => this.openWork(id),
      create: () => this.newWork(),
      afterRemove: () => { if (!this.restore()) this.newWork(); },
    });
    this.settings = new Settings({ tour: () => this.tour.menu() });
    this.finder = new Finder(this);
    this.manual = new Manual(this);
    initMeter();
    onPrefs((_, k) => this.prefsChanged(k));
    initPanels();
    if (!this.restore()) {
      this.writing = 'new';
      this.commit(SAMPLE, true);
    }
    this.themeLabel();
    this.flashLabel();
    $('sound').classList.toggle('off', prefs.muted);
    if (!toured()) window.setTimeout(() => this.tour.start('basics'), 600);
  }

  /** only the sample is here, as it opened */
  get untouched() { return this.slots.length === 1 && this.steps.length === 1 && toText(this.eq) === SAMPLE; }
  get slot(): Slot | undefined { return this.slots[this.cur]; }
  get steps(): Step[] { return this.slot?.steps ?? []; }
  set steps(v: Step[]) { this.slot!.steps = v; }
  get at(): number { return this.slot?.at ?? 0; }
  set at(v: number) { this.slot!.at = v; }
  get sel(): string | null { return this.slot ? this.slot.sel : this.looseSel; }
  set sel(v: string | null) { if (this.slot) this.slot.sel = v; else this.looseSel = v; }

  get eq(): Eq {
    if (this.preview) return this.preview;
    const base = this.steps[this.at]?.eq;
    return this.grouped && this.grouped.base === base ? this.grouped.eq : base;
  }
  /** the current step itself, without any temporary group */
  get base(): Eq { return this.steps[this.at]?.eq; }
  /** what the stage shows: the typed preview, a form being browsed, or the current step */
  get shown(): Eq { return this.peek ?? this.eq; }
  get step(): Step { return this.steps[this.at]; }
  eqOf(i: number): Eq { return sheet.eqOf(this, i); }

  /* ---------------- rendering ---------------- */

  /** px the equation glides down (or up) to make room for an open menu; 0 when none is open */
  room = 0;
  renders = 0;

  renderMain(tr: Transition | null) {
    this.renders++;
    $('hover').classList.remove('on');
    if (!this.preview) $('stage').classList.remove('preview');
    const eq = this.shown;
    if (!eq) { this.stage.clear(); return; }
    const host = $('stage'), all = !this.preview && !this.peek ? allAnswers(this) : null, { lay, ox, oy } = this.setOut(eq, !!all);
    this.stage.show(lay, ox, oy, tr);
    this.placeWriteIn();
    this.dimCarried();
    this.pagePort?.stageMoved(tr);
    renderAnswer(this, { top: Math.round(oy + lay.asc + lay.desc + 22), mid: ox + lay.w / 2 }, all);
    host.classList.toggle('preview', !!this.preview || (!!this.peek && this.mode === 'op'));
    this.renderSelection();
    this.renderSpot();
    this.holdBubble();
  }

  /** where a line stands on the stage, and how big (answers: there are answers under it to leave room for) */
  setOut(eq: Eq, answers = false) {
    const W = $('stage').clientWidth, H = $('stage').clientHeight;
    const pad = 32;
    let S = Math.min(68, Math.max(30, W / 15)) * prefs.size;
    const hole = this.writeIn?.hole, as = this.writeIn?.as;
    if (hole && as && hole.id !== eq.id && find(eq, hole.id)) eq = replace(eq, hole.id, { ...as, id: hole.id }) as Eq;
    let lay = layout(eq, S, hole);
    if (lay.w > W - 2 * pad) { S = Math.max(22, S * (W - 2 * pad) / lay.w); lay = layout(eq, S, hole); }
    const h = lay.asc + lay.desc;
    if (h > H - 24) { S = Math.max(22, S * (H - 24) / h); lay = layout(eq, S, hole); }
    // the = sits at the centre so it stays put between steps, unless that pushes a lopsided
    // equation (I = a long integral) well off centre: then the whole line is held near the middle
    let ox = W / 2 - (lay.eqX ?? lay.w / 2);
    const drift = W * 0.04;
    ox = Math.min(Math.max(ox, W / 2 - lay.w / 2 - drift), W / 2 - lay.w / 2 + drift);
    ox = Math.min(Math.max(ox, pad), Math.max(pad, W - pad - lay.w));
    if (lay.w > W - 2 * pad) ox = (W - lay.w) / 2;
    // a piece being written keeps its left edge where it was: the line makes room to the right, as on
    // paper, until there is none
    const at = hole && holeOf(lay);
    if (at) ox = Math.max(Math.min(pad, ox), Math.min(this.writeIn!.left - at.x, W - pad - lay.w));
    if (this.room && $('forms').hidden && $('op').hidden && !this.writeIn) this.room = 0;
    // in a short stage a tall line (a matrix) moves up rather than under the bar below
    const tall = lay.asc + lay.desc, low = Math.max(8, H - tall - (answers || this.step?.answer ? 62 : 12));
    const free = Math.min(low, Math.max(H * 0.56 - tall / 2, Math.min(230, H * 0.4)));
    const oy = Math.round(this.writeIn ? Math.max(8, Math.min(low, this.writeIn.base - lay.asc)) : free) + this.room;
    return { lay, ox: Math.round(ox), oy };
  }

  renderSelection() {
    this.renderRowTags();
    this.graph.aimAt(this.mode === 'solve' ? this.sel : null);
    if (this.traced !== this.sel) { this.traced = this.sel; this.traceAim(); }
    const el = $('sel');
    const at = this.hub && !this.hub.calc ? this.hub.menu.at : null;
    const browsing = at !== null ? this.browsedForm() : null;
    const id = browsing ? browsing.select ?? 'eq' : this.carry ? this.carry.at : this.mode === 'op' && this.peek ? null : this.sel;
    const r = id ? this.stage.box(id) : null;
    if (!r || this.mode === 'write') { el.classList.remove('on'); return; }
    const S = this.stage.layout ? this.stage.layout.glyphs[0]?.s ?? 60 : 60;
    const p = Math.max(5, S * 0.1);
    aimBox(el, r.x - p, r.y - p * 0.6, r.w + 2 * p, r.h + p * 1.2, Math.max(6, S * 0.12), el.classList.contains('refused') ? 2 : 1.5);
    el.classList.add('on');
    // a run of several terms (Ctrl + arrows, or the mouse box) reads as one piece with a softer fill
    el.classList.toggle('run', !!this.grouped && id === this.grouped.id);
    // while Ctrl is held: arrows on the sides that can still grow
    const edges = id && id !== 'eq' && !browsing ? this.growable(id) : { l: false, r: false };
    el.dataset.l = edges.l ? '1' : '';
    el.dataset.r = edges.r ? '1' : '';
  }

  /** the status tag an equation carries: its answer, ✓, ∎, or a warning */
  slotTag(i: number, e: Eq): { text: string; cls: string } | null {
    const sl = this.slots[i], st = sl.steps[sl.at];
    if (relOf(e) === '≟') return isProved(e) ? { text: '∎', cls: 'solved' } : { text: 'prove', cls: 'goal' };
    if (relOf(e) === 'def') return { text: 'definition', cls: 'goal' };
    if (st.answer) {
      const ways = / or /.test(st.answer) ? st.answer.split(' or ').length : 1;
      return /^every solution/.test(st.answer) ? { text: 'every solution', cls: 'solved' } : ways > 1 && st.answer.includes('≈') ? { text: `${ways} answers`, cls: 'solved' } : { text: st.answer, cls: 'solved ans' };
    }
    // A = a matrix is given, not solved for
    if ([e.lhs, e.rhs].some(s => s.k === 'mat' || s.k === 'vec')) return null;
    if (solvedFor(e)) return sl.bad ? { text: 'not a solution', cls: 'solved no' } : noValue(e) ? { text: 'no value', cls: 'solved no' } : { text: '✓', cls: 'solved' };
    return null;
  }

  /** what each equation's column says at its top: its number, its status, and what it can give
   *  the equation you're on (lit while the algebra menu is open, when you'd use it) */
  treeHeads(): HeadInfo[] {
    const aimed = this.sel && this.sel !== 'eq' ? find(this.eq, this.sel) : null;
    // a letter this equation is already solved for has nothing more to take in
    const done = this.shown ? solvedFor(this.shown) : null;
    const mine = this.shown ? symbols(this.shown).filter(v => v !== done) : [];
    return this.slots.map((_, i) => {
      const e = this.eqOf(i);
      if (i === this.cur) return { tag: this.slotTag(i, e), offer: '', linked: false, focus: true };
      // a case of the same split, or an answer that fails, has nothing to give this equation
      // a piece taken aside is worked on by itself: it shares nothing with the equations
      const shared = sheet.areCases(this, this.cur, i) || this.slots[i].bad || this.slots[i].focus || this.slot?.focus ? [] : symbols(e).filter(v => mine.includes(v));
      const solved = solvedFor(e);
      const keys = `<span class="sep">·</span><kbd>Tab</kbd>+<kbd>${i + 1}</kbd>`;
      let offer = '';
      if (aimed?.k === 'sym' && shared.includes(aimed.name)) offer = `puts in <i>${varHtml(aimed.name)}</i>${keys}`;
      else if (solved && shared.includes(solved)) offer = `gives <i>${varHtml(solved)}</i>${keys}`;
      else if (shared.length) offer = `shares <span>${shared.map(v => `<i>${varHtml(v)}</i>`).join(', ')}</span>${keys}`;
      return { tag: this.slotTag(i, e), offer, linked: shared.length > 0 && this.mode === 'hub', focus: false };
    });
  }

  /** The work tree across the top: every equation's steps, the lines you left, and where one
   *  equation fed another. The equation you're on gets the room below. */
  renderTree(animate = true) {
    const board = $('board'), host = $('tree');
    const adding = this.mode === 'write' && this.writing === 'new' && this.slots.length > 0;
    const n = this.slots.length + (adding ? 1 : 0);
    board.classList.toggle('multi', n > 1);
    $('stage').dataset.n = String((adding ? this.slots.length : this.cur) + 1);
    host.hidden = $('tree-split').hidden = !this.slots.length;
    if (!this.slots.length) return;
    // another workspace (or a fresh start): nothing glides in from the old one
    if (this.treeSlots !== this.slots) { this.tree.reset(); this.treeSlots = this.slots; animate = false; }
    this.tree.render(this.slots.map(treeOf), this.treeHeads(), this.cur, animate);
    this.traceAim();
    this.pagePort?.markTree();
  }

  /** the aimed piece, lit in every line of the tree it came through */
  traceAim() {
    const sl = this.slot, sel = this.sel, at = sl && treeOf(sl).vis;
    if (!sl || !at) return;
    const steps = sl.steps.slice(0, sl.at + 1), back = sel && sel !== 'eq' && sl.at > 0 && this.mode !== 'write' ? cameFrom([...steps.slice(0, -1), { ...steps[sl.at], eq: this.eq }], sel) : [];
    this.tree.trace(sl.uid!, new Map(back.map((ids, i): [string, string[]] => [at.get(steps[sl.at - 1 - i].id!)!, ids])));
  }

  /** a click on a step in the tree: that equation, at that step */
  goStep(col: number, id: string | null) {
    if (this.mode === 'write') this.cancelEdit();
    this.closeModes();
    const sl = this.slots[col];
    if (!sl) return;
    if (col !== this.cur) {
      if (id && visibleAt(sl) !== id) goto(sl, id);
      return this.switchTo(col);
    }
    if (!id || visibleAt(sl) === id) return this.lookAt(null);
    const { back, on } = between(sl, this.looking?.slot === sl ? this.looking.id : here(sl).step, id);
    if (!goto(sl, id)) return;
    this.looking = this.peek = null;
    this.afterJump(this.travel(back, on));
  }

  /** v, or a click on the tree: all of it, big */
  openTree(col?: number, id?: string) {
    if (!this.slots.length) return;
    this.lookAt(null);
    this.closeModes();
    sound.tick(2);
    this.treeBig.open(this.slots.map(treeOf), this.treeHeads(), this.cur, col !== undefined && id ? { col, id } : undefined);
  }

  /** a copy of another equation flies into this one (substitute, add an equation) */
  flyFrom(j: number) {
    // the move that follows used this equation: the tree draws an arrow from it
    if (this.slots[j]) this.linkNext = here(this.slots[j]);
    const src = this.slots[j] ? this.tree.elOf(j, visibleAt(this.slots[j]))?.querySelector<HTMLElement>('.mini') : null;
    const dst = this.stage.box('eq');
    if (!src || !dst) return;
    const a = src.getBoundingClientRect(), host = $('stage').getBoundingClientRect();
    const ghost = src.cloneNode(true) as HTMLElement;
    ghost.classList.add('fly');
    Object.assign(ghost.style, { position: 'fixed', left: `${a.left}px`, top: `${a.top}px`, margin: '0', zIndex: '6' });
    document.body.append(ghost);
    const tx = host.left + dst.x + dst.w / 2 - (a.left + a.width / 2), ty = host.top + dst.y + dst.h / 2 - (a.top + a.height / 2);
    ghost.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${tx}px, ${ty}px) scale(1.25)`, opacity: 0 }], { duration: ms(420), easing: 'cubic-bezier(.3,.6,.2,1)', fill: 'forwards' }).onfinish = () => ghost.remove();
    src.closest('.titem')?.animate([{ boxShadow: '0 0 0 2px var(--copy)' }, { boxShadow: '0 0 0 0 transparent' }], { duration: ms(700), easing: 'ease-out' });
  }

  renderAll(tr: Transition | null, graphAnim = false, sameSet = false) {
    // the work moved on: what was only being looked at is over
    if (this.looking) this.looking = this.peek = null;
    this.syncMatrices();
    this.syncSets();
    this.syncDefs();
    this.syncLets();
    this.renderTree();
    this.renderMain(tr);
    this.renderOriginal();
    this.renderGivens();
    this.renderRail();
    this.renderHints();
    this.graph.extra = this.slot?.bad && this.shown && solvedFor(this.shown) && !this.preview ? 'This answer came from a one-way step and fails the original: not a solution.' : '';
    if (this.shown) this.drawGraph(graphAnim, sameSet && this.shown === this.eq);
    document.body.dataset.mode = this.mode;
    this.tour?.check();
  }

  /** the start of this equation, in the typing box (i types over it) */
  /** the original equation, drawn again only when it is a different one (not on every key) */
  private origKey = '';
  renderOriginal() {
    const orig = $('original');
    // nothing done yet: the line above is the original, so this is where the next one is typed
    const fresh = this.steps.length < 2;
    const W = orig.clientWidth, k = this.steps[0] ? `${fresh || key(this.steps[0].eq)}|${document.documentElement.dataset.look}|${W}` : '';
    if (k === this.origKey && orig.childElementCount) return;
    this.origKey = k;
    orig.innerHTML = `<span class="og-name">${fresh ? 'Press <kbd>i</kbd> to type an equation, or paste one' : 'Original'}</span>${fresh ? '' : '<span class="og-key"><kbd>i</kbd>type over it</span>'}`;
    orig.parentElement!.style.removeProperty('--orig-h');
    if (!fresh) {
      // a matrix, a tall fraction or a long line is drawn smaller, so it keeps to its strip and off the key
      const [name, hint] = orig.children, mini = cardMath(this.steps[0].eq, 20, W - (name as HTMLElement).offsetWidth - (hint as HTMLElement).offsetWidth - 56, 58);
      orig.parentElement!.style.setProperty('--orig-h', `${Math.max(44, Math.round(parseFloat(mini.style.height) + 14))}px`);
      name.after(mini);
    }
  }

  renderRail() {
    $('work-name').textContent = works.get(this.workId)?.name ?? 'Untitled';
    const eq = this.eq;
    const vars = $('vars');
    // an answer kept beside the line (x ≈ 0.739085, x ∈ [1, 2]) solves it too
    const solved = eq && this.mode === 'write' ? null : eq && (solvedFor(eq) ?? /^(\S+) [≈∈]/.exec(this.step?.answer ?? '')?.[1] ?? null);
    // the rail only changes when what it shows changes: skip the rebuild otherwise
    const sig = eq ? `${key(eq)}|${defsSig.v}|${solved}|${this.slot?.bad}|${JSON.stringify(this.known)}|${(this.step?.conditions ?? []).join(';')}|${this.step?.answer}|${this.railOpen}|${this.cur}|${this.slots.map((_, j) => key(this.eqOf(j))).join(';')}|${document.documentElement.dataset.accent ?? ''}|${this.sideNames().map(key).join(';')}` : '';
    const same = sig === this.railSig;
    this.railSig = sig;
    this.renderRailCounts();
    if (same) return;
    $('eqs').replaceChildren(...eqRows(this));
    $('eqs-tip').hidden = this.slots.length > 1;
    vars.replaceChildren();
    if (!eq) { vars.parentElement!.hidden = true; $('conds').replaceChildren(); return; }
    // a hole, a constant of integration (a C you didn't write), y′ and ∫_C 𝐅·d𝐫 are not variables you choose
    const added = (v: string) => /^C(_\d+)?$/.test(v) && !(v === 'C' && solvingPart.ownC(this));
    for (const v of symbols(eq).filter(v => v !== '□' && !longName(v) && !(v === ALL && SETS.size) && !added(v) && !/[′″]$/.test(v) && !isDiff(v) && !v.startsWith('d²'))) {
      const li = document.createElement('li');
      const conds = (this.step?.conditions ?? []).filter(c => new RegExp(`(^|[^a-zα-ω])${v}([^a-zα-ω]|$)`).test(c));
      const kind = kindOf(this, v);
      const side = this.sideNames().find(d => d.lhs.k === 'sym' && d.lhs.name === v);
      li.innerHTML = `<span class="var">${varHtml(v)}</span><span class="dom">${side ? '' : kind ?? (solved === v ? decimalOf(eq) : null) ?? DOMAIN_TEXT[this.known[v] ?? 'real']}</span>${solved === v && !kind ? (this.slot?.bad ? '<span class="solved no">not a solution</span>' : noValue(eq) ? '<span class="solved no" title="What it equals has no finite value: an integral that diverges, or a limit that does not exist">no value</span>' : '<span class="solved">solved</span>') : ''}`;
      // a name kept on the side shows what it stands for, and how to put it back
      if (side) { const d = li.querySelector('.dom')!; d.classList.add('side'); d.append(mathEl(side, 14)); li.title = 'kept on the side: Tab + u puts it back'; }
      if (conds.length) li.title = conds.join(', ');
      vars.append(li, ...this.railItem(li, `v:${v}`, () => letterCard(this, v)));
    }
    vars.parentElement!.hidden = !vars.children.length;
    // the functions you defined: click one for its definition and a small graph
    const fns = $('fns');
    fns.replaceChildren();
    // (f′ and f_xy stand among the equations, and say whose they are)
    const listed = [...DEFS].filter(([name]) => !DEFS.has(name.replace(/[′″‴]+$|_[a-zα-ω]+$/u, '')) || !/[′″‴]$|_[a-zα-ω]+$/u.test(name));
    for (const [name, d] of listed) {
      const li = document.createElement('li'), ps = d.param.split(',').map(p => sym(p));
      li.innerHTML = '<span class="var"></span><span class="fn-body"></span>';
      li.querySelector('.var')!.append(mathEl(call(name, ps.length > 1 ? vec(ps) : ps[0]), 16));
      li.querySelector('.fn-body')!.append(mathEl(d.body, 14));
      fns.append(li, ...this.railItem(li, `f:${name}`, () => fnCard(this, name)));
    }
    $('fns-sec').hidden = !listed.length;
    const conds = $('conds');
    conds.replaceChildren();
    // "check the answers" is done once there is one: it is marked solved, or not a solution
    // (and "one solution of many" once every one of them is said)
    const all = /^every solution/.test(this.step?.answer ?? allAnswers(this) ?? ''), left = (this.step?.conditions ?? []).filter(c => !(solved && (/check (the )?answers$/.test(c) || (all && c.startsWith('one solution of many')))));
    for (const c of left) {
      const li = document.createElement('li');
      li.replaceChildren(mathProse(c, 15));
      li.classList.toggle('prose', /[a-z]{3,} [a-z]{2,}/.test(c));
      conds.append(li);
    }
    $('conds-empty').hidden = left.length > 0;
  }

  private railSig = '';
  /** the rail item opened for its details ('v:x' a letter, 'f:I' a function) */
  railOpen: string | null = null;
  /** a rail row that opens in place: click it for its card, again to close */
  private railItem(li: HTMLLIElement, id: string, card: () => HTMLElement): HTMLElement[] {
    li.classList.add('ri');
    li.addEventListener('click', () => { this.railOpen = this.railOpen === id ? null : id; sound.tick(this.railOpen ? 2 : 0); this.renderRail(); });
    if (this.railOpen !== id) return [];
    li.classList.add('open');
    const host = document.createElement('li');
    host.className = 'ri-host';
    host.append(card());
    return [host];
  }
  private renderRailCounts() {
    $('step-count').textContent = this.mode === 'write' ? 'Writing…' : this.at === 0 ? 'At the start' : `${this.at} step${this.at > 1 ? 's' : ''} in`;
    $('redo-count').textContent = this.at < this.steps.length - 1 ? `${this.steps.length - 1 - this.at} ahead, r to redo` : '';
  }

  /** what the bar says takes trying the moves, and with an ∫ on the line that is longer than a key press may
   *  take: then only the aimed piece is named at once, and its keys follow a moment after */
  private hintsTimer = 0;
  renderHints() {
    clearTimeout(this.hintsTimer);
    if (!this.message && this.mode === 'solve' && this.eq && nextSign(this.eq)) { this.nameAim(); this.hintsTimer = window.setTimeout(() => this.drawHints(), 90); }
    else this.drawHints();
  }
  private nameAim() {
    const host = $('hints'), was = host.querySelector(':scope > .what'), now = prefs.hints ? this.aimHint() : '';
    if (host.classList.contains('msg') || !was || !now) { host.classList.remove('msg', 'bad'); setHtml(host, now); }
    else { was.outerHTML = now; changedHtml(host); }
    this.inkHints(host);
  }
  private drawHints() {
    const host = $('hints');
    host.classList.toggle('msg', !!this.message);
    host.classList.toggle('bad', !!this.message?.bad);
    setHtml(host, this.message ? `<span class="mp">${escapeHtml(this.message.text)}</span>` : this.hintsHtml());
    this.inkHints(host);
  }
  /** the maths in the bar, drawn */
  private inkHints(host: HTMLElement) {
    host.querySelectorAll<HTMLElement>('.mp:not([data-done])').forEach(el => { el.dataset.done = '1'; el.replaceChildren(mathProse(el.textContent ?? '', 12)); });
    host.querySelectorAll<HTMLElement>('.what:not([data-done])').forEach(el => { el.dataset.done = '1'; if (el.dataset.text) el.replaceChildren(mathLabel(el.dataset.text, 15, 24)); });
    upgradeMath(host, 12);
  }

  /** what is aimed at, as the bar names it ('' for nothing) */
  aimHint(): string {
    const node = this.sel && this.sel !== 'eq' ? find(this.eq, this.sel) : null;
    return node ? whatHtml(toText(node)) : this.sel === 'eq' ? whatHtml('whole equation', false) : '';
  }

  /** the bar while a menu is open: what it works on, and how to look through it and take a card. The
   *  menu itself has only its cards */
  private menuHints(): string {
    const h = this.mode === 'hub' ? this.hub : null, key = !h ? 'f' : h.given ? ';' : h.calc ? 'C' : 'Tab', cap = `<kbd${key === 'Tab' ? ' class="wide"' : ''}>${key}</kbd>`;
    const hint = (keys: string, what: string) => `<span class="hint">${keys} ${what}</span>`;
    if (h?.awaitVar) {
      const typed = h.pending ?? '', { left, whole } = fitting(solvable(this.eq), typed), take = h.letter ?? whole;
      if (!typed && !take) return '<span class="hint">Solve for which letter? Press it.</span>' + hint('<kbd>Esc</kbd>', 'back');
      const nm = (v: string) => `for <span class="nm">${varHtml(v)}</span>`;
      const next = typed && !h.letter ? left.filter(v => v !== whole).slice(0, 4).map(v => hint(`<kbd>${keysOf(v)[typed.length] ?? ''}</kbd>`, nm(v))).join('') : '';
      return next + (take ? hint('<kbd class="wide">Enter</kbd>', nm(take)) : '');
    }
    if (h ? h.asking || h.typing : this.pal.ask) return hint('<kbd class="wide">Enter</kbd>', 'do it') + hint('<kbd>Esc</kbd>', 'back');
    const on = `<span class="hint">${!h ? 'Functions of both sides' : `${h.given ? 'What is given, for' : h.calc ? 'Calculus on' : 'Algebra on'}`}</span>${h ? this.aimHint() || whatHtml('whole equation', false) : ''}`;
    const by = h && hubPart.onCard(this)?.push;
    if (by) return `<span class="hint">By hand: aim at ${by[1]}, then</span>` + hint(`<kbd class="wide">${by[0]}</kbd>`, '') + (h!.sticky ? hint(cap, 'take it') : `<span class="hint">release ${cap} to take it</span>`);
    return on + hint('<kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd>', 'look') + ((h ?? this.pal.menu).sticky ? hint(cap, 'take it') + hint('<kbd>Esc</kbd>', 'close') : `<span class="hint">release ${cap} to take it</span>`);
  }

  /** the hint bar for the mode we are in */
  private hintsHtml(): string {
    if (document.querySelector<HTMLElement>('.app')!.dataset.at === 'page') return '<span class="hint">Writing on the page.</span><span class="hint"><kbd class="wide">Ctrl ↵</kbd> back to the stage</span>';
    if (!prefs.hints && this.mode === 'solve') return '';
    if (this.mode === 'write') {
      return `<span class="hint"><kbd>Enter</kbd> ${this.writing === 'new' && this.slots.length ? 'add to the system' : 'start solving'}</span><span class="hint"><kbd>Esc</kbd> cancel</span><span class="aside">Words turn into signs: sqrt, int, sum, lim, pi, xbar, vec u. LaTeX can be pasted.</span>`;
    }
    if (this.mode === 'labels') return `<span class="aside">Press a letter to aim. <kbd>Esc</kbd> to cancel.</span>`;
    if (this.mode === 'find') return '<span class="hint"><kbd>↑</kbd><kbd>↓</kbd> try each one on the stage</span><span class="hint"><kbd class="wide">Enter</kbd> do it</span><span class="hint"><kbd>Esc</kbd> close</span>';
    if (this.mode === 'hub' || this.mode === 'fnpal') return this.menuHints();
    if (this.mode === 'fnask') return `<span class="aside">Type the number. The preview is live. <kbd>Enter</kbd> applies, <kbd>Esc</kbd> goes back.</span>`;
    if (this.mode === 'in') return this.writeInHints();
    if (this.mode === 'walk') return this.walkHints();
    if (this.mode === 'carry') return '<span class="aside">Put it down where it goes: on the line, or on the page.</span><span class="hint"><kbd>Esc</kbd> back</span>';
    if (this.mode === 'op') return `<span class="aside">${({ both: 'Type what to apply to both sides.', value: 'Type a value: 0, t = 0, or a = 1, b = 2.', divide: 'Type the factor to take out.', one: 'Type what to multiply by over itself.', row: 'A row operation: + or − a multiple of another row (3R1), or × ÷ by a number.' })[this.opKind]} The preview is live. <kbd>Enter</kbd> applies, <kbd>Esc</kbd> cancels.</span>`;
    const inMatrix = this.matrixHints() ?? this.setHints();
    if (inMatrix) return inMatrix;
    const parts: string[] = [];
    const what = this.aimHint();
    if (what) parts.push(what);
    // a sign of calculus opens up a step
    const opens = () => { const as = opensAs(this.eq, this.sel); if (as) parts.push(`<span class="hint"><kbd class="wide">⇧↑</kbd> <span class="ml">${escapeHtml(as)}</span></span>`); };
    if (!this.sel) {
      opens();
      parts.push(`<span class="hint"><kbd class="wide">Space</kbd> aim</span><span class="hint"><kbd>←</kbd><kbd>→</kbd><kbd>↑</kbd><kbd>↓</kbd> walk</span>`);
    } else {
      const m = moveAny(this.eq, this.sel);
      if (!isErr(m)) parts.push(`<span class="hint"><kbd>m</kbd> <span class="ml">${escapeHtml(m.label)}</span></span>`);
      for (const k of MOVE_KEYS.slice(1)) {
        if (k.name !== 'any' && !isErr(applyMove(k.name, this.eq, this.sel))) parts.push(`<span class="hint"><kbd>${k.key}</kbd> ${k.name === 'swap' && partsAt(this.eq, this.sel) ? 'by parts' : k.name === 'simplify' && loneD(this.eq, this.sel) ? '∫ d undone' : k.verb}</span>`);
      }
      // Shift slides through ∫ Σ d/dx lim: say where, since it is more than a reorder there; ↑ ↓ move up and down through the notation
      // (↑ ↓ label from the move itself: checking it here would integrate numerically on every aim)
      for (const [name, arrow] of [['slideL', '←'], ['slideR', '→'], ['lift', '↑'], ['drop', '↓']] as const) {
        if (this.pushBack(name)) { parts.push(`<span class="hint"><kbd class="wide">⇧${arrow}</kbd> back</span>`); continue; }
        const r = name === 'lift' || name === 'drop' ? previewMove(name, this.eq, this.sel) : shiftSideways(this.eq, this.sel, name === 'slideL' ? -1 : 1);
        // a factor of an integral further in: as many presses take it under the d
        const on = name === 'slideR' && !isErr(r) && r.label === 'reorder' ? placesFromD(this.eq, this.sel) : 0, far = on ? goUnder(this.eq, this.sel, true) : null;
        if (far && !('error' in far)) parts.push(`<span class="hint"><kbd class="wide">⇧${arrow.repeat(on + 1)}</kbd> <span class="ml">${escapeHtml(far.label)}</span></span>`);
        else if (!isErr(r) && r.label !== 'reorder') parts.push(`<span class="hint"><kbd class="wide">⇧${arrow}</kbd> <span class="ml">${escapeHtml(r.label)}</span></span>`);
        else if (name === 'lift' && isErr(r)) opens();
      }
    }
    parts.push(`<span class="hint"><kbd>?</kbd> write it</span><span class="hint"><kbd>Tab</kbd> algebra</span><span class="hint"><kbd>C</kbd> calculus</span><span class="hint"><kbd>e</kbd> solve</span><span class="hint"><kbd>=</kbd><kbd>-</kbd><kbd>.</kbd><kbd>/</kbd> both sides</span><span class="hint"><kbd>f</kbd> functions</span>`);
    if (this.at) parts.push('<span class="hint"><kbd>u</kbd> undo</span>');
    return parts.join('');
  }

  private saidAt = 0;
  say(text: string, bad = false) {
    this.message = { text, bad }; this.saidAt = performance.now();
    clearTimeout(this.messageTimer);
    this.renderHints();
    this.messageTimer = window.setTimeout(() => { this.message = null; this.renderHints(); }, bad ? 3200 : 2200);
  }

  /** a new step: what was said about the one before is over (what this very key says stays) */
  private hush() {
    if (!this.message || performance.now() - this.saidAt < 250) return;
    clearTimeout(this.messageTimer);
    this.message = null;
  }

  /** a move that isn't allowed: the aimed piece resists (a springy nudge), a low sound, the reason at the bottom */
  refuse(text: string) {
    sound.refuse();
    this.say(text, true);
    const id = this.sel && this.sel !== 'eq' && this.stage.box(this.sel) ? this.sel : null;
    const resist: Keyframe[] = [{ transform: 'none' }, { transform: 'translateX(-5px) scaleX(.97)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }];
    for (const el of this.stage.elements(id)) el.animate(resist, { duration: 300, easing: 'cubic-bezier(.3,.7,.3,1)', composite: 'add' });
    if (id) $('sel').animate(resist, { duration: 300, easing: 'cubic-bezier(.3,.7,.3,1)', composite: 'add' });
    this.tour?.check('refuse');
  }

  /* ---------------- state changes ---------------- */

  commit(src: string, quiet = false) {
    let eq: Eq;
    // the preview, when it is what you typed (brackets closed); otherwise the text itself, so nothing typed is lost
    try { eq = this.preview && !quiet && livePreview(src)?.whole ? this.preview : parseEquation(src, true); }
    catch (e) { this.refuse(this.preview && symbols(this.preview).includes('□') ? 'Fill in the □ first: it marks what is still missing.' : (e as Error).message); return; }
    if (isIdentity(eq)) eq = { ...eq, rel: '≟' };
    this.drop();
    this.preview = null;
    this.message = null;
    clearTimeout(this.typingTimer);
    $('input-error').textContent = '';
    const full = sheet.place(this, eq, this.writing === 'new');
    if (full) { this.refuse(full); return; }
    this.writing = 'edit';
    this.setMode('solve');
    if (!quiet) sound.commit();
    field('input').blur();
    this.stage.clear();
    this.renderAll(null);
    if (!quiet) this.entrance();
    this.save();
    const rel = relOf(eq);
    if (quiet) this.say('Space aims. m moves it across. = − . / do anything to both sides. Hold Tab for algebra, f for functions, e solves. ? shows every key.');
    else if (this.setWelcome()) this.say(this.setWelcome()!);
    else if (rel === '≟') this.say('Both sides agree for every value: an identity. Prove it by rewriting one side at a time until they match.');
    else if (rel === 'def' && eq.lhs.k === 'call') this.say(`Defined ${eq.lhs.name}. Use ${eq.lhs.name}(…) in other equations; hold Tab + u to unfold it, Tab + b for its inverse.`);
    else if (rel === 'expr' && eq.lhs.k === 'mat') this.say(eq.lhs.bar ? 'Arrows walk it. 0 clears an entry, + − . / work on its row, and e solves the system one row operation at a time.' : 'Arrows walk it. 0 clears an entry, + − . / work on its row, e reduces it all the way. C has its determinant, inverse and eigenvalues.');
    else if (rel === 'expr' && hasCalc(eq)) this.say('Shift + ↑ does the next rule, e all of it, and C has the rest.');
    else if (rel === 'expr') this.say('An expression: rewrite it with s, d, e and f, or hold C for calculus. Add “= …” to make it an equation.');
    else if (this.slots.length > 1) this.say(`Equation ${this.cur + 1}. Press 1–${this.slots.length} to switch between them.`);
  }

  /** a new line comes up in a wave, as quickly for a long one as for a short one. (Each piece ends as faint
   *  or as dark as it is drawn: a matrix's 0 doesn't flash first) */
  entrance() {
    const els = [...$('stage').querySelectorAll('.g')], step = Math.min(14, 220 / els.length);
    els.forEach((el, i) => el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { transform: 'none' }], { duration: ms(300), delay: ms(i * step), easing: SMOOTH, fill: 'backwards' }));
  }

  apply(r: CheckedResult, pitch = 1, opts: { quietLabel?: boolean; typed?: string; wrote?: Transition['wrote']; /** the line shows it already (a piece put down): nothing flies in again */ held?: boolean; /** more steps play after it */ midway?: boolean; /** a push taken back: how it plays */ along?: Transition } = {}) {
    if (isErr(r)) { this.refuse(r.error); return false; }
    this.fromHere(); this.hush();
    // a group that lands inside a sum (or product) of its own kind melts into it; remember its ends,
    // so the aim stays on exactly what moved instead of growing to the whole side
    const run = runOf(r.eq, r.select ?? null), x0 = this.across(this.sel);
    r = { ...r, eq: ungroup(r.eq) };
    const aimed = this.aimNow();
    this.grouped = null;
    const before = this.eq, by = { aim: r.auto ? null : aimed, typed: opts.typed };
    const wasSolved = solvedFor(before);
    const link = this.linkNext, out: { again: boolean; back?: number } = { again: false };
    this.linkNext = null;
    const { answer } = sheet.addStep(this, r, { link, out, by });
    // the aim follows the work, so the arrows keep going without a fresh Space
    this.sel = nav.aimAfter(before, this.eq, this.sel, out.back ? (r.select ? nav.carryAim(r.eq, this.eq, r.select) : undefined) : r.select) ?? (r.auto || opts.midway ? null : nav.stillToDo(before, this.eq));
    if (run && find(this.base, run[0]) && find(this.base, run[1])) {
      const g = group(this.base, run);
      if (!('error' in g) && g.eq !== this.base) { this.grouped = { base: this.base, eq: g.eq, id: g.id, anchor: run[0], head: run[1] }; this.sel = g.id; }
    }
    this.soundOf(r, pitch, x0);
    // judged first, so a wrong answer is drawn as one
    const now = solvedFor(r.eq);
    const bad = now ? this.judge(this.cur) : null;
    this.renderAll(opts.along ?? { focus: r.focus, absorbs: r.hints.absorbs, flights: opts.held ? [] : r.hints.flights, passes: opts.held ? undefined : r.hints.passes, wrote: opts.wrote }, true, !r.implies);
    if (!opts.quietLabel) { if (r.beside) this.besideRows(r.beside); else this.bubble(r.label, false, r.focus ?? this.sel); }
    // a round trip shows as ↺n on the step in the tree; no words needed
    if (!out.back && out.again && !r.auto) this.say('Same as a step you already took, so you are back on it (the tree keeps one of each).');
    if (relOf(r.eq) === '≟' && isProved(r.eq)) { setTimeout(() => sound.solved(), 140); this.say('Both sides match. Proved ∎'); $('stage').classList.add('solved'); setTimeout(() => $('stage').classList.remove('solved'), 900); this.save(); return true; }
    if (answer) this.say(answer);
    // crossed out: a beat to see the strokes, then what was crossed out goes (a step of its own)
    if (r.rule === 'cross out what cancels') { const at = this.eq; this.later(ms(560), () => { if (this.eq !== at) return; const d = dropStruck(this.eq); if (d && !isErr(d)) this.apply(d, 1.2); }); }
    if (bad) { this.say(bad, true); this.renderRail(); }
    else if (now && now !== wasSolved) { setTimeout(() => sound.solved(), 140); this.say(`Solved for ${now}.`); $('stage').classList.add('solved'); setTimeout(() => $('stage').classList.remove('solved'), 900); }
    if (r.conditions?.length) this.say(`Noted on the left: ${r.conditions.join(', ')}.`);
    this.save();
    return true;
  }

  /** how far across the stage a piece is, −1 to 1 */
  private across(id: string | null): number {
    const r = id ? this.stage.box(id) : null, W = $('stage').clientWidth;
    return r && W ? Math.max(-1, Math.min(1, (2 * (r.x + r.w / 2)) / W - 1)) : 0;
  }
  /** a step is heard as what it was: one piece going over, two becoming one, one going into several */
  private soundOf(r: Checked, pitch: number, from: number) {
    const { lay, ox } = this.setOut(this.eq), b = this.sel ? lay.boxes.get(this.sel) : undefined, W = $('stage').clientWidth;
    const to = b && W ? Math.max(-1, Math.min(1, (2 * (ox + b.x + b.w / 2)) / W - 1)) : from;
    const was = new Set(this.stage.layout?.glyphs.map(g => g.key)), copies = lay.glyphs.filter(g => g.from && !was.has(g.key) && was.has(g.from)).length;
    sound.move(pitch, { from, to, joined: r.hints.absorbs.size > 0, spread: copies ? copies + 1 : 0 });
  }

  /** where the aim is, child by child from the top (a run of neighbours taken together: its ends) */
  private aimNow(): Aim | null {
    const G = this.grouped;
    if (G && G.id === this.sel) {
      const a = pathOf(G.base, G.anchor), b = pathOf(G.base, G.head);
      if (!a || !b || a.length !== b.length) return null;
      const [i, j] = [a[a.length - 1], b[b.length - 1]].sort((x, y) => x - y);
      return { path: [...a.slice(0, -1), i], to: j };
    }
    const path = this.sel && this.sel !== 'eq' ? pathOf(this.eq, this.sel) : null;
    return path?.length ? { path } : null;
  }

  /** run something after a beat; any key press runs it immediately instead */
  later(ms: number, run: () => void) {
    const item = { timer: 0, run };
    item.timer = window.setTimeout(() => { this.pending = this.pending.filter(p => p !== item); run(); }, ms);
    this.pending.push(item);
  }

  flush() {
    while (this.pending.length) {
      const p = this.pending.shift()!;
      clearTimeout(p.timer);
      p.run();
    }
  }

  /** another line or workspace is coming: steps still waiting to play belonged to the old one */
  drop() { this.pending.forEach(p => clearTimeout(p.timer)); this.pending = []; }

  /** play several steps one after another, like a short animation */
  play(steps: Checked[], done?: () => void, gap = 420) {
    if (!steps.length) return;
    let i = 0;
    const next = () => {
      const s = steps[i++];
      // a tidy that changes nothing isn't a step
      if (!(s.auto && key(s.eq) === key(this.eq))) this.apply(s, 1.05 + 0.03 * i, { quietLabel: !!s.auto, midway: i < steps.length });
      if (i < steps.length) this.later(ms(s.auto ? 300 : gap), next);
      else if (done) this.later(ms(gap + 40), done);
    };
    next();
  }

  undo() {
    const from = this.at, was = this.slot, n = this.slots.length;
    this.fromHere(); this.hush();
    if (this.undoAway()) return;
    if (!sheet.undo(this)) { this.refuse('Nothing to undo. This is the original.'); return; }
    if (this.slots.length < n) return this.stepInto(() => sound.undo(), 'That equation is taken back. r brings it again.');
    if (was) this.restored(was);
    this.afterJump(this.slot === was ? this.played(this.at + 1, from, true) : { quick: true });
  }

  redo() {
    const from = this.at, was = this.slot, n = this.slots.length;
    if (!sheet.redo(this)) { this.refuse('Nothing to redo.'); return; }
    if (this.slots.length > n) return this.stepInto(() => sound.commit());
    if (was) this.restored(was);
    this.afterJump(this.slot === was ? this.played(from + 1, this.at, false) : { quick: true });
  }

  /** the moves of steps a..b played again (redo), or backwards (undo): what merged comes back
   *  out of what swallowed it, and what was copied in goes back where it came from */
  played(a: number, b: number, back: boolean): Transition {
    const steps = this.steps.slice(a, b + 1);
    return back ? this.travel(steps, []) : this.travel([], steps);
  }
  /** the way from one step to another: some moves taken back, then others made */
  travel(undone: Step[], made: Step[]): Transition {
    const tr: Transition = { quick: true, absorbs: new Map(), flights: [], emerge: new Map() };
    for (const { fx, back } of [...undone.map(s => ({ fx: s.fx, back: true })), ...made.map(s => ({ fx: s.fx, back: false }))]) {
      if (!fx) continue;
      for (const [x, y] of fx.absorbs) { if (back) tr.emerge!.set(x, y); else tr.absorbs!.set(x, y); }
      for (const f of fx.flights) {
        // a row operation undone: the amounts lift off the row again and go back into the one they came from
        if (f.at !== undefined) tr.flights!.push(back ? { ...f, back: true } : f);
        else if (back) tr.absorbs!.set(f.to, f.from); else tr.flights!.push(f);
      }
      if (fx.passes) tr.passes = back ? [fx.passes[1], fx.passes[0]] : fx.passes;
    }
    return tr;
  }

  afterJump(tr: Transition = { quick: true }) {
    if (this.sel && !find(this.eq, this.sel)) this.sel = null;
    sound.undo();
    this.renderAll(tr, true);
    this.save();
  }

  setMode(m: Mode) {
    this.mode = m;
    // typing over a definition may change it; anywhere else f(…) = … with f taken is an equation about f
    const own = m === 'write' && this.writing === 'edit' ? this.slot?.steps.find(st => relOf(st.eq) === 'def')?.eq.lhs : null;
    setRedefining(own?.k === 'call' ? own.name : null);
    document.body.dataset.mode = m;
    if (m !== 'labels') this.clearLabels();
  }

  select(id: string | null, quiet = false) {
    if (id === this.sel) return;
    if (this.grouped && id !== this.grouped.id) { this.grouped = null; this.renderMain(null); }
    this.sel = id; this.pushes = [];
    if (!quiet) sound.tick(id ? (findPath(this.eq, id)?.length ?? 1) - 1 : 0, this.across(id));
    this.renderSelection();
    this.renderHints();
    this.tour.check();
  }

  /* ---------------- simplification on offer ---------------- */

  spot: Spot | null = null;
  /** forms you said to keep (q): their marks stay off, here and in later steps, until q brings them back */
  kept = new Set<string>();

  /** mark what could simplify with dashed boxes and a small prompt; nothing changes until you press s */
  renderSpot() {
    const host = $('spots');
    host.replaceChildren();
    this.spot = this.mode === 'solve' && !this.peek && !this.preview && this.eq ? simplifySpot(this.eq, this.kept) : null;
    if (!this.spot) return;
    const boxes = this.spot.marks.map(id => this.stage.box(id)).filter((r): r is Rect => !!r);
    if (!boxes.length) { this.spot = null; return; }
    const S = this.stage.layout?.glyphs[0]?.s ?? 60;
    const p = Math.max(3, S * 0.06);
    for (const r of boxes) {
      const b = document.createElement('div');
      b.className = 'spot';
      Object.assign(b.style, { left: `${r.x - p}px`, top: `${r.y - p}px`, width: `${r.w + 2 * p}px`, height: `${r.h + 2 * p}px` });
      host.append(b);
    }
    const chip = document.createElement('button');
    chip.className = 'spot-chip';
    chip.innerHTML = '<kbd>s</kbd> simplify <span class="spot-keep"><kbd>q</kbd> keep</span>';
    chip.title = 'Simplify the marked part (s), or keep it as written (q)';
    const x = Math.min(...boxes.map(b => b.x)), x2 = Math.max(...boxes.map(b => b.x + b.w));
    chip.style.left = `${(x + x2) / 2}px`;
    // under the whole line: in the top of a fraction it would sit on the bottom
    chip.style.top = `${Math.max(...[this.stage.box('eq'), ...boxes].map(b => (b ? b.y + b.h : 0))) + p + 10}px`;
    chip.addEventListener('mousedown', e => { e.stopPropagation(); if ((e.target as HTMLElement).closest('.spot-keep')) this.keepForm(); else this.simplifyKey(true); });
    host.append(chip);
  }

  /** q: leave the marked piece as written; its marks stay off (q with none marked brings them all back) */
  keepForm() {
    if (this.spot) {
      const n = find(this.eq, this.spot.node);
      if (n) this.kept.add(key(n));
      sound.tick(0);
      this.renderSpot();
      return this.say(this.spot ? 'Kept as written. Another piece could simplify: q keeps that one too.' : 'Kept as written. s on it still simplifies it; q again brings the marks back.');
    }
    if (this.kept.size) { this.kept.clear(); this.renderSpot(); return this.say('Simplify marks are back.'); }
    this.refuse('Nothing is marked to simplify.');
  }

  /** s: simplify what is aimed if it can, otherwise take the offered simplification */
  simplifyKey(offered = false) {
    if (!offered && (this.sel || isSetEq(this.eq))) {
      const r = applyMove('simplify', this.eq, this.sel);
      if (!isErr(r)) return this.apply(r, 1.2);
      // nothing to tidy in the piece itself: what the dashed box offers, else what holds it, a level at a time, then the line
      if (this.spot) return this.apply(this.spot.move, 1.2);
      const path = (this.sel && this.sel !== 'eq' && findPath(this.eq, this.sel)) || [];
      for (const id of [...path.slice(1, -1).reverse().map(n => n.id), 'eq']) {
        const q = applyMove('simplify', this.eq, id);
        if (!isErr(q)) return this.apply(q, 1.2);
      }
    }
    if (this.spot) return this.apply(this.spot.move, 1.2);
    const forms = formsFor(this.eq, this.sel), shorter = forms.find(f => pieces(f.eq) < pieces(this.eq));
    // calculus left: the key that goes on with it, or what stands in its way (0/0: factor and cancel, or L'Hôpital)
    const on = shorter || !hasCalc(this.eq) ? null : shiftVertical(this.eq, null, -1), as = on && opensAs(this.eq, null);
    const calculus = on && (!isErr(on) ? `The algebra is done. Shift + ↑ goes on${as ? `: ${as}` : ''}.` : nextSign(this.eq) ? on.error : 'The algebra is done. What is left is calculus: hold C.');
    this.refuse(unlike(this.eq) ?? (shorter ? `Shorter under Tab: ${shorter.name}.` : calculus || (forms.length ? 'Nothing left to simplify. Other forms (factored, divided out…) are under Tab.' : 'Already as simple as it gets.')));
  }

  /* ---------------- the system of equations ---------------- */

  switchTo(i: number) {
    if (i === this.cur || !this.slots[i]) return;
    if (this.mode === 'write') this.cancelEdit();
    const host = $('stage').getBoundingClientRect(), to = { slot: this.slots[i], id: visibleAt(this.slots[i]) }, from = this.cardOf(to);
    const eqBox = this.stage.box('eq');
    const old = this.cur;
    // looked at already (the pointer rests on it): it is there
    const there = this.looking?.slot === to.slot && this.looking.id === to.id;
    this.cur = i;
    // a message about the equation you left ("Equation 2. …") doesn't hold for this one
    this.message = null;
    sound.tick(1);
    if (!there) this.stage.clear();
    this.renderAll(there ? { quick: true } : null);
    if (!there) this.growFrom(to, from);
    // and the equation you left shrinks into its step in the tree
    const card = this.slots[old] ? this.tree.elOf(old, visibleAt(this.slots[old]))?.querySelector<HTMLElement>('.mini') : null;
    if (card && eqBox && !there) {
      const c = card.getBoundingClientRect(), k = eqBox.w / c.width;
      card.animate([{ transform: `translate(${host.left + eqBox.x - c.left}px, ${host.top + eqBox.y - c.top}px) scale(${k})`, transformOrigin: '0 0', opacity: 0.3 }, { transform: 'none', transformOrigin: '0 0', opacity: 1 }], { duration: ms(340), easing: SMOOTH });
    }
    this.save();
  }

  /** another equation takes the stage, out of its step in the tree */
  private stepInto(ring: () => void, says?: string) {
    const to = { slot: this.slot!, id: visibleAt(this.slot!) }, from = this.cardOf(to);
    this.message = null; this.sel = null;
    ring();
    this.stage.clear();
    this.renderAll(null);
    this.growFrom(to, from);
    this.save();
    if (says) this.say(says);
  }
  /** where a step stands in the tree */
  private cardOf(s: { slot: Slot; id: string }) { return this.tree.elOf(this.slots.indexOf(s.slot), s.id)?.querySelector<HTMLElement>('.mini')?.getBoundingClientRect(); }
  /** the line just drawn grows out of its step in the tree: every glyph from where it sat in it */
  growFrom(s: { slot: Slot; id: string }, from = this.cardOf(s)) {
    const host = $('stage').getBoundingClientRect(), to = this.stage.box('eq');
    if (!from?.width || !to) return this.entrance();
    const k = from.width / to.w;
    $('stage').querySelectorAll<HTMLElement>('.g').forEach(el => {
      // (an svg glyph, like ∫ or a bracket, has no offsetLeft)
      const r = el.getBoundingClientRect(), gx = r.left - host.left, gy = r.top - host.top;
      const sx = from.left - host.left + (gx - to.x) * k, sy = from.top - host.top + (gy - to.y) * k;
      el.animate([{ transform: `translate(${sx - gx}px, ${sy - gy}px) scale(${k})`, opacity: 0.6 }, { transform: 'none' }], { duration: ms(340), easing: SMOOTH });
    });
  }

  removeCurrent() {
    if (this.slots.length < 2) { this.refuse('This is the only equation. Press i to type over it instead.'); return; }
    if (performance.now() - this.deleteArmed > 1600) {
      this.deleteArmed = performance.now();
      this.bubble(`Press Delete again to remove equation ${this.cur + 1}`, true, 'eq');
      sound.refuse();
      return;
    }
    this.deleteArmed = 0;
    sheet.removeCurrent(this);
    sound.undo();
    this.stage.clear();
    this.renderAll(null);
    this.entrance();
    this.save();
  }

  /* ---------------- aiming ---------------- */

  visibleKids(n: Node): Node[] {
    let ks = children(n);
    if (n.k === 'mul' && ks[0]?.k === 'num' && Math.abs(ks[0].v) === 1 && ks.length > 1) ks = ks.slice(1);
    return ks.filter(k => this.stage.box(k.id));
  }

  sameBox(a: string, b: string) {
    const r1 = this.stage.box(a), r2 = this.stage.box(b);
    return !!r1 && !!r2 && Math.abs(r1.x - r2.x) < 0.5 && Math.abs(r1.w - r2.w) < 0.5 && Math.abs(r1.y - r2.y) < 0.5 && Math.abs(r1.h - r2.h) < 0.5;
  }

  /** what the arrow keys see: the drawn tree */
  get nav(): NavView {
    return { root: this.eq, kids: n => this.visibleKids(n), same: (a, b) => this.sameBox(a, b), memory: this.memory };
  }

  grow() { this.select(nav.up(this.nav, this.sel)); }
  /** the piece around this one, whatever shape it is in (a second click on the same spot) */
  outward() { this.select(nav.out(this.nav, this.sel)); }

  /** at an edge nothing happens: it isn't a mistake */
  shrink() { const id = nav.down(this.nav, this.sel); if (id) this.select(id); }

  /** pick the run of neighbours from anchor to head (one sum or product) */
  selectRange(anchor: string, head: string, quiet = false) {
    const base = this.base;
    const g = group(base, [anchor, head]);
    if ('error' in g) return this.refuse(g.error);
    if (g.eq === base) { this.grouped = null; return this.select(g.id, quiet); }
    this.grouped = { base, eq: g.eq, id: g.id, anchor, head };
    this.sel = null;
    this.renderMain(null);
    this.select(g.id, quiet);
  }

  /** Alt + ← →: the equation to the left / right on the sheet */
  stepEquation(d: -1 | 1) {
    if (this.slots.length < 2) return this.refuse('Only one equation. Press n to add another.');
    const j = this.cur + d;
    if (j < 0 || j >= this.slots.length) return; // already the first or last
    this.switchTo(j);
  }

  /** which sides a highlight could still grow toward (Ctrl + ← →) */
  growable(id: string): { l: boolean; r: boolean } {
    const g = this.grouped && id === this.grouped.id ? this.grouped : null;
    const first = g ? g.anchor : id;
    const path = findPath(this.base, first);
    const parent = path && path.length > 2 ? path[path.length - 2] : null;
    if (!parent || (parent.k !== 'add' && parent.k !== 'mul')) return { l: false, r: false };
    const sibs = this.visibleKids(parent);
    const ends = (g ? [g.anchor, g.head] : [id]).map(x => sibs.findIndex(k => k.id === x));
    if (ends.some(i => i < 0)) return { l: false, r: false };
    return { l: Math.min(...ends) > 0, r: Math.max(...ends) < sibs.length - 1 };
  }

  /** Ctrl + ← →: add the next neighbour on that side to the highlight */
  growEdge(dir: -1 | 1) {
    if (!this.sel || this.sel === 'eq') return this.sideways(dir);
    const g = this.grouped && this.sel === this.grouped.id ? this.grouped : null;
    const first = g ? g.anchor : this.sel;
    const path = findPath(this.base, first);
    const parent = path && path.length > 2 ? path[path.length - 2] : null;
    if (!parent || (parent.k !== 'add' && parent.k !== 'mul')) return this.refuse('Ctrl + arrows grow a highlight over neighbouring terms of a sum, or factors of a product.');
    const sibs = this.visibleKids(parent);
    const ends = (g ? [g.anchor, g.head] : [this.sel]).map(id => sibs.findIndex(k => k.id === id));
    let lo = Math.min(...ends), hi = Math.max(...ends);
    if (dir < 0) lo--; else hi++;
    if (lo < 0 || hi >= sibs.length) return; // the end of the sum: nothing to add, and not a mistake
    sound.tick(2 + (hi - lo));
    this.selectRange(sibs[lo].id, sibs[hi].id);
    $('sel').querySelector('.sf')?.animate([{ boxShadow: `${dir < 0 ? '-6px' : '6px'} 0 0 -1px var(--sel)` }, { boxShadow: '0 0 0 0 transparent' }], { duration: ms(260), easing: 'ease-out' });
  }

  /** e: solve. Aimed at a variable (or only one variable): straight to the answer; otherwise pick one */
  /** the one rate (dy/dt) left in an equation of values at an instant, the only unknown in it */
  instantRate(): string | null {
    if (this.slot?.steps[0].rule !== 'put in a value' || relOf(this.eq) !== '=') return null;
    const rates = ratesIn(this.eq);
    return rates.length === 1 && symbols(this.eq).every(isDiff) ? rates[0] : null;
  }

  solveKey() {
    if (this.solveMatrix() || this.solveSetKey()) return;
    // calculus to work out, or a u to put back
    if (hasCalc(this.eq) || Object.keys(this.substitutions()).some(u => symbols(this.eq).includes(u))) return this.finishCalculus();
    if (relOf(this.eq) === '=' && (isVector(this.eq.lhs) || isVector(this.eq.rhs))) return this.splitComponents();
    // at one instant (values put in with p), a rate is a number to find, not a function to solve for
    const inst = this.instantRate();
    if (inst) return this.solveFor(inst);
    if (odeKind(asPrime(this.eq), slopeVar(this.eq)) || hasDifferentials(this.eq)) return this.solveOde();
    if (relOf(this.eq) === 'expr') {
      // nothing to solve in a lone expression: sines at fractions of a turn and roots inside roots have a value, and anything
      // else e tidies as far as it goes
      const exact = exactSteps(this.eq, this.sel);
      if (exact) { this.flush(); return this.play(exact); }
      const f = formsFor(this.eq, null).find(x => x.name === 'simplified' || x.name === 'expanded');
      if (f) { this.flush(); return this.apply(f, 1.15); }
      return this.refuse('An expression has nothing to solve, and this one is already tidy. Tab shows its other forms.');
    }
    const vars = unknowns(this.eq);
    const aimed = this.sel && this.sel !== 'eq' ? find(this.eq, this.sel) : null;
    const v = aimed?.k === 'sym' && symbols(this.eq).includes(aimed.name) ? aimed.name : vars.length === 1 ? vars[0] : null;
    if (v) return this.solveFor(v);
    if (!vars.length) {
      // 2 = 3 has nothing to solve, but it can still be judged
      const a = evaluate(this.eq.lhs, {}), b = evaluate(this.eq.rhs, {}), r = relOf(this.eq), d = a - b, tol = 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
      const holds = r === '=' ? Math.abs(d) < tol : r === '<' ? d < -tol : r === '>' ? d > tol : r === '≤' ? d < tol : r === '≥' ? d > -tol : null;
      return this.refuse(holds === null || !isFinite(d) ? 'No letter to solve for.' : `No letter to solve for, and ${toText(this.eq)} is ${holds ? 'true' : 'false'}.`);
    }
    this.openHub(true);
    this.askVar();
  }

  /** Mouse box: whatever the box touches is picked, as a run of neighbours when it can be */
  boxSelect(x0: number, y0: number, x1: number, y1: number, quiet: boolean) {
    const [l, r, t, b] = [Math.min(x0, x1), Math.max(x0, x1), Math.min(y0, y1), Math.max(y0, y1)];
    const base = this.base;
    const hit: string[] = [];
    walk(base, n => {
      // only the smallest pieces count; what they share decides the pick. Otherwise a box
      // over most of a side would cover the side's own box and take all of it.
      if (n.k === 'eq' || children(n).length) return;
      const q = this.stage.box(n.id);
      if (!q) return;
      // mostly inside the box counts
      const ov = Math.max(0, Math.min(r, q.x + q.w) - Math.max(l, q.x)) * Math.max(0, Math.min(b, q.y + q.h) - Math.max(t, q.y));
      if (ov >= 0.6 * q.w * q.h) hit.push(n.id);
    });
    if (!hit.length) return this.select(null, quiet);
    const paths = hit.map(id => findPath(base, id)!);
    let depth = 0;
    while (paths.every(p => p.length > depth + 1 && p[depth + 1] === paths[0][depth + 1])) depth++;
    const lca = paths[0][depth];
    if (lca.k === 'eq') return this.select('eq', quiet);
    if (lca.k !== 'add' && lca.k !== 'mul') return this.select(lca.id, quiet);
    const kids = this.visibleKids(lca);
    const touched = kids.filter(k => paths.some(p => p[depth + 1] === k));
    if (paths.some(p => p.length === depth + 1) || touched.length === kids.length) return this.select(lca.id, quiet);
    this.selectRange(touched[0].id, touched[touched.length - 1].id, quiet);
  }

  pointerDown(e: MouseEvent) {
    if (e.button !== 0) return;
    const host = $('stage').getBoundingClientRect();
    this.drag = { x: e.clientX - host.left, y: e.clientY - host.top, on: false };
    // the aimed piece itself is picked up; anywhere else draws a box around pieces
    if (this.overAim(this.drag.x, this.drag.y)) { const at = this.drag; this.drag = null; return this.grab(e, () => this.pickUp(at.x, at.y), () => this.click(e)); }
    const box = $('marquee');
    const move = (m: MouseEvent) => {
      const d = this.drag;
      if (!d) return;
      const x = m.clientX - host.left, y = m.clientY - host.top;
      if (!d.on && Math.hypot(x - d.x, y - d.y) < 5) return;
      if (!d.on) { d.on = true; this.closeModes(); box.hidden = false; }
      Object.assign(box.style, { left: `${Math.min(x, d.x)}px`, top: `${Math.min(y, d.y)}px`, width: `${Math.abs(x - d.x)}px`, height: `${Math.abs(y - d.y)}px` });
      this.boxSelect(d.x, d.y, x, y, true);
    };
    const up = (u: MouseEvent) => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      const d = this.drag;
      this.drag = null;
      box.hidden = true;
      if (!d) return;
      if (!d.on) return this.click(e);
      sound.tick(2);
      this.renderHints();
      void u;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  }

  closeModes() {
    if (this.mode === 'write') this.cancelEdit();
    if (this.mode === 'op') this.closeOp();
    if (this.mode === 'in') this.closeWriteIn();
    if (this.mode === 'carry') this.putDown(true);
    if (this.mode === 'hub') this.closeHub(true);
    if (this.mode === 'fnpal' || this.mode === 'fnask') this.closePal(true);
    if (this.mode === 'find') this.finder.close();
    if (this.mode === 'walk') this.leaveGraph(true);
    if (this.mode !== 'solve') this.setMode('solve');
  }

  sideways(dir: -1 | 1) { const id = nav.side(this.nav, this.sel, dir); if (id) this.select(id); }

  toggleSide() { this.select(nav.flip(this.nav, this.sel, n => this.dive(n))); }

  dive(n: Node): Node {
    let cur = n;
    while (!this.stage.box(cur.id)) { const k = children(cur)[0]; if (!k) break; cur = k; }
    return cur;
  }

  showLabels() {
    const eq = this.eq;
    const nodes: { id: string; r: Rect; outer: boolean }[] = [];
    const seen = new Set<string>();
    const visit = (n: Node, parent: Node | null) => {
      const r = this.stage.box(n.id);
      const kids = this.visibleKids(n);
      if (r && parent && !(parent.k === 'eq' && n.k === 'add')) {
        const sig = [r.x, r.y, r.w, r.h].map(Math.round).join(',');
        const outer = parent.k === 'eq' || parent.k === 'add';
        if (!seen.has(sig)) { seen.add(sig); nodes.push({ id: n.id, r, outer }); }
      }
      kids.forEach(k => visit(k, n));
    };
    visit(eq, null);
    nodes.sort((a, b) => (a.outer === b.outer ? a.r.x - b.r.x : a.outer ? -1 : 1));
    const codes = nodes.length <= LABEL_CHARS.length
      ? [...LABEL_CHARS].slice(0, nodes.length)
      : nodes.map((_, i) => LABEL_CHARS[Math.floor(i / 9) % 26] + 'asdfghjkl'[i % 9]);
    const host = $('labels');
    host.replaceChildren();
    this.labels.clear();
    nodes.forEach((n, i) => {
      const k = document.createElement('kbd');
      k.className = 'label ' + (n.outer ? 'above' : 'below');
      k.textContent = codes[i];
      k.style.left = `${n.r.x + n.r.w / 2}px`;
      k.style.top = `${n.outer ? n.r.y - 6 : n.r.y + n.r.h + 6}px`;
      k.style.animationDelay = `${i * 10}ms`;
      host.append(k);
      this.labels.set(codes[i], n.id);
    });
    this.typed = '';
    this.setMode('labels');
    sound.labels();
    this.renderHints();
  }

  clearLabels() { $('labels').replaceChildren(); this.labels.clear(); this.typed = ''; }

  labelKey(ch: string) {
    this.typed += ch;
    const hit = this.labels.get(this.typed);
    if (hit) { this.setMode('solve'); this.select(hit); this.renderHints(); return; }
    const partial = [...this.labels.keys()].filter(k => k.startsWith(this.typed));
    if (!partial.length) { this.setMode('solve'); this.refuse('No target with that letter.'); return; }
    $('labels').querySelectorAll('kbd').forEach(k => k.classList.toggle('dim', !k.textContent!.startsWith(this.typed)));
  }

  /* ---------------- writing ---------------- */

  edit(blank: boolean) {
    const input = field('input');
    this.writing = blank ? 'new' : 'edit';
    this.setMode('write');
    this.sel = null;
    this.message = null;
    input.setLatex(blank ? '' : toLatex(this.eq));
    input.placeholder = blank && this.slots.length ? `Equation ${this.slots.length + 1}, like x - y = 1` : 'Type an equation, like x^2 + 5x + 6 = 0';
    input.focus();
    input.select();
    $('input-error').textContent = '';
    this.renderAll(null);
  }

  /** a digit pressed on the stage: an equation typed without opening the box first. It is a new one,
   *  except over the sample you start with, which nobody wrote */
  typeFrom(digit: string) {
    this.edit(!(this.slots.length === 1 && this.steps.length === 1 && toText(this.eq) === SAMPLE));
    field('input').typeText(digit);
    this.onType();
  }

  cancelEdit() {
    if (!this.slots.length) return;
    this.preview = null;
    this.writing = 'edit';
    field('input').blur();
    this.setMode('solve');
    this.renderAll(null);
  }

  onType() {
    const src = field('input').value;
    clearTimeout(this.typingTimer);
    const err = $('input-error');
    err.textContent = '';
    const got = livePreview(src);
    $('stage').classList.toggle('preview', !!got && got.partial);
    const kind = got && got.eq.lhs.k === 'mat' && relOf(got.eq) === 'expr' ? (got.eq.lhs.bar ? 'system' : 'matrix') : got ? ({ '=': 'equation', 'expr': 'expression', 'def': 'function', '≟': 'proof' } as Record<string, string>)[relOf(got.eq)] ?? 'inequality' : '';
    // ≠, floor, a second inequality: more typing won't fix these, so say so now, not after a pause
    let sure = '';
    if (!got || got.partial) try { parseEquation(src, true); } catch (e) { if (e instanceof ParseError && e.sure) sure = e.message; }
    err.textContent = sure;
    $('input-state').innerHTML = !got || sure ? '' : got.partial ? '<span class="wip">keep going…</span>' : `<span class="ok">✓ ${kind}</span><kbd>Enter</kbd>`;
    if (!got) {
      // nothing readable yet: keep what was there, explain only if you stop typing
      if (src.trim()) this.typingTimer = window.setTimeout(() => { try { parseEquation(src, true); } catch (e) { err.textContent = (e as Error).message; } }, 900);
      return;
    }
    this.preview = got.eq;
    this.renderMain(null);
    // a □ still to fill isn't a variable: keep the last graph until it is
    // and graph it once you pause: a ∫ or Σ half typed can cost a lot to draw, every key
    clearTimeout(this.graphTimer);
    if (!symbols(got.eq).includes('□')) { const g = got.eq; this.graphTimer = window.setTimeout(() => { if (this.preview === g) this.graph.draw(g, false); }, 260); }
    this.renderRail();
    if (got.partial) this.typingTimer = window.setTimeout(() => { try { parseEquation(src, true); } catch (e) { err.textContent = (e as Error).message; } }, 1400);
  }

  /* ---------------- pop-ups and theme ---------------- */

  /** a menu or box beside the equation, never on it: above if it fits, else below, else on the
   *  roomier side with its height capped there (it scrolls), so the math always stays in view */
  place(host: HTMLElement): void {
    this.hushBubble();
    host.style.maxHeight = '';
    host.style.overflowY = '';
    $('stage').classList.remove('over');
    const piece = this.sel && this.sel !== 'eq' ? this.stage.box(this.sel) : null;
    const whole = this.stage.box('eq') ?? piece;
    const W = $('stage').clientWidth, H = $('stage').clientHeight;
    const hw = host.offsetWidth, hh = host.offsetHeight;
    // what is said under the line (both answers: …) is part of the maths a menu keeps clear of
    const ans = $('answer'), low = whole ? Math.max(whole.y + whole.h, ans.hidden ? 0 : ans.offsetTop + ans.offsetHeight) : 0;
    const cx = (piece ?? whole) ? (piece ?? whole)!.x + (piece ?? whole)!.w / 2 : W / 2;
    const x = Math.max(12, Math.min(W - hw - 12, cx - hw / 2));
    let y = 40;
    if (whole) {
      const gap = 18, edge = 8;
      const top = whole.y - gap - edge, bottom = H - low - gap - edge;
      // a tall line (a matrix) in a short stage: the menu may reach up over the tree of past steps
      const over = $('tree').hidden ? 0 : $('tree').offsetHeight;
      const glide = !this.room && Math.min(top, bottom) > 0;
      if (hh <= top) y = whole.y - gap - hh;
      else if (hh <= bottom) y = low + gap;
      else if (glide && (hh <= top + bottom || hh > top + over)) {
        // no room either side: the equation glides toward the far edge to make some, then try again
        this.room = top >= bottom || hh > top + bottom ? bottom : -top;
        this.renderMain({ quick: true });
        return this.place(host);
      } else if (hh <= top + over) {
        $('stage').classList.add('over');
        y = whole.y - gap - hh;
      } else if (!host.classList.contains('tight')) {
        // still no room: the menu draws itself tighter and tries again
        host.classList.add('tight');
        return this.place(host);
      } else {
        // still none: as tall as the bigger side allows, and it scrolls
        const up = top + over, room = Math.max(up, bottom, 88);
        host.style.maxHeight = `${room}px`;
        host.style.overflowY = 'auto';
        $('stage').classList.toggle('over', up >= bottom && room > top);
        y = up >= bottom ? whole.y - gap - Math.min(hh, room) : low + gap;
      }
    }
    host.style.left = `${x}px`;
    host.style.top = `${y}px`;
  }

  /** a menu closed: the equation glides back, unless something else has drawn it since */
  giveBackRoom() {
    if (!this.room) return;
    this.room = 0;
    const n = this.renders;
    requestAnimationFrame(() => { if (this.renders === n) this.renderMain({ quick: true }); });
  }

  /** the move's name on the stage and the piece it stands over: when the stage makes room, it goes along */
  private saying: { el: HTMLElement; id: string | null; w: number } | null = null;
  private holdBubble() {
    const b = this.saying;
    if (!b) return;
    if (!b.el.isConnected) { this.saying = null; return; }
    const r = (b.id ? this.stage.box(b.id) : null) ?? this.stage.box('eq');
    if (!r) return;
    const W = $('stage').clientWidth, half = 12 + b.w / 2;
    const x = Math.max(half, Math.min(W - half, r.x + r.w / 2)), clear = this.stage.topOver(x - half, x + half, r.y);
    b.el.style.left = `${x}px`;
    // over the line, never on it: a bound under a Σ has the Σ above it
    b.el.style.top = `${(clear > 44 ? clear : r.y) - 14}px`;
  }

  /** the name of the last move makes way for a menu or a box that opens where it stands */
  private hushBubble() {
    $('stage').querySelectorAll<HTMLElement>('.bubble').forEach(b => { b.animate([{ transform: 'translate(-50%, -100%)' }, { opacity: 0, transform: 'translate(-50%, -80%) scale(.92)' }], { duration: 120, easing: SMOOTH, fill: 'forwards' }).onfinish = () => b.remove(); });
  }

  bubble(text: string, bad: boolean, id: string | null = this.sel) {
    if (!this.stage.box('eq')) return;
    // one move name at a time: a quick run of moves replaces the last name instead of piling up
    $('stage').querySelectorAll('.bubble').forEach(x => x.remove());
    const b = document.createElement('div');
    b.className = 'bubble' + (bad ? ' bad' : '');
    b.append(mathLabel(text, 13));
    this.saying = { el: b, id, w: 0 };
    $('stage').append(b);
    this.holdBubble();
    const life = bad ? 2600 : 1100;
    b.animate([{ opacity: 0, transform: 'translate(-50%, -80%) scale(.92)' }, { opacity: 1, transform: 'translate(-50%, -100%)' }], { duration: 160, easing: SMOOTH, fill: 'both' });
    // kept inside the stage, measured next frame: reading its width now would lay out the whole
    // page in the middle of the key press, before the rest of the press has changed it
    requestAnimationFrame(() => { if (this.saying?.el === b) { this.saying.w = b.offsetWidth; this.holdBubble(); } });
    setTimeout(() => {
      const a = b.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, -130%)' }], { duration: 260, fill: 'forwards' });
      a.onfinish = () => b.remove();
    }, life);
  }

  toggleTheme() {
    setPref('theme', isDark() ? 'light' : 'dark');
    sound.tick(2);
  }

  themeLabel() {
    $('theme').querySelector('span')!.textContent = isDark() ? 'Light mode' : 'Dark mode';
  }

  toggleFlash() {
    setPref('speed', prefs.speed === 'flash' ? 'standard' : 'flash');
    sound.tick(prefs.speed === 'flash' ? 4 : 0);
    this.say(prefs.speed === 'flash' ? 'Flash speed: every animation runs about three times faster.' : 'Standard speed.');
  }

  flashLabel() {
    const on = prefs.speed === 'flash';
    $('flash').classList.toggle('on', on);
    $('flash').setAttribute('aria-pressed', String(on));
  }

  /** a setting changed (from the settings panel or a shortcut): show it everywhere */
  prefsChanged(k: string) {
    if (k === 'theme') { applyTheme(); this.themeLabel(); }
    if (k === 'accent') applyAccent();
    if (k === 'look') applyLook();
    if (k === 'speed' || k === 'tempo') { applySpeed(); this.flashLabel(); }
    if (k === 'graphAt') applyPanels();
    if (k === 'muted') { $('sound').classList.toggle('off', prefs.muted); $('sound').setAttribute('aria-pressed', String(!prefs.muted)); }
    if (['theme', 'look', 'size', 'hints', 'accent'].includes(k) && this.shown) { this.stage.clear(); this.renderAll(null); }
  }
}

/** the first and last pieces of a group that ungroup() will melt into the sum or product around it */
function runOf(e: Eq, id: string | null): [string, string] | null {
  const path = id ? findPath(e, id) : null;
  if (!path || path.length < 3) return null;
  const n = path[path.length - 1], parent = path[path.length - 2];
  if (!((n.k === 'add' && parent.k === 'add') || (n.k === 'mul' && parent.k === 'mul'))) return null;
  const ks = children(n);
  return ks.length > 1 ? [ks[0].id, ks[ks.length - 1].id] : null;
}

/** the methods that live in their own files */
type Part<M> = { [K in keyof M]: M[K] };
export interface App extends Part<typeof opsPart>, Part<typeof hubPart>, Part<typeof fnpalPart>, Part<typeof solvingPart>, Part<typeof keysPart>, Part<typeof persistPart>, Part<typeof calcPart>, Part<typeof signsPart>, Part<typeof integralPart>, Part<typeof generalPart>, Part<typeof replayPart>, Part<typeof matrixPart>, Part<typeof vectorPart>, Part<typeof setPart>, Part<typeof graphPart>, Part<typeof givensPart>, Part<typeof againPart>, Part<typeof writeInPart>, Part<typeof carryPart>, Part<typeof pushPart> {}
for (const part of [opsPart, hubPart, fnpalPart, solvingPart, keysPart, persistPart, calcPart, signsPart, integralPart, generalPart, replayPart, matrixPart, vectorPart, setPart, graphPart, givensPart, againPart, writeInPart, carryPart, pushPart]) Object.assign(App.prototype, part);

/** what a solved line's letter equals, as a number: NaN with letters in it, or no finite value. Worked out once */
const amounts = new Map<string, number>();
function amountOf(e: Eq): { side: Node; x: number } | null {
  const v = solvedFor(e);
  if (!v) return null;
  const side = e.lhs.k === 'sym' && e.lhs.name === v ? e.rhs : e.lhs, k = key(side) + '|' + defsSig.v;
  if (!amounts.has(k)) amounts.set(k, symbols(side).length ? NaN : evaluate(side, {}));
  return { side, x: amounts.get(k)! };
}
/** solved for a letter, but what it equals has no finite value (∫₀¹ dx/x, a limit that doesn't exist) */
const noValue = (e: Eq) => { const a = amountOf(e); return !!a && !symbols(a.side).length && !Number.isFinite(a.x); };
/** x = ln(5)/2 as a decimal, beside its letter: ≈ 0.804719. Null for a whole number, and for one with letters */
function decimalOf(e: Eq): string | null {
  const { side, x } = amountOf(e) ?? { side: null, x: NaN }, at = +x.toPrecision(6);
  return side && side.k !== 'num' && Number.isFinite(x) && !Number.isInteger(at) ? `${Math.abs(at - x) < 1e-12 * Math.abs(x) ? '=' : '≈'} ${String(at).replace('-', '−')}` : null;
}
