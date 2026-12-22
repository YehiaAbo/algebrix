// The laws of the cross product by letters, no entries needed: what it is worth when its sides line up, how it opens
// over a sum and over another cross product, the shared side of several, and the other ways to write one. And the
// arithmetic of vectors written out: added up, scaled, dotted and crossed entry by entry. Pure.
import { Add, Cross, Eq, Mul, Node, Vec, aVector, asVectors, vectorValue, add, children, cloneFresh, cross, fn, frac, key, mul, neg, num, pointed, pow, relOf, sym, symbols, vec, withChildren } from './ast';
import { UNITS, VECTORS, unitAxis, unitLike, withUnits } from './letters';
import type { Hints } from './simplify';
import { alike, isNeg, negate } from './terms';

const product = (fs: Node[], id?: string): Node => (fs.length === 1 ? fs[0] : mul(fs, id));

/** a vector and what multiplies it: of −2c𝐮/3, 𝐮 with −1, 2 and c on top and 3 below */
function scaled(n: Node): { v: Node; top: Node[]; low: Node[] } {
  if (n.k === 'neg') { const s = scaled(n.arg); return { ...s, top: [num(-1), ...s.top] }; }
  if (n.k === 'frac' && pointed(n.num)) { const s = scaled(n.num); return { ...s, low: [n.den, ...s.low] }; }
  if (n.k === 'mul') {
    const vs = n.factors.filter(pointed);
    if (vs.length === 1) { const s = scaled(vs[0]); return { ...s, top: [...n.factors.filter(f => f !== vs[0]), ...s.top] }; }
  }
  return { v: n, top: [], low: [] };
}

const plain = (fs: Node[]) => fs.every(f => f.k === 'num');
const worth = (fs: Node[]) => fs.reduce((p, f) => p * (f as { v: number }).v, 1);
/** what stands in front of a vector written out, put into its entries: t⟨2, 1⟩ is ⟨2t, t⟩ and ⟨2, 1⟩/3 is ⟨2/3, 1/3⟩.
 *  whole: only numbers that leave whole numbers (what s does; anything else is d's) */
export function putIn(n: Node, h: Hints, whole = false): Node | null {
  if (n.k !== 'mul' && n.k !== 'frac' && n.k !== 'neg') return null;
  const { v, top, low } = scaled(n), minus = top.filter(f => f.k === 'num' && f.v === -1).length % 2, rest = top.filter(f => !(f.k === 'num' && f.v === -1));
  if (v.k !== 'vec') return null;
  if (whole) {
    if (!plain(top) || !plain(low) || !plain(v.items) || !v.items.every(x => Number.isInteger(worth([...top, x]) / worth(low)))) return null;
    [...top, ...low].forEach(f => h.absorbs.set(f.id, v.items[0].id));
    return { ...v, items: v.items.map(x => num(worth([...top, x]) / worth(low), x.id)) };
  }
  return { ...v, items: v.items.map((x, i) => {
    // (its numbers together in front, as you'd write it: 2t⟨3, x⟩ is ⟨6t, 2tx⟩)
    const as = i ? cloneFresh : (f: Node) => f, m = isNeg(x) ? negate(x) : x, fs = [...rest.map(as), ...(m.k === 'mul' ? m.factors : [m])], ns = fs.filter(f => f.k === 'num'), others = fs.filter(f => f.k !== 'num'), w = worth(ns);
    const k = w === 0 ? num(0, x.id) : product([...(w !== 1 || !others.length ? [ns.length === 1 ? ns[0] : num(w)] : []), ...others]), one = low.length ? frac(k, product(low.map(as))) : k;
    return !!minus !== isNeg(x) ? neg(one) : one;
  }) };
}
/** simplify: vectors written out are added up entry by entry, ⟨2, 1⟩ + 3⟨1, 0⟩ = ⟨5, 1⟩. A letter in front stays
 *  there: ⟨2, 1⟩ + t⟨1, 0⟩ is a line */
