// Maths found as you type, with no key to switch: plain keys on the paper, and what reads as maths is set
// as maths while you write it. Pure (the document and a place in it), so every rule is unit tested and
// the book bank (tests/autobook.test.ts) measures it on real sentences.
//
// How a formula is found:
// - a word that can only be maths: an operator in it (x^2, f(x), a_n, x+y, 2x), a maths name (alpha, sin,
//   int, infty, RR), a prime (f'), or a single letter other than a, A and I
// - while you type, ^ _ = < > | { [ \ and a ( after a name make it maths at once; what you type next
//   goes on writing that formula (its src) until a space or a full stop
// - the words between two pieces of maths that can only join them (=, +, in, to, subset, a number, a
//   lone a) join them into one formula: "x in D" and "a = b + 1" are one formula each
// - English words end a formula; a word is decided when it ends (space or punctuation), never halfway
import { Doc, Run, MathRun, PBlock, TextRun } from './model';
import { Pos, insert, normal, toFlat, fromFlat } from './edit';

/* ---------- reading a word ---------- */

const NAMES = new Set(('alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi rho sigma tau upsilon phi varphi chi psi omega '
  + 'Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega pi '
  + 'sin cos tan sec csc cot arcsin arccos arctan sinh cosh tanh ln log exp lim limsup liminf sup inf det dim ker gcd lcm deg '
  + 'int iint iiint oint infty oo nabla forall emptyset notin subseteq supseteq setminus mapsto cdot ldots cdots leq geq neq approx equiv sqrt '
  + 'langle rangle Rightarrow rightarrow Leftrightarrow leftarrow perp').split(' '));
/** relations and operators by name: maths on their own, and they join the maths either side */
const RELS = new Set('forall in notin subset subseteq supset supseteq cup cap times cdot mapsto le ge ne leq geq neq approx equiv perp parallel pm mp circ Rightarrow rightarrow Leftrightarrow implies'.split(' '));
/** words that only join maths to maths (an English word too, so alone they stay words) */
const JOIN = new Set('in subset supset cup cap times mapsto le ge ne pm mp circ parallel mod'.split(' '));
/** the LaTeX of each name */
const TEX: Record<string, string> = {
  oo: '\\infty', inf: '\\inf', infty: '\\infty', in: '\\in', to: '\\to', le: '\\le', ge: '\\ge', ne: '\\ne', leq: '\\le', geq: '\\ge', neq: '\\ne',
  forall: '\\forall', exists: '\\exists', emptyset: '\\emptyset', partial: '\\partial', nabla: '\\nabla', times: '\\times', cdot: '\\cdot',
};
const OPCH = /[\^_=<>+*|\\{}[\]]/;

const isLetter = (w: string) => /^[A-Za-z]$/.test(w);
const isNumber = (w: string) => /^\d+(\.\d+)?$/.test(w);
/** a word that can be maths or English: maths only when maths is on the other side of it */
const loose = (w: string) => w === 'a' || w === 'A' || w === 'I' || isNumber(w) || JOIN.has(w) || /^[-+*/=<>|]+$/.test(w) || /^(->|<-|=>|<=>|<=|>=|!=|\.\.\.)$/.test(w);

