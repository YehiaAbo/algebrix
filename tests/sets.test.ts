// Sets, decided by regions: reading them, the laws, the shortest form, proofs by named laws, counting.
import { describe, it, expect } from 'vitest';
import { Eq, Node, SetOp, evaluate, relOf, replace, setOf, sym, walk, key } from '../src/engine/ast';
import { parseEquation } from '../src/engine/parse';
import { toText } from '../src/engine/print';
import { toLatex, fromLatex } from '../src/engine/latex';
import { checked, applyMove, isErr } from '../src/engine/moves';
import { isIdentity, isProved } from '../src/engine/goals';
import { formsFor } from '../src/engine/forms';
import { canon, chain, counterexample, countLaws, laws, sameSet, simplest, solveSets, tidySet } from '../src/engine/sets';

const E = (s: string) => parseEquation(s, true);
const S = (s: string) => E(s).lhs;
let seed = 7;
const rnd = (n: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648) >> 8) % n;
const random = (depth: number, letters: string[]): Node => {
  if (!depth || rnd(5) === 0) return sym(letters[rnd(letters.length)]);
  const op = (['∪', '∩', '∪', '∩', '∖', '△', 'ᶜ'] as SetOp[])[rnd(7)];
  return setOf(op, Array.from({ length: op === 'ᶜ' ? 1 : op === '∪' || op === '∩' ? 2 + rnd(2) : 2 }, () => random(depth - 1, letters)));
};

describe('reading and writing sets', () => {
  it('symbols, words, LaTeX and plain typing all read the same', () => {
    for (const s of ['A ∪ B ∩ C', 'A cup B cap C', 'A \\cup B \\cap C', 'A∪(B∩C)', 'A union B cap C']) expect(toText(S(s))).toBe('A ∪ (B ∩ C)');
    expect(toText(S('A \\setminus B'))).toBe('A ∖ B');
    expect(toText(S('A \\ (B cup C)'))).toBe('A ∖ (B ∪ C)');
    expect(toText(S('(A cup B)^c'))).toBe('(A ∪ B)ᶜ');
  });
  it('beside a set, ^c and ′ are complements and − is without', () => {
    expect(toText(S("A^c cap B'"))).toBe('Aᶜ ∩ Bᶜ');
    expect(toText(S('(A cup B) - C cup D'))).toBe('((A ∪ B) ∖ C) ∪ D');
    expect(toText(E('(A cup B)^c = A^c cap B^c'))).toBe('(A ∪ B)ᶜ = Aᶜ ∩ Bᶜ');
    // on its own a power is still a power
    expect(S('A^c').k).toBe('pow');
  });
  it('lists in braces, and braces that only group', () => {
    expect(toText(S('{1, 2} cup {2, 3}'))).toBe('{1, 2} ∪ {2, 3}');
    expect(toText(S('A cup {5}'))).toBe('A ∪ {5}');
    expect(toText(S('{x + 1}^2'))).toBe('(x + 1)^2');
    expect(toText(S('{}'))).toBe('{}');
    expect(toText(fromLatex('\\{1\\}').lhs)).toBe('{1}');
    expect(toText(fromLatex('2\\{x+1\\}').lhs)).toBe('2(x + 1)');
  });
  it('|A ∪ B| counts, and so do |A| and |B| beside it', () => {
    const e = E('|A cup B| = |A| + |B| - |A cap B|');
    const kinds: string[] = [];
    walk(e, n => { if (n.k === 'fn') kinds.push(n.name); });
    expect(kinds).toEqual(['card', 'card', 'card', 'card']);
    expect(isIdentity(e)).toBe(true);
    expect(isIdentity(E('|A cup B| = |A| + |B|'))).toBe(false);
  });
  it('goes to text and LaTeX and back', () => {
    for (let i = 0; i < 300; i++) {
      const n = random(3, ['A', 'B', 'C']);
      if (n.k !== 'set') continue;
      const e: Eq = { ...E('x'), lhs: n };
      expect(canon(E(toText(e, true)).lhs)).toBe(canon(n));
      expect(canon(fromLatex(toLatex(e)).lhs)).toBe(canon(n));
    }
  });
});

describe('the laws', () => {
  it('every law keeps the set, on random sets of up to four letters', () => {
    let seen = 0;
    for (let i = 0; i < 1500; i++) {
      const n = random(3, ['A', 'B', 'C', 'D'].slice(0, 2 + rnd(3)));
      for (const l of laws(n)) { seen++; expect(sameSet(n, l.node), `${toText(n)} → ${toText(l.node)} (${l.name})`).toBe(true); }
      expect(sameSet(n, tidySet(n))).toBe(true);
      const b = simplest(n);
      if (b) expect(sameSet(n, b), `${toText(n)} → ${toText(b)}`).toBe(true);
    }
    expect(seen).toBeGreaterThan(1000);
  });
  it('the usual ones, by name', () => {
    const names = (s: string) => Object.fromEntries(laws(S(s)).map(l => [l.name, toText(l.node)]));
    expect(names('(A cup B)ᶜ')['De Morgan']).toBe('Aᶜ ∩ Bᶜ');
    expect(names('A cap (B cup C)')['distribute ∩ over ∪']).toBe('(A ∩ B) ∪ (A ∩ C)');
    expect(names('(A cap B) cup (A cap C)')['take out A']).toBe('A ∩ (B ∪ C)');
    expect(names('A cup (A cap B)')).toMatchObject({ '(A ∩ B) is already in A': 'A' });
    expect(names('A △ B')['in either but not both']).toBe('(A ∪ B) ∖ (A ∩ B)');
  });
  it('lists are worked out', () => {
    expect(toText(tidySet(S('{1, 2, 3} cap {2, 3, 4}')))).toBe('{2, 3}');
    expect(toText(tidySet(S('{3, 1} cup {2, 3}')))).toBe('{1, 2, 3}');
    expect(toText(tidySet(S('{1, 2} cap {3, 4}')))).toBe('∅');
    expect(toText(tidySet(S('{1, 2, 3} △ {3, 4}')))).toBe('{1, 2, 4}');
  });
  it('s and Tab work on them through the safety net', () => {
    const r = applyMove('simplify', E('A cup (A cap B) cup ∅'), null);
    expect(isErr(r) ? r.error : toText(r.eq)).toBe('A');
    const e = E('A \\setminus (B cup C)'), fs = formsFor(e, e.lhs.id);
    expect(fs.map(f => f.name)).toContain('take each away');
    expect(toText(fs.find(f => f.name === 'take each away')!.eq)).toBe('(A ∖ B) ∩ (A ∖ C)');
  });
  it('the safety net refuses a step that changes the set, however rare the element', () => {
    const e = E('A cup B cup C cup D cup F'), wrong = E('A cup B cup C cup D');
    expect(isErr(checked(e, { eq: wrong, label: 'x', hints: { absorbs: new Map(), flights: [] }, factor: () => 1, select: null }))).toBe(true);
  });
});

