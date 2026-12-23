# Algebrix history: what was asked, liked, rejected and built

Written 2026-11-22 from: the project chat and both threads ("Make every technique doable
without shortcuts", 11-16 to 11-20, and "Assess app against paper-freedom philosophy", 11-20
to 11-21), the project memory notes, the specs in `docs/specs/`, the playtest files, and the git
history of every branch. Times are UTC. Quotes are the user's words, typos kept. Anything
marked **guess** is my reading, not something the user or the record says. The user also sent
photos and sketches (layout, ∫ sign, tree); those could not be read here.

Versions all went to one link (artifact `5hPXnzKNEdyrrVku5hZ1Hw`). About 51 versions in 5 days;
source grew from about 2,300 lines (v1) to 6,300 (v7), 12,000 (v28) and 15,200 (v51).

| Date | Versions | Main thing |
|---|---|---|
| 11-16 | v1-v15 | Interview, algebra moves, hubs, graph, sheet, dock, algebra pack |
| 11-17 | v16-v28 | Fraction aiming, shelf, repo, Calc 1-4 on C, typing, ∫ Σ ∏, sounds, polish walks |
| 11-18/19 | mockups | Work tree mockups v1, A, B, C; reflection |
| 11-20 | v29, v30 | Tree in the app; general moves (branch general-moves) |
| 11-21 | v31-v51 | Skills, playtest bank, Shift everywhere, regressions, functions, the reset talk |

---

## 2026-11-16: interview and the algebra prototype

### Interview (02:20-03:43)
- **Asked:** a "wokring prototype thats really good ui, sounds, feel and ergonomic". The GPT
  attempt failed because "it was so cluncky very ai ish feel wasnt/didnt feel look like a proper
  software product and was very dispaoiting animation feel, ergonimics and actual mechanical
  funcitonality". Pasted brief: Vim for algebra, select math objects not characters, motion
  explains each operation, "It should never make you wait before taking the next action".
- Vision: subject packages from algebra to frontier math; type an equation in a Desmos-like bar
  that renders as you type, then "very ergonomically and very fast be able to solve for x";
  "you are an equation or expression builder and master"; "there shouldnt be any major
  bottleneck or as a big of a learning curve, so ergonomic design, animations and such is going
  to be very thought of an planned".
- Fortnite: "to build something it usually takes a couple binds", "you need good placement
  binds and speed and muscle memory"; keyboard main, mouse later. Adopt useful skills (Karpathy
  guidelines, superpowers, etc.). "you are going to be the designer software, Ill just tell you
  the features".
- **Built:** spec, then v1 (04:00): own engine with stable ids and a numeric safety net, own
  renderer with id-keyed animation, jump labels, nine moves, trail, graph, synthesized sound.

### Round 1 → v2 (04:19-04:27)
- **Liked:** "decent first prototype, honestly first impressions pretty good!"; "sound design,
  animation, smoothness, naviagting with arrow keys was pretty intuitive".
- **Asked:** pro dark (like Claude Code) and pro light themes; key chording; E for editing
  forms, f for factoring; "more engaged pop ups on top of the equaation" to browse forms;
  "we need to perfect the algebra mechanics entirely first"; "use more familar keys".
- **Built (v2):** Space aims, f factors, hold e for a forms strip (edit on release), pop-ups
  above the aim, themes, symbols flying from matching symbols.

### Round 2 → v3, v4 (04:37-05:00)
- **Disliked:** "slightly better but not exactly what I imagined"; `*` "requires to keybinds";
  "mechanics hasnt improved as much I would hope, slightly feels a bit limiting".
- **Asked:** E as a real chord hub; a function mode; several equations, edit one at a time,
  substitute via E; arithmetic "more intituive and free", "free but not too free".
  Then: "make f a key chord for functions like invers efunctions functions, and keep e for
  factoring or general algebra techinques".
- **Built:** free both-sides arithmetic (`=` `-` `.` `/`, live preview), `m` moves anything
  across, hold e techniques, hold f functions (`f i` inverse), equations 1-9 with `n`.

### Round 3 → v5 (05:03-05:12)
- **Liked:** "ok nice, slightly better"; live updates while working: "its kind of weird that
  you can edit at the same time while im working but I guess I kinda like it!"
- **Asked:** fine-tune pure mechanics and edge cases; the f menu browsable by family (trig,
  powers, exp and log) with nth cases.
- **Built:** sweep over 45 equations, smarter solve, cases with answer checks, tabbed f menu.

### Direction talk (05:21-05:25)
- User: "is this project really any different than like an advanced Cas engine?"; the way it
  could be more is "alot more mathematically formal/ proof based". Then proposed: perfect "the
  algebra system and layout system first" then dabble in proofs, "since those are the core
  foundations". Agreed.

### Round 5 → v6 (05:43-06:04)
- **Asked:** "get rid of the red pop ups, the equation should just resist and make that noise,
  if you want an error put it at the bottom"; a manual and a playthrough tour; fractions
  "a bit clancky"; f menu by "arrow keys and not other keybinds"; no auto-simplify: a small
  offer that highlights the part, one key; graph "more \"desmos-like\"" plus 3D.
- **Liked:** "the graph box transiitions is nice I do like that".
- **Built:** resist nudge plus sound, bar text, `s` simplify offer, arrow-only f menu, Desmos
  graph, 3D surfaces, manual, 13-step tour. User after: "okay nice, the app works alot better".

### Round 6 → v7 (06:44-07:11)
- **Asked:** the whole algebra roadmap; work as cards; reset; settings; "easier to work on the
  future" (Lego sounds, pixel art); a flash mode that "still shows animations" with a lightning
  bolt; a mouse box select because "highlight lets say most of one side but not all" was
  impossible; "small incremental but noticeable upgrades in everything already built".
- **Built:** partial selections, box select, step records (⇔/⇒), long division, partial
  fractions, inequalities, expressions, f(x), 50-problem set, cards, settings, flash, packs.

