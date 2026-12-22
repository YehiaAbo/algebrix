// The cross product: read and written, worked out by entries, and by letters (𝐮 × 𝐯 = −𝐯 × 𝐮).
import { describe, expect, it } from 'vitest';
import { Eq, Node, evaluate } from '../src/engine/ast';
import { crossStep, finishCalc } from '../src/engine/calcmoves';
import { derivative } from '../src/engine/calculus';
import { follows } from '../src/engine/judge';
import { formsFor } from '../src/engine/forms';
import { fromLatex, toLatex } from '../src/engine/latex';
import { applyMove, verify } from '../src/engine/moves';
import { parseEquation, parseExpr } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { unitsAmong, withUnits } from '../src/engine/letters';
import { expandAll } from '../src/engine/rewrite';
import { newHints, simplify } from '../src/engine/simplify';

const tidy = (s: string) => toText(simplify(parseExpr(s), newHints())), open = (s: string) => toText(expandAll(parseExpr(s), newHints()));
const ex = (s: string) => parseEquation(s, true);
const done = (e: Eq) => { const r = finishCalc(e); return toText((r.steps.at(-1)?.eq ?? e).lhs); };

describe('the cross product', () => {
  it('is read between vectors, and goes back to the same LaTeX', () => {
    for (const s of ['𝐮 × 𝐯', '𝐰·(𝐮 × 𝐯)', '𝐚 × (𝐛 × 𝐜)', '2(𝐮 × 𝐯)', '|𝐮 × 𝐯|^2', '(𝐮 + 𝐯) × 𝐰', '2𝐮 × 𝐯', '⟨1, 2, 3⟩ × ⟨4, 5, 6⟩', '𝐰 − 𝐮 × 𝐯', '𝐫(t) × 𝐫′(t)', '−𝐮 × 𝐯', '(𝐮 × 𝐯) × 𝐰', '(𝐮 × 𝐯)/2']) {
      const e = parseExpr(s);
      expect(toText(e)).toBe(s);
      expect(toText(fromLatex(toLatex(e)).lhs)).toBe(s);
    }
    // 𝐮·𝐯 × 𝐰 has one meaning; three × go from the left
    expect(toText(parseExpr('𝐮·𝐯 × 𝐰'))).toBe('𝐮·(𝐯 × 𝐰)');
    expect(toText(parseExpr('𝐮 × 𝐯 × 𝐰'))).toBe('(𝐮 × 𝐯) × 𝐰');
    // between numbers × is times, as ever
    expect(toText(parseExpr('2 × x'))).toBe('2x');
  });
  it('by entries', () => {
    expect(evaluate(parseExpr('⟨1, 2, 3⟩ × ⟨4, 5, 6⟩'), {})).toBeCloseTo(evaluate(parseExpr('⟨-3, 6, -3⟩'), {}));
    const r = crossStep(ex('⟨1, 2, 3⟩ × ⟨4, 5, 6⟩'), null);
    expect('eq' in r && toText(r.eq.lhs)).toBe('⟨2·6 − 3·5, 3·4 − 6, 5 − 2·4⟩');
    expect(done(ex('⟨1, 2, 3⟩ × ⟨4, 5, 6⟩'))).toBe('⟨−3, 6, −3⟩');
    expect(done(ex('⟨1, 0, 0⟩·(⟨0, 1, 0⟩ × ⟨0, 0, 1⟩)'))).toBe('1');
    expect(crossStep(ex('⟨1, 2⟩ × ⟨3, 4⟩'), null)).toHaveProperty('error');
  });
  it('by letters', () => {
    expect(tidy('𝐮 × 𝐮')).toBe('0');
    expect(tidy('2𝐮 × 3𝐯')).toBe('6(𝐮 × 𝐯)');
    expect(tidy('(-𝐮) × 𝐯')).toBe('−𝐮 × 𝐯');
    expect(tidy('𝐮 × 𝐯 + 𝐯 × 𝐮')).toBe('0');
    expect(tidy('𝐮 × 𝐯 - 𝐯 × 𝐮')).toBe('2(𝐮 × 𝐯)');
    expect(tidy('𝐮·(𝐮 × 𝐯)')).toBe('0');
    expect(open('(𝐮 + 𝐯) × (𝐮 - 𝐯)')).toBe('−2(𝐮 × 𝐯)');
    expect(open('(𝐮 + 𝐯)·(𝐮 × 𝐯)')).toBe('0');
  });
  it('of the unit vectors, and of what is made of them', () => {
    const ways = [['𝐢', '𝐣', '𝐤'], ['î', 'ĵ', 'k̂'], ['ı̂', 'ȷ̂', 'k̂'], ['i⃗', 'j⃗', 'k⃗'], ['𝐞_1', '𝐞_2', '𝐞_3']].map(w => w.map(c => c.normalize('NFD')));
    for (const [i, j, k] of ways) {
      withUnits([i, j, k], () => {
        expect([tidy(`${i} × ${j}`), tidy(`${j} × ${k}`), tidy(`${k} × ${i}`), tidy(`${j} × ${i}`), tidy(`${i}·${j}`), tidy(`${j}·${j}`), tidy(`|${k}|`)]).toEqual([k, i, j, `−${k}`, '0', '1', '1']);
        expect(open(`(2${i} + 3${j}) × (${i} - ${k})`)).toBe(`2${j} − 3${k} − 3${i}`);
        expect(open(`(2${i} + 3${j})·(${i} - ${k})`)).toBe('2');
      });
    }
    // 𝐤 by itself is a wave's as often as an axis's
    expect([...unitsAmong(['𝐤', '𝐫'])]).toEqual([]);
    expect(follows('\\mathbf{i}\\times\\mathbf{j}', '=', '\\mathbf{k}').k).toBe('same');
    expect(follows('\\hat{\\imath}\\times\\hat{k}', '=', '\\hat{\\jmath}').k).toBe('wrong');
    expect(follows('\\langle 1,2,3\\rangle\\cdot\\hat{\\jmath}', '=', '2').k).toBe('same');
  });
  it('leaves (𝐚·𝐜)𝐛 and (𝐚·𝐛)𝐜 apart', () => {
    expect(open('𝐚 × (𝐛 × 𝐜)')).toBe('(𝐚·𝐜)𝐛 − (𝐚·𝐛)𝐜');
    expect(open('(𝐚 × 𝐛) × 𝐜')).toBe('(𝐚·𝐜)𝐛 − (𝐛·𝐜)𝐚');
    expect(tidy('(𝐚·𝐜)𝐛 + 2(𝐚·𝐜)𝐛')).toBe('3(𝐚·𝐜)𝐛');
    expect(open('|𝐮 × 𝐯|^2')).toBe('|𝐮|^2·|𝐯|^2 − (𝐮·𝐯)^2');
  });
  it('is checked under Σ and ∫, entry by entry', () => {
    expect(follows('\\sum_{i=1}^{4}\\mathbf{r}\\times\\mathbf{p}_i', '=', '\\mathbf{r}\\times\\sum_{i=1}^{4}\\mathbf{p}_i').k).toBe('same');
    expect(follows('\\sum_{i=1}^{4}\\mathbf{r}\\times\\mathbf{p}_i', '=', '\\sum_{i=1}^{4}\\mathbf{p}_i\\times\\mathbf{r}').k).toBe('wrong');
    expect(follows('\\int_0^1\\mathbf{a}\\times t\\mathbf{b}\\,dt', '=', '\\frac{1}{2}\\mathbf{a}\\times\\mathbf{b}').k).toBe('same');
  });
  it('turns round, passes on, and changes between 𝐢 𝐣 𝐤 and entries', () => {
    const forms = (t: string) => Object.fromEntries(formsFor(ex(t), null).map(f => [f.name, toText(f.eq.lhs)]));
    expect(forms('𝐮 × 𝐯')['the other way round']).toBe('−𝐯 × 𝐮');
    expect(forms('𝐰·(𝐮 × 𝐯)')['passed on one place']).toBe('𝐮·(𝐯 × 𝐰)');
    expect(forms('⟨1, -2, 3⟩')['along the axes']).toBe('𝐢 − 2𝐣 + 3𝐤');
    expect(forms('2𝐢 - 𝐤')['by its entries']).toBe('⟨2, 0, −1⟩');
    // Shift + → on the first side: it trades places with the other, for a minus
    const e = ex('𝐰 - 𝐮 × 𝐯'), X = (e.lhs as { terms: { arg: { a: Node } }[] }).terms[1].arg;
    const r = applyMove('slideR', e, X.a.id);
    expect('eq' in r && toText(r.eq.lhs)).toBe('𝐰 + 𝐯 × 𝐮');
  });
  it('knows the length of a vector', () => {
    expect([tidy('|⟨3, 4⟩|'), tidy('|⟨1, 2, 2⟩|'), tidy('|⟨1, 2, 3⟩|')]).toEqual(['5', '3', 'sqrt(14)']);
  });
  it('has its slope by the product rule, order kept', () => {
    const d = derivative(parseExpr('𝐫(t) × 𝐫′(t)'), 't') as Node;
    expect(toText(simplify(d, newHints()))).toBe('𝐫(t) × 𝐫″(t)');
  });
  it('is checked as vectors', () => {
    const says = (a: string, b: string) => verify(ex(a), { eq: ex(b), label: '', hints: newHints(), factor: () => 1, select: null });
    expect(says('𝐚 × (𝐛 × 𝐜)', '(𝐚·𝐜)𝐛 - (𝐚·𝐛)𝐜')).toBeNull();
    expect(says('|𝐮 × 𝐯|^2', '|𝐮|^2|𝐯|^2 - (𝐮·𝐯)^2')).toBeNull();
    expect(says('𝐮 × 𝐯', '𝐯 × 𝐮')).not.toBeNull();
    expect(says('(𝐚 × 𝐛) × 𝐜', '𝐚 × (𝐛 × 𝐜)')).not.toBeNull();
    expect(follows('\\mathbf{u}\\times\\mathbf{v}', '=', '-\\mathbf{v}\\times\\mathbf{u}').k).toBe('same');
    expect(follows('|\\mathbf{u}\\times\\mathbf{v}|', '=', '|\\mathbf{u}||\\mathbf{v}|').k).toBe('wrong');
  });
});
