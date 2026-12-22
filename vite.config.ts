import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/** KaTeX lays maths out with its 10pt fonts scaled: scripts at 0.7 and 0.5 of the text size. TeX uses each
 *  size's own fonts (cmmi7, cmmi8, cmmi12…), and a paper at 11pt or 12pt has scripts at 8pt and 6pt. This
 *  lets the page (src/doc/tex/render.ts) set a size profile on globalThis.__alxTeX: per KaTeX size index,
 *  which metrics to look characters up in ("Main-Regular-8"…, falling back to KaTeX's own), the size
 *  ratio, and TeX's maths parameters at that size. Without a profile KaTeX is unchanged. */
const katexSizes = {
  name: 'katex-sizes',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (!/katex[\\/]dist[\\/]katex\.mjs(\?|$)/.test(id)) return;
    const swaps: [string, string][] = [
      ['var makeSymbol = function makeSymbol(value, fontName, mode, options, classes) {\n  var lookup = lookupSymbol(value, fontName, mode);',
        `var makeSymbol = function makeSymbol(value, fontName, mode, options, classes) {
  var P = globalThis.__alxTeX, sfx = P && options ? P.suffix[options.size] : '';
  var lookup = sfx && fontMetricsData[fontName + sfx] ? lookupSymbol(value, fontName + sfx, mode) : null;
  if (!lookup || !lookup.metrics) lookup = lookupSymbol(value, fontName, mode);`],
      ['this.sizeMultiplier = sizeMultipliers[this.size - 1];',
        'this.sizeMultiplier = (globalThis.__alxTeX && globalThis.__alxTeX.mult[this.size]) || sizeMultipliers[this.size - 1];'],
      ['sizeMultiplier: sizeMultipliers[size - 1]',
        'sizeMultiplier: (globalThis.__alxTeX && globalThis.__alxTeX.mult[size]) || sizeMultipliers[size - 1]'],
      ['  return fontMetricsBySizeIndex[sizeIndex];\n}',
        `  var P = globalThis.__alxTeX, m = fontMetricsBySizeIndex[sizeIndex];
  if (!P || !P.sigma[sizeIndex]) return m;
  P.metrics = P.metrics || [];
  if (!P.metrics[sizeIndex]) P.metrics[sizeIndex] = Object.assign({}, m, P.sigma[sizeIndex], { cssEmPerMu: (P.sigma[sizeIndex].quad || m.quad) / 18 });
  return P.metrics[sizeIndex];
}`],
      // an array's rows: \baselineskip is the paper's (13.6pt at 11pt), not size10.clo's 12pt
      ['}, options) : 12 * pt; // see size10.clo',
        '}, options) : ((globalThis.__alxTeX && globalThis.__alxTeX.baselineskip) || 12) * pt; // see size10.clo'],
      // a table's columns: \\tabcolsep, 6pt, where an array has \\arraycolsep, 5pt
      ['var arraycolsep = 5 * pt;', 'var arraycolsep = ((globalThis.__alxTeX && globalThis.__alxTeX.colsep) || 5) * pt;'],
      // \\hline is a rule between the rows, as thick as it is; two are \\doublerulesep, 2pt, apart
      ['        totalHeight += 0.25;\n      }\n', '        totalHeight += 2 * pt;\n      }\n      totalHeight += ruleThickness;\n'],
    ];
    for (const [from, to] of swaps) {
      if (!code.includes(from)) throw new Error(`katex-sizes: "${from.slice(0, 40)}" not found (KaTeX changed?)`);
      code = code.replace(from, to);
    }
    return code;
  },
};

export default defineConfig({
  plugins: [katexSizes, viteSingleFile()],
  // pre-bundled dependencies skip plugins: KaTeX must go through katexSizes
  optimizeDeps: { exclude: ['katex'] },
  // property tests type thousands of inputs a keystroke at a time: give them room
  test: { globals: true, include: ['tests/**/*.test.ts'], testTimeout: 60000 },
} as any);
