// The page: what a document is, as data. Pure (no DOM, no engine), so it is unit tested and the
// page's look and Algebrix can both change without touching it.
//
// A document is a flat list of blocks: paragraphs (runs of words, bold or italic, and inline maths),
// headings, maths blocks (a line you typed, plus the lines you kept from working on it in
// Algebrix, each with the move that made it), and box heads (Theorem, Definition, Example…). A
// block inside a box carries the box's id; a block in a list carries the list kind. Flat keeps the
// editor simple (one block after another) and maps straight onto LaTeX environments.
// Maths is stored as LaTeX, the one format both sides speak.

export interface TextRun { t: 'text'; s: string; b?: true; i?: true }
export interface MathRun { t: 'math'; latex: string }
export type Run = TextRun | MathRun;

/** a kept line of a derivation: the maths and the move that made it (or the note beside it) */
export interface Line { latex: string; rule: string }

interface Common {
  id: string;
  /** the box (its head's id) this block is inside */
  box?: string;
  /** a bulleted or numbered list item; label is a fixed label like (a) */
  list?: 'ul' | 'ol';
  label?: string;
}
export type PBlock = Common & { k: 'p'; runs: Run[] };
export type HBlock = Common & { k: 'h'; text: string; level?: 1 | 2 };
/** work: the equation on the stage these lines are tied to; from: the line it started from, as Algebrix wrote it */
export type MBlock = Common & { k: 'math'; latex: string; lines: Line[]; work?: string; from?: string };
/** the head of a box: Theorem (its title), Definition, Example, Exercise, Proof… */
export type BoxBlock = Common & { k: 'box'; kind: string; title: string };
export type Block = PBlock | HBlock | MBlock | BoxBlock;

export interface Doc { v: 1; title: string; blocks: Block[]; preamble?: string }

let n = 0;
export const blockId = () => `b${Date.now().toString(36)}${(n++).toString(36)}`;

export const newDoc = (): Doc => ({ v: 1, title: 'Untitled', blocks: [{ id: blockId(), k: 'p', runs: [] }] });

/** the boxes a page offers, in the order the menus list them, and the name each is shown with */
export const BOXES: { kind: string; name: string; numbered: boolean }[] = [
  { kind: 'theorem', name: 'Theorem', numbered: true },
  { kind: 'definition', name: 'Definition', numbered: true },
  { kind: 'lemma', name: 'Lemma', numbered: true },
  { kind: 'corollary', name: 'Corollary', numbered: true },
  { kind: 'example', name: 'Example', numbered: true },
  { kind: 'exercise', name: 'Exercise', numbered: true },
  { kind: 'remark', name: 'Remark', numbered: false },
  { kind: 'proof', name: 'Proof', numbered: false },
];
/** a box kind as it is shown: a known one by its name, any other (exer, ex) as it reads */
export const boxName = (kind: string) => BOXES.find(b => b.kind === kind)?.name ?? ({ ex: 'Example', exer: 'Exercise', thm: 'Theorem', defn: 'Definition', def: 'Definition', lem: 'Lemma', cor: 'Corollary', prop: 'Proposition', proposition: 'Proposition' } as Record<string, string>)[kind] ?? kind.charAt(0).toUpperCase() + kind.slice(1);
export const boxNumbered = (kind: string) => kind !== 'proof' && kind !== 'remark';

/** a document read back from storage; anything unreadable is a fresh one */
export function readDoc(json: string | null): Doc {
  if (!json) return newDoc();
  try {
    const d = JSON.parse(json);
    if (d?.v !== 1 || !Array.isArray(d.blocks) || !d.blocks.length) return newDoc();
    return d as Doc;
  } catch { return newDoc(); }
}

/** neighbouring text runs with the same marks joined, empty ones dropped */
export function tidyRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (r.t === 'text' && !r.s) continue;
    const last = out[out.length - 1];
    if (r.t === 'text' && last?.t === 'text' && !!last.b === !!r.b && !!last.i === !!r.i) last.s += r.s;
    else out.push({ ...r });
  }
  return out;
}

/* ---------- LaTeX out ---------- */

