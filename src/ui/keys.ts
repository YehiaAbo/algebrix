// Input: mouse and keyboard bindings, and the key dispatcher.
// Methods of App, kept in their own file; app.ts puts them on App.prototype.
import { applyMove, isErr } from '../engine/moves';
import { shiftVertical } from '../engine/levels';
import { moveAny } from '../engine/wrap';
import { sound } from './sound';
import { cycleGraph, toggleGraph } from './panels';
import { openKeyOf } from './hub';
import { $, MOVE_KEYS, OP_KEYS, escapeHtml } from './shared';
import type { App } from './app';
import { notationAt, noteTex } from './notation';
import { mathMark, upgradeMath } from './mathlabel';
import { mathField, field } from './mathfield';

export function bind(this: App) {
  const input = mathField($('input'), { onKey: e => this.inputKey(e), matrices: true });
  // the typed math draws at once; the stage's preview follows on the next frame (keys typed
  // faster than a frame share one preview), so typing never waits on reading and drawing
  let typedFrame = 0;
  input.el.addEventListener('input', () => {
    this.showNotation();
    if (!typedFrame) typedFrame = requestAnimationFrame(() => { typedFrame = 0; if (this.mode === 'write') this.onType(); });
  });
  input.el.addEventListener('focusout', () => this.closeNotation());
  // quick inserts under the box, for what's awkward to type: each types what you would type
  const KEYS: [string, string, string][] = [['x²', '^2', 'power'], ['xₙ', '_', 'subscript'], ['√', 'sqrt', 'root'], ['a/b', '/', 'fraction'], ['|x|', '|', 'absolute value'], ['≤', '<=', 'at most'], ['≥', '>=', 'at least'], ['π', 'pi', 'pi'], ['f(x) =', 'f(x)=', 'a function'], ['d/dx', 'd/dx(', 'derivative'], ['lim', 'lim', 'limit'], ['∫', 'int', 'integral'], ['Σ', 'sum', 'sum'], ['∂', '∂/∂x(', 'partial derivative'], ['∇', 'nabla(', 'gradient'], ['⟨ ⟩', '⟨', 'vector'], ['[ ]', '[', 'matrix']];
  for (const [label, ins, name] of KEYS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.title = name;
    b.addEventListener('mousedown', ev => {
      ev.preventDefault();
      if (ins === '⟨') input.splice(input.before().length, input.before().length, '\\left\\langle $\\right\\rangle ');
      else input.typeText(ins);
    });
    $('input-keys').append(b);
  }
  input.el.addEventListener('focusin', () => { if (this.mode !== 'write') { this.writing = 'edit'; this.setMode('write'); this.sel = null; this.renderAll(null); } });
  const op = mathField($('op-input'), { onKey: e => this.opKey(e) });
  op.el.addEventListener('input', () => this.onOpType());
  const write = mathField($('writein-field'), { onKey: e => this.writeInKey(e), matrices: true, dot: true });
  write.el.addEventListener('input', () => this.onWriteIn());
  $('original').addEventListener('click', () => this.edit(false));
  // what it says as you type can be long: the box moves over rather than run out of the stage
  new ResizeObserver(() => { const b = $('op'), over = b.offsetLeft + b.offsetWidth + 12 - $('stage').clientWidth; if (over > 0) b.style.left = `${Math.max(12, b.offsetLeft - over)}px`; }).observe($('op'));
  // the tree: a click on a step goes there (handled by the tree); anywhere else opens it big
  $('tree').addEventListener('mousedown', e => e.stopPropagation());
  $('tree').addEventListener('click', () => this.openTree());
  $('stage').addEventListener('mousedown', e => { this.lookAt(null); this.pointerDown(e); });
  $('stage').addEventListener('mousemove', e => this.hover(e));
  $('stage').addEventListener('mouseleave', () => $('hover').classList.remove('on'));
  // a button pressed with the mouse doesn't take the keys: Space after it still aims
  document.querySelectorAll('.rail-foot, .stage-foot').forEach(el => el.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); }));
  $('graph-btn').addEventListener('click', () => { toggleGraph(); sound.tick(2); });
  $('manual-btn').addEventListener('click', () => this.manual.open());
  $('find-btn').addEventListener('click', () => this.finder.open());
  $('keys-btn').addEventListener('click', () => this.manual.open());
  $('tour-btn').addEventListener('click', () => this.tour.menu());
  $('sound').addEventListener('click', () => this.toggleSound());
  $('add-eq').addEventListener('click', () => this.edit(true));
  $('reset-eq').addEventListener('click', () => { this.resetArmed = performance.now(); this.resetWork(); });
  $('lib-btn').addEventListener('click', () => this.library.open());
  $('settings-btn').addEventListener('click', () => this.settings.open());
  $('flash').addEventListener('click', () => this.toggleFlash());
  // pasting with the stage in front goes where the box says it does, for Enter to start on
  document.addEventListener('paste', e => {
    const text = e.clipboardData?.getData('text/plain').trim().replace(/^(?:\$\$?|\\\[|\\\()\s*|\s*(?:\$\$?|\\\]|\\\))$/g, '');
    if (this.mode !== 'solve' || e.defaultPrevented || !text || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable], .page, .paper')) return;
    e.preventDefault();
    this.edit(false);
    if (text.includes('\\')) input.setLatex(text); else input.value = text;
    this.onType();
  });
  window.addEventListener('keydown', e => { if (e.key === 'Control' || e.key === 'Meta') document.body.classList.add('ctrl'); this.key(e); });
  // F1, the help key everywhere: the manual, from any place but a box you are typing maths in (it would close it)
  window.addEventListener('keydown', e => { if (e.key !== 'F1') return; e.preventDefault(); e.stopImmediatePropagation(); if (this.manual.isOpen) this.manual.close(); else if (!TYPING.has(this.mode)) this.manual.open(); }, true);
  window.addEventListener('keyup', e => { if (e.key === 'Control' || e.key === 'Meta') document.body.classList.remove('ctrl'); });
  window.addEventListener('blur', () => document.body.classList.remove('ctrl'));
  window.addEventListener('keyup', e => {
    if (e.key.toLowerCase() === 'f' && this.mode === 'fnpal') this.palRelease();
    else if (this.mode === 'hub' && this.hub && openKeyOf(this.hub) === e.key.toLowerCase().replace(':', ';')) this.hubRelease();
    else return;
    // a quick tap keeps it open: the bar says how to take a card now
    this.renderHints();
  });
  $('theme').addEventListener('click', () => this.toggleTheme());
  $('forms').addEventListener('mousemove', e => this.hubHover(e.target as Element));
  $('forms').addEventListener('mouseleave', () => this.hubHover(null));
  $('forms').addEventListener('mousedown', e => {
    e.stopPropagation();
    const t = e.target as HTMLElement;
    const card = t.closest<HTMLElement>('.form-card');
    if (card && this.hub) return this.hubClick(card);
    const chip = t.closest<HTMLElement>('.chip');
    if (chip) {
      const ev = new KeyboardEvent('keydown', { key: chip.dataset.k! });
      if (this.mode === 'hub') this.hubKey(ev);
      else if (this.mode === 'fnpal') this.palClick(chip);
    }
    const tab = t.closest<HTMLElement>('.pal-tab');
    if (tab && this.mode === 'fnpal') { this.pal.menu = { ...this.pal.menu, section: Number(tab.dataset.tab), at: null, sticky: true }; this.renderPal(); }
    if (tab && this.mode === 'hub' && this.hub?.calc) { this.hub.menu = { ...this.hub.menu, section: Number(tab.dataset.tab), at: null, sticky: true }; this.hub.sticky = true; this.renderHub(); }
  });
}

