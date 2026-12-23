// An ∫ out to ±∞ of something that never dies away has no area. That is told from a few values, not looked for a
// thousand times over, and what does die away, however slowly, is still worked out.
import { expect, it } from 'vitest';
import { parseExpr } from '../src/engine/parse';
import { evaluate } from '../src/engine/ast';
import '../src/engine/calculus';

const val = (src: string, env: Record<string, number> = {}) => evaluate(parseExpr(src), env);
it.each([['int_1^inf 1/x^2 dx', 1], ['int_1^inf 1/x^1.5 dx', 2], ['int_-inf^inf 1/(1+x^2) dx', Math.PI], ['int_-inf^inf e^(-x^2) dx', Math.sqrt(Math.PI)], ['int_0^inf x^9 e^(-x) dx', 362880], ['int_0^inf 0 dx', 0]])('%s', (src, want) => expect(val(src)).toBeCloseTo(want, 5));
it.each(['int_1^inf 1/x dx', 'int_-inf^inf 3 dx', 'int_0^inf x dx', 'int_-inf^0 e^(-x) dx'])('%s has none', src => expect(val(src)).toBeNaN());
it('and an ∫∫ that has none says so at once', () => {
  const from = performance.now();
  expect(val('int_-inf^inf int_-inf^inf e^(u-y^2) dy dx', { u: 0.4 })).toBeNaN();
  expect(performance.now() - from).toBeLessThan(60);
});
