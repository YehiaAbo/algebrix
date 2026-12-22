// The paper moving with the work: the line the stage is on goes from step to step in its pieces, a line
// new on the paper comes out of the one above it, and what was the stage's dries to ink.
import { ms } from '../ui/prefs';

const SMOOTH = 'cubic-bezier(.3,.6,.2,1)';

/** a symbol, or a bar or root sign, of a row as it stands: its left end and middle, in the paper's own pixels */
interface Piece { key: string; el: HTMLElement; x: number; y: number; w: number; bar: boolean }
/** a row: its maths, the move beside it (words and maths), and where its page starts */
export interface Row { says: string; live: boolean; els: HTMLElement[]; names: HTMLElement[]; pieces: Piece[]; page: [number, number] }

/** where the = (or ≤, ⇒ …) of a row stands, when it has just the one */
const relOf = (keys: string[]) => { const at = keys.flatMap((k, i) => (/^[=<>≤≥≠≈⇒⇔]$/.test(k) ? [i] : [])); return at.length === 1 ? at[0] : -1; };

/** which old piece each new one was: the ones that kept their order (each side by itself, so what went over
 *  the = is what moved), then the ones that changed places,
 *  then a second copy of one there already (never of a sign: a new minus is new); -1 for a new one. near: how
 *  close the two stand in their rows, 0 to 1, where the order alone leaves a choice. Pure */
export function matchPieces(now: string[], was: string[], near: (i: number, j: number) => number = () => 0): { from: number; how: 'kept' | 'moved' | 'copy' | 'new' }[] {
  const out: ReturnType<typeof matchPieces> = now.map(() => ({ from: -1, how: 'new' })), used = new Set<number>();
  const inOrder = (i0: number, n: number, j0: number, m: number) => {
    const best = Array.from({ length: n - i0 + 1 }, () => new Float32Array(m - j0 + 1)), b = (i: number, j: number) => best[i - i0][j - j0];
    for (let i = n - 1; i >= i0; i--) for (let j = m - 1; j >= j0; j--) best[i - i0][j - j0] = Math.max(now[i] === was[j] ? b(i + 1, j + 1) + 1 + near(i, j) / 8 : 0, b(i + 1, j), b(i, j + 1));
    for (let i = i0, j = j0; i < n && j < m;) {
      if (now[i] === was[j] && b(i, j) - b(i + 1, j + 1) - 1 - near(i, j) / 8 < 1e-3) { out[i] = { from: j, how: 'kept' }; used.add(j); i++; j++; }
      else if (b(i + 1, j) >= b(i, j + 1)) i++; else j++;
    }
  };
  const p = relOf(now), q = relOf(was), said = p === 0 ? Math.max(0, q) : 0;
  if (p >= 0 && q >= 0) {
    out[p] = { from: q, how: 'kept' }; used.add(q);
    inOrder(0, p, 0, q); inOrder(p + 1, now.length, q + 1, was.length);
  } else inOrder(0, now.length, 0, was.length);
  out.forEach((o, i) => {
    if (o.from >= 0) return;
    // (a row that starts at its = goes on from the right side above: the left one is only not said again)
    const free = was.findIndex((k, j) => j >= said && k === now[i] && !used.has(j)), any = free < 0 && !/^[-+−=·×(),|]$/.test(now[i]) ? was.indexOf(now[i], said) : free;
    if (any < 0) return;
    used.add(any);
    out[i] = { from: any, how: free < 0 ? 'copy' : 'moved' };
  });
  return out;
}

/** which piece of the row above each piece of a row was, by what it is and, for a choice, where it stands */
const trace = (row: Row, from: Row) => {
  const left = (r: Row) => Math.min(...r.pieces.map(p => p.x)), mid = (r: Row) => { const ys = r.pieces.map(p => p.y).sort((a, b) => a - b); return ys[ys.length >> 1]; };
  const dx = left(row) - left(from), dy = mid(row) - mid(from);
  return matchPieces(row.pieces.map(p => p.key), from.pieces.map(p => p.key), (i, j) => {
    const a = row.pieces[i], b = from.pieces[j];
    return (Math.abs(a.y - b.y - dy) < 2 ? 0.6 : 0) + (Math.abs(a.x - b.x - dx) < 14 ? 0.4 : 0);
  });
};

