// Commutative diagrams: read from tikz-cd and xy-pic, written back as tikz-cd, set as tikz-cd sets them.
import { it, expect } from 'vitest';
import { readCD, cdLatex } from '../src/doc/diagram';
import { setCD } from '../src/doc/tex/cd';

const SQ = String.raw`\begin{tikzcd} A \arrow[r, "f"] \arrow[d, "g"'] & B \arrow[d, "h"] \\ C \arrow[r, "k"', hook] & D \end{tikzcd}`;
// a measure where every object is 8pt wide, 7pt high: lengths below in pt (em 10, ex 4.3)
const m = (l: string) => ({ w: l.startsWith('\\scriptstyle') ? 4 : 8, h: 7, d: 0 });

it('a {tikzcd} is read and written back the same (and again)', () => {
  const cd = readCD(SQ)!;
  expect(cd.rows.map(r => r.map(c => c.obj))).toEqual([['A', 'B'], ['C', 'D']]);
  expect(cd.rows[1][0].arrows[0]).toMatchObject({ dx: 1, dy: 0, below: 'k', kind: 'hook' });
  const back = cdLatex(cd);
  expect(back).toContain('A \\arrow[r, "f"] \\arrow[d, "g"\']');
  expect(back).toContain('C \\arrow[r, "k"\', hook]');
  expect(cdLatex(readCD(back)!)).toBe(back);
});

it('options it does not draw are kept; bends, shifts, phantoms, descriptions and kinds come back', () => {
  const s = String.raw`\begin{tikzcd}[column sep=large] T \arrow[dr, bend left=20, "x"] \arrow[r, shift left, "F", red] \arrow[d, phantom, "\lrcorner", very near start] & X \arrow[d, dashed, "{(a,b)}" description, two heads] \\ Y & Z \arrow[l, Rightarrow] \arrow[u, equal] \arrow[l, maps to, crossing over] \end{tikzcd}`;
  const cd = readCD(s)!;
  expect(cd.opts).toBe('column sep=large');
  const [t, x] = cd.rows[0];
  expect(t.arrows[0]).toMatchObject({ dx: 1, dy: 1, bend: 20, above: 'x' });
  expect(t.arrows[1]).toMatchObject({ shift: 1, rest: ['red'] });
  expect(t.arrows[2]).toMatchObject({ phantom: true, mid: '\\lrcorner', pos: 0.125 });
  expect(x.arrows[0]).toMatchObject({ dash: 'dashed', kind: 'onto', mid: '(a,b)' });
  expect(cd.rows[1][1].arrows.map(a => a.kind)).toEqual(['imp', 'eq', 'maps']);
  const again = readCD(cdLatex(cd))!;
  expect(again).toEqual(cd);
});

it('an \\xymatrix reads as the same diagram (written back as tikz-cd)', () => {
  const cd = readCD(String.raw`\xymatrix@C=3pc{ A \ar[r]^f \ar[d]_g & B \ar@{->>}[d]^h \\ C \ar@{^{(}->}[r]_k & D }`)!;
  expect(cd.opts).toBe('column sep=3pc');
  expect(cd.rows[0][0].arrows).toMatchObject([{ dx: 1, above: 'f' }, { dy: 1, below: 'g' }]);
  expect(cd.rows[0][1].arrows[0].kind).toBe('onto');
  expect(cd.rows[1][0].arrows[0]).toMatchObject({ kind: 'hook', below: 'k' });
  expect(readCD('A \\xymatrix{a} B')).toBeNull();
});

it('set as tikz-cd: columns 2.4em and rows 1.8em apart between the nodes, an arrow edge to edge at the axis, its label half an ex off it', () => {
  const b = setCD(readCD(SQ)!, m, 10, 4.3);
  const [A, B, C] = b.cells;
  // node half widths 4 + 1ex; columns 2.4em apart between node edges
  expect(B.x - A.x).toBeCloseTo(8 + 2 * 4.3 + 24, 6);
  // rows: depth .85ex + 1.8em + height 7 + .85ex
  expect(C.y - A.y).toBeCloseTo(0.85 * 4.3 + 18 + 7 + 0.85 * 4.3, 6);
  const f = b.draws.find(d => d.k === 'path')!;
  const [x0, y0, x1, y1] = f.d.match(/-?[\d.]+/g)!.map(Number).map((v, i) => v + (i % 2 ? f.y : f.x));
  expect(y0).toBeCloseTo(A.y - 2.5, 2);   // the axis
  expect(y1).toBeCloseTo(y0, 6);
  expect(x0).toBeCloseTo(A.x + 8 + 4.3, 2); // from the node's edge
  expect(x1).toBeCloseTo(B.x - 4.3, 2);
  const lab = b.draws.find(d => d.k === 'math' && d.latex === '\\scriptstyle f')!;
  expect(lab.y + 0).toBeCloseTo(y0 - 0.5 * 4.3, 2); // its bottom (depth 0) half an ex over the line
  // the box: centred on the middle of the matrix
  expect(A.y - 7 - 0.85 * 4.3).toBeCloseTo(-(C.y + 0.85 * 4.3), 6);
});
