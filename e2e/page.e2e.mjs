// The page beside the stage (doc/page.ts through doc/port.ts): writing text and maths by keys,
// working on a line of maths in Algebrix and keeping lines, LaTeX out. The document bar (menus,
// toolbar, Visual/LaTeX), boxes and lists as in a book, and a .tex file opened into the page. Also: maths inside words is
// drawn as maths, and light mode sets maths in Computer Modern.
const doc = p => p.evaluate(() => JSON.parse(JSON.stringify(window.algebrix.pagePort.page.doc)));
const menu = async (p, m, item) => { await p.click(`.page-menus button[data-m="${m}"]`); await p.waitForTimeout(150); await p.click(`.page-pop button:has-text("${item}")`); await p.waitForTimeout(150); };
/** the blocks editor (every tool); the paper is the page's default view */
const blocks = p => p.evaluate(() => window.algebrix.pagePort.page.setView('blocks'));
const write = async (p, s) => { for (const c of s) { await p.keyboard.type(c); await p.waitForTimeout(15); } };

export const tests = {
  async 'the page: keys type there (not moves), # a heading, $ maths in a line, $$ a line of maths, LaTeX out'(h) {
    const { load, p, until, assert, wait } = h;
    await load('2x + 3 = 7');
    await blocks(p); await p.click('.page-sheet .pb');
    await write(p, '# ');
    await write(p, 'Notes');
    await p.keyboard.press('Enter');
    // m, s, d and x are moves on the stage; here they are letters
    await write(p, 'mass is ');
    await p.keyboard.type('$');
    await write(p, 'x^2');
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight');
    await write(p, ' here');
    await p.keyboard.press('Enter');
    await p.keyboard.type('$'); await p.keyboard.type('$');
    await write(p, 'y=3');
    await wait(300);
    const d = await doc(p);
    assert(d.blocks[0].k === 'h' && d.blocks[0].text === 'Notes', `a heading: ${JSON.stringify(d.blocks[0])}`);
    const runs = d.blocks[1].runs;
    assert(runs.length === 3 && runs[0].s === 'mass is ' && runs[1].latex === 'x^{2}' && runs[2].s === ' here', `text, maths, text: ${JSON.stringify(runs)}`);
    assert(d.blocks[2].k === 'math' && d.blocks[2].latex === 'y=3', `a line of maths: ${JSON.stringify(d.blocks[2])}`);
    const s = await until(s => true, 'state');
    assert(s.eq === '2x + 3 = 7', `the stage did not move: ${s.eq}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\section{Notes}') && tex.includes('mass is $x^{2}$ here') && tex.includes('\\[\n  y=3\n\\]'), `the LaTeX: ${tex}`);
    // the toolbar above shows the maths choices while typing maths
    const bar = await p.evaluate(() => document.querySelector('.page-tools').textContent);
    assert(/Work on it/.test(bar), `a line of maths offers Work on it: ${bar}`);
  },

  async 'Ctrl+Enter works on a line of maths on the stage; the page follows each move; y keeps the line'(h) {
    const { p, until, assert, key, wait } = h;
    await blocks(p); await p.click('.page-sheet .pb');
    await p.keyboard.type('$'); await p.keyboard.type('$');
    await write(p, '2x+3=7');
    await p.keyboard.press('Control+Enter');
    await until(s => s.eq === '2x + 3 = 7' && s.mode === 'solve', 'on the stage');
    const work = (await doc(p)).blocks[0].work;
    assert(work, 'the line of maths is tied to its work');
    // a move: the page's moving line follows it
    await p.evaluate(() => { const a = window.algebrix; let id = null; const v = n => { if (!n || typeof n !== 'object') return; if (!id && n.k === 'num' && n.v === 3) id = n.id; for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); }; v(a.eq); a.select(id); });
    await key('m');
    await until(s => s.eq === '2x = 7 − 3', 'moved 3 across');
    await wait(200);
    const live = await p.evaluate(() => { const l = document.querySelector('.pl.live'); return l && !l.classList.contains('same') ? l.querySelector('.pl-rule').textContent : null; });
    assert(live === 'move 3 across', `the page shows the line you are on, with its move: ${live}`);
    await key('y');
    await wait(200);
    let b = (await doc(p)).blocks[0];
    assert(b.lines.length === 1 && b.lines[0].rule === 'move 3 across', `kept: ${JSON.stringify(b.lines)}`);
    // the same line again is not kept twice
    await key('y');
    b = (await doc(p)).blocks[0];
    assert(b.lines.length === 1, 'not kept twice');
    await key('s');
    await until(s => s.eq === '2x = 4', 'simplified');
    await key('y');
    await wait(200);
    b = (await doc(p)).blocks[0];
    assert(b.lines.length === 2, `two lines kept: ${JSON.stringify(b.lines)}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\begin{align*}') && tex.includes('2x &=7-3') && tex.includes('\n  &=4'), `an aligned derivation, a repeated left side left out as in a book: ${tex}`);
    // y on an equation that did not start on the page puts it there, first line and all
    await p.evaluate(() => window.algebrix.loadFresh('a + 1 = 2'));
    await wait(150);
    await p.evaluate(() => { const a = window.algebrix; a.select(a.eq.lhs.terms[1].id); });
    await key('m');
    await until(s => s.eq === 'a = 2 − 1', 'moved');
    await key('y');
    await wait(200);
    const d = await doc(p);
    const last = d.blocks.filter(x => x.k === 'math').pop();
    assert(last.latex === 'a+1=2' && last.lines.length === 1, `a new derivation for it: ${JSON.stringify(last)}`);
  },

  async 'the document bar: Insert a theorem with its title, its body inside, Enter twice leaves it; a numbered list'(h) {
    const { p, assert, wait } = h;
    await blocks(p); await p.click('.page-sheet .pb');
    await menu(p, 'File', 'New document');
    await write(p, 'Intro');
    await menu(p, 'Insert', 'Theorem');
    await write(p, 'Clairaut');
    await p.keyboard.press('Enter');
    await write(p, 'Mixed partials agree.');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await write(p, '1. ');
    await write(p, 'first');
    await p.keyboard.press('Enter');
    await write(p, 'second');
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await write(p, 'after');
    await wait(400);
    const d = await doc(p);
    const head = d.blocks.find(b => b.k === 'box');
    assert(head && head.kind === 'theorem' && head.title === 'Clairaut', `a theorem with its title: ${JSON.stringify(d.blocks)}`);
    const inside = d.blocks.filter(b => b.box === head.id && b !== head);
    assert(inside.length === 1 && inside[0].runs[0].s === 'Mixed partials agree.', `its body is inside: ${JSON.stringify(inside)}`);
    const items = d.blocks.filter(b => b.list === 'ol');
    assert(items.length === 2 && !items[0].box && items.map(b => b.runs[0].s).join() === 'first,second', `a numbered list after the box: ${JSON.stringify(items)}`);
    const last = d.blocks[d.blocks.length - 1];
    assert(!last.list && !last.box && last.runs[0].s === 'after', `Enter on an empty item ends the list: ${JSON.stringify(last)}`);
    const look = await p.evaluate(() => ({ head: document.querySelector('.pb.box-head').dataset.head, n: [...document.querySelectorAll('.pb.ol')].map(e => e.dataset.n) }));
    assert(look.head === 'Theorem 1' && look.n.join() === '1.,2.', `drawn as a book: ${JSON.stringify(look)}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\begin{theorem}[Clairaut]\nMixed partials agree.\n\\end{theorem}') && tex.includes('\\begin{enumerate}\n\\item first\n\\item second\n\\end{enumerate}'), `the LaTeX: ${tex}`);
    // the toolbar follows the cursor: in text it offers styles and lists, the style shows where you are
    const tools = await p.evaluate(() => document.querySelector('.page-tools').textContent);
    assert(/Normal text/.test(tools), `the toolbar in text: ${tools}`);
  },

  async 'Visual and LaTeX: the page as code, edited there, read back into the page'(h) {
    const { p, assert, wait } = h;
    await blocks(p); await p.click('.page-sheet .pb');
    await menu(p, 'Insert', 'Theorem');
    await write(p, 'Clairaut');
    await p.keyboard.press('Enter');
    await write(p, 'Mixed partials agree.');
    await wait(400);
    await p.click('.page-view button[data-v="code"]');
    await wait(200);
    const code = await p.evaluate(() => document.querySelector('.page-code').value);
    assert(code.includes('\\begin{theorem}[Clairaut]'), `the page as LaTeX: ${code}`);
    await p.evaluate(() => { const t = document.querySelector('.page-code'); t.value += '\n\n\\begin{definition}[Gradient]\nThe vector $\\nabla f$.\n\\end{definition}'; t.dispatchEvent(new Event('input')); });
    await p.click('.page-view button[data-v="visual"]');
    await wait(300);
    const d = await doc(p);
    const def = d.blocks.find(b => b.k === 'box' && b.kind === 'definition');
    assert(def && def.title === 'Gradient', `the definition came back as a box: ${JSON.stringify(d.blocks.slice(-3))}`);
    const body = d.blocks.find(b => b.box === def.id && b !== def);
    assert(body.runs.some(r => r.t === 'math' && r.latex === '\\nabla f'), `with its maths: ${JSON.stringify(body)}`);
    const shown = await p.evaluate(() => !document.querySelector('.page-paper').hidden && document.querySelector('.page-code').hidden);
    assert(shown, 'the paper is back');
  },

  async 'the LaTeX view: coloured code with line numbers, opens at the paragraph you were in, and takes you back to it'(h) {
    const { p, assert, wait } = h;
    await blocks(p); await p.click('.page-sheet .pb');
    await write(p, 'First paragraph.');
    await p.keyboard.press('Enter');
    await write(p, 'Second paragraph.');
    await p.keyboard.press('Enter');
    await write(p, 'Third paragraph with words.');
    await wait(400);
    await p.click('.page-view button[data-v="code"]');
    await wait(250);
    const look = await p.evaluate(() => {
      const t = document.querySelector('.page-code');
      const line = t.value.slice(0, t.selectionStart).split('\n').length;
      return { nums: [...document.querySelectorAll('.code-lines .cn')].map(n => n.textContent), at: t.value.split('\n')[line - 1], focused: document.activeElement === t };
    });
    assert(look.nums.length > 2 && look.nums[0] === '1' && look.nums[2] === '3', `line numbers: ${look.nums}`);
    assert(look.focused && look.at.includes('Third paragraph'), `the caret opens on the paragraph you were in: ${JSON.stringify(look)}`);
    // typing a command colours it at once, and its line keeps its number
    await p.keyboard.press('End');
    await p.keyboard.type(' \\emph{now}');
    await wait(150);
    const typed = await p.evaluate(() => [...document.querySelectorAll('.code-lines .cl')].map(l => ({ n: l.querySelector('.cn')?.textContent, ck: [...l.querySelectorAll('.ck')].map(s => s.textContent) })).find(l => l.ck.includes('\\emph')));
    assert(typed && typed.n, `\\emph is coloured as a command on a numbered line: ${JSON.stringify(typed)}`);
    // the caret on the first paragraph's line: back on the paper, that paragraph is where you are
    await p.evaluate(() => { const t = document.querySelector('.page-code'); const i = t.value.indexOf('First paragraph'); t.setSelectionRange(i + 3, i + 3); });
    await p.click('.page-view button[data-v="visual"]');
    await wait(300);
    await p.keyboard.type('Q');
    await wait(500);
    const d = await doc(p);
    const text = d.blocks.map(b => (b.runs || []).map(r => r.s || '').join(''));
    assert(d.blocks.some(b => b.runs?.some(r => r.i && r.s === 'now')), `the typed \\emph came back: ${JSON.stringify(text)}`);
    assert(text.some(t => t.startsWith('QFirst')), `the caret is back in the first paragraph, where it was in the code: ${JSON.stringify(text)}`);
  },

  async 'a .tex file opens into the page: boxes, labelled lists, aligned maths, the author\'s macros kept on the way out'(h) {
    const { p, assert, wait } = h;
    const tex = String.raw`\documentclass{book}
\newcommand{\RR}{\mathbb{R}}
\newtheorem{exer}{Exercise}
\title{Calc 3}
\begin{document}
\begin{eqnarray*}
f_y(-1,3)&=&8(0)+3267\\
&=&3267.
\end{eqnarray*}
\begin{exer}\em Find formulas for
\begin{enumerate}
\item[(a)] $f_x$,
\item[(b)] $f_y$,
\end{enumerate}
if $f:\RR^3\rightarrow\RR$.
\end{exer}
\end{document}`;
    await p.setInputFiles('.page-file', { name: 'calc3.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) });
    await wait(500);
    const d = await doc(p);
    assert(d.title === 'Calc 3', `the title: ${d.title}`);
    assert(d.blocks[0].k === 'math' && d.blocks[0].lines.length === 1, `the eqnarray is one maths block of two rows: ${JSON.stringify(d.blocks[0])}`);
    // (the blocks, every tool, are built when they are shown)
    await blocks(p); await wait(300);
    const look = await p.evaluate(() => ({
      head: document.querySelector('.pb.box-head')?.dataset.head,
      labels: [...document.querySelectorAll('.pb.ol')].map(e => e.dataset.n),
      eqs: [...document.querySelectorAll('.pb.math')[0].querySelectorAll('.pm-line')].map(r => { const rel = [...r.querySelectorAll('.mq-root-block *')].find(x => x.textContent === '=' && !x.children.length); return rel ? Math.round(rel.getBoundingClientRect().left) : null; }),
    }));
    assert(look.head === 'Exercise 1' && look.labels.join() === '(a),(b)', `drawn as the book: ${JSON.stringify(look)}`);
    assert(look.eqs.length === 2 && look.eqs[0] !== null && Math.abs(look.eqs[0] - look.eqs[1]) <= 2, `the rows line up at =: ${JSON.stringify(look.eqs)}`);
    const out = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(out.includes('\\newcommand{\\RR}{\\mathbb{R}}') && out.includes('$f:\\RR^3\\rightarrow\\RR$'), `his macros on the way out: ${out}`);
  },

  async 'the page you are on: Page 1 of N in the paper\'s corner, on screen; click it, type a page, Enter goes there'(h) {
    const { p, assert, wait } = h;
    const par = 'The integral of a function over its domain is the limit of its sums, taken over finer and finer partitions of the domain. ';
    const tex = String.raw`\documentclass{article}
\begin{document}
` + Array.from({ length: 40 }, () => par.repeat(3)).join('\n\n') + String.raw`
\end{document}`;
    await p.setInputFiles('.page-file', { name: 'long.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) });
    await p.waitForFunction(() => /^Page 1 of \d+$/.test(document.querySelector('.page-no')?.textContent ?? ''), null, { timeout: 10000 });
    const r = await p.evaluate(() => { const b = document.querySelector('.page-no').getBoundingClientRect(); return { b: b.toJSON(), w: innerWidth, h: innerHeight, of: Number(document.querySelector('.page-no').textContent.split(' of ')[1]) }; });
    assert(r.of >= 3 && r.b.width > 0 && r.b.right <= r.w && r.b.bottom <= r.h, `on screen, and it counts the pages: ${JSON.stringify(r)}`);
    await p.click('.page-no');
    assert(await p.locator('.page-go:not([hidden])').count() === 1, 'a box to type a page into');
    await p.keyboard.press('Control+a'); await p.keyboard.type('3'); await p.keyboard.press('Enter');
    await wait(300);
    const t = await p.evaluate(() => document.querySelector('.page-no').textContent);
    assert(/^Page 3 of/.test(t), `Enter went to page 3: ${t}`);
  },

  async 'a paper that loads fourier is set in Utopia, as pdflatex sets it: text, theorem titles with maths, maths letters, relations'(h) {
    const { p, assert, wait } = h;
    const tex = String.raw`\documentclass[12pt]{amsart}
\usepackage{amsmath, fourier}
\newtheorem{definition}{Definition}
\begin{document}
\begin{definition}[Coordinate $k$-Hyperplanes in $\mathbb{R}^n$] Suppose that $n, k \in \mathbb{N}$ and $k \geq 2$.\end{definition}
Words with a formula $x^2 + y = \alpha$ in them.
\end{document}`;
    await p.setInputFiles('.page-file', { name: 'utopia.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) });
    await p.waitForFunction(() => document.querySelector('.tx-pages .tx-page')?.dataset.font === 'fut', null, { timeout: 10000 });
    await wait(400);
    const look = await p.evaluate(() => {
      const page = document.querySelector('.tx-pages .tx-page');
      const words = [...page.querySelectorAll('.tx-t')].find(e => e.textContent.includes('Words'));
      const fam = e => e ? getComputedStyle(e).fontFamily : null;
      const letter = [...page.querySelectorAll('.katex .mathnormal')].find(e => e.textContent === 'x');
      const rel = [...page.querySelectorAll('.katex .mrel')].find(e => e.textContent === '∈');
      // the theorem's note: the k drawn right after "(Coordinate ", not where an unstretched line would put it
      const note = [...page.querySelectorAll('.tx-t')].find(e => e.textContent.includes('(Coordinate'));
      const k = [...page.querySelectorAll('.tx-m')].find(e => e.textContent === 'k');
      const gap = note && k ? k.getBoundingClientRect().left - note.getBoundingClientRect().right : null;
      return { words: fam(words), letter: fam(letter), rel: fam(rel), gap, px: parseFloat(page.style.getPropertyValue('--px')) };
    });
    assert(look.words?.includes('Alx futr'), `the text in Utopia: ${JSON.stringify(look)}`);
    assert(look.letter?.startsWith('"Alx futmi"'), `maths letters in fourier's: ${JSON.stringify(look)}`);
    assert(look.rel?.startsWith('"Alx futms"'), `relations from fourier's symbols: ${JSON.stringify(look)}`);
    assert(look.gap !== null && Math.abs(look.gap) < 3 * look.px, `maths in the theorem's note stays with its words: ${JSON.stringify(look)}`);
  },

  async 'a paper opened is set as LaTeX sets it: Table 1 with its caption, bare \\ref numbers, align numbered row by row, \\tag, \\appendix letters, \\paragraph run in, description labels'(h) {
    const { p, assert, wait } = h;
    const tex = String.raw`\documentclass{article}
\newtheorem{theorem}{Theorem}
\title{Squares}\author{Ann Bee \and Cy Dee}
\begin{document}
\maketitle
\section{Results}
\begin{theorem}\label{a}One.\end{theorem}
\begin{theorem}\label{b}Two.\end{theorem}
By Theorems \ref{a} and \ref{b}, and Table~\ref{t}.
\begin{table}[h]
\centering
\caption{Squares modulo 8}\label{t}
\begin{tabular}{c|cc} $n$ & 1 & 3 \\ \hline $n^2$ & 1 & 1 \end{tabular}
\end{table}
\begin{align}
a &= b \label{r1}\\
  &= c \nonumber\\
  &= d \tag{$\star$}\label{r3}
\end{align}
So (\ref{r3}) follows \eqref{r1}.
\paragraph{Why it matters.} Residues decide it.
\begin{description}
\item[Odd] squares are $1 \bmod 8$.
\end{description}
\appendix
\section{Proofs}\label{p}
See Appendix~\ref{p}.
\end{document}`;
    await p.setInputFiles('.page-file', { name: 'squares.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) });
    await wait(800);
    const seen = await p.evaluate(() => document.querySelector('.tx-pages').innerText.replace(/\s+/g, ' '));
    for (const want of ['Ann Bee', 'Cy Dee', 'Theorems 1 and 2', 'Table 1: Squares modulo 8', '(1)', '(⋆)', 'Why it matters.', 'Odd', 'A Proofs', 'Appendix A'])
      assert(seen.includes(want), `the paper shows ${want}: ${seen}`);
    assert(!seen.includes('\\and') && !seen.includes('\\appendix') && !seen.includes('(2)'), `no LaTeX left as words, and the \\nonumber row has no number: ${seen}`);
    const out = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    for (const want of ['\\begin{table}[htbp]', '\\caption{Squares modulo 8}\\label{t}', 'Theorems \\ref{a} and \\ref{b}', '&= c \\nonumber', '\\tag{$\\star$}', '\\appendix\n\\section{Proofs}', '\\paragraph{Why it matters.}', '\\begin{description}'])
      assert(out.includes(want), `out as it came in: ${want}\n${out}`);
  },

  async 'maths in a sentence: Ctrl+Enter works it out under its paragraph; y keeps every step; Ctrl+Enter on the stage goes back'(h) {
    const { p, assert, until, key, wait } = h;
    await blocks(p); await p.click('.page-sheet .pb');
    await write(p, 'We solve ');
    await p.keyboard.type('$');
    await write(p, 'x^2-5x+6=0');
    await p.keyboard.press('Control+Enter');
    await until(s => s.eq.includes('5x') && s.eq.endsWith('= 0') && s.mode === 'solve', 'the sentence\'s maths on the stage');
    let d = await doc(p);
    assert(d.blocks[0].k === 'p' && d.blocks[0].runs.some(r => r.t === 'math'), `the sentence keeps its maths: ${JSON.stringify(d.blocks[0])}`);
    assert(d.blocks[1].k === 'math' && d.blocks[1].work && d.blocks[1].latex === 'x^{2}-5x+6=0', `worked out under it: ${JSON.stringify(d.blocks[1])}`);
    const at = await p.evaluate(() => document.querySelector('.app').dataset.at);
    assert(at === 'stage', `the stage has the room now: ${at}`);
    await key('e');
    await until(s => /x = 2|x = 3/.test(s.eq), 'solved');
    await wait(300);
    await key('y');
    await wait(300);
    d = await doc(p);
    const { lines } = d.blocks[1];
    assert(lines[0].rule === 'factor' && lines.at(-1).latex === 'x=2 \\text{ or } x=3', `the steps as on paper, down to both answers: ${JSON.stringify(lines)}`);
    assert(/lines on the page/.test(await p.evaluate(() => window.said(document.getElementById('hints')))), 'the bar says how many');
    await key('Control+Enter');
    await wait(300);
    const back = await p.evaluate(() => ({ inPage: !!document.activeElement?.closest('.page'), at: document.querySelector('.app').dataset.at }));
    assert(back.inPage && back.at === 'page', `back on the page, which has the room again: ${JSON.stringify(back)}`);
    assert(!(await p.evaluate(() => window.algebrix.slots.some(s => window.toText(s.steps[0].eq) === '7y + 3x = 20'))), 'the sample equation made way for it');
  },

  async 'one row of an aligned block: Ctrl+Enter takes it with the left side above it, without the full stop'(h) {
    const { p, assert, until, wait } = h;
    await blocks(p); await p.click('.page-sheet .pb');
    await p.keyboard.type('$'); await p.keyboard.type('$');
    await write(p, 'y=(x+1)^2');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('Enter');
    await write(p, 'x^2+2x+1.');
    await wait(200);
    let d = await doc(p);
    assert(d.blocks[0].lines.length === 1 && d.blocks[0].lines[0].latex.startsWith('='), `the next row starts at its =: ${JSON.stringify(d.blocks[0])}`);
    await p.keyboard.press('Control+Enter');
    await until(s => s.eq.startsWith('y = ') && !s.eq.includes('.') && !s.eq.includes('('), 'the row, as an equation, on the stage');
    d = await doc(p);
    assert(d.blocks[0].lines.length === 1 && d.blocks[0].latex.includes('x+1') && d.blocks[0].lines[0].latex.endsWith('.'), `the rows stay as written: ${JSON.stringify(d.blocks[0])}`);
  },

  async 'Esc on the page gives the keys back to the stage'(h) {
    const { load, p, key, until, assert, wait } = h;
    await load('2x + 3x = 10');
    await blocks(p); await p.click('.page-sheet .pb');
    await write(p, 'hi');
    await key('Escape');
    const inPage = await p.evaluate(() => !!document.activeElement?.closest('.page'));
    assert(!inPage, 'the page let go of the keys');
    await wait(500);
    const room = await p.evaluate(() => ({ at: document.querySelector('.app').dataset.at, page: document.querySelector('.pagecol').offsetWidth, stage: document.querySelector('.desk').offsetWidth }));
    assert(room.at === 'stage' && room.stage > room.page, `the stage gets the room back: ${JSON.stringify(room)}`);
    await key('a', 's');
    await until(s => s.eq === '5x = 10', 's simplifies on the stage again');
  },

  async 'maths inside words is drawn as maths: the bar, conditions, the graph'(h) {
    const { load, p, until, wait, assert } = h;
    await load('(int_(-inf)^inf e^(-x^2-y^2) dy)^(1/2)');
    await p.evaluate(() => { const a = window.algebrix; a.step.conditions.push('∫_{−∞}^{∞} e^{−x^2} dx ≥ 0', 'x ≠ 0'); a.renderAll(null); });
    await wait(300);
    const conds = await p.evaluate(() => [...document.querySelectorAll('#conds li')].map(li => li.querySelectorAll('.mlabel .mini').length));
    assert(conds.length === 2 && conds.every(n => n > 0), `each condition is drawn maths: ${conds}`);
    const raw = await p.evaluate(() => document.querySelector('#conds').textContent);
    assert(!raw.includes('_{'), `no typed code left: ${raw}`);
    await load('x^2 + 2x');
    assert(await p.evaluate(() => !!document.querySelector('#graph-list .gl-math .mini')), 'a row of the graph draws its maths');
    await load('(int_(-inf)^inf e^(-x^2-y^2) dy)^(1/2)');
    await p.evaluate(() => { const a = window.algebrix; let id = null; const v = n => { if (!n || typeof n !== 'object') return; if (!id && n.k === 'add') id = n.id; for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); }; v(a.eq); a.select(id); a.message = null; a.renderHints(); });
    const what = await p.evaluate(() => document.querySelector('#hints .what .mini') !== null);
    assert(what, 'the aimed piece in the bar is drawn maths');
  },

  async 'light mode sets the maths in Computer Modern, dark keeps STIX'(h) {
    const { p, wait, assert } = h;
    await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    await wait(100);
    const light = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--math-font'));
    assert(/Algebrix CM/.test(light), `light: ${light}`);
    const loaded = await p.evaluate(async () => { await document.fonts.load('20px "Algebrix CM"'); return document.fonts.check('20px "Algebrix CM"'); });
    assert(loaded, 'the Computer Modern face is in the app (no network needed)');
    await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    const dark = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--math-font'));
    // (the letters of \mathbb and its like come from one small font in both)
    assert(/^\s*"Algebrix Letters", "STIX Two Text"/.test(dark), `dark: ${dark}`);
  },

  async 'each work has its own document: File > New document, the title names the work, switching works switches pages, an Algebrix file brings both back'(h) {
    const { load, p, assert, wait } = h;
    await load('2x + 3 = 7');
    await p.click('.page-title'); await write(p, 'First notes'); await p.keyboard.press('Enter'); await write(p, 'one');
    await wait(400);
    const first = await p.evaluate(() => window.algebrix.workId);
    await menu(p, 'File', 'New document');
    await p.click('.page-title'); await write(p, 'Second'); await p.keyboard.press('Enter'); await write(p, 'two');
    await wait(400);
    let d = await doc(p);
    assert(d.title === 'Second' && d.blocks[0].runs[0].s === 'two', `the new document: ${JSON.stringify(d)}`);
    const names = await p.evaluate(() => JSON.parse(localStorage.getItem('algebrix.works')).list.map(w => w.name));
    assert(names.includes('First notes') && names.includes('Second'), `titles name the works: ${names}`);
    await p.evaluate(id => window.algebrix.openWork(id), first);
    await wait(300);
    d = await doc(p);
    assert(d.title === 'First notes' && d.blocks[0].runs[0].s === 'one', `back to the first: ${JSON.stringify(d)}`);
    const eq = await p.evaluate(() => window.toText(window.algebrix.eq));
    assert(eq === '2x + 3 = 7', `with its equation: ${eq}`);
    // the Algebrix file: the document and its work, opened as a new document
    const [dl] = await Promise.all([p.waitForEvent('download'), menu(p, 'File', 'Save as an Algebrix file')]);
    const file = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
    const j = JSON.parse(file);
    assert(j.algebrix === 1 && j.doc.title === 'First notes' && j.work.slots.length === 1, `the file: ${file.slice(0, 200)}`);
    await p.setInputFiles('.page-file', { name: 'First notes.algebrix', mimeType: 'application/json', buffer: Buffer.from(file) });
    await wait(500);
    const now = await p.evaluate(() => ({ id: window.algebrix.workId, eq: window.toText(window.algebrix.eq), n: JSON.parse(localStorage.getItem('algebrix.works')).list.length }));
    d = await doc(p);
    assert(now.id !== first && now.eq === '2x + 3 = 7' && now.n === 3 && d.title === 'First notes', `opened as a third document with its work: ${JSON.stringify(now)} ${d.title}`);
  },

  async 'references: @ lists the maths, numbers what it names, draws (1) and Theorem 1, follows renumbering, \\eqref out; Enter twice leaves a line of maths'(h) {
    const { load, p, assert, wait } = h;
    await load('2x + 3 = 7');
    await blocks(p); await p.click('.page-sheet .pb');
    await p.keyboard.type('$'); await p.keyboard.type('$'); await write(p, 'a=1');
    await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
    let d = await doc(p);
    assert(d.blocks.length === 2 && d.blocks[0].k === 'math' && !d.blocks[0].lines.length && d.blocks[1].k === 'p', `Enter twice: out of the maths, the = line gone: ${JSON.stringify(d.blocks)}`);
    await write(p, 'By ');
    await p.keyboard.type('@');
    await wait(150);
    const rows = await p.evaluate(() => [...document.querySelectorAll('.page-pop .ref-item')].map(r => r.textContent));
    assert(rows.length === 1 && /gets a number/.test(rows[0]), `the picker lists the line: ${rows}`);
    await p.keyboard.press('Enter');
    await write(p, 'done.');
    await wait(400);
    d = await doc(p);
    assert(d.blocks[0].num && d.blocks[0].label === 'eq1', `picking it numbers and labels it: ${JSON.stringify(d.blocks[0])}`);
    assert(d.blocks[1].runs.some(r => r.t === 'ref' && r.to === 'eq1'), `a reference in the text: ${JSON.stringify(d.blocks[1].runs)}`);
    let shown = await p.evaluate(() => [document.querySelector('.pb.math').dataset.num, document.querySelector('.pref').textContent]);
    assert(shown[0] === '(1)' && shown[1] === '(1)', `drawn as (1) on both: ${shown}`);
    // a numbered line before it: the reference follows, now (2)
    await p.click('.page-sheet .pb.math .pm-line');
    await p.keyboard.press('Home');
    await p.evaluate(() => { const pg = window.algebrix.pagePort.page; pg.doc.blocks.unshift({ id: 'z0', k: 'math', latex: 'b=2', lines: [], num: true, label: 'eq9' }); pg.render(); });
    shown = await p.evaluate(() => document.querySelector('.pref').textContent);
    assert(shown === '(2)', `renumbered: ${shown}`);
    // the number can't go while something refers to it
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\begin{equation}\\label{eq1}\n  a=1\n\\end{equation}') && tex.includes('By \\eqref{eq1} done.'), `LaTeX: ${tex}`);
    // a theorem is referred to by name; typing narrows the list
    await p.evaluate(() => { const pg = window.algebrix.pagePort.page; pg.doc.blocks.push({ id: 't1', k: 'box', kind: 'theorem', title: 'Clairaut', box: 't1' }, { id: 't2', k: 'p', runs: [{ t: 'text', s: 'Mixed partials agree.' }], box: 't1' }, { id: 'q', k: 'p', runs: [] }); pg.render(); pg.focusBlock(pg.doc.blocks.length - 1, 'start'); });
    await p.keyboard.type('@'); await write(p, 'thm');
    await wait(150);
    const narrowed = await p.evaluate(() => [...document.querySelectorAll('.page-pop .ref-item')].map(r => r.textContent));
    assert(narrowed.length === 1 && /Theorem 1/.test(narrowed[0]), `narrowed to the theorem: ${narrowed}`);
    await p.keyboard.press('Enter');
    await wait(300);
    shown = await p.evaluate(() => [...document.querySelectorAll('.pref')].map(r => r.textContent));
    assert(shown[1] === 'Theorem 1', `drawn by name: ${shown}`);
    const tex2 = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex2.includes('\\begin{theorem}[Clairaut]\\label{thm1}') && tex2.includes('Theorem~\\ref{thm1}'), `LaTeX: ${tex2}`);
  },

  async 'links: Ctrl+K on words asks in the toolbar, Enter makes the link; a pasted address over words links them'(h) {
    const { load, p, assert, wait } = h;
    await load('2x + 3 = 7');
    await blocks(p); await p.click('.page-sheet .pb');
    await write(p, 'see the notes');
    await p.keyboard.down('Shift'); for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowLeft'); await p.keyboard.up('Shift');
    await p.keyboard.press('Control+k');
    await wait(150);
    const asking = await p.evaluate(() => document.activeElement?.classList.contains('link-in'));
    assert(asking, 'the toolbar asks for the link');
    await write(p, 'example.com/notes');
    await p.keyboard.press('Enter');
    await wait(400);
    const d = await doc(p);
    const r = d.blocks[0].runs;
    assert(r.length === 2 && r[0].s === 'see the ' && r[1].s === 'notes' && r[1].href === 'https://example.com/notes', `linked: ${JSON.stringify(r)}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('see the \\href{https://example.com/notes}{notes}') && tex.includes('\\usepackage{hyperref}'), `LaTeX: ${tex}`);
  },

  async 'figures: a picture becomes Figure 1 with a caption, sized by its corner, referred to with @, and goes out in a .zip with main.tex'(h) {
    const { load, p, assert, wait } = h;
    await load('2x + 3 = 7');
    await blocks(p); await p.click('.page-sheet .pb');
    await write(p, 'Look:');
    // a 2x2 PNG
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
    await p.setInputFiles('.page-pics', { name: 'My Plot.png', mimeType: 'image/png', buffer: png });
    await wait(500);
    await write(p, 'The slices');
    await p.keyboard.press('Enter');
    await write(p, 'As ');
    await p.keyboard.type('@'); await write(p, 'fig'); await p.keyboard.press('Enter');
    await wait(400);
    let d = await doc(p);
    const f = d.blocks.find(b => b.k === 'img');
    assert(f && f.file === 'my-plot.png' && f.src.startsWith('data:image/png') && f.caption[0].s === 'The slices' && f.label === 'fig1', `the figure: ${JSON.stringify({ ...f, src: f?.src.slice(0, 30) })}`);
    const look = await p.evaluate(() => [document.querySelector('.pcap').dataset.head, document.querySelector('.pref').textContent]);
    assert(look[0] === 'Figure 1' && look[1] === 'Figure 1', `drawn: ${look}`);
    // drag its corner to half the line
    const g = await p.evaluate(() => { const fig = document.querySelector('.pb.img'); fig.querySelector('.pimg-grip').style.opacity = 1; const r = fig.getBoundingClientRect(), k = fig.querySelector('.pimg-grip').getBoundingClientRect(); return { mid: r.left + r.width / 2, w: r.width, x: k.left + 5, y: k.top + 5 }; });
    await p.mouse.move(g.x, g.y); await p.mouse.down(); await p.mouse.move(g.mid + g.w * 0.25, g.y, { steps: 5 }); await p.mouse.up();
    await wait(400);
    d = await doc(p);
    assert(d.blocks.find(b => b.k === 'img').w === 0.5, `sized to 50%: ${d.blocks.find(b => b.k === 'img').w}`);
    const [dl] = await Promise.all([p.waitForEvent('download'), menu(p, 'File', 'Download for Overleaf')]);
    const buf = await (await import('node:fs/promises')).readFile(await dl.path());
    const s = buf.toString('latin1');
    assert(s.startsWith('PK') && s.includes('main.tex') && s.includes('my-plot.png') && s.includes('\\includegraphics[width=0.5\\textwidth]{my-plot.png}') && s.includes('As Figure~\\ref{fig1}'), `the zip: ${s.slice(0, 300)}`);
  },

  async 'which steps the paper shows: y keeps every step; Steps gives All, Key (no tidying) or Final line; Hide line takes one out; LaTeX follows'(h) {
    const { p, until, assert, key, wait } = h;
    await blocks(p); await p.click('.page-sheet .pb');
    await p.keyboard.type('$'); await p.keyboard.type('$');
    await write(p, '2x+3=7');
    await p.keyboard.press('Control+Enter');
    await until(s => s.eq === '2x + 3 = 7' && s.mode === 'solve', 'on the stage');
    await p.evaluate(() => { const a = window.algebrix; let id = null; const v = n => { if (!n || typeof n !== 'object') return; if (!id && n.k === 'num' && n.v === 3) id = n.id; for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); }; v(a.eq); a.select(id); });
    await key('m');
    await until(s => s.eq === '2x = 7 − 3', 'moved');
    await key('s');
    await until(s => s.eq === '2x = 4', 'simplified');
    await key('y');
    await wait(300);
    let b = (await doc(p)).blocks[0];
    assert(b.lines.length === 2 && !b.lines[0].minor && b.lines[1].minor, `every step kept, the simplify marked as tidying: ${JSON.stringify(b.lines)}`);
    await p.keyboard.press('Control+Enter');
    await wait(300);
    // on the first kept line: Steps ▾ and Hide line
    await p.click('.pb.math .pl:nth-child(2) .pm-line');
    await wait(150);
    let bar = await p.evaluate(() => document.querySelector('.page-tools').textContent);
    assert(/All steps/.test(bar) && /Hide line/.test(bar), `the toolbar offers the steps: ${bar}`);
    await p.click('.page-tools button[data-k="hide"]');
    await wait(200);
    b = (await doc(p)).blocks[0];
    let tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(b.lines[0].hide && !/&=7-3/.test(tex) && tex.includes('2x &=4'), `the line is off the paper, the next has its left side back: ${tex}`);
    const faint = await p.evaluate(() => document.querySelector('.pb.math .pl:nth-child(2)').classList.contains('off'));
    assert(faint, 'still on the page, faint');
    await p.click('.page-tools button[data-k="hide"]');
    await wait(150);
    await p.click('.page-tools button[data-k="steps"]');
    await wait(150);
    await p.click('.page-pop button:has-text("Final line")');
    await wait(200);
    tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(!/7-3/.test(tex) && /2x &=4\n/.test(tex), `final line only, no move name: ${tex}`);
  },
  async 'a book\'s maths opens drawn: matrices, cases, \\mathbb, {\\bf x}, \\iint; what it can\'t draw stays as its LaTeX'(h) {
    const { p, assert, wait } = h;
    const tex = String.raw`\documentclass{amsart}
\begin{document}
\[
  A=\begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix}
\]
\[
  f(x)=\begin{cases} x^2 & x\ge 0 \\ -x & x<0 \end{cases}
\]
\[
  \iint_D {\bf F}\cdot d\mathbf{S}=\left\|\mathbf{v}\right\|, \quad x\in\mathbb{R}, \quad \{1,2\}
\]
\[
  \det A\not=0, \qquad \bar{x}\not\in\emptyset, \; \max(a,b)
\]
\[
  \text{see \ref{x}}
\]
\end{document}`;
    await p.setInputFiles('.page-file', { name: 'book.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) });
    await wait(600);
    await blocks(p); await wait(300);
    const seen = await p.evaluate(() => [...document.querySelectorAll('.pb.math')].map(b => ({
      raw: !!b.querySelector('.mf-raw'), matrix: b.querySelectorAll('.mq-matrix').length,
      cases: b.querySelectorAll('.mq-mx-cases').length, text: b.textContent })));
    assert(seen.length === 5, `five lines of maths: ${JSON.stringify(seen)}`);
    assert(!seen[0].raw && seen[0].matrix === 1, `the matrix is drawn: ${JSON.stringify(seen[0])}`);
    assert(!seen[1].raw && seen[1].cases === 1, `the cases are drawn: ${JSON.stringify(seen[1])}`);
    assert(!seen[3].raw && !seen[3].text.includes('¬'), `\\not= is ≠: ${seen[3].text}`);
    assert(!seen[2].raw && seen[2].text.includes('ℝ'), `\\mathbb R, bold, \\iint and the norm are drawn: ${JSON.stringify(seen[2])}`);
    assert(seen[4].raw && seen[4].text.includes('\\ref{x}'), `what it can't draw is kept as LaTeX: ${JSON.stringify(seen[4])}`);
    // read back out of the editor as the book wrote it: \det upright, \not= not ¬=, \bar not \overline, \emptyset, the spaces
    const back = await p.evaluate(() => { const pg = window.algebrix.pagePort.page; const b = document.querySelectorAll('.pb.math')[3]; return [...pg.fields].find(([el]) => b.contains(el))[1].latex(); });
    assert(back === '\\det A\\not=0,\\qquad\\bar{x}\\not\\in\\emptyset,\\; \\max(a,b)', `as written: ${back}`);
    const out = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(/\\begin\{bmatrix\}1&2\\\\3&4\\end\{bmatrix\}/.test(out.replace(/\s/g, '')), `the matrix goes back out as written: ${out}`);
    assert(out.includes('\\mathbb{R}') && out.includes('\\{') && out.includes('\\text{see \\ref{x}}'), `\\mathbb, braces and the kept LaTeX go back out: ${out}`);
  },
  async 'a matrix and cases by keys: Insert gives one cell, & the next (a new column after the last), Enter a row, Backspace takes an empty row away, Enter on an empty last row leaves'(h) {
    const { p, assert, wait } = h;
    const maths = async () => (await doc(p)).blocks.filter(b => b.k === 'math').map(b => b.latex);
    await blocks(p); await p.click('.page-sheet .pb');
    await menu(p, 'Insert', 'Matrix');
    await write(p, '1&2');
    await p.keyboard.press('Enter');
    await write(p, '3&4&5');
    await wait(150);
    assert((await maths())[0] === '\\begin{bmatrix}1&2&\\\\3&4&5\\end{bmatrix}', `two rows, the third column added: ${await maths()}`);
    await p.keyboard.press('Enter');
    await p.keyboard.press('Backspace');
    await wait(150);
    assert((await maths())[0] === '\\begin{bmatrix}1&2&\\\\3&4&5\\end{bmatrix}', `the empty row is gone: ${await maths()}`);
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    await write(p, '=B');
    await wait(150);
    assert((await maths())[0] === '\\begin{bmatrix}1&2&\\\\3&4&5\\end{bmatrix}=B', `Enter on the empty row left the matrix: ${await maths()}`);
    await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
    await write(p, 'so');
    await menu(p, 'Insert', 'Cases');
    await write(p, '1&x>0');
    await p.keyboard.press('Enter');
    await write(p, '0&x<0');
    await wait(150);
    assert((await maths())[1] === '\\begin{cases}1&x>0\\\\0&x<0\\end{cases}', `the cases: ${await maths()}`);
    const drawn = await p.evaluate(() => [...document.querySelectorAll('.mq-matrix')].map(m => m.querySelectorAll('.mq-mx-cell').length));
    assert(drawn.join() === '6,4', `both drawn as grids: ${drawn}`);
  },
  async 'the paper: click the title and write the title, author and date; words, $ maths in the sentence, → out of it, Backspace takes the formula whole, Enter a new paragraph'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    // the faint Title on an empty paper, where the title goes
    const ph = await p.locator('.tx-ph').first().boundingBox();
    await p.mouse.click(ph.x + ph.width / 2, ph.y + ph.height / 2);
    await write(p, 'On Mixed Partials');
    await key('Enter');
    // m, s and d are moves on the stage; here they are letters
    await write(p, 'Ada Lovelace');
    await key('Enter');
    await write(p, 'May 2026');
    await key('Enter');
    await write(p, 'Let ');
    await p.keyboard.type('$');
    await write(p, 'f(x,y)');
    await key('ArrowRight');
    await write(p, ' be smooth.');
    let d = await doc(p);
    assert(d.title === 'On Mixed Partials' && d.author === 'Ada Lovelace' && d.date === 'May 2026', `the heads: ${JSON.stringify(d)}`);
    assert(JSON.stringify(d.blocks[0].runs) === JSON.stringify([{ t: 'text', s: 'Let ' }, { t: 'math', latex: 'f(x,y)' }, { t: 'text', s: ' be smooth.' }]), `words and a formula (plain brackets): ${JSON.stringify(d.blocks[0].runs)}`);
    const words = await p.evaluate(() => [...document.querySelectorAll('.tx-pages .tx-t')].map(e => e.textContent).join(' '));
    assert(words.includes('On Mixed Partials') && words.includes('be smooth.') && !(await p.locator('.tx-ph').count()), `the paper sets it: ${words}`);
    assert(await p.evaluate(() => document.querySelectorAll('.tx-pages .tx-m').length) === 1, 'the formula is set as maths');
    // the caret: before the space after the formula, then Backspace takes the formula whole
    for (let i = 0; i < ' be smooth.'.length; i++) await key('ArrowLeft');
    await key('Backspace');
    d = await doc(p);
    assert(JSON.stringify(d.blocks[0].runs) === JSON.stringify([{ t: 'text', s: 'Let  be smooth.' }]), `the formula went whole: ${JSON.stringify(d.blocks[0].runs)}`);
    await p.keyboard.press('Control+z'); await wait(200);
    d = await doc(p);
    assert(d.blocks[0].runs.length === 3, `Ctrl+Z brings it back: ${JSON.stringify(d.blocks[0].runs)}`);
    await key('End', 'Enter');
    await write(p, 'Second.');
    d = await doc(p);
    assert(d.blocks.length === 2 && d.blocks[1].runs[0].s === 'Second.', `Enter starts a paragraph: ${JSON.stringify(d.blocks)}`);
    const caret = await p.locator('.tx-caret').boundingBox(), pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    assert(caret && caret.x > pg.x + pg.width * 0.15 && caret.y > pg.y + pg.height * 0.2 && caret.y < pg.y + pg.height / 2, `the caret is on the paper: ${JSON.stringify(caret)}`);
  },

  async 'the paper: a formula clicked opens over its own place; ← at the end of words walks into it; Esc leaves; class and size from Format'(h) {
    const { load, p, key, assert, wait, steady } = h;
    await load('2x + 3 = 7');
    await p.evaluate(() => { const pg = window.algebrix.pagePort.page; pg.doc.title = 'Notes'; pg.doc.blocks = [{ id: 'a', k: 'p', runs: [{ t: 'text', s: 'Take ' }, { t: 'math', latex: 'x^{2}' }, { t: 'text', s: ' here.' }] }]; pg.render(); });
    const m = await steady(p.locator('.tx-pages .tx-m').first());
    // clicked at its right end: the caret goes there (a click puts the caret at the nearest place).
    // Not 1px in: the browser floors the point to whole pixels, and with GitHub's font hinting that
    // landed in the middle of the 2, as near the x's edge as the 2's
    await p.mouse.click(m.x + m.width - 0.25, m.y + m.height * 0.7);
    await wait(400);
    // written in place: the caret is inside the set formula, which is tinted; no box over it
    const c = await p.locator('.tx-pages #tx-caret, .tx-pages #tx-caret-e').boundingBox(), at = await p.locator('.tx-pages .tx-m').first().boundingBox();
    assert(c && c.x >= at.x - 1 && c.x <= at.x + at.width + 1 && !(await p.locator('.tx-field').count()), `the caret opens inside the formula: ${JSON.stringify({ c, at })}`);
    assert(await p.locator('.tx-pages .tx-m.tx-writing').count() === 1, 'the formula is tinted while it is written');
    await write(p, '+1');
    let d = await doc(p);
    assert(d.blocks[0].runs[1].latex === 'x^2+1', `writes into it live: ${JSON.stringify(d.blocks[0].runs)} (clicked ${JSON.stringify({ x: m.x + m.width - 1, y: m.y + m.height * 0.7 })} on ${JSON.stringify(m)}; caret ${JSON.stringify(c)})`);
    await key('Escape');
    assert(await p.evaluate(() => !document.querySelector('.tx-paper.tx-maths') && document.activeElement?.classList.contains('tx-input')), 'Esc leaves the formula, the caret stays on the paper');
    await key('ArrowRight', 'ArrowLeft', 'ArrowLeft');
    assert(await p.evaluate(() => !!document.querySelector('.tx-paper.tx-maths')), '← walks into the formula beside the caret');
    await key('Escape');
    // a second Esc gives the keys back to the stage
    await key('Escape');
    assert(await p.evaluate(() => !document.activeElement?.closest('.page')), 'Esc on the paper lets go of the keys');
    await menu(p, 'Format', 'AMS article');
    await wait(200);
    const title = await p.evaluate(() => [...document.querySelectorAll('.tx-pages .tx-t')].map(e => e.textContent).join(' '));
    assert(title.includes('NOTES'), `amsart sets the title in capitals: ${title}`);
    await menu(p, 'Format', '12pt');
    d = await doc(p);
    assert(d.paper.cls === 'amsart' && d.paper.pt === 12, `the class and size are the document's: ${JSON.stringify(d.paper)}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.startsWith('\\documentclass[12pt]{amsart}'), `and go out: ${tex.slice(0, 60)}`);
  },

  async 'the paper follows the theme: dark is the app\'s own surface and ink, light is black on white'(h) {
    const { p, assert } = h;
    const look = () => p.evaluate(() => { const s = getComputedStyle(document.querySelector('.tx-pages > .tx-page')); return [s.backgroundColor, s.color, getComputedStyle(document.querySelector('.desk')).backgroundColor]; });
    await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    const [bg, ink, desk] = await look();
    assert(bg === desk && ink !== 'rgb(0, 0, 0)', `dark paper: ${bg} ${ink} (stage ${desk})`);
    await p.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
    const [lbg, link] = await look();
    assert(lbg === 'rgb(255, 255, 255)' && link === 'rgb(0, 0, 0)', `light paper: ${lbg} ${link}`);
  },
  async 'the paper: # and a space a section, - a list (Enter twice leaves it), $$ a line of maths, Enter under it writes on'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, '# Intro');
    await key('Enter');
    await write(p, '- one');
    await key('Enter');
    await write(p, 'two');
    await key('Enter', 'Enter');
    await write(p, '$$a^2+b^2=c^2');
    await key('Enter');
    await write(p, 'so.');
    const d = await doc(p);
    const shape = d.blocks.map(b => `${b.k}${b.list ? ':' + b.list : ''}`).join(' ');
    assert(shape === 'h p:ul p:ul math p', `a section, a list, a line of maths and words: ${shape}`);
    assert(d.blocks[0].text === 'Intro' && d.blocks[3].latex === 'a^2+b^2=c^2' && d.blocks[4].runs[0].s === 'so.', JSON.stringify(d.blocks));
    const set = await p.evaluate(() => [...document.querySelectorAll('.tx-pages .tx-t')].map(e => e.textContent));
    const bullets = await p.evaluate(() => [...document.querySelectorAll('.tx-pages .tx-m')].filter(e => /^[•∙]/.test(e.querySelector('.katex-html')?.textContent ?? '')).length);
    assert(set.includes('Intro') && bullets === 2, `the paper sets the section and its two bullets: ${set}, ${bullets}`);
  },

  async 'the paper: ` switches to maths and back; the formula is written in its own drawing (tinted, accent caret); ^ in an integral\'s upper bound is a power; \\frac and / make fractions; pasted LaTeX goes in whole'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const flat = async () => (await doc(p)).blocks.at(-1).runs.map(r => (r.t === 'text' ? r.s : `$${r.latex}$`)).join('');
    const maths = () => p.evaluate(() => document.querySelector('.tx-paper').classList.contains('tx-maths'));
    await write(p, 'Let f be ');
    assert(await flat() === 'Let f be ', `words stay words, whatever they look like: ${await flat()}`);
    await write(p, '`');
    assert(await maths(), 'the backtick switches to maths');
    assert(await p.locator('.tx-pages .tx-writing').count() >= 1 && await p.locator('.tx-pages #tx-caret, .tx-pages #tx-caret-e').count() === 1, 'the formula is marked and its caret is inside the set maths (no box over it)');
    assert(!(await p.locator('.tx-field').count()), 'no MathQuill box on the paper');
    await write(p, '\\int_0^x^2');
    await key('ArrowRight', 'ArrowRight');
    await write(p, 't\\,dt=1/2');
    await key('ArrowRight');
    await write(p, '`');
    assert(!(await maths()), 'the backtick switches back to words');
    await write(p, ' for all ');
    assert(await flat() === 'Let f be $\\int_0^{x^2}t\\,dt=\\frac{1}{2}$ for all ', `the upper bound has a power, the fraction is set: ${await flat()}`);
    // the caret walks into the formula and Backspace edits it inside
    for (let i = 0; i < ' for all '.length; i++) await key('ArrowLeft');
    await key('ArrowLeft');
    assert(await maths(), '← from the words walks into the formula');
    await key('Backspace', 'Backspace');
    assert((await flat()).includes('=\\frac{1}{}$'), `Backspace works inside the fraction: ${await flat()}`);
    await write(p, '3');
    await key('Escape');
    assert(!(await maths()) && (await flat()).includes('\\frac{1}{3}'), `Esc leaves the formula: ${await flat()}`);
    // \frac by name, and a pasted formula from a book goes in as its tree
    await key('End');
    await write(p, '`\\frac a');
    await key('Tab');
    await write(p, 'b');
    await key('Tab', 'ArrowRight');
    assert((await flat()).includes('$\\frac{a}{b}$'), `\\frac opens with the caret on top: ${await flat()}`);
    await key('End');
    await write(p, ' and `');
    await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', '\\iint_D \\left(\\frac{\\partial Q}{\\partial x}-\\frac{\\partial P}{\\partial y}\\right)dA'); document.querySelector('.tx-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    await wait(150);
    assert((await flat()).includes('$\\iint_D\\left( \\frac{\\partial Q}{\\partial x}-\\frac{\\partial P}{\\partial y} \\right)dA$'), `pasted LaTeX goes in whole: ${await flat()}`);
    const bad = await p.locator('.tx-pages .katex-error, .tx-pages .tx-bad').count();
    assert(!bad, 'everything is drawn');
  },

  async 'the paper: the toolbar says Words or Maths; in maths a word shows its menu just above the formula (R, int, inf), ←→ choose, Tab or any key takes the first, a number picks, Esc keeps the letters; Ctrl+Z undoes a key inside the formula; the maths buttons put in pieces; your \\newcommand words are offered'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    await p.evaluate(() => { const pg = window.algebrix.pagePort.page; pg.doc.preamble = '\\documentclass{article}\n\\title{}\n\\newcommand{\\RR}{\\mathbb{R}}\n'; });
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const flat = async () => (await doc(p)).blocks.at(-1).runs.map(r => (r.t === 'text' ? r.s : `$${r.latex}$`)).join('');
    const mode = () => p.evaluate(() => document.querySelector('.page-tools .mode')?.textContent);
    const chips = () => p.evaluate(() => { const m = document.querySelector('.tx-sugs'); return m && !m.hidden ? [...m.querySelectorAll('button')].map(c => c.title) : []; });
    assert(await mode() === 'Words', `the toolbar says Words: ${await mode()}`);
    await write(p, '`');
    assert(await mode() === 'Maths' && await p.locator('.page-tools button[data-mk]').count() >= 8, 'Maths, with the maths buttons');
    await write(p, 'f\\colon D\\to R');
    assert(!(await chips()).length, 'typed on at speed, no menu flickers up');
    await wait(450);
    assert((await chips()).length === 4 && (await chips())[1].startsWith('the reals'), `a pause on R offers the reals: ${await chips()}`);
    const menu = await p.evaluate(() => { const m = document.querySelector('.tx-sugs').getBoundingClientRect(), f = [...document.querySelectorAll('.tx-writing')].map(e => e.getBoundingClientRect()); return { bottom: m.bottom, top: Math.min(...f.map(r => r.top)) }; });
    assert(menu.bottom <= menu.top + 1, `the menu sits just above the formula, not on it: ${JSON.stringify(menu)}`);
    await key('ArrowRight'); await key('Tab');
    assert((await flat()).endsWith('$f\\colon D\\to\\mathbb{R}$'), `→ then Tab picks ℝ: ${await flat()}`);
    await write(p, '+1');
    await p.keyboard.press('Control+z');
    assert((await flat()).endsWith('$f\\colon D\\to\\mathbb{R}+$') && await mode() === 'Maths', `Ctrl+Z takes back one key and stays in the formula: ${await flat()}`);
    await p.keyboard.press('Control+y');
    assert((await flat()).endsWith('$f\\colon D\\to\\mathbb{R}+1$'), `Ctrl+Y puts it back: ${await flat()}`);
    await key('Backspace'); await key('Backspace');
    await write(p, ',x\\in ');
    await write(p, 'inf');
    await wait(450);
    assert((await chips())[0].startsWith('infinity'), `inf offers ∞ first: ${await chips()}`);
    await key('ArrowRight');
    const lit = () => p.evaluate(() => [...document.querySelectorAll('.tx-sugs button')].findIndex(b => b.classList.contains('on')));
    assert(await lit() === 1, `→ moves to the next choice: ${await lit()}`);
    await key('ArrowLeft');
    assert(await lit() === 0, `← back: ${await lit()}`);
    await write(p, '+');
    assert((await flat()).includes('\\infty+'), `any other key takes the first: ${await flat()}`);
    await key('Backspace');
    await write(p, 'in');
    await wait(450);
    await key('Escape');
    assert(!(await chips()).length && (await flat()).includes('in$'), `Esc keeps the letters: ${await flat()}`);
    await write(p, '+');
    assert((await flat()).includes('in+$'), `and they stay letters: ${await flat()}`);
    await write(p, 'sum');
    assert((await chips()).length === 2, `sum is Σ at once, its other form on the menu: ${await chips()}`);
    await write(p, 'n=1 N');
    await key('ArrowRight');
    assert((await flat()).includes('\\sum_{n=1}^N'), `Tab takes the sum with its limits: ${await flat()}`);
    await write(p, 'RR');
    assert((await flat()).includes('\\sum_{n=1}^N\\mathbb{R}'), `your own \\RR puts in what it stands for: ${await flat()}`);
    await p.click('.page-tools button[data-mk="\\\\sqrt{}"]'); await wait(100);
    await write(p, '2');
    await key('ArrowRight');
    assert((await flat()).includes('\\sqrt{2}'), `the √ button puts in a root to fill: ${await flat()}`);
    await write(p, '`');
    assert(await mode() === 'Words', 'back in words');
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\RR'), 'the macro goes back out as \\RR');
  },

  async 'the paper writes maths as Desmos does: ( grows with what it holds and ) steps out; a click puts the caret there; Shift+arrows select, ( wraps and ⌫ takes the selection'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const flat = async () => (await doc(p)).blocks.at(-1).runs.map(r => (r.t === 'text' ? r.s : `$${r.latex}$`)).join('');
    await write(p, 'So `f(x)=2(x+1');
    assert(await p.locator('.tx-writing .tx-ghost').count() === 1, 'the ) not typed yet waits, faint');
    await write(p, ')+(1/2');
    await key('ArrowRight');
    await key('ArrowRight');
    assert((await flat()).endsWith('$f(x)=2(x+1)+\\left( \\frac{1}{2} \\right)$'), `short brackets stay plain, a fraction makes them grow: ${await flat()}`);
    // a click on the x inside the brackets: the caret goes right after it
    const xs = await p.evaluate(() => [...document.querySelectorAll('.tx-writing .mord')].filter(e => e.textContent === 'x' && !e.children.length).map(e => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return [r.right - 1, r.top + r.height / 2]; }));
    await p.mouse.click(xs[1][0], xs[1][1]); await wait(100);
    await write(p, 'y');
    assert((await flat()).includes('2(xy+1)'), `the click put the caret after the x: ${await flat()}`);
    await key('Backspace');
    await key('End');
    for (let i = 0; i < 2; i++) await p.keyboard.press('Shift+ArrowLeft');
    await wait(80);
    assert(await p.locator('.tx-sel > div').count() === 1, 'the selection is drawn');
    await key('Backspace');
    assert((await flat()).endsWith('$f(x)=2(x+1)$'), `⌫ takes what is selected: ${await flat()}`);
    for (let i = 0; i < 2; i++) await p.keyboard.press('Shift+ArrowLeft');
    await write(p, '(');
    assert((await flat()).endsWith('$f(x)=(2(x+1))$'), `( wraps the selection: ${await flat()}`);
    await p.keyboard.press('Control+z');
    assert((await flat()).endsWith('$f(x)=2(x+1)$'), `and Ctrl+Z unwraps it: ${await flat()}`);
    await key('Escape');
  },

  async 'the paper types maths as it reads: pi and sqrt are maths at once (←→ other forms, ⌫ the letters), sinx is sin x, <= is ≤, a digit never picks, \\frac{a}{b} and \\text{…} type as LaTeX, & and Enter fill a matrix; Ctrl+B with nothing selected switches bold for what comes next'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const live = () => p.evaluate(() => window.algebrix.pagePort.page.paper.writing?.e.latex ?? null);
    const out = async () => { for (let i = 0; i < 3 && await p.evaluate(() => !!window.algebrix.pagePort.page.paper.writing); i++) await key('Escape'); };
    const fresh = async () => { await out(); await key('Enter'); await write(p, '`'); };
    await write(p, '`pi');
    assert(await live() === '\\pi', `pi is π the moment the i is typed: ${await live()}`);
    await key('ArrowRight');
    assert(await live() === '\\Pi', `→ swaps in its other form: ${await live()}`);
    await key('Backspace');
    assert(await live() === 'pi', `⌫ gives the letters back: ${await live()}`);
    await write(p, 'n ');
    assert(await live() === 'pin', `and they stay letters: ${await live()}`);
    await fresh();
    await write(p, 'sqrtx^2+1');
    assert(await live() === '\\sqrt{x^2+1}', `sqrt opens a root at once: ${await live()}`);
    await fresh();
    await write(p, 'S=sum_i=1 n (x_i-xbar)^2');
    assert(await live() === 'S=\\sum_{i=1}^n(x_i-\\bar{x})^2', `xbar is x̄, and no index: ${await live()}`);
    await key('Backspace');
    for (const [said, want] of [['|bold u+bold v|^2', '|\\mathbf{u}+\\mathbf{v}|^2'], ['u dot v', 'u\\cdot v'], ['uvec+yddot+1', '\\vec{u}+\\ddot{y}+1'], ['muhat bb R^n', '\\hat{\\mu}\\mathbb{R}^n'], ['x bar y', 'x\\bar{y}'], ['int_C F dot dr', '\\int_CF\\cdot dr'], ['int_C F . dr', '\\int_CF\\cdot dr'], ['int_C_1 u ds', '\\int_{C_1}u\\,ds'], ['int delta x dx', '\\int\\delta x\\,dx'], ['\\mathbf{x+y}', '\\mathbf{x+y}']]) {
      await fresh();
      await write(p, said);
      assert(await live() === want, `${said}: ${await live()} (meant ${want})`);
    }
    await fresh();
    await write(p, 'sinx+sin2x<=1, x->0, a!=b');
    assert(await live() === '\\sin x+\\sin2x\\le1,x\\to0,a\\ne b', `sin x, a digit is maths, <= -> != are signs: ${await live()}`);
    await fresh();
    await write(p, '\\frac{a}{b}+\\mathbb{R}+\\text{ if x}');
    assert(await live() === '\\frac{a}{b}+\\mathbb{R}+\\text{ if x}', `LaTeX typed by hand fills the slots: ${await live()}`);
    await fresh();
    await write(p, 'matrix');
    await key('Tab');
    await write(p, 'a&b');
    await key('Enter');
    await write(p, 'c&d');
    assert((await live()).replace(/ /g, '') === '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}', `& and Enter fill the matrix: ${await live()}`);
    assert(!(await p.locator('.tx-pages .katex-error').count()), 'and it draws');
    await out(); await key('Enter');
    await write(p, 'plain ');
    await p.keyboard.press('Control+b'); await write(p, 'bold');
    await p.keyboard.press('Control+b'); await write(p, ' back');
    const runs = await p.evaluate(() => window.algebrix.pagePort.page.doc.blocks.at(-1).runs.map(r => (r.b ? 'B:' : '') + r.s));
    assert(JSON.stringify(runs) === '["plain ","B:bold"," back"]', `Ctrl+B switches bold on and off for what is typed next: ${JSON.stringify(runs)}`);
  },

  async 'the paper moves: words after a formula being written slide to their new place, and what is typed in the formula rises into place (SMOOTH), with each key under 16 ms'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'Let be smooth on a region bounded by a simple closed curve, and suppose the flux is zero.');
    await key('Home');
    for (let i = 0; i < 4; i++) await key('ArrowRight');
    await write(p, '`');
    const got = await p.evaluate(async () => {
      const inp = document.querySelector('.tx-input'), ms = [];
      let slides = 0, rises = 0;
      for (const c of 'f^2+g') {
        const t0 = performance.now();
        inp.value = c; inp.dispatchEvent(new Event('input'));
        ms.push(performance.now() - t0);
        for (const a of document.getAnimations()) { const el = a.effect?.target; if (el?.classList?.contains('tx-t')) slides++; else if (el?.closest?.('.tx-writing')) rises++; }
        await new Promise(r => setTimeout(r, 50));
      }
      return { ms, slides, rises, easing: document.getAnimations()[0]?.effect?.getTiming().easing ?? 'cubic-bezier(0.3, 0.6, 0.2, 1)' };
    });
    assert(got.slides > 0, `the words after it slide: ${JSON.stringify(got)}`);
    assert(got.rises > 0, `the typed piece rises: ${JSON.stringify(got)}`);
    assert(Math.max(...got.ms) < 16, `each key stays quick: ${got.ms.map(x => x.toFixed(1))}`);
    await key('Escape');
  },

  async 'the paper selects like a word processor: Shift+arrows, double-click a word, drag; Ctrl+B keeps the selection, Backspace takes it, Ctrl+Z puts it back, paste over it'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const flat = async () => (await doc(p)).blocks.at(-1).runs.map(r => (r.t === 'text' ? (r.b ? `**${r.s}**` : r.s) : `$${r.latex}$`)).join('');
    await write(p, 'Let f be smooth and so it holds');
    for (let i = 0; i < 5; i++) await key('Shift+ArrowLeft');
    assert(await p.locator('.tx-sel > div').count() === 1, 'the selection is drawn');
    await key('Control+b');
    assert((await flat()).endsWith('it **holds**'), `bold over the selection: ${await flat()}`);
    await key('Backspace');
    assert((await flat()).endsWith('so it '), `Backspace takes the selection, not a letter: ${await flat()}`);
    await key('Control+z'); await wait(200);
    assert((await flat()).endsWith('it **holds**'), `Ctrl+Z puts it back: ${await flat()}`);
    const w = await p.locator('.tx-pages .tx-t', { hasText: 'smooth' }).first().boundingBox();
    await p.mouse.dblclick(w.x + w.width / 2, w.y + w.height / 2); await wait(100);
    await write(p, 'round');
    assert((await flat()).includes('be round and'), `double-click a word and type over it: ${await flat()}`);
    const a = await p.locator('.tx-pages .tx-t', { hasText: 'Let' }).first().boundingBox();
    const z = await p.locator('.tx-pages .tx-t', { hasText: 'round' }).first().boundingBox();
    await p.mouse.move(a.x + 1, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(z.x + z.width, z.y + z.height / 2, { steps: 5 }); await p.mouse.up();
    await p.evaluate(() => { const ta = document.querySelector('.tx-input'); const dt = new DataTransfer(); dt.setData('text/plain', 'Then $\\int_0^1 x\\,dx$ is half'); ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    await wait(100);
    assert((await flat()).startsWith('Then $\\int_0^1 x\\,dx$ is half and'), `paste over a dragged selection, its $…$ as maths: ${await flat()}`);
    await key('Control+a', 'Delete');
    assert((await doc(p)).blocks.every(b => !b.runs?.length), 'Ctrl+A and Delete empty the body');
  },

  async 'the paper moves as a word processor: Ctrl+← → by words (a formula is one), Ctrl+⌫ and Ctrl+Delete take one, Ctrl+Home and End, Page Down a screen'(h) {
    const { p, key, assert, wait } = h;
    const para = (n) => `Paragraph ${n} says that the sum of two even numbers is even, whatever they are, and that is all.`;
    const tex = `\\documentclass{article}\n\\begin{document}\nLet $x^2$ be well-known here.\n\n${Array.from({ length: 90 }, (_, n) => para(n + 2)).join('\n\n')}\n\\end{document}`;
    await p.setInputFiles('.page-file', { name: 'words.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) });
    await p.waitForFunction(() => document.querySelectorAll('.tx-pages > .tx-page').length > 2, null, { timeout: 10000 });
    await wait(300);
    const w = await p.locator('.tx-pages .tx-t', { hasText: 'Let' }).first().boundingBox();
    await p.mouse.click(w.x + 1, w.y + w.height / 2); await wait(100);
    const first = async () => (await doc(p)).blocks[0].runs.map(r => (r.t === 'text' ? r.s : `$${r.latex}$`)).join('');
    const at = () => p.evaluate(() => { const { page } = window.algebrix.pagePort, q = page.paper.pos; return page.doc.blocks.findIndex(b => b.id === q.id); });
    const caretIn = () => p.evaluate(() => { const c = document.querySelector('.tx-pages .tx-caret, .tx-caret').getBoundingClientRect(), v = document.querySelector('.page-scroll').getBoundingClientRect(); return c.height > 0 && c.top >= v.top && c.bottom <= v.bottom; });
    await key('Control+Home', 'Control+ArrowRight', 'Control+ArrowRight', 'Control+ArrowRight');
    await write(p, 'not ');
    assert(await first() === 'Let $x^2$ be not well-known here.', `three words on, the formula one of them: ${await first()}`);
    await key('Control+Backspace'); await key('Control+Delete');
    assert(await first() === 'Let $x^2$ be -known here.', `a word back and a word on taken: ${await first()}`);
    await key('Control+z'); await key('Control+ArrowLeft', 'Control+Shift+ArrowRight', 'Backspace');
    assert(/^Let \$x\^2\$ (?:well|not well)-known here\.$/.test(await first()), `Shift takes the words along: ${await first()}`);
    await key('Control+End'); await wait(100);
    assert(await at() === 90 && await caretIn(), `Ctrl+End is the end of the paper, and in sight: ${await at()}`);
    await key('Control+Home'); await wait(100);
    assert(await at() === 0 && await caretIn(), 'Ctrl+Home its start');
    await key('PageDown'); await wait(700);
    const one = await at();
    await key('PageDown'); await wait(700);
    assert(one > 5 && await at() > one + 5 && await caretIn(), `a screen down, twice, the caret in sight: ${one}, ${await at()}`);
    await key('PageUp', 'PageUp', 'PageUp'); await wait(700);
    assert(await at() === 0 && await caretIn(), `and back up to the first line: ${await at()}`);
  },

  async 'the paper: Insert and Format menus and the toolbar act at the caret (heading, list, bold, a line of maths, maths in the line)'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'Intro words here');
    await menu(p, 'Format', 'Heading 1');
    assert((await doc(p)).blocks.at(-1).k === 'h', 'Format > Heading 1 makes it a section');
    await menu(p, 'Format', 'Normal text');
    await menu(p, 'Insert', 'Bulleted list');
    assert((await doc(p)).blocks.at(-1).list === 'ul', 'Insert > Bulleted list');
    await key('ArrowLeft');
    await p.click('.page-tools button[data-k="b"]'); await wait(100);
    assert((await doc(p)).blocks.at(-1).runs.some(r => r.b && r.s === 'here'), 'the toolbar B bolds the word the caret is inside');
    await key('ArrowRight');
    assert(await p.locator('.page-tools button[data-k="b"].on').count() === 1, 'and shows it bold');
    await menu(p, 'Insert', 'Line of maths');
    await write(p, 'x^2');
    await key('Enter');
    await write(p, 'then ');
    await menu(p, 'Insert', 'Maths in the line');
    await write(p, 'y');
    await key('Escape');
    const d = await doc(p);
    assert(d.blocks.map(b => b.k).join(' ') === 'p math p', `a line of maths, then words: ${d.blocks.map(b => b.k)}`);
    assert(d.blocks[1].latex === 'x^2' && d.blocks[2].runs.some(r => r.t === 'math' && r.latex === 'y'), JSON.stringify(d.blocks));
  },

  async 'the paper: Ctrl+Enter on a formula in a sentence works on it on the stage; the paper shows the line you are on; y keeps it'(h) {
    const { load, p, key, assert, wait, until } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'We solve `2x+3=7` for `x`.');
    await key('Home');
    for (let i = 0; i < 'We solve '.length; i++) await key('ArrowRight');
    await key('Control+Enter');
    await until(s => s.eq === '2x + 3 = 7', 'on the stage');
    let d = await doc(p);
    const para = d.blocks[0].runs.map(r => (r.t === 'text' ? r.s : `$${r.latex}$`)).join('');
    assert(para === 'We solve $2x+3=7$ for $x$.', `the sentence and its formulas: ${para}`);
    assert(d.blocks[1]?.k === 'math' && d.blocks[1].work, `worked out on a line of its own under it: ${JSON.stringify(d.blocks[1])}`);
    await p.evaluate(() => { const a = window.algebrix; let id = null; const v = n => { if (!n || typeof n !== 'object') return; if (!id && n.k === 'num' && n.v === 3) id = n.id; for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); }; v(a.eq); a.select(id); });
    await key('m');
    await until(s => s.eq === '2x = 7 − 3', 'moved 3 across');
    await wait(200);
    assert(await p.locator('.tx-pages .tx-live').count() > 0, 'the paper shows the line the stage is on');
    await key('y');
    await wait(200);
    d = await doc(p);
    assert(d.blocks[1].lines.length === 1 && d.blocks[1].lines[0].rule === 'move 3 across', `kept: ${JSON.stringify(d.blocks[1].lines)}`);
    assert(await p.locator('.tx-pages .tx-live').count() === 0, 'kept: the line is ink now');
    const set = await p.evaluate(() => [...document.querySelectorAll('.tx-pages .tx-t')].map(e => e.textContent).join(' '));
    assert(set.includes('move 3 across'), `its move beside it: ${set}`);
    await key('Control+Enter');
    await wait(300);
    assert(await p.evaluate(() => document.activeElement?.classList.contains('tx-input')), 'Ctrl+Enter on the stage: back to writing on the paper');
  },

  async 'the paper: @ opens the picker at the caret and puts in a reference (the line gets its number); Ctrl+K links the word, and words after a link are not linked'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const flat = async () => (await doc(p)).blocks.at(-1).runs.map(r => (r.t === 'text' ? (r.href ? `[${r.s}](${r.href})` : r.s) : r.t === 'ref' ? `@${r.to}` : `$${r.latex}$`)).join('');
    await write(p, 'Consider');
    await key('Enter');
    await write(p, '$$a^2+b^2=c^2');
    await key('Enter');
    await write(p, 'By @');
    assert(await p.locator('.page-pop .ref-item').count() === 1, 'the picker lists the line of maths');
    await key('Enter');
    await write(p, ' we see it. Read the docs');
    const d = await doc(p);
    assert(d.blocks[1].num && d.blocks[1].label, `the line is numbered and labelled: ${JSON.stringify(d.blocks[1])}`);
    assert((await flat()).startsWith(`By @${d.blocks[1].label} we see it.`), `the reference is in the sentence: ${await flat()}`);
    const set = await p.evaluate(() => [...document.querySelectorAll('.tx-pages .tx-t')].map(e => e.textContent).join(' '));
    assert(set.includes('(1)') && set.includes('By (1)'), `the number is set at the line and in the sentence: ${set}`);
    await key('Control+k');
    await p.keyboard.type('example.com');
    await key('Enter');
    await write(p, ' now');
    assert((await flat()).endsWith('Read the [docs](https://example.com) now'), `the word is linked, the words after it are not: ${await flat()}`);
    assert(await p.locator('.tx-pages a[href="https://example.com"]').count() === 1, 'the link is on the paper');
    await write(p, ' @');
    await key('Escape');
    assert((await flat()).endsWith('now '), `Esc leaves the picker and puts nothing in: ${await flat()}`);
  },

  async 'the paper: x̄, ℝ, Δx and xᵢ go to the stage as LaTeX has them, are worked on there, and come back as the same LaTeX'(h) {
    const { load, p, key, hold, assert, wait, until } = h;
    await load('2x + 3 = 7');
    const tex = String.raw`\documentclass{article}
\begin{document}
The mean is $\bar{x}=\frac{1}{n}\sum_{i=1}^{n}x_i$, and the distances from it add up to
\[ S=\sum_{i=1}^{n}(x_i-\bar{x}) \]
while $\frac{\Delta y}{\Delta x}=\hat{\theta}\ell$ on $\mathbb{R}$.

The work is $W=\int_a^b\mathbf{F}(\mathbf{r}(t))\cdot\mathbf{r}'(t)\,dt$ along $\mathbf{r}(t)=x(t)\mathbf{i}+y(t)\mathbf{j}$.
\end{document}`;
    await p.setInputFiles('.page-file', { name: 'mean.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) });
    await wait(700);
    const at = async i => { const b = await p.evaluate(i => { const r = document.querySelectorAll('.tx-pages .tx-m .katex-html')[i].getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, i); await p.mouse.click(b.x, b.y); await wait(200); };
    const out = () => p.evaluate(() => window.algebrix.pagePort.page.latex());
    await at(1); await key('Control+Enter');
    await until(s => s.eq === 'S = Σ_{i=1}^{n} (x_i − x̄)', 'the sum, each letter itself');
    await wait(300);
    // the bar of x̄ and the i of x_i are drawn, not typed out
    const drawn = await p.evaluate(() => [...document.querySelectorAll('#stage .g')].map(g => g.textContent).join(''));
    assert(!/bar|_|\\/.test(drawn) && drawn.includes('x'), `drawn as maths: ${drawn}`);
    await hold('c', 's');
    await until(s => s.eq === 'S = Σ_{i=1}^{n} x_i − Σ_{i=1}^{n} x̄', 'split');
    await key('y');
    await hold('c', 'k');
    await until(s => s.eq === 'S = Σ_{i=1}^{n} x_i − nx̄', 'n equal terms');
    await key('y'); await wait(200);
    let t = await out();
    assert(t.includes('&=\\sum_{i=1}^{n}x_{i}-n\\bar{x} && \\text{$n$ equal terms}') || t.includes('&=\\sum_{i=1}^{n}x_{i}-n\\bar{x} && \\text{n equal terms}'), `the lines, in LaTeX: ${t}`);
    // the formula in the sentence: solved for Δy, letters by letters
    await key('Control+Enter'); await wait(200);
    const last = await p.locator('.tx-pages .tx-m .katex-html').count() - 1;
    await at(last - 3); await key('Control+Enter');
    await until(s => s.eq === 'Δy/Δx = θ̂ℓ', 'a change is one letter');
    await key('e'); await wait(150); await key('ArrowRight', 'Enter');
    await until(s => /^Δ[xy] = /.test(s.eq), 'solved for a change');
    t = await out();
    assert(t.includes('$\\frac{\\Delta y}{\\Delta x}=\\hat{\\theta}\\ell$ on $\\mathbb{R}$'), `the sentence is as it was: ${t}`);
    // bold is a letter of its own, with its dot, and x(t) is x at the time t
    await key('Control+Enter'); await wait(200); await at(await p.locator('.tx-pages .tx-m .katex-html').count() - 2); await key('Control+Enter');
    await until(s => s.eq === 'W = ∫_{a}^{b} 𝐅(𝐫(t))·𝐫′(t) dt', 'the work');
    await key('Control+Enter'); await wait(200); await at(await p.locator('.tx-pages .tx-m .katex-html').count() - 2); await key('Control+Enter');
    await until(s => s.eq === '𝐫(t) = x(t)𝐢 + y(t)𝐣', 'the path');
    assert(await p.evaluate(() => document.fonts.check('20px "Algebrix Letters"', '𝐫')), 'in the font that has it');
  },

  async 'the paper: vectors are checked as vectors: a line that forgets the dot product is marked until it is written in; e on the stage leaves the parallelogram law'(h) {
    const { load, p, key, assert, wait, until } = h;
    await load('|𝐮 + 𝐯|^2 + |𝐮 - 𝐯|^2');
    await key('e');
    await until(s => s.eq === '2·|𝐮|^2 + 2·|𝐯|^2', 'each square opened, the dot products gone');
    await p.setInputFiles('.page-file', { name: 'u.tex', mimeType: 'text/x-tex', buffer: Buffer.from(String.raw`\documentclass{article}
\begin{document}
The square of a sum opens as
\begin{align*}
|\mathbf{u}+\mathbf{v}|^2 &= (\mathbf{u}+\mathbf{v})\cdot(\mathbf{u}+\mathbf{v}) \\ &= |\mathbf{u}|^2+|\mathbf{v}|^2
\end{align*}
\end{document}`) });
    await wait(700);
    const b = await p.evaluate(() => { const r = [...document.querySelectorAll('.tx-pages .tx-m .katex-html')].at(-1).getBoundingClientRect(); return { x: r.right - 2, y: r.y + r.height / 2 }; });
    await p.mouse.click(b.x, b.y); await key('End'); await wait(900);
    const marks = () => p.evaluate(() => [...document.querySelectorAll('.tx-chk')].map(e => `${e.dataset.row}${e.classList.contains('off') ? '!' : ''}:${e.textContent}`));
    let m = await marks();
    // (no letter is a number here, so none is named)
    assert(JSON.stringify(m) === JSON.stringify(['0:✓', '1!:not equal']), `the forgotten 2𝐮·𝐯: ${JSON.stringify(m)}`);
    await write(p, '+2\\mathbf{u}\\cdot\\mathbf{v}'); await wait(900);
    m = await marks();
    assert(JSON.stringify(m) === JSON.stringify(['0:✓', '1:✓']), `written in: ${JSON.stringify(m)}`);
  },

  async 'what the page says is in hand on the stage: ; writes the line with the givens and puts them in, each is ticked, and y writes the whole derivation'(h) {
    const { load, p, key, assert, wait, until } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'Given `x+y=7` and `xy=10`, show `z=1`, find `x^2+y^2` ');
    await key('ArrowLeft', 'ArrowLeft', 'Control+Enter');
    await until(s => s.eq === 'x^2 + y^2', 'on the stage');
    await wait(200);
    const given = () => p.evaluate(() => [...document.querySelectorAll('#givens .given')].map(b => `${window.said(b)}${b.classList.contains('live') ? ' live' : ''}${b.classList.contains('used') ? ' used' : ''}`));
    assert((await given()).length === 2 && !(await given()).some(t => / live| used/.test(t)), `two givens (z = 1 is asked, not given), not written here yet: ${await given()}`);
    await key(';', '1');
    await until(s => s.eq === '(x + y)^2 − 2xy', 'written with them');
    assert((await given()).every(t => t.endsWith('live used')), `both are in the line now: ${await given()}`);
    await p.click('#givens .given');
    await until(s => s.eq === '7^2 − 2xy', 'a click puts it in');
    await key(';', 'ArrowDown', 'Enter');
    await until(s => s.eq === '7^2 − 2·10', 'and the other by keys');
    await key('s', 'y');
    await wait(300);
    const lines = (await doc(p)).blocks[1].lines.map(l => l.latex.replace(/\s/g, ''));
    assert(lines.length === 4 && lines.every(l => l.startsWith('=')) && lines[3] === '=29', `the whole way there, each = the last: ${JSON.stringify(lines)}`);
    // undone, the ticks go back
    await key('u', 'u', 'u', 'u');
    await until(s => s.eq === 'x^2 + y^2', 'undone');
    assert(!(await given()).some(t => t.includes('used')), `nothing used: ${await given()}`);
  },

  async 'an integral over C on the page: the field, the path and how far it goes come from the sentence, y writes the work, and a new end plays it again'(h) {
    const { load, p, key, assert, wait, until } = h;
    await load('2x + 3 = 7');
    const tex = String.raw`\documentclass{article}
\begin{document}
Evaluate $\int_C \mathbf{F}\cdot d\mathbf{r}$, where $\mathbf{F}(x,y)=\langle -y,x\rangle$ and $C$ is the curve $\mathbf{r}(t)=\langle \cos t, 2\sin t\rangle$, $0\le t\le 2\pi$.
\end{document}`;
    await p.setInputFiles('.page-file', { name: 'line.tex', mimeType: 'text/x-tex', buffer: Buffer.from(tex) }); await wait(900);
    const into = async (i, at) => { const f = await h.steady(p.locator('.tx-pages .tx-m').nth(i)); await p.mouse.click(f.x + f.width * at, f.y + f.height * 0.6); await wait(300); };
    await into(0, 0.5); await key('Control+Enter'); await until(s => s.eq === '∫_C 𝐅·d𝐫', 'on the stage as it is written');
    const given = () => p.evaluate(() => [...document.querySelectorAll('#givens .given')].map(b => b.classList.contains('used')));
    assert((await given()).length === 3, `the field, the path and how far: ${await given()}`);
    await key('c'); await wait(250); await key('p'); await until(s => s.eq === '∫_{0}^{2π} ⟨−2 sin(t), cos(t)⟩·d/dt(⟨cos(t), 2 sin(t)⟩) dt', 'the path put in');
    assert((await given()).every(Boolean), 'each is ticked');
    await key('c'); await wait(250); await key('d'); await until(s => s.eq === '∫_{0}^{2π} ⟨−2 sin(t), cos(t)⟩·⟨−sin(t), 2 cos(t)⟩ dt', 'the velocity');
    await key('s'); await until(s => s.eq === '∫_{0}^{2π} (2 sin(t)^2 + 2 cos(t)^2) dt', 'the dot product'); await key('e'); await until(s => s.eq === '4π', 'worked out', 9000);
    await key('y'); await wait(600);
    const rows = async () => (await doc(p)).blocks.find(b => b.k === 'math').lines.map(l => l.latex.replace(/\s/g, ''));
    assert((await rows()).length > 3 && (await rows()).at(-1) === '=4\\pi', `on the page: ${JSON.stringify(await rows())}`);
    // 2π becomes 2, in the sentence
    await into(5, 0.97); await key('End', 'Backspace'); await until(s => s.eq === '4', 'the work follows', 9000);
    assert((await rows()).at(-1) === '=4', `and so does the page: ${JSON.stringify(await rows())}`);
  },

  async 'a given changed on the page plays the work again: the stage, the lines kept, and the way before in the tree; Ctrl+Z puts it back'(h) {
    const { load, p, key, assert, wait, until } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'Given `x+y=7` and `xy=10`, find `x^2+y^2` ');
    await key('ArrowLeft', 'ArrowLeft', 'Control+Enter');
    await until(s => s.eq === 'x^2 + y^2', 'on the stage');
    for (const eq of ['(x + y)^2 − 2xy', '7^2 − 2xy', '7^2 − 2·10']) { await key(';', '1'); await until(s => s.eq === eq, eq); }
    await key('s'); await until(s => s.eq === '29', 'simplified');
    await key('y'); await wait(500);
    const lines = async () => (await doc(p)).blocks[1].lines.map(l => l.latex.replace(/\s/g, ''));
    const lit = () => p.evaluate(() => (window.algebrix.slot.alts ?? []).length);
    // 10 becomes 12, typed into the sentence
    const f = await h.steady(p.locator('.tx-pages .tx-m').nth(1));
    await p.mouse.click(f.x + f.width * 0.9, f.y + f.height * 0.6);
    await wait(300);
    await key('End', 'Backspace'); await p.keyboard.type('2');
    await until(s => s.eq === '25', 'the work follows');
    assert((await lines()).join(' ') === '=\\left(x+y\\right)^{2}-2xy =7^{2}-2xy =7^{2}-2\\cdot12 =25', `the lines kept say what they say now: ${JSON.stringify(await lines())}`);
    assert(await lit() === 1, 'the way with xy = 10 is a branch of the tree');
    // it plays once: nothing goes on changing by itself
    const ids = () => p.evaluate(() => window.algebrix.slot.steps.map(s => s.id).join());
    const a = await ids(); await wait(700);
    assert(a === await ids(), 'played once');
    await wait(500);
    await key('Escape', 'Control+z');
    await until(s => s.eq === '29', 'and back');
    assert((await lines())[3] === '=29' && await lit() === 0, `the page and the tree too: ${JSON.stringify(await lines())}`);
  },

  async 'the paper: a derivation clicked is picked whole; the toolbar folds its steps (Final line), numbers it, and Ctrl+Enter goes to its work; Esc lets it go'(h) {
    const { load, p, key, assert, wait, until } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'We solve `2x+3=7` now.');
    for (let i = 0; i < 5; i++) await key('ArrowLeft');
    await key('Control+Enter');
    await until(s => s.eq === '2x + 3 = 7', 'on the stage');
    await p.evaluate(() => { const a = window.algebrix; let id = null; const v = n => { if (!n || typeof n !== 'object') return; if (!id && n.k === 'num' && n.v === 3) id = n.id; for (const x of Object.values(n)) if (Array.isArray(x)) x.forEach(v); else if (x && typeof x === 'object' && x.k) v(x); }; v(a.eq); a.select(id); });
    await key('m'); await until(s => s.eq === '2x = 7 − 3', 'moved');
    await key('y', 's'); await until(s => s.eq === '2x = 4', 'simplified');
    await key('y', 'Control+Enter');
    await wait(300);
    const id = (await doc(p)).blocks.find(b => b.k === 'math').id;
    const m = await p.locator(`.tx-pages .tx-m[data-id="${id}"]`).first().boundingBox();
    await p.mouse.click(m.x + m.width / 2, m.y + m.height / 2);
    await wait(200);
    assert(await p.locator('.tx-pick:not([hidden])').count() === 1, 'the derivation is outlined');
    await p.click('.page-tools button[data-k="steps"]'); await wait(150);
    await p.click('.page-pop button:has-text("Final line")'); await wait(200);
    let b = (await doc(p)).blocks.find(x => x.id === id);
    assert(b.show === 'final', 'Final line from the toolbar');
    await p.click('.page-tools button[data-k="num"]'); await wait(150);
    b = (await doc(p)).blocks.find(x => x.id === id);
    const set = await p.evaluate(() => [...document.querySelectorAll('.tx-pages .tx-t')].map(e => e.textContent).join(' '));
    assert(b.num && set.includes('(1)'), `numbered, and the number is set: ${set}`);
    await key('Escape');
    assert(await p.locator('.tx-pick:not([hidden])').count() === 0, 'Esc lets it go');
    await p.mouse.click(m.x + m.width / 2, m.y + m.height / 2); await wait(200);
    await key('Control+Enter');
    await until(s => s.eq === '2x = 4', 'Ctrl+Enter on the picked derivation: its work on the stage');
  },
  async 'the paper: a piece of a LaTeX paper pasted at the caret is typeset (its macros, a theorem, a diagram, an aligned display), not left as code'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'Before ');
    const tex = String.raw`\newcommand{\Hom}{\operatorname{Hom}}
\section{Maps}
Let $f\colon A\to B$ and \emph{suppose} $\Hom(A,B)\neq 0$.
\begin{theorem}[Key]
The square commutes:
\[\begin{tikzcd} A \arrow[r, "f"] \arrow[d] & B \arrow[d] \\ C \arrow[r, "g"'] & D \end{tikzcd}\]
\end{theorem}
\begin{align*} (a+b)^2 &= a^2+2ab+b^2 \\ &\geq 0 \end{align*}`;
    await p.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t); document.querySelector('.tx-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, tex);
    await wait(400);
    const d = await doc(p);
    const ks = d.blocks.map(b => b.k).join(' ');
    assert(d.blocks.some(b => b.k === 'h' && JSON.stringify(b).includes('Maps')), `the section is a heading: ${ks}`);
    assert(d.blocks.some(b => b.k === 'box' && b.kind === 'theorem' && b.title === 'Key'), `the theorem is a box with its title: ${ks}`);
    const all = JSON.stringify(d.blocks);
    assert(all.includes('\\\\operatorname{Hom}') && !all.includes('\\\\Hom'), 'the macro is drawn as what it means');
    assert(all.includes('\\\\begin{tikzcd}') && await p.locator('.tx-pages .tx-path').count() >= 4, 'the tikz-cd square stays tikz-cd and is drawn with its arrows');
    assert(!all.includes('newcommand') && !all.includes('\\\\section'), 'no LaTeX left as words');
    assert(d.blocks.some(b => b.k === 'math' && b.lines?.length === 1), `the align is one display with its second line: ${ks}`);
    await wait(200);
    assert(await p.locator('.tx-pages .katex-error').count() === 0, 'nothing fails to draw');
    assert(await p.evaluate(() => [...document.querySelectorAll('.tx-pages .katex [style*="color"]')].every(e => !/#cc0000|rgb\(204, 0, 0\)/.test(e.getAttribute('style')))), 'no command drawn red');
    assert(JSON.stringify(d.blocks).includes('Before'), 'the words before the caret stay');
  },
  async 'the paper reads maths as it is written: x in X, sums, subscripts that end, \\frac12, x^2/2, n!/k!, \\vec drawn with its arrow, \\begin{pmatrix}, a \\command kept on leaving'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const last = async () => (await doc(p)).blocks.at(-1).runs.filter(r => r.t === 'math').at(-1)?.latex;
    const cases = [['x in X', 'x\\in X'], ['Delta u', '\\Delta u'], ['sum_i a_i', '\\sum_ia_i'], ['x_1,...,x_n', 'x_1,\\dots,x_n'],
      ['a_n+a_12', 'a_n+a_{12}'], ['\\frac12', '\\frac{1}{2}'], ['e^{-x^2/2}', 'e^{-\\frac{x^2}{2}}'], ['n!/k!', '\\frac{n!}{k!}'],
      ['partial f/partial x', '\\frac{\\partial f}{\\partial x}'], ['inf_x', '\\inf_x'], ['\\begin{pmatrix}1&2\\end{pmatrix}', '\\begin{pmatrix}1 & 2\\end{pmatrix}'],
      ['\\langle u\\rangle', '\\langle u\\rangle'], ['x|->y', 'x\\mapsto y']];
    for (const [keys, want] of cases) {
      await write(p, ' `' + keys + '$');
      await wait(60);
      assert(await last() === want, `${keys} is ${want}: ${await last()}`);
    }
    await write(p, ' `\\vec v$');
    await wait(200);
    const arrow = await p.evaluate(() => { const s = [...document.querySelectorAll('.tx-pages .katex svg')].at(-1); const r = s?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, fixed: getComputedStyle(s.parentElement).position } : null; });
    assert(arrow && arrow.x > 100 && arrow.fixed !== 'fixed', `the arrow of \\vec sits over its letter: ${JSON.stringify(arrow)}`);
  },
  async 'the paper: a derivation written row by row (Shift+Enter or \\\\, ↑↓ between rows, ⌫ an empty row) is checked by the engine row by row: a tick, or the values that show a slip'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const rows = async () => { const b = (await doc(p)).blocks.filter(b => b.k === 'math').at(-1); return b ? [b.latex, ...b.lines.map(l => l.latex)] : []; };
    const marks = () => p.evaluate(() => [...document.querySelectorAll('.tx-chk')].map(e => `${e.dataset.row}${e.classList.contains('off') ? '!' : ''}:${e.textContent}`));
    await write(p, '``2x+3=7');
    await key('Shift+Enter');
    await write(p, '2x=4\\\\x=5');
    await wait(50);
    let r = await rows();
    assert(JSON.stringify(r) === JSON.stringify(['2x+3=7', '2x=4', 'x=5']), `three rows, by Shift+Enter and \\\\: ${JSON.stringify(r)}`);
    await wait(900);
    let m = await marks();
    assert(m.includes('1:✓') && m.some(x => x.startsWith('2!:') && x.includes('x = 2')), `2x = 4 follows; x = 5 doesn't, and x = 2 shows it: ${JSON.stringify(m)}`);
    // up to the row above, a row put in and taken out again, then down to the slip and mended
    await key('ArrowUp'); await key('End');
    await write(p, '+0');
    await key('Shift+Enter'); await key('Backspace');
    r = await rows();
    assert(JSON.stringify(r) === JSON.stringify(['2x+3=7', '2x=4+0', 'x=5']), `↑ writes in the row above; an empty row goes on ⌫: ${JSON.stringify(r)}`);
    await key('ArrowDown'); await key('End'); await key('Backspace');
    await write(p, '2');
    await wait(900);
    m = await marks();
    assert((await rows())[2] === 'x=2' && m.includes('1:✓') && m.includes('2:✓'), `mended, both rows follow: ${JSON.stringify(m)} ${JSON.stringify(await rows())}`);
    // a chain under an expression: each = checked against the side before it (Enter writes on under the line)
    await key('Enter');
    await wait(100);
    await write(p, '``(a+b)^2\\\\=a^2+2ab+b^2\\\\=a^2+b^2');
    await wait(900);
    m = await marks();
    assert(m.includes("1:✓") && m.some(x => x.startsWith("2!:not equal")), `a chain: ${JSON.stringify(m)} ${JSON.stringify((await doc(p)).blocks.map(b => b.latex ?? b.runs))}`);
    await key('Enter');
    await wait(100);
    // a row clicked opens that row
    const row2 = p.locator('.tx-m[data-run="2"]').last();
    await row2.click();
    await wait(150);
    const on = await p.evaluate(() => document.querySelector('.tx-writing')?.dataset.run);
    assert(on === '2', `a click on a row writes that row: ${on}`);
    // ⌫ at a row's start joins it to the row above
    await key('Home');
    await key('Backspace');
    r = await rows();
    assert(JSON.stringify(r) === JSON.stringify(['(a+b)^2', '=a^2+2ab+b^2=a^2+b^2']), `joined: ${JSON.stringify(r)}`);
    await key('Enter');
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('2x+3 &=7 \\\\\n  2x &=4+0 \\\\\n  x &=2') && tex.includes('(a+b)^2 & \\\\\n  &=a^2+2ab+b^2=a^2+b^2'), `rows go out as they were written: ${tex}`);
    assert(!tex.includes('✓') && !tex.includes('not equal'), 'the marks are not the paper');
  },
  async 'the paper writes commutative diagrams: \\begin{tikzcd}, Alt+arrows draw an arrow, its label next, ↑↓ its look, Tab the label’s side, arrows move between objects, a click opens an object; tikz-cd comes out'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    const alt = async (...ks) => { await p.keyboard.down('Alt'); for (const k of ks) { await p.keyboard.press(k); await wait(40); } await p.keyboard.up('Alt'); await wait(60); };
    const cd = async () => (await doc(p)).blocks.filter(b => b.k === 'math').map(b => b.latex).at(-1) ?? '';
    await write(p, '``\\begin{tikzcd}');
    await wait(100);
    assert((await cd()).startsWith('\\begin{tikzcd}'), `the line of maths is a diagram: ${await cd()}`);
    await write(p, 'A'); await alt('ArrowRight'); await write(p, 'f');
    assert(!(await p.locator('.tx-sugs').isHidden()) && (await p.locator('.tx-sugs').innerText()).includes('another arrow'), 'the arrow’s looks show above it');
    await key('Escape', 'ArrowRight'); await write(p, 'B');
    await alt('ArrowDown'); await write(p, 'h'); await key('ArrowDown');
    await key('Escape', 'ArrowLeft', 'ArrowLeft');
    await alt('ArrowDown'); await write(p, 'g'); await key('Tab', 'Escape');
    await key('ArrowDown'); await write(p, 'C'); await alt('ArrowRight'); await write(p, 'k'); await key('Escape', 'ArrowRight'); await write(p, 'D');
    // an arrow drawn and taken back (its tip back on its own cell): gone
    await alt('ArrowUp', 'ArrowDown');
    await key('Escape');
    await wait(200);
    const got = (await cd()).replace(/\s+/g, ' ');
    assert(got === '\\begin{tikzcd} A \\arrow[r, "f"] \\arrow[d, "g"\'] & B \\arrow[d, "h", hook] \\\\ C \\arrow[r, "k"] & D \\end{tikzcd}', `the square as tikz-cd: ${got}`);
    assert(await p.locator('.tx-pages .tx-path').count() >= 5, 'its arrows are drawn');
    // a click on B: written there; typing changes it
    const B = p.locator('.tx-pages .tx-m[data-cell="1"]');
    const bb = await B.boundingBox();
    await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await wait(150);
    await key('End'); await write(p, "'");
    await key('Escape');
    await wait(150);
    assert((await cd()).includes("& B' \\arrow[d"), `the object clicked is written: ${await cd()}`);
    // dragged from A to D while it is written: an arrow between them, its label typed next
    const A = await p.locator('.tx-pages .tx-m[data-cell="0"]').boundingBox();
    await p.mouse.click(A.x + A.width / 2, A.y + A.height / 2); await wait(150);
    const A2 = await p.locator('.tx-pages .tx-m[data-cell="0"]').boundingBox(), D = await p.locator('.tx-pages .tx-m[data-cell="3"]').boundingBox();
    await p.mouse.move(A2.x + A2.width / 2, A2.y + A2.height / 2); await p.mouse.down();
    await p.mouse.move(D.x + D.width / 2, D.y + D.height / 2, { steps: 10 }); await p.mouse.up();
    await write(p, 'u'); await key('Escape', 'Escape');
    await wait(150);
    assert((await cd()).includes('\\arrow[dr, "u"]'), `a drag draws the arrow: ${await cd()}`);
    const tex = await p.evaluate(() => window.algebrix.pagePort.page.latex());
    assert(tex.includes('\\usepackage{tikz-cd}') && tex.includes('\\begin{tikzcd}'), 'the export loads tikz-cd and writes the diagram');
  },
  async 'the paper: Ctrl+U underlines what is typed next (and a selection); a pasted \footnote is a mark in the line and its words at the foot of the page'(h) {
    const { load, p, key, assert, wait } = h;
    await load('2x + 3 = 7');
    const pg = await p.locator('.tx-pages > .tx-page').first().boundingBox();
    await p.mouse.click(pg.x + pg.width / 2, pg.y + pg.height * 0.6);
    await wait(300);
    await write(p, 'We write ');
    await key('Control+u');
    await write(p, 'every step');
    await key('Control+u');
    await write(p, ' here.');
    const runs = (await doc(p)).blocks.at(-1).runs;
    assert(runs.some(r => r.u && r.s === 'every step') && runs.some(r => !r.u && r.s.includes('here')), `Ctrl+U on and off: ${JSON.stringify(runs)}`);
    assert(await p.evaluate(() => window.algebrix.pagePort.page.paper.pages[0].draws.some(d => d.k === 'rule')), 'the underline is drawn');
    assert((await p.evaluate(() => window.algebrix.pagePort.page.latex())).includes('\\underline{every step}'), 'and goes out as \\underline');
    await p.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t); document.querySelector('.tx-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, ' See the proof.\\footnote{Which uses $x^2\\ge 0$.}');
    await wait(300);
    const pageDraws = await p.evaluate(() => window.algebrix.pagePort.page.paper.pages[0].draws.map(d => ({ k: d.k, s: d.s, y: d.y, atom: d.atom })));
    const mark = pageDraws.find(d => d.atom && d.s === '1'), words = pageDraws.find(d => d.s === 'Which');
    assert(mark && words && words.y > mark.y + 300, `the mark in the line, the words at the foot: ${JSON.stringify([mark, words])}`);
    assert((await p.evaluate(() => window.algebrix.pagePort.page.latex())).includes('\\footnote{Which uses $x^2\\ge 0$.}'), 'the footnote goes out as it came in');
  },
  async 'an Overleaf book: its project .zip opens with its pictures and page size, a long book sets in the background and keys stay quick; a whole .tex pasted on a blank page becomes that document'(h) {
    const { load, p, assert, wait } = h;
    await load('2x + 3 = 7');
    // (polls the page: what until() does for the stage)
    const until = async (f, what, ms = 90000) => { const t = Date.now(); while (!(await f())) { if (Date.now() - t > ms) throw new Error(`timed out: ${what}`); await wait(100); } };
    const { execFileSync } = await import('child_process');
    const { mkdtempSync, writeFileSync, readFileSync, mkdirSync } = await import('fs');
    const { tmpdir } = await import('os');
    const { join } = await import('path');
    const d = mkdtempSync(join(tmpdir(), 'ovbook-'));
    mkdirSync(join(d, 'book'));
    const sec = n => `\\section{Part ${n}}\n\\begin{center}\n\\textbf{Preview}\n\\end{center}\nWords about $x_${n}^2+y^2=r^2$ and $\\int_0^${n} t\\,dt$ and $\\RR^${n}$ go here, with more words to fill the line.\n\\begin{defn}[$n$-space ${n}]\n{\\em $\\RR^n$ is it; i.e.,\n\\[\n\\RR^n=\\{(x_1,\\ldots,x_n)\\}.\n\\]}\n\\end{defn}\n\\begin{enumerate}\n\\alph{enumii}\n\\item $-1\\in\\ZZ$.\n\\end{enumerate}\n`;
    const tex = `\\documentclass[12pt]{amsart}\n\\usepackage{amsmath, graphicx}\n\\textwidth 6.5 in \\oddsidemargin 0 in \\evensidemargin 0 in\n\\newcommand{\\RR}{{\\mathbb R}}\n\\newcommand{\\ZZ}{{\\mathbb Z}}\n\\newtheorem{defn}{Definition}[section]\n\\begin{document}\n\\title[Short]{A Long Book}\n\\author{A. Writer}\n\\email{a@b.c}\n\\address{Somewhere}\n\\thanks{With thanks to the class.}\n\\maketitle\n${Array.from({ length: 60 }, (_, k) => sec(k + 1)).join('\n')}\n\\begin{figure}\n\\includegraphics[width=3in]{plot}\n\\end{figure}\nAs in \\cite{c}.\n\\begin{thebibliography}{99}\n\\bibitem[Colley 2012]{c} Susan Colley. {\\em Vector Calculus}.\n\\end{thebibliography}\n\\end{document}\n`;
    writeFileSync(join(d, 'book/main.tex'), tex);
    // a 1×1 PNG
    writeFileSync(join(d, 'book/plot.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    execFileSync('python3', ['-c', `import zipfile\nz=zipfile.ZipFile(${JSON.stringify(join(d, 'book.zip'))},'w',zipfile.ZIP_DEFLATED)\nz.write(${JSON.stringify(join(d, 'book/main.tex'))},'main.tex')\nz.write(${JSON.stringify(join(d, 'book/plot.png'))},'plot.png')\nz.close()`]);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.setInputFiles('.page-file', { name: 'book.zip', mimeType: 'application/zip', buffer: readFileSync(join(d, 'book.zip')) });
    await until(() => p.evaluate(() => window.algebrix.pagePort.page.doc.title === 'A Long Book'), 'the zip opens as its own document');
    await until(() => p.evaluate(() => !document.querySelector('.tx-busy') && document.querySelectorAll('.tx-page').length > 3), 'its pages are set');
    const got = await doc(p);
    assert(got.paper?.cls === 'amsart' && got.paper?.pt === 12, `its class and size: ${JSON.stringify({ ...got, blocks: got.blocks.length })}`);
    const img = got.blocks.find(b => b.k === 'img');
    assert(img && img.file === 'plot' && img.src.startsWith('data:image/'), `the picture came from the zip: ${JSON.stringify(img)?.slice(0, 120)}`);
    assert(got.blocks.filter(b => b.k === 'p' && b.center).length === 60, 'centred words stay centred');
    assert(got.blocks.some(b => b.list === 'bib' && b.label === 'Colley 2012'), 'the bibliography keeps its labels');
    const words = await p.evaluate(() => [...document.querySelectorAll('.tx-t')].map(e => e.textContent).join(' '));
    assert(!/enumii|\$n\$|(^|\s)\}(\s|$)/.test(words), `no LaTeX left in the words: ${words.match(/.{30}(enumii|\$n\$| \} ).{30}/)?.[0]}`);
    const all = await p.evaluate(() => window.algebrix.pagePort.page.paper.pages.flatMap(pg => pg.draws.filter(d => d.k === 'text').map(d => d.s)).join(' '));
    assert(['With', 'class.', '[Colley', 'mail', 'a@b.c'].every(w => all.includes(w)), `the thanks note, the cited label and the address are on the paper: ${['With', 'class.', '[Colley', 'mail', 'a@b.c'].filter(w => !all.includes(w))}`);
    // the text block is 6.5in wide, from 1in: the section's words reach past the default 360pt measure (.79 of the page)
    const wide = await p.evaluate(() => { const pg = document.querySelector('.page-scroll .tx-page'); const r = pg.getBoundingClientRect(); const xs = [...pg.querySelectorAll('.tx-t')].map(e => e.getBoundingClientRect().right - r.left); return Math.max(...xs) / r.width; });
    assert(wide > 0.82, `the text runs 6.5in of the 8.5in page: ${wide}`);
    // a key in the long book is drawn quickly
    await p.locator('.page-scroll .tx-page .tx-t', { hasText: 'about' }).first().click();
    const t0 = Date.now();
    await p.keyboard.type('Z');
    await until(() => p.evaluate(() => JSON.stringify(window.algebrix.pagePort.page.doc.blocks).includes('Z')), 'the key is written');
    assert(Date.now() - t0 < 1500, `a key in a 60-section book: ${Date.now() - t0} ms`);
    // a whole document pasted on a blank page becomes that document
    await menu(p, 'File', 'New document');
    await wait(300);
    await p.click('.page-scroll .tx-page');
    const small = '\\documentclass[11pt]{amsart}\n\\begin{document}\n\\title{Pasted Paper}\n\\author{B. Writer}\n\\maketitle\n\\section{Start}\nHello $x$.\n\\end{document}\n';
    await p.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t); document.querySelector('.tx-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, small);
    await until(() => p.evaluate(() => window.algebrix.pagePort.page.doc.title === 'Pasted Paper'), 'the pasted document takes the blank page');
    const pasted = await doc(p);
    assert(pasted.paper.pt === 11 && pasted.author === 'B. Writer' && pasted.blocks.some(b => b.k === 'h' && b.text === 'Start'), `as written: ${JSON.stringify(pasted).slice(0, 200)}`);
    assert(!errors.length, `no errors: ${errors.join(' | ')}`);
  },

  async 'the paper moves with the work: lines fly there and back, a step travels in its pieces, dots in the tree choose the lines'(h) {
    const { load, p, key, assert, wait, until } = h;
    const aim = t => p.evaluate(t => { const a = window.algebrix, hits = []; const go = n => { if (!n || typeof n !== 'object') return; if (n.k && n.k !== 'eq' && window.toText(n) === t) hits.push(n.id); for (const v of Object.values(n)) Array.isArray(v) ? v.forEach(go) : go(v); }; go(a.eq); a.select(hits[0]); }, t);
    const rows = () => p.evaluate(() => { const g = {}; document.querySelectorAll('.tx-pages .tx-m[data-id]').forEach(m => { const k = m.dataset.y; g[k] = (g[k] ?? '') + m.textContent.replace(/−/g, '-') + (m.matches('.tx-live') ? '*' : m.matches('.tx-here') ? '!' : ''); }); return Object.values(g).join(' ; '); });
    const dots = () => p.evaluate(() => { const by = {}; document.querySelectorAll('#tree .titem[data-id]').forEach(t => { const s = window.algebrix.slot.steps.findIndex(x => x.id === t.dataset.id); by[s] = t.querySelector('.tink')?.className.slice(5) ?? '-'; }); return Object.values(by).join(' '); });
    const clean = () => p.evaluate(() => document.querySelectorAll('.flying, .tx-gone, .stage.awaits').length + [...document.querySelectorAll('.tx-pages .tx-m')].filter(m => m.style.visibility === 'hidden').length);
    await load('3x + 6 = 2x + 11');
    await aim('2x');
    await key('m');
    await until(s => s.eq === '3x + 6 − 2x = 11', 'across');
    await key('y');
    assert(await p.locator('.flying').count() === 2, 'both lines are on their way');
    await wait(900);
    assert(await clean() === 0, 'landed: nothing left behind, every line seen');
    assert(await rows() === '3x+6=2x+11 ; 3x+6-2x=11', `on the paper: ${await rows()}`);
    await aim('6');
    await p.keyboard.press('m');
    await p.waitForFunction(() => document.querySelector('.tx-live'));
    const going = await p.evaluate(() => [...document.querySelectorAll('.tx-live .katex-html *')].filter(e => e.getAnimations().length).length);
    assert(going >= 6, `the line under it comes in its pieces: ${going}`);
    await wait(500);
    assert(await rows() === '3x+6=2x+11 ; 3x+6-2x=11 ; 3x-2x*=11-6*', `the stage's line under them: ${await rows()}`);
    const apart = await p.evaluate(() => Math.max(...[...document.querySelectorAll('.tx-live .katex-html *')].map(e => Math.abs(parseFloat(getComputedStyle(e).left) || 0))));
    assert(apart === 0, `and every piece where TeX sets it: ${apart}`);
    await key('y');
    await key('a', 's');
    await until(s => s.eq === 'x = 5', 'solved');
    await key('y');
    await wait(700);
    assert(await dots() === 'stays on on stays', `a dot beside each line the page has: ${await dots()}`);
    // back to a step the page has: its line there is lit, not said twice; y leaves it out, and puts it back
    await key('u', 'u');
    await wait(400);
    assert(await rows() === '3x+6=2x+11 ; 3x+6-2x!=11! ; 3x-2x=11-6 ; x=5', `where the stage is: ${await rows()}`);
    await key('y');
    await wait(500);
    assert(await rows() === '3x+6=2x+11 ; 3x-2x=11-6 ; x=5' && await dots() === 'stays off on stays', `left out: ${await rows()} | ${await dots()}`);
    assert(await clean() === 0, 'nothing left behind');
    await p.locator('#tree .tink.off').click();
    await wait(500);
    assert(await rows() === '3x+6=2x+11 ; 3x+6-2x!=11! ; 3x-2x=11-6 ; x=5', `its dot puts it back: ${await rows()}`);
    // the first and the last always show
    await p.locator('#tree .tink.stays').last().click();
    await wait(200);
    assert((await rows()).endsWith('x=5'), 'the last line stays');
    // a line deleted on the page goes back where it belongs
    await p.evaluate(() => { const pg = window.algebrix.pagePort.page; pg.doc.blocks.find(b => b.work).lines.splice(1, 1); pg.save(); pg.paper.draw(); });
    await wait(300);
    assert(await dots() === 'stays on off stays', `seen in the tree: ${await dots()}`);
    await p.locator('#tree .tink.off').click();
    await wait(500);
    assert(await rows() === '3x+6=2x+11 ; 3x+6-2x!=11! ; 3x-2x=11-6 ; x=5', `in its order: ${await rows()}`);
    // and a formula of the paper flies to the stage
    await p.evaluate(() => { const pg = window.algebrix.pagePort.page; pg.doc.blocks.push({ id: 'zz', k: 'p', runs: [{ t: 'text', s: 'Then ' }, { t: 'math', latex: 'x^2=9' }] }); pg.save(); pg.paper.draw(); pg.workFromPaper('zz', 1); });
    assert(await p.locator('.flying').count() === 1 && await p.locator('.stage.awaits').count() === 1, 'on its way to the stage');
    await wait(900);
    await until(s => s.eq === 'x^2 = 9', 'there');
    assert(await clean() === 0, 'and seen');
  },

  async 'a derivation plays on the page: Alt+P on the stage, ▶ beside it, any key shows all of it, pasted ones too'(h) {
    const { p, assert, key, wait, load, until } = h;
    const now = () => p.evaluate(() => { const el = document.querySelector('.tx-paper'), rows = new Map(); el.querySelectorAll('.tx-m[data-id]').forEach(e => { const k = e.dataset.id + '|' + (e.dataset.run ?? 0); rows.set(k, (rows.get(k) ?? false) || e.style.visibility !== 'hidden'); }); return { on: el.classList.contains('playing'), seen: [...rows.values()].filter(Boolean).length, all: rows.size }; });
    const till = async (f, what) => { for (let i = 0; i < 100; i++) { const s = await now(); if (f(s)) return s; await wait(40); } assert(false, `${what}: ${JSON.stringify(await now())}`); };
    await load('3(x + 2) = 2x + 11');
    await key('e'); await until(s => s.eq === 'x = 5', 'solved', 9000);
    await key('y'); const all = (await till(s => s.all >= 4 && s.seen === s.all, 'its lines are on the page')).all;
    await wait(300);
    await key('Alt+p');
    await till(s => s.on && s.seen === 1, 'only the first line shows');
    // the page has the room meanwhile, and the stage goes through the steps with it
    const with_ = () => p.evaluate(() => `${window.toText(window.algebrix.shown)} ${document.querySelector('.app').dataset.at} ${document.querySelectorAll('.titem.seen').length}`);
    assert(await with_() === '3(x + 2) = 2x + 11 page 1', `the stage is at the start: ${await with_()}`);
    await till(s => s.on && s.seen === 2, 'the second came');
    await till(s => s.on && s.seen === 3, 'and the third');
    await key('ArrowLeft');
    await till(s => !s.on && s.seen === all, 'a key: all of it at once');
    await wait(1300);
    assert(await with_() === 'x = 5 stage 0', `and the stage is where you were: ${await with_()}`);
    // the line that is a matrix's or a vector's answer isn't written twice (once kept, once as where the stage is)
    await load('[1 2 | 5; 3 4 | 6]');
    await key('e'); await until(s => /^⟨x, y⟩ =/.test(s.eq), 'reduced', 9000);
    await key('y'); await wait(500);
    assert(await p.evaluate(() => !document.querySelector('.tx-live')), 'the kept answer is there once');
    // pasted, with the pointer
    await p.evaluate(() => window.algebrix.pagePort.fresh()); await wait(300);
    const r = await p.locator('.tx-pages > .tx-page').first().boundingBox(); await p.mouse.click(r.x + r.width / 2, r.y + 320); await write(p, 'We get');
    await p.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'So\n\\begin{align*}\n x+1&=3\\\\\n x&=3-1\\\\\n &=2\n\\end{align*}'); document.querySelector('.tx-input').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
    await till(s => s.all === 3, 'pasted'); await wait(400);
    assert(await p.locator('.tx-play').isHidden(), 'nothing beside it until it is pointed at');
    await p.locator('.tx-m[data-id]').first().hover(); await wait(150);
    await p.locator('.tx-play').click();
    await till(s => s.on && s.seen === 1, 'it starts');
    await till(s => s.on && s.seen === 3, 'every line came');
    await till(s => !s.on, 'and it is over');
  },

  async 'the title, the authors and a heading take maths, lines and edits by the keys, and the file has them'(h) {
    const { p, assert, key, wait } = h;
    const src = '\\documentclass{article}\n\\title{Real Analysis\\\\ \\large Problem Set 4}\n\\author{Ann\\thanks{With help.} \\and Bob}\n\\date{\\today}\n\\begin{document}\n\\maketitle\n\\section{Spaces}\\label{s}\nWords.\n\\subsection{A \\emph{second} one after Section~\\ref{s}}\nMore.\n\\end{document}';
    await p.evaluate(t => window.algebrix.pagePort.page.openFile(new File([t], 'a.tex')), src);
    await wait(700);
    const at = (id, end) => p.evaluate(([id, end]) => { const pg = window.algebrix.pagePort.page; pg.paper.focus({ id: pg.doc.blocks[id]?.id ?? id, run: end ? 99 : 0, at: end ? 9999 : 0 }); }, [id, end]);
    const tex = () => p.evaluate(() => window.algebrix.pagePort.page.latex());
    const has = async (what, why) => { const t = await tex(); assert(t.includes(what), `${why}: ${t}`); };
    const caret = () => p.evaluate(() => document.querySelector('.tx-caret').getBoundingClientRect().toJSON());
    // a heading: words, a formula opened with ` as in a paragraph, words after it
    await at(0, true); await write(p, ' of `L^2');
    assert(await p.locator('.tx-paper.tx-maths').count() === 1, 'the formula is being written, in the heading');
    await key('Escape'); await write(p, ' functions');
    await has('\\section{Spaces of $L^2$ functions}\\label{s}', 'in the heading');
    // ⌫ goes over it in one step
    for (let i = 0; i < 10; i++) await key('Backspace');
    await key('Backspace');
    await has('\\section{Spaces of }', 'gone in one step'); await key('Control+z');
    await has('$L^2$', 'and back');
    // the title: its first line written on, its second still \large; a third with Shift + Enter
    await at('title'); await key('End'); await write(p, ' in `R^n'); await key('Escape');
    await has('\\title{Real Analysis in $R^n$\\\\\n\\large Problem Set 4}', 'the first line');
    assert(await p.inputValue('.page-title') === 'Real Analysis in Rⁿ Problem Set 4', `the bar says it in letters: ${await p.inputValue('.page-title')}`);
    await at('title', true); const was = await caret();
    await key('Shift+Enter'); await wait(150); const now = await caret();
    assert(now.y > was.y + 8 && now.x < was.x, `the caret is on a line of its own: ${JSON.stringify([was, now])}`);
    await write(p, 'Spring'); await has('\\large Problem Set 4\\\\\nSpring}', 'a third line, in its size');
    // the bar edits the words and leaves the formula and the lines
    await p.click('.page-title'); await key('End'); await write(p, ' 2026'); await key('Escape');
    await has('$R^n$\\\\\n', 'its lines stay'); await has('Spring 2026}', 'and what the bar added');
    // an author's name goes on before its note, their place under it; ⌫ over the \and makes one of two
    await at('author'); await key('End', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'); await write(p, ' Lee');
    await has('\\author{Ann Lee\\thanks{With help.} \\and Bob}', 'the note stays at the name');
    await key('Shift+Enter'); await write(p, 'Cairo'); await has('Cairo \\and Bob}', 'a line under it');
    // the date: \today is one step
    await at('date', true); await key('Backspace'); await write(p, 'May 2026'); await has('\\date{May 2026}', 'the date');
    // a click opens the heading's formula, Ctrl + Enter takes it to the stage
    const box = await p.evaluate(() => { const id = window.algebrix.pagePort.page.doc.blocks[0].id, r = document.querySelector(`.tx-pages .tx-m[data-id="${id}"] .katex-html`).getBoundingClientRect(); return { x: r.x + r.width / 3, y: r.y + r.height / 2 }; });
    await p.mouse.click(box.x, box.y); await wait(200);
    assert(await p.locator('.tx-paper.tx-maths').count() === 1, 'a click opens it');
    await key('Control+Enter'); await wait(500);
    assert(await p.evaluate(() => window.toText(window.algebrix.eq)) === 'L^2', 'on the stage');
    await has('\\subsection{A \\emph{second} one after Section~\\ref{s}}', 'what was not touched is as it was');
  },
};
