// Trig equations with more than one wave in them. Pure. Two halves:
//   trigStep(e, v): the one rewriting that makes sin x + sin 2x + sin 3x = 0, cos²x + cos²2x = 1 or
//     sin x + cos x = 1 an equation in a single wave, or a product that is 0. What a person would
//     reach for (sum to product, a double angle, one wave R sin(x + φ)) is tried plainest first; each
//     is found from the numbers the equation takes and then checked like every other move.
//   families(…) and everySolution(…): the answers of all cases as angles that repeat, joined into the
//     fewest rules and tested in the equation as it was given.
import { Eq, Node, add, children, eq, evaluate, fn, frac, key, mul, num, pow, relOf, sqrt, sym, symbols, walk, withChildren } from './ast';
import { fit, ratio } from './hidden';
import { Checked, checked, isErr, solvedFor } from './moves';
import { toText } from './print';
import { expandAll } from './rewrite';
import { newHints } from './simplify';
import { negate, fresh, gcd } from './terms';
import { has, tidy } from './small';
import { Waves, waveProduct } from './wavefactors';

type Wave = 'sin' | 'cos';
const WAVES = ['sin', 'cos', 'tan'];

/* ---------- numbers and angles ---------- */

/** a number as p/q or p√n/q, or null */
function exact(x: number): Node | null {
  if (Math.abs(x) < 1e-9) return num(0);
  for (const n of [1, 2, 3, 5, 6]) {
    const r = ratio(x / Math.sqrt(n), 1);
    if (!r || Math.abs(r.p) > 1e4) continue;
    const top = n === 1 ? num(Math.abs(r.p)) : Math.abs(r.p) === 1 ? sqrt(num(n)) : mul([num(Math.abs(r.p)), sqrt(num(n))]), q = r.q === 1 ? top : frac(top, num(r.q));
    return r.p < 0 ? negate(q) : q;
  }
  return null;
}
/** an angle's number as p/q: angles are worked out closely, so sevenths and fifteenths are told apart too */
function fraction(x: number): { p: number; q: number } | null {
  for (let q = 1; q <= 90; q++) { const p = Math.round(x * q); if (Math.abs(x * q - p) < 1e-9 * q && Math.abs(p) < 1e6) return { p, q }; }
  return null;
}
/** m·v + b as an angle: b a part of π, and m a fraction or a part of π too (sin πx) */
interface Angle { m: number; b: number }
const turnsWith = (m: number) => (fraction(m) ? 1 : fraction(m / Math.PI) ? Math.PI : 0);
function angleOf(n: Node, v: string): Angle | null {
  if (symbols(n).some(s => s !== v && s !== 'π')) return null;
  const at = (x: number) => evaluate(n, { [v]: x }), b = at(0), m = at(1) - b;
  return [m, b].every(Number.isFinite) && Math.abs(at(2.3) - 2.3 * m - b) < 1e-9 && turnsWith(m) && fraction(b / Math.PI) ? { m, b } : null;
}
function angle({ m, b }: Angle, v: string): Node {
  const part = (x: number, ...of: Node[]): Node | null => { const r = fraction(x)!; if (!r.p) return null; const fs = Math.abs(r.p) === 1 ? of : [num(Math.abs(r.p)), ...of], top = fs.length > 1 ? mul(fs) : fs[0], q = r.q === 1 ? top : frac(top, num(r.q)); return r.p < 0 ? negate(q) : q; };
  const ts = [turnsWith(m) === Math.PI ? part(m / Math.PI, sym('π'), sym(v)) : part(m, sym(v)), part(b / Math.PI, sym('π'))].filter((t): t is Node => !!t);
  return ts.length === 2 ? add(ts) : ts[0] ?? num(0);
}

/* ---------- reading the equation ---------- */

