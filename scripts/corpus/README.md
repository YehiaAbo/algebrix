# Cold-paste corpus

Real LaTeX (Stacks, the HoTT book, Cambridge lecture notes, Lean blueprints, amsmath's own test
files, ACM/IEEE/LNCS/LIPIcs templates, Tufte, pandoc's reader test) read by the page exactly as a
paste reads it. It finds raw LaTeX that leaks into the words, formulas KaTeX can't draw, and commands
the document never defines.

    node scripts/corpus/fetch.mjs                              # once: papers into .corpus/
    npx vitest run --config scripts/corpus/vitest.config.ts    # the check

Results: `.corpus/report.txt` (each cause with its count, files and examples) and
`.corpus/summary.json` (per paper: blocks, formulas, broken formulas, unknown commands, leaks).
Fix the cause in the reader (`src/doc/latexin.ts`) or the drawing (`src/doc/tex/render.ts`,
`src/doc/tex/packages.ts`), never the paper. Baseline 2026-12-08: 25 papers, 20 broken formulas
(of about 25,000), all edge cases in the HoTT book and amsmath's tests.
