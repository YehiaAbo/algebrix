// A derivation on the paper, played the way it was worked out: each row comes out of the one above it, what
// changed stands out, and its move's name follows. Any derivation, kept from the stage, typed or pasted.
// ▶ stands beside the one under the pointer; Alt + P plays the one the caret is in.
import { ms } from '../ui/prefs';
import { Row, rowsOf, unfold } from './paperink';
import { PaperHost, motion } from './papertools';

const ICON = { play: '<path d="M4.2 2.6v8.8l7.2-4.4z"/>', stop: '<rect x="3.4" y="3.4" width="7.2" height="7.2" rx="1.4"/>' };
const face = (k: keyof typeof ICON) => `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">${ICON[k]}</svg>`;

export class PaperPlay {
  private btn = document.createElement('button');
  /** the derivation ▶ stands beside: its first row and its last */
  private by: { id: string; first: HTMLElement; last: HTMLElement } | null = null;
  private now: { id: string; rows: Row[]; at: number; timer: number } | null = null;

  constructor(private el: HTMLElement, private pages: HTMLElement, private step?: PaperHost['played']) {
    this.btn.type = 'button';
    this.btn.className = 'tx-play';
    this.btn.hidden = true;
    el.append(this.btn);
    el.addEventListener('mousemove', e => this.over(e));
    el.addEventListener('mouseleave', () => { if (!this.now) this.show(null); });
    // (the press stays off the paper: the caret and what is picked are left as they are)
    this.btn.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); });
    this.btn.addEventListener('click', () => { if (this.now) this.stop(); else if (this.by) this.play(this.by.id); });
  }

  /** its rows as they stand (the line the stage is on isn't one of them yet) */
  private rows(id: string) { return rowsOf(this.pages, id).filter(r => !r.live); }

  private over(e: MouseEvent) {
    if (this.now || !motion() || e.buttons) return;
    // (between its rows and on the way to ▶ it is still this one)
    if (this.by?.first.isConnected && e.clientY > this.by.first.getBoundingClientRect().top - 8 && e.clientY < this.by.last.getBoundingClientRect().bottom + 8) return this.put();
    const m = (e.target as HTMLElement).closest?.<HTMLElement>('.tx-m[data-id]');
    if (m?.dataset.id !== this.by?.id || !m) this.show(m?.dataset.id ?? null);
  }

  /** ▶ (or ■) beside this derivation, level with its first row. A single row has nothing to play */
  private show(id: string | null) {
    const rows = id ? this.rows(id) : [];
    if (!id || rows.length < 2) { this.by = null; this.btn.hidden = true; return; }
    this.by = { id, first: rows[0].els[0], last: rows[rows.length - 1].els[0] };
    this.left = Math.min(...rows.map(r => r.els[0].getBoundingClientRect().left)) - this.by.first.getBoundingClientRect().left;
    this.btn.innerHTML = face(this.now ? 'stop' : 'play');
    this.btn.title = this.now ? 'Show all of it' : 'Play it: each line out of the one above (Alt+P)';
    this.btn.setAttribute('aria-label', this.btn.title);
    this.put();
    this.btn.hidden = false;
  }
  /** its widest row's start, from its first row's */
  private left = 0;
  private put() {
    const at = this.el.getBoundingClientRect(), k = at.width / this.el.offsetWidth || 1, r = this.by!.first.getBoundingClientRect();
    Object.assign(this.btn.style, { left: `${Math.max(4, (r.left + this.left - at.left) / k - 34)}px`, top: `${(r.top + r.height / 2 - at.top) / k}px` });
  }
  /** the page was set again: ▶ comes back when it is pointed at */
  redrawn() { if (!this.now && this.by) this.show(null); }

  /** false: nothing to play there */
  play(id: string): boolean {
    this.stop();
    const rows = this.rows(id);
    if (rows.length < 2 || !motion()) return false;
    this.now = { id, rows, at: 0, timer: 0 };
    this.el.classList.add('playing');
    rows.slice(1).forEach(r => seen(r, false));
    this.show(id);
    this.step?.({ id, n: 0, last: false });
    this.now.timer = window.setTimeout(() => this.next(), ms(420));
    // any key or press: all of it at once
    window.addEventListener('keydown', this.cut, true);
    window.addEventListener('mousedown', this.cut, true);
    return true;
  }
  private cut = (e: Event) => { if (!this.btn.contains(e.target as Node)) this.stop(); };

  private next() {
    const p = this.now;
    if (!p) return;
    const r = p.rows[++p.at];
    // the page was set again meanwhile (written on, resized): these rows are not on it any more
    if (!r || !r.els[0].isConnected) return this.stop();
    r.els[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // (read where they stand now: the page may have moved)
    const now = this.rows(p.id), last = p.at === p.rows.length - 1, row = unfold(now[p.at], now[p.at - 1]);
    p.timer = window.setTimeout(() => {
      seen(r, true);
      row.come();
      this.step?.({ id: p.id, n: p.at, last });
      p.timer = window.setTimeout(() => (last ? this.stop() : this.next()), ms(last ? 700 : 1050));
    }, ms(220));
  }

  stop() {
    const p = this.now;
    if (!p) return;
    clearTimeout(p.timer);
    this.now = null;
    window.removeEventListener('keydown', this.cut, true);
    window.removeEventListener('mousedown', this.cut, true);
    this.el.classList.remove('playing');
    p.rows.forEach(r => seen(r, true));
    this.show(this.el.matches(':hover') ? p.id : null);
    this.step?.(null);
  }
}

const seen = (r: Row, on: boolean) => { for (const e of [...r.els, ...r.names]) e.style.visibility = on ? '' : 'hidden'; };