export function addedUp(ts: Node[], id: string, h: Hints): Node | null {
  const mine = ts.flatMap(t => { const s = scaled(t); return s.v.k === 'vec' && plain(s.top) && plain(s.low) ? [{ t, v: s.v }] : []; });
  if (mine.length < 2 || mine.some(m => m.v.items.length !== mine[0].v.items.length)) return null;
  const by = mine.map(m => (m.t === m.v ? m.v : putIn(m.t, h) as Vec)), first = mine[0].v;
  mine.slice(1).forEach(m => h.absorbs.set(m.v.id, first.id));
  const all = { ...first, items: first.items.map((_, i) => add(by.map(v => v.items[i]))) }, out = ts.flatMap(t => (t === mine[0].t ? [all] : mine.some(m => m.t === t) ? [] : [t]));
  return out.length === 1 ? out[0] : add(out, id);
}
/** ⟨a, b⟩·⟨c, d⟩ as ac + bd and ⟨a, b, c⟩ × ⟨d, e, f⟩ by its entries, wherever they are in n. The same n without one */
export function workedOut(n: Node, said: string[] = []): Node {
  const kids = children(n), next = kids.map(c => workedOut(c, said)), m = next.some((c, i) => c !== kids[i]) ? withChildren(n, next) : n;
  const times = (a: Node, b: Node) => mul([a, b].map(cloneFresh).flatMap(f => (f.k === 'mul' ? f.factors : [f])));
  if (m.k === 'cross' && m.a.k === 'vec' && m.b.k === 'vec' && m.a.items.length === 3 && m.b.items.length === 3) {
    const p = m.a.items, q = m.b.items;
    said.push('cross product');
    return vec([1, 2, 0].map((j, i) => add([times(p[j], q[(i + 2) % 3]), neg(times(p[(i + 2) % 3], q[j]))])), m.id);
  }
  const vs = m.k === 'mul' ? m.factors.filter(pointed) : [], [a, b] = vs;
  if (m.k !== 'mul' || vs.length !== 2 || a.k !== 'vec' || b.k !== 'vec' || a.items.length !== b.items.length) return m;
  said.push('dot product');
  const rest = m.factors.filter(f => !vs.includes(f)), dot = add(a.items.map((x, i) => times(x, b.items[i])), a.id);
  return rest.length ? { ...m, factors: [...rest, dot] } : dot;
}
/** why vectors written out in n can't be put together: they don't have as many entries. Null when nothing is wrong */
export function unlike(n: Node): string | null {
  const sizes = n.k === 'add' ? n.terms.map(t => scaled(t).v) : n.k === 'mul' ? n.factors : n.k === 'cross' ? [n.a, n.b] : [];
  const of = [...new Set(sizes.flatMap(v => (v.k === 'vec' ? [v.items.length] : [])))];
  if (of.length > 1) return `These vectors have ${of.join(' and ')} entries, so they can’t be ${n.k === 'add' ? 'added' : n.k === 'mul' ? 'dotted' : 'crossed'}.`;
  for (const c of children(n)) { const w = unlike(c); if (w) return w; }
  return null;
}
/** what the entries share, in front: ⟨2t, 4t⟩ is 2t⟨1, 2⟩, and ⟨1/3, 2/3⟩ is ⟨1, 2⟩/3 */
export function takenOut(n: Node, common: (a: Add) => Node | null): Node | null {
  if (n.k !== 'vec') return null;
  const some = n.items.filter(x => !(x.k === 'num' && x.v === 0));
  const back = (xs: Node[]): Vec => { let i = 0; return { ...n, items: n.items.map(x => (some.includes(x) ? xs[i++] : x)) }; };
  if (some.length < 2) return null;
  const under = some.map(x => (x.k === 'neg' ? x.arg : x)).map(x => (x.k === 'frac' ? x.den : null));
  if (under[0] && under.every(d => d && key(d) === key(under[0]!))) return frac(back(some.map(x => (x.k === 'neg' ? negate((x.arg as { num: Node }).num) : (x as { num: Node }).num))), under[0]);
  const r = common(add(some));
  if (r?.k !== 'mul') return null;
  const S = r.factors[r.factors.length - 1];
  return S.k === 'add' && S.terms.length === some.length ? mul([...r.factors.slice(0, -1), back(S.terms)]) : null;
}
/** ⟨1 + 2t, 3 − t⟩ as ⟨1, 3⟩ + t⟨2, −1⟩: where a line starts and which way it goes */
export function startAndWay(n: Node): Node | null {
  if (n.k !== 'vec') return null;
  const names = symbols(n), t = ['t', 's', 'λ'].find(v => names.includes(v)) ?? (names.length === 1 ? names[0] : null);
  if (!t) return null;
  const from: Node[] = [], way: Node[] = [], sum = (xs: Node[]) => (xs.length > 1 ? add(xs) : xs[0] ?? num(0));
  for (const x of n.items) {
    const still: Node[] = [], moves: Node[] = [];
    for (const q of x.k === 'add' ? x.terms : [x]) {
      const m = isNeg(q) ? negate(q) : q, top = m.k === 'frac' ? m.num : m, fs = top.k === 'mul' ? top.factors : [top], rest = fs.filter(f => !(f.k === 'sym' && f.name === t));
      if (!symbols(m).includes(t)) { still.push(q); continue; }
      if (rest.length !== fs.length - 1 || rest.some(f => symbols(f).includes(t)) || (m.k === 'frac' && symbols(m.den).includes(t))) return null;
      const k = product(rest.length ? rest : [num(1)]), by = m.k === 'frac' ? frac(k, m.den) : k;
      moves.push(isNeg(q) ? negate(by) : by);
    }
    from.push(sum(still));
    way.push(sum(moves));
  }
  return from.every(x => x.k === 'num' && x.v === 0) ? null : add([{ ...n, items: from }, mul([sym(t), vec(way)])]);
}

