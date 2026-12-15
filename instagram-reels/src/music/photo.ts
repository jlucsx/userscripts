// Which photo post is being looked at.

import { POST_PATH, coveredByDialog } from '../finder';
import type { Ctx } from '../types';
import { isWatchable, visibility } from '../visibility';
import { shownSeen } from './shown';
import type { Photo } from './state';

const MIN_SIDE = 320; // post photos are 640–1440px; avatars and icons are smaller
const GRID_TILE = 'a[href*="/p/"], a[href*="/reel/"], a[href*="/reels/"]';

// How much of el clearly shows: on screen, not clipped away (a carousel's
// frame hides the slides beside the one shown) and not under a dialog; 0 if
// not clearly in view. The quick on-screen check first: clipping only shrinks.
const shownArea = (c: Ctx, el: Element): number => {
  if (!isWatchable(visibility(c, el, false))) return 0;
  const seen = shownSeen(el);
  return isWatchable(seen) && !coveredByDialog(el) ? seen.area : 0;
};

// A video being watched wins (clearly in view, or in picture-in-picture):
// then there is no photo to play music for. Read-only: unlike
// getActiveVideo, it never starts observing a video.
const videoInView = (c: Ctx): boolean => {
  if (document.pictureInPictureElement) return true;
  for (const v of document.getElementsByTagName('video')) if (shownArea(c, v)) return true;
  return false;
};

// Big enough to be a post, and not a thumbnail linking to one (profile grid,
// "More posts", explore).
const isPostPhoto = (img: HTMLImageElement): boolean =>
  img.naturalWidth >= MIN_SIDE && img.naturalHeight >= MIN_SIDE && !img.closest(GRID_TILE);

const photoCode = (pathname: string): string | null => {
  const m = POST_PATH.exec(pathname);
  return m && m[1] === 'p' ? m[2]! : null;
};

// Feed posts: the permalink inside the post's <article>. Post pages and post
// modals: the URL.
const postCode = (img: Element): string | null => {
  const article = img.closest('article');
  if (article) {
    for (const a of article.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      if (a.hostname !== location.hostname) continue;
      const code = photoCode(a.pathname);
      if (code) return code;
    }
  }
  return photoCode(location.pathname);
};

// The most visible post photo, clearly in view and not under a dialog (the
// feed behind an open post doesn't count). Stories are left alone.
export const findActivePhoto = (c: Ctx): Photo | null => {
  if (location.pathname.startsWith('/stories/') || videoInView(c)) return null;
  let best: HTMLImageElement | null = null;
  let bestArea = 0;
  for (const img of document.getElementsByTagName('img')) {
    const area = isPostPhoto(img) ? shownArea(c, img) : 0;
    if (area <= bestArea) continue;
    best = img;
    bestArea = area;
  }
  const code = best && postCode(best);
  return best && code ? { img: best, code } : null;
};

/** Still a good target for keys and clicks: connected and clearly in view. */
export const stillInView = (c: Ctx, img: Element): boolean => img.isConnected && shownArea(c, img) > 0;
