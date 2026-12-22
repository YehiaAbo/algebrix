// A move's name with its maths drawn as maths: "move −96x + f(x) across" shows −96x + f(x) the way
// the stage draws it, "Σ k² = n(n + 1)(2n + 1)/6" all of it. Words stay words; any run that
// doesn't read as maths stays as it was written. Every place that shows maths inside words (the bar,
// messages, conditions, the graph's caption) goes through here, so none of it shows as typed code.
import { OPERATORS, parseLabel } from '../engine/parse';
import { toLatex } from '../engine/latex';
import { Node, find, children, withChildren, sym } from '../engine/ast';
import { layout } from '../render/layout';
import { Stage } from '../render/stage';
import { pretty } from './shared';

/** the smallest maths on a card that can still be read, px */
const SMALLEST = 8;

/** a long sum as its first two terms, ⋯ and its last */
function shortened(n: Node): Node {
  const m = n.k === 'add' && n.terms.length > 4 ? { ...n, terms: [n.terms[0], n.terms[1], sym('⋯'), n.terms[n.terms.length - 1]] } : n;
  const ks = children(m), short = ks.map(shortened);
  return short.some((k, i) => k !== ks[i]) ? withChildren(m, short) : m;
}

/** how much of `maxW` this maths wants at the size it reads well */
export const roomFor = (n: Node, size: number) => layout(n, size).w;

/** math drawn small for a card, shrunk to fit its width; what is too long even then is shortened, and goes out softly at the end */
export function cardMath(n: Node, size = 15, maxW = 240, maxH = Infinity, least = 0): HTMLElement {
  // tall maths (a fraction in a fraction) may stand higher than maxH rather than be set below `least`
  const fit = (of: Node) => { const l = layout(of, size); return Math.min(1, maxW / l.w, Math.max(least / size, maxH / (l.asc + l.desc))) * size; };
  let shown = n, at = fit(n);
  if (at < SMALLEST) { shown = shortened(n); at = shown === n ? at : fit(shown); }
  const lay = layout(shown, Math.max(SMALLEST, at));
  const mini = document.createElement('div');
  mini.className = 'mini';
  mini.style.width = Math.min(lay.w, maxW) + 'px';
  if (lay.w > maxW + 1) mini.classList.add('cut');
  mini.style.height = lay.asc + lay.desc + 'px';
  new Stage(mini).show(lay, 0, 0, null);
  return mini;
}

/** what a card draws of a step: the whole equation, or only the piece it changed when that won't fit */
export function stepShown(r: { eq: Node; select?: string | null }, maxW = 118): Node {
  const piece = r.select ? find(r.eq, r.select) : null;
  return piece && !(piece.k === 'sum' && piece.dots) && layout(r.eq, SMALLEST).w > maxW ? piece : r.eq; // (⋯ alone says nothing)
}

/** names that are maths though they are words */
const FN = new Set([...OPERATORS, 'sqrt', 'lim', 'dx', 'dy', 'dt', 'du', 'dv']);
// a hyphenated word (u-substitution) and a short form (doesn't) are words too, in brackets or not ("(for du)")
const isWord = (s: string) => bareWord(s.replace(/^[(“]/, '').replace(/[)”]([:,;.…]?)$/, '$1'));
const bareWord = (t: string) => (/^([A-Z][’'])?[A-Za-zÀ-ÿ]{2,}([’'](t|s|re|ll|ve|d))?[:,;.…]?$/.test(t) || /^[A-Za-z]+(-[A-Za-z]+)+[:,;.…]?$/.test(t)) && !isProduct(t.replace(/[:,;.…]$/, '')) && !FN.has(t.replace(/[:,;.…]$/, ''));
/** letters side by side that are no word: xy, ab, xyz are products */
const SHORT = new Set('of to in by at on as it is or no an be do go if so up we us my me he am vs ok'.split(' '));
const isProduct = (t: string) => (/^[a-z]{2}$/.test(t) && !SHORT.has(t)) || /^(?:xyz|abc)$/.test(t);
const LEAD = /^([Σ∏∫÷×±√·])\s*/;
// in a sentence, a lone letter or number ("press e", "equation 2") is a word; maths has an operator
const MATHY = /[=<>≤≥≠≈↔₀-₉^_/√∫Σ∏+−*·′|()π]|\d[a-zA-Zα-ω]/;

