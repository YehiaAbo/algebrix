// The steps e takes, printed: for looking at how a problem is solved, not only whether it is.
//
//   npm run steps -- "x^3 - 3x + 1 = 0" "int_0^1 x ln(x) dx"        (solve for t: "t^2 = 4::t")
//   V=1 npm run steps -- "…"                                          (also what the check refused)
import { createServer } from 'vite';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const server = await createServer({ root, server: { middlewareMode: true, hmr: false }, logLevel: 'error', appType: 'custom' });
const load = p => server.ssrLoadModule(p);
const { parseEquation } = await load('/src/engine/parse.ts');
const { solveAll } = await load('/src/engine/solve.ts');
const { isolate } = await load('/src/engine/isolate.ts');
const { finishCalc } = await load('/src/engine/calcmoves.ts');
const { exactSteps } = await load('/src/engine/exact.ts');
const { formsFor } = await load('/src/engine/forms.ts');
const { evaluate, symbols, relOf } = await load('/src/engine/ast.ts');
const { toText } = await load('/src/engine/print.ts');
if (!process.env.V) console.error = () => {};

const MOST = 16, line = s => console.log(`    ${s.label.slice(0, 70).padEnd(42)} ${toText(relOf(s.eq) === 'expr' ? s.eq.lhs : s.eq)}`);
const show = steps => { steps.slice(0, MOST).forEach(line); if (steps.length > MOST) console.log(`    … ${steps.length - MOST} more`); };
for (const arg of process.argv.slice(2)) {
  const [src, v = 'x'] = arg.split('::'), e = parseEquation(src, true), t0 = performance.now();
  console.log(`\n${toText(relOf(e) === 'expr' ? e.lhs : e)}`);
  if (relOf(e) === 'expr') {
    const r = finishCalc(e), steps = r.steps.length ? r.steps : exactSteps(e) ?? [], end = steps.at(-1)?.eq.lhs ?? e.lhs;
    show(steps);
    if (process.env.F) for (const f of formsFor(e, e.lhs.id)) console.log(`    Tab ${f.name.padEnd(38)} ${toText(f.eq.lhs).slice(0, 120)}`);
    if (r.stuck) console.log(`  stuck: ${r.stuck}`);
    if (!symbols(end).length) console.log(`  = ${evaluate(end, {})}`);
  } else {
    const r = isolate(e, v), all = solveAll(e, v);
    if (Array.isArray(r)) show(r);
    if (r.stuck ?? r.error) console.log(`  stuck: ${r.stuck ?? r.error}`);
    console.log(`  => ${'error' in all ? all.error : all.every?.text ?? all.text ?? (all.values.join(', ') || 'no solution')}`);
  }
  console.log(`  ${Math.round(performance.now() - t0)} ms`);
}
await server.close();
