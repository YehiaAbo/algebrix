// A line written under another, judged by what it claims (engine/judge.ts).
import { it, expect } from 'vitest';
import { judge, follows } from '../src/engine/judge';

const k = (a: string, b: string) => judge(a, b).k;

it('equations: the same solutions is the same; a slip is wrong and says where', () => {
  expect(k('2x+3=7', '2x=4')).toBe('same');
  expect(k('2x=4', 'x=2')).toBe('same');
  expect(k('x^2-5x+6=0', '(x-2)(x-3)=0')).toBe('same');
  expect(k('\\frac{x}{3}+\\frac{x}{4}=7', '4x+3x=84')).toBe('same');
  const v = judge('2x+3=7', 'x=5');
  expect(v.k).toBe('wrong');
  expect(v.k !== 'same' && v.k !== 'unknown' && v.at.x).toBe(2);
});
it('a step that drops solutions loses them, one that adds some gains them', () => {
  expect(k('x^2=x', 'x=1')).toBe('loses');          // divided by x
  expect(k('\\sqrt{x+2}=x', 'x+2=x^2')).toBe('gains'); // squared: x = -1 comes in
});
it('several letters: solved for one, at random values of the rest', () => {
  expect(k('y=2x+1', 'x=\\frac{y-1}{2}')).toBe('same');
  expect(k('y=2x+1', 'x=\\frac{y+1}{2}')).toBe('wrong');
  expect(k('\\sin^2\\theta+\\cos^2\\theta=1', '1=1')).toBe('same');
});
it('expressions by their values; inequalities by where they hold', () => {
  expect(k('(a+b)^2', 'a^2+2ab+b^2')).toBe('same');
  expect(k('(a+b)^2', 'a^2+b^2')).toBe('wrong');
  expect(k('\\int_0^1 x^2\\,dx', '\\frac13')).toBe('same');
  expect(k('2x+1<7', 'x<3')).toBe('same');
  expect(k('-2x<6', 'x<-3')).toBe('wrong');
  expect(k('x>3', 'x>1')).toBe('gains');
});
it('what cannot be compared is unknown, never refused', () => {
  expect(k('x^2=-1', 'x^2+1=0')).toBe('unknown');
  expect(k('\\text{hello}', 'x')).toBe('unknown');
});
it('a link of a chain holds for every value: = by values, ≤ wherever both sides have one', () => {
  const f = (a: string, r: string, b: string) => follows(a, r, b).k;
  expect(f('(x+1)^2', '=', 'x^2+2x+1')).toBe('same');
  expect(f('(x+1)^2', '=', 'x^2+1')).toBe('wrong');
  expect(f('x^2+1', '≥', '2x')).toBe('same');
  expect(f('x^2', '≥', '2x')).toBe('unknown');         // true except between 0 and 2: leans on something said before
  expect(f('x^2', '<', '2x - 1')).toBe('wrong');        // false everywhere
  expect(f('\\sqrt{x^2}', '=', 'x')).toBe('unknown');  // for x ≥ 0
  expect(f('|x-2||x+2|', '<', '\\delta|x+2|')).toBe('unknown'); // when |x − 2| < δ
  expect(f('\\sin x', '≤', '1')).toBe('same');
  expect(f('\\int x\\,dx', '=', '\\frac{x^2}{2}+C')).toBe('unknown'); // up to a constant
  expect(f('\\int_0^1 x^2\\,dx', '=', '\\frac13')).toBe('same');
  expect(f('f(x+1)', '=', 'f(x)+1')).toBe('wrong');      // a function you didn't define is any function
});
it('the values that show a slip are the ones a reader would try: small whole numbers', () => {
  const v = follows('x^2+x+x+1', '=', 'x^2+2x');
  expect(v.k === 'wrong' && v.at).toEqual({ x: 1 });
  const w = judge('(a+b)^2', 'a^2+b^2');
  expect(w.k === 'wrong' && w.at).toEqual({ a: 1, b: 2 });
});
it('what the reader does not understand is not judged; ± is both; \\implies is one way; far roots are found', () => {
  expect(k('x^2=4', 'x=\\pm 2')).toBe('same');
  expect(k('x^2=4', 'x=\\pm 3')).toBe('wrong');
  expect(k('x^2-2x-3=0', 'x=1\\pm 2')).toBe('same');
  expect(k('\\lfloor x\\rfloor+1=3', '\\lfloor x+1\\rfloor=3')).toBe('unknown');
  expect(follows('A\\subset B', '=', 'B\\subset A').k).toBe('unknown');
  // sets are judged region by region
  expect(follows('A\\cap B', '=', 'B\\cap A').k).toBe('same');
  expect(follows('(A\\cup B)^c', '=', 'A^c\\cap B^c').k).toBe('same');
  expect(follows('(A\\cup B)^c', '=', 'A^c\\cup B^c').k).toBe('wrong');
  expect(follows('A\\setminus (B\\cap C)', '=', '(A\\setminus B)\\cup (A\\setminus C)').k).toBe('same');
  expect(k('x+1=3', 'x=25')).toBe('wrong');
  expect(k('2\\theta+1=5', '\\theta=3')).toBe('wrong');
  expect(follows('e^{5x}', '=', 'e^{6x}').k).toBe('wrong');
  expect(judge('\\sqrt{x+2}=x', 'x+2=x^2', true).k).toBe('same');
  expect(judge('x=2', 'x^2=4', true).k).toBe('same');
  expect(judge('x^2=x', 'x=1', true).k).toBe('loses');
});
