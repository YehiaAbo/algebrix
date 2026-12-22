// The least and the most an expression can be over every real v. Pure. It says when an equation can't
// hold (x² = −4, sin x = x² + 2), and when it holds only at the very edge: 2cos(x/3) is at most 2 and
// 2ˣ + 2⁻ˣ at least 2, so both are 2.
import { Node, Eq, num, sym, add, mul, neg, frac, pow, eq, evaluate, key, symbols, relOf, replace, walk, children, Fn } from './ast';
import { newHints, simplify } from './simplify';
import { coeffsIn, expandAll, polyOf } from './rewrite';
import { Rat, negate } from './terms';
import { raised, toText } from './print';
import { Checked, checked, isErr } from './moves';
import { fresh, has, isZero, tidy, written } from './small';

/** from lo to hi; loOpen and hiOpen when it comes as close as you like and never gets there */
export interface Span { lo: number; hi: number; loOpen: boolean; hiOpen: boolean }
const span = (lo: number, hi: number, loOpen = false, hiOpen = false): Span => ({ lo, hi, loOpen: loOpen || lo === -Infinity, hiOpen: hiOpen || hi === Infinity });
const ALL = span(-Infinity, Infinity);
const turned = (s: Span): Span => ({ lo: -s.hi, hi: -s.lo, loOpen: s.hiOpen, hiOpen: s.loOpen });
const sumOf = (ss: Span[]): Span => ss.reduce((a, b) => ({ lo: a.lo + b.lo, hi: a.hi + b.hi, loOpen: a.loOpen || b.loOpen, hiOpen: a.hiOpen || b.hiOpen }), span(0, 0));
/** through something that only goes up */
const through = (s: Span, f: (x: number) => number): Span => ({ ...s, lo: f(s.lo), hi: f(s.hi) });
const size = (s: Span): Span => (s.lo >= 0 ? s : s.hi <= 0 ? turned(s) : { lo: 0, hi: Math.max(-s.lo, s.hi), loOpen: false, hiOpen: -s.lo > s.hi ? s.loOpen : -s.lo < s.hi ? s.hiOpen : s.loOpen && s.hiOpen });
/** through an even root, which has nothing below 0 */
const root = (s: Span, k: number): Span => (s.lo < 0 ? { ...span(0, Math.max(0, s.hi) ** k), hiOpen: s.hiOpen } : through(s, x => x ** k));
const only = (n: Node, ...ok: string[]) => symbols(n).every(s => ok.includes(s));

/** part of a sum with its own span, and the equation that says it is at the edge below or above */
interface Part { node: Node; span: Span; atLo: Eq; atHi: Eq }

/** a sum in parts that move on their own: its polynomial part together (x² + x has a lowest point),
 *  t with p/t (2ˣ + 2⁻ˣ is at least 2√p), and the other terms one by one */
