// Expression tree with stable node ids. Ids survive moves so the renderer can
// animate "the same 3x" from its old place to its new one.
import { indexedValue, letterAt, mentions, unitAxis, VECTORS, vectorName, withUnits } from './letters';

/** struck: crossed out, about to cancel with a partner (drawn with a line through; worth the same) */
interface Base { id: string; from?: string; struck?: boolean }
export interface Num extends Base { k: 'num'; v: number }
export interface Sym extends Base { k: 'sym'; name: string }
export interface Add extends Base { k: 'add'; terms: Node[] }
export interface Mul extends Base { k: 'mul'; factors: Node[] }
export interface Neg extends Base { k: 'neg'; arg: Node }
export interface Frac extends Base { k: 'frac'; num: Node; den: Node }
export interface Pow extends Base { k: 'pow'; base: Node; exp: Node }
export interface Sqrt extends Base { k: 'sqrt'; arg: Node }
/** how a function name is written */
export const FN_TEXT: Record<string, string> = { asin: 'sin⁻¹', acos: 'cos⁻¹', atan: 'tan⁻¹' };
export type FnName = 'sin' | 'cos' | 'tan' | 'asin' | 'acos' | 'atan' | 'ln' | 'log' | 'abs' | 'fact' | 'det' | 'tr' | 'card';
export interface Fn extends Base { k: 'fn'; name: FnName; arg: Node }
/** a named function you defined, like f(x + 1) */
export interface Call extends Base { k: 'call'; name: string; arg: Node }
/** d/dv of arg. dep: variables that depend on v (implicit differentiation): d/dx y = y′.
 *  under: a factor of an integral written after it as d(arg), engine/under.ts */
export interface Deriv extends Base { k: 'deriv'; v: string; arg: Node; dep?: string[]; partial?: boolean; under?: true }
/** the limit of arg as v goes to `to` (from one side with side); v is bound inside */
export interface Lim extends Base { k: 'lim'; v: string; to: Node; side?: '+' | '-'; arg: Node }
/** ∫ arg dv, from lo to hi when both are there (then v is bound inside) */
export interface Int extends Base { k: 'int'; v: string; arg: Node; lo?: Node; hi?: Node }
/** [arg] from v = lo to v = hi: what an antiderivative is worth between two bounds */
export interface At extends Base { k: 'at'; v: string; arg: Node; lo: Node; hi: Node }
/** Σ arg for v = lo to hi (hi may be ∞), or ∏ when prod; v is bound inside */
/** dots: written out, this Σ is the terms in the middle (or the rest, to ∞), drawn as ⋯ */
export interface Sum extends Base { k: 'sum'; v: string; lo: Node; hi: Node; arg: Node; prod?: boolean; dots?: boolean }
/** a vector ⟨a, b, c⟩ */
export interface Vec extends Base { k: 'vec'; items: Node[] }
/** one row of a matrix (a piece of its own to aim at: a row operation acts on it) */
export interface Row extends Base { k: 'row'; items: Node[] }
/** a matrix. bar: an augmented one, the line drawn before this column. vars: the letters its columns
 *  stand for (a system written as a matrix), drawn over them */
export interface Mat extends Base { k: 'mat'; rows: Row[]; bar?: number; vars?: string[] }
/** a set: ∪ and ∩ of several, A ∖ B, A △ B, the complement Aᶜ, or a list {1, 2, 3} (see sets.ts) */
export type SetOp = '∪' | '∩' | '∖' | '△' | 'ᶜ' | '{}';
export interface SetNode extends Base { k: 'set'; op: SetOp; args: Node[] }
/** ∇f: the vector of partial derivatives along vars. With op, ∇·F (divergence) or ∇×F (curl) of a field ⟨…⟩ */
export interface Grad extends Base { k: 'grad'; arg: Node; vars: string[]; op?: 'div' | 'curl' }
/** 𝐚 × 𝐛, the cross product: a vector, and its order counts */
export interface Cross extends Base { k: 'cross'; a: Node; b: Node }
/** How the two sides relate. 'expr' is a lone expression (the right side is an unused 0);
 *  '≟' is an identity to prove: each side may only be rewritten into an equal form. */
export type Rel = '=' | '<' | '>' | '≤' | '≥' | 'expr' | '≟' | 'def';
export interface Eq extends Base { k: 'eq'; lhs: Node; rhs: Node; rel?: Rel }
export type Node = Num | Sym | Add | Mul | Neg | Frac | Pow | Sqrt | Fn | Call | Deriv | Lim | Int | At | Sum | Vec | Row | Mat | SetNode | Grad | Cross | Eq;

/** Named constants: they look like symbols but are never variables. */
export const CONSTS: Record<string, number> = { e: Math.E, π: Math.PI, '∞': Infinity, '∅': 0 };
/** the set with nothing in it, and the one with everything (Ω means that only beside sets) */
export const EMPTY = '∅', ALL = 'Ω';
export const setOf = (op: SetOp, args: Node[], id = newId()): SetNode => ({ k: 'set', id, op, args });
export const isSet = (n: Node): boolean => n.k === 'set' || (n.k === 'sym' && n.name === EMPTY);
export const isConst = (n: Node) => n.k === 'sym' && n.name in CONSTS;

let counter = 0;
export const newId = (): string => 'n' + (++counter).toString(36);
/** Make sure future ids never collide with ids already in `root` (after restoring saved state). */
export function bumpIds(root: Node) {
  walk(root, n => {
    const m = /^n([0-9a-z]+)$/.exec(n.id);
    if (m) counter = Math.max(counter, parseInt(m[1], 36));
    if (n.k === 'mat') MATS.on = true;
  });
}

