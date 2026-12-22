import { describe, expect, it } from 'vitest';
import { Eq, walk } from '../src/engine/ast';
import { factLandings, landings } from '../src/engine/carry';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const at = (e: Eq, t: string) => { let id = ''; walk(e, n => { if (!id && toText(n) === t) id = n.id; }); if (!id) throw new Error(`no ${t} in ${toText(e)}`); return id; };
const spots = (s: string, piece: string) => { const e = parseEquation(s, true); return landings(e, at(e, piece)).map(l => toText(l.step.eq)); };

describe('a piece in hand: where it can be put down', () => {
  it.each([
    ['2x + 3 = 7', '3', ['3 + 2x = 7', '2x = 7 − 3']],
    ['2x + 5 + 3x = 10', '3x', ['5x + 5 = 10', '2x + 3x + 5 = 10', '3x + 2x + 5 = 10', '2x + 5 = 10 − 3x']],
    ['int 2x cos(x^2) dx', 'x', ['∫ 2 cos(x^2)x dx', '∫ cos(x^2) d(x^2)']],
    ['int 3x^2 dx', '3', ['3 ∫ x^2 dx']],
    ['2(x + 3) = 10', '2', ['2x + 6 = 10', 'x + 3 = 10/2']],
    ['y = x x^2', 'x', ['y = x^3', 'y/x = x^2']],
    ['x + 2 - 2 = y', '−2', ['x = y', 'x + 2 = y + 2']],
    ['y = 2(x + 1)(x - 3)', 'x + 1', ['y = (2x + 2)(x − 3)', 'y/(x + 1) = 2(x − 3)']],
    ['x/(x + 1) = 3', 'x + 1', ['x = (x + 1)·3']],
  ])('%s, %s', (s, p, want) => { const got = spots(s, p); for (const w of want) expect(got).toContain(w); });

  it('says which piece it went into, and every place only once', () => {
    const e = parseEquation('2x + 5 + 3x = 10'), all = landings(e, at(e, '3x')), into = all.filter(l => l.onto);
    expect(into.map(l => toText(l.step.eq))).toEqual(['5x + 5 = 10']);
    expect(into[0].onto).toBe(at(e, '2x'));
    expect(new Set(all.map(l => toText(l.step.eq))).size).toBe(all.length);
  });
  it('nothing for the whole line', () => expect(landings(parseEquation('x = 1'), 'eq')).toEqual([]));

  it('a fact lands on each place it is written', () => {
    const e = parseEquation('x + x^2 = z'), l = factLandings(e, parseEquation('x = 3'));
    expect(l.map(x => toText(x.step.eq))).toEqual(['3 + 3^2 = z', '3 + 3^2 = z']);
    expect(new Set(l.map(x => x.onto)).size).toBe(2);
    expect(factLandings(e, parseEquation('w = 3'))).toEqual([]);
  });
});
