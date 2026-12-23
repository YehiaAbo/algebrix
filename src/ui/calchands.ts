// How a card of C is made from a move of the engine: one that is worked out already (step), one that is certain to go
// and is worked out when it is drawn (surely), and one that is yours to fill in (says). Each is made again from the
// line as it is when you take it.
import { Eq, add as plus, eq as mkEq, frac, mul, neg, num, sym } from '../engine/ast';
import { Checked, CheckedResult, isErr } from '../engine/moves';
import type { App } from './app';
import type { Tech } from './shared';

export type Card = Omit<Tech, 'group'>;
/** a choice of yours, worked out: the step (side: the letter it brings in, to put back at the end) */
export type Own = CheckedResult | { move: Checked; side?: Eq };
type Go = (e: Eq, sel: string | null) => CheckedResult;

/** what a card draws for a number of yours on top and bottom, and one added and taken away */
export const TIMES = mkEq(mul([sym('f'), frac(sym('□'), sym('□'))]), num(0), 'expr'), PLUS = mkEq(plus([sym('f'), sym('□'), neg(sym('□'))]), num(0), 'expr');

/** the makers for the line eq with the aim sel (a line with the sign put over it, or the one on the stage) */
export function hands(app: App, eq: Eq, sel: string | null, add: (row: string, t: Card) => void) {
  return {
    /** label null: as the step names itself. tidies: what it leaves is tidied up after. True when there is one */
    step(row: string, k: string, label: string | null, go: Go, { tidies, pitch = 1.1, ...more }: Partial<Card> & { tidies?: true; pitch?: number } = {}): boolean {
      const r = go(eq, sel);
      if (isErr(r)) return false;
      add(row, { key: k, label: label ?? r.label, ok: true, move: r, run: () => (tidies ? app.applyTidy(go(app.eq, app.sel), pitch) : app.apply(go(app.eq, app.sel), pitch)), ...more });
      return true;
    },
    surely(row: string, k: string, label: string, go: Go) {
      let r: CheckedResult | undefined;
      add(row, { key: k, near: true, label, ok: true, get move() { return (r ??= go(eq, sel)); }, run: () => app.apply(go(app.eq, app.sel), 1.05) });
    },
    /** face: what its card draws until you have said it */
    says(row: string, k: string, label: string, prompt: string, hint: string, face: () => Eq | null, go: (e: Eq, sel: string | null, text: string) => Own) {
      add(row, { key: k, near: true, here: true, label, ok: true, face, run: () => {}, ask: {
        prompt, hint: `like ${hint}`,
        makes: text => { const r = go(eq, sel, text); return 'error' in r ? r : 'move' in r ? r.move.eq : r.eq; },
        run: text => { const r = go(app.eq, app.sel, text); if ('error' in r) return app.refuse(r.error); app.takeOwn('move' in r ? r : { move: r }); },
      } });
    },
  };
}
