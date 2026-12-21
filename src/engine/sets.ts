// Sets, exactly. A set built from letters is decided by its regions: an element is in A or not, in B or
// not, …, so two sets are equal when they hold the same regions. With a list like {1, 2, 3} in sight,
// each element listed gets regions of its own. Nothing here is a guess or a sample.
// Pure: the laws (De Morgan, distribute, absorb, …), the shortest form, proofs, and counting.
import { Node, Eq, SetNode, SetOp, setOf, sym, num, neg, add, mul, eq, fn, key, walk, withChildren, replace, findPath, cloneFresh, relOf, symbols, isSet, EMPTY, ALL } from './ast';
import { toText } from './print';
import { newHints, SETS_RULE } from './simplify';
import type { MoveOk } from './moves';

export { isSet };
const one = () => 1;
const isSym = (n: Node, name: string) => n.k === 'sym' && n.name === name;
const isEmpty = (n: Node) => isSym(n, EMPTY) || (n.k === 'set' && n.op === '{}' && !n.args.length);
const isAll = (n: Node) => isSym(n, ALL);
const is = (n: Node, op: SetOp): n is SetNode => n.k === 'set' && n.op === op;
const comp = (n: Node): Node => (is(n, 'ᶜ') ? n.args[0] : setOf('ᶜ', [n]));

/* ---------------- the regions ---------------- */

/** what a set's truth is worked out over: its letters, and the elements listed anywhere */
export interface Space { letters: string[]; listed: string[] }
export function spaceOf(...ns: Node[]): Space | null {
  const letters = new Set<string>(), listed = new Set<string>();
  let ok = true;
  const visit = (n: Node) => {
    if (n.k === 'sym') { if (n.name !== EMPTY && n.name !== ALL) letters.add(n.name); }
    else if (n.k === 'set') { if (n.op === '{}') n.args.forEach(a => listed.add(key(a))); else n.args.forEach(visit); }
    else ok = false;
  };
  ns.forEach(visit);
  return ok && letters.size <= 8 ? { letters: [...letters].sort(), listed: [...listed].sort() } : null;
}
/** one bit per region: 2^letters of them for an element that isn't listed, then as many for each that is */
export function regionsOf(n: Node, S: Space): Uint8Array {
  const m = 1 << S.letters.length, all = m * (1 + S.listed.length);
  const at = (q: Node): Uint8Array => {
    const out = new Uint8Array(all);
    if (q.k === 'sym') {
      if (q.name === ALL) return out.fill(1);
      const i = S.letters.indexOf(q.name);
      if (i >= 0) for (let r = 0; r < all; r++) out[r] = ((r % m) >> i) & 1;
      return out;
    }
    if (q.k !== 'set') return out;
    if (q.op === '{}') { for (const a of q.args) { const i = S.listed.indexOf(key(a)); if (i >= 0) out.fill(1, m * (i + 1), m * (i + 2)); } return out; }
    const ks = q.args.map(at);
    for (let r = 0; r < all; r++) out[r] = q.op === '∪' ? +ks.some(k => k[r]) : q.op === '∩' ? +ks.every(k => k[r]) : q.op === 'ᶜ' ? 1 - ks[0][r] : q.op === '∖' ? ks[0][r] & (1 - ks[1][r]) : ks[0][r] ^ ks[1][r];
    return out;
  };
  return at(n);
}
const same = (a: Uint8Array, b: Uint8Array) => a.every((x, i) => x === b[i]);
/** do these two always hold the same elements? null when one isn't a set I can decide */
export function sameSet(a: Node, b: Node): boolean | null {
  const S = spaceOf(a, b);
  return S && same(regionsOf(a, S), regionsOf(b, S));
}
/** both sides are sets (a letter counts when the other side says so) */
export const isSetEq = (e: Eq): boolean => {
  const set = (n: Node) => isSet(n) || n.k === 'sym';
  return relOf(e) === 'expr' ? isSet(e.lhs) : set(e.lhs) && set(e.rhs) && (isSet(e.lhs) || isSet(e.rhs));
};

/** the safety net for sets: null when the step holds, what is wrong when it doesn't, undefined when
 *  this isn't about sets. An equation keeps its meaning when the elements that would break it are the same */