export const num = (v: number, id = newId()): Num => ({ k: 'num', id, v: v === 0 ? 0 : v });
export const sym = (name: string, id = newId()): Sym => ({ k: 'sym', id, name });
export const add = (terms: Node[], id = newId()): Add => ({ k: 'add', id, terms });
export const mul = (factors: Node[], id = newId()): Mul => ({ k: 'mul', id, factors });
export const neg = (arg: Node, id = newId()): Neg => ({ k: 'neg', id, arg });
export const frac = (n: Node, d: Node, id = newId()): Frac => ({ k: 'frac', id, num: n, den: d });
export const pow = (base: Node, exp: Node, id = newId()): Pow => ({ k: 'pow', id, base, exp });
export const sqrt = (arg: Node, id = newId()): Sqrt => ({ k: 'sqrt', id, arg });
export const fn = (name: FnName, arg: Node, id = newId()): Fn => ({ k: 'fn', id, name, arg });
export const call = (name: string, arg: Node, id = newId()): Call => ({ k: 'call', id, name, arg });
export const deriv = (v: string, arg: Node, dep?: string[], id = newId()): Deriv => (dep?.length ? { k: 'deriv', id, v, arg, dep } : { k: 'deriv', id, v, arg });
/** ∂/∂v: other variables held constant */
export const partial = (v: string, arg: Node, dep?: string[], id = newId()): Deriv => ({ ...deriv(v, arg, dep, id), partial: true });
/** the d(arg) an integral is against */
export const under = (v: string, arg: Node, id = newId()): Deriv => ({ k: 'deriv', id, v, arg, under: true });
const factorsOf = (n: Node): Node[] => (n.k === 'mul' ? n.factors : [n]);
/** the d(…) an integral is against, when it is more than dx */
export const dOf = (T: Int): Deriv | null => (factorsOf(T.arg).find(f => f.k === 'deriv' && f.under) as Deriv) ?? null;
/** what stands between ∫ and its d */
export function beside(T: Int): Node {
  const D = dOf(T);
  if (!D) return T.arg;
  const rest = factorsOf(T.arg).filter(f => f !== D);
  return rest.length === 0 ? num(1, `${T.arg.id}:1`) : rest.length === 1 ? rest[0] : { ...T.arg, factors: rest } as Node;
}
export const vec = (items: Node[], id = newId()): Vec => ({ k: 'vec', id, items });
export const rowOf = (items: Node[], id = newId()): Row => ({ k: 'row', id, items });
/** a matrix from its entries, row by row */
export const mat = (rows: (Node[] | Row)[], opts: { bar?: number; vars?: string[] } = {}, id = newId()): Mat => {
  MATS.on = true;
  return { k: 'mat', id, rows: rows.map(r => (Array.isArray(r) ? rowOf(r) : r)), ...(opts.bar ? { bar: opts.bar } : {}), ...(opts.vars ? { vars: opts.vars } : {}) };
};
/** rows × columns */
export const shape = (m: Mat): [number, number] => [m.rows.length, m.rows[0]?.items.length ?? 0];
export const grad = (arg: Node, vars: string[], id = newId(), op?: 'div' | 'curl'): Grad => (op ? { k: 'grad', id, arg, vars, op } : { k: 'grad', id, arg, vars });
export const cross = (a: Node, b: Node, id = newId()): Cross => ({ k: 'cross', id, a, b });
/** ∇·F or ∇×F, the letters x, y, z as many as F has entries */
export const fieldOp = (op: 'div' | 'curl', F: Node, id = newId()): Grad => grad(F, ['x', 'y', 'z'].slice(0, F.k === 'vec' ? F.items.length : 3), id, op);
/** the variables of a function in the usual order: x, y, z first */
export const varOrder = (vs: string[]) => [...vs].sort((a, b) => { const r = (v: string) => { const i = ['x', 'y', 'z', 't'].indexOf(v); return i < 0 ? 9 : i; }; return r(a) - r(b) || a.localeCompare(b); });
export const lim = (v: string, to: Node, arg: Node, side?: '+' | '-', id = newId()): Lim => (side ? { k: 'lim', id, v, to, arg, side } : { k: 'lim', id, v, to, arg });
export const int = (v: string, arg: Node, lo?: Node, hi?: Node, id = newId()): Int => (lo && hi ? { k: 'int', id, v, arg, lo, hi } : { k: 'int', id, v, arg });
export const at = (v: string, arg: Node, lo: Node, hi: Node, id = newId()): At => ({ k: 'at', id, v, arg, lo, hi });
export const sum = (v: string, lo: Node, hi: Node, arg: Node, id = newId(), prod = false): Sum => (prod ? { k: 'sum', id, v, lo, hi, arg, prod } : { k: 'sum', id, v, lo, hi, arg });
/** the name of a slope with the other letters held still: z → z_x, z_x → z_xy */
export const slopeAlongName = (name: string, v: string) => (name.includes('_') ? name + v : `${name}_${v}`);
/** the name of a derivative: y → y′, y′ → y″, y″ → y‴ */
export const primed = (name: string) => (name + '′').replace('″′', '‴').replace('′′', '″');
/** a vector by its name or as a gradient: 𝐅, r⃗(t), ∇f, and sums and multiples of those: 𝐮 + 2𝐯 */
export const pointing = (n?: Node): boolean => {
  if (!n || n.k === 'vec') return false;
  const was = EVAL.vectors;
  EVAL.vectors = true;
  try { return isVector(n) || matrixNamed(n); } finally { EVAL.vectors = was; }
};
/** a side of a cross product: written out, by its name (a capital there is a vector: 𝐯 × 𝐁), or made of those */
export const pointed = (n: Node): boolean => {
  switch (n.k) {
    case 'neg': case 'deriv': case 'int': case 'lim': return pointed(n.arg);
    case 'sum': return !n.prod && pointed(n.arg);
    case 'mul': return n.factors.filter(pointed).length === 1 || pointing(n);
    case 'frac': return pointed(n.num) && !pointed(n.den);
    case 'add': return n.terms.every(pointed);
    default: return n.k === 'vec' || pointing(n);
  }
};
/** which sides of 𝐚 × 𝐛 need brackets, so it reads one way */
export const crossHeld = ({ a, b }: Cross): [boolean, boolean] => {
  const held = (n: Node) => n.k === 'add' || n.k === 'neg' || n.k === 'cross' || n.k === 'int' || n.k === 'sum' || n.k === 'lim' || (n.k === 'mul' && n.factors.filter(f => f.k === 'vec' || aVector(f)).length > 1);
  return [held(a), held(b) || (b.k === 'mul' && b.factors.some((f, i) => f.k === 'frac' || f.k === 'cross' || (i > 0 && f.k === 'num')))];
};
/** one that is a vector, not a matrix */
export const aVector = (n?: Node) => pointing(n) && !matrixNamed(n!);
/** two of them side by side keep the dot between them, 𝐅·𝐫′(t) and ⟨1, 2⟩·⟨3, 4⟩, but not 𝐀𝐱: a capital is a matrix, save the
 *  fields E, F and G, and anything at a point */
