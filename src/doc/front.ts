// The title, the authors, the date and the headings. The document keeps each as the words the caret writes in (a
// line ended with \\ as BREAK, a formula as $…$, one author from the next by \and, \ref{…} as it is); how the file
// writes them (their sizes, bold, notes) stays beside them, in the preamble or on the heading, and follows the
// words as they change. Pure.
import { BREAK, HBlock, Run, TextRun, tidyRuns } from './model';
import { said } from './said';

/** a title-page command in a preamble (\title[short]{…}, each \author{…}): what is in it, and where that is */
export interface Field { src: string; short?: string; at: number; end: number }
export function fields(pre: string, name: string): Field[] {
  const out: Field[] = [];
  for (const m of pre.matchAll(new RegExp(`\\\\${name}\\s*(?:\\[([^\\]]*)\\]\\s*)?\\{`, 'g'))) {
    // (one in a comment is none)
    if (/(?:^|[^\\])%/.test(pre.slice(pre.lastIndexOf('\n', m.index!) + 1, m.index!))) continue;
    const at = m.index! + m[0].length;
    let d = 1, j = at;
    for (; j < pre.length; j++) {
      if (pre[j] === '\\') { j++; continue; }
      if (pre[j] === '%') { const nl = pre.indexOf('\n', j); j = nl < 0 ? pre.length : nl; continue; }
      if (pre[j] === '{') d++;
      else if (pre[j] === '}' && --d === 0) break;
    }
    const src = pre.slice(at, j);
    // (\newcommand{\mytitle}[1]{\title{#1}} is no title)
    if (!src.includes('#')) out.push({ src, at, end: j, ...(m[1] !== undefined ? { short: m[1] } : {}) });
  }
  return out;
}

/** between one author and the next */
export const AND = ' \\and ';
const sizeOf = (r: Run | undefined) => (r?.t === 'text' || r?.t === 'math' ? r.size : undefined);

/** runs as the words the caret writes in (a note takes no place) */
export const flat = (runs: Run[]): string => runs.map(r => (r.t === 'text' ? r.s : r.t === 'math' ? `$${r.latex}$` : r.t === 'ref' ? (r.to.includes('\\') ? r.to : `\\ref{${r.to}}`) : '')).join('');

const REF = /^\\ref\{([^{}]*)\}$/;
const FORMULA = /(\$[^$]*\$|\\today(?![a-zA-Z])|\\ref\{[^{}]*\})/, STEP = /(\$[^$]*\$|\\today(?![a-zA-Z])|\\ref\{[^{}]*\}| ?\\and(?![a-zA-Z]) ?)/;
/** and back, as the caret goes through them: a formula, a reference, \today and the \and between two authors are one
 *  step each */
export function inRuns(s: string): Run[] {
  if (!s) return [{ t: 'text', s }];
  return s.split(STEP).flatMap((x, k): Run[] => {
    if (!x) return [];
    if (k % 2 === 0) return [{ t: 'text', s: x }];
    return [x[0] === '$' ? { t: 'math', latex: x.slice(1, -1) } : { t: 'ref', to: REF.exec(x)?.[1] ?? x }];
  });
}

/** the place in those runs where a letter of the words stands */
export function placeIn(runs: Run[], n: number): { run: number; at: number } {
  for (const [run, r] of runs.entries()) {
    const l = flat([r]).length;
    if (n < l || run === runs.length - 1) return { run, at: r.t === 'text' ? Math.min(n, l) : n > 0 ? 1 : 0 };
    n -= l;
  }
  return { run: 0, at: 0 };
}

/** the words on one line, for a tab, a file's name, the title bar: each stretch of them, and what is shown of it */
const stretches = (s: string) => s.split(/(\$[^$]*\$)/).map((x, k) => ({ x, shown: k % 2 ? said(x.slice(1, -1)) : x.replace(/\u2028/g, ' ') }));
export const plainWords = (s: string) => stretches(s).map(p => p.shown).join('');
/** the title bar's words written back: a line ended by hand (a space in the bar) stays one while its words do, and a
 *  formula stays one until the bar changes it */
export function rewritten(was: string, bar: string): string {
  const parts = stretches(was), shown = plainWords(was), most = Math.min(shown.length, bar.length);
  let p = 0, q = 0;
  while (p < most && shown[p] === bar[p]) p++;
  while (q < most - p && shown[shown.length - 1 - q] === bar[bar.length - 1 - q]) q++;
  /** n letters of what is shown, from an end: how many of them stay, and how many of the words those are */
  const stay = (n: number, from: typeof parts): [number, number] => {
    let a = 0, b = 0;
    for (const { x, shown: { length } } of from) {
      if (a + length > n) return x[0] === '$' ? [a, b] : [n, b + n - a];
      a += length; b += x.length;
    }
    return [a, b];
  };
  const [sp, wp] = stay(p, parts), [sq, wq] = stay(q, [...parts].reverse());
  return was.slice(0, wp) + bar.slice(sp, bar.length - sq) + was.slice(was.length - wq);
}

/** words and formulas with no style, no note and no reference: a heading's text says it all */
export const plain = (runs: Run[]) => runs.every(r => (r.t === 'text' || r.t === 'math') && Object.keys(r).length === 2);
/** a heading's runs, styled as its file has them */
export const headRuns = (b: HBlock): Run[] => (b.src ? follow(b.src, b.text) : inRuns(b.text));

