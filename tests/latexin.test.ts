import { readCD } from '../src/doc/diagram';
import { describe, it, expect } from 'vitest';
import { readLatex, collapse } from '../src/doc/latexin';
import { docLatex, bodyLatex, MBlock, PBlock, BoxBlock } from '../src/doc/model';

const BOOK = String.raw`\documentclass{book}
\usepackage{amsmath}
\newcommand{\RR}{\mathbb{R}}
\newcommand{\NN}{\mathbb{N}}
\newtheorem{theorem}{Theorem}
\newtheorem{exer}{Exercise}
\title{Multivariable Calculus}
\begin{document}
\begin{eqnarray*}
&=&8(0)+120(0)+721(0)+2169(0)+3267\\
&=&3267.
\end{eqnarray*}
Hence, by definition, $f$ is partially differentiable with respect to $y$ at $(-1,3)$, and $f_y(-1,3)=3267$. % a comment

\begin{exer}\em Show that $f$ is partially differentiable with respect to $x$, $y$ and $z$ at every point in $\RR^3$, and find
formulas for
\begin{enumerate}
\item[(a)] $f_x$,
\item[(b)] $f_y$,
\end{enumerate}
if $f:\RR^3\rightarrow\RR^2$ is given by
\[
f(x,y,z)=(y^2z-8xz,19yz-xyz^2).
\]
\end{exer}

\begin{theorem}[Real-Valued Rational Function Partial Differentiability Theorem]
Suppose that $f$ is a \textbf{real-valued}, \emph{rational} function.
\end{theorem}
\end{document}`;

describe('a .tex file read into a page', () => {
  const d = readLatex(BOOK);
  it('keeps the title and the preamble', () => {
    expect(d.title).toBe('Multivariable Calculus');
    expect(d.preamble).toContain('\\newcommand{\\RR}');
  });
  it('an eqnarray is a maths block, a line per row, & gone', () => {
    const m = d.blocks[0] as MBlock;
    expect(m.k).toBe('math');
    expect(m.latex).toBe('=8(0)+120(0)+721(0)+2169(0)+3267');
    expect(m.lines.map(l => l.latex)).toEqual(['=3267.']);
  });
  it('a paragraph: words and inline maths, comments gone', () => {
    const p = d.blocks[1] as PBlock;
    expect(p.runs[0]).toEqual({ t: 'text', s: 'Hence, by definition, ' });
    expect(p.runs.filter(r => r.t === 'math').map(r => (r as { latex: string }).latex)).toEqual(['f', 'y', '(-1,3)', 'f_y(-1,3)=3267']);
    expect(JSON.stringify(p)).not.toContain('comment');
  });
  it('an environment is a box, with its list (labels kept) and displayed maths inside', () => {
    const box = d.blocks[2] as BoxBlock;
    expect(box.k).toBe('box');
    expect(box.kind).toBe('exer');
    const inside = d.blocks.filter(b => b.box === box.id && b !== box);
    const items = inside.filter(b => b.list === 'ol');
    expect(items.map(b => b.label)).toEqual(['(a)', '(b)']);
    const m = inside.find(b => b.k === 'math') as MBlock;
    expect(m.latex).toBe('f(x,y,z)=(y^2z-8xz,19yz-xyz^2).');
    // macros drawn as what they mean
    expect(JSON.stringify(inside)).toContain('\\\\mathbb{R}^3');
  });
  it('a theorem keeps its title; bold and italic stay', () => {
    const t = d.blocks.find(b => b.k === 'box' && (b as BoxBlock).kind === 'theorem') as BoxBlock;
    expect(t.title).toBe('Real-Valued Rational Function Partial Differentiability Theorem');
    const p = d.blocks.find(b => b.box === t.id && b.k === 'p') as PBlock;
    expect(p.runs).toContainEqual({ t: 'text', s: 'real-valued', b: true });
    expect(p.runs).toContainEqual({ t: 'text', s: 'rational', i: true });
  });
  it('goes back out as LaTeX with its own preamble, environments and lists', () => {
    const t = docLatex(d);
    expect(t.startsWith('\\documentclass{book}')).toBe(true);
    expect(t).toContain('\\begin{exer}');
    expect(t).toContain('\\item[(a)] $f_x$,');
    expect(t).toContain('\\begin{theorem}[Real-Valued Rational Function Partial Differentiability Theorem]');
    expect(t).toContain('\\textbf{real-valued}');
    // and reads back the same
    const again = readLatex(t);
    expect(bodyLatex(again.blocks)).toBe(bodyLatex(d.blocks));
  });
});

