// What a name can be made of. Beyond a to z and small Greek, the ways papers write one quantity: capital Greek (Φ),
// a letter in another alphabet (ℝ, ℒ, 𝔤), one with an accent (x̄, θ̂, v⃗), a change (Δx is one thing, not Δ times x),
// a subscript of any kind (x₁, xₙ₊₁, a_{i,j}) and what stands after it (y′, x⋆). Each is one sym in the tree, and
// the same name everywhere: in the text form, in LaTeX, on the stage. Pure.

/** the letters every part of the engine knows */
export const PLAIN = 'a-zA-Zα-ω';
/** and those only names use (for a RegExp with the u flag) */
const MORE = 'ıȷϑϱΓΔΘΛΞΦΨℓℏℂℍℕℙℚℝℤℬℰℱℋℐℒℳℛℭℌℑℜℨ\\u{1D400}-\\u{1D7C9}';
/** accents, as the combining character after their letter, and their LaTeX */
export const ACCENTS: Record<string, string> = { '\u0304': 'bar', '\u0302': 'hat', '\u0303': 'tilde', '\u0307': 'dot', '\u0308': 'ddot', '\u20d7': 'vec' };
const MARK = `[${Object.keys(ACCENTS).join('')}]`;
/** what can stand after a name: primes, a star, a dagger */
export const TAILS: Record<string, string> = { '′': "'", '″': "''", '‴': "'''", '⋆': '^{*}', '†': '^{\\dagger}' };

/** Greek letters by name, as LaTeX has them */
export const GREEK: Record<string, string> = {
  α: 'alpha', β: 'beta', γ: 'gamma', δ: 'delta', ε: 'epsilon', ζ: 'zeta', η: 'eta', θ: 'theta', ι: 'iota', κ: 'kappa',
  λ: 'lambda', μ: 'mu', ν: 'nu', ξ: 'xi', π: 'pi', ρ: 'rho', σ: 'sigma', τ: 'tau', υ: 'upsilon', φ: 'phi', χ: 'chi', ψ: 'psi', ω: 'omega',
  ϑ: 'vartheta', ϱ: 'varrho', Γ: 'Gamma', Δ: 'Delta', Θ: 'Theta', Λ: 'Lambda', Ξ: 'Xi', Φ: 'Phi', Ψ: 'Psi', ℓ: 'ell', ℏ: 'hbar', ı: 'imath', ȷ: 'jmath',
};

/** one letter with its accent, in a RegExp with the u flag */
export const ONE = `[${PLAIN}${MORE}]${MARK}?`;
const LETTER = `(?:(Δ)(?=[${PLAIN}${MORE}]))?([${PLAIN}${MORE}])(${MARK})?`;
const STARTS = new RegExp(`^${LETTER}`, 'u'), NAME = new RegExp(`^${LETTER}(?:_(\\{.*\\}|[^′″‴⋆†⁻]+))?([′″‴⋆†]*)$`, 'u');
/** the letter that starts a text, with its Δ and its accent */
export const letterAt = (s: string): string | null => STARTS.exec(s)?.[0] ?? null;
/** a letter or an accent: what may stand right before another letter of the same product */
export const LETTERISH = new RegExp(`[${PLAIN}${MORE}${Object.keys(ACCENTS).join('')}]$`, 'u');

export interface Name { delta: boolean; base: string; accent: string; sub: string; tail: string }
/** a name in its parts (null: a differential, an inverse function, a word) */
export function nameParts(name: string): Name | null {
  const m = NAME.exec(name);
  return m && { delta: !!m[1], base: m[2], accent: m[3] ?? '', sub: (m[4] ?? '').replace(/^\{(.*)\}$/, '$1'), tail: m[5] };
}

