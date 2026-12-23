// The tricks a book has for an ∫, each one filled in and ready to take on the ∫ that is there: which u, which part,
// which number to let vary. C lists the ones that apply (ui/integralkeys.ts); nothing is typed. The three that live
// here and not with the rules: top and bottom times the other half, by parts all the way down, and a letter in place
// of a number (Feynman). The rest is gathered from where it is. Pure.
import { Env, Eq, Int, Lim, Node, add, children, cloneFresh as fresh, evaluate, frac, int, key, mul, neg, num, pow, replace, sym, symbols, walk, withChildren } from './ast';
import { dependsOn, derivative } from './calculus';
import { cameBackFrom } from './cameback';
import { innerPieces } from './inside';
import { byParts, intStep, quick, uCandidate } from './integrate';
import { Checked, CheckedResult, checked, isErr } from './moves';
import { reduced } from './multipoly';
import { toText } from './print';
import { expandAll } from './rewrite';
import { ownLetter, ownParts, signAt, swap, swapOut } from './signs';
import { newHints, simplify } from './simplify';
import { tidy } from './small';
import { target } from './symmetry';

const one = () => 1;
const isOne = (n: Node) => n.k === 'num' && n.v === 1;
const count = (n: Node, is: (m: Node) => boolean) => { let c = 0; walk(n, m => { if (is(m)) c++; }); return c; };
/** a value for each letter that isn't v: all positive, no two the same */
const some = (n: Node, v: string): Env => Object.fromEntries(symbols(n).filter(w => w !== v && !'πe∞'.includes(w)).map((w, i) => [w, 0.7 + 0.4 * i]));

/* ---------- top and bottom times the other half ---------- */

/** two terms, what to multiply them by, and the one piece they come to: 1 + sin x by 1 − sin x is cos² x */
function halfOf(n: Node, T: Int | Lim): { by: Node; comes: Node } | null {
  if (n.k !== 'add' || n.terms.length !== 2) return null;
  // (−1 as a minus and a 1)
  const v = T.v, [p, q] = n.terms.map(t => (t.k === 'num' && t.v < 0 ? neg(num(-t.v)) : t)), by = q.k === 'neg' ? add([fresh(p), fresh(q.arg)]) : add([fresh(p), neg(fresh(q))]);
  // 1 ± sin, 1 ± cos: one square. (cos x − 1)(cos x + 1) is −sin² x
  const bare = (t: Node) => (t.k === 'neg' ? t.arg : t), wave = [p, q].map(bare).find(t => t.k === 'fn' && (t.name === 'sin' || t.name === 'cos')) as Node & { k: 'fn' } | undefined;
  if (wave && [p, q].some(t => isOne(bare(t)))) {
    const square = pow({ ...fresh(wave), name: wave.name === 'sin' ? 'cos' : 'sin' } as Node, num(2));
    return { by, comes: isOne(p) ? square : neg(square) };
  }
  // e to something: divided through by it (of eˣ + e⁻ˣ, the one that goes down)
  const E = [p, q].find(t => expOf(t) && dependsOn(expOf(t)!, v)), rest = E === p ? q : p;
  if (E && T.k === 'int' && (!dependsOn(rest, v) || expOf(rest))) {
    const by1 = expOf(rest) && evaluate(expOf(E)!, { ...some(T, v), [v]: 1 }) > 0 ? rest : E, stays = by1 === E ? rest : E, g = pow(sym('e'), tidy(neg(fresh(expOf(by1)!))));
    return { by: g, comes: tidy(simplify(add([mul([fresh(stays), fresh(g)]), coefOf(by1)]), newHints())) };
  }
  const root = (t: Node) => count(t, m => m.k === 'sqrt' && dependsOn(m, v)) > 0;
  if (!root(p) && !root(q)) return null;
  const h = newHints(), comes = simplify(expandAll(add([pow(fresh(p), num(2)), neg(pow(fresh(bare(q)), num(2)))]), h), h);
  return root(comes) ? null : { by, comes };
}
/** 1/(1 + sin x) with 1 − sin x on both, 1/(√(x + 1) − √x) with the plus, 1/(1 + eˣ) with e⁻ˣ: the bottom becomes one
 *  piece. In a limit the top does: (1 − cos x)/x² is sin² x/(x²(1 + cos x)) */
