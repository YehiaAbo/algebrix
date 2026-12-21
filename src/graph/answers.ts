// What a picture of two sides answers, in words for the list: the letter's values, the rule they
// follow when they repeat, and the intervals where an inequality holds. Pure.
import { exactly, say } from './numbers';
import { Fn1 } from './sample';

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * (1 + Math.abs(a) + Math.abs(b));
/** places with no pattern in them, to try a claim about every x on */
const TRY = [0.137, 0.71, 1.93, 2.417, 3.31, 4.853, -0.59, -1.271, -2.83, -4.19];

/** the period of f, found from its zeros: the shortest shift that carries each onto another and leaves
 *  f as it is; null when they don't repeat, or the shift has no exact name. zerosOnly: f may change
 *  sign, as sin does every half turn, for its zeros still repeat */
export function period(f: Fn1, roots: number[], zerosOnly = false): number | null {
  for (let k = 1; k < Math.min(roots.length, 9); k++) {
    const P = roots[k] - roots[0], known = TRY.filter(x => Number.isFinite(f(x)));
    if (roots.some((r, i) => i + k < roots.length && !near(roots[i + k] - r, P)) || known.length < 5) continue;
    const by = (s: number) => known.every(x => near(f(x + P), s * f(x)));
    if ((by(1) || (zerosOnly && by(-1))) && exactly(P)) return P;
  }
  return null;
}
/** Pn: 2πn, πn/2, n */
const times = (P: number) => { const [top, low] = exactly(P)!.split('/'); return `${top === '1' ? '' : top}n${low ? `/${low}` : ''}`; };
/** the ones in the first turn from zero on */
const firstTurn = (roots: number[], P: number) => {
  const out: number[] = [];
  for (const r of roots) { let x = r - Math.floor(r / P + 1e-9) * P; if (near(x, P) || Math.abs(x) < 1e-9) x = 0; if (!out.some(o => near(o, x))) out.push(x); }
  return out.sort((a, b) => a - b);
};

/** x = −1, 3; or, when they repeat, x = π/6 + 2πn, 5π/6 + 2πn */
export function values(h: string, f: Fn1, roots: number[]): string {
  const P = roots.length > 2 ? period(f, roots, true) : null;
  if (P) { const one = firstTurn(roots, P); if (one.length <= 4) return `${h} = ${one.map(r => (r ? `${say(r)} + ${times(P)}` : times(P))).join(', ')}`; }
  const nearest = [...roots].sort((a, b) => Math.abs(a) - Math.abs(b)).slice(0, 4).sort((a, b) => a - b);
  return `${h} = ${nearest.map(say).join(', ')}${roots.length > 4 ? ' …' : ''}`;
}

/** an interval, and whether each end is in it */
interface Part { lo: number; hi: number; from: boolean; to: boolean }
/** where something that holds at one of a and b, and not at the other, changes */
const edge = (holds: (x: number) => boolean, a: number, b: number) => {
  for (let k = 0; k < 60; k++) { const m = (a + b) / 2; if (holds(m) === holds(a)) a = m; else b = m; }
  const r = Math.round(a * 1e6) / 1e6;
  return Math.abs(a - r) < 1e-9 * (1 + Math.abs(a)) ? r : a;
};
/** the stretches of xs where f stays zero, for sides that run together a while: √x² = x from 0 on.
 *  One that reaches an end of xs is taken to go on */
export function together(f: Fn1, xs: number[]): Part[] {
  const zero = (x: number) => Math.abs(f(x)) <= 1e-9 * (1 + Math.abs(x)), on = xs.map(zero), out: Part[] = [];
  for (let i = 0; i < xs.length; i++) {
    if (!on[i]) continue;
    let j = i;
    while (on[j + 1]) j++;
    if (j - i > 2) {
      const lo = i ? edge(zero, xs[i - 1], xs[i]) : -Infinity, hi = j < xs.length - 1 ? edge(zero, xs[j], xs[j + 1]) : Infinity;
      out.push({ lo, hi, from: i > 0 && zero(lo), to: j < xs.length - 1 && zero(hi) });
    }
    i = j;
  }
  return out;
}
/** 1 ≤ x ≤ 2 or x = 5 */
export const stretches = (h: string, parts: Part[], roots: number[]) => [...parts.map(p => between(h, p)), ...(roots.length ? [`${h} = ${roots.map(say).join(', ')}`] : [])].join(' or ');