/** sym: a symbol set in front of the maths; either: its first − is a ±; digits: a decimal, set as it is written */
type Piece = string | { math: string; sym?: string; either?: boolean; digits?: boolean };
/** a decimal stays one: x ≈ 0.739085 and 0.6191, not 147817/200000 (after an =, a short one is a tidy fraction: 0.5) */
const DECIMAL = /^(?:(.+?)\s*(=)\s*)?([−-]?\d*\.\d{3,})$|^(.+?)\s*(≈)\s*([−-]?\d*\.?\d+)$/;
const CACHE = new Map<string, Piece[]>();

/** a run split at commas and colons that are not inside brackets: "x ≠ 1, y > 0" is two pieces of maths */
function splitTop(run: string): string[] {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < run.length; i++) {
    const c = run[i];
    if ('([{⟨'.includes(c)) depth++;
    else if (')]}⟩'.includes(c)) depth--;
    else if ((c === ',' || c === ':') && depth === 0 && /\s/.test(run[i + 1] ?? '')) { out.push(run.slice(from, i + 1)); from = i + 1; }
  }
  out.push(run.slice(from));
  return out;
}

/** the label split into words and maths, worked out once per label */
export function pieces(text: string, prose: boolean): Piece[] {
  const ck = (prose ? 'p|' : 'l|') + text;
  const hit = CACHE.get(ck);
  if (hit) return hit;
  const toks = text.split(/(\s+)/);
  const out: Piece[] = [];
  let run = '';
  const one = (part: string) => {
    if (!part.trim()) { if (part) out.push(part); return; }
    const lead = part.match(/^\s*/)![0], tail = part.match(/\s*$/)![0];
    let core = part.trim();
    // a sentence's full stop or a list's comma stays a word, after the maths
    const punct = /[:,;.]$/.test(core) ? core.slice(-1) : '';
    if (punct) core = core.slice(0, -1);
    const parses = (t: string) => { try { parseLabel(t); return true; } catch { return false; } };
    // ∫ … dx ≥ 0 is maths as a whole; a lone ∫ or Σ in front of a name ("Σ k² = …") is a symbol before it
    let sym: RegExpExecArray | null = null, body = core, ok = false;
    // "+ C" is what was added, not C
    const plus = /^\+\s*(?=\S)/.exec(core);
    if (plus && parses(core.slice(plus[0].length))) { out.push(`${lead}+ `, { math: core.slice(plus[0].length) }, punct + tail); return; }
    // x = ±π/3 + kπ: read with a − there, drawn with the ±
    const minus = /=\s*±/.test(core) ? core.replace('±', '−') : '';
    if (minus && parses(minus)) { if (lead) out.push(lead); out.push({ math: minus, either: true }, punct + tail); return; }
    const dec = DECIMAL.exec(core), of = dec?.[1] ?? dec?.[4], num = dec?.[3] ?? dec?.[6];
    if (num && (!of || parses(of))) { out.push(lead, ...(of ? [{ math: of }, ' '] : []), { math: pretty(num), sym: dec![2] ?? dec![5], digits: true }, punct + tail); return; }
    if (core && (!prose || MATHY.test(core))) ok = parses(core);
    if (!ok && (sym = LEAD.exec(core))) { body = core.slice(sym[0].length); ok = !!body && parses(body); if (!ok) { sym = null; body = core; } }
    if (lead) out.push(lead);
    // x ≠ 0: the engine has no ≠ equation, so each side is drawn and the sign set between them
    // (and R₁ ↔ R₂, two rows swapped, and x → π − x, the same way, as is A = B = C; in x ∈ [1, 2] the interval is written out: [1, 2] by itself is a vector)
    const ne = ok ? null : /^(.+?)\s*(≠|↔|∈|→|≈)\s*(.+)$/.exec(core) ?? /^(.+?)\s*(=)\s*(.+=.+)$/.exec(core);
    if (ne && ne[2] === '∈' && parses(ne[1])) out.push({ math: ne[1] }, ` ∈ ${pretty(ne[3])}`);
    else if (ne && parses(ne[1]) && parses(ne[3])) out.push({ math: ne[1] }, ' ', { math: ne[3], sym: ne[2] });
    else if (ok) out.push({ math: body, sym: sym?.[1] });
    else out.push(pretty(core));
    out.push(punct + tail);
  };
  const flush = () => { for (const part of splitTop(run)) one(part); run = ''; };
  toks.forEach((t, i) => {
    // a single letter before a word ("a factor") is English, not maths
    const article = /^(a|A)$/.test(t) && isWord(toks[i + 2] ?? '');
    if (/^\s+$/.test(t) || t === '') run += t;
    // (nor is the arrow of a one-way step)
    else if (isWord(t) || article || t === '⇒' || t === '⇔') { flush(); out.push(t); }
    else {
      run += t;
      // the sentence ends here: what comes after it (C k) is not part of its maths
      if (/[^.][.;]$/.test(t)) flush();
    }
  });
  flush();
  const merged = out.filter(p => p !== '');
  if (CACHE.size > 500) CACHE.clear();
  CACHE.set(ck, merged);
  return merged;
}