const greekBold = (caps: number, small: number) => Object.fromEntries([...'αβγδεζηθικλμνξοπρςστυφχψω'].map((c, i) => [c, String.fromCodePoint(small + i)]).concat([...'ΓΔΘΛΞΠΣΦΨΩ'].map(c => [c, String.fromCodePoint(caps + c.charCodeAt(0) - 0x391)])));
/** alphabets written with a command: the letters Unicode gives a place of their own, and where the others start */
const ALPHABETS: Record<string, [own: Record<string, string>, caps: number, small: number]> = {
  mathbb: [{ C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' }, 0x1D538, 0],
  mathcal: [{ B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ' }, 0x1D49C, 0],
  mathfrak: [{ C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' }, 0x1D504, 0x1D51E],
  mathbf: [{}, 0x1D400, 0x1D41A],
  boldsymbol: [greekBold(0x1D71C, 0x1D736), 0x1D468, 0x1D482],
};
Object.assign(ALPHABETS, { mathscr: ALPHABETS.mathcal, bm: ALPHABETS.boldsymbol });
/** \mathbb{R} is ℝ (null: that alphabet has no such letter) */
export function inAlphabet(command: string, letter: string): string | null {
  const a = ALPHABETS[command];
  if (!a || !/^.$/u.test(letter)) return null;
  if (!/[a-zA-Z]/.test(letter)) return a[0][letter] ?? null;
  const caps = letter < 'a', from = caps ? a[1] : a[2];
  return a[0][letter] ?? (from ? String.fromCodePoint(from + letter.charCodeAt(0) - (caps ? 65 : 97)) : null);
}
const BACK = new Map(['mathbb', 'mathcal', 'mathfrak', 'mathbf', 'boldsymbol'].flatMap(c => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzαβγδεζηθικλμνξοπρςστυφχψωΓΔΘΛΞΠΣΦΨΩ'].flatMap(l => { const x = inAlphabet(c, l); return x ? [[x, `\\${c}{${GREEK[l] ? `\\${GREEK[l]}` : l}}`] as const] : []; })));
/** and back: ℝ is \mathbb{R} */
export const alphabetLatex = (c: string): string | undefined => BACK.get(c);

/** letters a line of the work makes a vector (u = ⟨1, 2⟩), with how many entries: the app keeps this in step */
export const VECTORS = { size: new Map<string, number>() };
/** f with none of those: the paper's lines are read for what they say themselves */
export function noVectors<T>(f: () => T): T {
  const was = VECTORS.size;
  VECTORS.size = new Map();
  try { return f(); } finally { VECTORS.size = was; }
}
/** names papers give to vectors: 𝐫, r⃗, and î, ĵ, k̂ */
export const vectorName = (name: string) => !longName(name) && (VECTORS.size.has(name) || /\u20d7|^[ijkıȷ]\u0302$|[\u{1D400}-\u{1D433}\u{1D468}-\u{1D49B}\u{1D71C}-\u{1D755}]/u.test(name));

/* ---------- 𝐢, 𝐣, 𝐤: the unit vectors along the axes ---------- */

/** a unit vector's name: which axis, and which of the ways to write them it is (𝐢 𝐣 𝐤, î ĵ k̂, i⃗ j⃗ k⃗, 𝐞₁ 𝐞₂ 𝐞₃) */
function unitName(name: string): { axis: number; family: string } | null {
  if (!vectorName(name)) return null;
  const p = nameParts(name), letter = p?.base.normalize('NFKD').replace('ı', 'i').replace('ȷ', 'j') ?? '';
  if (!p || p.tail || p.delta) return null;
  const how = (/[a-zıȷ]/.test(p.base) ? '' : '*') + p.accent;
  if (!p.sub && /^[ijk]$/.test(letter)) return { axis: 'ijk'.indexOf(letter), family: how };
  return letter === 'e' && /^[123]$/.test(p.sub) ? { axis: Number(p.sub) - 1, family: 'e' + how } : null;
}
/** the names that are unit vectors now. î is one anywhere and so is 𝐢, but 𝐤 beside no 𝐢 or 𝐣 can be a wave's */
export const UNITS = { names: new Set<string>() };
export function unitsAmong(names: Iterable<string>): Set<string> {
  const all = [...new Set(names)].map(n => ({ n, u: unitName(n) })), axes = (f: string) => new Set(all.filter(x => x.u?.family === f).map(x => x.u!.axis)).size;
  return new Set(all.filter(({ u }) => u && (u.family.endsWith('\u0302') || (u.axis === 0 && u.family[0] !== 'e') || axes(u.family) > 1)).map(x => x.n));
}
/** f, with the unit vectors among these names known as such */
export function withUnits<T>(names: Iterable<string>, f: () => T): T {
  const was = UNITS.names, more = [...unitsAmong(names)].filter(n => !was.has(n));
  if (more.length) UNITS.names = new Set([...was, ...more]);
  try { return f(); } finally { UNITS.names = was; }
}
/** the axis a name is the unit vector of: 0, 1 or 2, null when it is a vector like any other */
export const unitAxis = (name: string): number | null => (UNITS.names.has(name) ? unitName(name)!.axis : null);
/** the one along another axis, written the same way: of 𝐢 and 2, 𝐤 */
export function unitLike(name: string, axis: number): string {
  const p = nameParts(name)!;
  if (p.sub) return p.base + p.accent + `_${axis + 1}`;
  const plain = /[ijkıȷ]/.test(p.base), first = p.base.codePointAt(0)! - unitName(name)!.axis;
  return (plain ? ([...UNITS.names].some(n => /^[ıȷ]/.test(n)) ? 'ıȷk' : 'ijk')[axis] : String.fromCodePoint(first + axis)) + p.accent;
}

/** ∫_C 𝐅·d𝐫: one number under a long name (engine/along.ts reads it) */
export const longName = (name: string) => /^[∫∮]/.test(name);
/** letters LaTeX sets upright: capital Greek, and the other alphabets */
export const upright = (c: string) => /^[ΓΔΘΛΞΦΨΩ∅∞]$/.test(c) || BACK.has(c);

/** a word under a name (x_max, v_rms), which stands upright; a_ijk has three indices, and h_xyyz is h along x, y, y and z */
export const wordUnder = (sub: string) => /^[a-zA-Z]{3,}$/.test(sub) && !/^(?:[ijklmn]+|[xyzt]+)$/.test(sub);

/** ∂z/∂x is z_x, ∂²z/∂x² is z_xx, ∂²z/∂x∂y is z_yx (the letter beside z was first); null when it isn't one */
export function partialName(top: string, bottom: string): string | null {
  const t = /^∂(?:\^?\{?([23])\}?|([²³]))?([a-zA-Zα-ω])$/u.exec(top.replace(/[\s()]/g, '')), of = bottom.replace(/[\s()]/g, '');
  if (!t || !/^(?:∂[a-zα-ω](?:\^?\{?[23]\}?|[²³])?)+$/u.test(of)) return null;
  const by = [...of.matchAll(/∂([a-zα-ω])(?:\^?\{?([23])\}?|([²³]))?/gu)].map(m => m[1].repeat(Number(m[2] ?? (m[3] === '²' ? 2 : m[3] ? 3 : 1)))).reverse().join('');
  return by.length === Number(t[1] ?? (t[2] === '²' ? 2 : t[2] ? 3 : 1)) ? `${t[3]}_${by}` : null;
}

/** what is written small under a name, as a name keeps it: letters and digits bare, anything longer in braces */
export const subscript = (s: string): string => {
  const t = s.replace(/\s+/g, '').replace(/−/g, '-').replace(/_\{([^{}])\}/gu, '_$1');
  return /^(?:[a-zA-Z0-9]+|[α-ω])$/.test(t) ? `_${t}` : `_{${t}}`;
};

/* ---------- choosing a name by its keys ---------- */

const primes = (s: string) => s.replace(/″/g, '′′').replace(/‴/g, '′′′');
/** a name as it is typed: θ is theta, x̄ is xbar, x₁ is x1, y′ is y' */
export function keysOf(name: string): string {
  const p = nameParts(name), plain = (s: string) => [...s].map(c => GREEK[c] ?? c).join('');
  if (!p) return name;
  return (p.delta ? 'Delta' : '') + plain(p.base) + (p.accent && ACCENTS[p.accent]) + plain(p.sub).replace(/[^a-zA-Z0-9+-]/g, '') + primes(p.tail).replace(/′/g, "'").replace(/[⋆†]/g, '*');
}
/** what is left of some names once the start of one is typed, and the one that is typed in full */
export function fitting(names: string[], typed: string): { left: string[]; whole?: string } {
  const as = (s: string) => primes(s).replace(/′/g, "'"), starts = (s: string) => as(s).startsWith(typed);
  const left = names.filter(s => starts(s) || keysOf(s).startsWith(typed)), whole = names.find(s => as(s) === typed) ?? names.find(s => keysOf(s) === typed);
  // t is t at once, with θ (theta) there or not: only a name that is written on from it waits (x and x₁, y and y′)
  return whole && !left.some(s => s !== whole && starts(s)) ? { left: [whole], whole } : { left, whole };
}

/* ---------- a subscript as an index: x_i in Σ x_i, a_{n+1} ---------- */

/** letters that count when they stand in a subscript (v_t, F_x and K_m keep theirs as a name) */
const INDEX = /^[ijklmn]$/;
/** a sum of whole multiples of letters and a number: 2k+1 */
type Linear = Map<string, number>;
function linear(s: string): Linear | null {
  const out: Linear = new Map(), t = s.replace(/−/g, '-').replace(/\s+/g, '');
  if (!/^[+-]?(?:\d+[a-zα-ω]?|[a-zα-ω])(?:[+-](?:\d+[a-zα-ω]?|[a-zα-ω]))*$/.test(t)) return null;
  for (const m of t.matchAll(/([+-]?)(\d*)([a-zα-ω]?)/g)) {
    if (!m[2] && !m[3]) continue;
    out.set(m[3], (out.get(m[3]) ?? 0) + (m[1] === '-' ? -1 : 1) * (m[2] ? Number(m[2]) : 1));
  }
  return out;
}
const spelled = (l: Linear): string => {
  const parts = [...l].filter(([, k]) => k).sort(([a], [b]) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b));
  return parts.map(([v, k], i) => `${k < 0 ? '-' : i ? '+' : ''}${v && Math.abs(k) === 1 ? '' : Math.abs(k)}${v}`).join('') || '0';
};
/** the indices in a subscript: i of x_i, i and j of a_ij and a_{i+1,j} (none of a word: max) */
const indices = (sub: string): string[] => (/^[ijklmn]{2,3}$/.test(sub) ? [...sub] : sub.split(','));
/** does a name's subscript hold this letter? */
export function mentions(name: string, v: string): boolean {
  const u = name.indexOf('_');
  if (u < 0 || !name.includes(v, u + 1)) return false;
  return indices(nameParts(name)?.sub ?? '').some(x => linear(x)?.has(v));
}
/** and is it an index there, so that the name changes with it? */
export const indexedBy = (name: string, v: string) => INDEX.test(v) && mentions(name, v);

/** the name with another index: x_{i+1} for i = 3 is x_4, for i = n − 1 it is x_n (as it was when that says no index) */
export function reindexed(name: string, v: string, to: string): string {
  const p = nameParts(name), by = linear(to);
  if (!p || !by || !indexedBy(name, v)) return name;
  const each = indices(p.sub).map(x => {
    const l = linear(x), k = l?.get(v);
    if (!l || !k) return x;
    l.delete(v);
    for (const [w, c] of by) l.set(w, (l.get(w) ?? 0) + k * c);
    return spelled(l);
  });
  const sub = each.every(x => /^[ijklmn]$/.test(x)) && !p.sub.includes(',') ? each.join('') : each.join(',');
  return (p.delta ? 'Δ' : '') + p.base + p.accent + subscript(sub) + p.tail;
}

/** which one of its family a name is, once its indices have values: x_{i+1} is x_4 where i is 3 */
function member(name: string, env: Record<string, number>): string | null {
  const p = nameParts(name);
  if (!p?.sub) return null;
  const at = indices(p.sub).map(x => { const l = linear(x); return l && [...l].reduce((s, [w, k]) => s + k * (w ? env[w] ?? NaN : 1), 0); });
  if (at.some(x => x === null || Number.isNaN(x))) return null;
  return `${p.delta ? 'Δ' : ''}${p.base}${p.accent}${p.tail}_${at.join(',')}`;
}
/** letters picked at random, made to agree: with n = 6, x_n and x_6 are one quantity, and so are a_{n+1} and a_7 */
export function agree(env: Record<string, number>): Record<string, number> {
  const had = new Map<string, number>();
  for (const w in env) {
    const who = w.includes('_') ? member(w, env) : null;
    if (!who) continue;
    if (had.has(who)) env[w] = had.get(who)!; else had.set(who, env[w]);
  }
  return env;
}
/** what x_i is worth in a sum over i: the value given to the same one under another name (x₃, xₙ), else one of its own */
export function indexedValue(name: string, env: Record<string, number>): number {
  const who = member(name, env);
  if (!who) return NaN;
  for (const w in env) if (w.includes('_') && member(w, env) === who) return env[w];
  let h = 2166136261;
  for (let i = 0; i < who.length; i++) h = Math.imul(h ^ who.charCodeAt(i), 16777619);
  return 0.6 + ((h >>> 0) % 9973) / 9973 * 1.7;
}
