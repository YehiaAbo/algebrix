// A .tex file read into a page (doc/model.ts): sections, theorem-like environments as boxes,
// enumerate/itemize as lists, \[ \], $$, equation/align/eqnarray as maths blocks (one line per row,
// lined up at their =), $…$ and \(…\) as inline maths, \textbf/\emph as bold and italic. The
// preamble is kept as it is, so the file's own commands still work when the page goes back out as
// LaTeX; simple \newcommand macros are expanded in the maths so the page can draw them.
// Pure: no DOM (tests/latexin.test.ts).
import { FontTag, SIZES, TextSize, BREAK, CTRL, DOTTED, FILL, QUAD, RULED, THIN, TIE, Doc, Block, Run, TextRun, blockId, tidyRuns, runsLatex, relAt } from './model';
import { group } from './braces';
import { AND, cut, fields, flat, follow, plain, trimmed } from './front';

/** a file's macros: how many arguments, the first one's default when it is optional ([2][x]) */
type Macros = Map<string, { n: number; body: string; opt?: string }>;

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
/** comments out, as TeX reads them: an unescaped % to the end of its line, and that line's end with the
 *  next line's leading spaces (a macro written over lines with % at their ends is one line); a blank
 *  line after it is still a new paragraph */
const uncomment = (s: string) => s.replace(/(?<!\\)%[^\n]*(?:\n[ \t]*(?=\S))?/g, '');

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

/** a file's definitions as KaTeX reads them (render.ts setDocMacros hands them to KaTeX's own macro
 *  expander, which is TeX's: \def with delimited arguments, \@ifnextchar, \let, names with @). What
 *  expand() can't read (a macro that programs TeX) is drawn from these. Each one a string of its own,
 *  so one KaTeX can't take loses only itself */
export function definitions(src: string): string[] {
  const s = uncomment(src), out: string[] = [];
  const name = (i: number): [string, number] => {
    while (/\s/.test(s[i] ?? '')) i++;
    if (s[i] === '{') { const [g, e] = group(s, i); return [g.trim(), e]; }
    const m = /^\\(?:[a-zA-Z@]+|.)/.exec(s.slice(i, i + 80));
    return m ? [m[0], i + m[0].length] : ['', i];
  };
  const body = (i: number): [string | undefined, number] => {
    while (/\s/.test(s[i] ?? '')) i++;
    return s[i] === '{' ? group(s, i) : [undefined, i];
  };
  const re = /\\(?:(?:re|provide)?newcommand|(?:g|e|x)?def|let|DeclareMathOperator|DeclarePairedDelimiter|newrobustcmd|renewrobustcmd)(?![a-zA-Z@])\*?/g;
  for (let m: RegExpExecArray | null; (m = re.exec(s));) {
    const cmd = m[0].replace(/^\\|\*$/g, ''), star = m[0].endsWith('*');
    let [n, i] = name(m.index + m[0].length);
    if (!/^\\[a-zA-Z@]+$/.test(n)) continue;
    if (cmd === 'let') {
      const t = /^\s*=?\s*(\\[a-zA-Z@]+|\\.|[^\s\\])/.exec(s.slice(i, i + 80));
      if (t) out.push(`\\global\\let${n}${t[1]}`);
      continue;
    }
    if (/def$/.test(cmd)) {
      // the parameter text, as written up to the body's {
      const k = s.indexOf('{', i);
      if (k < 0 || k - i > 60) continue;
      const [b, e] = group(s, k);
      out.push(`\\gdef${n}${s.slice(i, k)}{${b}}`);
      re.lastIndex = e;
      continue;
    }
    if (cmd === 'DeclareMathOperator') {
      const [b, e] = body(i);
      if (b !== undefined) out.push(`\\gdef${n}{\\operatorname${star ? '*' : ''}{${b}}}`);
      re.lastIndex = e;
      continue;
    }
    if (cmd === 'DeclarePairedDelimiter') {
      const [l, e1] = body(i), [r, e2] = body(e1);
      if (l === undefined || r === undefined) continue;
      // \abs{x} as written, \abs*{x} grown to fit, \abs[\big]{x} at that size
      out.push(`\\gdef${n}{\\@ifstar{${n}@s}{\\@ifnextchar[{${n}@z}{${n}@n}}}`, `\\gdef${n}@s#1{\\left${l}#1\\right${r}}`,
        `\\gdef${n}@n#1{\\mathopen{${l}}#1\\mathclose{${r}}}`, `\\gdef${n}@z[#1]#2{\\mathopen{#1${l}}#2\\mathclose{#1${r}}}`);
      re.lastIndex = e2;
      continue;
    }
    // \newcommand{\foo}[2][x]{…}
    const [count, i1] = optional(s, i), [opt, i2] = count === undefined ? [undefined, i] : optional(s, i1);
    const [b, e] = body(i2);
    if (b === undefined) continue;
    const k = Number(count ?? 0) || 0, ps = (from: number) => Array.from({ length: k - from + 1 }, (_, j) => `#${j + from}`).join('');
    if (opt !== undefined && k > 0) out.push(`\\gdef${n}{\\@ifnextchar[{${n}@o}{${n}@o[${opt}]}}`, `\\gdef${n}@o[#1]${ps(2)}{${b}}`);
    else out.push(`\\gdef${n}${ps(1)}{${b}}`);
    re.lastIndex = e;
  }
  return out;
}

let defsFor = '', defsWere: string[] = [];
/** definitions() of a preamble, kept while it stays the same (the paper asks on every draw) */
export function definitionsOf(pre = ''): string[] {
  if (pre !== defsFor) { defsFor = pre; defsWere = pre ? definitions(pre) : []; }
  return defsWere;
}

/** the macros a file defines (its preamble and its body): the paper draws with KaTeX, which knows
 *  \left \right, \operatorname, \dfrac…, so nothing else is rewritten (the maths stays as written) */
function readMacros(pre: string): Macros {
  return userMacros(pre);
}

/** a body that programs TeX (\@ifnextchar, \if…\fi, names with @): KaTeX's own expander reads it when the
 *  paper draws (definitions()), as TeX would; reading it here would only cut it up */
const PROGRAM = /\\[a-zA-Z]*@|\\@|\\(?:if[a-zA-Z]*|else|fi|expandafter|futurelet|csname|let|g?def|relax|detokenize|noexpand)(?![a-zA-Z])/;

