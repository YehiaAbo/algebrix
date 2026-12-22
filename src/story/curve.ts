// A path and what is asked of it: the arrow of its velocity as two points close up, how long that is as it goes, the same
// one unit long, the path pulled straight, the line and the circle that touch it, and its own arrows laid tip to tail.
import { Node } from '../engine/ast';
import { entries } from '../engine/calcmoves';
import type { Pt } from '../graph/frame';
import { css, hue } from '../graph/paint';
import { Trail, mover, reachOf } from '../graph/trail';
import { Room, roomFor } from './room';
import { Scene, arrow, dot, mix, name, part, shape, stroke } from './scene';

export type Ride = 'still' | 'velocity' | 'speed' | 'unit' | 'pulled' | 'touch' | 'bend' | 'added' | 'near' | 'turned';
const LASTS: Record<Ride, number> = { still: 0, velocity: 1900, speed: 2800, unit: 2600, pulled: 2400, touch: 1900, bend: 3000, added: 2000, near: 1600, turned: 2000 };
const N = 360;

const less = (p: number[], q: number[]) => p.map((x, i) => x - q[i]), plus = (p: number[], q: number[], k = 1) => p.map((x, i) => x + q[i] * k), dotted = (p: number[], q: number[]) => p.reduce((s, x, i) => s + x * q[i], 0), long = (p: number[]) => Math.hypot(...p);

/** the circle through three points: its middle, and two arrows as long as its radius that span it. null: they are in line */
export function through(a: number[], b: number[], c: number[]): { mid: number[]; u: number[]; v: number[] } | null {
  const p = less(a, b), q = less(c, b), pp = dotted(p, p), qq = dotted(q, q), pq = dotted(p, q), D = 2 * (pp * qq - pq * pq);
  if (D < 1e-14 * pp * qq) return null;
  // b to the middle, along p and q
  const s = (qq * (pp - pq)) / D, t = (pp * (qq - pq)) / D, w = p.map((x, i) => x * s + q[i] * t), R = long(w), n = less(q, w.map(x => (x * dotted(q, w)) / (R * R))), l = long(n);
  return R > 0 && l > 0 ? { mid: plus(b, w), u: w.map(x => -x), v: n.map(x => (x / l) * R) } : null;
}

