import { readCD } from '../src/doc/diagram';
import { describe, it, expect } from 'vitest';
import { readLatex, collapse } from '../src/doc/latexin';
import { BREAK, docLatex, bodyLatex, Doc, HBlock, MBlock, PBlock, BoxBlock } from '../src/doc/model';
import { withFront } from '../src/doc/latexin';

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
  it('a citation is its number, with the note', () => expect(text).toContain('[1, Thm.\u00a02]'));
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
    expect(d.blocks.some(b => b.k === 'p' && b.list === 'bib' && JSON.stringify(b.runs).includes('R. Hartshorne'))).toBe(true);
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

describe('references and tables as LaTeX sets them (round 4)', () => {
  const paper = String.raw`\documentclass{article}
\newtheorem{theorem}{Theorem}
\begin{document}
\begin{theorem}\label{a}One.\end{theorem}
\begin{theorem}\label{b}Two.\end{theorem}
\begin{equation}\label{e}x=1\end{equation}
By Theorems \ref{a} and \ref{b}, and Theorem~\ref{a}, and (\ref{e}) and \eqref{e}; see Table~\ref{t} and Table \ref{u}.
\begin{table}[h]
\centering
\caption{Squares}\label{t}
\begin{tabular}{cc} $n$ & $n^2$ \\ 2 & 4 \end{tabular}
\end{table}
\begin{table}[h]
\begin{tabular}{c} 1 \end{tabular}
\caption{Below}\label{u}
\end{table}
\end{document}`;
  it('a \\ref with no word before it is the number alone; a plural word stays', async () => {
    const { numbering, refText } = await import('../src/doc/model');
    const d = readLatex(paper);
    const n = numbering(d.blocks, d.preamble);
    const p = d.blocks.find(b => b.k === 'p' && b.runs.some(r => r.t === 'ref')) as PBlock;
    const shown = p.runs.map(r => (r.t === 'ref' ? refText(n.get(r.to)!.text, r.bare) : r.t === 'text' ? r.s : '')).join('');
    expect(shown.replace(/\u00a0/g, ' ')).toBe('By Theorems 1 and 2, and Theorem 1, and (1) and (1); see Table 1 and Table 2.');
    const tex = bodyLatex(d.blocks, d.preamble);
    expect(tex).toContain('Theorems \\ref{a} and \\ref{b}');
    expect(tex).toContain('Theorem~\\ref{a}');
    expect(tex).toContain('(\\ref{e}) and \\eqref{e}');
  });
  it('a table float keeps its caption, label and number, above or below as written', async () => {
    const { numbering } = await import('../src/doc/model');
    const d = readLatex(paper);
    const t = d.blocks.filter(b => b.k === 'math' && (b as MBlock).cap) as MBlock[];
    expect(t.length).toBe(2);
    expect(t[0].capBelow).toBeUndefined();
    expect(t[1].capBelow).toBe(true);
    const n = numbering(d.blocks, d.preamble);
    expect(n.get('t')?.text).toBe('Table 1');
    expect(n.get('u')?.text).toBe('Table 2');
    const tex = bodyLatex(d.blocks, d.preamble);
    expect(tex).toMatch(/\\begin\{table\}\[htbp\]\n  \\centering\n  \\caption\{Squares\}\\label\{t\}\n\\begin\{tabular\}/);
    expect(tex).toMatch(/\\end\{tabular\}\n  \\caption\{Below\}\\label\{u\}\n\\end\{table\}/);
    // and back in, the same
    const again = readLatex(docLatex({ ...d, blocks: d.blocks }));
    expect(again.blocks.filter(b => b.k === 'math' && (b as MBlock).cap).length).toBe(2);
  });
});