export function checkSets(before: Eq, after: Eq): string | null | undefined {
  if (!isSetEq(before) && !isSetEq(after)) return undefined;
  const S = spaceOf(before.lhs, after.lhs, ...(relOf(before) === 'expr' ? [] : [before.rhs, after.rhs]));
  if (!S) return undefined;
  const R = (n: Node) => regionsOf(n, S), rel = relOf(before);
  if (rel === 'expr') return same(R(before.lhs), R(after.lhs)) ? null : 'not the same set';
  if (rel === '≟') return same(R(before.lhs), R(after.lhs)) && same(R(before.rhs), R(after.rhs)) ? null : 'a side is not the same set';
  if (rel !== '=' && rel !== 'def') return undefined;
  const d = (e: Eq) => { const a = R(e.lhs), b = R(e.rhs); return a.map((x, i) => x ^ b[i]); };
  return same(d(before), d(after)) ? null : 'not true for the same sets';
}

/** in words, one element that is in one side and not the other: “in A but not in B” */
export function counterexample(a: Node, b: Node): { text: string; region: number; side: 'lhs' | 'rhs'; S: Space } | null {
  const S = spaceOf(a, b);
  if (!S) return null;
  const x = regionsOf(a, S), y = regionsOf(b, S), m = 1 << S.letters.length;
  const bad = [...x.keys()].filter(r => x[r] !== y[r]).sort((p, q) => bits(p % m) - bits(q % m) || p - q)[0];
  if (bad === undefined) return null;
  const ins = S.letters.filter((_, i) => (bad % m >> i) & 1), outs = S.letters.filter((_, i) => !((bad % m >> i) & 1));
  const list = (v: string[]) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`);
  const who = bad >= m ? S.listed[Math.floor(bad / m) - 1] : 'an element';
  const where = ins.length && outs.length ? `in ${list(ins)} but not in ${list(outs)}` : ins.length ? `in ${list(ins)}` : outs.length ? `in none of ${list(outs)}`.replace(/none of (\w)$/, 'not in $1').replace('in not in', 'not in') : '';
  return { text: `${who} ${where}`.trim(), region: bad % m, side: x[bad] ? 'lhs' : 'rhs', S };
}
const bits = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

/* ---------------- tidying, and the laws ---------------- */

/** a set as its key with the order of ∪ and ∩ (and a list) not mattering */
export const canon = (n: Node): string => (n.k !== 'set' ? key(n) : `(${n.op} ${(n.op === '∖' || n.op === 'ᶜ' ? n.args.map(canon) : n.args.map(canon).sort()).join(' ')})`);

const flat = (op: '∪' | '∩', args: Node[]): Node[] => args.flatMap(a => (is(a, op) ? a.args : [a]));
/** a union or intersection of these: nested ones joined, and one by itself is just it */
const join = (op: '∪' | '∩', args: Node[], id?: string): Node => { const fs = flat(op, args); return fs.length === 1 ? fs[0] : setOf(op, fs, id); };

/** what nobody writes a step for: brackets of the same kind, a list's repeats, the numbers in order */
export function flatten(n: Node): Node {
  if (n.k !== 'set') return n;
  const args = n.args.map(flatten);
  if (n.op === '∪' || n.op === '∩') { const j = join(n.op, args, n.id); return j; }
  return withChildren(n, args);
}

export interface Law { name: string; node: Node; absorbs?: [string, string][] }

const listOf = (items: Node[]): Node => {
  const seen = new Set<string>(), out: Node[] = [];
  for (const x of items) if (!seen.has(key(x))) { seen.add(key(x)); out.push(x); }
  if (out.length && out.every(x => x.k === 'num')) out.sort((a, b) => (a as { v: number }).v - (b as { v: number }).v);
  return out.length ? setOf('{}', out) : sym(EMPTY);
};

/** the rules that make a set smaller, one at a time: what s does, and the middle steps of e */
export function shrink(n: Node): Law | null {
  if (n.k !== 'set') return null;
  const [a, b] = n.args;
  if (n.op === '{}') {
    const l = listOf(n.args);
    return key(l) === key(n) ? null : { name: n.args.length ? 'each element once' : 'nothing in it', node: l };
  }
  if (n.op === 'ᶜ') {
    if (is(a, 'ᶜ')) return { name: 'not (not in) is in', node: a.args[0] };
    if (isEmpty(a)) return { name: 'everything is outside ∅', node: sym(ALL) };
    if (isAll(a)) return { name: `nothing is outside ${ALL}`, node: sym(EMPTY) };
    return null;
  }
  const lists = n.args.every(x => is(x, '{}') || isEmpty(x)), known = (x: Node) => is(x, '{}') && x.args.every(i => i.k === 'num');
  if (lists && n.args.every(x => isEmpty(x) || known(x))) {
    const has = (s: Node, x: Node) => s.k === 'set' && s.args.some(y => key(y) === key(x));
    const all = n.args.flatMap(x => (x.k === 'set' ? x.args : []));
    const keep = all.filter(x => n.op === '∪' ? true : n.op === '∩' ? n.args.every(s => has(s, x)) : n.op === '∖' ? !has(b, x) : has(a, x) !== has(b, x));
    return { name: n.op === '∪' ? 'in either list' : n.op === '∩' ? 'in every list' : n.op === '∖' ? 'in the first list only' : 'in exactly one list', node: listOf(keep) };
  }
  if (n.op === '∖') {
    if (canon(a) === canon(b)) return { name: 'a set without itself is ∅', node: sym(EMPTY) };
    if (isEmpty(b)) return { name: 'taking nothing away', node: a };
    if (isEmpty(a) || isAll(b)) return { name: 'nothing is left', node: sym(EMPTY) };
    if (isAll(a)) return { name: 'everything not in it', node: comp(b) };
    return null;
  }
  if (n.op === '△') {
    if (canon(a) === canon(b)) return { name: 'no element is in just one', node: sym(EMPTY) };
    if (isEmpty(a) || isEmpty(b)) return { name: 'nothing to compare with', node: isEmpty(a) ? b : a };
    return null;
  }
  const op = n.op, other = op === '∪' ? '∩' : '∪';
  const zero = op === '∪' ? isEmpty : isAll, eats = op === '∪' ? isAll : isEmpty;
  const eater = n.args.find(eats);
  if (eater) return { name: op === '∪' ? `with ${ALL}, everything` : 'with ∅, nothing', node: eater, absorbs: n.args.filter(x => x !== eater).map(x => [x.id, eater.id]) };
  if (n.args.some(zero)) { const rest = n.args.filter(x => !zero(x)); return { name: op === '∪' ? '∅ adds nothing' : `${ALL} takes nothing away`, node: rest.length ? join(op, rest, n.id) : n.args[0] }; }
  // A ∪ A = A
  const ks = n.args.map(canon);
  for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) if (ks[i] === ks[j]) return { name: 'the same set twice', node: join(op, n.args.filter((_, k) => k !== j), n.id), absorbs: [[n.args[j].id, n.args[i].id]] };
  // A ∪ Aᶜ, A ∩ Aᶜ
  for (let i = 0; i < ks.length; i++) for (let j = 0; j < ks.length; j++) if (i !== j && canon(comp(n.args[j])) === ks[i]) {
    const r = op === '∪' ? sym(ALL) : sym(EMPTY), rest = n.args.filter((_, k) => k !== i && k !== j);
    return { name: op === '∪' ? 'in it or not: everything' : 'in it and not in it: nothing', node: rest.length ? join(op, [r, ...rest], n.id) : r };
  }
  // A ∪ (A ∩ B) = A, A ∩ (A ∪ B) = A
  const parts = n.args.map(x => new Set(is(x, other) ? x.args.map(canon) : [canon(x)]));
  for (let i = 0; i < ks.length; i++) for (let j = 0; j < ks.length; j++) if (i !== j && parts[i].size < parts[j].size && [...parts[i]].every(k => parts[j].has(k)))
    return { name: `${short(n.args[j])} is ${op === '∪' ? 'already in' : 'bigger than'} ${short(n.args[i])}`, node: join(op, n.args.filter((_, k) => k !== j), n.id), absorbs: [[n.args[j].id, n.args[i].id]] };
  return null;
}
const short = (n: Node) => { const t = toText(n); return n.k === 'set' && n.op !== '{}' && n.op !== 'ᶜ' ? `(${t})` : t; };

/** every way to rewrite this one piece by a named law (its smaller pieces are asked separately) */
export function laws(n: Node): Law[] {
  const out: Law[] = [];
  const s = shrink(n);
  if (s) out.push(s);
  if (n.k !== 'set' || n.op === '{}') return out;
  const [a, b] = n.args;
  if (n.op === 'ᶜ') {
    if (is(a, '∪') || is(a, '∩')) out.push({ name: 'De Morgan', node: join(a.op === '∪' ? '∩' : '∪', a.args.map(comp)) });
    if (is(a, '∖')) out.push({ name: 'not in the difference', node: join('∪', [comp(a.args[0]), a.args[1]]) });
    if (is(a, '△')) out.push({ name: 'in both or in neither', node: join('∪', [setOf('∩', a.args), setOf('∩', a.args.map(x => comp(cloneFresh(x))))]) });
    return out;
  }
  if (n.op === '∖') {
    out.push({ name: 'in the first and not the second', node: join('∩', [a, comp(b)]) });
    if (is(b, '∪')) out.push({ name: 'take each away', node: setOf('∩', b.args.map((x, i) => setOf('∖', [i ? cloneFresh(a) : a, x]))) });
    if (is(b, '∩')) out.push({ name: 'miss either one', node: setOf('∪', b.args.map((x, i) => setOf('∖', [i ? cloneFresh(a) : a, x]))) });
    if (is(a, '∪') || is(a, '∩')) out.push({ name: 'from each part', node: setOf(a.op, a.args.map((x, i) => setOf('∖', [x, i ? cloneFresh(b) : b]))) });
    if (is(a, '∖')) out.push({ name: 'take both away together', node: setOf('∖', [a.args[0], join('∪', [a.args[1], b])]) });
    if (!is(b, '∩') || !b.args.some(x => canon(x) === canon(a))) out.push({ name: 'only the shared part is taken', node: setOf('∖', [a, join('∩', [cloneFresh(a), b])]) });
    return out;
  }
  if (n.op === '△') {
    out.push({ name: 'in one or the other, alone', node: setOf('∪', [setOf('∖', [a, b]), setOf('∖', [cloneFresh(b), cloneFresh(a)])]) });
    out.push({ name: 'in either but not both', node: setOf('∖', [join('∪', [a, b]), join('∩', [cloneFresh(a), cloneFresh(b)])]) });
    return out;
  }
  const op = n.op, other = op === '∪' ? '∩' : '∪';
  // distribute: A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C), and the other way round
  n.args.forEach((x, i) => {
    if (!is(x, other)) return;
    const rest = n.args.filter((_, k) => k !== i);
    out.push({ name: `distribute ${op} over ${other}`, node: join(other, x.args.map((y, k) => { const r = k ? rest.map(cloneFresh) : rest; return join(op, i ? [...r, y] : [y, ...r]); })) });
  });
  // take out what every part shares
  const sides = n.args.map(x => (is(x, other) ? x.args : [x])), first = sides[0];
  const shared = first.filter(x => sides.every(v => v.some(y => canon(y) === canon(x))));
  if (shared.length && sides.length > 1) {
    const names = new Set(shared.map(canon)), left = sides.map(v => v.filter(y => !names.has(canon(y))));
    if (left.every(v => v.length)) {
      const absorbs: [string, string][] = sides.slice(1).flatMap(v => v.filter(y => names.has(canon(y))).map(y => [y.id, shared.find(z => canon(z) === canon(y))!.id] as [string, string]));
      out.push({ name: `take out ${shared.map(short).join(` ${other} `)}`, node: join(other, [...shared, join(op, left.map(v => join(other, v)))]), absorbs });
    }
  }
  // two of them that share, when the rest don't
  if (n.args.length > 2) for (let i = 0; i < n.args.length; i++) for (let j = i + 1; j < n.args.length; j++) {
    const pair = laws(setOf(op, [n.args[i], n.args[j]])).find(l => l.name.startsWith('take out'));
    if (pair) out.push({ ...pair, node: join(op, [...n.args.slice(0, i), pair.node, ...n.args.slice(i + 1).filter(x => x !== n.args[j])], n.id) });
  }
  // Aᶜ ∩ Bᶜ = (A ∪ B)ᶜ, and A ∩ Bᶜ = A ∖ B
  const cs = n.args.filter(x => is(x, 'ᶜ')) as SetNode[], plain = n.args.filter(x => !is(x, 'ᶜ'));
  if (cs.length > 1) { const c = setOf('ᶜ', [join(other, cs.map(x => x.args[0]))]); out.push({ name: 'De Morgan', node: join(op, [...plain, c]) }); }
  if (op === '∩' && cs.length && plain.length) out.push({ name: 'without: ∖', node: setOf('∖', [join('∩', plain), join('∪', cs.map(x => x.args[0]))]) });
  if (op === '∪') {
    // (A ∖ B) ∪ (A ∩ B) = A
    for (const d of n.args) if (is(d, '∖')) for (const x of n.args) if (is(x, '∩') && x.args.some(y => canon(y) === canon(d.args[0])) && canon(join('∩', [d.args[0], d.args[1]])) === canon(x)) {
      const rest = n.args.filter(y => y !== d && y !== x);
      out.push({ name: 'with and without: all of it', node: join('∪', [d.args[0], ...rest]) });
    }
    // A ∪ (B ∖ A) = A ∪ B
    for (const d of n.args) if (is(d, '∖')) { const x = n.args.find(y => y !== d && canon(y) === canon(d.args[1])); if (x) out.push({ name: 'what was taken away is back', node: join('∪', n.args.map(y => (y === d ? d.args[0] : y))), absorbs: [[d.args[1].id, x.id]] }); }
    if (n.args.length === 2 && is(a, '∖') && is(b, '∖') && canon(a.args[0]) === canon(b.args[1]) && canon(a.args[1]) === canon(b.args[0])) out.push({ name: 'in exactly one: △', node: setOf('△', [a.args[0], a.args[1]]) });
  }
  if (op === '∩' && n.args.length === 2 && is(a, '∖') && is(b, '∖') && canon(a.args[1]) === canon(b.args[1])) out.push({ name: 'without: ∖', node: setOf('∖', [join('∩', [a.args[0], b.args[0]]), a.args[1]]) });
  if (op === '∩' && n.args.length === 2 && is(a, '∖') && is(b, '∖') && canon(a.args[0]) === canon(b.args[0])) out.push({ name: 'take both away together', node: setOf('∖', [a.args[0], join('∪', [a.args[1], b.args[1]])]) });
  return out;
}

/* ---------------- the shortest way to write it ---------------- */

const cost = (n: Node): number => (n.k !== 'set' ? 1 : n.op === '{}' ? 1 + n.args.length / 4 : n.op === 'ᶜ' ? cost(n.args[0]) + 0.6 : n.args.reduce((s, a) => s + cost(a), 0) + (n.args.length - 1) * (n.op === '△' ? 0.9 : 0.5));
/** every set of up to three letters written the shortest way, by its regions (found once, by building up) */
const SHORT = new Map<number, Map<number, Node>>();
function shortest(m: number): Map<number, Node> {
  const hit = SHORT.get(m);
  if (hit) return hit;
  const n = 1 << m, full = 2 ** n - 1, best = new Map<number, Node>(), price = new Map<number, number>();
  const offer = (t: number, node: () => Node, c: number): boolean => { if ((price.get(t) ?? Infinity) <= c + 1e-9) return false; price.set(t, c); best.set(t, node()); return true; };
  offer(0, () => sym(EMPTY), 0.9); offer(full, () => sym(ALL), 0.9);
  for (let i = 0; i < m; i++) { let t = 0; for (let r = 0; r < n; r++) if ((r >> i) & 1) t |= 1 << r; offer(t >>> 0, () => sym(`#${i}`), 1); }
  for (let more = true, round = 0; more && round < 8; round++) {
    more = false;
    const now = [...best.entries()].map(([t, node]) => ({ t, node, c: price.get(t)! })).sort((a, b) => a.c - b.c);
    for (const x of now) if (offer((full ^ x.t) >>> 0, () => comp(x.node), x.c + 0.6)) more = true;
    for (const x of now) for (const y of now) {
      if (x.c + y.c > 7) break;
      const go = (t: number, op: SetOp, c: number) => { if (offer(t >>> 0, () => (op === '∪' || op === '∩' ? join(op, [x.node, y.node]) : setOf(op, [x.node, y.node])), x.c + y.c + c)) more = true; };
      go(x.t & y.t, '∩', 0.5); go(x.t | y.t, '∪', 0.5); go(x.t & ~y.t & full, '∖', 0.5); if (x.t <= y.t) go(x.t ^ y.t, '△', 0.9);
    }
  }
  SHORT.set(m, best);
  return best;
}
/** the shortest way to write this set (three letters at most), or null when it is as short already */
export function simplest(n: Node): Node | null {
  const S = spaceOf(n);
  if (!S || S.listed.length || !S.letters.length || S.letters.length > 3) return null;
  const t = [...regionsOf(n, S)].reduce((s, b, i) => s + (b ? 2 ** i : 0), 0), b = shortest(S.letters.length).get(t);
  if (!b || cost(b) >= cost(n) - 1e-9) return null;
  const put = (q: Node): Node => (q.k === 'sym' && q.name[0] === '#' ? sym(S.letters[Number(q.name.slice(1))]) : q.k === 'set' ? setOf(q.op, q.args.map(put)) : sym((q as { name: string }).name));
  return put(b);
}

