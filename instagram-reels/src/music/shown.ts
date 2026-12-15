// Where a photo really shows. Instagram keeps a carousel's neighbouring
// slides in the page, side by side and on screen, and only the carousel's
// frame (an ancestor that clips) hides them. So a photo's box is cut by the
// viewport and by every ancestor that clips. The frame, the outermost
// clipping box about the photo's size, is where the pill and clicks go: it
// stays put while the slides move inside it.

import type { Seen } from '../types';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const SLACK = 1.1; // a frame can be a little bigger than its photo

const cut = (b: Box, r: Box, x = true, y = true): Box => ({
  left: x ? Math.max(b.left, r.left) : b.left,
  top: y ? Math.max(b.top, r.top) : b.top,
  right: x ? Math.min(b.right, r.right) : b.right,
  bottom: y ? Math.min(b.bottom, r.bottom) : b.bottom,
});

const onScreen = (r: Box): Box => cut(r, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });

const area = (b: Box): number => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);

const fits = (p: DOMRect, r: DOMRect): boolean => p.width <= r.width * SLACK && p.height <= r.height * SLACK;

// box: the part of el left visible. frame: where the photo shows (box if
// nothing photo-sized clips it).
const measure = (el: Element, r = el.getBoundingClientRect()): { box: Box; frame: Box } => {
  let box = onScreen(r);
  let frame: Box | null = null;
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const s = getComputedStyle(p);
    const x = s.overflowX !== 'visible';
    const y = s.overflowY !== 'visible';
    if ((!x && !y) || s.display === 'contents') continue;
    const pr = p.getBoundingClientRect();
    box = cut(box, pr, x, y);
    if (fits(pr, r)) frame = onScreen(pr);
    else if (frame) frame = cut(frame, pr, x, y);
  }
  return { box, frame: frame ?? box };
};

/** Like visibility(), counting only the part of el that isn't clipped away. */
export const shownSeen = (el: Element): Seen => {
  const r = el.getBoundingClientRect();
  const total = r.width * r.height;
  const shown = total ? area(measure(el, r).box) : 0;
  return { area: shown, ratio: total ? shown / total : 0, r };
};

/** The on-screen box the photo shows in: its carousel's frame, or itself. */
export const frameOf = (el: Element): DOMRect => {
  const f = measure(el).frame;
  return new DOMRect(f.left, f.top, Math.max(0, f.right - f.left), Math.max(0, f.bottom - f.top));
};
