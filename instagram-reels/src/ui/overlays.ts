// Toast, help panel and captions: placed over the video they belong to.

import type { Ctx } from '../types';
import { frameOf } from './theater';
import { ensure } from './build';
import { wake } from './loop';

// Keeps the toast centred on its video while the page scrolls.
export const placeToast = (c: Ctx): void => {
  const u = c.u;
  if (!u.toastVideo) return;
  const { r, watchable } = frameOf(c, u.toastVideo);
  if (!watchable) {
    // e.g. its carousel slide moved away: don't follow it off the post
    u.toastVideo = null;
    u.els!.toastEl.style.opacity = '0';
    return;
  }
  const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
  const y = Math.round((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2);
  const geom = `${x}|${y}`;
  if (geom === u.toastGeom) return;
  u.toastGeom = geom;
  u.els!.toastEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
};

// The help panel stays open until toggled off and sits at the top of the
// video being watched, following it from reel to reel.
export const placeHelp = (c: Ctx): void => {
  const u = c.u;
  const v = u.dragVideo || u.target;
  const visible = u.helpOpen && !!v && !u.covered && !document.fullscreenElement;
  if (visible !== u.helpShown) {
    u.helpShown = visible;
    u.els!.helpEl.style.opacity = visible ? '1' : '0';
  }
  if (!visible) return;
  const { r } = frameOf(c, v!);
  const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
  const y = Math.round(Math.max(r.top, 0) + 16);
  const geom = `${x}|${y}`;
  if (geom === u.helpGeom) return;
  u.helpGeom = geom;
  u.els!.helpEl.style.transform = `translate(${x}px, ${y}px) translateX(-50%)`;
};

// Captions sit near the bottom of the captioned video, above the seek bar.
export const placeCaption = (c: Ctx): void => {
  const u = c.u;
  const v = u.captionVideo;
  const visible =
    !!u.captionText &&
    !!v &&
    v.isConnected &&
    !(v === u.target && u.covered) &&
    !document.fullscreenElement &&
    frameOf(c, v).watchable;
  if (visible !== u.captionShown) {
    u.captionShown = visible;
    u.els!.captionEl.style.opacity = visible ? '1' : '0';
  }
  if (!visible) return;
  const { r } = frameOf(c, v!);
  const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
  const y = Math.round(Math.min(r.bottom, innerHeight) - 56);
  const geom = `${x}|${y}|${r.width}`;
  if (geom === u.captionGeom) return;
  u.captionGeom = geom;
  u.els!.captionEl.style.maxWidth = `${Math.round(r.width * 0.9)}px`;
  u.els!.captionEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
};

export const setCaption = (c: Ctx, video: HTMLVideoElement | null, text: string): void => {
  const u = c.u;
  if (!ensure(c)) return;
  if (video !== u.captionVideo) u.captionGeom = '';
  u.captionVideo = video;
  if (text !== u.captionText) {
    u.captionText = text;
    u.els!.captionEl.textContent = text;
  }
  placeCaption(c);
};

export const toggleHelp = (c: Ctx, text: string): void => {
  const u = c.u;
  if (!ensure(c)) return;
  u.helpOpen = !u.helpOpen;
  if (u.helpOpen) {
    u.els!.helpEl.textContent = text;
    u.helpGeom = '';
  }
  u.lastSlow = 0; // make sure the target is fresh before placing
  placeHelp(c);
  wake(c, 0);
};

export const toast = (c: Ctx, anchor: Element, text: string, ms = 700): void => {
  const u = c.u;
  if (!ensure(c) || document.fullscreenElement) return;
  u.els!.toastEl.textContent = text;
  u.toastVideo = anchor;
  u.toastGeom = '';
  placeToast(c);
  if (u.toastVideo) u.els!.toastEl.style.opacity = '1';
  clearTimeout(u.toastTimer);
  u.toastTimer = setTimeout(() => {
    u.toastVideo = null;
    u.els!.toastEl.style.opacity = '0';
  }, ms);
};