export const dotted = (a: Node | undefined, b: Node) => (a?.k === 'vec' || aVector(a)) && (b.k === 'vec' || pointing(b));
/** a dot product beside another vector is a number of its own, and its brackets say which: (𝐚·𝐛)𝐜, not 𝐚(𝐛·𝐜) */
export const setApart = (f: Node, fs: Node[]) => isDot(f) && fs.some(g => g !== f && (isDot(g) || g.k === 'vec' || aVector(g)));
const isDot = (n: Node) => n.k === 'mul' && n.factors.filter(f => f.k === 'vec' || aVector(f)).length === 2;
/** a factor whose end can't be seen when another comes after it: (∑ n)x is not ∑ nx, and dy x reads as dyx. So it keeps
 *  its brackets, but for an ∫ beside an ∫, whose dx is its end */
export const runsOn = (f: Node, next: Node | undefined) => !!next && ((f.k === 'int' && next.k !== 'int') || (f.k === 'sum' && !f.dots) || f.k === 'lim' || (f.k === 'deriv' && !f.under));
/** the factors of a product, with the products among them opened (the same list when there is nothing to open) */
export const opened = (fs: Node[]): Node[] => (fs.some(f => f.k === 'mul' && !setApart(f, fs)) ? fs.flatMap(f => (f.k === 'mul' && !setApart(f, fs) ? f.factors : [f])) : fs);
/** a differential: dx, dy, dt (a letter of its own, d + one letter; written with an upright d) */
export const isDiff = (name: string) => name[0] === 'd' && name.length > 1 && (/^d[a-zA-Zα-ω]$/.test(name) || (letterAt(name.slice(1)) === name.slice(1) && name[1] !== 'Δ'));
/** d²y: the top of a second derivative d²y/dx² */
export const isDiff2 = (name: string) => /^d²[a-zA-Zα-ω]$/.test(name);
/** d²y/dx²: the second derivative as a fraction, d²y over (dx)² */
/** ln(a)/ln(b) with b a whole number above 1: how log_b(a) is kept, and shown as log_b(a) */
export function logBase(n: Node): { arg: Node; base: Node } | null {
  if (n.k !== 'frac' || n.num.k !== 'fn' || n.num.name !== 'ln' || n.den.k !== 'fn' || n.den.name !== 'ln') return null;
  const b = n.den.arg;
  return b.k === 'num' && Number.isInteger(b.v) && b.v > 1 ? { arg: n.num.arg, base: b } : null;
}

export const isLeibniz2 = (n: Node): boolean =>
  n.k === 'frac' && n.num.k === 'sym' && isDiff2(n.num.name) && n.den.k === 'pow' && n.den.base.k === 'sym' && isDiff(n.den.base.name) && n.den.exp.k === 'num' && n.den.exp.v === 2;
/** names that read as function calls when followed by "(" */
export const FUNC_NAMES = ['f', 'g', 'h'];
/** the functions defined so far (name → parameter and body); the app keeps this in sync with your definitions */
export const DEFS = new Map<string, { param: string; body: Node }>();
/** a definition's letters (f(x, y) = … keeps them as "x,y") and a call's inputs, in order */
export const paramsOf = (d: { param: string }) => d.param.split(',');
export const argsOf = (n: Node): Node[] => (n.k === 'call' && n.arg.k === 'vec' ? n.arg.items : n.k === 'call' ? [n.arg] : []);
/** what DEFS says, as text: anything cached by an equation's key that evaluates it must add this,
 *  since y = I(5) is worth something else (or nothing) when I changes. Set wherever DEFS is filled */
export const defsSig = { v: '' };
/** while the safety net checks a move, f(x) with no definition is some function: one fixed,
 *  wiggly function per name, so what holds for every f holds for it (f(x) + 2 = 5 can move) */
export const EVAL = { anyFn: false, /** 𝐮 and v⃗ are vectors, not numbers (asVectors) */ vectors: false,
  /** one entry of every vector is asked for, not the mix of all */ entry: null as number | null,
  /** how many integrals were too much work to give a number (calculus.ts) */ gaveUp: 0 };
const PIN: Node = { k: 'num', id: 'pin', v: 0.37 };
function someFunction(name: string, a: number): number {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return Math.sin(0.9 * a + h) + 0.37 * a + 0.2 * Math.cos(2.3 * a - h / 7);
}
/** f⁻¹(a) for a function you defined: the y with f(y) = a, found numerically (a sweep for where
 *  f(y) − a changes sign, then halving), so f⁻¹ has a value before (or without) its formula */
function inverseAt(F: string, a: number): number {
  if (!Number.isFinite(a)) return NaN;
  const d = DEFS.get(F)!;
  if (d.param.includes(',')) return NaN;
  const f = (y: number) => evaluate(d.body, { [d.param]: y }) - a;
  let found = NaN;
  const from = LIMITS.nonneg.has(d.param) ? 0 : 1;
  for (const [lo, hi, steps] of [[-10 * from, 10, 200], [-1000 * from, 1000, 400]] as const) {
    let x0: number = lo, f0 = f(x0);
    for (let i = 1; i <= steps && Number.isNaN(found); i++) {
      const x1 = lo + ((hi - lo) * i) / steps, f1 = f(x1);
      if (f0 === 0) found = x0;
      else if (Number.isFinite(f0) && Number.isFinite(f1) && Math.sign(f0) !== Math.sign(f1)) {
        let p = x0, q = x1, fp = f0;
        for (let k = 0; k < 60; k++) { const m = (p + q) / 2, fm = f(m); if (!Number.isFinite(fm)) break; if (Math.sign(fm) === Math.sign(fp)) { p = m; fp = fm; } else q = m; }
        // a jump across a pole changes sign too: only a real crossing counts
        if (Math.abs(f((p + q) / 2)) < 1e-6 * (1 + Math.abs(a))) found = (p + q) / 2;
      }
      x0 = x1; f0 = f1;
    }
    if (!Number.isNaN(found)) return found;
  }
  return NaN;
}

/** one-to-one: a function you defined that only climbs or only falls where it has values, read off
 *  a sweep (cached until the definitions change). Only such a function has an inverse that cancels it */
const ONE: Map<string, boolean> = new Map();
let oneSig = '';
/** where a letter may be (x ≥ 0 limits a function to there): set with the domains */
export const LIMITS = { nonneg: new Set<string>() };
export function oneToOne(F: string): boolean {
  const sig = defsSig.v + [...LIMITS.nonneg].join();
  if (oneSig !== sig) { ONE.clear(); oneSig = sig; }
  if (!DEFS.has(F) || DEFS.get(F)!.param.includes(',')) return false;
  const hit = ONE.get(F);
  if (hit !== undefined) return hit;
  const d = DEFS.get(F)!;
  const from = LIMITS.nonneg.has(d.param) ? 0 : -10;
  const ys = Array.from({ length: 161 }, (_, i) => evaluate(d.body, { [d.param]: from + (i * (10 - from)) / 160 })).filter(Number.isFinite);
  const dirs = new Set(ys.slice(1).map((y, i) => Math.sign(y - ys[i])));
  const ok = ys.length > 8 && dirs.size === 1 && !dirs.has(0);
  ONE.set(F, ok);
  return ok;
}

