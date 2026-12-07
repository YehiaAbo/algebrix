---
name: motion
description: Rules for every animation in Algebrix (curves, durations, what moves, what never animates), adapted from Emil Kowalski's design-engineering skills (github.com/emilkowalski/skills). Use before adding or changing any animation, transition, popover or menu motion, and when reviewing feel.
---

# Motion

Adapted from emilkowalski/skills (`emil-design-eng`, `review-animations`, `choreograph`,
`animation-performance`). Where his rules and the user's differ, the user's win; each difference
is named below.

## Two kinds of motion in Algebrix

1. **The maths moving** (a step on the stage, pieces carried, a line reflowing on the paper, a
   typed glyph rising). This is the product: the user asked for it ("feel the math", step
   animations never skip). Curve: `SMOOTH` = `cubic-bezier(.3,.6,.2,1)` (`render/stage.ts`, CSS
   `--ease`). Emil's rule "no animation on keyboard-initiated actions repeated 100+ times a day"
   does NOT apply here: it is the user's explicit choice. It applies only through the Writing
   motion setting (Settings > Writing motion: Off), which turns paper motion off.
2. **Chrome** (menus, popovers, the bar, pills, toasts, panels). Here Emil's rules apply in full.

## Chrome rules

- **Curve:** ease-out for anything that appears: `cubic-bezier(0.23, 1, 0.32, 1)`. Never ease-in.
  On-screen movement from A to B: `cubic-bezier(0.77, 0, 0.175, 1)` or SMOOTH. Hover/colour: `ease`.
- **Durations:** press feedback 100-160ms; tooltips and small popovers 125-200ms; dropdowns
  150-250ms; panels/modals 200-300ms. Nothing in chrome over 300ms.
- **Exits are faster than entrances** (enter 160ms, exit ~110ms), or instant for menus closed by a key.
- **Only `transform` and `opacity`.** Never animate width, height, top, left, margin, padding.
  No `transition: all`: name each property.
- **Never from `scale(0)`.** Start at `scale(.96)` + `opacity: 0`.
- **Origin:** a popover grows from its trigger (`transform-origin` at the trigger side). Modals stay centred.
- **Rapid re-triggers:** CSS transitions or WAAPI (interruptible), not keyframes restarted from 0.
- **Frequent things barely move:** list/menu navigation by arrows (tens of times a minute) moves the
  highlight instantly; only the first open of a menu animates. A second tooltip in a group opens instantly.
- **Pressables:** `:active { transform: scale(.97) }` with a 100ms transition, only under
  `@media (hover: hover) and (pointer: fine)` for hover effects.

## Performance

- Write `transform` on the element itself; changing a CSS variable on a parent restyles every child.
- No layout reads (getBoundingClientRect, offsetWidth) between writes in a frame: read first, then write
  (the paper's `spots()` then `slide()` pattern).
- Animate only what is on screen (virtualized pages: only drawn pages slide).
- Check at the user's 144 Hz: a Performance trace with no long frames while the motion plays.

## Reduced motion

`prefers-reduced-motion: reduce` (and the Writing motion setting Off): keep opacity and colour
changes, drop movement (slides, rises, glides). "Fewer and gentler, not zero."

## Review (before shipping a visible motion)

- Play it at normal speed and at 10% (DevTools Animations panel) and frame by frame: are the
  properties in sync, is the origin right, does it start from where the eye already is?
- Choreography: one thing leads (the thing you acted on), the rest follow within 30-80ms or stay still.
- Look again the next day with fresh eyes. Every animation needs a purpose: where something came
  from, what changed, or that a key was heard. "It looks cool" is not a purpose.
