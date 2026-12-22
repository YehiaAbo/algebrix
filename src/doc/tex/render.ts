// Pages drawn in the DOM at a scale (CSS px per TeX pt): every word, maths and rule placed where
// layout.ts put it. Text uses the Computer Modern pdflatex embeds (fonts.css: ascent = descent, so a
// span with line-height 0 has its baseline at its top); maths is KaTeX, measured by its struts (TeX's
// own heights and depths).
import { ruleInPt } from '../model';
import katex from 'katex';
import { diagrams } from '../diagram';
import { tables } from '../table';
import { PACKAGE_MACROS } from './packages';
import '../../vendor/katex/katex.css';
import './fonts.css';
import { Page, Draw, Measure, MathPt, PAPER } from './layout';
import type { MathSeg } from './para';
import { dimen, Face, FontName } from './metrics';
import KERN from './mathkern.json';
import SIZED from './katexmetrics.json';
import SIGMA from './katexsigma.json';

// TeX's 7pt and 5pt boxes for scripts (scripts/katexfonts.py), looked up by size (vite.config.ts)
for (const [name, m] of Object.entries(SIZED)) katex.__setFontMetrics(name, m);

/** a paper's type size (\documentclass[11pt]…): its maths at the text size, and the sizes of its scripts
 *  and their scripts, as LaTeX's size files choose them (10pt: 7 and 5; 11pt and 12pt: 8 and 6) */
export type PaperPt = 10 | 11 | 12;
/** like: set as at that size, scaled (words in \Large, \tiny) */
type MathSize = { base: number; script: number; sscript: number; /** the fonts' own: cmmi9 */ design: 8 | 9 | 10 | 12; bs: number; like?: MathPt };
const SIZES = {
  // (a footnote's and an abstract's, in a paper at 10pt or 11pt)
  8: { base: 8, script: 6, sscript: 5, design: 8, bs: 9.5 },
  9: { base: 9, script: 6, sscript: 5, design: 9, bs: 11 },
  10: { base: 10, script: 7, sscript: 5, design: 10, bs: 12 },
  11: { base: 10.95, script: 8, sscript: 6, design: 10, bs: 13.6 },
  12: { base: 12, script: 8, sscript: 6, design: 12, bs: 14.5 },
} as Record<MathPt, MathSize>;
for (const [pt, base, like, bs] of [[5, 5, 8, 6], [6, 6, 8, 7], [7, 7, 8, 8], [14, 14.4, 12, 18], [17, 17.28, 12, 22], [21, 20.74, 12, 25], [25, 24.88, 12, 30]] as const) SIZES[pt] = { ...SIZES[like], base, like, bs };
let paper: MathPt = 10, sizeKey = '10', font: 'cm' | 'fut' = 'cm', bsNow = 12, docKey = '';
/** the size the page's maths is set for (see vite.config.ts: KaTeX reads globalThis.__alxTeX), and the
 *  class's \baselineskip at it (an array's rows are that far apart: article 12/13.6/14.5, amsart 12/13/14) */
export function setPaperPt(pt: MathPt, bs = SIZES[pt].bs) {
  paper = pt; bsNow = bs; sizeKey = `${pt}/${bs}${font === 'fut' ? '/fut' : ''}${docKey}`;
  const z = SIZES[pt], of = SIZES[z.like ?? pt].base, S = SIGMA as Record<string, Record<string, number>>;
  // KaTeX turns absolute lengths (pt) into ems of the text size
  const abs = { ptPerEm: z.base, doubleRuleSep: 2 / z.base, arrayRuleWidth: 0.4 / z.base, fboxsep: 3 / z.base, fboxrule: 0.4 / z.base };
  (globalThis as unknown as { __alxTeX: unknown }).__alxTeX = {
    suffix: { 6: z.design === 10 ? '' : `-${z.design}`, 3: `-${z.script}`, 1: `-${z.sscript}` },
    mult: { 3: z.script / of, 1: z.sscript / of },
    // (there is no cmsy12)
    sigma: [{ ...S[Math.min(z.design, 10)], ...abs }, { ...S[z.script], ...abs }, { ...S[z.sscript], ...abs }],
    baselineskip: bs,
  };
}
setPaperPt(10);
/** something measured or drawn at another size than the paper's (a footnote's maths), the paper's own set again after */
function sized<T>(pt: MathPt | undefined, f: () => T): T {
  if (!pt || pt === paper) return f();
  const was = paper, bs = bsNow;
  setPaperPt(pt);
  try { return f(); } finally { setPaperPt(was, bs); }
}
/** the paper's fonts (layout.ts paperFont): with fourier, maths letters in Utopia italic and fourier's
 *  Greek, digits and operators in Utopia (fonts.css [data-font="fut"]) */