const axisOf = (n: Node) => (n.k === 'sym' ? unitAxis(n.name) : null);

/** 𝐢·𝐢 = 1 and 𝐢·𝐣 = 0. Null when the vectors dotted aren't both along an axis */
export function unitDot(fs: Node[]): Node[] | null {
  const vs = fs.filter(pointed);
  if (vs.length !== 2) return null;
  const [i, j] = vs.map(axisOf);
  return i === null || j === null ? null : i === j ? fs.filter(f => !vs.includes(f)) : [num(0)];
}

/** simplify: numbers come out in front, and a vector with itself (or with 0) makes 0 */
export function crossRule(n: Cross, h: Hints): Node | null {
  const none = [n.a, n.b].find(m => m.k === 'num' && m.v === 0);
  if (none) return none;
  const p = scaled(n.a), q = scaled(n.b), i = axisOf(p.v), j = axisOf(q.v);
  if (key(p.v) === key(q.v)) { h.absorbs.set(n.b.id, n.a.id); return num(0); }
  // 𝐢 × 𝐣 = 𝐤, and round in turn
  if (i !== null && j !== null && p.v.k === 'sym') {
    if (i === j) return num(0);
    h.absorbs.set(q.v.id, n.id);
    const third = sym(unitLike(p.v.name, 3 - i - j), n.id), fs = [...p.top, ...q.top, (j - i + 3) % 3 === 1 ? third : neg(third)], low = [...p.low, ...q.low];
    return low.length ? frac(product(fs), product(low)) : product(fs);
  }
  const top = [...p.top, ...q.top], low = [...p.low, ...q.low];
  if (!top.length && !low.length) return null;
  const inner = cross(p.v, q.v, n.id), minus = top.filter(f => f.k === 'num' && f.v === -1).length, rest = top.filter(f => !(f.k === 'num' && f.v === -1));
  const all = rest.length ? mul([...rest, inner]) : inner, over = low.length ? frac(all, product(low)) : all;
  return minus % 2 ? negate(over) : over;
}

/** 𝐮·(𝐮 × 𝐯) is 0: 𝐮 × 𝐯 stands square on both */
export const flatTriple = (fs: Node[]): boolean => {
  const X = fs.find((f): f is Cross => f.k === 'cross');
  return !!X && fs.some(f => f !== X && (key(f) === key(X.a) || key(f) === key(X.b)));
};

/** the vectors of a term in one order, with the sign that takes: 𝐯 × 𝐮 is −(𝐮 × 𝐯) and 𝐮·(𝐯 × 𝐰) is 𝐯·(𝐰 × 𝐮),
 *  so those meet as like terms. Null with no cross product there */
export function oriented(mono: Node[]): { mkey: string; turn: 1 | -1 } | null {
  const Xs = mono.filter((f): f is Cross => f.k === 'cross');
  if (!Xs.length) return null;
  const one = Xs.length === 1 ? mono.filter(f => f !== Xs[0] && aVector(f)) : [], of = one.length === 1 ? one : [];
  let turn: 1 | -1 = 1;
  const sorted = Xs.map(X => {
    const ks = [...of, X.a, X.b].map(key);
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) if (ks[j] < ks[i]) { [ks[i], ks[j]] = [ks[j], ks[i]]; turn = -turn as 1 | -1; }
    return ks.join('×');
  });
  return { mkey: [...sorted, ...mono.filter(f => f.k !== 'cross' && !of.includes(f)).map(alike)].sort().join('·'), turn };
}