export function otherHalf(e: Eq, sel: string | null, k: 'int' | 'lim' = 'int'): CheckedResult {
  const T = k === 'int' ? target(e, sel) : (signAt(e, sel, 'lim') as Lim | null), f = T?.arg;
  // √((1 + x)/(1 − x)) is (1 + x)/√(1 − x²)
  if (T && f?.k === 'sqrt' && f.arg.k === 'frac' && [f.arg.num, f.arg.den].every(n => dependsOn(n, T.v))) {
    const h = newHints(), under = simplify(expandAll(mul([fresh(f.arg.num), fresh(f.arg.den)]), h), h);
    return swap(e, f, frac(fresh(f.arg.num), { k: 'sqrt', id: fresh(f).id, arg: under }), `top and bottom times √(${toText(f.arg.num)})`);
  }
  const no = { error: 'It needs two terms that make one with their other half, like 1 + sin(x) or √(x + 1) − √x.' };
  if (!T || f?.k !== 'frac') return no;
  const up = k === 'lim' && !!halfOf(f.num, T), half = halfOf(up ? f.num : f.den, T), rest = up ? f.den : f.num;
  // (e⁻ˣ on top beside other things only moves the trouble)
  if (!half || (half.by.k === 'pow' && dependsOn(rest, T.v))) return no;
  const times = isOne(rest) ? fresh(half.by) : mul([fresh(rest), fresh(half.by)]), label = `top and bottom times ${toText(half.by)}`;
  return swap(e, f, up ? frac(half.comes, times) : isOne(half.comes) && isOne(rest) ? times : tidy(frac(times, half.comes)), label);
}
const expOf = (n: Node): Node | null => { let x: Node | null = null; walk(n, m => { if (!x && m.k === 'pow' && m.base.k === 'sym' && m.base.name === 'e') x = m.exp; }); return x; };
/** what stands before e^(…) in a term */
const coefOf = (n: Node): Node => (n.k === 'neg' ? neg(coefOf(n.arg)) : n.k === 'mul' ? tidy(mul(n.factors.filter(f => !expOf(f)).map(fresh).concat(num(1)))) : num(1));

/* ---------- by parts, all the way down ---------- */

/** x³eˣ by parts three times, or eˣ sin x until it comes back and is solved for: every step of it, when it takes more than one */
export function partsToTheEnd(e: Eq, sel: string | null): Checked[] | { error: string } {
  const no = { error: 'By parts once is enough here, or it never ends.' }, T = target(e, sel);
  if (!T) return no;
  const steps: Checked[] = [], here = () => (steps.length ? steps[steps.length - 1].eq : e), take = (r: CheckedResult) => { if (isErr(r)) return false; steps.push(r); return true; };
  let times = 0, was = Infinity;
  for (let i = 0; i < 24; i++) {
    const at = here(), I = ownInt(at, T.v);
    if (!I) return times > 1 ? [...steps, ...gathered(at)] : no;
    const back = times > 1 ? cameBackFrom(at, [e, ...steps.map(s => s.eq)].slice(0, -1)) : null;
    if (back) return [...steps, back];
    if (take(intStep(at, I.id))) continue;
    // each time round the ∫ left is plainer, or it is on its way back
    const size = heft(I.arg, T.v);
    if (times > 7 || (times > 1 && size >= was) || !take(byParts(at, I.id))) return no;
    was = size;
    times++;
  }
  return no;
}
/** the brackets that were left on the way, opened: −(−(2(…))/3) is one thing to read */
function gathered(e: Eq): Checked[] {
  const h = newHints(), side = simplify(expandAll(fresh(e.lhs), h), h), r = e.lhs.k === 'num' ? no : checked(e, { eq: { ...e, lhs: side }, label: 'brackets opened', hints: h, factor: one, select: null, rule: 'expand' });
  return isErr(r) || toText(side).length >= toText(e.lhs).length ? [] : [r];
}
/** how much there is to bring down: x⁴ sin x is 6, x³ cos x is 5 */
const heft = (n: Node, v: string): number => (n.k === 'sym' ? Number(n.name === v) : n.k === 'pow' && n.exp.k === 'num' && n.exp.v > 0 ? n.exp.v * heft(n.base, v) : (n.k === 'fn' ? 1 : 0) + children(n).reduce((s, c) => s + heft(c, v), 0));
const ownInt = (e: Eq, v: string): Int | null => { let T: Int | null = null; walk(e, n => { if (!T && n.k === 'int' && n.v === v) T = n; }); return T; };

/* ---------- a letter in place of a number (Feynman) ---------- */