/** Where f is < 0 or > 0 (side; or zero, unless strict), as intervals: "−1 < x < 3", "x ≤ 0 or x > 2",
 *  "x ≠ 1". Worked out from its zeros and wherever that changes between lo and hi; null when it takes
 *  more than three pieces to say, or goes on changing out of view */
export function where(h: string, f: Fn1, side: -1 | 1, strict: boolean, roots: number[], lo: number, hi: number): string | null {
  // a zero is only known to a dozen digits, so f there isn't asked
  const holds = (x: number) => { const v = roots.includes(x) ? 0 : f(x); return Number.isFinite(v) && (v === 0 ? !strict : v < 0 === side < 0); };
  const n = 400, xs = Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * (i + 0.371) / (n + 1)), cuts = [...roots];
  for (let i = 1; i <= n; i++) {
    if (holds(xs[i]) === holds(xs[i - 1]) || roots.some(r => r >= xs[i - 1] && r <= xs[i])) continue;
    cuts.push(edge(holds, xs[i - 1], xs[i]));
  }
  cuts.sort((a, b) => a - b);
  const at = [-Infinity, ...cuts, Infinity], mid = (i: number) => (i === 0 ? Math.min(lo, cuts[0] ?? lo) - 1 : i === cuts.length ? Math.max(hi, cuts[cuts.length - 1] ?? hi) + 1 : (at[i] + at[i + 1]) / 2);
  const P = roots.length > 2 ? period(f, roots) : null;
  if (P) {
    const i = cuts.findIndex((c, j) => c >= -1e-9 && j + 1 < cuts.length && holds((c + cuts[j + 1]) / 2));
    return i < 0 || firstTurn(cuts, P).length > 2 ? null : `${between(h, { lo: cuts[i], hi: cuts[i + 1], from: holds(cuts[i]), to: holds(cuts[i + 1]) })}, and every ${say(P)}`;
  }
  // past the edges the same must go on being true
  for (const s of [-1, 1]) { const e = s < 0 ? lo : hi, on = holds(mid(s < 0 ? 0 : cuts.length)); if ([1.1, 1.7, 3.1, 7.3, 31, 170, 5300].some(k => holds(e + s * k * (1 + Math.abs(hi - lo))) !== on)) return null; }
  const parts: Part[] = [];
  for (let i = 0; i <= cuts.length; i++) {
    if (i > 0) {
      const last = parts[parts.length - 1], c = cuts[i - 1];
      if (holds(c)) { if (last?.hi === c) last.to = true; else parts.push({ lo: c, hi: c, from: true, to: true }); }
    }
    if (!holds(mid(i))) continue;
    const last = parts[parts.length - 1];
    if (last && last.hi === at[i] && last.to) last.hi = at[i + 1], last.to = false;
    else parts.push({ lo: at[i], hi: at[i + 1], from: false, to: false });
  }
  if (!parts.length) return `for no ${h}`;
  if (parts.length === 1 && parts[0].lo === -Infinity && parts[0].hi === Infinity) return `for every ${h}`;
  // everything but a point or two
  if (parts.length < 4 && parts[0].lo === -Infinity && parts[parts.length - 1].hi === Infinity && parts.every((p, i) => !i || p.lo === parts[i - 1].hi)) return `${h} ≠ ${parts.slice(1).map(p => say(p.lo)).join(', ')}`;
  return parts.length > 3 ? null : parts.map(p => between(h, p)).join(' or ');
}

function between(h: string, { lo, hi, from, to }: Part): string {
  if (lo === hi) return `${h} = ${say(lo)}`;
  if (lo === -Infinity) return `${h} ${to ? '≤' : '<'} ${say(hi)}`;
  if (hi === Infinity) return `${h} ${from ? '≥' : '>'} ${say(lo)}`;
  return `${say(lo)} ${from ? '≤' : '<'} ${h} ${to ? '≤' : '<'} ${say(hi)}`;
}
