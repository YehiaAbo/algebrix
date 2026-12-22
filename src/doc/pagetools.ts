// What the page's files share: reading blocks back from what is on screen, ranges, small conversions.
import { Doc, Block, MBlock, Run, relAt, lhsOf } from './model';
import { Suggestion } from './port';
import { MathField } from '../ui/mathfield';
import { escapeHtml } from '../ui/shared';
import { mathHtml } from './tex/render';

/** what a paper writes upright besides sin, ln, lim…: \det A, \max, \ker T (inf is ∞ when typed, so not here) */
export const OPERATORS = 'det dim ker max min gcd lcm deg arg sup hom Pr lg arcsec arccsc arccot sech csch coth';

export const STORE = 'algebrix.page';
/** run when the browser has a spare moment (at the latest after wait ms) */
export const idle = (f: () => void, wait = 2000) => ('requestIdleCallback' in window ? requestIdleCallback(() => f(), { timeout: wait }) : setTimeout(f, 0));
/** an Algebrix document file: the page and the work behind it, together */
export interface DocFile { algebrix: 1; doc: Doc; work?: unknown }
const ICON: Record<string, string> = {
  undo: '<path d="M7 8H13a4 4 0 0 1 0 8H9"/><path d="M9.5 5.5 7 8l2.5 2.5"/>',
  redo: '<path d="M13 8H7a4 4 0 0 0 0 8h4"/><path d="M10.5 5.5 13 8l-2.5 2.5"/>',
  ul: '<circle cx="5" cy="6" r="1.1"/><circle cx="5" cy="10" r="1.1"/><circle cx="5" cy="14" r="1.1"/><path d="M8.5 6H16M8.5 10H16M8.5 14H16"/>',
  ol: '<path d="M4 5h1.2v3M4 8h2.4M4 12.2c.4-.6 2-.7 2 .3 0 .8-2 1.4-2 2.3h2.2"/><path d="M8.5 6H16M8.5 10H16M8.5 14H16"/>',
  link: '<path d="M8.5 11.5a3 3 0 0 0 4.2 0l2.3-2.3a3 3 0 0 0-4.2-4.2l-1 1"/><path d="M11.5 8.5a3 3 0 0 0-4.2 0L5 10.8A3 3 0 0 0 9.2 15l1-1"/>',
  pic: '<rect x="3" y="4.5" width="14" height="11" rx="1.5"/><circle cx="7.5" cy="8.5" r="1.3"/><path d="M3.5 14l4-3.5 3 2.5 2.5-2 3.5 3"/>',
  box: '<rect x="3.5" y="4" width="13" height="12" rx="2"/><path d="M6.5 7.5h4"/><path d="M6.5 10.5h7M6.5 13h5"/>',
};
export const svg = (k: string) => `<svg viewBox="0 0 20 20" aria-hidden="true">${ICON[k]}</svg>`;

/** where the cursor is, for the toolbar and the menus */
export type Where = { kind: 'text'; el: HTMLElement } | { kind: 'math'; el: HTMLElement; f: MathField; row: number; inline: boolean } | null;
export type Sug = { from: number; to: number; items: Suggestion[]; i: number; f: MathField };
export type Item = { label: string; keys?: string; run: () => void; on?: boolean } | 'sep';

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** a run of text with its marks, as the editor shows it */
export function marked(r: { s: string; b?: true; i?: true; u?: true; href?: string }): Node {
  let n: Node = document.createTextNode(r.s);
  if (r.u) { const e = document.createElement('u'); e.append(n); n = e; }
  if (r.i) { const e = document.createElement('i'); e.append(n); n = e; }
  if (r.b) { const e = document.createElement('b'); e.append(n); n = e; }
  if (r.href) { const e = document.createElement('a'); e.href = r.href; e.title = `${r.href}  (Ctrl+click opens it)`; e.append(n); n = e; }
  return n;
}

/** where the first = (or other relation) of a maths field sits from its left edge, if it has one */
export function relX(host: HTMLElement): number | null {
  const left = host.getBoundingClientRect().left;
  const root = host.querySelector('.mq-root-block');
  if (!root) return null;
  for (const c of root.children) {
    const t = (c.textContent ?? '').trim();
    if (/^(=|<|>|≤|≥|≠|≈)$/.test(t)) return c.getBoundingClientRect().left - left;
  }
  return null;
}