/* ---------------- moves and proofs ---------------- */

const within = (e: Eq, id: string, node: Node): Eq => {
  // a ∪ put inside a ∪ joins it
  const next = replace(e, id, node);
  return eq(flatten(next.lhs), flatten(next.rhs), relOf(next));
};
const step = (e: Eq, id: string, l: Law): MoveOk => {
  const h = newHints();
  l.absorbs?.forEach(([a, b]) => h.absorbs.set(a, b));
  const next = within(e, id, l.node);
  return { eq: next, label: l.name, hints: h, factor: one, select: find2(next, l.node.id) };
};
const find2 = (e: Eq, id: string) => { let hit: string | null = null; walk(e, n => { if (n.id === id) hit = id; }); return hit; };

/** the set piece a key means: what is aimed, or the whole of a lone set */
export function setAt(e: Eq, sel: string | null): Node | null {
  if (!sel || sel === 'eq' || sel === e.id) return relOf(e) === 'expr' && isSet(e.lhs) ? e.lhs : null;
  const p = findPath(e, sel), n = p?.[p.length - 1];
  if (!n) return null;
  if (isSet(n)) return n;
  // a letter inside a set
  return n.k === 'sym' && p!.some(q => q.k === 'set' && q.op !== '{}') ? n : null;
}

