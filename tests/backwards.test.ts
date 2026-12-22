import { describe, expect, it } from 'vitest';
import { parseExpr } from '../src/engine/parse';
import { evaluate } from '../src/engine/ast';
import { toText } from '../src/engine/print';
import { readBackwards } from '../src/engine/backwards';

/** the slope of F by numbers */
const slope = (F: ReturnType<typeof parseExpr>, x: number) => (evaluate(F, { x: x + 1e-5 }) - evaluate(F, { x: x - 1e-5 })) / 2e-5;

describe('an integral read backwards', () => {
  it.each([
    ['x^x (1 + ln(x))', 'x^x'],
    ['e^x (1 + x ln(x))/x', 'e^x ln(x)'],
    ['e^x (x - 1)/x^2', 'e^x/x'],
    ['x^2/(x sin(x) + cos(x))^2', ''],
    ['sin(x)/(sin(x) + cos(x))', ''],
    ['1/(x^5 + x)', ''],
    ['(x e^x)/(x + 1)^2', ''],
    ['x^2 e^x', ''],
    ['e^x sin(x)', ''],
    ['ln(x)/x', ''],
    ['x/sqrt(x^2 + 1)', ''],
    ['e^(2x)/(1 + e^x)', ''],
    ['1/(1 + cos(x))', ''],
    ['(1 + ln(x))/(x ln(x))', ''],
    ['sin(x)^3 cos(x)', ''],
    ['e^(2x) + x e^x', ''],
    ['(x^2 + 1) e^x/(x + 1)^2', ''],
    ['ln(x)^3', ''],
    ['x^3 sqrt(1 + x^2)', ''],
    ['1/(e^x + e^(-x) + 2)', ''],
    ['cos(x) ln(sin(x)) + cos(x)', ''],
    ['arctan(x)/x^2', ''],
    ['x arcsin(x)/sqrt(1 - x^2)', ''],
    ['ln(x + sqrt(x^2 + 1))', ''],
    ['e^(sin(x)) (x cos(x)^3 - sin(x))/cos(x)^2', ''],
  ])('∫ %s', (src, want) => {
    const f = parseExpr(src), t = performance.now(), F = readBackwards(f, 'x');
    console.log(src, '→', F && toText(F), Math.round(performance.now() - t) + ' ms');
    expect(F).not.toBeNull();
    for (const x of [0.4, 0.9, 1.7]) if (Number.isFinite(evaluate(f, { x }))) expect(slope(F!, x)).toBeCloseTo(evaluate(f, { x }), 4);
    if (want) expect(toText(F!)).toBe(want);
  });
  it.each(['e^x/x', 'e^(x^2)', 'sin(x)/x', '1/ln(x)', 'x^x'])('∫ %s has no formula: nothing is claimed', src => expect(readBackwards(parseExpr(src), 'x')).toBeNull());
});