/** the places a letter t could stand, and the number it is now: the 2 of x², the 3 of e^(3x), the 1 before the x of ln(1 + x) */
function dials(f: Node, v: string, t: string): { at: Node; from: Node }[] {
  const out: { at: Node; from: Node }[] = [];
  const put = (old: Node, by: Node, from: Node) => out.push({ at: swapped(f, old, by), from: fresh(from) });
  /** t in front of what goes with x */
  const scale = (x: Node) => {
    if (x.k === 'neg') return scale(x.arg);
    // −3x is −(3x)
    if (x.k === 'mul') {
      const c = x.factors.find(g => g.k === 'num') as (Node & { k: 'num' }) | undefined;
      return c ? put(c, c.v < 0 ? neg(sym(t)) : sym(t), num(Math.abs(c.v))) : put(x, mul([sym(t), ...x.factors.map(fresh)]), num(1));
    }
    if (x.k === 'frac' && x.den.k === 'num') return put(x, mul([sym(t), fresh(x.num)]), frac(num(1), fresh(x.den)));
    put(x, mul([sym(t), fresh(x)]), num(1));
  };
  walk(f, n => {
    if (n.k === 'pow' && dependsOn(n.base, v) && n.exp.k === 'num') put(n.exp, sym(t), n.exp);
    else if (n.k === 'pow' && !dependsOn(n.base, v) && dependsOn(n.exp, v)) scale(n.exp);
    else if (n.k === 'fn' && dependsOn(n.arg, v)) {
      if (n.arg.k !== 'add') scale(n.arg);
      else { const ts = n.arg.terms.filter(x => dependsOn(x, v)); if (ts.length === 1) scale(ts[0]); }
    }
  });
  return out;
}
const swapped = (n: Node, old: Node, by: Node): Node => (n.id === old.id ? by : withChildren(n, children(n).map(c => swapped(c, old, by))));

/** ∫₀¹ (x² − 1)/ln(x) dx: with t for the 2 it is 0 at t = 0, and grows with t at the rate ∫₀¹ xᵗ dx. So it is ∫₀² ∫₀¹ xᵗ dx dt.
 *  Only where the rate is plainer than what was there */
export function byParameter(e: Eq, sel: string | null, taken: string[] = []): CheckedResult {
  const T = target(e, sel), no = { error: 'No number in it to let vary that makes it plainer.' };
  if (!T?.lo || !T.hi || [T.lo, T.hi].some(n => dependsOn(n, T.v))) return no;
  const v = T.v, used = [...symbols(e), ...taken], t = ['t', 's', 'w', 'k'].find(c => c !== v && !used.includes(c));
  if (!t) return no;
  const env = some(T, v), [a, b] = [T.lo, T.hi].map(n => evaluate(n, env)), hard = (n: Node) => count(n, m => (m.k === 'fn' || m.k === 'frac') && dependsOn(m, v)) + 2 * count(n, m => m.k === 'fn' && ['ln', 'atan', 'asin', 'acos'].includes(m.name) && dependsOn(m, v));
  // samples between the ends, wherever they are
  const xs = [0.17, 0.43, 0.81].map(s => (Number.isFinite(b) ? (Number.isFinite(a) ? a + (b - a) * s : b - s / (1 - s)) : Number.isFinite(a) ? a + s / (1 - s) : (s - 0.5) * 5));
  const same = (p: number, q: number, off = 1e-7) => Number.isFinite(p) && Math.abs(p - q) < off * (1 + Math.abs(q));
  // cos(tx)·x/x is cos(tx); and it may read better with the bottom left in its pieces
  const plain = (n: Node) => { const once = tidy(simplify(fresh(n), newHints())), all = reduced(once); return all && toText(all).length < toText(once).length ? all : once; };
  const found: { D: Node; from: Node; at0: number; cost: number }[] = [];
  const at = dials(T.arg, v, t), starts = [...new Set([0, 1, ...at.map(d => evaluate(d.from, env))])];
  for (const { at: ft, from } of at) {
    const at0 = starts.find(t0 => xs.every(x => Math.abs(evaluate(ft, { ...env, [v]: x, [t]: t0 })) < 1e-12) && evaluate(from, env) !== t0);
    if (at0 === undefined) continue;
    const d = derivative(ft, t), D = d && plain(d);
    if (!D || hard(D) >= hard(T.arg) || toText(D).length > toText(T.arg).length * 1.8 + 4) continue;
    found.push({ D, from, at0, cost: hard(D) * 40 + toText(D).length - (quick(D, v) ? 60 : 0) });
  }
  found.sort((p, q) => p.cost - q.cost);
  for (const { D, from, at0 } of found) {
    const c = evaluate(from, env), inner = int(v, fresh(D), fresh(T.lo), fresh(T.hi)), whole = int(t, inner, num(at0), fresh(from));
    // at each x the slope adds up to what was there; and the two orders give one number (8 heights of Gauss, close
    // together near the start, where it may shoot up like 1/√t)
    const heights = GAUSS.map(([g, w]) => [at0 + (c - at0) * ((g + 1) / 2) ** 2, w * (c - at0) * (g + 1) / 2]), total = heights.reduce((s, [h, w]) => s + w * evaluate(inner, { ...env, [t]: h }), 0), was = evaluate(T, env);
    if (!same(total, was, 1e-5)) continue;
    const r = checked(e, { eq: replace(e, T.id, whole), label: `Feynman’s trick: ${t} for the ${toText(from)}`, hints: newHints(), factor: one, select: null, rule: 'a letter for a number',
      check: () => xs.map(x => [evaluate(int(t, fresh(D), num(at0), fresh(from)), { ...env, [v]: x }), evaluate(T.arg, { ...env, [v]: x })]) });
    if (!isErr(r)) return r;
  }
  return no;
}
/** eight points of Gauss on −1 to 1, and their weights */
const GAUSS = [[0.1834346424956498, 0.362683783378362], [0.525532409916329, 0.3137066458778873], [0.7966664774136267, 0.2223810344533745], [0.9602898564975363, 0.1012285362903763]].flatMap(([x, w]) => [[-x, w], [x, w]]);

