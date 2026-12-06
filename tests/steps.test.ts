// What the rows of a display claim (doc/steps.ts), for the engine to check.
import { it, expect, describe } from 'vitest';
import { claims } from '../src/doc/steps';

it('a chain: each row that starts at = links the last side above to its own', () => {
  expect(claims(['(x+1)^2', '= (x+1)(x+1)', '= x^2+2x+1'])).toEqual([
    { row: 1, a: '(x+1)^2', b: '(x+1)(x+1)', rel: '=' },
    { row: 2, a: '(x+1)(x+1)', b: 'x^2+2x+1', rel: '=' },
  ]);
  // a row's own chain; a name on the left (y =) is what is being defined, not a link
  expect(claims(['y = (x+1)^2 = x^2+2x+1'])).toEqual([{ row: 0, a: '(x+1)^2', b: 'x^2+2x+1', rel: '=' }]);
  expect(claims(['a^2 - b^2 = (a-b)(a+b) \\le a^2'])).toEqual([
    { row: 0, a: 'a^2 - b^2', b: '(a-b)(a+b)', rel: '=' }, { row: 0, a: '(a-b)(a+b)', b: 'a^2', rel: '≤' }]);
});
it('steps: a full row under another, or after an arrow, says the same as the line before it', () => {
  expect(claims(['2x+3 = 7', '2x = 4', 'x = 2'])).toEqual([
    { row: 1, a: '2x+3 = 7', b: '2x = 4' }, { row: 2, a: '2x = 4', b: 'x = 2' }]);
  expect(claims(['2x = 4 \\implies x = 2'])).toEqual([{ row: 0, a: '2x = 4', b: 'x = 2', rel: '⇒' }]);
  expect(claims(['x^2 = 4', '\\iff x = \\pm 2'])).toEqual([{ row: 1, a: 'x^2 = 4', b: 'x = \\pm 2' }]);
  // a chain then a step: y = 2x + 3 = 7 says y = 7
  expect(claims(['2x+3 = 7', '\\Rightarrow 2x \\le 4'])).toEqual([{ row: 1, a: '2x+3 = 7', b: '2x \\le 4', rel: '⇒' }]);
});
it('definitions and systems: two names defined are not a step; two lines in two letters are soft', () => {
  expect(claims(['f(x) = x^2', 'g(x) = \\sin x'])).toEqual([]);
  // facts listed one under another, with no letter in common
  expect(claims(['\\sin^2 x + \\cos^2 x = 1', 'e^{i\\pi} + 1 = 0'])).toEqual([]);
  expect(claims(['x + y = 1', 'x - y = 3'])).toEqual([{ row: 1, a: 'x + y = 1', b: 'x - y = 3', soft: true }]);
  expect(claims(['y = 2x+1', 'y = 2x'])).toEqual([{ row: 1, a: 'y = 2x+1', b: 'y = 2x', soft: true }]);
});
it('what the engine cannot weigh claims nothing and breaks the chain', () => {
  expect(claims(['x \\in A', '= 3'])).toEqual([]);
  expect(claims(['a = b, \\quad c = d'])).toEqual([]);
  expect(claims(['f(x) = x^2 \\text{ for } x > 0'])).toEqual([]);
  expect(claims(['a_n \\to 0', 'a_n = 1/n'])).toEqual([]);
  // brackets hold their relations: \{x : x > 0\}, f(x=1), \left( \right)
  expect(claims(['S = \\{x > 0\\} = \\{0 < x\\}'])).toEqual([{ row: 0, a: '\\{x > 0\\}', b: '\\{0 < x\\}', rel: '=' }]);
  // a link whose letters come or go leans on words around it (x = 1/2 said above)
  expect(claims(['\\sqrt{x^2+y^2} = \\sqrt{1/4+y^2}'])).toEqual([]);
  expect(claims(['\\sum_{k=1}^n k', '= \\frac{n(n+1)}{2}']).length).toBe(1);
  // vectors, norms, notes in words at the end of a row
  expect(claims(['a+b = (2+5,4+(-2))'])).toEqual([]);
  expect(claims(['||(x,y)|| = \\sqrt{x^2+y^2}'])).toEqual([]);
  expect(claims(['(a+b)^2', '= a^2+2ab+b^2{\\text{ (by definition)}}'])).toEqual([{ row: 1, a: '(a+b)^2', b: 'a^2+2ab+b^2', rel: '=' }]);
  expect(claims(['\\lim_{h\\to 0}8h^4+3h+1 = 1'])).toEqual([]);
  // from the Calc 3 book: sets, bracket rows, bound indices, a limit over more terms, grouping braces
  expect(claims(['\\{1,2\\}', '= \\{2,1\\}'])).toEqual([]);
  expect(claims(['2[-\\sin t\\,\\,\\cos t]', '= [-2\\sin t\\,\\,2\\cos t]'])).toEqual([]);
  expect(claims(['x^\\alpha = {\\prod_{i=1}^3}x_i^{\\alpha_i} = x_1x_2'])).toEqual([]);
  expect(claims(['f', '= \\lim_{h\\rightarrow 0}8h^4+3267', '= 3267'])).toEqual([]);
  expect(claims(['\\frac{1}{6}\\left\\{6+13\\right\\}', '= \\frac{1}{6}\\left\\{19\\right\\}'])).toEqual([{ row: 1, a: '\\frac{1}{6}\\left(6+13\\right)', b: '\\frac{1}{6}\\left(19\\right)', rel: '=' }]);
  // two rows each giving a letter a value may be a system (2/6 = α, 0 = α): a soft step
  expect(claims(['\\frac{-2}{-6} = \\alpha', '0 = \\alpha'])[0]?.soft).toBe(true);
  expect(claims(['\\left(a+b\\right)^2 = a^2+2ab+b^2.'])).toEqual([]);
  // labels, &, and the full stop at the end are not the maths
  expect(claims(['(a+b)^2 &= (a+b)(a+b) \\label{e1}', '&= a^2+2ab+b^2.'])).toEqual([
    { row: 0, a: '(a+b)^2', b: '(a+b)(a+b)', rel: '=' }, { row: 1, a: '(a+b)(a+b)', b: 'a^2+2ab+b^2', rel: '=' }]);
});