const TEXT_ESC: Record<string, string> = { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '$': '\\$', '&': '\\&', '%': '\\%', '#': '\\#', '_': '\\_', '^': '\\^{}', '~': '\\~{}' };
// what a move's name may hold that plain LaTeX text can't take (pdflatex stops at −): as maths
const TEXT_MATH: Record<string, string> = { '−': '-', '·': '$\\cdot$', '×': '$\\times$', '÷': '$\\div$', '±': '$\\pm$', '≠': '$\\neq$', '≤': '$\\le$', '≥': '$\\ge$', '→': '$\\to$', '∞': '$\\infty$', '√': '$\\surd$', '∫': '$\\int$', 'Σ': '$\\Sigma$', '∏': '$\\prod$', '∂': '$\\partial$', '∇': '$\\nabla$', 'π': '$\\pi$', 'θ': '$\\theta$', 'α': '$\\alpha$', 'β': '$\\beta$', 'λ': '$\\lambda$', '′': "'", '⋯': '$\\cdots$', '…': '\\dots{}', '⁻¹': '$^{-1}$', '²': '$^2$', '³': '$^3$', 'ⁿ': '$^n$', '₀': '$_0$', '₁': '$_1$', '₂': '$_2$', '⇔': '$\\Leftrightarrow$', '⇒': '$\\Rightarrow$' };
export const texText = (s: string) => s.replace(/[\\{}$&%#_^~]/g, c => TEXT_ESC[c]).replace(/⁻¹|[−·×÷±≠≤≥→∞√∫Σ∏∂∇πθαβλ′⋯…²³ⁿ₀₁₂⇔⇒]/g, c => TEXT_MATH[c]);

/** the first = (or ≤ ≥ < >) not inside braces: where a line of a derivation lines up */
export function relAt(latex: string): number {
  let depth = 0;
  for (let i = 0; i < latex.length; i++) {
    const c = latex[i];
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (depth === 0) {
      if (c === '=' || c === '<' || c === '>') return i;
      if (c === '\\' && /^\\(?:le|ge|leq|geq|ne|neq)(?![a-zA-Z])/.test(latex.slice(i))) return i;
    }
  }
  return -1;
}

/** the side before the relation, when there is one: what a line of a derivation may leave out */
export function lhsOf(latex: string): string {
  const at = relAt(latex);
  return at > 0 ? latex.slice(0, at).trim() : '';
}

/** the rows of a derivation as a book sets them: a row whose left side is the row above's says only
 *  "= the rest", lined up under the = above it */
export function bareRows(rows: string[]): boolean[] {
  return rows.map((r, i) => i > 0 && !!lhsOf(r) && lhsOf(r) === lhsOf(rows[i - 1]));
}

/** one line of an align*: lined up at its relation, the move that made it on the right */
function alignLine(latex: string, rule?: string, bare = false): string {
  const at = relAt(latex);
  const lhs = bare || at < 0 ? '' : latex.slice(0, at).trim();
  const body = at < 0 ? `&${latex}` : `${lhs ? lhs + ' ' : ''}&${latex.slice(at)}`;
  return rule ? `${body} && \\text{${texText(rule)}}` : body;
}

export function runsLatex(runs: Run[]): string {
  return runs.map(r => {
    if (r.t === 'math') return `$${r.latex}$`;
    let s = texText(r.s);
    if (r.i) s = `\\emph{${s}}`;
    if (r.b) s = `\\textbf{${s}}`;
    return s;
  }).join('');
}

export function blockLatex(b: Block): string {
  if (b.k === 'h') return `\\${b.level === 2 ? 'subsection' : 'section'}*{${texText(b.text)}}`;
  if (b.k === 'p') return runsLatex(b.runs);
  if (b.k === 'box') return '';
  if (!b.lines.length) return `\\[\n  ${b.latex}\n\\]`;
  const all = [b.latex, ...b.lines.map(l => l.latex)], bare = bareRows(all);
  const rows = [alignLine(b.latex), ...b.lines.map((l, i) => alignLine(l.latex, l.rule, bare[i + 1]))];
  return `\\begin{align*}\n  ${rows.join(' \\\\\n  ')}\n\\end{align*}`;
}

/** the body: blocks in order, boxes as environments, runs of list items as itemize/enumerate */
export function bodyLatex(blocks: Block[]): string {
  const out: string[] = [];
  let box: { id: string; kind: string } | null = null, list: 'ul' | 'ol' | null = null;
  const endList = () => { if (list) out.push(`\\end{${list === 'ol' ? 'enumerate' : 'itemize'}}`); list = null; };
  const endBox = () => { endList(); if (box) out.push(`\\end{${box.kind}}`); box = null; };
  for (const b of blocks) {
    if (box && b.box !== box.id) endBox();
    if (b.k === 'box') {
      endBox();
      box = { id: b.id, kind: b.kind };
      out.push(`\\begin{${b.kind}}${b.title.trim() ? `[${texText(b.title.trim())}]` : ''}`);
      continue;
    }
    if (list && b.list !== list) endList();
    const body = blockLatex(b);
    if (b.list) {
      if (!list) { list = b.list; out.push(`\\begin{${list === 'ol' ? 'enumerate' : 'itemize'}}`); }
      out.push(`\\item${b.label ? `[${b.label}]` : ''} ${body}`);
      continue;
    }
    if (body.trim()) out.push(body);
  }
  endBox();
  return out.join('\n\n').replace(/\n\n(\\item|\\end\{(?:enumerate|itemize)\})/g, '\n$1').replace(/(\\begin\{(?:enumerate|itemize)\})\n\n/g, '$1\n');
}

/** a research paper as LaTeX sets one: amsart at 11pt on letter paper, 1in margins (what the page draws) */
export const DEFAULT_PREAMBLE = `\\documentclass[11pt]{amsart}
\\usepackage{amsmath, amssymb, amsthm}
\\usepackage[letterpaper, margin=1in]{geometry}
\\newtheorem{theorem}{Theorem}
\\newtheorem{lemma}[theorem]{Lemma}
\\newtheorem{corollary}[theorem]{Corollary}
\\theoremstyle{definition}
\\newtheorem{definition}[theorem]{Definition}
\\newtheorem{example}[theorem]{Example}
\\newtheorem{exercise}[theorem]{Exercise}
\\theoremstyle{remark}
\\newtheorem*{remark}{Remark}`;

/** the whole document as a .tex file that compiles as it is (Overleaf, pdflatex); a page opened from
 *  a .tex keeps that file's preamble, so its own commands and theorem styles still work */
export function docLatex(d: Doc, body: (tex: string) => string = s => s): string {
  const pre = d.preamble ?? `${DEFAULT_PREAMBLE}\n\\title{${texText(d.title)}}\n\\date{}`;
  return `${pre}

\\begin{document}
${d.preamble ? '' : '\\maketitle\n'}
${body(bodyLatex(d.blocks))}

\\end{document}
`;
}
