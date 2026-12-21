// The one door between the page and Algebrix. The page knows only this; Algebrix implements it in
// ui/pageport.ts. Either side can be reworked freely as long as this holds (tests/doc.test.ts and
// e2e/page.e2e.mjs check it from both ends).

/** what a card in the menu above maths types: what it looks like, its name, and LaTeX ($ = cursor) */
export interface Suggestion { look: string; name: string; tex: string }

export interface WorkPort {
  /** maths drawn the way the stage draws it; eqX is where its = sits (for lining lines up), or null */
  draw(latex: string, size: number): { el: HTMLElement; eqX: number | null; w: number } | null;
  /** start working on this maths on the stage, as a new equation. Its work id, or an error */
  open(latex: string): { work: string } | { error: string };
  /** bring this work to the stage and give it the keyboard */
  focus(work: string): void;
  /** is this work still there (an equation can be deleted on the stage) */
  has(work: string): boolean;
  /** the line the work is on now: maths and the move that made it */
  current(work: string): { latex: string; rule: string } | null;
  /** a live view of the work's current line in host: it moves as the stage moves, and onLine hears
   *  each new line (host.dataset.eqx is where its = sits). Returns a stop */
  live(work: string, host: HTMLElement, size: number, onLine: (cur: { latex: string; rule: string }) => void): () => void;
  /** the notation cards for what is being typed (int, sum, lim, alpha…): what they replace and them */
  suggest(before: string, latex: string): { from: number; to: number; items: Suggestion[] } | null;
  /** is a claim the paper makes right: with rel, a rel b for every value (a link of a chain); with
   *  none, line b says what line a says (the same solutions). at: the values that show it isn't */
  check?(a: string, b: string, rel?: string): Checked;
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

/** what Algebrix tells the page */
export interface PageEvents {
  /** keep the work's lines on the page (its block, or a new one for work that has none): path is every
   *  step from the first line to the line you are on; the page adds the ones after the last it has.
   *  The number of lines added (a new block counts its first line) */
  keep(work: string, first: { latex: string }, path: { latex: string; rule: string; minor?: boolean }[]): number;
}
