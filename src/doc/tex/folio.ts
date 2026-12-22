// The head and foot a preamble asks each page to have: \pagestyle, and fancyhdr's \lhead … \rfoot,
// \fancyhead[L]{…}, \fancyhf{} and \fancypagestyle. Pure: it reads them; layout.ts sets them.
import { group } from '../braces';

export type PageStyle = 'plain' | 'empty' | 'headings' | 'fancy';
type Three = [string, string, string];
/** what stands at the left, in the middle and at the right, as LaTeX, and how thick the rules between them and the text are */
export interface Folio { head: Three; foot: Three; headRule: number; footRule: number }
export interface Folios { style: PageStyle | null; fancy: Folio; /** \fancypagestyle{plain}: what the first page under a title has */ plain: Folio | null }

const isStyle = (s: string): PageStyle | null => (/^(?:plain|empty|headings|fancy)$/.test(s) ? s as PageStyle : s === 'myheadings' ? 'empty' : null);
const copy = (f: Folio): Folio => ({ ...f, head: [...f.head], foot: [...f.foot] });

export function foliosOf(pre: string): Folios {
  pre = pre.replace(/(^|[^\\])%.*$/gm, '$1');
  // (fancyhdr's own: the subsection at the left, the section at the right, the number in the middle of the foot)
  const out: Folios = { style: null, fancy: { head: ['\\textsl{\\rightmark}', '', '\\textsl{\\leftmark}'], foot: ['', '\\thepage', ''], headRule: 0.4, footRule: 0 }, plain: null };
  read(pre, out, out.fancy);
  return out;
}

const COMMAND = /\\(?:([lcr])(head|foot)|fancy(head|foot|hf)|(pagestyle)|(fancypagestyle)|renewcommand\s*\{?\s*\\(head|foot)rulewidth\s*\}?)(?![a-zA-Z])\s*(?:\[([^\]]*)\])?\s*\{/g;
function read(pre: string, out: Folios, to: Folio) {
  const re = new RegExp(COMMAND);
  for (let m; (m = re.exec(pre));) {
    const [, side, part, where, style, own, rule, opt] = m, [arg, e] = group(pre, m.index + m[0].length - 1);
    re.lastIndex = e;
    if (style) out.style = isStyle(arg.trim()) ?? out.style;
    else if (own) {
      // \fancypagestyle{plain}{…}: from what fancy is there
      const [body, end] = pre[e] === '{' || /^\s*\{/.test(pre.slice(e)) ? group(pre, pre.indexOf('{', e)) : ['', e], f = copy(to);
      re.lastIndex = end;
      if (arg.trim() === 'plain') { read(body, out, f); out.plain = f; }
    } else if (rule) { const w = Number(/^\s*([\d.]+)\s*pt/.exec(arg)?.[1] ?? NaN); if (Number.isFinite(w)) to[rule === 'head' ? 'headRule' : 'footRule'] = w; }
    else if (side) to[part as 'head' | 'foot']['lcr'.indexOf(side)] = arg.trim();
    else for (const at of (opt ?? '').split(',').map(x => x.trim().toLowerCase())) {
      // (one-sided: every page is an odd one)
      if (at.includes('e') && !at.includes('o')) continue;
      const sides = [0, 1, 2].filter(k => !/[lcr]/.test(at) || at.includes('lcr'[k]));
      for (const p of ['head', 'foot'] as const) if (where === p || where === 'hf' && (!/[hf]/.test(at) || at.includes(p[0]))) for (const k of sides) to[p][k] = arg.trim();
    }
  }
}