describe('the rest of a paper as LaTeX sets it (round 4)', () => {
  const paper = String.raw`\documentclass{amsart}
\title{T}\author{Ann Bee \and Cy Dee}
\begin{document}
\begin{abstract}Abs.\end{abstract}
\maketitle
\section{One}
\paragraph{Run in.} Words after.
\begin{description}
\item[Alpha] first
\item[Beta] second
\end{description}
\appendix
\section{Extra}\label{x}
\subsection{More}\label{y}
See \ref{x} and \ref{y}.
\begin{thebibliography}{9}
\bibitem{k} K. Author, Book.
\end{thebibliography}
\end{document}`;
  it('\\appendix letters the sections after it; \\paragraph is a head of its own kind; description keeps its labels; References has no number', async () => {
    const { numbering } = await import('../src/doc/model');
    const d = readLatex(paper);
    const n = numbering(d.blocks, d.preamble);
    expect(n.get('x')?.text).toBe('A');
    expect(n.get('y')?.text).toBe('A.1');
    const hs = d.blocks.filter(b => b.k === 'h');
    expect(hs.map(h => [h.text, h.level ?? 1, !!h.star])).toEqual([['One', 1, false], ['Run in.', 3, false], ['Extra', 1, false], ['More', 2, false], ['References', 1, true]]);
    const items = d.blocks.filter(b => b.k === 'p' && b.list && b.list !== 'bib') as PBlock[];
    expect(items.map(i => [i.list, i.label])).toEqual([['dl', 'Alpha'], ['dl', 'Beta']]);
    expect(d.blocks.some(b => b.k === 'p' && b.runs.some(r => r.t === 'text' && r.s.includes('appendix')))).toBe(false);
  });
  it('goes out as it came in: the abstract before \\maketitle in amsart, \\appendix, \\paragraph, description', () => {
    const tex = docLatex(readLatex(paper));
    expect(tex.indexOf('\\begin{abstract}')).toBeLessThan(tex.indexOf('\\maketitle'));
    expect(tex).toContain('\\appendix\n\\section{Extra}\\label{x}');
    expect(tex).toContain('\\paragraph{Run in.}');
    expect(tex).toContain('\\begin{description}\n\\item[Alpha] first\n\\item[Beta] second\n\\end{description}');
    expect(tex).toContain('\\begin{thebibliography}');
    const again = readLatex(tex);
    expect(again.blocks.map(b => b.k + ((b as { level?: number }).level ?? ''))).toEqual(readLatex(paper).blocks.map(b => b.k + ((b as { level?: number }).level ?? '')));
  });
});

describe('tags and an unnamed page (round 4)', () => {
  it('\\tag{…} is what the display carries in place of a number, and goes out again', async () => {
    const { numbering, newDoc } = await import('../src/doc/model');
    const d = readLatex(String.raw`\begin{document}
\begin{equation}x=1\end{equation}
\begin{equation*}y=2\tag{$*$}\label{s}\end{equation*}
\begin{equation}z=3\end{equation}
\end{document}`);
    const n = numbering(d.blocks);
    expect(d.blocks.filter(b => b.k === 'math').map(b => n.get('#' + b.id)?.text)).toEqual(['(1)', '(*)', '(2)']);
    expect(bodyLatex(d.blocks)).toContain('\\begin{equation}\\label{s}\\tag{$*$}\n  y=2\n\\end{equation}');
    expect((d.blocks[1] as MBlock).latex).toBe('y=2');
    // a page never named has no title on the paper, and none in its LaTeX
    expect(docLatex(newDoc())).toContain('\\title{}');
  });
});

describe('align numbered row by row (round 4)', () => {
  const src = String.raw`\begin{document}
\begin{equation}x=1\end{equation}
\begin{align}
a &= b \label{r1}\\
  &= c \nonumber\\
  &= d \tag{$\star$}\label{r3}\\
e &= f \label{r4}
\end{align}
\begin{align*}g &= h\\ &= i\end{align*}
\end{document}`;
  it('each row of an align has its own number, its \\label names it, \\nonumber and \\tag are kept', async () => {
    const { numbering } = await import('../src/doc/model');
    const d = readLatex(src);
    const n = numbering(d.blocks);
    const b = d.blocks[1] as MBlock;
    expect(b.each).toBe(true);
    expect([0, 1, 2, 3].map(k => n.get(`#${b.id}:${k}`)?.text)).toEqual(['(2)', undefined, '(⋆)', '(3)']);
    expect(['r1', 'r3', 'r4'].map(l => n.get(l)?.text)).toEqual(['(2)', '(⋆)', '(3)']);
    expect((d.blocks[2] as MBlock).each).toBeUndefined();
  });
  it('goes out as an align with each row\'s \\label, \\tag or \\nonumber, and comes back the same', () => {
    const d = readLatex(src);
    const t = bodyLatex(d.blocks);
    expect(t).toContain('\\begin{align}\n  a &= b \\label{r1} \\\\\n  &= c \\nonumber \\\\\n  &= d \\label{r3} \\tag{$\\star$} \\\\\n  e &= f \\label{r4}\n\\end{align}');
    const again = readLatex(`\\begin{document}\n${t}\n\\end{document}`);
    expect(JSON.stringify(again.blocks.map(b => ({ ...b, id: 0 })))).toBe(JSON.stringify(d.blocks.map(b => ({ ...b, id: 0 }))));
  });
});

