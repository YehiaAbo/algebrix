// The picture of what is given: each fact as its curve, where they all hold as points, and the line
// you are on as the one level curve through those points. It shows why the facts settle its value
// without saying what it is.
import { CONSTS, Eq, evaluate, relOf, symbols } from '../engine/ast';
import { compile } from '../engine/compile';
import { Frame, Pt } from '../graph/frame';
import { css, hue, Pen } from '../graph/paint';
import { contour } from '../graph/sample';
import { Scene, dot, name, part, stroke } from './scene';

const letters = (e: Eq) => symbols(e).filter(s => !(s in CONSTS));

/** facts: what is given; eq: the line you are on; put: a card is on, so its level curve is drawn */
export function givensScene(facts: Eq[], eq: Eq, put: boolean): Scene | null {
  const all = [...new Set(facts.flatMap(letters))];
  if (all.length === 1) return oneLetter(facts, all[0]);
  // two letters the facts are about (a third one only named by another fact is left to it)
  const about = facts.filter(f => letters(f).length <= 2), vs = [...new Set(about.flatMap(letters))].sort();
  if (vs.length !== 2) return null;
  const gs = about.map(f => compile({ k: 'add', id: 'gd', terms: [f.lhs, { k: 'neg', id: 'gn', arg: f.rhs }] }, vs));
  const at = meets(gs);
  // the middle of the picture and how far it reaches: the axes' crossing and every meeting point, with room round them
  const [[x0, x1], [y0, y1]] = [0, 1].map(k => { const c = [0, ...at.map(p => p[k])], lo = Math.min(...c), hi = Math.max(...c), pad = Math.max(1.5, (hi - lo) * 0.28); return [lo - pad, hi + pad]; });
  const line = relOf(eq) === 'expr' && letters(eq).every(v => vs.includes(v)) ? compile(eq.lhs, vs) : null;
  const level = line && at.length ? line(...at[0]) : NaN, one = Number.isFinite(level) && at.every(p => Math.abs(line!(...p) - level) < 1e-6 * (1 + Math.abs(level)));
  let size = '', drawn: number[][] = [];
  return {
    base: `givens ${vs}`, say: put && one ? 'the same value wherever they all hold' : '', ms: 900,
    draw(c, W, H, t, i) {
      const F = new Frame({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, span: Math.max((x1 - x0) / 2, (y1 - y0) / 2 * W / H), tall: 1 }, W, H), pen = new Pen(c, F, 1);
      if (size !== F.key) { size = F.key; drawn = [...gs.map(g => contour(g, F).line), one ? contour((a, b) => line!(a, b) - level, F).line : []]; }
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      stroke(c, [[0, F.Y(0)], [W, F.Y(0)]], css('--axis'), 1.1); stroke(c, [[F.X(0), 0], [F.X(0), H]], css('--axis'), 1.1);
      const grow = (from: Pt, e: number, draw: () => void) => { if (e <= 0) return; c.save(); c.beginPath(); c.arc(from[0], from[1], 4 + e * (W + H), 0, 7); c.clip(); draw(); c.restore(); };
      const P = at.map(([a, b]): Pt => [F.X(a), F.Y(b)]), mid: Pt = P[0] ?? [W / 2, H / 2];
      gs.forEach((_, k) => grow(mid, part(i, k * 0.2, 0.7 + k * 0.2), () => pen.segments(drawn[k], hue(k), { width: 2.2 })));
      if (one) grow(P[0], part(t, 0, 1), () => pen.segments(drawn[gs.length], css('--ink'), { width: 2, dashed: true }));
      P.forEach(([x, y], k) => dot(c, x, y, css('--ink'), 4.5 * part(i, 0.6 + k * 0.1, 0.95) + 1.5 * part(t, 0.5, 1)));
      name(c, vs[0], W - 10, Math.min(H - 10, F.Y(0) + 11), css('--muted'), 13); name(c, vs[1], F.X(0) + 11, 11, css('--muted'), 13);
      c.restore();
    },
  };
}

/** where every fact holds: Newton from a grid of starts on the first two, kept when the rest agree */
function meets(gs: ((x: number, y: number) => number)[]): [number, number][] {
  if (gs.length < 2) return [];
  const [f, g] = gs, out: [number, number][] = [], h = 1e-5;
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
    let x = i * 1.9 + 0.13, y = j * 1.9 - 0.21;
    for (let k = 0; k < 40; k++) {
      const a = f(x, y), b = g(x, y), fx = (f(x + h, y) - a) / h, fy = (f(x, y + h) - a) / h, gx = (g(x + h, y) - b) / h, gy = (g(x, y + h) - b) / h, D = fx * gy - fy * gx;
      if (!(Math.abs(D) > 1e-12)) break;
      x -= (a * gy - b * fy) / D; y -= (b * fx - a * gx) / D;
    }
    if (gs.every(q => Math.abs(q(x, y)) < 1e-7) && Math.abs(x) < 60 && Math.abs(y) < 60 && !out.some(p => Math.hypot(p[0] - x, p[1] - y) < 1e-4)) out.push([x, y]);
  }
  return out.slice(0, 8);
}

/** facts about one letter: each side as its curve, and the values where they agree */
function oneLetter(facts: Eq[], v: string): Scene | null {
  const f = facts[0], L = compile(f.lhs, [v]), R = compile(f.rhs, [v]);
  const at: number[] = [];
  for (let k = -240; k < 240; k++) { const a = k / 20, b = (k + 1) / 20, p = L(a) - R(a), q = L(b) - R(b); if (Number.isFinite(p) && Number.isFinite(q) && p * q < 0 && Math.abs(p - q) < 50) { let lo = a, hi = b; for (let n = 0; n < 50; n++) { const m = (lo + hi) / 2; if ((L(m) - R(m)) * p > 0) lo = m; else hi = m; } at.push(lo); } }
  const far = Math.max(2.5, ...at.map(Math.abs)) * 1.3, top = Math.max(1, ...at.map(x => Math.abs(R(x))), Math.abs(evaluate(f.rhs, {})) || 0) * 1.7;
  return {
    base: `givens ${v}`, say: '', ms: 900,
    draw(c, W, H, _t, i) {
      const F = new Frame({ cx: 0, cy: 0, span: far, tall: H * far / (W * top) }, W, H);
      c.save(); c.beginPath(); c.rect(0, 0, W, H); c.clip();
      stroke(c, [[0, F.Y(0)], [W, F.Y(0)]], css('--axis'), 1.1); stroke(c, [[F.X(0), 0], [F.X(0), H]], css('--axis'), 1.1);
      [L, R].forEach((g, k) => {
        let run: Pt[] = [];
        const end = () => { stroke(c, run, hue(k), 2.2); run = []; };
        for (let x = 0; x <= W * part(i, k * 0.2, 0.8 + k * 0.2); x += 2) { const y = F.Y(g(F.ux(x))); if (!Number.isFinite(y) || Math.abs(y) > 6 * H || (run.length && Math.abs(y - run[run.length - 1][1]) > H)) end(); else run.push([x, y]); }
        end();
      });
      at.forEach(x => dot(c, F.X(x), F.Y(R(x)), css('--ink'), 4.5 * part(i, 0.7, 1)));
      name(c, v, W - 10, Math.min(H - 10, F.Y(0) + 11), css('--muted'), 13);
      c.restore();
    },
  };
}
