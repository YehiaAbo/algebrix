import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { applyMove, isErr } from '../src/engine/moves';

describe('a simplification says what it was', () => {
  it.each([
    ['2x = 7 - 3', '7 − 3 = 4'], ['2x + 5 + 3x = 10', '2x + 3x = 5x'], ['6x/3 = 8', '6x/3 = 2x'], ['y = x x^2', 'xx^2 = x^3'],
    ['y = sin(2 + 3)', '2 + 3 = 5'], ['y = (x + 2 - 2)/z', 'x + 2 − 2 = x'],
    // two things at once, or too long to read in a glance
    ['x + 2 + 3 = 7 - 3', 'simplify'], ['y = (3x + 2)^2 (3x + 2)^3 (z + 14)', 'simplify'],
  ])('%s: %s', (s, want) => { const r = applyMove('simplify', parseEquation(s), null); if (isErr(r)) throw new Error(r.error); expect(r.label).toBe(want); });
});
