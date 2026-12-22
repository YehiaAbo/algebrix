// Drawing the work tree: a strip across the top of the board (every equation's current step on one
// line, the middle of long lines folded) and a big view you can pan and zoom. Steps glide to their
// new places; a new step is born from its arrow (the arrow draws, then the step unfurls from its tip).
import type { Eq } from '../engine/ast';
import { SMOOTH } from '../render/stage';
import { layout as mathLayout } from '../render/layout';
import { Stage } from '../render/stage';
import { Arrow, arrowPath, Edge, Item, LABEL_GAP, Layout, LayoutOpts, layoutTree, TNode, Tree } from './tree';
import { ms } from './prefs';
import { mathLabel } from './mathlabel';
import { ease } from '../render/stage';

export interface HeadInfo { tag: { text: string; cls: string } | null; offer: string; linked: boolean; focus: boolean }
export interface TreeViewOpts {
  size: number;
  strip: boolean;
  /** a step was clicked: go there */
  pick: (col: number, id: string | null) => void;
  /** the pointer rests on a step (null: it left): the stage shows it meanwhile */
  look?: (col: number, id: string | null) => void;
  /** the background (or a fold) was clicked */
  open?: (col?: number, id?: string) => void;
  /** a step is pressed: dragged from here it is a line in hand (ui/carry.ts) */
  take?: (col: number, eq: Eq, drawn: HTMLElement, e: MouseEvent) => void;
  /** the mark beside a step was clicked: its line goes onto the page, or off it */
  ink?: (col: number, id: string) => void;
}
/** whether the page shows a step's line, and whether it can be left out (the first and the last always show) */
export type Mark = 'on' | 'off' | 'stays';

const SVGNS = 'http://www.w3.org/2000/svg';
let viewN = 0;

interface Pos { x: number; y: number }
interface Shown { el: HTMLElement; x: number; y: number; w: number; h: number; born: number | null; gone: number | null }

export class TreeView {
  world: HTMLElement;
  svg: SVGSVGElement;
  layer: HTMLElement;
  headsEl: HTMLElement;
  /** a step's drawing never changes, so each is drawn once */
  private minis = new Map<string, { el: HTMLElement; w: number; h: number; eq: Eq; stage: Stage }>();
  private shown = new Map<string, Shown>();
  private paths = new Map<string, { p: SVGPathElement; t: HTMLElement | null }>();
  /** each step name drawn once, as maths, and measured */
  private names = new Map<string, { el: HTMLElement; w: number }>();
  lay: Layout | null = null;
  private cam = { x: 0, y: 0, z: 1 };
  private camFrom = { x: 0, y: 0, z: 1 };
  private camTo = { x: 0, y: 0, z: 1 };
  private t0 = 0;
  private raf = 0;
  private marker: string;
  private trees: Tree[] = [];

  constructor(public host: HTMLElement, public o: TreeViewOpts) {
    this.marker = `tree-ah-${viewN++}`;
    this.world = document.createElement('div');
    this.world.className = 'tree-world';
    this.svg = document.createElementNS(SVGNS, 'svg');
    this.svg.classList.add('tree-svg');
    this.svg.innerHTML = `<defs><marker id="${this.marker}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1.2 7 4 1 6.8" fill="none" stroke="context-stroke" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>`;
    this.layer = document.createElement('div');
    this.layer.className = 'tree-layer';
    this.world.append(this.svg, this.layer);
    this.headsEl = document.createElement('div');
    this.headsEl.className = 'tree-heads';
    host.append(this.world);
    // the strip keeps the numbers in a row along its top; the big view puts each over its equation
    (o.strip ? host : this.world).append(this.headsEl);
    if (o.look) this.watch(o.look);
  }

