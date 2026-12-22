// Which picture C shows: what the section is about, drawn, and what each of its moves does to that
// picture. A move is told by its rule (or its name), and what it works along is read from its name, as
// the engine wrote it: "by parts: u = x", "x = 3 sin(θ)".
import { Eq, Node, Int, Lim, Sum, Deriv, beside, children, dOf, eq as mkEq, evaluate, find, num, relOf, sym, symbols, walk, withChildren, CONSTS } from '../engine/ast';
import { compile } from '../engine/compile';
import { parseExpr } from '../engine/parse';
import { toText } from '../engine/print';
import { crossingOf, nextGuess } from '../engine/newton';
import { surfaceOf } from '../engine/surfaces';
import { matrixPicture } from '../graph/matrix';
import type { Fn1 } from '../graph/sample';
import { bisect } from '../graph/sample';
import { Bend, chainScene, limitScene, productScene, slopeScene } from './slope';
import { Turn, asFn, integralScene } from './integral';
import { sumScene, taylorScene, telescopeScene } from './series';
import { fieldScene, gone, matrixScene, slopesScene, swingScene } from './flat';
import { OnHill, hillScene } from './hill';
import { Along, relationScene } from './relation';
import { given, said } from './given';
import { Scene, name, part } from './scene';
import { Ride, curveScene } from './curve';
import { Ask, arrowScene } from './arrows';
import { calcVars, entries, hasCalc } from '../engine/calcmoves';
import { arrowIn, curveOf } from '../engine/curves';
import { alongAt, alongIn, pathUnder, saidOf, summedAlong } from '../engine/along';
import { fieldIn, fieldTyped, onPath, overPath, potential } from '../engine/fields';
import { workScene } from './work';
import { Region, regionOf } from '../engine/regions';
import { Cut, regionScene } from './region';
import { css } from '../graph/paint';

/** a move as its card has it: its key, its name, its rule and the equation it makes; typed: what its card was given so far;
 *  made: the new line it adds instead */
export interface Told { key: string; label: string; rule?: string; eq?: Eq; typed?: string; made?: Node }

/** the picture of a section for this equation (`aim`: the piece aimed at), and of one of its moves. work: the other
 *  lines, for a guess that is a guess of one of them; from: the line this one was worked out of */
export function sceneFor(section: string, eq: Eq, aim: string | null, v: string | null, m: Told | null, work: Eq[] = [], from?: Eq): Scene | null {
  // bounds or a target typed so far: the picture of what they give
  if (m?.typed && m.eq && (section === 'Integrals' || section === 'Limits')) return sceneFor(section, m.eq, null, v, section === 'Limits' ? { key: 'p', label: m.label } : null);
  try {
    switch (section) {
      case 'Integrals': return alongAt(eq, aim) ? curved(eq, aim, m, work) : several(eq) ? hills(eq, m, work) : integrals(eq, aim, v, m);
      case 'Derivatives': return several(eq) ? hills(eq, m, work) : slopes(eq, aim, v, m, work);
      case 'Limits': return limits(eq, aim, v, m);
      case 'Sums': case 'Products': return series(eq, aim, v, m);
      case 'Differential equations': return odes(eq, m);
      case 'Vectors': return vectors(eq, m, work, from);
      case 'Matrices': return matrices(eq, m);
    }
  } catch { /* a picture is never worth an error: C works without one */ }
  return null;
}

/** a height over a plane: z = f(x, y), or an expression in two letters */
const several = (e: Eq) => !hasCalc(e) && !letters(e).some(s => /′$|″$/.test(s)) && (relOf(e) === '=' ? !!surfaceOf(e) : has(e, 'grad') || calcVars(e).length === 2);

