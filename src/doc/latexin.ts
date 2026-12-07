// A .tex file read into a page (doc/model.ts): sections, theorem-like environments as boxes,
// enumerate/itemize as lists, \[ \], $$, equation/align/eqnarray as maths blocks (one line per row,
// lined up at their =), $…$ and \(…\) as inline maths, \textbf/\emph as bold and italic. The
// preamble is kept as it is, so the file's own commands still work when the page goes back out as
// LaTeX; simple \newcommand macros are expanded in the maths so the page can draw them.
// Pure: no DOM (tests/latexin.test.ts).
import { Doc, Block, Run, TextRun, blockId, tidyRuns, relAt } from './model';

/** a file's macros: how many arguments, the first one's default when it is optional ([2][x]) */
type Macros = Map<string, { n: number; body: string; opt?: string }>;

/** the group {…} that starts at i (s[i] === '{'): its inside and the index after it */
function group(s: string, i: number): [string, number] {
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return [s.slice(i + 1, j), j + 1];
  }
  return [s.slice(i + 1), s.length];
}
/** an optional [..] at i (spaces before it allowed) */
function optional(s: string, i: number): [string | undefined, number] {
  let j = i;
  while (s[j] === ' ') j++;
  if (s[j] !== '[') return [undefined, i];
  let depth = 0;
  for (let k = j; k < s.length; k++) {
    if (s[k] === '{') depth++;
    else if (s[k] === '}') depth--;
    else if (s[k] === ']' && depth === 0) return [s.slice(j + 1, k), k + 1];
  }
  return [undefined, i];
}

/** comments out (an unescaped % to the end of its line) */
const uncomment = (s: string) => s.replace(/(^|[^\\])%.*$/gm, '$1');

/** the macros a preamble defines itself */
/** a preamble's macros with no arguments, as words to type in maths: \RR → { RR: '\mathbb{R}' } */
export function ownWords(pre: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (pre) for (const [name, m] of userMacros(uncomment(pre))) if (!m.n) out[name] = m.body.trim();
  return out;
}

