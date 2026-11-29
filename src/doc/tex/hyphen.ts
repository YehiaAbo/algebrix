// Where TeX may hyphenate a word: Liang's algorithm over Knuth's US English patterns (hyphen.json,
// from TeX Live's hyphen.tex by scripts/texhyph.py), with \lefthyphenmin 2 and \righthyphenmin 3.
import data from './hyphen.json';

const trie = new Map<string, number[]>();
for (const p of data.patterns.split(' ')) {
  const letters = p.replace(/\d/g, '');
  const nums: number[] = [];
  let k = 0;
  for (const ch of p) { if (/\d/.test(ch)) nums[k] = Number(ch); else k++; }
  const full: number[] = [];
  for (let i = 0; i <= letters.length; i++) full.push(nums[i] ?? 0);
  trie.set(letters, full);
}
const exceptions = new Map<string, number[]>();
for (const e of data.exceptions) {
  const pts: number[] = [];
  let k = 0;
  for (const ch of e) { if (ch === '-') pts.push(k); else k++; }
  exceptions.set(e.replace(/-/g, ''), pts);
}
const maxLen = Math.max(...[...trie.keys()].map(k => k.length));

/** the places (counted in letters from the start) where `word` may break, as TeX finds them */
export function hyphenPoints(word: string, left = 2, right = 3): number[] {
  const w = word.toLowerCase();
  if (w.length < left + right || !/^[a-z]+$/.test(w)) return [];
  const ex = exceptions.get(w);
  if (ex) return ex.filter(i => i >= left && i <= w.length - right);
  const s = `.${w}.`;
  const v = new Array(s.length + 1).fill(0);
  for (let i = 0; i < s.length; i++) {
    for (let j = i + 1; j <= Math.min(s.length, i + maxLen); j++) {
      const p = trie.get(s.slice(i, j));
      if (p) for (let k = 0; k < p.length; k++) v[i + k] = Math.max(v[i + k], p[k]);
    }
  }
  const out: number[] = [];
  // v[i + 1] is the value between letters i and i + 1 of the word (s has the dot in front)
  for (let i = left; i <= w.length - right; i++) if (v[i + 1] % 2) out.push(i);
  return out;
}
