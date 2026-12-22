// Definite integrals known by name. Pure. Their antiderivatives aren't ordinary functions, so nothing
// but the name does them: ln(sin x), ln(a + b cos x), sin x/x, e^(−ax²) cos(bx), e^(−x²), 1/(1 + xⁿ), xᵃ(ln x)ᵏ and xᵏe^(−ax).
import { Node, Eq, Int, Env, num, add, mul, neg, frac, pow, fn, sqrt, sym, evaluate, replace, symbols } from './ast';
import { Checked, checked, isErr } from './moves';
import { newHints } from './simplify';
import { expandAll, polyOf } from './rewrite';
import { knownNumber } from './limits';
import { dependsOn } from './calculus';
import { target } from './symmetry';
import { fresh } from './terms';
import { toText } from './print';
import { tidy } from './small';

const one = () => 1;

/** ∫₀^∞ of something that swings forever: its waves (0 to π, π to 2π, …) summed, averaging the partial
 *  sums again and again so they settle */
function waves(f: (x: number) => number): number {
  const N = 24, S: number[] = [];
  let total = 0;
  for (let k = 0; k < N; k++) {
    const a = k * Math.PI, n = 200, h = Math.PI / n;
    for (let i = 0; i <= n; i++) { const x = a + i * h, y = x === 0 ? f(1e-9) : f(x); total += (y * h / 3) * (i === 0 || i === n ? 1 : i % 2 ? 4 : 2); }
    S.push(total);
  }
  let row = S.slice(4);
  while (row.length > 1) row = row.slice(1).map((y, i) => (y + row[i]) / 2);
  return row[0];
}

/** c·xᵃ(ln x)ᵏ·e^(−bx), each part read off; null when anything else is there */
function powerLogExp(f: Node, v: string): { c: Node[]; a: Node[]; k: number; b: Node | null } | null {
  const out = { c: [] as Node[], a: [] as Node[], k: 0, b: null as Node | null };
  const read = (n: Node, up: boolean): boolean => {
    if (!dependsOn(n, v)) { out.c.push(up ? fresh(n) : frac(num(1), fresh(n))); return true; }
    if (n.k === 'mul') return n.factors.every(x => read(x, up));
    if (n.k === 'neg') { out.c.push(num(-1)); return read(n.arg, up); }
    if (n.k === 'frac') return read(n.num, up) && read(n.den, !up);
    const [base, exp] = n.k === 'pow' ? [n.base, n.exp] : [n, num(1)];
    if (base.k === 'sym' && base.name === v && !dependsOn(exp, v)) { out.a.push(up ? fresh(exp) : neg(fresh(exp))); return true; }
    if (base.k === 'fn' && base.name === 'ln' && base.arg.k === 'sym' && up && exp.k === 'num' && Number.isInteger(exp.v) && exp.v > 0) { out.k += exp.v; return true; }
    if (base.k === 'sym' && base.name === 'e' && !out.b) {
      const b = tidy(frac(up ? neg(fresh(exp)) : fresh(exp), sym(v)));
      if (!dependsOn(b, v)) { out.b = b; return true; }
    }
    return false;
  };
  return read(f, true) ? out : null;
}

/** ∫₀¹ xᵃ(ln x)ᵏ dx = (−1)ᵏk!/(a + 1)ᵏ⁺¹ and ∫₀^∞ xᵏe^(−bx) dx = k!/bᵏ⁺¹: by parts k times, which
 *  with letters in the powers would need their signs at every step */
function byPartsAllTheWay(e: Eq, T: Int): Checked | null {
  const v = T.v, lo = evaluate(T.lo!, {}), hi = evaluate(T.hi!, {}), p = powerLogExp(T.arg, v);
  if (!p || lo !== 0) return null;
  const a = tidy(p.a.length ? (p.a.length > 1 ? add(p.a) : p.a[0]) : num(0)), fact = (k: number): number => (k < 2 ? 1 : k * fact(k - 1));
  let value: Node, name: string, needs: string;
  if (hi === 1 && p.k && !p.b) {
    if (p.k === 1 && !symbols(a).length) return null;
    const a1 = tidy(add([fresh(a), num(1)]));
    value = frac(num((-1) ** p.k * fact(p.k)), pow(a1, num(p.k + 1)));
    name = `∫ ${v}ᵃ ln(${v})${p.k > 1 ? `^${p.k}` : ''} from 0 to 1 is ${p.k % 2 ? '−' : ''}${p.k > 1 ? p.k + '!' : '1'}/(a + 1)^${p.k + 1}`;
    needs = `${toText(a)} > −1`;
  } else if (hi === Infinity && p.b && !p.k && a.k === 'num' && Number.isInteger(a.v) && a.v > 0) {
    if (a.v < 4 && !symbols(p.b).length) return null;
    value = frac(num(fact(a.v)), pow(p.b, num(a.v + 1)));
    name = `∫ ${v}ᵏe^(−a${v}) from 0 to ∞ is k!/a^(k + 1), k = ${a.v}`;
    needs = `${toText(p.b)} > 0`;
  } else return null;
  const whole = tidy(mul([...p.c, value])), letters = symbols(T).filter(w => w !== v && !'πe∞'.includes(w));
  const at = (x: number): Env => Object.fromEntries(letters.map((w, i) => [w, x + 0.4 * i]));
  const r = checked(e, { eq: replace(e, T.id, whole), label: `known integral: ${name}`, hints: newHints(), factor: one, select: null, rule: 'known integral', conditions: letters.length ? [needs] : [], check: () => [1, 2.3].map(x => [evaluate(T, at(x)), evaluate(whole, at(x))]) });
  return isErr(r) ? null : r;
}

