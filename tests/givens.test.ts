// Facts put to use (engine/givens.ts): put in wherever they are written, and a line that hides them
// written with them first, for any line that can be.
import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { find, Eq } from '../src/engine/ast';
import { givenMoves, isFact, useGiven, writeWith } from '../src/engine/givens';
import { isErr } from '../src/engine/moves';

const E = (s: string) => parseEquation(s, true);
const F = (...s: string[]) => s.map(E);
const lines = (src: string, ...facts: string[]) => givenMoves(E(src), F(...facts), null).map(m => toText(m.step.eq));

describe('a fact put in', () => {
  it('wherever it is written, also inside a longer sum or product, in any order', () => {
    const r = useGiven(E('(x + y)^2 - 2 x y'), null, E('x y = 10'));
    expect(!isErr(r) && toText(r.eq)).toBe('(x + y)^2 − 2·10');
    const s = useGiven(E('sin(y + x) + 3(x + y)'), null, E('x + y = 7'));
    expect(!isErr(s) && toText(s.eq)).toBe('sin(7) + 3·7');
    const t = useGiven(E('a + x + b + y'), null, E('x + y = 7'));
    expect(!isErr(t) && toText(t.eq)).toBe('a + 7 + b');
  });
  it('only what is there, and never a number for a sum', () => {
    expect(isErr(useGiven(E('x + 2y'), null, E('x + y = 7')))).toBe(true);
    expect(isErr(useGiven(E('7 + z'), null, E('x + y = 7')))).toBe(true);
  });
  it('a letter by its value, and a name for what it stands for', () => {
    expect(lines('x^2 + 3x', 'x = 2')).toContain('2^2 + 3·2');
    expect(lines('(x^2 + 1)^3', 'u = x^2 + 1')).toContain('u^3');
  });
  it('only in the piece aimed at', () => {
    const e = E('(x + y) + 2(x + y)^3');
    let id = ''; const look = (n: Eq['lhs']) => { if (n.k === 'pow') id = n.id; }; (e.lhs.k === 'add' ? e.lhs.terms : [e.lhs]).forEach(t => { if (t.k === 'mul') t.factors.forEach(look); });
    expect(find(e, id)).toBeTruthy();
    const r = useGiven(e, id, E('x + y = 7'));
    expect(!isErr(r) && toText(r.eq)).toBe('x + y + 2·7^3');
  });
});

describe('a line written with the facts', () => {
  const s = 'x + y = 7', p = 'x y = 10';
  it.each([
    ['x^2 + y^2', [s, p], '(x + y)^2 − 2x y'],
    ['x^3 + y^3', [s, p], '(x + y)^3 − 3(x + y) x y'],
    ['x^4 + y^4', [s, p], null],
    ['1/x + 1/y', [s, p], '(x + y)/(x y)'],
    ['x/y + y/x', [s, p], '((x + y)^2 − 2x y)/(x y)'],
    ['a^2 - b^2', ['a + b = 9', 'a - b = 3'], '(a + b)(a − b)'],
    ['t^2 + 1/t^2', ['t + 1/t = 5'], '(t + 1/t)^2 − 2'],
    ['t^3 + 1/t^3', ['t + 1/t = 5'], '(t + 1/t)^3 − 3(t + 1/t)'],
    ['x^2 + y^2 + z^2', ['x + y + z = 6', 'x y + y z + z x = 11'], null],
    ['4x^2 + 6x + 1', ['2x^2 + 3x = 5'], '2(2x^2 + 3x) + 1'],
  ])('%s', (src, facts, want) => {
    const got = lines(src, ...facts);
    expect(got.length, 'something to do').toBeGreaterThan(0);
    if (want) expect(got[0].replace(/\s/g, '')).toBe(want.replace(/\s/g, ''));
  });
  it('then the facts go in, and it is a number', () => {
    let e = E('x^2 + y^2');
    for (let k = 0; k < 3; k++) e = givenMoves(e, F(s, p), null)[0].step.eq;
    expect(toText(e)).toBe('7^2 − 2·10');
  });
  it('what no facts can say stays as it is', () => {
    expect(writeWith(E('x^2 + 3y').lhs, [E('x + y').lhs, E('x y').lhs])).toBeNull();
    expect(lines('z^2 + 1', s, p)).toEqual([]);
  });
  it('aimed at a piece no fact says anything about, the rest of the line is looked at', () => {
    const e = useGiven(E('(x + y)^2 - 2 x y'), null, E(s));
    if (isErr(e)) throw new Error(e.error);
    expect(toText(find(e.eq, e.select!)!)).toBe('7');
    expect(toText(givenMoves(e.eq, F(s, p), e.select!)[0].step.eq)).toBe('7^2 − 2·10');
  });
  it('says which facts each move leans on', () => {
    expect(givenMoves(E('x^2 + y^2'), F(s, p), null)[0].facts).toEqual([0, 1]);
  });
});

it('a fact is an equality about a letter', () => {
  expect(isFact(E('x + y = 7'))).toBe(true);
  expect(isFact(E('2 + 2 = 4'))).toBe(false);
  expect(isFact(E('x < 3'))).toBe(false);
  expect(isFact(E('x^2 + 1'))).toBe(false);
});
