import { describe, it, expect } from 'vitest';
import { ranked, score } from '../src/ui/menu/search';

const items = [
  { name: 'factored' }, { name: 'completed square' }, { name: 'move 5x across' }, { name: 'take out a factor' },
  { name: 'determinant' }, { name: 'reduce it' }, { name: 'by parts: u = ln(x)' }, { name: 'L’Hôpital', ok: false }, { name: 'Theme' }, { name: 'one fraction', ok: false },
];
const first = (q: string) => ranked(q, items)[0]?.name;

describe('Ctrl K', () => {
  it('finds a move by its name, or by what other people call it', () => {
    expect(first('fact')).toBe('factored');
    expect(first('complete the square')).toBe('completed square');
    expect(first('rref')).toBe('reduce it');
    expect(first('det')).toBe('determinant');
    expect(first('dark mode')).toBe('Theme');
    expect(first('integration by parts')).toBe('by parts: u = ln(x)');
  });
  it('reads past accents and curly quotes', () => expect(score("l'hopital", 'L’Hôpital')).toBeGreaterThan(0));
  it('wants every word', () => expect(ranked('square banana', items)).toEqual([]));
  it('shows what applies here first, and what does not only when asked for by name', () => {
    expect(ranked('', items).some(i => i.ok === false)).toBe(false);
    expect(first('fraction')).toBe('one fraction');
    expect(ranked('fact', [{ name: 'factored', ok: false }, { name: 'take out a factor' }])[0].name).toBe('take out a factor');
    expect(ranked('eigenvalues', [{ name: 'Matrices', words: 'tour eigenvalues', kind: 'tour' }, { name: 'eigenvalues', ok: false }])[0].name).toBe('eigenvalues');
    expect(ranked('integral', [{ name: 'integral over a curve C', ok: false }, { name: 'antiderivative' }])[0].name).toBe('antiderivative');
    // a tour is for later: what can be done to the line now comes before it, whatever it is called
    expect(ranked('derivative', [{ name: 'Derivatives, rule by rule', kind: 'tour' }, { name: 'd/dx both sides' }]).map(i => i.name)).toEqual(['d/dx both sides', 'Derivatives, rule by rule']);
    // asked for by name and not here: it says what it needs, and then the tour that teaches it
    expect(ranked('by parts', [{ name: 'By parts', kind: 'tour' }, { name: 'by parts', ok: false }])[0].name).toBe('by parts');
  });
  it.each([
    ['derivative', '∂/∂x'], ['partial', '∂/∂x'], ['differentiate', 'differentials of both sides'], ['implicit', 'd/dx both sides'], ['related rates', 'rates: every letter changes with t'],
    ['swap', 'the other order: x first, then y'], ['reverse', 'the other order: x first, then y'], ['trig sub', 'x = 3 sin(θ)'], ['identity', 'trig: double angle'],
    ['cross multiply', 'clear fractions (× x(x + 1))'], ['max', 'critical points (f′ = 0)'], ['arc length', 'length of the curve'], ['volume', 'around the x-axis'],
    ['riemann', 'n rectangles'], ['converge', 'ratio test'], ['bounds', 'from a to b'], ['isolate', 'solve for a letter'], ['expand', 'distribute'],
  ])('%s is another word for %s', (said, name) => expect(score(said, name)).toBeGreaterThan(0));
  it('and not for the one beside it', () => {
    expect(score('volume', 'critical points (f′ = 0)')).toBe(0);
    expect(score('swap', 'one ∫ for each term')).toBe(0);
  });
});
