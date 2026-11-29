// The page: what a document is, as data. Pure (no DOM, no engine), so it is unit tested and the
// page's look and Algebrix can both change without touching it.
//
// A document is a list of blocks. Text blocks hold runs of words and inline maths; a maths block is
// a displayed line of maths you typed, plus the lines you kept from working on it in Algebrix
// (each with the move that made it). Maths is stored as LaTeX, the one format both sides speak.

export interface TextRun { t: 'text'; s: string }
export interface MathRun { t: 'math'; latex: string }
export type Run = TextRun | MathRun;

/** a kept line of a derivation: the maths and the move that made it */
export interface Line { latex: string; rule: string }

export type Block =
  | { id: string; k: 'p'; runs: Run[] }
  | { id: string; k: 'h'; text: string }
  | { id: string; k: 'math'; latex: string; lines: Line[]; work?: string };

export interface Doc { v: 1; title: string; blocks: Block[] }

let n = 0;
export const blockId = () => `b${Date.now().toString(36)}${(n++).toString(36)}`;

export const newDoc = (): Doc => ({ v: 1, title: 'Untitled', blocks: [{ id: blockId(), k: 'p', runs: [] }] });

/** a document read back from storage; anything unreadable is a fresh one */
export function readDoc(json: string | null): Doc {
  if (!json) return newDoc();
  try {
    const d = JSON.parse(json);
    if (d?.v !== 1 || !Array.isArray(d.blocks) || !d.blocks.length) return newDoc();
    return d as Doc;
  } catch { return newDoc(); }
}

/** neighbouring text runs joined, empty ones dropped */
export function tidyRuns(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of runs) {
    if (r.t === 'text' && !r.s) continue;
    const last = out[out.length - 1];
    if (r.t === 'text' && last?.t === 'text') last.s += r.s;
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

/** one line of an align*: lined up at its relation, the move that made it on the right */
function alignLine(latex: string, rule?: string): string {
  const at = relAt(latex);
  const body = at < 0 ? `&${latex}` : `${latex.slice(0, at).trim()} &${latex.slice(at)}`;
  return rule ? `${body} && \\text{${texText(rule)}}` : body;
}

export function blockLatex(b: Block): string {
  if (b.k === 'h') return `\\section*{${texText(b.text)}}`;
  if (b.k === 'p') return b.runs.map(r => (r.t === 'text' ? texText(r.s) : `$${r.latex}$`)).join('');
  if (!b.lines.length) return `\\[\n  ${b.latex}\n\\]`;
  const rows = [alignLine(b.latex), ...b.lines.map(l => alignLine(l.latex, l.rule))];
  return `\\begin{align*}\n  ${rows.join(' \\\\\n  ')}\n\\end{align*}`;
}

/** the whole document as a .tex file that compiles as it is (Overleaf, pdflatex) */
export function docLatex(d: Doc): string {
  const body = d.blocks.map(blockLatex).filter(s => s.trim()).join('\n\n');
  return `\\documentclass[11pt]{article}
\\usepackage{amsmath, amssymb}
\\usepackage[margin=1in]{geometry}
\\title{${texText(d.title)}}
\\date{}

\\begin{document}
\\maketitle

${body}

\\end{document}
`;
}
