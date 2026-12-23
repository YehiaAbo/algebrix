// How a card of C is made from a move of the engine: worked out already, and made again from the line as it is when you
// take it. The first argument is the tab it goes on.
import type { Eq } from '../engine/ast';
import { CheckedResult, isErr } from '../engine/moves';
import type { App } from './app';
import type { Tech } from './shared';

export type Card = Omit<Tech, 'group'>;
type Go = (e: Eq, sel: string | null) => CheckedResult;
type More = Partial<Card> & { tidies?: true; pitch?: number; off?: true };

/** the maker for the line eq with the aim sel (a line with the sign put over it, or the one on the stage).
 *  label null: as the step names itself. tidies: what it leaves is tidied up after. off: when it doesn't go, its key says
 *  why. True when it does */
export const stepper = (app: App, eq: Eq, sel: string | null, add: (tab: string, t: Card) => void) => (tab: string, k: string, label: string | null, go: Go, { tidies, pitch = 1.1, off, ...more }: More = {}): boolean => {
  const r = go(eq, sel), ok = !isErr(r);
  if (!ok && !off) return false;
  add(tab, { key: k, label: label ?? (ok ? r.label : 'work it out'), ok, ...(ok ? { move: r } : { why: r.error }), run: () => (tidies ? app.applyTidy(go(app.eq, app.sel), pitch) : app.apply(go(app.eq, app.sel), pitch)), ...more });
  return ok;
};