/** every wave in it, when the letter is nowhere else: x + sin x isn't a trig equation */
function wavesOf(e: Eq, v: string): { name: string; angle: Angle }[] | null {
  const out: { name: string; angle: Angle }[] = [];
  const visit = (n: Node): boolean => {
    if (n.k === 'sym') return n.name !== v;
    if (n.k === 'fn' && has(n, v)) {
      const a = WAVES.includes(n.name) ? angleOf(n.arg, v) : null;
      if (a) out.push({ name: n.name, angle: a });
      return !!a;
    }
    return !['int', 'sum', 'lim', 'deriv', 'at', 'vec', 'mat', 'set'].includes(n.k) && children(n).every(visit);
  };
  return visit(e) && out.length ? out : null;
}
const PTS = Array.from({ length: 40 }, (_, i) => -3.05 + i * 0.1637);
/** lhs − rhs at the sample points it has a value at */
interface Values { xs: number[]; ys: number[] }
function valuesOf(e: Eq, v: string): Values {
  const xs: number[] = [], ys: number[] = [];
  for (const x of PTS) { const y = evaluate(e.lhs, { [v]: x }) - evaluate(e.rhs, { [v]: x }); if (Number.isFinite(y) && Math.abs(y) < 1e6) { xs.push(x); ys.push(y); } }
  return { xs, ys };
}

/** f = Σ cᵢ gⁱ up to this degree, the lowest that works, with exact coefficients; the constant first */
function polyIn({ xs, ys }: Values, g: (x: number) => number, most: number): number[] | null {
  const gs = xs.map(g);
  if (!gs.every(Number.isFinite) || Math.max(...gs.map(Math.abs)) > 1e4) return null;
  for (let d = 0; d <= most; d++) {
    const c = fit(ys, gs, Array.from({ length: d + 1 }, (_, i) => i));
    if (c) return c.every(x => exact(x)) ? c.map(x => (Math.abs(x) < 1e-9 ? 0 : x)) : null;
  }
  return null;
}
/** what to multiply by so the coefficients are the smallest whole numbers, the highest one positive */
function scale(c: number[]): number {
  const rs = c.filter(Boolean).map(x => ratio(x, 1)), top = c[c.length - 1] < 0 ? -1 : 1;
  if (rs.some(r => !r)) return top;
  const L = rs.reduce((l, r) => l * r!.q / gcd(l, r!.q), 1);
  return top * L / rs.reduce((g, r) => gcd(Math.abs(Math.round(r!.p * L / r!.q)), g), 0);
}
function polynomial(c: number[], g: () => Node): Node {
  const ts = c.map((x, i) => ({ x, i })).filter(t => t.x).reverse().map(({ x, i }) => {
    const k = exact(Math.abs(x))!, p = i === 0 ? null : i === 1 ? g() : pow(g(), num(i)), one = k.k === 'num' && k.v === 1;
    const t = !p ? k : one ? p : mul([k, p]);
    return x < 0 ? negate(t) : t;
  });
  return ts.length > 1 ? add(ts) : ts[0] ?? num(0);
}

/* ---------- the rewritings ---------- */

/** a rewriting: what it says, how new − old scales, and how hard what is left looks (lower first) */
interface Way { to: Eq; label: string; k: (x: number) => number; cost: number }
const nice = (n: Node) => toText(n);

/** all of it in one wave: cos²x + cos²2x + cos²3x = 1 is a cubic in cos 2x */
function oneFunction(V: Values, v: string, ms: number[]): Way[] {
  const out: Way[] = [];
  for (const m of ms) for (const name of WAVES) {
    const c = polyIn(V, x => (Math as unknown as Record<string, (x: number) => number>)[name](m * x), name === 'tan' ? 3 : 4);
    if (!c || c.length < 2) continue;
    const k = scale(c), g = () => fn(name as Wave, angle({ m, b: 0 }, v)), p = c.map(x => x * k);
    const to = p.length === 2 ? eq(p[1] === 1 ? g() : mul([exact(p[1])!, g()]), exact(-p[0])!) : eq(polynomial(p, g), num(0));
    out.push({ to: eq(tidy(to.lhs), tidy(to.rhs)), label: `all in ${nice(g())}`, k: () => k, cost: c.length === 2 ? 1 : c.length + 0.1 * m });
  }
  return out;
}

