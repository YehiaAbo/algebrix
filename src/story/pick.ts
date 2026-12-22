// Which picture C shows: what the section is about, drawn, and what each of its moves does to that
// picture. A move is told by its rule (or its name), and what it works along is read from its name, as
// the engine wrote it: "by parts: u = x", "x = 3 sin(θ)".
import { Eq, Node, Int, Lim, Sum, Deriv, beside, dOf, evaluate, find, relOf, symbols, walk, CONSTS } from '../engine/ast';
import { compile } from '../engine/compile';
import { parseExpr } from '../engine/parse';
import { toText } from '../engine/print';
import { crossingOf, nextGuess } from '../engine/newton';
import { surfaceOf } from '../engine/surfaces';
import { matrixPicture } from '../graph/matrix';
import type { Fn1 } from '../graph/sample';
import { bisect } from '../graph/sample';
import { chainScene, limitScene, productScene, slopeScene } from './slope';
import { Turn, asFn, integralScene } from './integral';
import { sumScene, taylorScene, telescopeScene } from './series';
import { fieldScene, matrixScene, slopesScene } from './flat';
import { OnHill, hillScene } from './hill';
import type { Scene } from './scene';

/** a move as its card has it: its key, its name, its rule and the equation it makes; typed: what its card was given so far */
export interface Told { key: string; label: string; rule?: string; eq?: Eq; typed?: string }

/** the picture of a section for this equation (`aim`: the piece aimed at), and of one of its moves. work: the other
 *  lines, for a guess that is a guess of one of them */
export function sceneFor(section: string, eq: Eq, aim: string | null, v: string | null, m: Told | null, work: Eq[] = []): Scene | null {
  // bounds or a target typed so far: the picture of what they give
  if (m?.typed && m.eq && (section === 'Integrals' || section === 'Limits')) return sceneFor(section, m.eq, null, v, section === 'Limits' ? { key: 'p', label: m.label } : null);
  try {
    switch (section) {
      case 'Integrals': return integrals(eq, aim, v, m);
      case 'Derivatives': return slopes(eq, aim, v, m, work);
      case 'Limits': return limits(eq, aim, v, m);
      case 'Series': return series(eq, aim, v, m);
      case 'Several variables': return hills(eq, m);
      case 'Differential equations': return odes(eq, m);
      case 'Vector fields': return field(eq, m);
      case 'Matrices': return matrices(eq, m);
    }
  } catch { /* a picture is never worth an error: C works without one */ }
  return null;
}

/** the piece of this kind the aim is on or in, else the first */
function target<K extends Node['k']>(eq: Eq, aim: string | null, k: K): Extract<Node, { k: K }> | null {
  let hit: Node | null = null;
  const at = aim && aim !== 'eq' ? find(eq, aim) : null;
  walk(at ?? eq, n => { if (!hit && n.k === k) hit = n; });
  if (!hit) walk(eq, n => { if (!hit && n.k === k) hit = n; });
  return hit as Extract<Node, { k: K }> | null;
}
const bodyOf = (e: Eq): Node | null => (relOf(e) === 'expr' ? e.lhs : relOf(e) === 'def' ? e.rhs : relOf(e) === '=' && e.lhs.k === 'sym' && !symbols(e.rhs).includes(e.lhs.name) ? e.rhs : null);
const has = (n: Node, k: Node['k']) => { let f = false; walk(n, m => { if (m.k === k) f = true; }); return f; };
const letterOf = (n: Node, v: string | null) => v ?? symbols(n).find(s => !(s in CONSTS)) ?? 'x';
/** "u = x²" in a move's name: the letter and what it stands for */
function named(label: string): { letter: string; g: Node } | null {
  const m = /(?:^|[:\s])([A-Za-zα-ωθ]) = (.+?)(?:, |$)/.exec(label);
  try { return m ? { letter: m[1], g: parseExpr(m[2]) } : null; } catch { return null; }
}

/* ---------- ∫ ---------- */