/* ---------- your u, your parts ---------- */

/** a u that only makes it worse: arcsines and logs that were not there */
const worse = (n: Node, was: Node) => ['asin', 'acos', 'atan', 'abs', 'ln'].some(f => count(n, m => m.k === 'fn' && m.name === f) > count(was, m => m.k === 'fn' && m.name === f));

export interface Letter { text: string; g: Node; move: Checked; /** the letter's own equation, to put back at the end */ side?: Eq; /** its du is there too: nothing of x is left */ whole: boolean; /** the u a book takes: C plays it move by move */ first: boolean }
/** the pieces of the ∫ worth a letter of their own, the plainest result first. aimed: that piece only */
export function lettersFor(e: Eq, T: Int, taken: string[], aimed: Node | null = null): Letter[] {
  const u = ['u', 'w', 's', 'p'].find(c => c !== T.v && !taken.includes(c) && !symbols(e).includes(c)) ?? 'q', best = uCandidate(e, aimed ? aimed.id : T.id), size = toText(T).length;
  const all = (aimed ? [aimed] : [...(best ? [best] : []), ...innerPieces(T.arg, T.v).filter(p => !best || key(p) !== key(best))]).flatMap((g): Letter[] => {
    const text = `${u} = ${toText(g)}`, r = ownLetter(e, T.id, text, taken);
    if ('error' in r) return [];
    const I = target(r.move.eq, null);
    if (!aimed && g !== best && (worse(r.move.eq, e) || toText(I ?? r.move.eq).length > size * 1.5 + 6)) return [];
    const d = derivative(g, T.v), rest = d && tidy(frac(fresh(T.arg), d));
    return [{ text, g, ...r, whole: !!rest && !dependsOn(swapOut(rest, g, sym(u)), T.v), first: !!best && key(g) === key(best) }];
  }).sort((p, q) => Number(q.first) - Number(p.first) || Number(q.whole) - Number(p.whole) || toText(p.move.eq).length - toText(q.move.eq).length), clean = all.filter(l => !worse(l.move.eq, e)), good = clean.length ? clean : all;
  // with a u whose du is there too, one that has to rewrite what is left of x is no way to go
  return good[0]?.whole ? good.filter(l => l.whole) : good;
}

/** sec³ x is sec x beside sec² x, and sin⁴ x is sin³ x beside sin x: the one to be u */
function partOfPower(f: Node, v: string): string | null {
  const flat = f.k === 'pow' && f.base.k === 'frac' && isOne(f.base.num) ? frac(num(1), pow(f.base.den, f.exp)) : f, below = flat.k === 'frac' && isOne(flat.num) ? flat.den : null, p = below ?? flat;
  if (p.k !== 'pow' || p.base.k !== 'fn' || !['sin', 'cos'].includes(p.base.name) || !dependsOn(p.base, v) || p.exp.k !== 'num' || !Number.isInteger(p.exp.v) || p.exp.v < (below ? 3 : 2)) return null;
  const n = p.exp.v - (below ? 2 : 1), base = toText(p.base), up = n > 1 ? `${base}^${n}` : base;
  return below ? `1/${up}` : up;
}
/** by parts with each factor as the u, the one a book takes first. (1/((x − 1)(x + 3)) is no u: its slope is worse) */
export function partsFor(e: Eq, T: Int): Checked[] {
  const split = partOfPower(T.arg, T.v), first = split ? ownParts(e, T.id, split) : byParts(e, T.id), out: Checked[] = isErr(first) || (!split && /u = 1\//.test(first.label)) ? [] : [first], seen = new Set(out.map(p => key(p.eq)));
  if (T.arg.k === 'mul') for (const f of T.arg.factors) {
    const r = dependsOn(f, T.v) ? byParts(e, f.id) : no;
    if (!isErr(r) && !seen.has(key(r.eq))) { seen.add(key(r.eq)); out.push(r); }
  }
  return out;
}
const no: CheckedResult = { error: '' };
