// Writing on the paper, as data: the place a caret stands (block, run, character) and what each key
// does to the document there. Pure, so every key is unit tested; the page (paper.ts) only draws the
// result and the caret. Headings and the title, author and date are written like a paragraph with one
// run of words.
import { sameMarks, titled, Doc, Block, Run, TextRun, blockId, blockOf } from './model';
import { Pos } from './tex/caret';
import { flat, inRuns } from './front';

export type { Pos };
/** the parts of \maketitle written on the paper itself */
export const HEAD_IDS = ['title', 'author', 'date'] as const;
type HeadId = typeof HEAD_IDS[number];
export const isHead = (id: string): id is HeadId => (HEAD_IDS as readonly string[]).includes(id);

/** the blocks a caret writes in, in order: the title, author and date, then paragraphs and headings */
export function writable(doc: Doc): string[] {
  return [...(titled(doc) ? HEAD_IDS : []), ...doc.blocks.filter(b => b.k === 'p' || b.k === 'h').map(b => b.id)];
}

/** a place's runs (of a heading or the title: its words and formulas) */
export function runsOf(doc: Doc, id: string): Run[] {
  if (isHead(id)) return inRuns((id === 'title' ? (doc.title === 'Untitled' ? '' : doc.title) : doc[id]) ?? '');
  const b = blockOf(doc, id);
  if (!b) return [];
  if (b.k === 'p') return b.runs;
  if (b.k === 'h') return inRuns(b.text);
  return [];
}

function setRuns(doc: Doc, id: string, runs: Run[]) {
  if (isHead(id)) { if (id === 'title') doc.title = flat(runs) || 'Untitled'; else doc[id] = flat(runs); return; }
  const b = blockOf(doc, id);
  if (b?.k === 'p') b.runs = runs;
  else if (b?.k === 'h') b.text = flat(runs);
}

/** what the formula at run `run` says, written back; null: it goes */
export function setMath(doc: Doc, id: string, run: number, latex: string | null) {
  const runs = runsOf(doc, id), r = runs[run];
  if (r?.t !== 'math') return;
  if (latex === null) runs.splice(run, 1); else { r.latex = latex; delete r.src; }
  setRuns(doc, id, runs);
}

const runLen = (r: Run | undefined) => (!r ? 0 : r.t === 'text' ? r.s.length : 1);

/** the same place, said the one way the page keeps it: in a run of words where there is one (the end of
 *  words before a formula rather than the formula's start) */
export function normal(doc: Doc, p: Pos): Pos {
  const runs = runsOf(doc, p.id);
  if (!runs.length) return { id: p.id, run: 0, at: 0 };
  let { run, at } = p;
  run = Math.min(Math.max(run, 0), runs.length - 1);
  at = Math.min(Math.max(at, 0), runLen(runs[run]));
  const r = runs[run];
  if (r.t !== 'text') {
    if (at === 0 && runs[run - 1]?.t === 'text') return { id: p.id, run: run - 1, at: runLen(runs[run - 1]) };
    if (at === 1 && runs[run + 1]?.t === 'text') return { id: p.id, run: run + 1, at: 0 };
  }
  return { id: p.id, run, at };
}

/** one character left (-1) or right (+1); a formula is one step; off a block's end, into the next */
export function step(doc: Doc, p: Pos, dir: -1 | 1): Pos {
  const runs = runsOf(doc, p.id);
  let { run, at } = normal(doc, p);
  const r = runs[run];
  if (r && at + dir >= 0 && at + dir <= runLen(r)) return normal(doc, { id: p.id, run, at: at + dir });
  // across into the next run: its first step (a formula: over it)
  const nr = run + dir;
  if (runs[nr]) return normal(doc, { id: p.id, run: nr, at: dir > 0 ? 1 : runLen(runs[nr]) - 1 });
  const ids = writable(doc), i = ids.indexOf(p.id), to = ids[i + dir];
  if (!to) return normal(doc, p);
  return dir > 0 ? start(doc, to) : end(doc, to);
}

