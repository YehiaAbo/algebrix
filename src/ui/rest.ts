// The pointer resting on the small drawing of something (a step in the tree, an equation in the list): it is
// shown large while it rests there, without going to it.
import { ms } from './prefs';

/** of: what the thing under the pointer stands for, and a name of its own (null: nothing). It has to rest on
 *  the first for a moment (on its way across it looks at nothing), then each one it passes follows at once;
 *  look(null) when it leaves. What moves under a still pointer is not looked at, and neither is what comes
 *  under it right after a click */
export function onRest<T>(host: HTMLElement, of: (el: HTMLElement) => { key: string; at: T } | null, look: (at: T | null) => void) {
  let on: string | null = null, seen = false, timer = 0, x = 0, y = 0, still = { x: -99, y: -99 };
  const go = (to: { key: string; at: T } | null, wait: number) => {
    const key = to?.key ?? null;
    if (key === on) return;
    on = key;
    clearTimeout(timer);
    timer = window.setTimeout(() => { seen = !!to; look(to?.at ?? null); }, wait);
  };
  host.addEventListener('mousemove', e => {
    if (e.buttons || (e.clientX === x && e.clientY === y) || Math.hypot(e.clientX - still.x, e.clientY - still.y) < 6) return;
    x = e.clientX; y = e.clientY;
    const to = of(e.target as HTMLElement);
    go(to, to ? (seen ? 0 : ms(140)) : ms(180));
  });
  host.addEventListener('mousedown', e => { still = { x: e.clientX, y: e.clientY }; clearTimeout(timer); on = null; seen = false; });
  host.addEventListener('mouseleave', () => { still = { x: -99, y: -99 }; go(null, ms(60)); });
}
