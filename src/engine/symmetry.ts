// The symmetry of a definite integral. Pure. ∫ₐᵇ f(x) dx is ∫ₐᵇ f(a + b − x) dx (the same area, read
// from the other end), so it is also half of ∫ₐᵇ (f(x) + f(a + b − x)) dx, and the sum is often far
// simpler: a number (√(tan x) families), or x sin x/(1 + cos² x) with its x gone. From 0 to ∞ the
// other end is x → 1/x. One that is the same from both ends is twice its half, and one round a full
// turn may start anywhere.
import { Node, Eq, Int, Sum, num, add, mul, neg, frac, int, findPath, replace, walk, evaluate, symbols, key, sym, fn, pow, children as kids, withChildren as rebuild } from './ast';
import { CheckedResult, checked, isErr } from './moves';
import { substitute, dependsOn } from './calculus';
import { newHints } from './simplify';
import { expandAll, combineFractions } from './rewrite';
import { knownNumber } from './limits';
import type { Known } from './powerseries';
import { combineLogs } from './isolate';
import { reduced } from './multipoly';
import { fresh } from './terms';
import { toText } from './print';
import { tidy } from './small';

const one = () => 1;

/** the integral aimed at, or the first one */
export function target(e: Eq, sel: string | null): Int | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) : null;
  let T = path ? ([...path].reverse().find(n => n.k === 'int') as Int | undefined) : undefined;
  if (!T) walk(e, n => { if (!T && n.k === 'int') T = n; });
  return T ?? null;
}

/** a + b − x, worked out: π/2 − x, −x between −a and a */
const mirror = (T: Int): Node => tidy(add([tidy(add([fresh(T.lo!), fresh(T.hi!)])), neg(sym(T.v))]));
const finite = (T: Int) => !!T.lo && !!T.hi && ![T.lo, T.hi].some(b => symbols(b).includes('∞'));

/** f(a + b − x), with sin(π/2 − x) read as cos x and so on */
function mirrored(T: Int): Node {
  const m = mirror(T);
  // (a d/dx not worked out yet runs the other way too)
  const back = (n: Node): Node => { const ks = kids(n), w = ks.length ? rebuild(n, ks.map(back)) : n; return w.k === 'deriv' && w.v === T.v ? neg(w) : w; };
  return tidy(turn(tidy(substitute(back(fresh(T.arg)), T.v, m)), T.v));
}

/** sin(π/2 − x) = cos x, cos(π − x) = −cos x, sin(−x) = −sin x: a turned angle written plainly */
function turn(n: Node, v: string): Node {
  const go = (m: Node): Node => {
    if (m.k === 'fn' && (m.name === 'sin' || m.name === 'cos' || m.name === 'tan') && (m.arg.k === 'add' || m.arg.k === 'neg')) {
      // angle c − u with c a multiple of π/2
      const terms = m.arg.k === 'add' ? m.arg.terms : [m.arg], c = terms.filter(t => !dependsOn(t, v)), u = terms.filter(t => dependsOn(t, v));
      const q = !c.length ? (m.arg.k === 'neg' ? 0 : NaN) : !symbols(add(c)).some(s => s !== 'π') ? (evaluate(add(c), {}) / Math.PI) * 2 : NaN;
      if (u.length && Math.abs(q - Math.round(q)) < 1e-9) {
        const w = tidy(neg(u.length === 1 ? u[0] : add(u))), k = ((Math.round(q) % 4) + 4) % 4;
        const f = (name: 'sin' | 'cos' | 'tan') => ({ k: 'fn', id: m.id, name, arg: w }) as Node;
        if (m.name === 'sin') return [neg(f('sin')), f('cos'), f('sin'), neg(f('cos'))][k];
        if (m.name === 'cos') return [f('cos'), f('sin'), neg(f('cos')), neg(f('sin'))][k];
        return k % 2 ? frac(num(1), f('tan')) : neg(f('tan'));
      }
    }
    const ks = kids(m);
    return ks.length ? rebuild(m, ks.map(go)) : m;
  };
  return go(n);
}