function userMacros(pre: string): Macros {
  const m: Macros = new Map();
  const re = /\\(?:re|provide)?newcommand\*?\s*\{?\\([a-zA-Z]+)\}?\s*(?:\[(\d)\])?\s*(?:\[([^\]]*)\])?\s*\{/g;
  let x: RegExpExecArray | null;
  while ((x = re.exec(pre))) {
    const [body] = group(pre, re.lastIndex - 1);
    m.set(x[1], { n: Number(x[2] ?? 0), body, ...(x[3] !== undefined ? { opt: x[3] } : {}) });
  }
  const de = /\\def\\([a-zA-Z]+)((?:#\d)*)\s*\{/g;
  while ((x = de.exec(pre))) { const [body] = group(pre, de.lastIndex - 1); m.set(x[1], { n: x[2].length / 2, body }); }
  // \DeclareMathOperator{\tr}{tr}: an upright name with operator spacing
  const op = /\\DeclareMathOperator(\*?)\s*\{?\\([a-zA-Z]+)\}?\s*\{/g;
  while ((x = op.exec(pre))) { const [body] = group(pre, op.lastIndex - 1); m.set(x[2], { n: 0, body: `\\operatorname${x[1]}{${body}}` }); }
  return m;
}

/** the macros a file defines (its preamble and its body): the paper draws with KaTeX, which knows
 *  \left \right, \operatorname, \dfrac…, so nothing else is rewritten (the maths stays as written) */
function readMacros(pre: string): Macros {
  return userMacros(pre);
}

/** a macro's uses in maths replaced by what it stands for (a few rounds, for macros using macros) */
export function expand(latex: string, macros: Macros): string {
  let s = latex;
  const cap = 20 * latex.length + 2000;
  for (let round = 0; round < 4; round++) {
    let changed = false;
    s = s.replace(/\\([a-zA-Z]+)(?![a-zA-Z])/g, (all, name: string, at: number) => {
      const m = macros.get(name);
      if (!m || m.n || m.opt !== undefined) return all;
      changed = true;
      return m.body + (/^[a-zA-Z]/.test(s.slice(at + all.length)) && /\\[a-zA-Z]+$/.test(m.body) ? ' ' : '');
    });
    // macros with arguments: \foo{a}{b}
    for (const [name, m] of macros) {
      if (!m.n) continue;
      let at = s.indexOf(`\\${name}`);
      while (at >= 0) {
        if (/[a-zA-Z]/.test(s[at + name.length + 1] ?? '')) { at = s.indexOf(`\\${name}`, at + 1); continue; }
        let j = at + name.length + 1;
        const args: string[] = [];
        // an optional first argument: [given] or its default
        if (m.opt !== undefined) { while (s[j] === ' ') j++; const e = s[j] === '[' ? s.indexOf(']', j) : -1; if (e > 0) { args.push(s.slice(j + 1, e)); j = e + 1; } else args.push(m.opt); }
        // each argument a {group}, or (as TeX reads it) one token: \proj1, \frac12
        for (let k = args.length; k < m.n; k++) {
          while (s[j] === ' ') j++;
          if (s[j] === '{') { const [a, e] = group(s, j); args.push(a); j = e; continue; }
          const t = /^\\[a-zA-Z]+|^\\.|^[^\s}]/.exec(s.slice(j));
          if (!t) break;
          args.push(t[0]); j += t[0].length;
        }
        if (args.length < m.n) break;
        const body = m.body.replace(/#(\d)/g, (_, d) => args[Number(d) - 1] ?? '');
        s = s.slice(0, at) + body + s.slice(j);
        if (s.length > cap) return latex;
        changed = true;
        at = s.indexOf(`\\${name}`, at + body.length);
      }
    }
    if (!changed) break;
  }
  // commutative diagrams (\xymatrix, tikz-cd) stay as written: the paper sets them (tex/cd.ts) and
  // writes them back as they came
  return s;
}

/** LaTeX written out with the preamble's own short macros back in place of what they stand for
 *  (\mathbb{R} as \RR), so the file reads the way its author wrote it */
export function collapse(tex: string, preamble?: string): string {
  if (!preamble) return tex;
  // only short macros that are one command, maybe with one group: \RR for \mathbb{R}, \eps for \varepsilon
  const ms = [...userMacros(uncomment(preamble))].map(([name, m]) => [name, m.n ? '' : m.body.trim()] as const)
    .filter(([, body]) => /^\\[a-zA-Z]+(?:\{[^{}]*\})?$/.test(body));
  ms.sort((a, b) => b[1].length - a[1].length);
  let s = tex;
  for (const [name, body] of ms) {
    const re = new RegExp(body.replace(/[\\{}[\]().*+?^$|]/g, '\\$&') + (/[a-zA-Z]$/.test(body) ? '(?![a-zA-Z])' : ''), 'g');
    s = s.replace(re, `\u0000${name}\u0000`);
  }
  // \RR right before a letter needs a break between them
  return s.replace(/\u0000([a-zA-Z]+)\u0000(?=[a-zA-Z])/g, '\\$1{}').replace(/\u0000([a-zA-Z]+)\u0000/g, '\\$1');
}

 /** \bibitem keys in the order the bibliography lists them: \cite{key} is [n] */
let CITES = new Map<string, string>();

const MATH_ENVS = /^(equation|align|eqnarray|gather|multline|displaymath|flalign|alignat)\*?$/;
const LIST_ENVS: Record<string, 'ul' | 'ol' | 'dl' | 'bib'> = { itemize: 'ul', enumerate: 'ol', description: 'dl' };
const PLAIN_ENVS = /^(center|flushleft|flushright|minipage|quote|quotation|small|footnotesize|document)$/;
const DROP = new Set(['label', 'noindent', 'em', 'it', 'bf', 'medskip', 'bigskip', 'smallskip', 'newline', 'par', 'maketitle', 'centering', 'vspace', 'hspace', 'index', 'newpage', 'clearpage', 'tableofcontents', 'nonumber', 'notag', 'indent', 'hfill', 'vfill', 'linebreak', 'pagebreak', 'qed', 'qedhere']);
const TEXT_CHARS: Record<string, string> = { '%': '%', '&': '&', '$': '$', '#': '#', '_': '_', '{': '{', '}': '}', ',': ' ', ' ': ' ', '\\': ' ' };
const ACCENTS: Record<string, string> = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307' };
const TEXT_WORDS: Record<string, string> = { ldots: '…', dots: '…', LaTeX: 'LaTeX', TeX: 'TeX', S: '§', textbackslash: '\\', quad: ' ', qquad: '  ' };

/** the word a book writes before a \ref (Theorem~\ref{…}): the page's reference says it itself */
const REF_WORD = /\b(?:Theorems?|Lemmas?|Corollary|Corollaries|Definitions?|Examples?|Exercises?|Propositions?|Figures?|Fig\.)[ ~]*$/;

/** how deep the reading of words is inside a file's own macros (one that uses itself stops) */
let depth = 0;

/** a paragraph's text as runs: words (bold, italic, links), inline maths and references */
/** words written in LaTeX (a \thanks, an \address) as runs */
export const wordsOf = (s: string): Run[] => inline(s, new Map());

function inline(s: string, macros: Macros, marks: { b?: true; i?: true } = {}, nested = false): Run[] {
  const out: Run[] = [];
  let text = '';
  const push = () => { if (text) out.push({ t: 'text', s: text, ...marks } as TextRun); text = ''; };
  const math = (m: string) => { push(); out.push({ t: 'math', latex: expand(m.trim(), macros) }); };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '$' && s[i + 1] !== '$') {
      let j = i + 1;
      while (j < s.length && !(s[j] === '$' && s[j - 1] !== '\\')) j++;
      math(s.slice(i + 1, j)); i = j + 1; continue;
    }
    if (c === '\\' && s[i + 1] === '(') { const j = s.indexOf('\\)', i + 2); const e = j < 0 ? s.length : j; math(s.slice(i + 2, e)); i = e + 2; continue; }
    if (c === '{' ) {
      // {\em …} {\bf …} {\it …}: the switch for the group
      const [inside, e] = group(s, i);
      const sw = /^\s*\\(em|it|itshape|bf|bfseries)\b\s*/.exec(inside);
      push();
      out.push(...inline(sw ? inside.slice(sw[0].length) : inside, macros, sw ? { ...marks, ...(sw[1].startsWith('b') ? { b: true as const } : { i: true as const }) } : marks, true));
      i = e; continue;
    }
    if (c === '\\') {
      const name = /^[a-zA-Z]+/.exec(s.slice(i + 1, i + 40))?.[0];
      if (!name) {
        const ch = s[i + 1];
        // accents: \'e, \"{o}, \^a as the letters they make (é, ö, â)
        const acc = ACCENTS[ch];
        if (acc) {
          let j = i + 2, letter = s[j];
          if (letter === '{') { const [g, e] = group(s, j); letter = g.trim(); j = e; } else j++;
          if (letter && /^\\?[a-zA-Z]$/.test(letter)) { text += (letter.replace('\\', '') + acc).normalize('NFC'); i = j; continue; }
        }
        text += TEXT_CHARS[ch] ?? ch ?? ''; i += 2; continue;
      }
      let j = i + 1 + name.length;
      if (name === 'textbf' || name === 'emph' || name === 'textit' || name === 'textsl' || name === 'underline') {
        while (s[j] === ' ') j++;
        if (s[j] === '{') { const [inside, e] = group(s, j); push(); out.push(...inline(inside, macros, { ...marks, ...(name === 'textbf' ? { b: true as const } : name === 'underline' ? { u: true as const } : { i: true as const }) }, true)); i = e; continue; }
      }
      if (TEXT_WORDS[name] !== undefined) { text += TEXT_WORDS[name]; i = j; while (s[i] === ' ' && name.length > 1) { i++; text += ' '; break; } continue; }
      if (name === 'ref' || name === 'eqref' || name === 'autoref' || name === 'cref' || name === 'Cref') {
        while (s[j] === ' ') j++;
        if (s[j] === '{') {
          const [inside, e] = group(s, j);
          // the page draws a reference to a theorem as "Theorem 2": the word written before \ref goes
          // (a plural word stays: Theorems \ref{a} and \ref{b} are two bare numbers after it)
          const word = name === 'ref' && REF_WORD.test(text) && !/(?:s|ies)[ ~]*$/.test(text);
          if (word) text = text.replace(REF_WORD, '');
          push();
          out.push({ t: 'ref', to: inside.trim(), ...(name === 'ref' && !word ? { bare: true as const } : {}) });
          i = e; continue;
        }
      }
      if (name === 'footnote') {
        // \footnote[3]{…}: its words as runs of their own, set at the foot of the page
        const [, j2] = optional(s, j); j = j2;
        while (s[j] === ' ') j++;
        if (s[j] === '{') { const [inside, e] = group(s, j); push(); out.push({ t: 'note', runs: tidyRuns(inline(inside, macros, {})) }); i = e; continue; }
      }
      if (name === 'href' || name === 'url') {
        while (s[j] === ' ') j++;
        if (s[j] === '{') {
          const [url, e] = group(s, j);
          let k = e, words = url;
          if (name === 'href') { while (s[k] === ' ') k++; if (s[k] === '{') { const g = group(s, k); words = g[0]; k = g[1]; } }
          push();
          const href = url.trim().replace(/\\([%#_&])/g, '$1');
          for (const r of inline(words, macros, marks)) out.push(r.t === 'text' ? { ...r, href } : r);
          i = k; continue;
        }
      }
      if (/^(cite|citep|citet|pageref)$/.test(name)) {
        // \cite[p.~3]{a,b}: the numbers the bibliography gives them, as LaTeX sets [1, 3, p. 3]
        const [note, j2] = optional(s, j); j = j2;
        while (s[j] === ' ') j++;
        if (s[j] === '{') {
          const [inside, e] = group(s, j);
          const nums = inside.split(',').map(k => CITES.get(k.trim()) ?? k.trim()).join(', ');
          text += name === 'pageref' ? `(${inside})` : `[${nums}${note ? ', ' + note.replace(/~/g, ' ') : ''}]`;
          i = e; continue;
        }
      }
      // counters: \alph{enumii} before the first \item (0: nothing), \setcounter{section}{2}, \pagestyle{empty}
      if (/^(?:alph|Alph|arabic|roman|Roman|fnsymbol|setcounter|addtocounter|stepcounter|refstepcounter|pagestyle|thispagestyle)$/.test(name)) {
        let k = j;
        for (let a = 0; a < (/^(?:set|addto)counter$/.test(name) ? 2 : 1); a++) { while (s[k] === ' ') k++; if (s[k] === '{') k = group(s, k)[1]; }
        i = k; continue;
      }
      if (DROP.has(name)) {
        // and the {…} they take
        let k = j; while (s[k] === ' ') k++;
        if ((name === 'label' || name === 'vspace' || name === 'hspace' || name === 'index') && s[k] === '{') j = group(s, k)[1];
        i = j; continue;
      }
      const m = macros.get(name);
      if (m && !m.n && !/\\/.test(m.body)) { text += m.body; i = j; continue; }
      // a macro of the file's own used in words (\Coq, \defeq): what it stands for, read as words
      if (m && depth < 4) {
        let k = j;
        const args: string[] = [];
        for (let a = 0; a < m.n; a++) { while (s[k] === ' ') k++; if (s[k] !== '{') break; const [g, e] = group(s, k); args.push(g); k = e; }
        if (args.length === m.n) {
          push();
          depth++;
          out.push(...inline(m.body.replace(/#(\d)/g, (_, d) => args[Number(d) - 1] ?? ''), macros, marks, true));
          depth--;
          i = k;
          continue;
        }
      }
      if (name === 'texorpdfstring') { let k = j; while (s[k] === ' ') k++; if (s[k] === '{') { const [g, e] = group(s, k); let k2 = e; while (s[k2] === ' ') k2++; push(); out.push(...inline(g, macros, marks, true)); i = s[k2] === '{' ? group(s, k2)[1] : e; continue; } }
      if (name === 'ensuremath') { let k = j; while (s[k] === ' ') k++; if (s[k] === '{') { const [g, e] = group(s, k); math(g); i = e; continue; } }
      // anything else that takes a {…}: its text
      let k = j; while (s[k] === ' ') k++;
      if (s[k] === '{') { const [inside, e] = group(s, k); push(); out.push(...inline(inside, macros, marks, true)); i = e; continue; }
      text += '\\' + name; i = j; continue;
    }
    if (c === '~') { text += ' '; i++; continue; }
    if (c === '`' && s[i + 1] === '`') { text += '“'; i += 2; continue; }
    // a brace closing a group opened before a display ({\em … \[ … \]}): nothing to set
    if (c === '}') { i++; continue; }
        if (c === "'" && s[i + 1] === "'") { text += '”'; i += 2; continue; }
    if (c === '-' && s[i + 1] === '-') { const three = s[i + 2] === '-'; text += three ? '—' : '–'; i += three ? 3 : 2; continue; }
    if (/\s/.test(c)) { if (!/\s$/.test(text) && (text || out.length || nested)) text += ' '; i++; while (/\s/.test(s[i] ?? '')) i++; continue; }
    text += c; i++;
  }
  push();
  // no space at the very ends of a paragraph (a group's own, \textbf{Note: }, are the words')
  const first = out[0], last = out[out.length - 1];
  if (!nested && first?.t === 'text') first.s = first.s.replace(/^\s+/, '');
  if (!nested && last?.t === 'text') last.s = last.s.replace(/\s+$/, '');
  return tidyRuns(out);
}

/** the first \label{…} in a piece of LaTeX */
const labelIn = (s: string) => /\\label\s*\{([^}]*)\}/.exec(s)?.[1].trim();

/** rows of an aligned environment: & gone, the note after && (or a final \text{…}) as the line's note */
function rows(inner: string, macros: Macros, pairs = true): { latex: string; rule: string; off?: true; label?: string; tag?: string }[] {
  inner = inner.replace(/\\(?:begin|end)\{(?:aligned|split|gathered)\}/g, '');
  // \intertext{so}: its words on a row of their own between the rows
  inner = inner.replace(/\\(?:intertext|shortintertext)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, t: string) => `\\\\ \\notag\\text{${t}} \\\\`);
  // a matrix or cases inside a row keeps its own \\ and &: set aside while the rows are cut
  const kept: string[] = [];
  for (let at; (at = inner.search(/\\begin\{/)) >= 0;) {
    const env = /^\\begin\{([^}]*)\}/.exec(inner.slice(at))![1], start = at + env.length + 8;
    const end = Math.min(inner.length, closing(inner, env, start) + env.length + 6);
    kept.push(inner.slice(at, end));
    inner = inner.slice(0, at) + `\u0000${kept.length - 1}\u0000` + inner.slice(end);
  }
  const back = (r: string) => r.replace(/\u0000(\d+)\u0000/g, (_, k) => expand(kept[+k], macros));
  // (each row's own \label, \tag and \nonumber: what it is numbered, in an align)
  return top(inner).map(raw => ({ raw, r: raw.replace(/\\(?:label|tag\*?)\s*\{(?:[^{}]|\{[^{}]*\})*\}|\\nonumber|\\notag/g, '').trim() })).filter(x => x.r.length).map(({ raw, r }) => {
    const label = labelIn(raw), tag = /\\tag\*?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(raw)?.[1].trim();
    const meta = { ...(/\\(?:nonumber|notag)\b/.test(raw) ? { off: true as const } : {}), ...(label ? { label } : {}), ...(tag ? { tag } : {}) };
    let rule = '';
    const note = /&&\s*\\text\{([^{}]*)\}\s*$/.exec(r);
    if (note) { rule = note[1]; r = r.slice(0, note.index); }
    // two equations side by side on a row (x &= 1 & y &= 2): the & between them is a space between them
    let n = 0;
    if (pairs) r = r.replace(/(\\.)|&/g, (m, esc) => (esc ? m : ++n % 2 === 0 ? ' \\qquad ' : m));
    // (a row that starts in the right-hand column with no relation, eqnarray's &&\frac{…}{…}, stands there:
    // {} in front keeps it from being read as the left side of the = under it)
    let latex = back(expand(outerAmps(r).replace(/\s+/g, ' ').trim(), macros));
    if (/^\s*&/.test(r) && relAt(latex) < 0 && !latex.startsWith('{}')) latex = '{}' + latex;
    return { latex, rule, ...meta };
  });
}

/** the & of the alignment gone; one inside {…} (an \xymatrix's cells) or after \ kept */
function outerAmps(s: string): string {
  let out = '', depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { out += c + (s[i + 1] ?? ''); i++; continue; }
    if (c === '{') depth++; else if (c === '}') depth--;
    if (c !== '&' || depth > 0) out += c;
  }
  return out;
}

/** rows split at \\ that stand outside every {…} (a \xymatrix{…} or \substack{…} keeps its own) */
function top(s: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\' && s[i + 1] === '\\' && depth === 0) {
      out.push(s.slice(from, i));
      let k = i + 2;
      const opt = /^\s*\[[^\]]*\]/.exec(s.slice(k));
      if (opt) k += opt[0].length;
      from = k; i = k - 1; continue;
    }
    if (c === '\\') { i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth = Math.max(0, depth - 1);
  }
  out.push(s.slice(from));
  return out;
}

/** the index of the \end{env} that closes the \begin{env} whose inside starts at i */
function closing(s: string, env: string, i: number): number {
  const b = `\\begin{${env}}`, e = `\\end{${env}}`;
  let depth = 1, at = i;
  while (depth > 0) {
    const nb = s.indexOf(b, at), ne = s.indexOf(e, at);
    if (ne < 0) return s.length;
    if (nb >= 0 && nb < ne) { depth++; at = nb + b.length; } else { depth--; at = ne + (depth ? e.length : 0); }
  }
  return at;
}

const BLOCK_START = /\\begin\{|\\\[|\$\$|\\(?:sub)*section\*?\s*\{|\\chapter\*?\s*\{|\\paragraph\*?\s*\{|\\item\b|\n[ \t]*\n/g;

/** the next place a block starts from i, past those inside inline maths: $\begin{bmatrix}…\end{bmatrix}$
 *  in a sentence is a formula, not a matrix environment of its own (nor \item or $$ inside it) */
function nextStart(s: string, i: number): RegExpExecArray | null {
  let p = i, inMath = false;
  BLOCK_START.lastIndex = i;
  for (let m; (m = BLOCK_START.exec(s));) {
    for (; p < m.index; p++) {
      const c = s[p];
      if (c === '\\') { if (s[p + 1] === '(') inMath = true; else if (s[p + 1] === ')') inMath = false; p++; continue; }
      if (c === '$') inMath = !inMath;
    }
    // (a blank line ends any formula, as TeX's error would)
    if (!inMath || m[0].startsWith('\n')) return m;
    BLOCK_START.lastIndex = m.index + 1;
  }
  return null;
}

function blocks(s: string, ctx: { box?: string; list?: 'ul' | 'ol' | 'dl' | 'bib'; depth?: number; center?: true }, macros: Macros, out: Block[]) {
  let label: string | undefined, item = false;
  const para = (raw: string) => {
    const runs = inline(raw, macros);
    if (!runs.length && !item) return;
    out.push({ id: blockId(), k: 'p', runs, ...(ctx.box ? { box: ctx.box } : {}), ...(ctx.center && !ctx.list ? { center: true as const } : {}), ...(ctx.list && item ? { list: ctx.list, ...(label ? { label } : {}), ...((ctx.depth ?? 1) > 1 ? { depth: Math.min(4, ctx.depth!) as 2 | 3 | 4 } : {}) } : {}) });
    item = false; label = undefined;
  };
  const math = (list: { latex: string; rule: string; off?: true; label?: string; tag?: string }[], num?: { label?: string; tag?: string; each?: boolean }) => {
    if (!list.length) return;
    // align: each row numbered on its own (the first row's number on the block, the others' on their lines)
    if (num?.each && list.length > 1) {
      const [r0, ...rest] = list;
      out.push({ id: blockId(), k: 'math', latex: r0.latex, lines: rest, num: true, each: true, ...(r0.off ? { off: true as const } : {}), ...(r0.label ? { label: r0.label } : {}), ...(r0.tag ? { tag: r0.tag } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
      return;
    }
    list = list.map(({ latex, rule }) => ({ latex, rule }));
    out.push({ id: blockId(), k: 'math', latex: list[0].latex, lines: list.slice(1), ...(ctx.box ? { box: ctx.box } : {}), ...(num ? { num: true as const, ...(num.label ? { label: num.label } : {}), ...(num.tag ? { tag: num.tag } : {}) } : {}) });
  };
  let i = 0;
  BLOCK_START.lastIndex = 0;
  while (i < s.length) {
    const m = nextStart(s, i);
    const at = m ? m.index : s.length;
    if (at > i) para(s.slice(i, at));
    if (!m) break;
    const tok = m[0];
    if (/^\n/.test(tok)) { i = at + tok.length; continue; }
    if (tok === '\\[' || tok === '$$') {
      const close = tok === '\\[' ? '\\]' : '$$';
      const e = s.indexOf(close, at + 2);
      const end = e < 0 ? s.length : e;
      math(rows(s.slice(at + 2, end), macros));
      i = end + 2; continue;
    }
    if (tok === '\\item') {
      const [lab, e] = optional(s, at + 5);
      item = true; label = lab?.trim();
      i = e; continue;
    }
    if (tok.startsWith('\\begin')) {
      const [env, e1] = group(s, at + 6);
      const inner0 = e1;
      const end = closing(s, env, inner0);
      const endTag = `\\end{${env}}`;
      const after = Math.min(s.length, end + endTag.length);
      if (env === 'tikzcd') { math([{ latex: expand(s.slice(at, after), macros), rule: '' }]); i = after; continue; }
      if (MATH_ENVS.test(env)) {
        // equation, align… without a star carry a number, unless every row says \nonumber
        const inner = s.slice(inner0, end);
        const rowsN = inner.split(/\\\\/).filter(r => r.trim()).length;
        const off = inner.match(/\\(?:nonumber|notag)\b/g)?.length ?? 0;
        // (\tag{…}: the display carries that in place of a number, starred or not)
        const tag = /\\tag\*?\s*\{((?:[^{}]|\{[^{}]*\})*)\}/.exec(inner)?.[1].trim();
        const starred = !tag && (env.endsWith('*') || env === 'displaymath' || off >= rowsN);
        // (multline is one long equation broken over lines: one formula)
        const list = rows(inner, macros, !/^eqnarray/.test(env));
        math(/^multline/.test(env) && list.length > 1 ? [{ latex: list.map(r => r.latex).join(' '), rule: '' }] : list, starred ? undefined : { label: labelIn(inner), tag, each: /^(?:align|gather|flalign|alignat|eqnarray)$/.test(env) });
        i = after; continue;
      }
      if (/^figure\*?$/.test(env)) {
        const inner = s.slice(inner0, end);
        const g = /\\includegraphics\s*(\[[^\]]*\])?\s*\{([^}]*)\}/.exec(inner);
        if (g) {
          const w = /width\s*=\s*([\d.]*)\s*\\(?:textwidth|linewidth|columnwidth)/.exec(g[1] ?? '');
          const c = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(inner);
          const caption = c ? inline(group(inner, c.index + c[0].length - 1)[0], macros) : [];
          const label = labelIn(inner);
          const opts = g[1]?.slice(1, -1).trim();
          out.push({ id: blockId(), k: 'img', src: '', file: g[2].trim(), w: w ? Number(w[1] || 1) : 0.8, caption, ...(opts && !w ? { opts } : {}), ...(label ? { label } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
        }
        i = after; continue;
      }
      if (env === 'thebibliography') {
        // References, then each \bibitem[label]{key} an item of the list, as LaTeX sets it ([1] or [label])
        out.push({ id: blockId(), k: 'h', text: 'References', star: true, ...(ctx.box ? { box: ctx.box } : {}) });
        const inner = s.slice(inner0, end);
        const [widest, w1] = /^\s*\{/.test(inner) ? group(inner, inner.indexOf('{')) : ['9', 0];
        for (const it of inner.slice(w1).split(/\\bibitem\b/).slice(1)) {
          const [lab, e0] = optional(it, 0);
          let k = e0; while (it[k] === ' ') k++;
          const [key, e1] = it[k] === '{' ? group(it, k) : ['', k];
          out.push({ id: blockId(), k: 'p', runs: tidyRuns(inline(it.slice(e1).replace(/\\\\\s*$/, ''), macros)), list: 'bib', bib: { key: key.trim(), widest: widest.trim() }, ...(lab?.trim() ? { label: lab.trim() } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
        }
        i = after; continue;
      }
      // a list inside a list's item goes one deeper (its own labels and margin)
      if (LIST_ENVS[env]) {
        // (the item's own words before the inner list are its paragraph)
        if (item) para('');
        blocks(s.slice(inner0, end), { ...ctx, list: LIST_ENVS[env], depth: ctx.list ? (ctx.depth ?? 1) + 1 : 1 }, macros, out);
        i = after; continue;
      }
      // a table: kept as its source (the page draws it as an array, and it goes out as it came in)
      if (/^tabular\*?$/.test(env)) { math([{ latex: expand(s.slice(at, after), macros), rule: '' }]); i = after; continue; }
      // verbatim: its lines as they are, each a line of the box (kept raw before comments were taken out)
      if (env === 'verbatim' || env === 'lstlisting' || env === 'Verbatim') {
        const id = blockId(), raw = VERB[Number(/\x00(\d+)\x00/.exec(s.slice(inner0, end))?.[1] ?? -1)] ?? s.slice(inner0, end);
        out.push({ id, k: 'box', kind: 'verbatim', title: '', box: id });
        for (const line of raw.replace(/^[ \t]*\n|\n[ \t]*$/g, '').split('\n')) out.push({ id: blockId(), k: 'p', runs: line ? [{ t: 'text', s: line }] : [], box: id });
        i = after; continue;
      }
      // a table float: its tabular, numbered Table 1 by its caption (above or below, as written)
      if (/^table\*?$/.test(env)) {
        const inner = s.slice(inner0, end), t = /\\begin\{tabular\*?\}/.exec(inner);
        const c = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(inner);
        if (t) {
          const te = inner.indexOf('\\end{tabular', t.index), close = inner.indexOf('}', te) + 1;
          const label = labelIn(inner);
          const cap = c ? inline(group(inner, c.index + c[0].length - 1)[0], macros) : null;
          out.push({ id: blockId(), k: 'math', latex: expand(inner.slice(t.index, close), macros), lines: [],
            ...(cap ? { cap, ...(c!.index > t.index ? { capBelow: true as const } : {}), ...(label ? { label } : {}) } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
        }
        i = after; continue;
      }
      if (PLAIN_ENVS.test(env) || /^(figure|table|tikzpicture)\*?$/.test(env)) { if (!/^(figure|table|tikzpicture)/.test(env)) blocks(s.slice(inner0, end), env === 'center' ? { ...ctx, center: true } : ctx, macros, out); i = after; continue; }
      // a theorem-like environment: a box
      const [title, e2] = optional(s, inner0);
      const id = blockId();
      const lab = /^\s*\\label\s*\{([^}]*)\}/.exec(s.slice(e2, end))?.[1].trim();
      out.push({ id, k: 'box', kind: env, title: title ? inline(title, macros).map(r => (r.t === 'text' ? r.s : r.t === 'math' ? `$${r.latex}$` : '')).join('') : '', box: id, ...(lab ? { label: lab } : {}) });
      blocks(s.slice(e2, end), { box: id }, macros, out);
      i = after; continue;
    }
    // \section{…} and friends
    const level: 1 | 2 | 3 = /^\\(?:section|chapter)/.test(tok) ? 1 : /^\\paragraph/.test(tok) ? 3 : 2;
    const [title, e] = group(s, at + tok.length - 1);
    // \section*{…} has no number; a \label right after it is what \ref{…} to it says
    const star = /\*\s*\{$/.test(tok), lab = /^\s*\\label\s*\{([^}]*)\}/.exec(s.slice(e));
    out.push({ id: blockId(), k: 'h', text: inline(title, macros).map(r => (r.t === 'text' ? r.s : r.t === 'math' ? `$${r.latex}$` : '')).join(''), ...(level > 1 ? { level } : {}), ...(star ? { star: true as const } : {}), ...(lab ? { label: lab[1].trim() } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
    i = lab ? e + lab[0].length : e;
  }
}

/** the insides of the file's verbatim environments, as written (a % there is not a comment) */
let VERB: string[] = [];

/** a .tex file (or a piece of one) as a page */
export function readLatex(src: string, name = 'Untitled'): Doc {
  VERB = [];
  src = src.replace(/(\\begin\{(verbatim|lstlisting|Verbatim)\}(?:\[[^\]]*\])?)([\s\S]*?)(\\end\{\2\})/g, (_, a: string, _e: string, body: string, z: string) => `${a}\x00${VERB.push(body) - 1}\x00${z}`);
  const clean = uncomment(src.replace(/\r\n?/g, '\n'));
  const b = clean.indexOf('\\begin{document}');
  const preamble = b >= 0 ? src.replace(/\r\n?/g, '\n').slice(0, src.replace(/\r\n?/g, '\n').indexOf('\\begin{document}')).trimEnd() : undefined;
  let body = b >= 0 ? clean.slice(b + '\\begin{document}'.length) : clean;
  const e = body.lastIndexOf('\\end{document}');
  if (e >= 0) body = body.slice(0, e);
  const macros = readMacros(clean);
  // the title page's commands written after \begin{document} (as many books do, before \maketitle) go
  // with the preamble: read from there, and written out there again
  let front = '';
  if (b >= 0) {
    const stop = body.search(/\\maketitle\b|\\(?:sub)*section\*?\s*[[{]|\\chapter\b|\\begin\{abstract\}/);
    let head = stop < 0 ? '' : body.slice(0, stop);
    const FRONT = /\\(title|author|date|address|curraddr|email|urladdr|thanks|dedicatory|subjclass|keywords|translator)\b\*?/g;
    let m: RegExpExecArray | null, cut = '';
    let from = 0;
    while ((m = FRONT.exec(head))) {
      let [, e] = optional(head, m.index + m[0].length);
      while (head[e] === ' ' || head[e] === '\n') e++;
      if (head[e] !== '{') continue;
      const [, e2] = group(head, e);
      cut += head.slice(from, m.index);
      front += head.slice(m.index, e2) + '\n';
      from = e2; FRONT.lastIndex = e2;
    }
    head = cut + head.slice(from);
    if (front) body = head + body.slice(stop);
  }
  const pre = (b >= 0 ? clean.slice(0, b) : '') + '\n' + front;
  // (\title[short]{long}: the long one is the title)
  const field = (k: string) => { const m = new RegExp(`\\\\${k}\\s*(?:\\[[^\\]]*\\]\\s*)?\\{`).exec(pre); return m ? group(pre, m.index + m[0].length - 1)[0].replace(/\\\\/g, ' ').replace(/\s+/g, ' ').trim() : undefined; };
  const title = field('title') ?? name;
  // the author and date \maketitle sets, and the class and size the page is drawn in (article or amsart)
  const author = field('author'), date = field('date');
  const dc = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{\s*(article|amsart)\s*\}/.exec(b >= 0 ? clean.slice(0, b) : '');
  const size = dc?.[1]?.match(/\b(10|11|12)pt\b/)?.[1];
  const paper = dc ? { cls: dc[2] as 'article' | 'amsart', pt: (size ? +size : 10) as 10 | 11 | 12 } : undefined;
  CITES = new Map([...body.matchAll(/\\bibitem\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/g)].map((m, n) => [m[2].trim(), m[1]?.trim() || String(n + 1)]));
  const out: Block[] = [];
  // \appendix: the sections after it are lettered A, B, …
  const ax = /\\appendix\b/.exec(body);
  blocks(ax ? body.slice(0, ax.index) : body, {}, macros, out);
  if (ax) {
    const n = out.length;
    blocks(body.slice(ax.index + ax[0].length), {}, macros, out);
    const h = out.slice(n).find(b => b.k === 'h' && (b.level ?? 1) === 1);
    if (h && h.k === 'h') h.app = true;
  }
  if (!out.length) out.push({ id: blockId(), k: 'p', runs: [] });
  return { v: 1, title, blocks: out, ...(preamble || front ? { preamble: front ? `${preamble ?? ""}\n${front.trimEnd()}`.trimStart() : preamble } : {}), ...(author !== undefined ? { author } : {}), ...(date !== undefined ? { date } : {}), ...(paper ? { paper } : {}) };
}
