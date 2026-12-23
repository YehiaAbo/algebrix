// Draws a layout as absolutely positioned glyphs and animates between layouts.
// Glyphs with the same key move (FLIP from wherever they are right now, so a new
// keypress retargets a running animation instead of waiting for it). Copies start
// at their source; removed glyphs shrink away or fly into whatever absorbed them.
import type { Flight } from '../engine/simplify';
import { holeOf, Glyph, Layout, Rect, fontMetrics, layout } from './layout';

/** how a drawing on a canvas or in the tree glides: fast, then settling */
export const ease = (t: number) => 1 - Math.pow(1 - t, 3);

export interface Transition {
  focus?: string;
  absorbs?: Map<string, string>;
  /** back: played in reverse (undo): the amount lifts off and goes home to the row it came from */
  flights?: (Flight & { back?: boolean })[];
  /** two rows changing places, passing each other: the first on the left, the second on the right */
  passes?: [string, string];
  /** undo/redo: no arcs, slightly quicker */
  quick?: boolean;
  /** a move played backwards: new pieces (by node id) come out of the old piece that had swallowed them */
  emerge?: Map<string, string>;
  /** a piece written where it stands (ui/writein.ts). Its letters are in the field: they leave the stage
   *  at once, and when it lands they are there at once, from where they were typed (x, base). fresh: the
   *  pieces that stood as ? in it */
  wrote?: { ids: Set<string>; x?: number; base?: number; fresh?: string[] };
}

/** a number's turn to change: when, and which way what landed on it was going */
interface Land { t: number; dy: number; letters: boolean }

interface Entry { el: HTMLElement | SVGSVGElement; g: Glyph }

/** the one glide every motion in the app shares (glyphs, the aim, bubbles; CSS --ease is the same).
 *  It starts at once but at a speed the eye can follow: at 144 Hz no frame jumps more than about
 *  6% of the way, where the old curve jumped 11% and did a third of the trip in the first 3 frames,
 *  which reads as a skip, like a low frame rate */
export const SMOOTH = 'cubic-bezier(.3,.6,.2,1)';
export let EASE = SMOOTH;
/** a look can make glyphs move differently (a pixel look steps like a sprite) */
export const setEase = (e: string) => { EASE = e; };
/** animation length multiplier (flash mode makes it small) */
let pace = 1;
export const setPace = (p: number) => { pace = p; };
const SVGNS = 'http://www.w3.org/2000/svg';
/** animations this stage started on each glyph, so a new layout can stop them without asking the browser (getAnimations is slow) */
const running = new WeakMap<Element, Animation[]>();
const play = (el: Element, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
  const a = el.animate(frames, opts);
  const list = running.get(el);
  if (list) list.push(a); else running.set(el, [a]);
  return a;
};
const cancelAnims = (el: Element) => { const list = running.get(el); if (list) { list.forEach(a => a.cancel()); running.delete(el); } };

let metrics: { A: number; D: number } | null = null;
export const resetMetrics = () => { metrics = null; };

export class Stage {
  private entries = new Map<string, Entry>();
  private ghosts = new Set<Element>();
  layout: Layout | null = null;
  ox = 0; oy = 0;

  constructor(public root: HTMLElement) {}

  /** rect of a node in stage coordinates */
  box(id: string): Rect | null {
    const r = this.layout?.boxes.get(id);
    return r ? { x: r.x + this.ox, y: r.y + this.oy, w: r.w, h: r.h } : null;
  }

  /** the top of what is drawn between two places across, from y up (y when nothing is) */
  topOver(left: number, right: number, y: number): number {
    return (this.layout?.glyphs ?? []).reduce((top, g) => (g.x + this.ox < right && g.x + g.w + this.ox > left ? Math.min(top, g.y + this.oy) : top), y);
  }

  /** where the line stands */
  get baseline(): number { return this.oy + (this.layout?.asc ?? 0); }
  /** the room left for the piece being written, if one is */
  hole(): Glyph | null {
    const g = this.layout && holeOf(this.layout);
    return g ? { ...g, x: g.x + this.ox, y: g.y + this.oy, base: g.base! + this.oy } : null;
  }

