// The LaTeX view: the page's source in an editor that reads like one. A textarea does the typing (its
// caret, selection, undo, IME, copy and paste are the browser's own); under it, the same text, line for
// line and wrapped the same way, drawn in colour: commands, maths, environments, comments, braces. Line
// numbers in a gutter, the caret's line lit, its bracket's partner marked, and any command the document
// never defines underlined (in maths: what KaTeX can't draw from it; in words: what draws nothing).
// Only the lines a key changed are coloured again, so a 600-page book types as fast as a page.
import katex from 'katex';
import { MACROS, docMacroNames } from './tex/render';
import { textKnown } from './latexin';

/** what a line starts in: maths (and which close ends it), a verbatim environment, or words */
interface State { math: string; verb: string }
const WORDS: State = { math: '', verb: '' };
const same = (a: State, b: State) => a.math === b.math && a.verb === b.verb;

const MATH_ENV = /^(?:equation|align|alignat|gather|multline|eqnarray|displaymath|flalign|math|dmath)\*?$/;
const VERB_ENV = /^(?:verbatim\*?|lstlisting|Verbatim|minted|BVerbatim|alltt|comment)$/;
const HEADS = /^(?:part|chapter|section|subsection|subsubsection|paragraph|subparagraph)$/;
const esc = (s: string) => s.replace(/[&<>]/g, c => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));

/** whether KaTeX knows a command (the document's macros and the page's own included), asked once each */
const mathKnows = new Map<string, boolean>();
function knownInMath(name: string): boolean {
  const key = name + '|' + docMacroNames().size;
  let k = mathKnows.get(key);
  if (k === undefined) {
    if (docMacroNames().has('\\' + name) || MACROS['\\' + name] !== undefined) k = true;
    else {
      try { katex.renderToString(`\\${name}{x}{x}{x}`, { throwOnError: true, strict: 'ignore', macros: { ...MACROS } }); k = true; }
      catch (e) { k = !/Undefined control sequence/.test((e as Error).message); }
    }
    mathKnows.set(key, k);
  }
  return k;
}

/** one line in colour, from the state it starts in; the state it ends in */
export function colour(line: string, st: State): [string, State] {
  let out = '', math = st.math, verb = st.verb, i = 0, plain = '';
  const flush = () => { if (plain) { out += math ? `<span class="cm">${esc(plain)}</span>` : esc(plain); plain = ''; } };
  const span = (cls: string, s: string, title = '') => { flush(); out += `<span class="${cls}"${title ? ` title="${esc(title)}"` : ''}>${esc(s)}</span>`; };
  const at = (k: number, s: string) => line.startsWith(s, k);
  while (i < line.length) {
    // a verbatim environment: its lines as they are, until its \end
    if (verb) {
      const e = line.indexOf(`\\end{${verb}}`, i);
      if (e < 0) { span('cv', line.slice(i)); i = line.length; break; }
      span('cv', line.slice(i, e)); i = e; verb = ''; continue;
    }
    const c = line[i];
    if (c === '%' ) { span('cc', line.slice(i)); i = line.length; break; }
    if (c === '\\') {
      const m = /^\\(?:[a-zA-Z@]+|.)/.exec(line.slice(i, i + 64));
      const cs = m ? m[0] : '\\';
      const name = cs.slice(1);
      // maths opens and closes: \( \) \[ \]
      if (!math && (cs === '\\(' || cs === '\\[')) { span('cm ck', cs); math = cs === '\\(' ? '\\)' : '\\]'; i += 2; continue; }
      if (math && cs === math) { span('cm ck', cs); math = ''; i += 2; continue; }
      // \begin{env} and \end{env}: the name in its own colour; maths and verbatim environments switch
      if ((name === 'begin' || name === 'end') && line[i + cs.length] === '{') {
        const close = line.indexOf('}', i + cs.length);
        const env = close < 0 ? line.slice(i + cs.length + 1) : line.slice(i + cs.length + 1, close);
        span(math ? 'cm ck' : 'ck', cs); span('cb', '{'); span('ce', env); if (close >= 0) span('cb', '}');
        i = close < 0 ? line.length : close + 1;
        if (name === 'begin' && VERB_ENV.test(env)) verb = env;
        else if (name === 'begin' && MATH_ENV.test(env) && !math) math = `env:${env}`;
        else if (name === 'end' && math === `env:${env}`) math = '';
        continue;
      }
      // \verb|…|: as written
      if (name === 'verb' || name === 'lstinline') {
        const d = line[i + cs.length + (line[i + cs.length] === '*' ? 1 : 0)];
        const e = d ? line.indexOf(d, i + cs.length + 2) : -1;
        if (e > 0) { span('ck', cs); span('cv', line.slice(i + cs.length, e + 1)); i = e + 1; continue; }
      }
      const word = /^[a-zA-Z@]+$/.test(name);
      const known = !word || (math ? knownInMath(name) : textKnown(name) || knownInMath(name));
      const cls = (math ? 'cm ' : '') + (HEADS.test(name) ? 'ck ch' : name === '\\' ? 'ca' : 'ck') + (known ? '' : ' cu');
      span(cls, cs, known ? '' : math ? `\\${name} is not defined in this document: the page draws its name` : `\\${name} is not defined in this document: the page draws nothing for it`);
      i += cs.length; continue;
    }
    if (c === '$') {
      const two = at(i, '$$');
      if (!math) { span('cm ck', two ? '$$' : '$'); math = two ? '$$' : '$'; i += two ? 2 : 1; continue; }
      if (math === '$$' && two) { span('cm ck', '$$'); math = ''; i += 2; continue; }
      if (math === '$') { span('cm ck', '$'); math = ''; i++; continue; }
    }
    if (c === '{' || c === '}') { span(math ? 'cm cb' : 'cb', c); i++; continue; }
    if (c === '&') { span('ca', c); i++; continue; }
    plain += c; i++;
  }
  flush();
  return [out, { math, verb }];
}

