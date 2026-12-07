// A key in one paragraph of a long book: the paragraph is set again alone (relayoutPar), or two that
// Enter split or Backspace joined (relayoutPars), and the page around them patched. What they give must
// be what setting the whole book again gives: the same lines, at the same baselines, and what follows
// moved by as much as the book moves it.
import { describe, it, expect } from 'vitest';
import { layout, forgetPages, relayoutPar, relayoutPars, Page, Draw, TEXT } from '../src/doc/tex/layout';
import { Doc, Block, PBlock, MBlock } from '../src/doc/model';
import { readLatex } from '../src/doc/latexin';

const m = (latex: string) => ({ w: 4 + latex.length * 3, h: latex.includes('^') ? 9 : 6, d: 2, segs: [{ k: 'box' as const, w: 4 + latex.length * 3, h: latex.includes('^') ? 9 : 6, d: 2, base: 0 }] });
const words = (n: number) => Array.from({ length: n }, (_, i) => ['the', 'integral', 'of', 'a', 'function', 'over', 'its', 'domain'][(i * 7 + n) % 8]).join(' ');
function book(): Doc {
  const blocks: Block[] = [];
  for (let i = 0; i < 60; i++) {
    if (i % 20 === 0) blocks.push({ id: `h${i}`, k: 'h', text: `Section ${i}` });
    blocks.push({ id: `p${i}`, k: 'p', runs: [{ t: 'text', s: words(40 + (i % 7) * 9) + ' ' }, { t: 'math', latex: `x_${i}` }, { t: 'text', s: ' and so on.' }] });
    if (i % 9 === 4) blocks.push({ id: `m${i}`, k: 'math', latex: `y_${i} = x + ${i}`, lines: [] });
  }
  return { v: 1, title: 'Long', blocks };
}
const idOf = (d: Draw) => (d as { id?: string }).id;
/** a block's baselines on its page, and the first baseline of what follows it there */
function where(pages: Page[], id: string) {
  const pi = pages.findIndex(p => p.draws.some(d => idOf(d) === id));
  const pg = pages[pi], k = pg.blocks.findIndex(b => b.id === id);
  const ys = [...new Set(pg.draws.filter(d => idOf(d) === id).map(d => d.y))].sort((a, b) => a - b);
  const next = pg.blocks[k + 1] && Math.min(...pg.draws.filter(d => idOf(d) === pg.blocks[k + 1].id).map(d => d.y));
  return { pi, ys, next, texts: pg.draws.filter(d => idOf(d) === id && d.k === 'text').map(d => (d as { s: string }).s).join('|') };
}
const text = (d: Doc, id: string) => (d.blocks.find(b => b.id === id) as PBlock).runs[0] as { s: string };
const near = (a: number[], b: number[]) => { expect(a.length).toBe(b.length); a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 4)); };

describe('one paragraph set again alone', () => {
  it('a few letters (its lines as before): the same lines as the whole book set again', () => {
    forgetPages();
    const d = book();
    layout(d, m);
    text(d, 'p30').s = 'abc ' + text(d, 'p30').s;
    const got = relayoutPar('p30', (d.blocks.find(b => b.id === 'p30') as PBlock).runs, m)!;
    forgetPages();
    const w = where(layout(d, m), 'p30');
    expect(got.lines.map(l => l.filter(x => x.k === 'text').map(x => (x as { s: string }).s).join('|')).join('|')).toBe(w.texts);
    near(got.ys.map(y => y + w.ys[0]), w.ys);
  });
  it('a line more: its baselines, and what follows moved down by the shift', () => {
    forgetPages();
    const d = book();
    const before = where(layout(d, m), 'p29');
    text(d, 'p29').s += words(25) + ' ';
    const got = relayoutPar('p29', (d.blocks.find(b => b.id === 'p29') as PBlock).runs, m)!;
    forgetPages();
    const w = where(layout(d, m), 'p29');
    expect(got.ys.length).toBeGreaterThan(before.ys.length);
    expect([w.pi, before.pi, typeof before.next, typeof w.next]).toEqual([before.pi, w.pi, "number", "number"]);
    {
      near(got.ys.map(y => y + before.ys[0] + got.top), w.ys);
      expect(before.next + got.shift).toBeCloseTo(w.next, 4);
    }
  });
  it('a taller first line (x^2) under a display: the first baseline moves as TeX moves it', () => {
    forgetPages();
    const d = book();
    const before = where(layout(d, m), 'p5');
    (d.blocks.find(b => b.id === 'p5') as PBlock).runs.unshift({ t: 'math', latex: 'x^2' });
    const got = relayoutPar('p5', (d.blocks.find(b => b.id === 'p5') as PBlock).runs, m);
    forgetPages();
    const w = where(layout(d, m), 'p5');
    expect(got).not.toBeNull(); expect(w.pi).toBe(before.pi);
    if (got) expect(before.ys[0] + got.top).toBeCloseTo(w.ys[0], 4);
  });
});

