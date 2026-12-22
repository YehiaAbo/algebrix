// A vector with a letter running in it (engine/curves.ts): entry by entry through d/dt, ∫ and lim, what C asks of a path
// and of two arrows, and what the graph makes of it (graph/trail.ts).
import { describe, expect, it } from 'vitest';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { derivStep, finishCalc, hasCalc } from '../src/engine/calcmoves';
import { arcLength, arrowIn, curvature, curveOf, pairOf, speed, touchingLine, unitTangent } from '../src/engine/curves';
import { intStep, plugBounds } from '../src/engine/integrate';
import { limTarget, limitStep } from '../src/engine/limits';
import { applyMove, isErr } from '../src/engine/moves';
import { trigForms } from '../src/engine/polytools';
import { simplifySpot } from '../src/engine/spot';
import { vectorLetters } from '../src/engine/vectors';
import { evaluate, relOf } from '../src/engine/ast';
import type { Eq } from '../src/engine/ast';
import { mover, reachOf, trailOf } from '../src/graph/trail';
import { through } from '../src/story/curve';

const E = (s: string) => parseEquation(s, true), T = (r: ReturnType<typeof derivStep> | Eq | { error: string }) => ('error' in r ? r.error : toText('eq' in r ? r.eq : r));
const s = (e: Eq | { error: string }) => { if ('error' in e) return e.error; const r = applyMove('simplify', e, null); return isErr(r) ? toText(e) : toText(r.eq); };
const done = (e: Eq) => { const f = finishCalc(e); return s(f.steps.length ? f.steps[f.steps.length - 1].eq : e); };
const path = (src: string, from?: string) => curveOf(E(src), from ? E(from) : undefined)!;

describe('entry by entry', () => {
  it('d/dt: what is plain is done at once, the rest is left to do', () => {
    expect(T(derivStep(E('d/dt <cos t, sin t, t/3>'), null))).toBe('⟨−sin(t), cos(t), 1/3⟩');
    expect(T(derivStep(E('d/dt <e^(2t), t>'), null))).toBe('⟨d/dt(e^(2t)), 1⟩');
    expect(T(derivStep(E('d/dt <1, 2>'), null))).toBe('⟨0, 0⟩');
    expect(T(derivStep(E('d/dt (<1,3> + t<2,-1>)'), null))).toMatch(/⟨2, −1⟩$/);
  });
  it('a dot and a cross product have a product rule, and the cross product keeps its order', () => {
    expect(s(E(T(derivStep(E('d/dt (<t,t^2>·<t^3,1>)'), null))))).toBe('4t^3 + 2t');
    expect(T(derivStep(E('d/dt (<t,t^2,1>×<1,t,t^2>)'), null))).toBe('⟨1, 2t, 0⟩ × ⟨1, t, t^2⟩ + ⟨t, t^2, 1⟩ × ⟨0, 1, 2t⟩');
  });
  it('∫: each entry has a constant of its own', () => {
    expect(T(intStep(E('int <cos t, sin t, t^2> dt'), null))).toBe('⟨sin(t) + C_1, −cos(t) + C_2, t^3/3 + C_3⟩');
    expect(done(E('int <t e^t, 1> dt'))).toBe('⟨te^t − e^t + C_1, t + C_2⟩');
    expect(done(E('int (t<1,2>) dt'))).toBe('t^2⟨1, 2⟩/2 + ⟨C_1, C_2⟩');
    expect(done(E('int_0^π <cos t, sin t, t> dt'))).toBe('⟨0, 2, π^2/2⟩');
    const F = intStep(E('int_0^1 <2t, 1> dt'), null); if (isErr(F)) throw new Error(F.error);
    expect(T(plugBounds(F.eq, null))).toBe('⟨1^2, 1⟩ − ⟨0^2, 0⟩');
  });
  it('lim: it goes where its entries go', () => { const e = E('lim t->0 <sin(t)/t, e^t>'); expect(T(limitStep(e, limTarget(e, null)!, 0))).toMatch(/^⟨lim.*, lim.*⟩$/); expect(done(e)).toBe('⟨1, 1⟩'); });
  it('a length: (−3 sin t)² is written 9 sin² t, and a sin² + a cos² is a, under the root too', () => {
    expect(s(E('|<-3 sin t, 3 cos t, 4>|'))).toBe('sqrt(9 sin(t)^2 + 9 cos(t)^2 + 16)');
    expect(trigForms(parseExpr('sqrt(9 sin(t)^2 + 9 cos(t)^2 + 16)')).map(f => toText(f.node))).toContain('sqrt(9 + 16)');
    expect(trigForms(parseExpr('t^2 sin(t)^2 + 1 + t^2 cos(t)^2')).map(f => toText(f.node))).toContain('t^2 + 1');
    expect(trigForms(parseExpr('2 sin(t)^2 + 3 cos(t)^2')).map(f => f.name)).not.toContain('Pythagorean');
  });
  it('s and d work on the whole line with nothing aimed, and say what is wrong with it', () => {
    expect(toText(simplifySpot(E('<1,2,3>×<4,5,6>'))!.move.eq)).toBe('⟨−3, 6, −3⟩');
    expect(toText(simplifySpot(E('<2x,2y>·<3,4>'))!.move.eq)).toBe('6x + 8y');
    expect(T(applyMove('distribute', E('t<2,1> + <0,3>'), null))).toBe('⟨2t, t⟩ + ⟨0, 3⟩');
    expect(T(applyMove('distribute', E('2(x+1) + 3(x+2)'), null))).toMatch(/^Nothing to distribute/);
    expect(s(E('<1,2> + <1,2,3>'))).toBe('⟨1, 2⟩ + ⟨1, 2, 3⟩');
  });
});

