// A pgfplots axis read and set on the paper (doc/tex/plot.ts), and the little of pgfmath it needs.
import { describe, expect, it } from 'vitest';
import { colour, pgfmath } from '../src/doc/tex/pgfmath';
import { readPlot, setPlot } from '../src/doc/tex/plot';
import { bodyLatex, docLatex } from '../src/doc/model';
import { readLatex } from '../src/doc/latexin';

const at = (s: string, x = 0) => pgfmath(s)?.({ x }) ?? null;
const axis = (opts: string, body: string) => `\\begin{tikzpicture}\\begin{axis}[${opts}]${body}\\end{axis}\\end{tikzpicture}`;
const set = (tex: string) => setPlot(readPlot(tex)!, t => ({ w: 5 * t.length, h: 7, d: 0 }), 10);
const ticks = (tex: string) => readPlot(tex)!.ticks.map(l => l.map(t => t.at));

describe('pgfmath', () => {
  it('counts in degrees, and puts a power before the minus in front of it', () => {
    expect(at('sin(90)')).toBeCloseTo(1);
    expect(at('sin(deg(x))', Math.PI / 6)).toBeCloseTo(0.5);
    expect(at('rad(atan(x))', 1)).toBeCloseTo(Math.PI / 4);
    expect(at('exp(-x^2)', 1)).toBeCloseTo(Math.exp(-1));
    expect(at('2*x^2 - 3*x + 1', 3)).toBe(10);
  });
  it('says nothing about a function it does not know', () => {
    expect(pgfmath('gamma(x)')).toBeNull();
    expect(pgfmath('x +')).toBeNull();
  });
  it('mixes colours as xcolor does', () => {
    expect(colour('blue!70!black')).toBe('#0000b3');
    expect(colour('red!20')).toBe('#ffcccc');
    expect(colour('mycolour')).toBeNull();
  });
});

describe('an axis', () => {
  it('puts its numbers where pgfplots does', () => {
    // widths and limits whose ticks were read off pdflatex's own output
    const wide = (lims: string) => ticks(axis(`scale only axis, width=8.5cm, height=5.6cm, axis lines=middle, ${lims}`, '\\addplot[domain=-1:1] {x};'));
    expect(wide('xmin=-10.62, xmax=10.62, ymin=-6.94, ymax=6.94')).toEqual([[-10, -5, 0, 5, 10], [-6, -4, -2, 0, 2, 4, 6]]);
    expect(wide('xmin=-4.58, xmax=4.58, ymin=-2.99, ymax=2.99')).toEqual([[-4, -2, 0, 2, 4], [-2, -1, 0, 1, 2]]);
    expect(wide('xmin=-3.16, xmax=5.16, ymin=-0.72, ymax=4.72')).toEqual([[-3, -2, -1, 0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4]]);
  });
  it('is drawn: axes, curve, fill under it, words, all inside its box', () => {
    const { w, h, draws } = set(axis('axis lines=middle, xlabel=$x$, ylabel=$y$', '\\addplot[blue, thick, domain=-2:2] {x^2}; \\addplot[fill=red!20, draw=none, domain=0:1] {x^2} \\closedcycle; \\node[above] at (axis cs:1, 1) {$P$};'));
    expect(draws.filter(d => d.k === 'math').map(d => d.k === 'math' && d.latex)).toEqual(expect.arrayContaining(['x', 'y', 'P', '-2', '4']));
    expect(draws.some(d => d.k === 'path' && d.fill && d.c === '#ffcccc')).toBe(true);
    for (const d of draws) { expect(d.x).toBeGreaterThanOrEqual(-0.01); expect(d.x).toBeLessThanOrEqual(w); expect(d.y).toBeLessThanOrEqual(h + 0.01); }
  });
  it('is left alone when any of it is something the page cannot draw as LaTeX would', () => {
    for (const [opts, body] of [['', '\\addplot3[surf] {x*y};'], ['view={30}{40}', '\\addplot {x};'], ['', '\\addplot table {data.csv};'], ['', '\\addplot gnuplot {sin(x)};'], ['', '\\addplot {gamma(x)};'], ['some style of mine', '\\addplot {x};'], ['ymin=0', '\\addplot {x}; \\draw (0,0) circle (3pt);']])
      expect(readPlot(axis(opts, body)), `${opts} | ${body}`).toBeNull();
    expect(readPlot('\\begin{tikzpicture}\\draw (0,0) -- (1,1);\\end{tikzpicture}')).toBeNull();
  });
});

describe('a plot in the document', () => {
  const tex = axis('axis lines=middle', '\\addplot[domain=-2:2] {x^2};');
  const doc = (preamble?: string) => { const { blocks } = readLatex(`\\begin{figure}\\centering ${tex}\\caption{A bowl.}\\end{figure}`); return { v: 1, title: 'T', blocks, ...(preamble ? { preamble } : {}) } as unknown as Parameters<typeof docLatex>[0]; };
  it('goes out as it came, with the package that draws it', () => {
    expect(bodyLatex(doc().blocks)).toContain(tex);
    const out = docLatex(doc());
    expect(out).toContain('\\usepackage{pgfplots}\n\\pgfplotsset{compat=1.18}');
    expect(out).not.toContain('graphicx');
  });
  it('and not twice when the preamble has it', () => {
    expect(docLatex(doc('\\documentclass{article}\n\\usepackage{pgfplots}')).match(/pgfplots\}/g)).toHaveLength(1);
  });
});
