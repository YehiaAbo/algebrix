// The forms a book would write a piece or a line in, offered under the line while nothing says otherwise
// (? on the stage): a quadratic as a square and as a product, a fraction in parts, a sin + b cos as one wave,
// a line as y = ?x + ?, a conic as its standard form. Only the shapes are written here; holes.ts and
// holeline.ts fill them in, and one that nothing fills is not offered. Pure.
import { CONSTS, Eq, Node, add, children, cloneFresh as fresh, evaluate, key, neg, num, relOf, sym, symbols, withChildren } from './ast';
import { fillHoles, unknownsIn } from './holes';
import { fillLine, type FilledLine } from './holeline';
import { toLatex } from './latex';
import { newHints, simplify } from './simplify';
import { parseEquation } from './parse';
import { factorFully } from './polytools';
import { toText } from './print';
import { coeffsIn, expandAll, polyOf } from './rewrite';

export interface Shape {
  /** as it is typed, and as LaTeX, with its ? */
  text: string; latex: string;
  /** with every ? filled in, and which pieces those are */
  is: Node; put: string[];
  line?: FilledLine;
}

const MOST = 4;
const lettersOf = (n: Node) => symbols(n).filter(v => !(v in CONSTS)).sort((a, b) => Number(/^[x-zt]$/.test(b)) - Number(/^[x-zt]$/.test(a)));
export const nil = (n: Node | undefined) => !n || (n.k === 'num' && n.v === 0) || (!symbols(n).length && Math.abs(evaluate(n, {})) < 1e-12);
/** what is left when the right side is taken from the left */
const less = (e: Eq) => add([fresh(e.lhs), neg(fresh(e.rhs))]);
const tidyUp = (n: Node) => simplify(expandAll(simplify(n, newHints()), newHints()), newHints());
const wrap = (n: Node) => (n.k === 'sym' || n.k === 'num' || n.k === 'fn' || n.k === 'pow' ? toText(n) : `(${toText(n)})`);
/** its coefficients in v, lowest first, when it is a polynomial in it */
export const powers = (n: Node, v: string): Node[] | null => {
  const m = tidyUp(n), one = symbols(m).every(s => s === v) ? polyOf(m) : null, c = one?.v === v ? one.c.map(r => num(r.p / r.q)) : coeffsIn(m, v)?.map(x => tidyUp(x));
  if (!c) return null;
  while (c.length > 1 && nil(c[c.length - 1])) c.pop();
  return c;
};

/** a polynomial in v (a letter, or a piece such as eˣ standing for one) */
function polynomial(c: Node[], v: string): string[] {
  const n = c.length - 1, plain = c.every(x => !symbols(x).length), lead = c[n], one = lead.k === 'num' && lead.v === 1, a = one ? '' : plain ? '?' : wrap(lead);
  if (n === 2 && nil(c[1]) && nil(c[0])) return [];
  // in two factors only where they are plain numbers
  const root = plain ? Math.sqrt(evaluate(c[1], {}) ** 2 - 4 * evaluate(c[2], {}) * evaluate(c[0], {})) : 0;
  if (n === 2) return [...(nil(c[1]) ? [] : [`${a}(${v} + ?)^2 + ?`]), ...(nil(c[0]) ? [`${v}(?)`] : one ? [`(${v} + ?)(${v} + ?)`] : plain && Number.isInteger(root) ? [`(?${v} + ?)(?${v} + ?)`] : [])];
  if (n === 3 && plain) return nil(c[0]) ? [`${v}(?)`] : [one ? `(${v} + ?)(${v} + ?)(${v} + ?)` : `(?${v} + ?)(?${v} + ?)(?${v} + ?)`, one ? `(${v} + ?)(${v}^2 + ?${v} + ?)` : `(?${v} + ?)(?${v}^2 + ?${v} + ?)`, ...(nil(c[2]) || !one ? [] : [`(${v} + ?)^3 + ?${v} + ?`])];
  if (n === 4 && plain && nil(c[1]) && nil(c[3])) return [`${a}(${v}^2 + ?)^2 + ?`, ...(one ? [`(${v}^2 + ?)(${v}^2 + ?)`, `(${v}^2 + ?${v} + ?)(${v}^2 - ?${v} + ?)`] : [])];
  return n > 1 && nil(c[0]) ? [`${v}(?)`] : [];
}