const BARS = '.frac-line, .overline-line, .underline-line, svg';
const piecesOf = (el: HTMLElement, k: number): Piece[] => {
  const out: Piece[] = [];
  el.querySelectorAll<HTMLElement>('.katex-html *').forEach(p => {
    const bar = p.matches(BARS);
    if (!bar && (p.childElementCount || !p.textContent!.replace(/[\u200b\s]/g, ''))) return;
    const r = p.getBoundingClientRect();
    if (r.width) out.push({ key: bar ? p.tagName + p.classList[0] : p.textContent!, el: p, x: r.left / k, y: (r.top + r.height / 2) / k, w: r.width / k, bar });
  });
  return out;
};

/** the rows a line of maths is drawn in on the paper, first to last */
export function rowsOf(host: HTMLElement, id: string): Row[] {
  // (how much larger than its own pixels the paper is drawn)
  const k = host.getBoundingClientRect().width / host.offsetWidth || 1, by = new Map<number, HTMLElement[]>();
  host.querySelectorAll<HTMLElement>(`.tx-m[data-id="${id}"]`).forEach(e => { const at = +(e.dataset.run ?? 0); by.set(at, [...(by.get(at) ?? []), e]); });
  // (by where they are set, not where they are on their way there: a sliding row passes the others' names)
  const names = [...host.querySelectorAll<HTMLElement>(`.tx-t[data-id="${id}"], .tx-m:not([data-id])`)];
  const beside = (n: HTMLElement, y: number) => { const fs = parseFloat(n.style.fontSize); return n.dataset.y ? Math.abs(Number(n.dataset.y) - y) < 0.5 : Math.abs(y - parseFloat(n.style.top) - fs) < fs / 2; };
  return [...by].sort((a, b) => a[0] - b[0]).map(([, els]) => {
    const y = Number(els[0].dataset.y), page = els[0].parentElement!.getBoundingClientRect();
    return {
      says: els.map(e => `${e.textContent}#${e.getElementsByTagName('*').length}`).join(), live: els[0].classList.contains('tx-live'), els,
      names: names.filter(n => n.parentElement === els[0].parentElement && beside(n, y)), pieces: els.flatMap(e => piecesOf(e, k)), page: [page.left / k, page.top / k],
    };
  });
}

/** a row as the stage sends it over: a copy to fly here, the place it goes to, and what happens there */
export interface Landing { copy: HTMLElement; place: () => DOMRect | null; land: () => void }
export function landings(host: HTMLElement, id: string): Landing[] {
  const k = host.getBoundingClientRect().width / host.offsetWidth || 1;
  return rowsOf(host, id).filter(r => !r.live).map(({ els, names }) => {
    const run = els[0].dataset.run, find = () => [...host.querySelectorAll<HTMLElement>(`.tx-m[data-id="${id}"]`)].filter(e => e.dataset.run === run);
    const place = () => {
      const rs = find().map(e => e.getBoundingClientRect()).filter(r => r.width);
      if (!rs.length) return null;
      const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top));
      return new DOMRect(l, t, Math.max(...rs.map(r => r.right)) - l, Math.max(...rs.map(r => r.bottom)) - t);
    };
    const at = place(), copy = document.createElement('div');
    copy.className = 'tx-page tx-gone';
    if (at) {
      copy.dataset.w = String(at.width / k);
      Object.assign(copy.style, { width: `${at.width / k}px`, height: `${at.height / k}px` });
    }
    els.forEach(e => {
      const c = e.cloneNode(true) as HTMLElement, r = e.getBoundingClientRect();
      delete c.dataset.id;
      Object.assign(c.style, { left: `${(r.left - (at?.left ?? 0)) / k}px`, top: `${(r.top - (at?.top ?? 0)) / k}px` });
      copy.append(c);
    });
    const hide = (v: string) => [...find(), ...names].forEach(e => { e.style.visibility = v; });
    hide('hidden');
    return { copy, place, land: () => {
      hide('');
      const row = rowsOf(host, id).find(r => r.els[0].dataset.run === run);
      if (!row) return;
      dry(row, 0);
      named(row, 0);
    } };
  });
}