  show(lay: Layout, ox: number, oy: number, tr: Transition | null) {
    metrics ??= fontMetrics();
    const rootRect = this.root.getBoundingClientRect();
    const visual = new Map<string, Rect>();
    if (tr) {
      for (const [k, e] of this.entries) {
        const r = e.el.getBoundingClientRect();
        visual.set(k, { x: r.left - rootRect.left, y: r.top - rootRect.top, w: r.width, h: r.height });
      }
    }
    for (const g of this.ghosts) g.remove();
    this.ghosts.clear();
    const prev = this.entries;
    const prevLayout = this.layout, pox = this.ox, poy = this.oy;
    this.entries = new Map();
    this.layout = lay; this.ox = ox; this.oy = oy;

    const mine = (g: Glyph) => !!tr?.wrote && g.owners.some(id => tr.wrote!.ids.has(id)), wroteAt = tr?.wrote ? ox + Math.min(...lay.glyphs.filter(mine).map(g => g.x)) : 0;
    const focusOwned = (g: Glyph) => !!tr?.focus && g.owners.includes(tr.focus);
    const dur = Math.round((tr?.quick ? 230 : 300) * pace);

    // Pieces that vanish can be "reused" by new pieces showing the same symbol, so a
    // rewrite like factoring reads as symbols rearranging instead of fading in and out.
    const pool = new Map<string, { key: string; r: Rect }[]>();
    const claimed = new Set<string>();
    if (tr) {
      const next = new Set(lay.glyphs.map(g => g.key));
      for (const [k, e] of prev) {
        if (next.has(k) || !visual.has(k)) continue;
        if (e.g.owners.some(id => tr.absorbs?.has(id))) continue;
        const sg = sig(e.g);
        if (!pool.has(sg)) pool.set(sg, []);
        pool.get(sg)!.push({ key: k, r: visual.get(k)! });
      }
    }
    const reuse = (g: Glyph, target: Rect): Rect | null => {
      const list = pool.get(sig(g));
      if (!list?.length) return null;
      let best = 0, bestD = Infinity;
      list.forEach((c, i) => { const d = Math.hypot(c.r.x - target.x, c.r.y - target.y); if (d < bestD) { bestD = d; best = i; } });
      const [hit] = list.splice(best, 1);
      claimed.add(hit.key);
      return hit.r;
    };

    // numbers that change when something lands on them (a row operation): each has its moment in a
    // wave along the row, and what stood there gives way in the direction the copy was flying
    const lands = new Map<string, Land>();
    const beat = 34 * pace, air = 330 * pace;
    for (const f of tr?.flights ?? []) {
      if (f.at === undefined) continue;
      const was = f.was ?? f.to, a = this.rectIn(prevLayout, f.back ? f.to : f.from, pox, poy), b = this.box(f.back ? was : f.to);
      const t = f.at * beat + (f.from === f.to || f.back ? 0 : air * 0.8);
      const down = (a && b && Math.abs(a.y - b.y) > 2 ? (a.y < b.y ? 1 : -1) : -1) * (f.back && f.from !== f.to ? -1 : 1);
      // an entry with letters keeps the ones that stay (a + 2b grows out of a); a number changes whole
      const now = f.back ? was : f.to, letters = lay.glyphs.some(g => g.italic && g.owners.includes(now));
      for (const id of [f.to, was]) lands.set(id, { t, dy: down, letters });
    }
    const landOf = (g: Glyph): Land | undefined => { if (!lands.size) return undefined; for (let i = g.owners.length - 1; i >= 0; i--) { const l = lands.get(g.owners[i]); if (l) return l; } return undefined; };
    const turn = Math.round(170 * pace);
    /** what stood here waits for the landing, then is pushed out of the way */
    const giveWay = (el: Element, g: Glyph, l: Land, dx: number, dy: number) => {
      // pushed out just before the copy arrives, so the two numbers never sit on each other
      const t = Math.max(0, l.t - 0.24 * air), full = g.soft ? 0.42 : 1;
      const a = el.animate([{ transform: 'none', opacity: full, easing: EASE }, { transform: `translate(${dx}px,${dy}px)`, opacity: full, offset: t / (t + turn), easing: EASE }, { transform: `translate(${dx}px,${dy + l.dy * 0.42 * g.s}px)`, opacity: 0 }], { duration: t + turn, fill: 'forwards' });
      a.onfinish = () => { el.remove(); this.ghosts.delete(el); };
    };
    /** how far the entry a glyph is in moved: all of it goes together */
    const wentBy = (g: Glyph): [number, number] => {
      const id = [...g.owners].reverse().find(i => lands.has(i))!;
      const f = tr!.flights!.find(x => x.at !== undefined && (x.to === id || x.was === id))!, now = f.back ? f.was ?? f.to : f.to, then = f.back ? f.to : f.was ?? f.to;
      const a = this.rectIn(prevLayout, then, pox, poy), b = this.box(now);
      return a && b ? [b.x + b.w / 2 - a.x - a.w / 2, b.y + b.h / 2 - a.y - a.h / 2] : [0, 0];
    };
    const comeIn = (el: Element, g: Glyph, l: Land) => play(el, [{ opacity: 0, transform: `translateY(${-l.dy * 0.42 * g.s}px)` }, { opacity: 1, transform: `translateY(${l.dy * 0.05 * g.s}px)`, offset: 0.62 }, { opacity: g.soft ? 0.42 : 1, transform: 'none' }], { duration: turn * 1.35, delay: l.t, easing: EASE, fill: 'backwards' });

    /** the edge brackets close onto (or open from): of the piece they stand round, where that is on the other side of the move */
    const edgeOf = (g: Glyph, r: Rect, here: Rect | null, there: Rect | null): string | null => {
      if (g.kind !== 'paren' || g.straight || g.square || !here || !there) return null;
      const end = (b: Rect) => b.x + (g.right ? b.w : 0);
      if (Math.abs(end(here) - end(finalRect(g))) > 0.3 * g.s) return null;
      return `translate(${end(there) - (r.x + r.w / 2)}px,${there.y + there.h / 2 - (r.y + r.h / 2)}px) scale(.3,${Math.min(1, there.h / r.h)})`;
    };

    // two glyphs with one key (a call's brackets inside a power's, (g(x))²) would leave the first
    // one's element behind forever: number the repeats, the same way every time
    const seen = new Map<string, number>();
    // two pieces that change places go round each other, far enough apart to be read on the way: rows
    // side by side, terms and sides one over the other
    const by = Math.max(0.5 * (lay.glyphs[0]?.s ?? 0), ...(tr?.passes ?? []).map(id => { const r = this.box(id); return r && r.w < 4 * r.h ? 0.42 * Math.min(r.h, 120) : 0; }));
    for (const g0 of lay.glyphs) {
      const n = seen.get(g0.key) ?? 0;
      seen.set(g0.key, n + 1);
      const key = n ? `${g0.key}#${n}` : g0.key;
      const g = { ...g0, key, x: g0.x + ox, y: g0.y + oy, base: g0.base === undefined ? undefined : g0.base + oy };
      const old = prev.get(g.key);
      prev.delete(g.key);
      const oldText = old?.g.text, oldG = old?.g;
      const el = old && old.el.tagName === elTag(g) ? old.el : create(g);
      if (old && old.el !== el) old.el.remove();
      cancelAnims(el);
      place(el, g);
      if (!el.isConnected) this.root.appendChild(el);
      this.entries.set(g.key, { el, g });
      if (!tr) continue;

      const target = finalRect(g);
      const from = visual.get(g.key);
      const W = tr.wrote;
      if (W && W.x !== undefined && !from && mine(g)) {
        const dx = W.x - wroteAt, dy = W.base! - this.baseline;
        // what a ? came to steps out in the aim's colour; the rest was typed and only glides home
        if (W.fresh?.some(id => g.owners.includes(id))) play(el, [{ transform: `translate(${dx}px,${dy}px)`, color: 'var(--sel)' }, { transform: 'none', color: 'var(--sel)', offset: 0.45 }, { transform: 'none', color: 'currentColor' }], { duration: dur * 2, easing: EASE });
        else this.flip(el, { ...target, x: target.x + dx, y: target.y + dy }, target, dur, false, false);
        continue;
      }
      const land = landOf(g);
      if (land && !(from && oldText === g.text && land.letters)) {
        if (from) {
          const gone = createGhost(oldG!, from);
          this.root.appendChild(gone);
          this.ghosts.add(gone);
          giveWay(gone, oldG!, land, ...wentBy(g));
        }
        comeIn(el, g, land);
        continue;
      }
      const pass = tr.passes ? tr.passes.findIndex(id => g.owners.includes(id)) : -1;
      if (from) {
        const roll = oldText !== undefined && oldText !== g.text ? turned(oldText, g.text ?? '') : 0;
        if (roll) { this.roll(el, oldG!, from, target, roll, dur); continue; }
        if (oldText !== undefined && oldText !== g.text) this.crossfade(old!.el as HTMLElement, from, target, dur);
        this.flip(el, from, target, pass < 0 ? dur : dur + 60, pass < 0 && focusOwned(g) && !tr.quick, oldText !== undefined && oldText !== g.text, pass < 0 ? 0 : (pass ? 1 : -1) * by);
      } else {
        const src = g.from ? visual.get(g.from) : null;
        const outOf = !src && tr.emerge ? [...g.owners].reverse().find(id => tr.emerge!.has(id)) : undefined;
        const box = outOf ? prevLayout?.boxes.get(tr.emerge!.get(outOf)!) : undefined;
        const same = src || box ? null : reuse(g, target), round = g.owners.at(-1), edge = !src && !box && !same && round ? edgeOf(g, target, this.box(round), this.rectIn(prevLayout, round, pox, poy)) : null;
        if (box) {
          // it comes back out of what had swallowed it
          const r = { x: box.x + pox + box.w / 2 - target.w * 0.25, y: box.y + poy + box.h / 2 - target.h * 0.25, w: target.w * 0.5, h: target.h * 0.5 };
          this.flip(el, r, target, dur + 40, false, true);
        } else if (src) {
          this.flip(el, src, target, dur + 60, !tr.quick, false);
          play(el, [{ color: 'var(--copy)' }, { color: 'var(--copy)', offset: 0.55 }, { color: 'currentColor' }], { duration: dur + 300, easing: 'ease-out' });
        } else if (same) {
          this.flip(el, same, target, dur + 40, false, false);
        } else if (edge) {
          // brackets open from the piece as it goes, and never stand waiting for it
          play(el, [{ opacity: 0, transform: edge }, { opacity: 1, offset: 0.4 }, { opacity: 1, transform: 'none' }], { duration: dur, easing: EASE, fill: 'backwards' });
        } else {
          play(el, [{ opacity: 0, transform: 'scale(.55)' }, { opacity: 1, transform: 'none' }],
            { duration: dur * 0.8, delay: dur * 0.3, easing: EASE, fill: 'backwards' });
        }
      }
    }

    // nothing stays on screen that this layout doesn't have (or that isn't on its way out)
    const live = new Set([...this.entries.values()].map(e => e.el as Element));
    for (const el of [...this.root.children]) if (el.classList.contains('g') && !live.has(el) && !this.ghosts.has(el) && ![...prev.values()].some(e => e.el === el)) el.remove();
    // whatever is left disappeared
    for (const [k, e] of prev) {
      if (!tr || claimed.has(k) || k === 'hole' || mine(e.g)) { e.el.remove(); continue; }
      this.ghosts.add(e.el);
      const r = visual.get(k)!;
      const land = r ? landOf(e.g) : undefined;
      if (land) {
        // the whole entry leaves together: moved by as much as the place it stood in moved
        placeAt(e.el, r);
        giveWay(e.el, e.g, land, ...wentBy(e.g));
        continue;
      }
      const absorbId = [...e.g.owners].reverse().find(id => tr.absorbs?.has(id));
      const dest = absorbId ? this.box(tr.absorbs!.get(absorbId)!) : null;
      const round = e.g.owners.at(-1), edge = !dest && r && round ? edgeOf(e.g, r, this.rectIn(prevLayout, round, pox, poy), this.box(round)) : null;
      let anim: Animation;
      if (edge) {
        // brackets close onto the piece they stood round, wherever it goes
        placeAt(e.el, r!);
        anim = e.el.animate([{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.75 }, { transform: edge, opacity: 0 }], { duration: dur, easing: EASE, fill: 'forwards' });
      } else if (dest && r) {
        const dx = dest.x + dest.w / 2 - (r.x + r.w / 2), dy = dest.y + dest.h / 2 - (r.y + r.h / 2);
        placeAt(e.el, r);
        anim = e.el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy}px) scale(.7)`, opacity: 0.9, offset: 0.8 }, { transform: `translate(${dx}px,${dy}px) scale(.5)`, opacity: 0 }],
          { duration: dur, easing: EASE, fill: 'forwards' });
      } else {
        if (r) placeAt(e.el, r);
        anim = e.el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.4)' }], { duration: dur * 0.7, easing: 'ease-in', fill: 'forwards' });
      }
      anim.onfinish = () => { e.el.remove(); this.ghosts.delete(e.el); };
    }

    // ghost copies flying from a source into a target (e.g. distribution folding a number in)
    if (tr?.flights) {
      for (const f of tr.flights) {
        if (f.at !== undefined) { if (f.carry && f.from !== f.to) this.carry(f, prevLayout, pox, poy, f.at * beat, air); continue; }
        const dest = this.box(f.to);
        if (!dest) continue;
        for (const [k, r] of visual) {
          const src = this.findOwned(prevLayout, k, f.from);
          if (!src) continue;
          const ghost = createGhost(src, r);
          this.root.appendChild(ghost);
          this.ghosts.add(ghost);
          const dx = dest.x + dest.w / 2 - (r.x + r.w / 2), dy = dest.y + dest.h / 2 - (r.y + r.h / 2);
          const a = ghost.animate([{ transform: 'none', opacity: 1, color: 'var(--copy)' }, { transform: `translate(${dx}px,${dy}px) scale(.6)`, opacity: 0, color: 'var(--copy)' }],
            { duration: dur + 40, easing: EASE, fill: 'forwards' });
          a.onfinish = () => { ghost.remove(); this.ghosts.delete(ghost); };
        }
      }
    }
  }

  private rectIn(lay: Layout | null, id: string, ox: number, oy: number): Rect | null {
    const r = lay?.boxes.get(id);
    return r ? { x: r.x + ox, y: r.y + oy, w: r.w, h: r.h } : null;
  }

  /** what a row operation adds to one entry (−3 times the number above it), flying from the row it
   *  came from onto the number it changes */
  private carry(f: Flight & { back?: boolean }, prev: Layout | null, pox: number, poy: number, delay: number, air: number) {
    const from = f.back ? this.rectIn(prev, f.to, pox, poy) : this.rectIn(prev, f.from, pox, poy), to = f.back ? this.box(f.from) : this.box(f.to);
    if (!from || !to || !f.carry) return;
    const s = this.layout?.glyphs[0]?.s ?? 40, lay = layout(f.carry, s), h = lay.asc + lay.desc;
    const el = document.createElement('div');
    el.className = 'g carry';
    for (const g of lay.glyphs) { const c = create(g); place(c, g); el.append(c); }
    placeAt(el, { x: from.x + from.w / 2 - lay.w / 2, y: from.y + from.h / 2 - h / 2, w: lay.w, h });
    this.root.appendChild(el);
    this.ghosts.add(el);
    const dx = to.x + to.w / 2 - (from.x + from.w / 2), dy = to.y + to.h / 2 - (from.y + from.h / 2);
    const a = el.animate([
      { transform: 'none', opacity: 0, easing: 'ease-out' },
      { transform: `translate(${dx * 0.04}px,${dy * 0.04}px)`, opacity: 1, offset: 0.14, easing: 'cubic-bezier(.45,.05,.3,1)' },
      { transform: `translate(${dx * 0.94}px,${dy * 0.94}px)`, opacity: 1, offset: 0.8, easing: 'ease-out' },
      { transform: `translate(${dx}px,${dy}px)`, opacity: 0, offset: 0.93 },
      { transform: `translate(${dx}px,${dy}px)`, opacity: 0 },
    ], { duration: air, delay, fill: 'both' });
    a.onfinish = () => { el.remove(); this.ghosts.delete(el); };
  }

  private findOwned(prevLayout: Layout | null, key: string, id: string): Glyph | null {
    const g = prevLayout?.glyphs.find(x => x.key === key);
    return g && g.owners.includes(id) ? g : null;
  }

  private flip(el: Element, from: Rect, to: Rect, dur: number, arc: boolean, fadeIn: boolean, swing = 0) {
    const dx = from.x - to.x, dy = from.y - to.y;
    let sx = to.w ? from.w / to.w : 1, sy = to.h ? from.h / to.h : 1;
    if (Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) sx = sy = 1;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01 && !fadeIn) return;
    // a long trip gets a little longer, so nothing crosses the screen faster than it can be seen
    dur += Math.min(140, 0.25 * Math.hypot(dx, dy)) * pace;
    const start = `translate(${dx}px,${dy}px) scale(${sx},${sy})`;
    // a faint piece (a matrix's 0, the bar before its last column) stays faint on the way
    const full = el.classList.contains('soft') ? 0.42 : 1;
    const frames: Keyframe[] = [{ transform: start, opacity: fadeIn ? 0 : full }];
    if (swing) frames.push({ transform: Math.abs(dx) > Math.abs(dy) ? `translate(${dx / 2}px,${dy / 2 + swing}px)` : `translate(${dx / 2 + swing}px,${dy / 2}px)`, offset: 0.42 });
    else if (arc) {
      const lift = Math.min(54, 0.22 * Math.abs(dx) + 0.35 * to.h);
      frames.push({ transform: `translate(${dx / 2}px,${dy / 2 - lift}px) scale(${(sx + 1) / 2},${(sy + 1) / 2})`, offset: 0.5 });
    }
    frames.push({ transform: 'none', opacity: full });
    play(el, frames, { duration: arc ? dur + 60 : dur, easing: EASE });
  }

  /** a number that became another one turns over like a counter: up when it grew, down when it shrank,
   *  while it travels to where it stands now */
  private roll(el: Element, was: Glyph, from: Rect, to: Rect, way: 1 | -1, dur: number) {
    const gone = createGhost(was, from), dx = to.x + to.w / 2 - from.x - from.w / 2, dy = to.y - from.y, step = 0.62 * was.s * way;
    this.root.appendChild(gone);
    this.ghosts.add(gone);
    const a = gone.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx}px,${dy - step}px) scaleY(.6)`, opacity: 0 }], { duration: dur * 0.8, easing: EASE, fill: 'forwards' });
    a.onfinish = () => { gone.remove(); this.ghosts.delete(gone); };
    play(el, [{ transform: `translate(${-dx}px,${step - dy}px) scaleY(.6)`, opacity: 0, color: 'var(--copy)' }, { transform: 'none', opacity: 1, color: 'var(--copy)', offset: 0.7 }, { transform: 'none', opacity: 1, color: 'currentColor' }], { duration: dur * 1.5, easing: EASE });
  }

  private crossfade(oldEl: HTMLElement, from: Rect, to: Rect, dur: number) {
    const ghost = oldEl.cloneNode(true) as HTMLElement;
    placeAt(ghost, from);
    ghost.style.lineHeight = ghost.style.height;
    this.root.appendChild(ghost);
    this.ghosts.add(ghost);
    const dx = to.x - from.x, dy = to.y - from.y;
    const a = ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translate(${dx}px,${dy}px)` }], { duration: dur * 0.6, easing: EASE, fill: 'forwards' });
    a.onfinish = () => { ghost.remove(); this.ghosts.delete(ghost); };
  }

  /** the drawn elements belonging to a node (all of them when id is null) */
  elements(id: string | null): Element[] {
    return [...this.entries.values()].filter(e => !id || e.g.owners.includes(id)).map(e => e.el);
  }

  clear() {
    for (const e of this.entries.values()) e.el.remove();
    for (const g of this.ghosts) g.remove();
    this.entries.clear(); this.ghosts.clear(); this.layout = null;
  }
}

/** both are numbers: which way the counter turns (0: they aren't, or are the same) */
function turned(a: string, b: string): 1 | -1 | 0 {
  const n = (t: string) => (/^\d[\d ,]*(?:\.\d+)?$/.test(t) ? Number(t.replace(/[ ,]/g, '')) : NaN), d = n(b) - n(a);
  return d > 0 ? 1 : d < 0 ? -1 : 0;
}

function sig(g: Glyph): string {
  if (g.kind === 'text') return `t${g.italic ? 'i' : ''}:${g.text}`;
  if (g.kind === 'paren') return g.straight ? 'p|' : g.square ? (g.right ? 'p]' : 'p[') : g.right ? 'p)' : 'p(';
  return g.kind;
}

/** ∫, Σ and ∏ from the Computer Modern large operators (as MathJax ships them, Apache 2.0), in font
 *  units with y up. The ∫ is set a little more upright than TeX's (skewed back by 0.1). */
const BIG_OPS: Record<string, { box: string; d: string; skew?: number }> = {
  int: { box: '120 -1366 712 2234', d: '', skew: 0.1 },
  sum: { box: '50 -955 1343 1410', d: 'M60 948Q63 950 665 950H1267L1325 815Q1384 677 1388 669H1348L1341 683Q1320 724 1285 761Q1235 809 1174 838T1033 881T882 898T699 902H574H543H251L259 891Q722 258 724 252Q725 250 724 246Q721 243 460 -56L196 -356Q196 -357 407 -357Q459 -357 548 -357T676 -358Q812 -358 896 -353T1063 -332T1204 -283T1307 -196Q1328 -170 1348 -124H1388Q1388 -125 1381 -145T1356 -210T1325 -294L1267 -449L666 -450Q64 -450 61 -448Q55 -446 55 -439Q55 -437 57 -433L590 177Q590 178 557 222T452 366T322 544L56 909L55 924Q55 945 60 948Z' },
  prod: { box: '50 -955 1177 1410', d: 'M220 812Q220 813 218 819T214 829T208 840T199 853T185 866T166 878T140 887T107 893T66 896H56V950H1221V896H1211Q1080 896 1058 812V-311Q1076 -396 1211 -396H1221V-450H725V-396H735Q864 -396 888 -314Q889 -312 889 -311V896H388V292L389 -311Q405 -396 542 -396H552V-450H56V-396H66Q195 -396 219 -314Q220 -312 220 -311V812Z' },
};
const TEX_INTEGRAL = 'M114 -798Q132 -824 165 -824H167Q195 -824 223 -764T275 -600T320 -391T362 -164Q365 -143 367 -133Q439 292 523 655T645 1127Q651 1145 655 1157T672 1201T699 1257T733 1306T777 1346T828 1360Q884 1360 912 1325T944 1245Q944 1220 932 1205T909 1186T887 1183Q866 1183 849 1198T832 1239Q832 1287 885 1296L882 1300Q879 1303 874 1307T866 1313Q851 1323 833 1323Q819 1323 807 1311T775 1255T736 1139T689 936T633 628Q574 293 510 -5T410 -437T355 -629Q278 -862 165 -862Q125 -862 92 -831T55 -746Q55 -711 74 -698T112 -685Q133 -685 150 -700T167 -741Q167 -789 114 -798Z';
BIG_OPS.int.d = TEX_INTEGRAL;
/** and the ring of an ∮, where the sign crosses its middle */
const RING = 'M222 250A230 215 0 1 0 682 250A230 215 0 1 0 222 250ZM262 250A190 177 0 1 1 642 250A190 177 0 1 1 262 250Z';
const isSvg = (g: Glyph) => g.kind === 'paren' || g.kind === 'rad' || g.kind === 'int' || g.kind === 'sum' || g.kind === 'prod';

function elTag(g: Glyph) { return isSvg(g) ? 'svg' : 'DIV'; }

function create(g: Glyph): HTMLElement | SVGSVGElement {
  if (isSvg(g)) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'g ' + g.kind);
    svg.appendChild(document.createElementNS(SVGNS, 'path'));
    return svg;
  }
  const el = document.createElement('div');
  el.className = 'g ' + g.kind;
  if (g.kind === 'sign') el.innerHTML = '<i class="h"></i><i class="v"></i>';
  if (g.kind === 'eq') el.innerHTML = '<i></i><i></i><i></i>';
  return el;
}

function createGhost(g: Glyph, r: Rect): HTMLElement | SVGSVGElement {
  const el = create(g);
  place(el, g);
  placeAt(el, r);
  return el;
}

function finalRect(g: Glyph): Rect {
  if (g.kind === 'text') {
    const { A, D } = metrics!;
    return { x: g.x, y: g.base! - A * g.s, w: g.w, h: (A + D) * g.s };
  }
  return { x: g.x, y: g.y, w: g.w, h: g.h };
}

function placeAt(el: Element, r: Rect) {
  const st = (el as HTMLElement).style;
  st.left = r.x + 'px'; st.top = r.y + 'px'; st.width = r.w + 'px'; st.height = r.h + 'px';
}

function place(el: HTMLElement | SVGSVGElement, g: Glyph) {
  const r = finalRect(g);
  placeAt(el, r);
  const st = el.style;
  st.setProperty('--s', g.s + 'px');
  el.classList.toggle('dim', !!g.dim);
  el.classList.toggle('soft', !!g.soft);
  if (g.kind === 'text') {
    if (el.textContent !== g.text) el.textContent = g.text!;
    st.fontSize = g.s + 'px';
    st.lineHeight = r.h + 'px';
    el.classList.toggle('it', !!g.italic && g.text !== '□');
    el.classList.toggle('hole', g.text === '□');
  } else if (g.kind === 'bar') {
    // a stroke is drawn left to right, sweeping along the line with where it is; an element that was
    // one and is now a fraction bar (after undo) is a plain bar again
    el.classList.toggle('strike', !!g.strike);
    st.animationDelay = g.strike ? `${Math.round(Math.max(0, g.x) * 0.5)}ms` : '';
  } else if (g.kind === 'eq') {
    (el as HTMLElement).dataset.rel = g.rel ?? '=';
  } else if (g.kind === 'sign') {
    el.classList.toggle('minus', !!g.minus);
  } else if (isSvg(g)) {
    const svg = el as SVGSVGElement;
    svg.setAttribute('viewBox', `0 0 ${g.w} ${g.h}`);
    const sw = Math.max(1.1, 0.044 * g.s);
    const path = svg.firstChild as SVGPathElement;
    path.setAttribute('stroke-width', String(g.kind === 'rad' ? sw * 0.95 : sw));
    const big = BIG_OPS[g.kind];
    if (big) {
      // the display-size operator of Computer Modern (TeX), drawn to the box
      svg.setAttribute('viewBox', big.box);
      svg.setAttribute('preserveAspectRatio', 'none');
      path.setAttribute('transform', big.skew ? `scale(1,-1) matrix(1,0,${-big.skew},1,0,0)` : 'scale(1,-1)');
      path.setAttribute('d', g.ring ? big.d + RING : big.d);
    } else if (g.kind === 'paren' && g.straight) {
      path.setAttribute('d', `M ${g.w / 2} ${sw} L ${g.w / 2} ${g.h - sw}`);
    } else if (g.kind === 'paren' && g.square) {
      const x0 = g.right ? sw / 2 : g.w - sw / 2, x1 = g.right ? g.w * 0.72 : g.w * 0.28;
      path.setAttribute('d', `M ${x0} ${sw / 2} L ${x1} ${sw / 2} L ${x1} ${g.h - sw / 2} L ${x0} ${g.h - sw / 2}`);
    } else if (g.kind === 'paren') {
      const w = g.w, h = g.h, x0 = g.right ? w * 0.25 : w * 0.75, x1 = g.right ? w * 0.72 : w * 0.28;
      path.setAttribute('d', `M ${x0} ${sw} Q ${x1 + (g.right ? 1 : -1) * w * 0.12} ${h / 2} ${x0} ${h - sw}`);
    } else {
      const s = g.s, h = g.h, top = sw / 2;
      path.setAttribute('d', `M ${0.06 * s} ${h * 0.62} L ${0.18 * s} ${h * 0.54} L ${0.33 * s} ${h - sw} L ${0.52 * s} ${top} L ${g.w} ${top}`);
    }
  }
}