/** the smallest piece under a point on the stage */
export function hit(this: App, e: MouseEvent): string | null {
  const host = $('stage').getBoundingClientRect();
  const x = e.clientX - host.left, y = e.clientY - host.top;
  const lay = this.stage.layout;
  if (!lay) return null;
  let best: string | null = null, area = Infinity;
  for (const id of lay.boxes.keys()) {
    if (id === 'eq') continue;
    const r = this.stage.box(id)!;
    if (x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4 && r.w * r.h < area) { best = id; area = r.w * r.h; }
  }
  return best;
}

/** a faint outline on what a click would aim at */
export function hover(this: App, e: MouseEvent) {
  const el = $('hover');
  const id = this.drag || this.mode !== 'solve' ? null : this.hit(e);
  const r = id && id !== this.sel ? this.stage.box(id) : null;
  el.classList.toggle('on', !!r);
  const S = $('stage').getBoundingClientRect();
  $('stage').classList.toggle('can-carry', this.overAim(e.clientX - S.left, e.clientY - S.top));
  if (r) Object.assign(el.style, { left: `${r.x - 4}px`, top: `${r.y - 3}px`, width: `${r.w + 8}px`, height: `${r.h + 6}px` });
}

export function click(this: App, e: MouseEvent) {
  this.closeModes();
  const best = this.hit(e);
  if (best && best === this.sel) return this.outward();
  this.select(best);
}