/** a fraction: what goes in whole, then a part over each factor of the bottom */
export function parts(n: Node & { k: 'frac' }, v: string): string[] {
  const top = powers(n.num, v), bottom = powers(n.den, v);
  if (!top || !bottom || bottom.length < 2) return [];
  const over = top.length - bottom.length, whole = over < 0 ? '' : over === 0 ? '? + ' : over === 1 ? `?${v} + ? + ` : null;
  if (whole === null) return [];
  const D = n.den.k === 'mul' || n.den.k === 'pow' ? n.den : factorFully(tidyUp(n.den), newHints()) ?? n.den, fs = (D.k === 'mul' ? D.factors : [D]).filter(f => symbols(f).includes(v));
  const each = fs.flatMap(f => {
    const [b, p] = f.k === 'pow' && f.exp.k === 'num' ? [f.base, f.exp.v] : [f, 1], k = powers(b, v)?.length ?? 9, t = toText(b);
    if (k > 3 || p > 3) return [null];
    return Array.from({ length: p }, (_, i) => `${k === 3 ? `(?${v} + ?)` : '?'}/${i ? `(${t})^${i + 1}` : `(${t})`}`);
  });
  if (each.some(p => !p)) return [];
  return [...(whole ? [`${whole}?/(${toText(n.den)})`] : []), ...(each.length > 1 || (whole && each.length > 1) ? [`${whole}${each.join(' + ')}`] : [])].slice(0, 2);
}

/** sines and cosines of one angle */
export function waves(n: Node): string[] {
  const seen = new Map<string, Set<string>>();
  let top = 1;
  const look = (m: Node, p = 1): void => { if (m.k === 'fn' && (m.name === 'sin' || m.name === 'cos')) { const t = toText(m.arg); seen.set(t, (seen.get(t) ?? new Set()).add(m.name)); top = Math.max(top, p); } children(m).forEach(c => look(c, m.k === 'pow' && m.exp.k === 'num' && c === m.base ? m.exp.v : 1)); };
  look(n);
  if (seen.size !== 1) return [];
  const [[t, fns]] = seen, twice = (k: number) => `(${k}(${t}))`, arg = (k: number) => toText(simplify(parseEquation(`y = ${twice(k)}`).rhs, newHints()));
  if (n.k === 'add' && top === 1 && fns.size === 2) return [`?sin(${t} + ?)`, `?cos(${t} - ?)`];
  if (n.k === 'mul' && top === 1 && fns.size === 2) return [`?sin(${arg(2)})`];
  if (top === 2) return [`? + ?cos(${arg(2)})`];
  if (top === 3 && fns.size === 1) return [`?${[...fns][0]}(${t}) + ?${[...fns][0]}(${arg(3)})`];
  return top === 4 ? [`? + ?cos(${arg(2)}) + ?cos(${arg(4)})`] : [];
}

/** eˣ in e²ˣ + eˣ, sin x in sin²x + sin x: the piece that stands where a letter would */
function kernels(n: Node): { text: string; n: Node }[] {
  const out = new Map<string, Node>();
  const look = (m: Node) => { if ((m.k === 'fn' && m.name !== 'fact') || m.k === 'sqrt' || (m.k === 'pow' && m.base.k === 'sym' && m.base.name === 'e' && symbols(m.exp).length && m.exp.k === 'sym')) out.set(key(m), m); children(m).forEach(look); };
  look(n);
  return [...out.values()].slice(0, 2).map(m => ({ text: toText(m), n: m }));
}
/** the piece as a polynomial in a kernel (e²ˣ is (eˣ)²) */
function inKernel(n: Node, k: Node): Node[] | null {
  const u = '⟦u⟧', at = key(k);
  const put = (m: Node): Node => {
    if (key(m) === at) return sym(u);
    if (k.k === 'pow' && m.k === 'pow' && key(m.base) === key(k.base) && m.exp.k === 'mul' && m.exp.factors.length === 2 && m.exp.factors[0].k === 'num' && key(m.exp.factors[1]) === key(k.exp)) return { ...m, base: sym(u), exp: m.exp.factors[0] };
    return withChildren(m, children(m).map(put));
  };
  const c = powers(put(n), u);
  return c && c.every(x => !symbols(x).length) ? c : null;
}