/** sin 2x = cos x is cos x (2 sin x − 1) = 0: a wave times a polynomial in the other one */
function waveTimes(V: Values, v: string, ms: number[]): Way[] {
  const out: Way[] = [];
  for (const m of ms) for (const [a, b] of [['sin', 'cos'], ['cos', 'sin']] as const) {
    const keep = V.xs.map((x, i) => ({ x, y: V.ys[i] / Math[a](m * x) })).filter((_, i) => Math.abs(Math[a](m * V.xs[i])) > 0.05);
    const c = polyIn({ xs: keep.map(p => p.x), ys: keep.map(p => p.y) }, x => Math[b](m * x), 4);
    if (!c || c.length < 2) continue;
    const k = scale(c), A = () => angle({ m, b: 0 }, v);
    out.push({ to: eq(mul([fn(a, A()), tidy(polynomial(c.map(x => x * k), () => fn(b, A())))]), num(0)), label: `take out ${nice(fn(a, A()))}`, k: () => k, cost: c.length + 0.5 + 0.1 * m });
  }
  return out;
}

/** a sin kx + b cos kx + c = 0 is one wave: R sin(kx + φ) = −c */
function oneWave({ xs, ys }: Values, v: string, ms: number[]): Way[] {
  const out: Way[] = [];
  for (const m of ms) {
    const s = xs.map(x => Math.sin(m * x)), c = xs.map(x => Math.cos(m * x));
    // three numbers from the values, then every point must agree
    const M = [0, 1, 2].map(i => [s, c, s.map(() => 1)].map(q => [s, c, s.map(() => 1)][i].reduce((t, p, j) => t + p * q[j], 0))), R = [s, c, s.map(() => 1)].map(q => q.reduce((t, p, j) => t + p * ys[j], 0));
    const z = solve3(M, R);
    if (!z || !xs.every((_, j) => Math.abs(z[0] * s[j] + z[1] * c[j] + z[2] - ys[j]) < 1e-8 * (1 + Math.abs(ys[j]))) || Math.abs(z[0]) < 1e-9 || Math.abs(z[1]) < 1e-9) continue;
    const g = z[0] < 0 ? -1 : 1, [a, b, d] = z.map(x => x * g), size = a * a + b * b, r = Math.sqrt(size), S = ratio(size, 1), A = exact(a), B = exact(b), D = exact(-d);
    if (!A || !B || !D || !S) continue;
    const root = tidy(sqrt(S.q === 1 ? num(S.p) : frac(num(S.p), num(S.q)))), phi = tidy(fn('atan', tidy(frac(B, A))));
    out.push({ to: eq(fn('sin', add([angle({ m, b: 0 }, v), phi])), tidy(frac(D, root))), label: `one wave: ${nice(root)} sin(${nice(add([angle({ m, b: 0 }, v), fresh(phi)]))})`, k: () => g / r, cost: 2.5 });
  }
  return out;
}
function solve3(M: number[][], R: number[]): number[] | null {
  const det = (a: number[][]) => a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]), D = det(M);
  return Math.abs(D) < 1e-6 ? null : [0, 1, 2].map(i => det(M.map((row, r) => row.map((x, c) => (c === i ? R[r] : x)))) / D);
}

/* ---------- sums to products ---------- */

