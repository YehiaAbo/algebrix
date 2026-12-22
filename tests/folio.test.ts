import { describe, it, expect } from 'vitest';
import { foliosOf } from '../src/doc/tex/folio';

describe('heads and feet', () => {
  it('fancyhdr starts with the sections at the top and the number at the foot', () => {
    const f = foliosOf('\\usepackage{fancyhdr}\\pagestyle{fancy}');
    expect(f.style).toBe('fancy');
    expect(f.fancy).toEqual({ head: ['\\textsl{\\rightmark}', '', '\\textsl{\\leftmark}'], foot: ['', '\\thepage', ''], headRule: 0.4, footRule: 0 });
  });
  it('\\lhead … \\rfoot, \\fancyhead[…] and \\fancyhf{} put words in their places, those for even pages left out', () => {
    const { fancy } = foliosOf(String.raw`\fancyhf{}\lhead{A \textbf{b}}\fancyhead[R]{C}\fancyfoot[LE,RO]{\thepage}\fancyhf[HC]{M}\fancyfoot[E]{no}
% \rhead{commented out}
\renewcommand{\headrulewidth}{0pt}\renewcommand\footrulewidth{1pt}`);
    expect(fancy).toEqual({ head: ['A \\textbf{b}', 'M', 'C'], foot: ['', '', '\\thepage'], headRule: 0, footRule: 1 });
  });
  it('\\fancypagestyle{plain} is the page under a title, from what fancy had', () => {
    const f = foliosOf(String.raw`\pagestyle{fancy}\fancyhf{}\rhead{Me}\fancypagestyle{plain}{\rhead{}\cfoot{\thepage}}\lhead{Later}`);
    expect(f.plain?.head).toEqual(['', '', '']);
    expect(f.plain?.foot[1]).toBe('\\thepage');
    expect(f.fancy.head).toEqual(['Later', '', 'Me']);
  });
});