/** ∫ of a polynomial times eˣ or a sine: the same shape again, with numbers to find */
function guess(n: Node & { k: 'int' }): string[] {
  const v = n.v, fs = n.arg.k === 'mul' ? n.arg.factors : [n.arg], wave = fs.find(f => (f.k === 'pow' && f.base.k === 'sym' && f.base.name === 'e') || (f.k === 'fn' && (f.name === 'sin' || f.name === 'cos')));
  if (n.lo || !wave) return [];
  const rest = fs.filter(f => f !== wave), deg = rest.reduce((d, f) => d + ((powers(f, v)?.length ?? 99) - 1), 0);
  if (deg > 3 || deg < (wave.k === 'fn' ? 1 : 1)) return [];
  const p = Array.from({ length: deg + 1 }, (_, i) => (deg - i > 1 ? `?${v}^${deg - i}` : deg - i ? `?${v}` : '?')).join(' + ');
  if (wave.k === 'pow') return [`(${p})${toText(wave)} + C`];
  return wave.k === 'fn' ? [`(${p})sin(${toText(wave.arg)}) + (${p})cos(${toText(wave.arg)}) + C`] : [];
}

function ofPiece(n: Node): string[] {
  if (n.k === 'int') return guess(n);
  if (n.k === 'vec' && !symbols(n).length) { const r2 = n.items.reduce((s, i) => s + evaluate(i, {}) ** 2, 0), r = Math.sqrt(r2); return r2 && r !== 1 ? [`${Number.isInteger(r) ? r : `sqrt(${r2})`}<${n.items.map(() => '?').join(', ')}>`] : []; }
  if (n.k === 'mat' && n.rows.length === n.rows[0].items.length && n.rows.length < 4 && !symbols(n).length) { const s = n.rows.length, m = (f: (i: number, j: number) => string) => `[${Array.from({ length: s }, (_, i) => `[${Array.from({ length: s }, (_, j) => f(i, j)).join(', ')}]`).join(', ')}]`; return s > 1 ? [`${m((i, j) => (i === j ? '1' : i > j ? '?' : '0'))} ${m((i, j) => (i <= j ? '?' : '0'))}`] : []; }
  if (n.k === 'sqrt') { const inside = ofPiece(n.arg).filter(t => /\^2 \+ \?$/.test(t)).map(t => `sqrt(${t})`); return inside.slice(0, 1); }
  const vs = lettersOf(n), v = vs[0];
  if (!v) return [];
  if (n.k === 'pow' && n.base.k === 'num' && n.base.v > 0 && symbols(n.exp).length) return [`e^(?${wrap(n.exp)})`];
  const w = waves(n);
  if (w.length) { const k = kernels(n).flatMap(q => { const c = inKernel(n, q.n); return c && c.length > 2 && !nil(c[1]) ? polynomial(c, q.text) : []; }); return [...w, ...k]; }
  const f = n.k === 'frac' ? n : null;
  if (f) return parts(f, v);
  for (const q of kernels(n)) { const c = inKernel(n, q.n); if (c && c.length > 2) return polynomial(c, q.text); }
  const squares = vs.filter(x => powers(n, x)?.length === 3);
  if (squares.length > 1 && squares.length < 4) {
    const [x, y] = squares, cross = powers(n, x)![1], tied = symbols(cross).includes(y);
    if (tied) return [`(${x} + ?${y})^2 + ?${y}^2`, `(${x} + ?${y})(${x} + ?${y})`];
    return [`${squares.map(s => (nil(powers(n, s)![1]) ? `${s}^2` : `(${s} + ?)^2`)).join(' + ')} + ?`];
  }
  const best = vs.map(x => ({ x, c: powers(n, x) })).filter(q => q.c && q.c.length > 2).sort((a, b) => b.c!.length - a.c!.length)[0];
  return best ? polynomial(best.c!, best.x) : [];
}

