// The stylesheet and the maths share one page: a class of the app's own may not be a glyph's too, or its
// rules land on every formula (a border on `.bar` once drew a grey line over every fraction bar).
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const layout = readFileSync(new URL('../src/render/layout.ts', import.meta.url), 'utf8');

test('no rule of the app falls on a glyph', () => {
  const kinds = [.../export type GlyphKind = ([^;]*);/.exec(layout)![1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  expect(kinds).toContain('bar');
  const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap(m => m[1].split(',')).map(s => s.trim());
  // a selector by a glyph's class alone, at its end: .bar, .x .bar:hover (not .g.bar)
  expect(selectors.filter(s => new RegExp(`(^|[\\s>+~])\\.(${kinds.join('|')})(:[\\w-]+)*$`).test(s))).toEqual([]);
});