describe('a path', () => {
  it('is what one letter runs through; a place, a length or two letters are not', () => {
    expect(path('<cos t, sin t>')).toMatchObject({ v: 't', order: 0, vel: null });
    expect(path('<a cos t, a sin t, b t>').v).toBe('t');
    expect(path('r(θ) = <θ, θ^2>').v).toBe('θ');
    expect(path('r = <x, x^2>').v).toBe('x');
    for (const no of ['<x, y>', '<3, 4>', '<a, b>', '<-y, x, 0>', 'x^2', '<t, 1, 2, 3>', 'd/dt <t, 1>', 'F(x, y) = <y, x>']) expect(curveOf(E(no)), no).toBeNull();
    for (const yes of ['<3, 4>', '<a, b>', 'v = <1, 2, 2>']) expect(arrowIn(E(yes)), yes).toBeTruthy();
    for (const no of ['<x, y>', '<cos t, sin t>', '<u, v>']) expect(arrowIn(E(no)), no).toBeNull();
  });
  it('the velocity worked out of it is still about it', () => {
    const C = path('<-sin t, cos t, 1/3>', 'd/dt <cos t, sin t, t/3>');
    expect(C.order).toBe(1); expect(toText(C.r)).toBe('⟨cos(t), sin(t), t/3⟩');
    expect(toText(speed(C))).toBe('|⟨−sin(t), cos(t), 1/3⟩|');
    expect(T(touchingLine(C, parseExpr('0')))).toBe('⟨1, 0, 0⟩ + s⟨0, 1, 1/3⟩');
  });
  it('speed, unit tangent, length, curvature and the line that touches it', () => {
    const C = path('<3cos t, 3 sin t, 4t>');
    expect(T(speed(C))).toBe('|d/dt(⟨3 cos(t), 3 sin(t), 4t⟩)|');
    expect(done(arcLength(C, parseExpr('0'), parseExpr('2π')))).toBe('10π');
    const u = unitTangent(C), k = curvature(C); if ('error' in u || 'error' in k) throw new Error('no rule');
    // one long everywhere, and 3/25 for a helix of radius 3 that climbs 4
    for (const t of [0.3, 2]) { expect(evaluate(parseExpr(`|${toText(u)}|`), { t })).toBeCloseTo(1, 9); expect(evaluate(k.lhs, { t })).toBeCloseTo(3 / 25, 9); }
    expect(T(touchingLine(path('<t, t^2>'), parseExpr('1')))).toBe('⟨1, 1⟩ + s⟨1, 2⟩');
    expect(T(touchingLine(path('<t^2, t^3>'), parseExpr('0')))).toMatch(/stands still/);
    expect(T(touchingLine(path('<ln(t), t>'), parseExpr('0')))).toMatch(/no place/);
  });
  it('two arrows: dot, angle, shadow, cross, and only between vectors that fit', () => {
    const [a, b] = ['<1,2,2>', '<2,1,-2>'].map(parseExpr);
    expect(T(pairOf(a, b, 'dot'))).toBe('⟨1, 2, 2⟩·⟨2, 1, −2⟩');
    expect(s(E(s(pairOf(parseExpr('<3,4>'), parseExpr('<1,2>'), 'angle'))))).toBe('cos(θ) = 11/(5 sqrt(5))');
    expect(s(pairOf(parseExpr('<3,4>'), parseExpr('<2,0>'), 'shadow'))).toBe('⟨3, 0⟩');
    expect(s(pairOf(a, b, 'cross'))).toBe('⟨−6, 6, −3⟩');
    expect(T(pairOf(a, parseExpr('<1,2>'), 'dot'))).toMatch(/3 entries and the other has 2/);
    expect(T(pairOf(a, parseExpr('5'), 'dot'))).toMatch(/is a vector too/);
    expect(T(pairOf(a, parseExpr('<0,0,0>'), 'angle'))).toMatch(/no direction/);
  });
  it('the circle through three points', () => {
    const c = through([1, 0], [0, 1], [-1, 0])!; c.mid.forEach(x => expect(x).toBeCloseTo(0, 9)); expect(Math.hypot(...c.u)).toBeCloseTo(1, 9); expect(Math.hypot(...c.v)).toBeCloseTo(1, 9);
    expect(through([0, 0], [1, 1], [2, 2])).toBeNull();
  });
});

