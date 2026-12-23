import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { toLatex } from '../src/engine/latex';
import { groundOf, signsFor } from '../src/engine/signs';
import { putValue } from '../src/engine/general';

const cards = (s: string, aimed: string | null = null) => Object.fromEntries(signsFor(groundOf(parseEquation(s, true), aimed)!).filter(c => c.tab === 'Derivatives').map(c => [c.key, toText(c.shows)]));

describe('a rule of several letters keeps its name through its partials', () => {
  it('f(x, y) gives f_x, f_y, f_xx and f_xy', () => {
    expect(cards('f(x, y) = x^2 y^3')).toMatchObject({ d: 'f_x(x, y) = ∂/∂x(x^2y^3)', y: 'f_y(x, y) = ∂/∂y(x^2y^3)', 2: 'f_xx(x, y) = ∂/∂x(∂/∂x(x^2y^3))', b: 'f_xy(x, y) = ∂/∂y(∂/∂x(x^2y^3))' });
  });
  it('and goes on from there: f_x along y is f_xy', () => expect(cards('f_x(x, y) = 2x y^3').y).toBe('f_xy(x, y) = ∂/∂y(2xy^3)'));
  it('f_1 is a name of its own, so its slope has none', () => expect(cards('f_1(x, y) = x y').d).toBe('∂/∂x(xy)'));
  it('it moves with its own letters: a is held still, unless you aim at it', () => {
    expect(cards('f(x, y) = a x^2 y')).toMatchObject({ d: 'f_x(x, y) = ∂/∂x(ax^2y)', y: 'f_y(x, y) = ∂/∂y(ax^2y)' });
    expect(cards('f(x, y) = a x^2 y')).not.toHaveProperty('a');
    expect(cards('f(x) = a x^2').d).toBe('f′(x) = d/dx(ax^2)');
    expect(cards('f(x) = a x^2', 'a').d).toBe('∂/∂a(ax^2)');
  });
  it('reads back as it is written, by hand and in LaTeX', () => {
    for (const s of ['f_xy(x, y) = 6xy^2', 'h_{xyyz}(x, y, z) = 2']) {
      const e = parseEquation(s, true);
      expect(e.lhs.k).toBe('call');
      expect(toText(parseEquation(toText(e), true))).toBe(toText(e));
      expect(toText(parseEquation(toLatex(e.lhs) + ' = 1', true).lhs)).toBe(toText(e.lhs));
    }
    // a x_n (n, m) is still a product
    expect(parseEquation('x_ab(x, y) = 2', true).lhs.k).toBe('mul');
  });
});

describe('a point goes into an expression too (p)', () => {
  it.each([['-36x^2y^2 + 400y^3 z', '0, -4, 5', '−36·0^2(−4)^2 + 400(−4)^3·5'], ['x^2 + 1', '3', '3^2 + 1'], ['x^2 y', 'y = 2', '2x^2']])('%s at %s', (s, at, out) => {
    const r = putValue(parseEquation(s, true), 'x', at);
    expect('error' in r ? r.error : toText(r)).toBe(out);
  });
});
