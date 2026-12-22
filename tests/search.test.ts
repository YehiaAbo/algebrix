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
    expect(ranked('eigenvalues', [{ name: 'Matrices', words: 'tour eigenvalues' }, { name: 'eigenvalues', ok: false }])[0].name).toBe('eigenvalues');
  });
});