/** what a drawn figure is made of on the paper: its lines and its labels (not its caption) */
export const figureParts = (host: HTMLElement, id: string) => [...host.querySelectorAll<HTMLElement>(`.tx-path[data-id="${id}"], .tx-m[data-id="${id}"]:not([data-run])`)];
const around = (els: HTMLElement[]): DOMRect | null => {
  const rs = els.map(e => (e.classList.contains('tx-path') && !e.classList.contains('cut') ? e.firstElementChild! : e).getBoundingClientRect()).filter(r => r.width || r.height);
  if (!rs.length) return null;
  const l = Math.min(...rs.map(r => r.left)), t = Math.min(...rs.map(r => r.top));
  return new DOMRect(l, t, Math.max(...rs.map(r => r.right)) - l, Math.max(...rs.map(r => r.bottom)) - t);
};
/** the figure as the graph sends it over, whole */
export function figureLands(host: HTMLElement, id: string): Landing | undefined {
  const k = host.getBoundingClientRect().width / host.offsetWidth || 1, find = () => figureParts(host, id), els = find(), at = around(els), page = els[0]?.parentElement?.getBoundingClientRect();
  if (!at || !page) return undefined;
  const copy = document.createElement('div');
  copy.className = 'tx-page tx-gone tx-figure';
  copy.dataset.w = String(at.width / k);
  Object.assign(copy.style, { width: `${at.width / k}px`, height: `${at.height / k}px` });
  for (const e of els) {
    const c = e.cloneNode(true) as HTMLElement;
    delete c.dataset.id;
    Object.assign(c.style, { left: `${parseFloat(e.style.left) - (at.left - page.left) / k}px`, top: `${parseFloat(e.style.top) - (at.top - page.top) / k}px` });
    copy.append(c);
  }
  const hide = (v: string) => find().forEach(e => { e.style.visibility = v; });
  hide('hidden');
  return { copy, place: () => around(find()), land: () => hide('') };
}

/** a piece on its way. (A symbol inside a line can't be transformed: it is moved by its place) */
function move(p: Piece, dx: number, dy: number, opts: KeyframeAnimationOptions, over = 0) {
  const at = getComputedStyle(p.el).position;
  if (at !== 'static' && at !== 'relative') return;
  p.el.style.position = 'relative';
  // (a large ∫ is set a little off its line: that stays, and the way is added to it)
  p.el.animate([{ left: `${dx}px`, top: `${dy}px` }, { left: '0', top: '0' }], { ...opts, composite: at === 'relative' ? 'add' : 'replace' });
  if (over) p.el.animate([{ top: '0' }, { top: `${-over}px` }, { top: '0' }], { ...opts, composite: 'add', easing: 'ease-in-out' });
}

/** each piece of a row comes from where it was in another, or, new there, rises into place. What the other
 *  row had and this one doesn't goes into the new pieces nearest to it (gone: that row is off the paper) */
function travel(row: Row, from: Row, wait: number, gone: boolean) {
  if (row.pieces.length * from.pieces.length > 60000) return;
  const how = trace(row, from), opts = { duration: ms(400), delay: wait, easing: SMOOTH, fill: 'backwards' as const };
  row.pieces.forEach((p, i) => {
    const o = from.pieces[how[i].from];
    if (p.bar) p.el.animate([{ transformOrigin: '50% 50%', transform: o ? `translate(${o.x + o.w / 2 - p.x - p.w / 2}px, ${o.y - p.y}px) scaleX(${o.w / p.w})` : 'scaleX(0)' }, { transform: 'none' }], opts);
    else if (o) {
      const dx = o.x - p.x;
      // what changes places goes over the others, not through them
      move(p, dx, o.y - p.y, opts, how[i].how === 'moved' && Math.abs(dx) > p.w ? Math.min(9, Math.abs(dx) * 0.18) : 0);
    } else {
      p.el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.15 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { ...opts, easing: 'linear' });
      move(p, 0, 5, opts);
    }
  });
  if (gone) leave(from, new Set(how.map(h => h.from)), row.pieces.filter((_, i) => how[i].from < 0), row.page);
}

/** the pieces of a row that is off the paper which nothing came from, going out: into the nearest new one,
 *  or, for a whole row left out, up into the line above */