/** the bracket that pairs with the one at k in the text (or -1) */
function partner(t: string, k: number): number {
  const c = t[k], open = '{[(', close = '}])';
  const o = open.indexOf(c), cl = close.indexOf(c);
  if (o < 0 && cl < 0) return -1;
  if (t[k - 1] === '\\') return -1;
  const dir = o >= 0 ? 1 : -1, me = c, other = o >= 0 ? close[o] : open[cl];
  let depth = 0;
  for (let j = k, n = 0; j >= 0 && j < t.length && n < 20000; j += dir, n++) {
    if (t[j - 1] === '\\') continue;
    if (t[j] === me) depth++;
    else if (t[j] === other && --depth === 0) return j;
  }
  return -1;
}

export class CodeView {
  readonly wrap: HTMLElement;
  readonly area: HTMLTextAreaElement;
  private lines: HTMLElement;
  private text: string[] = [];
  private states: State[] = [];
  private cur = -1;
  private marks: number[] = [];

  constructor(area: HTMLTextAreaElement) {
    this.area = area;
    this.wrap = document.createElement('div');
    this.wrap.className = 'code-wrap';
    const inner = document.createElement('div');
    inner.className = 'code-in';
    this.lines = document.createElement('div');
    this.lines.className = 'code-lines';
    this.lines.setAttribute('aria-hidden', 'true');
    this.wrap.hidden = area.hidden;
    area.replaceWith(this.wrap);
    inner.append(this.lines, area);
    this.wrap.append(inner);
    area.addEventListener('input', () => this.sync());
    const caret = () => requestAnimationFrame(() => this.caret());
    area.addEventListener('keyup', caret);
    area.addEventListener('mouseup', caret);
    area.addEventListener('focus', caret);
    document.addEventListener('selectionchange', () => { if (document.activeElement === area) caret(); });
    area.addEventListener('keydown', e => this.key(e));
  }

  /** set at least once (the lines drawn) */
  get ready(): boolean { return this.lines.childElementCount > 0; }
  get hidden(): boolean { return !!this.wrap.hidden; }
  set hidden(h: boolean) { this.wrap.hidden = h; this.area.hidden = h; }

  /** the whole text set anew (a switch to the LaTeX view) */
  set(value: string) {
    if (this.area.value !== value) this.area.value = value;
    this.text = value.split('\n');
    this.states = [];
    let st = WORDS, html = '';
    this.text.forEach((l, k) => {
      this.states.push(st);
      const [h, next] = colour(l, st);
      html += this.lineHtml(k, h);
      st = next;
    });
    this.lines.innerHTML = html;
    this.cur = -1; this.marks = [];
  }

  private lineHtml(k: number, h: string) { return `<div class="cl"><span class="cn">${k + 1}</span>${h || '​'}</div>`; }

