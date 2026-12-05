// The text fonts of a LaTeX paper, measured the way TeX measures them: TFM widths, heights, depths,
// kerns and ligatures (metrics.json, built from TeX Live by scripts/texfonts.py, with the fonts
// themselves in ./fonts). Lengths are in TeX points (1in = 72.27pt).
import data from './metrics.json';

export type FontName = keyof typeof data;
interface Tfm { design: number; param: Record<string, number>; w: Record<string, number>; h: Record<string, number>; d: Record<string, number>; ic: Record<string, number>; kern: Record<string, Record<string, number>>; lig: Record<string, Record<string, string>> }
const FONTS = data as unknown as Record<string, Tfm>;

/** a font at a size: cmr10 at 10pt, cmr17 at 17.28pt… */
export interface Face { name: FontName; size: number }

export const has = (f: Face, c: string) => c in FONTS[f.name].w;
const tfm = (f: Face) => FONTS[f.name];
/** a fontdimen (SPACE, STRETCH, SHRINK, XHEIGHT, QUAD, EXTRASPACE) in pt */
export const dimen = (f: Face, k: string) => (tfm(f).param[k] ?? 0) * f.size;

/** a word as TeX sets it: its ligatures applied, the kerns between its letters; its width, height, depth */
export function measure(f: Face, word: string): { w: number; h: number; d: number } {
  const t = tfm(f);
  // ligatures first, left to right, as TeX's lig/kern program does (f f i becomes ﬃ)
  const cs: string[] = [];
  for (const ch of word) {
    const prev = cs[cs.length - 1];
    const lig = prev !== undefined ? t.lig[prev]?.[ch] : undefined;
    if (lig) cs[cs.length - 1] = lig; else cs.push(ch);
  }
  let w = 0, h = 0, d = 0;
  for (let i = 0; i < cs.length; i++) {
    // an accented letter the font has no slot for is set as TeX's \accent does: its base letter's width
    const c = cs[i] in t.w ? cs[i] : cs[i].normalize('NFD')[0];
    // a space (in a title, a heading) is the font's interword space
    if (c === ' ' || c === '\u00a0') { w += t.param.SPACE ?? 0; continue; }
    w += t.w[c] ?? t.w['?'] ?? 0.5;
    h = Math.max(h, t.h[c] ?? 0); d = Math.max(d, t.d[c] ?? 0);
    if (i + 1 < cs.length) w += t.kern[c]?.[cs[i + 1]] ?? 0;
  }
  return { w: w * f.size, h: h * f.size, d: d * f.size };
}

/** a character's italic correction (\/) in pt */
export const italicCorrection = (f: Face, c: string) => (tfm(f).ic[c] ?? 0) * f.size;

/** the kern TeX puts between the last letter of one piece and the first of the next in the same font */
export function kernBetween(f: Face, a: string, b: string): number {
  return (tfm(f).kern[a]?.[b] ?? 0) * f.size;
}

/** the space after a character, by TeX's space factor: wider (and stretchier) after a full stop */
export function sfcode(c: string): number {
  if ('.?!'.includes(c)) return 3000;
  if (c === ':') return 2000;
  if (c === ';') return 1500;
  if (c === ',') return 1250;
  if (')\'’]'.includes(c)) return 0;
  if (/[A-Z]/.test(c)) return 999;
  return 1000;
}

/** the interword glue of a font at a space factor (TeX §1044) */
export function spaceGlue(f: Face, sf: number): { w: number; st: number; sh: number } {
  let w = dimen(f, 'SPACE'), st = dimen(f, 'STRETCH'), sh = dimen(f, 'SHRINK');
  if (sf >= 2000) w += dimen(f, 'EXTRASPACE');
  st = st * sf / 1000; sh = sh * 1000 / sf;
  return { w, st, sh };
}
