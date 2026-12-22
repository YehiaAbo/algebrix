// Steps taken again on another line (engine/again.ts): the same moves, found by what they did.
import { describe, expect, it } from 'vitest';
import { Eq, find, walk } from '../src/engine/ast';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { Past, pathOf, playAgain, retyped, sameIds, sameKind } from '../src/engine/again';
import { Checked, CheckedResult, applyBothChecked, applyMove, isErr } from '../src/engine/moves';
import { moveAny } from '../src/engine/wrap';
import { tidy, splitCases, leadPositive, quadraticFormula } from '../src/engine/isolate';
import { formsFor } from '../src/engine/forms';
import { givenMoves } from '../src/engine/givens';
import { ungroup } from '../src/engine/select';
import { eliminate } from '../src/engine/systems';

const E = (s: string) => parseEquation(s, true);
const both = (e: Eq, t: string) => applyBothChecked(e, t);
const none = () => null;
/** the id of the piece whose text is t */
const at = (e: Eq, t: string) => { let id = ''; walk(e, n => { if (!id && n.k !== 'eq' && toText(n) === t) id = n.id; }); if (!id) throw new Error(`no ${t} in ${toText(e)}`); return id; };

/** work done by hand: each move takes the line and says what it makes, where it was aimed, what was typed */
class Work {
  path: Past[] = []; now: Eq;
  constructor(readonly start: Eq) { this.now = start; }
  take(r: CheckedResult | null, more: Partial<Past> = {}) { if (!r || isErr(r)) throw new Error(r ? r.error : 'nothing'); this.now = ungroup((r as Checked).eq); this.path.push({ eq: this.now, label: (r as Checked).label, ...more }); return this; }
  on(t: string, f: (e: Eq, sel: string) => CheckedResult) { const sel = at(this.now, t), aim = { path: pathOf(this.now, sel)! }; return this.take(f(this.now, sel), { aim }); }
  both(t: string) { return this.take(both(this.now, t), { typed: t }); }
  again(now: string, facts: (at: string) => Eq | null = none) {
    const r = playAgain(this.start, this.path, sameIds(E(now), this.start).eq, l => facts(l.at), both);
    return { lines: r.done.map(d => toText(d.step.eq)), stopped: r.stopped, done: r.done };
  }
}

describe('the work plays again when a number changes', () => {
  it('a linear equation: across, divide, tidy', () => {
    const w = new Work(E('3x + 5 = 20')).on('5', moveAny);
    w.take(applyMove('simplify', w.now, null)).on('3', moveAny).take(tidy(w.now));
    expect(toText(w.now)).toBe('x = 5');
    const r = w.again('3x + 5 = 26');
    expect(r.stopped).toBeUndefined();
    expect(r.lines[r.lines.length - 1]).toBe('x = 7');
  });
  it('what was typed follows the number it was about', () => {
    const w = new Work(E('3x + 5 = 20')).both('-5');
    expect(retyped('-5', E('3x + 5 = 20'), E('3x + 8 = 20'))).toBe('-(8)');
    const r = w.again('3x + 8 = 20');
    expect(r.lines[0]).toMatch(/− 8/);
  });
  it('a form from Tab', () => {
    const w = new Work(E('x^2 - 5x + 6 = 0')), f = formsFor(w.now, null).find(x => /factor/.test(x.name))!;
    w.take(f as unknown as CheckedResult);
    expect(w.again('x^2 - 7x + 12 = 0').lines[0].replace(/\s/g, '')).toMatch(/\(x−[34]\)\(x−[34]\)=0/);
    // and where it can't be done, it stops there and says so
    expect(w.again('x^2 - 5x + 5 = 0').stopped?.at).toBe(0);
  });
  it('cases: the one you were on, with the others beside it', () => {
    const w = new Work(E('(x - 2)(x - 3) = 0')), c = splitCases(w.now)!;
    w.take({ ...c.first, eq: leadPositive(c.first.eq) });
    const r = w.again('(x - 4)(x - 3) = 0');
    expect(r.lines[0]).toContain('4');
    expect(r.done[0].rest?.length).toBe(1);
  });
  it('a given that says something else', () => {
    const facts = [E('x + y = 7'), E('x y = 10')], w = new Work(E('x^2 + y^2'));
    for (let i = 0; i < 3; i++) { const m = givenMoves(w.now, facts, null)[0]; w.take(m.step, { given: m.facts.map(k => ({ at: `p:${k}`, eq: facts[k] })) }); }
    w.take(applyMove('simplify', w.now, null));
    expect(toText(w.now)).toBe('29');
    const r = w.again('x^2 + y^2', p => (p === 'p:1' ? E('x y = 12') : facts[0]));
    expect(r.lines[r.lines.length - 1]).toBe('25');
    expect(r.lines[2]).toBe('7^2 − 2·12');
  });
  it('a given put in while something else was aimed at, or added to the line', () => {
    const w = new Work(E('x - y = 1')), f = E('x + y = 7');
    w.take(eliminate(w.now, f, 1), { given: [{ at: 'p:0', eq: f }] });
    const r = w.again('x - y = 1', () => E('x + y = 9'));
    expect(r.stopped).toBeUndefined();
    expect(r.lines[0]).toContain('9');
  });
  it('a tidying step with nothing left to tidy is left out, and the ones after it go on', () => {
    const w = new Work(E('3x + 5 = 20')).on('5', moveAny);
    w.take(applyMove('simplify', w.now, null)).on('3', moveAny);
    const r = w.again('3x + 5 = k');
    expect(r.stopped).toBeUndefined();
    expect(r.lines).toEqual(['3x = k − 5', 'x = (k − 5)/3']);
    expect(r.done.map(d => d.at)).toEqual([0, 2]);
  });
  it('says why, when the move has a reason of its own', () => {
    const w = new Work(E('x^2 - 5x + 4 = 0')), c = quadraticFormula(w.now, 'x');
    if ('error' in c) throw new Error(c.error);
    w.take({ ...c.first, eq: leadPositive(c.first.eq) });
    expect(w.again('x^2 - 5x + 7 = 0').stopped?.why).toMatch(/b² − 4ac = −3 is negative/);
  });
  it('a step that was made by hand stops it, with the steps before kept', () => {
    const w = new Work(E('3x + 5 = 20')).on('5', moveAny);
    w.path.push({ eq: E('x = 17'), label: 'typed over' });
    const r = w.again('3x + 5 = 26');
    expect(r.lines.length).toBe(1);
    expect(r.stopped?.at).toBe(1);
  });
});

describe('the same piece keeps its name', () => {
  it('numbers changed in place, and no name twice', () => {
    const a = E('3x + 5 = 20'), b = sameIds(E('3x + 8 = 26'), a).eq;
    expect(find(b, at(a, '5'))).toMatchObject({ k: 'num', v: 8 });
    const seen: string[] = []; walk(b, n => { if (n.k !== 'eq') seen.push(n.id); });
    expect(new Set(seen).size).toBe(seen.length);
  });
  it('knows a number changed from another statement', () => {
    expect(sameKind(E('x y = 10'), E('x y = 12'))).toBe(true);
    expect(sameKind(E('x + y = 7'), E('x y = 10'))).toBe(false);
    expect(sameKind(E('3x + 5 = 20'), E('4x + 5 = -2'))).toBe(true);
    expect(sameKind(E('x^2 + y^2'), E('x^3 + y^3'))).toBe(true);
    expect(sameKind(E('x + y = 7'), E('x + y = k'))).toBe(true);
  });
});