/** the piece of this kind the aim is on or in, else the first */
function target<K extends Node['k']>(eq: Eq, aim: string | null, k: K): Extract<Node, { k: K }> | null {
  let hit: Node | null = null;
  const at = aim && aim !== 'eq' ? find(eq, aim) : null;
  walk(at ?? eq, n => { if (!hit && n.k === k) hit = n; });
  if (!hit) walk(eq, n => { if (!hit && n.k === k) hit = n; });
  return hit as Extract<Node, { k: K }> | null;
}
const bodyOf = (e: Eq): Node | null => (relOf(e) === 'expr' ? e.lhs : relOf(e) === 'def' ? e.rhs : relOf(e) === '=' && e.lhs.k === 'sym' && !symbols(e.rhs).includes(e.lhs.name) ? e.rhs : null);
const letters = (e: Node) => symbols(e).filter(s => !(s in CONSTS));
/** the picture is of numbers: which ones the other letters stand for in it, small in its corner */
const noted = (s: Scene | null, values: Record<string, number>): Scene | null => (s && Object.keys(values).length ? { ...s, draw(c, W, H, t, i) { s.draw(c, W, H, t, i); name(c, said(values), 9, 11, css('--muted'), 11.5, part(i, 0.6, 1), 'left'); } } : s);
const has = (n: Node, k: Node['k']) => { let f = false; walk(n, m => { if (m.k === k) f = true; }); return f; };
const letterOf = (n: Node, v: string | null) => (v && symbols(n).includes(v) ? v : symbols(n).find(s => !(s in CONSTS)) ?? v ?? 'x');
/** "u = x²" in a move's name: the letter and what it stands for */
function named(label: string): { letter: string; g: Node } | null {
  const m = /(?:^|[:\s])([A-Za-zα-ωθ]) = (.+?)(?:, |$)/.exec(label);
  try { return m ? { letter: m[1], g: parseExpr(m[2]) } : null; } catch { return null; }
}

/* ---------- ∫ ---------- */

/** ∫_C 𝐅·d𝐫 before its path is in: the path in the field, as far as something says what they are */
function curved(eq: Eq, aim: string | null, m: Told | null, work: Eq[]): Scene | null {
  const n = alongAt(eq, aim), S = n && saidOf(alongIn(n.name)!, work);
  const { path, on, ends } = S ?? {};
  if (!path) return on?.field ? field(mkEq(on.n, num(0), 'expr'), null) : null;
  return (on && working(path.r, path.v, onPath(on.n, path), on.field ? on.n : null, ends?.map(x => evaluate(x, {})) ?? [], !!m)) ?? along(path.r, path.v, ['still', ''], []);
}

