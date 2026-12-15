// ───────────────────────── media tracking ─────────────────────────

import { applyRate } from './actions/playback';
import { measureFps } from './fps';
import { saveSettings } from './settings';
import { isVideo } from './util';
import type { Ctx } from './types';

export const applyVolume = (c: Ctx, v: HTMLMediaElement): void => {
  const { volumeOverride, current } = c.state;
  if (volumeOverride !== null && v === current && Math.abs(v.volume - volumeOverride) > 0.005) {
    v.volume = volumeOverride;
  }
};

// Media events don't bubble, but document capture listeners still see them.
const installPlayback = (c: Ctx): void => {
  document.addEventListener(
    'play',
    (e) => {
      if (!isVideo(e.target)) return;
      c.state.current = e.target;
      applyRate(c, c.state.current);
      applyVolume(c, c.state.current);
      measureFps(c, c.state.current);
      c.captions.follow(c.state.current);
      c.ui.wake(0);
    },
    true
  );
  document.addEventListener('pause', (e) => isVideo(e.target) && c.captions.pause(e.target), true);
  for (const type of ['pause', 'seeked', 'loadedmetadata', 'durationchange']) {
    document.addEventListener(type, (e) => isVideo(e.target) && c.ui.wake(0), true);
  }
  // A reused <video> with a new source may have a different frame rate.
  document.addEventListener('emptied', (e) => isVideo(e.target) && c.fps.of.delete(e.target), true);
};

// Instagram applies its own volume when a reel becomes active; keep ours.
const installVolume = (c: Ctx): void => {
  document.addEventListener(
    'volumechange',
    (e) => {
      applyVolume(c, e.target as HTMLMediaElement);
      const current = c.state.current;
      if (e.target === current && current!.volume > 0 && !current!.muted) c.state.lastAudible = current!.volume;
    },
    true
  );

  // Using Instagram's volume slider hands volume control back to Instagram.
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target;
      if (
        c.state.volumeOverride !== null &&
        e.isTrusted &&
        t instanceof Element &&
        t.closest('[role="slider"]') &&
        !t.closest('[role="slider"] [role="button"]')
      ) {
        c.state.volumeOverride = null;
        saveSettings(c);
      }
    },
    true
  );
};

const installFullscreen = (c: Ctx): void => {
  document.addEventListener(
    'fullscreenchange',
    () => {
      const { fsVideo, fsFit } = c.state;
      if (fsVideo && document.fullscreenElement !== fsVideo) {
        fsVideo.controls = false;
        if (fsFit?.[0]) fsVideo.style.setProperty('object-fit', fsFit[0], fsFit[1]);
        else fsVideo.style.removeProperty('object-fit');
        c.state.fsFit = null;
        c.state.fsVideo = null;
      }
      c.ui.wake();
    },
    true
  );
};

const installWake = (c: Ctx): void => {
  const wakeUi = (): void => c.ui.wake();
  document.addEventListener('scroll', wakeUi, { capture: true, passive: true });
  window.addEventListener('resize', wakeUi, { passive: true });
  document.addEventListener('visibilitychange', () => c.ui.wake(0));
};

export const installMediaEvents = (c: Ctx): void => {
  installPlayback(c);
  installVolume(c);
  installFullscreen(c);
  installWake(c);
};
