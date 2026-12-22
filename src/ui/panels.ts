// Panel layout: drag the gaps between the rail, the work and the graph to resize them
// (double-click a gap to reset it), and put the graph on the right, below, floating, or away.
import { prefs, setPref, PANEL_DEFAULTS } from './prefs';

type Key = 'railW' | 'sideW' | 'sideH';
const LIMITS: Record<Key, [number, number]> = { railW: [150, 560], sideW: [260, 1600], sideH: [160, 600] };
const VAR: Record<Key, string> = { railW: '--rail-w', sideW: '--side-w', sideH: '--side-h' };

export function applyPanels() {
  const app = document.querySelector<HTMLElement>('.app')!;
  for (const k of Object.keys(VAR) as Key[]) app.style.setProperty(VAR[k], `${k === 'sideW' ? sideW() : prefs[k]}px`);
  // the paper keeps one size (the page's width while you write), so it never reflows when the page narrows
  app.style.setProperty('--page-fit', `${(prefs.sideW || wideW()) - 34}px`);
  app.style.setProperty('--tree-h', `${prefs.treeH}px`);
  app.dataset.graph = prefs.graphAt;
  if (prefs.graphAt !== 'hidden') lastAt = prefs.graphAt;
  document.getElementById('graph-btn')!.setAttribute('aria-pressed', String(prefs.graphAt !== 'hidden'));
  if (prefs.graphAt === 'float') placeFloat();
}

/** the page's width: as dragged, or (by itself) wide while you write on the page and narrow while you
 *  work on the stage, the paper sliding over rather than shrinking */
const room = () => window.innerWidth - prefs.railW - 40;
const wideW = () => Math.max(LIMITS.sideW[0], Math.round(room() * 0.62));
const sideW = () => prefs.sideW || (writing ? wideW() : Math.max(LIMITS.sideW[0], Math.round(room() * 0.4)));
let writing = false;

/** the keys went to the page (true) or back to the stage: the two trade room */
export function pageFocus(on: boolean) {
  if (on === writing) return;
  writing = on;
  document.querySelector<HTMLElement>('.app')!.dataset.at = on ? 'page' : 'stage';
  if (!prefs.sideW) applyPanels();
}

/** the floating graph's window, kept on screen (a smaller window or another screen) */
function placeFloat() {
  const app = document.querySelector<HTMLElement>('.app')!;
  const vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.round(Math.max(MIN_W, Math.min(prefs.floatW, vw - 16))), h = Math.round(Math.max(MIN_H, Math.min(prefs.floatH, vh - 16)));
  // first time: where the docked graph sat, top right
  const x0 = prefs.floatX < 0 ? vw - w - 24 : prefs.floatX;
  const x = Math.round(Math.max(8, Math.min(vw - w - 8, x0))), y = Math.round(Math.max(8, Math.min(vh - h - 8, prefs.floatY < 0 ? 72 : prefs.floatY || 72)));
  app.style.setProperty('--fx', `${x}px`); app.style.setProperty('--fy', `${y}px`);
  app.style.setProperty('--fw', `${w}px`); app.style.setProperty('--fh', `${h}px`);
  return { x, y, w, h };
}
const MIN_W = 220, MIN_H = 170;

export function initPanels() {
  const app = document.querySelector<HTMLElement>('.app')!;
  const make = (cls: string, key: Key, dir: 'v' | 'h', sign: 1 | -1) => {
    const el = document.createElement('div');
    el.className = `split ${dir} ${cls}`;
    el.title = 'Drag to resize. Double-click to reset.';
    app.append(el);
    el.addEventListener('dblclick', () => { setPref(key, PANEL_DEFAULTS[key]); applyPanels(); });
    dragLine(el, dir, (by, from) => {
      const [lo, hi] = LIMITS[key], now = Math.round(Math.max(lo, Math.min(hi, from + sign * by)));
      app.style.setProperty(VAR[key], `${now}px`);
      return now;
    }, () => (key === 'sideW' ? sideW() : prefs[key]), now => setPref(key, now));
  };
  initTreeSplit();
  initGraphHead();
  make('split-rail', 'railW', 'v', 1);
  make('split-side', 'sideW', 'v', -1);
  make('split-below', 'sideH', 'h', -1);
  applyPanels();
}

/** right → below → floating → hidden → right, or straight to one of them */
export function cycleGraph(to?: typeof prefs.graphAt) {
  const order: typeof prefs.graphAt[] = ['right', 'below', 'float', 'hidden'];
  setPref('graphAt', to ?? order[(order.indexOf(prefs.graphAt) + 1) % order.length]);
  applyPanels();
  return prefs.graphAt;
}

/** where the graph was before it was hidden */
let lastAt: typeof prefs.graphAt = 'right';
/** the rail's Graph button: hide it, or bring it back where it was */
export const toggleGraph = () => cycleGraph(prefs.graphAt === 'hidden' ? lastAt : 'hidden');