function integrals(eq: Eq, aim: string | null, v: string | null, m: Told | null): Scene | null {
  const T: Pick<Int, 'arg' | 'v' | 'lo' | 'hi'> | null = target(eq, aim, 'int') ?? (() => {
    const F = target(eq, aim, 'at');
    if (F) return null;
    const b = bodyOf(eq); return b && !has(b, 'mat') ? { arg: b, v: letterOf(b, v) } : null;
  })();
  if (!T) return null;
  const D = regionOf(eq, aim);
  if (D) return doubled(D, m);
  // a length or a vector under it: the path itself
  let P: ReturnType<typeof pathUnder> = null;
  walk(T.arg, n => { P ??= pathUnder(n); });
  const ends = T.lo && T.hi ? [T.lo, T.hi].map(b => evaluate(b, {})) : [];
  // a field beside it (F·dr), or a height (f ds): what is added up along the path
  const S = T.arg.k === 'mul' && P ? summedAlong(T) : null, W = S && working(S.r, T.v, S.of, null, ends, !!m);
  if (W) return W;
  if (P) return along((P as { r: Node }).r, T.v, m ? RIDES.a : ['still', ''], ends);
  if (entries(T.arg)) return along(T.arg, T.v, m ? RIDES.i : ['still', '']);
  const told = againstD(T, m) ?? (m ? turnOf(T, m) : { turn: { k: 'still' } as Turn, say: '' });
  return integralScene(T, told.turn, told.say);
}
/** ∫∫ over a region: cut the way it is written, or the way the move cuts it */
function doubled(D: Region, m: Told | null): Scene | null {
  const values = given(D.T, [D.u, D.w]), up = D.w === 'y' || D.u === 'x', polar = D.u === 'θ' || D.w === 'θ';
  const [cut, say]: [Cut, string] = !m ? ['still', ''] : m.rule === 'polar' ? ['polar', 'rings and wedges: a cell is dr by r dθ, so wider further out']
    : m.rule === 'other order' ? ['across', polar ? 'the same region, cut the other way' : `the same region, cut ${up ? 'across' : 'upwards'}`] : ['along', `along each strip first, then the strips side by side`];
  return noted(regionScene(D, cut, say), values);
}
/** ∫ f d(g): its strips stand along g already, and by parts is the rest of the box; on its way there, from dx */
function againstD(T: Pick<Int, 'arg' | 'v' | 'lo' | 'hi'>, m: Told | null): { turn: Turn; say: string } | null {
  const I = { ...T, k: 'int', id: '' } as Int, D = dOf(I), short = (g: Node) => toText(g).replace(/\^(\d)/g, (_, d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]);
  if (D) {
    if (m?.rule === 'by parts') return { turn: { k: 'parts', u: asFn(beside(I), T.v), v: asFn(D.arg, T.v) }, say: 'the whole box u v, less the other side ∫ v du' };
    if (m?.rule !== 'under the d') return m ? null : { turn: { k: 'along', u: asFn(D.arg, T.v), letter: short(D.arg), done: true }, say: '' };
  }
  const to = m?.rule === 'under the d' && m.eq ? target(m.eq, null, 'int') : null, next = to && dOf(to);
  return next ? { turn: { k: 'along', u: asFn(next.arg, T.v), letter: short(next.arg) }, say: `the same strips, measured along ${short(next.arg)}` } : null;
}
function turnOf(T: Pick<Int, 'arg' | 'v' | 'lo' | 'hi'>, m: Told): { turn: Turn; say: string } {
  const n = named(m.label), still = { turn: { k: 'still' } as Turn, say: '' };
  if (m.rule === 'by parts' && n) {
    const U = asFn(n.g, T.v), f = asFn(T.arg, T.v), dv: Fn1 = x => f(x) / U(x);
    return { turn: { k: 'parts', u: U, v: areaOf(dv) }, say: 'the whole box u v, less the other side ∫ v du' };
  }
  if (n && n.letter === T.v) {
    // x = g(θ): measured along θ, which is g undone
    const t = symbols(n.g).find(s => !(s in CONSTS));
    if (t) { const g = compile(n.g, [t]); return { turn: { k: 'along', u: undo(g), letter: t }, say: `the same strips, measured along ${t}` }; }
  }
  if (n && (m.key === 'u' || symbols(n.g).includes(T.v))) return { turn: { k: 'along', u: asFn(n.g, T.v), letter: n.letter }, say: `the same strips, measured along ${n.letter}` };
  if (m.rule === 'reflect') return { turn: { k: 'mirror', both: false }, say: 'the same area, read from the other end' };
  if (m.rule === 'average with its reflection' || m.rule === 'symmetry') return { turn: { k: 'mirror', both: true }, say: 'averaged with its own reflection' };
  if (m.rule === 'other axis') return { turn: { k: 'heights' }, say: 'the same area, cut by height' };
  if (m.key === 'a' || m.key === 'i' || m.key === 'g' || m.key === 'k' || m.rule === 'known integral') return m.eq && has(m.eq.lhs, 'int') ? still : { turn: { k: 'grow' }, say: 'the area so far, drawn as a height' };
  return still;
}
/** the area under f from 0.0001 on, by Simpson on a grid kept between calls */
function areaOf(f: Fn1): Fn1 {
  const step = 0.01, at = new Map<number, number>([[0, 0]]);
  const piece = (a: number, b: number) => { const p = (x: number) => [x, x - 1e-6, x + 1e-6].map(f).find(Number.isFinite) ?? 0; return (b - a) / 6 * (p(a) + 4 * p((a + b) / 2) + p(b)); };
  const grid = (k: number): number => { let s = at.get(k); if (s !== undefined) return s; const d = Math.sign(k); let j = k; while (!at.has(j)) j -= d; s = at.get(j)!; while (j !== k) { s += piece(j * step, (j + d) * step); j += d; at.set(j, s); } return s; };
  return x => { const k = Math.trunc(x / step); return grid(k) + piece(k * step, x); };
}
/** the inverse of a function that keeps going one way near 0 */
function undo(g: Fn1): Fn1 {
  const R = Math.PI / 2;
  return x => { for (const [a, b] of [[-R, R], [0, 8], [-8, 0]]) { if (Math.abs(g(b) - x) < 1e-9) return b; if (Math.abs(g(a) - x) < 1e-9) return a; const r = (g(a) < x) !== (g(b) < x) ? bisect(t => g(t) - x, a, b) : null; if (r !== null && Number.isFinite(r)) return r; } return NaN; };
}