function integrals(eq: Eq, aim: string | null, v: string | null, m: Told | null): Scene | null {
  const T: Pick<Int, 'arg' | 'v' | 'lo' | 'hi'> | null = target(eq, aim, 'int') ?? (() => {
    const F = target(eq, aim, 'at');
    if (F) return null;
    const b = bodyOf(eq); return b && !has(b, 'mat') ? { arg: b, v: letterOf(b, v) } : null;
  })();
  if (!T) return null;
  const told = againstD(T, m) ?? (m ? turnOf(T, m) : { turn: { k: 'still' } as Turn, say: '' });
  return integralScene(T, told.turn, told.say);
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
  const D = target(eq, aim, 'deriv') as Deriv | null, X = D ? null : crossingOf(eq), guess = D || X ? null : nextGuess(eq, work);
  if (guess) return slopeScene(guess.of.f, guess.of.v, m?.key === 'n' ? 'newton' : 'guess', m?.key === 'n' ? 'down the tangent to the axis, and again from there' : '', evaluate(guess.from, {}));
  if (X) return m?.key === 'n' ? slopeScene(X.f, X.v, 'newton', 'down the tangent to the axis, and again from there', numbersIn(m.typed)[0]) : slopeScene(X.f, X.v, 'still', m ? 'it holds where the curve crosses 0' : '');
  const body = D?.arg ?? bodyOf(eq);
  if (!body || has(body, 'mat') || has(body, 'vec')) return null;
  const x = D?.v ?? letterOf(body, v), rule = m?.label ?? '';
  if (D && (body.k === 'mul' || /product/.test(rule)) && m?.key === 'd' && /product/.test(rule)) return productScene('u grows by du and v by dv: two new edges');
  if (D && m?.key === 'd' && /chain/.test(rule)) { const inner = innerOf(body, x); if (inner) return chainScene(inner, body, x, 'one stretch after the other: the slopes multiply'); }
  if (symbols(body).filter(s => s !== x && !(s in CONSTS)).length > 1) return null;
  if (!m) return slopeScene(body, x, 'still', '');
  if (m.key === 'm') return slopeScene(body, x, 'flat', 'where the tangent lies flat');
  if (m.key === 'h') return slopeScene(body, x, 'secant', 'the second point slides into the first');
  if (m.key === 'k') return slopeScene(body, x, 'step', `a step d${x} along, and dy up the tangent`);
  return slopeScene(body, x, 'tangent', 'the slope at each point is the height of the derivative');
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
  const to = evaluate(L.to, {}), value = evaluate(L, {});
  if (!m) return limitScene(L.arg, L.v, to, value, 'still', '');
  if (m.key === 'l' && L.arg.k === 'frac' && Number.isFinite(to)) return limitScene(L.arg, L.v, to, value, 'closer', 'close up, both are straight: only their slopes count', [L.arg.num, L.arg.den]);
  if (!Number.isFinite(to)) return limitScene(L.arg, L.v, to, value, m.key === 'p' ? 'approach' : 'away', 'from far away, only the biggest powers show');
  return limitScene(L.arg, L.v, to, value, 'approach', m.key === 'p' ? 'both sides head for the same height' : 'rewritten, but heading for the same height');
}

/* ---------- Σ ---------- */

function series(eq: Eq, aim: string | null, v: string | null, m: Told | null): Scene | null {
  const S = target(eq, aim, 'sum') as Sum | null;
  if (!S) { const b = bodyOf(eq); return b && !has(b, 'mat') ? taylorScene(b, letterOf(b, v), Number.isFinite(asFn(b, letterOf(b, v))(0)) ? 0 : 1, m ? 'each new power holds on to the curve for longer' : '') : null; }
  if (symbols(S).some(s => !(s in CONSTS))) return null;
  if (m && /telescop/.test(m.label)) {
    const b = halfOf(S.arg);
    if (b) return telescopeScene(b.node, S.v, evaluate(S.lo, {}), 'each piece is taken away again by the next', b.first);
  }
  const stacks = !!m && (m.rule === 'known sum' || m.rule === 'geometric series' || m.key === 'k' || m.key === 'm' || m.key === 'x');
  return sumScene(S, stacks ? 'stack' : 'still', stacks ? 'the terms climb onto each other, to the total' : '');
}
/** b(k) of b(k) − b(k + 1), when the term is written as a difference */
function halfOf(n: Node): { node: Node; first: boolean } | null {
  if (n.k !== 'add' || n.terms.length !== 2) return null;
  const [p, q] = n.terms;
  if (q.k === 'neg') return { node: p, first: true };
  if (p.k === 'neg') return { node: q, first: true };
  return null;
}

/* ---------- more letters ---------- */

function hills(eq: Eq, m: Told | null): Scene | null {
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
  const p = symbols(eq).find(s => /′$/.test(s));
  if (!p || symbols(eq).some(s => /[″‴]$/.test(s))) return null;
  const y = p.slice(0, -1), x = symbols(eq).find(s => s !== p && s !== y && !(s in CONSTS)) ?? 'x';
  return slopesScene(eq, [x, y, p], m ? 'every solution runs along the slopes' : '');
}
function field(eq: Eq, m: Told | null): Scene | null {
  if (eq.lhs.k !== 'vec') return null;
  const names = eq.lhs.items.length === 3 ? ['x', 'y', 'z'] : ['x', 'y'], what = !m ? 'still' : m.key === 'v' ? 'swell' : m.key === 'w' ? 'spin' : 'still';
  return fieldScene(eq.lhs.items, names, what, what === 'swell' ? 'does a ring of dust swell as it is carried?' : what === 'spin' ? 'does a ring of dust turn as it is carried?' : '');
}
function matrices(eq: Eq, m: Told | null): Scene | null {
  const P = matrixPicture(eq);
  if (!P) return null;
  if (!m) return matrixScene(P, null, '');
  const Q = m.eq ? matrixPicture(m.eq) : null, system = P.kind === 'lines' || P.kind === 'planes';
  if (system) return matrixScene(P, m.key === 'r' ? solved(P) : Q, m.key === 'k' ? '' : P.at ? 'the row turns about the solution, which stays put' : 'the row turns; what they share stays put');
  if (m.key === 'd') return matrixScene(P, null, P.kind === 'map' ? 'how many times bigger areas get' : 'how many times bigger volumes get', 'area');
  if (m.key === 'i') return matrixScene(P, null, 'the way back to where the arrows began', 'back');
  if (m.key === 'v' || m.key === 'w') return matrixScene(P, null, 'the directions it only stretches', 'keeps');
  if (m.key === 't') return matrixScene(P, null, 'rows and columns trade places', 'mirror');
  return matrixScene(P, Q, m.eq && Q ? 'the rows as they become' : '');
}
/** the system fully reduced, when it has one answer */
const solved = (P: NonNullable<ReturnType<typeof matrixPicture>>) => (P.at ? { ...P, rows: P.rows.map((r, i) => r.map((_, j) => (j === r.length - 1 ? P.at![i] ?? 0 : i === j ? 1 : 0))) } : null);
