// Sums and products that telescope in disguise, binomial sums, waves times powers, and the limits left
// over at the end of them.
import { describe, expect, it } from 'vitest';
import { finishCalc } from '../src/engine/calcmoves';
import { fmtNum } from '../src/engine/inequality';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';

const run = (s: string) => {
  const r = finishCalc(parseEquation(s, true));
  return { labels: r.steps.map(x => x.label), end: r.steps.length ? toText(r.steps[r.steps.length - 1].eq) : '', stuck: r.stuck };
};
const ends = (s: string, to: string) => { const r = run(s); expect(r.stuck, s).toBeFalsy(); expect(r.end, s).toBe(to); return r.labels; };

describe('telescoping in disguise', () => {
  it('a bottom made of neighbours splits as a difference (Putnam 1984 A2)', () => {
    const labels = ends('sum_{n=1}^∞ 6^n/((3^(n + 1) - 2^(n + 1))(3^n - 2^n))', '2 − 0');
    expect(labels).toContain('as a difference');
    expect(labels).toContain('top and bottom ÷ 3^n');
  });
  it('1 + w = (1 − w²)/(1 − w) all the way down a product', () => {
    expect(run('prod_{n=0}^∞ (1 + (1/2)^(2^n))').labels[0]).toBe('1 + w = (1 − w²)/(1 − w)');
    expect(run('prod_{n=0}^∞ (1 + (1/3)^(2^n))').stuck).toBeFalsy();
  });
  it('Σ sin(kx) times 2 sin(x/2)', () => {
    ends('sum_{k=1}^n sin(k x)', 'cos(x/2)/(2 sin(x/2)) − cos((n + 1/2)x)/(2 sin(x/2))');
  });
});

describe('sums with a name', () => {
  it('binomial sums, with powers of k and of x', () => {
    ends('sum_{k=0}^n binom(n, k) k', 'n·2^(n − 1)');
    ends('sum_{k=0}^n binom(n, k)^2', '(2n)!/(n!^2)');
    expect(run('sum_{k=0}^n binom(n, k) k^2 3^k').stuck).toBeFalsy();
  });
  it('a wave times a geometric series, or over n!', () => {
    ends('sum_{n=0}^∞ cos(n)/2^n', '(4 − 2 cos(1))/(5 − 4 cos(1))');
    ends('sum_{n=1}^∞ sin(2n)/3^n', '3 sin(2)/(10 − 6 cos(2))');
    ends('sum_{n=1}^∞ sin(n x)/n!', 'e^(cos(x)) sin(sin(x))');
    expect(run('sum_{k=0}^n 2^k cos(k x)').stuck).toBeFalsy();
  });
  it('1/(n² + a²), plain and alternating', () => {
    for (const s of ['sum_{n=1}^∞ 1/(n^2 + 1)', 'sum_{n=0}^∞ 1/(n^2 + 4)', 'sum_{n=1}^∞ (-1)^n/(n^2 + 1)']) expect(run(s).stuck, s).toBeFalsy();
  });
});

describe('limits with powers in them', () => {
  it('top and bottom over the biggest power, and what it outgrows goes to 0', () => {
    expect(ends('lim_{n->∞} (5 3^n + n^2)/(3^(n + 1) - 2^n)', '5/3')).toEqual(['top and bottom ÷ 3^n', 'n → ∞']);
    ends('lim_{x->∞} (e^x + 2^x)/(3 e^x - x)', '1/3');
  });
  it('a whole problem x²/eˣ is still done by L’Hôpital', () => {
    expect(run('lim_{x->∞} x^2/e^x').labels.filter(l => /Hôpital/.test(l)).length).toBe(2);
  });
  it('but as what is left of a telescoping sum it is one step', () => {
    expect(ends('sum_{n=1}^∞ n^2/3^n', '3/2 − 0')).toHaveLength(3);
  });
});

describe('interval ends by name', () => {
  it('roots of a quadratic', () => {
    const r = Math.sqrt;
    expect([1 - r(31) / 8, (3 + r(5)) / 2, (1 - r(5)) / 2, -r(3) / 2, 2 + 3 * r(2), (1 + r(3)) / 2].map(fmtNum)).toEqual(['1 − √31/8', '(3 + √5)/2', '(1 − √5)/2', '−√3/2', '2 + 3√2', '(1 + √3)/2']);
  });
  it('and numbers that are not one stay decimals', () => {
    for (const x of [Math.cbrt(2), Math.sin(1), 1.2345678, 0.30421]) expect(fmtNum(x)).toMatch(/^\d\.\d+$/);
  });
});

describe('hyperbolic functions', () => {
  it('coth, sech and csch are read too', () => {
    expect(toText(parseEquation('coth(x)', true))).toBe('(e^x + e^(−x))/(e^x − e^(−x))');
    expect(toText(parseEquation('sech^2 x', true))).toBe('(2/(e^x + e^(−x)))^2');
  });
});