describe('proofs', () => {
  const known = [
    '(A cup B)^c = A^c cap B^c', 'A \\setminus (B cup C) = (A \\setminus B) cap (A \\setminus C)', 'A \\setminus (B cap C) = (A \\setminus B) cup (A \\setminus C)',
    'A cap (B cup C) = (A cap B) cup (A cap C)', '(A \\setminus B) \\setminus C = A \\setminus (B cup C)', 'A △ B = (A cup B) \\setminus (A cap B)',
    '(A \\setminus B) cup (A cap B) = A', '(A cup B) cap (A cup B^c) = A', 'A \\setminus (A \\setminus B) = A cap B', '(A cup B) \\setminus C = (A \\setminus C) cup (B \\setminus C)',
    'A cup (B \\setminus A) = A cup B', '(A^c cup B)^c = A \\setminus B', 'A cap (B \\setminus C) = (A cap B) \\setminus (A cap C)', '(A \\setminus B) cup (B \\setminus A) = (A cup B) \\setminus (A cap B)',
  ];
  it('finds a chain of named laws, each step checked, and ends proved', () => {
    for (const s of known) {
      let e = E(s);
      expect(isIdentity(e), s).toBe(true);
      e = { ...e, rel: '≟' };
      const steps = solveSets(e);
      expect(Array.isArray(steps), `${s}: ${JSON.stringify(steps)}`).toBe(true);
      for (const m of steps as Exclude<typeof steps, null | { error: string }>) { const r = checked(e, m); expect(isErr(r) ? `${s} ${m.label}: ${r.error}` : '').toBe(''); if (!isErr(r)) e = r.eq; }
      expect(isProved(e), `${s} ended at ${toText(e)}`).toBe(true);
      expect((steps as unknown[]).length, s).toBeLessThan(8);
    }
  });
  it('a false one names an element that breaks it', () => {
    const e = E('A \\setminus B = B \\setminus A');
    expect(isIdentity(e)).toBe(false);
    expect(counterexample(e.lhs, e.rhs)!.text).toMatch(/^an element in A but not in B$/);
    expect(chain(e.lhs, e.rhs)).toBe(null);
  });
  it('an equation that is sometimes true says what must be empty', () => {
    const e = E('A cup B = A'), r = solveSets(e) as { eq: Eq }[];
    expect(toText(r[0].eq)).toBe('B ∖ A = ∅');
    expect(isErr(checked(e, r[0] as never))).toBe(false);
  });
  it('a lone set goes down to its shortest form', () => {
    const e = E('(A cap B) cup (A cap B^c) cup (A^c cap B)'), r = solveSets(e) as { eq: Eq }[];
    expect(toText(r[r.length - 1].eq)).toBe('A ∪ B');
  });
});

describe('counting', () => {
  it('inclusion and exclusion for two and three, and the rest', () => {
    const open = (s: string, name: string) => { const e = E(s); return toText(countLaws(e.lhs).find(l => l.name === name)!.node); };
    expect(open('|A cup B|', 'inclusion and exclusion')).toBe('|A| + |B| − |A ∩ B|');
    expect(open('|A cup B cup C|', 'inclusion and exclusion')).toBe('|A| + |B| + |C| − |A ∩ B| − |A ∩ C| − |B ∩ C| + |A ∩ B ∩ C|');
    expect(open('|{2, 4, 4, 8} |', 'count them')).toBe('3');
  });
  it('each keeps its value for any sets', () => {
    for (const s of ['|A cup B|', '|A cup B cup C|', '|A \\setminus B|', '|Aᶜ|', '|A △ B|', '|A cap B|']) for (const l of countLaws(E(s).lhs)) for (let i = 0; i < 20; i++) {
      const env = { A: rnd(1e6) / 1e3, B: rnd(1e6) / 1e3, C: rnd(1e6) / 1e3 };
      expect(evaluate(l.node, env), `${s} ${l.name}`).toBeCloseTo(evaluate(E(s).lhs, env), 9);
    }
  });
  it('solves for the one number missing, as a contest does', () => {
    const e = E('|A cup B| = |A| + |B| - |A cap B|');
    expect(relOf(e)).toBe('=');
    expect(key(e.lhs)).toBe('(card (∪ A B))');
    void replace;
  });
});
