// What the page says about a piece of work (doc/givens.ts).
import { describe, expect, it } from 'vitest';
import { saidFor, statements } from '../src/doc/givens';
import type { Block, Doc, Run } from '../src/doc/model';

/** words with $maths$ in them */
const runs = (s: string): Run[] => s.split('$').map((t, i): Run => (i % 2 ? { t: 'math', latex: t } : { t: 'text', s: t })).filter(r => r.t === 'math' || !!(r as { s?: string }).s);
let n = 0;
const p = (s: string, more: object = {}): Block => ({ id: `p${n++}`, k: 'p', runs: runs(s), ...more } as Block);
const m = (latex: string, lines: string[] = [], more: object = {}): Block => ({ id: `m${n++}`, k: 'math', latex, lines: lines.map(l => ({ latex: l, rule: 'x' })), ...more } as Block);
const h = (): Block => ({ id: `h${n++}`, k: 'h', text: 'Next' } as Block);
const doc = (...blocks: Block[]): Doc => ({ title: 't', blocks } as unknown as Doc);
/** what holds for the last block */
const for_ = (...bs: Block[]) => saidFor(doc(...bs), bs[bs.length - 1].id).map(s => s.latex.replace(/\s+/g, ' ').trim());

describe('what a problem says', () => {
  it('before the formula, and after it when the words say so', () => {
    expect(for_(p('Given $x + y = 7$ and $xy = 10$, find $x^2 + y^2$.'), m('x^2 + y^2'))).toEqual(['x + y = 7', 'xy = 10']);
    expect(for_(p('Find $x^2 + y^2$ if $x + y = 7$ and $xy = 10$.'), m('x^2 + y^2'))).toEqual(['x + y = 7', 'xy = 10']);
    expect(for_(p('Let $x + y = 7, \\quad xy = 10$.'), p('Find'), m('x^2 + y^2'))).toEqual(['x + y = 7', 'xy = 10']);
  });
  it('not what it asks for', () => {
    expect(for_(p('Given $a + b = 1$, show that $a^2 + b^2 = 1 - 2ab$.'), m('a^2 + b^2'))).toEqual(['a + b = 1']);
    expect(for_(p('Prove $a = b$ if $a^2 = b^2$.'), m('a - b'))).toEqual(['a^2 = b^2']);
  });
  it('never the formula you are on itself', () => {
    expect(for_(p('Solve $x^2 = 4$.'), m('x^2 = 4'))).toEqual([]);
  });
  it('stops at a heading and at another box', () => {
    expect(for_(p('Let $k = 3$.'), h(), p('Let $c = 2$.'), m('c^2'))).toEqual(['c = 2']);
    expect(for_(p('Let $k = 3$.', { box: 'b1' }), p('Let $c = 2$.'), m('c^2'))).toEqual(['c = 2']);
  });
  it('a list item has what stands above the list, and not the other items', () => {
    expect(for_(p('Given $x + y = 7$ find'), p('$a = 1$', { list: 'ol' }), p('$x^2$ where $z = 2$', { list: 'ol' }), m('x^2'))).toEqual(['x + y = 7', 'z = 2']);
  });
  it('the first and last line of work above', () => {
    expect(for_(m('x^2 + y^2', ['=(x + y)^2 - 2xy', '=29']), p('So'), m('x^4 + y^4'))).toEqual(['x^2 + y^2=29']);
  });
  it('keeps where each is written, the same after it is edited', () => {
    const a = p('Given $x + y = 7$ and $xy = 10$, find $x^2$.'), b = m('x^2'), at = (d: Doc) => saidFor(d, b.id).map(s => s.at);
    const was = at(doc(a, b));
    (a as { runs: { latex?: string }[] }).runs[3].latex = 'xy = 12';
    expect(at(doc(a, b))).toEqual(was);
  });
  it('commas inside brackets are not a new statement', () => {
    expect(statements('f(x, y) = x + y')).toEqual(['f(x, y) = x + y']);
  });
});