/** close the manual, library and settings (a tour starting or ending) */
export function closeOverlays(this: App) {
  this.manual.close();
  this.library.close();
  this.settings.close();
  this.closeModes();
}

export function toggleSound(this: App) {
  const m = sound.toggle();
  $('sound').classList.toggle('off', m);
  $('sound').setAttribute('aria-pressed', String(!m));
  this.say(m ? 'Sound off.' : 'Sound on.');
}

/** a box has the keys */
const TYPING = new Set(['write', 'op', 'in', 'fnask']);
export function key(this: App, e: KeyboardEvent) {
  if (this.mode === 'carry') { e.preventDefault(); if (e.key === 'Escape') this.putDown(true); return; }
  if (this.looking) this.lookAt(null);
  if (TYPING.has(this.mode)) {
    // the box has the keys while it has focus; one that lost it (a click on the tree, a resize)
    // must never leave the app stuck: Esc closes it, anything else brings the focus back
    if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
    e.preventDefault();
    if (e.key === 'Escape') return this.closeModes();
    const f = field(this.mode === 'write' ? 'input' : this.mode === 'op' ? 'op-input' : this.mode === 'in' ? 'writein-field' : 'pal-input');
    f?.focus();
    if (f && e.key.length === 1 && !e.ctrlKey && !e.metaKey) f.typeText(e.key);
    return;
  }
  if (this.mode === 'find') return this.finder.key(e);
  if (this.tour.menuOpen) return this.tour.menuKey(e);
  if (this.library.isOpen) return this.library.key(e);
  if (this.settings.isOpen) return this.settings.key(e);
  if (this.manual.isOpen) return this.manual.key(e);
  if (this.treeBig.isOpen) return this.treeBig.key(e);
  if (this.replaying && this.replayKey(e)) return;
  if (e.key === 'Shift' || e.key === 'Control' || e.key === 'Alt' || e.key === 'Meta') return;
  const k = e.key;
  const ctrl = e.ctrlKey || e.metaKey;
  // the rest of a name typed on at speed (theta, taken at its t)
  const { keys, till } = this.unread, now = performance.now(), rest = keys && !ctrl && now < till && keys[0] === (k === '′' ? "'" : k);
  this.unread = { keys: rest ? keys.slice(1) : '', till: now + 400 };
  if (rest) return e.preventDefault();
  if (this.mode === 'hub') { e.preventDefault(); if (this.hub && openKeyOf(this.hub) !== k.toLowerCase()) this.chordUsed = true; return this.hubKey(e); }
  if (this.mode === 'fnpal') { e.preventDefault(); if (k.toLowerCase() !== 'f') this.chordUsed = true; return this.palKey(e); }
  if (this.mode === 'labels') {
    e.preventDefault();
    if (k === 'Escape' || k === ' ') { this.setMode('solve'); this.renderHints(); return; }
    if (/^[a-z]$/.test(k)) this.labelKey(k);
    else { this.setMode('solve'); this.renderHints(); }
    return;
  }
  if (this.mode === 'walk' && !ctrl && this.walkKey(e)) return e.preventDefault();
  this.flush();
  if (ctrl) {
    // hold Ctrl: ← grows the highlight to the left, → to the right; let go and it stays
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); return this.growEdge(k === 'ArrowLeft' ? -1 : 1); }
    // Ctrl + ↑ ↓: previous / next equation
    if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); return this.stepEquation(k === 'ArrowUp' ? -1 : 1); }
    // Ctrl + Enter: back to the page, at this equation's lines (the page's Ctrl+Enter brings maths here)
    if (k === 'Enter') { e.preventDefault(); return this.pagePort.back(); }
    if (k.toLowerCase() === 'k') { e.preventDefault(); return this.finder.open(); }
    if (k.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); this.undo(); }
    else if ((k.toLowerCase() === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); this.redo(); }
    return;
  }
  const handled = () => e.preventDefault();
  if (e.altKey && e.code === 'KeyP') { handled(); return this.pagePort.play(); }
  if (this.matrixKey(e)) return handled();
  if (OP_KEYS[k]) { handled(); return this.openOp(OP_KEYS[k]); }
  // a number goes to that equation; with nowhere to go it is the start of one (3x + 5 = 20)
  if (/^[1-9]$/.test(k) && this.slots.length > 1 && Number(k) <= this.slots.length) { handled(); return this.switchTo(Number(k) - 1); }
  if (/^[0-9]$/.test(k)) { handled(); return this.typeFrom(k); }
  const move = MOVE_KEYS.find(m => m.key === k);
  if (move) {
    handled();
    if (move.name === 'any') { const r = moveAny(this.eq, this.sel); return isErr(r) || !r.check ? this.apply(r, move.pitch) : this.applyTidy(r, move.pitch); }
    if (move.name === 'simplify') return this.simplifyKey();
    return this.apply(applyMove(move.name, this.eq, this.sel), move.pitch);
  }
  switch (k) {
    case ' ': handled(); return this.showLabels();
    case 'h': case 'ArrowLeft': handled(); return e.altKey ? this.stepEquation(-1) : e.shiftKey ? this.apply(applyMove('slideL', this.eq, this.sel)) : this.sideways(-1);
    case 'l': case 'ArrowRight': handled(); return e.altKey ? this.stepEquation(1) : e.shiftKey ? this.apply(applyMove('slideR', this.eq, this.sel)) : this.sideways(1);
    case 'H': handled(); return this.apply(applyMove('slideL', this.eq, this.sel));
    case 'L': handled(); return this.apply(applyMove('slideR', this.eq, this.sel));
    case 'k': case 'ArrowUp': handled(); if (e.altKey) return this.nudge(1); return e.shiftKey ? this.apply(shiftVertical(this.eq, this.sel, -1)) : this.grow();
    case 'j': case 'ArrowDown': handled(); if (e.altKey) return this.nudge(-1); return e.shiftKey ? this.apply(shiftVertical(this.eq, this.sel, 1)) : this.shrink();
    case 'K': handled(); return this.apply(shiftVertical(this.eq, this.sel, -1));
    case 'J': handled(); return this.apply(shiftVertical(this.eq, this.sel, 1));
    case 'Tab': handled(); if (e.shiftKey) return this.toggleSide(); if (!e.repeat) this.openHub(false); return;
    case 'a': handled(); return this.select('eq');
    case 'Escape': handled(); return this.select(null, true);
    case 'u': handled(); return this.undo();
    case 'r': case 'U': handled(); return this.redo();
    case 'o': handled(); return this.openOp('+');
    case 'e': case 'E': handled(); return this.solveKey();
    case 'Enter': handled(); return this.openHub(true);
    case 'f': case 'F': handled(); if (!e.repeat) this.openPal(false); return;
    case 'c': case 'C': handled(); if (!e.repeat) this.openHub(false, true); return;
    case ';': handled(); if (!e.repeat) this.openGivens(false); return;
    case 'i': handled(); return this.edit(false);
    case '?': case 'I': handled(); return this.openWriteIn();
    case 'F1': handled(); return this.manual.open();
    case 'n': handled(); return this.edit(true);
    case 'Delete': case 'Backspace': handled(); return this.removeCurrent();
    case 't': handled(); return this.toggleTheme();
    case 'M': handled(); return this.toggleSound();
    case 'g': handled(); return this.tour.menu();
    case 'v': handled(); return this.openTree();
    case 'V': handled(); return this.walkGraph();
    case 'y': handled(); return this.pagePort.keep();
    case 'Y': handled(); return this.addPlot();
    case 'q': handled(); return this.keepForm();
    case 'b': handled(); return this.openName();
    case 'p': handled(); return this.openValue();
    case 'w': handled(); this.closeModes(); return this.library.open();
    case ',': handled(); this.closeModes(); return this.settings.open();
    case 'z': handled(); return this.toggleFlash();
    case 'G': handled(); { const at = cycleGraph(); sound.tick(2); return this.say(at === 'right' ? 'Graph on the right.' : at === 'below' ? 'Graph under the work.' : at === 'float' ? 'Graph floating: drag its top bar to move it, its edges to stretch it.' : 'Graph hidden. Shift+G brings it back.'); }
    case 'R': handled(); return this.resetWork();
    case 'P': handled(); return this.startReplay();
    case '[': handled(); return this.graph.zoom(1.25);
    case ']': handled(); return this.graph.zoom(0.8);
  }
}

