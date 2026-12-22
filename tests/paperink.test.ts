import { describe, expect, it } from 'vitest';
import { matchPieces } from '../src/doc/paperink';

const say = (now: string, was: string) => matchPieces([...now], [...was]).map((m, i) => `${now[i]}${m.how[0]}${m.from < 0 ? '' : m.from}`).join(' ');

describe('which piece of the old line each piece of the new one was', () => {
  it('what kept its order stays, what changed sides moved, what is new is new', () => {
    expect(say('3x-2x=1-6', '3x+6-2x=1')).toBe('3k0 xk1 -k4 2k5 xk6 =k7 1k8 -n 6m3');
    expect(say('x=5', '3x-2x=1-6')).toBe('xk1 =k5 5n');
  });
  it('a second one is a copy of one there', () => {
    expect(say('3x+3y', '3(x+y)')).toBe('3k0 xk2 +k3 3c0 yk4');
  });
  it('the two = are the same one: what went over it is what moved, and the rest of each side stays', () => {
    expect(say('3x+6-2x=11', '3x+6=2x+11')).toBe('3k0 xk1 +k2 6k3 -n 2m5 xm6 =k4 1k8 1k9');
    // a row that goes on from the one above (= 5) comes out of its right side
    expect(say('=5', 'x=11-6')).toBe('=k1 5n');
    expect(say('=2x', 'x=2y')).toBe('=k1 2k2 xn');
  });
  it('nothing from nothing', () => { expect(say('x', '')).toBe('xn'); expect(say('', 'x')).toBe(''); });
});
