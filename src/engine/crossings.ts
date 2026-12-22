// How often two sides can meet. Pure. 3ˣ + 4ˣ = 5ˣ has no move that frees x, but over 5ˣ the left only
// goes down, so it is 1 once, and x = 2 does it. The same count works wherever each side only goes one
// way (x + ln x = 1), and for powers with polynomials in front (2ˣ = x + 1 at most twice). When every
// place they meet has a neat form, those are the answers; when not, they are given as decimals.
import { Node, Eq, Env, num, sym, add, mul, neg, frac, pow, fn, eq, evaluate, symbols, relOf, walk } from './ast';
import { compile } from './compile';
import { newHints } from './simplify';
import { negate } from './terms';
import { knownNumber } from './limits';
import { spanOf } from './ranges';
import { expandAll, polyOf } from './rewrite';
import { derivative } from './calculus';
import { toText } from './print';
import { Checked, checked, introduced, isErr } from './moves';
import { fresh, has, isNum, isZero, tidy } from './small';

type Way = 1 | -1 | 0;
/** the letter, and what it has to be above for the equation to make sense, or to hold: 0, 1 or nothing */
interface Letter { name: string; above: number }
const flip = (w: Way | null): Way | null => (w === null ? null : (-w as Way));
const value = (n: Node) => evaluate(n, {});
const isLetter = (n: Node, v: string) => n.k === 'sym' && n.name === v;
const odd = (x: number) => Number.isInteger(x) && x % 2 !== 0;

/** never below 0, whatever v is */
function atLeast0(n: Node, v: Letter): boolean {
  if (!has(n, v.name)) return value(n) >= 0;
  if (n.k === 'sym') return v.above >= 0;
  if (n.k === 'fn' && n.name === 'ln') return v.above >= 1 && isLetter(n.arg, v.name);
  if (n.k === 'sqrt') return true;
  if (n.k === 'pow') return !has(n.base, v.name) ? value(n.base) > 0 : isNum(n.exp) && value(n.exp) % 2 === 0;
  if (n.k === 'add') return n.terms.every(t => atLeast0(t, v));
  if (n.k === 'mul') return n.factors.every(f => atLeast0(f, v));
  return n.k === 'frac' && atLeast0(n.num, v) && atLeast0(n.den, v);
}

/** 1 when n only goes up with v, −1 when it only goes down, 0 when it doesn't move, null when it
 *  turns round or can't be told from how it is written. Where n has a value is then one stretch */
export function wayOf(n: Node, v: Letter): Way | null {
  if (!has(n, v.name)) return 0;
  switch (n.k) {
    case 'sym': return 1;
    case 'neg': return flip(wayOf(n.arg, v));
    case 'sqrt': return wayOf(n.arg, v);
    case 'add': return n.terms.map(t => wayOf(t, v)).reduce<Way | null>((a, b) => (a === null || b === null || a * b < 0 ? null : ((a || b) as Way)), 0);
    case 'mul': {
      const still = n.factors.filter(f => !has(f, v.name)), moving = n.factors.filter(f => has(f, v.name));
      const c = still.reduce((s, f) => s * value(f), 1), ways = moving.map(f => wayOf(f, v));
      if (!Number.isFinite(c) || !c || ways.some(w => w !== ways[0]) || (moving.length > 1 && !moving.every(f => atLeast0(f, v)))) return null;
      return c > 0 ? ways[0] : flip(ways[0]);
    }
    case 'frac': {
      if (!has(n.den, v.name)) { const w = wayOf(n.num, v), d = value(n.den); return d > 0 ? w : d < 0 ? flip(w) : null; }
      if (!atLeast0(n.den, v) || !atLeast0(n.num, v)) return null;
      const up = wayOf(n.num, v), down = flip(wayOf(n.den, v));
      return up === null || down === null || up * down < 0 ? null : down;
    }
    case 'pow': {
      if (!has(n.base, v.name)) { const b = value(n.base); return b > 1 ? wayOf(n.exp, v) : b > 0 && b < 1 ? flip(wayOf(n.exp, v)) : null; }
      const k = has(n.exp, v.name) ? NaN : value(n.exp);
      return k > 0 && (odd(k) || !Number.isInteger(k) || atLeast0(n.base, v)) ? wayOf(n.base, v) : null;
    }
    case 'fn': return n.name === 'ln' || n.name === 'log' || n.name === 'atan' || n.name === 'asin' ? wayOf(n.arg, v) : n.name === 'acos' ? flip(wayOf(n.arg, v)) : null;
    default: return null;
  }
}