describe("LaTeX out keeps the author's own macros", () => {
  const pre = String.raw`\newcommand{\RR}{\mathbb{R}}\newcommand{\eps}{\varepsilon}\newcommand{\pair}[2]{(#1,#2)}`;
  it('gives \\RR back for \\mathbb{R}, and \\eps for \\varepsilon only as a whole command', () => {
    expect(collapse(String.raw`$f:\mathbb{R}^3\to\mathbb{R}$, $\varepsilon>0$, $\varepsilonx$`, pre)).toBe(String.raw`$f:\RR^3\to\RR$, $\eps>0$, $\varepsilonx$`);
  });
  it('a macro right before a letter keeps them apart', () => {
    expect(collapse(String.raw`$\mathbb{R}x$`, pre)).toBe(String.raw`$\RR{}x$`);
  });
  it('a page from a .tex writes the same macros out as it came in', () => {
    const d = readLatex(BOOK);
    const tex = docLatex(d, t => collapse(t, d.preamble));
    expect(tex).toContain(String.raw`\newcommand{\RR}{\mathbb{R}}`);
    expect(tex).toContain(String.raw`$\RR^3$`);
    expect(tex).not.toMatch(/\\begin\{document\}[\s\S]*\\mathbb\{R\}/);
  });
});

describe('the paper a .tex is set in', () => {
  it('reads the class, its size, the author and the date', () => {
    const d = readLatex(String.raw`\documentclass[12pt,letterpaper]{amsart}
\title{A}\author{Ada \and Bob}\date{May 2026}
\begin{document}\maketitle x\end{document}`);
    expect(d.paper).toEqual({ cls: 'amsart', pt: 12 });
    expect(d.author).toBe('Ada \\and Bob');
    expect(d.date).toBe('May 2026');
    expect(readLatex(String.raw`\documentclass{article}\begin{document}x\end{document}`).paper).toEqual({ cls: 'article', pt: 10 });
    expect(readLatex(String.raw`\documentclass{revtex4}\begin{document}x\end{document}`).paper).toBeUndefined();
  });
});

describe('papers as people write them', () => {
  const PAPER = String.raw`\documentclass{amsart}
\newcommand{\norm}[2][2]{\lVert #2\rVert_{#1}}
\DeclareMathOperator{\Spec}{Spec}
\DeclareMathOperator*{\colim}{colim}
\def\pair#1#2{\langle #1,#2\rangle}
\newcommand\Z{\mathbb{Z}}
\begin{document}
Na\"ive and caf\'e, see \cite[Thm.~2]{hart}.
$\norm{v}+\norm[1]{w}$, $\Spec A$, $\colim_i M_i$, $\pair ab$, $\Z$.
\[\begin{tikzcd} A \arrow[r, "f"] \arrow[d, hook] & B \\ C \end{tikzcd}\]
$$\xymatrix{X \ar[r]^g & Y}$$
\begin{thebibliography}{9}
\bibitem{hart} R. Hartshorne, Algebraic Geometry.
\end{thebibliography}
\end{document}`;
  const d = readLatex(PAPER);
  const maths = d.blocks.flatMap(b => b.k === 'p' ? b.runs.filter(r => r.t === 'math').map(r => (r as { latex: string }).latex) : b.k === 'math' ? [b.latex] : []);
  const text = d.blocks.flatMap(b => b.k === 'p' ? b.runs.filter(r => r.t === 'text').map(r => (r as { s: string }).s) : []).join('');
  it('accents are letters', () => expect(text).toContain('Naïve and café'));
  it('a citation is its number, with the note', () => expect(text).toContain('[1, Thm. 2]'));
  it('a macro with an optional first argument takes its default', () => {
    expect(maths).toContain('\\lVert v\\rVert_{2}+\\lVert w\\rVert_{1}');
  });
  it('operators, \\def with parameters, single-token arguments', () => {
    expect(maths).toContain('\\operatorname{Spec} A');
    expect(maths.some(m => m.startsWith('\\operatorname*{colim}'))).toBe(true);
    expect(maths).toContain('\\langle a,b\\rangle');
    expect(maths.some(m => m.includes('\\mathbb{Z}'))).toBe(true);
  });
  it('tikz-cd and xymatrix diagrams stay as written (the paper sets them; export writes them back) and read as diagrams', () => {
    const ds = maths.filter(m => /\\begin\{tikzcd\}|\\xymatrix/.test(m));
    expect(ds).toHaveLength(2);
    const a = readCD(ds[0])!, b = readCD(ds[1])!;
    expect(a.rows[0][0].arrows.some(x => x.dx === 1 && x.above === 'f')).toBe(true);
    expect(a.rows[0][0].arrows.some(x => x.dy === 1)).toBe(true);
    expect(JSON.stringify(b.rows)).toContain('"g"');
  });
  it('the bibliography is a References section', () => {
    expect(JSON.stringify(d.blocks)).toContain('References');
    expect(text).toContain('[1] R. Hartshorne');
  });
  it('a macro that grows without end is left as it was', () => {
    const loop = readLatex(String.raw`\newcommand{\a}{\a\a}\begin{document}$\a$\end{document}`);
    expect(JSON.stringify(loop.blocks).length).toBeLessThan(5000);
  });
});