/* ---------- d/dx ---------- */

function slopes(eq: Eq, aim: string | null, v: string | null, m: Told | null, work: Eq[]): Scene | null {
  const D = target(eq, aim, 'deriv') as Deriv | null, P = D && pathUnder(D);
  if (P) return along(P.r, P.v, !m ? ['still', ''] : P.times > 1 ? ['turned', 'how its velocity changes, over that moment'] : RIDES.d);
  const X = D ? null : crossingOf(eq), guess = D || X ? null : nextGuess(eq, work);
  if (guess) return slopeScene(guess.of.f, guess.of.v, m?.key === 'n' ? 'newton' : 'guess', m?.key === 'n' ? 'down the tangent to the axis, and again from there' : '', evaluate(guess.from, {}));
  if (X) return m?.key === 'n' ? slopeScene(X.f, X.v, 'newton', 'down the tangent to the axis, and again from there', numbersIn(m.typed)[0]) : slopeScene(X.f, X.v, 'still', m ? 'it holds where the curve crosses 0' : '');
  const body = D?.arg ?? bodyOf(eq);
  if (letters(eq).some(s => /′$|″$|^d[a-zα-ω]$/.test(s))) return odes(eq, m);
  if (!D && relOf(eq) === '=' && (!body || m?.key === 't')) return related(eq, v, m);
  if (!body || has(body, 'mat') || has(body, 'vec')) return null;
  const x = D?.v ?? letterOf(body, v), rule = m?.label ?? '';
  if (D && (body.k === 'mul' || /product/.test(rule)) && m?.key === 'd' && /product/.test(rule)) return productScene('u grows by du and v by dv: two new edges');
  if (D && m?.key === 'd' && /chain/.test(rule)) { const inner = innerOf(body, x); if (inner) return chainScene(inner, body, x, 'one stretch after the other: the slopes multiply'); }
  const rest = given(body, [x]);
  if (Object.keys(rest).length > 3) return null;
  const [bend, say]: [Bend, string] = !m ? ['still', '']
    : m.key === 'm' ? ['flat', 'where the tangent lies flat']
    : m.key === 'l' ? ['touch', 'two points close up on one, and the line through them is the one that touches']
    : m.key === 'h' ? ['secant', 'the second point slides into the first']
    : m.key === 'k' ? ['step', `a step d${x} along, and dy up the tangent`]
    : ['tangent', 'the slope at each point is the height of the derivative'];
  return noted(slopeScene(body, x, bend, say, m?.key === 'l' ? numbersIn(m.typed)[0] : undefined), rest);
}
/** an equation between letters, by v (or its first) and the letter that goes with it */
function related(eq: Eq, v: string | null, m: Told | null): Scene | null {
  // V = πr²h goes by r, against V; a card says which letter it goes by itself (d/dr)
  const all = letters(eq), b = bodyOf(eq), by = [/^d\/d(\S+)/.exec(m?.label ?? '')?.[1], m?.key === 't' ? null : v].find(s => s && letters(b ?? eq).includes(s)), x = by ?? letters(b ?? eq)[0], y = eq.lhs.k === 'sym' && eq.lhs.name !== x ? eq.lhs.name : all.find(s => s !== x);
  if (!y || all.length > 5 || has(eq, 'mat') || has(eq, 'vec') || has(eq, 'deriv') || has(eq, 'int')) return null;
  const rest = { ...given(eq.lhs, [x, y]), ...given(eq.rhs, [x, y]) };
  const [along, say]: [Along, string] = !m ? ['still', '']
    : m.key === 't' ? ['rates', 'both move, but the point stays on the curve: that ties their rates']
    : m.key === 'k' ? ['step', `a step d${x} along, and the d${y} that keeps to the curve`]
    : m.key === 'l' ? ['touch', 'where it is at that point, and the way it is going there']
    : ['roll', `the slope where you stand: it takes both ${x} and ${y}`];
  const at = m?.key === 'l' ? numbersIn(m.typed) : [];
  return noted(relationScene([eq.lhs, eq.rhs], [x, y], along, say, at.length === 2 ? [at[0], at[1]] : undefined), rest);
}
/** what is inside: g in f(g(x)) */
function innerOf(n: Node, x: string): Node | null {
  if (n.k === 'mul') { for (const f of n.factors) { const g = innerOf(f, x); if (g) return g; } return null; }
  if (n.k === 'neg') return innerOf(n.arg, x);
  const g = n.k === 'fn' ? n.arg : n.k === 'sqrt' ? n.arg : n.k === 'pow' ? (symbols(n.exp).includes(x) ? n.exp : n.base) : n.k === 'frac' ? (symbols(n.den).includes(x) ? n.den : n.num) : null;
  return g && g.k !== 'sym' && symbols(g).includes(x) ? g : null;
}