/** the letters you named (b): u → x², x → sin θ. A named letter is tied to the letters it was
 *  made from, so calculus treats it as changing with them (∫ cos u dx is not cos u · x) */
export const LETS = new Map<string, Node>();
/** the letter that runs in a name with several (the x of u = ax + b); the others are constants of it */
export const runsIn = (vs: string[]) => { const r = (v: string) => (runs(v) ? RUNNING.indexOf(v) : 99); return [...vs].sort((a, b) => r(a) - r(b))[0]; };
const RUNNING = 'x y z t θ φ ψ r s u v w';
/** a letter that is usually a variable, not a constant like k or K */
export const runs = (v: string) => RUNNING.includes(v);
/** the letters that change with v through a name: u when u = x², θ when x = sin θ. running: of u = ax
 *  with u running, only x does (a is held still) */
export function linkedTo(v: string, running = false): string[] {
  const out = new Set<string>();
  for (const [u, e] of LETS) {
    const vs = symbols(e);
    if (vs.includes(v)) out.add(u);
    if (u === v) (running && vs.length ? [runsIn(vs)] : vs).forEach(w => out.add(w));
  }
  out.delete(v);
  return [...out];
}
let callDepth = 0;
export const eq = (lhs: Node, rhs: Node, rel?: Rel): Eq => (rel && rel !== '=' ? { k: 'eq', id: 'eq', lhs, rhs, rel } : { k: 'eq', id: 'eq', lhs, rhs });
export const relOf = (e: Eq): Rel => e.rel ?? '=';
export const isIneq = (e: Eq) => ['<', '>', '≤', '≥'].includes(relOf(e));
/** the same relation read from the other side: a < b ⇔ b > a */
export const flipRel = (r: Rel): Rel => (({ '<': '>', '>': '<', '≤': '≥', '≥': '≤' } as Record<string, Rel>)[r] ?? r);
/** does the relation hold at this point? (NaN when either side is undefined) */
export function holds(e: Eq, env: Env): boolean | null {
  const d = evaluate(e.lhs, env) - evaluate(e.rhs, env);
  if (!Number.isFinite(d)) return null;
  const tol = 1e-9 * (1 + Math.abs(evaluate(e.lhs, env)));
  switch (relOf(e)) {
    case '<': return d < -tol;
    case '>': return d > tol;
    case '≤': return d <= tol;
    case '≥': return d >= -tol;
    default: return Math.abs(d) <= tol;
  }
}

export function children(n: Node): Node[] {
  switch (n.k) {
    case 'num': case 'sym': return [];
    case 'add': return n.terms;
    case 'mul': return n.factors;
    case 'neg': case 'sqrt': case 'fn': case 'call': case 'deriv': case 'grad': return [n.arg];
    case 'vec': case 'row': return n.items;
    case 'mat': return n.rows;
    case 'set': return n.args;
    case 'lim': return [n.to, n.arg];
    case 'int': return n.lo && n.hi ? [n.lo, n.hi, n.arg] : [n.arg];
    case 'at': return [n.arg, n.lo, n.hi];
    case 'sum': return [n.lo, n.hi, n.arg];
    case 'frac': return [n.num, n.den];
    case 'pow': return [n.base, n.exp];
    case 'cross': return [n.a, n.b];
    case 'eq': return [n.lhs, n.rhs];
  }
}

/** Same node (same id), new children. */
export function withChildren<T extends Node>(n: T, kids: Node[]): T {
  switch (n.k) {
    case 'num': case 'sym': return n;
    case 'add': return { ...n, terms: kids };
    case 'mul': return { ...n, factors: kids };
    case 'neg': case 'sqrt': case 'fn': case 'call': case 'deriv': case 'grad': return { ...n, arg: kids[0] };
    case 'vec': case 'row': return { ...n, items: kids };
    case 'mat': return { ...n, rows: kids as Row[] };
    case 'set': return { ...n, args: kids };
    case 'lim': return { ...n, to: kids[0], arg: kids[1] };
    case 'int': return n.lo && n.hi ? { ...n, lo: kids[0], hi: kids[1], arg: kids[2] } : { ...n, arg: kids[0] };
    case 'at': return { ...n, arg: kids[0], lo: kids[1], hi: kids[2] };
    case 'sum': return { ...n, lo: kids[0], hi: kids[1], arg: kids[2] };
    case 'frac': return { ...n, num: kids[0], den: kids[1] };
    case 'pow': return { ...n, base: kids[0], exp: kids[1] };
    case 'cross': return { ...n, a: kids[0], b: kids[1] };
    case 'eq': return { ...n, lhs: kids[0], rhs: kids[1] };
  }
  return n;
}

export function walk(n: Node, visit: (n: Node, parent: Node | null) => void, parent: Node | null = null) {
  visit(n, parent);
  for (const c of children(n)) walk(c, visit, n);
}

/** Deep copy with fresh ids; every copied node remembers which node it was copied from. A whole equation
 *  is always 'eq': that is how the aim says "all of it". */
export function cloneFresh<T extends Node>(n: T): T {
  const kids = children(n).map(cloneFresh);
  const copy = withChildren({ ...n }, kids) as T;
  if (n.k === 'eq') return copy;
  copy.id = newId();
  copy.from = n.id;
  return copy;
}

/** Ancestors from the root down to the node with `id` (inclusive), or null. */
export function findPath(root: Node, id: string): Node[] | null {
  if (root.id === id) return [root];
  for (const c of children(root)) {
    const p = findPath(c, id);
    if (p) return [root, ...p];
  }
  return null;
}

export function find(root: Node, id: string): Node | null {
  const p = findPath(root, id);
  return p ? p[p.length - 1] : null;
}

export function replace<T extends Node>(root: T, id: string, repl: Node): T {
  if (root.id === id) return repl as T;
  const kids = children(root);
  let changed = false;
  const next = kids.map(c => {
    const r = replace(c, id, repl);
    if (r !== c) changed = true;
    return r;
  });
  return changed ? withChildren(root, next) : root;
}

