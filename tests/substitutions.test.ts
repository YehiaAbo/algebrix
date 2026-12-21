// Substitutions whose derivative isn't written in the integrand, and the ways a definite integral is
// done without an antiderivative.
import { describe, expect, it } from 'vitest';
import { Int, Eq, evaluate, walk } from '../src/engine/ast';
import { finishCalc } from '../src/engine/calcmoves';
import { isErr } from '../src/engine/moves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { pairSub, quotientSub, rootSub, Sub } from '../src/engine/substitutions';

const the = (s: string): [Eq, Int] => { const e = parseEquation(s, true); let T: Int | null = null; walk(e, n => { if (!T && n.k === 'int') T = n; }); return [e, T!]; };
const go = (f: (e: Eq, T: Int) => Sub, s: string) => { const [e, T] = the(s), r = f(e, T); return isErr(r.move) ? r.move.error : toText(r.move.eq); };

describe('u = x ∓ 1/x', () => {
  it('a fraction that reads the same from both ends', () => {
    expect(go(pairSub, 'int_0^∞ (x^2 + 1)/(x^4 + 1) dx')).toBe('∫_{−∞}^{∞} 1/(u^2 + 2) du');
    expect(go(pairSub, 'int (x^2 - 1)/(x^4 + 1) dx')).toBe('∫ 1/(u^2 − 2) du');
    expect(go(pairSub, 'int (x^2 + 1)/(x^4 - x^2 + 1) dx')).toBe('∫ 1/(u^2 + 1) du');
  });
  it('and refuses the others', () => {
    expect(go(pairSub, 'int 1/(x^4 + 1) dx')).toMatch(/Needs/);
    expect(go(pairSub, 'int_0^∞ (x^2 - 1)/(x^4 + 1) dx')).toMatch(/Needs/);
  });
});
describe('t = a root that opens', () => {
  it('trig, exponentials, fractions and roots inside', () => {
    expect(go(rootSub, 'int_0^(π/2) sqrt(tan(x)) dx')).toBe('∫_{0}^{∞} 2u^2/(u^4 + 1) du');
    expect(go(rootSub, 'int sqrt(e^x - 1) dx')).toBe('∫ 2u^2/(u^2 + 1) du');
    expect(go(rootSub, 'int_0^1 sqrt(1 + sqrt(x)) dx')).toBe('∫_{1}^{sqrt(2)} (4u^4 − 4u^2) du');
    expect(go(rootSub, 'int 1/(1 + x^(1/3)) dx')).toBe('∫ 3u^2/(u + 1) du');
  });
});
describe('u = A/B over A² + B²', () => {
  it('the quotient rule in disguise', () => {
    expect(go(quotientSub, 'int_1^e (1 - ln(x))/(x^2 + ln(x)^2) dx')).toBe('∫_{0}^{1/e} 1/(1 + u^2) du');
    expect(go(quotientSub, 'int 1/(x^2 + 1) dx')).toMatch(/No bottom/);
  });
});

const e = (s: string) => { const [eq] = the(s), r = finishCalc(eq); return r.stuck ? r.stuck : evaluate((r.steps.at(-1)?.eq ?? eq).lhs, { a: 2, b: 5 }); };
describe('definite integrals with no antiderivative to write', () => {
  it.each([
    ['int_0^(π/2) sqrt(tan(x)) dx', Math.PI / Math.SQRT2],
    ['int_0^∞ x^2/(1 + x^4) dx', Math.PI / (2 * Math.SQRT2)],
    ['int_0^π ln(1 + cos(x)) dx', -Math.PI * Math.log(2)],
    ['int_0^(2π) 1/(2 + cos(x)) dx', (2 * Math.PI) / Math.sqrt(3)],
    ['int_0^(2π) 1/(5 + 3sin(x)) dx', Math.PI / 2],
    ['int_0^∞ (e^(-x) - e^(-3x))/x dx', Math.log(3)],
    ['int_0^∞ (e^(-a x) - e^(-b x))/x dx', Math.log(2.5)],
    ['int_0^∞ e^(-x) sin(x)/x dx', Math.PI / 4],
    ['int_0^∞ sin(x)^2/x^2 dx', Math.PI / 2],
    ['int_0^∞ sin(x)^3/x^3 dx', (3 * Math.PI) / 8],
    ['int_0^∞ sin(x)^4/x^4 dx', Math.PI / 3],
    ['int_0^∞ sin(x)cos(2x)/x dx', 0],
    ['int_0^1 ln(x)ln(1 - x) dx', 2 - Math.PI ** 2 / 6],
    ['int_0^1 ln(1 + x)/x dx', Math.PI ** 2 / 12],
    ['int_0^1 ln(1 + x^2)/x dx', Math.PI ** 2 / 24],
    ['int_0^1 ln(x)/(1 - x) dx', -(Math.PI ** 2) / 6],
    ['int_0^∞ x^3/(e^x - 1) dx', Math.PI ** 4 / 15],
    ['int_0^1 (1 - x^2)^10 dx', 262144 / 969969],
    ['int_1^e (1 - ln(x))/(x^2 + ln(x)^2) dx', Math.atan(1 / Math.E)],
  ])('%s', (s, want) => expect(e(s)).toBeCloseTo(want, 9));
  it('says which sum it comes down to when that has no closed form', () => expect(e('int_0^1 ln(x)^2/(1 + x) dx')).toMatch(/1 − 1\/2\^3 \+ 1\/3\^3 − …, which has no simple closed form/));
  it('keeps to by parts where that does it', () => expect(finishCalc(the('int_0^1 x ln(1 + x) dx')[0]).steps[0].label).toMatch(/by parts/));
});
describe('antiderivatives through x ∓ 1/x', () => {
  // checked by slope at each step; here that it gets all the way
  it.each(['int 1/(x^4 + 1) dx', 'int sqrt(tan(x)) dx', 'int 1/(x^4 + x^2 + 1) dx', 'int x^2/(x^4 + 1) dx'])('%s', s => expect(finishCalc(the(s)[0]).stuck).toBeUndefined());
});
describe('sums and limits', () => {
  it.each([
    ['sum_{n=1}^∞ 1/(n (n + 1)^2)', 2 - Math.PI ** 2 / 6],
    ['sum_{n=1}^∞ 1/(n (2n + 1))', 2 - 2 * Math.log(2)],
    ['sum_{n=0}^∞ (-1)^n/(2n + 1)', Math.PI / 4],
    ['sum_{n=0}^∞ (-1)^n/(2n + 1)^3', Math.PI ** 3 / 32],
    ['sum_{n=1}^∞ (-1)^(n + 1)/(n (n + 1))', 2 * Math.log(2) - 1],
    ['sum_{n=3}^∞ 1/(2n - 3)^2', Math.PI ** 2 / 8 - 1],
    ['lim n->inf sum_{k=1}^n n/(n^2 + k^2)', Math.PI / 4],
    ['lim n->inf sum_{k=1}^(2n) 1/(n + k)', Math.log(3)],
    ['lim n->inf (1/n) sum_{k=1}^n sin(k π/n)', 2 / Math.PI],
    ['lim n->inf (1/n^4) sum_{k=1}^n k^3', 0.25],
  ])('%s', (s, want) => expect(e(s)).toBeCloseTo(want, 9));
});
