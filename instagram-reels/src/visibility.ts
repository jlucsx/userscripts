// How much of an element is on screen.

import type { Ctx, Seen, Vis } from './types';

// Videos are also watched by an IntersectionObserver, which accounts for
// clipping by overflow containers: a carousel slide that has slid aside is
// still inside the viewport geometrically, but nobody can see it.
export const createVisibility = (): Vis => {
  const clipRatio = new WeakMap<Element, number | undefined>();
  const vis: Vis = { clipRatio, observer: null as unknown as IntersectionObserver, onClipChange: () => {} };
  vis.observer = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.target.isConnected) {
          vis.observer.unobserve(en.target);
          clipRatio.delete(en.target);
          continue;
        }
        clipRatio.set(en.target, en.isIntersecting ? en.intersectionRatio : 0);
      }
      vis.onClipChange();
    },
    { threshold: Array.from({ length: 21 }, (_, i) => i / 20) }
  );
  return vis;
};

// The observer's view of a video, which can only lower the geometric ratio.
const knownRatio = (c: Ctx, el: HTMLVideoElement, ratio: number): number => {
  const seen = c.vis.clipRatio.get(el);
  return seen !== undefined && seen < ratio ? seen : ratio;
};

const clippedRatio = (c: Ctx, el: HTMLVideoElement, ratio: number): number => {
  if (!c.vis.clipRatio.has(el)) {
    c.vis.clipRatio.set(el, undefined); // until the observer's first report
    c.vis.observer.observe(el);
  }
  return knownRatio(c, el, ratio);
};

// observe = false: use what the observer already knows, but don't start
// watching a new video (read-only check for code outside the player).
export const visibility = (c: Ctx, el: Element, observe = true): Seen => {
  const r = el.getBoundingClientRect();
  const total = r.width * r.height;
  if (!total) return { area: 0, ratio: 0, r };
  const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
  const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
  let ratio = (w * h) / total;
  if (el instanceof HTMLVideoElement) {
    ratio = observe ? clippedRatio(c, el, ratio) : knownRatio(c, el, ratio);
  }
  return { area: total * ratio, ratio, r };
};

// Clearly in view: at least half of it, or a quarter of the screen for
// videos taller than the viewport. A sliver at the edge doesn't count.
export const isWatchable = ({ ratio, area }: { ratio: number; area: number }): boolean =>
  ratio >= 0.5 || area >= 0.25 * innerWidth * innerHeight;
