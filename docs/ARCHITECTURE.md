# Algebrix architecture

The map of the code: how a key press becomes animated math, what each file owns, where it hurts today,
and recipes for common changes. Read this before changing code.

- What the product must be and feel like: `docs/CORE.md`. Why things are the way they are: `docs/HISTORY.md`.
- As of 2026-12-22 (v98). Every source file is named here; `tests/map.test.ts` fails when one isn't, so a
  new file comes with its line in this map.

---

## 1. Layers

```
 keyboard / mouse
        │
  src/ui/        App (state, modes, menus, boxes, rail, tree, finder, manual)   DOM, sound, storage
        │  calls pure functions, gets back results
  src/engine/    AST, parser, moves, forms, calculus, matrices, sets, safety net   no DOM, unit-tested
        │  returns a new Eq + "hints" (what merged, what flew where)
  src/render/    layout (tree → glyphs keyed by node id) + Stage (FLIP animation)
  src/story/     the pictures C plays: what a move does to an area, a slope, a sum, a system
  src/graph/     what a line of work looks like: curves, regions, surfaces, arrows, bars, sets
  src/doc/       the page: a LaTeX document set as pdflatex sets it, written on in place
```

| Layer | Size | Rule |
|---|---|---|
| `src/engine/` | 16.8k lines | Pure algebra. No DOM. Test-first (`npm test`). Every step it returns must pass the numeric check. |
| `src/render/` | 0.9k | Turns a tree into positioned glyphs; animates between two layouts by glyph key. |
| `src/ui/` | 9.2k | The app. `App` class plus "parts" (files whose functions are copied onto `App.prototype`). |
| `src/story/` | 0.7k | The pictures in C: what a calculus or matrix move does, drawn from the equation itself. Told what to draw by `ui/hub.ts`. |
| `src/graph/` | 2.9k | The graph section. Told what to draw by `ui/graphwork.ts`; a change made in it goes back the same way. |
| `src/doc/` | 10.8k | The page. Knows Algebrix only through `doc/port.ts`; never imports `ui/app`. |
| `src/packs/` | 0.5k | Sound sets and looks, one file each, listed in `index.ts`, typed in `types.ts` (`docs/EXTENDING.md`). |
| `src/vendor/mathquill` | vendored | Desmos's MathQuill fork. Only `ui/mathfield.ts` touches it. |
| `src/style.css` | one file | All styling, theme tokens on `:root`. `src/main.ts` starts everything. |

A class that grew past one file is split into **parts**: `export function x(this: App, …)` in a file by
concern, assigned to the prototype at the bottom of the class's own file. `App`, `Page` and `Paper` work this way.

Tests: `tests/` (unit, about 18 s), `e2e/` (one file per area, the real app in Chromium by keys and
mouse), `stress/chaos.mjs` (seeded random play of the built app), `playtest/bank.mjs` (book and
competition problems through `e`), `playtest/player.mjs` (the same by keys), `scripts/corpus/` (real papers
pasted cold), `playtest/steps.mjs "problem"` (every step `e` takes on one problem), `playtest/byhand.mjs 'line' 'keys'` (one derivation,
every press timed; what annoys goes in `playtest/FRICTION.md`).

## 2. Life of a key press

Example: the aim is on `3` in `2x + 3 = 7` and the person presses `m`.

1. `ui/keys.ts key()` routes by mode. In solve mode `m` is in `MOVE_KEYS` (`ui/shared.ts`).
2. It calls `moveAny(eq, sel)` (`engine/wrap.ts`), which builds a `MoveOk`: the new `Eq`,
   a label ("move across"), `hints` (which glyphs merge into which, which fly where), `factor`
   (how lhs − rhs scaled), optional `conditions`, `select` (what to aim at after).
3. The engine runs `checked(before, result)` (`engine/moves.ts`): the relation is recomputed and
   `verify()` evaluates both equations at seeded sample points. A mismatch becomes `{ error }`. What
   passes is typed `Checked`, the only kind of move `App.apply` and `sheet.addStep` accept.
4. `App.apply(result)` (`ui/app.ts`): refusal → resist + low sound + reason in the bar. Otherwise
   `sheet.addStep` records the step (undo, redo, conditions, the work tree), `nav.aimAfter` moves the
   aim onto what changed, then `renderAll` draws.
5. `renderMain` → `render/layout.ts layout(eq)` gives glyphs whose keys come from node ids →
   `Stage.show(layout, transition)` moves glyphs with the same key (FLIP from where they are now, so a
   fast second key retargets instead of waiting), flies absorbed pieces into what took them, and
   grows new ones from their source. One easing curve for everything: `SMOOTH` in `render/stage.ts`.