/** ∫₀^∞ e^(−ax²) cos(bx) dx = √(π/a)/2 · e^(−b²/(4a)), with letters too; twice that from −∞ */
function gaussianWave(e: Eq, T: Int): Checked | null {
  const lo = evaluate(T.lo!, {}), v = T.v;
  if (evaluate(T.hi!, {}) !== Infinity || (lo !== 0 && lo !== -Infinity)) return null;
  let a: Node | null = null, b: Node | null = null, ok = true;
  const c: Node[] = [], over = (n: Node, k: number) => tidy(frac(fresh(n), pow(sym(v), num(k))));
  const read = (n: Node, up: boolean): void => {
    if (!dependsOn(n, v)) c.push(up ? fresh(n) : frac(num(1), fresh(n)));
    else if (n.k === 'mul') n.factors.forEach(x => read(x, up));
    else if (n.k === 'neg') { c.push(num(-1)); read(n.arg, up); }
    else if (n.k === 'frac') { read(n.num, up); read(n.den, !up); }
    else if (n.k === 'pow' && n.base.k === 'sym' && n.base.name === 'e' && !a) { a = over(up ? neg(fresh(n.exp)) : n.exp, 2); ok &&= !dependsOn(a, v); }
    else if (up && n.k === 'fn' && n.name === 'cos' && !b) { b = over(n.arg, 1); ok &&= !dependsOn(b, v); }
    else ok = false;
  };
  read(T.arg, true);
  if (!ok || !a || !b) return null;
  const A = a as Node, B = b as Node, letters = [...new Set([...symbols(A), ...symbols(B), ...c.flatMap(symbols)])].filter(w => !'πe'.includes(w));
  if (!letters.length && !(evaluate(A, {}) > 0)) return null;
  const value = mul([...c, sqrt(frac(sym('π'), A)), ...(lo === 0 ? [frac(num(1), num(2))] : []), pow(sym('e'), neg(frac(pow(fresh(B), num(2)), mul([num(4), fresh(A)]))))]);
  const at = (x: number): Env => Object.fromEntries(letters.map((w, i) => [w, x + 0.4 * i]));
  const r = checked(e, { eq: replace(e, T.id, tidy(value)), label: `known integral: ∫ e^(−a${v}²) cos(b${v}) is ${lo === 0 ? '½' : ''}√(π/a) e^(−b²/(4a))`, hints: newHints(), factor: one, select: null, rule: 'known integral', conditions: letters.length ? [`${toText(A)} > 0`] : [], check: () => [1, 1.7].map(x => [evaluate(T, at(x)), evaluate(value, at(x))]) });
  return isErr(r) ? null : r;
}

/** Definite integrals known by name, whose antiderivatives aren't ordinary functions. f is compared by
 *  value, so any way of writing it counts. */