/** ∫ₐᵇ f(x) dx read from the other end: x → a + b − x */
export function reflect(e: Eq, sel: string | null): CheckedResult {
  const T = target(e, sel);
  if (!T) return { error: 'No integral here.' };
  if (!finite(T)) return { error: 'Reading an integral from its other end needs two bounds that are numbers or letters.' };
  const f = mirrored(T);
  if (key(f) === key(T.arg)) return { error: `It is the same from both ends: ${T.v} → ${toText(mirror(T))} changes nothing.` };
  return checked(e, { eq: replace(e, T.arg.id, f), label: `${T.v} → ${toText(mirror(T))}: the same area from the other end`, hints: newHints(), factor: one, select: T.id, rule: 'reflect' });
}

/** the factors that x → a + b − x leaves alone, and the others */
function parted(T: Int): [Node | null, Node | null] {
  const parts: Node[] = [], split = (n: Node, up: boolean): void => {
    if (n.k === 'mul') n.factors.forEach(f => split(f, up));
    else if (n.k === 'frac') { split(n.num, up); split(n.den, !up); }
    else parts.push(up ? fresh(n) : frac(num(1), fresh(n)));
  };
  split(T.arg, true);
  const even = parts.filter(p => key(mirrored({ ...T, arg: p })) === key(tidy(p))), rest = parts.filter(p => !even.includes(p));
  const whole = (ps: Node[]) => (ps.length ? tidy(ps.length > 1 ? mul(ps) : ps[0]) : null);
  return even.some(p => dependsOn(p, T.v)) ? [whole(even), whole(rest)] : [null, null];
}

/** what f(x) + f(a + b − x) comes to: a number when it is one, else the sum tidied */
function paired(T: Int): { sum: Node; constant: boolean; simpler?: boolean } | null {
  if (!finite(T) || symbols(T).some(s => s !== T.v && s !== 'π' && s !== 'e')) return null;
  const a = evaluate(T.lo!, {}), b = evaluate(T.hi!, {});
  if (!Number.isFinite(a) || !Number.isFinite(b) || a === b) return null;
  const ys = [0.13, 0.27, 0.41, 0.58, 0.72, 0.89].map(s => { const x = a + (b - a) * s; return evaluate(T.arg, { [T.v]: x }) + evaluate(T.arg, { [T.v]: a + b - x }); });
  if (!ys.every(Number.isFinite)) return null;
  if (ys.every(y => Math.abs(y - ys[0]) < 1e-10 * (1 + Math.abs(ys[0])))) { const c = Math.abs(ys[0]) < 1e-12 ? num(0) : knownNumber(ys[0]); return c ? { sum: c, constant: true } : null; }
  // what is the same from both ends waits outside: 1/((1 + eˣ)(1 + x²)) is 1/(1 + x²) times 1/(1 + eˣ),
  // whose own two halves add up to 1
  const [even, rest] = parted(T);
  if (even && rest) { const p = paired({ ...T, arg: rest }); if (p?.constant) return { sum: tidy(mul([p.sum, even])), constant: false, simpler: true }; }
  const h = newHints(), both = add([fresh(T.arg), mirrored(T)]), log = asOneLog(both, T);
  if (log) return { sum: log, constant: false };
  const oneF = combineFractions(both, h) ?? both;
  const sum = oneF.k === 'frac' ? tidy(frac(expandAll(oneF.num, h), oneF.den)) : tidy(expandAll(oneF, h));
  return { sum, constant: false };
}

/** ln(1 + cos x) + ln(1 − cos x) is ln(1 − cos² x) = ln(sin² x), which is 2 ln(sin x) where sin x > 0 */
function asOneLog(sum: Node, T: Int): Node | null {
  const L = combineLogs(sum, T.v)?.n;
  if (L?.k !== 'fn' || L.name !== 'ln') return null;
  const P = tidy(expandAll(L.arg, newHints()));
  const sq = P.k === 'add' && P.terms.length === 2 && P.terms.find(t => t.k === 'num' && t.v === 1) ? P.terms.find(t => t.k === 'neg') : null;
  const p = sq?.k === 'neg' && sq.arg.k === 'pow' && sq.arg.exp.k === 'num' && sq.arg.exp.v === 2 && sq.arg.base.k === 'fn' ? sq.arg.base : null;
  if (!p || (p.name !== 'cos' && p.name !== 'sin')) return P.k === 'add' ? null : tidy(fn('ln', P));
  const other = fn(p.name === 'cos' ? 'sin' : 'cos', fresh(p.arg)), a = evaluate(T.lo!, {}), b = evaluate(T.hi!, {});
  const positive = [0.13, 0.37, 0.61, 0.89].every(s => evaluate(other, { [T.v]: a + (b - a) * s }) > 0);
  return mul([num(2), fn('ln', positive ? other : fn('abs', other))]);
}

