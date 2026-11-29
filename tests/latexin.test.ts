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
