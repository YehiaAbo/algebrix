// A form written with ? where you don't know yet: x² + 6x as (x + ?)² − ? is 3 and 9. The shape is the
// idea, and it is yours; what has to stand in it for the two to be equal is only arithmetic. One ? may
// be anything (x³ − 1 as (x − 1)·?, undone step by step); several are numbers, found where the two
// sides agree everywhere, or written in the other letters (x² + bx as (x + ?)² − ?). A letter that
// stands nowhere in the line is an unknown too, the same each time it is written, as books do it:
// A/(x − 1) + B/(x + 1), (x + a)² + b. A whole line in a form is holeline.ts. Pure.
import { EVAL, Env, LETS, Node, add, children, cloneFresh as fresh, evaluate, findPath, eq as mkEq, frac, fn, int, isMatrix, isVector, mul, neg, num, pow, sqrt, sym, symbols, walk, withChildren, CONSTS } from './ast';
import { counts, derivative } from './calculus';
import { compile } from './compile';
import { parseExpr } from './parse';
import { divideOut } from './polytools';
import { coeffsIn, expandAll } from './rewrite';
import { byPythagoras, opened } from './opened';
import { newHints, simplify } from './simplify';
import { sampleIn } from './moves';
import { reduced } from './multipoly';
import { tidy } from './small';
import { toText } from './print';

export interface Filled {
  form: Node;
  /** what each unknown is, in the order they were written, and its own letter where it had one */
  values: Node[]; names: (string | null)[];
  /** the pieces that were put in, as they stand in the form */
  put: string[];
  /** true, but it says little (x² + 6x as x + (x² + 5x)): not worth showing before it is asked for */
  dull?: boolean;
}

/** the unknowns of a form: each ? a letter of its own, and every letter that is new here */
export interface Unknowns { text: string; names: string[]; shown: (string | null)[] }
export function unknownsIn(text: string, here: string[], read: (t: string) => string[]): Unknowns | { error: string } {
  const n = (text.match(/\?/g) ?? []).length, taken = new Set([...text, ...here]);
  const own = [...'HKLMQRSTUVWABGFJOXYZ'].filter(l => !taken.has(l)).slice(0, n);
  if (own.length < n) return { error: 'That is more ? than can be found at once.' };
  let i = 0;
  const said = text.replace(/\?/g, () => `(${own[i++]})`), written = read(said);
  const letters = written.filter(l => !own.includes(l) && !here.includes(l) && !(l in CONSTS) && !LETS.has(l) && /^[A-Za-z]$/.test(l));
  return { text: said, names: [...own, ...letters], shown: [...own.map(() => null), ...letters] };
}

/** the form with every unknown filled in, so that it equals the target; or why not. here: the letters of the
 *  line it stands in, which are no unknowns */
export function fillHoles(target: Node, text: string, here = symbols(target), starts = 18): Filled | { error: string } {
  let form: Node, U: Unknowns | { error: string };
  try { U = unknownsIn(text, here, t => symbols(parseExpr(t))); if ('error' in U) return U; form = parseExpr(U.text); } catch (err) { return { error: (err as Error).message }; }
  // the C at the end of an integral is not looked for
  const at = asked(U, target), names = at.map(i => U.names[i]), shown = at.map(i => U.shown[i]);
  if (!names.length) return { error: 'There is no ? in that.' };
  if (form.k === 'sym' && names.includes(form.name)) return { error: 'Write some of the form around the ?.' };
  // an integral with no ends is known by its derivative: ∫ x eˣ dx as (?x + ?)eˣ
  const [T, F] = byDerivative(target, form) ?? [target, form];
  const v = T === target ? null : endless(target), found = numbers(gapOf(T, F, names), names, 0, starts), one = found.values || names.length > 1 ? null : undo(T, F, names[0]);
  // (what is found from the derivatives is a number to the letter of the integral)
  const plain = (vs: Node[] | null) => (v && vs?.some(x => symbols(x).includes(v)) ? null : vs);
  const values = found.values ?? plain(one) ?? byEntries(T, F, names) ?? plain(inLetters(T, F, names)) ?? (v ? leftOver(T, form, names, v) : null);
  if (!values) return { error: found.many || open(T, F, names) ? 'More than one way to fill that in: give one of the ? a value.' : `Nothing in place of ? makes that ${toText(target)}.` };
  const { is, put } = settled(form, names, values);
  return { form: is, put, values, names: shown, dull: !!one && says(target, form, names[0], one[0]) };
}

