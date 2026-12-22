// What Tab offers of an expression (src/engine/forms.ts).
import { describe, expect, it } from 'vitest';
import { formsFor } from '../src/engine/forms';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

describe('factored goes all the way', () => {
  it.each([
    ['x^3 + 3x^2 + 3x + 1', '(x + 1)^3'],
    ['8x^3 + 12x^2 + 6x + 1', '(2x + 1)^3'],
    ['x^4 - 2x^2 + 1', '(x − 1)^2(x + 1)^2'],
    ['2x^4 - 4x^2 + 2', '2(x − 1)^2(x + 1)^2'],
    ['x^6 - 2x^3 + 1', '(x − 1)^2(x^2 + x + 1)^2'],
    ['a^4 - 2a^2 b^2 + b^4', '(a − b)^2(a + b)^2'],
  ])('%s', (from, to) => {
    const f = formsFor(parseEquation(from, true), null).find(f => f.name === 'factored');
    expect(f && toText(f.eq)).toBe(to);
  });
});
