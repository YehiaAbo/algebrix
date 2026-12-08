// Fetches the corpus (sources.json) into .corpus/raw and assembles each paper into .corpus/full, the
// way someone would paste it: a chapter in its book with the book's macros, a file with its \input
// preamble put in place. Files already fetched are kept (delete .corpus/raw to fetch again).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { createHash } from 'crypto';
const root = new URL('../../.corpus/', import.meta.url);
const raw = new URL('raw/', root), full = new URL('full/', root);
mkdirSync(raw, { recursive: true }); mkdirSync(full, { recursive: true });
const { base, files } = JSON.parse(readFileSync(new URL('sources.json', import.meta.url), 'utf8'));
const text = {};
for (const f of files) {
  const at = new URL(`${f.name}.tex`, raw);
  if (!existsSync(at)) {
    const r = await fetch(base + f.url);
    if (!r.ok) { console.error(`${f.name}: ${r.status} ${base + f.url}`); continue; }
    writeFileSync(at, await r.text());
  }
  text[f.name] = readFileSync(at, 'utf8');
  const md5 = createHash('md5').update(text[f.name]).digest('hex').slice(0, 8);
  if (f.md5 && f.md5 !== md5) console.warn(`${f.name}: changed upstream (${f.md5} -> ${md5}); counts may move`);
}
let n = 0;
for (const f of files) {
  if (f.part || text[f.name] === undefined) continue;
  let s = text[f.name];
  if (f.book) s = `\\documentclass{book}\n\\usepackage{amsmath,amssymb,amsthm}\n${text[f.book]}\n\\begin{document}\n${s}\n\\end{document}\n`;
  for (const [input, from] of Object.entries(f.inline ?? {})) s = s.split(`\\input{${input}}`).join(text[from]);
  writeFileSync(new URL(`${f.name}.tex`, full), s);
  n++;
}
console.log(`${n} papers in .corpus/full`);