  /** the step under a moving pointer: it has to rest on the first for a moment (on its way across the tree
   *  it looks at nothing), then each one it passes follows at once. The tree moving under a still pointer
   *  is not a look, and neither is what comes under it right after a click */
  private watch(look: (col: number, id: string | null) => void) {
    let at: string | null = null, seen = false, timer = 0, x = 0, y = 0, still = { x: -99, y: -99 };
    const go = (el: HTMLElement | null, wait: number) => {
      const key = el?.dataset.key ?? null;
      if (key === at) return;
      at = key;
      clearTimeout(timer);
      timer = window.setTimeout(() => { seen = !!el; look(Number(el?.dataset.col ?? 0), el?.dataset.id ?? null); }, wait);
    };
    this.host.addEventListener('mousemove', e => {
      if (e.buttons || (e.clientX === x && e.clientY === y) || Math.hypot(e.clientX - still.x, e.clientY - still.y) < 6) return;
      x = e.clientX; y = e.clientY;
      const el = (e.target as HTMLElement).closest<HTMLElement>('.titem');
      go(el?.dataset.id ? el : null, el?.dataset.id ? (seen ? 0 : ms(140)) : ms(180));
    });
    this.host.addEventListener('mousedown', e => { still = { x: e.clientX, y: e.clientY }; clearTimeout(timer); at = null; seen = false; });
    this.host.addEventListener('mouseleave', () => { still = { x: -99, y: -99 }; go(null, ms(60)); });
  }

  /** the drawing of one step, made once; a step played again on another number changes in place */
  private mini(uid: string, n: TNode) {
    const k = `${uid}:${n.id}`;
    let m = this.minis.get(k);
    if (m?.eq === n.eq) return m;
    let lay = mathLayout(n.eq, this.o.size);
    const max = this.o.strip ? 260 : 420;
    if (lay.w > max) lay = mathLayout(n.eq, Math.max(9, this.o.size * max / lay.w));
    const el = m?.el ?? document.createElement('div'), stage = m?.stage ?? new Stage(el);
    el.classList.add('mini');
    el.style.width = `${lay.w}px`;
    el.style.height = `${lay.asc + lay.desc}px`;
    stage.show(lay, 0, 0, m ? { quick: true } : null);
    m = { el, w: lay.w, h: lay.asc + lay.desc, eq: n.eq, stage };
    this.minis.set(k, m);
    return m;
  }

  /** the pieces of each step (its id) that became what is aimed at now, lit where they stand */
  trace(uid: string, pieces: Map<string, string[]>) {
    for (const [k, m] of this.minis) {
      const ids = k.startsWith(`${uid}:`) ? pieces.get(k.slice(uid.length + 1)) : undefined, lit = new Set((ids ?? []).flatMap(id => m.stage.elements(id)));
      for (const el of m.el.children) el.classList.toggle('was', lit.has(el));
    }
  }