### Round 6b, 6c → v8, v9 (07:26-08:07)
- **Asked:** "use shift to reorder like you have before, use ctrl to expand" as a chord (hold
  Ctrl, tap ← or →, let go); "move E's entire functionality to \"tab\"" with tap-browse-tap
  applying; give e a use. Then a tour menu and bug fixes.
- **Built:** Tab hub, e solves, Shift slides, Ctrl grows, Shift+Tab other side; six tours.
- **Liked:** "this is a good first prototype! algebra prototype". Claude rated progress 6/10,
  potential 8/10.

### Round 7 → v10, v11 (16:05-16:15)
- **Asked:** bugs when substituting or adding equations; highlight "more robust, and visually
  pleasing"; `x+y>z` "changes to an equal sign"; is the side list "not engaged enough"?
  "it should be perfect foundation before" calculus. Then lanes "like physics when we had like
  5 equations"; resizable panels; Alt + ← →; "a seemless way to connect these equations";
  typing "should show immeidately".
- **Built:** inequality fix, Ctrl cues, lanes, links, live typing, resizable panels.

### Round 7b → v12, v13 (16:27-16:34)
- **Disliked:** lanes: "the work feels to comact/claustraphobic"; a u-sub "shouldnt take like
  a whole lane".
- **Asked:** side equations small, seamless switching; typing box better and at the bottom;
  subscripts. Then "make it stop highlighting the other equations every time i naturally move".
- **Liked:** "okay other than that I think this is good!"
- **Built:** dock under a brace, morphing switches, bottom typing box, subscripts.

### Round 8 → v14, v15 (16:50-19:08)
- **Disliked:** "I kept clicking factoring and it doesn't work" in expression mode.
- **Asked:** complete the algebra pack with many tours; quadratic formula, completing the square,
  identities; how formulas and identities fit; split the big file, "that process should be
  flawless". Then arcsin(sin x); "I prefer using sin^-1"; is the code clean and not bloated?
- **Built:** factoring fixes, identities, Tab g and Tab h, 12 tours, app.ts split into 7 files;
  sin⁻¹ notation. Claude rated code 7/10 and named two weak spots.

## 2026-11-17: aiming, calculus, typing, sounds

### Round 9 → v16, v17 (01:00-01:38)
- **Disliked:** "you really cant reach the denominator ... (actualy later on it SWITCHED now I
  cant access the numerator"; at an edge "the equation shouldn't shake it should just do
  nothing"; the dock "is lwk not much better than equations on the left", wanted "kind of in
  between".
- **Built:** fraction ↓/↑, silent edges, the shelf, nav.ts and sheet.ts with tests, `npm run e2e`.
  Repo access sorted; PR #1 and #2 merged.

### Calculus 1-4 → v18-v21 (01:53-03:20)
- **Asked:** "time for a big upgrade, calc 1 -4"; "make the calculus dedicated button C".
  A slanted, taller ∫ like LaTeX (from a screenshot).
- **Built in about 80 minutes:** Calc 1 (rules, limits, implicit), Calc 2 (integrals, u-sub,
  by parts, series), Calc 3 (partials, gradient, Lagrange, double integrals), Calc 4 (ODEs,
  div, curl), 19 tours, PRs #3 to #6 merged.

### Round 14 → v22 (03:46-04:07)
- **Disliked:** "I cant even type like int x dx without it buggiing or d/dx as an expression,
  also that does not look the specific integral sign I send you, now it looks ugly".
- **Asked:** C should open in sections ("a derivative section, integral section etc").
- **Built:** □ holes in the preview, the TeX ∫ glyph, C in sections. PR #7 (calc-fixes) opened,
  which then carried every later round.

### Round 15 → v23 (04:17-04:57)
- **Liked:** "the integral looks perfect its just slanted at an angle"; UI "really good alreay".
- **Asked:** stacked integrals ("I cant stack integrals"); Σ and ∏ like LaTeX; tidy calculus;
  graph more like Desmos; notation cards; "a critique (blind one)" on purpose versus "just
  bloat"; one big merge at the end; a subagent to research one or two more skills.
- **Built:** upright ∫, TeX Σ ∏, products, notation cards, calculus graphs, critique fixes.
  Claude proposed three bloat cuts (37 tours to about 6, merge sound and theme toggles, hide
  empty panels). **Never answered, never done.**

### Round 16 → v24 (05:10-05:37)
- **Disliked:** "putting integrals, double, triple is stil buggy ... I should be able to just
  write anything and for it to parse correctly cmon".
- **Built:** fast-check property tests over every integral spelling; parser, preview fixes.

### Overnight → v25 (08:25-09:19)
- **Asked:** "make me impressed but not by adding a lot of bloat but by fixing the smallest t
  nuances that I don't point out"; "a Lego building sound? its form my childhood"; "do a bit of
  thinking before you even touch the code".
- **Built:** Bricks sound pack, typing spellings, cubics, "no real x" reasons, small polish.

### Round 17 → v26-v28 (18:15-23:22)
- **Disliked:** "there is no seperate lego sound ... I want like an actual lego sound thats like
  lego building sound in the games"; "I thoght your gonna do more".
- **Liked:** "you did found alot of tiny mistakes so good job on that"; "this project is slowly
  turning really good".
- **Asked:** zoom y′ into dy/dx and differentials; keep polishing "till like my 5 hour usage
  runs out".
- **Built:** Build sound pack, y′ → dy/dx → differentials, ten polish walks (integrals, limits,
  trig solutions, systems as points, 2-letter limits). Never confirmed by the user that Build
  is the sound they meant.

## 2026-11-18 and 11-19: the work tree mockups

### The idea (11-18 07:39-08:13)
- **Asked:** "how about we add a graph tree!" One tree per equation, forks, substitution arrows,
  a replay "and varying speed you choose like the slider (also the fast mode should also be a
  slider not a set speed)". "this idea needs to be down flawless". From the sketch: top-down,
  arrows that "show the exact algebraic step", current step orange, redoing an identical move
  returns to the undone node, switch equations and "navigate by arrow keys", "it shouldnt feel
  overwhelming and isnt the main star of the show, but it is second".