/** r as v runs, and one thing asked of it. at: the numbers typed for it (a place, or two ends) */
export function curveScene(r: Node, v: string, given: Record<string, number>, ride: Ride, words: string, at: number[] = []): Scene | null {
  const size = entries(r)?.length;
  if (size !== 2 && size !== 3) return null;
  const T: Trail = { k: 'path', of: r, vs: [v], size, order: 1 }, m = mover(T, given), R = reachOf(T, given), turns = R.hi !== 5, ok = (p: number[]) => p.every(Number.isFinite);
  let [lo, hi] = turns ? [size === 3 ? Math.max(0, R.lo) : Math.max(R.lo, -2 * Math.PI), R.hi] : size === 3 ? [-1.3, 1.3] : [-1.5, 1.5];
  if (!ok(m.at(lo)) && !ok(m.at(lo / 2))) [lo, hi] = [0, turns ? hi : 3.2];
  const near = at.filter(Number.isFinite), wide = hi - lo;
  if (near.length) { lo = Math.min(lo, ...near.map(x => x - 0.25 * wide)); hi = Math.max(hi, ...near.map(x => x + 0.25 * wide)); }
  const put = (k: number) => lo + ((hi - lo) * k) / N, all = Array.from({ length: N + 1 }, (_, k) => m.at(put(k)));
  // what runs away to ∞ is let go
  const far = 3 * (all.filter(ok).map(long).sort((a, b) => a - b)[Math.floor(all.filter(ok).length * 0.8)] ?? 0), run = all.map(p => (ok(p) && long(p) <= far ? p : null)), seen = run.filter(p => p) as number[][];
  if (seen.length < N / 6) return null;
  const good = (t: number) => { const p = m.at(t); return ok(p) && ok(m.vel(t)); }, middle = [0.62, 0.4, 0.8, 0.5].map(k => lo + (hi - lo) * k).find(t => good(t) && long(m.vel(t)) > 1e-6), t0 = near.length === 1 && good(near[0]) ? near[0] : turns && good(R.v) ? R.v : middle;
  if (t0 === undefined) return null;
  const [from, to] = ride === 'pulled' && near.length === 2 ? [Math.min(...near), Math.max(...near)] : [put(turns ? N * 0.04 : 0), put(turns ? N * 0.8 : N)];
  const O = Array(size).fill(0), across = Math.max(...seen.map(p => long(less(p, seen[0])))) || 1, home = long(less(seen[0], O)) < 2 * across;
  // its own arrows, and where each starts when they are laid tip to tail
  const K = 11, own = Array.from({ length: K }, (_, k) => m.at(lo + ((hi - lo) * (k + 0.5)) / K)).filter(ok), laid = own.reduce<number[][]>((ps, p) => [...ps, plus(ps[ps.length - 1], p)], [O]);
  let key = '', room: Room;
  return {
    base: `curve ${v} ${near.length && ride !== 'pulled' ? `${lo} ${hi}` : ''}`, say: words, ms: LASTS[ride],
    draw(c, W, H, t, i) {
      if (key !== `${W} ${H}`) { key = `${W} ${H}`; room = roomFor([...seen, ...(home ? [O] : [])], W, H); }
      const { spot, unit } = room, path = hue(0), going = hue(1), ink = css('--ink');
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      room.axes(c, i);
      const line = (a: number, b: number): Pt[][] => { const out: Pt[][] = [[]]; for (let k = Math.max(0, Math.ceil(a)); k <= Math.min(N, b); k++) { const p = run[k]; if (p) out[out.length - 1].push(spot(p)); else out.push([]); } return out.filter(p => p.length > 1); };
      const come = part(i, 0, 0.85), dim = ride === 'pulled' || ride === 'added' ? 1 - 0.68 * part(t, 0, 0.25) : 1;
      for (const p of line(0, N * come)) stroke(c, p, path, 2.25, dim);
      // the arrow of a velocity, as long as there is room for wherever it is
      const most = Math.max(...Array.from({ length: 25 }, (_, k) => long(m.vel(from + ((to - from) * k) / 24))).filter(Number.isFinite)) * unit, g = Math.min(1, (0.45 * H) / most) * Math.max(1, Math.min(3, 0.3 * H / most));
      const send = (p: number[], w: number[], color: string, k = g, alpha = 1) => { const a = spot(p), b = spot(plus(p, w, k)); arrow(c, a, [b[0] - a[0], b[1] - a[1]], color, alpha); };
      const stand = (s: number, r = 4.5) => { const p = m.at(s); if (ok(p)) dot(c, ...spot(p), path, r * part(i, 0.5, 1) + 0.01, true); };
      const reach = Math.min(0.3 * (hi - lo), 1.1), o = part(i, 0.6, 1);
      // riding along: on to near the end, or back past the middle, where a path bends most
      const ridden = (a: number, back = false) => { const s = mix(t0, back ? (lo + hi) / 2 : Math.min(hi - 0.02 * wide, t0 + 0.62 * (hi - lo)), part(t, a, 1)); return good(s) ? s : t0; };
      switch (ride) {
        case 'still': stroke(c, [spot(O), spot(m.at(t0))], ink, 1.2, 0.4 * o, [4, 4]); stand(t0); break;
        case 'velocity': {
          // from here to a moment later, over that moment
          const h = reach * (1 - part(t, 0.05, 0.75)) + 0.002, p = m.at(t0), q = m.at(t0 + h), w = less(q, p).map(x => x / h);
          if (ok(q) && t > 0) { stroke(c, [spot(p), spot(q)], ink, 1.3, 0.55 * (1 - part(t, 0.6, 0.8)), [4, 4]); send(p, w, going, g, part(t, 0, 0.12)); dot(c, ...spot(q), ink, 3.4 * (1 - part(t, 0.7, 0.85)) + 0.01); }
          stand(t0); break;
        }
        case 'turned': {
          // the velocity here and a moment later, from the same place: what it changed by, over that moment
          const h = reach * (1 - part(t, 0.15, 0.7)) + 0.002, p = m.at(t0), a = m.vel(t0), b = m.vel(t0 + h);
          if ([...a, ...b].every(Number.isFinite)) {
            send(p, a, going, g, o * 0.999); send(p, b, going, g, 0.5 * part(t, 0, 0.12) * (1 - part(t, 0.6, 0.75)));
            send(plus(p, a, g * (1 - part(t, 0.72, 0.95))), less(b, a).map(x => x / h), hue(2), g, part(t, 0.1, 0.2));
          }
          stand(t0); break;
        }
        case 'speed': {
          const s = ridden(0.1), w = m.vel(s), l = long(w), up = l * unit * g * part(t, 0, 0.1), X = W - 36, Y = H - 9;
          send(m.at(s), w, going, g, Math.max(o * 0.999, 0)); stand(s);
          // the same length again, upright in the corner
          stroke(c, [[X, Y], [X, Y - Math.min(H - 32, up)]], going, 5, part(t, 0, 0.1)); stroke(c, [[X - 6, Y + 3], [X + 6, Y + 3]], css('--axis'), 1.2, part(t, 0, 0.1));
          name(c, String(+l.toPrecision(3)), X, Y - Math.min(H - 32, up) - 11, ink, 12.5, part(t, 0, 0.12)); break;
        }
        case 'unit': {
          const s = ridden(0.4), w = m.vel(s), l = long(w), short = part(t, 0.05, 0.4), one = Math.max(1, 26 / unit), p = m.at(s);
          if (size === 2) stroke(c, Array.from({ length: 49 }, (_, k): Pt => spot(plus(p, [Math.cos(k * Math.PI / 24), Math.sin(k * Math.PI / 24)], one))), css('--muted'), 1.1, 0.7 * part(t, 0, 0.2), [3, 4]);
          send(p, w, going, mix(g, one / l, short), o); stand(s); break;
        }
        case 'pulled': {
          const n = 160, ps = Array.from({ length: n + 1 }, (_, k) => m.at(from + ((to - from) * k) / n));
          if (!ps.every(ok)) break;
          const real = ps.slice(1).map((p, k) => long(less(p, ps[k]))), L = real.reduce((s, x) => s + x, 0), px = Math.min(L * unit, W - 44) / L, S = ps.map(spot), u = part(t, 0.28, 0.9), grown = part(t, 0, 0.28), n1 = Math.max(1, Math.round(n * grown));
          // each piece turns until they all lie one way, and is as long as it really is
          let turn = 0; const ways = S.slice(1).map((q, k) => { const a = Math.atan2(q[1] - S[k][1], q[0] - S[k][0]); turn += k ? Math.atan2(Math.sin(a - turn), Math.cos(a - turn)) : a; return turn; });
          const lay = [[mix(S[0][0], (W - L * px) / 2, u), mix(S[0][1], H - 15, u)] as Pt];
          const back = Math.round(ways[n >> 1] / (2 * Math.PI)) * 2 * Math.PI;
          ways.forEach((a, k) => { const l = mix(Math.hypot(S[k + 1][0] - S[k][0], S[k + 1][1] - S[k][1]), real[k] * px, u), w = mix(a, back, u), [x, y] = lay[k]; lay.push([x + l * Math.cos(w), y + l * Math.sin(w)]); });
          // while it opens up it stays inside the picture
          const inside = (at: number[], end: number) => { const a = Math.min(...at) - 9, b = end - 9 - Math.max(...at); return a + b < 0 ? (b - a) / 2 : a < 0 ? -a : Math.min(b, 0); };
          const dx = inside(lay.map(p => p[0]), W), dy = inside(lay.map(p => p[1]), H);
          for (const p of lay) { p[0] += dx; p[1] += dy; }
          stroke(c, lay.slice(0, n1 + 1), going, 3.2, Math.min(1, t * 20));
          for (const [k, a] of [[0, 0], [n1, 0.02]]) dot(c, ...lay[k], going, 3.6 * part(t, a, a + 0.1) + 0.01);
          name(c, `${+L.toPrecision(3)}`, W / 2, H - 29, ink, 14, part(t, 0.85, 1)); break;
        }
        case 'touch': {
          const h = reach * (1 - part(t, 0.05, 0.6)) + 0.004, [a, b] = [m.at(t0 - h), m.at(t0 + h)];
          if (ok(a) && ok(b)) {
            const [p, q] = [spot(a), spot(b)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, e: Pt = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], mid: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], out = l / 2 + 26 + (W + H) * part(t, 0.55, 1);
            stroke(c, [[mid[0] - e[0] * out, mid[1] - e[1] * out], [mid[0] + e[0] * out, mid[1] + e[1] * out]], going, 2.2, part(t, 0, 0.15));
            for (const z of [p, q]) dot(c, ...z, ink, 3.4 * part(t, 0, 0.1) * (1 - part(t, 0.55, 0.7)) + 0.01);
          }
          stand(t0); break;
        }
        case 'bend': {
          const s = ridden(0.55, !turns), h = reach * 1.3 * (1 - part(t, 0.05, 0.5)) + 0.01, ps = [s - h, s, s + h].map(x => m.at(x)), C = ps.every(ok) ? through(ps[0], ps[1], ps[2]) : null;
          if (C) {
            const ring = Array.from({ length: 73 }, (_, k): Pt => spot(C.mid.map((x, j) => x + C.u[j] * Math.cos((k * Math.PI) / 36) + C.v[j] * Math.sin((k * Math.PI) / 36))));
            shape(c, ring, going, 0.1 * part(t, 0, 0.2)); stroke(c, ring, going, 2.1, part(t, 0, 0.2));
            stroke(c, [spot(C.mid), spot(ps[1])], going, 1.3, 0.8 * part(t, 0.4, 0.6), [3, 4]);
          }
          for (const p of [ps[0], ps[2]]) if (ok(p)) dot(c, ...spot(p), ink, 3.4 * part(t, 0, 0.1) * (1 - part(t, 0.45, 0.55)) + 0.01);
          stand(s); break;
        }
        case 'added': {
          // made to fit: the same arrows, smaller, in the middle of the picture
          const u = part(t, 0.12, 0.9), [ox, oy] = spot(O), S = laid.map(p => { const [x, y] = spot(p); return [x - ox, y - oy]; }), xs = S.map(p => p[0]), ys = S.map(p => p[1]), [l, r, a, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          const f = Math.min((W - 40) / (r - l || 1), (H - 22) / (b - a || 1)), at: Pt = [W / 2 - ((l + r) / 2) * f, H / 2 - ((a + b) / 2) * f];
          S.slice(1).forEach(([x, y], k) => { const [p, q] = S[k]; arrow(c, [mix(ox, at[0] + p * f, u), mix(oy, at[1] + q * f, u)], [(x - p) * mix(1, f, u), (y - q) * mix(1, f, u)], going, part(t, 0, 0.12) * (0.55 + 0.45 * u)); });
          break;
        }
        case 'near': {
          const h = reach * (1 - part(t, 0, 0.85)) + 0.002;
          for (const q of [m.at(t0 - h), m.at(t0 + h)]) if (ok(q)) dot(c, ...spot(q), going, 3.8 * part(t, 0, 0.08) + 0.01);
          stand(t0); break;
        }
      }
      c.restore();
    },
  };
}
