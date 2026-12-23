// The signs of calculus put over a line: d/dx, ∫, Σ, ∏ and lim, as the cards of C draw them and as its box reads them
// (int_0^1, d/dt, 2π int_0^1 x, where □ is the line); and the choices inside one that are yours to make: your u, your
// parts, where it is cut, where it starts. A sign over a line is a new question, written out and never answered. Pure.
import { Env, Eq, Node, Int, Sum, add, call, children, deriv, eq as mkEq, evaluate, findPath, fn, frac, int, isDiff, key, lim, mul, neg, num, partial, pow, primed, relOf, replace, sqrt, sum, sym, symbols, varOrder, walk, withChildren } from './ast';
import { hasCalc } from './calcmoves';
import { dependsOn, substitute, unknowns } from './calculus';
import { changeVariable, differentialsBoth, onlySome } from './general';
import { byParts } from './integrate';
import { longName } from './letters';
import { Checked, CheckedResult, checked, isErr, solvedFor } from './moves';
import { parseExpr } from './parse';
import { solvedForm } from './systems';
import { toText } from './print';
import { newHints } from './simplify';
import { fresh, isInf, isNum, tidy } from './small';

const HOLE = '□', one = () => 1;
const expr = (n: Node): Eq => mkEq(n, num(0), 'expr');
const zero = (n: Node): Eq => mkEq(n, num(0));

/** the letters one counts by: a Σ or ∏ runs over the k already there, not over an x beside it */
const COUNTS = /^[nkijm]$/;
/** what a sign goes over: the expression, a function's rule, the x² of y = x². gap: an equation that holds only at some x
 *  (x² = 2x + 3) is two curves, and what is between them. v: its letter, the aimed one first; vs: all of them;
 *  called: the f of f(x) = …, whose slope has a name, f′(x) */
export interface Ground { f: Node; v: string; vs: string[]; gap?: true; called?: string }
export function groundOf(e: Eq, aimed: string | null = null): Ground | null {
  const of = (f: Node, gap?: true): Ground | null => {
    if (['vec', 'mat', 'set', 'grad'].includes(f.k)) return null;
    const vs = varOrder(unknowns(f).filter(w => dependsOn(f, w) && !longName(w) && !isDiff(w) && !/[′″‴]$|^□$/.test(w)));
    if (!vs.length || vs.some(w => !free(f, w))) return null;
    const v = aimed && vs.includes(aimed) ? aimed : ['x', 't', 'θ'].find(w => vs.includes(w)) ?? vs[0];
    return { f, v, vs, ...(gap ? { gap } : {}) };
  };
  const r = relOf(e);
  if (symbols(e).some(w => /[′″‴]$/.test(w) || isDiff(w))) return null; // (y′ = x y: how y changes, not a height)
  if (r === 'expr') return of(e.lhs);
  if (r === 'def') { const G = of(e.rhs); return G && e.lhs.k === 'call' && G.vs.length === 1 && e.lhs.arg.k === 'sym' && e.lhs.arg.name === G.v ? { ...G, called: e.lhs.name } : G; }
  if (r !== '=') return null;
  const y = solvedFor(e);
  if (y) return of(e.lhs.k === 'sym' && e.lhs.name === y ? e.rhs : e.lhs);
  const vs = unknowns(e);
  if (vs.length !== 1 || hasCalc(e) || !onlySome(e, vs[0])) return null;
  return of(isNum(e.rhs, 0) ? e.lhs : isNum(e.lhs, 0) ? e.rhs : add([e.lhs, neg(e.rhs)]), true);
}
/** is there a w in n that no Σ, ∫, ∏ or lim runs over? */
const free = (n: Node, w: string): boolean => { let f = false; walk(n, m => { if (!f && m.k === 'sym' && m.name === w) f = !(findPath(expr(n), m.id) ?? []).some(p => (p.k === 'sum' || p.k === 'lim' || p.k === 'at' || (p.k === 'int' && !!p.lo)) && p.v === w); }); return f; };

