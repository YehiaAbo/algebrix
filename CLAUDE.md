# Algebrix

Keyboard-first math workbench: the stage (select pieces of an equation, apply checked moves, a tree of
steps) and the paper (a LaTeX document set exactly as pdflatex sets it, written on in place, whose
maths can go to the stage and back). Read in this order, and only as far as the task needs:
1. `docs/ARCHITECTURE.md`: the map (layers, life of a key press, every menu, the paper and its LaTeX
   pipeline in 6.3, where it hurts, recipes for common changes; a test keeps every file on it). Start here for any code change.
2. `docs/CORE.md`: what must always hold (north star, feel targets, core mechanics, the user's design rules).
3. `docs/HISTORY.md`: why, by date (detailed to 11-22, then one paragraph per round). Only when a
   decision needs its background.

Commands: `npm test` (unit, ~20 s) · `npm run build` (types + single-file build) · `npm run e2e`
(`npm run e2e -- page` for one file) · `npm run chaos` (after a build; random play of the real app) ·
`npm run bank` (book and competition problems through `e`; `npm run steps -- "problem"` prints the steps
of one) · `npm run player` (book problems by keys) ·
`npm run corpus` (real papers pasted cold; counts may only go down).

Guards that run on their own: a Stop hook (`.claude/hooks/check.sh`) type-checks and runs the unit
tests related to what you changed (and the corpus, for paper code) before a turn can end; GitHub
Actions runs unit, corpus, build, e2e and chaos on every push (`.github/workflows/test.yml`). A blocked stop means fix it, not work around it.

Hard rules:
- `src/engine/` and every file marked "Pure" are pure (no DOM) and test-first. Never ship a move that
  is not covered by the numeric equivalence check (`checked()` in `engine/moves.ts`).
- A technique must be doable with the general moves; a shortcut only plays them into the tree
  (`docs/specs/2026-11-20-general-moves.md`).
- Never break a core keyboard mechanic (`docs/CORE.md`). Feel is the first priority: no lag, every key
  animates with `SMOOTH`, no plain fades (skill `motion`).
- No UI framework. Fix the cause where the property is decided, not the symptom where it showed up.
  A LaTeX fix is general: it must hold across the whole corpus, never be written for one paper.
- Done means: unit tests, build, e2e, chaos (and `npm run corpus` for paper or LaTeX changes) all
  pass, and the change was tried in the real build (skill `edge-cases`).
- Every visible change: an e2e test that presses the real keys, and screenshots at the user's window
  (1250 × 850) in both themes, dark first, next to what the user already likes. This is the one place
  this rule is written; the skills point here.

How to decide (the user, 2026-11-28: "if I don't tell you exactly, you take the worst option"):
1. What the user reported is fixed first, before any plan of your own. Never park a reported bug
   behind a refactor slice.
2. Existing keys and menus keep their behaviour unless the user asked. A change to one is a question
   on a decision card, not a surprise. A refactor keeps behaviour exactly.
3. Everything else, build it without asking (the user, 2026-11-30 and 2026-12-03): finish the ask in
   the general case, add the adjacent cases and small touches a proud author would, and list them in
   the reply as "added without asking". Never stop and wait on a question you can answer by trying.
4. When the look is open, copy what the user already likes rather than inventing. Fewer options on
   screen beats more. For a new visible feature, a moving mockup before real code.
5. Any problem you do, do by the real keys as the user would, and be as picky as they are: list everything that annoys
   in `playtest/FRICTION.md` (what, why), and bring a general fix for each before you call it done (2026-12-23).
6. Say which reading of an ask you took. Before coding, write the check that will prove it worked.
   Remove what your change made unused; mention other dead code rather than deleting it.

Skills in `.claude/skills/`: `microdesign` (before any new visible behaviour), `motion` (any animation),
`edge-cases` (before calling anything done, stage and paper), `playtest` (book problems by keyboard),
`design-review` (polish rounds). Agent `corpus-triage` (`.claude/agents/`) runs the paper corpus and
returns failures grouped by cause, so its long output stays out of the thread.
Sound sets and looks: one file in `src/packs/` (`docs/EXTENDING.md`).