/** two that could be anything (? + ?, ?/?): with the others settled at will, the last one still goes */
const open = (target: Node, form: Node, names: string[]) => names.length > 1 && symbols(form).every(v => names.includes(v)) && !!undo(target, names.slice(1).reduce((f, h, k) => put(f, h, num(k + 2)), form), names[0]);

/** a vector written out, each unknown in an entry of its own: ⟨2 cos t, 2 sin t⟩ as 2⟨?, ?⟩ */
function byEntries(target: Node, form: Node, names: string[]): Node[] | null {
  const entries = (n: Node): Node[] | null => {
    if (n.k === 'vec') return n.items;
    const i = n.k === 'mul' ? n.factors.findIndex(f => f.k === 'vec') : -1;
    if (n.k !== 'mul' || i < 0) return n.k === 'neg' ? entries(n.arg)?.map(x => neg(x)) ?? null : null;
    const rest = n.factors.filter((_, j) => j !== i);
    return (n.factors[i] as Node & { k: 'vec' }).items.map(x => mul([...rest.map(f => fresh(f)), x]));
  };
  const T = entries(target), F = entries(form);
  if (!T || !F || T.length !== F.length) return null;
  const got = names.map(h => { const at = F.map((f, i) => i).filter(i => symbols(F[i]).includes(h)); return at.length === 1 && names.filter(w => symbols(F[at[0]]).includes(w)).length === 1 ? undo(T[at[0]], F[at[0]], h)?.[0] ?? null : null; });
  return got.every(v => v) ? got as Node[] : null;
}

const asked = (U: Unknowns, target: Node) => { const free = endless(target); return U.names.map((_, i) => i).filter(i => !(free && U.shown[i] === 'C')); };
/** the letter of an integral in it that has no ends */
function endless(n: Node): string | null {
  return n.k === 'int' && !n.lo ? n.v : children(n).reduce<string | null>((v, c) => v ?? endless(c), null);
}
function byDerivative(target: Node, form: Node): [Node, Node] | null {
  const v = endless(target);
  if (!v) return null;
  const a = derivative(target, v), b = derivative(form, v);
  return a && b ? [a, b] : null;
}

/** a ? added to part of an integral is the integral of what is left: ∫ x eˣ dx as x eˣ + ? is − ∫ eˣ dx (slope: of the whole) */
function leftOver(slope: Node, form: Node, names: string[], v: string): Node[] | null {
  const at = form.k === 'add' ? form.terms.findIndex(t => { const s = t.k === 'neg' ? t.arg : t; return s.k === 'sym' && names.includes(s.name); }) : -1;
  if (form.k !== 'add' || at < 0 || names.length > 1) return null;
  const mine = derivative(add([...form.terms.filter((_, i) => i !== at), num(0)]), v);
  if (!mine) return null;
  const left = neat(add([...(slope.k === 'add' ? slope.terms.map(t => fresh(t)) : [fresh(slope)]), neg(mine)]));
  if (left.k === 'num' && left.v === 0) return [sym('C')];
  // (a minus stands in front of the ∫, and two make a plus)
  const turned = tidy(neg(fresh(left))), minus = long(turned) < long(left), is = int(v, minus ? turned : left);
  return [minus === (form.terms[at].k === 'neg') ? is : neg(is)];
}