/** Structural key, ignoring ids. Equal keys = identical expressions. */
export function key(n: Node): string {
  if (!n.struck && (n.k === 'num' || n.k === 'sym')) return keyOf(n);
  let k = KEYS.get(n);
  if (k === undefined) KEYS.set(n, (k = n.struck ? '(struck ' + keyOf(n) + ')' : keyOf(n)));
  return k;
}
/** a node is never changed once made, so what it spells is worked out once */
const KEYS = new WeakMap<Node, string>();
function keyOf(n: Node): string {
  switch (n.k) {
    case 'num': return String(n.v);
    case 'sym': return n.name;
    case 'add': return '(+ ' + n.terms.map(key).join(' ') + ')';
    case 'mul': return '(* ' + n.factors.map(key).join(' ') + ')';
    case 'neg': return '(- ' + key(n.arg) + ')';
    case 'frac': return '(/ ' + key(n.num) + ' ' + key(n.den) + ')';
    case 'pow': return '(^ ' + key(n.base) + ' ' + key(n.exp) + ')';
    case 'sqrt': return '(sqrt ' + key(n.arg) + ')';
    case 'fn': return '(' + n.name + ' ' + key(n.arg) + ')';
    case 'call': return '(call ' + n.name + ' ' + key(n.arg) + ')';
    case 'deriv': return '(' + (n.partial ? '∂' : 'd') + '/d' + n.v + (n.dep ? '[' + n.dep.join(',') + ']' : '') + ' ' + key(n.arg) + ')';
    case 'vec': return '(vec ' + n.items.map(key).join(' ') + ')';
    case 'row': return '(row ' + n.items.map(key).join(' ') + ')';
    case 'mat': return '(mat' + (n.bar ?? '') + ' ' + n.rows.map(key).join(' ') + ')';
    case 'set': return '(' + n.op + ' ' + n.args.map(key).join(' ') + ')';
    case 'grad': return '(' + (n.op ?? 'grad') + ' ' + n.vars.join(',') + ' ' + key(n.arg) + ')';
    case 'cross': return '(× ' + key(n.a) + ' ' + key(n.b) + ')';
    case 'lim': return '(lim ' + n.v + ' ' + key(n.to) + (n.side ?? '') + ' ' + key(n.arg) + ')';
    case 'int': return '(int ' + n.v + (n.lo && n.hi ? ' ' + key(n.lo) + ' ' + key(n.hi) : '') + ' ' + key(n.arg) + ')';
    case 'at': return '(at ' + n.v + ' ' + key(n.lo) + ' ' + key(n.hi) + ' ' + key(n.arg) + ')';
    case 'sum': return (n.prod ? '(prod' : '(sum') + (n.dots ? '… ' : ' ') + n.v + ' ' + key(n.lo) + ' ' + key(n.hi) + ' ' + key(n.arg) + ')';
    case 'eq': return '(' + (n.rel ?? '=') + ' ' + key(n.lhs) + ' ' + key(n.rhs) + ')';
  }
}

export type Env = Record<string, number>;
export function evaluate(n: Node, env: Env): number {
  if (EVAL.vectors && (n.k === 'sym' || n.k === 'call') && isVector(n)) return project(vectorValue(n, env)!);
  // a matrix is checked like a vector, through one mix of its entries
  if (MATS.on && MATRIX_KINDS.has(n.k) && isMatrix(n)) { const M = matrixValue(n, env); return M ? project(M.flat()) : NaN; }
  switch (n.k) {
    case 'num': return n.v;
    case 'sym': return n.name in env ? env[n.name] : n.name in CONSTS ? CONSTS[n.name] : indexedValue(n.name, env);
    case 'add': return n.terms.reduce((s, t) => s + evaluate(t, env), 0);
    case 'mul': {
      // two vectors in a product: their dot product
      const vs = n.factors.filter(isVector);
      if (vs.length === 2) {
        const a = vectorValue(vs[0], env), b = vectorValue(vs[1], env);
        if (!a || !b || a.length !== b.length) return NaN;
        return n.factors.filter(f => !vs.includes(f)).reduce((s, t) => s * evaluate(t, env), a.reduce((s, x, i) => s + x * b[i], 0));
      }
      if (vs.length > 2) return NaN;
      return n.factors.reduce((s, t) => s * evaluate(t, env), 1);
    }
    case 'neg': return -evaluate(n.arg, env);
    case 'frac': return isVector(n.den) || (EVAL.vectors && matrixNamed(n.den)) ? NaN : evaluate(n.num, env) / evaluate(n.den, env);
    case 'pow': {
      const b = evaluate(n.base, env), x = evaluate(n.exp, env);
      // 𝐮² is 𝐮·𝐮, and a vector has no other power
      if (EVAL.vectors && isVector(n.base)) return x === 2 ? norm2(n.base, env) : NaN;
      // an odd root of a negative is real: (−8)^(1/3) = −2, (−8)^(2/3) = 4
      if (b < 0 && !Number.isInteger(x)) {
        const e = n.exp.k === 'neg' ? n.exp.arg : n.exp, sg = n.exp.k === 'neg' ? -1 : 1;
        if (e.k === 'frac' && e.num.k === 'num' && e.den.k === 'num' && Number.isInteger(e.num.v) && Number.isInteger(e.den.v) && Math.abs(e.den.v) % 2 === 1) {
          const m = Math.pow(-b, x);
          return Math.abs(e.num.v * sg) % 2 === 0 ? m : -m;
        }
      }
      return Math.pow(b, x);
    }
    case 'sqrt': return Math.sqrt(evaluate(n.arg, env));
    case 'fn': {
      if (n.name === 'det' || n.name === 'tr') { const M = matrixValue(n.arg, env); return !M || M.length !== M[0].length ? NaN : n.name === 'det' ? determinant(M) : M.reduce((s, r, i) => s + r[i], 0); }
      if (n.name === 'card') return countOf(n.arg, env);
      if (n.name === 'abs' && isVector(n.arg)) return Math.sqrt(norm2(n.arg, env));
      const a = evaluate(n.arg, env);
      switch (n.name) {
        case 'sin': return Math.sin(a);
        case 'cos': return Math.cos(a);
        case 'tan': return Math.abs(Math.cos(a)) < 1e-9 ? NaN : Math.tan(a);
        case 'asin': return Math.asin(a);
        case 'acos': return Math.acos(a);
        case 'atan': return Math.atan(a);
        case 'ln': return a > 0 ? Math.log(a) : NaN;
        case 'log': return a > 0 ? Math.log10(a) : NaN;
        case 'abs': return Math.abs(a);
        case 'fact': return a >= 0 && a <= 170 && Number.isInteger(a) ? factorial(a) : CALC.gamma(a + 1);
      }
      return NaN;
    }
    case 'call': {
      const d = DEFS.get(n.name) ?? CALC.primeDef(n.name);
      if (!d && n.name.endsWith('⁻¹') && DEFS.has(n.name.slice(0, -2))) return inverseAt(n.name.slice(0, -2), evaluate(n.arg, env));
      if (!d) return EVAL.anyFn ? someFunction(n.name, evaluate(n.arg, env)) : NaN;
      if (callDepth > 40) return NaN;
      callDepth++;
      const ps = paramsOf(d), as = argsOf(n);
      if (ps.length !== as.length) { callDepth--; return NaN; }
      try { return evaluate(d.body, { ...env, ...Object.fromEntries(ps.map((p, i) => [p, evaluate(as[i], env)])) }); } finally { callDepth--; }
    }
    case 'deriv': { const d = CALC.derive(n); return d ? evaluate(d, env) : NaN; }
    case 'lim': return CALC.limit(n, env);
    // no bounds: while checking, one particular antiderivative (from a fixed start to the variable),
    // the same everywhere, so ∫ … dx and a function defined by one (I(t) = ∫ … dx, and I′) have values
    case 'int': return n.lo && n.hi ? CALC.integral(n, env) : EVAL.anyFn && n.v in env ? CALC.integral({ ...n, lo: PIN, hi: { k: 'sym', id: n.id + ':pin', name: n.v } }, env) : NaN;
    case 'at': {
      // an end at ±∞ is the limit there (−x e^(−x) at ∞ is 0)
      // and an end where it has no value (x² ln x at 0) is the limit from inside the interval
      const end = (b: Node, side: '+' | '-') => {
        const x = evaluate(b, env);
        if (Number.isNaN(x)) return NaN;
        const y = Number.isFinite(x) ? evaluate(n.arg, { ...env, [n.v]: x }) : NaN;
        return Number.isFinite(y) ? y : CALC.limit({ k: 'lim', id: n.id + ':lim', v: n.v, to: b, arg: n.arg, ...(Number.isFinite(x) ? { side } : {}) }, env);
      };
      return end(n.hi, '-') - end(n.lo, '+');
    }
    case 'sum': return CALC.series(n, env);
    case 'grad': if (n.op && !isVector(n)) return fieldValue(n, env) as number;
    // falls through
    case 'vec': case 'cross': { const v = vectorValue(n, env); return v ? project(v) : NaN; }
    case 'eq': return evaluate(n.lhs, env) - evaluate(n.rhs, env);
    // a row by itself, and a matrix (handled above): no number of their own
    case 'row': case 'mat': return NaN;
    // a set stands for which of a few made-up elements it holds (sets.ts decides sets exactly)
    case 'set': return setBits(n, env) ?? NaN;
  }
}

