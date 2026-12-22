// Maths brought over from the stage in hand: the paper opens where it would go (drop.ts) and shows it
// there, set as the page sets it, until it is let go. Methods of Paper, put on Paper.prototype by paper.ts.
import { Doc, blockId } from './model';
import type { Stop } from './tex/caret';
import type { Page } from './tex/layout';
import { Drop, dropAt, put } from './drop';
import { dry, rowsOf } from './paperink';
import { motion } from './papertools';
import type { Paper } from './paper';

/** what is held over the paper: where it would go, and the pages as they stood before they opened for it
 *  (the pointer is read against those, so a line making room never moves the place away from under it) */
export interface Held { latex: string; x: number; y: number; id: string; drop: Drop; at: { id: string; run: number }; stops: Stop[][]; tops: Page['blocks'][] }

/** maths in hand at a point of the screen: the paper opens there. How wide it stands there, or 0 when that is not on the paper */
export function holdOver(this: Paper, x: number, y: number, latex: string): number {
  const over = document.elementFromPoint(x, y)?.closest('.tx-page'), n = over ? [...this.pagesEl.children].indexOf(over) : -1;
  if (n < 0) { if (this.held) { this.held = null; this.draw(); } return 0; }
  const r = over!.getBoundingClientRect(), z = r.width / ((over as HTMLElement).offsetWidth || 1) * this.px;
  const base = this.held ?? { stops: this.stopsOf(), tops: this.topsOf() };
  const drop = dropAt(this.h.doc(), base.stops[n] ?? [], base.tops[n] ?? [], n, (x - r.left) / z, (y - r.top) / z);
  if (this.held) Object.assign(this.held, { x, y });
  if (drop && JSON.stringify(drop) !== JSON.stringify(this.held?.drop)) {
    // from one gap to another of the same paragraph: only that one is set again
    const was = this.held?.drop, id = drop.k === 'words' ? drop.at.id : null;
    if (id && (!was || (was.k === 'words' && was.at.id === id))) this.fastId = id;
    this.held = { id: blockId(), at: { id: '', run: 0 }, ...this.held, latex, x, y, drop, stops: base.stops, tops: base.tops };
    this.draw();
  }
  return this.held ? this.placeOf(this.held.at.id, this.held.at.run)?.width ?? 0 : 0;
}

/** the document with what is held in it */
export function withHeld(this: Paper, doc: Doc): Doc {
  const h = this.held;
  if (!h) return doc;
  const d = { ...doc, blocks: doc.blocks.map(b => (h.drop.k === 'words' && b.id === h.drop.at.id && b.k === 'p' ? { ...b } : b)) };
  h.at = put(d, h.drop, h.latex, h.id);
  return d;
}
/** it is in the stage's colour while it is only held there */
export function lightHeld(this: Paper) {
  const at = this.held?.at;
  this.pagesEl.querySelectorAll<HTMLElement>('.tx-held, .tx-m[data-id]').forEach(e => e.classList.toggle('tx-held', e.dataset.id === at?.id && Number(e.dataset.run ?? 0) === at?.run));
}

/** let go: it is written there, and its ink dries. Which block has it */
export function letGo(this: Paper): string | null {
  const h = this.held;
  if (!h) return null;
  this.held = null;
  const at = put(this.h.doc(), h.drop, h.latex, h.id);
  this.h.changed(true);
  this.draw();
  const row = motion() && rowsOf(this.pagesEl, at.id).find(r => Number(r.els[0].dataset.run ?? 0) === at.run);
  // (in a sentence, the words beside it are not its name)
  if (row) dry({ ...row, names: [] }, 0);
  return at.id;
}