export function caretTo(el: HTMLElement, where: 'start' | 'end') {
  const r = document.createRange();
  r.selectNodeContents(el);
  r.collapse(where === 'start');
  const s = getSelection()!;
  s.removeAllRanges(); s.addRange(r);
}

export function caretAfterChild(el: HTMLElement, i: number) {
  const r = document.createRange();
  r.setStart(el, Math.min(i, el.childNodes.length));
  r.collapse(true);
  const s = getSelection()!;
  s.removeAllRanges(); s.addRange(r);
}

export function caretAtEdge(el: HTMLElement, edge: 'start' | 'end'): boolean {
  const s = getSelection();
  if (!s?.rangeCount || !s.isCollapsed) return false;
  const r = s.getRangeAt(0), all = document.createRange();
  all.selectNodeContents(el);
  if (edge === 'start') all.setEnd(r.startContainer, r.startOffset); else all.setStart(r.endContainer, r.endOffset);
  const frag = all.cloneContents();
  return !frag.textContent && !frag.querySelector?.('.pm');
}

export function insertAtCaret(node: Node) {
  const s = getSelection()!;
  if (!s.rangeCount) return;
  const r = s.getRangeAt(0);
  r.deleteContents();
  r.insertNode(node);
  r.setStartAfter(node);
  r.collapse(true);
  s.removeAllRanges(); s.addRange(r);
}

/** the inline maths right beside the caret on that side, if any */
export function mathBeside(s: Selection, dir: 1 | -1): HTMLElement | null {
  const r = s.getRangeAt(0);
  let node: Node | null = null;
  const c = r.startContainer, o = r.startOffset;
  if (c.nodeType === Node.TEXT_NODE) {
    if (dir > 0 && o === (c.textContent ?? '').length) node = c.nextSibling;
    if (dir < 0 && o === 0) node = c.previousSibling;
  } else node = c.childNodes[dir > 0 ? o : o - 1] ?? null;
  return node instanceof HTMLElement && node.classList.contains('pm') ? node : null;
}

/** a new block grows in from nothing (height and ink together), never just appears */
export function grow(el: HTMLElement | undefined) {
  if (!el) return;
  const h = el.offsetHeight;
  el.animate([{ height: '0px', opacity: 0 }, { height: `${h}px`, opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.3,.6,.2,1)' });
}

/** a drawn line shown from its relation on (its left side left out, as under the same left side above) */
export const bareClip = (eqX: number, px: number) => `inset(-50% -50% -50% ${Math.max(0, eqX - px * 0.55)}px)`;

/** a line of maths as an equation Algebrix can read: the left side of the line above it (or the
 *  expression it is) when it starts at =, and the full stop or comma that ends a displayed line in a book left off */
export function workable(rows: string[], k: number): string {
  let latex = rows[k].trim().replace(/(?:\\[,;!: ]|\\quad|\\qquad|~|\s)*[.,;]\s*$/, '').trim();
  if (relAt(latex) === 0) for (let j = k - 1; j >= 0; j--) { const l = relAt(rows[j]) < 0 ? rows[j].trim() : lhsOf(rows[j]); if (l) { latex = `${l}${latex}`; break; } }
  return latex;
}

/** a move's name with the maths between its $ drawn */
export const nameHtml = (rule: string) => rule.split(/(\$[^$]*\$)/).map((p, k) => (k % 2 ? mathHtml(p.slice(1, -1), false) : escapeHtml(p))).join('');

/** the last row of a derivation (or row k), as the stage would say it: in full, or, when an expression is being
 *  worked out (x² + y², then = 29), only what it has come to */
export function lastLine(b: MBlock, k = b.lines.length): string {
  const rows = [b.latex, ...b.lines.map(l => l.latex)];
  return relAt(b.latex) < 0 && relAt(rows[k].trim()) === 0 ? workable([rows[k].trim().replace(/^=\s*/, '')], 0) : workable(rows, k);
}
/** a line from the stage as the page writes it under the one before: = in front of what an expression has
 *  come to, and only = the rest when the left side is the same as above */
export function asRow(line: { latex: string; equal?: true }, last: string): string {
  const at = relAt(line.latex);
  if (at < 0) return line.equal ? `=${line.latex}` : line.latex;
  return at > 0 && lhsOf(line.latex) === lhsOf(last) ? line.latex.slice(at) : line.latex;
}

/** a picture made small enough to keep in the page: at most 1600px wide, PNG kept for drawings */
export async function shrink(f: File): Promise<string>;
export async function shrink(f: File, shape: true): Promise<{ src: string; ar?: number }>;
/** a picture as a data URL, at most 1600 px across (shape: and its height over its width). A large
 *  PNG from a zip of many becomes a JPEG on white, as it prints, so a book's figures fit in storage */
export async function shrink(f: File, shape?: true): Promise<string | { src: string; ar?: number }> {
  const url = await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(f); });
  const img = new Image();
  await new Promise(ok => { img.onload = ok; img.onerror = ok; img.src = url; });
  const ar = img.naturalWidth ? img.naturalHeight / img.naturalWidth : undefined;
  const out = (src: string) => (shape ? { src, ...(ar ? { ar } : {}) } : src);
  const max = 1600;
  if (!img.naturalWidth || (img.naturalWidth <= max && f.size < (shape ? 300_000 : 600_000))) return out(url);
  const k = Math.min(1, max / img.naturalWidth);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d')!;
  if (shape) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0, c.width, c.height);
  return out(f.type === 'image/png' && !shape ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88));
}