describe('a whole book from Overleaf (round 5)', () => {
  const doc = (body: string, pre = '\\documentclass[12pt]{amsart}\n') => readLatex(`${pre}\\begin{document}\n${body}\n\\end{document}`);
  const strip = (d: ReturnType<typeof readLatex>) => d.blocks.map(b => { const { id, box, ...r } = b as PBlock & { box?: string }; void id; void box; return r; });
  it('centred words stay centred, both ways', () => {
    const d = doc('\\begin{center}\n{\\bf Exercises}\n\\end{center}\n\nText.');
    expect(strip(d)[0]).toEqual({ k: 'p', runs: [{ t: 'text', s: 'Exercises', b: true, sw: true }], center: true });
    expect(docLatex(d)).toContain('\\begin{center}\n{\\bfseries Exercises}\n\\end{center}');
  });
  it('a brace group around a display leaves nothing behind; counters print nothing', () => {
    const d = doc('\\begin{defn}\n{\\em $N$ is it; i.e.,\n\\[\nN=1.\n\\]}\n\\end{defn}\n\\begin{enumerate}\n\\alph{enumii}\n\\item a\n\\end{enumerate}');
    const words = d.blocks.flatMap(b => (b.k === 'p' ? b.runs.map(r => (r.t === 'text' ? r.s : '')) : [])).join('|');
    expect(words).not.toMatch(/\}|enumii/);
  });
  it('the bibliography: items with their own labels, cited by them, written back as thebibliography', () => {
    const d = doc('See \\cite{c}.\n\\begin{thebibliography}{99}\n\\bibitem[Colley 2012]{c} Susan Colley.\n\\bibitem{d} Do Carmo.\n\\end{thebibliography}');
    const items = d.blocks.filter(b => b.k === 'p' && b.list === 'bib') as PBlock[];
    expect(items.map(b => [b.label, b.bib])).toEqual([['Colley 2012', { key: 'c', widest: '99' }], [undefined, { key: 'd', widest: '99' }]]);
    expect(JSON.stringify(d.blocks[0])).toContain('[Colley 2012]');
    const tex = docLatex(d);
    expect(tex).toContain('\\begin{thebibliography}{99}\n\\bibitem[Colley 2012]{c} Susan Colley.\n\\bibitem{d} Do Carmo.\n\\end{thebibliography}');
    expect(tex).not.toContain('\\section*{References}');
  });
  it('a theorem\'s note keeps its maths; \\thanks, \\address, \\email and the page size go with the preamble', () => {
    const d = doc('\\title{T}\\author{A}\\thanks{Thanks.}\\email{a@b.c}\\address{Here}\\maketitle\n\\begin{defn}[$n$-space]x\\end{defn}', '\\documentclass[12pt]{amsart}\n\\textwidth 6.5 in \\oddsidemargin 0 in\n');
    expect((d.blocks.find(b => b.k === 'box') as BoxBlock).title).toBe('$n$-space');
    expect(d.preamble).toMatch(/\\textwidth 6\.5 in[\s\S]*\\thanks\{Thanks\.\}[\s\S]*\\email\{a@b\.c\}[\s\S]*\\address\{Here\}/);
  });
});

