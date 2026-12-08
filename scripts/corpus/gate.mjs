// `npm run corpus`: the cold-paste corpus as a ratchet. Fetches the papers (once), runs the check
// (README.md here), then compares every paper with baseline.json: no paper may have more broken
// formulas (bad) or raw LaTeX leaking into its words (leaks) than before, and none may stop reading
// (fewer blocks than half its baseline). A fix that helps one paper and hurts another fails here,
// even if the totals went down. Unknown commands are shown, not gated (pasted fragments really do
// use commands they never define).
//   npm run corpus              check against the baseline
//   npm run corpus -- --update  after an improvement: write the new, lower counts as the baseline
// The baseline only moves down: --update refuses while anything is worse.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const basePath = fileURLToPath(new URL('./baseline.json', import.meta.url));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] }).toString();

run('node', ['scripts/corpus/fetch.mjs']);
try { run('npx', ['vitest', 'run', '--config', 'scripts/corpus/vitest.config.ts', '--reporter=dot']); }
catch (e) { console.log(String(e.stdout ?? '') + String(e.stderr ?? '').slice(-4000)); console.log('The corpus check itself failed (see above).'); process.exit(1); }

const now = JSON.parse(readFileSync(root + '.corpus/summary.json', 'utf8'));
const base = JSON.parse(readFileSync(basePath, 'utf8'));
const GATED = ['bad', 'leaks'];
const sum = s => Object.values(s).reduce((t, p) => { for (const k of ['maths', 'bad', 'unknown', 'leaks']) t[k] = (t[k] ?? 0) + p[k]; return t; }, {});
const worse = [], better = [];
for (const [paper, b] of Object.entries(base)) {
  const n = now[paper];
  if (!n) { worse.push(`${paper}: not read at all`); continue; }
  if (n.blocks < b.blocks / 2) worse.push(`${paper}: ${n.blocks} blocks, was ${b.blocks} (stopped reading part of it?)`);
  for (const k of GATED) {
    if (n[k] > b[k]) worse.push(`${paper}: ${k} ${b[k]} → ${n[k]}`);
    else if (n[k] < b[k]) better.push(`${paper}: ${k} ${b[k]} → ${n[k]}`);
  }
}
const t = sum(now), tb = sum(base);
console.log(`${Object.keys(now).length} papers, ${t.maths} formulas: broken ${t.bad} (baseline ${tb.bad}), ` +
  `leaks ${t.leaks} (${tb.leaks}), unknown commands ${t.unknown} (${tb.unknown}, not gated). Details: .corpus/report.txt`);
if (better.length) console.log('Better:\n  ' + better.join('\n  '));
if (worse.length) {
  console.log('WORSE than the baseline (fix the cause; never edit a paper or the baseline to pass):\n  ' + worse.join('\n  '));
  process.exit(1);
}
if (process.argv.includes('--update')) {
  const next = {};
  for (const [paper, n] of Object.entries(now)) next[paper] = { blocks: n.blocks, bad: n.bad, leaks: n.leaks, unknown: n.unknown, maths: n.maths };
  writeFileSync(basePath, JSON.stringify(next, null, 1) + '\n');
  console.log('Baseline updated.');
} else if (better.length) console.log('Improved: run `npm run corpus -- --update` and commit baseline.json so it stays improved.');