function leave(row: Row, went: Set<number>, into: Piece[], page: [number, number]) {
  const host = row.els[0].ownerDocument.querySelector('.tx-paper:not([hidden])'), at = host?.getBoundingClientRect();
  if (!host || !at || row.els.some(e => e.isConnected)) return;
  const layer = document.createElement('div'), k = at.width / (host as HTMLElement).offsetWidth || 1;
  layer.className = 'tx-page tx-gone';
  layer.style.left = `${page[0] - at.left / k}px`;
  layer.style.top = `${page[1] - at.top / k}px`;
  if (!row.live) layer.style.color = 'var(--ink)';
  for (const e of row.els) layer.append(e);
  host.append(layer);
  const time = { duration: ms(260), fill: 'forwards' as const };
  row.pieces.forEach((p, i) => {
    if (went.has(i)) { p.el.style.visibility = 'hidden'; return; }
    const to = into.reduce<Piece | null>((a, q) => (!a || Math.abs(q.x - p.x) < Math.abs(a.x - p.x) ? q : a), null);
    p.el.animate([{ opacity: 1 }, { opacity: 0 }], { ...time, easing: 'ease-in' });
    if (p.bar || getComputedStyle(p.el).position !== 'static') return;
    p.el.style.position = 'relative';
    p.el.animate([{ left: '0', top: '0' }, to ? { left: `${to.x + to.w / 2 - p.x - p.w / 2}px`, top: `${to.y - p.y}px` } : { left: '0', top: '-12px' }], { ...time, easing: SMOOTH });
  });
  setTimeout(() => layer.remove(), time.duration);
}

/** the stage's colour dries to ink, in the order it is read */
export function dry(row: Row, wait: number) {
  const x0 = Math.min(...row.pieces.map(p => p.x)), w = Math.max(1, ...row.pieces.map(p => p.x - x0));
  const wet = (el: HTMLElement, late: number) => el.animate([{ color: 'var(--sel)' }, { color: 'var(--ink)' }], { duration: ms(420), delay: wait + late, easing: 'ease-out', fill: 'backwards' });
  for (const p of row.pieces) wet(p.el, ms(260) * (p.x - x0) / w);
  for (const n of row.names) wet(n, ms(260));
}
/** its move's name rises into place beside it */
function named(row: Row, wait: number) {
  for (const n of row.names) n.animate([{ transform: 'translateY(4px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: ms(260), delay: wait, easing: SMOOTH, fill: 'backwards' });
}

/** a row of a derivation played, in two beats: what the row above is about to lose lights up; then (come) the
 *  row comes out of it, what is new or somewhere else in it standing out until it has been read */
export function unfold(row: Row, above: Row): { come: () => void } {
  const how = trace(row, above), stays = new Set(how.filter(h => h.how === 'kept').map(h => h.from));
  const lit = (p: Piece, ...at: [string, number][]) => p.el.animate(at.map(([c, t]) => ({ color: `var(--${c})`, offset: t / at[at.length - 1][1] })), { duration: ms(at[at.length - 1][1]), fill: 'backwards' });
  // a row that starts at its = goes on from the right side above: its left side isn't lost
  const from = relOf(row.pieces.map(p => p.key)) === 0 ? relOf(above.pieces.map(p => p.key)) : 0;
  above.pieces.forEach((p, i) => { if (i >= from && !stays.has(i)) lit(p, ['ink', 0], ['sel', 200], ['sel', 550], ['ink', 1000]); });
  return { come: () => {
    row.pieces.forEach((p, i) => { if (how[i].how !== 'kept') lit(p, ['sel', 0], ['sel', 950], ['ink', 1500]); });
    travel(row, above, 0, false);
    named(row, ms(260));
  } };
}

/** the rows of a line of maths were set again. was: how they stood before. The ones new on the paper come
 *  one after another, each out of the row above it, or out of the one it stands in place of */
export function flow(host: HTMLElement, id: string, was: Row[]) {
  const known = new Map(was.map(r => [r.says, r]));
  // (a new row the page slides in as a whole is let go: its pieces travel by themselves)
  for (const r of rowsOf(host, id)) if (!known.has(r.says)) r.els.forEach(e => e.getAnimations().forEach(a => a.cancel()));
  const now = rowsOf(host, id), says = new Set(now.map(r => r.says)), off = new Set(was.filter(r => !says.has(r.says))), stood = was.find(r => r.live);
  const above = now[0]?.page ?? [0, 0];
  let k = 0;
  now.forEach((r, i) => {
    const old = known.get(r.says), wait = ms(70) * k;
    if (old) { if (old.live && !r.live) dry(r, wait); return; }
    const from = r.live ? stood ?? now[i - 1] : was.length === now.length && off.has(was[i]) ? was[i] : now[i - 1];
    if (from) travel(r, from, wait, off.delete(from));
    named(r, wait);
    if (!r.live) { dry(r, wait); k++; }
  });
  for (const r of off) leave(r, new Set(), [], above);
}