describe('a paper read as it is set (round 3)', () => {
  const paper = `\\documentclass{amsart}
\\newtheorem{theorem}{Theorem}[section]
\\newtheorem{lemma}[theorem]{Lemma}
\\newtheorem{definition}[theorem]{Definition}
\\date{\\today}
\\begin{document}
\\begin{abstract}A small result.\\end{abstract}
\\section{Intro}\\label{sec:intro}
\\begin{definition}A word.\\end{definition}
\\begin{lemma}\\label{lem:a}A fact.\\end{lemma}
\\section*{Notation}
\\begin{itemize}
\\item Outer
  \\begin{enumerate}
  \\item inner
  \\end{enumerate}
\\item Back
\\end{itemize}
\\begin{tabular}{|c|c|}\\hline $n$ & $n^2$ \\\\ \\hline\\end{tabular}
\\begin{verbatim}
x := y + 1; % not a comment
  indented
\\end{verbatim}
See Section~\\ref{sec:intro} and Lemma~\\ref{lem:a}.
\\end{document}`;
  it('starred sections have no number; theorems count by section and share a counter; sections can be referred to', async () => {
    const { readLatex } = await import('../src/doc/latexin');
    const { numbering } = await import('../src/doc/model');
    const d = readLatex(paper);
    const n = numbering(d.blocks, d.preamble);
    const text = (kind: string) => n.get('#' + d.blocks.find(b => b.k === 'box' && b.kind === kind)!.id)?.text;
    expect(text('definition')).toBe('Definition 1.1');
    expect(text('lemma')).toBe('Lemma 1.2');
    expect(text('abstract')).toBeUndefined();
    expect(n.get('sec:intro')?.text).toBe('1');
    expect(d.blocks.find(b => b.k === 'h' && b.text === 'Notation')).toMatchObject({ star: true });
  });
  it('lists inside lists, tables, verbatim (its % kept) and \\today', async () => {
    const { readLatex } = await import('../src/doc/latexin');
    const toLatex = docLatex;
    const d = readLatex(paper);
    expect(d.blocks.filter(b => b.k === 'p' && b.list).map(b => [b.list, (b as { depth?: number }).depth ?? 1])).toEqual([['ul', 1], ['ol', 2], ['ul', 1]]);
    expect(d.blocks.some(b => b.k === 'math' && b.latex.startsWith('\\begin{tabular}{|c|c|}'))).toBe(true);
    const verb = d.blocks.filter(b => b.k === 'p' && b.box && d.blocks.find(x => x.id === b.box && x.k === 'box' && x.kind === 'verbatim'));
    expect(verb.map(b => b.k === 'p' && b.runs.map(r => (r.t === 'text' ? r.s : '')).join(''))).toEqual(['x := y + 1; % not a comment', '  indented']);
    expect(d.date).toBe('\\today');
    const out = toLatex(d);
    expect(out).toContain('\\section*{Notation}');
    expect(out).toContain('\\section{Intro}\\label{sec:intro}');
    expect(out).toContain('\\item Outer\n\\begin{enumerate}\n\\item inner\n\\end{enumerate}\n\\item Back');
    expect(out).toContain('\\begin{verbatim}\nx := y + 1; % not a comment\n  indented\n\\end{verbatim}');
    expect(out).toContain('\\begin{center}\n\\begin{tabular}{|c|c|}');
    expect(out).toContain('See Section~\\ref{sec:intro}');
  });
});
