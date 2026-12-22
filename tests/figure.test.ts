import { beforeAll, expect, test, vi } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { Eq, Node, symbols } from '../src/engine/ast';
import { readPlot } from '../src/doc/tex/plot';
import { Sketch, figureTex } from '../src/graph/figure';
import { Frame, Pt } from '../src/graph/frame';
import { Pen } from '../src/graph/paint';
import { curve } from '../src/graph/sample';

// the colours a page would have
beforeAll(() => {
  const of: Record<string, string> = { '--graph-a': '#d97757', '--graph-b': '#8fb2f5', '--graph-c': '#4fae6b', '--graph-d': '#b07fe0', '--graph-e': '#b98d22', '--graph-f': '#d5649a', '--ink': '#f2f0e8', '--muted': '#999999', '--faint': '#777777', '--desk': '#262624' };
  vi.stubGlobal('document', { documentElement: { className: '', dataset: {} }, body: { className: '' } });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (n: string) => of[n] ?? '' }));
});
const F = new Frame({ cx: 0, cy: 0, span: 10, tall: 1 }, 400, 262);
const pen = () => new Sketch({} as CanvasRenderingContext2D, F) as Sketch & Pen;
const rhs = (t: string): Node => (parseEquation(t) as Eq).rhs;
/** the \addplot lines of y = … as the graph draws it */
const plotted = (t: string, f: (x: number) => number, swapped = false) => {
  const p = pen(), n = rhs(t), v = symbols(n)[0] ?? 'x';
  p.pieces(curve(f, F, { swapped }), '#d97757', { of: { n, v, given: {}, swapped } });
  const tex = figureTex(p);
  expect(readPlot(tex)).not.toBeNull();
  return tex.split('\n').filter(l => l.includes('\\addplot')).map(l => l.trim().replace('\\addplot[orange!85!black, thick, ', '['));
};


test('a curve goes out as its formula, on as much of the axis as it has', () => {
  expect(plotted('y = x^2', x => x * x)).toEqual(['[domain=-2.6:2.6] {x^2};']);
  expect(plotted('y = 2x + 3', x => 2 * x + 3)).toEqual(['[domain=-4.87:1.88, samples=2] {2*x + 3};']);
  expect(plotted('y = 1/x', x => 1 / x)).toEqual(['[domain=-10.1:-0.15] {1/x};', '[domain=0.15:10.1] {1/x};']);
  expect(plotted('y = sqrt(x - 2)', x => Math.sqrt(x - 2))).toEqual(['[domain=2:10.1] {sqrt(x - 2)};']);
  expect(plotted('x = y^2 - 2', x => x * x - 2, true)).toEqual(['[domain=-3.49:3.49] ({x^2 - 2}, {x});']);
  expect(plotted('y = tan(x)', Math.tan)).toHaveLength(7);
});
test('what LaTeX needs said its own way: degrees, odd roots, more samples for a quick wave or a steep end', () => {
  expect(plotted('y = sin(5x)', x => Math.sin(5 * x))).toEqual(['[domain=-10.1:10.1, samples=401] {sin(deg(5*x))};']);
  expect(plotted('y = x^(1/3)', Math.cbrt)[0]).toMatch(/\{sign\(x\)\*abs\(x\)\^\(1\/3\)\};$/);
  expect(plotted('y = ln(x)', Math.log)).toEqual(['[domain=0.0012:10.1, samples=401] {ln(x)};']);
});
test('a formula that is not the curve drawn is not used: it goes out as its points', () => {
  const [l] = plotted('y = x^2', x => x * x + 1);
  expect(l).toMatch(/coordinates \{\(-?[\d.]+, -?[\d.]+\)/);
});
test('a circle in sight is one, and stays round; a slope field is one line with breaks', () => {
  const p = pen(), ring = Array.from({ length: 121 }, (_, i): Pt => [F.X(3 * Math.cos(i * Math.PI / 60)), F.Y(3 * Math.sin(i * Math.PI / 60))]);
  p.pieces([ring], '#8fb2f5');
  for (let i = 0; i < 5; i++) p.segments([20 * i, 10, 20 * i + 8, 14], '#999999');
  const tex = figureTex(p);
  expect(tex).toContain('\\addplot[blue!70!black, thick, domain=0:360] ({3*cos(x)}, {3*sin(x)});');
  expect(tex.match(/\\addplot\[gray[^;]*coordinates/g)).toHaveLength(1);
  expect(tex).toContain('unbounded coords=jump');
  expect(readPlot(tex)).not.toBeNull();
});
test('a region made of many small tiles goes out as its edge, and what is only there to be dragged stays home', () => {
  const p = pen(), tiles: Pt[][] = [];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) tiles.push([[100 + i * 10, 100 + j * 10], [110 + i * 10, 100 + j * 10], [110 + i * 10, 110 + j * 10], [100 + i * 10, 110 + j * 10]]);
  p.fill(tiles, '#d97757', 0.2);
  p.knob(100, 100, '#d97757', 5);
  const lines = figureTex(p).split('\n').filter(l => l.includes('\\addplot'));
  expect(lines).toHaveLength(1);
  expect(lines[0].match(/\(-?[\d.]+, -?[\d.]+\)/g)).toHaveLength(4);
  expect(lines[0]).toContain('fill opacity=0.2');
});