/** a line between two parts that you drag: move gets how far and where it was, says where it is now */
function dragLine(el: HTMLElement, dir: 'v' | 'h', move: (by: number, from: number) => number, at: () => number, done: (now: number) => void) {
  el.addEventListener('pointerdown', e => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const along = (m: PointerEvent) => (dir === 'v' ? m.clientX : m.clientY), start = along(e), from = at();
    let now = from;
    const dragging = (on: boolean) => {
      el.classList.toggle('drag', on);
      document.body.classList.toggle('resizing', on);
      document.body.style.cursor = !on ? '' : dir === 'v' ? 'col-resize' : 'row-resize';
    };
    const moved = (m: PointerEvent) => { now = move(along(m) - start, from); };
    const up = () => {
      el.removeEventListener('pointermove', moved);
      el.removeEventListener('pointerup', up);
      dragging(false);
      done(now);
    };
    dragging(true);
    el.addEventListener('pointermove', moved);
    el.addEventListener('pointerup', up);
  });
}

/** the line under the work tree: drag it to give the tree more or less of the board */
function initTreeSplit() {
  const app = document.querySelector<HTMLElement>('.app')!, el = document.getElementById('tree-split')!, board = document.getElementById('board')!;
  el.addEventListener('dblclick', () => { setPref('treeH', PANEL_DEFAULTS.treeH); applyPanels(); });
  dragLine(el, 'h', (by, from) => {
    // the equation keeps at least 180px
    const now = Math.round(Math.max(72, Math.min(board.clientHeight - 180, from + by)));
    app.style.setProperty('--tree-h', `${now}px`);
    return now;
  }, () => prefs.treeH, now => setPref('treeH', now));
}

/** the graph's bar: its buttons dock, float or hide it; its grip moves it (from a dock it pops out
 *  under the pointer); floating, its edges and corners stretch it */
function initGraphHead() {
  const app = document.querySelector<HTMLElement>('.app')!, side = document.querySelector<HTMLElement>('.side')!;
  const head = document.getElementById('graph-head')!, grip = head.querySelector<HTMLElement>('.gh-grip')!;
  head.querySelectorAll<HTMLButtonElement>('button[data-at]').forEach(b => b.addEventListener('click', () => {
    setPref('graphAt', b.dataset.at as typeof prefs.graphAt);
    applyPanels();
  }));
  const save = (r: { x: number; y: number; w: number; h: number }) => { setPref('floatX', r.x); setPref('floatY', r.y); setPref('floatW', r.w); setPref('floatH', r.h); };
  const set = (r: { x: number; y: number; w: number; h: number }) => {
    app.style.setProperty('--fx', `${Math.round(r.x)}px`); app.style.setProperty('--fy', `${Math.round(r.y)}px`);
    app.style.setProperty('--fw', `${Math.round(r.w)}px`); app.style.setProperty('--fh', `${Math.round(r.h)}px`);
  };
  /** follow the pointer until it lets go; f gives the window for the distance moved */
  const follow = (e: PointerEvent, el: HTMLElement, cursor: string, f: (dx: number, dy: number) => { x: number; y: number; w: number; h: number }) => {
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing', 'graph-moving');
    document.body.style.cursor = cursor;
    let last = f(0, 0);
    const move = (m: PointerEvent) => { last = f(m.clientX - e.clientX, m.clientY - e.clientY); set(last); };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      document.body.classList.remove('resizing', 'graph-moving');
      document.body.style.cursor = '';
      save({ x: Math.round(last.x), y: Math.round(last.y), w: Math.round(last.w), h: Math.round(last.h) });
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  grip.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (prefs.graphAt !== 'float') {
      // pop out: the window keeps the docked graph's size (within reason) and sits under the pointer
      const r = side.getBoundingClientRect();
      const w = Math.max(MIN_W, Math.min(r.width, 560)), h = Math.max(MIN_H, Math.min(r.height, 460));
      setPref('floatW', Math.round(w)); setPref('floatH', Math.round(h));
      setPref('floatX', Math.round(e.clientX - 60)); setPref('floatY', Math.round(e.clientY - 16));
      setPref('graphAt', 'float');
      applyPanels();
    }
    const start = placeFloat();
    const vw = window.innerWidth, vh = window.innerHeight;
    follow(e, grip, 'grabbing', (dx, dy) => ({ ...start, x: Math.max(8, Math.min(vw - start.w - 8, start.x + dx)), y: Math.max(8, Math.min(vh - start.h - 8, start.y + dy)) }));
  });
  for (const d of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) {
    const h = document.createElement('div');
    h.className = `gh-rs ${d}`;
    side.append(h);
    h.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      const s = placeFloat(), vw = window.innerWidth, vh = window.innerHeight;
      follow(e, h, getComputedStyle(h).cursor, (dx, dy) => {
        let { x, y, w, h: ht } = s;
        if (d.includes('e')) w = Math.min(vw - x - 4, s.w + dx);
        if (d.includes('s')) ht = Math.min(vh - y - 4, s.h + dy);
        if (d.includes('w')) { const nw = Math.max(MIN_W, Math.min(s.x + s.w - 4, s.w - dx)); x = s.x + s.w - nw; w = nw; }
        if (d.includes('n')) { const nh = Math.max(MIN_H, Math.min(s.y + s.h, s.h - dy)); y = s.y + s.h - nh; ht = nh; }
        return { x, y, w: Math.max(MIN_W, w), h: Math.max(MIN_H, ht) };
      });
    });
  }
  window.addEventListener('resize', () => { if (prefs.graphAt === 'float') placeFloat(); if (!prefs.sideW) applyPanels(); });
}