describe('the LaTeX view and back keeps the book (round 6)', () => {
  const doc = (body: string) => readLatex(`\\documentclass{amsart}\n\\newcommand{\\RR}{\\mathbb{R}}\n\\begin{document}\n${body}\n\\end{document}`);
  const again = (d: ReturnType<typeof doc>) => readLatex(`${d.preamble ?? ''}\n\\begin{document}\n${bodyLatex(d.blocks, d.preamble)}\n\\end{document}`);
  const strip = (d: ReturnType<typeof doc>) => JSON.stringify(d.blocks, (k, v) => (k === 'id' || k === 'box' ? undefined : v));
  it('a matrix inside $…$ in an item is a formula, not an environment of its own', () => {
    const d = doc('\\begin{enumerate}\n\\item[(a)] $\\begin{bmatrix} -i&0\\\\3&5 \\end{bmatrix}+I$\n\\item[(b)] $(5-3i)I_3$.\n\\item[(c)] $-\\begin{bmatrix} 1&0 \\end{bmatrix}$.\n\\end{enumerate}');
    expect(d.blocks.map(b => b.k)).toEqual(['p', 'p', 'p']);
    expect(((d.blocks[0] as PBlock).runs[0] as { latex: string }).latex).toContain('\\begin{bmatrix}');
    expect(strip(again(d))).toBe(strip(d));
  });
  it('a display inside an item stays in the item (no list closed and opened around it)', () => {
    const d = doc('\\begin{enumerate}\n\\item First, and\n\\[ x = 1 \\]\n\\item Second.\n\\end{enumerate}');
    const tex = bodyLatex(d.blocks, d.preamble);
    expect(tex.match(/\\begin\{enumerate\}/g)).toHaveLength(1);
    expect(strip(again(d))).toBe(strip(d));
  });
  it('spaces at the ends of \\textbf{…} and \\emph{…} are kept', () => {
    const d = doc('\\textbf{Set, }$x$ and $y$\\emph{ denotes} it.');
    expect((d.blocks[0] as PBlock).runs).toEqual([{ t: 'text', s: 'Set, ', b: true }, { t: 'math', latex: 'x' }, { t: 'text', s: ' and ' }, { t: 'math', latex: 'y' }, { t: 'text', s: ' denotes', i: true }, { t: 'text', s: ' it.' }]);
    expect(strip(again(d))).toBe(strip(d));
  });
  it('maths in a section title is maths (\\texorpdfstring takes the TeX), and is written back as maths', () => {
    const d = doc('\\section{Paths in \\texorpdfstring{$\\RR^n$}{Rn}}\nText.\n\\begin{theorem}[On $\\RR^n$]\nBody.\n\\end{theorem}');
    expect(d.blocks[0]).toMatchObject({ k: 'h', text: 'Paths in $\\mathbb{R}^n$' });
    const tex = bodyLatex(d.blocks, d.preamble);
    expect(tex).toContain('\\section{Paths in $\\mathbb{R}^n$}');
    expect(strip(again(d))).toBe(strip(d));
  });
  it('an empty formula writes nothing ($$ would open a display)', () => {
    const d = doc('Words.');
    (d.blocks[0] as PBlock).runs.push({ t: 'math', latex: '' });
    expect(bodyLatex(d.blocks, d.preamble)).toBe('Words.');
  });
});

