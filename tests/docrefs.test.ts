import { describe, it, expect } from 'vitest';
import { Doc, Block, bodyLatex, docLatex, numbering, newLabel, runsLatex } from '../src/doc/model';
import { readLatex } from '../src/doc/latexin';

const eq = (id: string, latex: string, extra: Partial<Block> = {}): Block => ({ id, k: 'math', latex, lines: [], ...extra } as Block);

describe('numbers, labels and references', () => {
  it('numbers equations, boxes and figures in order, each on its own counter (boxes share one, as the preamble says)', () => {
    const blocks: Block[] = [
      eq('a', 'x=1', { num: true, label: 'eq1' }),
      eq('b', 'y=2'),
      { id: 't', k: 'box', kind: 'theorem', title: '', box: 't', label: 'thm1' },
      { id: 'd', k: 'box', kind: 'definition', title: '', box: 'd' },
      { id: 'r', k: 'box', kind: 'remark', title: '', box: 'r' },
      eq('c', 'z=3', { num: true, label: 'eq2' }),
      { id: 'f', k: 'img', src: '', file: 'plot.png', w: 0.5, caption: [], label: 'fig1' },
    ];
    const n = numbering(blocks);
    expect(n.get('eq1')).toEqual({ text: '(1)', kind: 'eq', id: 'a' });
    expect(n.get('eq2')?.text).toBe('(2)');
    expect(n.get('thm1')?.text).toBe('Theorem 1');
    expect(n.get('fig1')?.text).toBe('Figure 1');
    expect(n.get('#d')?.text).toBe('Definition 2');
  });
  it('a new label is the next free one of its kind', () => {
    expect(newLabel([eq('a', 'x', { label: 'eq1' }), eq('b', 'y', { label: 'eq3' })], 'eq')).toBe('eq4');
    expect(newLabel([], 'thm')).toBe('thm1');
  });
  it('LaTeX out: a numbered line is an equation with its label, a numbered derivation an aligned one inside it, references as \\eqref and Theorem~\\ref', () => {
    const blocks: Block[] = [
      eq('a', 'x^2=4', { num: true, label: 'eq1' }),
      eq('b', 'y=(x+1)^2', { num: true, label: 'eq2', lines: [{ latex: '=x^2+2x+1', rule: 'expand' }] } as Partial<Block>),
      { id: 't', k: 'box', kind: 'theorem', title: '', box: 't', label: 'thm1' },
      { id: 'p', k: 'p', runs: [{ t: 'text', s: 'By ' }, { t: 'ref', to: 'eq1' }, { t: 'text', s: ' and ' }, { t: 'ref', to: 'thm1' }, { t: 'text', s: ', see ' }, { t: 'text', s: 'here', href: 'https://example.com/a_b' }], box: 't' },
    ];
    const tex = bodyLatex(blocks);
    expect(tex).toContain('\\begin{equation}\\label{eq1}\n  x^2=4\n\\end{equation}');
    expect(tex).toContain('\\begin{equation}\\label{eq2}\n\\begin{aligned}\n  y &=(x+1)^2 \\\\\n  &=x^2+2x+1 && \\text{expand}\n\\end{aligned}\n\\end{equation}');
    expect(tex).toContain('\\begin{theorem}\\label{thm1}');
    expect(tex).toContain('By \\eqref{eq1} and Theorem~\\ref{thm1}, see \\href{https://example.com/a\\_b}{here}');
  });
  it('a figure: centred, its width a share of the line, caption and label; the preamble loads graphicx (hyperref only for links)', () => {
    const d: Doc = { v: 1, title: 'T', blocks: [{ id: 'f', k: 'img', src: 'data:image/png;base64,AAAA', file: 'plot.png', w: 0.6, caption: [{ t: 'text', s: 'The graph of ' }, { t: 'math', latex: 'x^2' }], label: 'fig1' }] };
    const tex = docLatex(d);
    expect(tex).toContain('\\begin{figure}[h]\n  \\centering\n  \\includegraphics[width=0.6\\textwidth]{plot.png}\n  \\caption{The graph of $x^2$}\\label{fig1}\n\\end{figure}');
    expect(tex).toContain('\\usepackage{graphicx}');
    expect(tex).not.toContain('hyperref');
  });
  it("an author's own preamble gets the packages a page needs, and nothing it already has", () => {
    const d: Doc = { v: 1, title: 'T', preamble: '\\documentclass{amsart}\n\\usepackage{graphicx}', blocks: [{ id: 'p', k: 'p', runs: [{ t: 'text', s: 'x', href: 'https://a.b' }] }, { id: 'f', k: 'img', src: '', file: 'a.png', w: 1, caption: [] }] };
    const tex = docLatex(d);
    expect(tex.match(/graphicx/g)?.length).toBe(1);
    expect(tex).toContain('\\usepackage{hyperref}\n\n\\begin{document}');
  });
  it('runs: a reference to nothing known is still a \\ref', () => {
    expect(runsLatex([{ t: 'ref', to: 'lost' }])).toBe('\\ref{lost}');
  });
});

