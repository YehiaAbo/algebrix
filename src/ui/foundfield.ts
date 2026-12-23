// What was worked out, shown in the line you are typing: a value stands in place of its ?, and what is
// still missing stands after the end. It is drawn over what is typed and never typed itself: the ? is
// still there to type over, step past or take away, and the next key goes where the cursor is.
// Only for mathfield.ts, which owns the editor and hands over its tree.
import { SMOOTH } from '../render/stage';

/** a value as LaTeX. sum: it has several terms, so it needs brackets beside other things */
export interface Found { tex: string; sum?: boolean }
export interface FieldNode { ctrlSeq?: string; ends: Record<number, FieldNode | 0>; domFrag(): { oneElement(): Element }; [1]: FieldNode | 0 }

/** the ? of a box in the order they are written (a lower bound before the upper one) */
function holesIn(block: FieldNode): Element[] {
  const out: Element[] = [], first = (n: FieldNode) => n.ends[-1];
  for (let n = first(block); n; n = n[1]) {
    if (n.ctrlSeq?.trim() === '?') out.push(n.domFrag().oneElement());
    for (let b = first(n); b; b = b[1]) out.push(...holesIn(b));
  }
  return out;
}

const beside = (el: Element, way: 'previousElementSibling' | 'nextElementSibling') => { let x = el[way]; while (x?.classList.contains('mq-cursor')) x = x[way]; return x; };
const isSign = (el: Element | null, s: string) => !!el?.classList.contains('mq-binary-operator') && el.textContent === s;

/** host: the box, root: its tree. draw: LaTeX as the elements the editor would draw it with */
export function showFound(host: HTMLElement, root: FieldNode, draw: (tex: string) => Element[], found: (Found | null)[], tail: string): () => void {
  /** drawn as it goes on after something: the space a + has between two terms */
  const after = (tex: string) => draw(`x${tex}`).slice(1);
  const holes = holesIn(root), was = new Map<Element, number>(), news: Element[] = [];
  let end = host.querySelector(':scope > .mf-tail');
  const say = (el: Element, tex: string, make: () => Element[]) => {
    if ((el as HTMLElement).dataset.shown === tex) return;
    // what stands after it, here and further out, moves over
    for (let x: Element | null = el; x && x !== host; x = x.parentElement) for (let y = x.nextElementSibling; y; y = y.nextElementSibling) if (!was.has(y)) was.set(y, y.getBoundingClientRect().left);
    (el as HTMLElement).dataset.shown = tex;
    const box = document.createElement('span');
    box.className = 'mf-found';
    box.append(...make());
    // (an ∫ without ends keeps no room for them)
    box.querySelectorAll('.mq-int > .mq-supsub').forEach(b => { if (b.querySelectorAll('.mq-empty').length > 1) b.remove(); });
    el.replaceChildren(box);
    news.push(box);
  };
  host.querySelectorAll('.mf-hid').forEach(x => x.classList.remove('mf-hid'));
  holes.forEach((el, i) => {
    const v = found[i];
    el.classList.toggle('mf-q', !!v);
    if (!v) { if ((el as HTMLElement).dataset.shown) { delete (el as HTMLElement).dataset.shown; el.replaceChildren('?'); } return; }
    const before = beside(el, 'previousElementSibling'), next = beside(el, 'nextElementSibling'), plus = isSign(before, '+'), minus = isSign(before, '−');
    const factor = (x: Element | null) => !!x && !x.classList.contains('mq-binary-operator'), minusOne = !v.sum && v.tex.startsWith('-');
    // x + ? found to be −3 is x − 3
    if (minusOne && (plus || minus)) { before!.classList.add('mf-hid'); const t = `${plus ? '-' : '+'}${v.tex.slice(1)}`; return say(el, t, () => after(t)); }
    const raised = !!next?.classList.contains('mq-supsub'), wrap = (v.sum && (minus || factor(before) || factor(next))) || (minusOne && (factor(before) || raised)) || (raised && /^\\frac/.test(v.tex));
    const tex = wrap ? `\\left(${v.tex}\\right)` : v.tex;
    // 2? found to be 5 is 2 · 5
    if (/\d$/.test(before?.textContent ?? '') && factor(before) && /^\d/.test(tex)) return say(el, `\\cdot ${tex}`, () => after(`\\cdot ${tex}`));
    say(el, tex, () => draw(tex));
  });
  if (!tail) end?.remove();
  else {
    if (!end) { end = document.createElement('span'); end.className = 'mf-tail mq-math-mode'; host.append(end); }
    say(end, tail, () => after(tail));
  }
  return () => {
    // (one inside another that moves is carried by it, and only makes up the difference)
    const by = new Map([...was].filter(([el]) => el.isConnected).map(([el, x]) => [el, x - el.getBoundingClientRect().left])), carried = (el: Element) => { let x = el.parentElement; while (x && x !== host && !by.has(x)) x = x.parentElement; return (x && by.get(x)) || 0; };
    for (const [el, all] of by) { const dx = all - carried(el); if (Math.abs(dx) > 0.5) el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 170, easing: SMOOTH }); }
    for (const el of news) el.animate([{ transform: el.parentElement === end ? 'translateX(-.4em) scale(.86)' : 'translateY(.18em) scale(.5)', opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 210, easing: SMOOTH });
  };
}
