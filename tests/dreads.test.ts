// how a d can be written: on top of a fraction, at the end of a bracket, in Greek; and ∂z/∂x as the name of a slope
import { describe, expect, it } from 'vitest';
import { parseEquation } from '../src/engine/parse';
import { fromLatex } from '../src/engine/latex';
import { toText } from '../src/engine/print';
import { ratesIn, solvable } from '../src/engine/leibniz';

const reads = (s: string) => toText(parseEquation(s, true)), tex = (s: string) => toText(fromLatex(s));

describe('a dx written on top', () => {
  it('goes after the fraction, however much is there with it', () => {
    expect(reads('int (x dx)/2')).toBe('∫ x/2 dx');
    expect(reads('int (x dx)/(x^2+1) + 3')).toBe('∫ x/(x^2 + 1) dx + 3');
    expect(reads('int (dx)/(x)')).toBe('∫ 1/x dx');
    expect(tex('\\int \\frac{dx}{\\sqrt{1-x^2}}')).toBe('∫ 1/sqrt(1 − x^2) dx');
    expect(tex('\\int_0^1\\int_0^x \\frac{y\\,dy\\,dx}{2}')).toBe('∫_{0}^{1} ∫_{0}^{x} y/2 dy dx');
  });
  it('one at the end of a bracket goes after it, and a finished ∫ keeps its own', () => {
    expect(reads('int (2x dx)')).toBe('∫ 2x dx');
    expect(reads('int (int x dx)/2 dy')).toBe('∫ (∫ x dx)/2 dy');
    expect(reads('(int x dx)/2')).toBe('(∫ x dx)/2');
    expect(() => reads('int 1/(x dx)')).toThrow();
  });
  it('dtheta is dθ', () => { expect(reads('int cos(theta) dtheta')).toBe('∫ cos(θ) dθ'); expect(reads('deta = 1')).not.toContain('dη'); });
});

describe('∂z/∂x', () => {
  it('is the slope z_x', () => {
    expect(reads('x ∂z/∂y = 3')).toBe('xz_y = 3');
    expect(reads('(∂z/∂x)^2 = 1')).toBe('z_x^2 = 1');
    expect(tex('\\frac{\\partial^2 u}{\\partial x\\partial y} = \\frac{\\partial^2 u}{\\partial x^2}')).toBe('u_yx = u_xx');
    expect(reads('∂/∂x(x^2 y)')).toBe('∂/∂x(x^2y)');
  });
});

describe('dy/dt is one thing', () => {
  it('to solve for, never dy or dt by itself', () => {
    const e = parseEquation('2x dx/dt + 2y dy/dt = 0', true);
    expect(ratesIn(e)).toEqual(['dx/dt', 'dy/dt']);
    expect(solvable(e)).toEqual(['dx/dt', 'dy/dt', 'x', 'y']);
    expect(solvable(parseEquation('dy = 2x dx', true))).toEqual(['dx', 'dy', 'x']);
  });
});