/** the free variables: a limit's variable is bound inside it, and d/dx y brings in y′ */
export function symbols(n: Node): string[] {
  // a matrix letter changes what counts as one (the T of Aᵀ), so nothing is kept while there are any
  if (MATS.on) return lettersOf(n);
  let all = LETTERS.get(n);
  if (!all) LETTERS.set(n, (all = lettersOf(n)));
  return [...all];
}
const LETTERS = new WeakMap<Node, string[]>();
function lettersOf(n: Node): string[] {
  const s = new Set<string>();
  const visit = (m: Node, bound: Set<string>) => {
    // (x_i in a sum over i is no letter of its own)
    if (m.k === 'sym') { if (!(m.name in CONSTS) && !bound.has(m.name) && ![...bound].some(v => mentions(m.name, v))) s.add(m.name); return; }
    if (isTransposed(m)) { visit((m as Pow).base, bound); return; }
    if (m.k === 'lim') { visit(m.to, bound); visit(m.arg, new Set([...bound, ...m.v.split(',')])); return; }
    if ((m.k === 'int' && m.lo && m.hi) || m.k === 'at' || m.k === 'sum') { children(m).forEach(c => visit(c, c === m.arg ? new Set([...bound, m.v]) : bound)); return; }
    if (m.k === 'deriv' && m.dep) { const inner = new Set<string>(); walk(m.arg, q => { if (q.k === 'sym') inner.add(q.name); }); m.dep.forEach(w => { if (inner.has(w) && !bound.has(w)) s.add(m.partial ? slopeAlongName(w, m.v) : primed(w)); }); }
    children(m).forEach(c => visit(c, bound));
  };
  visit(n, new Set());
  return [...s].sort();
}

/** what calculus.ts supplies, so evaluating a derivative or a limit needs no import cycle */
export const CALC: {
  derive: (n: Deriv) => Node | null;
  limit: (n: Lim, env: Env) => number;
  integral: (n: Int, env: Env) => number;
  series: (n: Sum, env: Env) => number;
  gamma: (x: number) => number;
  partialOf: (n: Node, v: string) => Node | null;
  primeDef: (name: string) => { param: string; body: Node } | undefined;
} = { derive: () => null, limit: () => NaN, integral: () => NaN, series: () => NaN, gamma: () => NaN, partialOf: () => null, primeDef: () => undefined };

/** a few made-up elements, each in A or not as A's value says: the bits of the ones a set holds */
const MADE_UP = 20;
function setBits(n: Node, env: Env): number | null {
  const all = (1 << MADE_UP) - 1;
  if (n.k === 'sym') {
    if (n.name === EMPTY) return 0;
    if (n.name === ALL) return all;
    const v = env[n.name];
    if (v === undefined || !Number.isFinite(v)) return null;
    let h = Math.floor(Math.abs(Math.sin(v * 12.9898 + 4.1414)) * 0x7fffffff) | 1;
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
    return (h >>> 5) & all;
  }
  if (n.k !== 'set' || n.op === '{}') return null;
  const ks = n.args.map(a => setBits(a, env));
  if (ks.some(k => k === null)) return null;
  const [a, b] = ks as number[];
  switch (n.op) {
    case '∪': return (ks as number[]).reduce((x, y) => x | y, 0);
    case '∩': return (ks as number[]).reduce((x, y) => x & y, all);
    case '∖': return a & ~b;
    case '△': return a ^ b;
    case 'ᶜ': return all & ~a;
  }
}
/** |S|: a list is counted; otherwise each made-up element has a size of its own, so |A ∪ B| = |A| + |B| − |A ∩ B|
 *  holds for these numbers exactly when it holds for every A and B */
function countOf(n: Node, env: Env): number {
  if (n.k === 'set' && n.op === '{}') return n.args.every(x => x.k === 'num') ? new Set(n.args.map(key)).size : NaN;
  const bits = setBits(n, env);
  if (bits === null) return NaN;
  let s = 0;
  for (let i = 0; i < MADE_UP; i++) if ((bits >> i) & 1) s += 0.3 + ((i * 0.6180339887) % 1);
  return s;
}

