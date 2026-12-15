// ───────────────────────── actions: view ─────────────────────────

import { CFG } from '../config';
import type { Ctx } from '../types';

// Instagram styles its <video> with object-fit: cover, which also crops in
// fullscreen. Override it inline while fullscreen and restore it after.
export const enterFullscreen = (c: Ctx, v: HTMLVideoElement): void => {
  v.requestFullscreen()
    .then(() => {
      c.state.fsVideo = v;
      c.state.fsFit = [v.style.getPropertyValue('object-fit'), v.style.getPropertyPriority('object-fit')];
      v.style.setProperty('object-fit', 'contain', 'important');
      v.controls = true; // native controls while fullscreen
    })
    .catch(() => c.ui.toast(v, 'Fullscreen unavailable'));
};

export const toggleFullscreen = (c: Ctx, v: HTMLVideoElement): void => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else enterFullscreen(c, v);
};

// Shift+F: normal (1×) → 1.35× → 1.75× → fullscreen (2×) → normal.
export const theater = (c: Ctx, v: HTMLVideoElement): void => {
  const back = (): void => {
    c.ui.closeTheater();
    c.ui.toast(v, 'Normal size');
  };
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
    back();
    return;
  }
  const next = c.ui.theaterStep() + 1;
  if (next >= CFG.theaterSteps.length) return back();
  const t = CFG.theaterSteps[next]!;
  if (t >= 1) {
    c.ui.closeTheater();
    enterFullscreen(c, v);
    return;
  }
  c.ui.setTheater(v, next);
  c.ui.toast(v, `Size ${Math.round((1 + t) * 100) / 100}×`);
};

export const closeTheater = (c: Ctx, v: HTMLVideoElement): void => {
  c.ui.closeTheater();
  c.ui.toast(v, 'Normal size');
};

export const togglePip = (c: Ctx, v: HTMLVideoElement): void => {
  if (document.pictureInPictureElement) {
    document.exitPictureInPicture().catch(() => {});
    return;
  }
  if (!document.pictureInPictureEnabled || typeof v.requestPictureInPicture !== 'function') {
    c.ui.toast(v, 'Picture-in-picture unavailable');
    return;
  }
  v.disablePictureInPicture = false;
  v.requestPictureInPicture().catch(() => c.ui.toast(v, 'Picture-in-picture unavailable'));
};