describe('Enter and Backspace: two paragraphs where one was, one where two were', () => {
  it('Enter in the middle of a paragraph', () => {
    forgetPages();
    const d = book();
    const before = where(layout(d, m), 'p32');
    const b = d.blocks.find(x => x.id === 'p32') as PBlock, t = b.runs[0] as { s: string };
    const cut = t.s.indexOf(' ', 60);
    const nb: PBlock = { id: 'new', k: 'p', runs: [{ t: 'text', s: t.s.slice(cut + 1) }, ...b.runs.slice(1)] };
    b.runs = [{ t: 'text', s: t.s.slice(0, cut) }];
    d.blocks.splice(d.blocks.indexOf(b) + 1, 0, nb);
    const got = relayoutPars(['p32'], [{ id: 'p32', runs: b.runs }, { id: 'new', runs: nb.runs }], m)!;
    forgetPages();
    const ps = layout(d, m), a = where(ps, 'p32'), n = where(ps, 'new');
    expect([a.pi, n.pi]).toEqual([before.pi, before.pi]);
    {
      near(got.pars[0].ys.map(y => y + before.ys[0]), a.ys);
      near(got.pars[1].ys.map(y => y + before.ys[0]), n.ys);
    }
  });
  it('Backspace joining two paragraphs', () => {
    forgetPages();
    const d = book();
    const before = where(layout(d, m), 'p33');
    const a = d.blocks.find(x => x.id === 'p33') as PBlock, b = d.blocks.find(x => x.id === 'p34') as PBlock;
    a.runs = [...a.runs, ...b.runs];
    d.blocks.splice(d.blocks.indexOf(b), 1);
    const got = relayoutPars(['p33', 'p34'], [{ id: 'p33', runs: a.runs }], m)!;
    forgetPages();
    const w = where(layout(d, m), 'p33');
    expect(w.pi).toBe(before.pi);
    near(got.pars[0].ys.map(y => y + before.ys[0]), w.ys);
  });
});

describe('eqnarray: a row that starts in the right-hand column', () => {
  it('&&\\frac{…}{…} then &=&… stands where the right sides start, not as a left side out in the margin', () => {
    const d = readLatex('\\documentclass{amsart}\\begin{document}\nIn the form\n\\begin{eqnarray*}\n&&\\frac{a+b}{c+d}\\\\\n&=&\\frac{a}{c}\\\\\n&=&1.\n\\end{eqnarray*}\n\\end{document}');
    const mb = d.blocks.find(b => b.k === 'math') as MBlock;
    expect(mb.latex).toBe('{}\\frac{a+b}{c+d}');
    forgetPages();
    const ps = layout(d, m);
    const ds = ps[0].draws.filter(x => x.k === 'math' && idOf(x) === mb.id) as Extract<Draw, { k: 'math' }>[];
    const first = ds.filter(x => (x.from ?? 0) === 0), second = ds.filter(x => x.from === 1);
    // the first row starts where the second row's = starts its right side
    expect(Math.min(...first.map(x => x.x))).toBeCloseTo(Math.max(...second.map(x => x.x)), 4);
  });
  it('a page read before that (no {} on the row): when as a left side it would run into the margin, it stands on the right', () => {
    const long = 'a+b+c+d+e+f+g+h+i+j+k+l+m+n+o+p+q+r+s+t+u+v+w+x+y+z';
    const d: Doc = { v: 1, title: 'x', blocks: [{ id: 'm', k: 'math', latex: `\\frac{${long}}{2}`, lines: [{ latex: `=${long}+${long}`, rule: '' }, { latex: '=1', rule: '' }] } as MBlock] };
    forgetPages();
    const ds = layout(d, m)[0].draws.filter(x => x.k === 'math' && idOf(x) === 'm') as Extract<Draw, { k: 'math' }>[];
    expect(Math.min(...ds.map(x => x.x))).toBeGreaterThanOrEqual(TEXT.left - 1e-6);
  });
});
