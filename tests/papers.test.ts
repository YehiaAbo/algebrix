// Papers pasted cold (round of 2026-12-08): what arXiv-style sources need that the book did not.
import { describe, it, expect } from 'vitest';
import { readLatex, definitions, takeDefs, conditionals, ownEnvironments } from '../src/doc/latexin';
import { mathHtml, setDocMacros } from '../src/doc/tex/render';
import { bodyLatex, PBlock, ImgBlock, BoxBlock, boxName, theoremsOf } from '../src/doc/model';

const doc = (body: string, pre = '\\documentclass{article}\n') => readLatex(`${pre}\\begin{document}\n${body}\n\\end{document}`);
const words = (d: ReturnType<typeof doc>) => d.blocks.flatMap(b => ((b as PBlock).runs ?? [])).map(r => (r as { s?: string }).s ?? '').join('');
const bad = (html: string) => /katex-error/.test(html);

describe('the author\'s macros run through a real expander', () => {
  it('\\newcommand with an optional argument, \\DeclarePairedDelimiter and \\def with @ draw without errors', () => {
    const defs = definitions(String.raw`\makeatletter
\newcommand{\pr}[2][P]{#1\left(#2\right)}
\DeclarePairedDelimiter{\abs}{\lvert}{\rvert}
\def\@vect#1{\mathbf{#1}}
\def\vect{\@vect}
\makeatother`);
    expect(defs.length).toBeGreaterThan(2);
    setDocMacros(defs);
    for (const f of ['\\pr{A}', '\\pr[Q]{B}', '\\abs{x}', '\\abs*{\\frac12}', '\\vect{v}']) expect(bad(mathHtml(f, false)), f).toBe(false);
    setDocMacros([]);
  });
  it('an unknown command is drawn by name with a mark, never as a red error', () => {
    const h = mathHtml('\\foozle{x} + 1', false);
    expect(bad(h)).toBe(false);
    expect(h).toContain('tx-unk');
    expect(h).toContain('foozle');
  });
  it('package commands people use draw: siunitx, physics, \\qedhere, \\!_ after a script', () => {
    for (const f of ['\\SI{3}{\\meter\\per\\second}', '\\dv{f}{x}', '\\pdv[2]{f}{x}', '\\bra{f}S\\ket{g}', 'x \\qedhere', '\\Lambda^\\mu\\!_\\nu', '\\bm{x}', '\\mathds{1}'])
      expect(bad(mathHtml(f, false)), f).toBe(false);
  });
});

describe('words as papers write them', () => {
  it('\\verb and \\texttt are typewriter runs, \\textsc small capitals', () => {
    const d = doc('Use \\verb|a_b| and \\texttt{code} in \\textsc{Name}.');
    const runs = (d.blocks[0] as PBlock).runs as { s?: string; f?: string }[];
    expect(runs.find(r => r.s === 'a_b')?.f).toBe('tt');
    expect(runs.find(r => r.s === 'code')?.f).toBe('tt');
    expect(runs.find(r => r.s === 'Name')?.f).toBe('sc');
  });
  it('letter accents become letters, and unknown commands leave no stray text', () => {
    const d = doc('Erd\\H{o}s and Pe\\v{c}ari\\\'c \\mysterycmd{} met\\hspace*{\\fill}.');
    expect(words(d).replace(/\s+/g, ' ')).toBe('Erdős and Pečarić met .'); // (the \\hspace*{\\fill} is a space)
  });
  it('\\url keeps its address as a typewriter link and writes back as \\url', () => {
    const d = doc('See \\url{https://x.y}.');
    expect(bodyLatex(d.blocks, d.preamble)).toContain('\\url{https://x.y}');
  });
});

describe('the body as papers arrange it', () => {
  it('definitions in the body move to the preamble', () => {
    const [body, defs] = takeDefs('Text.\n\\newcommand{\\K}{\\mathbb{K}}\nMore $\\K$.');
    expect(body).not.toContain('newcommand');
    expect(defs.join('')).toContain('\\K');
  });
  it('\\if…\\fi switches are decided', () => {
    const out = conditionals('\\draftfalse\n\\ifdraft DRAFT\\else FINAL\\fi', '\\newif\\ifdraft');
    expect(out).toContain('FINAL');
    expect(out).not.toContain('DRAFT');
  });
  it('a \\newenvironment is opened as written', () => {
    const out = ownEnvironments('\\begin{note}Hi\\end{note}', '\\newenvironment{note}{\\textbf{Note.}}{}');
    expect(out).toContain('\\textbf{Note.}');
    expect(out).not.toContain('\\begin{note}');
  });
  it('an unknown environment passes its text through', () => {
    expect(words(doc('\\begin{frobnicate}Inside words.\\end{frobnicate}'))).toContain('Inside words.');
  });
  it('a theorem kind named by \\newtheorem is a box with that name', () => {
    const d = doc('\\begin{conj}Every even number.\\end{conj}', '\\documentclass{article}\n\\newtheorem{conj}{Conjecture}\n');
    const b = d.blocks.find(x => x.k === 'box') as BoxBlock;
    theoremsOf(d.preamble);
    expect(boxName(b.kind)).toBe('Conjecture');
  });
  it('a TikZ figure is kept as written and written back unchanged', () => {
    const d = doc('\\begin{figure}\n\\begin{tikzpicture}\\draw (0,0)--(1,1);\\end{tikzpicture}\n\\caption{A line}\n\\end{figure}');
    const img = d.blocks.find(b => b.k === 'img') as ImgBlock;
    expect(img.tex).toContain('\\draw (0,0)--(1,1);');
    expect(bodyLatex(d.blocks, d.preamble)).toContain('\\draw (0,0)--(1,1);');
  });
});
