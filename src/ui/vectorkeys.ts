// What C has for a vector: a path (its velocity, how long it is, how it bends), an arrow (its length, and what it is to
// another one), a field (whether it spreads or turns). The lines they make are in engine/curves.ts.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { Eq, Node, cloneFresh, eq as mkEq, fieldOp, int, lim, num, relOf, vec } from '../engine/ast';
import { alongAt, alongIn, putPath, saidOf } from '../engine/along';
import { bothSides, derivativeOf, entries } from '../engine/calcmoves';
import { Curve, Pairing, arcLength, arrowIn, between, curvature, curveOf, lengthOf, pairOf, speed, touchingLine, unitOf, unitTangent, vectorIn } from '../engine/curves';
import { alongPath, fieldIn, fieldTyped, overPath, pathTyped, potential } from '../engine/fields';
import { givenMoves } from '../engine/givens';
import { isErr } from '../engine/moves';
import { listed } from './calc';
import { alongFace } from './calcsigns';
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
  if (C) {
    path(this, eq, n, C, { add, work, asked });
    // a field, or a height, on another line
    const size = entries(C.r)!.length, j = C.order ? -1 : this.slots.findIndex((_, i) => i !== this.cur && !!overPath(this.eqOf(i), size)), on = j < 0 ? null : overPath(this.eqOf(j), size);
    const over = (text: string): Makes => {
      const p = listed(text), C = curveOf(this.eq, this.steps[0]?.eq);
      if ('error' in p || !C) return 'error' in p ? p : { error: 'This is not a path any more.' };
      if (on) return p.length === 2 ? alongPath(overPath(this.eqOf(j), size)!, C, p[0], p[1]) : { error: 'Two numbers here, like 0, 2π.' };
      const t = fieldTyped(p, size);
      return 'error' in t ? t : alongPath({ field: true, n: t.F }, C, t.a, t.b);
    };
    add({ key: 'w', label: !on ? 'the work of a field along it' : on.field ? `the work of (${j + 1}) along it` : `(${j + 1}) added up along it, ds`, ok: true, run: () => {},
      ask: this.asks(on ? 'from, to' : 'the field, from, to', on ? 'like 0, 2π' : `like ${size === 2 ? '−y, x' : 'y, z, x'}, 0, 2π`, over, on && !on.field ? `equation ${j + 1} added up along it` : 'work along it') });
  }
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
  } else if (fieldIn(eq)) {
    const size = entries(n)!.length, F = potential(n);
    work('v', 'divergence ∇·', 'divergence', () => lone(fieldOp('div', cloneFresh(n))), { lead: true });
    work('w', 'curl ∇×', 'curl', () => lone(fieldOp('curl', cloneFresh(n))));
    add({ key: 'p', label: 'the f it is the gradient of', ok: !('error' in F), why: 'error' in F ? F.error : undefined, makes: () => F, run: () => this.addWork(potential(vectorIn(this.eq)!), 'potential: its gradient is this field', true) });
    add({ key: 'a', ...this.alongCard(size, () => ({ field: true, n: vectorIn(this.eq)! }), 'the work it does along') });
  } else return false;
  return true;
}

/** another line that is a path in so many dimensions, or −1 */
export function pathLine(this: App, size: number): number {
  return this.slots.findIndex((_, i) => { const C = i !== this.cur && curveOf(this.eqOf(i)); return !!C && !C.order && entries(C.r)!.length === size; });
}

/** a field, or a height, added up along the path of another line, or one typed */
export function alongCard(this: App, size: number, on: () => { field: boolean; n: Node }, label: string): Pick<Tech, 'label' | 'ok' | 'run' | 'ask' | 'face'> {
  const j = this.pathLine(size), made = (text: string): Makes => {
    const p = listed(text);
    if ('error' in p) return p;
    const at = j < 0 ? pathTyped(p, size) : p.length === 2 ? { C: curveOf(this.eqOf(j))!, a: p[0], b: p[1] } : { error: 'Two numbers here, like 0, 2π.' };
    return 'error' in at ? at : alongPath(on(), at.C, at.a, at.b);
  };
  return { label: `${label} ${j < 0 ? 'a path' : `(${j + 1})`}`, ok: true, face: () => alongFace(on().field), run: () => {}, ask: this.asks(j < 0 ? 'the path, from, to' : 'from, to', j < 0 ? `like cos t, sin t${size === 3 ? ', t' : ''}, 0, 2π` : 'like 0, 2π', made, j < 0 ? 'integral along the path' : `integral along equation ${j + 1}`) };
}

/** ∫_C 𝐅·d𝐫 on the line: its path put in, from what the page and the other lines say, or typed */
export function curveTechniques(this: App, add: Put): boolean {
  const n = alongAt(this.eq, this.sel);
  if (!n) return false;
  const all = this.facts(), A = alongIn(n.name)!, S = saidOf(A, all.map(f => f.eq)), ready = S.path && S.on && S.ends ? givenMoves(this.eq, all.map(f => f.eq), this.sel).find(m => !isErr(m.step) && m.step.rule === 'along the path') : null;
  const card = (t: Omit<Tech, 'group' | 'key' | 'lead'>) => add('Integrals', { key: 'p', lead: true, ...t });
  if (ready) { card({ label: 'the path put in', ok: true, move: ready.step, run: () => this.takeGiven(ready, all) }); return true; }
  const name = S.asks ?? 'F', size = S.path ? entries(S.path.r)!.length : S.on?.field ? entries(S.on.n)!.length : 2;
  if (!S.on) { card({ label: 'put the path in', ok: false, why: S.asks ? `Nothing says what ${name} is yet: write ${name}(x, y) = ${A.dot || !A.by ? '⟨−y, x⟩' : 'x y'} on the page, or on another line.` : 'I can’t read a field or a height in it.', run: () => {} }); return true; }
  const given = S.used.map(i => ({ at: all[i].at, eq: all[i].eq })), made = (text: string) => {
    const p = listed(text);
    if ('error' in p) return p;
    const at = S.path ? (p.length === 2 ? { C: S.path, a: p[0], b: p[1] } : { error: 'Two numbers here, like 0, 2π.' }) : pathTyped(p, size), now = alongAt(this.eq, this.sel);
    return 'error' in at ? at : now ? putPath(this.eq, now, S.on!, at.C, at.a, at.b) : { error: 'No curve here any more.' };
  };
  card({
    label: S.path ? 'put the path in' : `put a path in for ${A.on}`, ok: true, run: () => {},
    ask: {
      prompt: S.path ? 'from, to' : 'the path, from, to', hint: S.path ? 'like 0, 2π' : `like cos t, sin t${size === 3 ? ', t' : ''}, 0, 2π`,
      makes: text => { const r = made(text); return 'error' in r ? r : r.eq; },
      run: text => { const r = made(text); if ('error' in r) this.refuse(r.error); else this.apply({ ...r, ...(given.length ? { given } : {}) }, 1.1); },
    },
  });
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
    asked('t', 'tangent line', 'line that touches it', `at ${v} =`, 'like 1', ([a]) => touchingLine(C, a), 1);
    work('k', 'curvature', 'curvature', () => curvature(C));
  }
  work('i', 'antiderivative', 'antiderivative', () => lone(int(v, cloneFresh(n))));
  asked('b', C.order === 1 ? 'how far it gets' : 'integral from a to b', 'integral', 'from, to', 'like 0, 1', ([a, b]) => between(C, n, a, b), 2);
  asked('l', `limit as ${v} →`, 'limit', `${v} →`, 'a number, or inf', ([a]) => lone(lim(v, a, cloneFresh(n))), 1);
}