/** A vector is checked through one fixed, irrational mix of its entries: equal vectors give
 *  equal numbers, and different ones almost never do. Sums and multiples keep the mix. */
const WEIGHTS = [1, Math.SQRT2, Math.sqrt(3), Math.sqrt(5), Math.sqrt(7), Math.sqrt(11)];
const project = (v: number[]) => (EVAL.entry !== null ? v[EVAL.entry] ?? NaN : v.reduce((s, x, i) => s + x * WEIGHTS[i % WEIGHTS.length] * (1 + Math.floor(i / WEIGHTS.length)), 0));

/** letters that stand for a matrix (A, when an equation says A = […]): the app keeps this in sync, so
 *  A B is a product in that order, not two numbers. Clear the cache with it (matrixLetters) */
export const MATRICES = new Map<string, Node>();
/** on once there is any matrix at all: until then nothing pays for asking */
export const MATS = { on: false };
const MATRIX_KINDS = new Set(['mat', 'sym', 'neg', 'add', 'mul', 'pow', 'frac']);
let known = new WeakMap<Node, boolean>();
export function matrixLetters(ms: Iterable<[string, Node]>) {
  MATRICES.clear();
  for (const [a, m] of ms) MATRICES.set(a, m);
  if (MATRICES.size) MATS.on = true;
  known = new WeakMap();
}
/** Aᵀ: a matrix to the "power" T */
export const isTransposed = (n: Node): boolean => MATS.on && n.k === 'pow' && n.exp.k === 'sym' && n.exp.name === 'T' && isMatrix(n.base);
/** is this piece a matrix (so its products keep their order)? */
export function isMatrix(n: Node): boolean {
  if (!MATS.on) return false;
  if (n.k === 'mat') return true;
  if (n.k === 'sym') return MATRICES.has(n.name);
  const hit = known.get(n);
  if (hit !== undefined) return hit;
  const is = n.k === 'neg' ? isMatrix(n.arg) : n.k === 'mul' ? n.factors.some(isMatrix) : n.k === 'add' ? n.terms.some(isMatrix)
    : n.k === 'pow' ? isMatrix(n.base) : n.k === 'frac' ? isMatrix(n.num) : false;
  known.set(n, is);
  return is;
}

/** a × b, or null when the inner sizes don't fit */
export function timesMatrix(a: number[][], b: number[][]): number[][] | null {
  if (a[0].length !== b.length) return null;
  return a.map(r => b[0].map((_, j) => r.reduce((s, x, k) => s + x * b[k][j], 0)));
}
/** elimination with the largest pivot: the determinant, and the inverse beside it */
function eliminateAll(m: number[][]): { det: number; inv: number[][] | null } {
  const n = m.length, a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  let det = 1;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(a[i][c]) > Math.abs(a[p][c])) p = i;
    if (!Number.isFinite(a[p][c])) return { det: NaN, inv: null };
    if (Math.abs(a[p][c]) < 1e-12 * (1 + Math.max(...m.flat().map(Math.abs)))) return { det: 0, inv: null };
    if (p !== c) { [a[p], a[c]] = [a[c], a[p]]; det = -det; }
    det *= a[c][c];
    const k = a[c][c];
    a[c] = a[c].map(x => x / k);
    for (let i = 0; i < n; i++) if (i !== c && a[i][c]) { const f = a[i][c]; a[i] = a[i].map((x, j) => x - f * a[c][j]); }
  }
  return { det, inv: a.map(r => r.slice(n)) };
}
export const determinant = (m: number[][]): number => eliminateAll(m).det;

/** a matrix's entries as numbers; a vector ⟨…⟩ beside one is a column. Null when the sizes don't fit */
export function matrixValue(n: Node, env: Env): number[][] | null {
  switch (n.k) {
    case 'mat': {
      const m = n.rows.map(r => (r.k === 'row' ? r.items.map(x => evaluate(x, env)) : []));
      return m[0]?.length && m.every(r => r.length === m[0].length) ? m : null;
    }
    case 'sym': { const d = MATRICES.get(n.name); return d ? matrixValue(d, env) : null; }
    case 'vec': return n.items.map(x => [evaluate(x, env)]);
    case 'neg': { const a = matrixValue(n.arg, env); return a && a.map(r => r.map(x => -x)); }
    case 'frac': { const a = matrixValue(n.num, env), k = evaluate(n.den, env); return isMatrix(n.den) ? null : a && a.map(r => r.map(x => x / k)); }
    case 'add': {
      const ms = n.terms.map(t => matrixValue(t, env)), a = ms[0];
      if (!a || ms.some(m => !m || m.length !== a.length || m[0].length !== a[0].length)) return null;
      return a.map((r, i) => r.map((_, j) => ms.reduce((s, m) => s + m![i][j], 0)));
    }
    case 'mul': {
      let k = 1, cur: number[][] | null = null;
      for (const f of n.factors) {
        if (!isMatrix(f) && !isVector(f)) { k *= evaluate(f, env); continue; }
        const m = matrixValue(f, env) ?? (isVector(f) ? vectorValue(f, env)?.map(x => [x]) ?? null : null);
        if (!m) return null;
        // ⟨a, b⟩ before a matrix is a row
        cur = !cur ? m : timesMatrix(cur, m) ?? (cur[0].length === 1 && cur.length === m.length ? timesMatrix([cur.map(r => r[0])], m) : null);
        if (!cur) return null;
      }
      return cur && cur.map(r => r.map(x => x * k));
    }
    case 'pow': {
      const a = matrixValue(n.base, env);
      if (!a) return null;
      if (isTransposed(n)) return a[0].map((_, j) => a.map(r => r[j]));
      const p = evaluate(n.exp, env);
      if (!Number.isInteger(p) || Math.abs(p) > 60 || a.length !== a[0].length) return null;
      const base = p < 0 ? eliminateAll(a).inv : a;
      if (!base) return null;
      let out: number[][] = a.map((_, i) => a.map((_, j) => (i === j ? 1 : 0)));
      for (let i = 0; i < Math.abs(p); i++) out = timesMatrix(out, base)!;
      return out;
    }
    default: return null;
  }
}

