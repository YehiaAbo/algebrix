// ∫_C 𝐅·d𝐫, ∫_C f ds, ∮_C P dx + Q dy: an integral along a curve that is only named. Until its path is put in it is one
// number, whatever it is, so the line holds it as one letter whose name says all of it. What the page (or another line)
// says of the field, the path and how far it goes turns it into ∫ₐᵇ 𝐅(𝐫(t))·𝐫′(t) dt. Pure.
import { Eq, Int, Node, eq as mkEq, evaluate, find, num, relOf, replace, sym, symbols, vec, walk } from './ast';
import { Curve, curveOf, runs } from './curves';
import { entries, hasCalc } from './calcmoves';
import { alongPath, onPath, overPath } from './fields';
import { ACCENTS, nameParts } from './letters';
import { CheckedResult, checked } from './moves';
import { parseExpr } from './parse';
import { newHints } from './simplify';
import { fresh, tidy } from './small';

/** round: the curve closes. what: the field, the height, or P dx + Q dy; by: 𝐫 or s, '' when what has its own dx and dy */
export interface Along { round: boolean; on: string; what: Node; by: string; dot: boolean }

const NAME = /^([∫∮])_(\S+) (.*)$/u, ENDS = /^(.*?)(·?)\s?d([𝐫𝐬𝐥rsl□]\u20d7?)$/u;
const read = new Map<string, Along | null>();
/** what such a name says (null: it is an ordinary letter) */
export function alongIn(name: string): Along | null {
  if (name[0] !== '∫' && name[0] !== '∮') return null;
  if (!read.has(name)) {
    const m = NAME.exec(name), e = m && ENDS.exec(m[3]);
    read.set(name, m && { round: m[1] === '∮', on: m[2].replace(/^\{(.*)\}$/, '$1'), what: parseExpr((e ? e[1] : m[3]) || '1'), by: e?.[3] ?? '', dot: !!e?.[2] });
  }
  return read.get(name)!;
}
/** the one aimed at, or the first there is */
export function alongAt(e: Eq, sel: string | null): (Node & { k: 'sym' }) | null {
  let n: (Node & { k: 'sym' }) | null = null;
  const look = (m: Node) => walk(m, k => { if (!n && k.k === 'sym' && alongIn(k.name)) n = k; }), aimed = sel && sel !== 'eq' ? find(e, sel) : null;
  if (aimed) look(aimed);
  look(e);
  return n;
}

/** the letter of a name, however it is dressed: 𝐅, F⃗ and F are the same field */
const plain = (name: string) => (nameParts(name)?.base ?? name).normalize('NFKD').replace(new RegExp(`[${Object.keys(ACCENTS).join('')}]`, 'g'), '');
const lone = (n: Node): Eq => mkEq(n, num(0), 'expr');
const nameOf = (e: Eq) => (relOf(e) === 'def' && e.lhs.k === 'call' ? e.lhs.name : relOf(e) === '=' && e.lhs.k === 'sym' ? e.lhs.name : null);
const XYZ = ['x', 'y', 'z'], DS = ['dx', 'dy', 'dz'];

/** P dx + Q dy as the field ⟨P, Q⟩ */
function formed(n: Node): Node | null {
  const out: Node[][] = [[], [], []];
  const put = (t: Node, minus: boolean): boolean => {
    if (t.k === 'neg') return put(t.arg, !minus);
    const fs = t.k === 'mul' ? t.factors : [t], at = fs.findIndex(f => f.k === 'sym' && DS.includes(f.name)), d = fs[at];
    if (d?.k !== 'sym') return false;
    const rest = fs.filter((_, i) => i !== at).map(fresh), P: Node = rest.length > 1 ? { ...(t as Node & { k: 'mul' }), factors: rest } : rest[0] ?? num(1);
    out[DS.indexOf(d.name)].push(minus ? tidy({ k: 'neg', id: t.id + 'm', arg: P }) : P);
    return true;
  };
  if (!(n.k === 'add' ? n.terms : [n]).every(t => put(t, false))) return null;
  const add = (ts: Node[]): Node => (ts.length > 1 ? { k: 'add', id: ts[0].id + 's', terms: ts } : ts[0] ?? num(0));
  return vec((out[2].length ? out : out.slice(0, 2)).map(add));
}