function partsOf(terms: Node[], v: string): Part[] {
  const mine = (t: Node) => { const p = polyOf(t); return !!p && (!p.v || p.v === v); }, poly = terms.filter(mine), left = terms.filter(t => !mine(t)), out: Part[] = [];
  const P = poly.length ? polyOf(poly.length > 1 ? add(poly) : poly[0]) : null;
  if (P) {
    const node = poly.length > 1 ? add(poly.map(fresh)) : fresh(poly[0]), [c, b, a] = [0, 1, 2].map(i => (P.c[i] ? P.c[i].p / P.c[i].q : 0)), low = P.c.length === 3 ? c - (b * b) / (4 * a) : NaN;
    const s = P.c.length === 1 ? span(c, c) : P.c.length === 3 ? (a > 0 ? span(low, Infinity) : span(-Infinity, low)) : highest(P.c, node, v);
    const at = P.c.length === 3 ? eq(sym(v), tidy(neg(frac(written(P.c[1]), mul([num(2), written(P.c[2])]))))) : eq(sym(v), num(0));
    out.push({ node, span: s, atLo: at, atHi: at });
  }
  while (left.length) {
    const t = left.shift()!, s = spanOf(t, v);
    const above = (r: Span) => r.lo >= 0 && r.hi === Infinity, below = (r: Span) => above(turned(r)), pairs = above(s) ? above : below(s) ? below : null;
    const j = pairs ? left.findIndex(o => { const p = pairs(spanOf(o, v)) ? tidy(mul([fresh(t), fresh(o)])) : null; return !!p && !has(p, v) && evaluate(p, {}) > 0; }) : -1;
    if (j >= 0) {
      const o = left.splice(j, 1)[0], at = eq(fresh(t), fresh(o)), least = 2 * Math.sqrt(evaluate(tidy(mul([fresh(t), fresh(o)])), {}));
      out.push({ node: add([fresh(t), fresh(o)]), span: above(s) ? span(least, Infinity) : span(-Infinity, -least), atLo: at, atHi: at });
    } else out.push({ node: t, span: s, atLo: eq(fresh(t), bound(s.lo)), atHi: eq(fresh(t), bound(s.hi)) });
  }
  return out;
}
/** x⁴ + 3x² + 1: every power even with the same sign, so its edge is at 0 */
function highest(c: Rat[], node: Node, v: string): Span {
  const ups = c.slice(1).filter(r => r.p), even = c.every((r, i) => !r.p || i % 2 === 0), at = evaluate(node, { [v]: 0 });
  return even && ups.every(r => r.p > 0) ? span(at, Infinity) : even && ups.every(r => r.p < 0) ? span(-Infinity, at) : ALL;
}
/** an edge as it is written: 3/2, not 1.5 */
const bound = (x: number): Node => { for (const q of [1, 2, 3, 4, 5, 6, 8, 10, 12, 16]) if (Math.abs(x * q - Math.round(x * q)) < 1e-9) return tidy(q === 1 ? num(Math.round(x)) : frac(num(Math.round(x * q)), num(q))); return num(Number(x.toFixed(4))); };

export function spanOf(n: Node, v: string): Span {
  if (!has(n, v)) { const x = only(n, 'π', 'e') ? evaluate(n, {}) : NaN; return Number.isFinite(x) ? span(x, x) : ALL; }
  switch (n.k) {
    case 'neg': return turned(spanOf(n.arg, v));
    case 'add': return sumOf(partsOf(n.terms, v).map(p => p.span));
    case 'mul': {
      const still = n.factors.filter(f => only(f, 'π', 'e')), k = still.reduce((s, f) => s * evaluate(f, {}), 1), ss = n.factors.filter(f => !still.includes(f)).map(f => spanOf(f, v));
      if (!Number.isFinite(k) || !k || (ss.length > 1 && !ss.every(s => s.lo >= 0))) return ALL;
      const lo = ss.reduce((p, s) => p * s.lo, 1), top = ss.some(s => s.hi === Infinity), hi = top ? Infinity : ss.reduce((p, s) => p * s.hi, 1);
      const whole = span(lo, hi, lo === 0 ? ss.filter(s => !s.lo).every(s => s.loOpen) : ss.some(s => s.loOpen), ss.some(s => s.hiOpen));
      const scaled = through(whole, x => Math.abs(k) * x);
      return k > 0 ? scaled : turned(scaled);
    }
    case 'frac': {
      const a = spanOf(n.num, v), b = spanOf(n.den, v);
      if (!has(n.den, v)) { const k = b.lo; if (!k || !Number.isFinite(k)) return ALL; const s = through(a, x => x / Math.abs(k)); return k > 0 ? s : turned(s); }
      if (!(b.lo > 0)) return ALL;
      // over something above 0: the top at its edge over whichever end of the bottom takes it furthest
      const lo = a.lo >= 0 ? a.lo / b.hi : a.lo / b.lo, hi = a.hi >= 0 ? a.hi / b.lo : a.hi / b.hi;
      return Number.isNaN(lo) || Number.isNaN(hi) ? ALL : span(lo, hi, a.loOpen || (a.lo > 0 ? b.hiOpen : b.loOpen), a.hiOpen || (a.hi < 0 ? b.hiOpen : b.loOpen));
    }
    case 'sqrt': return root(spanOf(n.arg, v), 0.5);
    case 'fn': {
      if (n.name === 'sin' || n.name === 'cos') return span(-1, 1);
      if (n.name === 'atan') { const s = spanOf(n.arg, v); return { ...through(s, Math.atan), loOpen: s.loOpen, hiOpen: s.hiOpen }; }
      return n.name === 'abs' ? size(spanOf(n.arg, v)) : ALL;
    }
    case 'pow': {
      if (only(n.base, 'e', 'π')) { const b = evaluate(n.base, {}), s = spanOf(n.exp, v); return !(b > 0) || b === 1 ? ALL : b > 1 ? through(s, x => b ** x) : through(turned(s), x => b ** -x); }
      const k = has(n.exp, v) ? NaN : evaluate(n.exp, {}), s = spanOf(n.base, v);
      if (!(k > 0)) return ALL;
      if (Number.isInteger(k)) return k % 2 ? through(s, x => x ** k) : through(size(s), x => x ** k);
      // x^(1/2), x^(3/4): an even root has nothing below 0; x^(1/3) goes on both ways
      const even = n.exp.k === 'frac' && n.exp.den.k === 'num' && n.exp.den.v % 2 === 0;
      return even || s.lo >= 0 ? root(s, k) : ALL;
    }
    default: return ALL;
  }
}