describe('lines ended by hand, room and new pages, as pdflatex reads them', () => {
  const body = (s: string) => readLatex(`\\documentclass{article}\\begin{document}${s}\\end{document}`).blocks;
  const again = (s: string) => bodyLatex(body(s));
  const words = (b: { k: string } | undefined) => (b as PBlock).runs.map(r => (r.t === 'text' ? r.s : '')).join('');

  it('the [ of \\\\[2pt] in words is that line\'s room, not a display', () => {
    const b = body(String.raw`One \\[2pt] two \\ three\newline four. \[ x = 1 \] After.`);
    expect(b.map(x => x.k)).toEqual(['p', 'math', 'p']);
    expect(words(b[0]).trim()).toBe(`One${BREAK}two${BREAK}three${BREAK}four.`);
    expect(again(String.raw`One \\[2pt] two \\ three`)).toBe('One\\\\[2pt]\ntwo\\\\\nthree');
  });
  it('a blank line after a display starts a paragraph of its own, and comes back', () => {
    const [, , p] = body('Let\n\\[ x = 1 \\]\n\nNew.');
    expect((p as PBlock).apart).toBe(true);
    expect((body('Let\n\\[ x = 1 \\]\nso on.')[2] as PBlock).apart).toBeUndefined();
    expect(again('Let\n\\[ x = 1 \\]\n\nNew.')).toMatch(/\\\]\n\nNew\./);
    expect(again('Let\n\\[ x = 1 \\]\nso on.')).toMatch(/\\\]\nso on\./);
  });
  it('\\noindent, the skips and \\newpage are kept above their block', () => {
    const src = 'One.\n\n\\bigskip\n\n\\noindent \\textbf{Two.}\n\n\\newpage\n\\vspace*{1in}\n\n\\section{Three}';
    const b = body(src);
    expect(b.map(x => x.above)).toEqual([undefined, '\\bigskip', '\\newpage\n\\vspace*{1in}']);
    expect((b[1] as PBlock).flush).toBe(true);
    expect(again(src)).toBe(src);
  });
  it('\\par, \\newpage and \\vfill end the paragraph they stand in; \\bigskip waits for its end', () => {
    const b = body('One\\par two \\newpage three\\bigskip\n\nfour \\vfill five');
    expect(b.map(x => words(x).trim())).toEqual(['One', 'two', 'three', 'four', 'five']);
    expect(b.map(x => x.above)).toEqual([undefined, undefined, '\\newpage', '\\bigskip', '\\vfill']);
    // (inside a group it is one paragraph still)
    expect(body('\\textbf{a\\par b} c')).toHaveLength(1);
  });
  it('words right after a list are not indented; after a blank line they are', () => {
    const list = '\\begin{itemize}\n\\item a\n\\end{itemize}';
    expect((body(`${list}\nSo.`)[1] as PBlock).flush).toBe(true);
    expect((body(`${list}\n\nSo.`)[1] as PBlock).flush).toBeUndefined();
    expect(again(`${list}\nSo.`)).toMatch(/\\end\{itemize\}\nSo\.$/);
  });
  it('the spaces of words that are not a plain one come back as written', () => {
    const src = String.raw`Theorem~2, e.g.\ this,\quad and \hspace{1cm} so \hfill 3\,cm`;
    expect(again(src).replace(/\s+/g, ' ')).toBe(src);
  });
  it('\\\\ at the end of a paragraph leaves an empty line; centred, it only ends the line', () => {
    expect(words(body('One. \\\\\n\nTwo.')[0])).toBe(`One.${BREAK}`);
    expect(words(body('\\begin{center}\nOne \\\\ two \\\\\n\\end{center}')[0]).trim()).toBe(`One${BREAK}two`);
  });
  it('a quote or centred words inside an item stay inside it', () => {
    const src = '\\begin{itemize}\n\\item One\n\\begin{quote}\nTwo\n\\end{quote}\n\\item Three\n\\end{itemize}';
    const b = body(src) as PBlock[];
    expect(b.map(x => [words(x).trim(), !!x.within, !!x.quote])).toEqual([['One', false, false], ['Two', true, true], ['Three', false, false]]);
    expect(body(again(src)).map(({ id: _, ...x }) => x)).toEqual(b.map(({ id: _, ...x }) => x));
  });
  it('an item that opens with a display has its bullet all the same', () => {
    const b = body('\\begin{itemize}\n\\item\n\\[ x = 1 \\]\n\\end{itemize}');
    expect(b.map(x => x.k)).toEqual(['p', 'math']);
    expect((b[0] as PBlock).list).toBe('ul');
  });
  it('faces switched on for a group ({\\em …}) are not the commands: no room after their last letter', () => {
    const src = String.raw`Old {\em words of} it, \emph{new of} it, {\sffamily s} \textsf{t} {\bfseries\em b}`;
    expect((body(src)[0] as PBlock).runs.map(r => r.t === 'text' && r.sw)).toContain(true);
    expect(again(src)).toBe(src);
    // (unless the paper asks for the room itself)
    expect(again(String.raw`{\em words of\/} it`)).toBe(String.raw`\emph{words of} it`);
  });
  it('\\qedhere puts the box on that line, \\qed where it stands, and both come back', () => {
    const src = String.raw`\newtheorem{x}{X}\begin{proof} So it is. \[ x = 1 \qedhere \] \end{proof}`;
    expect(again(src)).toContain('\\qedhere');
    expect((body(String.raw`\begin{proof} One. \begin{itemize} \item last \qedhere \end{itemize}\end{proof}`).find(b => (b as PBlock).qed) as PBlock).runs).toHaveLength(1);
  });
  it('a file with no \\maketitle has no title on its page, and none goes out', () => {
    const src = '\\documentclass{article}\n\\title{Unseen}\n\\begin{document}\nWords.\n\\end{document}';
    const d = readLatex(src);
    expect(d.untitled).toBe(true);
    expect(docLatex(d)).not.toContain('\\maketitle');
    expect(readLatex(src.replace('Words.', '\\maketitle\nWords.')).untitled).toBeUndefined();
  });
  it('sizes are kept: a few words, a whole paragraph, a switch in centred lines', () => {
    const runs = (b: { k: string }) => (b as PBlock).runs.map(r => [r.t === 'text' ? r.s : '$', (r as { size?: string }).size]);
    const few = String.raw`Some {\small smaller $x$} and {\Large \textbf{big}} words.`;
    expect(runs(body(few)[0])).toEqual([['Some ', undefined], ['smaller ', 'small'], ['$', 'small'], [' and ', undefined], ['big', 'Large'], [' words.', undefined]]);
    expect(again(few)).toBe(few);
    const all = String.raw`{\Large All of it\par}`;
    expect((body(all)[0] as PBlock).size).toBe('Large');
    expect(again(all)).toBe(all);
    // (a group that ends before the paragraph does leaves its lines where they are)
    expect((body(String.raw`{\Large All of it}`)[0] as PBlock).size).toBeUndefined();
    const title = body('\\begin{center}\n\\Large Homework \\\\ \\normalsize by me\n\\end{center}')[0] as PBlock;
    expect(runs(title)).toEqual([[`Homework${BREAK}`, 'Large'], ['by me', undefined]]);
    expect(runs(body('\\begin{center}\\bf Title\\end{center} After')[0])).toEqual([['Title', undefined]]);
    const lines = '\\begin{center}\n{\\Large \\textbf{Homework}}\\\\[4pt]\n{\\small by me\\par}\n\\end{center}';
    expect(again(lines)).toBe(lines);
  });
  it('a size round several paragraphs, or a list, is each one\'s', () => {
    const b = body('{\\small One.\n\nTwo.}\n\nThree.') as PBlock[];
    expect(b.map(x => [words(x), (x.runs[0] as { size?: string }).size, x.size])).toEqual([['One.', 'small', 'small'], ['Two.', 'small', undefined], ['Three.', undefined, undefined]]);
    expect((body('\\begin{footnotesize}\n\\begin{itemize}\n\\item a\n\\end{itemize}\n\\end{footnotesize}')[0] as PBlock).runs[0]).toMatchObject({ size: 'footnotesize' });
  });
  it('rules, dots and flushed lines come back as written', () => {
    for (const src of [String.raw`Name: \hrulefill`, String.raw`One\dotfill 12`, String.raw`A \rule[2pt]{0.5\textwidth}{0.4pt} b`, 'One.\n\n\\hrule\n\nTwo.', '\\begin{flushright}\nMe\\\\\nMath 101\n\\end{flushright}', '\\begin{flushleft}\nMe\n\\end{flushleft}', String.raw`On \today{} and \today.`, 'One.\n\n\\thispagestyle{empty}\n\nTwo.']) expect(again(src).trim()).toBe(src);
  });
  it('an align of one row, and split in an equation, are not \\[ and aligned', () => {
    const align = '\\begin{align*}\n  x &= 1\n\\end{align*}', split = '\\begin{equation}\n\\begin{split}\n  x &= 1 \\\\\n  &= 2\n\\end{split}\n\\end{equation}';
    expect(again(align)).toBe(align);
    expect(again(split)).toBe(split);
    expect(again(split.replace(/split/g, 'aligned'))).toBe(split.replace(/split/g, 'aligned'));
  });
  it('a \\par inside a group ends the paragraph there', () => {
    const d = readLatex('\\begin{document}\nA line.\n\n{\\small A small one.\\par}\nAnother.\n\\end{document}', 'a.tex');
    expect(d.blocks.map(b => b.k === 'p' && b.runs.map(r => (r.t === 'text' ? r.s : '')).join(''))).toEqual(['A line.', 'A small one.', 'Another.']);
  });
  it('centred paragraphs of one environment stay in it, and two environments stay two', () => {
    for (const src of ['\\begin{center}\nOne\n\nTwo\n\\end{center}', '\\begin{center}\nOne\n\\end{center}\n\n\\begin{center}\nTwo\n\\end{center}']) expect(again(src)).toBe(src);
  });
  it('a display right after a list is told from one after a blank line', () => {
    const list = '\\begin{itemize}\n\\item a\n\\end{itemize}', d = '\\[\n  x = 1\n\\]';
    for (const src of [`${list}\n${d}`, `${list}\n\n${d}`, `${d}\n\n${d}`]) expect(again(src)).toBe(src);
  });
  it('how paragraphs and pages are set, said at the start of the body, goes with the preamble', () => {
    const src = '\\documentclass{article}\n\\begin{document}\n\\setlength{\\parindent}{0pt}\n\\pagestyle{fancy}\\lhead{\\textbf{Me}}\n\nWords.\n\\end{document}';
    const d = readLatex(src);
    expect(d.preamble).toContain('\\setlength{\\parindent}{0pt}\n\\pagestyle{fancy}\n\\lhead{\\textbf{Me}}');
    expect(words(d.blocks[0])).toBe('Words.');
  });
});

