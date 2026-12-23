// How a card of C is made from a move of the engine: one that is worked out already (step), and one that is yours to
// fill in (says). Each is made again from the line as it is when you take it. The first argument is the tab it goes on.
import type { Eq } from '../engine/ast';
import { Checked, CheckedResult, isErr } from '../engine/moves';
import type { App } from './app';
import type { Tech } from './shared';

export type Card = Omit<Tech, 'group'>;
/** a choice of yours, worked out: the step (side: the letter it brings in, to put back at the end) */
export type Own = CheckedResult | { move: Checked; side?: Eq };
type Go = (e: Eq, sel: string | null) => CheckedResult;

/** the makers for the line eq with the aim sel (a line with the sign put over it, or the one on the stage) */
export function hands(app: App, eq: Eq, sel: string | null, add: (tab: string, t: Card) => void) {
  return {
    /** label null: as the step names itself. tidies: what it leaves is tidied up after. off: its card is there also when it
     *  doesn't go. True when it does */
    step(tab: string, k: string, label: string | null, go: Go, { tidies, pitch = 1.1, off, ...more }: Partial<Card> & { tidies?: true; pitch?: number; off?: true } = {}): boolean {
      const r = go(eq, sel), ok = !isErr(r);
      if (!ok && !off) return false;
      add(tab, { key: k, label: label ?? (ok ? r.label : 'work it out'), ok, ...(ok ? { move: r } : { why: r.error }), run: () => (tidies ? app.applyTidy(go(app.eq, app.sel), pitch) : app.apply(go(app.eq, app.sel), pitch)), ...more });
      return ok;
    },
    /** bare: what Enter alone does. pic: how the picture is told of it */
    says(tab: string, k: string, label: string, prompt: string, hint: string, go: (e: Eq, sel: string | null, text: string) => Own, { bare, pic }: { bare?: () => void; pic?: NonNullable<Tech['ask']>['pic'] } = {}) {
      add(tab, { key: k, near: true, here: true, label, ok: true, run: () => {}, ask: {
        prompt, hint: `like ${hint}`, ...(bare ? { bare } : {}), ...(pic ? { pic } : {}),
        makes: text => { const r = go(eq, sel, text); return 'error' in r ? r : 'move' in r ? r.move.eq : r.eq; },
        run: text => { const r = go(app.eq, app.sel, text); if ('error' in r) return app.refuse(r.error); app.takeOwn('move' in r ? r : { move: r }); },
      } });
    },
  };
}