export function knownIntegral(e: Eq, sel: string | null): Checked | null {
  const T = target(e, sel);
  if (!T || !T.lo || !T.hi) return null;
  const parts = byPartsAllTheWay(e, T);
  if (parts) return parts;
  const wave = gaussianWave(e, T);
  if (wave) return wave;
  if (symbols(T).some(s => s !== T.v && !'πe∞'.includes(s))) return null;
  const lo = evaluate(T.lo, {}), hi = evaluate(T.hi, {}), f = (x: number) => evaluate(T.arg, { [T.v]: x });
  const at = (x: number, y: number) => Math.abs(x - y) < 1e-9 * (1 + Math.abs(y));
  const like = (g: (x: number) => number, xs: number[]) => { const c = f(xs[0]) / g(xs[0]); return Number.isFinite(c) && c !== 0 && xs.every(x => at(f(x), c * g(x))) ? c : null; };
  const done = (value: Node, c: number, name: string, by?: number): Checked | null => {
    const k = Math.abs(c - 1) < 1e-9 ? null : knownNumber(c);
    if (!k && Math.abs(c - 1) >= 1e-9) return null;
    const r = checked(e, { eq: replace(e, T.id, k ? tidy(mul([k, value])) : value), label: `known integral: ${name}`, hints: newHints(), factor: one, select: null, rule: 'known integral', ...(by === undefined ? {} : { check: () => [[c * evaluate(value, {}), by]] as [number, number][] }) });
    return isErr(r) ? null : r;
  };
  const pi = () => sym('π'), v = T.v;
  if (at(lo, 0) && at(hi, Math.PI / 2)) for (const [g, name] of [[Math.sin, 'sin'], [Math.cos, 'cos']] as const) {
    const c = like(x => Math.log(g(x)), [0.3, 0.7, 1.1, 1.4]);
    if (c) return done(neg(frac(mul([pi(), fn('ln', num(2))]), num(2))), c, `∫ ln(${name} ${v}) from 0 to π/2 is −π ln(2)/2`);
  }
  // ∫₀^π ln(a + b cos x), and round the whole turn: a and b read off the ends
  const turns = Math.round(hi / Math.PI);
  if (at(lo, 0) && at(hi, turns * Math.PI) && (turns === 1 || turns === 2)) {
    const a = Math.exp(f(Math.PI / 2)), b = Math.exp(f(0)) - a;
    const A = knownNumber(a), B = Math.abs(b) > 1e-9 ? knownNumber(b) : null;
    if (A && B && a >= Math.abs(b) - 1e-12 && [0.4, 1, 2.2, 2.9].every(x => at(f(x), Math.log(a + b * Math.cos(x))))) {
      const root = tidy(sqrt(add([pow(fresh(A), num(2)), neg(pow(fresh(B), num(2)))]))), mean = knownNumber((a + Math.sqrt(Math.max(0, a * a - b * b))) / 2) ?? tidy(frac(add([A, root]), num(2)));
      return done(tidy(mul([num(turns), pi(), fn('ln', mean)])), 1, `∫ ln(a + b cos(${v})) from 0 to ${turns === 1 ? 'π' : '2π'} is ${turns === 1 ? 'π' : '2π'} ln((a + √(a² − b²))/2)`);
    }
  }
  // ∫₀¹ (x² − 1)/ln x: each xᵏ/ln x diverges, together they are Σ c·ln(k + 1)
  if (at(lo, 0) && at(hi, 1) && T.arg.k === 'frac') {
    const g = (x: number) => f(x) * Math.log(x), P = polyOf(expandAll(tidy(mul([fresh(T.arg), fn('ln', sym(v))])), newHints()));
    if (P && P.v === v && P.c.every(c => c.q === 1) && Math.abs(P.c.reduce((s, c) => s + c.p, 0)) === 0 && [0.2, 0.5, 0.8].every(x => at(g(x), P.c.reduceRight((s, c) => s * x + c.p, 0)))) {
      const ts = P.c.map((c, k) => ({ c: c.p, k })).filter(x => x.c && x.k).reverse().map(({ c, k }) => (c === 1 ? fn('ln', num(k + 1)) : c === -1 ? neg(fn('ln', num(k + 1))) : mul([num(c), fn('ln', num(k + 1))])));
      return done(ts.length === 1 ? ts[0] : add(ts), 1, `∫ (${v}ᵃ − ${v}ᵇ)/ln(${v}) from 0 to 1 is ln((a + 1)/(b + 1))`);
    }
  }
  if (hi === Infinity && (lo === 0 || lo === -Infinity)) {
    const a = Math.log(f(1) / f(2)) / 3, half = lo === 0;
    const A = a > 0 ? knownNumber(a) : null, c = A && like(x => Math.exp(-a * x * x), [0.4, 1, 1.7, 2.2]);
    if (A && c) { const root = tidy(sqrt(frac(pi(), A))); return done(half ? frac(root, num(2)) : root, c, `e^(−a${v}²) from ${half ? '0' : '−∞'} to ∞ is ${half ? '√(π/a)/2' : '√(π/a)'}`); }
    if (half) {
      const s = like(x => Math.sin(x) / x, [0.4, 1, 1.7, 2.2]);
      if (s) return done(frac(pi(), num(2)), s, `∫ sin(${v})/${v} from 0 to ∞ is π/2`, waves(f));
      for (const n of [3, 4, 5, 6, 8]) { const c = like(x => 1 / (1 + x ** n), [0.4, 1, 1.7, 2.2]); if (c) return done(tidy(frac(pi(), mul([num(n), fn('sin', frac(pi(), num(n)))]))), c, `∫ 1/(1 + ${v}ⁿ) from 0 to ∞ is (π/n)/sin(π/n), n = ${n}`); }
    }
  }
  return null;
}