/** one step of multiplying out: over a sum on either side, 𝐚 × (𝐛 × 𝐜) = (𝐚·𝐜)𝐛 − (𝐚·𝐛)𝐜, and
 *  (𝐚 × 𝐛)·(𝐜 × 𝐝) = (𝐚·𝐜)(𝐛·𝐝) − (𝐚·𝐝)(𝐛·𝐜), whose square is |𝐚|²|𝐛|² − (𝐚·𝐛)² */
export function openCross(n: Node): Node | null {
  const again = cloneFresh, dot = (a: Node, b: Node) => mul([a, b]);
  if (n.k === 'mul') {
    const [X, Y] = n.factors.filter((f): f is Cross => f.k === 'cross');
    if (!Y) return null;
    const { a, b } = X, { a: c, b: d } = Y, twice = key(a) === key(c);
    const both = add([mul([dot(a, c), dot(b, d)]), neg(mul([dot(again(a), again(d)), twice ? dot(again(c), again(b)) : dot(again(b), again(c))]))]);
    const rest = n.factors.filter(f => f !== X && f !== Y);
    return rest.length ? mul([...rest, both], n.id) : both;
  }
  // |𝐮 × 𝐯|² = |𝐮|²|𝐯|² − (𝐮·𝐯)²
  if (n.k === 'pow' && n.exp.k === 'num' && n.exp.v === 2 && n.base.k === 'fn' && n.base.name === 'abs' && n.base.arg.k === 'cross') {
    const { a, b } = n.base.arg, size = (v: Node) => pow(fn('abs', v), num(2));
    return add([mul([size(a), size(b)]), neg(pow(dot(again(a), again(b)), num(2)))]);
  }
  if (n.k !== 'cross') return null;
  const { a, b } = n, S = (a.k === 'add' ? a : b.k === 'add' ? b : null) as Add | null;
  if (S) {
    const other = S === a ? b : a;
    return add(S.terms.map((t, i) => {
      const o = i ? again(other) : other, m = isNeg(t) ? negate(t) : t, x = S === a ? cross(m, o, i ? undefined : n.id) : cross(o, m, i ? undefined : n.id);
      return isNeg(t) ? neg(x) : x;
    }), S.id);
  }
  if (b.k === 'cross') return add([mul([dot(a, b.b), b.a]), neg(mul([dot(again(a), again(b.a)), again(b.b)]))]);
  if (a.k === 'cross') return add([mul([dot(a.a, b), a.b]), neg(mul([dot(again(a.b), again(b)), again(a.a)]))]);
  return null;
}

/** 𝐮 × 𝐯 + 2𝐮 × 𝐰 = 𝐮 × (𝐯 + 2𝐰): the side every term shares comes out, first or last as it stood */
export function sharedSide(n: Node, h: Hints): Node | null {
  if (n.k !== 'add') return null;
  const ts = n.terms.map(t => {
    const m = isNeg(t) ? negate(t) : t, fs = m.k === 'mul' ? m.factors : [m], X = fs.find((f): f is Cross => f.k === 'cross');
    return X && !fs.some(f => f !== X && pointed(f)) ? { X, minus: isNeg(t), rest: fs.filter(f => f !== X) } : null;
  });
  if (ts.length < 2 || ts.some(t => !t)) return null;
  for (const [side, other] of [['a', 'b'], ['b', 'a']] as const) {
    const first = ts[0]!.X[side];
    if (ts.some(t => key(t!.X[side]) !== key(first))) continue;
    ts.slice(1).forEach(t => h.absorbs.set(t!.X[side].id, first.id));
    const S = add(ts.map(t => { const m = product([...t!.rest, t!.X[other]]); return t!.minus ? neg(m) : m; }), n.id);
    return side === 'a' ? cross(first, S, ts[0]!.X.id) : cross(S, first, ts[0]!.X.id);
  }
  return null;
}

/** its sides the other way round: −(𝐯 × 𝐮) */
export const turnedRound = (n: Cross): Node => neg(cross(n.b, n.a, n.id));