/* ---------- lim ---------- */

function limits(eq: Eq, aim: string | null, v: string | null, m: Told | null): Scene | null {
  const L = target(eq, aim, 'lim') as Lim | null;
  if (!L) { const b = bodyOf(eq); return b ? limitScene(b, letterOf(b, v), 1, NaN, 'still', '') ?? null : null; }
  if (symbols(L).some(s => s !== L.v && !(s in CONSTS))) return null;
  if (entries(L.arg)) return along(L.arg, L.v, m ? RIDES.l : ['still', ''], [evaluate(L.to, {})]);
  const to = evaluate(L.to, {}), value = evaluate(L, {});
  if (!m) return limitScene(L.arg, L.v, to, value, 'still', '');
  if (m.key === 'l' && L.arg.k === 'frac' && Number.isFinite(to)) return limitScene(L.arg, L.v, to, value, 'closer', 'close up, both are straight: only their slopes count', [L.arg.num, L.arg.den]);
  if (!Number.isFinite(to)) return limitScene(L.arg, L.v, to, value, m.key === 'p' ? 'approach' : 'away', 'from far away, only the biggest powers show');
  return limitScene(L.arg, L.v, to, value, 'approach', m.key === 'p' ? 'both sides head for the same height' : 'rewritten, but heading for the same height');
}

/* ---------- Σ ---------- */

