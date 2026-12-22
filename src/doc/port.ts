// The one door between the page and Algebrix. The page knows only this; Algebrix implements it in
// ui/pageport.ts. Either side can be reworked freely as long as this holds (tests/doc.test.ts and
// e2e/page.e2e.mjs check it from both ends).

/** what a card in the menu above maths types: what it looks like, its name, and LaTeX ($ = cursor) */
export interface Suggestion { look: string; name: string; tex: string }

/** a line of the work: its maths and the move that made it (words, with maths between $). equal: it is an expression that equals the
 *  line before it, so a book writes = in front */
export interface WorkLine { latex: string; rule: string; equal?: true }

export interface WorkPort {
  /** maths drawn the way the stage draws it; eqX is where its = sits (for lining lines up), or null */
  draw(latex: string, size: number): { el: HTMLElement; eqX: number | null; w: number } | null;
  /** start working on this maths on the stage, as a new equation. Its work id, or an error. from: where it
   *  stands on screen, for it to go there from */
  open(latex: string, from?: DOMRect | null): { work: string } | { error: string };
  /** bring this work to the stage and give it the keyboard */
  focus(work: string): void;
  /** is this work still there (an equation can be deleted on the stage) */
  has(work: string): boolean;
  /** the line the work is on now: maths and the move that made it */
  current(work: string): WorkLine | null;
  /** a live view of the work's current line in host: it moves as the stage moves, and onLine hears
   *  each new line (host.dataset.eqx is where its = sits). Returns a stop */
  live(work: string, host: HTMLElement, size: number, onLine: (cur: WorkLine) => void): () => void;
  /** the notation cards for what is being typed (int, sum, lim, alpha…): what they replace and them */
  suggest(before: string, latex: string): { from: number; to: number; items: Suggestion[] } | null;
  /** is a claim the paper makes right: with rel, a rel b for every value (a link of a chain); with
   *  none, line b says what line a says (the same solutions). at: the values that show it isn't */
  check?(a: string, b: string, rel?: string): Checked;
  /** a derivation is playing on the page: its n-th line is there (0: it starts with its first; last: the final
   *  one), and the work it was kept from; null: it is over, or was cut short */
  played?(at: { n: number; last: boolean; latex: string; work?: string } | null): void;
  /** something was written on the page: what it says about the work on the stage may be different now */
  written(): void;
  /** the stage gives the keyboard back to the page */
  release(): void;
  /** the document was renamed: the work it belongs to takes the name */
  named(title: string): void;
  /** a new document, with a fresh work of its own (the page hears use() with its key) */
  fresh(): void;
  /** show every document (each is a work with its page) to open one */
  library(): void;
  /** the work behind this page, as data to save in a file with it (opaque to the page) */
  snapshot(): unknown;
  /** a work from a file becomes a new work of its own (the page hears use() with its key) */
  restore(work: unknown): void;
}

/** a claim checked: the same; loses or gains solutions; wrong; or unknown (can't be compared) */
export interface Checked { k: 'same' | 'loses' | 'gains' | 'wrong' | 'unknown'; at?: Record<string, number>; say?: string }

/** something on its way to the paper: a copy to fly there, the place, and what happens when it is there */
export interface Lands { copy: HTMLElement; place: () => DOMRect | null; land: () => void }

/** what Algebrix tells (and asks) the page */
export interface PageEvents {
  /** what the page says about this work: the equalities given in its problem. Null: it isn't on the page */
  said(work: string): { at: string; latex: string }[] | null;
  /** the line this work starts from, as the page has it now. Null: it isn't on the page */
  first(work: string): string | null;
  /** the work was played again, from another first line (as the page writes it, and as Algebrix does) or
   *  with other givens. had: the lines the page kept from it, as kept() gave them; now: what a line's step
   *  says now, null when there is no such step any more, undefined for a line that never was one */
  rewrite(work: string, first: { latex: string; from: string }, had: string, now: (line: string) => WorkLine | null | undefined): void;
  /** the lines the page kept from this work, as text */
  kept(work: string): string;
  /** keep the work's lines on the page (its block, or a new one for work that has none): path is every
   *  step from the first line to the line you are on; the page adds the ones after the last it has.
   *  The number of lines added (a new block counts its first line) */
  keep(work: string, first: { latex: string }, path: (WorkLine & { minor?: boolean })[]): number;
  /** the lines the page has from this work, as Algebrix says them, and whether the paper shows each. Null:
   *  it kept none */
  linesFrom(work: string): { latex: string; shown: boolean }[] | null;
  /** a line of the work left out of the paper, or put (back) where it belongs in the path. Whether it shows
   *  now, or null when it has to: the last line is where the work got to */
  choose(work: string, latex: string, path: (WorkLine & { minor?: boolean })[]): boolean | null;
  /** maths in hand at a point of the screen: the page opens where it would go. How wide it stands there, or 0
   *  when it isn't over the page */
  over(x: number, y: number, latex: string): number;
  /** let go over the page: it is written there. False when it wasn't over the page */
  drop(): boolean;
  /** the lines the page has from this work, for a copy of each to fly to: the copy, where it goes, and what
   *  to do when it is there (a line is out of sight until then). None when the paper isn't seen */
  landed(work: string): Lands[];
  /** a picture as LaTeX (pgfplots, which the page draws) becomes a figure: after what the page has of this work,
   *  else where you last wrote. One of the same thing (its caption's words) from the same work is drawn anew */
  figure(work: string | null, tex: string, caption: string): { done: 'new' | 'again' | 'same'; land?: Lands };
}