/** a word (no spaces) that can only be maths */
export function mathsWord(w: string): boolean {
  if (!w) return false;
  if (isLetter(w)) return w !== 'a' && w !== 'A' && w !== 'I';
  if (NAMES.has(w)) return true;
  if (/^([A-Z])\1$/.test(w)) return true; // RR, ZZ
  if (/^[A-Za-z]'+$/.test(w)) return true; // f'
  if (/^\d+[A-Za-z]$|^[A-Za-z]\d+$/.test(w)) return true; // 2x, x2
  if (/^\(?-?[A-Za-z0-9.]{1,3}(,-?[A-Za-z0-9.]{1,3})+\)?$/.test(w) && !/^\d+(,\d{3})+$/.test(w)) return true; // (1,2), i,j
  if (/^\(-?[A-Za-z0-9.]{1,3}\)$/.test(w) && !/^\([a-z]\)$/.test(w)) return /\d|[A-Z]/.test(w); // (2), (C)
  if (OPCH.test(w)) return !/^[A-Za-z]{2,}[-/][A-Za-z]{2,}$/.test(w);
  if (/^[A-Za-z]\(|^[A-Za-z]+\(.*\)$/.test(w) && /\(/.test(w)) return /^[A-Za-z]\(|^(sin|cos|tan|ln|log|exp|sqrt|det|max|min)\(/.test(w);
  if (/[/]/.test(w)) return /^[\w()]{1,3}\/[\w()]{1,3}$/.test(w) && !/^[A-Za-z]{2,}\/[A-Za-z]{2,}$/.test(w);
  return false;
}

/* ---------- the LaTeX of what was typed ---------- */

/** what was typed for a formula as LaTeX: names to commands, ^ and _ take what follows (a number, a
 *  letter, a name, or a bracket's contents), RR to \mathbb{R}, -> to \to, {1, 2} as a set */
export function toTex(src: string): string {
  let i = 0;
  const out: string[] = [];
  let sub = false;
  const atom = (): string => {
    // one thing after ^ or _: a bracket's contents, a number, a name, a sign and what follows, or a letter
    const c = src[i];
    if (c === undefined) return '';
    if (c === '(') { const j = close(i); const inner = src.slice(i + 1, j); i = j + 1; return toTex(inner); }
    if (c === '{') { const j = close(i); const inner = src.slice(i + 1, j); i = j + 1; return toTex(inner); }
    if (c === '-' || c === '+') { i++; return c + atom(); }
    const num = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (num) { i += num[0].length; return num[0]; }
    // a subscript takes its letters (f_xy, a_ij); a power one letter (x^2y is x squared times y)
    const idx = sub ? /^[A-Za-z]{2,3}(?![A-Za-z(])/.exec(src.slice(i)) : null;
    if (idx && !NAMES.has(idx[0])) { i += idx[0].length; return idx[0]; }
    const name = /^[A-Za-z]+/.exec(src.slice(i));
    if (name && NAMES.has(name[0])) { i += name[0].length; return word(name[0]); }
    if (/[A-Za-z]/.test(c)) { i++; return c; }
    if (c === '\\') { const m = /^\\[A-Za-z]+/.exec(src.slice(i)); if (m) { i += m[0].length; return m[0]; } }
    i++;
    return c;
  };
  const close = (k: number) => {
    const open = src[k], shut = open === '(' ? ')' : open === '{' ? '}' : ']';
    let depth = 0;
    for (let j = k; j < src.length; j++) { if (src[j] === open) depth++; else if (src[j] === shut && --depth === 0) return j; }
    return src.length;
  };
  while (i < src.length) {
    const rest = src.slice(i), c = src[i];
    const sym = /^(<=>|<->|->|<-|=>|<=|>=|!=|\+-|\.\.\.)/.exec(rest);
    if (sym) { out.push({ '<=>': '\\iff', '<->': '\\leftrightarrow', '->': '\\to', '<-': '\\leftarrow', '=>': '\\Rightarrow', '<=': '\\le', '>=': '\\ge', '!=': '\\ne', '+-': '\\pm', '...': '\\ldots' }[sym[1]]!); i += sym[1].length; continue; }
    if (c === '^' || c === '_') { i++; sub = c === '_'; const a = atom(); sub = false; out.push(`${c}{${a}}`); continue; }
    if (c === '\\') { const m = /^\\[A-Za-z]+|^\\./.exec(rest); if (m) out.push(m[0]); i += m ? m[0].length : 1; continue; }
    if (c === '"') { const j = src.indexOf('"', i + 1); const t = src.slice(i + 1, j < 0 ? src.length : j); out.push(`\\text{${t}}`); i = j < 0 ? src.length : j + 1; continue; }
    if (c === '{' || c === '}') { out.push(`\\${c}`); i++; continue; }
    if (c === '*') { out.push('\\cdot'); i++; continue; }
    const name = /^[A-Za-z]+/.exec(rest);
    if (name) {
      const w = name[0];
      if (w === 'sqrt') { i += 4; while (src[i] === ' ') i++; out.push(`\\sqrt{${atom()}}`); continue; }
      if (/^([A-Z])\1$/.test(w)) { out.push(`\\mathbb{${w[0]}}`); i += 2; continue; }
      if (NAMES.has(w) || JOIN.has(w)) { out.push(word(w)); i += w.length; continue; }
      out.push(w); i += w.length; continue;
    }
    out.push(c); i++;
  }
  // a command followed by a letter needs its space (\in D, \alpha x)
  return out.reduce((s, t) => s + (/\\[A-Za-z]+$/.test(s) && /^[A-Za-z]/.test(t) ? ' ' : '') + t, '').replace(/ +/g, ' ').trim();
}
function word(w: string): string {
  if (TEX[w]) return TEX[w];
  return `\\${w}`;
}

/* ---------- typing ---------- */

const mathRun = (src: string): MathRun => ({ t: 'math', latex: toTex(src), src });

/** a full stop, comma or colon held at the end of a formula (3. may become 3.14) is punctuation once
 *  the caret has left it: put out after it, in block `id`. Where `keep` (a place in that block) is now */
export function settle(doc: Doc, id: string, keep: Pos | null): { changed: boolean; pos: Pos | null } {
  const b = doc.blocks.find(x => x.id === id);
  if (b?.k !== 'p') return { changed: false, pos: keep };
  const mine = keep?.id === id, k = mine ? mathBefore(b.runs, normal(doc, keep!)) : -1;
  let flat = mine ? toFlat(doc, normal(doc, keep!)) : 0, changed = false;
  for (let i = b.runs.length - 1; i >= 0; i--) {
    const r = b.runs[i];
    if (r.t !== 'math' || r.src === undefined || i === k) continue;
    const mark = /(?:[.,:]|'s)+$/.exec(r.src)?.[0];
    if (!mark || r.src.length === mark.length) continue;
    r.src = r.src.slice(0, -mark.length); r.latex = toTex(r.src);
    const nx = b.runs[i + 1];
    if (nx?.t === 'text') nx.s = mark + nx.s; else b.runs.splice(i + 1, 0, { t: 'text', s: mark });
    // the place after it moves on by the mark's letters
    const at = b.runs.slice(0, i).reduce((n, x) => n + (x.t === 'text' ? x.s.length : 1), 0);
    if (mine && at < flat) flat += mark.length;
    changed = true;
  }
  if (changed) b.runs = tidyText(b.runs);
  return { changed, pos: mine && changed ? fromFlat(doc, id, flat) : keep };
}

/** the formula right before a place (with nothing between), if it was typed here */
function mathBefore(runs: Run[], q: Pos): number {
  const r = runs[q.run];
  if (r?.t === 'math' && q.at === 1) return q.run;
  if (r?.t === 'text' && q.at === 0 && runs[q.run - 1]?.t === 'math') return q.run - 1;
  if (!r && runs[runs.length - 1]?.t === 'math') return runs.length - 1;
  return -1;
}
const open = (s: string) => { let d = 0; for (const c of s) { if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; } return d > 0; };

/** what the keys write at a place on the paper: words, with maths found and set as you go. The place
 *  after it, and whether maths was found (so Backspace can take that back) */
export function typeAuto(doc: Doc, p: Pos, c: string): { pos: Pos; found: boolean } {
  const b = doc.blocks.find(x => x.id === p.id);
  if (b?.k !== 'p') return { pos: insert(doc, p, c), found: false };
  const q = normal(doc, p);
  const m = mathBefore(b.runs, q), mr = m >= 0 ? b.runs[m] as MathRun : null;
  // straight after a formula typed here: the keys go on writing it, until a space or punctuation ends it
  if (mr?.src !== undefined) {
    // a full stop, comma or colon may still be the formula's (3.14, n,k, f:RR): it is held in it until a
    // space after it says it was punctuation
    const ends = !open(mr.src) && (c === ' ' || /^[;!?]$/.test(c));
    // a letter after a held full stop: it was punctuation (i.e., e.g. after a one-letter formula: words)
    if (/[A-Za-z]/.test(c) && /\.$/.test(mr.src) && !open(mr.src)) {
      if (/^[A-Za-z]\.$/.test(mr.src)) { b.runs.splice(m, 1, { t: 'text', s: mr.src + c }); b.runs = tidyText(b.runs); return { pos: normal(doc, { id: b.id, run: m, at: Infinity }), found: false }; }
    }
    if (!ends) {
      mr.src += c; mr.latex = toTex(mr.src);
      return { pos: { id: b.id, run: m, at: 1 }, found: false };
    }
    const mark = /(?:[.,:]|'s)+$/.exec(mr.src)?.[0];
    if (mark) {
      mr.src = mr.src.slice(0, -mark.length); mr.latex = toTex(mr.src);
      const nx = b.runs[m + 1], t = mark + c;
      if (nx?.t === 'text') nx.s = t + nx.s; else b.runs.splice(m + 1, 0, { t: 'text', s: t });
      return { pos: { id: b.id, run: m + 1, at: t.length }, found: false };
    }
  }
  let pos = insert(doc, p, c);
  const runs = b.runs, r = runs[pos.run];
  if (r?.t !== 'text') return { pos, found: false };
  const before = r.s.slice(0, pos.at);
  if (c === ' ' || /^[.,;:!?]$/.test(c)) {
    // a word just ended: maths, or a word that joins a formula just before it (= 3, + 1, a lone a after =)
    const tok = /\S*$/.exec(before.slice(0, -1))![0], from = pos.at - 1 - tok.length;
    if (!tok) return { pos, found: false };
    // x-axis, xy-plane: the letters are maths, the rest a word
    const named = /^([a-z]{1,3})-(plane|planes|axis|axes|coordinate|coordinates|component|components|direction|intercept|intercepts|value|values)$/.exec(tok);
    if (named) {
      pos = makeMaths(doc, b, pos.run, from, from + named[1].length, false);
      return { pos: normal(doc, { id: b.id, run: pos.run, at: Infinity }), found: true };
    }
    // a bracket opened on a number or a letter and a comma: a point or a pair, (1, 2)
    if (c === ',' && /^\(-?[A-Za-z0-9.]{1,3}$/.test(tok) && !/^\([a-z]{2,}/.test(tok)) {
      pos = makeMaths(doc, b, pos.run, from, pos.at, true);
      return { pos, found: true };
    }
    if (!mathsWord(tok) && !(loose(tok) && !/^[A-Za-z]{2,}$/.test(tok) && joinsBack(b, pos.run, from, tok))) return { pos, found: false };
    pos = makeMaths(doc, b, pos.run, from, pos.at - 1, false);
    // a full stop, comma or colon after it may still be the formula's (held until a space says not)
    const mi = pos.run - 1, f = b.runs[mi], t = b.runs[pos.run];
    if (/^[.,:]$/.test(c) && f?.t === 'math' && f.src !== undefined && t?.t === 'text' && t.s.startsWith(c)) {
      f.src += c; f.latex = toTex(f.src);
      if (t.s.length > 1) t.s = t.s.slice(1); else b.runs.splice(pos.run, 1);
      return { pos: { id: b.id, run: mi, at: 1 }, found: true };
    }
    return { pos, found: true };
  }
  // an operator: the word so far is maths now, and the keys after it go on writing it
  const tok = /\S*$/.exec(before)![0];
  const now = (c === ',' && /^\(-?[A-Za-z0-9.]{1,3},$/.test(tok)) || /[\^_=<>|\\{[]/.test(c) || (c === '(' && /^([A-Za-z]|sin|cos|tan|ln|log|exp|sqrt|det)\($/.test(tok)) || (/[+*/]/.test(c) && tok.length > 1 && mathsWord(tok));
  if (!now) return { pos, found: false };
  pos = makeMaths(doc, b, pos.run, pos.at - tok.length, pos.at, true);
  return { pos, found: true };
}

/** the text [from, to) of run `ri` becomes a formula, with the words before it that only join maths
 *  (and a formula typed just before them). Where the caret goes: in the formula (`live`), or after the
 *  space or mark that ended the word */
function makeMaths(doc: Doc, b: PBlock, ri: number, from: number, to: number, live: boolean): Pos {
  const r = b.runs[ri] as TextRun, tokText = r.s.slice(from, to);
  // back over the words that join: an operator or joining word, a loose word next to one, a letter
  let start = from, nextOp = startsJoin(tokText);
  const words = r.s.slice(0, from).split(/(\s+)/).filter(Boolean);
  for (let k = words.length - 1; k >= 0; k--) {
    const w = words[k];
    if (/^\s+$/.test(w)) { start -= w.length; continue; }
    const op = isJoin(w);
    if (/[.;:!?]$/.test(w) || !(op || (loose(w) && nextOp) || plainLetter(w))) { start += 0; break; }
    start -= w.length; nextOp = op;
  }
  while (start < from && /\s/.test(r.s[start])) start++;
  // a joining word (in, subset…) only joins: with nothing taken before it, it stays a word
  for (let lead = /^([A-Za-z]{2,})(\s+)/.exec(r.s.slice(start, from)); lead && JOIN.has(lead[1]) && !(/^\s*$/.test(r.s.slice(0, start)) && b.runs[ri - 1]?.t === 'math'); lead = /^([A-Za-z]{2,})(\s+)/.exec(r.s.slice(start, from))) start += lead[0].length;
  const taken = r.s.slice(start, to), gap = r.s.slice(0, start), rest = r.s.slice(to);
  // a formula typed just before, with only spaces between: one formula
  const prev = b.runs[ri - 1];
  // (maths side by side is one formula, as x^3 y^2 is a product)
  if (prev?.t === 'math' && prev.src !== undefined && /^\s*$/.test(gap)) {
    prev.src += gap + taken; prev.latex = toTex(prev.src);
    if (rest) r.s = rest; else b.runs.splice(ri, 1);
    return after(doc, b, ri - 1, live, rest);
  }
  const parts: Run[] = [];
  if (gap) parts.push({ ...r, s: gap });
  const at = ri + parts.length;
  parts.push(mathRun(taken));
  if (rest) parts.push({ ...r, s: rest });
  b.runs.splice(ri, 1, ...parts);
  return after(doc, b, at, live, rest);
}
/** a formula's place: in it (live), or after the mark that ended the word */
function after(doc: Doc, b: PBlock, mi: number, live: boolean, rest: string): Pos {
  if (live || !rest) return { id: b.id, run: mi, at: 1 };
  return normal(doc, { id: b.id, run: mi + 1, at: 1 });
}
const plainLetter = (w: string) => isLetter(w) && w !== 'a' && w !== 'A' && w !== 'I';
const isJoin = (w: string) => JOIN.has(w) || RELS.has(w) || /^[-+*/=<>|]+$/.test(w) || /^(->|<-|=>|<=>|<=|>=|!=)$/.test(w);
const startsJoin = (t: string) => { const w = t.trim().split(/\s+/)[0] ?? ''; return JOIN.has(w) || RELS.has(w) || /^[-+*/=<>|^_]/.test(w) || /^(->|<-|=>|<=|>=|!=)/.test(w); };
const endsJoin = (t: string) => /[-+*/=<>|^_(]\s*$/.test(t) || RELS.has(/(\w+)\s*$/.exec(t)?.[1] ?? '') || JOIN.has(/(\w+)\s*$/.exec(t)?.[1] ?? '');
/** a loose word that joins the formula typed just before it (only spaces and joining words between) */
function joinsBack(b: PBlock, ri: number, from: number, tok: string): boolean {
  const prev = b.runs[ri - 1], r = b.runs[ri] as TextRun;
  if (prev?.t !== 'math' || prev.src === undefined) return false;
  const between = r.s.slice(0, from);
  if (!between.trim().split(/\s+/).filter(Boolean).every(isJoin)) return false;
  return startsJoin(between + tok) || endsJoin(prev.src);
}

/** Ctrl+Space: the formula just before the caret back to words, or the word just before it to maths */
export function flip(doc: Doc, p: Pos): Pos {
  const b = doc.blocks.find(x => x.id === p.id);
  if (b?.k !== 'p') return p;
  const q = normal(doc, p);
  // the formula before the caret, or before the one space or mark typed after it
  let m = mathBefore(b.runs, q);
  const r = b.runs[q.run];
  if (m < 0 && r?.t === 'text' && q.at <= 2 && /^[\s.,;:!?]{1,2}$/.test(r.s.slice(0, q.at)) && b.runs[q.run - 1]?.t === 'math') m = q.run - 1;
  if (m >= 0) {
    const f = b.runs[m] as MathRun;
    b.runs.splice(m, 1, { t: 'text', s: f.src ?? f.latex });
    b.runs = merge(b.runs);
    return normal(doc, { id: b.id, run: Math.max(0, m - (b.runs[m - 1]?.t === 'text' && b.runs[m]?.t !== 'text' ? 1 : 0)), at: Infinity });
  }
  if (r?.t !== 'text') return p;
  // the word before the caret, or before the space or mark typed after it ("x " then Ctrl+Space)
  const hit = /(\S+?)([.,;:!?]?\s?)$/.exec(r.s.slice(0, q.at));
  if (!hit) return p;
  const tok = hit[1], tail = hit[2];
  const pre = r.s.slice(0, q.at - tok.length - tail.length), rest = r.s.slice(q.at - tail.length);
  const parts: Run[] = [];
  if (pre) parts.push({ ...r, s: pre });
  const at = q.run + parts.length;
  parts.push(mathRun(tok));
  if (rest) parts.push({ ...r, s: rest });
  b.runs.splice(q.run, 1, ...parts);
  return tail ? { id: b.id, run: at + 1, at: tail.length } : { id: b.id, run: at, at: 1 };
}
const tidyText = (runs: Run[]) => merge(runs);
function merge(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    const l = out[out.length - 1];
    if (r.t === 'text' && l?.t === 'text' && !!l.b === !!r.b && !!l.i === !!r.i && l.href === r.href) out[out.length - 1] = { ...l, s: l.s + r.s };
    else out.push(r);
  }
  return out;
}