export type Tab = 'Derivatives' | 'Integrals' | 'Limits' | 'Sums' | 'Products' | 'Applications';
/** a card: what it writes (shows: with a, b and n for what is still to be said), and the numbers it asks for first */
export interface Sign { /** the same over f(x), as a book writes it: what its card draws when the real one is too long for it */ brief?: Eq; tab: Tab; key: string; label: string; why: string; shows: Eq; ask?: { prompt: string; hint: string }; first?: true; make: (given: Node[]) => Eq | { error: string } }

/** every sign you can put over it */
export function signsFor(G: Ground): Sign[] {
  const out = over(G);
  if (G.vs.length === 1) over({ ...G, f: call(nameOf(G), sym(G.v)) }).forEach((s, i) => (out[i].brief = s.shows));
  return out;
}
/** what the line is called on the cards: f */
export const nameOf = (G: Ground) => G.called ?? ['f', 'g', 'p'].find(c => !symbols(G.f).includes(c))!;
function over({ f, v, vs, gap, called }: Ground): Sign[] {
  const out: Sign[] = [], F = () => fresh(f), many = vs.length > 1, D = (n: Node, w = v) => (many ? partial(w, n) : deriv(w, n));
  const A = sym('a'), B = sym('b'), N = sym('n'), inf = () => sym('∞');
  const now = (tab: Tab, key: string, label: string, why: string, e: Eq) => out.push({ tab, key, label, why, shows: e, make: () => e });
  const ask = (tab: Tab, key: string, label: string, why: string, prompt: string, hint: string, like: Node[], make: (g: Node[]) => Eq) =>
    out.push({ tab, key, label, why, ask: { prompt, hint: `like ${hint}` }, shows: make(like), make: g => (g.length === like.length ? make(g) : { error: `${like.length === 1 ? 'One value' : `${['Two', 'Three', 'Four', 'Five'][like.length - 2]} values, with commas between them`} here, like ${hint}.` }) });
  const put = (n: Node) => tidy(substitute(F(), v, n));

  /* derivatives */
  const slope = (n: Node, name = called && primed(called)) => (name ? mkEq(call(name, sym(v)), n, 'def') : expr(n));
  const h = vs.includes('h') ? 'k' : 'h', rise = (from: Node, to: Node) => lim(h, num(0), frac(add([to, neg(from)]), sym(h)));
  now('Derivatives', gap ? 'j' : 'd', gap ? 'slope of left − right' : many ? `∂/∂${v}` : 'derivative', many ? `partial derivative in ${v}` : 'derivative', slope(D(F())));
  if (!gap) out[0].first = true;
  for (const w of vs.filter(w => w !== v).slice(0, 3)) now('Derivatives', w, `∂/∂${w}`, `partial derivative in ${w}`, expr(partial(w, F())));
  now('Derivatives', '2', many ? `∂²/∂${v}²` : 'second derivative', 'second derivative', slope(D(D(F())), called && primed(primed(called))));
  if (many) now('Derivatives', 'b', 'mixed second derivative', 'mixed second derivative', expr(partial(vs.find(w => w !== v)!, partial(v, F()))));
  if (!many) {
    now('Derivatives', 'h', 'definition (h → 0)', 'derivative, by its definition', expr(rise(F(), fresh(substitute(f, v, add([sym(v), sym(h)]))))));
    ask('Applications', 's', 'slope at a point', 'slope there', `at ${v} =`, '2', [A], ([a]) => expr(rise(put(a), fresh(substitute(f, v, add([fresh(a), sym(h)]))))));
    now('Applications', 'b', 'inflection (f″ = 0)', 'places where the bend changes', zero(D(D(F()))));
  }

  /* integrals */
  const from = (g: Node, a: Node, b: Node) => int(v, g, fresh(a), fresh(b)), like = COUNTS.test(v) ? '1, ∞' : '0, 2';
  now('Integrals', 'i', many ? `antiderivative in ${v}` : 'antiderivative', 'antiderivative', expr(int(v, F())));
  ask('Integrals', 'a', gap ? 'area between its sides' : many ? `${v} from a to b` : 'from a to b', 'definite integral', 'from, to', like, [A, B], ([a, b]) => expr(from(F(), a, b)));
  for (const w of vs.filter(w => w !== v).slice(0, 2)) now('Integrals', w, `antiderivative in ${w}`, `antiderivative in ${w}`, expr(int(w, F())));
  if (!many) {
    const wide = (a: Node, b: Node) => tidy(add([fresh(b), neg(fresh(a))]));
    ask('Applications', 'v', 'average height', 'average', 'from, to', '0, 2', [A, B], ([a, b]) => expr(isNum(wide(a, b), 1) ? from(F(), a, b) : mul([frac(num(1), wide(a, b)), from(F(), a, b)])));
    if (!gap) {
      ask('Applications', 'g', 'length of the curve', 'length of the curve', 'from, to', '0, 2', [A, B], ([a, b]) => expr(from(sqrt(add([num(1), pow(deriv(v, F()), num(2))])), a, b)));
      ask('Applications', 'r', `around the ${v}-axis`, 'volume it sweeps out', 'from, to', '0, 2', [A, B], ([a, b]) => expr(mul([sym('π'), from(pow(F(), num(2)), a, b)])));
      ask('Applications', 'y', v === 'x' ? 'around the y-axis' : 'around the other axis', 'volume it sweeps out, in shells', 'from, to', '0, 2', [A, B], ([a, b]) => expr(mul([num(2), sym('π'), from(mul([sym(v), F()]), a, b)])));
    }
    ask('Applications', 'n', 'n rectangles', 'area in rectangles', 'from, to, how many', '0, 2, n', [A, B, N], ([a, b, n]) => {
      const i = ['i', 'k', 'j'].find(c => !vs.includes(c) && !symbols(n).includes(c))!, w = tidy(frac(wide(a, b), fresh(n)));
      return expr(sum(i, num(1), fresh(n), mul([fresh(substitute(f, v, tidy(add([fresh(a), tidy(mul([sym(i), fresh(w)]))])))), w])));
    });
  }

  /* limits */
  {
    ask('Limits', 'l', `limit as ${v} →`, 'limit', `${v} →`, '2, or inf', [A], ([a]) => expr(lim(v, fresh(a), F())));
    const to = (key: string, n: Node, side?: '+' | '-') => now('Limits', key, `as ${v} → ${toText(n)}${side === '+' ? ' from the right' : side ? ' from the left' : ''}`, 'limit', expr(lim(v, n, F(), side)));
    to('z', num(0)); to('p', inf()); to('n', neg(inf()));
    ask('Limits', 'r', 'from the right', 'limit from the right', `${v} →`, '2', [A], ([a]) => expr(lim(v, fresh(a), F(), '+')));
    ask('Limits', 'q', 'from the left', 'limit from the left', `${v} →`, '2', [A], ([a]) => expr(lim(v, fresh(a), F(), '-')));
  }

  /* sums and products: counted by k, since x is any number and k a whole one */
  const own = vs.find(w => COUNTS.test(w)), k = own ?? ['k', 'n', 'j'].find(c => !vs.includes(c))!, g = () => (own ? F() : fresh(substitute(f, v, sym(k)))), top = sym(k === 'n' ? 'N' : 'n');
  for (const prod of [false, true]) {
    const tab = prod ? 'Products' : 'Sums', what = prod ? 'product' : 'sum', add1 = (t: Node, lo: Node, hi: Node) => expr(sum(k, fresh(lo), fresh(hi), t, undefined, prod));
    ask(tab, prod ? 'p' : 's', prod ? 'product' : 'sum', what, `${k} from, to`, `1, ${top.name}`, [num(1), top], ([lo, hi]) => add1(g(), lo, hi));
    now(tab, prod ? 'w' : 'z', `infinite ${what}`, `infinite ${what}`, add1(g(), num(1), inf()));
    if (prod) {
      ask(tab, 'o', '1 + each, multiplied', what, `${k} from, to`, `1, ${top.name}`, [num(1), top], ([lo, hi]) => add1(tidy(add([num(1), g()])), lo, hi));
      ask(tab, 'q', 'its log, a sum', 'log of the product', `${k} from, to`, `1, ${top.name}`, [num(1), top], ([lo, hi]) => expr(sum(k, fresh(lo), fresh(hi), fn('ln', g()))));
    } else {
      ask(tab, 'g', 'alternating signs', what, `${k} from, to`, `1, ${top.name}`, [num(1), top], ([lo, hi]) => add1(mul([pow(num(-1), sym(k)), g()]), lo, hi));
      if (!own || !vs.includes('x')) ask(tab, 'j', 'power series', 'power series', `${k} from, to`, '0, ∞', [num(0), inf()], ([lo, hi]) => add1(mul([g(), pow(sym('x'), sym(k))]), lo, hi));
    }
  }
  return out;
}

