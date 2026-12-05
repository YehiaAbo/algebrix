// What the rows of a display claim (doc/steps.ts), for the engine to check.
import { it, expect } from 'vitest';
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
  expect(claims(['S = \\{x > 0\\} = T'])).toEqual([{ row: 0, a: '\\{x > 0\\}', b: 'T', rel: '=' }]);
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