interface Term { c: number; name: Wave; a: Angle }
/** c·sin(A) or c·cos(A) with A turning forwards */
function termOf(n: Node, v: string): Term | null {
  if (n.k === 'neg') { const t = termOf(n.arg, v); return t && { ...t, c: -t.c }; }
  if (n.k === 'mul') { const w = n.factors.filter(f => has(f, v)), t = w.length === 1 ? termOf(w[0], v) : null, c = t && evaluate(mul(n.factors.map(f => (f === w[0] ? num(1) : fresh(f)))), {}); return t && c ? { ...t, c: t.c * c } : null; }
  if (n.k !== 'fn' || (n.name !== 'sin' && n.name !== 'cos')) return null;
  const a = angleOf(n.arg, v);
  return a && a.m ? forward({ c: 1, name: n.name, a }) : null;
}
const forward = (t: Term): Term => (t.a.m > 0 ? t : { c: t.name === 'sin' ? -t.c : t.c, name: t.name, a: { m: -t.a.m, b: -t.a.b } });
/** c f(A) ± c f(B) = k g(½(A + B)) h(½(A − B)); null when they don't pair */
function pair(p: Term, q: Term): { k: number; g: Term; h: Term } | null {
  if (p.name !== q.name || Math.abs(Math.abs(p.c) - Math.abs(q.c)) > 1e-9 || p.a.m === q.a.m) return null;
  const same = p.c * q.c > 0, half = (s: 1 | -1): Angle => ({ m: (p.a.m + s * q.a.m) / 2, b: (p.a.b + s * q.a.b) / 2 });
  const t = (name: Wave, a: Angle) => { const f = a.m ? forward({ c: 1, name, a }) : { c: 1, name, a }; return f; };
  const [g, h] = p.name === 'sin' ? (same ? [t('sin', half(1)), t('cos', half(-1))] : [t('cos', half(1)), t('sin', half(-1))]) : same ? [t('cos', half(1)), t('cos', half(-1))] : [t('sin', half(1)), t('sin', half(-1))];
  return { k: 2 * p.c * (p.name === 'cos' && !same ? -1 : 1) * g.c * h.c, g: { ...g, c: 1 }, h: { ...h, c: 1 } };
}
const wave = (t: Term, v: string) => fn(t.name, angle(t.a, v));
const alike = (p: Term, q: Term) => p.name === q.name && Math.abs(p.a.m - q.a.m) < 1e-9 && Math.abs(p.a.b - q.a.b) < 1e-9;

/** sin x + sin 3x is 2 sin 2x cos x: two terms are a product, three or four share a factor after it */
function toProduct(e: Eq, v: string): Way[] {
  const zero = tidy(expandAll(add([fresh(e.lhs), negate(fresh(e.rhs))]), newHints())), ns = zero.k === 'add' ? zero.terms : [zero], ts = ns.map(n => termOf(n, v));
  if (ts.length < 2 || ts.length > 4 || ts.some(t => !t)) return [];
  const T = ts as Term[], out: Way[] = [], way = (to: Node, k: number, said: string, cost = 2) => out.push({ to: eq(to, num(0)), label: `sum to product: ${said}`, k: () => 1 / k, cost });
  const said = (p: Term, q: Term, r: { k: number; g: Term; h: Term }) => `${nice(tidy(add([mul([exact(p.c)!, wave(p, v)]), mul([exact(q.c)!, wave(q, v)])])))} = ${nice(tidy(mul([exact(r.k)!, wave(r.g, v), wave(r.h, v)])))}`;
  if (T.some(t => !exact(t.c))) return [];
  if (T.length === 2) {
    // sin A = cos B: cos B is sin(π/2 − B)
    const q = T[0].name === T[1].name ? T[1] : { c: T[1].c * (T[1].name === 'cos' ? -1 : 1), name: T[0].name, a: { m: T[1].a.m, b: T[1].a.b - Math.PI / 2 } };
    const r = pair(T[0], T[0].name === 'cos' || T[0].name === T[1].name ? q : { ...q, c: -q.c, a: { m: T[1].a.m, b: T[1].a.b + Math.PI / 2 } });
    // (sin 2x = cos x reads better with cos x taken out, when that works)
    if (r) way(mul([wave(r.g, v), wave(r.h, v)]), r.k, said(T[0], T[1], r), T[0].name === T[1].name ? 2 : 2.8);
    return out;
  }
  for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) {
    const r = pair(T[i], T[j]), rest = T.filter((_, k) => k !== i && k !== j);
    if (!r) continue;
    const other = rest.length === 2 ? pair(rest[0], rest[1]) : null;
    if (rest.length === 2 && !other) continue;
    for (const [f, h] of [[r.g, r.h], [r.h, r.g]]) {
      const k = r.k, left = rest.length === 1 ? (alike(rest[0], f) ? exact(rest[0].c / k) : null) : alike(other!.g, f) ? times(other!.k / k, other!.h, v) : alike(other!.h, f) ? times(other!.k / k, other!.g, v) : null;
      if (left) way(mul([wave(f, v), tidy(rest.length === 1 ? add([mul([num(whole(rest[0].c / k)), wave(h, v)]), exact(rest[0].c / k * whole(rest[0].c / k))!]) : add([wave(h, v), left]))]), rest.length === 1 ? k / whole(rest[0].c / k) : k, said(T[i], T[j], r));
    }
    if (out.length) return out;
  }
  return out;
}
const times = (c: number, t: Term, v: string) => { const k = exact(c); return k && tidy(mul([k, wave(t, v)])); };
/** the bottom of c: 2 cos x + 1 reads better than cos x + 1/2 */
const whole = (c: number) => ratio(c, 1)?.q ?? 1;

