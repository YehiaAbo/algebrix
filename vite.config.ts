import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** KaTeX lays a script out with its 10pt boxes scaled down; TeX uses the 7pt and 5pt fonts' own. This lets
 *  KaTeX look up a script's character in "Main-Regular-7" (and so on) when the page registered one
 *  (src/doc/tex/render.ts), falling back to its own. */
const katexSizes = {
  name: 'katex-sizes',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/katex[\\/]dist[\\/]katex\.mjs(\?|$)/.test(id)) return;
    const from = 'var makeSymbol = function makeSymbol(value, fontName, mode, options, classes) {\n  var lookup = lookupSymbol(value, fontName, mode);';
    if (!code.includes(from)) throw new Error('katex-sizes: makeSymbol not found (KaTeX changed?)');
    return code.replace(from, `var makeSymbol = function makeSymbol(value, fontName, mode, options, classes) {
  var sized = options && (options.size === 3 || options.size === 1) ? fontName + (options.size === 1 ? '-5' : '-7') : '';
  var lookup = sized && fontMetricsData[sized] ? lookupSymbol(value, sized, mode) : null;
  if (!lookup || !lookup.metrics) lookup = lookupSymbol(value, fontName, mode);`);
  },
};

export default defineConfig({
  plugins: [katexSizes, viteSingleFile()],
  // pre-bundled dependencies skip plugins: KaTeX must go through katexSizes
  optimizeDeps: { exclude: ['katex'] },
  // property tests type thousands of inputs a keystroke at a time: give them room
  test: { globals: true, include: ['tests/**/*.test.ts'], testTimeout: 60000 },
} as any);
