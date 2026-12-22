// A form written with ? where you don't know yet: x² + 6x as (x + ?)² − ? is 3 and 9. The shape is the
// idea, and it is yours; what has to stand in it for the two to be equal is only arithmetic. One ? may
// be anything (x³ − 1 as (x − 1)·?, undone step by step); several are numbers, found where the two
// sides agree everywhere, or written in the other letters (x² + bx as (x + ?)² − ?). Pure.
import { Node, add, children, cloneFresh as fresh, evaluate, findPath, eq as mkEq, frac, fn, mul, neg, num, pow, sqrt, sym, symbols, withChildren, CONSTS } from './ast';
import { parseExpr } from './parse';
import { divideOut } from './polytools';
import { coeffsIn, expandAll } from './rewrite';
import { newHints, simplify } from './simplify';
import { sampleIn } from './moves';
import { reduced } from './multipoly';
import { tidy } from './small';
import { toText } from './print';

export interface Filled { form: Node; values: Node[] }

/** the form with every ? filled in, so that it equals the target; or why not */
export function fillHoles(target: Node, text: string): Filled | { error: string } {
  const n = (text.match(/\?/g) ?? []).length, taken = new Set([...text, ...symbols(target)]);
  const names = [...'HKLMQRSTUVWABGFJOXYZ'].filter(l => !taken.has(l)).slice(0, n);
  if (names.length < n) return { error: 'That is more ? than can be found at once.' };
  let i = 0, form: Node;
  try { form = parseExpr(text.replace(/\?/g, () => `(${names[i++]})`)); } catch (err) { return { error: (err as Error).message }; }
  const found = numbers(target, form, names);
  const values = found.values ?? (n === 1 ? helps(target, form, names[0]) : null) ?? inLetters(target, form, names);
  if (!values) return { error: found.many ? 'More than one way to fill that in: give one of the ? a value.' : `Nothing in place of ? makes that ${toText(target)}.` };
  const at = new Map(names.map((h, k) => [h, values[k]]));
  const put = (m: Node): Node => (m.k === 'sym' && at.has(m.name) ? fresh(at.get(m.name)!) : withChildren(m, children(m).map(put)));
  return { form: put(form), values };
}

/* ---------- numbers ---------- */

/** every ? a number: where form − target is 0 at more places than there are ?, found by stepping downhill
 *  from a few starts. many: they aren't pinned down (x + ? + ?) */
