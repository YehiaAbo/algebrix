// A line written under another, judged by what it claims (engine/judge.ts).
import { it, expect } from 'vitest';
import { judge } from '../src/engine/judge';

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
