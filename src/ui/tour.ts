// Playthrough tutorials: a coach card that asks for one action at a time and moves on
// as soon as you've done it. Several short tours, picked from a menu (g). Your own
// equations are put aside and come back at the end.
import { SMOOTH } from '../render/stage';
import type { App, Slot } from './app';
import { find, key, relOf } from '../engine/ast';
import { isProved } from '../engine/goals';
import { solvedFor } from '../engine/moves';
import { prefs } from './prefs';
import { toText } from '../engine/print';
import { sound } from './sound';

interface TourStep {
  say: string;
  load?: string;
  setup?: (t: Tour) => void;
  done: (t: Tour) => boolean;
  /** it only asks to look or aim: a move made on the way is taken back when it is done */
  look?: true;
}

const lhs = (a: App) => toText(a.eq.lhs);
const rhs = (a: App) => toText(a.eq.rhs);
const aimed = (a: App) => { const n = a.sel && a.sel !== 'eq' ? find(a.eq, a.sel) : null; return n ? toText(n) : ''; };

/** page: it writes on the page, on one of its own with this sentence on it */
interface TourDef { id: string; name: string; blurb: string; group?: string; steps: TourStep[]; page?: string }

const text = (a: App) => toText(a.eq);
const solved = (a: App) => !!solvedFor(a.eq);
const allSolved = (a: App) => a.slots.every(s => !!solvedFor(s.steps[s.at].eq));
/** the step is to aim at this piece */
const aimAt = (piece: string) => ({ look: true as const, done: (t: Tour) => aimed(t.app) === piece });
const kb = (...keys: string[]) => keys.map(k => `<kbd>${k}</kbd>`).join(' + ');
const tab = (key: string) => `hold ${kb('Tab')} and press ${kb(key)}`;
const Tab = (key: string) => `Hold ${kb('Tab')} and press ${kb(key)}`;
const C = (key: string) => `Hold ${kb('C')} and press ${kb(key)}`;
/** derivatives or limits still to work out */
const calcLeft = (a: App) => /d\/d|lim|∂|∇/.test(text(a));

const BY_HAND = 'By hand (new)';

