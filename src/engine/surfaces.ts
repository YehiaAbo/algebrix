// z = f(x, y): a height over a plane, by the letter it goes by. Its slopes along each letter have names
// too (z_x, then z_xy), at a point it has a plane that touches it, and over a box a volume under it. Pure.
import { Env, Eq, Node, add, cloneFresh, eq, evaluate, int, mul, neg, num, partial, relOf, sym, symbols, walk } from './ast';
import { derivative, substitute } from './calculus';
import { newHints, simplify } from './simplify';
import { isNum } from './small';

/** vs: the letters it runs over, in the order x, y, z, t */
export interface Surface { name: string; f: Node; vs: string[] }

/** the letters a height is named by. (A = xy and V = xyz are left alone: there one side of the box often hangs on
 *  the others, and u, v are names of pieces) */
const NAMES = /^([zwfghT])(?:_([xyzt]+))?$/, OVER = ['x', 'y', 'z', 't'];
export const isPlain = (n: Node) => { let ok = true; walk(n, m => { if (['int', 'deriv', 'lim', 'sum', 'mat', 'vec', 'set', 'grad'].includes(m.k)) ok = false; }); return ok; };

export function surfaceOf(e: Eq): Surface | null {
  const rel = relOf(e);
  // a function, or an expression by itself: its height goes by the first name it leaves free
  if (rel === 'expr' || rel === 'def') {
    const f = rel === 'def' ? e.rhs : e.lhs, in_ = symbols(f), vs = OVER.filter(v => in_.includes(v)), name = ['z', 'w', 'h'].find(v => !in_.includes(v));
    return isPlain(f) && vs.length >= 2 && name ? { name, f, vs } : null;
  }
  if (rel !== '=') return null;
  for (const [a, f] of [[e.lhs, e.rhs], [e.rhs, e.lhs]] as const) {
    const m = a.k === 'sym' && NAMES.exec(a.name);
    if (!m || !isPlain(f)) continue;
    const in_ = symbols(f), of = OVER.filter(v => v !== m[1] && (in_.includes(v) || !!m[2]?.includes(v)));
    // a slope of one is still over both letters, whatever is left in it
    if (in_.includes((a as { name: string }).name) || in_.includes(m[1]) || of.length < (m[2] ? 1 : 2)) return null;
    return { name: (a as { name: string }).name, f, vs: of };
  }
  return null;
}

/** its slope along v, named: z_x = ∂/∂x f */
export function slopeAlong(S: Surface, v: string): Eq {
  return eq(sym(S.name.includes('_') ? S.name + v : `${S.name}_${v}`), partial(v, cloneFresh(S.f)));
}

const tidy = (n: Node) => simplify(n, newHints());
const at = (n: Node, vs: string[], point: Node[]) => tidy(vs.reduce((m, v, i) => substitute(m, v, cloneFresh(point[i])), cloneFresh(n)));

/** the plane that touches it at a point: z = 5 + 4(x − 1) + 2(y − 2) */
export function tangentPlane(S: Surface, point: Node[]): Eq | { error: string } {
  if (point.length !== S.vs.length) return { error: `A point has a number for each of ${S.vs.join(' and ')}, like ${S.vs.map((_, i) => i + 1).join(', ')}.` };
  return leaned(S, point);
}

/** 3/4 for −3/4: what is taken away, when it is */
const lessThan = (n: Node): Node | null => (n.k === 'neg' ? n.arg : n.k === 'num' && n.v < 0 ? num(-n.v) : n.k === 'frac' ? (m => m && { ...n, num: m })(lessThan(n.num)) : null);

/** the flat thing that touches it there, over any number of letters: a line, a plane. known: the height and
 *  the slopes at the point, where they come from somewhere else than f */
export function leaned({ name, f, vs }: Surface, point: Node[], known?: { height: Node; slopes: Node[] }): Eq | { error: string } {
  const env: Env = Object.fromEntries(vs.map((v, i) => [v, evaluate(point[i], {})]));
  const slopes = known?.slopes ?? vs.map(v => derivative(f, v));
  const here = evaluate(known?.height ?? f, env);
  if (!Number.isFinite(here)) return { error: `${name} has no value there.` };
  if (slopes.some(d => !d || !Number.isFinite(evaluate(d, env)))) return { error: vs.length > 1 ? 'It has no one plane there: a slope is missing.' : 'It has no slope there, so no one line touches it.' };
  const from = (v: string, p: Node) => (isNum(p, 0) ? sym(v) : p.k === 'num' && p.v < 0 ? add([sym(v), num(-p.v)]) : add([sym(v), neg(cloneFresh(p))]));
  const terms: Node[] = [];
  const height = known?.height ?? at(f, vs, point);
  if (!isNum(height, 0)) terms.push(height);
  vs.forEach((v, i) => {
    const d = at(slopes[i]!, vs, point);
    if (isNum(d, 0)) return;
    const minus = lessThan(d), size = minus ?? d, step = from(v, tidy(cloneFresh(point[i])));
    const term = isNum(size, 1) ? step : mul([...(size.k === 'mul' ? size.factors : [size]), step]);
    terms.push(minus ? neg(term) : term);
  });
  const plane = eq(sym(name), !terms.length ? num(0) : terms.length === 1 ? terms[0] : add(terms));
  // it touches: the same height there, and a little way off as close as a plane that touches is
  const P = (e: Env) => evaluate(plane.rhs, e), size = 1 + Math.abs(here);
  if (Math.abs(P(env) - here) > 1e-7 * size) return { error: 'The numbers did not check out there.' };
  for (const [i, v] of vs.entries()) if (Math.abs(evaluate(slopes[i]!, env) - (P({ ...env, [v]: env[v] + 1 }) - P(env))) > 1e-6 * size * (1 + Math.abs(evaluate(slopes[i]!, env)))) return { error: 'The numbers did not check out there.' };
  return plane;
}

/** the volume between it and the floor, over a box: ∫ ∫ f, the first letter's bounds on the inside */
export function volumeUnder(S: Surface, bounds: Node[]): Eq | { error: string } {
  if (bounds.length !== 2 * S.vs.length) return { error: `Two bounds for each of ${S.vs.join(' and ')}: from, to, from, to.` };
  return eq(S.vs.reduce((f, v, i) => int(v, f, cloneFresh(bounds[2 * i]), cloneFresh(bounds[2 * i + 1])), cloneFresh(S.f)), num(0), 'expr');
}