/* ---------- the notation cards under the typing box ---------- */

export function showNotation(this: App) {
  const input = field('input');
  const got = notationAt(input.before(), input.latex());
  const same = got && this.nota && got.items.map(n => n.name).join() === this.nota.items.map(n => n.name).join();
  this.nota = got ? { ...got, i: same ? this.nota!.i : 0 } : null;
  this.renderNotation();
}

export function closeNotation(this: App) {
  this.nota = null;
  this.renderNotation();
}

export function takeNotation(this: App, i: number) {
  const N = this.nota;
  if (!N) return;
  this.nota = null;
  this.renderNotation();
  sound.tick(3);
  field('input').splice(N.from, N.to, noteTex(N.items[i]));
}

/** a key in the equation box: true when it is taken here (the editor never sees it) */
export function inputKey(this: App, e: KeyboardEvent): boolean {
  // the notation cards, while they're up: ↓ ↑ pick, Tab takes, Esc puts them away
  const N = this.nota;
  if (N && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { N.i = (N.i + (e.key === 'ArrowDown' ? 1 : -1) + N.items.length) % N.items.length; sound.tick(2); this.renderNotation(); return true; }
  if (N && e.key === 'Tab') { this.takeNotation(N.i); return true; }
  if (N && e.key === 'Escape') { this.closeNotation(); return true; }
  // the preview may be a frame behind the last key: bring it up to date first
  if (e.key === 'Enter') { this.onType(); this.commit(field('input').value); return true; }
  if (e.key === 'Escape') { this.cancelEdit(); return true; }
  return false;
}

/** a key in the both-sides box (and b, p, ÷ …) */
export function opKey(this: App, e: KeyboardEvent): boolean {
  if (e.key === 'Escape') { this.closeOp(); return true; }
  if (e.key !== 'Enter') return false;
  if (this.opKind === 'name') { this.commitName(); return true; }
  if (this.opKind === 'value') { this.commitValue(); return true; }
  if (this.opKind === 'divide') { this.commitDivide(); return true; }
  if (this.opKind === 'one') { this.commitOne(); return true; }
  if (this.opKind === 'row') { this.commitRow(); return true; }
  const r = this.opResult();
  if (isErr(r)) { this.refuse(r.error); return true; }
  const typed = field('op-input').value.trim(), ref = /#(\d)/.exec(typed);
  this.closeOp();
  if (ref) this.flyFrom(Number(ref[1]) - 1);
  this.apply(r, 1.05, ref ? {} : { typed });
  if (ref) this.thenCollect();
  return true;
}

export function renderNotation(this: App) {
  const host = $('notation');
  const N = this.nota;
  host.hidden = !N;
  if (!N) return;
  host.innerHTML = N.items.map((n, i) => `<button type="button" class="nota${i === N.i ? ' on' : ''}" data-i="${i}"><b>${n.insert[0] === '\\' ? mathMark(n.look) : escapeHtml(n.look)}</b><span>${escapeHtml(n.name)}</span></button>`).join('')
    + '<span class="nota-tip"><kbd>↓</kbd><kbd>↑</kbd> pick <kbd>Tab</kbd> take</span>';
  upgradeMath(host, 21);
  host.querySelectorAll<HTMLButtonElement>('.nota').forEach(b => b.addEventListener('mousedown', ev => { ev.preventDefault(); this.takeNotation(Number(b.dataset.i)); }));
  // under the word being typed: where the cursor is
  const box = $('input'), caret = box.querySelector('.mq-cursor') ?? box;
  const x = caret.getBoundingClientRect().left - box.getBoundingClientRect().left - 40;
  host.style.left = `${Math.max(0, Math.min(x, box.clientWidth - host.offsetWidth))}px`;
}