/** 𝐰·(𝐮 × 𝐯) = 𝐮·(𝐯 × 𝐰): the three passed on one place, the same volume. Null when it isn't one of those */
export function passedOn(n: Node): Mul | null {
  if (n.k !== 'mul') return null;
  const i = n.factors.findIndex(f => f.k === 'cross'), j = n.factors.findIndex(f => f.k !== 'cross' && aVector(f));
  if (i < 0 || j < 0 || n.factors.filter(pointed).length !== 2) return null;
  const X = n.factors[i] as Cross, w = n.factors[j];
  return { ...n, factors: n.factors.map((f, k) => (k === i ? cross(X.b, w, X.id) : k === j ? X.a : f)) };
}

/** ⟨1, 2, 3⟩ as 𝐢 + 2𝐣 + 3𝐤, in the unit vectors the work already uses */
export function alongAxes(n: Node): Node | null {
  if (n.k !== 'vec' || n.items.length < 2 || n.items.length > 3) return null;
  const like = [...UNITS.names][0] ?? '𝐢';
  const ts = n.items.flatMap((x, i) => {
    if (x.k === 'num' && x.v === 0) return [];
    const u = sym(unitLike(like, i)), m = isNeg(x) ? negate(x) : x, t = m.k === 'num' && m.v === 1 ? u : mul([...(m.k === 'mul' ? m.factors : [m]), u]);
    return [isNeg(x) ? neg(t) : t];
  });
  return ts.length > 1 ? add(ts, n.id) : ts[0] ?? null;
}
/** and back: 𝐢 + 2𝐣 + 3𝐤 as ⟨1, 2, 3⟩ */
export function byEntries(n: Node): Node | null {
  if (n.k !== 'add') return null;
  const at: Node[][] = [[], [], []];
  for (const t of n.terms) {
    const { v, top, low } = scaled(t), i = axisOf(v);
    if (i === null) return null;
    const minus = top.filter(f => f.k === 'num' && f.v === -1).length % 2, rest = top.filter(f => !(f.k === 'num' && f.v === -1)), k = product(rest.length ? rest : [num(1)]), x = low.length ? frac(k, product(low)) : k;
    at[i].push(minus ? negate(x) : x);
  }
  return vec(at.map(ts => (ts.length > 1 ? add(ts) : ts[0] ?? num(0))), n.id);
}

/** the ways to write a piece with vectors in it */
export function vectorForms(n: Node): { name: string; node: Node }[] {
  const all: [string, Node | null][] = withUnits(symbols(n), () => [
    ['the other way round', n.k === 'cross' ? turnedRound(n) : n.k === 'neg' && n.arg.k === 'cross' ? cross(n.arg.b, n.arg.a, n.arg.id) : null], ['passed on one place', passedOn(n)], ['along the axes', alongAxes(n)], ['by its entries', byEntries(n)], ['a point and a direction', startAndWay(n)],
  ]);
  return all.flatMap(([name, node]) => (node ? [{ name, node }] : []));
}

/** u = ⟨1, 2, 0⟩ (either way round): the letter and its vector */
export function namedVector(e: Eq): { name: string; of: Vec } | null {
  if (relOf(e) !== '=') return null;
  const [a, b] = e.lhs.k === 'vec' ? [e.rhs, e.lhs] : [e.lhs, e.rhs];
  return a.k === 'sym' && b.k === 'vec' && !symbols(b).includes(a.name) ? { name: a.name, of: b } : null;
}
/** the letters these lines make vectors, with how many entries each: u = ⟨1, 2, 0⟩, and then w = u + v. None in a line
 *  with a matrix in it, whose letters have their own names (matrixLetters) */
export function vectorLetters(lines: Eq[]): Map<string, number> {
  const was = VECTORS.size, out = VECTORS.size = new Map(lines.flatMap(e => namedVector(e) ?? []).map(({ name, of }): [string, number] => [name, of.items.length]));
  try {
    for (let more = true; more;) {
      more = false;
      for (const e of lines) {
        if (relOf(e) !== '=' || e.lhs.k !== 'sym' || out.has(e.lhs.name) || symbols(e.rhs).includes(e.lhs.name) || !pointed(e.rhs)) continue;
        const v = asVectors([e.rhs], () => vectorValue(e.rhs, Object.fromEntries(symbols(e.rhs).map((s, i) => [s, 1.3 + 0.4 * i]))));
        if (v) { out.set(e.lhs.name, v.length); more = true; }
      }
    }
    return out;
  } finally { VECTORS.size = was; }
}
