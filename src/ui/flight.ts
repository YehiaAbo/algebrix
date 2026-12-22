// A line crossing the app, from the stage to the paper or back: a copy of how it will look there goes from
// where it stood to where it stands now. The place it goes to may be moving too (the paper leans in).
import { ease } from '../render/stage';
import { ms } from './prefs';

export interface Flight { /** it is there now */ finish(): void }

/** copy: drawn at its own size with its corner at its origin. to: where it goes, asked on every frame
 *  (null: nowhere to be seen). land: it is there, or was finished early */
export function fly(copy: HTMLElement, from: DOMRect, to: () => DOMRect | null, land: () => void, wait = 0): Flight {
  let raf = 0, done = false;
  const own = document.createElement('div'), T = ms(520), t0 = performance.now() + wait;
  const finish = () => { if (done) return; done = true; cancelAnimationFrame(raf); own.remove(); land(); };
  own.className = 'flying';
  own.append(copy);
  document.body.append(own);
  const w = to()?.width ?? 0;
  if (!w || !from.width) { finish(); return { finish }; }
  const draw = (now: number) => {
    const at = to(), t = Math.max(0, Math.min(1, (now - t0) / T));
    if (!at?.width || t >= 1) return finish();
    // it slows down as it lands; its size follows a little behind, so it leaves the line as large as it was
    const k = ease(t), z = t * t * (3 - 2 * t), scale = (from.width + (at.width - from.width) * z) / Number(copy.dataset.w);
    const x = from.left + from.width / 2 + (at.left + at.width / 2 - from.left - from.width / 2) * k, y = from.top + from.height / 2 + (at.top + at.height / 2 - from.top - from.height / 2) * k;
    own.style.transform = `translate(${x}px, ${y}px) scale(${scale}) translate(-50%, -50%)`;
    own.style.visibility = now < t0 ? 'hidden' : '';
    raf = requestAnimationFrame(draw);
  };
  draw(performance.now());
  return { finish };
}