/* ---------- typed in C's box ---------- */

const SAY = 'Type a sign: d/dt, int_0^1, sum_{k=1}^n, prod, lim x->0; or your own letter for an ∫, like u = x^2 + 1.';
/** what was typed, as signs over □, the line: d/dt, int_0^1, 2π int_0^1 x. Where the line goes can be said with () */
export function signOf(text: string, v: string): Node | { error: string } {
  // a Σ or ∏ just begun counts from 1, without end; any other empty place is still to be filled
  const begun = text.trim().replace(/(sum|prod)_\{([a-z])=\}/g, '$1_{$2=1}').replace(/((?:sum|prod)_\{[^{}]*\}\^)\{□?\}/g, '$1{∞}').replace(/□ ?(?=[a-z] ?->)/g, '');
  if (/lim_\{(□|[a-z]->)?\}|lim$/.test(begun)) return { error: `Say where ${v} goes, like lim ${v}->0.` };
  if (/[_^]\{□?\}/.test(begun)) return { error: 'The other end goes in the empty place.' };
  const s = begun.replace(/\(\s*\)/g, `(${HOLE})`).replace(/^(?:d|∂)$/, `d/d${v}`), whole = /int|∫/.test(s) ? /^(.*\S)??\s*d([a-zA-Zα-ω])$/.exec(s) : null;
  if (!s) return { error: SAY };
  const tries = s.includes(HOLE) ? [s, `${s} d${v}`] : [...(whole && !/\/$/.test(whole[1] ?? '') ? [`${whole[1] ?? ''} ${HOLE} d${whole[2]}`] : []), `${s} ${HOLE}`, `${s} ${HOLE} d${v}`, `${s}(${HOLE})`];
  let why = SAY;
  for (const t of tries) {
    try { const n = parseExpr(t); if (hasCalc(n) && symbols(n).includes(HOLE)) return n; } catch (err) { if (hasSign(s)) why = (err as Error).message; }
  }
  return { error: why };
}
const hasSign = (s: string) => /d\/d|∂|∫|Σ|∏|int|sum|prod|lim/.test(s);

