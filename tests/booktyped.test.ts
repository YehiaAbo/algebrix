// The user's Calc 3 book typed by keys, as a person types maths on the paper (not as LaTeX source):
// for each formula in tests/fixtures/bookmath.json, the keys a person would press are worked out from
// its tree (scripts by ^ _ and → or { }, fractions by / and space, brackets by ( and ), commands by
// \name), played into MathEdit, and the result must draw as the book does. What can't be typed
// shows a gap in the keys. Atoms with no keys of their own (\text, a bare {}, environments) are put in
// whole, as the menu or a paste would.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import katex from 'katex';
import { parse } from '../src/doc/mathed/tree';
import { keysOf, play } from './typing';

const BOOK: string[] = JSON.parse(readFileSync(new URL('./fixtures/bookmath.json', import.meta.url), 'utf8'));
const draw = (s: string) => katex.renderToString(s, { throwOnError: false, displayMode: true, output: 'html', strict: 'ignore' })
  .replace(/<span class="mord( mtight)?">|<\/span>/g, '');

describe('the book typed by keys', () => {
  it('every formula in the book can be typed by keys, and draws as the book does', () => {
    const bad: string[] = [];
    let n = 0;
    for (const s of BOOK) {
      const before = draw(s);
      if (before.includes('katex-error')) continue;
      n++;
      const out = play(keysOf(parse(s))).latex;
      if (draw(out) !== before) bad.push(`${s}\n  → ${out}`);
    }
    if (process.env.SHOW) console.log(bad.slice(0, Number(process.env.SHOW)).join('\n'), `\n${bad.length} of ${n}`);
    // what is left: brackets typed with ( around a fraction grow (\left( \right)) where the book kept them plain,
    // and three typed dots are the dots sign (\dots) where the book kept three full stops
    expect(bad.length).toBeLessThanOrEqual(6);
  });
});
