// b names a piece: the name goes in everywhere the piece is there to see (engine/occurrences.ts).
import { describe, expect, it } from 'vitest';
import { walk } from '../src/engine/ast';
import { nameIt } from '../src/engine/general';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { nameEverywhere } from '../src/engine/occurrences';
import { sym } from '../src/engine/ast';

const named = (src: string, piece: string) => toText(nameEverywhere(parseEquation(src, true), parseExpr(piece), () => sym('u')));

describe('a named piece, wherever it shows up', () => {
  it('inside a longer sum, and turned round', () => {
    expect(named('(x^2 - 2x - 35)(x^2 - 2x - 3) = 1680', 'x^2 - 2x')).toBe('(u − 35)(u − 3) = 1680');
    expect(named('x^2 - 3x + 5/(4 - x^2 + 3x) = 1', 'x^2 - 3x')).toBe('u + 5/(4 − u) = 1');
    expect(named('x^2 - 3x = x', 'x^2 + 3x')).toBe('x^2 − 3x = x');
  });
  it('inside a longer product', () => {
    expect(named('3x y + x y z = 4', 'x y')).toBe('3u + uz = 4');
  });
  it('as a power of it', () => {
    expect(named('x^4 - 5x^2 + 4 = x^3', 'x^2')).toBe('u^2 − 5u + 4 = x^3');
    expect(named('4^x - 2^(x + 2) = 32', '2^x')).toBe('u^2 − 4u = 32');
    expect(named('2^x + 2^(3 - x) = 9', '2^x')).toBe('u + 8/u = 9');
    expect(named('e^(2x) + e^(-x) = e^(x + 1)', 'e^x')).toBe('u^2 + 1/u = e^(x + 1)');
    expect(named('x^(2/3) - x^(1/3) = 6', 'x^(1/3)')).toBe('u^2 − u = 6');
    // xⁿ⁺¹ would leave an x behind: it stays
    expect(named('x^(n + 1) + x^n = 1', 'x^n')).toBe('x^(n + 1) + u = 1');
  });
  it('and the step is checked, with u tied to the piece', () => {
    const e = parseEquation('9^x - 3^(x + 1) = 54', true);
    let id = '';
    walk(e, n => { if (n.k === 'pow' && toText(n) === '9^x') id = n.id; });
    const r = nameIt(e, id, 'u');
    expect('error' in r ? r.error : toText(r.step.eq)).toBe('u − 3^(x + 1) = 54');
  });
});
