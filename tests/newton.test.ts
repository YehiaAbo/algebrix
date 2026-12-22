// Newton's method by hand (src/engine/newton.ts): the curve an equation is a crossing of, and a step at a time
import { describe, expect, it } from 'vitest';
import { evaluate, num, Eq } from '../src/engine/ast';
import { asCurve, crossingOf, newtonStep, nextGuess } from '../src/engine/newton';
import { parseEquation as ex } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const C = (s: string) => crossingOf(ex(s));
const step = (s: string, a: number) => { const r = newtonStep(C(s)!, num(a)); return 'error' in r ? r.error : toText(r); };

describe("Newton's method, a line at a time", () => {
  it('an equation in one letter is a crossing of a curve; an identity, an answer or a curve is not', () => {
    expect(toText(asCurve(C('x^2 = 2x + 3')!))).toBe('y = x^2 − 2x − 3');
    expect(toText(asCurve(C('0 = y^2 - 2')!))).toBe('z = y^2 − 2');
    for (const s of ['x = 3', '(x + 1)^2 = x^2 + 2x + 1', 'y = x^2', '2 = 3', 'd/dx x^2 = 4']) expect(C(s), s).toBeNull();
  });
  it('the step is written out, to be worked out', () => {
    expect(step('x^2 = 2', 1)).toBe('x_1 = 1 − (1^2 − 2)/(2·1)');
    expect(step('x^2 = 2', 0)).toMatch(/flat/);
    expect(step('ln(x) = 1', -1)).toMatch(/no point/);
    expect(step('x^2 = 9', 3)).toMatch(/there already/);
  });
  it('again and again, it closes in on the answer and then says so', () => {
    for (const [s, a, x] of [['cos(x) = x', 1, 0.7390851], ['e^x = 3x', 2, 1.5121346], ['x^5 - x = 1', 1.2, 1.1673040]] as const) {
      const work: Eq[] = [ex(s)];
      let cur = newtonStep(C(s)!, num(a)), n = 1;
      while (!('error' in cur) && n < 12) { work.push(cur); const g = nextGuess(cur, work)!; expect(g.n).toBe(++n); cur = newtonStep(g.of, g.from, g.n); }
      expect('error' in cur && cur.error, s).toMatch(/there already/);
      expect(evaluate(work[work.length - 1].rhs, {})).toBeCloseTo(x, 5);
    }
    expect(nextGuess(ex('x_1 = 2'), [ex('y = x^2')])).toBeNull();
  });
});