  /** the steps of each equation whose lines the page has */
  private marks = new Map<string, Map<string, Mark>>();
  mark(all: Map<string, Map<string, Mark>>) { this.marks = all; this.drawMarks(); }
  /** a dot beside each of them, down one margin: ink on the page, a ring where the line is left out */
  private drawMarks() {
    if (!this.lay) return;
    const edge = new Map<number, number>();
    for (const it of this.lay.items) if (it.live) edge.set(it.col, Math.min(edge.get(it.col) ?? Infinity, it.x - it.w / 2));
    for (const it of this.lay.items) {
      const el = this.shown.get(it.key)?.el, m = it.id ? this.marks.get(this.trees[it.col].uid)?.get(it.id) : undefined;
      let dot = el?.querySelector<HTMLElement>('.tink');
      if (!el || !m) { dot?.remove(); continue; }
      if (!dot) {
        dot = document.createElement('button');
        dot.tabIndex = -1;
        dot.addEventListener('mousedown', e => { e.stopPropagation(); e.preventDefault(); });
        dot.addEventListener('click', e => { e.stopPropagation(); this.o.ink?.(Number(el.dataset.col), el.dataset.id!); });
        el.append(dot);
        dot.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { duration: ms(240), easing: SMOOTH });
      }
      setAttr(dot, 'class', `tink ${m}`);
      dot.title = m === 'on' ? 'On the page: click to leave this line out' : m === 'off' ? 'Left out of the page: click to put this line there' : 'On the page';
      dot.style.left = `${edge.get(it.col)! - (it.x - it.w / 2) - 17}px`;
    }
  }

  /** a step's name beside its arrow. The strip has the short of it ("by parts"); the big view all of it ("by parts: u = ln x") */
  private name(E: Edge) {
    const text = (E.dir === '⇒' ? '⇒ ' : '') + (this.o.strip ? E.label.split(': ')[0] : E.label);
    let n = this.names.get(text);
    if (!n) {
      const el = document.createElement('span');
      el.className = 'tlabel';
      el.append(mathLabel(text, this.o.strip ? 11 : 12));
      this.layer.append(el);
      n = { el, w: el.offsetWidth };
      el.remove();
      this.names.set(text, n);
    }
    return n;
  }

  /** forget drawings of equations that are gone (a new workspace) */
  reset() {
    this.minis.clear();
    for (const s of this.shown.values()) s.el.remove();
    this.shown.clear();
    for (const p of this.paths.values()) { p.p.remove(); p.t?.remove(); }
    this.paths.clear();
    this.lay = null;
  }

  render(trees: Tree[], heads: HeadInfo[], focus: number, animate: boolean) {
    this.trees = trees;
    const W = this.host.clientWidth, H = this.host.clientHeight;
    const strip = this.o.strip;
    this.drawHeads(heads);
    const opts: LayoutOpts = strip
      ? { fold: true, rowGap: 22, colGap: 40, laneGap: 24, label: E => this.name(E).w, head: c => this.headRoom.get(trees[c].uid) ?? 0, strip: { height: H, top: STRIP_TOP, bottom: 10, focus } }
      : { fold: false, rowGap: 30, colGap: 64, laneGap: 32, label: E => this.name(E).w, head: c => this.headRoom.get(trees[c].uid) ?? 0 };
    const L = layoutTree(trees, (c, n) => this.mini(trees[c].uid, n), opts);
    this.lay = L;
    const now = performance.now();
    const fresh = !this.shown.size || !animate;
    // steps
    const keep = new Set<string>();
    for (const it of L.items) {
      keep.add(it.key);
      let s = this.shown.get(it.key);
      if (!s) {
        const el = document.createElement('div');
        el.className = 'titem';
        el.dataset.key = it.key;
        el.dataset.col = String(it.col);
        if (it.id) { el.append(this.mini(trees[it.col].uid, trees[it.col].nodes.get(it.id)!).el); el.dataset.id = it.id; }
        else el.innerHTML = `<span class="tfold">⋮ ${it.ids.length} steps</span>`;
        el.addEventListener('click', e => {
          e.stopPropagation();
          if (it.id) this.o.pick(Number(el.dataset.col), el.dataset.id!);
          else this.o.open?.(Number(el.dataset.col), it.ids[0]);
        });
        if (it.id && this.o.take) el.addEventListener('mousedown', e => { if (!e.button) this.o.take!(Number(el.dataset.col), this.trees[Number(el.dataset.col)].nodes.get(el.dataset.id!)!.eq, el.querySelector<HTMLElement>('.mini')!, e); });
        this.layer.append(el);
        // a new step is born where it belongs, out of the tip of its arrow
        s = { el, x: it.x, y: it.y, w: it.w, h: it.h, born: fresh ? null : now, gone: null };
        this.shown.set(it.key, s);
      }
      s.gone = null;
      s.el.dataset.col = String(it.col);
      s.el.classList.toggle('now', it.now);
      s.el.classList.toggle('here', it.now && it.col === focus);
      s.el.classList.toggle('live', it.live);
      s.el.classList.toggle('off', !it.live);
      s.el.classList.toggle('fold', !it.id);
      s.el.title = it.id ? `${it.label ? it.label + ' · ' : ''}${it.back ? `came back here ${it.back}× · ` : ''}click to go to this step` : `${it.ids.length} steps: click to see them all`;
      // a round trip (reorder and back) counts here instead of growing a branch
      let badge = s.el.querySelector<HTMLElement>('.tback');
      if (it.back && !badge) { badge = document.createElement('span'); badge.className = 'tback'; s.el.append(badge); }
      if (badge) { if (it.back) { const t = `↺${it.back}`; if (badge.textContent !== t) { badge.textContent = t; badge.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], { duration: ms(260), easing: 'cubic-bezier(.3,1.6,.5,1)' }); } } else badge.remove(); }
      s.el.style.width = `${it.w}px`;
      s.el.style.height = `${it.h}px`;
    }
    for (const [k, s] of this.shown) if (!keep.has(k) && s.gone === null) s.gone = now;
    this.drawMarks();
    // the camera
    if (strip) {
      // right: clear of the button that opens the tree big
      const f = L.heads[focus], pad = 24, right = 44;
      let x = Math.max(pad, Math.min(W - right - L.width, (W - L.width) / 2));
      if (L.width > W - pad - right && f) x = Math.min(pad, Math.max(W - right - L.width, W / 2 - f.x));
      this.camTo = { x, y: 0, z: 1 };
      // more to the left or the right than fits: it goes out softly there
      this.host.classList.toggle('more-l', x < 0);
      this.host.classList.toggle('more-r', x + L.width > W);
    }
    this.camFrom = { ...this.cam };
    if (fresh && strip) this.cam = { ...this.camTo };
    this.placeHeads(L);
    this.t0 = now;
    this.from = new Map([...this.shown].map(([k, s]) => [k, { x: s.x, y: s.y }]));
    cancelAnimationFrame(this.raf);
    this.frame(now);
  }

  private from = new Map<string, Pos>();

  /** the widest each equation's head has been: its column keeps that room, so aiming never shifts the tree */
  private headRoom = new Map<string, number>();
  private drawHeads(heads: HeadInfo[]) {
    this.headsEl.innerHTML = this.trees.map((_, c) => {
      const hi = heads[c];
      return `<button class="thead${hi?.focus ? ' on' : ''}${hi?.linked ? ' linked' : ''}" data-col="${c}" title="Equation ${c + 1}: press ${c + 1} to work on it"><kbd>${c + 1}</kbd>${hi?.tag ? `<span class="ttag ${hi.tag.cls}">${hi.tag.text}</span>` : ''}${hi?.offer ? `<span class="toffer">${hi.offer}</span>` : ''}</button>`;
    }).join('');
    this.headsEl.querySelectorAll<HTMLElement>('.thead').forEach((b, c) => {
      const { uid } = this.trees[c];
      this.headRoom.set(uid, Math.max(this.headRoom.get(uid) ?? 0, Math.min(180, b.offsetWidth)));
      b.addEventListener('click', e => { e.stopPropagation(); this.o.pick(Number(b.dataset.col), null); });
    });
  }
  private placeHeads(L: Layout) {
    this.headsEl.querySelectorAll<HTMLElement>('.thead').forEach((b, c) => {
      b.style.left = `${L.heads[c].x}px`;
      if (!this.o.strip) b.style.top = `${L.heads[c].y - 30}px`;
    });
    // heads never overlap: where two would touch, the offers go first, then the tags (the title keeps them)
    const bs = [...this.headsEl.querySelectorAll<HTMLElement>('.thead')];
    const touch = (i: number) => (this.o.strip || Math.abs(L.heads[i].y - L.heads[i - 1].y) < 20) &&
      L.heads[i - 1].x + bs[i - 1].offsetWidth / 2 + 6 > L.heads[i].x - bs[i].offsetWidth / 2;
    for (const drop of ['.toffer', '.ttag']) for (let i = 1; i < bs.length; i++) if (touch(i)) for (const b of [bs[i - 1], bs[i]]) b.querySelector(drop)?.remove();
  }

  /** move the big view's camera (pan and zoom); no tween */
  setCam(x: number, y: number, z: number) {
    this.cam = { x, y, z }; this.camTo = { x, y, z };
    this.place(1);
  }
  get camera() { return { ...this.cam }; }

  private frame = (now: number) => {
    const D = ms(420), B = ms(560);
    const t = Math.min(1, (now - this.t0) / D);
    this.place(ease(t), now);
    let busy = t < 1;
    for (const s of this.shown.values()) if ((s.born !== null && now - s.born < B) || s.gone !== null) busy = true;
    if (busy) this.raf = requestAnimationFrame(this.frame);
  };

  /** draw everything at progress p of the glide; births and removals run on their own clocks */
  private place(p: number, now = performance.now()) {
    const L = this.lay;
    if (!L) return;
    const B = ms(560);
    if (this.o.strip) {
      this.cam.x = this.camFrom.x + (this.camTo.x - this.camFrom.x) * p;
      this.cam.y = 0; this.cam.z = 1;
    }
    this.world.style.transform = `translate(${this.cam.x}px, ${this.cam.y}px) scale(${this.cam.z})`;
    if (this.o.strip) this.headsEl.style.transform = `translateX(${this.cam.x}px)`;
    const target = new Map(L.items.map(i => [i.key, i]));
    const pos = new Map<string, Pos & { w: number; h: number; draw: number }>();
    for (const [k, s] of this.shown) {
      const it = target.get(k);
      if (!it) {
        // gone: fade where it stands
        const g = Math.min(1, (now - (s.gone ?? now)) / ms(220));
        setStyle(s.el, 'opacity', String(1 - g));
        if (g >= 1) { s.el.remove(); this.shown.delete(k); }
        continue;
      }
      const f = this.from.get(k) ?? { x: it.x, y: it.y };
      s.x = f.x + (it.x - f.x) * p;
      s.y = f.y + (it.y - f.y) * p;
      s.w = it.w; s.h = it.h;
      // born: the arrow draws first (first 45%), then the step unfurls from its tip
      const b = s.born === null ? 1 : Math.min(1, (now - s.born) / B);
      const draw = Math.min(1, b / 0.45), open = Math.max(0, Math.min(1, (b - 0.35) / 0.65));
      if (s.born !== null && b >= 1) s.born = null;
      // write only what changed: a still step costs nothing per frame
      setStyle(s.el, 'transform', `translate(${s.x - it.w / 2}px, ${s.y - it.h / 2}px)`);
      // the strip's top edge: a step that scrolls up under the numbers goes out softly instead of overlapping them
      const under = this.o.strip ? Math.max(0, Math.min(1, (s.y - it.h / 2 - STRIP_TOP + 16) / 16)) : 1;
      const o = ease(open) * under;
      setStyle(s.el, 'opacity', o >= 1 ? '' : String(o));
      setStyle(s.el, 'clipPath', open >= 1 ? '' : `inset(0 0 ${(1 - ease(open)) * 100}% 0 round 6px)`);
      pos.set(k, { x: s.x, y: s.y, w: it.w, h: it.h, draw });
    }
    this.drawLines(L.edges, L.arrows, pos);
  }

  private drawLines(edges: Edge[], arrows: Arrow[], pos: Map<string, Pos & { w: number; h: number; draw: number }>) {
    const keep = new Set<string>();
    const path = (k: string, cls: string, d: string, draw: number, name: HTMLElement | null = null, lx = 0, ly = 0, side: 1 | -1 = 1) => {
      keep.add(k);
      let e = this.paths.get(k);
      if (!e) {
        const p = document.createElementNS(SVGNS, 'path');
        p.setAttribute('pathLength', '1');
        this.svg.append(p);
        e = { p, t: null };
        this.paths.set(k, e);
      }
      setAttr(e.p, 'class', cls);
      setAttr(e.p, 'd', d);
      setStyle(e.p, 'strokeDasharray', draw < 1 ? '1 1' : '');
      setStyle(e.p, 'strokeDashoffset', draw < 1 ? String(1 - draw) : '');
      setStyle(e.p, 'opacity', draw <= 0 ? '0' : '');
      // the arrowhead arrives with the tip of the line
      setAttr(e.p, 'marker-end', draw >= 0.92 ? `url(#${this.marker})` : null);
      if (name) {
        if (!e.t || e.t.dataset.of !== name.textContent) { e.t?.remove(); e.t = name.cloneNode(true) as HTMLElement; e.t.dataset.of = name.textContent ?? ''; this.layer.append(e.t); }
        setAttr(e.t, 'class', `tlabel ${cls}`);
        setStyle(e.t, 'transform', `translate(${lx}px, ${ly}px) translate(${side > 0 ? 0 : -100}%, -50%)`);
        setStyle(e.t, 'opacity', draw < 1 ? String(Math.max(0, draw * 2 - 1)) : '');
      } else if (e.t) { e.t.remove(); e.t = null; }
    };
    for (const E of edges) {
      const a = pos.get(E.from), b = pos.get(E.to);
      if (!a || !b) continue;
      const y1 = a.y + a.h / 2 + 5, x2 = b.x, y2 = b.y - b.h / 2 - 6;
      let d: string, ly: number;
      if (Math.abs(a.x - x2) < 0.5) {
        d = `M${a.x} ${y1}V${y2}`;
        ly = (y1 + y2) / 2;
      } else {
        // a branch leaves from the side of the step it starts at and bends down into its lane
        const dir = Math.sign(x2 - a.x), x1 = a.x + dir * (a.w / 2 + 7), ym = a.y;
        d = `M${x1} ${ym}C${x1 + (x2 - x1) * 0.7} ${ym} ${x2} ${ym + (y2 - ym) * 0.3} ${x2} ${y2}`;
        ly = (ym + y2) / 2 + 6;
      }
      path(`e:${E.from}>${E.to}`, `tedge${E.live ? ' live' : ''}${E.fold ? ' fold' : ''}`, d, b.draw, E.shown ? this.name(E).el : null, x2 + E.side * LABEL_GAP, ly, E.side);
    }
    const lines = edges.flatMap(E => { const p = pos.get(E.from), q = pos.get(E.to); return p && q ? [[p, q] as [typeof p, typeof q]] : []; });
    for (const A of arrows) {
      const a = pos.get(A.from), b = pos.get(A.to);
      if (!a || !b) continue;
      path(`a:${A.from}>${A.to}`, 'tarrow', arrowPath(a, b, [...pos.values()], lines, !this.o.strip), b.draw);
    }
    for (const [k, e] of this.paths) if (!keep.has(k)) { e.p.remove(); e.t?.remove(); this.paths.delete(k); }
  }

  /** where a step is drawn, on screen (for a piece flying out of it) */
  rectOf(col: number, id: string): DOMRect | null {
    const t = this.trees[col];
    const k = t && this.lay?.itemOf.get(`${t.uid}:${id}`);
    const s = k ? this.shown.get(k) : null;
    return s ? s.el.getBoundingClientRect() : null;
  }
  /** the element of a step (the strip's current step of an equation, say) */
  elOf(col: number, id: string): HTMLElement | null {
    const t = this.trees[col];
    const k = t && this.lay?.itemOf.get(`${t.uid}:${id}`);
    return (k && this.shown.get(k)?.el) || null;
  }
  items(): Item[] { return this.lay?.items ?? []; }
}