const kindOf = (c: string) => (/\s/.test(c) ? 0 : /[\p{L}\p{M}\p{N}'’_]/u.test(c) ? 1 : 2);
/** a word on: over the word (or the signs, or the whole formula) and the spaces after it; back: over the
 *  spaces, then the word. At a paragraph's end, into the next one */
export function wordStep(doc: Doc, p: Pos, dir: -1 | 1): Pos {
  const kinds = runsOf(doc, p.id).flatMap((r, i) => (r.t === 'text' ? r.s.split('').map(kindOf) : [3 + i]));
  let n = toFlat(doc, normal(doc, p));
  if (dir > 0 ? n >= kinds.length : n <= 0) return step(doc, p, dir);
  const next = () => (dir > 0 ? kinds[n] : kinds[n - 1]);
  const over = (k: number) => { while (next() === k) n += dir; };
  if (dir < 0) over(0);
  if (next()) over(next());
  if (dir > 0) over(0);
  return fromFlat(doc, p.id, n);
}

export const start = (doc: Doc, id: string): Pos => normal(doc, { id, run: 0, at: 0 });
export function end(doc: Doc, id: string): Pos {
  const runs = runsOf(doc, id);
  return normal(doc, { id, run: Math.max(0, runs.length - 1), at: runLen(runs[runs.length - 1]) });
}

/** words typed at a place (into the run of words there, or a new one beside a formula); where the
 *  caret goes after them */
export function insert(doc: Doc, p: Pos, s: string): Pos {
  const runs = runsOf(doc, p.id).map(r => ({ ...r }));
  const q = normal(doc, p);
  let { run, at } = q;
  if (!runs.length) { runs.push({ t: 'text', s: '' }); run = 0; at = 0; }
  const r = runs[run];
  // at the end of a link the words go on after it, not into it (as a word processor does)
  if (r.t === 'text' && r.href && at === r.s.length && at > 0) {
    const nx = runs[run + 1];
    if (nx?.t === 'text' && !nx.href) { nx.s = s + nx.s; setRuns(doc, p.id, runs); return { id: p.id, run: run + 1, at: s.length }; }
    const t: TextRun = { ...r, s };
    delete t.href;
    runs.splice(run + 1, 0, t);
    setRuns(doc, p.id, runs);
    return { id: p.id, run: run + 1, at: s.length };
  }
  if (r.t === 'text') {
    r.s = r.s.slice(0, at) + s + r.s.slice(at);
    setRuns(doc, p.id, runs);
    return { id: p.id, run, at: at + s.length };
  }
  // beside a formula with no words there yet: a run of its own
  const k = at === 0 ? run : run + 1;
  runs.splice(k, 0, { t: 'text', s });
  setRuns(doc, p.id, runs);
  return { id: p.id, run: k, at: s.length };
}

/** a formula put in at a place; the caret stands just before it (where its box opens) */
export function insertMath(doc: Doc, p: Pos, latex = ''): Pos {
  const runs = runsOf(doc, p.id).map(r => ({ ...r }));
  const { run, at } = normal(doc, p);
  const r = runs[run];
  let k: number;
  if (!r) { runs.push({ t: 'math', latex }); k = 0; }
  else if (r.t === 'text') {
    const a = r.s.slice(0, at), b = r.s.slice(at);
    const parts: Run[] = [];
    if (a) parts.push({ ...r, s: a });
    k = run + parts.length;
    parts.push({ t: 'math', latex });
    if (b) parts.push({ ...r, s: b });
    runs.splice(run, 1, ...parts);
  } else { k = at === 0 ? run : run + 1; runs.splice(k, 0, { t: 'math', latex }); }
  setRuns(doc, p.id, runs);
  return { id: p.id, run: k, at: 0 };
}

/** a reference (\ref) at a place, where a formula would go; the place after it */
export function insertRef(doc: Doc, p: Pos, to: string): Pos {
  const q = insertMath(doc, p), runs = runsOf(doc, q.id);
  if (runs[q.run]?.t !== 'math') return p;
  setRuns(doc, q.id, runs.map((r, i) => (i === q.run ? { t: 'ref', to } : r)));
  return { id: q.id, run: q.run, at: 1 };
}

/** Backspace (-1) or Delete (+1): the character, or the whole formula, on that side. At a block's
 *  start, Backspace joins it to the block before (a list item first stops being one) */
export function erase(doc: Doc, p: Pos, dir: -1 | 1): Pos {
  const runs = runsOf(doc, p.id);
  const n = toFlat(doc, normal(doc, p)), total = runs.reduce((s, r) => s + flatLen(r), 0);
  const gone = dir < 0 ? n - 1 : n;
  if (gone < 0) return joinBack(doc, p.id);
  if (gone >= total) return joinNext(doc, p.id);
  const out: Run[] = [];
  let k = 0;
  for (const r of runs) {
    const l = flatLen(r);
    if (gone >= k && gone < k + l) { if (r.t === 'text') out.push({ ...r, s: r.s.slice(0, gone - k) + r.s.slice(gone - k + 1) }); }
    else out.push(r);
    k += l;
  }
  setRuns(doc, p.id, mergeText(out));
  return fromFlat(doc, p.id, gone);
}

const flatLen = (r: Run) => (r.t === 'text' ? r.s.length : 1);
/** a place counted as characters from the block's start (a formula counts one) */
export function fromFlat(doc: Doc, id: string, n: number): Pos {
  const runs = runsOf(doc, id);
  for (let i = 0; i < runs.length; i++) {
    const l = flatLen(runs[i]);
    if (n <= l) return normal(doc, { id, run: i, at: runs[i].t === 'text' ? n : n > 0 ? 1 : 0 });
    n -= l;
  }
  return end(doc, id);
}
export function toFlat(doc: Doc, p: Pos): number {
  const runs = runsOf(doc, p.id);
  return runs.slice(0, p.run).reduce((s, r) => s + flatLen(r), 0) + p.at;
}

function mergeText(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (r.t === 'text' && !r.s) continue;
    const last = out[out.length - 1];
    if (r.t === 'text' && last?.t === 'text' && sameMarks(last, r)) out[out.length - 1] = { ...last, s: last.s + r.s };
    else out.push(r);
  }
  return out;
}

/** Backspace at a block's start: a list item becomes a plain paragraph; else the block joins the one
 *  before it (a heading's words come along as words) */
function joinBack(doc: Doc, id: string): Pos {
  const i = doc.blocks.findIndex(b => b.id === id), b = doc.blocks[i];
  if (!b) return start(doc, id);
  if (b.list) { delete b.list; delete b.label; return start(doc, id); }
  const ids = writable(doc), prev = ids[ids.indexOf(id) - 1];
  if (!prev || isHead(prev)) return start(doc, id);
  const pb = blockOf(doc, prev)!;
  // only into the block right before (a formula or picture between stays where it is)
  if (doc.blocks[i - 1] !== pb) return start(doc, id);
  const at = toFlat(doc, end(doc, prev));
  setRuns(doc, prev, mergeText([...runsOf(doc, prev), ...runsOf(doc, id)]));
  doc.blocks.splice(i, 1);
  return fromFlat(doc, prev, at);
}
function joinNext(doc: Doc, id: string): Pos {
  const ids = writable(doc), next = ids[ids.indexOf(id) + 1];
  if (!next || isHead(id)) return end(doc, id);
  const j = doc.blocks.findIndex(b => b.id === next);
  if (doc.blocks[j - 1]?.id !== id) return end(doc, id);
  return joinBack(doc, next);
}

/** Enter: the block splits at the place, the rest starts a new paragraph (in the same list and box);
 *  Enter in an empty list item ends the list; in the title, author or date it moves on */
export function split(doc: Doc, p: Pos): Pos {
  if (isHead(p.id)) { const ids = writable(doc); return start(doc, ids[ids.indexOf(p.id) + 1] ?? p.id); }
  const i = doc.blocks.findIndex(b => b.id === p.id), b = doc.blocks[i];
  if (!b) return p;
  const runs = runsOf(doc, p.id);
  if (b.list && !runs.some(r => r.t !== 'text' || r.s)) { delete b.list; delete b.label; return start(doc, p.id); }
  const n = toFlat(doc, normal(doc, p));
  const a: Run[] = [], c: Run[] = [];
  let k = 0;
  for (const r of runs) {
    const l = flatLen(r);
    if (k + l <= n) a.push(r);
    else if (k >= n) c.push(r);
    else { const t = r as TextRun; a.push({ ...t, s: t.s.slice(0, n - k) }); c.push({ ...t, s: t.s.slice(n - k) }); }
    k += l;
  }
  const nb: Block = { id: blockId(), k: 'p', runs: mergeText(c), ...(b.k === 'p' && b.size ? { size: b.size } : {}), ...(b.box ? { box: b.box } : {}), ...(b.list ? { list: b.list } : {}) };
  setRuns(doc, p.id, mergeText(a));
  doc.blocks.splice(i + 1, 0, nb);
  return start(doc, nb.id);
}

/** a space after a mark at the start of an empty paragraph, as in the blocks editor: # a section,
 *  ## a subsection, - or * a bulleted list, 1. a numbered one. The place to write after it, or null */
export function shortcut(doc: Doc, p: Pos, typed: string): Pos | null {
  const i = doc.blocks.findIndex(b => b.id === p.id), b = doc.blocks[i];
  if (typed !== ' ' || b?.k !== 'p' || b.runs.length !== 1 || b.runs[0].t !== 'text') return null;
  const t = b.runs[0].s;
  if (t === '#' || t === '##') doc.blocks[i] = { id: b.id, k: 'h', text: '', ...(t === '##' ? { level: 2 as const } : {}), ...(b.box ? { box: b.box } : {}) };
  else if (t === '-' || t === '*' || t === '1.') { b.runs = []; b.list = t === '1.' ? 'ol' : 'ul'; }
  else return null;
  return start(doc, b.id);
}

/** the formula as a paper writes it: brackets MathQuill grows (\left( \right)) are plain ones when
 *  nothing tall is inside, as an author types f(x, y) (TeX spaces a \left pair like a box) */
export function plainBrackets(t: string): string {
  const pair = /\\left([(\[|]|\\\{)((?:(?!\\left(?![a-zA-Z])|\\right(?![a-zA-Z])).)*)\\right([)\]|]|\\\})/g;
  const tall = /\\(?:d?frac|tfrac|sum|prod|int|iint|oint|begin|binom|lim)(?![a-zA-Z])/;
  // innermost pairs first; a tall one is set aside (as \LEFT) so the pair round it is seen next
  for (let hit = true; hit;) {
    hit = false;
    t = t.replace(pair, (_, a: string, mid: string, b: string) => { hit = true; return tall.test(mid) ? `\\LEFT${a}${mid}\\RIGHT${b}` : `${a}${mid}${b}`; });
  }
  return t.replace(/\\LEFT/g, '\\left').replace(/\\RIGHT/g, '\\right');
}

/* ---------- a stretch of the paper: selecting, deleting, styling, copying ---------- */

/** which of two places comes first in reading order (-1, 0 or 1) */
export function compare(doc: Doc, a: Pos, b: Pos): number {
  const ids = writable(doc), i = ids.indexOf(a.id), j = ids.indexOf(b.id);
  if (i !== j) return i < j ? -1 : 1;
  return Math.sign(toFlat(doc, normal(doc, a)) - toFlat(doc, normal(doc, b)));
}
export const ordered = (doc: Doc, a: Pos, b: Pos): [Pos, Pos] => (compare(doc, a, b) <= 0 ? [a, b] : [b, a]);

/** a block's runs split at two character counts: before, between and after (a formula counts one) */
function cut(runs: Run[], from: number, to: number): { before: Run[]; mid: Run[]; after: Run[] } {
  const before: Run[] = [], mid: Run[] = [], after: Run[] = [];
  let k = 0;
  for (const r of runs) {
    const l = flatLen(r);
    if (r.t !== 'text') (k < from ? before : k < to ? mid : after).push(r);
    else {
      const a = Math.max(0, Math.min(l, from - k)), b = Math.max(0, Math.min(l, to - k));
      if (a > 0) before.push({ ...r, s: r.s.slice(0, a) });
      if (b > a) mid.push({ ...r, s: r.s.slice(a, b) });
      if (b < l) after.push({ ...r, s: r.s.slice(b) });
    }
    k += l;
  }
  return { before, mid, after };
}
const flatOf = (doc: Doc, p: Pos) => toFlat(doc, normal(doc, p));
const total = (doc: Doc, id: string) => runsOf(doc, id).reduce((s, r) => s + flatLen(r), 0);

/** runs (words with their styles, formulas, references) put in at a place; the caret after them */
export function insertRuns(doc: Doc, p: Pos, add: Run[]): Pos {
  const f = flatOf(doc, p), { before, after } = cut(runsOf(doc, p.id), f, f);
  setRuns(doc, p.id, mergeText([...before, ...add, ...after]));
  return fromFlat(doc, p.id, f + add.reduce((s, r) => s + flatLen(r), 0));
}

/** the stretch from a to b, block by block: each block's runs inside it */
export function rangeRuns(doc: Doc, a: Pos, b: Pos): { id: string; runs: Run[] }[] {
  [a, b] = ordered(doc, a, b);
  const ids = writable(doc), i = ids.indexOf(a.id), j = ids.indexOf(b.id);
  return ids.slice(i, j + 1).map(id => {
    const from = id === a.id ? flatOf(doc, a) : 0, to = id === b.id ? flatOf(doc, b) : total(doc, id);
    return { id, runs: cut(runsOf(doc, id), from, to).mid };
  });
}

/** the stretch from a to b taken out: the first block keeps what is before it and takes what is after
 *  it in the last; whatever stood between (lines of maths, pictures too) goes. Where the caret goes */
export function eraseRange(doc: Doc, a: Pos, b: Pos): Pos {
  [a, b] = ordered(doc, a, b);
  const fa = flatOf(doc, a), fb = flatOf(doc, b);
  if (a.id === b.id) {
    const { before, after } = cut(runsOf(doc, a.id), fa, fb);
    setRuns(doc, a.id, mergeText([...before, ...after]));
    return fromFlat(doc, a.id, fa);
  }
  // the title, author and date are each their own: a stretch from one only takes the rest of it
  if (isHead(a.id) || isHead(b.id)) {
    const { before } = cut(runsOf(doc, a.id), fa, total(doc, a.id));
    setRuns(doc, a.id, before);
    return fromFlat(doc, a.id, fa);
  }
  const { before } = cut(runsOf(doc, a.id), fa, Infinity), { after } = cut(runsOf(doc, b.id), fb, fb);
  const ia = doc.blocks.findIndex(x => x.id === a.id), ib = doc.blocks.findIndex(x => x.id === b.id);
  setRuns(doc, a.id, mergeText([...before, ...after]));
  doc.blocks.splice(ia + 1, ib - ia);
  return fromFlat(doc, a.id, fa);
}

/** bold or italic over a stretch: on everywhere, or off where every word of it already has it */
export function styleRange(doc: Doc, a: Pos, b: Pos, key: 'b' | 'i' | 'u', force?: boolean): [Pos, Pos] {
  const a0 = a, b0 = b, fa = flatOf(doc, a), fb = flatOf(doc, b);
  const parts = rangeRuns(doc, a, b).filter(x => doc.blocks.find(y => y.id === x.id)?.k === 'p');
  const texts = parts.flatMap(x => x.runs).filter((r): r is TextRun => r.t === 'text' && !!r.s.trim());
  const on = force ?? (!texts.length || !texts.every(r => r[key]));
  [a, b] = ordered(doc, a, b);
  for (const { id } of parts) {
    const runs = runsOf(doc, id), from = id === a.id ? flatOf(doc, a) : 0, to = id === b.id ? flatOf(doc, b) : total(doc, id);
    const { before, mid, after } = cut(runs, from, to);
    const styled = mid.map(r => {
      if (r.t !== 'text') return r;
      const t: TextRun = { ...r };
      if (on) t[key] = true; else delete t[key];
      return t;
    });
    setRuns(doc, id, mergeText([...before, ...styled, ...after]));
  }
  // runs merge, so the two ends are found again by their character counts (in the order given)
  return [fromFlat(doc, a0.id, fa), fromFlat(doc, b0.id, fb)];
}

/** a link over a stretch (or none, href null); with nothing selected, the address goes in as its own
 *  words, linked. Where the caret goes: after it */
export function linkRange(doc: Doc, a: Pos, b: Pos, href: string | null): Pos {
  [a, b] = ordered(doc, a, b);
  const b0 = blockOf(doc, a.id);
  if (b0?.k !== 'p') return b;
  const from = flatOf(doc, a), to = flatOf(doc, b);
  if (from === to) {
    if (!href) return b;
    const { before, after } = cut(b0.runs, from, from), s = href.replace(/^https?:\/\//, '');
    setRuns(doc, a.id, mergeText([...before, { t: 'text', s, href }, ...after]));
    return fromFlat(doc, a.id, from + s.length);
  }
  const end = a.id === b.id ? to : total(doc, a.id);
  const { before, mid, after } = cut(b0.runs, from, end);
  const linked = mid.map(r => { if (r.t !== 'text') return r; const t: TextRun = { ...r }; if (href) t.href = href; else delete t.href; return t; });
  setRuns(doc, a.id, mergeText([...before, ...linked, ...after]));
  return fromFlat(doc, a.id, end);
}

/** the word around a place (letters, digits and marks of a formula count one) as two places */
export function wordAt(doc: Doc, p: Pos): [Pos, Pos] {
  const q = normal(doc, p), runs = runsOf(doc, p.id), r = runs[q.run];
  const base = toFlat(doc, { ...q, at: 0 });
  if (!r || r.t !== 'text') return [fromFlat(doc, p.id, base), fromFlat(doc, p.id, base + 1)];
  let i = q.at, j = q.at;
  while (i > 0 && /[\w'’-]/.test(r.s[i - 1])) i--;
  while (j < r.s.length && /[\w'’-]/.test(r.s[j])) j++;
  return [fromFlat(doc, p.id, base + i), fromFlat(doc, p.id, base + j)];
}

/** the stretch as plain text with its maths as $…$ (what a LaTeX editor takes), a line per block */
export function rangeText(doc: Doc, a: Pos, b: Pos): string {
  return rangeRuns(doc, a, b).map(x => x.runs.map(r => (r.t === 'text' ? r.s : r.t === 'math' ? `$${r.latex}$` : '')).join('')).join('\n');
}