/** x² = −4, √x = −1, eˣ = −1: a side set equal to a number it can't be. Says so plainly, instead of
 *  squaring into a wrong answer or giving up */
export function impossible(e: Eq, v: string): string | null {
  if (relOf(e) !== '=') return null;
  for (const [side, other] of [[e.lhs, e.rhs], [e.rhs, e.lhs]] as const) {
    if (!has(side, v) || symbols(other).length) continue;
    const c = evaluate(other, {}), s = spanOf(side, v), tol = 1e-9 * (1 + Math.abs(c));
    const over = c > s.hi + tol || (s.hiOpen && c >= s.hi - tol), under = c < s.lo - tol || (s.loOpen && c <= s.lo + tol);
    if (!Number.isFinite(c) || (!over && !under)) continue;
    const what = over ? `${s.hiOpen ? 'less than' : 'at most'} ${toText(bound(s.hi))}` : s.lo === 0 ? (s.loOpen ? 'always positive' : 'never negative') : `${s.loOpen ? 'more than' : 'at least'} ${toText(bound(s.lo))}`;
    return `${raised(toText(side))} is ${what}, so it can't be ${toText(other)}: no real ${v} works.`;
  }
  return null;
}

/** x² + 4x cos x + 4 with the square in x made whole: (x + 2cos x)² + 4 − 4cos²x. The waves count as
 *  they stand, so only for a sum that has x outside them too */
function squareMade(n: Node, v: string): Node | null {
  const waves: { w: string; n: Fn }[] = [];
  walk(n, m => { if (m.k === 'fn' && has(m, v) && !waves.some(x => key(x.n) === key(m))) waves.push({ w: `⟨${waves.length}⟩`, n: m }); });
  if (!waves.length) return null;
  let flat = n;
  walk(n, m => { const w = m.k === 'fn' && waves.find(x => key(x.n) === key(m)); if (w) flat = replace(flat, m.id, sym(w.w, m.id)); });
  const [c, b, a] = coeffsIn(flat, v) ?? [];
  if (!a || symbols(a).length || isZero(b)) return null;
  const back = (m: Node): Node => { let out = m; walk(m, x => { const w = x.k === 'sym' && waves.find(y => y.w === x.name); if (w) out = x === m ? fresh(w.n) : replace(out, x.id, fresh(w.n)); }); return out; };
  const half = tidy(frac(fresh(b), mul([num(2), fresh(a)]))), rest = simplify(expandAll(add([fresh(c), negate(mul([fresh(a), pow(fresh(half), num(2))]))]), newHints()), newHints());
  const square = tidy(mul([fresh(a), pow(add([sym(v), half]), num(2))]));
  return back(add([square, ...(rest.k === 'add' ? rest.terms : [rest])]));
}

/** the sides only touch, or never meet: every part of L − R at its least adds up to 0 or more, so each
 *  part has to be at its least. The steps, or why there is no answer */