/** the spaces TeX drops: several are one, none at the ends of a line */
export function trimmed(runs: Run[]): Run[] {
  const all = tidyRuns(runs.map(r => (r.t === 'text' ? { ...r, s: r.s.replace(/[ \t\n\r]+/g, ' ').replace(/ *\u2028 */g, BREAK) } : r)));
  const words = all.filter(r => r.t !== 'note');
  words.forEach((r, i) => {
    if (r.t !== 'text') return;
    const before = words[i - 1], after = words[i + 1];
    if (!before || (before.t === 'text' && before.s.endsWith(BREAK))) r.s = r.s.replace(/^ +/, '');
    if (!after || (after.t === 'text' && after.s.trimStart().startsWith(BREAK))) r.s = r.s.replace(/ +$/, '');
  });
  return tidyRuns(all);
}

const WORD = /\$[^$]*\$|\\ref\{[^{}]*\}|\\[a-z]+|\s|[^\s$\\]+|./g;
/** for each letter of `now`, which one of `was` it is (−1: a new one): the same start and end, and between them
 *  the words both have, in order */
function kept(was: string, now: string): number[] {
  const most = Math.min(was.length, now.length);
  let p = 0, q = 0;
  while (p < most && was[p] === now[p]) p++;
  while (q < most - p && was[was.length - 1 - q] === now[now.length - 1 - q]) q++;
  // (Ann Lee for Ann: " Lee" was put in, not "Lee ")
  if (p + q === was.length && p && was[p - 1] === ' ' && now[now.length - q - 1] === ' ') { p--; q++; }
  const from = [...Array(now.length).keys()].map(k => (k < p ? k : k >= now.length - q ? k + was.length - now.length : -1));
  const a = was.slice(p, was.length - q).match(WORD) ?? [], b = now.slice(p, now.length - q).match(WORD) ?? [];
  // the most letters two stretches of words share, from i and j on
  const share = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) share[i][j] = Math.max(share[i + 1][j], share[i][j + 1], a[i] === b[j] ? a[i].length + share[i + 1][j + 1] : 0);
  for (let i = 0, j = 0, x = p, y = p; i < a.length && j < b.length;) {
    if (a[i] === b[j] && share[i][j] === a[i].length + share[i + 1][j + 1]) { for (let k = 0; k < a[i].length; k++) from[y + k] = x + k; x += a[i++].length; y += b[j++].length; }
    else if (share[i + 1][j] >= share[i][j + 1]) x += a[i++].length;
    else y += b[j++].length;
  }
  return from;
}

/** the runs with their words changed to `now`: what is still there is written as it was, what is new as the
 *  letter before it, and a note stays at the end of what it was put on */
export function follow(runs: Run[], now: string): Run[] {
  const from = kept(flat(runs), now);
  /** the run each letter was in */
  const how: Run[] = [];
  const notes: { at: number; run: Run }[] = [];
  for (const r of runs) {
    if (r.t === 'note') notes.push({ at: how.length, run: r });
    for (let k = flat([r]).length; k > 0; k--) how.push(r);
  }
  for (const x of notes) {
    const next = from.findIndex(k => k >= x.at), to = next < 0 ? now.length : next;
    let at = to;
    while (at > 0 && from[at - 1] < 0) at--;
    // (words typed at it go before it, as far as their line or their author goes)
    const end = now.slice(at, to).search(/\u2028| ?\\and(?![a-zA-Z])/);
    x.at = end < 0 ? to : at + end;
  }
  const old = (k: number): Run | undefined => how[from[k]];
  const out: Run[] = [];
  let i = 0, n = 0, before = old(0) ?? how[0];
  const upTo = (at: number) => { for (; n < notes.length && notes[n].at <= at; n++) out.push(notes[n].run); };
  for (const [k, part] of now.split(FORMULA).entries()) {
    if (k % 2) {
      const own = old(i), size = sizeOf(own ?? before);
      upTo(i);
      if (part[0] === '$') out.push({ t: 'math', latex: part.slice(1, -1), ...(size ? { size } : {}) });
      else out.push(own?.t === 'ref' && flat([own]) === part ? own : { t: 'ref', to: REF.exec(part)?.[1] ?? part });
    } else [...Array(part.length).keys()].forEach(j => {
      upTo(i + j);
      const had = old(i + j), r = before = had ?? before;
      const { gap, ...marks }: TextRun = r?.t === 'text' ? r : { t: 'text', s: '', ...(sizeOf(r) ? { size: sizeOf(r) } : {}) };
      out.push({ ...marks, ...(had && gap ? { gap } : {}), s: part[j] });
    });
    i += part.length;
  }
  upTo(Infinity);
  return tidyRuns(out);
}

/** the runs cut where `sep` stands in their words: each part, and where it starts among all the words */
export function cut(runs: Run[], sep: RegExp, from = 0): { runs: Run[]; at: number }[] {
  const out = [{ runs: [] as Run[], at: from }];
  let at = from;
  for (const r of runs) {
    const size = flat([r]).length;
    let k = 0;
    if (r.t === 'text') for (const m of r.s.matchAll(new RegExp(sep, 'g'))) {
      if (m.index! > k) out[out.length - 1].runs.push({ ...r, s: r.s.slice(k, m.index!) });
      k = m.index! + m[0].length;
      out.push({ runs: [], at: at + k });
    }
    if (r.t !== 'text') out[out.length - 1].runs.push(r);
    else if (k < size) out[out.length - 1].runs.push({ ...r, s: r.s.slice(k) });
    at += size;
  }
  return out;
}
