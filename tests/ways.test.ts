// Nothing `e` can do is out of reach by hand: every step it takes on an ∫, a limit or a Σ by one of the less
// common ways is a card of C too (engine/ways.ts).
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { Eq, Node, key, relOf, walk } from '../src/engine/ast';
import { finishCalc } from '../src/engine/calcmoves';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { knownIntegral } from '../src/engine/knownint';
import { waysFor } from '../src/engine/ways';

const calcOf = (e: Eq): Node[] => { const out: Node[] = []; walk(e, n => { if (['int', 'lim', 'sum'].includes(n.k)) out.push(n); }); return out; };
const ways = (src: string) => { const e = parseEquation(src, true); return calcOf(e).flatMap(t => waysFor(e, t)); };
const shows = (src: string) => ways(src).map(w => `${w.name} → ${toText(w.move.eq.lhs)}`);

describe('the less common ways, on C', () => {
  it('a substitution that opens a root, or that isn’t written', () => {
    expect(shows('int sqrt(9 - x^2) dx')).toContain('x = 3 sin(θ) → ∫ 9 cos(θ)^2 dθ');
    expect(shows('int_0^1 x/(1 + x^4) dx')[0]).toBe('u = x^2 → ∫_{0}^{1} 1/(2(1 + u^2)) du');
    expect(shows('int (x^2 + 1)/(x^4 + 1) dx')).toEqual(['u = x − 1/x → ∫ 1/(u^2 + 2) du']);
    expect(shows('int sqrt(e^x - 1) dx').some(s => s.startsWith('u = sqrt(e^x − 1) → '))).toBe(true);
  });
  it('the letter it brings in comes with what it stands for, unless there are bounds', () => {
    expect(ways('int sqrt(9 - x^2) dx').map(w => w.u && `${w.u} = ${toText(w.g!)}`)).toContain('θ = sin⁻¹(x/3)');
    expect(ways('int_0^3 sqrt(9 - x^2) dx').every(w => !w.u && !w.g)).toBe(true);
  });
  it('symmetry, a limit of sums, a sum as an integral', () => {
    expect(shows('int_0^(2π) 1/(2 + cos(x)) dx')).toContain('the same on both sides of π → 2 ∫_{0}^{π} 1/(2 + cos(x)) dx');
    expect(shows('lim_{n->inf} sum_{k=1}^n n/(n^2 + k^2)')).toContain('a Riemann sum → ∫_{0}^{1} 1/(x^2 + 1) dx');
    expect(shows('sum_{n=0}^inf (-1)^n/(3n + 1)').some(s => s.endsWith('→ ∫_{0}^{1} 1/(x^3 + 1) dx'))).toBe(true);
  });
  it('nothing where a rule does it at once', () => {
    expect(ways('int x^3 dx')).toEqual([]);
    expect(ways('int cos(3x) dx')).toEqual([]);
  });
  it('and every one of these steps e takes in the bank', () => {
    const D = 'playtest/problems/', missing: string[] = [], letterless = (e: Eq) => key(e).replace(/"[uwstqprz]"/g, '"·"');
    // what C and Tab offer under names of their own (integrate, by parts, plug in, L'Hôpital, one fraction …) isn't asked for here
    const RULES = new Set(['trig substitution', 'half-angle substitution', 'root substitution', 'two halves', 'symmetry', 'trig identity', 'squeeze', 'limit of each term', 'other axis']);
    for (const f of readdirSync(D).filter(f => /^(comp|classic|hard)/.test(f))) for (const line of readFileSync(D + f, 'utf8').split('\n')) {
      if (!line.trim() || line[0] === '#') continue;
      let e: Eq; try { e = parseEquation(line.split('|')[2].split('::')[0], true); } catch { continue; }
      if (relOf(e) !== 'expr') continue;
      for (const s of finishCalc(e).steps) {
        const cards = () => [knownIntegral(e, null), ...calcOf(e).flatMap(t => waysFor(e, t).map(w => w.move))];
        if (RULES.has(s.rule ?? '') && !cards().some(c => c && letterless(c.eq) === letterless(s.eq))) missing.push(`${s.label}: ${toText(e.lhs)}`);
        e = s.eq;
      }
    }
    expect(missing).toEqual([]);
  });
});
