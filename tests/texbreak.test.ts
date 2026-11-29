// Lines as pdflatex breaks them (article, 10pt): the paragraph breaker must find the same ones.
// Expected lines are pdflatex's own output (scratch: paras.tex through pdftotext).
import { describe, it, expect } from 'vitest';
import { breakLines, ARTICLE } from '../src/doc/tex/para';

const CASES: { text: string; lines: string[] }[] = [
 {
  "text": "The purpose of this note is to collect, in one place, the facts about linear maps that we will need when we study surfaces and the integrals over them. Throughout, every vector space is finite dimensional and defined over the real numbers, and we write the space of column vectors with many entries as usual.",
  "lines": [
   "The purpose of this note is to collect, in one place, the facts about linear",
   "maps that we will need when we study surfaces and the integrals over them.",
   "Throughout, every vector space is finite dimensional and defined over the real",
   "numbers, and we write the space of column vectors with many entries as usual."
  ]
 },
 {
  "text": "It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, it was the epoch of belief, it was the epoch of incredulity, it was the season of Light, it was the season of Darkness, it was the spring of hope, it was the winter of despair, we had everything before us, we had nothing before us, we were all going direct to Heaven, we were all going direct the other way.",
  "lines": [
   "It was the best of times, it was the worst of times, it was the age of wisdom,",
   "it was the age of foolishness, it was the epoch of belief, it was the epoch of",
   "incredulity, it was the season of Light, it was the season of Darkness, it was the",
   "spring of hope, it was the winter of despair, we had everything before us, we",
   "had nothing before us, we were all going direct to Heaven, we were all going",
   "direct the other way."
  ]
 },
 {
  "text": "In mathematics, a differential equation is an equation that relates one or more unknown functions and their derivatives. In applications, the functions generally represent physical quantities, the derivatives represent their rates of change, and the differential equation defines a relationship between the two. Such relations are common; therefore, differential equations play a prominent role in many disciplines including engineering, physics, economics, and biology.",
  "lines": [
   "In mathematics, a differential equation is an equation that relates one or",
   "more unknown functions and their derivatives. In applications, the functions",
   "generally represent physical quantities, the derivatives represent their rates of",
   "change, and the differential equation defines a relationship between the two.",
   "Such relations are common; therefore, differential equations play a prominent",
   "role in many disciplines including engineering, physics, economics, and biology."
  ]
 },
 {
  "text": "Mainly the study of differential equations consists of the study of their solutions (the set of functions that satisfy each equation), and of the properties of their solutions. Only the simplest differential equations are solvable by explicit formulas; however, many properties of solutions of a given differential equation may be determined without computing them exactly.",
  "lines": [
   "Mainly the study of differential equations consists of the study of their solu-",
   "tions (the set of functions that satisfy each equation), and of the properties of",
   "their solutions. Only the simplest differential equations are solvable by explicit",
   "formulas; however, many properties of solutions of a given differential equation",
   "may be determined without computing them exactly."
  ]
 },
 {
  "text": "Often when a closed-form expression for the solutions is not available, solutions may be approximated numerically using computers. The theory of dynamical systems puts emphasis on qualitative analysis of systems described by differential equations, while many numerical methods have been developed to determine solutions with a given degree of accuracy. Dr. Smith and Mr. Jones agreed, e.g. on this.",
  "lines": [
   "Often when a closed-form expression for the solutions is not available, so-",
   "lutions may be approximated numerically using computers. The theory of dy-",
   "namical systems puts emphasis on qualitative analysis of systems described by",
   "differential equations, while many numerical methods have been developed to",
   "determine solutions with a given degree of accuracy. Dr. Smith and Mr. Jones",
   "agreed, e.g. on this."
  ]
 }
];

const lineText = (text: string, it: ReturnType<typeof breakLines>) => it.lines.map(l => {
  const a = it.items[l.a], b = it.items[l.b];
  const from = a.from, to = b.t === 'pen' && b.flag && b.w > 0 ? b.from : b.from;
  return text.slice(from, to).trim() + (l.hyph ? '-' : '');
});

describe('TeX line breaking', () => {
  for (const c of CASES) it(c.text.slice(0, 40), () => {
    const r = breakLines([{ t: 'text', s: c.text, face: { name: 'cmr10', size: 10 } }], ARTICLE, { indent: true });
    expect(lineText(c.text, r)).toEqual(c.lines);
  });
});
