// What Ctrl K matches: the words you type against a name and the other words people use for it. Pure (no DOM).

/** other names for the same thing: anything in the first column's reach is found by the words beside it */
const ALSO: [RegExp, string][] = [
  [/factor/, 'factorise factorize brackets common'],
  [/expand|distribute/, 'multiply out foil open brackets'],
  [/completed square/, 'complete the square vertex form'],
  [/quadratic formula/, 'discriminant roots abc'],
  [/simplif|tidy|collected/, 'clean up combine like terms cancel'],
  [/move .*across/, 'transpose other side bring over subtract both'],
  [/partial fraction/, 'apart split decompose'],
  [/one fraction/, 'common denominator together combine'],
  [/by parts/, 'integration uv ibp'],
  [/u = |substitut|sub in|put back/, 'substitution u-sub replace plug'],
  [/d\/dx|derivative|d\/d/, 'differentiate slope'],
  [/antiderivative|∫|integra/, 'integrate integral area'],
  [/l'?hopital/, 'hospital limit 0/0'],
  [/rationali|conjugate/, 'conjugate root bottom surd'],
  [/denest/, 'nested root surd'],
  [/reduce it|r₂|row/, 'rref gauss jordan elimination row echelon'],
  [/determinant/, 'det'],
  [/eigen/, 'lambda characteristic diagonal'],
  [/null space/, 'kernel'],
  [/square root/, 'sqrt'],
  [/natural log/, 'ln logarithm'],
  [/e to the/, 'exp exponential'],
  [/flip/, 'reciprocal 1 over'],
  [/theme/, 'dark light mode night colour color'],
  [/sound|volume/, 'mute audio quiet'],
  [/speed|flash/, 'fast animation slow'],
  [/solve/, 'answer finish find x'],
  [/undo/, 'back'],
  [/work|document/, 'files projects workspace open'],
  [/graph/, 'plot draw desmos'],
  [/page|\.tex|overleaf/, 'paper latex export document'],
  [/key|manual/, 'help shortcuts'],
];

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’′]/g, "'");

/** how well a name answers what was typed: 0 not at all, higher is better. Every word typed must be found. */
export function score(query: string, name: string, extra = ''): number {
  const words = plain(query).split(/\s+/).filter(Boolean), n = plain(name);
  if (!words.length) return 1;
  const more = ` ${plain(extra)} ${ALSO.filter(([re]) => re.test(n)).map(a => a[1]).join(' ')}`;
  let total = n.startsWith(words.join(' ')) ? 4 : 0;
  for (const w of words) {
    const at = n.indexOf(w);
    if (at === 0) total += 4;
    else if (at > 0 && /[^a-z0-9]/.test(n[at - 1])) total += 3;
    else if (more.includes(` ${w}`)) total += 2;
    // the middle of a word only counts once there is enough of it to mean something
    else if (at > 0 && w.length > 2) total += 1;
    else return 0;
  }
  return total / words.length;
}

/** the best matches first; ties keep the order they came in. What can't be done here loses to what can,
 *  unless its own name was typed and the other only mentions the word. */
export function ranked<T extends { name: string; words?: string; ok?: boolean }>(query: string, items: T[]): T[] {
  const off = (it: T) => it.ok === false;
  return items.map((it, i) => ({ it, i, s: score(query, it.name, it.words) }))
    .filter(r => r.s > 0 && (query.trim() || !off(r.it)))
    .map(r => ({ ...r, s: off(r.it) ? r.s - 5.5 : r.s }))
    .sort((a, b) => b.s - a.s || a.i - b.i).map(r => r.it);
}