/** the Tab forms of a set piece: every law that fits it, then its shortest form */
export function setForms(e: Eq, sel: string | null): { name: string; next: Eq; hints: MoveOk['hints']; select: string | null; chord: string }[] {
  const n = setAt(e, sel);
  if (!n) return [];
  const used = new Set<string>();
  // a key for each: the letter the same idea has in algebra (x expands, f takes out), then its own
  const chordOf = (name: string): string => {
    const want = /^distribute|^take each|^miss either|^from each/.test(name) ? 'xt' : /^take out|together$/.test(name) ? 'fk' : /Morgan/.test(name) ? 'dm' : name === 'shortest form' ? 's' : /^in the first and/.test(name) ? 'ip' : /^without/.test(name) ? 'w' : /shared part/.test(name) ? 'c' : /alone$|△$/.test(name) ? 'o' : /both/.test(name) ? 'b' : 'ael';
    const c = [...want].find(k => !used.has(k)) ?? '';
    if (c) used.add(c);
    return c;
  };
  const out = laws(n).map(l => { const s = step(e, n.id, l); return { name: l.name, next: s.eq, hints: s.hints, select: s.select ?? null, chord: chordOf(l.name) }; });
  const b = simplest(n);
  if (b) { const s = step(e, n.id, { name: 'shortest form', node: b }); out.push({ name: 'shortest form', next: s.eq, hints: s.hints, select: s.select ?? null, chord: 's' }); }
  return out;
}