/** half of f(x) + f(a + b − x): the integral averaged with its own reflection */
export function averaged(e: Eq, sel: string | null): CheckedResult & { constant?: boolean; simpler?: boolean } {
  const T = target(e, sel);
  if (!T) return { error: 'No integral here.' };
  if (!finite(T)) return { error: 'This needs two bounds that are numbers.' };
  const same = mirrored(T);
  if (key(same) === key(T.arg)) return { error: `It is the same from both ends: ${T.v} → ${toText(mirror(T))} changes nothing.` };
  const p = paired(T);
  if (!p) return { error: 'This needs an integral between two numbers.' };
  const m = toText(mirror(T));
  const next = p.constant && p.sum.k === 'num' && p.sum.v === 0 ? num(0)
    : mul([frac(num(1), num(2)), int(T.v, p.sum, fresh(T.lo!), fresh(T.hi!))]);
  const label = p.constant ? `averaged with ${T.v} → ${m}: the two add up to ${toText(p.sum)}` : `averaged with ${T.v} → ${m}`;
  const r = checked(e, { eq: replace(e, T.id, next), label, hints: newHints(), factor: one, select: null, rule: 'average with its reflection' });
  if (isErr(r)) return r;
  return Object.assign(r, { constant: p.constant, simpler: !p.constant && (p.simpler || (bare(T.arg, T.v) && !bare(p.sum, T.v))) });
}
/** the letter outside every function: the x in x sin x */
function bare(n: Node, v: string): boolean {
  if (n.k === 'sym') return n.name === v;
  if (n.k === 'fn') return false;
  if (n.k === 'pow' && !dependsOn(n.base, v)) return false;
  return kids(n).some(c => bare(c, v));
}

/** from 0 to ∞ the other end is x → 1/x, with dx → dx/x²: half of f(x) + f(1/x)/x² */
export function flipped(e: Eq, sel: string | null): CheckedResult & { zero?: boolean } {
  const T = target(e, sel);
  if (!T || !T.lo || !T.hi) return { error: 'No definite integral here.' };
  const a = evaluate(T.lo, {}), b = evaluate(T.hi, {}), v = T.v;
  if (!(a >= 0) || !(a === 0 ? b === Infinity : Math.abs(a * b - 1) < 1e-12)) return { error: `${v} → 1/${v} turns 0 to ∞ (or 1/a to a) round, not these bounds.` };
  const g = tidy(frac(tidy(substitute(fresh(T.arg), v, frac(num(1), sym(v)))), pow(sym(v), num(2)))), G = reduced(g) ?? g;
  const at = (n: Node, x: number) => evaluate(n, { ...Object.fromEntries(symbols(T.arg).map((w, i) => [w, 0.7 + 0.3 * i])), [v]: x });
  const xs = [1.3, 1.9, 2.7, 4.1].filter(x => x < b), ys = xs.map(x => [at(T.arg, x), at(G, x)]);
  if (ys.some(([p, q]) => !Number.isFinite(p) || !Number.isFinite(q))) return { error: 'It has no value on part of the way.' };
  if (ys.every(([p, q]) => Math.abs(p - q) < 1e-9 * (1 + Math.abs(p)))) return { error: `It is the same from both ends: ${v} → 1/${v} changes nothing.` };
  const zero = ys.every(([p, q]) => Math.abs(p + q) < 1e-9 * (1 + Math.abs(p)));
  const both = add([fresh(T.arg), G]), S = reduced(both) ?? tidy(both);
  const next = zero ? num(0) : mul([frac(num(1), num(2)), int(v, S, fresh(T.lo), fresh(T.hi))]);
  const label = `averaged with ${v} → 1/${v}${zero ? ': the two cancel' : ''}`;
  return Object.assign(checked(e, { eq: replace(e, T.id, next), label, hints: newHints(), factor: one, select: null, rule: 'average with its reflection' }), { zero });
}