it('the judge round 3 cases: chains checked from their first link, Greek letters, hypotheses, + C, i, long formulas, cases', () => {
  // the first link of a chain over rows is checked too
  expect(claims(['(a+b)^2 = a^2+b^2', '= a^2+b^2']).map(c => c.row)).toEqual([0, 1]);
  // a fact about numbers alone
  expect(claims(['\\sqrt2 < 1.4'])).toEqual([{ row: 0, a: '\\sqrt2', b: '1.4', rel: '<' }]);
  // Greek letters are letters
  expect(claims(['2\\theta+1=5', '\\theta=3'])).toEqual([{ row: 1, a: '2\\theta+1 = 5', b: '\\theta = 3' }]);
  // ε and δ: hypotheses in words; letters that come and go are not steps
  expect(claims(['|f(x)-L|<\\varepsilon', '|x-2|<\\delta'])).toEqual([]);
  expect(claims(['|x-2|<\\delta \\implies |x^2-4|<5\\delta'])).toEqual([]);
  // an indefinite integral's chain is up to a constant
  expect(claims(['\\int 2x\\,dx = x^2+C', '= x^2+1+C'])).toEqual([]);
  // i the imaginary unit; a formula broken over rows; cases
  expect(claims(['(1+i)^2 = 1+2i+i^2', '= 2i'])).toEqual([]);
  expect(claims(['a + b + c +', 'd = e'])).toEqual([]);
  expect(claims(['|x| = \\begin{cases} x & x \\ge 0 \\\\ -x & x<0 \\end{cases}'])).toEqual([]);
});

describe('words in braces join two statements (a book read in)', () => {
  it('x=3+0t{\\text{ and }}y=0+1t claims nothing; x_{\\text{max}} = 2 still a row', async () => {
    const { claims } = await import('../src/doc/steps');
    expect(claims(['x=3+0t{\\text{ and }}y=0+1t.'])).toEqual([]);
    expect(claims(['x_{\\text{max}} = 2 + 1', '= 3']).length).toBeGreaterThan(0);
  });
});