export const TOURS: TourDef[] = [
  {
    id: 'basics', group: 'Getting started', name: 'The basics', blurb: 'Aim, move, simplify, undo. Start here.',
    steps: [
      { load: '3x + 7 = 22', say: 'Here’s an equation to solve. Press <kbd>→</kbd> to aim at a piece of it.', look: true, done: t => !!t.app.sel },
      { say: 'Walk with <kbd>←</kbd> <kbd>→</kbd> until the <b>7</b> is aimed. <kbd>↑</kbd> grows the aim, <kbd>↓</kbd> shrinks it.', ...aimAt('7') },
      { say: 'Press <kbd>m</kbd> to move the 7 across the equals sign. It changes sign on its own.', done: t => lhs(t.app) === '3x' },
      { say: 'The dashed box is a simplification on offer. Nothing simplifies until you say so: press <kbd>s</kbd>.', done: t => rhs(t.app) === '15' },
      { say: 'Aim at the <b>3</b> (aim <b>3x</b>, then <kbd>↓</kbd> to get inside it) and press <kbd>m</kbd>. It leaves by dividing.', done: t => lhs(t.app) === 'x' },
      { say: 'One more <kbd>s</kbd> to finish.', done: t => text(t.app) === 'x = 5' },
      { say: 'Every step is kept. Press <kbd>u</kbd> to undo.', setup: t => { t.mark = t.app.at; }, done: t => t.app.at < t.mark },
      { say: 'And <kbd>r</kbd> to redo.', setup: t => { t.mark = t.app.at; }, done: t => t.app.at > t.mark },
      { say: 'You can’t break the algebra. Try it: press <kbd>/</kbd>, type <b>0</b>, then <kbd>Enter</kbd>.', setup: t => { t.refused = false; }, done: t => t.refused },
      { load: '4x - 8 = 12', say: 'It resisted, and the reason went to the bottom bar. Shortcut time: press <kbd>e</kbd> to solve in one go and watch every step play.', done: t => solved(t.app) },
    ],
  },
  {
    id: 'pick', name: 'Picking pieces', blurb: 'Grow a highlight, reorder terms, drag a box.',
    steps: [
      { load: '2x + 3 + 5 + y = 10', say: 'Aim at the <b>3</b> with the arrows.', ...aimAt('3') },
      { say: 'Hold <kbd>Ctrl</kbd> and tap <kbd>→</kbd>: the highlight grows to the right. (<kbd>Ctrl</kbd> + <kbd>←</kbd> grows it left.)', ...aimAt('3 + 5') },
      { say: '<b>3 + 5</b> acts like one piece now. Press <kbd>s</kbd>.', done: t => lhs(t.app) === '2x + 8 + y' },
      { say: 'Aim at <b>2x</b> and press <kbd>Shift</kbd> + <kbd>→</kbd> to slide it one place right.', done: t => lhs(t.app).startsWith('8') },
      { say: 'Now the mouse: drag a box around <b>8 + 2x</b> (not the y). Whatever the box covers is picked.', ...aimAt('8 + 2x') },
      { say: 'Press <kbd>m</kbd> to move the whole run across at once.', done: t => lhs(t.app) === 'y' },
    ],
  },
  {
    id: 'algebra', name: 'The algebra menu', blurb: 'Tab for forms, cases and solving.',
    steps: [
      { load: 'x^2 - 5x + 6 = 0', say: 'Tap <kbd>Tab</kbd> to open the algebra menu. It shows the forms this equation can take.', done: t => t.app.mode === 'hub' },
      { say: 'Browse with <kbd>←</kbd> <kbd>→</kbd> (the equation previews each one). Highlight <b>factored</b> and tap <kbd>Tab</kbd> again to apply it.', done: t => text(t.app).includes(')(') },
      { say: 'A product is zero when one factor is. Hold <kbd>Tab</kbd> and press <kbd>a</kbd> to split into cases.', done: t => t.app.slots.length >= 2 },
      { say: 'The other case waits in the tree at the top. Press <kbd>e</kbd> to solve this one.', done: t => solved(t.app) },
      { say: 'Press <kbd>Alt</kbd> + <kbd>→</kbd> (or <kbd>2</kbd>) to move to the other case, then <kbd>e</kbd>.', done: t => t.app.cur === 1 && solved(t.app) },
      { load: 'x^2 = 9', say: 'Functions work on both sides too. Hold <kbd>f</kbd> and press <kbd>i</kbd> to undo the square.', done: t => !lhs(t.app).includes('^') },
      { say: 'The square cancelled into <b>|x|</b>, so nothing was lost. Press <kbd>s</kbd> for the √9.', done: t => rhs(t.app) === '3' },
    ],
  },
  {
    id: 'systems', name: 'Systems', blurb: 'Several equations, elimination, substitution.',
    steps: [
      { load: 'x + y = 10', say: 'Press <kbd>n</kbd> for a second equation, type <b>x - y = 2</b>, then <kbd>Enter</kbd>.', done: t => t.app.slots.length >= 2 },
      { say: 'Add equation 1 to both sides: press <kbd>=</kbd>, type <b>#1</b>, then <kbd>Enter</kbd>.', done: t => t.app.cur === 1 && text(t.app).includes('10') },
      { say: 'The y’s are about to cancel. Press <kbd>s</kbd> a few times until they’re gone.', done: t => t.app.cur === 1 && !text(t.app).includes('y') && !text(t.app).includes('+') },
      { say: 'Press <kbd>e</kbd> to finish it.', done: t => t.app.cur === 1 && solved(t.app) },
      { say: 'Back to equation 1 with <kbd>1</kbd>. Then hold <kbd>Tab</kbd> and press <kbd>2</kbd> to substitute what equation 2 found.', done: t => t.app.cur === 0 && !text(t.app).includes('x') },
      { say: 'Press <kbd>e</kbd>. Both variables solved, and the graph shows the lines crossing there.', done: t => t.app.cur === 0 && solved(t.app) },
    ],
  },
  {
    id: 'beyond', name: 'Beyond equations', blurb: 'Inequalities, proofs and functions.',
    steps: [
      { load: '-2x + 3 < 7', say: 'An inequality. Moves flip the sign when they must. Press <kbd>e</kbd> to solve it.', done: t => !!t.app.step?.answer || solved(t.app) },
      { load: 'x^2 - 4 > 0', say: 'This one needs a sign chart. Press <kbd>e</kbd>; the answer appears under the equation and the graph shades it.', done: t => !!t.app.step?.answer },
      { load: '(a + b)^2 = a^2 + 2ab + b^2', say: 'This holds for every a and b, so it became a proof (≟). Tap <kbd>Tab</kbd>, browse to <b>expanded</b>, and tap <kbd>Tab</kbd> again.', done: t => relOf(t.app.eq) === '≟' && isProved(t.app.eq) },
      { load: 'f(x) = 2x + 3', say: 'Proved ∎. Now a function. Hold <kbd>Tab</kbd> and press <kbd>b</kbd> to build its inverse.', done: t => t.app.slots.length >= 2 },
      { say: 'Use it anywhere: press <kbd>n</kbd> and type <b>f(4) = y</b>, then <kbd>Enter</kbd>.', done: t => t.app.slots.length >= 3 },
      { say: 'Hold <kbd>Tab</kbd> and press <kbd>u</kbd> to unfold f(4) into its body.', done: t => !text(t.app).includes('f(') },
    ],
  },
  {
    id: 'work', name: 'Your work and settings', blurb: 'Cards, reset, settings, flash mode.',
    steps: [
      { load: '5x = 20', say: 'Press <kbd>w</kbd> to see your workspaces as cards.', done: t => t.app.library.isOpen },
      { say: 'Arrows move, <kbd>Enter</kbd> opens, <kbd>n</kbd> starts a new one. Press <kbd>Esc</kbd> to close.', done: t => !t.app.library.isOpen },
      { say: 'Press <kbd>,</kbd> for settings: theme, look, size, speed, sounds.', done: t => t.app.settings.isOpen },
      { say: 'Try the Pixel look, or the Bricks and Build sounds, with <kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd>, then <kbd>Esc</kbd>.', done: t => !t.app.settings.isOpen },
      { say: 'Press <kbd>z</kbd> for flash speed (the bolt at the bottom right). Everything moves about 3× faster.', done: () => prefs.speed === 'flash' },
      { say: 'Press <kbd>e</kbd> to see it, then <kbd>z</kbd> again whenever you want normal speed.', done: t => solved(t.app) },
    ],
  },
  /* ---------------- you do it, it checks ---------------- */
  {
    id: 'write', group: BY_HAND, name: 'Write it, drag it', blurb: 'Type what a piece becomes, or carry it there.',
    steps: [
      { load: '3x + 6 = 18', say: 'Take the <b>6</b> with the mouse: press on it, carry it over the = and let go. The line shows what it will be while you hold it.', done: t => !lhs(t.app).includes('6') },
      { say: 'Now the <b>3</b>, the same way. Where a piece lands decides what happens to it: a factor goes under the other side.', done: t => lhs(t.app) === 'x' },
      { load: 'y = x^2 + 6x', say: 'When you know what a piece becomes, write it. Aim at <b>x² + 6x</b> with <kbd>→</kbd> <kbd>→</kbd>.', ...aimAt('x^2 + 6x') },
      { say: 'Press <kbd>?</kbd> and type <b>(x+3)^2</b>. What is missing comes after it by itself. <kbd>Enter</kbd> puts it in.', done: t => rhs(t.app) === '(x + 3)^2 − 9' },
      { load: 'y = 1/(x^2 - 1)', say: 'And a <b>?</b> stands for what you don’t know. Aim at the fraction, press <kbd>?</kbd> and type <b>?/(x-1) + ?/(x+1)</b>, then <kbd>Enter</kbd>.', done: t => rhs(t.app).includes('x − 1') && !rhs(t.app).includes('x^2') },
      { load: 'int x e^x dx', say: 'The same way through an integral: press <kbd>?</kbd> and type the part you see, <b>x e^x</b>. The integral of what is left comes after it, and that is by parts.', done: t => text(t.app).startsWith('xe^x −') },
    ],
  },
  {
    id: 'onpage', group: BY_HAND, name: 'Onto the page', blurb: 'Carry maths into a sentence, and play your steps.',
    page: 'The curve crosses the axis twice, and we want to know where.',
    steps: [
      { load: 'y = x^2 - 5x + 6', say: 'Aim at <b>x² − 5x + 6</b> with <kbd>→</kbd> <kbd>→</kbd>.', ...aimAt('x^2 − 5x + 6') },
      { say: 'Carry it with the mouse onto the page, over the words. The sentence opens for it. Let go, and it is written there. (In the margin it gets a line of its own.)', done: t => t.app.pagePort.page.doc.blocks.some(b => b.k === 'math' || (b.k === 'p' && b.runs.some(r => r.t === 'math'))) },
      { load: 'x^2 - 5x + 6 = 0', say: `Now some work. ${Tab('f')} to factor.`, done: t => text(t.app) === '(x − 2)(x − 3) = 0' },
      { say: 'Rest the mouse on the first line in the tree, up here. The stage goes back there, and returns when you leave.', done: t => !!t.app.looking },
      { say: 'Press <kbd>y</kbd>: your steps go onto the page, under what you wrote.', done: t => t.app.pagePort.page.doc.blocks.some(b => b.k === 'math' && b.lines.length > 0) },
      { say: `Press ${kb('Alt', 'P')}: the page plays them, each line out of the one above.`, done: () => !!document.querySelector('.tx-paper.playing') },
    ],
  },
  {
    id: 'under', group: BY_HAND, name: 'Under the d', blurb: 'x dx is ½ d(x²): put it where it belongs.',
    steps: [
      { load: 'int x cos(x^2) dx', say: 'The d takes in whatever is a slope: x dx is ½ d(x²). Aim at the <b>x</b> in front of the cos: click it, or <kbd>→</kbd> and then <kbd>↓</kbd> to go inside.', ...aimAt('x') },
      { say: `Press ${kb('Shift', '→')} until it goes under the d.`, done: t => /d\(x\^2\)$/.test(text(t.app)) },
      { say: `Now it is cos of something, d of the same thing. ${C('i')} to read it off.`, done: t => !text(t.app).includes('∫') },
    ],
  },
  {
    id: 'swap', group: BY_HAND, name: 'A substitution, by hand', blurb: 'Name the inside, change the d, write what’s left.',
    steps: [
      { load: 'int x sqrt(x + 1) dx', say: 'Aim at what is inside the root, <b>x + 1</b>: click it, or go in with <kbd>↓</kbd>.', ...aimAt('x + 1') },
      { say: 'Press <kbd>b</kbd> to name it, type <b>u</b>, then <kbd>Enter</kbd>.', done: t => text(t.app) === '∫ x sqrt(u) dx' },
      { say: `${C('k')}: the dx, in u.`, done: t => /du$/.test(text(t.app)) },
      { say: `One x is left, and u says what it is. ${C('k')} again.`, done: t => text(t.app) === '∫ (u − 1) sqrt(u) du' },
      { say: 'The rest is a power at a time. Go on, or <kbd>e</kbd> plays it.', done: t => !text(t.app).includes('∫') },
    ],
  },
  {
    id: 'back', group: BY_HAND, name: 'The integral that comes back', blurb: 'By parts twice, then solve for it.',
    steps: [
      { load: 'int e^x sin(x) dx', say: `By parts: ${C('b').toLowerCase()}, then <kbd>Enter</kbd> for sin x as u. (Any other part: type it, or aim at it first.)`, done: t => /cos/.test(text(t.app)) },
      { say: `Not easier, but not worse either. ${C('b')} and <kbd>Enter</kbd> once more.`, done: t => (text(t.app).match(/sin/g) ?? []).length > 1 },
      { say: `There it is again, the integral you began with. Call it I: ${C('o').toLowerCase()} solves for it.`, done: t => !text(t.app).includes('∫') },
    ],
  },
  {
    id: 'biggest', group: BY_HAND, name: 'As big as it can be', blurb: 'Slope 0, then what is there: a peak or a dip.',
    steps: [
      { load: 'V = x(12 - 2x)^2', say: `A box folded from a 12 by 12 sheet, x cut from each corner. When is it biggest? ${C('m')}: where its slope is 0.`, done: t => /= 0$/.test(text(t.app)) },
      { say: 'Press <kbd>e</kbd>, or work it out by hand.', done: t => t.app.slots.length > 1 && /^x = /.test(text(t.app)) },
      { say: `${C('v')}: what V is there. The bar says if it is a peak or a dip.`, done: t => /^V = /.test(text(t.app)) && t.app.cur > 1 },
      { say: 'Press <kbd>s</kbd> for the number.', done: t => /^V = \d+$/.test(text(t.app)) },
    ],
  },
  {
    id: 'pdp', group: BY_HAND, name: 'A = P D P⁻¹', blurb: 'Find its own directions, then take it apart.',
    steps: [
      { load: '[2 1; 1 2]', say: `The dashed lines on the graph are the directions this matrix only stretches. ${C('v')}, then <kbd>e</kbd>, for by how much.`, done: t => /^λ = \d$/.test(text(t.app)) },
      { say: `Two answers. ${C('w')} puts this one back in the matrix, to find its direction.`, done: t => /0\]$/.test(text(t.app)) },
      { say: 'Press <kbd>e</kbd> to reduce it and read the vector.', done: t => /^⟨x, y⟩ = /.test(text(t.app)) },
      { say: `Back to the matrix with <kbd>1</kbd>. ${C('w')} has the other one now, then <kbd>e</kbd>.`, setup: t => { t.mark = t.app.slots.length; }, done: t => t.app.slots.length > t.mark && /^⟨x, y⟩ = /.test(text(t.app)) },
      { say: `<kbd>1</kbd> again, and ${C('p').toLowerCase()}. Watch the graph: into its own directions, stretched, and back.`, done: t => /\^\(−1\)$/.test(text(t.app)) },
    ],
  },
  {
    id: 'oncurve', group: BY_HAND, name: 'Stand on the graph', blurb: 'Walk a curve by keys, and bring back what you find.',
    steps: [
      { load: 'x^2 + y^2 = 25', say: `Press ${kb('Shift', 'V')}: the keys go to the graph, and you stand on the circle.`, done: t => t.app.mode === 'walk' },
      { say: 'Walk with <kbd>→</kbd>. It stops where x or y is a whole number. Go to <b>(3, 4)</b>.', done: t => t.app.graph.here?.values.map(v => v[1]).join() === '3,4' },
      { say: 'Press <kbd>t</kbd> for the line that touches the circle there.', done: t => /^y = 4 − /.test(text(t.app)) },
      { say: `Back to the circle with <kbd>1</kbd>, then ${kb('Shift', 'V')}. <kbd>Enter</kbd> puts where you stand into the equation, and what is left is about the other letter.`, done: t => t.app.slots.length > 2 && /^(?=.*[xy])(?!.*x.*y)/.test(text(t.app)) },
      { load: 'int_0^2 x^2 dx', say: `On an area the same keys move its ends. ${kb('Shift', 'V')}, then <kbd>→</kbd>, and <kbd>Enter</kbd> keeps it.`, done: t => t.app.mode === 'solve' && /^∫_\{0\}\^\{[^2]/.test(text(t.app)) },
    ],
  },
  /* ---------------- the algebra pack ---------------- */
  {
    id: 'linear', group: 'Algebra pack', name: 'Linear equations', blurb: 'Distribute, gather the x’s, divide.',
    steps: [
      { load: '5(x - 2) = 3x + 4', say: 'Brackets first. Aim at <b>5(x − 2)</b> and press <kbd>d</kbd> to distribute.', done: t => lhs(t.app) === '5x − 10' },
      { say: 'Gather the x’s on the left: aim at <b>3x</b> and press <kbd>m</kbd>.', done: t => !rhs(t.app).includes('x') },
      { say: 'Press <kbd>s</kbd> to combine 5x − 3x.', done: t => lhs(t.app).startsWith('2x') },
      { say: 'Finish by hand (move the −10, then the 2), or press <kbd>e</kbd> to watch it done.', done: t => solved(t.app) },
    ],
  },
  {
    id: 'fractions', group: 'Algebra pack', name: 'Fractions', blurb: 'Clear denominators, one fraction.',
    steps: [
      { load: 'x/3 + 1/2 = 5/6', say: `Fractions everywhere. ${Tab('d')} to clear them: both sides get multiplied by 6, the smallest number that works.`, done: t => !text(t.app).includes('/') },
      { say: 'Press <kbd>e</kbd> to solve.', done: t => solved(t.app) },
      { load: 'x/(x - 1) = 3', say: 'An x in a denominator. Press <kbd>e</kbd>: it multiplies by x − 1, and keeps a note that x ≠ 1.', done: t => solved(t.app) },
      { load: '1/x + 1/(2x)', say: `No equals sign, so this is an expression: every move keeps its value. ${Tab('c')} to make it one fraction.`, done: t => (text(t.app).match(/\//g) ?? []).length === 1 },
    ],
  },
  {
    id: 'factoring', group: 'Algebra pack', name: 'Factoring', blurb: 'Common factors, trinomials, squares, cubes.',
    steps: [
      { load: '6x^2 + 9x', say: `${Tab('f')} to factor. With nothing aimed, it factors the whole thing.`, done: t => text(t.app) === '3x(2x + 3)' },
      { load: 'x^2 - 7x + 12', say: `Aim anywhere inside this one (say the <b>12</b>), then ${tab('f')}. It factors the sum around your aim.`, done: t => text(t.app).includes(')(') },
      { load: 'x^2 - 9', say: `Difference of squares: a² − b² = (a − b)(a + b). ${Tab('f')}.`, done: t => text(t.app).includes(')(') },
      { load: 'x^2 + 6x + 9', say: `A perfect square: a² + 2ab + b² = (a + b)². ${Tab('f')}.`, done: t => text(t.app) === '(x + 3)^2' },
      { load: 'x^3 - 8', say: `Difference of cubes: a³ − b³ = (a − b)(a² + ab + b²). ${Tab('f')}.`, done: t => text(t.app).includes(')(') },
      { load: 'x^4 - 16', say: `Factoring keeps going as far as whole numbers allow. ${Tab('f')}.`, done: t => text(t.app) === '(x − 2)(x + 2)(x^2 + 4)' },
    ],
  },
  {
    id: 'square', group: 'Algebra pack', name: 'Completing the square', blurb: 'Turn x² + bx into (x + b/2)².',
    steps: [
      { load: 'x^2 + 6x + 5 = 0', say: `${Tab('h')}: x² + 6x becomes (x + 3)², minus the 9 that adds.`, done: t => lhs(t.app).startsWith('(x + 3)^2') },
      { say: 'Aim at the <b>−4</b> and press <kbd>m</kbd>.', done: t => lhs(t.app) === '(x + 3)^2' },
      { say: 'Undo the square: hold <kbd>f</kbd> and press <kbd>i</kbd>. The root of a square is an absolute value, so no answer gets lost.', done: t => lhs(t.app).includes('|') },
      { say: 'Press <kbd>s</kbd> to tidy the √4.', done: t => rhs(t.app) === '2' },
      { say: `${Tab('a')} to split |x + 3| = 2 into two cases.`, done: t => t.app.slots.length >= 2 },
      { say: 'Press <kbd>e</kbd> here, then <kbd>Alt</kbd> + <kbd>→</kbd> and <kbd>e</kbd> for the other case.', done: t => allSolved(t.app) },
    ],
  },
  {
    id: 'formula', group: 'Algebra pack', name: 'The quadratic formula', blurb: 'x = (−b ± √(b² − 4ac)) / 2a, as two cases.',
    steps: [
      { load: 'x^2 + 4x + 1 = 0', say: `This one doesn’t factor. ${Tab('g')} for the quadratic formula, with a, b and c plugged in.`, done: t => t.app.slots.length >= 2 },
      { say: `± means two cases: + is here, − waits in the tree at the top. ${Tab('s')} to work out the numbers (or tap <kbd>s</kbd> a few times to watch each step).`, done: t => text(t.app) === 'x = −2 + sqrt(3)' },
      { say: `<kbd>Alt</kbd> + <kbd>→</kbd> for the other root, then ${tab('s')}.`, done: t => t.app.cur === 1 && text(t.app) === 'x = −2 − sqrt(3)' },
      { load: '2x^2 = 3 - 5x', say: `Terms on both sides are fine: the formula gathers them first. ${Tab('g')}.`, done: t => t.app.slots.length >= 2 },
      { say: `${Tab('s')}. Whole-number answers mean factoring would have worked too.`, done: t => solved(t.app) && !text(t.app).includes('sqrt') },
    ],
  },
  {
    id: 'identities', group: 'Algebra pack', name: 'Algebraic identities', blurb: 'Prove them, then use them backwards.',
    steps: [
      { load: '(a + b)^2 = a^2 + 2ab + b^2', say: `True for every a and b, so this is a proof (≟), not an equation. ${Tab('x')} to expand.`, done: t => isProved(t.app.eq) },
      { load: '(a - b)(a^2 + a b + b^2) = a^3 - b^3', say: `Proved ∎. The difference of cubes, the same way: ${tab('x')}.`, done: t => isProved(t.app.eq) },
      { load: 'a^3 + b^3', say: `Identities work backwards too: that is factoring. ${Tab('f')} for the sum of cubes.`, done: t => text(t.app).includes(')(') },
      { load: '4x^2 - 12x y + 9y^2', say: `A perfect square in two letters. ${Tab('f')}.`, done: t => text(t.app) === '(2x − 3y)^2' },
    ],
  },
  {
    id: 'trig', group: 'Algebra pack', name: 'Trig identities', blurb: 'Pythagorean, double angle, differences.',
    steps: [
      { load: 'sin(x)^2 + cos(x)^2', say: 'Tap <kbd>Tab</kbd>: identities show up as forms. Press <kbd>→</kbd> until <b>trig: Pythagorean</b> is highlighted, and tap <kbd>Tab</kbd> again.', done: t => text(t.app) === '1' },
      { load: 'sin(2x) = cos(x)', say: 'Tap <kbd>Tab</kbd>, browse to <b>trig: double angle</b>, tap <kbd>Tab</kbd>.', done: t => lhs(t.app) === '2 sin(x) cos(x)' },
      { say: `Now everything on one side: ${tab('z')}.`, done: t => rhs(t.app) === '0' },
      { say: `cos(x) is in both terms. ${Tab('f')} to pull it out.`, done: t => lhs(t.app).startsWith('cos(x)(') },
      { load: 'cos(x - y)', say: 'Angle difference: tap <kbd>Tab</kbd>, highlight it, tap <kbd>Tab</kbd>.', done: t => text(t.app) === 'cos(x) cos(y) + sin(x) sin(y)' },
      { load: 'cos(-x)', say: 'Cosine is even, cos(−x) = cos x. Apply <b>trig: even/odd</b> the same way.', done: t => text(t.app) === 'cos(x)' },
    ],
  },
  {
    id: 'inequalities', group: 'Algebra pack', name: 'Inequalities', blurb: 'The sign flips when it must.',
    steps: [
      { load: '3 - 2x >= 7', say: 'Aim at the <b>3</b> and press <kbd>m</kbd>.', done: t => lhs(t.app) === '−2x' },
      { say: 'Press <kbd>s</kbd>.', done: t => rhs(t.app) === '4' },
      { say: 'Aim at the <b>−2</b> inside −2x (aim −2x, then <kbd>↓</kbd>) and press <kbd>m</kbd>. Dividing by a negative flips ≥ to ≤.', done: t => relOf(t.app.eq) === '≤' },
      { say: 'Press <kbd>s</kbd> to finish.', done: t => text(t.app) === 'x ≤ −2' },
      { load: 'x^2 - x - 6 < 0', say: 'A quadratic inequality needs a sign chart. Press <kbd>e</kbd>: the answer shows under the equation and the graph shades it.', done: t => !!t.app.step?.answer },
    ],
  },
  {
    id: 'abs', group: 'Algebra pack', name: 'Absolute value', blurb: 'Two cases, and the impossible ones.',
    steps: [
      { load: '|2x - 1| = 5', say: `|A| = 5 means A = 5 or A = −5. ${Tab('a')} to split.`, done: t => t.app.slots.length >= 2 },
      { say: 'Press <kbd>e</kbd> here, then <kbd>Alt</kbd> + <kbd>→</kbd> and <kbd>e</kbd> again.', done: t => allSolved(t.app) },
      { load: '|x + 2| = -3', say: `Now try ${tab('a')} here.`, setup: t => { t.refused = false; }, done: t => t.refused },
    ],
  },
  {
    id: 'powers', group: 'Algebra pack', name: 'Roots and powers', blurb: 'Undo a root, rewrite powers.',
    steps: [
      { load: 'sqrt(x + 3) = 5', say: 'Hold <kbd>f</kbd> and press <kbd>i</kbd>: squaring undoes the root.', done: t => !text(t.app).includes('sqrt') },
      { say: 'Press <kbd>e</kbd>.', done: t => solved(t.app) },
      { load: 'sqrt(12) + sqrt(27)', say: 'Press <kbd>s</kbd>: √12 = 2√3 and √27 = 3√3, so it is one term.', done: t => text(t.app) === '5 sqrt(3)' },
      { load: 'x^(1/2) + x^(-1)', say: `Aim at <b>x^(−1)</b> and ${tab('r')} to write it as a root or fraction.`, done: t => text(t.app).includes('1/x') },
    ],
  },
  {
    id: 'logs', group: 'Algebra pack', name: 'Exponentials and logs', blurb: 'ln undoes e^, log rules bring powers down.',
    steps: [
      { load: 'e^(2x) = 7', say: 'Hold <kbd>f</kbd> and press <kbd>i</kbd>: ln undoes e^.', done: t => lhs(t.app) === '2x' },
      { say: 'Press <kbd>e</kbd>.', done: t => solved(t.app) },
      { load: '2^x = 32', say: 'A different base. Hold <kbd>f</kbd> and press <kbd>l</kbd> to take ln of both sides.', done: t => lhs(t.app).startsWith('ln') },
      { say: `${Tab('l')} for the log rules: the power comes down.`, done: t => lhs(t.app) === 'x ln(2)' },
      { say: 'Press <kbd>e</kbd>.', done: t => text(t.app) === 'x = 5' },
    ],
  },
  {
    id: 'expressions', group: 'Algebra pack', name: 'Expressions', blurb: 'No equals sign: simplify, expand, factor.',
    steps: [
      { load: '2x + 4x - 3(x - 1)', say: 'Type something with no = and you get an expression. Press <kbd>s</kbd> to combine 2x + 4x.', done: t => lhs(t.app).startsWith('6x') },
      { say: 'Aim at <b>−3(x − 1)</b> and press <kbd>d</kbd>.', done: t => !text(t.app).includes('(') },
      { say: 'With nothing to solve, <kbd>e</kbd> tidies an expression all the way. Press it.', done: t => text(t.app) === '3x + 3' },
      { say: `${Tab('f')} to factor it back.`, done: t => text(t.app) === '3(x + 1)' },
    ],
  },
  {
    id: 'derivatives', group: 'Calculus 1', name: 'Derivatives, rule by rule', blurb: 'Hold C: power, sum, product, chain.',
    steps: [
      { load: 'd/dx x^5', say: `Calculus lives on ${kb('C')}. ${C('d')} to take the derivative one rule at a time.`, done: t => text(t.app) === '5x^4' },
      { load: 'd/dx (x^3 + 2x - 7)', say: `A sum: each term on its own. ${C('d')}.`, done: t => text(t.app) === '3x^2 + 2' },
      { load: 'd/dx x^2 sin(x)', say: `A product of two things that change: the product rule. ${C('d')}.`, done: t => !calcLeft(t.app) },
      { load: 'd/dx sin(x^3)', say: `A function of a function: the chain rule. The inside’s derivative comes out front. ${C('d')}.`, done: t => !calcLeft(t.app) },
      { load: 'd/dx (x^2 + 1)^3 cos(x)', say: 'Several rules deep. Press <kbd>e</kbd>: every rule plays, each one checked, then it tidies.', done: t => !calcLeft(t.app) },
    ],
  },
  {
    id: 'limits', group: 'Calculus 1', name: 'Limits', blurb: 'Plug in, and L’Hôpital when it’s 0/0.',
    steps: [
      { load: 'lim x->3 (x^2 + 1)', say: `Where the function is smooth, the limit is its value. ${C('p')} to plug in.`, done: t => !calcLeft(t.app) },
      { say: 'Press <kbd>s</kbd> until it’s a number.', done: t => text(t.app) === '10' },
      { load: 'lim x->0 sin(x)/x', say: `Try ${C('p')} again here.`, setup: t => { t.refused = false; }, done: t => t.refused },
      { say: `It resisted: 0/0. ${C('l')} for L’Hôpital: the limit of the top’s derivative over the bottom’s.`, done: t => text(t.app).includes('cos') },
      { say: `Now ${C('p')} works.`, done: t => !calcLeft(t.app) },
      { load: 'lim x->0 (e^x - 1)/x', say: 'Press <kbd>e</kbd> and it picks the steps itself.', done: t => text(t.app) === '1' },
    ],
  },
  {
    id: 'implicit', group: 'Calculus 1', name: 'Implicit differentiation', blurb: 'd/dx both sides; y′ appears.',
    steps: [
      { load: 'x^2 + y^2 = 25', say: `A circle: y isn’t on its own. ${C('d')} takes d/dx of both sides, with y depending on x.`, done: t => calcLeft(t.app) },
      { say: 'The ⇒ on its arrow in the tree says this step follows from the circle but isn’t the same equation. Press <kbd>e</kbd>: the derivatives, then it solves for y′.', done: t => lhs(t.app) === 'y′' },
    ],
  },
  {
    id: 'maxmin', group: 'Calculus 1', name: 'Max and min', blurb: 'Where the slope is 0.',
    steps: [
      { load: 'f(x) = x^3 - 3x', say: `${C('m')}: a new equation, f’s slope = 0.`, done: t => t.app.slots.length === 2 },
      { say: 'Press <kbd>e</kbd>: the derivative, then it solves. Two answers, so two equations.', done: t => t.app.slots.length === 3 && solved(t.app) },
      { say: `${C('d')} on the function itself gives f′ as an equation of its own. Press <kbd>1</kbd> first to go back to f.`, done: t => t.app.slots.some(s => toText(s.steps[s.at].eq).startsWith('f′(x) = d/dx')) },
    ],
  },
  {
    id: 'definition', group: 'Calculus 1', name: 'The definition', blurb: 'The derivative as a limit, h → 0.',
    steps: [
      { load: 'd/dx x^2', say: `Every rule comes from one limit. Hold ${kb('C')} and press ${kb('h')} for the definition.`, done: t => text(t.app).startsWith('lim') },
      { say: 'Press <kbd>e</kbd>. It is 0/0 at h = 0, so L’Hôpital steps in.', done: t => text(t.app) === '2x' },
    ],
  },
  {
    id: 'integrals', group: 'Calculus 2', name: 'Antiderivatives', blurb: 'Hold C, press i: the rules backwards.',
    steps: [
      { load: 'int x^4 dx', say: `${C('i')} to integrate. The power goes up by one, and + C joins: every antiderivative differs by a constant.`, done: t => text(t.app) === 'x^5/5 + C' },
      { load: 'int (6x^2 - 4x + 3) dx', say: `Term by term. ${C('i')}.`, done: t => !calcLeft(t.app) },
      { load: 'int cos(3x) dx', say: `A linear inside: the chain rule backwards divides by its 3. ${C('i')}.`, done: t => !calcLeft(t.app) },
      { load: 'x^3 - 2x', say: `From a plain expression, ${C('i')} adds its antiderivative as a new equation.`, done: t => t.app.slots.length === 2 },
      { say: 'Press <kbd>e</kbd> to work it out.', done: t => !calcLeft(t.app) },
    ],
  },
  {
    id: 'definite', group: 'Calculus 2', name: 'Definite integrals', blurb: 'The area: F(b) − F(a).',
    steps: [
      { load: 'int_1^3 2x dx', say: `${C('i')}: the antiderivative, with the bounds on a bar beside it.`, done: t => text(t.app).startsWith('[') },
      { say: `${C('p')} plugs in the bounds: F(3) − F(1).`, done: t => !calcLeft(t.app) },
      { say: 'Press <kbd>s</kbd> until it’s a number.', done: t => text(t.app) === '8' },
      { load: 'int_1^∞ 1/x^2 dx', say: 'An improper one: the top is ∞, so that bound becomes a limit. Press <kbd>e</kbd>.', done: t => text(t.app) === '1' },
    ],
  },
  {
    id: 'usub', group: 'Calculus 2', name: 'u-substitution', blurb: 'Spot the inside and its derivative.',
    steps: [
      { load: 'int 2x e^(x^2) dx', say: `The inside x² has its derivative 2x right there. ${C('u')} asks for your u: press <kbd>Enter</kbd> for x², or type another. u = x² becomes its own equation in the tree, and the integral is in u.`, done: t => text(t.app).includes('du') },
      { say: `Now it is a plain one. ${C('i')}.`, done: t => !calcLeft(t.app) },
      { say: 'Press <kbd>e</kbd> to put x² back for u.', done: t => text(t.app) === 'e^(x^2) + C' },
      { load: 'int_0^1 2x e^(x^2) dx', say: 'With bounds, they change with u and nothing needs putting back. Press <kbd>e</kbd>.', done: t => !calcLeft(t.app) && !text(t.app).includes('u') },
    ],
  },
  {
    id: 'parts', group: 'Calculus 2', name: 'By parts', blurb: '∫ u dv = uv − ∫ v du.',
    steps: [
      { load: 'int x cos(x) dx', say: `A product where one part gets simpler when differentiated. ${C('b')} asks which part is u: press <kbd>Enter</kbd> for x, or type cos x and see why not.`, done: t => text(t.app).includes('∫ sin') },
      { say: `What’s left is plain. ${C('i')}.`, done: t => !calcLeft(t.app) },
      { load: 'int ln(x) dx', say: 'ln x on its own: u = ln x, dv = dx. Press <kbd>e</kbd> and watch it choose.', done: t => !calcLeft(t.app) },
    ],
  },
  {
    id: 'series', group: 'Calculus 2', name: 'Series', blurb: 'Geometric sums, the ratio test, Taylor.',
    steps: [
      { load: 'sum_{n=0}^∞ 5(1/3)^n', say: `Each term is 1/3 of the last: geometric. ${C('k')}, a known sum: first term over (1 − r). Tab on a Σ shows the general moves: split it, take a term out, shift it.`, done: t => !calcLeft(t.app) },
      { say: 'Press <kbd>s</kbd> until it’s a number.', done: t => text(t.app) === '15/2' },
      { load: 'sum_{n=1}^∞ n/2^n', say: `Not geometric, but does it add up? ${C('r')} for the ratio test.`, done: t => !!t.app.message?.text.includes('converges') },
      { load: 'e^x', say: `${C('t')}: the Taylor polynomial, a polynomial that hugs eˣ near 0. Switch between the two with <kbd>1</kbd> and <kbd>2</kbd> and watch the graph.`, done: t => t.app.slots.length === 2 },
    ],
  },
  {
    id: 'partials', group: 'Calculus 3', name: 'Partial derivatives', blurb: 'One letter moves, the others hold still.',
    steps: [
      { load: 'x^2 y + y^3', say: `Two letters. ${C('d')}: ∂/∂x, the slope as x moves with y held still.`, done: t => text(t.app).startsWith('∂') },
      { say: `${C('d')} again: y is just a number here, so x²y goes like 2x times it, and y³ is a constant.`, done: t => !calcLeft(t.app) },
      { load: '∂/∂y (x^2 y + y^3)', say: 'Now in y, with x held still. Press <kbd>e</kbd>.', done: t => !calcLeft(t.app) },
    ],
  },
  {
    id: 'surface', group: 'Calculus 3', name: 'A surface and its plane', blurb: 'Its slopes by name, the plane that touches it, the volume under it.',
    steps: [
      { load: 'z = 4 - x^2 - y^2', say: `A hill over the plane. ${C('d')}: its slope as x moves, called z<sub>x</sub>.`, done: t => text(t.app).startsWith('z_x') },
      { say: `Back to the hill with <kbd>1</kbd>. ${C('p')}, type <kbd>1</kbd> <kbd>,</kbd> <kbd>1</kbd> and press Enter: the plane that lies flat against it there. The graph shows both.`, done: t => t.app.slots.length === 3 && text(t.app).startsWith('z = 2') },
      { say: `<kbd>1</kbd> again. Press ${kb('C')}, <kbd>←</kbd> for Applications and <kbd>a</kbd>, then type 0, 1, 0, 1: the volume under it, over that square.`, done: t => text(t.app).startsWith('∫') },
      { say: 'Press <kbd>e</kbd>: the inside integral first, then the outside one.', done: t => text(t.app) === '10/3' },
    ],
  },
  {
    id: 'gradient', group: 'Calculus 3', name: 'The gradient', blurb: 'Every partial at once, and the slope in any direction.',
    steps: [
      { load: 'x^2 y', say: `${C('n')}: ∇, the gradient. It points the way the function climbs fastest.`, done: t => text(t.app).startsWith('∇') },
      { say: 'Press <kbd>e</kbd>: one partial for each letter, side by side in a vector.', done: t => text(t.app) === '⟨2xy, x^2⟩' },
      { load: '∇(x^2 y) ⟨3/5, 4/5⟩', say: 'The slope heading along ⟨3/5, 4/5⟩ is the gradient dotted with it. Press <kbd>e</kbd>.', done: t => !calcLeft(t.app) && !text(t.app).includes('⟨') },
    ],
  },
  {
    id: 'maxmin2', group: 'Calculus 3', name: 'Max and min in 3D', blurb: 'Every partial is 0, then solve them together.',
    steps: [
      { load: 'x^2 + y^2 - 2x + 4y', say: `A bowl. ${C('m')}: its bottom is where the gradient is the zero vector.`, done: t => text(t.app).startsWith('∇') },
      { say: 'Press <kbd>e</kbd>: the gradient, then one equation for each entry.', done: t => t.app.slots.length === 3 },
      { say: 'Press <kbd>e</kbd> to solve this one, then <kbd>3</kbd> and <kbd>e</kbd> for the other.', done: t => [1, 2].every(i => !!solvedFor(t.app.eqOf(i))) },
    ],
  },
  {
    id: 'lagrange', group: 'Calculus 3', name: 'Lagrange multipliers', blurb: 'Biggest on a constraint: ∇f = λ∇g.',
    steps: [
      { load: 'x y', say: 'Make xy as big as it can be with x + y = 4. Press <kbd>n</kbd>, type <b>x + y = 4</b>, then <kbd>Enter</kbd>.', done: t => t.app.slots.length >= 2 },
      { say: `Back to equation 1 with <kbd>1</kbd>. ${C('k')}: at the best point the two gradients line up, ∇f = λ∇g.`, done: t => text(t.app).includes('λ') },
      { say: 'Press <kbd>e</kbd>: both gradients, then an equation for each entry. y = λ and x = λ, so x = y, and x + y = 4 makes both 2.', done: t => t.app.slots.length >= 4 },
    ],
  },
  {
    id: 'double', group: 'Calculus 3', name: 'Double integrals', blurb: 'Inside out: one integral, then the next.',
    steps: [
      { load: 'int_0^1 int_0^2 x y dy dx', say: `The inner one first, in y, with x held still. ${C('i')}.`, done: t => text(t.app).startsWith('∫_{0}^{1} [') },
      { say: `${C('p')} plugs in y = 2 and y = 0.`, done: t => !text(t.app).includes('[') },
      { say: 'Press <kbd>e</kbd> for the outer one.', done: t => text(t.app) === '1' },
    ],
  },
  {
    id: 'regions', group: 'Calculus 3', name: 'The other way round', blurb: 'The same region in rows, or in rings and wedges.',
    steps: [
      { load: 'int_0^1 int_x^1 e^(y^2) dy dx', say: `The inner one can’t be done: e^(y²) has no antiderivative to write. ${C('y')} cuts the same triangle in rows instead, x first.`, done: t => text(t.app).endsWith('dx dy') },
      { say: 'Press <kbd>e</kbd>. The inner one is now y e^(y²), and that one is easy.', done: t => !calcLeft(t.app) },
      { load: 'int_{-1}^1 int_0^{sqrt(1-x^2)} (x^2+y^2) dy dx', say: `Half a disc, and x² + y² under it. ${C('p')} writes it in rings and wedges: r and θ.`, done: t => text(t.app).includes('dθ') },
      { say: 'Press <kbd>e</kbd>.', done: t => !calcLeft(t.app) },
    ],
  },
  {
    id: 'paths', group: 'Calculus 3', name: 'Paths', blurb: 'Where a point is at time t: how far it goes, and how it turns.',
    steps: [
      { load: '<cos(t), sin(t), t/2>', say: `A path: where a point is at time t, climbing as it goes round. ${C('a')} for its length, then type <b>0, 2pi</b> and press <kbd>Enter</kbd>.`, done: t => text(t.app).startsWith('∫') },
      { say: 'Press <kbd>e</kbd>: its speed never changes, so the length is that speed times the time.', done: t => !calcLeft(t.app) },
      { load: '<t, t^2>', say: `${C('t')}: the line that touches it. Type <b>1</b> and press <kbd>Enter</kbd>.`, done: t => t.app.slots.length === 2 },
    ],
  },
  {
    id: 'alongpath', group: 'Calculus 3', name: 'Fields and work', blurb: 'How much a field helps along a path, and the f it comes from.',
    steps: [
      { load: '<-y, x>', say: `A field: an arrow at every place. ${C('a')}, then type a path and where it starts and stops, <b>cos t, sin t, 0, 2pi</b>, and press <kbd>Enter</kbd>.`, done: t => text(t.app).startsWith('∫') },
      { say: 'Press <kbd>e</kbd>: the field goes the path’s way all along it, so the work is the length of the circle.', done: t => !calcLeft(t.app) },
      { load: '<2x y, x^2 + 1>', say: `This one is the gradient of something. ${C('p')} finds it; its level curves cross every arrow straight on.`, done: t => t.app.slots.length === 2 },
      { load: 'int_C <-y, x> . dr', say: `The way a book asks for the work: C is a curve it names (you would type int_C). ${C('p')} puts a path in: <b>cos t, 2 sin t, 0, 2pi</b>, then <kbd>Enter</kbd>. In a document it is read from the sentence.`, done: t => text(t.app).startsWith('∫_{0}') },
    ],
  },
  {
    id: 'separable', group: 'Calculus 4', name: 'Separable equations', blurb: 'y’s on one side, x’s on the other, integrate both.',
    steps: [
      { load: "y' = x y", say: `A differential equation: the slope depends on x and y. ${C('s')} separates it in two moves you could make yourself: write it in differentials (dy = x y dx), then divide both sides by y.`, done: t => text(t.app) === 'dy/y = x dx' },
      { say: 'Press <kbd>e</kbd>: ∫ both sides, one + C between them, then solved for y. The ± gives two equations.', done: t => solved(t.app) && !calcLeft(t.app) },
    ],
  },
  {
    id: 'linear1', group: 'Calculus 4', name: 'Integrating factor', blurb: 'y′ + P y = Q: turn the left side into one derivative.',
    steps: [
      { load: "y' + 2y = e^x", say: `Not separable, but linear. ${C('f')}: multiply by e^(∫2 dx) = e^(2x), and the left side becomes the product rule of (y e^(2x))′.`, done: t => text(t.app).includes('∫') },
      { say: 'Press <kbd>e</kbd>: integrate the right side, then solve for y.', done: t => solved(t.app) && !calcLeft(t.app) },
    ],
  },
  {
    id: 'second', group: 'Calculus 4', name: 'Second order', blurb: 'y″ + b y′ + c y = 0: try y = e^(rx).',
    steps: [
      { load: "y'' - 3y' + 2y = 0", say: `Guess y = e^(rx). ${C('r')} tries it in a new equation: put it in for y, work out the slopes, take e^(rx) out and divide it away (it is never 0). What’s left is about r.`, done: t => t.app.slots.length === 2 && !calcLeft(t.app) && !text(t.app).includes('e^') },
      { say: 'Press <kbd>e</kbd>: the roots are 1 and 2.', done: t => t.app.slots.length === 3 },
      { say: `Back to equation 1 with <kbd>1</kbd>. ${C('g')}: the general solution, checked by putting it back in.`, done: t => t.app.slots.length === 4 },
      { load: "y'' + 2y' + 5y = 0", say: 'Here the roots are complex, −1 ± 2i: waves that shrink. Press <kbd>e</kbd>.', done: t => t.app.slots.length === 2 && text(t.app).includes('cos') },
    ],
  },
  {
    id: 'fields', group: 'Calculus 4', name: 'Divergence and curl', blurb: 'How a field spreads out, and how it spins.',
    steps: [
      { load: '(-y, x, 0)', say: `A field that turns around the z axis. ${C('w')}: its curl, ∇×F.`, done: t => text(t.app).startsWith('∇×') },
      { say: 'Press <kbd>e</kbd>: it spins about z, twice as fast as it turns.', done: t => text(t.app) === '⟨0, 0, 2⟩' },
      { load: '(x, y, z)', say: `Every arrow points straight out. ${C('v')}: its divergence, ∇·F.`, done: t => text(t.app).startsWith('∇·') },
      { say: 'Press <kbd>e</kbd>: it spreads out by 3 everywhere.', done: t => text(t.app) === '3' },
    ],
  },
  /* ---------------- what isn't an equation of numbers ---------------- */
  {
    id: 'matrices', group: 'Matrices, sets, the graph', name: 'Matrices', blurb: 'Clear an entry, reduce, eigenvalues.',
    steps: [
      { load: '[2 1 | 5; 4 3 | 11]', say: 'A system as a matrix: each row is an equation, and a line on the graph. Press <kbd>→</kbd> twice to go into it, then <kbd>↓</kbd> to the <b>4</b>.', ...aimAt('4') },
      { say: 'Press <kbd>0</kbd>. The first row clears it, and the line turns about the solution, which never moves.', done: t => /0, 1/.test(text(t.app)) },
      { say: 'Press <kbd>Esc</kbd> so nothing is aimed, then <kbd>e</kbd>: it reduces the rest, one row operation at a time, and reads the answer.', done: t => relOf(t.app.eq) === '=' },
      { load: '[2 1; 1 2]', say: `A matrix by itself is what it does to the plane. ${C('d')} for its determinant, the area of the green square.`, done: t => /det/.test(text(t.app)) },
      { say: 'Press <kbd>e</kbd> to work it out.', done: t => text(t.app) === '3' },
      { load: '[2 1; 1 2]', say: `The dashed lines are the directions it only stretches. ${C('v')} for by how much, then <kbd>e</kbd>.`, done: t => solved(t.app) },
    ],
  },
  {
    id: 'sets', group: 'Matrices, sets, the graph', name: 'Sets', blurb: 'Diagrams, and proofs by named laws.',
    steps: [
      { load: 'A cap (B cup C) = (A cap B) cup (A cap C)', say: 'Sets are typed as words: <b>cap</b> is ∩, <b>cup</b> is ∪. Press <kbd>→</kbd> and watch the diagram shade the aimed side.', look: true, done: t => !!t.app.sel && t.app.sel !== 'eq' },
      { say: 'Tap <kbd>Tab</kbd> for the laws that fit it.', done: t => t.app.mode === 'hub' },
      { say: 'Press <kbd>Esc</kbd> to close, then <kbd>e</kbd>: it is proved, one named law at a time.', done: t => isProved(t.app.eq) },
      { load: 'A setminus B = B setminus A', say: 'Not every line is true. Press <kbd>e</kbd> to find out when this one is.', done: t => t.app.at > 0 },
    ],
  },
  {
    id: 'graph', group: 'Matrices, sets, the graph', name: 'The graph', blurb: 'Add curves, slide letters, drag a line.',
    steps: [
      { load: 'y = x^2 - 2x', say: 'The graph shows the line on the stage. Press <kbd>Shift</kbd> + <kbd>Y</kbd>, type <b>y = x + 4</b>, then <kbd>Enter</kbd>.', done: t => !!t.app.graph.data?.own.length },
      { load: 'y = a x^2', say: 'A letter with no value gets a slider in the list. Drag it, or press its ▶.', done: t => (t.app.graph.data?.sliders.a?.v ?? 1) !== 1 },
      { load: '[1 1 | 3; 1 -1 | 1]', say: 'It works the other way too: drag one of these lines, and its row on the stage changes.', done: t => t.app.at > 0 || !/3;/.test(text(t.app)) },
    ],
  },
];


/** menu keys: digits, then letters that aren't already menu keys (g closes, j k move), then capitals */
const MENU_KEYS = [...'123456789abcdefhilmnopqrstuvwxyz', ...'ABCDEFHILMNOPQRSTUVWXYZ'];
/** whose key each is: the new ones took the last, so every tour kept the key it had */
const KEYED = [...TOURS.filter(t => t.group !== BY_HAND), ...TOURS.filter(t => t.group === BY_HAND)];

export class Tour {
  i = -1;
  tour: TourDef = TOURS[0];
  private pick = 0;
  private scrollPick = false;
  mark = 0;
  refused = false;
  finished = false;
  private stash: { slots: Slot[]; cur: number } | null = null;
  /** the work as this step found it, to go back to after a wrong turn */
  private found: { slots: Slot[]; cur: number } = { slots: [], cur: 0 };
  private advancing = false;
  private poll = 0;
  private card: HTMLElement;
  private again: HTMLButtonElement;
  private quit: HTMLButtonElement;

  constructor(public app: App) {
    this.card = document.getElementById('tour')!;
    this.quit = this.card.querySelector('.tour-quit')!;
    this.quit.addEventListener('click', () => this.end(false));
    this.again = this.card.querySelector('.tour-again')!;
    this.again.addEventListener('click', () => this.startOver());
    document.getElementById('tours')!.addEventListener('mousedown', e => { if (e.target === document.getElementById('tours')) this.closeMenu(); });
    window.addEventListener('keydown', e => {
      if (this.i < 0) return;
      // (a box, a menu or the graph that has the keys keeps them: its Enter is not the tour's)
      const free = this.app.mode === 'solve';
      if (e.key === 'q' && free) { e.preventDefault(); e.stopImmediatePropagation(); this.end(false); }
      if (e.key === 'Backspace' && !this.again.hidden && free) { e.preventDefault(); e.stopImmediatePropagation(); this.startOver(); }
      // Esc with nothing left to close: point at the way out
      if (e.key === 'Escape' && free && !this.app.sel) this.quit.animate([{ transform: 'none' }, { transform: 'scale(1.16)', color: 'var(--sel)' }, { transform: 'none' }], { duration: 420, easing: SMOOTH });
      if (e.key === 'Enter' && this.i === this.tour.steps.length - 1 && free) { e.preventDefault(); e.stopImmediatePropagation(); this.finished = true; this.check(); }
    }, true);
  }

  get active() { return this.i >= 0; }

  get menuOpen() { return !document.getElementById('tours')!.hidden; }

  /** the list of tours (g) */
  menu() {
    if (this.active) this.end(false);
    const host = document.getElementById('tours')!;
    host.hidden = false;
    this.renderMenu();
    sound.labels();
  }

  closeMenu() { document.getElementById('tours')!.hidden = true; }

  private renderMenu() {
    const done = doneTours();
    const list = document.getElementById('tours-list')!;
    list.replaceChildren();
    let group = '';
    TOURS.forEach((t, k) => {
      if (t.group && t.group !== group) {
        group = t.group;
        const h = document.createElement('div');
        h.className = 'tour-group';
        h.textContent = group;
        list.append(h);
      }
      const b = document.createElement('button');
      b.className = 'tour-pick' + (k === this.pick ? ' focus' : '') + (done.includes(t.id) ? ' done' : '');
      b.dataset.id = t.id;
      b.innerHTML = `<kbd>${MENU_KEYS[KEYED.indexOf(t)]}</kbd><span class="tp-name">${t.name}</span><span class="tp-blurb">${t.blurb}</span><span class="tp-len">${t.steps.length} steps</span>`;
      b.addEventListener('click', () => this.start(t.id));
      // (only the mark moves: drawn again under the pointer, a press would land on a button that is gone)
      b.addEventListener('mouseenter', () => { this.pick = k; list.querySelector('.focus')?.classList.remove('focus'); b.classList.add('focus'); });
      list.append(b);
    });
    if (this.scrollPick) list.querySelector('.tour-pick.focus')?.scrollIntoView({ block: 'nearest' });
    this.scrollPick = false;
  }

  /** the tour next to the picked one on the screen: they stand in two columns */
  private beside(dx: number, dy: number): number {
    if (dx) return (this.pick + dx + TOURS.length) % TOURS.length;
    const rs = [...document.querySelectorAll('#tours-list .tour-pick')].map(b => b.getBoundingClientRect()), at = rs[this.pick];
    const far = (r: DOMRect) => dy * (r.top - at.top) * 10 + Math.abs(r.left - at.left);
    const on = rs.map((r, i) => ({ i, r })).filter(({ r }) => dy * (r.top - at.top) > 4).sort((a, b) => far(a.r) - far(b.r))[0];
    return on?.i ?? this.pick;
  }

  menuKey(e: KeyboardEvent) {
    e.preventDefault();
    const k = e.key;
    if (k === 'Escape' || k === 'g') return this.closeMenu();
    const way = ({ ArrowDown: [0, 1], j: [0, 1], ArrowUp: [0, -1], k: [0, -1], ArrowRight: [1, 0], ArrowLeft: [-1, 0] } as Record<string, [number, number]>)[k];
    if (way) { this.pick = this.beside(...way); this.scrollPick = true; sound.tick(0); return this.renderMenu(); }
    if (k === 'Enter' || k === ' ') return this.start(TOURS[this.pick].id);
    const at = MENU_KEYS.indexOf(k);
    if (at >= 0 && KEYED[at]) return this.start(KEYED[at].id);
  }

  start(id = 'basics') {
    this.closeMenu();
    if (this.active) return;
    this.tour = TOURS.find(t => t.id === id) ?? TOURS[0];
    this.pick = TOURS.indexOf(this.tour);
    this.app.closeOverlays();
    this.stash = { slots: this.app.slots, cur: this.app.cur };
    this.app.noSave = true;
    if (this.tour.page) this.app.pagePort.lend(this.tour.page);
    this.finished = false;
    this.card.hidden = false;
    // some changes land on timers (cases, solving); a light poll catches those too
    window.clearInterval(this.poll);
    this.poll = window.setInterval(() => this.check(), 250);
    this.go(0);
  }

  private go(i: number) {
    this.i = i;
    const s = this.tour.steps[i];
    if (this.app.mode === 'op') this.app.closeOp();
    if (s.load) this.app.loadFresh(s.load);
    s.setup?.(this);
    this.found = { slots: copy(this.app.slots), cur: this.app.cur };
    this.again.hidden = true;
    this.card.classList.remove('done');
    this.card.querySelector('.tour-text')!.innerHTML = s.say;
    this.card.querySelector('.tour-count')!.textContent = `${this.tour.name} · ${i + 1} / ${this.tour.steps.length}`;
    (this.card.querySelector('.tour-bar i') as HTMLElement).style.width = `${(i / this.tour.steps.length) * 100}%`;
    this.card.animate([{ opacity: 0, transform: 'translate(-50%, 6px)' }, { opacity: 1, transform: 'translate(-50%, 0)' }], { duration: 220, easing: SMOOTH });
  }

  /** called by the app after anything changes */
  check(kind: 'change' | 'refuse' = 'change') {
    if (!this.active || this.advancing) return;
    if (kind === 'refuse') this.refused = true;
    const done = this.tour.steps[this.i].done(this);
    const strayed = this.strayed();
    this.again.hidden = done || !strayed;
    if (!done) return;
    if (strayed && this.tour.steps[this.i].look) this.putBack(this.app.sel);
    this.next(kind === 'refuse' ? 1400 : 750);
  }

  /** the work has changed since this step began, and that wasn't what it asked for */
  private strayed(): boolean {
    const was = this.found, now = this.app;
    return now.mode === 'solve' && (now.slots.length !== was.slots.length || now.slots.some((s, i) => key(s.steps[s.at].eq) !== key(was.slots[i].steps[was.slots[i].at].eq)));
  }

  /** the work as this step found it, with this piece still aimed if it is there */
  private putBack(sel: string | null) {
    this.advancing = true;
    this.app.goBackTo(copy(this.found.slots), this.found.cur, sel);
    this.advancing = false;
  }

  private startOver() {
    this.putBack(null);
    this.again.hidden = true;
  }

  /** the step is done: say so, and go to the next one after a moment */
  private next(wait: number) {
    this.advancing = true;
    this.card.classList.add('done');
    (this.card.querySelector('.tour-bar i') as HTMLElement).style.width = `${((this.i + 1) / this.tour.steps.length) * 100}%`;
    window.setTimeout(() => {
      this.advancing = false;
      if (!this.active) return;
      if (this.i + 1 >= this.tour.steps.length) return this.end(true);
      this.go(this.i + 1);
    }, wait);
  }

  end(complete: boolean) {
    if (!this.active) return;
    this.i = -1;
    window.clearInterval(this.poll);
    this.card.hidden = true;
    try {
      localStorage.setItem('algebrix.toured', '1');
      if (complete) localStorage.setItem('algebrix.tours', JSON.stringify([...new Set([...doneTours(), this.tour.id])]));
    } catch { /* storage blocked */ }
    this.app.closeOverlays();
    if (this.app.mode === 'op') this.app.closeOp();
    this.app.noSave = false;
    if (this.tour.page) this.app.pagePort.lend(null);
    if (this.stash && this.stash.slots.length) this.app.restoreSlots(this.stash.slots, this.stash.cur);
    this.stash = null;
    if (complete) sound.solved();
    const next = TOURS[TOURS.indexOf(this.tour) + 1];
    this.app.say(complete ? `${this.tour.name}: done. Your equations are back.${next ? ` Press g for the next tour: ${next.name}.` : ' That was every tour.'}` : 'Tour closed. Your equations are back. g lists every tour.');
  }
}

const copy = (slots: Slot[]): Slot[] => slots.map(s => ({ ...s, steps: [...s.steps] }));

export const toured = () => { try { return localStorage.getItem('algebrix.toured') === '1'; } catch { return true; } };

const doneTours = (): string[] => { try { return JSON.parse(localStorage.getItem('algebrix.tours') ?? '[]'); } catch { return []; } };
