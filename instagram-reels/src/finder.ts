// ───────────────────────── finding things ─────────────────────────

import { overlapArea } from './util';
import { isWatchable, visibility } from './visibility';
import type { Ctx } from './types';

// The video being watched: the last one that started playing if it is in
// view, otherwise the most visible one in view (playing ones weigh more).
export const getActiveVideo = (c: Ctx): HTMLVideoElement | null => {
  const current = c.state.current;
  if (current?.isConnected && isWatchable(visibility(c, current))) return current;
  let best: HTMLVideoElement | null = null;
  let bestScore = 0;
  for (const v of document.getElementsByTagName('video')) {
    const vis = visibility(c, v);
    if (!isWatchable(vis)) continue;
    const score = vis.area * (v.paused ? 1 : 10);
    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
};

// Largest ancestor that contains only this video: the reel or post card.
export const cardOf = (video: Element): Element => {
  let el = video;
  for (let i = 0; i < 30; i++) {
    const p = el.parentElement;
    if (!p || p === document.body || p.getElementsByTagName('video').length > 1) break;
    el = p;
  }
  return el;
};

// A dialog (share sheet, menu, modal) drawn over at least 20% of the video.
// Side panels such as comments or Messages don't overlap it, so keys keep working.
export const coveredByDialog = (video: Element): boolean => {
  const vr = video.getBoundingClientRect();
  const min = 0.2 * vr.width * vr.height;
  if (!min) return false;
  for (const d of document.querySelectorAll('[role="dialog"]')) {
    if (!d.contains(video) && overlapArea(d.getBoundingClientRect(), vr) > min) return true;
  }
  return false;
};

// Feed posts with several slides: Instagram uses ←/→ to change slides.
// Cached per element: a video doesn't move between carousels.
export const inCarousel = (c: Ctx, video: HTMLVideoElement): boolean => {
  let yes = c.carouselOf.get(video);
  if (yes === undefined) {
    const li = video.closest('li');
    yes = !!li && li.parentElement?.tagName === 'UL' && li.parentElement.childElementCount > 1;
    c.carouselOf.set(video, yes);
  }
  return yes;
};

// Nearest scrollable ancestor (Instagram scrolls reels inside a snap container).
export const scrollerOf = (el: Element): Element => {
  for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
    const oy = getComputedStyle(e).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > e.clientHeight) return e;
  }
  return document.scrollingElement!;
};

// Instagram's mute button sits inside its volume slider, which works in any
// UI language. The aria-label check is a fallback for older markup.
export const findMuteButton = (video: Element): HTMLElement | null => {
  const card = cardOf(video);
  const inSlider = card.querySelector<HTMLElement>('[role="slider"] [role="button"]');
  if (inSlider) return inSlider;
  for (const svg of card.querySelectorAll('svg[aria-label]')) {
    if (/^(audio|o áudio|áudio|sound|som)\b/i.test(svg.getAttribute('aria-label')!)) {
      const btn = svg.closest<HTMLElement>('[role="button"], button');
      if (btn && card.contains(btn)) return btn;
    }
  }
  return null;
};

// Clean, tracking-free link. The shortcode is validated, so nothing from the
// page other than [A-Za-z0-9_-] can reach the clipboard.
export const POST_PATH = /\/(p|reels?|tv)\/([A-Za-z0-9_-]{5,40})\/?$/;
export const canonicalLink = (pathname: string): string | null => {
  const m = POST_PATH.exec(pathname);
  if (!m || m[2] === 'audio') return null;
  return `https://www.instagram.com/${m[1] === 'p' ? 'p' : 'reel'}/${m[2]}/`;
};

export const getVideoLink = (video: Element): string | null => {
  // Feed posts: the post's own permalink inside its <article>.
  const article = video.closest('article');
  if (article) {
    for (const a of article.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      if (a.hostname !== location.hostname) continue;
      const link = canonicalLink(a.pathname);
      if (link) return link;
    }
  }
  // /reels/<code>/, /reel/<code>/, /p/<code>/ and post modals: Instagram
  // keeps the URL on the reel being shown.
  return canonicalLink(location.pathname);
};

// Instagram's own previous/next buttons (stories, carousels). Matched by
// aria-label (English and Portuguese UI); the one nearest what you're
// watching wins, searched inside the post when there is one so the
// stories tray at the top of the feed is never picked by mistake.
export const NAV_LABELS: Record<1 | -1, RegExp> = {
  [1]: /^(next|avançar|próximo|próxima|seguinte)$/i,
  [-1]: /^(previous|go back|back|voltar|anterior)$/i,
};

export const mostVisibleArticle = (c: Ctx): Element | null => {
  let best: Element | null = null;
  let bestArea = 0;
  for (const a of document.querySelectorAll('article')) {
    const { area } = visibility(c, a);
    if (area > bestArea) {
      bestArea = area;
      best = a;
    }
  }
  return best;
};

const labelOf = (el: Element): string =>
  (
    el.getAttribute('aria-label') ||
    el.querySelector('svg[aria-label]')?.getAttribute('aria-label') ||
    ''
  ).trim();

export const findNavButton = (c: Ctx, dir: 1 | -1, video: Element | null): HTMLElement | null => {
  const re = NAV_LABELS[dir];
  const scope: ParentNode =
    video?.closest('article') || (video ? null : mostVisibleArticle(c)) || document;
  const ref = (video || (scope !== document ? (scope as Element) : null))?.getBoundingClientRect();
  const rx = ref ? ref.left + ref.width / 2 : innerWidth / 2;
  const ry = ref ? ref.top + ref.height / 2 : innerHeight / 2;
  let best: HTMLElement | null = null;
  let bestDist = Infinity;
  for (const el of scope.querySelectorAll<HTMLElement>('button, [role="button"]')) {
    const label = labelOf(el);
    if (!re.test(label)) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const dist = Math.hypot(r.left + r.width / 2 - rx, r.top + r.height / 2 - ry);
    if (dist < bestDist) {
      bestDist = dist;
      best = el;
    }
  }
  return best;
};