/** the line put where □ is. A Σ or ∏ over a letter of its own counts the line's letter: sum_{k=1}^n over x² adds up k² */
export function signed(S: Node, { f, v, vs }: Ground): Eq | { error: string } {
  // d/dt of something in x: x is a letter that moves with t
  const moving = (n: Node): Node => (n.k === 'deriv' && symbols(n.arg).includes(HOLE) && !dependsOn(f, n.v) ? { ...n, arg: moving(n.arg), dep: vs } : withChildren(n, children(n).map(moving)));
  S = moving(S);
  let g = f, idle: string | null = null;
  walk(S, n => {
    if ((n.k !== 'sum' && n.k !== 'lim') || !symbols(n.arg).includes(HOLE) || dependsOn(g, n.v)) return;
    if (n.k === 'sum' && (vs.length === 1 || !vs.some(w => COUNTS.test(w)))) g = substitute(f, v, sym(n.v));
    else if (!dependsOn(n.arg, n.v)) idle = n.v;
  });
  if (idle) return { error: `There is no ${idle} in ${toText(f)}. ${vs.length > 1 ? `Its letters are ${vs.join(', ')}` : `Its letter is ${vs[0]}`}.` };
  return expr(substitute(S, HOLE, fresh(g)));
}

/* ---------- inside one: the choices that are yours ---------- */