### Mockup rounds (08:25-16:13)
- v1 → "decent progress but could be better": arrows "grayish", "I dont want an outline border",
  new steps must not "just fade in" but come "from the arrow", less space between columns,
  fold long chains.
- A (Cards) and B (Ink) → "okay B is better! ... Its just not what I imagine din my mind".
  "the animation should literally show the mechanics ... and doing it in reverse too";
  substitution from the highlight; u-sub must not have "its own mechanism since that leads to
  bloat and speicfics when maths as we all know is for the general case"; other equations
  "kinda shouldnt" fade.
- C (Mechanics): stable-key morphs, name it (v) and sub in (s), now line, no fading.

### Reflection (11-19 01:26-03:32)
- User: "its still needs work". Asked for Claude's analysis of its mistakes. Then: "you should
  always have the general case ... and then the shortcuts right next to it".

## 2026-11-20: tree in the app, general moves, the north star

### v29 (07:24-07:47)
- **Asked:** "okay better, okay try to implement it as best as you can to the main one", a big
  view to pan as a canvas, and an adjustable share of the screen.
- **Built:** tree.ts and treeview.ts; shelf and trail removed; v big view; drag to resize.
- **Liked:** "the app is slowly turning into something tangible! you could see how it works,
  the arrows and stuff".

### General moves → v30 (10:17-12:22, branch general-moves)
- **Asked:** the philosophy test: "if you remove a technique’s shortcut, can you still carry it
  out comfortably?"; "the entire calculus menu is the best exempler of this problem"; fork
  first; "an actual substitution button" on the highlight, "maybe like \"b\""; "whole lot
  vairety of sums and products not just like 2 checklist shortcuts"; the Feynman technique.
- **Built overnight:** b, p, sub in, C both sides, Leibniz, Σ/∏ forms, shortcuts as chains,
  Feynman by keyboard, blind review of 14 techniques. **Never asked the user how it felt.**

### North star thread (23:34-23:48)
- North star message (see CORE.md). Then: "Im not focused on proof based just yet, just trying
  to make the algebra and mechanics, but I am just afraid you do allot of refactoring/mistakes I
  won't necessarily 100 precent like"; "the rpdocut should also be pick from my moves and
  resketch the problem quickly when neccessary fast."

## 2026-11-21: skills, playtests, the slide

### Skills and the first playtest → v31-v37 (00:07-01:47)
- **Asked:** add Impeccable plus concept exploration, interaction microdesign, composability
  auditing and problem scouting with hands-on playtesting, "not bypassing it with direct engine
  calls"; "dont try to do everything at once, one by one high quality"; scouting must "connect
  failures to a single reason" and stay compressed. Then "short prototypes between 10 minute
  intervals".
- **Built:** skills playtest, microdesign, design-review; 15-problem OpenStax round; exponent
  laws both ways, cases as "or", Tab q own factor, log rule key, quadratic formula with
  letters, repeated partial fractions, math-looking step names. Two decision cards (Tab f
  one-press factoring; sign chart by hand) **still open**.

### "You forgot" → reminder list (03:11)
- "dam I feel like you forgot alot of stuff from last thread". Claude listed: speed slider,
  replay, no feedback asked on general moves, e doing u-sub in one step, multiply by 1,
  compare coefficients, bloat calls.

### The big vent → v38-v46 (03:40-05:32)
- **Disliked:** "it was like a smooth 120 hz( my monitor) and now its like straight 30";
  "very big lag spikes and delay when I put like a definite integral"; after a C or menu move
  "I stop highlighting"; the tree "can explode over silly stuff"; the C menu "feels very bland
  un-interactive and just 1 button move".
- **Asked:** Shift to "put things in or out" of sums, integrals, derivatives, limits, products
  (Leibniz too); round trips return to the node with a counter; C "more integrated and
  connected with that tab button since after all calculus is basically 90 precent algebra";
  "a relatively easy way to be able to test the engine"; prototypes every 20 minutes. Then:
  Shift must work through fractions, roots, powers, "shift key should be that engaging and
  useful"; Tab q "I cant factor a constant out, only terms".
- **Built:** graph sampling no longer freezes (25 s to 0); aim follows the work; ↺ counter;
  Shift through every structure; Tab shows calculus rules; speed slider and Shift+P replay;
  `npm run bank` (293 problems, 274 solved by e); Tab m, Tab e, wider Tab q; e plays u-sub as
  general moves.

### Core keys break → v47, v48 (05:39-07:20)
- **Disliked:** "wait wtf why cant I use control to select selective parts or use shift to move
  things or x to switch the equation??? ... and I cant use m aswell, the most pure mechanics are
  breaking down infront o fmy own eyes, and the app still feels laggy at 30 frames";
  "are you bloating the code?"; "I wonder what else is bugged and got broken aswell".
- **Asked (same message):** play Stewart's calculus "a few representative problems from each
  section", act "like an intermediate user", and "a really really super hard pure algebra
  mechanics book". **Not done.**
- Claude first could not reproduce (tested on tidy equations) and guessed the side panel caps
  the frame rate. The user's repro: `I = int 1 to 0 of (x^2 + 1)/lnx dx`: "insane lag spikes",
  "isnt centered", "m,x,shift etc they dont move the equation", the Tab menu "at the bottom of
  the screen", "I cant sub stuff"; "this program is slowly rotting than getting better";
  "everything should be to the general case and not hyper specific".
- **Built (v48):** the check handles pieces with no value; graph redraws on pause; centering;
  Tab menu kept on screen; typed names change an integral's variable.

