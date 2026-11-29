// The book bank: sentences from the user's multivariable calculus book (tests/fixtures/autobook.json, each
// paragraph as its pieces of words and of maths, the maths as a person would type it without $). Each
// paragraph is typed key by key through doc/auto.ts, and what it took as maths is compared with what the
// book set as maths. The numbers are the auto-detection's error rate on real writing; they may only go down.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Doc, PBlock } from '../src/doc/model';
import { typeAuto } from '../src/doc/auto';
import { Pos } from '../src/doc/edit';

const bank: { p: [string, 0 | 1][] }[] = JSON.parse(readFileSync(new URL('./fixtures/autobook.json', import.meta.url), 'utf8'));

export function scoreBank() {
  let formulas = 0, missed = 0, words = 0, wrongWords = 0, letters = 0;
  const misses: string[] = [], wrongs: string[] = [];
  for (const { p } of bank) {
    const s = p.map(([t]) => t).join('') + ' ';
    const truth = p.flatMap(([t, k]) => [...t].map(() => k)).concat([0]);
    const d: Doc = { v: 1, title: 'T', blocks: [{ id: 'p', k: 'p', runs: [] }] };
    let at: Pos = { id: 'p', run: 0, at: 0 };
    for (const c of s) at = typeAuto(d, at, c).pos;
    const got: number[] = [];
    let back = '';
    for (const r of (d.blocks[0] as PBlock).runs) {
      const t = r.t === 'text' ? r.s : r.t === 'math' ? (r.src ?? r.latex) : '';
      back += t;
      for (const _ of t) got.push(r.t === 'math' ? 1 : 0);
    }
    if (back !== s) throw new Error(`typing changed the words:\n${s}\n${back}`);
    // each formula of the book: right when every one of its letters (not spaces) was taken as maths
    let i = 0;
    for (const [t, k] of p) {
      const here = [...t].map((c, j) => [c, got[i + j]] as const);
      if (k) {
        // a bare number is set the same as words or as maths: no one can see the difference
        if (/^\s*-?\d+(\.\d+)?\s*$/.test(t)) { i += t.length; continue; }
        formulas++;
        if (here.some(([c, g]) => c.trim() && !/[.,:;]/.test(c) && !g)) { missed++; if (misses.length < 60) misses.push(t); }
      } else {
        for (const m of t.matchAll(/\S+/g)) {
          words++;
          const w = m[0], off = i + m.index!;
          if (!/[A-Za-z]/.test(w)) continue;
          // a lone letter the book left unmarked (a variable written as a word): maths is what it meant
          if (/^[A-Za-z][.,;:]?$/.test(w) && got[off]) { letters++; continue; }
          if ([...w].some((c, j) => /[A-Za-z]/.test(c) && got[off + j])) { wrongWords++; if (wrongs.length < 60) wrongs.push(w); }
        }
      }
      i += t.length;
    }
    void truth;
  }
  return { formulas, missed, words, wrongWords, letters, misses, wrongs };
}

describe('the book bank', () => {
  it('finds the maths of real sentences, and leaves the words alone', () => {
    const r = scoreBank();
    const fixes = (r.missed + r.wrongWords) / ((r.words + r.formulas) / 1000);
    console.log(`book bank: ${r.formulas} formulas, ${r.missed} missed (${(100 * r.missed / r.formulas).toFixed(1)}%); ${r.words} words, ${r.wrongWords} taken as maths (and ${r.letters} lone letters the book left as words); ${fixes.toFixed(1)} fixes per 1000 words`);
    console.log('missed:', r.misses.slice(0, 40).join(' | '));
    console.log('words taken:', r.wrongs.slice(0, 40).join(' | '));
    // measured 2026-11-29: 9.1% of formulas missed, 48 of 9,554 words taken (most of both are the
    // bank's own noise: markup in the prose, notation typed here no one would type)
    expect(r.formulas).toBeGreaterThan(1000);
    expect(r.missed / r.formulas).toBeLessThan(0.1);
    expect(r.wrongWords).toBeLessThan(55);
  });
});