/** what was found of it, and the facts that say it (by their place in the list) */
export interface Found { path?: Curve; ends?: [Node, Node]; on?: { field: boolean; n: Node }; used: number[]; /** the name of the field nothing says */ asks?: string }
export function saidOf(A: Along, known: Eq[]): Found {
  const used: number[] = [];
  // the path: the one by its name, or the only one; or x and y each going by the same letter
  const paths = known.flatMap((e, i) => { const C = curveOf(e); return C && !C.order ? [{ C, i, own: nameOf(e) }] : []; });
  const by = paths.find(p => p.own && (plain(p.own) === plain(A.by) || plain(p.own) === plain(A.on))) ?? paths[0];
  let path = by?.C;
  if (path) used.push(by!.i);
  else {
    const each = XYZ.map(x => known.findIndex(e => relOf(e) === '=' && e.lhs.k === 'sym' && e.lhs.name === x || nameOf(e) === x)), got = each.filter(i => i >= 0), t = runs([...new Set(got.flatMap(i => symbols(known[i].rhs)))].filter(w => !XYZ.includes(w)));
    if (t && each[0] >= 0 && each[1] >= 0) { path = curveOf(mkEq({ k: 'call', id: 'path', name: '𝐫', arg: sym(t) }, vec(got.map(i => fresh(known[i].rhs))), 'def'))!; used.push(...got); }
  }
  const size = path ? entries(path.r)!.length : 2;
  // the field or the height: written out there, or what its name stands for
  const what = A.by ? A.what : formed(A.what), named = (what?.k === 'sym' && !XYZ.includes(what.name)) || what?.k === 'call' ? what.name : null, all = (n: Node) => entries(n) ? overPath(lone(n), size) ?? overPath(lone(n), 5 - size) : n.k === 'mat' || hasCalc(lone(n)) || (path && XYZ.slice(size).some(v => symbols(n).includes(v))) ? null : { field: false, n };
  let on = what && !named ? all(what) ?? undefined : undefined;
  if (named) {
    const i = known.findIndex(e => { const own = nameOf(e); return !!own && plain(own) === plain(named) && !!overPath(e, size); }), j = i >= 0 ? i : known.findIndex(e => relOf(e) === 'expr' && overPath(e, size)?.field === (A.dot || !A.by));
    if (j >= 0) { on = overPath(known[j], size)!; used.push(j); }
  }
  // how far: a ≤ t, t ≤ b
  let ends: [Node, Node] | undefined;
  if (path) {
    const v = path.v, is = (n: Node) => n.k === 'sym' && n.name === v, end = (low: boolean) => known.findIndex(e => { const r = relOf(e), up = r === '≤' || r === '<', down = r === '≥' || r === '>'; return (up || down) && (up === low ? is(e.rhs) && !is(e.lhs) : is(e.lhs) && !is(e.rhs)); });
    const lo = end(true), hi = end(false), other = (e: Eq) => (is(e.lhs) ? e.rhs : e.lhs);
    if (lo >= 0 && hi >= 0) { ends = [other(known[lo]), other(known[hi])]; used.push(lo, hi); }
  }
  return { ...(path ? { path } : {}), ...(ends ? { ends } : {}), ...(on ? { on } : {}), ...(named && !on ? { asks: named } : {}), used: [...new Set(used)].sort((a, b) => a - b) };
}

/** the path put in: what is along the curve, along that path from a to b */
export function putPath(e: Eq, n: Node, on: { field: boolean; n: Node }, C: Curve, a: Node, b: Node): CheckedResult {
  if (on.field && entries(on.n)!.length !== entries(C.r)!.length) return { error: `The field has ${entries(on.n)!.length} entries and the path ${entries(C.r)!.length}.` };
  const I = alongPath(on, C, fresh(a), fresh(b)).lhs, hints = newHints(), next = replace(e, n.id, I) as Eq, sides = (q: Eq) => [q.lhs, q.rhs];
  hints.absorbs.set(n.id, I.id);
  // the name is worth that integral: the line it was in, with the one's value for the other
  return checked(e, {
    eq: next, label: 'the path put in', rule: 'along the path', hints, factor: () => 1, select: I.id,
    check: env => { const worth = { ...env, [(n as { name: string }).name]: evaluate(I, env) }; return sides(e).map((s, i): [number, number] => [evaluate(s, worth), evaluate(sides(next)[i], env)]); },
  });
}

/* ---------- and once it is in ---------- */

/** the vector n takes the derivative of, and how often it was differentiated */
export function pathUnder(n: Node): { r: Node; v: string; times: number } | null {
  let of: Node = n, times = 0, v = '';
  while (of.k === 'deriv' && (!v || of.v === v)) { v = of.v; of = of.arg; times++; }
  return times && entries(of) ? { r: of, v, times } : null;
}
/** ∫ 𝐅(𝐫(t))·𝐫′(t) dt or ∫ f(𝐫(t))|𝐫′(t)| dt, not worked out yet: the path, and what is beside its velocity */
export function summedAlong(T: Pick<Int, 'arg'>): { r: Node; of: Node } | null {
  if (T.arg.k !== 'mul') return null;
  let r: Node | null = null;
  const rest = T.arg.factors.filter(f => { const P = pathUnder(f.k === 'fn' && f.name === 'abs' ? f.arg : f); if (P) r = P.r; return !P; });
  return r && rest.length ? { r, of: rest.length > 1 ? { ...T.arg, factors: rest } : rest[0] } : null;
}

/** a path from one end to the other (no ends: nothing says how far it goes yet), and what is added up along it. there: the same at every place, when that is known */
export interface Ride { r: Node; v: string; ends?: [number, number]; of: Node; pull: boolean; there?: Node }
/** the one a line is about: named, with what is known of it, or put in and not worked out yet */
export function rideOf(e: Eq, known: () => Eq[]): Ride | null {
  const n = alongAt(e, null), S = n && saidOf(alongIn(n.name)!, known());
  let out: Ride | null = null;
  const make = (r: Node, v: string, [a, b]: [Node, Node], of: Node, there?: Node) => {
    const ends: [number, number] = [evaluate(a, {}), evaluate(b, {})], pull = entries(of)?.length === entries(r)!.length;
    if (ends.every(Number.isFinite) && ends[0] !== ends[1]) out ??= { r, v, ends, of, pull, ...(there ? { there } : {}) };
  };
  if (n) {
    if (!S?.path || !S.on) return null;
    const of = onPath(S.on.n, S.path);
    if (S.ends) make(S.path.r, S.path.v, S.ends, of, S.on.n);
    else out = { r: S.path.r, v: S.path.v, of, pull: S.on.field, there: S.on.n };
  } else walk(e, m => { const I = m.k === 'int' && m.lo && m.hi ? summedAlong(m) : null; if (I && m.k === 'int') make(I.r, m.v, [m.lo!, m.hi!], I.of); });
  return out;
}
