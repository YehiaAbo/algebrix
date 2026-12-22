// An expression put into itself. Pure. √(2 + √(2 + √(2 + x))) is f(f(f(x))) for f(x) = √(2 + x), and for
// an f that only goes up, f(f(f(x))) = x exactly where f(x) = x: if f(x) > x then f(f(x)) > f(x) > x, and
// so on up. x^(x³) = 3 hides the same kind of thing: cubed, it is u^u = 3³ with u = x³.
import { Node, Eq, num, pow, eq, evaluate, key, walk, symbols } from './ast';
import { fresh } from './terms';
import { simplify, newHints } from './simplify';
import { substitute } from './calculus';
import { toText } from './print';
import { Checked, checked, isErr } from './moves';

const has = (n: Node, v: string) => symbols(n).includes(v);
const tidy = (n: Node) => simplify(n, newHints());
const isLetter = (n: Node, v: string) => n.k === 'sym' && n.name === v;

/** f with n = f(f(…f(v))), two deep or more: the smallest piece around v that n is made of */
export function iterateOf(n: Node, v: string): { f: Node; times: number } | null {
  const inside: Node[] = [];
  walk(n, m => { if (m !== n && has(m, v) && !isLetter(m, v)) inside.push(m); });
  for (const f of inside.sort((a, b) => toText(a).length - toText(b).length)) {
    let cur = fresh(f), times = 1;
    while (times < 12 && toText(cur).length < toText(n).length) { cur = tidy(substitute(fresh(f), v, cur)); times++; }
    if (times > 1 && key(cur) === key(tidy(fresh(n)))) return { f, times };
  }
  return null;
}

/** f(f(f(x))) = x with f going up: f(x) = x */
export function iterated(e: Eq, v: string): Checked | null {
  const side = isLetter(e.rhs, v) ? e.lhs : isLetter(e.lhs, v) ? e.rhs : null, it = side && iterateOf(side, v);
  if (!it) return null;
  const at = (x: number) => evaluate(it.f, { [v]: x });
  // up all the way, wherever it has a value
  const ys = Array.from({ length: 400 }, (_, i) => at(-20 + i / 10)).filter(Number.isFinite);
  if (ys.length < 20 || !ys.every((y, i) => !i || y > ys[i - 1])) return null;
  const next = eq(fresh(it.f), isLetter(e.rhs, v) ? fresh(e.rhs) : fresh(e.lhs)), F = side!;
  // f(x) − x and f(f(f(x))) − x have the same sign everywhere
  const r = checked(e, {
    eq: next, label: `f(${v}) = ${toText(it.f)} only goes up, so ${'f('.repeat(it.times)}${v}${')'.repeat(it.times)} = ${v} only where f(${v}) = ${v}`, hints: newHints(), factor: () => 1, select: null, rule: 'an increasing function',
    check: env => [[Math.sign(evaluate(F, env) - env[v]), Math.sign(at(env[v]) - env[v])]],
  });
  return isErr(r) ? null : r;
}

/** x^(xⁿ) = c: to the power n it is u^u = cⁿ with u = xⁿ, and u^u = kᵏ > 1 only at u = k */
export function selfPower(e: Eq, v: string): Checked | null {
  const S = e.lhs, x = S.k === 'pow' && isLetter(S.base, v) ? S : null, n = !x ? null : isLetter(x.exp, v) ? 1 : x.exp.k === 'pow' && isLetter(x.exp.base, v) && !has(x.exp.exp, v) ? evaluate(x.exp.exp, {}) : null;
  const c = has(e.rhs, v) ? NaN : evaluate(e.rhs, {});
  if (!x || !n || n < 0 || !(c > 1)) return null;
  const k = Array.from({ length: 12 }, (_, i) => i + 2).find(i => Math.abs(i * Math.log(i) - n * Math.log(c)) < 1e-10);
  if (!k) return null;
  const u = n === 1 ? v : toText(x.exp), pows = (b: string) => `(${b})^(${b})`;
  const r = checked(e, {
    eq: eq(fresh(x.exp), num(k)), label: n === 1 ? `${v}^${v} = ${k}^${k}` : `to the power ${n}: ${pows(u)} = ${toText(tidy(pow(fresh(e.rhs), num(n))))} = ${k}^${k}`, hints: newHints(), factor: () => 1, select: null, rule: 'u^u = k^k only at u = k',
    check: env => (env[v] > 0 ? [[Math.sign(evaluate(S, env) - c), Math.sign(evaluate(x.exp, env) - k)]] : []),
  });
  return isErr(r) ? null : r;
}