describe('reading them from a .tex', () => {
  it('a matrix or cases inside a line keeps its own rows and columns; the rows around it are still cut', () => {
    const d = readLatex(String.raw`\begin{document}
\begin{align*}
A &= \begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix} \\
f(x) &= \begin{cases} x & x > 0 \\ 0 & \text{else} \end{cases}
\end{align*}
\end{document}`);
    const m = d.blocks.find(b => b.k === 'math') as Extract<Block, { k: 'math' }>;
    expect(m.latex).toBe(String.raw`A = \begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix}`);
    expect(m.lines.map(l => l.latex)).toEqual([String.raw`f(x) = \begin{cases} x & x > 0 \\ 0 & \text{else} \end{cases}`]);
  });
  it('equation and align with \\label are numbered with it; \\eqref and \\ref are references; \\href and \\url links; a figure is an image block', () => {
    const d = readLatex(String.raw`\documentclass{amsart}
\begin{document}
\begin{equation}\label{eq:main}
x^2 = 4
\end{equation}
\begin{align}
y &= (x+1)^2 \label{eq:y}\\
&= x^2 + 2x + 1
\end{align}
\begin{equation*}
z = 1
\end{equation*}
\begin{theorem}\label{thm:big}
True.
\end{theorem}
By \eqref{eq:main} and Theorem~\ref{thm:big}, see \href{https://a.b/c}{the site} or \url{https://x.y}.
\begin{figure}[ht]
\centering
\includegraphics[width=0.5\textwidth]{plots/f.png}
\caption{A plot of $f$.}
\label{fig:f}
\end{figure}
\end{document}`);
    const [a, b, c, t, , p, f] = d.blocks as any[];
    expect(a).toMatchObject({ k: 'math', latex: 'x^2 = 4', num: true, label: 'eq:main' });
    expect(b).toMatchObject({ k: 'math', num: true, label: 'eq:y' });
    expect(b.lines.length).toBe(1);
    expect(c.num).toBeUndefined();
    expect(t).toMatchObject({ k: 'box', label: 'thm:big' });
    expect(p.runs).toEqual([
      { t: 'text', s: 'By ' }, { t: 'ref', to: 'eq:main' }, { t: 'text', s: ' and ' }, { t: 'ref', to: 'thm:big' },
      { t: 'text', s: ', see ' }, { t: 'text', s: 'the site', href: 'https://a.b/c' }, { t: 'text', s: ' or ' }, { t: 'text', s: 'https://x.y', f: 'tt', href: 'https://x.y' }, { t: 'text', s: '.' },
    ]);
    expect(f).toMatchObject({ k: 'img', file: 'plots/f.png', w: 0.5, label: 'fig:f', src: '' });
    expect(f.caption).toEqual([{ t: 'text', s: 'A plot of ' }, { t: 'math', latex: 'f' }, { t: 'text', s: '.' }]);
  });
  it('round trip: what the page writes, it reads back the same', () => {
    const blocks: Block[] = [
      eq('a', 'x^2=4', { num: true, label: 'eq1' }),
      { id: 'p', k: 'p', runs: [{ t: 'text', s: 'By ' }, { t: 'ref', to: 'eq1' }, { t: 'text', s: ', see ' }, { t: 'text', s: 'here', href: 'https://e.com' }] },
      { id: 'f', k: 'img', src: '', file: 'plot.png', w: 0.6, caption: [{ t: 'text', s: 'Plot' }], label: 'fig1' },
      { id: 't', k: 'box', kind: 'theorem', title: '', box: 't', label: 'thm1' },
      { id: 'q', k: 'p', runs: [{ t: 'text', s: 'See ' }, { t: 'ref', to: 'thm1' }, { t: 'text', s: ' and ' }, { t: 'ref', to: 'fig1' }], box: 't' },
    ];
    // ids are made fresh on the way in: compare without them (a box by its kind)
    const strip = (bs: Block[]) => bs.map(({ id, ...rest }) => ({ ...rest, ...((rest as { box?: string }).box ? { box: 'B' } : {}) }));
    expect(strip(readLatex(docLatex({ v: 1, title: 'R', blocks })).blocks)).toEqual(strip(blocks));
  });
});

describe('which steps of a derivation the page shows', () => {
  const b = {
    id: 'd', k: 'math' as const, latex: 'y=(x+1)^2',
    lines: [
      { latex: '=(x+1)(x+1)', rule: 'write out', minor: true as const },
      { latex: '=x^2+x+x+1', rule: 'expand' },
      { latex: '=x^2+2x+1', rule: 'simplify', minor: true as const },
    ],
  };
  it('all: every line, key: the moves without the tidying, final: the first line and the last', async () => {
    const { shownLines } = await import('../src/doc/model');
    expect(shownLines(b)).toEqual([0, 1, 2]);
    expect(shownLines({ ...b, show: 'key' })).toEqual([1, 2]);
    expect(shownLines({ ...b, show: 'final' })).toEqual([2]);
    expect(shownLines({ ...b, lines: b.lines.map((l, i) => (i === 1 ? { ...l, hide: true as const } : l)) })).toEqual([0, 2]);
  });
  it('the last line always shows (where the work got to); LaTeX out has only the shown lines, the final line without a move name since many moves made it', async () => {
    const { blockLatex } = await import('../src/doc/model');
    expect(blockLatex({ ...b, show: 'final' })).toBe('\\begin{align*}\n  y &=(x+1)^2 \\\\\n  &=x^2+2x+1\n\\end{align*}');
    expect(blockLatex({ ...b, show: 'key' })).toBe('\\begin{align*}\n  y &=(x+1)^2 \\\\\n  &=x^2+x+x+1 && \\text{expand} \\\\\n  &=x^2+2x+1 && \\text{simplify}\n\\end{align*}');
  });
  it('a shown line after hidden ones with another left side gets its own left side back', async () => {
    const { blockLatex } = await import('../src/doc/model');
    const d = { id: 'e', k: 'math' as const, latex: 'x^2=4', lines: [{ latex: 'x=\\pm 2', rule: 'root', hide: true as const }, { latex: '=\\pm 2', rule: 'tidy' }] };
    expect(blockLatex(d)).toBe('\\begin{align*}\n  x^2 &=4 \\\\\n  x &=\\pm 2 && \\text{tidy}\n\\end{align*}');
  });
});