6. Then the move's name bubble, the sound, the tree strip, the graph (after the move), and `save()`.

Undo plays the same step's stored `fx` backwards (`Step.fx`), so it shows the mechanics in reverse.

## 3. Core data

- **Node** (`engine/ast.ts`): a tagged union (`num, sym, add, mul, neg, frac, pow, sqrt, fn, call,
  deriv, lim, int, at, sum, vec, grad, eq`). Every node has a stable `id`. Moves keep ids of pieces
  that survive, which is what makes animation and aim-following work. `key(n)` is a structural key
  (ids ignored) used for "same expression" tests and caches.
- **Eq**: `{ lhs, rhs, rel }`; `rel` is `=`, an inequality, `expr` (just an expression), `≟` (a proof
  goal) or `def` (a definition like `I(t) = …`).
- **MoveOk / MoveResult** (`engine/moves.ts`): what every move, form and technique returns.
  `Form` (`engine/forms.ts`) is a `MoveOk` with a `name` and a `chord` key.
- **Sheet / Slot / Step** (`ui/sheet.ts`, `ui/shared.ts`): up to nine equations (slots). A slot has the
  line of steps you are on (`steps`, `at`), the other lines you tried (`alts`, which together make the
  work tree, `ui/tree.ts`), links to steps of other equations it used, and its aim `sel`.
- **Hints** (`engine/simplify.ts`): `absorbs` (glyph A merges into B) and `flights` (A is copied to B).
  The renderer uses them to show the math physically.

## 4. Engine map

**The tree and its text**

| File | Owns |
|---|---|
| `ast.ts` | Node types, constructors, walk/find/replace, `evaluate`, `key`, and the shared registries (see below). |
| `small.ts` | The one-liners every engine file uses (`tidy`, `has`, `fresh`, `isNum` …). |
| `compile.ts` | An expression as a fast function of numbers, for anything evaluated at many points. |
| `letters.ts` | What a name can be: accents (x̄), other alphabets (ℝ), Δx, any subscript, a star; and a subscript as an index (x_{i+1} is x_4 where i is 3). The stage draws them in `render/layout.ts` (`named`), with a font from `scripts/stageletters.py`. |
| `parse.ts`, `print.ts`, `latex.ts` | Text → tree (any reasonable typing), tree → text, tree ↔ LaTeX (MathQuill and export). |
| `terms.ts`, `select.ts` | Signs and the coefficient × monomial view of a term; grouping a run of terms. |

**Moves and algebra**

| File | Owns |
|---|---|
| `moves.ts` | The core moves (move across, ÷ ×, distribute, slide, lift, drop, swap, both sides), `verify`, `checked`, domains. |
| `wrap.ts` | Functions on both sides (√, ln, sin⁻¹, your own), peel the outer one off a side, move anything across (`m`). |
| `general.ts` | The general moves: name it (b; also with an expression, x² + y² as r²: `namedBy` works out what the letter is, `standsFor` reads it back off the line), sub in, put in a value (p), calculus to both sides, rewrite as, multiply by 1, and shortcuts as chains of them. |
| `names.ts` | What a piece is likely to be called (r² for x² + y², u² under a root, I(5)): what b offers, the likeliest first. |
| `levels.ts` | Shift + ↑ ↓: a piece moves between a level of the notation and the line. |
| `vectors.ts` | The laws of 𝐚 × 𝐛 by letters: what simplifying, multiplying out and factoring do with one. (By entries: `crossStep` in `calcmoves.ts`.) |
| `simplify.ts`, `rewrite.ts`, `spot.ts` | Simplify (with hints), distribute, factor, combine fractions, standard order; the simplify spot (the dashed box `s` takes). |
| `forms.ts`, `polytools.ts` | Tab's forms, each verified; long division, partial fractions, completing the square, trig forms, prime factors. |
| `multipoly.ts` | Polynomials in several letters, exactly: division, common factors, factoring. |
| `powers.ts`, `occurrences.ts` | Powers by base and exponent: what cancels in aᵐ/aⁿ, and Tab's ways to split and join them; everywhere a named piece shows up (inside a longer sum, as a power). |
| `givens.ts` | What the problem says, put to use: x + y = 7 goes in wherever it is written, and a line that only hides x + y is written with it first (found by matching values, so any line that can be). |
| `again.ts` | A step taken again on another line (the problem changed): the move is found by trying the moves on the old line until one gives the old next line, and that one is made on the new. `sameIds` keeps the pieces' names, so numbers change in place. |
| `surds.ts`, `exact.ts`, `exacttrig.ts`, `addup.ts` | Roots inside roots and off the bottom; numbers written the long way round; exact values of sines at fractions of a turn; a long finite sum added term by term, exactly. |
| `squares.ts`, `iterates.ts`, `hidden.ts` | Sums of squares; an expression put into itself; a repeated piece to rename, and the substitution that isn't written. |
| `judge.ts` | Is this line what the line above says? (a line written by hand on the stage or the page) |

