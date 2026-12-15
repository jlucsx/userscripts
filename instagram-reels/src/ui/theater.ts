// Theater: the video painted bigger on a canvas over a dimmed page.

import type { Box, Ctx, Frame } from '../types';
import { CFG } from '../config';
import { visibility, isWatchable } from '../visibility';
import { ensure } from './build';
import { wake } from './loop';

export const theaterOn = (c: Ctx): boolean => c.u.theaterStep >= 0;

// Where a video is drawn: the theater canvas, or the <video> itself.
export const frameOf = (c: Ctx, v: Element): Frame => {
  const u = c.u;
  if (theaterOn(c) && v === u.theaterVideo && u.theaterRect && !document.fullscreenElement) {
    return { r: u.theaterRect, watchable: true };
  }
  const hit = u.memo?.get(v);
  if (hit) return hit;
  const vis = visibility(c, v);
  const res = { r: vis.r, watchable: isWatchable(vis) };
  u.memo?.set(v, res);
  return res;
};

export const resetGeoms = (c: Ctx): void => {
  const u = c.u;
  u.lastGeom = '';
  u.helpGeom = '';
  u.captionGeom = '';
  u.toastGeom = '';
};

// Always the whole frame. The canvas already has the video's shape; the
// letterbox only absorbs rounding.
export const paintTheater = (c: Ctx): void => {
  const v = c.u.theaterVideo;
  if (!v || v.readyState < 2 || !v.videoWidth) return;
  const { canvas, paint2d } = c.u.els!;
  const cw = canvas.width;
  const ch = canvas.height;
  const k = Math.min(cw / v.videoWidth, ch / v.videoHeight);
  const w = v.videoWidth * k;
  const h = v.videoHeight * k;
  paint2d.fillRect(0, 0, cw, ch);
  paint2d.drawImage(v, (cw - w) / 2, (ch - h) / 2, w, h);
};

const theaterBox = (c: Ctx): Box => {
  const t = CFG.theaterSteps[c.u.theaterStep]!;
  const v = c.u.theaterVideo!;
  const n = v.getBoundingClientRect();
  const vw = v.videoWidth || n.width || 9;
  const vh = v.videoHeight || n.height || 16;
  const lerp = (a: number, b: number): number => a + (b - a) * t;
  const fit = (bw: number, bh: number): number => Math.min(bw / vw, bh / vh);
  const k = Math.max(fit(n.width, n.height), lerp(fit(n.width, n.height), fit(innerWidth, innerHeight)));
  const w = Math.max(1, Math.round(vw * k));
  const h = Math.max(1, Math.round(vh * k));
  const left = Math.round((innerWidth - w) / 2);
  const top = Math.round((innerHeight - h) / 2);
  return { left, top, width: w, height: h, right: left + w, bottom: top + h };
};

// The whole frame, scaled from "fits the player's box" (t = 0) to "fits the
// window" (t = 1), centred in the window.
export const layoutTheater = (c: Ctx): void => {
  const u = c.u;
  const box = theaterBox(c);
  const { left, top, width: w, height: h } = box;
  const geom = `${w}|${h}|${left}|${top}`;
  if (geom === u.theaterGeom) return;
  u.theaterGeom = geom;
  u.theaterRect = box;
  const canvas = u.els!.canvas;
  Object.assign(canvas.style, {
    left: `${left}px`,
    top: `${top}px`,
    width: `${w}px`,
    height: `${h}px`,
  });
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.min(4096, Math.round(w * dpr)); // resizing clears the canvas…
  canvas.height = Math.min(4096, Math.round(h * dpr));
  paintTheater(c); // …so repaint right away
  resetGeoms(c);
};

// Copy each new video frame (requestVideoFrameCallback: no wasted paints).
export const stopPainting = (c: Ctx): void => {
  const u = c.u;
  if (!u.paintReq) return;
  if (typeof u.paintVideo?.cancelVideoFrameCallback === 'function') {
    u.paintVideo.cancelVideoFrameCallback(u.paintReq);
  } else {
    cancelAnimationFrame(u.paintReq);
  }
  u.paintReq = 0;
  u.paintVideo = null;
};

export const startPainting = (c: Ctx): void => {
  const u = c.u;
  stopPainting(c);
  const v = u.theaterVideo;
  if (!v) return;
  const perFrame = typeof v.requestVideoFrameCallback === 'function';
  const next = (cb: () => void): number =>
    perFrame ? v.requestVideoFrameCallback(cb) : requestAnimationFrame(cb);
  const onFrame = (): void => {
    if (u.theaterVideo !== v) return;
    paintTheater(c);
    u.paintReq = next(onFrame);
  };
  u.paintVideo = v;
  u.paintReq = next(onFrame);
};

export const showTheater = (c: Ctx, v: HTMLVideoElement): void => {
  const u = c.u;
  u.els!.theaterEl.style.display = 'block';
  if (v !== u.theaterVideo) {
    u.theaterVideo = v;
    u.theaterGeom = '';
    startPainting(c);
  } else if (!u.paintReq) {
    startPainting(c);
  }
  layoutTheater(c);
};

export const closeTheater = (c: Ctx): void => {
  const u = c.u;
  u.theaterStep = -1;
  stopPainting(c);
  u.theaterVideo = null;
  u.theaterRect = null;
  u.theaterGeom = '';
  if (u.els) u.els.theaterEl.style.display = 'none';
  resetGeoms(c);
  wake(c);
};

export const setTheater = (c: Ctx, v: HTMLVideoElement, step: number): void => {
  if (!ensure(c)) return;
  c.u.theaterStep = step;
  c.u.theaterGeom = '';
  showTheater(c, v);
  wake(c);
};

export const theaterUpkeep = (c: Ctx): void => {
  const u = c.u;
  const target = u.target;
  if (!target) closeTheater(c); // left the videos (profile, explore…)
  else if (document.fullscreenElement) u.els!.theaterEl.style.display = 'none';
  else {
    if (target !== u.theaterVideo) u.theaterGeom = ''; // next reel: follow it
    showTheater(c, target);
    if (target.paused) paintTheater(c); // seeks while paused
  }
};