  /** after a key: the lines that changed coloured again, and those after them until a line starts as before */
  private sync() {
    const now = this.area.value.split('\n'), was = this.text;
    let a = 0;
    while (a < now.length && a < was.length && now[a] === was[a]) a++;
    let zb = 0;
    while (zb < now.length - a && zb < was.length - a && now[now.length - 1 - zb] === was[was.length - 1 - zb]) zb++;
    const oldEnd = was.length - zb, newEnd = now.length - zb;
    // the changed lines' elements replaced
    const kids = this.lines.children;
    const before = kids[oldEnd] ?? null;
    for (let k = oldEnd - 1; k >= a; k--) kids[k].remove();
    let st = this.states[a] ?? WORDS;
    const states: State[] = [], frag = document.createDocumentFragment();
    for (let k = a; k < newEnd; k++) {
      states.push(st);
      const [h, next] = colour(now[k], st);
      const d = document.createElement('div');
      d.className = 'cl';
      d.innerHTML = `<span class="cn"></span>${h || '​'}`;
      frag.append(d);
      st = next;
    }
    this.lines.insertBefore(frag, before);
    this.states.splice(a, oldEnd - a, ...states);
    this.text = now;
    // the lines after: coloured again only while the state they start in changed (a $ opened or closed)
    for (let k = newEnd; k < now.length; k++) {
      if (same(this.states[k], st)) break;
      this.states[k] = st;
      const [h, next] = colour(now[k], st);
      (kids[k] as HTMLElement).innerHTML = `<span class="cn">${k + 1}</span>${h || '​'}`;
      st = next;
    }
    // the numbers from the first changed line on (only when lines came or went)
    if (newEnd - a !== oldEnd - a) for (let k = a; k < now.length; k++) (kids[k].firstChild as HTMLElement).textContent = String(k + 1);
    else for (let k = a; k < newEnd; k++) (kids[k].firstChild as HTMLElement).textContent = String(k + 1);
    this.cur = -1; this.marks = [];
    this.caret();
  }

  /** the line the caret is on lit, and the bracket next to it with its partner marked */
  private caret() {
    const t = this.area.value, at = this.area.selectionStart;
    const line = t.slice(0, at).split('\n').length - 1;
    const kids = this.lines.children;
    if (line !== this.cur) {
      kids[this.cur]?.classList.remove('cur');
      kids[line]?.classList.add('cur');
      this.cur = line;
    }
    // brackets: the one before the caret, or after it
    for (const m of this.marks) kids[m]?.querySelectorAll('.cpair').forEach(e => e.replaceWith(document.createTextNode(e.textContent ?? '')));
    this.marks = [];
    if (this.area.selectionEnd !== at) return;
    let k = /[{}[\]()]/.test(t[at - 1] ?? '') ? at - 1 : /[{}[\]()]/.test(t[at] ?? '') ? at : -1;
    const p = k >= 0 ? partner(t, k) : -1;
    if (p < 0) return;
    for (const pos of [k, p]) this.markAt(pos);
  }

  /** a mark round the character at text position pos (in its line's coloured spans) */
  private markAt(pos: number) {
    const t = this.area.value;
    const line = t.slice(0, pos).split('\n').length - 1, col = pos - (t.lastIndexOf('\n', pos - 1) + 1);
    const el = this.lines.children[line] as HTMLElement | undefined;
    if (!el) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n = 0;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      if (node.parentElement?.classList.contains('cn')) continue;
      const len = node.data === '​' ? 0 : node.data.length;
      if (col < n + len) {
        const off = col - n, mid = node.splitText(off);
        mid.splitText(1);
        const s = document.createElement('span');
        s.className = 'cpair';
        mid.replaceWith(s);
        s.append(mid);
        this.marks.push(line);
        return;
      }
      n += len;
    }
  }

  /** Tab indents (two spaces), as editors do; the rest is the textarea's */
  private key(e: KeyboardEvent) {
    if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      document.execCommand('insertText', false, '  ');
    }
  }

  /** the caret put on a line (counted from 0), that line in view */
  goLine(line: number, col = 0) {
    const t = this.area.value.split('\n');
    let at = 0;
    for (let k = 0; k < Math.min(line, t.length); k++) at += t[k].length + 1;
    at += Math.min(col, t[line]?.length ?? 0);
    this.area.focus({ preventScroll: true });
    this.area.setSelectionRange(at, at);
    const el = this.lines.children[line] as HTMLElement | undefined;
    if (el) this.wrap.scrollTop = Math.max(0, el.offsetTop - this.wrap.clientHeight / 3);
    this.caret();
  }

  /** the line the caret is on (from 0) */
  caretLine(): number { return this.area.value.slice(0, this.area.selectionStart).split('\n').length - 1; }
}
