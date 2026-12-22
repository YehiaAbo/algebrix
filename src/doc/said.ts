// A formula in plain letters, for the places that can only hold letters (the title bar, a tab, a file's name):
// $R^n$ is Rⁿ, $L^p(\mathbb R)$ is Lᵖ(ℝ), $x \to \infty$ is x → ∞. Pure.

const pairs = (a: string, b: string): Record<string, string> => Object.fromEntries([...a].map((c, i) => [c, [...b][i]]));
const SMALL: Record<string, Record<string, string>> = {
  '^': pairs('0123456789+-=()abcdefghijklmnoprstuvwxyzT*', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻᵀ*'),
  _: pairs('0123456789+-=()aehijklmnoprstuvx', '₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ'),
};
const BOARD = pairs('CHNPQRZEFKDT', 'ℂℍℕℙℚℝℤ𝔼𝔽𝕂𝔻𝕋');
const named = (s: string): Record<string, string> => Object.fromEntries(s.split(', ').map(p => p.split(' ')));
const LETTER = named('alpha α, beta β, gamma γ, delta δ, epsilon ε, varepsilon ε, zeta ζ, eta η, theta θ, iota ι, kappa κ, lambda λ, mu μ, nu ν, xi ξ, pi π, rho ρ, sigma σ, tau τ, upsilon υ, phi φ, varphi φ, chi χ, psi ψ, omega ω, Gamma Γ, Delta Δ, Theta Θ, Lambda Λ, Xi Ξ, Pi Π, Sigma Σ, Phi Φ, Psi Ψ, Omega Ω, infty ∞, partial ∂, nabla ∇, ell ℓ, int ∫, sum Σ, prod ∏, emptyset ∅, varnothing ∅, hbar ℏ, forall ∀, exists ∃, circ ∘, star ⋆, prime ′, dots …, ldots …, cdots ⋯, sqrt √');
/** signs with a space on each side */
const SIGN = named('times ×, cdot ·, pm ±, to →, rightarrow →, mapsto ↦, le ≤, leq ≤, ge ≥, geq ≥, ne ≠, neq ≠, in ∈, subset ⊂, subseteq ⊆, cup ∪, cap ∩, otimes ⊗, oplus ⊕, approx ≈, equiv ≡, sim ~, Rightarrow ⇒');
/** what only says how a letter looks or how tall a bracket is */
const LOOK = /^(?:left|right|[bB]igg?[lrm]?|displaystyle|textstyle|limits|nolimits|text\w*|math(?!bb)\w*|operatorname|mbox|bar|hat|tilde|vec|overline|widehat|widetilde|bm|boldsymbol|bf|rm|it)$/;

const small = (k: string, t: string) => ([...t].every(c => SMALL[k][c]) ? [...t].map(c => SMALL[k][c]).join('') : [...t].length > 1 ? `${k}(${t})` : k + t);
const held = (s: string) => ([...s].length > 1 ? `(${s})` : s);

/** what stands at i, as one piece: a group in braces, a command with what it takes, or a letter */
function piece(s: string, i: number): [out: string, next: number] {
  while (s[i] === ' ') i++;
  if (i >= s.length) return ['', i];
  if (s[i] === '{') {
    let d = 1, j = i + 1;
    for (; j < s.length && d; j++) { if (s[j] === '\\') j++; else if (s[j] === '{') d++; else if (s[j] === '}') d--; }
    return [all(s.slice(i + 1, d ? j : j - 1)), j];
  }
  const cmd = /^\\([a-zA-Z]+|.)\s*/.exec(s.slice(i));
  if (!cmd) return [s[i], i + 1];
  const w = cmd[1], after = i + cmd[0].length;
  if (/^[td]?frac$/.test(w)) { const [a, j] = piece(s, after), [b, n] = piece(s, j); return [`${held(a)}/${held(b)}`, n]; }
  if (w === 'sqrt') { const [a, j] = piece(s, after); return [`√${held(a)}`, j]; }
  if (w === 'mathbb') { const [a, j] = piece(s, after); return [BOARD[a] ?? a, j]; }
  if (LETTER[w]) return [LETTER[w], after];
  if (SIGN[w]) return [` ${SIGN[w]} `, after];
  if (LOOK.test(w)) return ['', after];
  if (/^[a-zA-Z]/.test(w)) return [` ${w} `, after];
  return [/[,;:! ]/.test(w) ? ' ' : w, after];
}
function all(s: string): string {
  let out = '';
  for (let i = 0; i < s.length;) {
    const k = s[i];
    if (k === '^' || k === '_') { const [t, j] = piece(s, i + 1); out += small(k, t.replace(/\s+/g, '')); i = j; continue; }
    const [t, j] = k === ' ' ? ['', i + 1] : piece(s, i);
    out += /^[=<>+]$/.test(t) ? ` ${t} ` : t;
    i = j;
  }
  return out.replace(/\s+/g, ' ').replace(/ ([,)])/g, '$1').replace(/\( /g, '(').trim();
}
export const said = (latex: string): string => all(latex.replace(/~/g, ' '));
