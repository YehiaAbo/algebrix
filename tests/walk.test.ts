// Walking along a curve on the graph by the keys (src/graph/walk.ts): where it stops.
import { describe, expect, it } from 'vitest';
import { Pt } from '../src/graph/frame';
import { Way, nearest, onward } from '../src/graph/walk';

/** the stops from here, this many presses on */
function stops(way: Way, from: Pt, n: number, o: { dir?: 1 | -1; spots?: Pt[]; step?: number } = {}): (Pt | null)[] {
  const out: (Pt | null)[] = [];
  let at = from, heading: Pt | undefined;
  for (let i = 0; i < n; i++) { const s = onward(way, o.spots ?? [], at, o.dir ?? 1, o.step ?? 1, 1 / 40, heading); if (!s) { out.push(null); break; } at = s.path[s.path.length - 1]; heading = s.heading; out.push(at); }
  return out;
}
const near = (got: (Pt | null)[], want: Pt[]) => { expect(got.length).toBe(want.length); got.forEach((p, i) => { expect(p![0]).toBeCloseTo(want[i][0], 6); expect(p![1]).toBeCloseTo(want[i][1], 6); }); };

describe('walking along y = f(x)', () => {
  const f = (x: number) => x * x - 5 * x + 6;
  it('goes from whole number to whole number, and stops at the bottom on the way', () => near(stops({ f }, [1, 2], 4, { spots: [[2, 0], [2.5, -0.25], [3, 0]] }), [[2, 0], [2.5, -0.25], [3, 0], [4, 2]]));
  it('from between two, on to the next; and back', () => { near(stops({ f }, [1.3, f(1.3)], 1), [[2, 0]]); near(stops({ f }, [1.3, f(1.3)], 2, { dir: -1 }), [[1, 2], [0, 6]]); });
  it('steps over a place with no value, and ends where the curve does', () => {
    near(stops({ f: x => 1 / (x === 0 ? NaN : x) }, [-1, -1], 1), [[1, 1]]);
    expect(stops({ f: x => (x > 3 ? NaN : x) }, [3, 3], 1)).toEqual([null]);
  });
  it('x = y² runs along y', () => near(stops({ f: y => y * y, swapped: true }, [0, 0], 2), [[1, 1], [4, 2]]));
  it('stays on the curve all the way', () => { for (const p of onward({ f }, [], [0, 6], 1, 1, 0.02)!.path) expect(p[1]).toBeCloseTo(f(p[0]), 9); });
});

describe('walking round f(x, y) = 0', () => {
  const circle: Way = { zero: (x, y) => x * x + y * y - 25 };
  it('a circle of 5: (3, 4), (4, 3), on past (5, 0) and down', () => near(stops(circle, [0, 5], 7), [[1, Math.sqrt(24)], [2, Math.sqrt(21)], [3, 4], [4, 3], [Math.sqrt(21), 2], [Math.sqrt(24), 1], [5, 0]]));
  it('all the way round and back where it began', () => { const all = stops(circle, [0, 5], 28); expect(all[27]![0]).toBeCloseTo(0, 6); expect(all[27]![1]).toBeCloseTo(5, 6); expect(all.some(p => p![0] === -3 && p![1] === -4)).toBe(true); });
  it('the other way round', () => near(stops(circle, [0, 5], 3, { dir: -1 }), [[-1, Math.sqrt(24)], [-2, Math.sqrt(21)], [-3, 4]]));
  it('a hyperbola goes on along its own branch', () => near(stops({ zero: (x, y) => x * y - 4 }, [1, 4], 3), [[4 / 3, 3], [2, 2], [3, 4 / 3]]));
  it('the point of the curve beside the pointer', () => { const p = nearest((x, y) => x * x + y * y - 25, [3.2, 4.1], 1 / 40)!; expect(Math.hypot(...p)).toBeCloseTo(5, 6); expect(nearest((x, y) => x * x + y * y + 1, [1, 1], 1 / 40)).toBeNull(); });
});
