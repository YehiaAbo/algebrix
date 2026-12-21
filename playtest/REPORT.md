# Bank report

37 of 55 solved by the engine (2026-12-21T21:40 UTC).

| file | solved |
|---|---|
| comp1.txt | 37/55 |

| tag | solved |
|---|---|
| arithmetico-geometric | 0/3 |
| telescoping factorials | 0/1 |
| telescoping logs | 0/1 |
| Putnam 1977 B1 | 0/1 |
| Sophie Germain style split | 0/1 |
| Putnam 1980 A3 | 0/1 |
| king's rule | 0/4 |
| Putnam 2005 A5 | 0/1 |
| Putnam 1987 B1 | 0/1 |
| king's rule and double angle | 0/1 |
| Feynman | 0/1 |
| symmetric substitution | 0/1 |
| telescoping | 1/3 |
| limits | 2/3 |
| nested radical | 1/1 |
| pairing factors | 2/2 |
| centre the variable | 1/1 |
| AIME 1983 #3 | 1/1 |
| AIME 1990 #4 | 1/1 |
| quadratic in 2^x | 2/2 |
| mixed bases | 1/1 |
| log both sides | 1/1 |
| t = x + 1/x | 1/1 |
| palindrome | 1/1 |
| conjugate radicals | 1/1 |
| cube both sides | 2/2 |
| absolute values | 3/3 |
| AMC style exponentials | 1/1 |
| quartic in two quadratics | 1/1 |
| add to make squares | 1/1 |
| square both sides | 1/1 |
| complete the square with fractions | 1/1 |
| expand | 1/1 |
| homogeneous exponentials | 1/1 |
| quadratic in log | 1/1 |
| almost a cube | 1/1 |
| f(f(x)) = x | 1/1 |
| a double root | 1/1 |
| t = sum of roots | 1/1 |
| quadratic in 5^x | 1/1 |
| telescoping by two | 1/1 |
| Putnam 1968 A1 | 1/1 |
| 1^inf | 1/1 |
| odd plus constant | 1/1 |

## Failures

- **CM-31** (comp1.txt:33, value) `sum_{k=1}^99 1/(sqrt(k) + sqrt(k + 1))`: e stops: The geometric series formula is for a sum to ∞. (at Σ_{k=1}^{99} 1/(sqrt(k) + sqrt(k + 1)))
- **CM-32** (comp1.txt:34, value) `prod_{k=2}^100 (1 - 1/k^2)`: e stops: That is a product, not a sum. (at ∏_{k=2}^{100} (1 − 1/(k^2)))
- **CM-33** (comp1.txt:35, value) `sum_{n=1}^∞ n/2^n`: e stops: Not geometric: the ratio between terms changes with n. (at Σ_{n=1}^{∞} n/(2^n))
- **CM-34** (comp1.txt:36, value) `sum_{n=1}^∞ n^2/2^n`: e stops: Not geometric: the ratio between terms changes with n. (at Σ_{n=1}^{∞} n^2/(2^n))
- **CM-36** (comp1.txt:38, value) `sum_{n=1}^∞ n/(n + 1)!`: e stops: Not geometric: the ratio between terms changes with n. (at Σ_{n=1}^{∞} n/(n + 1)!)
- **CM-37** (comp1.txt:39, value) `sum_{n=2}^∞ ln(1 - 1/n^2)`: e stops: A p-series runs from 1 to ∞. (at Σ_{n=2}^{∞} ln(1 − 1/(n^2)))
- **CM-38** (comp1.txt:40, value) `prod_{n=2}^∞ (n^3 - 1)/(n^3 + 1)`: e stops: That is a product, not a sum. (at ∏_{n=2}^{∞} (1 − 2/(3(n + 1)) + (2n − 4)/(3(n^2 − n + 1))))
- **CM-39** (comp1.txt:41, value) `sum_{n=1}^∞ n/(n^4 + n^2 + 1)`: e stops: Not geometric: the ratio between terms changes with n. (at Σ_{n=1}^{∞} n/(n^4 + n^2 + 1))
- **CM-40** (comp1.txt:42, same) `sum_{k=1}^n k 2^k`: e stops: The geometric series formula is for a sum to ∞. (at Σ_{k=1}^{n} k·2^k)
- **CM-42** (comp1.txt:44, value) `int_0^(π/2) 1/(1 + tan(x)^sqrt(2)) dx`: e stops: No rule fits as it stands. Name a piece (b) and sub it in, try by parts (C + b), or rewrite the inside first (Tab: expand, partial fractions). (at ∫_{0}^{π/2} 1/(1 + (sin(x)/cos(x))^(sqrt(2))) dx)
- **CM-43** (comp1.txt:45, value) `int_0^1 ln(x + 1)/(x^2 + 1) dx`: e stops: By parts keeps going without the integral getting simpler. Try another u (aim at it, then C + b). (at ln(2)π/4 − (ln(2)π/4 − (ln(2)π/4 − (ln(2)π/4 − ∫_{1}^{2} ln(u)/(1 + (u − 1)^2) du))))
- **CM-44** (comp1.txt:46, value) `int_2^4 sqrt(ln(9 - x))/(sqrt(ln(9 - x)) + sqrt(ln(x + 3))) dx`: e stops: No rule fits as it stands. Name a piece (b) and sub it in, try by parts (C + b), or rewrite the inside first (Tab: expand, partial fractions). (at ∫_{2}^{4} sqrt(ln(9 − x))/(sqrt(ln(9 − x)) + sqrt(ln(x + 3))) dx)
- **CM-46** (comp1.txt:48, value) `int_0^π x sin(x)/(1 + cos(x)^2) dx`: e stops: No rule fits as it stands. Name a piece (b) and sub it in, try by parts (C + b), or rewrite the inside first (Tab: expand, partial fractions). (at ∫_{0}^{π} x sin(x)/(1 + cos(x)^2) dx)
- **CM-47** (comp1.txt:49, value) `int_0^(π/2) ln(sin(x)) dx`: e stops: No rule fits as it stands. Name a piece (b) and sub it in, try by parts (C + b), or rewrite the inside first (Tab: expand, partial fractions). (at 0 − (−(−0^2 sin(0) + 2·0 cos(0))/cos(0)) − ∫_{0}^{π/2} x cos(x)/sin(x) dx)
- **CM-51** (comp1.txt:53, value) `int_0^(π/2) sin(x)^3/(sin(x)^3 + cos(x)^3) dx`: e stops: No rule fits as it stands. Name a piece (b) and sub it in, try by parts (C + b), or rewrite the inside first (Tab: expand, partial fractions). (at ∫_{0}^{π/2} sin(x)^3/(sin(x)^3 + cos(x)^3) dx)
- **CM-52** (comp1.txt:54, value) `int_0^1 (x^2 - 1)/ln(x) dx`: e stops: The engine refused this: it would not keep the equation true. (at ∫_{0}^{1} (x^2/ln(x) − 1/ln(x)) dx)
- **CM-54** (comp1.txt:56, value) `int_0^∞ 1/(1 + x^4) dx`: e stops: No rule fits as it stands. Name a piece (b) and sub it in, try by parts (C + b), or rewrite the inside first (Tab: expand, partial fractions). (at ∫_{0}^{∞} 1/(1 + x^4) dx)
- **CM-55** (comp1.txt:57, value) `lim x->inf (cbrt(x^3 + x^2) - x)`: e stops: As x → ∞ this is ∞ − ∞ ((x^3 + x^2)^(1/3) − x), which could be anything. Combine it into one fraction, or times the conjugate over itself (C, then j), first. (at lim_{x→∞} ((x^3 + x^2)^(1/3) − x))
