// Shift + ↑ ↓ on an end of a Σ or a ∏: the term there falls out, and goes back in.
import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { Eq, Sum, walk } from '../src/engine/ast';
import { applyMove, isErr } from '../src/engine/moves';

/** keys on one end of the first Σ of a line: ↑ ↓, staying on that end */
const play = (src: string, end: 'lo' | 'hi', keys: string) => {
  let e: Eq = parseEquation(src, !src.startsWith('y')), S: Sum | null = null;
  walk(e, n => { if (!S && n.k === 'sum') S = n; });
  let at = S![end].id;
  const out: string[] = [];
  for (const k of keys) { const r = applyMove(k === '↑' ? 'lift' : 'drop', e, at); if (isErr(r)) { out.push(`!! ${r.error}`); break; } e = r.eq; at = r.select!; out.push(toText(e)); }
  return out;
};

describe('an end of a Σ, pushed', () => {
  it('raise the start: the first term out, and the next', () => expect(play('sum_(n=1)^9 n^2', 'lo', '↑↑')).toEqual(['1 + Σ_{n=2}^{9} n^2', '1 + 4 + Σ_{n=3}^{9} n^2']));
  it('and back down, each goes in again', () => expect(play('sum_(n=1)^9 n^2', 'lo', '↑↑↓↓').slice(2)).toEqual(['1 + Σ_{n=2}^{9} n^2', 'Σ_{n=1}^{9} n^2']));
  it('lower the end: the last term out, and back', () => expect(play('y = sum_(k=1)^n k^2', 'hi', '↓↑')).toEqual(['y = Σ_{k=1}^{n − 1} k^2 + n^2', 'y = Σ_{k=1}^{n} k^2']));
  it('a series has a first term and no last', () => { expect(play('sum_(n=0)^inf x^n/n!', 'lo', '↑')[0]).toBe('1/0! + Σ_{n=1}^{∞} x^n/n!'); expect(play('sum_(n=0)^inf x^n/n!', 'hi', '↓')[0]).toMatch(/^!! It never ends/); });
  it('a ∏ gives factors', () => expect(play('prod_(k=1)^5 2k', 'lo', '↑↓')).toEqual(['2 ∏_{k=2}^{5} 2k', '∏_{k=1}^{5} 2k']));
  it('a term that is 0 is free to have', () => expect(play('sum_(n=1)^9 n^2', 'lo', '↓')).toEqual(['Σ_{n=0}^{9} n^2']));
  it('one that isn’t there says what it is', () => expect(play('sum_(n=1)^9 2^n', 'lo', '↓')[0]).toMatch(/^!! At n = 0 the term is 1/));
  it('one term is all: it stays', () => expect(play('sum_(n=3)^3 n^2', 'lo', '↑')[0]).toMatch(/^!! One term/));
  it('among other terms it lands beside its Σ', () => expect(play('y = 7 + sum_(n=1)^9 n^2', 'lo', '↑')).toEqual(['y = 7 + 1 + Σ_{n=2}^{9} n^2']));
});