**Solving**

| File | Owns |
|---|---|
| `isolate.ts`, `openings.ts` | Solving for a letter as a chain of moves; the first step, when one thing about the equation decides it. |
| `wavefactors.ts` | A sum of waves as a product of two, by its factors in tan(x/2): the last thing `trig.ts` tries. |
| `commonpiece.ts`, `ranges.ts`, `crossings.ts` | What every term shares, taken out; the least and most a side can be (never equal, or only at the edge); how often two sides can meet, and where, when no move frees the letter. |
| `solve.ts` | Solving completely, cases and checks included, the way `e` and `i` do in the app (the bank uses it). |
| `cubic.ts`, `bars.ts`, `trig.ts`, `inequality.ts` | Cubics by hand; several \| \| at once; trig equations with more than one wave; sign charts. |
| `systems.ts` | Several equations: substitution, elimination, compare coefficients, symmetric systems. |
| `goals.ts` | Proving an identity; folding and unfolding a function; inverses. |
| `matrix.ts`, `sets.ts` | Matrices by row operations (rref, inverse, determinant, eigenvalues); sets decided by regions, laws and intervals. |

**Calculus**

| File | Owns |
|---|---|
| `calculus.ts` | The kernel the safety net uses: plain derivative, substitute, numeric limits, numeric integrals. |
| `calcmoves.ts` | Derivative rules one at a time, kept apart from `calculus.ts` so each checks the other. |
| `limits.ts`, `leading.ts` | The moves on lim (L'Hôpital, conjugates, squeezing); the leading term near a point or far out. |
| `integrate.ts`, `trigint.ts` | Antiderivatives a rule at a time, u-sub, by parts, bounds; the ones with trig in them. |
| `holes.ts` | A form with ? in it filled in so that it equals the piece: numbers (least squares, then read as fractions, roots, π), one ? of any kind (undone from the outside in), several in the other letters (coefficients), an ∫ by its derivative, a matrix entry by entry. |
| `rest.ts` | The part you know written, the rest worked out: ` + ?`, ` · ?` or `= ?` put after it, and kept only when it doesn't take back what you wrote. |
| `opened.ts` | A piece opened up (logs, angles added, a derivative worked out, Σ and ∫ term by term), for a form in which the like terms can only be seen then. |
| `holeline.ts` | The same for a whole line: `(x - ?)^2 = ?` for x² − 6x = 7. Any line that holds where the one above does. |
| `holeforms.ts` | The forms a book would write a piece in, with ? where the numbers go, for the row under the write-it box. |
| `trace.ts` | Where a piece came from: the pieces it was in each line before, for the tree to light. |
| `said.ts` | What a simplification did, said as the sum it was (7 − 3 = 4). |
| `carry.ts` | A piece in hand: every place it can be put down and the move that is (across, along, into a like term, through a bracket, out of an ∫), found by trying them; and the pieces a fact can be put down on. |
| `extremes.ts` | Peaks and dips by hand: slope = 0 as an equation, then the value there and which it is. |
| `newton.ts` | An equation in one letter as the curve it is a crossing of, and Newton's method a line at a time. |
| `tangent.ts` | The line that touches a curve at a point: y = f(x), or x² + y² = 25 where the slope takes both letters. |
| `regions.ts` | ∫∫ over a region: the same region cut the other way (dx dy for dy dx, in one piece or more), and in rings and wedges (r dr dθ), from your own r too; two ∫ multiplied as one ∫∫, and an ∫ as √ of its square. |
| `dummy.ts` | The letter an ∫, Σ or lim runs over is only a name: another one for it (`called`), and out of the way of a piece that uses the same (`apartFrom`). |
| `curves.ts` | A vector with one letter running: its speed, unit tangent, arc length, curvature, the line that touches it. Two arrows: dot, cross, angle, shadow. |
| `along.ts` | ∫_C 𝐅·d𝐫, ∮_C P dx + Q dy, ∫_C f ds: one letter with a long name until its path is put in, from what the page or another line says of 𝐅, the path and its range. |
| `fields.ts` | A field and a path through it: the work it does along the path (∫ F·dr), a height added up over one (∫ f ds), and the f a field is the gradient of. |
| `surfaces.ts` | z = f(x, y): what counts as one, its slopes by name (z_x, z_xy), the plane that touches it, the volume under it. |
| `cameback.ts` | The integral that by parts brings back (∫ eˣ sin x dx): it is an unknown on both sides, solved for. |
| `halfway.ts` | A substitution done by hand, a piece at a time: u is named, then dx = du/g′, then what is left of x written in u. |
| `under.ts` | A factor under the d and out again (x dx = ½ d(x²)), an integral against d(g): read off in g, its two sides traded (by parts). |
| `apart.ts` | Shift + ← → on a term at the edge of an ∫, Σ, lim, d/dx or fraction: out with a copy of it, or into the next one just like it. |
| `nested.ts` | An ∫ or a Σ inside another, pushed out: by itself when it can, past the outer one (the two change places) when it holds both letters; and the outer one pushed in. |
| `ends.ts` | Shift + ↑ ↓ on an end of a Σ or ∏: the term there falls out, or the one beside it goes back in. |
| `backwards.ts` | An integral read backwards: an answer built from the integral's own pieces with unknown numbers, solved for. `e` turns to it when the rules get stuck or take the long way. |
| `definite.ts`, `symmetry.ts`, `substitutions.ts`, `knownint.ts`, `swaps.ts` | Definite integrals when no rule fits: split, by symmetry, by a substitution that isn't written, along the other axis, by name; Σ and ∫ trading places. |
| `ways.ts` | The less common ways above that apply to one ∫, limit or Σ, by name: C's cards for them (`tests/ways.test.ts` checks that every such step of `e` is one). |
| `ode.ts`, `leibniz.ts` | Differential equations (separable, linear, second order); dy/dx ↔ y′ ↔ differentials. |
| `signs.ts` | d/dx, ∫, Σ, ∏ and lim put over any line (C's cards, and what is typed in its box: `int_0^1`, `d/dt`), and the choices inside one that are the person's: their u, their parts, where it starts. |
| `inside.ts` | What is under a sign, in the shape a rule wants it: parts of a fraction, a square completed, powers brought down. |
| `tricks.ts` | The tricks for an ∫ with the choice in them made, each as a finished move: the letters worth naming, the parts worth taking (and the whole way to the end), x + 1 for the other half, a parameter for a number in it. |
| `sums.ts`, `series.ts`, `seriesmoves.ts` | Σ and ∏ by the general moves; written out with ⋯; known sums, tests and Taylor. |
| `summation.ts`, `disguise.ts`, `powerseries.ts`, `waves.ts`, `zeta.ts` | Making a sum telescope, also when its term hides it; power series; sums of waves; Σ 1/(n + a)ʲ. |

**Shared registries (global mutable state).** The engine is pure except for these, which the UI keeps
in sync before calling it: `DEFS` (your functions), `LETS` (named letters), `LIMITS`, `SETS` (letters that
name sets), `EVAL.anyFn`, `defsSig` (a cache key for DEFS), `DOMAINS` via `setDomains` (what each letter
may be), `setRedefining` in the parser, and the node id counter. Bring them up to date where the slots
change, never only where they are drawn.

**The one gate.** `checked()` returns a branded type (`Checked`); `sheet.addStep`, `App.apply` and
`App.play` accept only that, so an unchecked move fails to compile. Two other producers, both in
`moves.ts`: `strictly(before, r)` (numbers alone, for trying many candidates) and
`introduced(r, 'a definition' | 'an answer')` (steps that claim nothing the numbers could test).

## 5. Render and graph

- `layout.ts`: `layout(node, size)` → `{ glyphs, boxes, w, asc, desc }`. Glyph keys come from node ids
  (`D<id>` for a ⋯, etc.), so the same piece keeps the same glyph across steps. `boxes` maps node id →
  rectangle, used for aiming, the aim box and menu placement.
- `stage.ts`: `Stage.show(layout, ox, oy, transition)`. FLIP per glyph; `absorbs`, `flights`, `emerge`
  (undo), `focus` (the travelling piece arcs). One easing for everything: `SMOOTH`, and `ease` for what
  is drawn by hand. `Stage` is also used small, inside menu cards and the tree.

| `src/graph/` | Owns |
|---|---|
| `pane.ts`, `list.ts` | The section: the picture and the list beside it (click a row to change it, sliders, what the picture answers). |
| `graph.ts`, `frame.ts`, `framing.ts`, `paint.ts` | The canvas: view, pan, zoom, pointer; units to pixels; what a view should hold for a new problem; pens and labels. |
| `scene.ts`, `answers.ts`, `numbers.ts` | What a line of work is a picture of (axes, sliders, kind); what it answers in words; ticks and exact coordinates. |
| `plane.ts`, `sample.ts`, `patient.ts` | Curves, regions and where they meet; sampling with jumps and poles; slow functions (an ∫ or Σ in the line) without holding up a key: drawn a little at a time, and a search a key waits on is given 12 ms (`soon`). |
| `figure.ts` | The picture as LaTeX (y on the graph): a pen that writes down what it is told to draw, and that as a pgfplots axis, each curve as its formula when LaTeX would draw the same one from it. |
| `stand.ts`, `walk.ts` | The graph by the keys (Shift + V): what you stand on and what each key moves; where the next stop along a curve is, also round one that closes. |
| `space.ts`, `calculus.ts` | Surfaces in a box you turn; limits, sums and slope fields. |
| `pair.ts` | A curve beside its slope (d/dx f) or its area so far (∫ f dx): one picture from the question to the last line. |
| `area.ts` | ∫ₐᵇ as an area whose ends you drag; a substitution reshapes it strip by strip, each keeping its size. |
| `trail.ts` | A vector with letters in it: a path with its velocity (drag its point), a field of arrows with the way through a point and the level curves behind a gradient, a surface from two letters. |
| `matrix.ts`, `arrows.ts`, `made.ts`, `rows.ts`, `venn.ts` | A system as lines or planes, a matrix as arrows you drag, vectors with what they make (a sum end to end, a dot product's shadow, a cross product's area), a product as its factors one after the other, its rows as equations; sets as a Venn diagram. |

The pictures in C (`src/story/`): `sceneFor(section, equation, aim, letter, move)` gives a `Scene`, which draws
itself at a moment (`i`: how far it has come in, `t`: how far the move has played). `ui/lens.ts` plays them:
the last move back, then the next one from the same picture. The card browsed plays, or the one the mouse rests on; what a
card is given (a point, bounds, a target) drives its picture and its result as it is typed (`Tech.ask.makes`).

| `src/story/` | Owns |
|---|---|
| `scene.ts`, `pick.ts` | What a scene is and its small pens; which picture a section shows and what each move does to it. |
| `strips.ts`, `integral.ts` | An area in thin strips, and the same strips along u (each keeps what it holds); by parts, reflections, the area so far. |
| `slope.ts` | Tangents, flat places, secants, the product and chain rules; limits close up and from far away. |
| `series.ts`, `flat.ts` | Sums that stack or cancel, Taylor; systems turning about their solution, matrices (A = P D P⁻¹ as three moves of the plane), slope fields, y″ let go from a height, fields with dust. |
| `relation.ts`, `given.ts` | x² + y² = 25 and other equations between letters: the curve, and the point that rolls along it (its tangent, its rates, one small step); values for the letters a picture isn't about. |
| `hill.ts` | f(x, y) as ridge lines: a walk along one (∂), the way up, level places, a plane touching, columns under it. |
| `region.ts` | ∫∫: the region in strips, and the cuts closing to open the other way or as rings and wedges. |
| `curve.ts`, `arrows.ts`, `room.ts` | A path with the arrow of its velocity, pulled straight, the line and the circle that touch it, its arrows tip to tail; two arrows with their angle, shadow and cross product; the room they stand in, flat or in space. |
| `givens.ts` | What is given as curves, where they all hold, and the line you are on as the level curve through those points. |

A new move in C gets its picture in `pick.ts`: by its key or rule, one line that says what it does, and the way the scene bends.

## 6. The interface

### 6.1 App and its parts

`App` (`ui/app.ts`) holds the state. Its parts, by concern:

| File | Owns |
|---|---|
| `keys.ts` | All mouse and key routing, the hint bar at the bottom, pasting onto the stage. |
| `carry.ts` | The mouse's way to every move: the aimed piece (or a given, or a line of the tree) is picked up, the line opens where it is held and shows what it makes, and letting go takes the step. Over the page it goes there instead (`WorkPort` side: `over`, `drop`). |
| `writein.ts` | `?`: the aimed piece (or the whole line) written another way where it stands. The layout leaves a `Hole` for it and the maths field sits in it on the line; as you type, `rewriteAs`/`nextLine` judge it and `restOf` finds what is missing, and `Transition.wrote` lands the letters from where they were typed. `b` is the same box asking for a name (`openWriteIn(names)`): ↓ goes through the likely ones. |
| `foundfield.ts` | What was found, drawn in the box itself: a value in place of each ?, the rest after the end. |
| `ops.ts`, `general.ts` | The small box (both sides, a value, a factor …); b, p, sub in, multiply by 1, chains. |
| `hub.ts`, `calc.ts`, `calcforms.ts`, `fnpal.ts`, `fntabs.ts` | What Tab, C and f offer (6.2); `lens.ts` plays C's picture. |
| `calcsigns.ts` | C wide open: a card for every sign that can go over the line, what is yours to do with a d/dx, Σ, ∏ or lim, and the box on top that takes any sign typed. |
| `toolbox.ts` | The place of each card of C in its tab, by its key, and how the same move is done by hand (`PUSH`, in the card's corner). |
| `integralkeys.ts` | What C has for an ∫: every trick that goes on this one, filled in already and drawn with what it gives. Nothing to type, and no algebra (that is Tab's). |
| `calchands.ts` | How a card of C is made from a move of the engine, checked before it shows. |
| `givens.ts` | What the page says, in hand under the equation (lit where it is written, ticked once used); `;` is C's menu over it. |
| `again.ts` | The problem changed (a given or the first line on the page, or Alt ↑ ↓ on a number) and the work follows: its steps, its cases, the page's lines, in one undo. A step that can't be taken again stops it there and says why. |
| `solving.ts`, `answers.ts` | e, cases, domains, inverses; all the answers of an equation that was split. |
| `vectorkeys.ts` | What C has for a path, an arrow or a field. |
| `push.ts` | Shift + an arrow: the push, and right after it the opposite key, which takes it back whatever it was. |
| `matrixkeys.ts`, `matrixfield.ts`, `letterfield.ts`, `setkeys.ts` | Matrices on the stage and in a typing box; letters that wear something as they are typed (xbar, vec u); the sets part. |
| `graphwork.ts` | What the graph is told to draw, what a change made in it does to the equations, and the keys while you stand on it. |
| `persist.ts`, `replay.ts` | Saving and loading; playing the steps back, and looking at one, of any equation, without going there (`lookAt`). |
| `rest.ts` | The pointer resting on something small (a step in the tree, an equation in the list) to see it large. |

Classes and modules of their own:

| File | Owns |
|---|---|
| `find.ts`, `menu/search.ts` | Ctrl+K: every move, push, key, setting, tour and page action by name; how words are matched (`ALSO`: what other people call it). What can be done to the line comes first. |
| `manual.ts`, `tour.ts`, `settings.ts`, `library.ts`, `works.ts` | The manual, the tours, settings, your work as cards, and the workspaces themselves. |
| `flight.ts` | A line crossing from the stage to the paper, or back. |
| `treeview.ts`, `tree.ts`, `sheet.ts` | The work tree drawn, the tree as data, the equations and their steps as data (both pure). |
| `nav.ts`, `notation.ts` | Aiming with the arrows; the notation cards while typing (both pure). |
| `mathfield.ts`, `mathlabel.ts` | The live maths box; a move's name with its maths drawn as maths. Nothing on screen shows raw typed maths. |
| `railinfo.ts`, `panels.ts` | The rail's letters opened in place; dragging the gaps between panels. |
| `prefs.ts`, `appearance.ts`, `sound.ts`, `fps.ts` | Settings kept, turned into looks, sounds; the frame meter. |
| `shared.ts`, `pageport.ts` | Types and small helpers; the App's side of the door to the page. |

### 6.2 The menus

Tab (algebra on the aimed piece), C (calculus by section) and f (a function on both sides) are one
thing: `menu/model.ts` (pure: cards in sections, one key reducer, arrows that move over the cards as
drawn) and `menu/view.ts` (one DOM shape, cards that wrap and never shrink). Each menu only says what
its cards are. All draw into `#forms`, placed by `App.place()` clear of the equation, which glides to
make room.

- Open by tap (stays) or hold (press a card's key while holding; release applies what you browsed).
- ← → in reading order, ↑ ↓ to the card above or below as drawn, ↑ from the top to the tabs.
- Browsing plays the result on the stage. Enter or the open key applies. Esc steps back one level.
- A card shows its result as maths, worked out after the menu is drawn, so opening never waits.
- Ctrl+K lists the same cards (`find.ts` asks each menu for them), so a card needs adding once.

### 6.3 The paper and its LaTeX pipeline

The page is a LaTeX document, drawn the way pdflatex sets it and written on in place. About a
quarter of the code lives here (`src/doc/`). Every file marked "Pure" in its header has unit tests.

**The data.** `doc/model.ts`: a document is a flat list of blocks (paragraph runs with inline maths,
headings, maths blocks, box heads, list items, pictures, tables). A box (Theorem, Proof…) is a head
block plus the blocks carrying its id; a list item carries `list`. That maps one to one onto LaTeX
environments. LaTeX out: `docLatex`/`bodyLatex`; `latexin.collapse` puts the author's macros back.

`doc/front.ts` (Pure): the title, authors, date and headings as the words the caret writes in (a formula, a
reference, `\and` and `\today` one step each), how their file writes them (sizes, emphasis, notes) kept
beside them and following the words as they change (`follow`); `doc/said.ts` (Pure): a formula in plain
letters (Rⁿ) for the title bar, a tab and a file's name.

**LaTeX in** (every way in ends in `latexin.readLatex`):
- typed paste of LaTeX into a line: `page.pasteLatex`; a whole .tex pasted on a blank page replaces
  the document, front matter after `\begin{document}` goes to the preamble;
- an Overleaf .zip: `doc/unzip.ts` (files, `\input` inlined, `\graphicspath`) then `page.openZip`;
  pictures live in IndexedDB (`doc/pics.ts`), the page stores a short key for each;
- the LaTeX view (`page.setView('code')`) edits the body; going back to Visual reads it again.
`latexin.ts` keeps the preamble as written, expands simple `\newcommand` macros so maths can be drawn
(`expand`, `ownWords`), splits align/eqnarray rows at `&`. Helpers: `diagram.ts` (xymatrix, tikz-cd),
`table.ts` (tabular as an array), `mathed/tree.ts` (maths as a tree of slots: unknown commands are
kept as written, `latex(parse(s))` draws the same as `s`), `braces.ts` (reading a `{…}` group),
`tex/packages.ts` (what papers take from packages KaTeX lacks), `tex/cd.ts` (diagrams set as tikz-cd sets them), `tex/plot.ts` (a pgfplots axis read and set as pgfplots sets it; anything in it the page doesn't know keeps the whole picture as source), `tex/pgfmath.ts` (the formulas and colours in it),
`tex/katex.d.ts` (KaTeX's types).

**Setting the page** (`doc/tex/`, pure, lengths in TeX points): `layout.ts` sets the document as
pdflatex does (class and size from the preamble: article/amsart, 10-12pt, geometry; TeX's vertical
list and page builder); `para.ts` breaks paragraphs (Knuth-Plass, TeX's badness and demerits);
`hyphen.ts` (Liang, TeX's patterns); `metrics.ts` (TFM widths from TeX Live, built by
`scripts/texfonts.py`; Utopia/fourier by `scripts/utopiafonts.py`, chosen by `paperFont`). Maths is
KaTeX (patched in `vite.config.ts` for TeX's own sizes and fonts; letters from `scripts/katexfonts.py` and
`scripts/katexink.py`), measured in the DOM by the caller.
`folio.ts` reads the heads and feet a preamble asks for (fancyhdr, \pagestyle); `render.ts` draws pages at a scale; `caret.ts` says where a caret can stand.

**Writing on it.** `Paper` owns the set pages: `paper.ts` lays them out and draws the caret,
`paperkeys.ts` takes keys, mouse, copy and paste, `papermath.ts` writes maths in place (rows, diagrams,
the symbol menu), `papertools.ts` holds what they share. Keys go to `doc/edit.ts` (pure: what each key
does at a position). ` switches to maths, where `mathed/edit.ts` takes the keys and `mathed/words.ts`
offers word chips (int → ∫, the author's macros). Speed: `relayoutPar`/`relayoutPars` patch one paragraph
in place on each key; the full layout runs 450 ms after typing stops; only pages near the view are drawn.

`Page` is the shell around it: `page.ts` (files, undo, the LaTeX view in `codeview.ts`, saving),
`pagebar.ts` (the toolbar and its menus), `pagerefs.ts` (references, links, pictures), `givens.ts` (what the page says in the problem a piece of work belongs to: told, not asked; `Page.said`), `pagework.ts` (a
formula to the stage and its work back, which of its lines show), `paperink.ts` (the paper moving with the work: a
step goes there symbol by symbol, a kept line dries to ink), `paperplay.ts` (a derivation played on the
paper, each row out of the one above: ▶ beside it, Alt+P), `drop.ts` (pure: where maths let go over the page
goes, and the document with it there) and `paperdrop.ts` (the paper opening for it while it is held), `pagetools.ts` (what they share).

**The engine on the page.** `doc/steps.ts` (pure) reads what the rows of a display claim (a chain of
=, or steps with the same solutions); `paper.ts` asks `port.check` in idle time, on drawn pages only.

**The door to Algebrix.** `WorkPort` (`doc/port.ts`), implemented by `ui/pageport.ts`. The page asks
to draw LaTeX, open a line as a new equation, follow a work live, and check rows; the App calls
`pagePort.stageMoved(tr)` after a step and `pagePort.keep()` on `y`. Anything the page needs from
Algebrix goes through the port. Keys on the page stop at `.page`; Esc gives them back to the stage.
The typing boxes on the stage use `ui/mathfield.ts` (vendored MathQuill), not the paper's maths tree.

**How it is checked.** Unit: `tests/latexin`, `mathed`, `bookmath`, `booktyped`, `longdoc`, `fastpar`,
`unzip`, `table`, `diagram`, `cd`. Browser: `e2e/page.e2e.mjs`. Against pdflatex: `e2e/pdflatex.e2e.mjs`
(whole documents in `e2e/tex/pdflatex/`, every word where `scripts/pdflatex.py` found it in the PDF: add a
`.tex` there and run the script when a layout is in doubt) and
`scripts/fidelity.mjs` (the user's book, paragraph by paragraph). Against real papers pasted cold:
`npm run corpus` (counts may only go down; the `corpus-triage` agent groups failures by cause).

## 7. Where it hurts

Ranked by how much each slows down the next change.

1. **App is one object with an implicit state machine.** `mode` says one thing, but the real state is
   `mode` plus `hub.awaitVar`, `hub.asking`, `pal.ask`, `opKind`, `valueCheck` … The uses of the small box
   each keep a field of their own (`divideAt`, `oneAt`). The shape to move to: one
   `Ask { prompt, prefill, hint, preview(text), commit(text) }` and a `Mode` union.
2. **The ⋯ of a written-out sum is an ordinary term.** Every reordering move has to be told to leave it be.
3. **Global registries in the engine** (section 4). Results depend on what was synced last.
4. **A few files are still long**: `doc/tex/layout.ts` (one algorithm, TeX's, so it stays whole),
   `ui/app.ts`, `doc/page.ts`, `engine/isolate.ts`, `engine/matrix.ts`.
5. **Tests named by round** (`polish17`, `round6b`): search for the function, not the file name.

## 8. Recipes

How to make the common changes. Each names the one place to touch; if a change needs more places
than listed, the architecture is missing something: say so instead of patching around it.

- **A new move on a key:** engine function returning `CheckedResult` and ending in `checked()`, with a
  test in `tests/`; then one entry in `MOVE_KEYS` (`ui/shared.ts`) or the key switch in `ui/keys.ts`, and
  its line in `ui/manual.ts` and `ui/find.ts` (KEYS). The compiler refuses a move that skips the check.
- **A new form (Tab, browse with preview):** a `push(name, next, hints)` in `engine/forms.ts formsFor`,
  and a chord in its `CHORDS` table if it gets a key.
- **A new calculus technique (C):** an entry in `calcTechniques()` (`ui/calc.ts`) under its section; a new sign over the
  line, or a choice inside one, in `engine/signs.ts` (its card is made from it); a trick for an ∫ in `engine/tricks.ts` and
  one `step` in `ui/integralkeys.ts`, filled in already (nothing to type, no algebra), and its place in `ui/toolbox.ts`.
  `near: true` keeps its key to its own tab. A move that can be pushed by hand says so in its corner (`PUSH` there); build the push first. What a sign is used
  for (area, length, average) is an application and goes in that tab, not among the techniques.
- **A new function family (f):** `FN_TABS` in `ui/fntabs.ts`, and its wrap in `engine/wrap.ts` if it is a new kind.
- **A new way to do an integral or a sum:** the file of its idea in section 4, tried from `isolate.ts`'s
  chain; add the problem that failed to `playtest/problems/` first.
- **A new picture:** its kind in `graph/scene.ts`, how it is drawn in the file of its kind, its row in `graph/list.ts`.
- **A new typed input:** a new `opKind` plus open/result/commit functions (`ui/ops.ts`).
- **A sound set or look:** one file in `src/packs/`, listed in `src/packs/index.ts` (`docs/EXTENDING.md`).
- **A new UI behaviour:** microdesign skill first, then an e2e test in `e2e/` that presses the real keys.