function numbers(target: Node, form: Node, names: string[]): { values: Node[] | null; many?: boolean } {
  const vars = [...new Set([...symbols(target), ...symbols(form)])].filter(v => !names.includes(v) && !(v in CONSTS)), n = names.length;
  const spots = Array.from({ length: vars.length ? 4 * n + 14 : 1 }, (_, i) => Object.fromEntries(vars.map((v, j) => [v, sampleIn(v, i * 5 + j)])))
    .map(env => ({ env, want: evaluate(target, env) })).filter(s => Number.isFinite(s.want) && Math.abs(s.want) < 1e5);
  if (spots.length < Math.min(n, 1) || (vars.length && spots.length < n + 2)) return { values: null };
  const off = (h: number[]) => spots.map(({ env, want }) => (evaluate(form, { ...env, ...Object.fromEntries(names.map((s, k) => [s, h[k]])) }) - want) / (1 + Math.abs(want)));
  const size = (r: number[]) => { const seen = r.filter(Number.isFinite); return seen.length < Math.max(1, r.length * 0.4) ? Infinity : seen.reduce((s, x) => s + x * x, 0) / seen.length; };
  let many = false, x = 12345;
  const chance = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const starts = [names.map(() => 1), names.map((_, k) => 1 + k * 0.7), names.map(() => 0.1), names.map((_, k) => (k % 2 ? -1 : 1)), ...Array.from({ length: 14 }, () => names.map(() => (chance() - 0.35) * 8))];
  for (const s of starts) {
    let h = s, r = off(h), e = size(r), damp = 1e-2;
    for (let step = 0; step < 60 && e > 1e-26 && Number.isFinite(e); step++) {
      const J = h.map((v, k) => { const d = 1e-6 * (1 + Math.abs(v)), up = off(h.map((w, j) => (j === k ? w + d : w))), dn = off(h.map((w, j) => (j === k ? w - d : w))); return up.map((u, m) => (u - dn[m]) / (2 * d)); });
      const ok = r.map((v, m) => Number.isFinite(v) && J.every(c => Number.isFinite(c[m]))), dot = (a: number[], b: number[]) => a.reduce((q, v, m) => (ok[m] ? q + v * b[m] : q), 0);
      let moved = false;
      for (let tries = 0; tries < 8 && !moved; tries++, damp *= 6) {
        const go = linear(J.map((a, p) => J.map((b, q) => dot(a, b) * (p === q ? 1 + damp : 1) + (p === q ? 1e-14 : 0))), J.map(a => -dot(a, r)));
        if (!go) continue;
        const h2 = h.map((v, k) => v + go[k]), r2 = off(h2), e2 = size(r2);
        if (e2 < e) { h = h2; r = r2; e = e2; moved = true; damp /= 40; }
      }
      if (!moved) break;
    }
    if (!(e < 1e-18)) continue;
    // pinned down, or only one of many?
    const J = h.map((v, k) => { const d = 1e-5 * (1 + Math.abs(v)); return off(h.map((w, j) => (j === k ? w + d : w))).map((u, m) => (u - r[m]) / d); });
    const G = J.map(a => J.map(b => a.reduce((q, v, m) => (Number.isFinite(v) && Number.isFinite(b[m]) ? q + v * b[m] : q), 0)));
    if (volume(G) < 1e-9) { many = true; continue; }
    const values = h.map(exactNumber);
    if (values.every(v => v)) return { values: values as Node[] };
  }
  return { values: null, many };
}
/** a number that is plainly 3, −1/2, √2/2, 5√3 or π/4 written so; null when it is none of these */
export function exactNumber(x: number): Node | null {
  const near = (y: number, top: number): [number, number] | null => { for (let q = 1; q <= top; q++) { const p = Math.round(y * q); if (Math.abs(y - p / q) < 2e-9 * (1 + Math.abs(y)) && Math.abs(p) < 1e7) return [p, q]; } return null; };
  const sign = (n: Node) => (x < 0 ? neg(n) : n), a = Math.abs(x);
  const plain = near(x, 144);
  if (plain) return plain[1] === 1 ? num(plain[0]) : sign(frac(num(Math.abs(plain[0])), num(plain[1])));
  const turn = near(a / Math.PI, 36);
  if (turn && turn[0]) return sign(turn[1] === 1 ? (turn[0] === 1 ? sym('π') : mul([num(turn[0]), sym('π')])) : frac(turn[0] === 1 ? sym('π') : mul([num(turn[0]), sym('π')]), num(turn[1])));
  const sq = near(a * a, 100);
  if (!sq) return null;
  // √(p/q) = √(pq)/q, with the squares taken out
  let [out, under, over] = [1, sq[0] * sq[1], sq[1]];
  for (let k = 2; k * k <= under; k++) while (under % (k * k) === 0) { under /= k * k; out *= k; }
  for (let k = 2; k <= out; k++) while (out % k === 0 && over % k === 0) { out /= k; over /= k; }
  const top = out === 1 ? sqrt(num(under)) : mul([num(out), sqrt(num(under))]);
  return sign(over === 1 ? top : frac(top, num(over)));
}
function linear(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    const p = M.slice(c).reduce((best, r, i) => (Math.abs(r[c]) > Math.abs(M[best][c]) ? c + i : best), c);
    if (!(Math.abs(M[p][c]) > 1e-300)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
/** how far from flat the directions are (1: square to each other, 0: one is made of the others) */
function volume(G: number[][]): number {
  const n = G.length, d = G.map((r, i) => Math.sqrt(r[i]) || 0);
  if (d.some(v => v < 1e-9)) return 0;
  const M = G.map((r, i) => r.map((v, j) => v / (d[i] * d[j])));
  let det = 1;
  for (let c = 0; c < n; c++) { if (M[c][c] < 1e-12) return 0; det *= M[c][c]; for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k < n; k++) M[r][k] -= f * M[c][k]; } }
  return det;
}

/* ---------- anything ---------- */

/** the shortest way to write it: as it is, or multiplied out */
function neat(n: Node): Node {
  // (b/2)² as b²/4, (2a)² as 4a²
  const apart = (m0: Node): Node => {
    const m = withChildren(m0, children(m0).map(apart));
    if (m.k !== 'pow' || m.exp.k !== 'num' || !Number.isInteger(m.exp.v)) return m;
    const up = (b: Node) => apart(pow(b, fresh(m.exp)));
    return m.base.k === 'frac' ? frac(up(m.base.num), up(m.base.den)) : m.base.k === 'mul' ? mul(m.base.factors.map(up)) : m.base.k === 'num' && Math.abs(m.exp.v) < 9 && m.exp.v > 0 ? num(m.base.v ** m.exp.v) : m;
  };
  const plain = tidy(fresh(n)), out = tidy(simplify(expandAll(simplify(apart(fresh(n)), newHints()), newHints()), newHints())), whole = reduced(out);
  const len = (m: Node) => toText(m).replace(/\s/g, '').length;
  return [plain, ...(whole ? [tidy(whole)] : [])].reduce((a, b) => (len(b) < len(a) ? b : a), out);
}