/** sin x + √3 cos x = 2 sin 4x: a sine and a cosine of the same angle are one wave turned by a part of π, and
 *  then two waves of the same size are left, which sum to a product */
function turned(e: Eq, v: string): Way[] {
  const zero = tidy(expandAll(add([fresh(e.lhs), negate(fresh(e.rhs))]), newHints())), ts = (zero.k === 'add' ? zero.terms : [zero]).map(n => termOf(n, v));
  if (ts.length < 3 || ts.length > 4 || ts.some(t => !t || t.a.b)) return [];
  const T = ts as Term[], said: string[] = [], by = [...new Set(T.map(t => t.a.m))].map(m => {
    const s = T.find(t => t.a.m === m && t.name === 'sin'), c = T.find(t => t.a.m === m && t.name === 'cos'), only = s ?? c!;
    if (!s || !c) return only;
    const one: Term = { c: Math.sign(s.c) * Math.hypot(s.c, c.c), name: 'sin', a: { m, b: Math.atan(c.c / s.c) } };
    if (fraction(one.a.b / Math.PI)) said.push(`${nice(tidy(add([mul([exact(s.c) ?? num(NaN), wave(s, v)]), mul([exact(c.c) ?? num(NaN), wave(c, v)])])))} = ${nice(tidy(mul([exact(one.c) ?? num(NaN), wave(one, v)])))}`);
    return fraction(one.a.b / Math.PI) ? one : only;
  });
  const [p, q] = by, size = exact(Math.abs(p.c));
  if (by.length !== 2 || !said.length || !size || Math.abs(Math.abs(p.c) - Math.abs(q.c)) > 1e-9) return [];
  const to = eq(wave(p, v), p.c * q.c < 0 ? wave(q, v) : negate(wave(q, v)));
  return [{ to, label: `one wave: ${said.join(' and ')}`, k: () => 1 / p.c, cost: 2.4 }];
}

/** waves on both sides that no one pair opens: the whole sum as a product, found by its factors in tan(x/2) */
function factored(e: Eq, v: string, base: number): Way | null {
  const f = (x: number) => evaluate(e.lhs, { [v]: x }) - evaluate(e.rhs, { [v]: x }), W = waveProduct(at => f(at / base));
  if (!W) return null;
  const said = (w: Waves) => {
    // from the fastest wave down, sines first
    const ts = w.cos.flatMap((c, k) => [{ c, k, name: 'cos' as Wave }, { c: w.sin[k], k, name: 'sin' as Wave }]).reverse().filter(t => t.c), top = scale(ts.map(t => t.c)) * Math.sign(scale(ts.map(t => t.c)) * ts[0].c);
    const node = add(ts.map(t => (t.k ? mul([num(Math.abs(t.c * top)), fn(t.name, angle({ m: t.k * base, b: 0 }, v))]) : num(Math.abs(t.c * top)))).map((n, i) => (ts[i].c * top < 0 ? negate(n) : n)));
    return tidy(ts.length > 1 ? node : node.terms[0]);
  };
  const [a, b] = W.map(said).sort((p, q) => Number(q.k !== 'add') - Number(p.k !== 'add')), to = key(a) === key(b) ? pow(a, num(2)) : mul([a, b]);
  const x = PTS.find(p => Math.abs(f(p)) > 0.1);
  return x === undefined ? null : { to: eq(to, num(0)), label: 'the waves factored', k: () => evaluate(to, { [v]: x }) / f(x), cost: 6 };
}

