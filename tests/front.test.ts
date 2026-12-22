// The title page and the headings as the caret writes in them, and how their file writes them (src/doc/front.ts).
import { describe, expect, it } from 'vitest';
import { cut, fields, flat, follow, headRuns, inRuns, placeIn, plainWords, rewritten, trimmed } from '../src/doc/front';
import { said } from '../src/doc/said';
import { BREAK, HBlock, Run } from '../src/doc/model';

describe('fields: what a title-page command holds', () => {
  it('reads braces inside, a short form, every author, and none that is commented out', () => {
    expect(fields('\\title[Short]{A {big} one \\% done}', 'title')[0]).toMatchObject({ src: 'A {big} one \\% done', short: 'Short' });
    expect(fields('\\author{A}\n%\\author{B}\n\\author{C}', 'author').map(f => f.src)).toEqual(['A', 'C']);
    expect(fields('\\title{A % a } brace\nB}', 'title')[0].src).toBe('A % a } brace\nB');
    expect(fields('\\newcommand{\\t}[1]{\\title{#1}}', 'title')).toEqual([]);
  });
});

describe('the caret goes through words, and over a formula or a reference in one step', () => {
  it('there and back', () => {
    for (const s of ['', 'Plain', 'On $L^p$ spaces', '$x$', 'Ann \\and Bob', '\\today', 'After \\ref{s:a}, more']) expect(flat(inRuns(s))).toBe(s);
    expect(inRuns('On $L^p$ spaces').map(r => r.t)).toEqual(['text', 'math', 'text']);
    expect(inRuns('Ann \\and Bob').map(r => r.t)).toEqual(['text', 'ref', 'text']);
  });
  it('a letter of the words has a place among the runs', () => {
    const r = inRuns('On $L^p$ spaces');
    expect(placeIn(r, 2)).toEqual({ run: 0, at: 2 });
    expect(placeIn(r, 9)).toEqual({ run: 2, at: 1 });
  });
});

describe('follow: words change, how they are written stays', () => {
  const runs: Run[] = [{ t: 'text', s: 'The ' }, { t: 'text', s: 'heat', i: true }, { t: 'text', s: ' equation' }, { t: 'note', runs: [{ t: 'text', s: 'n' }] }];
  it('typing inside a styled word is styled, elsewhere not, and the note stays at its place', () => {
    expect(follow(runs, 'The heats equation')).toMatchObject([{ s: 'The ' }, { s: 'heats', i: true }, { s: ' equation' }, { t: 'note' }]);
    expect(follow(runs, 'heat equation')[0]).toMatchObject({ s: 'heat', i: true });
  });
  it('two changes far apart: what is between them is written as it was', () => {
    const two: Run[] = [{ t: 'text', s: `Decay${BREAK}` }, { t: 'text', s: 'Problem Set 4', size: 'large' }];
    expect(follow(two, `Decay of norms${BREAK}Problem Set 5`)).toEqual([{ t: 'text', s: `Decay of norms${BREAK}` }, { t: 'text', s: 'Problem Set 5', size: 'large' }]);
  });
  it('a name written on keeps its note at its end, a line put under it does not take it along', () => {
    const by: Run[] = [{ t: 'text', s: 'Ann' }, { t: 'note', runs: [] }, { t: 'text', s: ' \\and Bob' }];
    expect(follow(by, 'Ann Lee \\and Bob').map(r => r.t === 'text' ? r.s : r.t)).toEqual(['Ann Lee', 'note', ' \\and Bob']);
    expect(follow(by, `Ann Lee${BREAK}Cairo \\and Bob`).map(r => r.t === 'text' ? r.s : r.t)).toEqual(['Ann Lee', 'note', `${BREAK}Cairo \\and Bob`]);
  });
  it('a formula typed in comes out as one', () => expect(follow([{ t: 'text', s: 'On Lp' }], 'On $L^p$')).toEqual([{ t: 'text', s: 'On ' }, { t: 'math', latex: 'L^p' }]));
  it('a heading without styles is its words', () => {
    const b: HBlock = { id: 'h', k: 'h', level: 1, text: 'On $x$' };
    expect(headRuns(b)).toEqual([{ t: 'text', s: 'On ' }, { t: 'math', latex: 'x' }]);
  });
});

describe('spaces and lines', () => {
  it('several spaces are one, none at the ends of a line', () => expect(flat(trimmed([{ t: 'text', s: `  Big  title ${BREAK} and more ` }]))).toBe(`Big title${BREAK}and more`));
  it('cut into lines, each knowing where it starts', () => {
    const parts = cut([{ t: 'text', s: `One${BREAK}two` }, { t: 'math', latex: 'x' }], /\u2028/);
    expect(parts.map(p => [flat(p.runs), p.at])).toEqual([['One', 0], ['two$x$', 4]]);
  });
});

describe('the title where only letters can stand', () => {
  it('a formula in plain letters', () => {
    const all = {
      'R^n': 'Rⁿ', '\\mathbb{R}^{n+1}': 'ℝⁿ⁺¹', 'L^p(\\mathbb R)': 'Lᵖ(ℝ)', 'x\\to\\infty': 'x → ∞', '\\frac{1}{2}': '1/2', '\\frac12': '1/2',
      '\\operatorname{SL}_2(\\mathbb{Z})': 'SL₂(ℤ)', '\\sqrt{x+1}': '√(x + 1)', 'W^{1,p}': 'W^(1,p)', '\\ell_1': 'ℓ₁', '\\alpha\\text{-stable}': 'α-stable',
      'n \\log n': 'n log n', '\\mathcal{O}(n)': 'O(n)', '\\{a,b\\}': '{a,b}', '\\bar{\\partial}': '∂', 'a=b': 'a = b', 'S^1 \\times S^1': 'S¹ × S¹', '\\left(x\\right)': '(x)', '{': '',
    };
    for (const [latex, plain] of Object.entries(all)) expect(said(latex)).toBe(plain);
    expect(plainWords(`Work in $R^n$${BREAK}Set 4`)).toBe('Work in Rⁿ Set 4');
  });
  it('edited there, its lines and its formulas stay', () => {
    const was = `Work in $R^n$${BREAK}Set 4`;
    expect(rewritten(was, 'Work in Rⁿ Set 5')).toBe(`Work in $R^n$${BREAK}Set 5`);
    expect(rewritten(was, 'Notes in Rⁿ Set 4')).toBe(`Notes in $R^n$${BREAK}Set 4`);
    expect(rewritten(was, 'Work in Rⁿ, again Set 4')).toBe(`Work in $R^n$, again${BREAK}Set 4`);
    // the formula itself changed: it is what the bar says now
    expect(rewritten(was, 'Work in S Set 4')).toBe(`Work in S${BREAK}Set 4`);
    expect(rewritten(was, '')).toBe('');
    expect(rewritten('', 'New')).toBe('New');
  });
});