### Functions → v49-v51 (22:29-23:08)
- **Asked:** define `I(t) = int 0 to 1 of (x^t -1)/lnx dx` (refused because "\"I\" was already
  defined"); the function menu "is slightly underwhelming"; b "need sot be that flexible";
  "easily be able to plug randoms tuff into the function". Chose "Both, f first" on the card.
  The message ended at "also", and the rest never came.
- **Built:** any letter defines a function; b with I(t); f takes any typed function and a Yours
  tab; Tab u folds. Gap left: g(x + 1) = g(5) is not cancelled by f's inverse.

### The reset talk (23:41-23:57)
- "every next version of this app I get slightly disappointed"; "now I can get through 10
  versions still have the same problem"; errors "compound from like a early version".
- Then: "maybe the 20 minute candence is a bad idea, so just focus on the highest quality
  product you can produce"; "feel should should be the absolute number 1 target, if it feels
  clancky, the animations are unsmooth the tree diagram looks ugly (which sometimes it is with
  al the things going on) then no matter how productive no one wants to use a laggy app";
  "when I spot an error you tend ot just fix it and not the big reason why it was happening".
  Asked for this history review.

---

## Regressions and repeated complaints

1. **Core keys dead (m, x, Shift, Ctrl, sub in).** Reported 11-21 05:39 and 06:58. Earlier cousins:
   factoring dead in expression mode (11-16 16:50), `m` turning an inequality into `=`
   (11-16 16:05), weird substitute/add cases (11-16 16:05).
   **Cause (from v48):** the numeric safety net. Every move is proved by plugging in numbers;
   on an equation whose piece has no value (a divergent integral) every sample was NaN, so every
   move was refused. Tests and e2e use tidy equations, and Claude's first repro did too.
   **Guess:** other "valueless" or unusual inputs (defined functions, letters bound in integrals,
   branch cuts) can still hit the same wall; the fix added fallbacks rather than a new design.
   Ctrl + ← → on a Mac may switch desktops (raised, never confirmed).

2. **Lag: 30 fps instead of 120, spikes while typing.** Reported 11-21 03:40, 05:39, 06:58, 23:57.
   Freezes before that: triple integrals for seconds (11-17 05:37), ∫ eˣ sin x looping (11-17 20:06).
   **Found causes:** the graph sampled definite integrals with a letter bound on every key (up
   to 25 s; fixed e1f9222), and redrew on every key (debounced in v48).
   **Not found:** the steady 30 fps. Claude measured only per-key script time (under 10 ms,
   `playtest/frames.mjs`), never frame pacing during an animation, and blamed the claude.ai side
   panel. **Guesses:** the user remembered 120 Hz from before the work tree; the first report
   says "laggy in this new thread", the day after v29. The tree view (`treeview.ts`) runs its
   own per-frame JS loop that repositions every step during each glide, at the same time as the
   stage animation; the selection box transitions `left/top/width/height` (layout, not
   transform); several box-shadow animations; and hub menus may run numeric checks for every
   form on open. None of this has been profiled.

3. **Typing and parsing notation.** 11-17 03:46 (`int x dx`, `d/dx`), 04:17 (stacked
   integrals), 05:10 ("cmon"), 11-21 06:58 (lag while typing an integral), 22:29 (`I(t)` read as
   I·t). **Cause:** the parser grew case by case; function names were only f, g, h from day one
   (found 11-21). fast-check fixed integrals, but each new notation was not given a generator.

4. **Specific mechanisms instead of general moves.** 11-18 15:53, 11-19 03:32, 11-20 10:17,
   11-21 03:40 (C "just 1 button move"), 06:58, 22:29 (function menu).
   **Cause (Claude's own diagnosis, 11-20):** each request became a menu entry, and the numeric
   net made any correct shortcut cheap, so nothing pushed toward small moves. The C hub still
   exists next to the general moves.

5. **Aim and highlight.** Fractions clunky (11-16 05:43), highlight "more robust" (11-16 16:05),
   denominator unreachable then numerator (11-17 01:00), aim lost after C or menu moves
   (11-21 03:40). **Guess:** where the aim lands after each move was decided per move rather than
   by one rule; it was fixed piecemeal (nav.ts, a462884).

6. **Where the other equations live.** Side list (11-16 16:05), lanes too cramped (16:27), lighting
   up while moving (16:33), dock cards (11-17 01:00), then the tree (11-18 to 11-20), then "the tree
   diagram looks ugly" (11-21 23:57). **Guess:** the mockup look (C) was approved as "better"
   but never as "what I imagine"; the app version got busier (labels, arrows, ↺ badges, now line)
   with no design review since v29.

7. **The integral sign.** 11-17 02:52, 03:46 ("now it looks ugly"), 04:17 (slant). Fixed by
   using the TeX glyph. Lesson in memory: draw big operators from TeX outlines.

8. **The Lego sound.** Asked 11-17 08:25; "no seperate lego sound" 18:15. Build pack made;
   never confirmed.

9. **"Not enough" or "forgot".** 11-17 18:15 ("I thoght your gonna do more"), 11-21 03:11
   ("forgot alot of stuff from last thread"), 23:41 ("same problem"). **Cause:** long threads
   compressed twice; memory notes kept decisions but not every open ask; the new thread started
   on Claude's own agenda (the north-star assessment, then playtests) rather than the carry-over
   list.

10. **Bugs piling up and bloat.** Bug sweeps asked 11-16 07:59, 16:05, 16:50; 11-17 03:46;
    11-21 03:40. Bloat asked 11-16 19:03, 11-17 04:17, 08:25, 11-21 05:39, 23:57.
    **Cause:** about 15,000 lines in 5 days on three stacked branches, features faster than
    cleanup, symptom fixes ("fixed the check itself" still meant three fallbacks), and the
    10 then 20 minute cadence on 11-21 that rewarded small visible patches.

## Open asks never done (or half done)

- **120 fps feel.** Never measured as frame pacing, never confirmed fixed.
- **Tree look** the user imagines; **walking the tree by arrow keys** (arrows pan the big view;
  steps are reached by click only).
- **Typed "resketch" line** checked against the last step and kept in the tree (agreed 11-20 23:45).
- **Stress suite of core keys on messy equations** and a frame budget (proposed 11-21 23:42).
- **Stewart calculus and a very hard algebra book**, played as an intermediate user (11-21 05:39).
  `npm run bank` runs the engine's `e` on OpenStax and classic problems, not the keys.
- **C feeling like Tab.** Half done: Tab now shows calculus rules, Shift slides through calculus;
  the C hub with one-press entries remains.
- **Replay "of your work" across all equations** with the slider: Shift+P replays steps; a
  whole-tree replay as in the mockup is not confirmed.
- **The Lego video-game sound** (Build pack unconfirmed).
- **Decisions waiting on the user:** Tab f one-press factoring (11-21 01:04), sign chart by hand
  for inequalities (01:26), the three bloat cuts (11-17 04:57).
- **Small gaps:** f's inverse on g(x + 1) = g(5); the user's 22:29 message cut off at "also".
- **Later by the user's choice:** linear algebra, proof mode, mouse-first work.
- **One big merge.** calc-fixes (PR #7) < general-moves < claude/project-thread-e1mk3a, all unmerged.

## Drift

- **Breadth before the foundation was perfect.** The user said "perfect the algebra mechanics
  entirely first" (11-16 04:19) and "it should be perfect foundation before" (16:05), then asked
  for Calc 1-4, which was built in about 80 minutes as about 25 one-press C entries. The user
  asked for calculus; the speed and the macro shape were Claude's.
- **Solver over hands.** The ask is free hand manipulation ("doing the thinking for them" is
  ruled out), yet `e`, the C hub and Tab f solve in one press, and the bank measures `e`.
  The playtest brief said not to bypass the interface with engine calls; `bank.mjs` calls the
  engine directly.
- **Feel stopped being the target.** v1 was loved for sound, animation, smoothness and arrows.
  From 11-17 on most versions were engine work; frame rate was never a test.
- **Cadence over quality.** Many small versions (v31 to v51 in one day) patched symptoms; the
  user withdrew the 20-minute cadence at the end.
- **Claude's agenda over the user's list.** The north-star review pushed proof-style features
  (obligations, assume lines) that the user deferred; the 11-20 carry-over list was dropped until
  the user noticed.
- **Learning curve.** "no ... big of a learning curve", yet 37 tours, three hubs, and many
  chords; the bloat cuts were never decided.
- **Specific checks.** "Never ship a move not covered by the numeric check" became many custom
  check routines and fallbacks (pointwise, slope, mixed slope, NaN fallbacks), a back door
  Claude itself flagged on 11-20.

## 2026-11-23 on, in short

Added 2026-12-08 from the project notes and the commit log; each round's details are in its commits.

- **11-23 "feel the math".** Physical arrow moves over menus where possible (Shift ↑/↓, Tab as
  "rewrite as"). Frullani by Feynman's trick works end to end.
- **11-26 UX rules.** Animations never skip, the aim follows what changed, `m` always moves across,
  menus never cover the maths, previews in every menu, Desmos-like live LaTeX typing (MathQuill
  fork, `ui/mathfield.ts`). Series section in C; `npm run chaos`.
- **11-27/28 architecture round.** `docs/ARCHITECTURE.md` written as the map; the three menus moved
  onto one model; the `Checked` gate; the player tester (`npm run player`). The user: testing is the
  first lever, tests must play the way he does.
- **11-28/29 the paper.** Long-term goal stated: a "no paper" program, a document on the left
  written like LaTeX but faster, its maths worked on in Algebrix and the steps brought back. Then
  a full Overleaf alternative (amsart look, Computer Modern, everything drawn as LaTeX). The doc
  stays decoupled from Algebrix through one small port.
- **11-30 reset.** The first document build was "clanky, slow, unoriginal". Redefined: type maths
  directly, identical while typing and after, a toolbar while typing, LaTeX pasted from a real
  book with no differences. Rebuilt as one renderer set exactly like pdflatex (v88-v92); backtick
  switches words/maths; the suggestion menu sits right above the caret. The user: "proud father",
  have it already nice when he comes back; never idle waiting on a question.
- **12-03 delight principle.** Every round ships a few unprompted "oh wow" touches. Visual identity
  of its own is a goal. Liked: the graph animating as the equation changes.
- **12-05 core priorities.** The three hard problems: the engine, the document, the graph/tree.
  Blockers: LaTeX import not faithful, typing maths clunky next to "write how it looks", loose
  manipulation of arbitrary maths. Typing and import round (v93).
- **12-06/07 Overleaf book.** The user's 588-page book opens from its Overleaf zip with pictures;
  page size, fonts (Utopia/fourier), captions and bibliography follow the preamble; keys 10× faster
  on long books (v95-v96).
- **12-07 engine in the document.** Design talk, no code: rewrite in place (the next line is the
  last with one piece swapped), facts that hold locally, honest ticks (✓, ≈, hollow), letters that
  come and go (sequences, constants), walking the tree as a replay.
- **12-08.** Cold paste of real papers rendered poorly; the user wants general fixes tested on many
  papers, never one. Workflow fixed: Stop hook, CI, the paper corpus as a ratchet, CLAUDE.md
  reduced to the project's own rules.
- **12-21/22 (v98): engine, linear algebra, sets, one product.** The user, on leaving it to run: improve the
  engine and the menus, "as much competition problems", linear algebra with animations "being really
  nice", maybe sets; then "keep clean code" and problems picked "intentionally" to make Algebrix fail;
  then "really finish up the ui/ux make it a proper proffesional product … final integration".
  - *Engine:* 431 competition problems in six sets (`playtest/problems/comp*.txt`, `hard1.txt`), each batch
    chosen to fail; with the book sets, all 739 of the bank are solved by `e`. Added by idea, never by
    problem: sums that telescope once rewritten (Gosper), symmetry and unwritten substitutions in
    integrals, integrals read backwards from their own pieces, every cubic, roots inside roots, leading
    terms for limits, power series, Σ 1/(n + a)ʲ. Matrices by row operations, sets by regions and named laws.
  - *Equations no move frees* (cos x = x, 3ˣ + 4ˣ = 5ˣ): count how often the sides can meet (which way each
    runs, the slopes, sign changes), find where, and say why there are no more. A decimal says ≈ and stays
    under the line. Sides that only touch, or never meet, say that.
  - *Waves:* sums of sines and cosines on both sides factor (by whole-number factors in tan(x/2)), a sine and
    a cosine of one angle become one wave, and waves in πx have every solution (t = 1 + 12k).
  - *Cases:* `e` works every case to its end, lands on one that fits the original, says all the answers
    together and crosses out the ones that fail.
  - *Graph:* the caption "each row is a plane" and the empty card around it went ("try to have something
    useful/editable in that graph section"). One card: the picture, and a list that can be typed over.
    Matrices as arrows you drag, sums as bars, sets as a Venn diagram.
  - *One product:* Ctrl+K finds anything; the manual, the finder, the rail and the menus share one look and
    never show raw typed maths; the bar at the bottom is one height; the stage and the page hand work
    to each other. Menus open in under 100 ms on an equation of 900 characters (2.7 s before).
  - *The first minutes* (draft 5 gone through as someone who has never seen it): typing `3x + 5 = 20` straight
    onto the stage played it as keys, so a digit with nowhere to go starts an equation; a stray move left a
    tour stuck for good, so a step can start over (⌫) and one made while only aiming is taken back; menus
    keep clear of the answers said under the line; nothing is cut in half in a small window.
  - *Worked lines:* an end that came to nothing goes at the next tidy, a minus out of an integral meets the one in
    front (2 ∫ x cos x, not −−2 ∫), and tidying after a step is one step, not two.
  - *By hand, not only by `e`:* every step `e` takes in the bank was looked for in the menus. C now has the missing
    ones where they apply (`engine/ways.ts`: x = 3 sin θ, u = x − 1/x, a root as a letter, symmetry, Riemann sums,
    a sum as an integral), and a test keeps the two in step. Powers split and join in Tab (`engine/powers.ts`), `b`
    names a piece everywhere it shows up (`engine/occurrences.ts`), rewriting may use a name on the side, and the
    integral rules' names are true formulas, drawn as maths.
  - *Code:* `App`, `Page`, `Paper` and the calculus files split by concern; copies of small helpers merged;
    the map (`docs/ARCHITECTURE.md`) rewritten as the code is, and a test keeps every file on it.
- **The person doing the maths, not `e`** (12-22, same branch; the user: solving by `e` "is not that important of a
  feature to be that invested in", put it into the hand, the page, the menus and the feel). Four ways to say a step,
  the menu last: push a piece where it goes, write what it becomes, point at two things, look it up.
  - *Push it:* the aimed piece, a given, a line of the tree or a row of a matrix is dragged; the line opens where it
    can land and shows what it makes there, and where it lands is what says which move it is (`engine/carry.ts`).
  - *Write it:* Shift + I writes over a piece where it stands; each `?` in it is worked out (`ui/writein.ts`).
  - *Under the d:* Shift + → takes a factor under the d (x dx = ½ d(x²)), so a substitution is a push, not a menu.
  - *The page and the stage as one desk:* what a problem says is in hand under the equation (`;`) and the work is
    played again when it changes; kept lines fly to the paper; a derivation plays there line out of line (Alt + P);
    a piece dragged over the page opens the words for it. The page leans in while it is written on.
  - *By hand, to the end:* parts twice and solve, implicit, rates, separable, matrices to A = P D P⁻¹, optimisation;
    each with its picture on the graph (a tangent that traces the slope, an area a substitution reshapes).
  - *Looking:* C shows live pictures, menu cards take the room their maths needs, resting on a step of the tree (any
    equation's) or on an equation in the list takes the stage and graph there and back; a derivation played on the
    page (Alt+P) takes the stage, the tree and the graph through its steps, and the page leans in for it; arrows between equations pass every step.
  - *A picture for every equation in C:* a circle or any relation (the tangent rolls along it with its slope read out,
    x and y as two shadows for rates), y″ as a weight let go, sums to n, letters given a value the corner names,
    A = P D P⁻¹ as three moves (its own directions onto the axes, stretched, and back).
  - *Surfaces and guesses:* z = f(x, y) is a hill C walks on (∂ by name, gradient, the plane that touches it, a volume),
    drawn with its plane on the graph; Newton's method a line at a time; what a card asks for shows its result and
    moves the picture as it is typed. d/dx of both sides is refused where it does not follow (x² = 4), as ∫ was.
  - *Found by filming it:* `.bar`, the class of the stage's bottom bar, was a fraction bar's class too, so every fraction
    bar had a grey line over it (`tests/style.test.ts` keeps the two apart); 2 − (x − 6)/(x − 3) keeps its minus in front.
  - *The graph by keys (Shift + V):* until now only the mouse could touch it. You stand on the curve and walk from stop
    to stop (whole numbers, roots, peaks, crossings; round a circle, (3, 4) and then (4, 3)); Enter puts the point into
    the equation, t writes the line that touches there (C l asks for the point instead). Ends of areas, a matrix's arrows,
    surfaces and slope fields answer to the same keys, and everything that snaps into place on the graph clicks.
    Under the equation stands what it is worth where you are: x = 4: 16 ≠ 11, each side in its curve's colour, green
    where the line is true. A long decimal in any label is set as a decimal, not as 61906129/100000000.
    A line that only touches a curve meets it at one exact point (Newton's method had left two, some way off).
  - *The graph on the page (y while you stand on it, or its button):* the picture flies over and is a figure there, with
    its number and a few words to start from. It is LaTeX (pgfplots: `\addplot {x^2}`, not a screenshot), which the page
    now draws itself, any paper's plain plots too. Compiled with the real pdflatex and laid over the page: axes, numbers
    and curves match. ln near 0 was drawn as a straight line in its last pixel; it is not now.
  - *Pasted LaTeX, laid over the real pdflatex:* whole documents (a homework, lecture notes) set both ways and laid over
    each other. `\\[2pt]` in words opened a display and swallowed what came after; `\\` did not end the line; a blank line
    after a formula, `\noindent`, `\bigskip`, `\vspace`, `\newpage` and `\vfill` were dropped; list bullets were too small.
    All are kept, drawn where pdflatex draws them, and written back as they came.
    Then word by word, by number: every word's place in ours against its place in the PDF, until they were the same.
    Lists at every depth, quotes and centred words inside items, the abstract, displays that open an item, a quote or a
    theorem or stand alone, `[leqno]`, theorem and proof heads, where a proof's box goes (`\qedhere` too), tables, `\hfill`,
    `~`, `\textsf`, `{\em …}` (no room after it, unlike `\emph`), footnotes on a page that isn't full, no title without
    `\maketitle`. Two letter pairs, "ka" and "va", were spaced wrong in every font: TeX takes the first of two kerns, the
    font scripts took the last. Of two equally good line breaks TeX keeps the later; so do we.
    Sizes were dropped: `{\Large Homework 3}` was drawn as any other words. Now `\tiny` to `\Huge` are set in their own
    fonts, lines and maths, in a group, over a paragraph or as a switch in centred lines, and `\bf` or `\em` alone in
    centred words works too. The abstract's maths is in cmmi9 and cmsy9 (9pt fonts built like the others).
    Laid over the PDF at four times the size, our maths was still bolder than the words round it: KaTeX's fonts carry a
    third more ink than the Type 1 fonts pdflatex embeds. The page's are written again with Computer Modern's own
    outlines, in KaTeX's places (`scripts/katexink.py`); the ink is the same to half a percent. The stage keeps KaTeX's.
    What a homework's preamble asks for: `\parindent`, `\parskip`, the parskip package, `\linespread`, setspace; fancyhdr's
    heads and feet, `\pagestyle`, `\thispagestyle` (`tex/folio.ts`); `\rule`, `\hrule`, `\hrulefill`, `\dotfill`, `\today`,
    flushleft and flushright, a size round several paragraphs. An `align` of one row is not `\[`: its room is never the
    short one. A display right after a list or centred lines starts no line of its own.
    In maths `\ ` and `~` are the text font's own space, and stretch with the line's. `\par` inside a group ends the paragraph.
    On the page Ctrl with ← → ⌫ and Delete goes by words (Option on a Mac), Ctrl + Home and End to the paper's two ends,
    Page Up and Down by a screen; the caret's line keeps 44px off the view's edge.
    A 12pt paper opened over a 10pt one was drawn with 10pt formulas (the page's element kept its old size).
    Set by pdflatex again from what the page writes out, 34 of the first 35 are the same to the tenth of a point.
    Titles were one line of plain words: `\\`, sizes, maths, `\thanks`, several authors and amsart's own abstract are now set
    as they are written. A long heading ran off the page; it breaks into lines under its first word, with maths, emphasis,
    references and notes. Code keeps every space, in typewriter fonts at each size.
    All of that is written on in place (`doc/front.ts`): ` opens maths in a title, a name or a heading as in a paragraph,
    Shift + Enter starts another line in the title or under an author's name, and the file keeps the sizes, emphasis and
    notes it had round the words that changed. The title bar says Rⁿ for `$R^n$` (`doc/said.ts`).
    Forty-eight documents now hold it there (`e2e/pdflatex.e2e.mjs`): each word within a tenth of a point.
  - *The letters papers use, on the stage* (`engine/letters.ts`). Ctrl + Enter on a formula with 𝔼, ℝ, x̄, θ̂, Δx or x_{n+1}
    in it put the commands on the stage as letters (m a t h b b R). Each is one name now, in the tree, the text form, LaTeX
    both ways and drawn as LaTeX draws it (`scripts/stageletters.py`). A command it doesn't know is refused by its name.
    Bold is a letter of its own too (𝐱 = x𝐢 + y𝐣 had one x in it): two vectors keep the dot between them, 𝐀𝐱 takes none, d𝐫/dt
    is a slope, and 𝐚 × 𝐛 is refused rather than read as a number. A named vector is checked as three numbers (`asVectors`),
    so |𝐮·𝐯| = |𝐮||𝐯| and dividing by 𝐮 are refused. (𝐚·𝐛)𝐜 keeps its
    brackets (`setApart`): they say which two make the number. 𝐮·𝐮 is |𝐮|², and |𝐮 + 𝐯|² opens as a dot product with itself. They are typed as they are said,
    in any maths box and on the page: xbar, muhat, vec u, bold u, u dot v (`ui/letterfield.ts`, `mathed/edit.ts` `take`). x(t) is x at the time t, not x times t.
    A subscript of i, j, k, l, m or n is an index: Σ x_i written out is x₁ + x₂ + …, a_{i+1} − a_i telescopes, and the
    check gives x_n and x_6 one value where n is 6. Σ x_i up to n is a quantity like a letter, so C m then `e` on
    Σ (x_i − μ)² finds the mean. n counts, so it is never what is solved for or differentiated by while there is another.
    "Solve for which letter?" took one key, so x_1 beside x_2 could not be chosen: it takes a name as it is typed, or ← →.
  - *Vectors, paths and fields by hand* (`engine/curves.ts`, `engine/fields.ts`, `ui/vectorkeys.ts`). The user: "e is not that
    important … improve the user doing the math … the c menu feels dull and empty compared to the others". So C has a section
    for a vector, and what is in it depends on what the vector is: an arrow (length, unit, angle, dot, shadow, cross), a path
    (velocity, speed, tangent, length, curvature, the line that touches it, ∫ and lim) or a field (divergence, curl, the f
    it is the gradient of, the work it does along a path). The other one is taken from another line of the stage, or typed
    in the card. Each writes the question out as a line, never the answer: the person works it out with s, d and C.
    d, s, ∫ and lim go entry by entry; vectors never merge as powers, so (𝐚·𝐛/𝐛·𝐛)𝐛 waits for its number.
    u at the start of a line that a card made takes the line back; r brings it again (`sheet.ts` `MADE`).
  - *The same region another way* (`engine/regions.ts`): y on ∫∫ writes the other order, in as many pieces as it takes, and p
    goes to polar where it fits. Ends are found by numbers and named exactly; one that has no name is refused.
  - *Pictures for all of it* (`src/story/region.ts`, `curve.ts`, `work.ts`): a region cut in strips, rows or rings and wedges;
    a path walked, pulled straight for its length; the field's arrow with its shadow on the path's direction, added up.
  - *∫_C 𝐅·d𝐫 from the sentence it is in* (`engine/along.ts`). A book writes the work over a curve C and says what 𝐅, 𝐫(t) and
    0 ≤ t ≤ 2π are in the words beside it. The line keeps the integral as one letter with a long name until C p puts the path
    in; what it needs is read off the page, taken from another line, or typed in the card. A range changed on the page plays
    the steps again. The graph draws the path in its field, and the point dragged along it adds up the work so far. Typed
    on the stage as int_C and oint: a space after a curve's name goes on to what is under the ∫, since C has no upper bound.
  - s says what is left: "Shorter under Tab: trig: Pythagorean", or that the rest is calculus. C opens on the innermost thing
    that comes next (the d/dt inside an ∫). An integral read from its other end turns a d/dt inside round too.
  - *C as open as f and Tab* (`engine/signs.ts`, `ui/calcsigns.ts`). The user, after the pictures: "why is the C calc menu still
    dull empty and quite useless … it doesnt let you do what you want to do, it just shows you maybe 1-2 things you could do …
    I wanted like the tabs the chips, submenus for like integrals derivatives sums, products". C had listed what Algebrix
    found for a line. Now it opens as f does: a box that takes any sign (`int_0^1`, `d/dt`, 2π int_0^1 x, or your own u =),
    examples as chips, and Derivatives, Integrals, Sums, Products and Limits always there. Every sign can go over every line:
    the line itself, the rule of y = f(x), left less right of an equation, or what is under the sign already in it (∫ 1/n² dn
    beside Σ 1/n²). A sign that is in the line has the choices in it that are yours: u, parts, where to cut, where to start.
    A card too long for its line is drawn over f(x), as a book has it, and the box says it in full. The old keys are where
    they were and work from every tab; a new card's key is its own tab's. The picture is a tile beside the cards now.
  - *C is a toolbox* (12-22 23:33, on seeing the cards above: "you are finding the curve, avg, around the x axis, I meant
    techniques there and stuff to do the integral, how to move it around, not do special problems on it"; and at the first
    answer to that, rows of worked-out results, "do you remember our philosophies building this?"). Each tab has the few
    general moves of its sign, always in the same order under the same keys, each card drawn as the move (u = □) and never as
    its result (`ui/toolbox.ts`). The choice in it is yours: the piece you have selected, or what you type; Enter alone takes
    the usual one. What a book would try is in Ideas, what a sign is used for in Applications: the last two tabs.
  - *Write it with ?* (`engine/rest.ts`, `ui/foundfield.ts`). The user: "the move where you want it in a form but you dont
    know the other terms around is a really good feature, it should be like a staple, and really intuitive, fast and very
    expressible to use". ? opens the aimed piece (chosen on a card; the manual moved to F1). You write the part you know and
    what is missing stands after it as you type; a ? inside shows its value in its place; Tab makes it yours to type on.
  - *The smaller philosophies* (12-23 03:44: "all the smaller philosophies that I always yapped with you about"). The new C
    held up against them broke three. It showed greyed cards: gone, their keys still say why. By parts and u left nothing
    aimed: what a step leaves to do is aimed now. It was all cards: a term is pushed out of an ∫, a Σ, a limit, a d/dx or a
    fraction with a sign of its own, and back in (`engine/apart.ts`), an end of a Σ lets a term out (`engine/ends.ts`), and
    a card whose move is a push says so in its corner.
  - *C is the tricks, done* (12-23 05:14: "multiplying the function by 1 then another, or adding … I meant integral tricks and
    stuff this is algebra stuff … there shouldn't be that much manual typing"). The toolbox of blanks went too. A card is a
    trick for this very integral with the choice in it made (`engine/tricks.ts`): the u, the parts, the letter, by parts to
    the end, the other half, Feynman's t. No algebra (Tab has it), nothing to type, and resting on a card plays it on the
    equation ("I wish I can highlight something and see how it applies back to the equation").
  - *The Gaussian by hand* (05:41: "the substitution b button is kinda meh, I use it and I want it to be something like r^2 and
    it doesnt let me … I am currently trying to do the gaussian integral … each time I try there is always some error …
    I purposfuly tried not to tell you to see if I can do it generally"). `playtest/FRICTION.md` has what stood in the way
    and the general fix for each: b takes an expression (x² + y² as r²) where the piece stands, letters that run stay apart by
    themselves, ↓ goes under the sign, two ∫ go together as one ∫∫, polar goes on from your own r, equations multiply, a
    letter that starts as a positive number is one, and nothing that has to be added up may hold a key.
  - *A list for every problem* (05:46: "any problem you do ever, and see why and try to keep a list and when your done try to
    have a solutions"): `playtest/FRICTION.md`, kept by the `playtest` skill.
  - *Back the way it came* (06:44: "what if instead of switching them I want to bring an integral out? you can bring it in but
    if you click the key to make it do the opposite it just switches the integral, you should always be able to go back like
    that"). An inner ∫ or Σ comes out by itself, and only one that holds both letters changes places (`engine/nested.ts`).
    Every piece of 80 lines was then pushed all four ways and back, and 326 of 578 returned; the ones with a true opposite got
    it, and right after a push the opposite key takes back any of them (`ui/push.ts`). What has something after it keeps its
    brackets on the stage too: (Σ n)x, (∫ y² dy)x.
  - *The Lego sound* (05:10, with a clip of the game: "I remember you did it but it quite wasnt the same, can you add it and
    make it well?"). The old one was a bell in a room, climbing a scale. The clip is dry clicks with no note, five
    milliseconds each, in twos and threes, in a run of 0.62 s; then a burst with air and weight in it, and a sparkle up a
    major scale. Each was measured and made again from scratch (`packs/sounds/build.ts`; no recording is in the repo). Fast
    moves are the next handful of the run each, so working quickly is the sound of building.
    Sent, and not it yet (07:35: "I wanted the actual building sound, make it more accurate, not that end part"). The run was
    five made-up handfuls; in the clip it is four, always in the same order, 0.62 s. Each of its 32 clicks was measured again,
    by how it goes over time and pitch (`packs/sounds/buildclicks.ts`), and the burst and the sparkle are gone: solved is the
    run and one firm click. Over the whole run it is 2.5 dB from the clip on average, where the one before was 4.3.
  - *Parked by the user:* hand signs or writing in the air ("too ambitious yet").