/** is this piece a vector (so a product of two is a dot product)? */
export function isVector(n: Node): boolean {
  if (MATS.on && isMatrix(n)) return false;
  switch (n.k) {
    case 'vec': case 'cross': return true;
    case 'grad': return n.op === 'div' ? false : n.op === 'curl' ? n.vars.length === 3 : true;
    case 'neg': return isVector(n.arg);
    case 'mul': return n.factors.filter(isVector).length === 1;
    case 'frac': return isVector(n.num) && !isVector(n.den);
    case 'add': return n.terms.length > 0 && n.terms.every(isVector);
    case 'sym': case 'call': return EVAL.vectors && vectorName(n.name) && !matrixNamed(n);
    case 'deriv': case 'int': case 'lim': return isVector(n.arg);
    case 'sum': return !n.prod && isVector(n.arg);
    default: return false;
  }
}
/** 𝐀 is a matrix by its name (𝐄, 𝐅 and 𝐆 are fields) */
export const matrixNamed = (n: Node): boolean => n.k === 'sym' && vectorName(n.name) && /^[A-DH-Z]/.test(n.name.normalize('NFKD'));
const norm2 = (n: Node, env: Env): number => { const v = vectorValue(n, env); return v ? v.reduce((s, x) => s + x * x, 0) : NaN; };
/** a vector by its name as numbers: a way of its own (𝐫, 𝐫′ and d𝐫 share one, so slopes come out right) times the
 *  letter's number. Sums and multiples hold as they do for numbers; |𝐮·𝐯| = |𝐮||𝐯| doesn't */
function wayOf(name: string): number[] {
  let h = 7;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) % 99991;
  return Array.from({ length: VECTORS.size.get(name) ?? 3 }, (_, k) => k + 1).map(i => 0.4 + ((h * (0.6180339887 + i * 0.3247179572)) % 1) * (i === 2 ? -1.3 : 1.1));
}
/** the trees with their named vectors as vectors, not numbers, and 𝐢, 𝐣, 𝐤 along the axes */
export function asVectors<T>(trees: Node[], f: () => T): T {
  const names = new Set<string>();
  for (const t of trees) walk(t, n => { if ((n.k === 'sym' || n.k === 'call') && vectorName(n.name)) names.add(n.name); });
  const was = EVAL.vectors;
  EVAL.vectors = names.size > 0;
  try { return names.size ? withUnits(names, f) : f(); } finally { EVAL.vectors = was; }
}
/** a Σ, ∫ or limit of a vector is one of each entry */
function eachEntry(n: Node, env: Env): number[] {
  const was = EVAL.entry, out: number[] = [];
  try { for (let i = 0; i < 3; i++) { EVAL.entry = i; out.push(evaluate(n, env)); } } finally { EVAL.entry = was; }
  return Number.isNaN(out[2]) ? out.slice(0, 2) : out;
}

/** a vector's entries */
export function vectorValue(n: Node, env: Env): number[] | null {
  switch (n.k) {
    case 'vec': return n.items.map(i => evaluate(i, env));
    case 'sym': case 'call': {
      // (where a bold letter is read as a number, it has no entries)
      if (!EVAL.vectors) return null;
      const axis = unitAxis(n.name);
      if (axis !== null) return [0, 1, 2].map(i => (i === axis ? 1 : 0));
      const d = n.k === 'call' ? DEFS.get(n.name) : undefined, ps = d && paramsOf(d), as = n.k === 'call' ? argsOf(n) : [];
      if (d && ps!.length === as.length && isVector(d.body) && callDepth < 40) {
        callDepth++;
        try { return vectorValue(d.body, { ...env, ...Object.fromEntries(ps!.map((p, i) => [p, evaluate(as[i], env)])) }); } finally { callDepth--; }
      }
      EVAL.vectors = false;
      try { const s = evaluate(n, env); return wayOf(n.name).map(x => x * s); } finally { EVAL.vectors = true; }
    }
    case 'cross': {
      const p = vectorValue(n.a, env), q = vectorValue(n.b, env);
      if (p?.length !== 3 || q?.length !== 3) return null;
      return [0, 1, 2].map(i => p[(i + 1) % 3] * q[(i + 2) % 3] - p[(i + 2) % 3] * q[(i + 1) % 3]);
    }
    case 'deriv': { const d = CALC.derive(n); return d && vectorValue(d, env); }
    // a plain 0 beside a vector is the zero vector
    case 'num': return n.v === 0 ? [0, 0, 0] : null;
    case 'sum': case 'int': case 'lim': return isVector(n) ? eachEntry(n, env) : null;
    case 'grad': if (n.op) { const f = fieldValue(n, env); return Array.isArray(f) ? f : null; }
      return n.vars.map(v => { const d = CALC.partialOf(n.arg, v); return d ? evaluate(d, env) : NaN; });
    case 'neg': { const a = vectorValue(n.arg, env); return a && a.map(x => -x); }
    case 'mul': {
      const v = n.factors.find(isVector) ?? n.factors.find(matrixNamed);
      const a = v ? vectorValue(v, env) : null;
      if (!a) return null;
      const k = n.factors.filter(f => f !== v).reduce((s, t) => s * evaluate(t, env), 1);
      return a.map(x => x * k);
    }
    case 'frac': { const a = vectorValue(n.num, env); const k = evaluate(n.den, env); return a && a.map(x => x / k); }
    case 'add': {
      const vs = n.terms.map(t => vectorValue(t, env));
      if (vs.some(v => !v || v.length !== vs[0]!.length)) return null;
      return vs[0]!.map((_, i) => vs.reduce((s, v) => s + v![i], 0));
    }
    default: return null;
  }
}

function factorial(n: number) { let p = 1; for (let i = 2; i <= n; i++) p *= i; return p; }

export const hasSymbols = (n: Node) => symbols(n).length > 0;

export function allIds(n: Node): string[] {
  const ids: string[] = [];
  walk(n, m => ids.push(m.id));
  return ids;
}

/** ∇·F (a number) or ∇×F (a vector in 3D, a number in 2D) of a field written out as ⟨P, Q, R⟩ */
function fieldValue(n: Grad, env: Env): number | number[] {
  const F = n.arg;
  if (F.k !== 'vec' || F.items.length !== n.vars.length) return NaN;
  const d = (i: number, v: string) => { const p = CALC.partialOf(F.items[i], v); return p ? evaluate(p, env) : NaN; };
  const [x, y, z] = n.vars;
  if (n.op === 'div') return n.vars.reduce((s, v, i) => s + d(i, v), 0);
  if (n.vars.length === 2) return d(1, x) - d(0, y);
  if (n.vars.length !== 3) return NaN;
  return [d(2, y) - d(1, z), d(0, z) - d(2, x), d(1, x) - d(0, y)];
}
