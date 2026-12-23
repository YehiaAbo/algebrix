// The manual (?): one short page for each part of Algebrix, its keys and a few equations to try. Search
// (/) looks through every page at once. What it says is PAGES; the rest draws it.
import { parseEquation } from '../engine/parse';
import type { App } from './app';
import { cardMath, mathProse } from './mathlabel';
import { escapeHtml } from './shared';
import { sound } from './sound';

/** keys: what to press, each key in [ ]. what: said in a few words, its maths typed plainly */
type Line = [keys: string, what: string];
interface Page { name: string; say: string; lines: Line[]; tries?: string[]; tour?: string }

const PAGES: Page[] = [
  {
    name: 'Aim and move', say: 'You never edit characters. Aim at a piece of the equation, then press a key. Every move is checked with numbers first: one that would change the answers does not happen, and the bar says why.',
    lines: [
      ['[←] [→]', 'the piece before, or after'], ['[↑] [↓]', 'aim at more, or at a part inside'], ['[Space] then a letter', 'jump to any piece'], ['[a]', 'aim at the whole equation'], ['[Shift]+[Tab]', 'the other side'],
      ['[Ctrl]+[←] [→]', 'grow the aim over the next piece; or drag a box with the mouse'],
      ['drag the aimed piece', 'pick it up and put it down where it goes: across the =, onto a like term, into a bracket, under the d. The line shows what that makes; far off the line it goes back'],
      ['drag it onto the page', 'it is written there: over words, in the sentence; in the margin or past the end of a paragraph, on a line of its own. A line of the tree goes the same way'],
      ['[m]', 'move it across the equals sign, the right way for what it is'], ['[s]', 'simplify; a dashed box marks what can be'], ['[d]', 'multiply brackets out'], ['[q]', 'keep this form, and take the marks away'], ['[x]', 'swap the two sides'],
      ['[u] [r]', 'undo, and redo'],
    ], tries: ['3x + 7 = 22', '2(x + 1) = x + 5'], tour: 'basics',
  },
  {
    name: 'Write it', say: 'Aim at a piece, or at nothing for the whole line, and write what it becomes right where it stands. The part you know is enough: what is missing is worked out as you type.',
    lines: [
      ['[?]', 'open the aimed piece, or the line'], ['(x + 3)^2', 'for x^2 + 6x + 2: − 7 comes after it. For a whole line, the other side does'], ['(x - 1)', 'for x^3 − 1: what it is times comes after it'], ['x e^x', 'for ∫ x e^x dx: the integral of what is left, which is by parts'],
      ['(x + ?)^2', 'a ? is what you don’t know there; its value stands in its place'], ['A/(x - 1) + B/(x + 1)', 'a new letter is found too'],
      ['[↓] [↑]', 'the usual forms of it'], ['[Enter]', 'puts in what you see'], ['[Tab]', 'makes it yours, to type on from'], ['[Esc]', 'as it was'],
    ], tries: ['x^2 + 6x + 2 = 0', 'y = 1/(x^2 - 1)', 'int x cos(x) dx'], tour: 'write',
  },
  {
    name: 'Both sides', say: 'Do one thing to both sides and watch it before you say yes. No Shift needed.',
    lines: [
      ['[=] [-]', 'add to both sides, or take away'], ['[.] [/]', 'multiply, or divide'], ['[^]', 'raise to a power'],
      ['[-] then 2#2', 'take away 2 of equation 2 (elimination)'], ['[.] then #2', 'multiply by equation 2, side by side'], ['[e]', 'solve it, one step at a time'], ['[Tab]+[i]', 'solve for a letter you choose'],
    ], tries: ['4x - 8 = 12', 'sqrt(x + 1) = 3'], tour: 'linear',
  },
  {
    name: 'Slide things', say: 'With Shift the aimed piece itself moves, one place at a time, through whatever holds it.',
    lines: [
      ['[Shift]+[←] [→]', 'past its neighbour, then out of a bracket, a root, a power, a logarithm, an integral or a sum'], ['the opposite arrow', 'right after a push takes it back, as many as you made in a row'],
      ['an ∫ in another ∫', '[Shift]+[←] brings it out; when it holds both letters the two change places. [Shift]+[→] on the outer one puts it back inside'],
      ['x^2 out of ∫(x^2 + 3x) dx', 'a term goes out with an ∫ of its own; the same for a Σ, a limit, a derivative, a fraction. Push it at one just like it and they are one again'],
      ['[Shift]+[↑] [↓]', 'across a fraction bar, a power down off a logarithm, a bound to the other end'], ['the start or the end of a Σ', 'pushed inwards lets its term out, pushed outwards takes the one beside it back in'],
      ['[Shift]+[↑] on an ∫, d/dx, lim or Σ', 'opens it up one step: a rule, then the bounds go in, then the next sign out. With nothing aimed, the first one in the line'],
    ], tries: ['int_0^1 int_x^(2x) y dy dx', 'int_0^1 int_0^2 x y^2 dy dx', 'int (x^2 + 3x) dx', 'sum_(n=1)^9 n^2', 'ln(x^3)', '1/x^2'], tour: 'pick',
  },
  {
    name: 'Algebra menu', say: 'Hold Tab, or tap it to keep the menu open. It shows only what works here, already worked out. Arrows look at each one on the equation; Tab takes it.',
    lines: [
      ['[Tab]+[f] [x] [s]', 'factored, multiplied out, simplified'], ['[Tab]+[h] [g]', 'completed square, quadratic formula'], ['[Tab]+[a]', 'one case for each factor, or for each sign'],
      ['[Tab]+[c] [t]', 'one fraction, or a fraction for each term'], ['[Tab]+[d] [v] [n]', 'clear the fractions, partial fractions, no roots below'], ['[Tab]+[l] [p] [r]', 'logarithm rules, as powers, as roots'],
      ['[Tab]+[q]', 'long division, or take out a factor you type'], ['[Tab]+[m]', 'times 1, written as a fraction you choose'], ['[Tab]+[e]', 'compare coefficients'],
      ['[Tab]+[=]', 'rewrite it your own way; it goes in only when it is equal'],
    ], tries: ['x^2 - 5x + 6 = 0', '1/x + 1/(2x)', '(x + 3)/(x^2 - 1)'], tour: 'algebra',
  },
  {
    name: 'Functions menu', say: 'Hold f, or tap it, to put a function on both sides. The box on top takes anything you type.',
    lines: [
      ['[f]+[i]', 'undo the outer function'], ['[f]+[q] [u] [n]', 'square, cube, any power'], ['[f]+[r] [c] [k]', 'square root, cube root, any root'], ['[f]+[l] [e] [v]', 'logarithm, e to it, 1 over it'], ['[f]+[s] [o] [t]', 'sine, cosine, tangent'], ['[f]+[a] [w] [y]', 'their inverses'],
      ['[f]+[=]', 'any function; _ is where each side goes'], ['[Tab]+[b]', 'the inverse of a function you defined'], ['[Tab]+[u]', 'write out what f is, or fold it back'],
    ], tries: ['e^(2x) = 7', 'f(x) = 2x + 3', 'x^2 = 9'], tour: 'beyond',
  },
  {
    name: 'Name it, put it in', say: 'Most techniques are these three moves. A substitution, a parameter, Feynman’s trick: name a piece, work on it, put it back.',
    lines: [
      ['[b]', 'name the aimed piece, right where it stands: u, your own like r^2 or e^u, or a function like I(t). [↓] goes through likely names; it is an equation of its own'], ['[Tab] and a number', 'put that equation into this one'], ['[p]', 'put a value in for a letter'], ['[C]+[k]', 'differentials: u = x^2 gives du = 2x dx'],
    ], tries: ['x^4 - 5x^2 + 4 = 0', 'int x e^(x^2) dx', 'int_-inf^inf int_-inf^inf e^(-(x^2 + y^2)) dx dy'], tour: 'usub',
  },
  {
    name: 'Several equations', say: 'The one you work on has the stage. The tree on top has every equation as a column of its steps, with an arrow where one came from another.',
    lines: [
      ['[n]', 'a new equation'], ['[i]', 'type over this one'], ['[1] to [9]', 'go to that equation'], ['[Alt]+[←] [→]', 'the one before, or after'], ['[Tab]+[k]', 'take a letter out with another equation'],
      ['[Delete] twice', 'remove this one'], ['[v]', 'the whole tree, big; click a step to go back to it'], ['rest on a step in the tree', 'or on an equation in the list: the stage and the graph go there, and come back when you leave; a click stays'], ['[Shift]+[P]', 'play the steps from the start'], ['[Shift]+[R] twice', 'every equation back at its start'],
    ], tries: ['x + y = 10'], tour: 'systems',
  },
  {
    name: 'Calculus menu', say: 'Hold C, or tap it: the tricks for the sign in this line, each filled in already. Rest on one, or go there with the arrows, and it plays on the equation; its key takes it. With no sign there yet, the cards put one over the line.',
    lines: [
      ['[C]+[d] [i]', 'the next rule of a derivative, of an integral; or put one over the line'], ['[C]+[u] [b] [t]', 'an integral: a letter for a piece, by parts, a sine or tangent for x. Another choice has a number, or aim at your piece first'], ['[C]+[p] [y]', 'two ∫ as one ∫∫, an ∫ as √ of its square, r and θ; the other order, or the other axis'],
      ['[C]+[r] [v] [f]', 'with ends: read from the other end, averaged with that, Feynman’s trick'], ['[C]+[k] [s] [w]', 'one with a name, a series for a piece, sin² and cos² with the power lowered'],
      ['[C]+[p] [l] [h] [j] [g]', 'a limit: plug in, L’Hôpital, ÷ the highest power, × the conjugate, the power down'], ['[C]+[x] [k] [f] [l] [h]', 'a sum: write it out, a known one, the first or last term out, count from another number'],
      ['[C] then [=]', 'your own: type a sign for over the line (int_0^1, d/dt, lim x->0), or a u (u = x^2 + 1)'], ['Applications', 'with no sign there yet: tangent, critical points, average, length, volume, rectangles'], ['⇧← in a corner', 'the same move by hand: aim at the piece and push it'],
    ], tries: ['d/dx x^2 sin(x)', 'lim x->0 sin(x)/x', 'int x^2 ln(x) dx', 'sum_{n=1}^inf 1/n^2'], tour: 'derivatives',
  },
  {
    name: 'More letters, and y′', say: 'With two or more letters a derivative is partial, and z = f(x, y) is a surface. An equation with y′ in it shows its slope field: click the graph for the solution through a point.',
    lines: [
      ['[C]+[d]', 'the slope along one letter (aim at it)'], ['[C]+[p]', 'the plane that touches it at a point'], ['[C], Applications, [a]', 'the volume under it, over a box'], ['[C]+[n]', 'the gradient'], ['[C]+[k]', 'Lagrange, with the constraint as another equation'], ['[C]+[m]', 'every partial derivative is 0'], ['[C]+[y] [p] [l]', 'on ∫∫: the other order, polar, or one ∫ times the other'],
      ['[C]+[s] [f]', 'separate the letters, or an integrating factor'], ['[C]+[r] [g]', 'try y = e^(r x), and the general solution'],
    ], tries: ['z = 4 - x^2 - y^2', 'x^2 y + y^3', "y' = x y", "y'' - 3y' + 2y = 0"], tour: 'gradient',
  },
  {
    name: 'Arrows, paths and fields', say: 'Type an arrow as <1, 2>. With one letter in it, it is a path; with x and y, a field. A bold letter is a vector: type bold u. int_C types an integral along a curve, and oint one that closes. s works out dot and cross products, d goes entry by entry.',
    lines: [
      ['[C]+[d] [s] [u]', 'on a path: velocity, speed, unit tangent'], ['[C]+[a] [k] [t]', 'its arc length, its curvature, the line that touches it'], ['[C]+[o] [x]', 'on an arrow: dot and cross with another one'], ['[C]+[a] [p]', 'the angle between two, the shadow of one on the other'],
      ['[C]+[a]', 'on a field: the work it does along a path'], ['[C]+[p]', 'the f it is the gradient of'], ['[C]+[v] [w]', 'its divergence and curl'], ['[C]+[w]', 'on a path, or a height: one added up along the other'], ['[C]+[p]', 'on an integral over C: the path put in, from your page, another line or the card'],
    ], tries: ['<cos(t), sin(t), t/2>', '<3, 4>', '<-y, x>', 'int_C <-y, x> . dr'], tour: 'alongpath',
  },
  {
    name: 'Matrices', say: 'Type a matrix with spaces and ; between its rows, and | before the last column of a system. Aim at an entry or a row and work on the row.',
    lines: [
      ['drag a number', 'onto the one above or below: that one becomes 0. Past a row: the rows change places. Out to the left: the row is divided by it'],
      ['[0]', 'make the aimed entry 0 with another row'], ['[e]', 'pivot on it; with nothing aimed, reduce the whole matrix'], ['[=] [-] [.] [/]', 'add another row, or scale this one'], ['[Shift]+[↑] [↓]', 'swap rows'],
      ['[C]+[r] [d] [i]', 'reduce, determinant, inverse'], ['[C]+[v] [n] [t]', 'eigenvalues, null space, transpose'],
    ], tries: ['[1 2 | 5; 3 4 | 6]', '[2 1; 1 2]', '[2 1 0; 0 2 1; 1 0 3]'], tour: 'matrices',
  },
  {
    name: 'Sets', say: 'Type cup, cap, setminus and subset, or the signs. Both sides of an identity are drawn, and it is proved by one named law at a time.',
    lines: [['[Tab]', 'the laws that fit the aimed piece'], ['[e]', 'prove it, or find when it is true; one that is false shows a counterexample'], ['[s]', 'tidy']],
    tries: ['A cap (B cup C) = (A cap B) cup (A cap C)', '(A cup B)^c'], tour: 'sets',
  },
  {
    name: 'The graph', say: 'It shows the line on the stage and moves with it. The list beside it is the same equation: change a row there and the stage changes.',
    lines: [
      ['[Shift]+[V]', 'the keys go to the graph: walk a curve, move the end of an area or an arrow, turn a surface. [Enter] puts the point into the equation, [t] writes the line that touches there, [y] puts the picture on the page'], ['click a curve', 'stand there'],
      ['[Shift]+[Y]', 'a curve, a point or a value of your own'], ['[Shift]+[G]', 'beside, below, floating or hidden'], ['drag, scroll', 'move and zoom; Shift stretches one axis, a double click frames it again'], ['[ [ ] [ ] ]', 'zoom out, zoom in'],
      ['drag a line or an arrow', 'changes the system or the matrix'],
    ], tries: ['y = a x^2 + b', 'x^2 + y^2 = 25', 'z = x^2 - y^2'], tour: 'graph',
  },
  {
    name: 'The page', say: 'A LaTeX paper you write like a document, set as LaTeX sets it. Maths goes to the stage and its steps come back.',
    lines: [
      ['[$]', 'maths in a sentence'], ['[$] [$]', 'maths on a line of its own; Enter adds a row'], ['[#] and a space', 'a heading'], ['[-] or [1.] and a space', 'a list'], ['[@]', 'refer to an equation, a theorem or a figure'],
      ['[Ctrl]+[Enter]', 'work on this maths on the stage, and on the stage, back to the page'], ['[y]', 'on the stage: your steps go on the page; on an earlier step, leave its line out, or put it back (the dots in the tree say which are there)'], ['[Alt]+[P]', 'play a derivation: each line comes out of the one above it, and the stage and the graph go with it (▶ beside it does too)'], ['[Esc]', 'the keys go back to the stage'], ['File', 'open or save .tex, print a PDF'],
    ],
  },
  {
    name: 'Typing maths', say: 'Type it the way you would say it, or paste LaTeX. Cards above the box show what a word can become; Tab takes one.',
    lines: [
      ['[i], or a digit', 'opens the box'], ['x^2, x_1, sqrt x', 'x^2, x_1, √x'], ['int, sum, prod, lim', 'integrals, sums, products, limits, with a grey box where something is missing'], ['d/dx, y′', 'derivatives: y\' and y\'\''], ['alpha, theta, pi', 'Greek letters'], ['xbar, thetahat, xdot', 'a letter with something over it'], ['vec u, bold u, u dot v', 'vectors and their dot product'], ['[Ctrl]+[B]', 'the letter before the cursor in bold, or plain again'],
      ['<, <=, |x|', 'inequalities and absolute values'], ['f(x) = …', 'defines f, for every other equation'],
    ], tries: ['x^2 - 4 < 0', '|2x - 1| = 5', '|𝐮 + 𝐯|^2 + |𝐮 - 𝐯|^2'],
  },
  {
    name: 'Find, work, settings', say: 'When you don’t know the key: Ctrl K, and type what you want to do. It shows it on the equation and tells you its key.',
    lines: [
      ['[Ctrl]+[K]', 'find any move, key, setting or tour'], ['[F1]', 'this manual'], ['[w]', 'your work: open, rename, copy'], ['[g]', 'tours'], ['[,]', 'settings: theme, look, size, speed, sounds'], ['[z]', 'flash speed'], ['[t]', 'dark or light'], ['[Shift]+[M]', 'sound on or off'],
      ['drag a gap', 'resize the panels; a double click puts it back'], ['[`]', 'how smoothly it draws here'],
    ], tour: 'work',
  },
];