/** the innermost of its kind round the aim, or the first there is */
export function signAt<K extends 'int' | 'sum' | 'lim' | 'deriv'>(e: Eq, sel: string | null, k: K): Extract<Node, { k: K }> | null {
  const path = sel && sel !== 'eq' ? findPath(e, sel) ?? [] : [];
  let t = [...path].reverse().find(n => n.k === k) ?? null;
  walk(path[path.length - 1] ?? e, n => { if (!t && n.k === k) t = n; });
  if (!t) walk(e, n => { if (!t && n.k === k) t = n; });
  return t as Extract<Node, { k: K }> | null;
}
export const swap = (e: Eq, n: Node, to: Node, label: string, conditions?: string[]): CheckedResult =>
  checked(e, { eq: replace(e, n.id, to) as Eq, label, hints: newHints(), factor: one, select: to.id, rule: label, ...(conditions ? { conditions } : {}) });
export const typed = (text: string): Node | { error: string } => { try { return parseExpr(text.replace(/^\s*(-?)inf(inity)?\s*$/i, '$1∞')); } catch (err) { return { error: (err as Error).message }; } };

/** your own letter for an ∫: u = x² + 1 (or only x² + 1), or x = 3 sin θ. side: what to put back at the end */
export function ownLetter(e: Eq, sel: string | null, text: string, taken: string[] = []): { move: Checked; side?: Eq } | { error: string } {
  const T = signAt(e, sel, 'int');
  if (!T) return { error: 'There is no ∫ here to change the letter of.' };
  const m = /^\s*([a-zA-Zα-ω])\s*=(.+)$/.exec(text), g = typed(m ? m[2] : text), used = [...symbols(e), ...taken];
  if ('error' in g) return g;
  const w = m?.[1] ?? ['u', 'w', 's', 'p'].find(c => !used.includes(c))!;
  if (w === T.v ? symbols(g).filter(c => !used.includes(c)).length !== 1 : !dependsOn(g, T.v)) return { error: w === T.v ? `Say ${T.v} with one new letter, like ${T.v} = 3 sin(θ).` : `Your ${w} should have ${T.v} in it, like ${w} = ${T.v}^2 + 1.` };
  if (w !== T.v && used.includes(w)) return { error: `${w} is in use already. Pick another letter.` };
  const name = mkEq(sym(w), g), d = differentialsBoth(name), X = T.v, W = w === X ? symbols(g).find(c => !used.includes(c))! : w;
  if (isErr(d)) return d;
  const solved = (c: string) => (c === w ? g : solvedForm(name, [c])?.expr), r = changeVariable(e, T, d.eq, 'd' + X, 'd' + W, `${w} = ${toText(g)}`, { g: solved(W), h: solved(X) });
  return isErr(r) ? r : { move: { ...r, label: `${w} = ${toText(g)}` }, ...(T.lo ? {} : { side: name }) };
}