/* ---------- which one ---------- */

/** the rewriting that brings a trig equation closest to its answers, or null when it is in one wave already */
export function trigStep(e: Eq, v: string): Checked | null {
  if (relOf(e) !== '=' || symbols(e).some(s => s !== v && s !== 'π' && s !== 'e')) return null;
  const ws = wavesOf(e, v);
  if (!ws || new Set(ws.map(w => `${w.name} ${w.angle.m} ${w.angle.b}`)).size < 2 || (e.lhs.k === 'mul' && e.rhs.k === 'num' && e.rhs.v === 0)) return null;
  const V = valuesOf(e, v);
  if (V.xs.length < 20) return null;
  // the slowest wave everything is made of: 2x and 3x turn with x
  const unit = turnsWith(ws[0].angle.m), rs = ws.map(w => fraction(w.angle.m / unit));
  if (rs.some(r => !r)) return null;
  const q = rs.reduce((l, r) => l * r!.q / gcd(l, r!.q), 1), base = rs.reduce((g, r) => gcd(g, Math.round(Math.abs(r!.p / r!.q) * q)), 0) / q * unit;
  const ms = [1, 2, 3, 4, 5, 6, 8].map(k => k * base);
  const ways = [...oneFunction(V, v, ms), ...toProduct(e, v), ...turned(e, v), ...oneWave(V, v, ms), ...waveTimes(V, v, ms)].sort((a, b) => a.cost - b.cost);
  for (const w of ways) { const r = take(e, w, v); if (r) return r; }
  const last = factored(e, v, base);
  return last && take(e, last, v);
}

function take(e: Eq, w: Way, v: string): Checked | null {
  if (key(w.to) === key(e)) return null;
  const log = console.error;
  console.error = () => {};
  try { const r = checked(e, { eq: w.to, label: w.label, hints: newHints(), factor: env => w.k(env[v] as number), select: null, rule: 'trig' }); return isErr(r) ? null : r; } finally { console.error = log; }
}

/** tan 5x = tan 3x, tan x + 1/cos x = 2: every tangent as sine over cosine, so the bottoms can be cleared */
export function tansApart(e: Eq, v: string): Checked | null {
  const ws = wavesOf(e, v);
  if (relOf(e) !== '=' || !ws || !ws.some(w => w.name === 'tan') || new Set(ws.map(w => `${w.name} ${w.angle.m} ${w.angle.b}`)).size < 2) return null;
  const apart = (n: Node): Node => (n.k === 'fn' && n.name === 'tan' && has(n, v) ? frac(fn('sin', fresh(n.arg)), fn('cos', fresh(n.arg))) : children(n).length ? withChildren(n, children(n).map(apart)) : n);
  const r = checked(e, { eq: apart(e) as Eq, label: 'tan is sin over cos', hints: newHints(), factor: () => 1, select: null, rule: 'trig' });
  return isErr(r) ? null : r;
}

/* ---------- every solution ---------- */

/** angles that repeat: at + k·turn·unit, for every whole number k. The unit is π, or 1 when the wave is in πx */
export interface Family { at: Node; turn: number; unit: number }
/** the same, written out: at may start with ±; a turn of 0 is one answer on its own */
export interface Rule { at: string; turn: number; unit: number }

/** sin x = 1/2 has more than π/6. From the step that took sin⁻¹ (peeled: L = sin⁻¹ B, L linear in v)
 *  and the answer v = A: every solution, as one family or two */