/** "[Tab] [i]" as key caps, what is between them as words */
const keysHtml = (s: string) => s.replace(/\[ (\S) \]/g, '\u0001$1\u0002').replace(/\[([^\]]+)\]/g, '\u0001$1\u0002').split(/(\u0001[^\u0002]+\u0002)/)
  .map(t => (t[0] === '\u0001' ? `<kbd${t.length > 3 ? ' class="wide"' : ''}>${escapeHtml(t.slice(1, -1))}</kbd>` : t.trim() ? `<span>${escapeHtml(t.trim())}</span>` : '')).join('');

export class Manual {
  private el = document.getElementById('help')!;
  private at = 0;
  /** what had the keys before it opened (a line of the page) */
  private from: HTMLElement | null = null;
  private input = this.el.querySelector<HTMLInputElement>('.man-find')!;

  constructor(private app: App) {
    this.el.querySelector('.man-list')!.append(...PAGES.map((p, i) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = p.name;
      b.addEventListener('click', () => { this.input.value = ''; this.go(i); });
      return b;
    }));
    this.input.addEventListener('input', () => this.draw());
    this.input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); if (this.input.value) { this.input.value = ''; this.draw(); } this.input.blur(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); this.input.blur(); this.input.value = ''; this.go(this.at); }
    });
    this.el.querySelector('#help-close')!.addEventListener('click', () => this.close());
    this.el.querySelector('#help-tour')!.addEventListener('click', () => this.tours());
    this.el.addEventListener('mousedown', e => { if (e.target === this.el) this.close(); });
  }

  get isOpen() { return !this.el.hidden; }
  open() { this.app.closeModes(); this.from = document.activeElement as HTMLElement | null; this.from?.blur(); this.el.hidden = false; this.draw(); sound.tick(1); }
  close() { this.el.hidden = true; this.input.blur(); this.from?.focus(); this.from = null; }
  private tours() { this.close(); this.app.tour.menu(); }

  key(e: KeyboardEvent) {
    e.preventDefault();
    if (e.key === 'Escape') return this.close();
    if (e.key === 'g') return this.tours();
    if (e.key === '/') return this.input.focus();
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'j') this.go((this.at + 1) % PAGES.length);
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft' || e.key === 'k') this.go((this.at + PAGES.length - 1) % PAGES.length);
  }

  private go(i: number) { this.at = i; sound.tick(0); this.draw(); }

  private draw() {
    const q = this.input.value.trim().toLowerCase(), body = this.el.querySelector<HTMLElement>('.man-body')!;
    this.el.querySelectorAll('.man-list button').forEach((b, i) => b.classList.toggle('on', !q && i === this.at));
    body.replaceChildren(...(q ? this.found(q) : this.page(PAGES[this.at])));
    body.scrollTop = 0;
  }

  /** every line with these words in it, under the page it is on */
  private found(q: string): HTMLElement[] {
    const words = q.split(/\s+/), hit = (t: string) => words.every(w => t.toLowerCase().includes(w));
    const out = PAGES.flatMap(p => {
      const lines = p.lines.filter(([k, what]) => hit(`${p.name} ${k.replace(/[[\]]/g, '')} ${what}`));
      return lines.length ? [Object.assign(document.createElement('h3'), { textContent: p.name }), this.lines(lines)] : [];
    });
    return out.length ? out : [Object.assign(document.createElement('p'), { className: 'man-say', textContent: 'Nothing about that here. Ctrl K on the stage looks through every move.' })];
  }

  private page(p: Page): HTMLElement[] {
    const say = document.createElement('p');
    say.className = 'man-say'; say.append(mathProse(p.say, 13));
    const out: HTMLElement[] = [Object.assign(document.createElement('h3'), { textContent: p.name }), say, this.lines(p.lines)];
    if (!p.tries && !p.tour) return out;
    const row = document.createElement('div');
    row.className = 'man-try';
    row.append(Object.assign(document.createElement('span'), { textContent: 'Try' }));
    for (const t of p.tries ?? []) row.append(this.button(cardMath(parseEquation(t, true), 15, 200, 44), 'Put it on the stage', () => { this.close(); this.app.writing = this.app.untouched ? 'edit' : 'new'; this.app.commit(t); }));
    if (p.tour) row.append(this.button(document.createTextNode('Take the tour'), '', () => { this.close(); this.app.tour.start(p.tour); }));
    return [...out, row];
  }
  private button(inside: Node, title: string, run: () => void) {
    const b = document.createElement('button');
    b.type = 'button'; b.title = title; b.append(inside);
    b.addEventListener('click', run);
    return b;
  }

  private lines(ls: Line[]): HTMLElement {
    const dl = document.createElement('dl');
    for (const [keys, what] of ls) {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.innerHTML = keysHtml(keys);
      dd.append(mathProse(what, 13));
      dl.append(dt, dd);
    }
    return dl;
  }
}