/** your own letter for a limit: u = 1/x (or x = 2 + u), and where u goes when x goes there */
export function limitLetter(e: Eq, sel: string | null, text: string, taken: string[] = []): CheckedResult {
  const L = signAt(e, sel, 'lim'), m = /^\s*([a-zA-Zα-ω])\s*=(.+)$/.exec(text), said = typed(m ? m[2] : text), used = [...symbols(e), ...taken];
  if (!L || L.v.includes(',')) return { error: 'There is no limit in one letter here.' };
  if ('error' in said) return said;
  const x = L.v, back = m?.[1] === x, u = back ? symbols(said).find(c => !used.includes(c)) : m?.[1] ?? ['u', 'w', 's', 'p'].find(c => !used.includes(c))!;
  if (!u || (!back && !dependsOn(said, x))) return { error: back ? `Say ${x} with one new letter, like ${x} = 1/u.` : `Your ${u} should have ${x} in it, like ${u} = 1/${x}.` };
  if (used.includes(u)) return { error: `${u} is in use already. Pick another letter.` };
  const solved = solvedForm(mkEq(sym(back ? x : u), fresh(said)), [back ? u : x])?.expr;
  if (!solved) return { error: `${toText(said)} can't be undone, so ${x} stays in it.` };
  const [g, h] = back ? [solved, said] : [said, solved], a = evaluate(L.to, {}), at = (x0: number) => evaluate(g, { [x]: x0 });
  // where u goes: read off g close to the end, and exactly where g has a value there
  const near = [1e-4, 1e-5, 1e-6].map(d => (Number.isFinite(a) ? [at(a - d), at(a + d)] : [at(Math.sign(a) / d)])).map(ys => (L.side && ys.length > 1 ? [ys[L.side === '+' ? 1 : 0]] : ys)), last = near[2];
  if (last.some(y => !Number.isFinite(y)) || Number.isNaN(a)) return { error: `${toText(g)} has no value close to ${toText(L.to)}.` };
  const grows = last.every((y, i) => Math.abs(y) > 1e3 && Math.abs(y) > 5 * Math.abs(near[1][i]) * 0.9), away = last.every(y => Math.sign(y) === Math.sign(last[0]));
  if (grows && !away) return { error: `${toText(g)} goes to ∞ on one side of ${toText(L.to)} and −∞ on the other. Take one side first.` };
  const exact = Number.isFinite(a) ? tidy(substitute(fresh(g), x, fresh(L.to))) : null, goal = grows ? (last[0] < 0 ? neg(sym('∞')) : sym('∞')) : exact && Number.isFinite(evaluate(exact, {})) ? exact : Math.abs(last[0] - Math.round(last[0])) < 1e-3 ? num(Math.round(last[0])) : null;
  if (!goal) return { error: `Where ${toText(g)} goes isn't a number I can write.` };
  const c = evaluate(goal, {}), sides = last.map(y => Math.sign(y - c)), side = grows || !sides.every(s => s === sides[0] && s) ? undefined : sides[0] > 0 ? '+' as const : '-' as const;
  const said1 = tidy(swapOut(L.arg, g, sym(u))), arg = dependsOn(said1, x) ? tidy(substitute(said1, x, h)) : said1;
  return swap(e, L, lim(u, goal, arg, side), back ? `${x} = ${toText(h)}` : `${u} = ${toText(g)}`);
}
/** every place that is written g, as w */
export const swapOut = (n: Node, g: Node, w: Node): Node => (key(n) === key(g) ? fresh(w) : withChildren(n, children(n).map(c => swapOut(c, g, w))));

/** by parts with the u you say: the rest of it is dv */
export function ownParts(e: Eq, sel: string | null, text: string): CheckedResult {
  const T = signAt(e, sel, 'int'), U = typed(text.replace(/^\s*[uf]\s*=/, ''));
  if (!T) return { error: 'By parts is for an ∫.' };
  if ('error' in U) return U;
  if (!dependsOn(U, T.v)) return { error: `Your u should have ${T.v} in it: ${toText(U)} doesn’t change.` };
  const rest = tidy(frac(fresh(T.arg), fresh(U))), two = int(T.v, mul([U, rest]), T.lo && fresh(T.lo), T.hi && fresh(T.hi)), there = replace(e, T.id, two) as Eq, r = byParts(there, U.id);
  if (isErr(r)) return { error: `With u = ${toText(U)} the rest is ${toText(rest)} d${T.v}, and that has no quick ∫. Try the other way round.` };
  return checked(e, r);
}