/** s on sets: every shrinking rule until none fits (inside first) */
export function tidySet(n: Node, absorbs?: Map<string, string>): Node {
  if (n.k !== 'set') return n;
  let cur: Node = withChildren(n, n.args.map(a => tidySet(a, absorbs)));
  cur = flatten(cur);
  for (let i = 0; i < 40; i++) {
    const l = shrink(cur);
    if (!l) break;
    l.absorbs?.forEach(([a, b]) => absorbs?.set(a, b));
    cur = flatten(l.node);
  }
  return cur;
}

interface Found { node: Node; from: Found | null; law: Law | null; at: string | null; before: Node | null }
const pieces = (n: Node): Node[] => { const out: Node[] = []; walk(n, m => { if (m.k === 'set' && m.op !== '{}') out.push(m); }); return out; };
/** each whole set one law away */
function* around(n: Node): Generator<{ node: Node; law: Law; at: string }> {
  for (const p of pieces(n)) for (const l of laws(p)) yield { node: flatten(replace(n, p.id, l.node)), law: l, at: p.id };
}
/** the shortest chain of laws from a to b, meeting in the middle: [the steps on a, the steps on b] */
export function chain(a: Node, b: Node, limit = 2600): [Found[], Found[]] | null {
  if (sameSet(a, b) !== true) return null;
  const start = (n: Node): Found => ({ node: flatten(n), from: null, law: null, at: null, before: null });
  const sides = [start(a), start(b)].map(f => ({ seen: new Map<string, Found>([[canon(f.node), f]]), edge: [f] }));
  const back = (f: Found): Found[] => { const out: Found[] = []; for (let x: Found | null = f; x?.from; x = x.from) out.unshift(x); return out; };
  const big = Math.max(cost(a), cost(b)) * 1.7 + 3;
  const met = (k: string): [Found[], Found[]] | null => { const x = sides[0].seen.get(k), y = sides[1].seen.get(k); return x && y ? [back(x), back(y)] : null; };
  const now = met(canon(sides[0].edge[0].node));
  if (now) return now;
  let spent = 0;
  while (spent < limit && sides.some(s => s.edge.length)) {
    const i = !sides[1].edge.length || (sides[0].edge.length && sides[0].edge.length <= sides[1].edge.length) ? 0 : 1, S = sides[i], next: Found[] = [];
    let best: [Found[], Found[]] | null = null;
    for (const f of S.edge) for (const r of around(f.node)) {
      spent++;
      if (cost(r.node) > big) continue;
      const k = canon(r.node);
      if (S.seen.has(k)) continue;
      const g: Found = { node: r.node, from: f, law: r.law, at: r.at, before: f.node };
      S.seen.set(k, g); next.push(g);
      const m = met(k);
      if (m && (!best || m[0].length + m[1].length < best[0].length + best[1].length)) best = m;
    }
    if (best) return best;
    S.edge = next;
  }
  return null;
}

