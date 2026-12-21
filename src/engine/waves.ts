// Sines and cosines: a product of them as a sum of single ones, and the series Σ rᵏcos(ak + b). Pure.
import { Node, Sum, num, sym, add, mul, neg, frac, pow, fn, key, evaluate } from './ast';
import { apart, dependsOn, derivative, rateOf, substitute } from './calculus';
import { simplify, newHints } from './simplify';
import { ratNode } from './integrate';
import { fresh, isNeg, negate } from './terms';

const tidy = (n: Node) => simplify(n, newHints());
/** up·sin(at) or up·cos(at) */
type Wave = { up: number; name: 'sin' | 'cos'; at: Node };
/** a product of two waves is a sum of two: 2 sin a sin b = cos(a − b) − cos(a + b) */
const twoWaves = (p: Wave, q: Wave): Wave[] => {
  const less = tidy(add([fresh(p.at), neg(fresh(q.at))])), more = tidy(add([fresh(p.at), fresh(q.at)])), up = (p.up * q.up) / 2;
  if (p.name === q.name) return [{ up, name: 'cos', at: less }, { up: p.name === 'sin' ? -up : up, name: 'cos', at: more }];
  return [{ up, name: 'sin', at: more }, { up: p.name === 'sin' ? up : -up, name: 'sin', at: less }];
};
/** sin³ x, sin x cos 2x and the like as a sum of single waves, so every term holds one at most */
export function oneWave(n: Node): Node {
  if (n.k === 'add') return add(n.terms.map(oneWave));
  if (n.k === 'neg') return neg(oneWave(n.arg));
  if (n.k === 'frac') return frac(oneWave(n.num), n.den);
  const waves: Wave[] = [], rest: Node[] = [];
  for (const f of n.k === 'mul' ? n.factors : [n]) {
    const [b, k] = f.k === 'pow' && f.exp.k === 'num' ? [f.base, f.exp.v] : [f, 1];
    if (b.k === 'fn' && (b.name === 'sin' || b.name === 'cos') && Number.isInteger(k) && k > 0 && k <= 6) for (let i = 0; i < k; i++) waves.push({ up: 1, name: b.name, at: b.arg });
    else rest.push(f);
  }
  if (waves.length < 2) return n;
  const sum = waves.slice(1).reduce<Wave[]>((ws, w) => ws.flatMap(x => twoWaves(x, w)), [waves[0]]);
  // like waves together; one whose angle is gone is a number
  const by = new Map<string, Wave>();
  for (const w of sum) {
    const turned = isNeg(w.at), at = turned ? tidy(neg(w.at)) : w.at, up = turned && w.name === 'sin' ? -w.up : w.up, k = w.name + key(at), was = by.get(k);
    by.set(k, { ...w, at, up: up + (was?.up ?? 0) });
  }
  const ts = [...by.values()].flatMap(w => (Math.abs(w.up) < 1e-12 || (w.name === 'sin' && isZero(w.at)) ? [] : [isZero(w.at) ? ratNode(w.up)! : mul([ratNode(w.up)!, fn(w.name, fresh(w.at))])]));
  const total = ts.length > 1 ? add(ts) : ts[0] ?? num(0);
  return rest.length ? mul([...rest.map(fresh), total]) : total;
}
const isZero = (n: Node) => n.k === 'num' && n.v === 0;

/** Σ c·rᵏ·cos(ak + b) (or sin), to n or to ∞, with u(k) its terms: u(k + 1) = 2r cos a·u(k) − r²·u(k − 1),
 *  so only the terms at the ends are left of (1 − 2r cos a + r²)·Σ. Over k! it is the real part of a
 *  power of e: Σ rᵏcos(ak + b)/k! = e^(r cos a)·cos(r sin a + b) */
export function waveSeries(S: Sum): { value: Node; label: string } | null {
  const v = S.v, f = apart(S.arg, v), wave = f.rest.find(t => t.up && t.n.k === 'fn' && (t.n.name === 'sin' || t.n.name === 'cos'))?.n;
  const isFact = (t: { n: Node; up: boolean }) => !t.up && t.n.k === 'fn' && t.n.name === 'fact' && t.n.arg.k === 'sym' && t.n.arg.name === v;
  const a = wave?.k === 'fn' ? derivative(wave.arg, v) : null, over = f.rest.some(isFact), others = f.rest.filter(t => t.n !== wave && !isFact(t));
  if (wave?.k !== 'fn' || !a || dependsOn(a, v) || f.p || !(others.length || over)) return null;
  const R = tidy(mul([...f.c, ...others.map(t => (t.up ? fresh(t.n) : frac(num(1), fresh(t.n))))])), rate = others.length ? rateOf(R, v) : num(1), r = rate && tidy(rate);
  if (!r) return null;
  const at = (m: Node, k: Node) => tidy(substitute(fresh(m), v, k)), far = S.hi.k === 'sym' && S.hi.name === '∞', first = evaluate(S.lo, {});
  /** the wave at an angle, with cos(−u) as cos u and sin(−u) as −sin u */
  const W = (angle: Node) => { const u = tidy(angle), back = isNeg(u), w = fn(wave.name, back ? tidy(neg(u)) : u); return back && wave.name === 'sin' ? neg(w) : w; };
  const c = at(R, num(0));
  if (over) {
    if (!far || (first !== 0 && first !== 1)) return null;
    const all = mul([fresh(c), pow(sym('e'), mul([fresh(r), fn('cos', fresh(a))])), W(add([mul([fresh(r), fn('sin', fresh(a))]), at(wave.arg, num(0))]))]);
    return { value: tidy(first ? add([all, negate(mul([fresh(c), W(at(wave.arg, num(0)))]))]) : all), label: 'Σ rᵏcos(ak + b)/k! = e^(r cos a) cos(r sin a + b)' };
  }
  if (far && !(Math.abs(evaluate(r, {})) < 1)) return null;
  // r = p/q: all of it × q², so no fraction is left inside
  const [p, q] = r.k === 'frac' ? [r.num, r.den] : [r, num(1)], sq = (n: Node) => pow(fresh(n), num(2)), next = (k: Node, by: number) => tidy(add([fresh(k), num(by)]));
  const pair = (k: Node) => add([mul([sq(q), W(at(wave.arg, k))]), neg(mul([fresh(p), fresh(q), W(at(wave.arg, next(k, -1)))]))]);
  const ends = [mul([at(R, S.lo), pair(S.lo)]), ...(far ? [] : [neg(mul([at(R, next(S.hi, 1)), pair(next(S.hi, 1))]))])];
  return {
    value: tidy(frac(ends.length > 1 ? add(ends) : ends[0], add([sq(q), sq(p), neg(mul([num(2), fresh(p), fresh(q), fn('cos', fresh(a))]))]))),
    label: 'wave × geometric: u(k + 1) = 2r cos a·u(k) − r²·u(k − 1)',
  };
}