describe('the title page and the headings, in and out', () => {
  const file = (head: string, body = 'Words.') => `\\documentclass{article}\n${head}\n\\begin{document}\n\\maketitle\n${body}\n\\end{document}`;
  const out = (d: Doc) => docLatex(withFront(d));
  it('a title of two lines, sizes and maths, several authors and a note come back as written', () => {
    const src = file('\\title{Decay of $L^p$ norms\\\\ \\large Problem Set 4}\n\\author{Ann\\thanks{With help.}\\\\ Cairo \\and Bob}\n\\date{May 2026}');
    const d = readLatex(src);
    expect([d.title, d.author, d.date]).toEqual([`Decay of $L^p$ norms${BREAK}Problem Set 4`, `Ann${BREAK}Cairo \\and Bob`, 'May 2026']);
    for (const x of ['\\title{Decay of $L^p$ norms\\\\ \\large Problem Set 4}', '\\author{Ann\\thanks{With help.}\\\\ Cairo \\and Bob}', '\\date{May 2026}']) expect(out(d)).toContain(x);
  });
  it('edited, what changed is in the file and the rest is written as it was', () => {
    const d = readLatex(file('\\title{Decay\\\\ \\large Problem Set 4}\n\\author{Ann\\thanks{With help.} \\and Bob}\n\\date{\\today}'));
    d.title = `Decay of $L^p$ norms${BREAK}Problem Set 5`; d.author = 'Ann Lee \\and Bob'; d.date = '';
    const again = readLatex(out(d));
    expect([again.title, again.author, again.date]).toEqual([d.title, d.author, '']);
    expect(out(d)).toMatch(/\\large Problem Set 5\}/);
    expect(out(d)).toContain('\\thanks{With help.}');
  });
  it('an author commented out is none', () => expect(readLatex(file('\\title{T}\n\\author{Ann}\n%\\author{Bob}')).author).toBe('Ann'));
  it('a heading keeps its emphasis, its reference and its note', () => {
    for (const h of ['\\section{A \\emph{second} one after Section~\\ref{s}}', '\\section{On $L^p$ spaces}', '\\subsection{Notes\\footnote{Here.}}']) {
      const d = readLatex(file('\\title{T}', `${h}\n\nMore.`));
      expect(out(d)).toContain(h);
    }
    const d = readLatex(file('\\title{T}', '\\section{A \\emph{big} one}')), b = d.blocks[0] as HBlock;
    b.text = 'A $\\pi$ big one';
    expect(out(d)).toContain('\\section{A $\\pi$ \\emph{big} one}');
  });
  it('words straight after code go on with no indent, after a blank line they are a paragraph', () => {
    for (const gap of ['\n', '\n\n']) {
      const src = `One.\n\n\\begin{verbatim}\nx = 1\n\\end{verbatim}${gap}Two.`;
      expect(docLatex(readLatex(file('\\title{T}', src)))).toContain(`\\end{verbatim}${gap}Two.`);
    }
  });
});
