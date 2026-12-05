import { it, expect } from 'vitest';
import katex from 'katex';
import { diagrams } from '../src/doc/diagram';
const ok = (s: string) => { const h = katex.renderToString(s, { throwOnError: false, strict: 'ignore' }); return !h.includes('katex-error') && !h.includes('#cc0000'); };

it('an \\xymatrix square is an array with arrows that KaTeX draws', () => {
  const d = diagrams('\\xymatrix{ A \\ar[r]^f \\ar[d]_g & B \\ar[d]^h \\\\ C \\ar[r]_k & D }');
  expect(d).toContain('\\xrightarrow{\\quad f\\quad}');
  expect(d).toContain('\\xrightarrow[\\quad k\\quad]{\\quad \\quad}');
  expect(d).toContain('\\mathllap{\\scriptstyle g\\,}\\Big\\downarrow');
  expect(d).toContain('\\Big\\downarrow\\mathrlap{\\scriptstyle \\,h}');
  expect(ok(d)).toBe(true);
});
it('slanting, equal, hooked, onto and labelled-in-braces arrows; a row of a short exact sequence', () => {
  for (const s of ['\\xymatrix{ A \\ar[dr]^{\\phi} \\ar[r] & B \\ar[d] \\\\ & C }', '\\xymatrix{ 0 \\ar[r] & M_1 \\ar[r] & M_2 \\ar[r] & M_3 \\ar[r] & 0 }',
    '\\xymatrix{ A \\ar@{=}[r] & A \\ar@{^{(}->}[r] & B \\ar@{->>}[r]^{\\pi} & C }', '\\xymatrix@C=3pc{ ffx \\ar@{=}[r]^-{\\ap f{Hx}} \\ar@{=}[d]_{H(fx)} & fx \\ar@{=}[d]^{Hx} \\\\ fx \\ar@{=}[r]_-{Hx} & x }'])
    expect(ok(diagrams(s)), diagrams(s)).toBe(true);
});
it('a {tikzcd} the same way', () => {
  const d = diagrams('\\begin{tikzcd} A \\arrow[r, "f"] \\arrow[d, "g"\'] & B \\arrow[d, "h"] \\\\ C \\arrow[r, "k"\', hook] & D \\end{tikzcd}');
  expect(d).toContain('\\xrightarrow{\\quad f\\quad}');
  expect(d).toContain('\\xhookrightarrow[\\quad k\\quad]{\\quad \\quad}');
  expect(ok(d)).toBe(true);
});