/** e on sets: the shortest proof of an identity by named laws, one side at a time; a lone set down to its
 *  shortest form; an equation that isn't always true down to what must be empty */
export function solveSets(e: Eq): MoveOk[] | { error: string } | null {
  if (!isSetEq(e)) return null;
  const rel = relOf(e);
  const play = (cur: Eq, side: 'lhs' | 'rhs', fs: Found[]): [Eq, MoveOk[]] => {
    const out: MoveOk[] = [];
    for (const f of fs) {
      const h = newHints();
      f.law!.absorbs?.forEach(([a, b]) => h.absorbs.set(a, b));
      const next = side === 'lhs' ? eq(f.node, cur.rhs, relOf(cur)) : eq(cur.lhs, f.node, relOf(cur));
      out.push({ eq: next, label: f.law!.name, hints: h, factor: one, select: null });
      cur = next;
    }
    return [cur, out];
  };
  if (rel === '≟' || (rel === '=' && sameSet(e.lhs, e.rhs))) {
    const c = chain(e.lhs, e.rhs);
    if (!c) return { error: `True for every element, but the chain of laws from one side to the other is longer than I looked for. Try ${toText(e.lhs).length > toText(e.rhs).length ? 'the left' : 'the right'} side with Tab first.` };
    const [mid, A] = play(e, 'lhs', c[0]), [, B] = play(mid, 'rhs', c[1]);
    return [...A, ...B];
  }
  if (rel === 'expr') {
    const goal = simplest(e.lhs) ?? tidySet(e.lhs);
    if (canon(goal) === canon(flatten(e.lhs))) return { error: 'This is its shortest form already.' };
    const c = chain(e.lhs, goal);
    if (!c) return [{ eq: eq(goal, e.rhs, 'expr'), label: 'shortest form', hints: newHints(), factor: one, select: null }];
    const [cur, A] = play(e, 'lhs', c[0]);
    // the goal's own steps, walked backwards: each is the same law read the other way
    const tail: MoveOk[] = [];
    let at = cur;
    for (let i = c[1].length - 1; i >= 0; i--) { const node = cloneFresh(c[1][i].before!); at = eq(node, at.rhs, 'expr'); tail.push({ eq: at, label: c[1][i].law!.name, hints: newHints(), factor: one, select: null }); }
    return [...A, ...tail];
  }
  if (rel === '=') {
    // S = T exactly when nothing is in just one of them
    const D = setOf('△', [cloneFresh(e.lhs), cloneFresh(e.rhs)]), b = simplest(D) ?? tidySet(D);
    if (isEmpty(e.rhs) && canon(b) === canon(e.lhs) && isSet(e.lhs)) return { error: `This says ${emptyText(e.lhs)}: that is all it says.` };
    // nothing in just one of A and B: A = B
    const twin = is(b, '△') ? eq(b.args[0], b.args[1]) : null;
    if (twin && key(twin.lhs) + key(twin.rhs) === key(e.lhs) + key(e.rhs)) return { error: 'This is as short as it gets: two sets that must be the same.' };
    if (twin) return [{ eq: twin, label: 'true when nothing is in just one of them', hints: newHints(), factor: one, select: null }];
    return [{ eq: eq(b, sym(EMPTY)), label: 'true when no element is in just one side', hints: newHints(), factor: one, select: null }];
  }
  return null;
}
/** what S = ∅ says, in words */
export const emptyText = (n: Node): string => {
  if (n.k !== 'set' || n.op === '{}') return `${short(n)} is empty`;
  if (n.op === '∖') return `everything in ${short(n.args[0])} is in ${short(n.args[1])}`;
  if (n.op === '∩') return `nothing is in ${n.args.map(short).join(' and ')} at once`;
  return n.op === '∪' ? `${n.args.map(short).join(' and ')} are both empty` : `${short(n)} is empty`;
};

