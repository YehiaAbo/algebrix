// A .tex file read into a page (doc/model.ts): sections, theorem-like environments as boxes,
// enumerate/itemize as lists, \[ \], $$, equation/align/eqnarray as maths blocks (one line per row,
// lined up at their =), $…$ and \(…\) as inline maths, \textbf/\emph as bold and italic. The
// preamble is kept as it is, so the file's own commands still work when the page goes back out as
// LaTeX; simple \newcommand macros are expanded in the maths so the page can draw them.
// Pure: no DOM (tests/latexin.test.ts).
import { Doc, Block, Run, TextRun, blockId, tidyRuns } from './model';

type Macros = Map<string, { n: number; body: string }>;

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
function userMacros(pre: string): Macros {
  const m: Macros = new Map();
  const re = /\\(?:re)?newcommand\*?\s*\{?\\([a-zA-Z]+)\}?\s*(?:\[(\d)\])?\s*\{/g;
  let x: RegExpExecArray | null;
  while ((x = re.exec(pre))) {
    const [body] = group(pre, re.lastIndex - 1);
    m.set(x[1], { n: Number(x[2] ?? 0), body });
  }
  const de = /\\def\\([a-zA-Z]+)\s*\{/g;
  while ((x = de.exec(pre))) { const [body] = group(pre, de.lastIndex - 1); m.set(x[1], { n: 0, body }); }
  return m;
}

function readMacros(pre: string): Macros {
  const m = userMacros(pre);
  // what MathQuill doesn't know, as what it means
  for (const [k, v] of Object.entries({ eqnarray: '', dfrac: '\\frac', tfrac: '\\frac', operatorname: '\\text', mathrm: '\\text', rm: '', displaystyle: '', textstyle: '', limits: '', nolimits: '', left: '', right: '', bigl: '', bigr: '', Bigl: '', Bigr: '', big: '', Big: '', bigg: '', Bigg: '' })) if (!m.has(k) && k !== 'eqnarray') m.set(k, { n: 0, body: v });
  return m;
}

/** a macro's uses in maths replaced by what it stands for (a few rounds, for macros using macros) */
export function expand(latex: string, macros: Macros): string {
  let s = latex;
  for (let round = 0; round < 4; round++) {
    let changed = false;
    s = s.replace(/\\([a-zA-Z]+)(?![a-zA-Z])/g, (all, name: string, at: number) => {
      const m = macros.get(name);
      if (!m || m.n) return all;
      changed = true;
      return m.body + (/^[a-zA-Z]/.test(s.slice(at + all.length)) && /\\[a-zA-Z]+$/.test(m.body) ? ' ' : '');
    });
    // macros with arguments: \foo{a}{b}
    for (const [name, m] of macros) {
      if (!m.n) continue;
      let at = s.indexOf(`\\${name}`);
      while (at >= 0 && !/[a-zA-Z]/.test(s[at + name.length + 1] ?? '')) {
        let j = at + name.length + 1;
        const args: string[] = [];
        for (let k = 0; k < m.n; k++) { while (s[j] === ' ') j++; if (s[j] !== '{') break; const [a, e] = group(s, j); args.push(a); j = e; }
        if (args.length < m.n) break;
        const body = m.body.replace(/#(\d)/g, (_, d) => args[Number(d) - 1] ?? '');
        s = s.slice(0, at) + body + s.slice(j);
        changed = true;
        at = s.indexOf(`\\${name}`, at + body.length);
      }
    }
    if (!changed) break;
  }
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

const MATH_ENVS = /^(equation|align|eqnarray|gather|multline|displaymath|flalign|alignat)\*?$/;
const LIST_ENVS: Record<string, 'ul' | 'ol'> = { itemize: 'ul', enumerate: 'ol', description: 'ul' };
const PLAIN_ENVS = /^(center|flushleft|flushright|minipage|quote|quotation|small|footnotesize|document)$/;
const DROP = new Set(['label', 'noindent', 'em', 'it', 'bf', 'medskip', 'bigskip', 'smallskip', 'newline', 'par', 'maketitle', 'centering', 'vspace', 'hspace', 'index', 'newpage', 'clearpage', 'tableofcontents', 'nonumber', 'notag', 'indent', 'hfill', 'vfill', 'linebreak', 'pagebreak', 'qed', 'qedhere']);
const TEXT_CHARS: Record<string, string> = { '%': '%', '&': '&', '$': '$', '#': '#', '_': '_', '{': '{', '}': '}', ',': ' ', ' ': ' ', '\\': ' ' };
const TEXT_WORDS: Record<string, string> = { ldots: '…', dots: '…', LaTeX: 'LaTeX', TeX: 'TeX', S: '§', textbackslash: '\\', quad: ' ', qquad: '  ' };

/** a paragraph's text as runs: words (bold, italic) and inline maths */
function inline(s: string, macros: Macros, marks: { b?: true; i?: true } = {}): Run[] {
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
      out.push(...inline(sw ? inside.slice(sw[0].length) : inside, macros, sw ? { ...marks, ...(sw[1].startsWith('b') ? { b: true as const } : { i: true as const }) } : marks));
      i = e; continue;
    }
    if (c === '\\') {
      const name = /^[a-zA-Z]+/.exec(s.slice(i + 1, i + 40))?.[0];
      if (!name) { const ch = s[i + 1]; text += TEXT_CHARS[ch] ?? ch ?? ''; i += 2; continue; }
      let j = i + 1 + name.length;
      if (name === 'textbf' || name === 'emph' || name === 'textit' || name === 'textsl' || name === 'underline') {
        while (s[j] === ' ') j++;
        if (s[j] === '{') { const [inside, e] = group(s, j); push(); out.push(...inline(inside, macros, { ...marks, ...(name === 'textbf' ? { b: true as const } : { i: true as const }) })); i = e; continue; }
      }
      if (TEXT_WORDS[name] !== undefined) { text += TEXT_WORDS[name]; i = j; while (s[i] === ' ' && name.length > 1) { i++; text += ' '; break; } continue; }
      if (name === 'ref' || name === 'eqref' || name === 'cite' || name === 'pageref') { while (s[j] === ' ') j++; if (s[j] === '{') { const [inside, e] = group(s, j); text += name === 'cite' ? `[${inside}]` : `(${inside})`; i = e; continue; } }
      if (DROP.has(name)) {
        // and the {…} they take
        let k = j; while (s[k] === ' ') k++;
        if ((name === 'label' || name === 'vspace' || name === 'hspace' || name === 'index') && s[k] === '{') j = group(s, k)[1];
        i = j; continue;
      }
      const m = macros.get(name);
      if (m && !m.n && !/\\/.test(m.body)) { text += m.body; i = j; continue; }
      // anything else that takes a {…}: its text
      let k = j; while (s[k] === ' ') k++;
      if (s[k] === '{') { const [inside, e] = group(s, k); push(); out.push(...inline(inside, macros, marks)); i = e; continue; }
      text += '\\' + name; i = j; continue;
    }
    if (c === '~') { text += ' '; i++; continue; }
    if (c === '`' && s[i + 1] === '`') { text += '“'; i += 2; continue; }
    if (c === "'" && s[i + 1] === "'") { text += '”'; i += 2; continue; }
    if (c === '-' && s[i + 1] === '-') { const three = s[i + 2] === '-'; text += three ? '—' : '–'; i += three ? 3 : 2; continue; }
    if (/\s/.test(c)) { if (!/\s$/.test(text) && (text || out.length)) text += ' '; i++; while (/\s/.test(s[i] ?? '')) i++; continue; }
    text += c; i++;
  }
  push();
  // no space at the very ends of a paragraph
  const first = out[0], last = out[out.length - 1];
  if (first?.t === 'text') first.s = first.s.replace(/^\s+/, '');
  if (last?.t === 'text') last.s = last.s.replace(/\s+$/, '');
  return tidyRuns(out);
}

/** rows of an aligned environment: & gone, the note after && (or a final \text{…}) as the line's note */
function rows(inner: string, macros: Macros): { latex: string; rule: string }[] {
  return inner.split(/\\\\(?:\[[^\]]*\])?/).map(r => r.replace(/\\(?:label|tag)\{[^}]*\}|\\nonumber|\\notag/g, '').trim()).filter(r => r.length).map(r => {
    let rule = '';
    const note = /&&\s*\\text\{([^{}]*)\}\s*$/.exec(r);
    if (note) { rule = note[1]; r = r.slice(0, note.index); }
    return { latex: expand(r.replace(/&/g, '').replace(/\s+/g, ' ').trim(), macros), rule };
  });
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

function blocks(s: string, ctx: { box?: string; list?: 'ul' | 'ol' }, macros: Macros, out: Block[]) {
  let label: string | undefined, item = false;
  const para = (raw: string) => {
    const runs = inline(raw, macros);
    if (!runs.length && !item) return;
    out.push({ id: blockId(), k: 'p', runs, ...(ctx.box ? { box: ctx.box } : {}), ...(ctx.list && item ? { list: ctx.list, ...(label ? { label } : {}) } : {}) });
    item = false; label = undefined;
  };
  const math = (list: { latex: string; rule: string }[]) => {
    if (!list.length) return;
    out.push({ id: blockId(), k: 'math', latex: list[0].latex, lines: list.slice(1), ...(ctx.box ? { box: ctx.box } : {}) });
  };
  let i = 0;
  BLOCK_START.lastIndex = 0;
  while (i < s.length) {
    BLOCK_START.lastIndex = i;
    const m = BLOCK_START.exec(s);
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
      if (MATH_ENVS.test(env)) { math(rows(s.slice(inner0, end), macros)); i = after; continue; }
      if (LIST_ENVS[env]) { blocks(s.slice(inner0, end), { ...ctx, list: LIST_ENVS[env] }, macros, out); i = after; continue; }
      if (PLAIN_ENVS.test(env) || /^(tabular|figure|table|tikzpicture)\*?$/.test(env)) { if (!/^(tabular|figure|table|tikzpicture)/.test(env)) blocks(s.slice(inner0, end), ctx, macros, out); i = after; continue; }
      // a theorem-like environment: a box
      const [title, e2] = optional(s, inner0);
      const id = blockId();
      out.push({ id, k: 'box', kind: env, title: title ? inline(title, macros).map(r => (r.t === 'text' ? r.s : `$${r.latex}$`)).join('') : '', box: id });
      blocks(s.slice(e2, end), { box: id }, macros, out);
      i = after; continue;
    }
    // \section{…} and friends
    const level: 1 | 2 = /^\\(?:section|chapter)/.test(tok) ? 1 : 2;
    const [title, e] = group(s, at + tok.length - 1);
    out.push({ id: blockId(), k: 'h', text: inline(title, macros).map(r => (r.t === 'text' ? r.s : r.latex)).join(''), ...(level === 2 ? { level } : {}), ...(ctx.box ? { box: ctx.box } : {}) });
    i = e;
  }
}

/** a .tex file (or a piece of one) as a page */
export function readLatex(src: string, name = 'Untitled'): Doc {
  const clean = uncomment(src.replace(/\r\n?/g, '\n'));
  const b = clean.indexOf('\\begin{document}');
  const preamble = b >= 0 ? src.replace(/\r\n?/g, '\n').slice(0, src.replace(/\r\n?/g, '\n').indexOf('\\begin{document}')).trimEnd() : undefined;
  let body = b >= 0 ? clean.slice(b + '\\begin{document}'.length) : clean;
  const e = body.lastIndexOf('\\end{document}');
  if (e >= 0) body = body.slice(0, e);
  const macros = readMacros(b >= 0 ? clean.slice(0, b) : clean);
  const t = /\\title\s*\{/.exec(b >= 0 ? clean.slice(0, b) : '');
  const title = t ? group(clean, t.index + t[0].length - 1)[0].replace(/\\\\/g, ' ').replace(/\s+/g, ' ').trim() : name;
  const out: Block[] = [];
  blocks(body, {}, macros, out);
  if (!out.length) out.push({ id: blockId(), k: 'p', runs: [] });
  return { v: 1, title, blocks: out, ...(preamble ? { preamble } : {}) };
}
