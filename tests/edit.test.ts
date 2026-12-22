import { describe, it, expect } from 'vitest';
import { Doc, PBlock } from '../src/doc/model';
import { insert, insertMath, insertRef, setMath, erase, split, step, wordStep, start, end, writable, plainBrackets, shortcut, eraseRange, styleRange, rangeText, wordAt, compare, toFlat, Pos } from '../src/doc/edit';

const doc = (): Doc => ({ v: 1, title: 'T', author: 'A', date: '', blocks: [
  { id: 'h', k: 'h', text: 'Intro' },
  { id: 'p', k: 'p', runs: [{ t: 'text', s: 'ab ' }, { t: 'math', latex: 'x' }, { t: 'text', s: ' cd' }] },
  { id: 'q', k: 'p', runs: [] },
] });
const words = (d: Doc, id: string) => (d.blocks.find(b => b.id === id) as PBlock).runs.map(r => (r.t === 'text' ? r.s : `$${r.t === 'math' ? r.latex : ''}$`)).join('');

describe('writing on the paper', () => {
  it('types into words, beside a formula, into an empty paragraph, a heading and the title', () => {
    const d = doc();
    let p = insert(d, { id: 'p', run: 0, at: 1 }, 'X');
    expect(words(d, 'p')).toBe('aXb $x$ cd');
    expect(p).toEqual({ id: 'p', run: 0, at: 2 });
    insert(d, { id: 'q', run: 0, at: 0 }, 'new');
    expect(words(d, 'q')).toBe('new');
    insert(d, { id: 'h', run: 0, at: 5 }, 's');
    expect((d.blocks[0] as { text: string }).text).toBe('Intros');
    p = insert(d, { id: 'title', run: 0, at: 1 }, 'he');
    expect(d.title).toBe('The');
    insert(d, { id: 'date', run: 0, at: 0 }, 'May');
    expect(d.date).toBe('May');
  });
  it('moves over a formula in one step and across blocks', () => {
    const d = doc();
    expect(step(d, { id: 'p', run: 0, at: 3 }, 1)).toEqual({ id: 'p', run: 2, at: 0 });
    expect(step(d, { id: 'p', run: 2, at: 0 }, -1)).toEqual({ id: 'p', run: 0, at: 3 });
    expect(step(d, end(d, 'h'), 1)).toEqual(start(d, 'p'));
    expect(step(d, start(d, 'p'), -1)).toEqual(end(d, 'h'));
    expect(writable(d)).toEqual(['title', 'author', 'date', 'h', 'p', 'q']);
  });
  it('Backspace and Delete take a letter or a whole formula; at the start they join blocks', () => {
    const d = doc();
    let p = erase(d, { id: 'p', run: 2, at: 0 }, -1);
    expect(words(d, 'p')).toBe('ab  cd');
    expect(p).toEqual({ id: 'p', run: 0, at: 3 });
    p = erase(d, p, -1);
    expect(words(d, 'p')).toBe('ab cd');
    p = erase(d, start(d, 'q'), -1);
    expect(d.blocks.map(b => b.id)).toEqual(['h', 'p']);
    expect(p).toEqual(end(d, 'p'));
    erase(d, start(d, 'p'), 1);
    expect(words(d, 'p')).toBe('b cd');
  });
  it('Enter splits a paragraph, keeps the list, and an empty item leaves the list', () => {
    const d = doc();
    const p = split(d, { id: 'p', run: 2, at: 1 });
    expect(words(d, 'p')).toBe('ab $x$ ');
    expect(words(d, p.id)).toBe('cd');
    (d.blocks[2] as PBlock).list = 'ul';
    const q = split(d, end(d, d.blocks[2].id));
    expect(d.blocks[3].list).toBe('ul');
    split(d, q);
    expect(d.blocks[3].list).toBeUndefined();
  });
  it('a formula goes in where the caret is', () => {
    const d = doc();
    const p = insertMath(d, { id: 'p', run: 2, at: 1 }, 'y');
    expect(words(d, 'p')).toBe('ab $x$ $y$cd');
    expect(p).toEqual({ id: 'p', run: 3, at: 0 });
  });
});

describe('by words', () => {
  const d = (): Doc => ({ v: 1, title: 'T', author: '', date: '', blocks: [
    { id: 'p', k: 'p', runs: [{ t: 'text', s: "It's a well-known  fact, " }, { t: 'math', latex: 'x' }, { t: 'text', s: ' too' }] },
    { id: 'q', k: 'p', runs: [{ t: 'text', s: 'Next' }] },
  ] });
  const walk = (from: Pos, dir: -1 | 1, n: number) => {
    const doc = d(), out: string[] = [];
    for (let p = from, k = 0; k < n; k++) { p = wordStep(doc, p, dir); out.push(p.id + toFlat(doc, p)); }
    return out;
  };
  it('goes to the start of each word, over a formula whole, and into the next paragraph', () => {
    expect(walk({ id: 'p', run: 0, at: 0 }, 1, 10)).toEqual(['p5', 'p7', 'p11', 'p12', 'p19', 'p23', 'p25', 'p27', 'p30', 'q0']);
  });
  it('and back the same way', () => {
    expect(walk({ id: 'q', run: 0, at: 4 }, -1, 5)).toEqual(['q0', 'p30', 'p27', 'p25', 'p23']);
    expect(walk({ id: 'p', run: 0, at: 9 }, -1, 1)).toEqual(['p7']);
  });
});

