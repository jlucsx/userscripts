// Seek bar: hover, tip, drag, wheel, buffered range, progress.

import type { Box, Ctx } from '../types';
import { CFG } from '../config';
import { clamp, hasDuration, fmt } from '../util';
import { inCarousel, scrollerOf } from '../finder';
import { frameOf, theaterOn } from './theater';
import { wake } from './loop';

export const setHover = (c: Ctx, on: boolean): void => {
  const u = c.u;
  const els = u.els!;
  u.hover = on;
  const big = on || u.dragging;
  els.track.style.height = big ? '6px' : '3px';
  els.knob.style.opacity = big ? '1' : '0';
  els.tip.style.display = big ? 'block' : 'none';
  if (big) u.lastP = -1; // redraw the knob
};

export const pointerPos = (c: Ctx, e: { clientX: number }): { x: number; p: number } => {
  const r = c.u.els!.bar.getBoundingClientRect();
  const x = clamp(e.clientX - r.left, 0, r.width);
  return { x, p: r.width ? x / r.width : 0 };
};

export const showTip = (c: Ctx, e: { clientX: number }): void => {
  const u = c.u;
  u.lastPointerX = e.clientX;
  const v = u.dragVideo || u.target;
  if (!v || !hasDuration(v)) return;
  const { x, p } = pointerPos(c, e);
  u.els!.tip.textContent = fmt(p * v.duration);
  u.els!.tip.style.left = `${x}px`;
};

// The video under a still pointer changed (next reel): recompute the time.
export const refreshTip = (c: Ctx): void => {
  const u = c.u;
  if (u.hover && u.lastPointerX !== null && u.shown) showTip(c, { clientX: u.lastPointerX });
};

export const scrub = (c: Ctx, e: { clientX: number }): void => {
  const u = c.u;
  const v = u.dragVideo;
  if (!v || !hasDuration(v)) return;
  u.dragTime = clamp(pointerPos(c, e).p * v.duration, 0, Math.max(0, v.duration - 0.05));
  if (typeof v.fastSeek === 'function') v.fastSeek(u.dragTime);
  else v.currentTime = u.dragTime;
};

export const endDrag = (c: Ctx, e: PointerEvent): void => {
  const u = c.u;
  if (!u.dragging) return;
  u.dragging = false;
  if (u.dragVideo?.isConnected && hasDuration(u.dragVideo)) u.dragVideo.currentTime = u.dragTime;
  u.dragVideo = null;
  const bar = u.els!.bar;
  if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
  const r = bar.getBoundingClientRect();
  setHover(
    c,
    e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
  );
  wake(c);
};

// The bar sits on top of Instagram's scroller, so pass wheel scrolling
// through: forward this tick, then let the next ticks reach Instagram directly.
export const onWheel = (c: Ctx, e: WheelEvent): void => {
  const u = c.u;
  e.preventDefault();
  e.stopPropagation();
  u.els!.bar.style.pointerEvents = 'none';
  clearTimeout(u.wheelTimer);
  u.wheelTimer = setTimeout(() => {
    u.els!.bar.style.pointerEvents = 'auto';
  }, 400);
  const v = u.target;
  if (!v || u.dragging) return;
  const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1;
  scrollerOf(v).scrollBy({ top: e.deltaY * unit, left: e.deltaX * unit });
};

export const hide = (c: Ctx): void => {
  const u = c.u;
  if (!u.shown) return;
  u.shown = false;
  u.els!.bar.style.display = 'none';
  u.lastGeom = '';
};

export const drawBuffered = (c: Ctx): void => {
  const u = c.u;
  const v = u.target;
  if (!v || !hasDuration(v)) return;
  const t = v.currentTime;
  const b = v.buffered;
  let end = 0;
  for (let i = 0; i < b.length; i++) {
    if (b.start(i) <= t + 0.5 && b.end(i) >= t) {
      end = b.end(i);
      break;
    }
  }
  const f = Math.round(clamp(end / v.duration, 0, 1) * 1000) / 1000;
  if (f === u.lastBuf) return;
  u.lastBuf = f;
  u.els!.buf.style.transform = `scaleX(${f})`;
};

