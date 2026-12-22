// Where maths let go over the page goes, and the document with it there. On words it goes into the
// sentence, at the gap between two words nearest to it; in the margin, past the end of a paragraph or
// between two of them it is a line of its own. Pure.
import { Block, Doc, MBlock, Run, blockOf } from './model';
import { Pos, insert, insertMath, runsOf } from './edit';
import { Stop, hit } from './tex/caret';
import { Page, TEXT } from './tex/layout';

/** in the words at a place, or a line of its own before the n-th block */
export type Drop = { k: 'words'; at: Pos } | { k: 'line'; before: number };

/** the letters each side of a place ('' at an end of the paragraph, … for a formula) */
function beside(runs: Run[], p: Pos): [string, string] {
  const r = runs[p.run], say = (x: Run | undefined, first: boolean) => (!x ? '' : x.t !== 'text' ? '…' : first ? x.s[0] ?? '' : x.s[x.s.length - 1] ?? '');
  if (r?.t === 'text') return [p.at ? r.s[p.at - 1] : say(runs[p.run - 1], false), p.at < r.s.length ? r.s[p.at] : say(runs[p.run + 1], true)];
  return p.at ? ['…', say(runs[p.run + 1], true)] : [say(runs[p.run - 1], false), '…'];
}

/** what a point of a page (in its points) means. stops, tops: where a caret can stand on it, and its blocks */
export function dropAt(doc: Doc, stops: Stop[], tops: Page['blocks'], page: number, x: number, y: number): Drop | null {
  const s = hit(stops, page, x, y), b = s && blockOf(doc, s.id);
  const own = s ? stops.filter(t => t.id === s.id) : [], last = own[own.length - 1];
  const past = !!s && Math.abs(last.y - s.y) < 0.5 && x > last.x + 16, margin = x < TEXT.left - 4 || x > TEXT.left + TEXT.width + 4;
  if (s && b?.k === 'p' && b.runs.length && !margin && !past && y > s.y - s.h - 3 && y < s.y + s.d + 3) {
    const gaps = own.filter(t => Math.abs(t.y - s.y) < 0.5 && beside(b.runs, t).some(c => c === '' || c === ' '));
    if (gaps.length) { const { id, run, at } = gaps.reduce((a, t) => (Math.abs(t.x - x) < Math.abs(a.x - x) ? t : a)); return { k: 'words', at: { id, run, at } }; }
  }
  const n = (id: string) => doc.blocks.findIndex(q => q.id === id);
  if (b && past && !margin) return { k: 'line', before: n(b.id) + 1 };
  const all = tops.filter(t => n(t.id) >= 0).sort((a, c) => a.top - c.top);
  if (!all.length) return doc.blocks.length === 1 ? { k: 'line', before: 0 } : null;
  const under = all.find(t => (t.top + t.bottom) / 2 > y);
  return { k: 'line', before: under ? n(under.id) : n(all[all.length - 1].id) + 1 };
}

const blank = (b?: Block) => b?.k === 'p' && !b.runs.length && !b.list;
/** the maths written there: which block and which of its formulas it is (id: for a line of its own) */
export function put(doc: Doc, d: Drop, latex: string, id: string): { id: string; run: number } {
  if (d.k === 'line') {
    // an empty line there becomes it
    const at = blank(doc.blocks[d.before]) ? d.before : blank(doc.blocks[d.before - 1]) ? d.before - 1 : -1;
    const up = doc.blocks[d.before - 1], down = doc.blocks[d.before], box = at >= 0 ? doc.blocks[at].box : up?.box === down?.box ? up?.box : undefined;
    const b: MBlock = { id, k: 'math', latex, lines: [], ...(box ? { box } : {}) };
    doc.blocks.splice(at >= 0 ? at : d.before, at >= 0 ? 1 : 0, b);
    // last on the page: an empty line after it, to write on
    if (doc.blocks[doc.blocks.length - 1] === b) doc.blocks.push({ id: `${id}p`, k: 'p', runs: [], ...(box ? { box } : {}) });
    return { id, run: 0 };
  }
  // a space each side of it, but not before a comma or a full stop
  const [before, after] = beside(runsOf(doc, d.at.id), d.at);
  const m = insertMath(doc, before && !/[\s([]/.test(before) ? insert(doc, d.at, ' ') : d.at, latex);
  if (after && !/[\s.,;:!?)\]]/.test(after)) insert(doc, { ...m, at: 1 }, ' ');
  return { id: m.id, run: m.run };
}