/** c·P(v)·aᵏᵛ as its rate k ln a, the degree of P and, when P is a number, that number */
function powerTerm(n: Node, v: string): { rate: number; deg: number; c: number } | null {
  if (!has(n, v)) return { rate: 0, deg: 0, c: value(n) };
  if (n.k === 'sym') return { rate: 0, deg: 1, c: NaN };
  if (n.k === 'neg') { const a = powerTerm(n.arg, v); return a && { ...a, c: -a.c }; }
  if (n.k === 'frac') { const a = powerTerm(n.num, v), b = powerTerm(n.den, v); return a && b && !b.deg ? { rate: a.rate - b.rate, deg: a.deg, c: a.c / b.c } : null; }
  if (n.k === 'mul') return n.factors.map(f => powerTerm(f, v)).reduce((a, b) => a && b && { rate: a.rate + b.rate, deg: a.deg + b.deg, c: a.c * b.c });
  if (n.k !== 'pow') return null;
  if (n.base.k === 'sym' && n.base.name === v) return n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v > 0 ? { rate: 0, deg: n.exp.v, c: NaN } : null;
  if (has(n.base, v)) return null;
  const at = (x: number) => evaluate(n.exp, { [v]: x }), k = at(1) - at(0), b = value(n.base);
  return b > 0 && [2.3, -1.7].every(x => Math.abs(at(x) - at(0) - k * x) < 1e-9) ? { rate: k * Math.log(b), deg: 0, c: b ** at(0) } : null;
}

/** ln x or √x is there, or a product that has to come out above 0: x·2ˣ = 8 needs x > 0, x ln x = 2 needs x > 1 */
function floorOf(e: Eq, v: string): number {
  let above = -Infinity;
  walk(e, n => { if ((n.k === 'sqrt' || (n.k === 'fn' && (n.name === 'ln' || n.name === 'log'))) && isLetter(n.arg, v)) above = 0; });
  const made = (n: Node, at: number) => n.k === 'mul' && n.factors.filter(f => !atLeast0(f, { name: v, above })).length === 1 && n.factors.every(f => atLeast0(f, { name: v, above: at }));
  for (const [S, C] of [[e.lhs, e.rhs], [e.rhs, e.lhs]]) if (!has(C, v) && value(C) > 0) for (const at of [0, 1]) if (made(S, at)) return at;
  return above;
}

/** the most places a sum of such terms can be 0. Numbers in front: as many as their signs change with
 *  the rates in order. Polynomials: by Rolle, one less than their degrees and how many there are */
function mostZeros(terms: Node[], v: string): number | null {
  const all: { rate: number; deg: number; c: number }[] = [];
  for (const t of terms.map(n => powerTerm(n, v))) {
    if (!t) return null;
    const same = all.find(a => Math.abs(a.rate - t.rate) < 1e-12);
    if (same) { same.deg = Math.max(same.deg, t.deg); same.c += t.c; } else all.push({ ...t });
  }
  if (all.length < 2) return null;
  if (all.some(a => a.deg)) return all.reduce((s, a) => s + a.deg + 1, 0) - 1;
  const signs = all.sort((a, b) => a.rate - b.rate).map(a => Math.sign(a.c)).filter(Boolean);
  return signs.filter((s, i) => i && s !== signs[i - 1]).length;
}

/** how many real roots a polynomial has (constant first), each counted once: Sturm's chain, P, P′ and the
 *  remainders turned round, changes sign that many more times far left than far right */
function realRoots(c: number[]): number {
  const trim = (p: number[]) => { const top = Math.max(...p.map(Math.abs)), q = p.map(x => (Math.abs(x) < 1e-10 * top ? 0 : x / top)); while (q.length > 1 && !q[q.length - 1]) q.pop(); return q; };
  const chain = [trim(c), trim(c.slice(1).map((x, i) => x * (i + 1)))];
  for (let a = chain[0], b = chain[1]; b.length > 1; [a, b] = [b, chain[chain.length - 1]]) {
    const r = [...a];
    for (let i = r.length - b.length; i >= 0; i--) { const k = r[i + b.length - 1] / b[b.length - 1]; b.forEach((x, j) => { r[i + j] -= k * x; }); }
    const rest = r.slice(0, b.length - 1).map(x => -x);
    if (Math.max(...rest.map(Math.abs)) < 1e-10) break;
    chain.push(trim(rest));
  }
  const changes = (side: 1 | -1) => { const at = chain.map(p => Math.sign(p[p.length - 1]) * (side < 0 && p.length % 2 === 0 ? -1 : 1)).filter(Boolean); return at.filter((x, i) => i && x !== at[i - 1]).length; };
  return changes(-1) - changes(1);
}

/** D goes one way when its slope never changes sign (x − cos x), and is 0 at most twice when the slope of
 *  that doesn't (x² − cos x), and so on. Only for a D with a value on one unbroken stretch */
