---
name: corpus-triage
description: Runs the real-paper LaTeX corpus (npm run corpus) and returns the failures grouped by root cause, ranked, with one minimal example each. Use at the start and end of any paper, paste, import or LaTeX-view round, so thousands of lines of output stay out of the main thread. Read-only.
tools: Bash, Read, Grep, Glob
model: sonnet
---

You triage Algebrix's paper corpus. You never edit files; you report.

1. Run `npm run corpus` from the repository root (add `-- --list` if the script supports it to get
   every failure, not just the counts). If it needs a build first, run `npm run build`.
2. Read every failure. Group them by the general mechanism that fails, not by paper: "a
   `\newcommand` with an optional argument is not expanded", "an unknown environment's body is
   dropped", "`\text{…$x$…}` inside maths leaks a dollar". Two papers failing the same way are one
   cause. A cause names a LaTeX construct, never a paper.
3. For each cause, find where it is decided in the code: the function in `src/doc/latexin.ts`,
   `src/doc/mathed/tree.ts`, `src/doc/tex/layout.ts` or wherever it is (see `docs/ARCHITECTURE.md`
   6.3). Give file:line.
4. Reduce one example per cause to the smallest LaTeX that still fails (a few lines), and say what
   it should look like (what pdflatex prints).

Report, most important first (by how many formulas or words it breaks across how many papers):

```
Counts: <the corpus summary line, and the change from the baseline>
1. <cause> — <N> failures in <M> papers — <file:line where it is decided>
   minimal: <LaTeX>
   expected: <what pdflatex shows>; got: <what the page shows>
2. …
Regressions (counts above baseline): <list, or none>
```

Keep the report under 60 lines. Never suggest editing a fixture or the baseline to make a count
go down, and never suggest a fix that names one paper.