/** a macro's uses in maths replaced by what it stands for (a few rounds, for macros using macros) */
export function expand(latex: string, macros: Macros): string {
  let s = latex;
  const cap = 20 * latex.length + 2000;
  for (let round = 0; round < 4; round++) {
    let changed = false;
    s = s.replace(/\\([a-zA-Z]+)(?![a-zA-Z@])/g, (all, name: string, at: number) => {
      const m = macros.get(name);
      if (!m || m.n || m.opt !== undefined || PROGRAM.test(m.body)) return all;
      changed = true;
      return m.body + (/^[a-zA-Z]/.test(s.slice(at + all.length)) && /\\[a-zA-Z]+$/.test(m.body) ? ' ' : '');
    });
    // macros with arguments: \foo{a}{b}
    for (const [name, m] of macros) {
      if (!m.n || PROGRAM.test(m.body)) continue;
      let at = s.indexOf(`\\${name}`);
      while (at >= 0) {
        if (/[a-zA-Z@]/.test(s[at + name.length + 1] ?? '')) { at = s.indexOf(`\\${name}`, at + 1); continue; }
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
        // (an argument that starts with a letter right after a command word: \lvert#1 with I is \lvert I)
        let body = m.body.replace(/(\\[a-zA-Z]+)?#(\d)/g, (_, cs: string | undefined, d) => { const a = args[Number(d) - 1] ?? ''; return cs ? cs + (/^[a-zA-Z]/.test(a) ? ' ' : '') + a : a; });
        // (\bra{f}S: a body that ends in a command word keeps apart from a letter after it, \rvert S not \rvertS)
        if (/\\[a-zA-Z]+$/.test(body) && /^[a-zA-Z@]/.test(s.slice(j))) body += ' ';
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
const PLAIN_ENVS = new RegExp(`^(center|flushleft|flushright|minipage|quote|quotation|document|${SIZES.join('|')})$`);
const DROP = new Set(['label', 'noindent', 'medskip', 'bigskip', 'smallskip', 'newline', 'par', 'maketitle', 'centering', 'vspace', 'index', 'newpage', 'clearpage', 'tableofcontents', 'nonumber', 'notag', 'indent', 'vfill', 'linebreak', 'pagebreak', 'qedhere',
  // what steers TeX's setting and draws nothing of its own (an upright family or shape: no mark to take off)
  'xspace', 'protect', 'rmfamily', 'upshape', 'mdseries', 'selectfont',
  'leavevmode', 'relax', 'ignorespaces',
  'nobreak', 'allowbreak', 'goodbreak', 'smallbreak', 'medbreak', 'bigbreak', 'break', 'strut', 'null', 'sloppy', 'fussy', 'raggedright', 'raggedleft',
  'phantomsection', 'unskip', 'vfil', 'endgraf', 'bgroup', 'egroup', 'makeatletter', 'makeatother', 'frenchspacing', 'nonfrenchspacing',
  'cleardoublepage', 'FloatBarrier', 'balance', 'onecolumn', 'twocolumn', 'appendixpage', 'listoffigures', 'listoftables', 'printbibliography',
  'enlargethispage', 'pagenumbering', 'markright', 'markboth', 'addcontentsline', 'setlength', 'addtolength', 'linespread', 'hypersetup',
  'bibliographystyle', 'bibliography', 'nocite', 'addbibresource', 'vskip', 'kern', 'penalty', 'vspace', 'baselineskip', 'parindent', 'parskip',
  // leanblueprint's links to Lean (the printed blueprint shows none of them)
  'lean', 'uses', 'leanok', 'mathlibok', 'notready', 'discussion', 'proves', 'alsoIn']);
/** how many {…} a dropped command takes */
const DROP_ARGS: Record<string, number> = { lean: 1, uses: 1, discussion: 1, proves: 1, alsoIn: 1, label: 1, vspace: 1, index: 1, enlargethispage: 1, pagenumbering: 1, markright: 1, markboth: 2, addcontentsline: 3, setlength: 2, addtolength: 2, linespread: 1, hypersetup: 1, bibliographystyle: 1, bibliography: 1, nocite: 1, addbibresource: 1 };
const TEXT_CHARS: Record<string, string> = { '%': '%', '&': '&', '$': '$', '#': '#', '_': '_', '{': '{', '}': '}', ',': THIN, ';': THIN, ':': THIN, ' ': CTRL, '\n': CTRL, '/': '', '-': '', '@': '', '!': '' };
const ACCENTS: Record<string, string> = { "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '=': '\u0304', '.': '\u0307' };
const TEXT_WORDS: Record<string, string> = { ldots: '…', dots: '…', LaTeX: 'LaTeX', TeX: 'TeX', LaTeXe: 'LaTeX2ε', BibTeX: 'BibTeX', S: '§', P: '¶', textbackslash: '\\', quad: QUAD, qquad: QUAD + QUAD, thinspace: THIN, nobreakspace: TIE, hfill: FILL, hfil: FILL, hss: FILL, dotfill: DOTTED, hrulefill: RULED,
  ss: 'ß', o: 'ø', O: 'Ø', aa: 'å', AA: 'Å', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ', dag: '†', ddag: '‡',
  copyright: '©', textcopyright: '©', pounds: '£', textregistered: '®', texttrademark: '™', textdegree: '°', textemdash: '—', textendash: '–',
  textbullet: '•', textperiodcentered: '·', textless: '<', textgreater: '>', textasciitilde: '~', textasciicircum: '^', textunderscore: '_',
  textbar: '|', textquoteleft: '‘', textquoteright: '’', textquotedblleft: '“', textquotedblright: '”', guillemotleft: '«', guillemotright: '»',
  textellipsis: '…', textdollar: '$', textsection: '§', textparagraph: '¶', textdagger: '†', textdaggerdbl: '‡', euro: '€', texteuro: '€',
  textasteriskcentered: '∗', textbraceleft: '{', textbraceright: '}', textmu: 'µ', checkmark: '✓', textthreequarters: '¾', textonehalf: '½', textonequarter: '¼' };
/** accents written as a letter command: \v{c} č, \c{c} ç, \H{o} ő */
const LETTER_ACCENTS: Record<string, string> = { v: '\u030C', u: '\u0306', H: '\u030B', c: '\u0327', k: '\u0328', r: '\u030A', d: '\u0323', b: '\u0331', t: '\u0361' };
/** what a switch ({\small\ttfamily …}, or \Large alone in centred words) does to the marks of the words after it */
const SWITCH: Record<string, Marks> = {
  ...Object.fromEntries(SIZES.map(z => [z, { size: z === 'normalsize' ? undefined : z }])), normalfont: { b: undefined, i: undefined, f: undefined },
  em: { i: true }, it: { i: true }, itshape: { i: true }, sl: { f: 'sl' }, slshape: { f: 'sl' }, sf: { f: 'sf' }, sffamily: { f: 'sf' },
  bf: { b: true }, bfseries: { b: true }, tt: { f: 'tt' }, ttfamily: { f: 'tt' }, sc: { f: 'sc' }, scshape: { f: 'sc' } };
/** \textbf{…} and the like: the marks of its words */
const TEXT_MARKS: Record<string, { b?: true; i?: true; u?: true; f?: FontTag }> = { textbf: { b: true }, emph: { i: true }, textit: { i: true }, textsl: { f: 'sl' },
  underline: { u: true }, texttt: { f: 'tt' }, textsc: { f: 'sc' }, textrm: {}, textsf: { f: 'sf' }, textup: {}, textnormal: {}, textmd: {}, mbox: {}, text: {} };

const LOREM = 'Lorem ipsum dolor sit amet, consectetuer adipiscing elit. Ut purus elit, vestibulum ut, placerat ac, adipiscing vitae, felis. Curabitur dictum gravida mauris. Nam arcu libero, nonummy eget, consectetuer id, vulputate a, magna. Donec vehicula augue eu neque. Pellentesque habitant morbi tristique senectus et netus et malesuada fames ac turpis egestas. Mauris ut leo. Cras viverra metus rhoncus sem. Nulla et lectus vestibulum urna fringilla ultrices. Phasellus eu tellus sit amet tortor gravida placerat. Integer sapien est, iaculis in, pretium quis, viverra ac, nunc. Praesent eget sem vel leo ultrices bibendum. Aenean faucibus. Morbi dolor nulla, malesuada eu, pulvinar at, mollis ac, nulla.';

/** commands the reading knows in words (the LaTeX view underlines the others: they draw nothing) */
const STRUCTURE = new Set(['begin', 'end', 'part', 'chapter', 'section', 'subsection', 'subsubsection', 'paragraph', 'subparagraph', 'item', 'label', 'ref', 'eqref', 'autoref', 'cref', 'Cref', 'zcref', 'vref', 'Vref', 'nameref', 'labelcref', 'pageref',
  'cite', 'citep', 'citet', 'citealp', 'citealt', 'citeauthor', 'citeyear', 'parencite', 'textcite', 'autocite', 'Cite', 'footnote', 'href', 'url', 'nolinkurl', 'caption', 'includegraphics', 'maketitle', 'title', 'author', 'date',
  'thanks', 'address', 'email', 'curraddr', 'urladdr', 'keywords', 'subjclass', 'institute', 'affiliation', 'documentclass', 'usepackage', 'RequirePackage', 'appendix', 'bibitem', 'hline', 'input', 'include', 'today', 'verb', 'Verb',
  'lstinline', 'texorpdfstring', 'ensuremath', 'and', 'newcommand', 'renewcommand', 'providecommand', 'def', 'gdef', 'edef', 'let', 'DeclareMathOperator', 'DeclarePairedDelimiter', 'newtheorem', 'theoremstyle',
  'newenvironment', 'renewenvironment', 'numberwithin', 'newif', 'lipsum', 'alph', 'Alph', 'arabic', 'roman', 'Roman', 'fnsymbol', 'setcounter', 'addtocounter', 'stepcounter', 'pagestyle', 'thispagestyle', 'graphicspath', 'tableofcontents',
  'rule', 'hrule', 'multicolumn', 'toprule', 'midrule', 'bottomrule', 'cline', 'cmidrule', 'centering', 'textwidth', 'linewidth', 'columnwidth', 'fill']);
export const textKnown = (name: string) => STRUCTURE.has(name) || DROP.has(name) || TEXT_WORDS[name] !== undefined || TEXT_MARKS[name] !== undefined || SWITCH[name] !== undefined || (name.length === 1 && LETTER_ACCENTS[name] !== undefined);

/** the word a book writes before a \ref (Theorem~\ref{…}): the page's reference says it itself */
const REF_WORD = /\b(?:Theorems?|Lemmas?|Corollary|Corollaries|Definitions?|Examples?|Exercises?|Propositions?|Figures?|Fig\.)[\s~]*$/;

/** how deep the reading of words is inside a file's own macros (one that uses itself stops) */
let depth = 0;

/** a paragraph's text as runs: words (bold, italic, links), inline maths and references */
/** words written in LaTeX (a \thanks, an \address) as runs */
export const wordsOf = (s: string): Run[] => inline(s, new Map());

export type FrontId = 'title' | 'author' | 'date';
const READ = new Map<string, Run[]>();
/** the title, the authors or the date as the preamble writes it. Of several \\title or \\date the last holds, as in TeX; so with
 *  \\author in article itself (amsart, authblk and most journals' classes list them all) */
function frontSource(pre: string, id: FrontId): Run[] {
  const key = `${id}|${pre}`, had = READ.get(key);
  if (had) return had;
  const macros = readMacros(pre), all = fields(pre, id);
  const one = id !== 'author' || (/\\documentclass\s*(?:\[[^\]]*\])?\s*\{article\}/.test(pre) && !pre.includes('{authblk}'));
  const runs = (one ? all.slice(-1) : all).flatMap(f => f.src.replace(/(^|[^\\])%[^\n]*\n?[ \t]*/g, '$1').split(/\\(?:and|And|AND)(?![a-zA-Z])/))
    .flatMap((x, k): Run[] => [...(k ? [{ t: 'text' as const, s: AND }] : []), ...trimmed(inline(x, macros))]);
  if (READ.size > 60) READ.clear();
  // (article with no \\date sets today's)
  READ.set(key, !all.length && id === 'date' && /\\documentclass\s*(?:\[[^\]]*\])?\s*\{article\}/.test(pre) ? [{ t: 'ref', to: '\\today' }] : tidyRuns(runs));
  return READ.get(key)!;
}
/** the same as the document has it now */
export const frontRuns = (d: Doc, id: FrontId): Run[] => follow(frontSource(d.preamble ?? '', id), id === 'title' && d.title === 'Untitled' ? '' : d[id] ?? '');

/** the size its last line is set in, switched to outside a group (\title{Analysis \\ \large Problem set 4}) */
export const frontSize = (d: Doc, id: FrontId): TextSize | undefined => { const f = fields(d.preamble ?? '', id).pop(); return f && endSize(f.src); };

/** the document with its title, authors and date, if they were changed on the page, in its preamble again */
export function withFront(d: Doc): Doc {
  let pre = d.preamble;
  if (pre === undefined) return d;
  for (const id of ['title', 'author', 'date'] as const) {
    const now = frontRuns(d, id), at = fields(pre, id);
    if (flat(now) === flat(frontSource(pre, id))) continue;
    // (a size its last line was switched to is switched to again: that is how far its lines are apart)
    const size = frontSize(d, id), end = size && new RegExp(`\\{\\\\${size}\\s([^{}]*)\\}$`);
    const each = cut(now, /\s*\\and\s*/).map(a => runsLatex(a.runs).replace(/\\footnote\{/g, '\\thanks{')).map(s => (end ? s.replace(end, (_, x: string) => `\\${size} ${x}`) : s));
    if (!at.length) { pre += `\n\\${id}{${each.join(AND)}}`; continue; }
    // (as many \\author as there were, one each; else all of them in the last)
    const apart = each.length === at.length;
    for (let k = at.length - 1; k >= 0; k--) pre = pre.slice(0, at[k].at) + (apart ? each[k] : k === at.length - 1 ? each.join(AND) : '') + pre.slice(at[k].end);
  }
  return pre === d.preamble ? d : { ...d, preamble: pre };
}

/** a page saved before its title kept its lines and its maths, and its authors were all read: as its preamble has them */
export function refront(d: Doc): Doc {
  if (d.preamble === undefined) return d;
  const bare = (s: string) => s.replace(/[$\s]+/g, ' ').trim();
  for (const id of ['title', 'author', 'date'] as const) {
    const runs = frontSource(d.preamble, id), src = flat(runs), had = d[id];
    if (had === undefined ? src : had !== src && (bare(had) === bare(src) || id === 'author' && bare(had) === bare(flat(cut(runs, /\s*\\and\s*/)[0].runs)))) d[id] = src;
  }
  return d;
}

type Marks = { b?: true; i?: true; u?: true; f?: FontTag; sw?: true; size?: TextSize };
const switched = (marks: Marks, name: string): Marks => {
  const m = { ...marks, ...SWITCH[name], ...(SWITCH[name].b || SWITCH[name].i || SWITCH[name].f ? { sw: true as const } : {}) };
  for (const k of Object.keys(m) as (keyof Marks)[]) if (m[k] === undefined) delete m[k];
  if (!m.b && !m.i && !m.f) delete m.sw;
  return m;
};
const SIZED = new RegExp(`\\\\(${SIZES.join('|')})(?![a-zA-Z])`);
/** the size a paragraph ends in: switched to outside a group, or in one that holds its \\par ({\\Large Homework 3\\par}) */
function endSize(s: string): TextSize | undefined {
  let size: TextSize | undefined;
  if (!SIZED.test(s)) return size;
  for (let i = 0; i < s.length;) {
    if (s[i] === '{') {
      const [inside, e] = group(s, i);
      if (/\\par\s*$/.test(inside) && !s.slice(e).trim()) return endSize(inside.replace(/\\par\s*$/, ''));
      i = e; continue;
    }
    const m = s[i] === '\\' ? /^\\(?:[a-zA-Z]+|[\s\S])/.exec(s.slice(i, i + 40)) : null, z = m && SIZED.exec(m[0])?.[1];
    if (z) size = z === 'normalsize' ? undefined : z as TextSize;
    i += m ? m[0].length : 1;
  }
  return size;
}

/** a formula without the spaces round it, a last \  left whole */
const formula = (m: string) => { const t = m.trim(); return /(?:^|[^\\])(?:\\\\)*\\$/.test(t) ? t + ' ' : t; };

function inline(s: string, macros: Macros, marks: Marks = {}, nested = false): Run[] {
  const out: Run[] = [];
  let text = '';
  const push = () => { if (text) out.push({ t: 'text', s: text, ...marks } as TextRun); text = ''; };
  const math = (m: string) => { push(); out.push({ t: 'math', latex: expand(formula(m), macros), ...(marks.size ? { size: marks.size } : {}) }); };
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
      // (any number of switches at its start, sizes among them: {\small\ttfamily …})
      let k = 0, mk: Marks = marks;
      for (let sw; (sw = /^\s*\\([a-zA-Z]+)(?![a-zA-Z])\s*/.exec(inside.slice(k))) && (SWITCH[sw[1]] || DROP.has(sw[1]) && !DROP_ARGS[sw[1]]);) { if (SWITCH[sw[1]]) mk = switched(mk, sw[1]); k += sw[0].length; }
      // (it leaves no room after its last letter, unless the paper asks for it: {\em words\/})
      if (mk.sw && /\\\/\s*$/.test(inside)) delete mk.sw;
      push();
      out.push(...inline(inside.slice(k), macros, mk, true));
      i = e; continue;
    }
    if (c === '\\') {
      const name = /^[a-zA-Z]+/.exec(s.slice(i + 1, i + 40))?.[0];
      if (!name) {
        const ch = s[i + 1];
        // \\ (and \\*, \\[2pt]): the line ends here
        if (ch === '\\') {
          i += 2; if (s[i] === '*') i++;
          const g = /^\s*\[([^\]]*)\]/.exec(s.slice(i, i + 40)), gap = g?.[1].trim();
          if (g) i += g[0].length;
          while (/\s/.test(s[i] ?? '')) i++;
          text = text.replace(/ +$/, '');
          if (gap) { push(); out.push({ t: 'text', s: BREAK, ...marks, gap }); } else text += BREAK;
          continue;
        }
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
      // \verb|…| (and \Verb, \lstinline): its characters as they are, in typewriter
      if (name === 'verb' || name === 'Verb' || name === 'lstinline' || name === 'mintinline') {
        if (s[j] === '*') j++;
        if (name === 'mintinline' && s[j] === '{') j = group(s, j)[1];
        const [, j2] = name === 'verb' ? [undefined, j] : optional(s, j); j = j2;
        const d = s[j], end = d === '{' ? group(s, j)[1] - 1 : s.indexOf(d, j + 1);
        if (d && end > j) { push(); out.push({ t: 'text', s: s.slice(j + 1, end), ...marks, f: 'tt' }); i = end + 1; continue; }
      }
      if (TEXT_MARKS[name]) {
        while (s[j] === ' ') j++;
        if (s[j] === '{') { const [inside, e] = group(s, j); push(); const m = TEXT_MARKS[name], mk: Marks = { ...marks, ...m }; if (m.b || m.i || m.f) delete mk.sw; out.push(...inline(inside, macros, mk, true)); i = e; continue; }
      }
      // \v{c}, \c c: the letter with its accent
      if (LETTER_ACCENTS[name] && name.length === 1) {
        let k = j; while (s[k] === ' ') k++;
        let letter = s[k];
        if (letter === '{') { const [g, e] = group(s, k); letter = g.trim(); k = e; } else k++;
        if (letter && /^\\?[a-zA-Z]$/.test(letter)) { text += (letter.replace('\\', '').replace(/^i$/, name === 'v' || name === 'u' ? 'ı' : 'i') + LETTER_ACCENTS[name]).normalize('NFC'); i = k; continue; }
      }
      if (TEXT_WORDS[name] !== undefined) { text += TEXT_WORDS[name]; i = j; while (/\s/.test(s[i] ?? '')) i++; continue; }
      // \hspace{1cm}, \hskip 1em, \enspace: that much room
      if (/^(?:hspace|hskip|enspace|enskip)$/.test(name)) {
        const star = s[j] === '*' ? '*' : ''; if (star) j++;
        let by = '0.5em';
        if (name === 'hspace') { while (s[j] === ' ') j++; [by, j] = s[j] === '{' ? group(s, j) : ['0pt', j]; }
        else if (name === 'hskip') { const l = /^\s*(-?[\d.]+\s*[a-z]{2})(?:\s*(?:plus|minus)\s*[\d.]+\s*[a-z]{2,5})*/.exec(s.slice(j, j + 60)); by = l?.[1] ?? '0pt'; j += l?.[0].length ?? 0; }
        if (/\\(?:fill|stretch)/.test(by)) text += FILL; else { push(); out.push({ t: 'text', s: QUAD, ...marks, gap: star + by.trim() }); }
        i = j; if (name !== 'hspace') while (/\s/.test(s[i] ?? '')) i++;
        continue;
      }
      // \today: the day it is set, a word the page fills in as it does a reference
      if (name === 'today') { push(); out.push({ t: 'ref', to: '\\today' }); i = j; while (/\s/.test(s[i] ?? '')) i++; continue; }
      // \rule[raise]{width}{height}
      if (name === 'rule') {
        const [up, a] = optional(s, j), at = (k: number) => { while (/\s/.test(s[k] ?? '')) k++; return s[k] === '{' ? group(s, k) : null; };
        const w = at(a), h = w && at(w[1]);
        if (w && h) { math(`\\rule${up !== undefined ? `[${up}]` : ''}{${w[0].trim()}}{${h[0].trim()}}`); i = h[1]; continue; }
      }
      if (/^(?:ref|eqref|autoref|cref|Cref|zcref|vref|Vref|labelcref|nameref)$/.test(name)) {
        if (s[j] === '*') j++;
        j = optional(s, j)[1];
        while (s[j] === ' ') j++;
        if (s[j] === '{') {
          const [inside, e] = group(s, j);
          // the page draws a reference to a theorem as "Theorem 2": the word written before \ref goes
          // (a plural word stays: Theorems \ref{a} and \ref{b} are two bare numbers after it)
          const word = name === 'ref' && REF_WORD.test(text) && !/(?:s|ies)[\s~]*$/.test(text);
          if (word) text = text.replace(REF_WORD, '');
          push();
          out.push({ t: 'ref', to: inside.trim(), ...(name === 'ref' && !word ? { bare: true as const } : {}) });
          i = e; continue;
        }
      }
      if (name === 'footnote' || name === 'thanks') {
        // \footnote[3]{…}: its words as runs of their own, set at the foot of the page
        const [, j2] = optional(s, j); j = j2;
        while (s[j] === ' ') j++;
        if (s[j] === '{') { const [inside, e] = group(s, j); push(); out.push({ t: 'note', runs: tidyRuns(inline(inside, macros, {})) }); i = e; continue; }
      }
      if (name === 'href' || name === 'url' || name === 'nolinkurl') {
        while (s[j] === ' ') j++;
        if (s[j] === '{') {
          const [url, e] = group(s, j);
          let k = e, words = url;
          if (name === 'href') { while (s[k] === ' ') k++; if (s[k] === '{') { const g = group(s, k); words = g[0]; k = g[1]; } }
          push();
          const href = url.trim().replace(/\\([%#_&])/g, '$1');
          // (a \url is set as written, in typewriter, as hyperref sets it)
          if (name !== 'href') { out.push({ t: 'text', s: href, ...marks, f: 'tt', ...(name === 'url' ? { href } : {}) }); i = k; continue; }
          for (const r of inline(words, macros, marks)) out.push(r.t === 'text' ? { ...r, href } : r);
          i = k; continue;
        }
      }
      if (/^(cite|citep|citet|citealp|citealt|citeauthor|citeyear|parencite|textcite|autocite|Cite|pageref)$/.test(name)) {
        // \cite[p.~3]{a,b}: the numbers the bibliography gives them, as LaTeX sets [1, 3, p. 3]
        const [note, j2] = optional(s, j); j = j2;
        while (s[j] === ' ') j++;
        if (s[j] === '{') {
          const [inside, e] = group(s, j);
          const nums = inside.split(',').map(k => CITES.get(k.trim()) ?? k.trim()).join(', ');
          text += name === 'pageref' ? `(${inside})` : `[${nums}${note ? ', ' + inline(note, macros).map(r => (r.t === 'text' ? r.s : '')).join('') : ''}]`;
          i = e; continue;
        }
      }
      // counters: \alph{enumii} before the first \item (0: nothing), \setcounter{section}{2}, \pagestyle{empty}
      if (/^(?:alph|Alph|arabic|roman|Roman|fnsymbol|setcounter|addtocounter|stepcounter|refstepcounter|pagestyle|thispagestyle)$/.test(name)) {
        let k = j;
        for (let a = 0; a < (/^(?:set|addto)counter$/.test(name) ? 2 : 1); a++) { while (s[k] === ' ') k++; if (s[k] === '{') k = group(s, k)[1]; }
        i = k; continue;
      }
      // (\qed by hand: amsthm's \hfill □)
      if (name === 'qed') { text = text.replace(/ +$/, '') + FILL; push(); out.push({ t: 'math', latex: '\\qedsymbol' }); i = j; continue; }
      if (name === 'newline') { text = text.replace(/ +$/, '') + BREAK; i = j; while (/\s/.test(s[i] ?? '')) i++; continue; }
      // a switch in the middle: the words after it, to the end of the group (or the paragraph) it stands in
      if (SWITCH[name]) { push(); marks = switched(marks, name); i = j; while (/\s/.test(s[i] ?? '')) i++; continue; }
      if (DROP.has(name)) {
        // and the {…} they take (\vspace*{\fill}), or the length or number after them (\vskip 1em, \penalty-100)
        let k = j; if (s[k] === '*') k++;
        if (!DROP_ARGS[name] && /^\[[^\]\n]*=/.test(s.slice(k))) k = optional(s, k)[1];
        for (let a = 0; a < (DROP_ARGS[name] ?? 0); a++) { while (/\s/.test(s[k] ?? '')) k++; if (s[k] === '[') k = optional(s, k)[1]; while (/\s/.test(s[k] ?? '')) k++; if (s[k] === '{') k = group(s, k)[1]; }
        if (/^(?:vskip|kern|penalty)$/.test(name)) k += /^\s*=?\s*-?[\d.]*\s*(?:\\[a-zA-Z]+|[a-z]{2})?(?:\s*(?:plus|minus)\s*-?[\d.]*\s*(?:\\[a-zA-Z]+|[a-z]{2}))*/.exec(s.slice(k))![0].length;
        if (/^(?:baselineskip|parindent|parskip)$/.test(name)) k += /^\s*=?\s*-?[\d.]*\s*(?:\\[a-zA-Z]+|[a-z]{2})?/.exec(s.slice(k))![0].length;
        i = DROP_ARGS[name] || /skip$|kern|penalty|indent/.test(name) || k > j + 1 ? k : j; continue;
      }
      const m = macros.get(name);
      if (m && !m.n && !/\\/.test(m.body)) { text += m.body; i = j; continue; }
      // one that programs TeX, used in words: maths for KaTeX's expander to read (with the groups after it)
      if (m && PROGRAM.test(m.body)) {
        let k = j;
        for (let a = 0; a < m.n; a++) { while (s[k] === ' ') k++; if (s[k] !== '{') break; k = group(s, k)[1]; }
        math(s.slice(i, k)); i = k; continue;
      }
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
      // \keywords{a \and b}: Keywords: a, b
      if (name === 'keywords' || name === 'subjclass') {
        let k = j; if (s[k] === '[') k = optional(s, k)[1]; while (s[k] === ' ') k++;
        if (s[k] === '{') { const [g, e] = group(s, k); push(); out.push({ t: 'text', s: name === 'keywords' ? 'Keywords: ' : 'Subject classification: ', i: true }, ...inline(g.replace(/\\and\b/g, ','), macros, marks, true)); i = e; continue; }
      }
      // lipsum's dummy text
      if (name === 'lipsum') { const [n, e] = optional(s, j); const [a, b] = (n ?? '1-7').split('-').map(Number); text += Array(Math.max(1, Math.min(7, (b || a) - a + 1))).fill(LOREM).join(' '); i = e; continue; }
      // anything else that takes a {…} (after its [options], when it has them): its text
      let k = j; if (s[k] === '[' && !m) k = optional(s, k)[1]; while (s[k] === ' ') k++;
      if (s[k] === '{') { const [inside, e] = group(s, k); push(); out.push(...inline(inside, macros, marks, true)); i = e; continue; }
      // a command nobody defines here (from a file or package that didn't come with the paste): it draws
      // nothing; the words go on
      i = j; if (s[i] === ' ' && /\S/.test(text.slice(-1))) i++; continue;
    }
    if (c === '~') { text += TIE; i++; continue; }
    if (c === '`' && s[i + 1] === '`') { text += '“'; i += 2; continue; }
    // a brace closing a group opened before a display ({\em … \[ … \]}): nothing to set
    if (c === '}') { i++; continue; }
        if (c === "'" && s[i + 1] === "'") { text += '”'; i += 2; continue; }
    if (c === '-' && s[i + 1] === '-') { const three = s[i + 2] === '-'; text += three ? '—' : '–'; i += three ? 3 : 2; continue; }
    // (after \  and \\ TeX passes over spaces; after ~ and \, it doesn't)
    if (/\s/.test(c)) { if (!/[ \n\u2005\u2028]$/.test(text) && (text || out.length || nested)) text += ' '; i++; while (/\s/.test(s[i] ?? '')) i++; continue; }
    text += c; i++;
  }
  push();
  // no space at the very ends of a paragraph (a group's own, \textbf{Note: }, are the words')
  const first = out[0], last = out[out.length - 1];
  if (!nested && first?.t === 'text') first.s = first.s.replace(/^[ \n]+/, '');
  if (!nested && last?.t === 'text') last.s = last.s.replace(/[ \n]+$/, '');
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
    const note = /&&\s*\\text\{((?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*)\}\s*$/.exec(r);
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
    // (a blank line ends any formula, as TeX's error would; the \[ in \\[2pt] is the end of a line and its space)
    const slashes = m[0][0] === '\\' ? /\\*$/.exec(s.slice(i, m.index))![0].length : 0;
    if (slashes % 2 === 0 && (!inMath || m[0].startsWith('\n'))) return m;
    BLOCK_START.lastIndex = m.index + 1;
  }
  return null;
}

/** what steers the page between two paragraphs: room (\bigskip, \vspace{1cm}, \vfill) or a new page */
const STEER = String.raw`\\(?:(?:(?:small|med|big)skip|(?:new|clear|cleardouble)page|vfill|pagebreak(?:\s*\[\d\])?|hrule(?:\s*(?:height|width|depth)\s*[\d.]+\s*[a-z]{2})*)(?![a-zA-Z])|(?:this)?pagestyle\s*\{[^{}]*\}|vspace\*?\s*\{[^{}]*\}|vskip\s*-?[\d.]+\s*[a-z]{2}(?:\s*(?:plus|minus)\s*[\d.]+\s*[a-z]{2})*)`;
const STEER_FIRST = new RegExp(`^\\s*(?:(${STEER})|\\\\(noindent|indent|par|leavevmode|maketitle|tableofcontents)(?![a-zA-Z@]))\\s*`);
const STEER_LAST = new RegExp(`\\s*(${STEER})\\s*$`);
/** what of it still waits for the block it stands above */
let above = '';
/** the first command, outside any {…}, that ends the paragraph it stands in */
function paraEnd(s: string): number {
  for (const m of s.matchAll(/\\(?:par|(?:new|clear|cleardouble)page|vfill|vskip|hrule)(?![a-zA-Z@])/g)) {
    const pre = s.slice(0, m.index).replace(/\\[\s\S]/g, '');
    if (!/\\$/.test(s.slice(0, m.index)) && pre.split('{').length === pre.split('}').length && pre.split('$').length % 2) return m.index;
  }
  return -1;
}

/** {\small … \par}: the paragraph ends inside the group, and the words after it begin another */
function endedGroups(s: string): string {
  const re = /(?:^|\s)(?=\{\s*\\[a-zA-Z])/g;
  while (re.exec(s)) {
    const at = re.lastIndex, [inside, e] = group(s, at);
    if (/\\par\s*$/.test(inside) && /^[ \t]*\n?[ \t]*[^\s}]/.test(s.slice(e, e + 200))) s = `${s.slice(0, e)}\n\n${s.slice(e)}`;
    re.lastIndex = at + 1;
  }
  return s;
}

/** {\small …} round several paragraphs (or a list) as \begin{small} … \end{small}, which is the same */
function sizedGroups(s: string): string {
  const re = new RegExp(`(?:^|\\n[ \\t]*\\n|\\\\end\\{[a-zA-Z]+\\*?\\})\\s*(?=\\{\\s*\\\\(${SIZES.join('|')})(?![a-zA-Z]))`, 'g');
  for (let m; (m = re.exec(s));) {
    const at = re.lastIndex, [inside, e] = group(s, at);
    if (!/\n[ \t]*\n\s*\S|\\begin\s*\{/.test(inside)) { re.lastIndex = Math.max(at + 1, m.index + 1); continue; }
    s = `${s.slice(0, at)}\\begin{${m[1]}}${inside.replace(SIZED, '')}\\end{${m[1]}}${s.slice(e)}`;
    re.lastIndex = at + 1;
  }
  return s;
}

/** (two centred environments, one right after the other, are not one) */
const centred = (b: Block | undefined) => b?.k === 'p' && !!b.center;
function blocks(s: string, ctx: { box?: string; list?: 'ul' | 'ol' | 'dl' | 'bib'; depth?: number; center?: true | 'left' | 'right'; size?: string; quote?: 'quote' | 'quotation'; apart?: true; /** inside an item of ctx.list (a quote, a centre in it) */ inItem?: true }, macros: Macros, out: Block[]) {
  // gap: a blank line since the last block; before: one stood before the \begin or \[ being read
  // on: an environment ended here and no blank line since (the words after it are not indented)
  // first: an item of this list has come (what follows it is in it); start: where this environment's blocks start
  let label: string | undefined, item = false, first = !!ctx.inItem, gap = false, before = false, on = false;
  const start = out.length;
  const add = (b: Block) => {
    // (\item right before a display, a table, a figure: an item with no words of its own)
    if (item && b.k !== 'p') para('');
    if (above) { b.above = above; above = ''; }
    if (ctx.quote) b.quote = ctx.quote;
    if (b.list) first = true; else if (ctx.list && first && b.k !== 'h' && b.k !== 'box') b.within = ctx.depth ?? 1;
    const prev = out[out.length - 1], begins = out.length === start && ctx.apart;
    if (begins || (b.k === 'math' ? before && !!prev && /^(?:p|math)$/.test(prev.k) : gap && b.k === 'p' && !b.list && !b.center && prev?.k === 'math')) b.apart = true;
    gap = false;
    out.push(b);
  };
  const para = (raw: string, ends = true) => {
    for (let cut = 0; cut >= 0;) {
      let flush = on, after = '';
      for (let m; (m = STEER_FIRST.exec(raw)); raw = raw.slice(m[0].length)) {
        if (m[1]) { above += (above && '\n') + m[1]; if (/page$/.test(m[1])) flush = false; }
        else if (m[2] === 'noindent') flush = true;
        else if (m[2] === 'par' || m[2] === 'indent') flush = false;
      }
      cut = paraEnd(raw);
      let line = cut < 0 ? raw : raw.slice(0, cut);
      for (let m; (m = STEER_LAST.exec(line)); line = line.slice(0, m.index)) after = m[1] + (after && '\n') + after;
      // (\begin{small}: each paragraph in it, those that end inside with their lines that far apart)
      words(ctx.size && line.trim() ? `{\\${ctx.size} ${line}${ends || cut >= 0 ? '\\par' : ''}}` : line, flush);
      if (after) above += (above && '\n') + after;
      if (line.trim()) on = false;
      raw = raw.slice(cut);
    }
  };
  const words = (raw: string, flush: boolean) => {
    const runs = inline(raw, macros);
    if (!runs.length && !item) return;
    // (\\ at the end of a paragraph leaves an empty line after it; at the end of centred lines it only ends the last)
    const last = runs[runs.length - 1];
    if (ctx.center && last?.t === 'text' && last.s.endsWith(BREAK)) { last.s = last.s.slice(0, -1); if (!last.s) runs.pop(); }
    const size = endSize(raw);
    add({ id: blockId(), k: 'p', runs, ...(size ? { size } : {}), ...(/\\qedhere(?![a-zA-Z])/.test(raw) ? { qed: true as const } : {}), ...(flush && !item && !ctx.center ? { flush: true as const } : {}), ...(ctx.box ? { box: ctx.box } : {}), ...(ctx.center && !ctx.list ? { center: ctx.center } : {}), ...(ctx.list && item ? { list: ctx.list, ...(label ? { label } : {}), ...((ctx.depth ?? 1) > 1 ? { depth: Math.min(4, ctx.depth!) as 2 | 3 | 4 } : {}) } : {}) });
    item = false; label = undefined;
  };
  const math = (list: { latex: string; rule: string; off?: true; label?: string; tag?: string }[], num?: { label?: string; tag?: string; each?: boolean }, long = false) => {
    if (!list.length) return;
    // align: each row numbered on its own (the first row's number on the block, the others' on their lines)
    if (num?.each && list.length > 1) {
      const [r0, ...rest] = list;
      add({ id: blockId(), k: 'math', latex: r0.latex, ...(r0.rule ? { rule: r0.rule } : {}), lines: rest, num: true, each: true, ...(r0.off ? { off: true as const } : {}), ...(r0.label ? { label: r0.label } : {}), ...(r0.tag ? { tag: r0.tag } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
      return;
    }
    list = list.map(({ latex, rule }) => ({ latex, rule }));
    add({ id: blockId(), k: 'math', latex: list[0].latex, ...(list[0].rule ? { rule: list[0].rule } : {}), lines: list.slice(1), ...(long ? { long: true as const } : {}), ...(ctx.box ? { box: ctx.box } : {}), ...(num ? { num: true as const, ...(num.label ? { label: num.label } : {}), ...(num.tag ? { tag: num.tag } : {}) } : {}) });
  };
  let i = 0;
  BLOCK_START.lastIndex = 0;
  while (i < s.length) {
    const m = nextStart(s, i);
    const at = m ? m.index : s.length;
    if (at > i) para(s.slice(i, at), at < s.length || !!(ctx.list || ctx.center || ctx.quote));
    if (!m) break;
    const tok = m[0];
    if (/^\n/.test(tok)) { gap = true; on = false; i = at + tok.length; continue; }
    before = gap; gap = false;
    const apart = before && /^(?:p|math)$/.test(out[out.length - 1]?.k ?? '') ? { apart: true as const } : { apart: undefined };
    on = false;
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
        math(/^multline/.test(env) && list.length > 1 ? [{ latex: list.map(r => r.latex).join(' '), rule: '' }] : list, starred ? undefined : { label: labelIn(inner), tag, each: /^(?:align|gather|flalign|alignat|eqnarray)$/.test(env) }, list.length < 2 ? /^(?:align|gather|flalign|eqnarray)/.test(env) : /\\begin\{split\}/.test(inner));
        i = after; continue;
      }
      if (/^(?:figure|marginfigure|wrapfigure|SCfigure|floatingfigure)\*?$/.test(env)) {
        const inner = s.slice(inner0, end);
        const g = /\\includegraphics\s*(\[[^\]]*\])?\s*\{([^}]*)\}/.exec(inner);
        // a figure drawn in TikZ (or pgfplots): its place on the page, its source kept to go out as it came
        const tz = /\\begin\{tikzpicture\}[\s\S]*?\\end\{tikzpicture\}|\\begin\{tikzcd\}[\s\S]*?\\end\{tikzcd\}|\\input\s*\{[^}]*\.(?:tikz|pgf|tex)\}/.exec(inner);
        if (!g && tz && !/^\\begin\{tikzcd\}/.test(tz[0])) {
          const c = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(inner), label = labelIn(inner);
          add({ id: blockId(), k: 'img', src: '', file: '', w: 0.6, ar: 0.5, caption: c ? inline(group(inner, c.index + c[0].length - 1)[0], macros) : [], tex: tz[0], ...(label ? { label } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
          i = after; continue;
        }
        if (g) {
          const w = /width\s*=\s*([\d.]*)\s*\\(?:textwidth|linewidth|columnwidth)/.exec(g[1] ?? '');
          const c = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(inner);
          const caption = c ? inline(group(inner, c.index + c[0].length - 1)[0], macros) : [];
          const label = labelIn(inner);
          const opts = g[1]?.slice(1, -1).trim();
          add({ id: blockId(), k: 'img', src: '', file: g[2].trim(), w: w ? Number(w[1] || 1) : 0.8, caption, ...(opts && !w ? { opts } : {}), ...(label ? { label } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
        }
        i = after; continue;
      }
      if (env === 'thebibliography') {
        // References, then each \bibitem[label]{key} an item of the list, as LaTeX sets it ([1] or [label])
        add({ id: blockId(), k: 'h', text: 'References', star: true, ...(ctx.box ? { box: ctx.box } : {}) });
        const inner = s.slice(inner0, end);
        const [widest, w1] = /^\s*\{/.test(inner) ? group(inner, inner.indexOf('{')) : ['9', 0];
        for (const it of inner.slice(w1).split(/\\bibitem\b/).slice(1)) {
          const [lab, e0] = optional(it, 0);
          let k = e0; while (it[k] === ' ') k++;
          const [key, e1] = it[k] === '{' ? group(it, k) : ['', k];
          add({ id: blockId(), k: 'p', runs: tidyRuns(inline(it.slice(e1).replace(/\\\\\s*$/, ''), macros)), list: 'bib', bib: { key: key.trim(), widest: widest.trim() }, ...(lab?.trim() ? { label: lab.trim() } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
        }
        i = after; continue;
      }
      // a list inside a list's item goes one deeper (its own labels and margin)
      if (LIST_ENVS[env]) {
        // (the item's own words before the inner list are its paragraph; enumitem's [label=…] is the list's)
        // (one that starts on the line of the label before it, a proof's head or an item's, ends as any
        // paragraph does: the words after it are indented)
        const last = out[out.length - 1], onLabel = item || last?.k === 'box';
        if (item) para('');
        blocks(s.slice(optional(s, inner0)[1], end), { ...ctx, inItem: undefined, list: LIST_ENVS[env], ...apart, depth: ctx.list ? (ctx.depth ?? 1) + 1 : 1 }, macros, out);
        i = after; on = !onLabel; continue;
      }
      // a table: kept as its source (the page draws it as an array, and it goes out as it came in)
      if (/^tabular\*?$/.test(env)) { math([{ latex: expand(s.slice(at, after), macros), rule: '' }]); i = after; continue; }
      // verbatim: its lines as they are, each a line of the box (kept raw before comments were taken out)
      if (/^(?:verbatim\*?|lstlisting|Verbatim|minted|BVerbatim|alltt)$/.test(env)) {
        const id = blockId(), raw = VERB[Number(/\x00(\d+)\x00/.exec(s.slice(inner0, end))?.[1] ?? -1)] ?? s.slice(inner0, end);
        add({ id, k: 'box', kind: 'verbatim', title: '', box: id, ...apart });
        for (const line of raw.replace(/^[ \t]*\n|\n[ \t]*$/g, '').split('\n')) add({ id: blockId(), k: 'p', runs: line ? [{ t: 'text', s: line }] : [], box: id });
        i = after; on = true; continue;
      }
      // a table float: its tabular, numbered Table 1 by its caption (above or below, as written)
      if (/^table\*?$/.test(env)) {
        const inner = s.slice(inner0, end), t = /\\begin\{tabular\*?\}/.exec(inner);
        const c = /\\caption\s*(?:\[[^\]]*\])?\s*\{/.exec(inner);
        if (t) {
          const te = inner.indexOf('\\end{tabular', t.index), close = inner.indexOf('}', te) + 1;
          const label = labelIn(inner);
          const cap = c ? inline(group(inner, c.index + c[0].length - 1)[0], macros) : null;
          add({ id: blockId(), k: 'math', latex: expand(inner.slice(t.index, close), macros), lines: [],
            ...(cap ? { cap, ...(c!.index > t.index ? { capBelow: true as const } : {}), ...(label ? { label } : {}) } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
        }
        i = after; continue;
      }
      // a TikZ picture on its own: its place, its source kept
      if (env === 'tikzpicture') { add({ id: blockId(), k: 'img', src: '', file: '', w: 0.5, ar: 0.5, caption: [], tex: s.slice(at, after), bare: true, ...(ctx.box ? { box: ctx.box } : {}) }); i = after; continue; }
      if (PLAIN_ENVS.test(env) || /^(figure|table|tikzpicture)\*?$/.test(env)) {
        if (!/^(figure|table|tikzpicture)/.test(env)) {
          if (item) para('');
          const inside = ctx.list && first ? { ...ctx, inItem: true as const } : ctx;
          blocks(s.slice(inner0, end), /^(?:center|flush)/.test(env) ? { ...inside, ...apart, ...(centred(out[out.length - 1]) ? { apart: true as const } : {}), center: env === 'center' ? true : env === 'flushleft' ? 'left' : 'right' } : SIZES.some(z => z === env) ? { ...inside, size: env } : /^quot/.test(env) ? { ...inside, ...apart, quote: env as 'quote' | 'quotation' } : inside, macros, out);
        }
        i = after; on = /^(?:center|flush|quot)/.test(env); continue;
      }
      // an environment that isn't a theorem (one the file never declares with \newtheorem and that has no
      // theorem's name): its insides, as they are (a list if it is one: compactitem, inparaenum)
      if (!isTheorem(env)) {
        if (env === 'comment') { i = after; continue; }
        const list = /enum|^(?:compact|aspara|inpara)?enumerate/.test(env) ? 'ol' as const : /item|list$/.test(env) ? 'ul' as const : /desc/.test(env) ? 'dl' as const : undefined;
        let k = inner0;
        // (its own arguments first: adjustbox's {max width=…}, a minipage's width)
        for (let a = 0; a < 3; a++) {
          let j = k; while (s[j] === ' ' || s[j] === '\t') j++;
          const [arg, e] = s[j] === '[' ? optional(s, j) : s[j] === '{' ? group(s, j) : [undefined, j];
          if (arg === undefined || !/=|\\(?:text|line|column)width|^\s*[\d.]+\s*(?:cm|mm|pt|em|in|ex)\s*$|^[tbcmlrhHp!]+$/.test(arg)) break;
          k = e;
        }
        // (one with a column spec and rows, \begin{ctab}{lll} a & b \\: a table)
        const spec = /^\s*\{([lcrpmbX|@{}\s\d.*]+)\}/.exec(s.slice(inner0, end));
        if (spec && !list && /&/.test(s.slice(inner0, end)) && /\\\\/.test(s.slice(inner0, end))) {
          math([{ latex: expand(`\\begin{tabular}{${spec[1]}}${s.slice(inner0 + spec[0].length, end)}\\end{tabular}`, macros), rule: '' }]);
          i = after; continue;
        }
        if (list) { if (item) para(''); blocks(s.slice(k, end), { ...ctx, inItem: undefined, ...apart, list, depth: ctx.list ? (ctx.depth ?? 1) + 1 : 1 }, macros, out); }
        else blocks(s.slice(k, end), ctx, macros, out);
        i = after; continue;
      }
      // a theorem-like environment: a box
      const [title, e2] = optional(s, inner0);
      const id = blockId();
      const lab = /^\s*\\label\s*\{([^}]*)\}/.exec(s.slice(e2, end))?.[1].trim();
      add({ id, k: 'box', kind: env, title: title ? inline(title, macros).map(r => (r.t === 'text' ? r.s : r.t === 'math' ? `$${r.latex}$` : '')).join('') : '', box: id, ...(lab ? { label: lab } : {}) });
      blocks(s.slice(e2, end), { box: id }, macros, out);
      i = after; on = env === 'abstract'; continue;
    }
    // \section{…} and friends
    const level: 1 | 2 | 3 = /^\\(?:section|chapter)/.test(tok) ? 1 : /^\\paragraph/.test(tok) ? 3 : 2;
    const [title, e] = group(s, at + tok.length - 1);
    // \section*{…} has no number; a \label right after it is what \ref{…} to it says
    const star = /\*\s*\{$/.test(tok), lab = /^\s*\\label\s*\{([^}]*)\}/.exec(s.slice(e));
    const runs = trimmed(inline(title, macros));
    add({ id: blockId(), k: 'h', text: flat(runs), ...(plain(runs) ? {} : { src: runs }), ...(level > 1 ? { level } : {}), ...(star ? { star: true as const } : {}), ...(lab ? { label: lab[1].trim() } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
    i = lab ? e + lab[0].length : e;
  }
}

/** a setting at the start of the body: \setlength{\parindent}{0pt}, \doublespacing, \pagestyle{fancy}, \lhead{…} */
const SET_UP = /^\s*\\(?:(?:setlength|addtolength)\s*\{?\s*\\(?:parindent|parskip)\s*\}?\s*\{[^{}]*\}|(?:parindent|parskip)\s*=?\s*[\d.]+\s*[a-z]{2}|(?:linespread|setstretch|pagestyle)\s*\{[^{}]*\}|(?:onehalf|double)spacing(?![a-zA-Z])|([lcr](?:head|foot)|fancy(?:head|foot|hf))\s*(?:\[[^\]]*\])?\s*\{)/;
/** definitions written in the body (\newcommand, \def, \newtheorem…): cut out, to go with the preamble
 *  (drawn as nothing, as TeX draws them, and written out there again) */
const DEF_CMD = /\\(?:(?:re|provide)?newcommand|(?:g|e|x)?def|let|DeclareMathOperator|DeclarePairedDelimiter|newtheorem|theoremstyle|(?:re)?newenvironment|numberwithin|newif|newcounter|newlength|makeatletter|makeatother)(?![a-zA-Z@])\*?/g;
export function takeDefs(body: string): [string, string[]] {
  let out = '', from = 0;
  const defs: string[] = [];
  DEF_CMD.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = DEF_CMD.exec(body));) {
    const cmd = m[0].replace(/^\\|\*$/g, '');
    let i = m.index + m[0].length;
    const sp = () => { while (/\s/.test(body[i] ?? '')) i++; };
    const grp = () => { sp(); if (body[i] === '{') i = group(body, i)[1]; };
    const opt = () => { sp(); if (body[i] === '[') i = optional(body, i)[1]; };
    const cs = () => { sp(); const t = /^\\(?:[a-zA-Z@]+|.)/.exec(body.slice(i, i + 80)); if (t) i += t[0].length; else grp(); };
    if (/^(?:makeat)/.test(cmd)) { /* nothing more */ }
    else if (cmd === 'let') { cs(); sp(); if (body[i] === '=') i++; cs(); }
    else if (/def$/.test(cmd)) { cs(); const k = body.indexOf('{', i); if (k < 0 || k - i > 60) continue; i = group(body, k)[1]; }
    else if (/newcommand$/.test(cmd)) { cs(); opt(); opt(); grp(); }
    else if (cmd === 'DeclareMathOperator' || cmd === 'newif' || cmd === 'newlength') { cs(); if (cmd === 'DeclareMathOperator') grp(); }
    else if (cmd === 'DeclarePairedDelimiter') { cs(); grp(); grp(); }
    else if (cmd === 'newtheorem') { grp(); opt(); grp(); opt(); }
    else if (/newenvironment$/.test(cmd)) { grp(); opt(); opt(); grp(); grp(); }
    else if (cmd === 'numberwithin') { grp(); grp(); }
    else if (cmd === 'newcounter') { grp(); opt(); }
    else grp();
    out += body.slice(from, m.index);
    defs.push(body.slice(m.index, i));
    from = i; DEF_CMD.lastIndex = i;
  }
  return [out + body.slice(from), defs];
}

/** \if…\fi in the body, decided as pdflatex decides them: \iffalse and a flag nobody set (\newif's are
 *  false) take the \else part; \iftrue, \ifpdf and a flag set true (\drafttrue) the first; one that tests
 *  (\ifx, \ifdefined…) its first part */
export function conditionals(body: string, pre = ''): string {
  const set = new Map<string, boolean>();
  for (const m of (pre + body).matchAll(/\\([a-zA-Z]+)(true|false)(?![a-zA-Z])/g)) if (new RegExp(`\\\\newif\\s*\\\\if${m[1]}(?![a-zA-Z])`).test(pre + body)) set.set(m[1], m[2] === 'true');
  const IF = /\\(if[a-zA-Z]*|else|fi|or)(?![a-zA-Z])/g;
  // (only those that stand outside definitions: the body has none left, takeDefs took them)
  const known = (name: string): boolean | 'test' | null => {
    if (name === 'iffalse') return false;
    if (name === 'iftrue' || name === 'ifpdf') return true;
    if (/^if(?:luatex|xetex|vtex|ptex|uptex|ltxcmds)$/.test(name)) return false;
    if (/^if(?:x|defined|csname|num|dim|odd|vmode|hmode|mmode|inner|cat|void|case|eof|incsname)$/.test(name) || name === 'if') return 'test';
    const flag = name.slice(2);
    return set.has(flag) ? set.get(flag)! : /^if/.test(name) && new RegExp(`\\\\newif\\s*\\\\${name}(?![a-zA-Z])`).test(pre + body) ? false : null;
  };
  let out = '', i = 0;
  const stack: { keep: boolean; was: boolean }[] = [];
  const live = () => stack.every(f => f.keep);
  IF.lastIndex = 0;
  for (let m: RegExpExecArray | null; (m = IF.exec(body));) {
    const w = m[1];
    if (w.startsWith('if')) {
      const k = known(w);
      if (k === null) { continue; }
      if (live()) out += body.slice(i, m.index);
      let e = m.index + m[0].length;
      // the test's tokens: \ifx\a\b, \ifdefined\a, \ifnum\a>0
      if (k === 'test') { const t = /^\s*(?:\\[a-zA-Z@]+|.)\s*(?:(?:\\[a-zA-Z@]+|[^\s\\])\s*)?/.exec(body.slice(e)); if (t && w !== 'ifdefined' && w !== 'ifcsname') e += t[0].length; else if (t) e += /^\s*(?:\\[a-zA-Z@]+|.)/.exec(body.slice(e))![0].length; }
      stack.push({ keep: k !== false, was: k !== false });
      i = e; IF.lastIndex = e;
    } else if (stack.length) {
      if (live()) out += body.slice(i, m.index);
      const top = stack[stack.length - 1];
      if (w === 'fi') stack.pop(); else top.keep = !top.was;
      i = m.index + m[0].length;
    }
  }
  return out + body.slice(i);
}

/** environments the file makes itself (\newenvironment{ctab}{\begin{center}\begin{tabular}}{\end{tabular}\end{center}}):
 *  each use written out as what it stands for, as TeX reads it */
export function ownEnvironments(body: string, defs: string): string {
  const envs = new Map<string, { n: number; opt?: string; begin: string; end: string }>();
  const re = /\\(?:re)?newenvironment\*?\s*\{([^}]+)\}\s*(?:\[(\d)\])?\s*(?:\[([^\]]*)\])?\s*\{/g;
  for (let m: RegExpExecArray | null; (m = re.exec(defs));) {
    const [begin, e1] = group(defs, re.lastIndex - 1);
    let k = e1; while (/\s/.test(defs[k] ?? '')) k++;
    if (defs[k] !== '{') continue;
    const [end] = group(defs, k);
    // (one that programs TeX or captures its body, a tcolorbox listing: left as an environment of its own)
    if (PROGRAM.test(begin + end) || /\\(?:tcb|lst|Verbatim|begingroup|numexpr|BODY|NewEnviron)/.test(begin + end)) continue;
    envs.set(m[1].trim(), { n: Number(m[2] ?? 0), ...(m[3] !== undefined ? { opt: m[3] } : {}), begin, end });
  }
  if (!envs.size) return body;
  let s = body;
  for (let round = 0; round < 3; round++) {
    let changed = false;
    s = s.replace(/\\(begin|end)\s*\{([^}]+)\}/g, (all, be: string, name: string, at: number) => {
      const e = envs.get(name.trim());
      if (!e) return all;
      changed = true;
      if (be === 'end') return e.end;
      // (its arguments are read after: marked here, put in below)
      return `\u0001${name.trim()}\u0001`;
    });
    // \begin{name}[opt]{a}{b}: the arguments into the begin code
    s = s.replace(/\u0001([^\u0001]+)\u0001/g, (_, name: string) => `\u0001${name}\u0002`);
    for (let at; (at = s.indexOf('\u0001')) >= 0;) {
      const close = s.indexOf('\u0002', at), name = s.slice(at + 1, close), e = envs.get(name)!;
      let j = close + 1;
      const args: string[] = [];
      if (e.opt !== undefined) { const [o, j2] = optional(s, j); args.push(o ?? e.opt); j = j2; }
      for (let a = args.length; a < e.n; a++) { while (/\s/.test(s[j] ?? '')) j++; if (s[j] === '{') { const [g, j2] = group(s, j); args.push(g); j = j2; } else args.push(''); }
      s = s.slice(0, at) + e.begin.replace(/#(\d)/g, (_, d) => args[Number(d) - 1] ?? '') + s.slice(j);
    }
    if (!changed) break;
  }
  return s;
}

/** the environments the file declares as theorems (\newtheorem{lem}{Lemma}, \declaretheorem, \spnewtheorem) */
let THEOREMS_HERE = new Set<string>();
export function theoremKinds(pre: string): Set<string> {
  return new Set([...pre.matchAll(/\\(?:newtheorem|spnewtheorem|declaretheorem|newmdtheoremenv|newtcbtheorem|newaliascnt)\*?\s*(?:\[[^\]]*\]\s*)?\{([^}]+)\}/g)].map(m => m[1].trim()));
}
/** a theorem's name, written by any paper: a box on the page */
const THEOREM_NAMES = /^(?:theorem|lemma|corollary|proposition|definition|example|examples|exercise|exercises|remark|remarks|note|claim|conjecture|fact|observation|problem|question|solution|answer|notation|assumption|assumptions|hypothesis|axiom|proof|abstract|case|property|criterion|construction|convention|warning|summary|conclusion|acknowledgement|acknowledgements|acks|thm|lem|cor|prop|defn|def|defi|dfn|ex|exa|eg|exer|rem|rmk|conj|obs|claimproof|proofsketch|sketch|principle|postulate|condition|quote|quotation|verse)$/;
const isTheorem = (env: string) => THEOREMS_HERE.has(env) || THEOREMS_HERE.has(env.replace(/\*$/, '')) || THEOREM_NAMES.test(env.replace(/\*$/, ''));

/** the insides of the file's verbatim environments, as written (a % there is not a comment) */
let VERB: string[] = [];

/** a .tex file (or a piece of one) as a page */
export function readLatex(src: string, name = 'Untitled'): Doc {
  VERB = []; above = '';
  src = src.replace(/(\\begin\{(verbatim\*?|lstlisting|Verbatim|minted|BVerbatim|alltt)\}(?:\[[^\]]*\])?(?:\{[^}]*\})?)([\s\S]*?)(\\end\{\2\})/g, (_, a: string, _e: string, body: string, z: string) => `${a}\x00${VERB.push(body) - 1}\x00${z}`);
  // (\begin{math}…\end{math} is \(…\))
  src = src.replace(/\\begin\{math\}/g, '\\(').replace(/\\end\{math\}/g, '\\)');
  const clean = uncomment(src.replace(/\r\n?/g, '\n'));
  const b = clean.indexOf('\\begin{document}');
  const preamble = b >= 0 ? src.replace(/\r\n?/g, '\n').slice(0, src.replace(/\r\n?/g, '\n').indexOf('\\begin{document}')).trimEnd() : undefined;
  let body = b >= 0 ? clean.slice(b + '\\begin{document}'.length) : clean;
  const e = body.lastIndexOf('\\end{document}');
  if (e >= 0) body = body.slice(0, e);
  // definitions written in the body go with the preamble; \if…\fi decided
  const [rest, bodyDefs] = takeDefs(body);
  body = ownEnvironments(conditionals(rest, b >= 0 ? clean.slice(0, b) : ''), (b >= 0 ? clean.slice(0, b) : '') + bodyDefs.join('\n'));
  THEOREMS_HERE = theoremKinds((b >= 0 ? clean.slice(0, b) : '') + bodyDefs.join('\n'));
  const macros = readMacros(clean);
  // the title page's commands written after \begin{document} (as many books do, before \maketitle) go
  // with the preamble: read from there, and written out there again
  let front = '';
  if (b >= 0) {
    // (and how its paragraphs and pages are set, said before anything is)
    for (let m; (m = SET_UP.exec(body));) {
      const e = m[1] ? group(body, m[0].length - 1)[1] : m[0].length;
      front += body.slice(0, e).trim() + '\n'; body = body.slice(e);
    }
    const stop = body.search(/\\maketitle\b|\\(?:sub)*section\*?\s*[[{]|\\chapter\b|\\begin\{abstract\}/);
    let head = stop < 0 ? '' : body.slice(0, stop);
    const FRONT = /\\(title|author|date|address|curraddr|email|urladdr|thanks|dedicatory|subjclass|keywords|translator|institute|affiliation|affil|orcid|authorrunning|titlerunning)\b\*?/g;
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
    if (from) body = cut + head.slice(from) + body.slice(stop);
  }
  front += bodyDefs.map(d => d + '\n').join('');
  const pre = (b >= 0 ? clean.slice(0, b) : '') + '\n' + front;
  const said = (id: FrontId) => flat(frontSource(pre, id)) || (fields(pre, id).length ? '' : undefined);
  const title = said('title') || name;
  // the author and date \maketitle sets, and the class and size the page is drawn in (article or amsart)
  const author = said('author'), date = said('date');
  const dc = /\\documentclass\s*(?:\[([^\]]*)\])?\s*\{\s*(article|amsart)\s*\}/.exec(b >= 0 ? clean.slice(0, b) : '');
  const size = dc?.[1]?.match(/\b(10|11|12)pt\b/)?.[1];
  const paper = dc ? { cls: dc[2] as 'article' | 'amsart', pt: (size ? +size : 10) as 10 | 11 | 12 } : undefined;
  CITES = new Map([...body.matchAll(/\\bibitem\s*(?:\[([^\]]*)\])?\s*\{([^}]*)\}/g)].map((m, n) => [m[2].trim(), m[1]?.trim() || String(n + 1)]));
  const out: Block[] = [];
  body = sizedGroups(endedGroups(body));
  // \appendix: the sections after it are lettered A, B, …
  const ax = /\\appendix\b/.exec(body);
  blocks(ax ? body.slice(0, ax.index) : body, {}, macros, out);
  if (ax) {
    const n = out.length;
    blocks(body.slice(ax.index + ax[0].length), {}, macros, out);
    const h = out.slice(n).find(b => b.k === 'h' && (b.level ?? 1) === 1);
    if (h && h.k === 'h') h.app = true;
  }
  // no \maketitle: no title over the text
  const untitled = b >= 0 && !/\\maketitle(?![a-zA-Z@])/.test(body);
  // (somewhere to write, always)
  if (!out.length || (untitled && !out.some(x => x.k === 'p' || x.k === 'h'))) out.push({ id: blockId(), k: 'p', runs: [] });
  return { v: 1, title, blocks: out, ...(preamble || front ? { preamble: front ? `${preamble ?? ""}\n${front.trimEnd()}`.trimStart() : preamble } : {}), ...(author !== undefined ? { author } : {}), ...(date !== undefined ? { date } : {}), ...(paper ? { paper } : {}), ...(untitled ? { untitled: true as const } : {}) };
}