/** cut in two at c: ∫ from a to c and on to b; Σ and ∏ up to c, and from the one after it */
export function cutAt(e: Eq, sel: string | null, k: 'int' | 'sum', text: string): CheckedResult {
  const T = signAt(e, sel, k), c = typed(text);
  if (!T) return { error: 'There is nothing here to cut.' };
  if ('error' in c) return c;
  if (T.k === 'int') {
    if (!T.lo || !T.hi) return { error: 'Only an ∫ with ends can be cut.' };
    return swap(e, T, add([int(T.v, fresh(T.arg), fresh(T.lo), c), int(T.v, fresh(T.arg), fresh(c), fresh(T.hi))]), `cut at ${T.v} = ${toText(c)}`);
  }
  const S = T as Sum, part = (lo: Node, hi: Node) => sum(S.v, lo, hi, fresh(S.arg), undefined, !!S.prod), [x, lo, hi] = [c, S.lo, S.hi].map(n => evaluate(n, {}));
  if (Number.isFinite(x) && (!Number.isInteger(x) || x < lo || x >= hi)) return { error: `Cut it at a whole number from ${toText(S.lo)} on, before ${toText(S.hi)}.` };
  const two = [part(fresh(S.lo), c), part(tidy(add([fresh(c), num(1)])), fresh(S.hi))];
  return swap(e, S, S.prod ? mul(two) : add(two), `cut after ${S.v} = ${toText(c)}`);
}

/** Σ and ∏ counted from another number: every k inside moves with it */
export function startAt(e: Eq, sel: string | null, text: string): CheckedResult {
  const S = signAt(e, sel, 'sum'), lo = typed(text);
  if (!S) return { error: 'There is no Σ or ∏ here.' };
  if ('error' in lo) return lo;
  const by = tidy(add([fresh(S.lo), neg(fresh(lo))]));
  if (isNum(by, 0)) return { error: `It starts at ${toText(lo)} already.` };
  return swap(e, S, sum(S.v, lo, isInf(S.hi) ? fresh(S.hi) : tidy(add([fresh(S.hi), neg(fresh(by))])), tidy(substitute(fresh(S.arg), S.v, add([sym(S.v), by]))), undefined, !!S.prod), `counted from ${toText(lo)}`);
}

/** the first so many taken out and written in front */
export function takeOut(e: Eq, sel: string | null, text: string): CheckedResult {
  const S = signAt(e, sel, 'sum'), n = Number(text.trim()), lo = S ? evaluate(S.lo, {}) : NaN, hi = S ? evaluate(S.hi, {}) : NaN;
  if (!S) return { error: 'There is no Σ or ∏ here.' };
  if (!Number.isInteger(n) || n < 1 || n > 12) return { error: 'How many to take out: a whole number from 1 to 12.' };
  if (!Number.isInteger(lo)) return { error: `It has to start at a number: this one starts at ${toText(S.lo)}.` };
  if (Number.isFinite(hi) && lo + n > hi) return { error: `There are only ${hi - lo + 1} of them.` };
  const first = Array.from({ length: n }, (_, i) => tidy(substitute(fresh(S.arg), S.v, num(lo + i)))), rest = sum(S.v, num(lo + n), fresh(S.hi), fresh(S.arg), undefined, !!S.prod);
  return swap(e, S, S.prod ? mul([...first, rest]) : add([...first, rest]), `the first ${n} out`);
}

/** Σ and ∏ read from the other end: k is what is left of it (this is how 1 + 2 + … + n is added to itself) */
export function turned(e: Eq, sel: string | null): CheckedResult {
  const S = signAt(e, sel, 'sum');
  if (!S || isInf(S.hi)) return { error: 'Only one that ends can be read from its other end.' };
  return swap(e, S, sum(S.v, fresh(S.lo), fresh(S.hi), tidy(substitute(fresh(S.arg), S.v, add([tidy(add([fresh(S.lo), fresh(S.hi)])), neg(sym(S.v))]))), undefined, !!S.prod), 'read from the other end');
}

/** ∫ with its ends the other way round: −∫ from b to a */
export function endsSwapped(e: Eq, sel: string | null): CheckedResult {
  const T = signAt(e, sel, 'int');
  return T?.lo && T.hi ? swap(e, T, neg(int(T.v, fresh(T.arg), fresh(T.hi), fresh(T.lo))), 'ends the other way round') : { error: 'Only an ∫ with ends can be turned round.' };
}