describe('formulas as a paper writes them', () => {
  it('brackets are plain unless something tall is inside', () => {
    expect(plainBrackets('f\\left(x,y\\right)')).toBe('f(x,y)');
    expect(plainBrackets('\\left(\\left[a\\right]+1\\right)^2')).toBe('([a]+1)^2');
    expect(plainBrackets('\\left(\\frac{1}{2}\\right)+\\left(x\\right)')).toBe('\\left(\\frac{1}{2}\\right)+(x)');
    expect(plainBrackets('\\left(1+\\left(\\frac{a}{b}\\right)\\right)')).toBe('\\left(1+\\left(\\frac{a}{b}\\right)\\right)');
    expect(plainBrackets('\\left\\{x\\right\\}')).toBe('\\{x\\}');
  });
});

describe('marks at the start of a line', () => {
  it('# and ## make sections, - and 1. lists; elsewhere a space is a space', () => {
    const d = doc();
    insert(d, start(d, 'q'), '##');
    expect(shortcut(d, end(d, 'q'), ' ')).toEqual({ id: 'q', run: 0, at: 0 });
    expect(d.blocks[2]).toEqual({ id: 'q', k: 'h', text: '', level: 2 });
    d.blocks.push({ id: 'r', k: 'p', runs: [{ t: 'text', s: '1.' }] });
    shortcut(d, end(d, 'r'), ' ');
    expect(d.blocks[3]).toEqual({ id: 'r', k: 'p', runs: [], list: 'ol' });
    expect(shortcut(d, end(d, 'p'), ' ')).toBeNull();
  });
});

describe('a stretch of the paper', () => {
  it('deletes inside a line, and across lines (what stood between goes)', () => {
    const d = doc();
    expect(compare(d, { id: 'p', run: 2, at: 1 }, { id: 'p', run: 0, at: 1 })).toBe(1);
    expect(rangeText(d, { id: 'p', run: 0, at: 1 }, { id: 'p', run: 2, at: 2 })).toBe('b $x$ c');
    let p = eraseRange(d, { id: 'p', run: 2, at: 2 }, { id: 'p', run: 0, at: 1 });
    expect(words(d, 'p')).toBe('ad');
    expect(p).toEqual({ id: 'p', run: 0, at: 1 });
    const e = doc();
    p = eraseRange(e, { id: 'h', run: 0, at: 2 }, { id: 'p', run: 0, at: 1 });
    expect(e.blocks.map(b => b.id)).toEqual(['h', 'q']);
    expect((e.blocks[0] as { text: string }).text).toBe('Inb $x$ cd');
  });
  it('bold on, then off again; the word around the caret', () => {
    const d = doc();
    styleRange(d, { id: 'p', run: 0, at: 0 }, { id: 'p', run: 2, at: 3 }, 'b');
    const runs = (d.blocks[1] as PBlock).runs;
    expect(runs.filter(r => r.t === 'text').every(r => r.t === 'text' && r.b)).toBe(true);
    styleRange(d, { id: 'p', run: 0, at: 0 }, { id: 'p', run: 2, at: 3 }, 'b');
    expect((d.blocks[1] as PBlock).runs.some(r => r.t === 'text' && r.b)).toBe(false);
    expect(rangeText(d, ...wordAt(d, { id: 'p', run: 2, at: 2 }))).toBe('cd');
  });
});

describe('maths in a heading, the title and the authors', () => {
  const page = (): Doc => ({ title: 'Decay', author: 'Ann \\and Bob', date: '\\today', blocks: [{ id: 'h', k: 'h', level: 1, text: 'On spaces' }, { id: 'p', k: 'p', runs: [{ t: 'text', s: 'Words' }] }] } as unknown as Doc);
  it('a formula goes in where the caret is, and what is written in it is the words\'', () => {
    const d = page(), p = insertMath(d, { id: 'h', run: 0, at: 3 }, '');
    expect(p).toMatchObject({ id: 'h', run: 1 });
    setMath(d, 'h', 1, 'L^p');
    expect((d.blocks[0] as { text: string }).text).toBe('On $L^p$spaces');
    setMath(d, 'h', 1, null);
    expect((d.blocks[0] as { text: string }).text).toBe('On spaces');
    insertMath(d, end(d, 'title'), 'x^2');
    expect(d.title).toBe('Decay$x^2$');
  });
  it('⌫ takes a formula, \\today or the \\and between two authors in one step', () => {
    const d = page();
    erase(d, end(d, 'date'), -1);
    expect(d.date).toBe('');
    erase(d, { id: 'author', run: 2, at: 0 }, -1);
    expect(d.author).toBe('AnnBob');
  });
  it('a reference goes in a heading', () => {
    const d = page();
    insertRef(d, end(d, 'h'), 's');
    expect((d.blocks[0] as { text: string }).text).toBe('On spaces\\ref{s}');
  });
});
