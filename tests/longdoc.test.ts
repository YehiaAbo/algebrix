// A long document set again after an edit: the pages kept from before and the ones set anew must be
// exactly the pages a fresh setting gives (layout.ts reuses unchanged paragraphs and pages)
import { describe, it, expect } from 'vitest';
import { layout, forgetPages } from '../src/doc/tex/layout';
import { Doc, Block } from '../src/doc/model';

const m = (latex: string) => ({ w: 4 + latex.length * 3, h: 6, d: 2, segs: [{ k: 'box' as const, w: 4 + latex.length * 3, h: 6, d: 2, base: 0 }] });
const words = (n: number) => Array.from({ length: n }, (_, i) => ['the', 'integral', 'of', 'a', 'function', 'over', 'its', 'domain'][(i * 7 + n) % 8]).join(' ');
function book(): Doc {
  const blocks: Block[] = [];
  for (let i = 0; i < 400; i++) {
    if (i % 40 === 0) blocks.push({ id: `h${i}`, k: 'h', text: `Section ${i}` });
    blocks.push({ id: `p${i}`, k: 'p', runs: [{ t: 'text', s: words(30 + (i % 17) * 5) + ' ' }, { t: 'math', latex: `x^${i}` }, { t: 'text', s: ' and so on.' }, ...(i % 50 === 7 ? [{ t: 'note' as const, runs: [{ t: 'text' as const, s: 'A note.' }] }] : [])] });
    if (i % 9 === 0) blocks.push({ id: `m${i}`, k: 'math', latex: `y_${i} = x^2 + ${i}`, lines: i % 18 === 0 ? [{ latex: `= ${i}x`, rule: '' }] : [] });
  }
  return { v: 1, title: 'Long', blocks };
}
const flat = (ps: ReturnType<typeof layout>) => JSON.stringify(ps.map(p => p.draws));

describe('a long document set again after an edit', () => {
  for (const [what, edit] of [
    ['a word typed near the start', (d: Doc) => { const b = d.blocks[3]; if (b.k === 'p' && b.runs[0].t === 'text') b.runs[0].s += 'more words here '; }],
    ['a word typed in the middle', (d: Doc) => { const b = d.blocks.find(x => x.id === 'p200')!; if (b.k === 'p' && b.runs[0].t === 'text') b.runs[0].s = 'x ' + b.runs[0].s; }],
    ['a long paragraph pasted in the middle (pages move on)', (d: Doc) => { d.blocks.splice(220, 0, { id: 'new', k: 'p', runs: [{ t: 'text', s: words(900) }] }); }],
    ['a paragraph taken out', (d: Doc) => { d.blocks.splice(100, 1); }],
    ['a letter at the very end', (d: Doc) => { const b = d.blocks[d.blocks.length - 1]; if (b.k === 'p' && b.runs[2].t === 'text') b.runs[2].s += 'x'; }],
  ] as [string, (d: Doc) => void][]) {
    it(what, () => {
      forgetPages();
      const d = book();
      layout(d, m);
      edit(d);
      const again = layout(d, m);
      forgetPages();
      const fresh = layout(d, m);
      expect(again.length).toBe(fresh.length);
      expect(flat(again)).toBe(flat(fresh));
    });
  }
});
