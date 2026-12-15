// The frame loop (while something moves) and the idle tick (while playing).

import type { Ctx } from '../types';
import { getActiveVideo, coveredByDialog } from '../finder';
import { measureFps } from '../fps';
import { drawBar, drawBuffered, followProgress, refreshTip } from './bar';
import { placeCaption, placeHelp, placeToast } from './overlays';
import { theaterOn, theaterUpkeep } from './theater';
import { ensure } from './build';

// Every 250ms: which video is being watched, is it covered, how much is
// buffered. Shared by the frame loop and the idle tick.
export const slowWork = (c: Ctx): void => {
  const u = c.u;
  const next = getActiveVideo(c);
  if (next !== u.target) {
    u.target = next;
    u.lastGeom = '';
    u.lastBuf = -1;
    if (u.target) measureFps(c, u.target);
    followProgress(c, u.target);
    refreshTip(c);
  }
  u.covered = !!u.target && coveredByDialog(u.target);
  drawBuffered(c);
};

// While a video plays and nothing moves, a cheap check 4×/s replaces the
// frame loop: it re-picks the video, keeps overlays placed, and starts the
// frame loop only if something moved (a layout shift no event told us
// about). With nothing playing it stops; play/scroll/resize/seek restart it.
export const tick = (c: Ctx): void => {
  const u = c.u;
  u.tickTimer = 0;
  if (document.hidden) return; // visibilitychange restarts it
  if (!u.rafId && ensure(c)) {
    u.memo = new Map();
    u.lastSlow = performance.now();
    slowWork(c);
    if (theaterOn(c)) theaterUpkeep(c);
    const moved = drawBar(c);
    if (u.helpOpen || u.helpShown) placeHelp(c);
    if (u.captionText || u.captionShown) placeCaption(c);
    u.memo = null;
    if (moved) wake(c, 400);
  }
  u.tickTimer = u.rafId || (u.target && !u.target.paused) ? setTimeout(() => tick(c), 250) : 0;
};

// Runs every display frame only while something moves (scroll, resize,
// slide change, drag) and briefly after interactions. Otherwise idle.
export const frame = (c: Ctx, now: number): void => {
  const u = c.u;
  u.rafId = 0;
  u.memo = new Map();
  if (now - u.lastSlow > 250) {
    u.lastSlow = now;
    slowWork(c);
  }
  if (theaterOn(c)) theaterUpkeep(c);
  drawBar(c);
  if (u.helpOpen || u.helpShown) placeHelp(c);
  if (u.captionText || u.captionShown) placeCaption(c);
  if (u.toastVideo) placeToast(c);
  u.memo = null;
  // (!rafId: something above may already have called wake() this frame)
  if (!u.rafId && (u.dragging || now < u.awakeUntil)) {
    u.rafId = requestAnimationFrame((t) => frame(c, t));
  }
};

// ms = how long to keep following motion; 0 = a single redraw.
export const wake = (c: Ctx, ms = 400): void => {
  const u = c.u;
  u.awakeUntil = Math.max(u.awakeUntil, performance.now() + ms);
  if (!u.rafId && !document.hidden && ensure(c)) {
    u.lastSlow = 0; // re-pick the target on the first frame
    u.rafId = requestAnimationFrame((t) => frame(c, t));
  }
  if (!u.tickTimer && !document.hidden) u.tickTimer = setTimeout(() => tick(c), 250);
};