function series(eq: Eq, aim: string | null, v: string | null, m: Told | null): Scene | null {
  const S0 = target(eq, aim, 'sum') as Sum | null, S = S0?.prod ? { ...S0, prod: undefined } : S0; // (a ∏: its factors, side by side)
  if (S && S0?.prod) m = null;
  if (!S) { const b = bodyOf(eq); return b && !has(b, 'mat') ? taylorScene(b, letterOf(b, v), Number.isFinite(asFn(b, letterOf(b, v))(0)) ? 0 : 1, m ? 'each new power holds on to the curve for longer' : '') : null; }
  // to n: drawn to 8
  const free = letters(S).filter(s => s !== S.v);
  if (free.length > 2) return null;
  if (free.length) {
    const upTo = letters(S.hi), values = Object.fromEntries(free.map(s => [s, upTo.includes(s) ? 8 : 0.7]));
    return noted(series({ ...eq, lhs: valued(S, values), rhs: num(0), rel: 'expr' }, null, v, m), values);
  }
  if (m && /telescop/.test(m.label)) {
    const b = halfOf(S.arg);
    if (b) return telescopeScene(b.node, S.v, evaluate(S.lo, {}), 'each piece is taken away again by the next', b.first);
  }
  const stacks = !!m && (m.rule === 'known sum' || m.rule === 'geometric series' || m.key === 'k' || m.key === 'm' || m.key === 'x');
  return sumScene(S, stacks ? 'stack' : 'still', stacks ? 'the terms climb onto each other, to the total' : '');
}
/** n with numbers for some of its letters */
const valued = (n: Node, values: Record<string, number>): Node => (n.k === 'sym' && n.name in values ? num(values[n.name]) : withChildren(n, children(n).map(k => valued(k, values))));
/** b(k) of b(k) − b(k + 1), when the term is written as a difference */
function halfOf(n: Node): { node: Node; first: boolean } | null {
  if (n.k !== 'add' || n.terms.length !== 2) return null;
  const [p, q] = n.terms;
  if (q.k === 'neg') return { node: p, first: true };
  if (p.k === 'neg') return { node: q, first: true };
  return null;
}

/* ---------- more letters ---------- */

