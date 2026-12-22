// Where a caret can stand on the typeset pages, and how it moves: every gap between two letters of a
// word, both ends of every word, both sides of every inline formula, and the start of an empty line.
// Pure (the pages layout() made, and the fonts' TeX metrics). Lengths in TeX points on the paper.
import { Page, PAPER } from './layout';
import { measure } from './metrics';

/** a place in the document: block `id`, run `run`, character `at` (a formula's run: 0 before, 1 after) */
export interface Pos { id: string; run: number; at: number }
/** a place as it is drawn: its page, x, its line's baseline, and the line's height and depth around it */
export interface Stop extends Pos { page: number; x: number; y: number; h: number; d: number }

/** every place a caret can stand, page by page, in reading order (lines top to bottom, left to right) */
export function stops(pages: Page[]): Stop[] {
  const out: Stop[] = [];
  pages.forEach((p, page) => {
    const here: Stop[] = [];
    for (const d of p.draws) {
      if (d.k === 'text' && d.atom && d.id && d.from !== undefined) {
        // a footnote's mark is one place wide, as a formula is: before it and after it
        const sz = d.face.size / 0.7, w = measure(d.face, d.s).w;
        here.push({ id: d.id, run: d.from, at: 0, page, x: d.x, y: d.y, h: 0.75 * sz, d: 0.25 * sz }, { id: d.id, run: d.from, at: 1, page, x: d.x + w, y: d.y, h: 0.75 * sz, d: 0.25 * sz });
      } else if (d.k === 'text' && d.ref && d.id && d.from !== undefined && d.at !== undefined) {
        // (so is a reference: its first word and its last hold the two)
        const sz = d.face.size, on = { id: d.id, run: d.from, page, y: d.y, h: 0.75 * sz, d: 0.25 * sz };
        if (!d.at) here.push({ ...on, at: 0, x: d.x });
        if (d.at + d.s.length >= d.ref) here.push({ ...on, at: 1, x: d.x + measure(d.face, d.s).w });
      } else if (d.k === 'text' && d.id && d.from !== undefined && d.at !== undefined) {
        const sz = d.face.size;
        for (let k = 0; k <= d.s.length; k++) {
          here.push({ id: d.id, run: d.from, at: d.at + k, page, x: d.x + (k ? measure(d.face, d.s.slice(0, k)).w : 0), y: d.y, h: 0.75 * sz, d: 0.25 * sz });
        }
      } else if (d.k === 'math' && d.id && d.from !== undefined && !d.display) {
        here.push({ id: d.id, run: d.from, at: 0, page, x: d.x, y: d.y, h: Math.max(d.h, 7.5), d: Math.max(d.d, 2.5) });
        here.push({ id: d.id, run: d.from, at: 1, page, x: d.x + d.w, y: d.y, h: Math.max(d.h, 7.5), d: Math.max(d.d, 2.5) });
      }
    }
    here.sort((a, b) => a.y - b.y || a.x - b.x);
    out.push(...here);
  });
  return out;
}

const same = (a: Pos, b: Pos) => a.id === b.id && a.run === b.run && a.at === b.at;

/** where a place is drawn (the first of its stops: a place at a line's end is also the next one's start) */
export function find(all: Stop[], p: Pos): Stop | undefined {
  return all.find(s => same(s, p));
}

/** the lines: stops that share a page and a baseline */
function lines(all: Stop[]): Stop[][] {
  const out: Stop[][] = [];
  for (const s of all) {
    const last = out[out.length - 1];
    if (last && last[0].page === s.page && Math.abs(last[0].y - s.y) < 0.5) last.push(s); else out.push([s]);
  }
  return out;
}

const nearest = (line: Stop[], x: number) => line.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));

/** the place nearest a point on a page: the line whose band (height above, depth below) is nearest,
 *  then the stop nearest across it */
export function hit(all: Stop[], page: number, x: number, y: number): Stop | undefined {
  let best: Stop[] | undefined, bd = Infinity;
  for (const ln of lines(all)) {
    if (ln[0].page !== page) continue;
    const top = ln[0].y - Math.max(...ln.map(s => s.h)), bot = ln[0].y + Math.max(...ln.map(s => s.d));
    const dist = y < top ? top - y : y > bot ? y - bot : 0;
    if (dist < bd) { bd = dist; best = ln; }
  }
  return best && nearest(best, x);
}

/** the place a line up (-1) or down (+1), nearest the column `x` the caret keeps while it moves */
export function vertical(all: Stop[], from: Pos, dir: -1 | 1, x: number): Stop | undefined {
  const ls = lines(all);
  const li = ls.findIndex(l => l.some(s => same(s, from)));
  const to = ls[li + dir];
  return li < 0 || !to ? undefined : nearest(to, x);
}

/** the place a screen (`by` points) up or down, in that column: a line on at least */
export function screenful(all: Stop[], from: Pos, dir: -1 | 1, by: number, x: number): Stop | undefined {
  const ls = lines(all), li = ls.findIndex(l => l.some(s => same(s, from)));
  if (li < 0) return undefined;
  const y = (l: Stop[]) => l[0].page * PAPER.h + l[0].y;
  let k = li + dir;
  while (ls[k + dir] && Math.abs(y(ls[k + dir]) - y(ls[li])) <= by) k += dir;
  return ls[k] && nearest(ls[k], x);
}

/** the start (-1) or end (+1) of the line a place is on */
export function lineEnd(all: Stop[], from: Pos, dir: -1 | 1): Stop | undefined {
  const l = lines(all).find(l => l.some(s => same(s, from)));
  return l && (dir < 0 ? l[0] : l[l.length - 1]);
}