/** the values put in the way a hand writes them: − −5 as + 5, + −3x as − 3x, 1x as x, 0x left out */
export function settled(form: Node, names: string[], values: Node[]): { is: Node; put: string[] } {
  const mark: string[] = [], at = new Map(names.map((h, k) => [h, values[k]])), is = (n: Node, v: number) => n.k === 'num' && n.v === v;
  /** the same without its minus, when it has one in front */
  const plus = (n: Node): Node | null => {
    if (n.k === 'neg') return n.arg;
    if (n.k === 'num' && n.v < 0) return { ...n, v: -n.v };
    if (n.k === 'frac') { const t = plus(n.num); return t && { ...n, num: t }; }
    if (n.k === 'mul') { const i = n.factors.findIndex(f => plus(f)); if (i < 0) return null; return times(n, n.factors.map((f, j) => (j === i ? plus(f)! : f))); }
    return null;
  };
  const times = (n: Node & { k: 'mul' }, fs: Node[]): Node => { const kept = fs.filter(f => !is(f, 1)); return kept.length === 1 ? kept[0] : kept.length ? { ...n, factors: kept } : num(1); };
  const put = (n: Node): Node => {
    if (n.k === 'sym' && at.has(n.name)) { const v = fresh(at.get(n.name)!); walk(v, m => { mark.push(m.id); }); return v; }
    const kids = children(n), now = kids.map(put);
    if (now.every((c, i) => c === kids[i])) return n;
    const m = withChildren(n, now);
    if (m.k === 'neg') return is(m.arg, 0) ? num(0) : plus(m.arg) ?? m;
    if (m.k === 'mul') {
      if (m.factors.some(f => is(f, 0))) return num(0);
      const t = times(m, m.factors), minus = t.k === 'mul' && !(t.factors[0].k === 'num') ? plus(t) : null;
      return minus ? neg(minus) : t;
    }
    if (m.k === 'add') {
      const ts = m.terms.map(t => { const p = plus(t); return t.k === 'neg' ? (plus(t.arg) ?? t) : p ? neg(p) : t; }).filter(t => !is(t, 0));
      return ts.length > 1 ? { ...m, terms: ts } : ts[0] ?? num(0);
    }
    if (m.k === 'frac') return is(m.den, 1) ? m.num : is(m.num, 0) ? num(0) : m;
    if (m.k === 'pow') return is(m.exp, 1) ? m.base : m;
    return m;
  };
  return { is: put(form), put: mark };
}

/* ---------- numbers ---------- */

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));

/** how far a form is from what it should be, at a number of places, for given values of the unknowns */
export type Gap = { off: (h: number[]) => number[]; enough: boolean };

/** one entry of a vector or a matrix */
function entryOf(n: Node, env: Env, i: number): number { const was = EVAL.entry; EVAL.entry = i; try { return evaluate(n, env); } finally { EVAL.entry = was; } }
/** how many entries both have; 0 when the form is not the same kind of thing */
function partsOf(target: Node, form: Node): number {
  if (isMatrix(target) !== isMatrix(form) || isVector(target) !== isVector(form)) return 0;
  const env = Object.fromEntries([...new Set([...symbols(target), ...symbols(form)])].map((v, j) => [v, sampleIn(v, j)])), count = (n: Node) => { let k = 0; while (k < 36 && !Number.isNaN(entryOf(n, env, k))) k++; return k; };
  const a = count(target);
  return a === count(form) ? a : 0;
}

/** form − target at places all over */
export function gapOf(target: Node, form: Node, names: string[]): Gap {
  const vars = [...new Set([...symbols(target), ...symbols(form)])].filter(v => !names.includes(v) && !(v in CONSTS)), n = names.length, whole = counts([target, form]);
  const spots = Array.from({ length: vars.length ? 4 * n + 14 : 1 }, (_, i) => Object.fromEntries(vars.map((v, j) => [v, whole.has(v) ? 1 + ((i * (j + 1) + j) % 11) : sampleIn(v, i * 5 + j)])))
    .map(env => ({ env, want: evaluate(target, env) })).filter(s => Number.isFinite(s.want) && Math.abs(s.want) < 1e5);
  const parts = isMatrix(target) || isVector(target) ? partsOf(target, form) : 0;
  if (parts) return { enough: spots.length > 0, off: h => spots.flatMap(({ env }) => { const all = { ...env, ...Object.fromEntries(names.map((s, k) => [s, h[k]])) }; return Array.from({ length: parts }, (_, i) => entryOf(form, all, i) - entryOf(target, env, i)); }) };
  // (worked out thousands of times while it is looked for, so the tree is walked once)
  const f = compile(form, [...vars, ...names]), places = spots.map(({ env, want }) => ({ xs: vars.map(v => env[v]), want, size: 1 + Math.abs(want) }));
  return {
    enough: spots.length >= Math.min(n, 1) && !(vars.length && spots.length < n + 2),
    off: h => places.map(({ xs, want, size }) => (f(...xs, ...h) - want) / size),
  };
}