export function touching(e: Eq, v: string): Checked[] | { error: string } | null {
  if (relOf(e) !== '=' || symbols(e).some(s => s !== v && s !== 'π' && s !== 'e')) return null;
  const D = tidy(isZero(e.rhs) ? fresh(e.lhs) : add([fresh(e.lhs), negate(fresh(e.rhs))])), made = squareMade(D, v);
  for (const S of made ? [D, made] : [D]) for (const up of [true, false]) {
    if (S.k !== 'add') continue;
    const parts = partsOf(S.terms, v), all = sumOf(parts.map(p => p.span)), edge = up ? all.lo : -all.hi, open = up ? all.loOpen : all.hiOpen, mine = parts.filter(p => has(p.node, v));
    if (!(edge >= -1e-9)) continue;
    const L = spanOf(e.lhs, v), R = spanOf(e.rhs, v), apart = [[L, R], [R, L]].findIndex(([a, b]) => a.hi <= b.lo + 1e-9 && Number.isFinite(a.hi) && Number.isFinite(b.lo));
    const sides = apart < 0 ? null : apart ? ['right', 'left', bound(R.hi), bound(L.lo)] as const : ['left', 'right', bound(L.hi), bound(R.lo)] as const;
    if (edge > 1e-9 || open) return { error: sides ? `The ${sides[0]} side is ${(apart ? R : L).hiOpen ? 'less than' : 'at most'} ${toText(sides[2])} and the ${sides[1]} ${(apart ? L : R).loOpen ? 'more than' : 'at least'} ${toText(sides[3])}, so they never meet: no real ${v} works.` : `${raised(toText(S))} is always ${up ? 'above' : 'below'} 0: no real ${v} works.` };
    if (mine.length < 2) continue;
    const steps: Checked[] = [];
    const from = S === D ? e : checked(e, { eq: eq(fresh(S), num(0)), label: `complete the square in ${v}`, hints: newHints(), factor: () => 1, select: null });
    if ('error' in from) continue;
    if (S !== D) steps.push(from as Checked);
    const start = S === D ? e : (from as Checked).eq;
    // the part that says the most the soonest: x itself, then one with no waves in it (a wave has its edge
    // over and over, and only some of those would fit the rest), then one with x in one place, then the shortest
    const waves = (a: Eq) => { let hit = false; walk(a, n => { if (n.k === 'fn' && (n.name === 'sin' || n.name === 'cos') && has(n.arg, v)) hit = true; }); return hit; };
    const rank = (a: Eq) => (a.lhs.k === 'sym' ? 0 : !waves(a) ? 1 : mixed(a, v) ? 3 : 2);
    const at = mine.map(p => (up ? p.atLo : p.atHi)).sort((a, b) => rank(a) - rank(b) || toText(a).length - toText(b).length)[0];
    const label = sides && toText(sides[2]) === toText(sides[3]) && S === D ? `the ${sides[0]} side is at most ${toText(sides[2])} and the ${sides[1]} at least ${toText(sides[2])}, so both are ${toText(sides[2])}` : 'every part has to be at its edge for them to add up to 0';
    const r = checked(start, { eq: plain(at), label, hints: newHints(), factor: () => 1, select: null, implies: true, rule: 'the sides only touch', conditions: ['the other parts have to be at their edge too: check the answers'], check: env => { const y = evaluate(S, env); return Number.isFinite(y) ? [[Math.min(0, up ? y : -y) > -1e-9 ? 0 : 1, 0]] : []; } });
    if (!isErr(r)) return [...steps, r];
  }
  return null;
}
/** v inside a function or a power, and outside one too */
export function mixed(e: Node, v: string): boolean {
  let inside = false, outside = false;
  const go = (n: Node, deep: boolean): void => {
    if (n.k === 'sym') { if (n.name === v) { if (deep) inside = true; else outside = true; } return; }
    if (n.k === 'pow') { go(n.base, deep); go(n.exp, true); return; }
    children(n).forEach(c => go(c, deep || (n.k === 'fn' && n.name !== 'abs')));
  };
  go(e, false);
  return inside && outside;
}
/** −4cos²x = −4 as cos²x = 1 */
function plain(e: Eq): Eq {
  const still = e.lhs.k === 'mul' ? e.lhs.factors.filter(f => only(f, 'π', 'e')) : e.lhs.k === 'neg' ? [num(-1)] : [];
  if (!still.length) return eq(tidy(e.lhs), tidy(e.rhs));
  const over = (n: Node) => tidy(frac(fresh(n), still.length > 1 ? mul(still.map(fresh)) : fresh(still[0])));
  return plain(eq(over(e.lhs), over(e.rhs)));
}