export function setPaperFont(f: 'cm' | 'fut') {
  if (f === font) return;
  font = f; setPaperPt(paper, bsNow);
}
/** the document's own macros, as KaTeX's expander took them in (latexin.ts definitions) */
let DOC: Record<string, unknown> = {};
const docKeys = new Map<string, string>();
/** the names the document's own definitions give (the LaTeX view knows them) */
let docNames = new Set<string>();
export const docMacroNames = () => docNames;
/** the page's preamble: its definitions given to KaTeX (true when they changed, so what was measured
 *  with the old ones is measured again) */
export function setDocMacros(defs: string[]): boolean {
  const all = defs.join('\n');
  const key = all ? docKeys.get(all) ?? docKeys.set(all, `#${docKeys.size + 1}`).get(all)! : '';
  if (key === docKey) return false;
  docKey = key;
  DOC = {};
  for (const d of defs) {
    try { katex.renderToString(d, { macros: DOC, globalGroup: true, throwOnError: true, strict: 'ignore' }); } catch { /* KaTeX can't take this one: it alone is missing */ }
  }
  docNames = new Set(Object.keys(DOC));
  setPaperPt(paper, bsNow);
  return true;
}
/** what the page's labels are numbered (layout.ts), for a \eqref or \ref written inside maths */
let REFS = new Map<string, { text: string; kind: string }>(), refsKey = '', refsN = 0;
export function setMathRefs(refs: Map<string, { text: string; kind: string }>) {
  let k = '';
  for (const [l, n] of refs) if (!l.startsWith('#')) k += `${l}=${n.text};`;
  if (k === refsKey) return;
  refsKey = k; refsN++;
  REFS = refs;
}
const refIn = (eq: boolean) => (c: { consumeArgs(n: number): { text: string }[][] }) => {
  const label = c.consumeArgs(1)[0].slice().reverse().map(t => t.text).join('').trim(), n = REFS.get(label);
  const t = n ? (eq || n.kind !== 'eq' ? n.text.replace(/^[^\d(]*/, '') : n.text.replace(/[()]/g, '')) : '??';
  return `\\text{${eq && n && !t.startsWith('(') ? `(${t})` : t}}`;
};
/** the cache key of a formula: its size, display or not, and the numbering when it refers to a label */
const keyOf = (latex: string, display: boolean) => sizeKey + (display ? 'D' : 'T') + (/\\(?:eq|c|C|auto)?ref\b/.test(latex) ? `#r${refsN}` : '') + latex;
/** the text size of the page's maths, in pt */
export const mathPt = () => SIZES[paper].base;
/** what 18mu are at that size, in ems (cmsy's quad: 1.03 of one at 9pt) */
const mathQuad = () => (SIGMA as Record<string, { quad: number }>)[Math.min(SIZES[paper].design, 10)].quad;

const html = new Map<string, string>();
/** amsmath's definitions where KaTeX's differ. The dots are three dots a thin space apart (KaTeX draws
 *  one wider glyph), with amsmath's extra thin space before a closing delimiter, punctuation or the end of
 *  the formula (KaTeX misses the end). Multiple integrals are integral signs kerned together. */
type Ctx = { future(): { text: string } };
const AFTER_DOTS = new Set([')', ']', '\\rbrack', '\\}', '\\rbrace', '\\rangle', '\\rceil', '\\rfloor', '\\rgroup',
  '\\rmoustache', '\\right', '\\bigr', '\\biggr', '\\Bigr', '\\Biggr', '$', ';', '.', ',', 'EOF']);
const dots = (body: string, comma = true) => (c: Ctx) => {
  const t = c.future().text;
  return AFTER_DOTS.has(t) && (comma || t !== ',') ? `${body}\\,` : body;
};
const INT = '\\int\\mathchoice{\\mkern-9mu}{\\mkern-6mu}{\\mkern-6mu}{\\mkern-6mu}';
export const MACROS: Record<string, string | ((c: Ctx) => string)> = {
  ...(PACKAGE_MACROS as Record<string, string | ((c: Ctx) => string)>),
  '\\eqref': refIn(true) as unknown as (c: Ctx) => string,
  '\\ref': refIn(false) as unknown as (c: Ctx) => string,
  '\\cref': refIn(false) as unknown as (c: Ctx) => string,
  '\\autoref': refIn(false) as unknown as (c: Ctx) => string,
  // what papers use that KaTeX doesn't know: \ensuremath is maths already, \xspace a space TeX decides
  '\\ensuremath': '#1',
  '\\xspace': '',
  '\\mbox': '\\text{#1}',
  '\\@cdots': '\\mathinner{{\\cdot}\\mkern3mu{\\cdot}\\mkern3mu{\\cdot}}',
  '\\ldots': '\\mathinner{{.}\\mkern3mu{.}\\mkern3mu{.}}',
  '\\cdots': dots('\\@cdots'),
  '\\dotso': dots('\\ldots'),
  '\\dotsc': dots('\\ldots', false),
  '\\iint': INT + '\\int',
  // plain TeX's long arrows: an arrow and a bar joined (KaTeX draws one taller glyph)
  '\\relbar': '\\mathrel{\\smash{-}}',
  '\\Relbar': '\\mathrel{=}',
  '\\joinrel': '\\mkern-3mu',
  '\\longrightarrow': '\\relbar\\joinrel\\rightarrow',
  '\\Longrightarrow': '\\Relbar\\joinrel\\Rightarrow',
  '\\longleftarrow': '\\leftarrow\\joinrel\\relbar',
  '\\Longleftarrow': '\\Leftarrow\\joinrel\\Relbar',
  '\\longleftrightarrow': '\\leftarrow\\joinrel\\rightarrow',
  '\\Longleftrightarrow': '\\Leftarrow\\joinrel\\Rightarrow',
  // amsmath's mod: \bmod a binary operator with 5mu either side (less the medium space), \pmod spaced off
  '\\bmod': '\\mskip-4mu\\mkern5mu\\mathbin{\\mathrm{mod}}\\mkern5mu\\mskip-4mu',
  '\\pmod': '\\mathchoice{\\mkern18mu}{\\mkern8mu}{\\mkern8mu}{\\mkern8mu}(\\mathrm{mod}\\mkern6mu#1)',
  '\\iiint': INT + INT + '\\int',
};
/** TeX kerns a maths letter against the next character of the same font (V, and d f in cmmi), and gives
 *  every letter its italic correction; KaTeX doesn't kern and drops the corrections inside letters it
 *  merges into one span, so each letter's right margin is set here (in scripts, from cmmi7) */
const LETTER = /<span class="mord mathnormal( mtight)?"(?: style="margin-right:(-?[\d.]+)em;")?>([^<]+)<\/span>(?=(<span class="(?:mpunct|mord|mord mathnormal)(?: mtight)?"(?: style="[^"]*")?>([^<])<\/span>)?)/g;
const TFM = KERN as Record<string, { kern: Record<string, Record<string, number>>; ic: Record<string, number> }>;
const WORD_IC = /<span style="margin-right:-?[\d.]+em;">([^<])<\/span>(?=[^<])/g;
function kern(html: string): string {
  return html.replace(WORD_IC, '$1').replace(LETTER, (all, tight: string | undefined, ic: string | undefined, text: string, _n: unknown, b: string | undefined) => {
    const fut = font === 'fut', t = fut ? TFM.fut : TFM[tight ? SIZES[paper].script : SIZES[paper].design], cs = [...text];
    const span = (s: string, m: number) => `<span class="mord mathnormal${tight ?? ''}"${m ? ` style="margin-right:${m.toFixed(5)}em;"` : ''}>${s}</span>`;
    let out = '', run = '', changed = false;
    cs.forEach((c, i) => {
      run += c;
      const last = i === cs.length - 1, next = last ? b : cs[i + 1];
      // KaTeX's margin is the last letter's italic correction; the others' it dropped
      const own = last && !fut ? parseFloat(ic ?? '0') : t.ic[c] ?? 0;
      const m = own + (next ? t.kern[c]?.[next] ?? 0 : 0);
      if (m || last) { out += span(run, m); run = ''; }
      if (!last && m) changed = true;
      if (last && Math.abs(m - parseFloat(ic ?? '0')) > 1e-6) changed = true;
    });
    return changed ? out : all;
  });
}

const TRUST = (c: { command: string }) => c.command === '\\htmlId' || c.command === '\\htmlClass';
/** what TeX takes and KaTeX doesn't, written the way KaTeX takes it: a script on a kern (\Lambda^\mu\!_\nu
 *  puts _\nu on an empty atom after the kern) */
const tidy = (s: string) => paired(s.replace(/(\\[!,:;> ]|\\[mk]?kern\s*-?[\d.]+\s*[a-z]{2})(\s*[_^])/g, '$1{}$2')
  // (and a lone \ at the very end)
  .replace(/(^|[^\\])\\$/, '$1')
  // (an array's or aligned's place, [t] or [b]: KaTeX sets them centred, and doesn't take the option)
  .replace(/(\\begin\{(?:array|aligned|alignedat|gathered|subarray)\})\s*\[[tbc]\]/g, '$1')
  // (amsmath's own thin space on either side of a small matrix)
  .replace(/\\begin\{smallmatrix\}/g, '{}\\,$&').replace(/\\end\{smallmatrix\}/g, '$&\\,'));
/** \left and \right made to pair up (a row cut out of an aligned block keeps one of them: \right\} alone) */
function paired(s: string): string {
  const l = s.match(/\\left(?![a-zA-Z])/g)?.length ?? 0, r = s.match(/\\right(?![a-zA-Z])/g)?.length ?? 0;
  return l > r ? s + ' \\right.'.repeat(l - r) : r > l ? '\\left. '.repeat(r - l) + s : s;
}
/** KaTeX's HTML, the document's macros known. A command nobody defined (a macro from a file that wasn't
 *  pasted, a package KaTeX doesn't have) is drawn as its name, marked, and the rest of the formula as it
 *  should be: one unknown \bbH doesn't turn a whole formula into red source */
function drawn(src: string): string {
  // with the document's macros; then, if one of them is what fails (a macro that programs TeX past what
  // KaTeX's expander does), without them
  for (const own of [DOC, {}]) {
    const macros: Record<string, unknown> = { ...MACROS, ...own };
    for (let k = 0; k < 12; k++) {
      try { return katex.renderToString(src, { throwOnError: true, output: 'html', strict: 'ignore', macros, trust: TRUST }); }
      catch (e) {
        const u = /Undefined control sequence: (\\[a-zA-Z@]+)/.exec((e as Error).message)?.[1];
        if (!u || macros[u]) break;
        macros[u] = `\\htmlClass{tx-unk}{\\textrm{${u.slice(1)}}}`;
      }
    }
    if (!Object.keys(DOC).some(n => src.includes(n))) break;
  }
  return katex.renderToString(src, { throwOnError: false, output: 'html', strict: 'ignore', macros: { ...MACROS, ...DOC }, trust: TRUST });
}

/** the space between words, which `\ ` and ~ are in maths too: the text font's, and it stretches with the line's */
const wordGlue = () => {
  const f: Face = { name: (font === 'fut' ? 'futr' : `cmr${SIZES[paper].design}`) as FontName, size: mathPt() };
  return { w: dimen(f, 'SPACE'), st: dimen(f, 'STRETCH'), sh: dimen(f, 'SHRINK') };
};
const spaced = (html: string) => html.replace(/<span class="mspace( nobreak)?">\u00a0<\/span>/g, `<span class="mspace word" style="margin-right:${(wordGlue().w / mathPt()).toFixed(5)}em;"></span>`);
/** a \rule as a filled box, as thin as the page's own (KaTeX draws it as two borders, never under a CSS pixel) */
const ruled = (html: string) => html.replace(/(<span class="[^"]*\brule" style=")border-right-width:([^;"]+);border-top-width:/g, '$1width:$2;height:');

/** KaTeX's HTML for a formula (display: \displaystyle, set inline so nothing centres it) */
export function mathHtml(latex: string, display: boolean): string {
  const key = keyOf(latex, display);
  let s = html.get(key) ?? '';
  if (!html.has(key)) {
    // a diagram inside other maths (or inline) drawn as an array of arrows (diagram.ts)
    const said = ruleInPt(latex), dg = /\\xymatrix|\{tikzcd\}/.test(said) ? diagrams(said) : said;
    // (and a table as an array of text cells: table.ts)
    const src = /\{tabular\*?\}/.test(dg) ? tables(dg) : dg;
    const T = (globalThis as unknown as { __alxTeX: { colsep?: number } }).__alxTeX;
    T.colsep = src === dg ? undefined : 6;
    try { s = spaced(ruled(kern(drawn(display ? `\\displaystyle ${tidy(src)}` : tidy(src))))); }
    catch { s = `<span class="tx-bad">${latex.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))}</span>`; }
    html.set(key, s);
  }
  return s;
}

/** h and d of KaTeX's output, in em, from its struts (each .base has one: height h + d, raised by -d) */
function struts(el: Element): { h: number; d: number } {
  let h = 0, d = 0;
  el.querySelectorAll<HTMLElement>('.katex-html > .base > .strut').forEach(s => {
    const total = parseFloat(s.style.height) || 0, dep = -(parseFloat(s.style.verticalAlign) || 0);
    h = Math.max(h, total - dep); d = Math.max(d, dep);
  });
  return { h, d };
}

/** every page font loaded (text, KaTeX and the script sizes): measuring before one is in would measure
 *  its fallback. Browsers load a face only when something uses it, so each is asked for here. */
export function fontsReady(): Promise<unknown> {
  const faces = [...(document.fonts as unknown as Iterable<FontFace>)].filter(f => /^"?(Alx |KaTeX)/.test(f.family));
  return Promise.all(faces.map(f => f.load().catch(() => null)));
}

/** TeX's maths glue, by the width KaTeX gives a space (in em): \thinmuskip 3mu is rigid, \medmuskip
 *  4mu plus 2mu minus 4mu and \thickmuskip 5mu plus 5mu stretch (an explicit \, \: \; is the same glue) */
function mathGlue(em: number): { st: number; sh: number } {
  if (Math.abs(em - 4 / 18) < 1e-3) return { st: 2 / 18, sh: 4 / 18 };
  if (Math.abs(em - 5 / 18) < 1e-3) return { st: 5 / 18, sh: 0 };
  // amsmath's \colon: \mskip6mu plus1mu after the colon
  if (Math.abs(em - 6 / 18) < 1e-3) return { st: 1 / 18, sh: 0 };
  return { st: 0, sh: 0 };
}

/** an inline formula's segments (para.ts MathSeg; em: 18mu), read off KaTeX's output: each .base is a chunk that
 *  ends where TeX may break (after a relation or binary operator), and its spaces are maths glue */
function segments(k: HTMLElement, em: number): MathSeg[] {
  const segs: MathSeg[] = [];
  const bases = [...k.querySelectorAll<HTMLElement>(':scope > .katex-html > .base')];
  let sp = 0;
  bases.forEach((b, bi) => {
    const r = b.getBoundingClientRect(), t = b.querySelector<HTMLElement>(':scope > .strut');
    const total = t ? parseFloat(t.style.height) || 0 : 0, dep = t ? -(parseFloat(t.style.verticalAlign) || 0) : 0;
    const h = (total - dep) * mathPt(), d = dep * mathPt();
    const mine: MathSeg[] = [];
    let cur = r.left, last = '';
    for (const c of b.children as Iterable<HTMLElement>) {
      if (c.classList.contains('strut')) continue;
      if (!c.classList.contains('mspace')) { last = c.className; continue; }
      const at = c.getBoundingClientRect().left, wpx = parseFloat(getComputedStyle(c).marginRight) || 0;
      if (at - cur > 1e-3) mine.push({ k: 'box', w: (at - cur) / 10, h, d, base: bi });
      const g = mathGlue(wpx / em), { st, sh } = c.classList.contains('word') ? wordGlue() : { st: g.st * em / 10, sh: g.sh * em / 10 };
      mine.push({ k: 'glue', w: wpx / 10, st, sh, sp: sp++ });
      cur = at + wpx;
    }
    if (r.right - cur > 1e-3) mine.push({ k: 'box', w: (r.right - cur) / 10, h, d, base: bi });
    if (bi < bases.length - 1) {
      // TeX's penalty comes right after the operator, before the space that follows it
      const p = /\bmrel\b/.test(last) ? 500 : /\bmbin\b/.test(last) ? 700 : 0;
      const tail = mine[mine.length - 1]?.k === 'glue' ? mine.pop()! : null;
      mine.push({ k: 'pen', p });
      if (tail) mine.push(tail);
    }
    segs.push(...mine);
  });
  return segs;
}

/** measures maths in the DOM (once per formula): width, height, depth in TeX pt at 10pt, and an inline
 *  formula's segments */
export type Measurer = Measure & { prime(list: [string, boolean][]): void; missing(list: [string, boolean][]): [string, boolean][] };
export function measurer(): Measurer {
  const cache = new Map<string, ReturnType<Measure>>();
  let box: HTMLElement | null = null;
  const ready = () => {
    if (!box) {
      box = document.createElement('div');
      box.className = 'tx-page tx-measure';
      box.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;';
      document.body.append(box);
    }
    // at 10px a point: the maths at its text size
    box.style.fontSize = `${mathPt() * 10}px`;
    box.dataset.pt = String(paper);
    box.dataset.font = font;
    return box;
  };
  const read = (k: HTMLElement | null, display: boolean): ReturnType<Measure> => {
    // at 10px a TeX point
    const w = k ? k.getBoundingClientRect().width / 10 : 0;
    const s = k ? struts(k) : { h: 0, d: 0 };
    return { w, h: s.h * mathPt(), d: s.d * mathPt(), ...(k && !display ? { segs: segments(k, parseFloat(getComputedStyle(k).fontSize) * mathQuad()) } : {}) };
  };
  const m = ((latex: string, display: boolean, pt?: MathPt) => sized(pt, () => {
    const key = keyOf(latex, display);
    const had = cache.get(key);
    if (had) return had;
    const b = ready();
    b.innerHTML = `<span class="tx-m" style="position:static"${pt ? ` data-mpt="${SIZES[pt].like ?? pt}"` : ''}>${mathHtml(latex, display)}</span>`;
    const r = read(b.querySelector('.katex') as HTMLElement | null, display);
    cache.set(key, r);
    return r;
  })) as Measurer;
  m.missing = list => [...new Map(list.map(([l, d]) => [keyOf(l, d), [l, d] as [string, boolean]])).entries()].filter(([k]) => !cache.has(k)).map(([, x]) => x);
  /** many formulas measured at once: all written, then all read (one layout of the box, not one each) */
  m.prime = list => {
    const todo = [...new Map(list.map(([l, d]) => [keyOf(l, d), [l, d] as [string, boolean]])).entries()].filter(([k]) => !cache.has(k));
    for (let i = 0; i < todo.length; i += 400) {
      const part = todo.slice(i, i + 400), b = ready();
      b.innerHTML = part.map(([, [l, d]]) => `<div><span class="tx-m" style="position:static">${mathHtml(l, d)}</span></div>`).join('');
      const els = [...b.children];
      part.forEach(([k, [, d]], j) => cache.set(k, read(els[j]?.querySelector('.katex') as HTMLElement | null, d)));
    }
  };
  return m;
}

/** one page's element: the paper and everything on it, at `px` CSS pixels per TeX point */
export function drawPage(p: Page, px: number): HTMLElement {
  const el = document.createElement('div');
  el.className = 'tx-page';
  el.dataset.pt = String(paper);
  el.dataset.font = font;
  el.style.width = `${PAPER.w * px}px`;
  el.style.height = `${PAPER.h * px}px`;
  el.style.setProperty('--px', `${px}px`);
  for (const d of p.draws) el.append(drawOne(d, px));
  return el;
}

/** what a drawn thing shows, not where: two with the same key are the same element at another place */
const showKey = (d: Draw): string | null =>
  d.k === 'text' ? `t${d.rise ?? ''}${d.face.name}${d.face.size}${d.id}${d.href ?? ''}${d.live ? 'L' : ''}|${d.s}`
  : d.k === 'math' ? `m${d.pt ?? ''}${d.h.toFixed(3)}${d.d.toFixed(3)}${d.id}${d.cell ?? ''}.${d.arrow ?? ''}${d.side ?? ''}${d.display ? 'D' : ''}${d.live ? 'L' : ''}${d.part ? JSON.stringify(d.part) : ''}|${d.latex}` : null;
const DRAWN = new WeakMap<HTMLElement, { key: string; x: number; y: number }>();

/** a page drawn again in place: every word and formula that is still on it keeps its element (only
 *  its place changes, sliding there with SMOOTH), the rest are made or go. A key typed redraws a few
 *  elements, not the page, so the browser lays out what changed and nothing else */
export function patchPage(el: HTMLElement, p: Page, px: number) {
  el.dataset.pt = String(paper);
  el.dataset.font = font;
  const pool = new Map<string, HTMLElement[]>(), others: HTMLElement[] = [];
  for (const c of el.children as HTMLCollectionOf<HTMLElement>) {
    const k = DRAWN.get(c)?.key;
    if (k) (pool.get(k) ?? pool.set(k, []).get(k)!).push(c); else others.push(c);
  }
  const want: HTMLElement[] = [], moves: [HTMLElement, number, number][] = [];
  for (const d of p.draws) {
    const k = showKey(d), had = k ? pool.get(k)?.shift() : undefined;
    if (!had) { want.push(drawOne(d, px)); continue; }
    const was = DRAWN.get(had)!;
    if (d.k === 'math' && d.from !== undefined) had.dataset.run = String(d.from);
    if (Math.abs(was.x - d.x) > 0.01 || Math.abs(was.y - d.y) > 0.01) {
      const dx = (was.x - d.x) * px, dy = (was.y - d.y) * px;
      had.style.left = `${parseFloat(had.style.left) - dx}px`;
      had.style.top = `${parseFloat(had.style.top) - dy}px`;
      if (d.k === 'math') had.dataset.y = String(d.y * px);
      DRAWN.set(had, { key: k!, x: d.x, y: d.y });
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) moves.push([had, dx, dy]);
    }
    want.push(had);
  }
  // what is no longer drawn goes; the rest stand in the order drawn, moved only where it differs
  const keep = new Set(want);
  for (const c of [...others, ...[...pool.values()].flat()]) if (!keep.has(c)) c.remove();
  want.forEach((w, i) => { const at = el.children[i]; if (at !== w) el.insertBefore(w, at ?? null); });
  while (el.children.length > want.length) el.lastElementChild!.remove();
  // the living page: words that moved slide from where they stood (a page set wholly anew is set at once)
  if (moves.length <= 400) for (const [m, dx, dy] of moves) m.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.3,.6,.2,1)' });
}

/** where a font's baseline falls below the top of a span with line-height 0, as a share of its size
 *  (measured once per font: browsers place it from the font's own ascent and descent) */
const drop = new Map<string, number>();
function baselineDrop(family: string): number {
  let r = drop.get(family);
  if (r !== undefined) return r;
  const box = document.createElement('div');
  box.style.cssText = `position:absolute;left:-9999px;top:0;line-height:0;white-space:pre;font:100px "${family}"`;
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  box.append('x', probe);
  document.body.append(box);
  r = (probe.getBoundingClientRect().bottom - box.getBoundingClientRect().top) / 100;
  box.remove();
  // a font that hasn't loaded yet has no answer worth keeping
  if (document.fonts.check(`100px "${family}"`)) drop.set(family, r);
  return r;
}

function drawOne(d: Draw, px: number): HTMLElement {
  const el = makeOne(d, px), k = showKey(d);
  if (k) DRAWN.set(el, { key: k, x: d.x, y: d.y });
  return el;
}
function makeOne(d: Draw, px: number): HTMLElement {
  if (d.k === 'text') {
    const s = document.createElement(d.href ? 'a' : 'span');
    s.className = d.live ? 'tx-t tx-live' : 'tx-t';
    if (d.href) (s as HTMLAnchorElement).href = d.href;
    // the ligatures TeX makes from what is typed (measure() already counts them): -- – , --- — , `` “ , '' ”
    s.textContent = d.s.replace(/---/g, '—').replace(/--/g, '–').replace(/``/g, '“').replace(/''/g, '”');
    const fam = `Alx ${d.face.name}`;
    s.style.cssText = `left:${d.x * px}px;top:${(d.y - (d.rise ?? 0) - baselineDrop(fam) * d.face.size) * px}px;font:${d.face.size * px}px "${fam}"`;
    if (d.id) s.dataset.id = d.id;
    return s;
  }
  if (d.k === 'math') return sized(d.pt, () => {
    const s = document.createElement('span');
    s.className = d.live ? 'tx-m tx-live' : 'tx-m';
    if (d.pt) s.dataset.mpt = String(SIZES[d.pt].like ?? d.pt);
    s.innerHTML = mathHtml(d.latex, d.display);
    if (d.part) {
      // one line's part of an inline formula: its chunks, its spaces as the line set them
      const { b0, b1, spaces } = d.part;
      let sp = 0;
      s.querySelectorAll<HTMLElement>('.katex-html > .base').forEach((b, bi) => {
        const keep = bi >= b0 && bi <= b1;
        if (!keep) { sp += b.querySelectorAll(':scope > .mspace').length; b.remove(); return; }
        b.querySelectorAll<HTMLElement>(':scope > .mspace').forEach(m => { m.style.marginRight = `${(spaces[sp++] ?? 0) * px}px`; });
      });
    }
    // KaTeX's box: its top is h above the baseline, less what settle() found KaTeX's line box adds
    // (the same for the same formula at the same size, so found once)
    const fs = mathPt() * px, key = shiftKey(d), sh = SHIFT.get(key);
    s.style.cssText = `left:${d.x * px}px;top:${(d.y - d.h) * px + (sh ?? 0) * fs}px;font-size:${fs}px;height:${(d.h + d.d) * px}px`;
    s.dataset.y = String(d.y * px);
    if (sh === undefined) s.dataset.shift = key;
    if (d.id) s.dataset.id = d.id;
    if (d.from !== undefined) s.dataset.run = String(d.from);
    if (d.cell !== undefined) s.dataset.cell = String(d.cell);
    if (d.arrow !== undefined) s.dataset.arrow = String(d.arrow);
    if (d.side) s.dataset.side = d.side;
    if (d.turn) s.classList.add('tx-turn');
    return s;
  });
  if (d.k === 'img' && (!d.src || d.src.startsWith('pic:'))) {
    // a picture the page doesn't have yet (pasted LaTeX names it; open the project's .zip to bring it):
    // its place and its name, faintly, never printed
    const s = document.createElement('span');
    s.className = 'tx-img tx-nopic';
    s.textContent = d.file ?? '';
    s.style.cssText = `left:${d.x * px}px;top:${d.y * px}px;width:${d.w * px}px;height:${d.h * px}px`;
    return s;
  }
  if (d.k === 'img') {
    const s = document.createElement('img');
    s.className = 'tx-img';
    if (d.src && !d.src.startsWith('pic:')) s.src = d.src;
    s.style.cssText = `left:${d.x * px}px;top:${d.y * px}px;width:${d.w * px}px;height:${d.h * px}px`;
    return s;
  }
  if (d.k === 'path') {
    // an SVG in pt, scaled: overflow shows the whole path from its origin
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('class', d.under ? 'tx-path tx-gap' : d.cell !== undefined ? 'tx-path tx-ghost' : 'tx-path');
    s.setAttribute('width', '1'); s.setAttribute('height', '1');
    s.style.cssText = `left:${d.x * px}px;top:${d.y * px}px`;
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d.d);
    p.setAttribute('transform', `scale(${px})`);
    p.setAttribute('stroke-width', String(d.lw));
    if (d.dash) p.setAttribute('stroke-dasharray', d.dash);
    if (d.c) p.style.setProperty('--c', d.c);
    if (d.fill) p.classList.add('filled');
    if (d.alpha !== undefined) p.style.opacity = String(d.alpha);
    // a plot shows only what is inside its axes
    if (d.in) { s.classList.add('cut'); s.style.width = `${d.in[0] * px}px`; s.style.height = `${d.in[1] * px}px`; }
    s.appendChild(p);
    if (d.id) s.dataset.id = d.id;
    if (d.arrow !== undefined) s.dataset.arrow = String(d.arrow);
    if (d.cell !== undefined) s.dataset.cell = String(d.cell);
    return s as unknown as HTMLElement;
  }
  const s = document.createElement('span');
  s.className = d.k === 'box' ? 'tx-open' : 'tx-rule';
  s.style.cssText = `left:${d.x * px}px;top:${d.y * px}px;width:${d.w * px}px;height:${d.h * px}px`;
  return s;
}

/** once the pages are in the document: each formula moved so its baseline (a strut's bottom less its
 *  depth) is exactly where layout put it, whatever line box KaTeX's own CSS made around it */
const SHIFT = new Map<string, number>();
// a part's spaces (the line's stretch) move nothing up or down: left out, a line set again finds it
const shiftKey = (d: Extract<Draw, { k: 'math' }>) => `${sizeKey}|${d.display ? 'D' : 'T'}|${d.h.toFixed(3)}|${d.part ? `${d.part.b0}-${d.part.b1}` : ''}|${d.latex}`;
export function settle(root: HTMLElement) {
  const pages = (root.classList.contains('tx-page') ? [root] : [...root.querySelectorAll<HTMLElement>('.tx-page')]).filter(p => p.querySelector('.tx-m[data-shift]'));
  // every position read first, then every move written: one layout, not one per formula
  const moves: [HTMLElement, number][] = [];
  for (const page of pages) {
    const pr = page.getBoundingClientRect(), z = pr.width / (page.offsetWidth || 1) || 1;
    page.querySelectorAll<HTMLElement>('.tx-m[data-shift]').forEach(s => {
      const t = s.querySelector<HTMLElement>('.katex-html > .base > .strut'), key = s.dataset.shift!;
      delete s.dataset.shift;
      if (!t) return;
      const em = parseFloat(s.style.fontSize) || 1;
      const base = (t.getBoundingClientRect().bottom - pr.top) / z + (parseFloat(t.style.verticalAlign) || 0) * em;
      const dy = Number(s.dataset.y) - base;
      SHIFT.set(key, dy / em);
      if (Math.abs(dy) > 0.01) moves.push([s, dy]);
    });
  }
  for (const [s, dy] of moves) s.style.top = `${parseFloat(s.style.top) + dy}px`;
}