/** every unknown a number: where the gap is 0 at more places than there are unknowns, found by stepping
 *  downhill from a few starts. many: they aren't pinned down (x + ? + ?). loose: how many of the last ones are
 *  only helpers (how many times the other line this one is), so they needn't be plain numbers */
export function numbers({ off, enough }: Gap, names: string[], loose = 0, starts0 = 18): { values: Node[] | null; many?: boolean } {
  if (!enough) return { values: null };
  const n = names.length, asked = n - loose;
  const size = (r: number[]) => { const seen = r.filter(Number.isFinite); return seen.length < Math.max(1, r.length * 0.4) ? Infinity : seen.reduce((s, x) => s + x * x, 0) / seen.length; };
  let x = 12345;
  const chance = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const starts = [names.map(() => 1), names.map((_, k) => 1 + k * 0.7), names.map(() => 0.1), names.map((_, k) => (k % 2 ? -1 : 1)), ...Array.from({ length: 14 }, () => names.map(() => (chance() - 0.35) * 8))].slice(0, starts0);
  let ended = 0;
  /** downhill from s, the unknowns in held left as they are; null: no way down to 0 */
  const down = (s: number[], held: Set<number>): number[] | null => {
    let h = s, r = off(h), e = size(r), damp = 1e-2, slow = 0;
    for (let step = 0; step < 40 && e > 1e-26 && Number.isFinite(e); step++) {
      const J = slopes(h, held, 1e-6), ok = r.map((v, m) => Number.isFinite(v) && J.every(c => Number.isFinite(c[m]))), dot = (a: number[], b: number[]) => a.reduce((q, v, m) => (ok[m] ? q + v * b[m] : q), 0);
      let moved = false;
      for (let tries = 0; tries < 8 && !moved; tries++, damp *= 6) {
        const go = linear(J.map((a, p) => J.map((b, q) => dot(a, b) * (p === q ? 1 + damp : 1) + (p === q ? 1e-14 : 0))), J.map(a => -dot(a, r)));
        if (!go) continue;
        const h2 = h.map((v, k) => (held.has(k) ? v : v + go[k])), r2 = off(h2), e2 = size(r2);
        if (e2 < e) { slow = e2 > e * 0.98 ? slow + 1 : 0; h = h2; r = r2; e = e2; moved = true; damp /= 40; }
      }
      if (!moved || slow > 5) break;
    }
    ended = e;
    return e < 1e-18 ? h : null;
  };
  const slopes = (h: number[], held: Set<number>, by: number) => h.map((v, k) => {
    if (held.has(k)) return off(h).map(() => 0);
    const d = by * (1 + Math.abs(v)), up = off(h.map((w, j) => (j === k ? w + d : w))), dn = off(h.map((w, j) => (j === k ? w - d : w)));
    return up.map((u, m) => (u - dn[m]) / (2 * d));
  });
  /** is that the only one near it, or one of many? */
  const pinned = (h: number[], held: Set<number>) => {
    const J = slopes(h, held, 1e-5).filter((_, k) => !held.has(k));
    return volume(J.map(a => J.map(b => a.reduce((q, v, m) => (Number.isFinite(v) && Number.isFinite(b[m]) ? q + v * b[m] : q), 0)))) >= 1e-9;
  };
  const read = (h: number[]) => { const vs = h.map((v, k) => (k < asked ? exactNumber(v) : num(1))); return vs.every(v => v) ? (vs as Node[]).slice(0, asked) : null; };
  const none = new Set<number>();
  let family: number[] | null = null, stuck: number[] = [];
  for (const s of starts) {
    const h = down(s, none);
    // (three ways down that end equally far from it: it does not go)
    if (!h) { stuck.push(ended); if (!family && stuck.filter(e => Math.abs(e - ended) < 1e-6 * ended).length > 2) break; continue; }
    if (!pinned(h, none)) { family ??= h; continue; }
    // the times the other line this one is can't be none
    if (h.slice(asked).some(k => Math.abs(k) < 1e-7)) continue;
    // of those that do as well: no minus where a plus would do (a² = 9), and in order (x − 1)(x − 2)(x − 3)
    const as = (g: number[]) => size(off(g)) < 1e-16, up = h.map((v, k) => (v < 0 && k < asked && as(h.map((w, j) => (j === k ? -w : w))) ? -v : v)), good = as(up) ? up : h;
    const inOrder = [...good.slice(0, asked).sort((a, b) => a - b), ...good.slice(asked)], values = read(as(inOrder) ? inOrder : good);
    if (values) return { values };
  }
  if (!family) return { values: null };
  // many do: the one in whole numbers, taken out as far as it goes ((2x + 1)(3x + 1), 12(x + 2)); when any
  // whole number would do, nothing is pinned down and it is yours to say
  const whole = (v: number) => Math.abs(v - Math.round(v)) < 1e-7, until = performance.now() + 220;
  const best: { h: number[]; cost: number }[] = [];
  let every = 0, tried = 0;
  const pin = (h0: number[], held: Set<number>, k: number, pins: number[]) => {
    for (const v of pins) {
      if (performance.now() > until || (v < 0 && best.length)) return;
      const now = new Set(held).add(k), h = down(h0.map((w, j) => (j === k ? v : w)), now) ?? down(names.map((_, j) => (held.has(j) ? h0[j] : j === k ? v : 1)), now);
      if (!k) tried++;
      if (!h) continue;
      const mine = h.slice(0, asked);
      if (now.size < asked && !pinned(h, now)) { if (!k) pin(h, now, 1, [1, 2, 3, 4]); continue; }
      if (!mine.every(whole) || mine.every(w => Math.abs(w) < 1e-7)) continue;
      if (!k) every++;
      best.push({ h, cost: mine.reduce((s, w) => s + Math.log(Math.abs(Math.round(w)) || 1) + (w < -1e-7 ? 0.4 : 0) + Math.abs(w) / 1e4, 0) });
    }
  };
  pin(family, none, 0, [1, 2, 3, 5, 7]);
  if (every === tried) return { values: null, many: true };
  const least = () => best.reduce((a, b) => (b.cost < a.cost ? b : a)).h;
  if (best.length) { const [a, ...rest] = least().slice(0, asked).map(Math.round), g = rest.reduce(gcd, 0); if (g > 1) pin(family, none, 0, [a * g]); }
  else pin(family, none, 0, [4, 6, 8, 9, 10, 12, -1, -2, -3]);
  if (!best.length) return { values: null, many: true };
  return { values: read(least().map((v, k) => (k < asked ? Math.round(v) : v))) };
}
/** a number that is plainly 3, −1/2, √2/2, 5√3, π/4, 1 + √2, ln 8 or arctan(4/3) written so; null when it is none of these */
export function exactNumber(x: number): Node | null {
  const near = (y: number, top: number): [number, number] | null => { for (let q = 1; q <= top; q++) { const p = Math.round(y * q); if (Math.abs(y - p / q) < 2e-9 * (1 + Math.abs(y)) && Math.abs(p) < 1e7) return [p, q]; } return null; };
  const sign = (n: Node) => (x < 0 ? neg(n) : n), a = Math.abs(x);
  const plain = near(x, 144);
  if (plain) return plain[1] === 1 ? num(plain[0]) : sign(frac(num(Math.abs(plain[0])), num(plain[1])));
  const turn = near(a / Math.PI, 36);
  if (turn && turn[0]) return sign(turn[1] === 1 ? (turn[0] === 1 ? sym('π') : mul([num(turn[0]), sym('π')])) : frac(turn[0] === 1 ? sym('π') : mul([num(turn[0]), sym('π')]), num(turn[1])));
  const sq = near(a * a, 100);
  if (!sq) return surd(x) ?? undone(x);
  // √(p/q) = √(pq)/q, with the squares taken out
  let [out, under, over] = [1, sq[0] * sq[1], sq[1]];
  for (let k = 2; k * k <= under; k++) while (under % (k * k) === 0) { under /= k * k; out *= k; }
  for (let k = 2; k <= out; k++) while (out % k === 0 && over % k === 0) { out /= k; over /= k; }
  const top = out === 1 ? sqrt(num(under)) : mul([num(out), sqrt(num(under))]);
  return sign(over === 1 ? top : frac(top, num(over)));
}
/** (−b ± √d)/2a, for small whole a, b, c: 1 + √2, (3 − √5)/2 */
function surd(x: number): Node | null {
  if (Math.abs(x) > 1e3) return null;
  for (let a = 1; a <= 12; a++) for (let b = -60; b <= 60; b++) {
    const c = -(a * x * x + b * x), C = Math.round(c), d = b * b - 4 * a * C;
    if (!b || Math.abs(C) > 400 || d <= 0 || Math.abs(c - C) > 1e-9 * (1 + a * x * x + Math.abs(b * x))) continue;
    let out = 1, under = d, down = 2 * a, first = -b;
    for (let k = 2; k * k <= under; k++) while (under % (k * k) === 0) { under /= k * k; out *= k; }
    if (under === 1) return null;
    const plus = 2 * a * x + b > 0;
    for (let k = 2; k <= down; k++) while (out % k === 0 && first % k === 0 && down % k === 0) { out /= k; first /= k; down /= k; }
    const root = out === 1 ? sqrt(num(under)) : mul([num(out), sqrt(num(under))]), top = first < 0 && plus ? add([root, num(first)]) : add([num(first), plus ? root : neg(root)]);
    return down === 1 ? top : frac(top, num(down));
  }
  return null;
}
/** ln 8, ln(3)/2, arctan(4/3) */
function undone(x: number): Node | null {
  const near = (y: number, top: number): Node | null => { for (let q = 1; q <= top; q++) { const p = Math.round(y * q); if (p && Math.abs(y * q - p) < 1e-9 * (1 + Math.abs(y * q)) && Math.abs(p) < 2000) return q === 1 ? num(p) : frac(num(p), num(q)); } return null; };
  const a = Math.abs(x), sign = (n: Node) => (x < 0 ? neg(n) : n);
  for (let k = 1; k <= 4; k++) { const n = a * k < 8 ? near(Math.exp(a * k), 12) : null; if (n) return sign(k === 1 ? fn('ln', n) : frac(fn('ln', n), num(k))); }
  if (a < Math.PI / 2) { const n = near(Math.tan(a), 40); if (n) return sign(fn('atan', n)); }
  if (a > Math.PI / 2 && a < Math.PI) { const n = near(Math.tan(Math.PI - a), 40); if (n) return sign(add([sym('π'), neg(fn('atan', n))])); }
  return null;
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

/** the shortest way to write it: as it is, multiplied out, or with its logs and angles opened */
export function neat(n: Node): Node {
  const is = shortest(n), wide = opened(is);
  if (toText(wide) === toText(is) && is.k !== 'add') return is;
  const open = byPythagoras(shortest(wide));
  return plusFirst(long(open) < long(is) ? open : is);
}
/** −c + b²/(4a) as b²/(4a) − c */
function plusFirst(n: Node): Node {
  const down = (t: Node) => t.k === 'neg' || (t.k === 'num' && t.v < 0), at = n.k === 'add' && down(n.terms[0]) ? n.terms.findIndex(t => !down(t)) : -1;
  return n.k === 'add' && at > 0 ? { ...n, terms: [n.terms[at], ...n.terms.filter((_, i) => i !== at)] } : n;
}
const long = (m: Node) => toText(m).replace(/\s/g, '').length;
function shortest(n: Node): Node {
  // (b/2)² as b²/4, (2a)² as 4a²
  const apart = (m0: Node): Node => {
    const m = withChildren(m0, children(m0).map(apart));
    if (m.k !== 'pow' || m.exp.k !== 'num' || !Number.isInteger(m.exp.v)) return m;
    const up = (b: Node) => apart(pow(b, fresh(m.exp)));
    return m.base.k === 'frac' ? frac(up(m.base.num), up(m.base.den)) : m.base.k === 'mul' ? mul(m.base.factors.map(up)) : m.base.k === 'num' && Math.abs(m.exp.v) < 9 && m.exp.v > 0 ? num(m.base.v ** m.exp.v) : m;
  };
  const plain = tidy(fresh(n)), out = tidy(simplify(expandAll(simplify(apart(fresh(n)), newHints()), newHints()), newHints())), whole = reduced(out);
  return [plain, ...(whole ? [tidy(whole)] : [])].reduce((a, b) => (long(b) < long(a) ? b : a), out);
}

const same = (a: Node, b: Node): boolean => {
  const vars = [...new Set([...symbols(a), ...symbols(b)])].filter(v => !(v in CONSTS)), whole = counts([a, b]);
  let seen = 0;
  for (let i = 0; i < 24 && seen < 8; i++) {
    const env = Object.fromEntries(vars.map((v, j) => [v, whole.has(v) ? 1 + ((i * (j + 1) + j) % 9) : sampleIn(v, i * 3 + j)])), x = evaluate(a, env), y = evaluate(b, env);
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

/** ln of it: the power of a power comes down in front (ln xˣ is x ln x) */
const logOf = (n: Node): Node => (n.k === 'pow' ? (n.base.k === 'sym' && n.base.name === 'e' ? n.exp : mul([n.exp, fn('ln', n.base)])) : fn('ln', n));
/** e to it: e^(ln a − ln b) is a/b */
function expOf(n: Node): Node {
  const top: Node[] = [], bottom: Node[] = [], left: Node[] = [];
  const isLn = (t: Node): Node | null => (t.k === 'fn' && t.name === 'ln' ? t.arg : null);
  for (const t of n.k === 'add' ? n.terms : [n]) { const a = isLn(t), b = t.k === 'neg' ? isLn(t.arg) : null; if (a) top.push(a); else if (b) bottom.push(b); else left.push(t); }
  if (left.length) top.push(pow(sym('e'), left.length > 1 ? add(left) : left[0]));
  const of = (ns: Node[]) => (ns.length > 1 ? mul(ns) : ns[0] ?? num(1));
  return bottom.length ? over(of(top), of(bottom)) : of(top);
}

/** the angle for a wave: sin of it is `n` */
const ANGLES: Partial<Record<string, Extract<Node, { k: 'fn' }>['name']>> = { sin: 'asin', cos: 'acos', tan: 'atan' };
/** the one letter `name` in form = target, everything around it undone from the outside in: r in r² = x² + y² is
 *  √(x² + y²). waves: sin, cos and tan too */
export function backwards(target: Node, form: Node, name: string, waves = false): Node | null {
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
    else if (n.k === 'pow') is = tidy(n.base.k === 'sym' && n.base.name === 'e' ? logOf(is) : frac(logOf(is), fn('ln', fresh(n.base))));
    else if (n.k === 'fn' && n.name === 'ln') is = expOf(is);
    else if (n.k === 'fn' && waves && ANGLES[n.name]) is = fn(ANGLES[n.name]!, is);
    else return null;
  }
  return is;
}

/** the one ?, whatever it is */
export function undo(target: Node, form: Node, name: string): Node[] | null {
  const is = backwards(target, form, name);
  if (!is) return null;
  // √(x² + 1) − x does stand in for ? in (x + ?)², and says nothing: a root or a log of a letter only
  // where the target has one
  const deep = (n: Node): boolean => ((n.k === 'sqrt' || (n.k === 'fn' && n.name === 'ln') || (n.k === 'pow' && n.exp.k !== 'num')) && symbols(n).some(v => !(v in CONSTS))) || children(n).some(deep);
  return (!deep(is) || deep(target)) && same(put(form, name, is), target) ? [is] : null;
}

/** the lone ? of the form, and little said by it: x² + 6x as x + (x² + 5x) adds as much as the whole */
function says(target: Node, form: Node, name: string, is: Node): boolean {
  const added = (n: Node): boolean => (n.k === 'add' && n.terms.some(t => (t.k === 'neg' ? t.arg : t).k === 'sym' && symbols(t)[0] === name)) || children(n).some(added);
  // (or a fraction with letters under it where there was none: sin x + cos x as (1 + cos x/sin x) sin x)
  const under = (n: Node): boolean => (n.k === 'frac' && symbols(n.den).length > 0) || children(n).some(under);
  return (long(is) >= long(target) && added(form)) || (under(is) && !under(target));
}

/** each ? in the other letters: both sides in powers of one letter, power by power */
export function inLetters(target: Node, form: Node, names: string[]): Node[] | null {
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
