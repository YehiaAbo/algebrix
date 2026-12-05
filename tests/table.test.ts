// A tabular drawn as an array (doc/table.ts).
import { it, expect } from 'vitest';
import { tables } from '../src/doc/table';
import katex from 'katex';

it('a tabular is an array of text cells with its rules', () => {
  const t = tables('\\begin{tabular}{|c|c|}\n\\hline\n$n$ & $n^2$ \\\\\n\\hline\n1 & 1 \\\\\n2 & 4 \\\\\n\\hline\n\\end{tabular}');
  expect(t).toBe('{\\def\\arraystretch{1.2}\\begin{array}{|c|c|}\\hline \\text{$n$} & \\text{$n^2$} \\\\ \\hline \\text{1} & \\text{1} \\\\ \\text{2} & \\text{4} \\\\ \\hline \\end{array}}');
  expect(() => katex.renderToString(t, { throwOnError: true })).not.toThrow();
});
it('booktabs rules, p{} columns, @{}, *{n}{c} and \\multicolumn are read', () => {
  const t = tables('\\begin{tabular}{@{}lp{3cm}*{2}{c}@{}}\\toprule A & B & \\multicolumn{2}{c}{\\textbf{C}} \\\\ \\midrule x & y & 1 & 2 \\\\ \\bottomrule\\end{tabular}');
  expect(t.startsWith('{\\def\\arraystretch{1.2}\\begin{array}{llcc}\\hline \\text{A}')).toBe(true);
  expect(t).toContain('\\text{\\textbf{C}}');
  expect(() => katex.renderToString(t, { throwOnError: true })).not.toThrow();
});