describe('in the graph', () => {
  const kind = (src: string, from?: string) => { const t = trailOf(E(src), from ? E(from) : undefined); return t && `${t.k} ${t.vs} ${t.size}`; };
  it('a path, a field or a surface, by its letters', () => {
    expect(kind('<cos t, sin t>')).toBe('path t 2');
    expect(kind('<cos t, sin t, t/3>')).toBe('path t 3');
    expect(kind('<-y, x>')).toBe('field x,y 2');
    expect(kind('<cos u, sin u, v>')).toBe('sheet u,v 3');
    expect(kind('<x, y, x^2 + y^2>')).toBe('sheet x,y 3');
    expect(kind('d/dt <cos t, sin t>')).toBe('path t 2');
    for (const no of ['<1, 2>', 'x^2', 'x = 2']) expect(kind(no), no).toBeNull();
  });
  it('goes once round where that closes it, and has its velocity', () => {
    const t = trailOf(E('<cos t, sin t>'))!, r = reachOf(t, {}), m = mover(t, {});
    expect([r.lo, r.hi]).toEqual([0, 2 * Math.PI]);
    m.at(0).forEach((x, i) => expect(x).toBeCloseTo([1, 0][i], 9)); m.vel(0).forEach((x, i) => expect(x).toBeCloseTo([0, 1][i], 9)); m.acc(0).forEach((x, i) => expect(x).toBeCloseTo([-1, 0][i], 9));
  });
  it('r = ⟨1, 3⟩ + t⟨2, −1⟩ and w = u + v name vectors too', () => {
    const lines = ['r = <1,3> + t<2,-1>', 'u = <1,2>', 'v = <0,1>', 'w = u + v', 'y = x^2'].map(E), of = vectorLetters(lines);
    expect(Object.fromEntries(of)).toEqual({ r: 2, u: 2, v: 2, w: 2 });
  });
  it('nothing left to do is nothing left to do', () => { expect(hasCalc(E('<1,2>'))).toBe(false); expect(relOf(E('<1,2>'))).toBe('expr'); });
});
