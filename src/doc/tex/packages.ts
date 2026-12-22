// What papers take from packages that KaTeX doesn't have, as KaTeX macros (render.ts MACROS): siunitx's
// numbers and units, physics' derivatives and brackets, graphicx's boxes (their insides drawn), amsmath's
// last few, and commands that only steer TeX (\qedhere, \index, \protect) drawn as nothing. A paper's
// own definitions win over these (render.ts DOC). Pure: no DOM.

/** a macro's context as KaTeX hands it over (katex/src/MacroExpander.js) */
interface Tok { text: string }
interface Ctx { future(): Tok; popToken(): Tok; consumeSpaces(): void; consumeArgs(n: number): Tok[][] }
type Macro = string | ((c: Ctx) => string);

/** the next argument as text: a {group}'s inside or one token */
const arg = (c: Ctx) => c.consumeArgs(1)[0].slice().reverse().map(t => t.text).join('');
/** the next argument's tokens, in order */
const toks = (c: Ctx) => c.consumeArgs(1)[0].slice().reverse().map(t => t.text);
/** an optional [..] if one comes next (its inside), else undefined */
function opt(c: Ctx): string | undefined {
  c.consumeSpaces();
  if (c.future().text !== '[') return undefined;
  c.popToken();
  let s = '';
  for (let t = c.popToken(); t.text !== ']' && t.text !== 'EOF'; t = c.popToken()) s += t.text;
  return s;
}
/** a star right after the command (\abs*{x}): taken */
function star(c: Ctx): boolean {
  if (c.future().text !== '*') return false;
  c.popToken();
  return true;
}
/** drops n arguments (and an optional [..] first, when asked): the command steers TeX, draws nothing */
const nothing = (n: number, optional = false) => (c: Ctx) => { star(c); if (optional) opt(c); for (let i = 0; i < n; i++) c.consumeArgs(1); return ''; };

// siunitx: \SI{1.381e-23}{\joule\per\kelvin} is 1.381 × 10⁻²³ J K⁻¹
const UNITS: Record<string, string> = {
  meter: 'm', metre: 'm', gram: 'g', kilogram: 'kg', second: 's', kelvin: 'K', joule: 'J', newton: 'N', watt: 'W',
  hertz: 'Hz', pascal: 'Pa', volt: 'V', ampere: 'A', mole: 'mol', candela: 'cd', coulomb: 'C', tesla: 'T',
  ohm: '\\Omega', electronvolt: 'eV', farad: 'F', henry: 'H', weber: 'Wb', siemens: 'S', becquerel: 'Bq',
  gray: 'Gy', liter: 'L', litre: 'L', minute: 'min', hour: 'h', day: 'd', bar: 'bar', barn: 'b', dalton: 'Da',
  atomicmassunit: 'u', astronomicalunit: 'au', lumen: 'lm', lux: 'lx', radian: 'rad', steradian: 'sr',
  degreeCelsius: '{}^{\\circ}\\mathrm{C}', degree: '{}^{\\circ}', arcminute: '\\prime', arcsecond: '\\prime\\prime',
  percent: '\\%', angstrom: '\\mathring{A}', parsec: 'pc', lightyear: 'ly', byte: 'B', bit: 'bit', calorie: 'cal',
};
const PREFIX: Record<string, string> = {
  yocto: 'y', zepto: 'z', atto: 'a', femto: 'f', pico: 'p', nano: 'n', micro: '\\mu', milli: 'm', centi: 'c',
  deci: 'd', deca: 'da', deka: 'da', hecto: 'h', kilo: 'k', mega: 'M', giga: 'G', tera: 'T', peta: 'P', exa: 'E',
  zetta: 'Z', yotta: 'Y',
};
/** a unit as siunitx sets it (powers, not a slash: J K^-1) */
function units(ts: string[]): string {
  const out: { s: string; p: number }[] = [];
  let pre = '', neg = false, lit = '';
  const put = (s: string) => { out.push({ s: pre + s, p: neg ? -1 : 1 }); pre = ''; neg = false; };
  const flush = () => { if (lit.trim()) out.push({ s: lit.trim(), p: 1 }); lit = ''; };
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i], n = t.slice(1);
    if (t[0] === '\\' && PREFIX[n] !== undefined) { flush(); pre = PREFIX[n]; }
    else if (t[0] === '\\' && UNITS[n] !== undefined) { flush(); put(UNITS[n]); }
    else if (t === '\\per') { flush(); neg = true; }
    else if (t === '\\squared' || t === '\\cubed') { const u = out[out.length - 1]; if (u) u.p *= t === '\\squared' ? 2 : 3; }
    else if (t === '\\tothe' || t === '\\raiseto') { const u = out[out.length - 1]; const g = ts[i + 1] === '{' ? ts.slice(i + 2, ts.indexOf('}', i)).join('') : ts[i + 1]; if (u) u.p *= Number(g) || 1; i = ts[i + 1] === '{' ? ts.indexOf('}', i) : i + 1; }
    else if (t === '.' || t === '~') flush();
    else lit += t;
  }
  flush();
  return out.map(u => `\\mathrm{${u.s}}${u.p !== 1 ? `^{${u.p}}` : ''}`).join('\\,');
}
/** a number as siunitx sets it: 1.381e-23 is 1.381 × 10^{-23}, e6 is 10^6, +- is ± */
function num(s: string): string {
  s = s.replace(/\s+/g, '').replace(/\+-/g, '\\pm ');
  const m = /^(.*?)[eE]([-+]?\d+)$/.exec(s);
  if (!m) return s;
  return `${m[1] ? `${m[1]}\\times` : ''}10^{${m[2].replace(/^\+/, '')}}`;
}

