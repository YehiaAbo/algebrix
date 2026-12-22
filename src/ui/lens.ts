// The picture in C (scenes: src/story/). It stays while you move over the cards: the last move plays
// back, then the next one plays from the same picture, so you see what each does to the thing itself.
import { ms } from './prefs';
import { mathLabel } from './mathlabel';
import type { Scene } from '../story/scene';

const COME = 460;
/** a picture needs time to be read, so the flash speed hurries it less than the maths */
const lasts = (x: number) => Math.max(ms(x), x * 0.6);

export class Lens {
  readonly el = document.createElement('div');
  private canvas = document.createElement('canvas');
  private words = document.createElement('div');
  /** what is drawn, and what is to be drawn once this one has played back */
  private now: Scene | null = null;
  private next: Scene | null = null;
  private i = 0;
  private t = 0;
  private frame = 0;
  private last = 0;
  private size = '';

  constructor() {
    this.el.className = 'lens';
    this.words.className = 'lens-say';
    this.el.append(this.canvas, this.words);
    // its room can change after it is drawn (the cards beside it wrap, the menu gets tighter)
    new ResizeObserver(() => { if (this.now) this.draw(); }).observe(this.canvas);
  }

  /** show this scene: a move of the same picture plays from it, another picture comes in fresh */
  show(s: Scene | null) {
    this.el.hidden = !s;
    if (!s) { this.now = this.next = null; return; }
    if (!this.now || this.now.base !== s.base) { this.now = s; this.next = null; this.i = 0; this.t = 0; this.tell(s); }
    else if (this.t > 0.02) { this.next = s; }
    else { this.now = s; this.next = null; this.t = 0; this.tell(s); }
    if (!this.frame) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); }
  }

  /** the words under it: what the move does (nothing for the picture by itself) */
  private tell(s: Scene) {
    this.words.replaceChildren(...(s.say ? [mathLabel(s.say, 11.5)] : []));
    this.words.classList.toggle('none', !s.say);
  }

  private tick = (at: number) => {
    this.frame = 0;
    if (!this.el.isConnected || !this.now) return;
    const dt = Math.min(48, at - this.last); this.last = at;
    const quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.next) {
      this.t = Math.max(0, this.t - dt / lasts(190));
      if (quiet || this.t <= 0) { this.now = this.next; this.next = null; this.t = 0; this.tell(this.now); }
    } else if (this.i < 1) this.i = quiet ? 1 : Math.min(1, this.i + dt / lasts(COME));
    else if (this.now.say) this.t = quiet ? 1 : Math.min(1, this.t + dt / lasts(this.now.ms));
    this.draw();
    if (this.next || this.i < 1 || (this.now.say && this.t < 1)) this.frame = requestAnimationFrame(this.tick);
  };

  private draw() {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight, k = devicePixelRatio || 1;
    if (!W || !H || !this.now) return;
    if (this.size !== `${W} ${H} ${k}`) { this.size = `${W} ${H} ${k}`; this.canvas.width = Math.round(W * k); this.canvas.height = Math.round(H * k); }
    const c = this.canvas.getContext('2d')!;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, W, H);
    this.now.draw(c, W, H, this.t, this.i);
  }
}