/** a number in front, and one sign for each term: ∫, lim and d/dx all share these two */
export function eachTerm(e: Eq, sel: string | null, k: 'int' | 'lim' | 'deriv'): CheckedResult {
  const T = signAt(e, sel, k);
  if (!T) return { error: 'There is nothing here to take apart.' };
  const of = (n: Node): Node => ({ ...T, id: fresh(num(0)).id, arg: n, ...(T.k === 'int' && T.lo ? { lo: fresh(T.lo), hi: fresh(T.hi!) } : {}), ...(T.k === 'lim' ? { to: fresh(T.to) } : {}) }) as Node;
  if (T.arg.k !== 'add') return { error: 'It is one term already.' };
  return swap(e, T, add(T.arg.terms.map(t => (t.k === 'neg' ? neg(of(fresh(t.arg))) : of(fresh(t))))), 'one for each term');
}
export function numberOut(e: Eq, sel: string | null, k: 'int' | 'lim' | 'deriv'): CheckedResult {
  const T = signAt(e, sel, k);
  if (!T) return { error: 'There is nothing here to take apart.' };
  const a = T.arg, parts = a.k === 'mul' ? a.factors : a.k === 'neg' ? [num(-1), a.arg] : a.k === 'frac' && !dependsOn(a.den, T.v) ? [frac(num(1), a.den), a.num] : [];
  const still = parts.filter(p => !dependsOn(p, T.v)), rest = parts.filter(p => dependsOn(p, T.v));
  if (!still.length || !rest.length) return { error: 'There is no number to take out.' };
  const many = (ns: Node[]) => (ns.length > 1 ? mul(ns.map(fresh)) : fresh(ns[0]));
  return swap(e, T, mul([tidy(many(still)), { ...T, id: fresh(num(0)).id, arg: many(rest) } as Node]), 'the number out');
}

/** the slope through a log: f is f times the slope of ln f, for a product or a power with x in both places */
export function throughLog(e: Eq, sel: string | null): CheckedResult {
  const D = signAt(e, sel, 'deriv');
  if (!D || !['mul', 'pow', 'frac'].includes(D.arg.k)) return { error: 'Through ln is for a product, a quotient or a power.' };
  return swap(e, D, mul([fresh(D.arg), { ...D, id: fresh(num(0)).id, arg: fn('ln', fresh(D.arg)) } as Node]), 'through its log', [`${toText(D.arg)} > 0`]);
}

/** an ∫ with ends as what it stands for: the limit of n rectangles */
export function asRectangles(e: Eq, sel: string | null): CheckedResult {
  const T = signAt(e, sel, 'int') as Int | null;
  if (!T?.lo || !T.hi || isInf(T.lo) || isInf(T.hi)) return { error: 'Rectangles are for an ∫ with ends.' };
  const used = symbols(T), i = ['i', 'k', 'j'].find(c => !used.includes(c))!, n = ['n', 'N', 'm'].find(c => !used.includes(c))!, w = tidy(frac(tidy(add([fresh(T.hi), neg(fresh(T.lo))])), sym(n)));
  // (its value, by more and more of them: what 64, 128 and 256 say together is far closer than any one)
  const f = (x: number, env: Env) => evaluate(T.arg, { ...env, [T.v]: x }), near = (env: Env, m: number) => { const a = evaluate(T.lo!, env), d = (evaluate(T.hi!, env) - a) / m; let s = 0; for (let j = 1; j <= m; j++) s += f(a + j * d, env); return s * d; };
  if (!Number.isFinite(near(Object.fromEntries(used.map((c, j) => [c, 0.7 + 0.1 * j])), 2))) return { error: 'It has no height at one of its ends, so rectangles need care there.' };
  const made = lim(n, sym('∞'), sum(i, num(1), sym(n), mul([fresh(substitute(T.arg, T.v, tidy(add([fresh(T.lo), tidy(mul([sym(i), fresh(w)]))])))), w])));
  return checked(e, { eq: replace(e, T.id, made) as Eq, label: 'as rectangles', hints: newHints(), factor: one, select: made.id, rule: 'as rectangles', check: env => { const [a, b, c] = [64, 128, 256].map(m => near(env, m)); return [[(4 * (2 * c - b) - (2 * b - a)) / 3, evaluate(T, env)]]; } });
}
