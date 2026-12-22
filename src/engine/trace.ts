// Where a piece came from: the pieces it was, line by line back to the start. A piece keeps its name
// (its id) while it moves; what merged into it, or was copied there, is written on the step. Pure.
import { Eq, Node, children, find } from './ast';

/** a line of the work, and how the step that made it moved the pieces */
export interface Line { eq: Eq; fx?: { absorbs: [string, string][]; flights: { from: string; to: string }[] } }

const leaves = (n: Node, out: string[] = []): string[] => { const k = children(n); if (k.length) k.forEach(c => leaves(c, out)); else out.push(n.id); return out; };
const all = (n: Node, out: string[] = []): string[] => { out.push(n.id); children(n).forEach(c => all(c, out)); return out; };
const copied = (n: Node, out: string[] = []): string[] => { if (n.from) out.push(n.from); children(n).forEach(c => copied(c, out)); return out; };

/** for the piece `sel` of the last line: the smallest pieces it was in each line before it, the nearest
 *  line first, as far back as there are any */
export function cameFrom(lines: Line[], sel: string): string[][] {
  const out: string[][] = [];
  let now = find(lines[lines.length - 1].eq, sel), pieces: Node[] = now ? [now] : [];
  for (let i = lines.length - 1; i > 0 && pieces.length; i--) {
    const { fx } = lines[i], was = lines[i - 1].eq, mine = new Set(pieces.flatMap(p => all(p)));
    const back = [...mine, ...pieces.flatMap(p => copied(p)), ...(fx?.absorbs ?? []).filter(([, to]) => mine.has(to)).map(([from]) => from), ...(fx?.flights ?? []).filter(f => mine.has(f.to)).map(f => f.from)];
    // a sum that keeps its name while a term leaves it is not that term's past: only whole pieces count
    const seen = new Set<string>(), small = back.flatMap(id => { const n = find(was, id); return n && (!children(n).length || !mine.has(id)) ? leaves(n) : []; }).filter(id => !seen.has(id) && seen.add(id));
    out.push(small);
    pieces = small.map(id => find(was, id)!);
  }
  return out;
}
