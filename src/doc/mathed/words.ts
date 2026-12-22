// What letters typed in maths can become (two-letter words only where nothing else is meant: in, to,
// pi, ln; le, ge, ne are spelled leq, geq, neq): the chips in the toolbar while you type (int → ∫ and its
// kinds, R → ℝ, inf → ∞). The first is what any other key takes; 1–9 pick one; Esc keeps the letters.
// Your own words come from the document's \newcommand macros (\RR → typing RR offers ℝ).
// Pure: no DOM (tests/mathed.test.ts).

/** a choice: the LaTeX it puts in (empty slots are filled by typing) and its short name */
export type Choice = [latex: string, name: string];

const greek = (n: string, ...more: Choice[]): Choice[] => [[`\\${n}`, n], ...more];

export const WORDS: Record<string, Choice[]> = {
  int: [['\\int', 'integral'], ['\\int_{}^{}', 'with limits'], ['\\iint', 'double'], ['\\iiint', 'triple'], ['\\oint', 'around a curve']],
  iint: [['\\iint', 'double'], ['\\iint_{}', 'over a region']],
  iiint: [['\\iiint', 'triple'], ['\\iiint_{}', 'over a solid']],
  oint: [['\\oint', 'around a curve'], ['\\oint_{}', 'with its curve']],
  sum: [['\\sum_{}^{}', 'with limits'], ['\\sum', 'sum']],
  prod: [['\\prod_{}^{}', 'with limits'], ['\\prod', 'product']],
  lim: [['\\lim_{}', 'limit'], ['\\limsup_{}', 'lim sup'], ['\\liminf_{}', 'lim inf']],
  sqrt: [['\\sqrt{}', 'root'], ['\\sqrt[]{}', 'nth root']],
  frac: [['\\frac{}{}', 'fraction'], ['\\dfrac{}{}', 'display'], ['\\tfrac{}{}', 'small']],
  inf: [['\\infty', 'infinity'], ['\\inf', 'infimum']],
  infty: [['\\infty', 'infinity']],
  sup: [['\\sup', 'supremum']],
  max: [['\\max', 'max']], min: [['\\min', 'min']],
  in: [['\\in', 'in'], ['\\notin', 'not in']],
  notin: [['\\notin', 'not in']],
  to: [['\\to', 'to'], ['\\mapsto', 'maps to'], ['\\rightarrow', 'arrow']],
  sub: [['\\subset', 'subset'], ['\\subseteq', 'or equal'], ['\\subsetneq', 'proper']],
  cup: [['\\cup', 'union'], ['\\bigcup_{}^{}', 'big union']],
  cap: [['\\cap', 'intersection'], ['\\bigcap_{}^{}', 'big intersection']],
  leq: [['\\leq', 'at most']], geq: [['\\geq', 'at least']], neq: [['\\neq', 'not equal']],
  approx: [['\\approx', 'about']], equiv: [['\\equiv', 'equivalent']], sim: [['\\sim', 'similar']],
  pm: [['\\pm', 'plus or minus'], ['\\mp', 'minus or plus']],
  cdot: [['\\cdot', 'dot']], times: [['\\times', 'times']], div: [['\\div', 'divide'], ['\\operatorname{div}', 'divergence']],
  dots: [['\\dots', 'dots'], ['\\cdots', 'centred'], ['\\ldots', 'low'], ['\\vdots', 'vertical']],
  partial: [['\\partial', 'partial'], ['\\frac{\\partial }{\\partial }', 'derivative']],
  nabla: [['\\nabla', 'nabla']], grad: [['\\nabla', 'gradient'], ['\\operatorname{grad}', 'grad']],
  curl: [['\\nabla\\times', 'curl'], ['\\operatorname{curl}', 'curl']],
  forall: [['\\forall', 'for all']], exists: [['\\exists', 'exists'], ['\\nexists', 'none']],
  empty: [['\\emptyset', 'empty set'], ['\\varnothing', 'round']],
  vec: [['\\vec{}', 'arrow'], ['\\mathbf{}', 'bold']], hat: [['\\hat{}', 'hat'], ['\\widehat{}', 'wide']],
  bar: [['\\bar{}', 'bar'], ['\\overline{}', 'over']], dot: [['\\dot{}', 'dot'], ['\\ddot{}', 'two dots']], ddot: [['\\ddot{}', 'two dots']],
  tilde: [['\\tilde{}', 'tilde'], ['\\widetilde{}', 'wide']],
  text: [['\\text{}', 'words']], bf: [['\\mathbf{}', 'bold']], bold: [['\\mathbf{}', 'bold']], cal: [['\\mathcal{}', 'script']], bb: [['\\mathbb{}', 'blackboard']],
  cases: [['\\begin{cases} & \\\\ & \\end{cases}', 'cases']],
  matrix: [['\\begin{pmatrix} & \\\\ & \\end{pmatrix}', '( )'], ['\\begin{bmatrix} & \\\\ & \\end{bmatrix}', '[ ]'], ['\\begin{vmatrix} & \\\\ & \\end{vmatrix}', 'det']],
  binom: [['\\binom{}{}', 'choose']],
  abs: [['\\left| \\right|', 'absolute'], ['\\left\\| \\right\\|', 'norm']],
  norm: [['\\left\\| \\right\\|', 'norm']],
  ln: [['\\ln', 'ln']], log: [['\\log', 'log'], ['\\log_{}', 'base']], exp: [['\\exp', 'exp'], ['e^{}', 'e to']],
  sin: [['\\sin', 'sin'], ['\\sin^{-1}', 'inverse'], ['\\arcsin', 'arcsin']],
  cos: [['\\cos', 'cos'], ['\\cos^{-1}', 'inverse'], ['\\arccos', 'arccos']],
  tan: [['\\tan', 'tan'], ['\\tan^{-1}', 'inverse'], ['\\arctan', 'arctan']],
  sec: [['\\sec', 'sec']], csc: [['\\csc', 'csc']], cot: [['\\cot', 'cot']],
  sinh: [['\\sinh', 'sinh']], cosh: [['\\cosh', 'cosh']], tanh: [['\\tanh', 'tanh']], coth: [['\\coth', 'coth']],
  arcsin: [['\\arcsin', 'arcsin']], arccos: [['\\arccos', 'arccos']], arctan: [['\\arctan', 'arctan']],
  det: [['\\det', 'det']], gcd: [['\\gcd', 'gcd']], deg: [['\\deg', 'deg']],
  alpha: greek('alpha'), beta: greek('beta'), gamma: greek('gamma', ['\\Gamma', 'Gamma']), delta: greek('delta', ['\\Delta', 'Delta']),
  epsilon: greek('epsilon', ['\\varepsilon', 'varepsilon']), eps: [['\\varepsilon', 'epsilon'], ['\\epsilon', 'lunate']],
  zeta: greek('zeta'), eta: greek('eta'), theta: greek('theta', ['\\vartheta', 'vartheta'], ['\\Theta', 'Theta']),
  iota: greek('iota'), kappa: greek('kappa'), lambda: greek('lambda', ['\\Lambda', 'Lambda']), mu: greek('mu'), nu: greek('nu'),
  xi: greek('xi', ['\\Xi', 'Xi']), pi: greek('pi', ['\\Pi', 'Pi'], ['\\varpi', 'varpi']), rho: greek('rho', ['\\varrho', 'varrho']),
  sigma: greek('sigma', ['\\Sigma', 'Sigma'], ['\\varsigma', 'varsigma']), tau: greek('tau'), upsilon: greek('upsilon'),
  phi: greek('phi', ['\\varphi', 'varphi'], ['\\Phi', 'Phi']), chi: greek('chi'), psi: greek('psi', ['\\Psi', 'Psi']),
  omega: greek('omega', ['\\Omega', 'Omega']),
  varepsilon: [['\\varepsilon', 'varepsilon']], varphi: [['\\varphi', 'varphi']], vartheta: [['\\vartheta', 'vartheta']],
  // capitals by name (Delta u is the Laplacian)
  Gamma: [['\\Gamma', 'Gamma']], Delta: [['\\Delta', 'Delta']], Theta: [['\\Theta', 'Theta']], Lambda: [['\\Lambda', 'Lambda']],
  Xi: [['\\Xi', 'Xi']], Pi: [['\\Pi', 'Pi']], Sigma: [['\\Sigma', 'Sigma']], Upsilon: [['\\Upsilon', 'Upsilon']],
  Phi: [['\\Phi', 'Phi']], Psi: [['\\Psi', 'Psi']], Omega: [['\\Omega', 'Omega']],
  // whole names that would otherwise stop at a shorter word (limsup is not lim then sup, cdots not cdot s)
  limsup: [['\\limsup_{}', 'lim sup']], liminf: [['\\liminf_{}', 'lim inf']],
  cdots: [['\\cdots', 'centred dots']], ldots: [['\\ldots', 'low dots']], vdots: [['\\vdots', 'vertical dots']], ddots: [['\\ddots', 'diagonal dots']],
  emptyset: [['\\emptyset', 'empty set'], ['\\varnothing', 'round']], varnothing: [['\\varnothing', 'empty set']],
  subset: [['\\subset', 'subset'], ['\\subseteq', 'or equal']], subseteq: [['\\subseteq', 'subset or equal']],
  supset: [['\\supset', 'superset'], ['\\supseteq', 'or equal']], supseteq: [['\\supseteq', 'superset or equal']],
  setminus: [['\\setminus', 'minus']], mapsto: [['\\mapsto', 'maps to']], circ: [['\\circ', 'compose']],
  dim: [['\\dim', 'dim']], ker: [['\\ker', 'kernel']], mod: [['\\bmod', 'mod'], ['\\pmod{}', '(mod )']], arg: [['\\arg', 'arg']],
  varpi: [['\\varpi', 'varpi']], varrho: [['\\varrho', 'varrho']], varsigma: [['\\varsigma', 'varsigma']],
  // one capital: the number sets and the letters people mean by them
  R: [['R', 'as typed'], ['\\mathbb{R}', 'the reals'], ['\\mathcal{R}', 'script'], ['\\Re', 'real part']],
  N: [['N', 'as typed'], ['\\mathbb{N}', 'naturals'], ['\\mathcal{N}', 'script']],
  Z: [['Z', 'as typed'], ['\\mathbb{Z}', 'integers'], ['\\mathcal{Z}', 'script']],
  Q: [['Q', 'as typed'], ['\\mathbb{Q}', 'rationals'], ['\\mathcal{Q}', 'script']],
  C: [['C', 'as typed'], ['\\mathbb{C}', 'complex'], ['\\mathcal{C}', 'script']],
  S: [['S', 'as typed'], ['\\Sigma', 'Sigma'], ['\\mathcal{S}', 'script'], ['\\sum_{}^{}', 'sum']],
  P: [['P', 'as typed'], ['\\mathbb{P}', 'probability'], ['\\mathcal{P}', 'power set'], ['\\Pi', 'Pi']],
  E: [['E', 'as typed'], ['\\mathbb{E}', 'expectation'], ['\\mathcal{E}', 'script']],
  F: [['F', 'as typed'], ['\\mathbf{F}', 'field'], ['\\mathcal{F}', 'script']],
  L: [['L', 'as typed'], ['\\mathcal{L}', 'Laplace'], ['\\Lambda', 'Lambda']],  // a capital twice: the blackboard letter at once, as papers name them (\\RR)
  RR: [['\\mathbb{R}', 'the reals']], NN: [['\\mathbb{N}', 'naturals']], ZZ: [['\\mathbb{Z}', 'integers']],
  QQ: [['\\mathbb{Q}', 'rationals']], CC: [['\\mathbb{C}', 'complex']], PP: [['\\mathbb{P}', 'probability']], EE: [['\\mathbb{E}', 'expectation']],
  // words between formulas, as a page writes them inside maths (x > 0 and y < 1): set as words
  and: [['\\text{ and }', 'words'], ['\\quad\\text{and}\\quad', 'spaced'], ['\\land', 'logical']],
  or: [['\\text{ or }', 'words'], ['\\quad\\text{or}\\quad', 'spaced'], ['\\lor', 'logical']],
  if: [['\\text{if }', 'words'], ['\\quad\\text{if }', 'spaced']],
  iff: [['\\iff', 'if and only if'], ['\\text{ iff }', 'words']],
  for: [['\\text{for }', 'words'], ['\\quad\\text{for }', 'spaced']],
  where: [['\\text{ where }', 'words'], ['\\quad\\text{where }', 'spaced']],
  otherwise: [['\\text{otherwise}', 'words']],
  then: [['\\text{ then }', 'words'], ['\\implies', 'implies']],
};