export function families(peeled: Eq, answer: Eq, v: string): Family[] | null {
  const inverse = (n: Node) => n.k === 'fn' && /^a(sin|cos|tan)$/.test(n.name), [L, R] = inverse(peeled.rhs) ? [peeled.lhs, peeled.rhs] : [peeled.rhs, peeled.lhs];
  if (R.k !== 'fn' || !inverse(R) || solvedFor(answer) !== v || symbols(L).some(s => s !== v && s !== 'π')) return null;
  const f = (x: number) => evaluate(L, { [v]: x }), b = f(0), m = f(1) - b, unit = turnsWith(m) === Math.PI ? 1 : Math.PI;
  if (!turnsWith(m) || Math.abs(f(2.3) - 2.3 * m - b) > 1e-9) return null;
  const A = answer.lhs.k === 'sym' && answer.lhs.name === v ? answer.rhs : answer.lhs, name = R.name.slice(1);
  if (symbols(A).some(s => s !== 'π')) return null;
  const turn = (name === 'tan' ? 1 : 2) * Math.PI / unit / Math.abs(m), r = fraction(m * unit / Math.PI)!, front = tidy(frac(unit === 1 ? mul([num(r.p), sym('π')]) : num(r.p), num(r.q)));
  // the second family: L = π − sin⁻¹ B, or L = −cos⁻¹ B, solved for v the same way
  const other = name === 'sin' ? add([sym('π'), negate(fresh(R))]) : name === 'cos' ? negate(fresh(R)) : null;
  const plain = tidy(add([fresh(L), tidy(negate(mul([fresh(front), sym(v)])))]));
  const second = other && tidy(expandAll(tidy(frac(add([other, negate(plain)]), front)), newHints()));
  const same = (x: number, y: number) => { const d = (x - y) / (turn * unit); return Math.abs(d - Math.round(d)) < 1e-9; };
  return [{ at: A, turn, unit }, ...(second && !same(evaluate(second, {}), evaluate(A, {})) ? [{ at: second, turn, unit }] : [])];
}

const step = ({ turn, unit }: Rule) => { const r = fraction(turn)!; return `${r.p === 1 ? '' : r.p}k${unit === 1 ? '' : 'π'}${r.q === 1 ? '' : `/${r.q}`}`; };
/** x = π/6 + 2kπ */
export const ruleText = (v: string, f: Rule) => `${v} = ${!f.turn ? f.at : f.at === '0' ? step(f) : `${f.at} + ${step(f)}`}`;
const spoken = (fs: Rule[], v: string) => `every solution: ${fs.map(f => ruleText(v, f)).join(' or ')}, for any whole number k`;

/** the families of all cases as the fewest rules, without the angles where the equation as given has no
 *  value or doesn't hold, and before them the answers that don't repeat (sin x = x sin x has x = 1 besides
 *  kπ). null: no family holds */
export function everySolution(origin: Eq, v: string, fams: Family[], alone: Node[] = []): { text: string; rules: Rule[] } | null {
  const repeating = joined(origin, v, fams);
  if (!repeating) return null;
  const once = alone.map(n => ({ at: toText(n), x: evaluate(n, {}) })).filter((a, i, all) => all.findIndex(b => Math.abs(a.x - b.x) < 1e-9) === i && !fams.some(f => Math.abs(remainder((a.x - evaluate(f.at, {})) / f.unit, f.turn)) < 1e-9));
  const rules = [...once.map(a => ({ at: a.at, turn: 0, unit: 1 })), ...repeating];
  return { text: spoken(rules, v), rules };
}

/** how long each wave in it takes to come round, in this unit: sin(x/5) has 10 parts of π */
function periods(e: Eq, v: string, unit: number): { p: number; q: number }[] {
  const out: { p: number; q: number }[] = [];
  walk(e, n => {
    if (n.k !== 'fn' || !WAVES.includes(n.name) || !has(n.arg, v)) return;
    const f = (x: number) => evaluate(n.arg, { [v]: x }), m = f(1) - f(0), r = Math.abs(f(2.3) - f(0) - 2.3 * m) < 1e-9 ? fraction((n.name === 'tan' ? 1 : 2) * Math.PI / unit / Math.abs(m)) : null;
    if (r) out.push(r);
  });
  return out;
}