/** the same from both ends: twice the first half */
export function halved(e: Eq, sel: string | null): CheckedResult {
  const T = target(e, sel);
  if (!T || !T.lo || !T.hi) return { error: 'No definite integral here.' };
  const a = evaluate(T.lo, {}), b = evaluate(T.hi, {}), all = a === -Infinity && b === Infinity, v = T.v;
  if (!all && !(Number.isFinite(a) && Number.isFinite(b))) return { error: 'It needs two ends to be the same from.' };
  const env = Object.fromEntries(symbols(T.arg).map((w, i) => [w, 0.7 + 0.3 * i])), f = (x: number) => evaluate(T.arg, { ...env, [v]: x });
  const m = all ? 0 : (a + b) / 2, ds = all ? [0.4, 1.3, 2.9] : [0.13, 0.31, 0.77].map(s => s * (b - m));
  if (!ds.every(d => Math.abs(f(m + d) - f(m - d)) < 1e-9 * (1 + Math.abs(f(m + d))))) return { error: 'It is not the same on both sides of its middle.' };
  const mid = all ? num(0) : tidy(frac(add([fresh(T.lo), fresh(T.hi)]), num(2)));
  const half = int(v, fresh(T.arg), all ? num(0) : fresh(T.lo), all ? fresh(T.hi) : mid);
  return checked(e, { eq: replace(e, T.id, mul([num(2), half])), label: `the same on both sides of ${toText(mid)}: twice one half`, hints: newHints(), factor: one, select: null, rule: 'symmetry' });
}

/** all the way round, 0 to 2π, is the same as −π to π: a full turn may start anywhere */
export function fullTurn(e: Eq, sel: string | null): CheckedResult {
  const T = target(e, sel), turn = 2 * Math.PI;
  if (!T || !T.lo || !T.hi || !finite(T)) return { error: 'No definite integral here.' };
  const a = evaluate(T.lo, {}), f = (x: number) => evaluate(T.arg, { [T.v]: x });
  if (Math.abs(evaluate(T.hi, {}) - a - turn) > 1e-12 || Math.abs(a + Math.PI) < 1e-12) return { error: 'Only for a full turn, 2π from end to end.' };
  if (![0.3, 1.1, 2.3, 4.7].every(x => Math.abs(f(x + turn) - f(x)) < 1e-9 * (1 + Math.abs(f(x))))) return { error: `It doesn't repeat every 2π.` };
  return checked(e, { eq: replace(e, T.id, int(T.v, fresh(T.arg), neg(sym('π')), sym('π'))), label: 'a full turn may start anywhere: from −π to π', hints: newHints(), factor: one, select: T.id, rule: 'symmetry' });
}

/** the same idea for a finite Σ or ∏: the first term with the last, the second with the one before it, …
 *  when every pair comes to the same number. Σ sin²(k°) from 1 to 89 pairs to 1s, ∏(1 + tan k°) to 2s */
export function pairedEnds(S: Sum): Known | null {
  const letters = symbols(S).filter(s => s !== S.v && s !== 'π' && s !== 'e');
  if (symbols(S.hi).includes('∞') || letters.some(s => !symbols(S.hi).includes(s))) return null;
  const pairs: number[] = [];
  for (const [i, n] of [5, 8, 11].entries()) {
    const env = Object.fromEntries(letters.map(s => [s, n])), lo = evaluate(S.lo, env), hi = evaluate(S.hi, env);
    if ((i && !letters.length) || !Number.isInteger(lo) || !Number.isInteger(hi) || hi - lo < 1) continue;
    const at = (k: number) => evaluate(S.arg, { ...env, [S.v]: k }), step = Math.max(1, Math.floor((hi - lo) / 60));
    for (let k = lo; k <= (lo + hi) / 2; k += step) pairs.push(S.prod ? at(k) * at(lo + hi - k) : at(k) + at(lo + hi - k));
  }
  const c = pairs[0];
  if (pairs.length < 2 || !pairs.every(p => Math.abs(p - c) < 1e-9 * (1 + Math.abs(c)))) return null;
  const C = Math.abs(c) < 1e-12 ? num(0) : knownNumber(c), half = tidy(frac(add([fresh(S.hi), neg(fresh(S.lo)), num(1)]), num(2)));
  if (!C || (S.prod && !(c > 0))) return null;
  return { value: tidy(S.prod ? pow(C, half) : mul([C, half])), label: `the ends in pairs: each pair ${S.prod ? 'multiplies' : 'adds'} to ${toText(C)}` };
}