function build(text: string, size: number, prose: boolean, maxH = size * 2.2): DocumentFragment {
  const f = document.createDocumentFragment();
  for (const p of pieces(text, prose)) {
    if (typeof p === 'string') { f.append(p); continue; }
    const span = document.createElement('span');
    span.className = 'mlabel';
    // what it says, for screen readers and for reading the label back as text
    const said = ((p.sym ? p.sym + (/[≠↔→≈=]/.test(p.sym) ? ' ' : '') : '') + (p.either ? p.math.replace('−', '±') : p.math)).replace(/\bsqrt\(/g, '√(');
    span.setAttribute('aria-label', said);
    span.dataset.text = said;
    if (p.sym) span.append(Object.assign(document.createElement('span'), { className: /[≠↔→≈=]/.test(p.sym) ? 'mlabel-sym rel' : 'mlabel-sym', textContent: p.sym }));
    if (p.digits) span.append(Object.assign(document.createElement('span'), { className: 'mlabel-num', style: `font-size: ${size}px`, textContent: p.math }));
    else try { span.append(cardMath(parseLabel(p.math), size, 360, maxH)); } catch { span.append(p.math); }
    if (p.either) span.querySelector('.g.sign')?.classList.add('either');
    f.append(span);
  }
  return f;
}

/** the label as nodes for a chip, card or bubble: maths at this size, inline */
export function mathLabel(text: string, size = 13, maxH?: number): DocumentFragment {
  return build(text, size, false, maxH);
}

/** a sentence (a message, a caption) with its maths drawn as maths; lone letters and numbers stay words */
export function mathProse(text: string, size = 13): DocumentFragment {
  return build(text, size, true);
}

/** a symbol of a label as LaTeX */
const SIGN: Record<string, string> = {
  'Σ': '\\sum', '∏': '\\prod', '∫': '\\int', '÷': '\\div', '×': '\\times', '±': '\\pm', '√': '\\surd', '·': '\\cdot', '≠': '\\neq', '↔': '\\leftrightarrow',
  '∈': '\\in', '→': '\\to', '≈': '\\approx', '≤': '\\le', '≥': '\\ge', '∞': '\\infty', '−': '-',
};
const signs = (s: string) => s
  .replace(/([A-Za-z])([₀-₉]+)/g, (_, l: string, d: string) => `$${l}_{${[...d].map(c => c.charCodeAt(0) - 0x2080).join('')}}$`)
  .replace(/[Σ∏∫÷×±√·≠↔∈→≈≤≥∞−]/g, c => `$${SIGN[c]}$`);

/** the label as a paper writes it: words, with its maths as LaTeX between $ (a lone number is a word) */
export function labelTex(text: string): string {
  return pieces(text, false).map(p => {
    if (typeof p === 'string') return signs(p);
    if (/^\d+$/.test(p.math) && !p.sym) return p.math;
    if (p.digits) return `$${p.sym ? `${SIGN[p.sym] ?? p.sym} ` : ''}${p.math.replace('−', '-')}$`;
    try {
      const tex = toLatex(parseLabel(p.math));
      return `$${p.sym ? `${SIGN[p.sym] ?? p.sym} ` : ''}${p.either ? tex.replace('-', '\\pm ') : tex}$`;
    } catch { return signs(p.math); }
  }).join('');
}

/** maths written as text inside HTML: marks it so `upgradeMath` draws it */
export const mathMark = (text: string) => `<span class="ml">${text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))}</span>`;

/** draw every marked piece of maths under host (once each) */
export function upgradeMath(host: HTMLElement, size = 13) {
  host.querySelectorAll<HTMLElement>('.ml:not([data-done])').forEach(el => { el.dataset.done = '1'; el.replaceChildren(mathLabel(el.textContent ?? '', size)); });
}
