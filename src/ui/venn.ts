// The Venn diagram of a line about sets, for the graph pane: which regions a piece holds, and drawing
// them. A set in one to three letters is its regions exactly, so aiming at a piece shades what it is,
// and two sides that differ show the very region where they do.
import { Eq, Node, relOf, isSet, walk, ALL, EMPTY } from '../engine/ast';
import { isSetEq, regionsOf, sameSet, counterexample, setAt, setLetters } from '../engine/sets';
import { toText } from '../engine/print';
import { mathMark } from './mathlabel';

/** shade: the regions filled; odd: the regions only one side has (a line that isn't true for all sets) */
export interface VennPic { letters: string[]; shade: number; odd: number; universe: boolean; what: string; note: string }

const mask = (n: Node, letters: string[]) => regionsOf(n, { letters, listed: [] }).reduce((s, b, i) => s | (b << i), 0);
const plain = (n: Node) => { let ok = true; walk(n, m => { if (m.k === 'set' && m.op === '{}') ok = false; }); return ok; };

/** what to draw for this line, with the piece aimed at; null when it isn't about sets drawn this way */
export function vennPicture(e: Eq, sel: string | null): VennPic | null {
  const letters = setLetters(e);
  const sets = isSetEq(e);
  if (!letters.length || (!sets && !has(e))) return null;
  if (letters.length > 3 || !plain(e)) return { letters: [], shade: 0, odd: 0, universe: false, what: '', note: letters.length > 3 ? `A diagram of circles shows up to three sets, and this has ${letters.length}.` : 'Lists of elements are worked out with s or e; the diagram is for sets named by a letter.' };
  let universe = false;
  walk(e, n => { if ((n.k === 'set' && n.op === 'ᶜ') || (n.k === 'sym' && n.name === ALL)) universe = true; });
  const aimed = counted(e, sel) ?? setAt(e, sel);
  const S = (n: Node) => mask(n, letters);
  if (aimed) return { letters, universe, shade: S(aimed), odd: 0, what: toText(aimed), note: `${mathMark(toText(aimed))} is shaded. Aim at another piece to see it.` };
  if (!sets) return { letters, universe, shade: 0, odd: 0, what: '', note: 'Aim at a piece between the bars to see what it counts.' };
  if (relOf(e) === 'expr') return { letters, universe, shade: S(e.lhs), odd: 0, what: toText(e.lhs), note: `${mathMark(toText(e.lhs))} is shaded. Aim at a piece of it to see just that.` };
  if (sameSet(e.lhs, e.rhs)) return { letters, universe, shade: S(e.lhs), odd: 0, what: toText(e.lhs), note: `Both sides are the same region: true for any ${letters.length > 1 ? 'sets' : 'set'} ${list(letters)}.` };
  const a = S(e.lhs), b = S(e.rhs), c = counterexample(e.lhs, e.rhs);
  const one = isEmptySide(e.rhs) ? `This says nothing is in the marked part.` : `True only when the marked part is empty: ${c!.text} is in just one side.`;
  return { letters, universe, shade: a & b, odd: a ^ b, what: toText(e), note: one };
}
const isEmptySide = (n: Node) => n.k === 'sym' && n.name === EMPTY;
const list = (v: string[]) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} and ${v[v.length - 1]}`);
const has = (e: Eq) => { let h = false; walk(e, n => { if (n.k === 'fn' && n.name === 'card') h = true; }); return h; };
/** |S| aimed at: what it counts */
function counted(e: Eq, sel: string | null): Node | null {
  let hit: Node | null = null;
  walk(e, n => { if (n.id === sel && n.k === 'fn' && n.name === 'card' && (isSet(n.arg) || n.arg.k === 'sym')) hit = n.arg; });
  return hit;
}

/* ---------------- drawing ---------------- */

export interface VennLook { a: string; ink: string; muted: string; odd: string; font: string }
interface Circle { x: number; y: number; r: number; name: string; lx: number; ly: number }

function circles(P: VennPic, W: number, H: number): Circle[] {
  const s = Math.min(W, H * 1.15), n = P.letters.length, r = s * (n === 1 ? 0.28 : n === 2 ? 0.25 : 0.215), d = r * 0.62, cx = W / 2, cy = H / 2 + (n === 3 ? r * 0.1 : 0);
  const at: [number, number][] = n === 1 ? [[0, 0]] : n === 2 ? [[-d, 0], [d, 0]] : [[-d, -d * 0.58], [d, -d * 0.58], [0, d * 1.16]];
  return at.map(([x, y], i) => {
    // the name just outside its circle, away from the others
    const l = Math.hypot(x, y) || 1, ux = n === 1 ? -0.72 : n === 2 ? (i ? 0.72 : -0.72) : i === 2 ? 0.86 : x / l * 0.9, uy = n < 3 ? -0.72 : i === 2 ? 0.62 : -0.62;
    return { x: cx + x, y: cy + y, r, name: P.letters[i], lx: cx + x + ux * (r + 15), ly: cy + y + uy * (r + 15) };
  });
}

/** how far each region has filled (0 to 1), and the colour it fills with */
export function drawVenn(c: CanvasRenderingContext2D, P: VennPic, W: number, H: number, fill: number[], odd: number[], look: VennLook, alpha: number) {
  const cs = circles(P, W, H), far = Math.hypot(W, H);
  const m = 12, ring = (q: Circle) => { c.beginPath(); c.arc(q.x, q.y, q.r, 0, 7); };
  const frame = () => { c.beginPath(); c.roundRect(m, m, W - 2 * m, H - 2 * m, 14); };
  for (let r = 0; r < 1 << cs.length; r++) for (const [amount, colour, strong] of [[fill[r], look.a, 0.5], [odd[r], look.odd, 0.62]] as const) {
    if (amount < 0.004) continue;
    c.save();
    // inside these circles and outside those: what is left is the region
    if (P.universe || r) { frame(); c.clip(); }
    cs.forEach((q, i) => {
      if ((r >> i) & 1) { ring(q); c.clip(); }
      else { c.beginPath(); c.rect(0, 0, W, H); c.arc(q.x, q.y, q.r, 0, 7); c.clip('evenodd'); }
    });
    // it fills from its own middle outwards
    const ins = cs.filter((_, i) => (r >> i) & 1), outs = cs.filter((_, i) => !((r >> i) & 1));
    const mean = (v: Circle[], k: 'x' | 'y') => v.reduce((s, q) => s + q[k], 0) / v.length;
    const x = ins.length ? mean(ins, 'x') + (outs.length ? (mean(ins, 'x') - mean(outs, 'x')) * 0.35 : 0) : W / 2, y = ins.length ? mean(ins, 'y') + (outs.length ? (mean(ins, 'y') - mean(outs, 'y')) * 0.35 : 0) : H / 2;
    c.globalAlpha = alpha * strong; c.fillStyle = colour;
    c.beginPath(); c.arc(x, y, amount * (ins.length ? cs[0].r * 2 : far), 0, 7); c.fill();
    c.restore();
  }
  c.globalAlpha = alpha;
  if (P.universe) { c.strokeStyle = look.muted; c.lineWidth = 1; frame(); c.stroke(); }
  c.lineWidth = 1.75; c.strokeStyle = look.ink;
  c.globalAlpha = alpha * 0.8;
  cs.forEach(q => { ring(q); c.stroke(); });
  c.globalAlpha = alpha;
  c.fillStyle = look.ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `italic 19px ${look.font}`;
  cs.forEach(q => c.fillText(q.name, q.lx, q.ly));
  if (P.universe) { c.fillStyle = look.muted; c.font = `16px ${look.font}`; c.fillText(ALL, W - m - 16, m + 18); }
  c.globalAlpha = 1;
}
export const bitsOf = (m: number, n: number) => Array.from({ length: 1 << n }, (_, i) => (m >> i) & 1);