/** a .zip of files as they are (stored, not compressed): what Overleaf's upload takes */
export function zip(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (d: Uint8Array) => { let c = 0xffffffff; for (const x of d) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const parts: Uint8Array[] = [], central: Uint8Array[] = [];
  let off = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name), c = crc(f.data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint32(14, c, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, name.length, true);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
    cd.setUint32(16, c, true); cd.setUint32(20, f.data.length, true); cd.setUint32(24, f.data.length, true); cd.setUint16(28, name.length, true); cd.setUint32(42, off, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    central.push(new Uint8Array(cd.buffer), name);
    off += 30 + name.length + f.data.length;
  }
  const size = central.reduce((n, x) => n + x.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, x) => n + x.length, 0));
  let at = 0;
  for (const x of all) { out.set(x, at); at += x.length; }
  return out;
}

/** a footnote in the editor: its mark, its words on hover; kept whole (its runs ride along as data) */
export function noteEl(r: Extract<Run, { t: 'note' }>): HTMLElement {
  const el = document.createElement('sup');
  el.className = 'pnote';
  el.contentEditable = 'false';
  el.dataset.note = JSON.stringify(r);
  el.textContent = '*';
  el.title = r.runs.map(x => (x.t === 'text' ? x.s : x.t === 'math' ? `$${x.latex}$` : '')).join('');
  return el;
}

/** a document read again from its LaTeX: the blocks that came back the same before and after the
 *  change are the blocks the page had (their ids, so what was set for them is set again at once) */
export function keepSame(old: Block[], now: Block[]): Block[] {
  // (the same but for ids: a box's blocks name their head by an id that is new on every read)
  const key = (a: Block) => { const { id: _a, box: ba, ...x } = a; void _a; return (ba ? 'B' : '') + JSON.stringify(x); };
  const ko = old.map(key), kn = now.map(key);
  // (boxes name their blocks by the head's id: a kept head's blocks keep its id)
  let i = 0, j = 0;
  while (i < old.length && i < now.length && ko[i] === kn[i]) i++;
  while (j < old.length - i && j < now.length - i && ko[old.length - 1 - j] === kn[now.length - 1 - j]) j++;
  // between them (edits in several places): each new block takes the next old one that says the same, in order
  const match = new Map<number, number>(), left = new Map<string, number[]>();
  for (let k = i; k < old.length - j; k++) (left.get(ko[k]) ?? left.set(ko[k], []).get(ko[k])!).push(k);
  let last = i - 1;
  for (let k = i; k < now.length - j; k++) {
    const q = left.get(kn[k]);
    while (q?.length && q[0] <= last) q.shift();
    if (q?.length) { last = q.shift()!; match.set(k, last); }
  }
  const ids = new Map<string, string>();
  const out = now.map((b, k) => {
    const o = k < i ? old[k] : k >= now.length - j ? old[old.length - (now.length - k)] : match.has(k) ? old[match.get(k)!] : null;
    if (o) { if (b.id !== o.id) ids.set(b.id, o.id); return o; }
    return b;
  });
  // each block in the box its new reading puts it in, by the id that head has now
  const heads = new Set(out.filter(b => b.k === 'box').map(b => b.id));
  return out.map((b, k) => {
    const want = now[k].box === undefined ? undefined : ids.get(now[k].box!) ?? now[k].box;
    if (b.box === want || (want && !heads.has(want))) return b;
    return { ...b, box: want } as Block;
  });
}