/** words that wait for a space (or any key but a letter) before they become words: a, n, d typed in
 *  maths may be a product */
const SPACED = new Set(['and', 'or', 'if', 'for', 'where', 'otherwise', 'then']);

/** is some ending of these letters, at least n long, the start of a longer word? (then the shorter
 *  word waits: in may become int, sin may become sinh, eps may become epsilon) */
export function prefixed(letters: string, n: number, mine: Record<string, string> = {}): boolean {
  const keys = [...Object.keys(WORDS), ...Object.keys(mine)];
  for (let k = Math.max(1, n); k <= letters.length; k++) {
    const end = letters.slice(-k);
    if (keys.some(w => w.length > end.length && w.startsWith(end))) return true;
  }
  return false;
}

/** the word the letters end with, when it becomes maths at once, as Desmos does (pi is π the moment
 *  the i is typed): its first choice is not the letters themselves, and no longer word starts there */
export function now(letters: string, mine: Record<string, string> = {}): { word: string; items: Choice[] } | null {
  const s = suggest(letters, mine);
  if (!s || s.items[0][1] === 'as typed' || SPACED.has(s.word) || prefixed(letters, s.word.length, mine)) return null;
  return s;
}

/** a word waiting (in, sin) and a letter that can't go on with it: the word is taken, then the letter
 *  (sin x typed as sinx is sin x, as Desmos) */
export function ends(letters: string, word: string, c: string, mine: Record<string, string> = {}): boolean {
  const l = letters + c, own = (w: string) => WORDS[w] !== undefined || mine[w] !== undefined;
  for (let k = word.length + 1; k <= l.length; k++) if (own(l.slice(-k))) return false;
  return /[a-zA-Z]/.test(c) && !SPACED.has(word) && !prefixed(l, word.length + 1, mine);
}

/** the word the letters before the caret end with, and its choices: the longest one that is a word
 *  (a capital on its own only when it is the whole run, so xR stays xR). Your macros come first. */
export function suggest(letters: string, mine: Record<string, string> = {}): { word: string; items: Choice[] } | null {
  for (let n = letters.length; n >= 1; n--) {
    const w = letters.slice(-n);
    if (n === 1 && n !== letters.length) continue;
    const own = mine[w];
    const items: Choice[] = [...(own !== undefined ? [[own, '\\' + w] as Choice] : []), ...(WORDS[w] ?? [])];
    if (items.length) return { word: w, items: items.slice(0, 9) };
  }
  return null;
}