/** the families as the fewest rules that hold in the equation as given; null when it doesn't repeat
 *  itself (x² + 1 = cos x holds at 0 and at no other 2kπ) */
function joined(origin: Eq, v: string, fams: Family[]): Rule[] | null {
  const unit = fams[0].unit;
  if (fams.some(f => f.unit !== unit)) return null;
  const holds = (x: number) => { const L = evaluate(origin.lhs, { [v]: x }), R = evaluate(origin.rhs, { [v]: x }), size = 1 + Math.abs(L) + Math.abs(R); return size < 1e9 && Math.abs(L - R) <= 1e-7 * size; };
  const none = (x: number) => !Number.isFinite(evaluate(origin.lhs, { [v]: x }) - evaluate(origin.rhs, { [v]: x }));
  const again = (x: number, turn: number) => [1, 2, -1].every(k => holds(x + k * turn * unit) || none(x + k * turn * unit));
  const parts = fams.map(f => fraction(evaluate(f.at, {}) / unit)), turns = fams.map(f => fraction(f.turn)!);
  if (parts.some(p => !p)) {
    // angles with no part of π for a name (sin⁻¹(1/3)) stay the families they are
    const seen: Family[] = fams.filter((f, i) => holds(evaluate(f.at, {})) && again(evaluate(f.at, {}), f.turn) && fams.findIndex(g => g.turn === f.turn && Math.abs(remainder((evaluate(g.at, {}) - evaluate(f.at, {})) / unit, f.turn)) < 1e-9) === i);
    return seen.length ? seen.map(f => ({ at: toText(f.at), turn: f.turn, unit })) : null;
  }
  // all of them in steps of π/D round one full turn of N steps
  const lcm = (a: number, b: number) => a * b / gcd(a, b);
  const round = (all: { p: number; q: number }[]) => { const D = [...parts, ...all].reduce((l, r) => lcm(l, r!.q), 1); return { D, N: all.reduce((l, r) => lcm(l, r.p * D / r.q), 2 * D) }; };
  // sin x + sin(x/5) = 2 holds at 5π/2 and not at π/2: far enough for every wave in it to come round
  const wide = round([...turns, ...periods(origin, v, unit)]), { D, N } = wide.N > 5000 ? round(turns) : wide;
  if (N > 5000) return null;
  const on = new Set<number>();
  fams.forEach((_, i) => { const d = turns[i].p * D / turns[i].q; for (let a = parts[i]!.p * D / parts[i]!.q, k = 0; k < N / d; k++, a += d) { const n = ((Math.round(a) % N) + N) % N; if (holds(n * unit / D)) on.add(n); } });
  if (!on.size || ![...on].some(n => again(n * unit / D, N / D))) return null;
  const rules: { a: number; d: number }[] = [], covered = new Set<number>();
  for (let d = 1; d <= N; d++) if (N % d === 0) for (let a = 0; a < d; a++) {
    const all = Array.from({ length: N / d }, (_, k) => a + k * d);
    if (all.every(n => on.has(n)) && all.some(n => !covered.has(n))) { rules.push({ a, d }); all.forEach(n => covered.add(n)); }
  }
  const at = (a: number) => toText(tidy(frac(unit === 1 ? num(a) : mul([num(a), sym('π')]), num(D)))), out: Rule[] = [], done = new Set<number>();
  rules.forEach(({ a, d }, i) => {
    if (done.has(i)) return;
    // 2π/3 and 4π/3 over a full turn are ±2π/3
    const j = rules.findIndex((r, k) => k > i && r.d === d && r.a === d - a);
    if (a && j > 0 && 2 * a !== d) done.add(j);
    out.push({ at: a && j > 0 ? `±${at(a)}` : at(a), turn: d / D, unit });
  });
  return out;
}
const remainder = (x: number, m: number) => x - Math.round(x / m) * m;