/** The big view: the whole tree, every step shown, on a canvas you can drag around and zoom
 *  (scroll or pinch). Click a step to go there. Esc (or v) closes it. */
export class TreeBig {
  el: HTMLElement;
  view: TreeView;
  isOpen = false;
  private host: HTMLElement;
  private drag: { x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;

  constructor(pick: (col: number, id: string | null) => void, ink: (col: number, id: string) => void) {
    this.el = document.createElement('div');
    this.el.className = 'tree-big';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="tree-big-card" role="dialog" aria-label="Work tree">
      <div class="tree-big-head"><h2>Work tree</h2><span class="tree-big-keys"><span>drag to move</span><span>scroll to zoom</span><span><kbd>0</kbd> fit</span><span><kbd>Esc</kbd> close</span></span><button class="tree-big-close" type="button" title="Close (Esc)">×</button></div>
      <div class="tree-big-canvas"></div></div>`;
    document.body.append(this.el);
    this.host = this.el.querySelector('.tree-big-canvas')!;
    this.view = new TreeView(this.host, { size: 21, strip: false, pick: (c, id) => { this.close(); pick(c, id); }, ink });
    this.el.addEventListener('mousedown', e => { if (e.target === this.el) this.close(); });
    this.el.querySelector('.tree-big-close')!.addEventListener('click', () => this.close());
    this.host.addEventListener('wheel', e => {
      e.preventDefault();
      const r = this.host.getBoundingClientRect();
      this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    this.host.addEventListener('pointerdown', e => {
      if ((e.target as HTMLElement).closest('.titem, .thead')) return;
      const c = this.view.camera;
      this.drag = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false };
      this.host.setPointerCapture(e.pointerId);
      this.host.classList.add('grabbing');
    });
    this.host.addEventListener('pointermove', e => {
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) this.drag.moved = true;
      this.view.setCam(this.drag.cx + dx, this.drag.cy + dy, this.view.camera.z);
    });
    const up = () => { this.drag = null; this.host.classList.remove('grabbing'); };
    this.host.addEventListener('pointerup', up);
    this.host.addEventListener('pointercancel', up);
  }

  open(trees: Tree[], heads: HeadInfo[], focus: number, at?: { col: number; id: string }) {
    this.el.hidden = false;
    this.isOpen = true;
    this.view.reset();
    this.view.render(trees, heads, focus, false);
    this.fit();
    // a fold was clicked: start close to it
    if (at) {
      const it = this.view.items().find(i => i.col === at.col && i.id === at.id);
      if (it) this.centre(it.x, it.y);
    }
    this.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms(180), easing: 'ease-out' });
    this.host.animate([{ transform: 'scale(.97)' }, { transform: 'none' }], { duration: ms(260), easing: SMOOTH });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.hidden = true;
  }

  /** everything in view, never bigger than 1.3× */
  fit() {
    const L = this.view.lay;
    if (!L) return;
    const W = this.host.clientWidth, H = this.host.clientHeight;
    const z = Math.max(0.2, Math.min(1.3, (W - 80) / Math.max(1, L.width), (H - 100) / Math.max(1, L.height)));
    this.view.setCam((W - L.width * z) / 2, Math.max(50, (H - L.height * z) / 2), z);
  }

  centre(x: number, y: number) {
    const z = Math.max(this.view.camera.z, 0.8);
    this.view.setCam(this.host.clientWidth / 2 - x * z, this.host.clientHeight / 2 - y * z, z);
  }

  /** zoom by k around a point of the canvas */
  zoom(k: number, px = this.host.clientWidth / 2, py = this.host.clientHeight / 2) {
    const c = this.view.camera, z = Math.max(0.15, Math.min(4, c.z * k)), f = z / c.z;
    this.view.setCam(px - (px - c.x) * f, py - (py - c.y) * f, z);
  }

  key(e: KeyboardEvent) {
    e.preventDefault();
    const c = this.view.camera, step = 70;
    switch (e.key) {
      case 'Escape': case 'v': return this.close();
      case 'ArrowLeft': return this.view.setCam(c.x + step, c.y, c.z);
      case 'ArrowRight': return this.view.setCam(c.x - step, c.y, c.z);
      case 'ArrowUp': return this.view.setCam(c.x, c.y + step, c.z);
      case 'ArrowDown': return this.view.setCam(c.x, c.y - step, c.z);
      case '+': case '=': case ']': return this.zoom(1.25);
      case '-': case '[': return this.zoom(0.8);
      case '0': return this.fit();
    }
  }
}

/* writes that skip themselves when nothing changed: the tree is redrawn every frame of a glide,
   and most of it stands still */
const last = new WeakMap<Element, Record<string, string | null>>();
/** the strip's row of equation numbers takes this much of its top */
const STRIP_TOP = 34;

function setStyle(el: HTMLElement | SVGElement, prop: 'transform' | 'opacity' | 'clipPath' | 'strokeDasharray' | 'strokeDashoffset', v: string) {
  const m = last.get(el) ?? {}; last.set(el, m);
  if (m['s:' + prop] === v) return;
  m['s:' + prop] = v;
  el.style[prop] = v;
}
function setAttr(el: Element, name: string, v: string | null) {
  const m = last.get(el) ?? {}; last.set(el, m);
  if (m['a:' + name] === v) return;
  m['a:' + name] = v;
  if (v === null) el.removeAttribute(name); else el.setAttribute(name, v);
}