function bySlopes(D: Node, v: string): number | null {
  let whole = true;
  walk(D, n => {
    if (n.k === 'frac' && has(n.den, v)) whole &&= spanOf(n.den, v).lo > 0;
    else if (n.k === 'pow' && has(n.base, v)) whole &&= n.exp.k === 'num' && Number.isInteger(n.exp.v) && n.exp.v > 0;
    else if (n.k === 'fn') whole &&= ['sin', 'cos', 'atan', 'ln'].includes(n.name);
  });
  let slope: Node | null = whole ? D : null;
  for (let k = 1; k <= 3 && slope; k++) {
    slope = derivative(slope, v);
    if (!slope) return null;
    slope = tidy(slope);
    const s = spanOf(slope, v);
    if ((s.lo >= 0 || s.hi <= 0) && !(s.lo === 0 && s.hi === 0)) return k;
  }
  return null;
}

/** D by value, and how big its terms are there: what rounding alone leaves of them is 0, and where they
 *  are too small to write (3ˣ far to the left) or too big there is no telling */
function level(D: Node, v: string): { f: (x: number) => number; size: (x: number) => number } {
  const y = compile(D, [v]), size = compile(add((D.k === 'add' ? D.terms : [D]).map(t => fn('abs', fresh(t)))), [v]);
  return { size, f: x => { const s = size(x), h = y(x); return (s < 1e-280 && x) || s === Infinity ? NaN : Math.abs(h) <= 1e-15 * s ? 0 : h; } };
}

/** where f goes through 0, looking close by in small steps and further out in growing ones */
export function zeros(f: (x: number) => number): number[] {
  const far = Array.from({ length: 160 }, (_, i) => 40 * 1.12 ** i), near = Array.from({ length: 160 }, (_, i) => 1e-9 * 1.15 ** i);
  const xs = [0, ...far.map(x => -x), ...Array.from({ length: 4001 }, (_, i) => -40 + i / 50 + 1.7e-4), ...near, ...far].sort((a, b) => a - b);
  const out: number[] = [];
  let a = NaN, fa = NaN, flat = false;
  for (const x of xs) {
    const y = f(x);
    // x − sin x is 0 to every digit all along near 0: one place, and it is 0 itself if 0 is among them
    if (y === 0) { if (!flat) out.push(x); else if (x === 0) out[out.length - 1] = 0; }
    else if (fa * y < 0) {
      let lo = a, hi = x, flo = fa;
      for (let i = 0; i < 200 && hi - lo > 4e-16 * Math.abs(hi); i++) { const m = (lo + hi) / 2, ym = f(m); if (ym === 0) { lo = hi = m; } else if (flo * ym < 0) hi = m; else { lo = m; flo = ym; } }
      out.push((lo + hi) / 2);
    }
    a = x; fa = y; flat = y === 0;
  }
  return out;
}