function ofLine(e: Eq): string[] {
  const rel = relOf(e), vs = lettersOf(e), rhs = ofPiece(e.rhs), alone = (n: Node) => (n.k === 'sym' || n.k === 'call') && !(n.k === 'sym' && n.name in CONSTS);
  if (rel === 'expr') return ofPiece(e.lhs);
  const L = (v: string) => { const l = powers(e.lhs, v), r = powers(e.rhs, v); return l && r ? powers(less(e), v) : null; };
  const out: string[] = [];
  if (vs.includes('x') && vs.includes('y') && vs.length === 2) {
    const x = L('x'), y = L('y');
    if (x && y) {
      if (x.length === 2 && y.length === 2 && [...x, ...y].every(c => symbols(c).length < 2) && !symbols(x[1]).length) out.push(...(alone(e.lhs) ? ['?x + ?y = ?'] : ['y = ?x + ?']), 'x/? + y/? = 1');
      else if (y.length === 2 && x.length === 3 && !symbols(y[1]).length) out.push('y = ?(x + ?)^2 + ?', 'y = ?(x + ?)(x + ?)');
      else if (x.length === 3 && y.length === 3 && !symbols(x[1]).length && !symbols(x[2]).length && !symbols(y[2]).length) {
        const a = evaluate(x[2], {}), c = evaluate(y[2], {}), s = (v: string, k: Node[]) => (nil(k[1]) ? `${v}^2` : `(${v} + ?)^2`);
        out.push(Math.abs(a - c) < 1e-9 ? `${s('x', x)} + ${s('y', y)} = ?` : a * c > 0 ? `${s('x', x)}/? + ${s('y', y)}/? = 1` : `${s('x', x)}/? - ${s('y', y)}/? = 1`, ...(a * c < 0 ? [`${s('y', y)}/? - ${s('x', x)}/? = 1`] : []));
      }
    }
  }
  // y = …: the forms of what it is
  if (alone(e.lhs) && rhs.length && !out.length) out.push(...rhs.map(t => `${toText(e.lhs)} ${rel} ${t}`));
  if (vs.length === 1 && !out.length) {
    const c = L(vs[0]), at = (c: Node[], v: string) => polynomial(c, v).map(t => (/\^2 \+ \?$/.test(t) ? `${t.replace(/^\?/, '').replace(/ \+ \?$/, '')} ${rel} ?` : /^\(.*\)$/.test(t) && !/\)\^/.test(t) || /\(\?\)$/.test(t) ? `${t} ${rel} 0` : ''));
    if (c && c.length > 2) out.push(...at(c, vs[0]));
    else if (!c) for (const q of kernels(e)) { const k = inKernel(less(e), q.n); if (k && k.length > 2) { out.push(...at(k, q.text)); break; } }
  }
  // a formula: any of its letters by the others
  if (rel === '=' && vs.length > 1) out.push(...vs.filter(v => !(e.lhs.k === 'sym' && e.lhs.name === v)).reverse().map(v => `${v} = ?`));
  return out.filter(Boolean);
}

/** the forms one after another, each tried as it is asked for, so whoever shows them can stop to draw between two */
export function* formsFor(e: Eq, piece: Node): Generator<Shape | null> {
  const whole = piece.k === 'eq', now = toText(piece), said = new Set([now]);
  let texts: string[] = [], n = 0;
  try { texts = whole ? ofLine(e) : ofPiece(piece); } catch { /* a shape this can't read has no usual forms */ }
  for (const text of texts) {
    if (n >= MOST) return;
    const r = whole ? fillLine(e, text) : fillHoles(piece, text, symbols(e), 6);
    if ('error' in r) { yield null; continue; }
    const is = 'form' in r ? r.form : r.step.eq, t = toText(is);
    if (said.has(t)) { yield null; continue; }
    said.add(t);
    n++;
    yield { text, latex: holed(text, symbols(e)), is, put: r.put, ...('step' in r ? { line: r } : {}) };
  }
}

/** the form as LaTeX, its ? still in it */
function holed(text: string, here: string[]): string {
  const U = unknownsIn(text, here, () => []);
  if ('error' in U) return text;
  const e = parseEquation(U.text, true);
  return toLatex(relOf(e) === 'expr' ? e.lhs : e).replace(/\\[a-zA-Z]+|[A-Z]/g, m => (U.names.includes(m) ? '?' : m));
}