/* ---------------- counting ---------------- */

const card = (n: Node): Node => fn('card', n);
/** |A ∪ B| and friends, opened up: inclusion and exclusion, differences, complements, lists */
export function countLaws(n: Node): Law[] {
  if (n.k !== 'fn' || n.name !== 'card') return [];
  const S = n.arg, out: Law[] = [];
  if (isEmpty(S)) return [{ name: 'nothing to count', node: num(0) }];
  if (S.k !== 'set') return [];
  if (S.op === '{}') return S.args.every(x => x.k === 'num') ? [{ name: 'count them', node: num(new Set(S.args.map(key)).size) }] : [];
  if (S.op === '∪' && S.args.length <= 4) {
    const terms: Node[] = [];
    for (let size = 1; size <= S.args.length; size++) for (let m = 1; m < 1 << S.args.length; m++) if (bits(m) === size) {
      const t = card(join('∩', S.args.filter((_, i) => (m >> i) & 1).map(size === 1 ? (x => x) : cloneFresh)));
      terms.push(size % 2 ? t : neg(t));
    }
    out.push({ name: 'inclusion and exclusion', node: add(terms) });
  }
  if (S.op === '∖') out.push({ name: 'all of it, less the shared part', node: add([card(S.args[0]), neg(card(join('∩', [cloneFresh(S.args[0]), S.args[1]])))]) });
  if (S.op === 'ᶜ') out.push({ name: 'everything, less those in it', node: add([card(sym(ALL)), neg(card(S.args[0]))]) });
  if (S.op === '△') out.push({ name: 'both, less the shared part twice', node: add([card(S.args[0]), card(S.args[1]), neg(mul([num(2), card(setOf('∩', S.args.map(cloneFresh)))]))]) });
  if (S.op === '∩' && S.args.length === 2) out.push({ name: 'inclusion and exclusion', node: add([card(S.args[0]), card(S.args[1]), neg(card(setOf('∪', S.args.map(cloneFresh))))]) });
  const t = tidySet(S);
  if (key(t) !== key(S)) out.unshift({ name: 'simplify inside', node: card(t) });
  return out;
}

SETS_RULE.step = (n, h) => {
  if (n.k === 'fn') { const l = countLaws(n)[0]; return l && l.node.k === 'num' ? l.node : null; }
  const l = shrink(n);
  l?.absorbs?.forEach(([a, b]) => h.absorbs.set(a, b));
  if (l) return flatten(l.node);
  const f = flatten(n);
  return key(f) === key(n) ? null : f;
};

/** the letters that stand for sets here */
export function setLetters(...es: Node[]): string[] {
  const out = new Set<string>();
  for (const e of es) {
    if (e.k === 'eq' && isSetEq(e)) symbols(e).forEach(v => out.add(v));
    walk(e, (n, up) => { if (n.k === 'sym' && up && ((up.k === 'set' && up.op !== '{}') || (up.k === 'fn' && up.name === 'card')) && n.name !== EMPTY && n.name !== ALL) out.add(n.name); });
  }
  return [...out].sort();
}