// Carousel slides animate sideways. Show the bar only once the video's slide
// is fully in view and has stopped moving, so it never flashes or slides
// across the post while slides change. (Vertical page scrolling doesn't count.)
export const slideSettled = (c: Ctx, v: HTMLVideoElement, r: Box): boolean => {
  const u = c.u;
  if (!inCarousel(c, v)) return true;
  const seen = c.vis.clipRatio.get(v);
  if (seen === undefined || seen < 0.9) {
    u.settleVideo = null;
    return false;
  }
  const now = performance.now();
  if (v !== u.settleVideo || Math.abs(r.left - u.settleX) > 0.5) {
    u.settleVideo = v;
    u.settleX = r.left;
    u.settledAt = now;
  }
  if (now - u.settledAt < 150) {
    wake(c, 200); // keep checking until it settles
    return false;
  }
  return true;
};

const placeBar = (c: Ctx, r: Box): boolean => {
  const u = c.u;
  const bar = u.els!.bar;
  const bottom = Math.min(r.bottom, innerHeight);
  const geom = `${r.left}|${bottom}|${r.width}`;
  let moved = false;
  if (geom !== u.lastGeom) {
    moved = u.lastGeom !== '';
    u.lastGeom = geom;
    u.lastP = -1;
    u.barWidth = r.width;
    bar.style.width = `${r.width}px`;
    bar.style.transform = `translate(${r.left}px, ${bottom - CFG.barHeight}px)`;
  }
  return moved;
};

export const drawBar = (c: Ctx): boolean => {
  const u = c.u;
  const v = u.dragVideo || u.target;
  if (!v || u.covered || document.fullscreenElement || !hasDuration(v)) {
    hide(c);
    return false;
  }
  const { r, watchable } = frameOf(c, v);
  if (!watchable) {
    hide(c);
    return false;
  }
  if (!u.dragging && !(theaterOn(c) && v === u.theaterVideo) && !slideSettled(c, v, r)) {
    hide(c);
    return false;
  }

  const moved = placeBar(c, r);
  if (!u.shown) {
    u.shown = true;
    u.els!.bar.style.display = 'block';
  }
  drawProgress(c);
  return moved;
};

// Progress only: no layout reads. Driven by new video frames while playing.
export const drawProgress = (c: Ctx): void => {
  const u = c.u;
  const v = u.dragVideo || u.target;
  if (!u.shown || !v || !hasDuration(v)) return;
  const p = clamp((u.dragging ? u.dragTime : v.currentTime) / v.duration, 0, 1);
  if (p === u.lastP) return;
  u.lastP = p;
  u.els!.fill.style.transform = `scaleX(${p})`;
  if (u.hover || u.dragging) u.els!.knob.style.transform = `translateX(${p * u.barWidth - 6}px)`;
};

// One callback per presented video frame (~30/s), instead of every display
// frame (up to 180/s on high-refresh screens). Paused video: no callbacks.
export const followProgress = (c: Ctx, v: HTMLVideoElement | null): void => {
  const u = c.u;
  if (v === u.progressVideo) return;
  if (u.progressReq && typeof u.progressVideo?.cancelVideoFrameCallback === 'function') {
    u.progressVideo.cancelVideoFrameCallback(u.progressReq);
  }
  u.progressVideo = v;
  u.progressReq = 0;
  if (!v || typeof v.requestVideoFrameCallback !== 'function') return;
  const onFrame = (): void => {
    if (u.progressVideo !== v) return;
    if (!u.rafId) drawProgress(c); // the frame loop draws it when it's running
    u.progressReq = v.requestVideoFrameCallback(onFrame);
  };
  u.progressReq = v.requestVideoFrameCallback(onFrame);
};
