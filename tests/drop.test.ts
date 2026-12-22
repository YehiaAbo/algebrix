// Maths let go over the page (src/doc/drop.ts): on words it goes between two of them, elsewhere on a line of its own.
import { describe, it, expect } from 'vitest';
import { dropAt, put } from '../src/doc/drop';
import type { Block, Doc, Run } from '../src/doc/model';
import { layout, TEXT } from '../src/doc/tex/layout';
import { stops } from '../src/doc/tex/caret';

const p = (id: string, s: string | Run[]): Block => ({ id, k: 'p', runs: typeof s === 'string' ? (s ? [{ t: 'text', s }] : []) : s });
const doc = (...blocks: Block[]): Doc => ({ v: 1, title: 'Untitled', blocks });
const say = (d: Doc) => d.blocks.map(b => (b.k === 'p' ? b.runs.map(r => (r.t === 'math' ? `[${r.latex}]` : r.t === 'text' ? r.s : '?')).join('') : b.k === 'math' ? `<${b.latex}>` : b.k));
const measure = (latex: string) => ({ w: 6 * latex.length, h: 7, d: 2 });
const set = (d: Doc) => { const pages = layout(d, measure); return { pages, all: stops(pages) }; };
/** let go at a point of the first page */
const at = (d: Doc, x: number, y: number) => { const { pages, all } = set(d), to = dropAt(d, all, pages[0].blocks, 0, x, y); put(d, to!, 'z', 'new'); return say(d); };
/** where a letter of a paragraph stands */
const where = (d: Doc, id: string, k: number) => set(d).all.find(s => s.id === id && s.at === k)!;

const WORDS = 'We want the area under the curve between its two roots, so we first look for where it is zero on the line.';

describe('maths put down on the page', () => {
  it('goes between two words, wherever in the paragraph it is let go, with one space each side', () => {
    const base = doc(p('a', WORDS)), all = set(base).all.filter(s => s.id === 'a');
    const right = Math.max(...all.map(s => s.x));
    for (const s of all) {
      const d = doc(p('a', WORDS)), got = at(d, Math.min(s.x, right - 1), s.y - 2);
      expect(got).toHaveLength(1);
      expect(got[0]).toMatch(/(^| )\[z\]($| )/);
      expect(got[0]).not.toMatch(/ {2}/);
      expect(got[0].replace(/ ?\[z\]/, '').trim()).toBe(WORDS);
    }
  });

  it('no space before a comma, and one on each side of another formula', () => {
    const d = doc(p('a', [{ t: 'text', s: 'where ' }, { t: 'math', latex: 'x' }, { t: 'text', s: ', then' }]));
    const m = set(d).all.find(s => s.id === 'a' && s.run === 1 && s.at === 0)!;
    expect(at(d, m.x, m.y - 2)).toEqual(['where [z] [x], then']);
  });

  it('in the margin, past the end of a paragraph, or under it all: a line of its own', () => {
    const two = () => doc(p('a', 'One line.'), p('b', 'Another line.'));
    const a = where(two(), 'a', 0), b = where(two(), 'b', 0);
    expect(at(two(), TEXT.left - 30, a.y - 6)).toEqual(['<z>', 'One line.', 'Another line.']);
    expect(at(two(), TEXT.left - 30, b.y - 6)).toEqual(['One line.', '<z>', 'Another line.']);
    expect(at(two(), TEXT.left + 200, a.y - 2)).toEqual(['One line.', '<z>', 'Another line.']);
    expect(at(two(), TEXT.left + 40, b.y + 200)).toEqual(['One line.', 'Another line.', '<z>', '']);
  });

  it('an empty line there becomes it, and a box keeps it inside', () => {
    expect(at(doc(p('a', '')), TEXT.left + 40, TEXT.top + 60)).toEqual(['<z>', '']);
    const d = doc(p('a', 'One line.'), p('e', ''), p('b', 'Another line.')), e = where(doc(p('a', 'One line.'), p('b', 'Another line.')), 'b', 0);
    expect(at(d, TEXT.left - 30, e.y)).toEqual(['One line.', '<z>', 'Another line.']);
    const box = doc({ ...p('a', 'In the box.'), box: 't' } as Block, { ...p('b', 'Still in it.'), box: 't' } as Block);
    put(box, { k: 'line', before: 1 }, 'z', 'new');
    expect(box.blocks[1].box).toBe('t');
  });
});
