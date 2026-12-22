// What the page says above a piece of work: the equalities in the same problem, back to the heading or
// the head of its box. Only the maths is taken, with the words before it read for one thing: whether it
// is being told ("given x + y = 7") or asked ("show that x² + y² = 29"). Pure.
import { Block, Doc, MBlock, PBlock, relAt } from './model';
import { workable } from './pagetools';

/** at: where it is written (its block, and which formula of it), the same after it is edited */
export interface Said { at: string; latex: string }

const FAR = 24, MANY = 8;
const TOLD = /\b(?:given|if|let|suppose|assum\w*|where|when\w*|with|such that|satisf\w*|knowing|provided|know|for|since|because|have|has|along|around|parametri[sz]\w*)\b/gi;
const ASKED = /\b(?:prove|show|verify|disprove|check|establish|deduce|conclude|whether|is it true|does|do|then|find|evaluate|compute|calculate)\b/gi;
const lastOf = (r: RegExp, s: string) => { let at = -1; for (const m of s.matchAll(r)) at = m.index; return at; };

/** the words of the sentence before run k, a formula in them as a blank */
function lead(b: PBlock, k: number): string {
  const s = b.runs.slice(0, k).map(r => (r.t === 'text' ? r.s : ' □ ')).join('');
  return s.split(/[.!?;](?:\s|$)/).pop()!;
}
/** a formula of a paragraph is told, not asked. after: it stands after the one worked on, so the words must say so */
function told(b: PBlock, k: number, after: boolean): boolean {
  const s = lead(b, k), yes = lastOf(TOLD, s), no = lastOf(ASKED, s);
  return yes > no || (no < 0 && !after);
}

/** the separate statements in one formula: x + y = 7, \quad xy = 10 is two */
export function statements(latex: string): string[] {
  const s = latex.replace(/\\(?:qquad|quad)\b|\\text\s*\{\s*(?:and|,)?\s*\}|\\\\/g, ';').replace(/\\[,!:;]/g, ' ').replace(/&/g, '');
  const out: string[] = []; let deep = 0, from = 0;
  for (let i = 0; i <= s.length; i++) {
    // (the commas of ⟨−y, x⟩ are its own)
    if ('({['.includes(s[i]) || s.startsWith('\\langle', i)) deep++;
    else if (')}]'.includes(s[i]) || s.startsWith('\\rangle', i)) deep--;
    if (i === s.length || (deep === 0 && /[,;]/.test(s[i]))) { out.push(s.slice(from, i)); from = i + 1; }
  }
  // a function's name with commas (f(x, y) = …) is one piece, as its brackets hold them
  return out.map(p => workable([p], 0)).filter(Boolean);
}

const equal = (latex: string) => relAt(latex) > 0 && /=/.test(latex);
/** 0 ≤ t ≤ 2π, or t ∈ [0, 2π], as the two things it says of t */
function range(latex: string): string[] {
  const LE = String.raw`(?:\\le(?:q|qslant)?(?![a-zA-Z])|<|≤)`, V = String.raw`([a-zA-Z]|\\(?:theta|tau|lambda|phi)(?![a-zA-Z]))`;
  const m = new RegExp(`^(.+?)\\s*${LE}\\s*${V}\\s*${LE}\\s*(.+)$`).exec(latex) ?? (n => n && [n[0], n[2], n[1], n[3]])(new RegExp(String.raw`^${V}\s*\\in\s*(?:\\left)?\[\s*(.+?)\s*,\s*(.+?)\s*(?:\\right)?\]$`).exec(latex));
  return m ? [`${m[1].trim()} \\le ${m[2]}`, `${m[2]} \\le ${m[3].trim()}`] : [];
}

/** what holds for the work in this block (or, with run, for that formula of a paragraph) */
export function saidFor(doc: Doc, id: string, run = -1): Said[] {
  const at = doc.blocks.findIndex(b => b.id === id), here = doc.blocks[at];
  if (!here) return [];
  // work under a paragraph is about that paragraph: a list item's belongs to its item
  const above = doc.blocks[at - 1], item = here.list ? here : here.k === 'math' && above?.list && above.box === here.box ? above : null;
  const out: Said[] = [], mine = here.k === 'math' ? here.latex.trim() : here.k === 'p' && here.runs[run]?.t === 'math' ? (here.runs[run] as { latex: string }).latex.trim() : '';
  const say = (b: Block, n: number, latex: string) => statements(latex).forEach((s, j) => {
    if (equal(s) && s !== mine && s !== workable([mine || ' '], 0)) out.push({ at: `${b.id}:${n}:${j}`, latex: s });
    range(s).forEach((r, k) => out.push({ at: `${b.id}:${n}:${j}:${k}`, latex: r }));
  });
  for (let i = at; i >= 0 && i > at - FAR; i--) {
    const b = doc.blocks[i];
    if (b.k === 'h' || (b.k === 'box' && b.id === here.box)) break;
    // another box, or the other items of a list, are other problems; what stands above the list is about them all
    if (b.box !== here.box || (b.list && b !== item && b !== here)) continue;
    const got = out.splice(0);
    if (b.k === 'p') {
      // the formula worked on, when this is its paragraph: what comes after it needs a word that tells
      const work = i === at ? run : b.runs.findIndex(r => r.t === 'math' && r.latex.trim() === mine);
      b.runs.forEach((r, k) => { if (r.t === 'math' && k !== work && told(b, k, work >= 0 && k > work)) say(b, k, r.latex); });
    } else if (b.k === 'math' && i !== at) ends(b).forEach(k => say(b, k, workable([b.latex, ...b.lines.map(l => l.latex)], k)));
    out.push(...got);
  }
  return out.slice(-MANY);
}
/** a display's rows are facts each; a chain (a = b, = c) is worth its first line and where it ends */
function ends(b: MBlock): number[] {
  const rows = [b.latex, ...b.lines.map(l => l.latex)], own = rows.every((r, k) => k === 0 || relAt(r) > 0);
  return own && !b.rule && !b.lines.some(l => l.rule) ? rows.map((_, k) => k) : rows.length > 1 ? [0, rows.length - 1] : [0];
}