function hills(eq: Eq, m: Told | null, work: Eq[]): Scene | null {
  const over = m?.key === 'w' ? overPath(eq, 2) : null, path = over && work.map(e => curveOf(e)).find(c => c && !c.order && entries(c.r)!.length === 2);
  const typed = over && typedAlong(m!);
  if (typed) return working(typed.r, typed.v, typed.of, null, typed.ends, true);
  if (over && path) return working(path.r, path.v, onPath(over.n, path), null, [], true);
  const S = surfaceOf(eq), b = bodyOf(eq), G = S?.f ?? (b?.k === 'grad' ? b.arg : b), vs = S?.vs ?? (G ? symbols(G).filter(s => !(s in CONSTS)).sort() : []);
  if (!G || vs.length !== 2 || has(G, 'vec') || symbols(G).some(s => !vs.includes(s) && !(s in CONSTS))) return null;
  const given = numbersIn(m?.typed), still: OnHill = { k: 'still' };
  const [on, say]: [OnHill, string] = !m ? [still, '']
    : m.key === 'n' ? [{ k: 'up' }, 'the gradient points straight up the slope']
    : m.key === 'm' ? [{ k: 'flat' }, 'where the ground is level: no way up']
    : m.key === 'd' ? [{ k: 'walk', along: m.label.includes(`∂${vs[1]}`) ? 1 : 0 }, `walk along ${m.label.includes(`∂${vs[1]}`) ? vs[1] : vs[0]}, the other held still`]
    : m.key === 'p' ? [{ k: 'touch', at: given.length === 2 ? [given[0], given[1]] : undefined }, 'as steep as the ground, both ways, where it touches']
    : m.key === 'a' ? [{ k: 'fill', box: given.length === 4 ? given : undefined }, 'columns under it, thinner and thinner']
    : [still, ''];
  return hillScene(G, vs, on, say);
}
/** the numbers typed so far: "1, 2" */
function numbersIn(text = ''): number[] {
  const out = text.split(',').map(s => { try { return evaluate(parseExpr(s), {}); } catch { return NaN; } });
  return out.every(Number.isFinite) ? out : [];
}
function odes(eq: Eq, m: Told | null): Scene | null {
  eq = primed(eq);
  const all = letters(eq), high = all.find(s => /″$/.test(s)), p = all.find(s => /′$/.test(s));
  if (all.some(s => /‴$/.test(s)) || !(high ?? p)) return null;
  const y = (high ?? p)!.slice(0, -1), x = all.find(s => s !== p && s !== high && s !== y && /^[xt]$/.test(s)) ?? all.find(s => s !== p && s !== high && s !== y && !high) ?? (high ? 't' : 'x');
  if (high) return swingScene(eq, y, x, m ? 'let go from a height: its own height and speed say how it bends' : '');
  return slopesScene(eq, [x, y, p!], m ? 'every solution runs along the slopes' : '');
}
/** dy/dx, or dy and dx apart, as y′ */
function primed(eq: Eq): Eq {
  const ds = letters(eq).filter(s => /^d[a-zα-ω]$/.test(s)), [dy, dx] = ds.length === 2 ? (eq.lhs.k === 'sym' || !symbols(eq.lhs).includes(ds[1]) ? ds : ds.reverse()) : [];
  const go = (n: Node): Node => (n.k === 'deriv' && n.arg.k === 'sym' ? sym(`${n.arg.name}′`) : n.k === 'deriv' && n.arg.k === 'deriv' && n.arg.arg.k === 'sym' ? sym(`${n.arg.arg.name}″`) : n.k === 'sym' && n.name === dy ? sym(`${dy.slice(1)}′`) : n.k === 'sym' && n.name === dx ? num(1) : withChildren(n, children(n).map(go)));
  return go(eq) as Eq;
}
/** the same of what a card makes, once enough is typed */
function typedAlong(m: Told): { r: Node; v: string; of: Node; ends: number[] } | null {
  const T = m.eq ? target(m.eq, null, 'int') : null, S = T?.lo && T.hi ? summedAlong(T) : null;
  return S && { ...S, v: T!.v, ends: [T!.lo!, T!.hi!].map(b => evaluate(b, {})) };
}
/** the field typed before the ends: −y, x, 0, 2π */
function typedField(text: string | undefined, size: number): Node | null {
  try { const t = fieldTyped((text ?? '').split(',').map(s => parseExpr(s)), size); return 'error' in t ? null : t.F; } catch { return null; }
}
function working(r: Node, v: string, of: Node, everywhere: Node | null, ends: number[], going: boolean): Scene | null {
  return workScene(r, v, of, everywhere, ends, going, !going ? '' : entries(of) ? 'as much of the field as goes the path’s way, added up along it' : 'a wall along the path, as high as f is there');
}
function field(eq: Eq, m: Told | null): Scene | null {
  const F = fieldIn(eq), items = F && entries(F);
  if (!items) return null;
  if (m?.key === 'p') { const f = potential(F); if (!('error' in f)) return fieldScene(items, ['x', 'y', 'z'].slice(0, items.length), 'levels', 'the heights of f: the field climbs straight across them', items.length === 2 ? f.lhs : null); }
  const names = items.length === 3 ? ['x', 'y', 'z'] : ['x', 'y'], what = !m ? 'still' : m.key === 'v' ? 'swell' : m.key === 'w' ? 'spin' : 'still';
  return fieldScene(items, names, what, what === 'swell' ? 'does a ring of dust swell as it is carried?' : what === 'spin' ? 'does a ring of dust turn as it is carried?' : '');
}
/** what each card of a path does to it */
const RIDES: Record<string, [Ride, string]> = {
  d: ['velocity', 'to a point a moment later, over that moment'], s: ['speed', 'how long its velocity is, all along it'], u: ['unit', 'the way it goes, and always one long'],
  a: ['pulled', 'the path, pulled straight'], t: ['touch', 'two points close up on one, and the line through them is the one that touches'], k: ['bend', 'the circle that fits it best: the smaller, the more it bends'],
  i: ['added', 'its arrows laid tip to tail'], b: ['added', 'its arrows laid tip to tail'], l: ['near', 'both sides head for the same place'],
};
const ASKS: Record<string, [Ask, string]> = {
  n: ['long', 'its two steps are the sides of a right triangle'], u: ['one', 'the same way, one long'], a: ['angle', 'how far one turns to reach the other'], o: ['dot', 'the shadow of one on the other, times how long that one is'],
  p: ['shadow', 'straight down onto the other one'], x: ['cross', 'square to both, and as long as the area between them'],
};
function vectors(eq: Eq, m: Told | null, work: Eq[], from?: Eq): Scene | null {
  const C = curveOf(eq, from), A = arrowIn(eq), F = C ? null : fieldIn(eq);
  // a path in a field, one of them on another line
  const path = m?.key === 'a' && F ? work.map(e => curveOf(e)).find(c => c && !c.order && entries(c.r)!.length === entries(F)!.length) : C, on = m?.key === 'w' && C ? work.map(e => overPath(e, entries(C.r)!.length)).find(o => o) : F && { field: true, n: F };
  const typed = m && m.key === (F ? 'a' : 'w') ? typedAlong(m) : null;
  if (typed) { const s = working(typed.r, typed.v, typed.of, F ?? (on?.field ? on.n : typedField(m!.typed, entries(typed.r)!.length)), typed.ends, true); if (s) return s; }
  if (m && path && on && m.key === (F ? 'a' : 'w')) { const s = working(path.r, path.v, onPath(on.n, path), on.field ? on.n : null, [], true); if (s) return s; }
  if (C) return along(C.r, C.v, m?.key === 'd' && C.order ? ['turned', 'how its velocity changes, over that moment'] : m && RIDES[m.key] || ['still', ''], numbersIn(m?.typed));
  if (!A) return field(eq, m);
  const all = given(A, []), at = (n: Node) => entries(n)!.map(x => evaluate(x, all)), a = at(A);
  // the other one is in what the card makes
  let b: number[] | null = null;
  const made = m?.eq ?? m?.made;
  if (made && 'aopx'.includes(m!.key)) walk(made, n => { if (n.k === 'vec' && n.items.length === a.length) { const q = at(n); if (!b && String(q) !== String(a)) b = q; } });
  const [ask, say] = m && ASKS[m.key] || ['still', ''];
  return noted(arrowScene(a, b, ask as Ask, m?.key === 'n' && a.length === 3 ? 'three steps, one along each axis' : say), all);
}
function along(r: Node, v: string, [ride, say]: [Ride, string], at: number[] = []): Scene | null {
  const rest = given(r, [v]);
  return Object.keys(rest).length > 3 ? null : noted(curveScene(r, v, rest, ride, say, at), rest);
}
function matrices(eq: Eq, m: Told | null): Scene | null {
  // A = [1 2; 3 4] is the picture of its matrix
  const plain = (e: Eq): Eq => (e.rhs.k === 'mat' && e.lhs.k === 'sym' ? { ...e, lhs: e.rhs, rhs: num(0), rel: 'expr' } : e);
  const P = matrixPicture(plain(eq));
  if (!P) return null;
  if (!m) return matrixScene(P, null, '');
  const Q = m.eq ? matrixPicture(plain(m.eq)) : null, system = P.kind === 'lines' || P.kind === 'planes';
  if (system) return matrixScene(P, m.key === 'r' ? solved(P) : Q, m.key === 'k' ? '' : P.at ? 'the row turns about the solution, which stays put' : 'the row turns; what they share stays put');
  if (m.key === 'd') return matrixScene(P, null, P.kind === 'map' ? 'how many times bigger areas get' : 'how many times bigger volumes get', 'area');
  if (m.key === 'i') return matrixScene(P, null, 'the way back to where the arrows began', 'back');
  if (m.key === 'p') { const s = matrixScene(P, null, 'turn onto its own directions, stretch along them, and turn back', 'apart'); if (s) return s; }
  if (m.key === 'n' && P.kind === 'map') return matrixScene(P, null, gone(P.rows) ? 'every point of this line lands on 0' : 'only 0 lands on 0', 'lost');
  if (m.key === 'v' || m.key === 'w') return matrixScene(P, null, 'the directions it only stretches', 'keeps');
  if (m.key === 't') return matrixScene(P, null, 'rows and columns trade places', 'mirror');
  return matrixScene(P, Q, m.eq && Q ? 'the rows as they become' : '');
}
/** the system fully reduced, when it has one answer */
const solved = (P: NonNullable<ReturnType<typeof matrixPicture>>) => (P.at ? { ...P, rows: P.rows.map((r, i) => r.map((_, j) => (j === r.length - 1 ? P.at![i] ?? 0 : i === j ? 1 : 0))) } : null);
