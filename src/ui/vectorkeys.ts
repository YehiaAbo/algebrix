// What C has for a vector: a path (its velocity, how long it is, how it bends), an arrow (its length, and what it is to
// another one), a field (whether it spreads or turns). The lines they make are in engine/curves.ts.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, cloneFresh, eq as mkEq, fieldOp, int, lim, num, relOf, symbols, vec } from '../engine/ast';
import { bothSides, derivativeOf, entries } from '../engine/calcmoves';
import { Curve, Pairing, arcLength, arrowIn, between, curvature, curveOf, lengthOf, pairOf, speed, touchingLine, unitOf, unitTangent, vectorIn } from '../engine/curves';
import { isErr } from '../engine/moves';
import { listed } from './calc';
import type { Tech } from './shared';
import type { App } from './app';

type Put = (group: string, t: Omit<Tech, 'group'>) => void;
type Makes = Eq | { error: string };
const lone = (n: Node): Eq => mkEq(n, num(0), 'expr');

/** the cards of a line that is a vector; false for any other line */
export function vectorTechniques(this: App, put: Put): boolean {
  const eq = this.eq, n = vectorIn(eq);
  if (!n) return false;
  const add = (t: Omit<Tech, 'group'>) => put('Vectors', t), work = (key: string, label: string, why: string, makes: () => Makes, more: Partial<Tech> = {}) => add({ key, label, ok: true, makes, run: () => this.addWork(makes(), why), ...more });
  const asked = (key: string, label: string, why: string, prompt: string, hint: string, makes: (ns: Node[]) => Makes, count: number) =>
    add({ key, label, ok: true, run: () => {}, ask: this.asks(prompt, hint, text => { const p = listed(text); return 'error' in p ? p : p.length !== count ? { error: `${count === 1 ? 'One number' : `${count} numbers`} here, ${hint}.` } : makes(p); }, why) });
  const C = curveOf(eq, this.steps[0]?.eq), A = arrowIn(eq);
  if (C) path(this, eq, n, C, { add, work, asked });
  else if (A) {
    const size = entries(A)!.length, j = this.slots.findIndex((_, i) => { const b = i !== this.cur && arrowIn(this.eqOf(i)); return !!b && entries(b)!.length === size; });
    work('n', 'length', 'length', () => lengthOf(A), { lead: true });
    work('u', 'the same way, one long', 'unit vector', () => unitOf(A));
    // with the other arrow on the stage, or one typed
    const pair = (key: string, label: string, how: Pairing) => (j >= 0
      ? work(key, `${label} (${j + 1})`, `${label} equation ${j + 1}`, () => { const b = arrowIn(this.eqOf(j)); return b ? pairOf(arrowIn(this.eq) ?? A, b, how) : { error: 'The other vector is gone.' }; })
      : add({ key, label, ok: true, run: () => {}, ask: this.asks('', `another vector, like ${size === 2 ? '1, 2' : '1, 0, 2'}`, text => { const p = listed(text.trim().replace(/^[<⟨([]|[>⟩)\]]$/g, '')); return 'error' in p ? p : pairOf(A, p.length === 1 ? p[0] : vec(p), how); }, label) }));
    pair('a', 'angle with', 'angle');
    pair('o', 'dot product with', 'dot');
    pair('p', 'its shadow (projection) on', 'shadow');
    if (size === 3) pair('x', 'cross product with', 'cross');
  } else if (n.k === 'vec' && ['x', 'y', 'z'].some(v => symbols(n).includes(v))) {
    work('v', 'divergence ∇·', 'divergence', () => lone(fieldOp('div', cloneFresh(n))), { lead: true });
    work('w', 'curl ∇×', 'curl', () => lone(fieldOp('curl', cloneFresh(n))));
  } else return false;
  return true;
}

/** the cards of a path, or of its velocity */
function path(app: App, eq: Eq, n: Node, C: Curve, { add, work, asked }: { add: (t: Omit<Tech, 'group'>) => void; work: (key: string, label: string, why: string, makes: () => Makes, more?: Partial<Tech>) => void; asked: (key: string, label: string, why: string, prompt: string, hint: string, makes: (ns: Node[]) => Makes, count: number) => void }) {
  const v = C.v, what = ['velocity', 'acceleration'][C.order] ?? 'derivative', both = relOf(eq) === '=' ? bothSides(eq, v) : null;
  if (both) add({ lead: true, key: 'd', label: `${what} d/d${v}`, ok: !isErr(both), move: both, run: () => app.apply(bothSides(app.eq, v), 1.1) });
  else work('d', `${what} d/d${v}`, what, () => derivativeOf(eq, v), { lead: true });
  if (C.order < 2) {
    work('s', 'speed', 'speed', () => speed(C));
    work('u', 'unit tangent', 'unit tangent', () => unitTangent(C));
    asked('a', 'arc length', 'arc length', 'from, to', 'like 0, 2π', ([a, b]) => arcLength(C, a, b), 2);
    asked('t', 'the line that touches it', 'the line that touches it', `at ${v} =`, 'like 1', ([a]) => touchingLine(C, a), 1);
    work('k', 'curvature', 'curvature', () => curvature(C));
  }
  work('i', 'antiderivative', 'antiderivative', () => lone(int(v, cloneFresh(n))));
  asked('b', C.order === 1 ? 'how far it gets ∫' : 'integral ∫', 'integral', 'from, to', 'like 0, 1', ([a, b]) => between(C, n, a, b), 2);
  asked('l', `limit as ${v} →`, 'limit', `${v} →`, 'a number, or inf', ([a]) => lone(lim(v, a, cloneFresh(n))), 1);
}