/** x with its exact form, when it has one and that is a zero too */
function neatly(x: number, f: (x: number) => number, size: (x: number) => number): Node | null {
  const n = knownNumber(x), y = n ? value(n) : NaN;
  return n && Math.abs(f(y)) <= 1e-12 * size(y) ? n : null;
}
const placed = (v: string, x: number, n: Node | null) => (n ? `${v} = ${toText(n)}` : `${v} ≈ ${String(Number(x.toPrecision(6))).replace('-', '−')}`);
const listed = (xs: string[]) => (xs.length < 2 ? xs[0] : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** 3ˣ + 4ˣ = 5ˣ over the power whose neighbours have the other sign, so that everything left goes one way */
function overOnePower(e: Eq, terms: Node[], v: string): Checked | null {
  const read = terms.map(n => {
    const s = n.k === 'neg' ? -1 : 1, p = n.k === 'neg' ? n.arg : n, fs = p.k === 'mul' ? p.factors : [p], P = fs.find(f => has(f, v));
    return P?.k === 'pow' && isNum(P.base) && isLetter(P.exp, v) && fs.filter(f => has(f, v)).length === 1 ? { P, s, fs, b: value(P.base) } : null;
  });
  if (!read.every(r => r) || read.length < 3) return null;
  const all = (read as NonNullable<(typeof read)[number]>[]).sort((a, b) => a.b - b.b), signs = all.map(r => r.s * Math.sign(r.fs.filter(f => f !== r.P).reduce((s, f) => s * value(f), 1)));
  // the one with a sign of its own, at an end
  const lone = signs.slice(1).every(s => s !== signs[0]) ? all[0] : signs.slice(0, -1).every(s => s !== signs[signs.length - 1]) ? all[all.length - 1] : null;
  if (!lone) return null;
  const over = (n: Node): Node => {
    if (n.k === 'add') return add(n.terms.map(over));
    if (n.k === 'neg') return neg(over(n.arg));
    if (n.k === 'mul') return mul(n.factors.map(f => (has(f, v) ? over(f) : fresh(f))));
    return n.k === 'pow' ? tidy(n.base.k === 'num' && value(n.base) === lone.b ? num(1) : pow(frac(fresh(n.base), num(lone.b)), sym(v))) : fresh(n);
  };
  const D = lone.P, r = checked(e, { eq: eq(tidy(over(e.lhs)), tidy(over(e.rhs))), label: `÷ ${toText(D)}`, hints: newHints(), factor: env => 1 / evaluate(D, env), select: null });
  return isErr(r) ? null : r;
}

/** every place the sides meet, when counting shows there can be no more: solved, or when one of them has no
 *  neat form the places as decimals under the equation as it stands */
export function crossing(e: Eq, v: string): Checked[] | null {
  if (relOf(e) !== '=' || symbols(e).some(s => s !== v && s !== 'π' && s !== 'e')) return null;
  const D = tidy(isZero(e.rhs) ? fresh(e.lhs) : add([fresh(e.lhs), negate(fresh(e.rhs))])), terms = D.k === 'add' ? D.terms : [D];
  const V: Letter = { name: v, above: floorOf(e, v) }, way = wayOf(D, V), P = way ? null : polyOf(expandAll(fresh(D), newHints())), most = way ? 1 : P?.v === v ? realRoots(P.c.map(r => r.p / r.q)) : mostZeros(terms, v) ?? bySlopes(D, v);
  if (!most) return null;
  const { f, size } = level(D, v), found = zeros(f);
  if (found.length !== most) return null;
  const roots = found.map(x => neatly(x, f, size)), neat = roots.every(r => r) ? (roots as Node[]) : null;
  const first = neat && most === 1 && !way ? overOnePower(e, terms, v) : null, from = first?.eq ?? e;
  const places = found.map((x, i) => placed(v, x, roots[i])), at = (s: string) => (neat ? `${s} at ${places[0]}` : s);
  const ways = [wayOf(from.lhs, V), wayOf(from.rhs, V)], say = (w: Way | null) => (w === 1 ? 'up' : 'down');
  const why = P?.v === v && !neat ? `no nice factors, and ${most === 1 ? 'one real root' : `${most} real roots`} by Sturm’s count`
    : most > 1 ? `the sides can meet at most ${most === 2 ? 'twice' : `${most} times`}${neat ? `, and ${listed(places)} work` : ''}`
    : ways[0] && ways[1] === 0 ? at(`the left only goes ${say(ways[0])}, so it is ${toText(from.rhs)} once${neat ? ':' : ''}`)
    : ways[1] && ways[0] === 0 ? at(`the right only goes ${say(ways[1])}, so it is ${toText(from.lhs)} once${neat ? ':' : ''}`)
    : ways[0] && ways[1] ? at(`one side only goes up and the other only down, so they meet once${neat ? ':' : ''}`)
    : at(`the sides can meet only once${neat ? ':' : ''}`);
  const how = { label: why, hints: newHints(), factor: () => 1, select: null, rule: 'counting crossings' };
  if (!neat) return [introduced({ ...how, eq: e, answer: places.join(' or '), points: found }, 'an answer')];
  const next = neat.length === 1 ? eq(sym(v), fresh(neat[0])) : eq(mul(neat.map(r => tidy(add([sym(v), negate(fresh(r))])))), num(0));
  // the same sign as the difference of the sides everywhere, up to one swap of all of them
  const sides = (E: Eq, env: Env) => Math.sign(evaluate(E.lhs, env) - evaluate(E.rhs, env)), a = Math.max(...found) + 1, s = sides(e, { [v]: a }) || 1;
  const last = checked(from, { ...how, eq: next, check: env => (Number.isFinite(f(env[v])) ? [[s * sides(e, env), sides(next, env)]] : []) });
  return isErr(last) ? null : [...(first ? [first] : []), last];
}

/** the last word on an equation nothing here solves: where its sides meet, read off by value */
export function meeting(e: Eq, v: string): string | null {
  if (relOf(e) !== '=' || symbols(e).some(s => s !== v && s !== 'π' && s !== 'e')) return null;
  const { f, size } = level(tidy(add([fresh(e.lhs), negate(fresh(e.rhs))])), v), near = zeros(f).filter(x => Math.abs(f(x)) < 1e-6 * size(x)).sort((a, b) => Math.abs(a) - Math.abs(b));
  if (!near.length) return null;
  const at = near.slice(0, 4).sort((a, b) => a - b).map(x => placed(v, x, neatly(x, f, size)));
  return near.length > 4 ? `Its sides meet again and again: at ${listed(at)} first.` : `Its sides meet at ${listed(at)}.`;
}
