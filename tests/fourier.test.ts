// A paper that loads fourier is set in its fonts (Utopia, T1 futs): the faces layout() picks, and the
// widths it measures with, are those pdflatex uses; amsart's captions are FIGURE 1. in small caps, 3pc in.
import { describe, it, expect } from 'vitest';
import { layout, forgetPages, paperFont } from '../src/doc/tex/layout';
import { measure } from '../src/doc/tex/metrics';
import { Doc } from '../src/doc/model';

const m = (latex: string) => ({ w: 4 + latex.length * 3, h: 6, d: 2, segs: [{ k: 'box' as const, w: 4 + latex.length * 3, h: 6, d: 2, base: 0 }] });
const doc = (preamble: string): Doc => ({ v: 1, title: 'T', preamble, paper: { cls: 'amsart', pt: 12 }, blocks: [
  { id: 'p', k: 'p', runs: [{ t: 'text', s: 'Some words ' }, { t: 'text', s: 'in bold', b: true }, { t: 'text', s: ' and ' }, { t: 'text', s: 'italic', i: true }] },
  { id: 'f', k: 'img', src: '', file: 'a.png', caption: [{ t: 'text', s: 'A plot of a point.' }] },
] } as unknown as Doc);
const faces = (preamble: string) => {
  forgetPages();
  const pages = layout(doc(preamble), m);
  return pages.flatMap(p => p.draws).filter(d => d.k === 'text') as { s: string; x: number; face: { name: string; size: number } }[];
};

describe('fourier', () => {
  it('is read from the preamble, with or without options and among other packages', () => {
    expect(paperFont('\\usepackage{amsmath, fourier, tikz}')).toBe('fut');
    expect(paperFont('\\usepackage[upright]{fourier}')).toBe('fut');
    expect(paperFont('\\usepackage{amsmath}')).toBe('cm');
    expect(paperFont('')).toBe('cm');
  });
  it('sets the text in Utopia at the class sizes: roman, bold, italic', () => {
    const t = faces('\\usepackage{fourier}');
    const of = (s: string) => t.find(d => d.s.includes(s))!.face;
    expect(of('Some')).toEqual({ name: 'futr', size: 12 });
    expect(of('bold')).toEqual({ name: 'futb', size: 12 });
    expect(of('italic')).toEqual({ name: 'futri', size: 12 });
    // futr8t's TFM: f i is its fi ligature, 0.561 of the size
    expect(measure({ name: 'futr', size: 10 }, 'fi').w).toBeCloseTo(5.61, 2);
  });
  it('without it, Computer Modern as before', () => {
    const t = faces('\\usepackage{amsmath}');
    expect(t.find(d => d.s.includes('Some'))!.face.name).toBe('cmr12');
  });
  it('an amsart caption: the head in small caps, a full stop, an \\enspace; centred in the measure when it fits', () => {
    for (const [pre, sc] of [['\\usepackage{fourier}', 'futrc'], ['', 'cmcsc10']] as const) {
      const t = faces(pre);
      const head = t.find(d => d.face.name === sc && d.s.startsWith('Figure'))!;
      expect(head, pre).toBeTruthy();
      const words = t.find(d => d.s.includes('plot'))!;
      expect(words.x).toBeGreaterThan(head.x);
      expect(head.x).toBeGreaterThan(36);
    }
  });
});