const same = (a: Node, b: Node): boolean => {
  const vars = [...new Set([...symbols(a), ...symbols(b)])].filter(v => !(v in CONSTS));
  let seen = 0;
  for (let i = 0; i < 24 && seen < 8; i++) {
    const env = Object.fromEntries(vars.map((v, j) => [v, sampleIn(v, i * 3 + j)])), x = evaluate(a, env), y = evaluate(b, env);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (Math.abs(x - y) > 1e-7 * (1 + Math.abs(x) + Math.abs(y))) return false;
    seen++;
  }
  return seen > 0;
};
const put = (n: Node, name: string, v: Node): Node => (n.k === 'sym' && n.name === name ? fresh(v) : withChildren(n, children(n).map(c => put(c, name, v))));
/** a over b, divided out when it goes: (x³ − 1)/(x − 1) is x² + x + 1 */
function over(a: Node, b: Node): Node {
  const plain = neat(frac(a, b));
  if (a.k === 'add') { const q = divideOut(a, b); if (!('error' in q) && q.k === 'mul' && q.factors.length === 2) { const r = tidy(q.factors[1]); if (toText(r).length <= toText(plain).length) return r; } }
  return plain;
}

/** the one ?, whatever it is: everything around it undone, from the outside in */
function undo(target: Node, form: Node, name: string): Node[] | null {
  const E = mkEq(form, num(0));
  let hole: string | null = null, twice = false;
  const look = (n: Node) => { if (n.k === 'sym' && n.name === name) { twice = !!hole; hole = n.id; } children(n).forEach(look); };
  look(form);
  if (!hole || twice) return null;
  const path = findPath(E, hole)!.filter(n => n.k !== 'eq');
  let is: Node = fresh(target);
  for (let i = 0; i + 1 < path.length; i++) {
    const n = path[i], c = path[i + 1], rest = (ns: Node[]) => ns.filter(m => m !== c).map(m => fresh(m));
    if (n.k === 'add') is = neat(add([...(is.k === 'add' ? is.terms : [is]), ...rest(n.terms).map(t => neg(t))]));
    else if (n.k === 'mul') { const o = rest(n.factors); is = over(is, o.length === 1 ? o[0] : mul(o)); }
    else if (n.k === 'neg') is = tidy(neg(is));
    else if (n.k === 'frac') is = c === n.num ? neat(mul([is, fresh(n.den)])) : over(n.num, is);
    else if (n.k === 'sqrt') is = tidy(pow(is, num(2)));
    else if (n.k === 'pow' && c === n.base) is = tidy(n.exp.k === 'num' && n.exp.v === 2 ? sqrt(is) : pow(is, frac(num(1), fresh(n.exp))));
    else if (n.k === 'pow') is = tidy(frac(fn('ln', is), fn('ln', fresh(n.base))));
    else if (n.k === 'fn' && n.name === 'ln') is = pow(sym('e'), is);
    else return null;
  }
  // √(x² + 1) − x does stand in for ? in (x + ?)², and says nothing: a root or a log of a letter only
  // where the target has one
  const deep = (n: Node): boolean => ((n.k === 'sqrt' || (n.k === 'fn' && n.name === 'ln') || (n.k === 'pow' && n.exp.k !== 'num')) && symbols(n).some(v => !(v in CONSTS))) || children(n).some(deep);
  return (!deep(is) || deep(target)) && same(put(form, name, is), target) ? [is] : null;
}

/** the lone ? of the form. x² + 6x as (x + ?) would be x² + 5x, which is no help: what is added has to be
 *  less than the whole */
function helps(target: Node, form: Node, name: string): Node[] | null {
  const is = undo(target, form, name), len = (n: Node) => toText(n).replace(/\s/g, '').length;
  const added = (n: Node): boolean => (n.k === 'add' && n.terms.some(t => (t.k === 'neg' ? t.arg : t).k === 'sym' && symbols(t)[0] === name)) || children(n).some(added);
  return is && added(form) && len(is[0]) >= len(target) ? null : is;
}

/** each ? in the other letters: both sides in powers of one letter, power by power */
function inLetters(target: Node, form: Node, names: string[]): Node[] | null {
  const vars = symbols(target).filter(v => !(v in CONSTS)).sort((a, b) => Number(/[x-z]/.test(b)) - Number(/[x-z]/.test(a)));
  for (const v of vars) {
    const F = coeffsIn(form, v), T = coeffsIn(target, v);
    if (!F || !T) continue;
    const got = new Map<string, Node>(), fill = (n: Node) => [...got].reduce((m, [h, w]) => put(m, h, w), n);
    let todo = Array.from({ length: Math.max(F.length, T.length) }, (_, k) => [F[k] ?? num(0), T[k] ?? num(0)] as [Node, Node]);
    for (let round = 0; round <= names.length; round++) todo = todo.filter(([f, t]) => {
      const now = fill(f), left = symbols(now).filter(s => names.includes(s));
      if (left.length !== 1) return left.length > 1;
      const w = undo(t, now, left[0]);
      if (w) got.set(left[0], w[0]);
      return !w;
    });
    if (names.every(h => got.has(h))) { const values = names.map(h => got.get(h)!); if (same(fill(form), target)) return values; }
  }
  return null;
}