/** a derivative (physics): \dv{f}{x}, \dv[2]{f}{x}, \dv{x} (the operator alone), \pdv{f}{x}{y} */
const deriv = (d: string) => (c: Ctx) => {
  const n = opt(c), f = arg(c);
  c.consumeSpaces();
  const pow = n ? `^{${n}}` : '';
  if (c.future().text !== '{') return `\\frac{${d}${pow}}{${d}${f}${pow}}`;
  const x = arg(c);
  c.consumeSpaces();
  if (d === '\\partial' && c.future().text === '{') { const y = arg(c); return `\\frac{${d}^{2}${f}}{${d}${x}\\,${d}${y}}`; }
  return `\\frac{${d}${pow}${f}}{${d}${x}${pow}}`;
};
/** a bracket pair grown to fit (physics' \abs, \norm; \abs* stays its size) */
const pair = (l: string, r: string) => (c: Ctx) => (star(c) ? `\\mathopen{${l}}${arg(c)}\\mathclose{${r}}` : `\\left${l}${arg(c)}\\right${r}`);

const INT = '\\int\\mathchoice{\\mkern-9mu}{\\mkern-6mu}{\\mkern-6mu}{\\mkern-6mu}';

export const PACKAGE_MACROS: Record<string, Macro> = {
  // siunitx
  '\\SI': c => { opt(c); const n = arg(c), u = toks(c); return `${num(n)}\\,${units(u)}`; },
  '\\si': c => { opt(c); return units(toks(c)); },
  '\\unit': c => { opt(c); return units(toks(c)); },
  '\\num': c => { opt(c); return num(arg(c)); },
  '\\SIrange': c => { opt(c); const a = arg(c), b = arg(c), u = units(toks(c)); return `${num(a)}\\,${u}\\text{ to }${num(b)}\\,${u}`; },
  '\\ang': c => { opt(c); return `${arg(c).split(';').filter(Boolean).map((v, i) => v + ['^{\\circ}', '^{\\prime}', '^{\\prime\\prime}'][i]).join('')}`; },
  // physics
  '\\dv': deriv('\\mathrm{d}'),
  '\\pdv': deriv('\\partial'),
  '\\abs': pair('\\lvert', '\\rvert'),
  '\\norm': pair('\\lVert', '\\rVert'),
  '\\expval': pair('\\langle', '\\rangle'),
  '\\order': c => `\\mathcal{O}\\left(${arg(c)}\\right)`,
  '\\comm': c => `\\left[${arg(c)},${arg(c)}\\right]`,
  '\\acomm': c => `\\left\\{${arg(c)},${arg(c)}\\right\\}`,
  '\\mel': c => `\\left\\langle ${arg(c)}\\middle\\vert ${arg(c)}\\middle\\vert ${arg(c)}\\right\\rangle`,
  '\\dd': c => { c.consumeSpaces(); return c.future().text === '{' ? `\\mathrm{d}${arg(c)}` : '\\mathrm{d}'; },
  '\\grad': '\\nabla',
  '\\curl': '\\nabla\\times',
  '\\laplacian': '\\nabla^{2}',
  '\\tr': '\\operatorname{tr}',
  '\\Tr': '\\operatorname{Tr}',
  '\\rank': '\\operatorname{rank}',
  '\\erf': '\\operatorname{erf}',
  '\\Res': '\\operatorname{Res}',
  '\\vb': c => `\\mathbf{${arg(c)}}`,
  '\\va': c => `\\vec{\\mathrm{${arg(c)}}}`,
  '\\vu': c => `\\hat{\\mathbf{${arg(c)}}}`,
  '\\qq': c => `\\quad\\text{${arg(c)}}\\quad`,
  '\\qc': ',\\quad',
  // fonts from packages: bm, dsfont, bbm, mathrsfs (KaTeX has \mathscr), slashed
  '\\bm': '\\boldsymbol{#1}',
  '\\mathds': '\\mathbb{#1}',
  '\\mathbbm': '\\mathbb{#1}',
  '\\slashed': '\\mathrlap{\\mkern1mu/}#1',
  '\\textsc': '\\textrm{#1}',
  // graphicx and boxes: what is inside them
  '\\scalebox': c => { arg(c); opt(c); return `{${arg(c)}}`; },
  '\\rotatebox': c => { opt(c); arg(c); return `{${arg(c)}}`; },
  '\\resizebox': c => { star(c); arg(c); arg(c); return `{${arg(c)}}`; },
  '\\parbox': c => { opt(c); opt(c); opt(c); arg(c); return `\\text{${arg(c)}}`; },
  '\\makebox': c => { opt(c); opt(c); return `\\text{${arg(c)}}`; },
  '\\framebox': c => { opt(c); opt(c); return `\\fbox{${arg(c)}}`; },
  '\\nicefrac': c => `{}^{${arg(c)}}\\!/\\!{}_{${arg(c)}}`,
  '\\sfrac': c => `{}^{${arg(c)}}\\!/\\!{}_{${arg(c)}}`,
  // tables (colortbl, diagbox, tablefootnote)
  '\\cellcolor': nothing(1, true),
  '\\rowcolor': nothing(1, true),
  '\\diagbox': c => { opt(c); const a = arg(c); return `${a}\\backslash ${arg(c)}`; },
  '\\tablefootnote': nothing(1),
  // amsmath's last few
  '\\iiiint': INT + INT + INT + '\\int',
  '\\idotsint': '\\int\\cdots\\int',
  '\\sideset': c => { const a = arg(c), b = arg(c); return `{}${a}\\!\\mathop{${arg(c)}}\\nolimits${b}`; },
  '\\hdotsfor': c => { opt(c); arg(c); return '\\cdots'; },
  '\\shoveright': '#1',
  '\\shoveleft': '#1',
  '\\leftroot': nothing(1),
  '\\uproot': nothing(1),
  '\\Hat': '\\hat{#1}', '\\Check': '\\check{#1}', '\\Tilde': '\\tilde{#1}', '\\Acute': '\\acute{#1}', '\\Grave': '\\grave{#1}',
  '\\Dot': '\\dot{#1}', '\\Ddot': '\\ddot{#1}', '\\Breve': '\\breve{#1}', '\\Bar': '\\bar{#1}', '\\Vec': '\\vec{#1}',
  // \mathchar'26 (the bar of đ, \mathchar'26\mkern-12mu d): the macron; other numbers their character
  '\\mathchar': c => {
    let s = '', t = c.popToken().text;
    const base = t === "'" ? 8 : t === '"' ? 16 : 10;
    if (base === 10) s = t;
    for (; /^[0-9A-Fa-f]$/.test(c.future().text); ) s += c.popToken().text;
    const n = parseInt(s, base);
    return n === 0o26 ? '\\mathord{\\char"AF}' : `\\mathord{\\char${n}}`;
  },
  // what steers TeX and draws nothing
  '\\qedhere': '',
  '\\qedsymbol': '\\square',
  '\\openbox': '\\square',
  '\\protect': '',
  '\\normalfont': '',
  '\\ttfamily': '',
  '\\rmfamily': '',
  '\\phantomsection': '',
  '\\nobreak': '',
  '\\allowbreak': '',
  '\\@': '',
  '\\index': nothing(1),
  '\\vspace': nothing(1),
  '\\hypertarget': c => { arg(c); return arg(c); },
};
