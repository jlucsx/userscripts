// ───────────────────────── captions ─────────────────────────
//
// Live captions from the video's own audio (captureStream → SpeechRecognition).
// Captured audio doesn't depend on the player's mute or volume, so captions
// work on muted reels too.

import { CFG } from '../config';
import { getActiveVideo } from '../finder';
import { saveSettings } from '../settings';
import { disable, listen, stopRecognizer } from './recognizer';
import type { CaptionsApi, CaptionsState, Ctx, SRCtor, SROptions } from '../types';

export const createCaptionsState = (): CaptionsState => {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return {
    SR: w.SpeechRecognition || w.webkitSpeechRecognition,
    enabled: false,
    preparing: false,
    rec: null,
    recVideo: null,
    stream: null,
    finalText: '',
    clearTimer: 0,
    restartTimer: 0,
    restarts: 0,
  };
};

const options = (): SROptions => ({ langs: [CFG.captionLang], processLocally: CFG.captionsOnDeviceOnly });

// Model check/download. install() needs the key press's user activation.
const prepare = async (c: Ctx, video: HTMLVideoElement): Promise<boolean> => {
  const SR = c.cap.SR!;
  if (!CFG.captionsOnDeviceOnly) return true;
  if (typeof SR.available !== 'function') return false; // can't guarantee on-device
  const status = await SR.available(options());
  if (status === 'available') return true;
  if (status !== 'downloadable' && status !== 'downloading') return false;
  c.ui.toast(video, 'Downloading the speech model…', 8000);
  return SR.install!(options());
};

const toggle = async (c: Ctx, video: HTMLVideoElement): Promise<void> => {
  const cap = c.cap;
  if (cap.preparing) return;
  if (cap.enabled) {
    disable(c);
    c.ui.toast(video, 'Captions off');
    return;
  }
  if (typeof cap.SR !== 'function') {
    c.ui.toast(video, 'Captions: no speech recognition in this browser', 2500);
    return;
  }
  cap.preparing = true;
  let ok = false;
  try {
    ok = await prepare(c, video);
  } catch {
    ok = false;
  }
  cap.preparing = false;
  if (!ok) {
    c.ui.toast(video, `Captions: no on-device speech model for ${CFG.captionLang}`, 3000);
    return;
  }
  cap.enabled = true;
  saveSettings(c);
  c.ui.toast(video, 'Captions on');
  listen(c, getActiveVideo(c) || video);
};

// Called when a video starts playing: caption whatever is being watched.
const follow = (c: Ctx, video: HTMLVideoElement): void => {
  if (c.cap.enabled && (video !== c.cap.recVideo || !c.cap.rec)) listen(c, video);
};

// Paused video: stop recognizing (nothing to hear); resumes on play.
const pause = (c: Ctx, video: HTMLVideoElement): void => {
  if (video === c.cap.recVideo) stopRecognizer(c);
};

// Turn captions back on after a reload if the model is already installed.
const restore = async (c: Ctx): Promise<void> => {
  const SR = c.cap.SR;
  if (typeof SR !== 'function') return;
  try {
    if (!CFG.captionsOnDeviceOnly || (await SR.available!(options())) === 'available') {
      c.cap.enabled = true;
      const v = getActiveVideo(c);
      if (v && !v.paused) listen(c, v);
    }
  } catch {
    /* leave off */
  }
};

export const createCaptions = (c: Ctx): CaptionsApi => ({
  toggle: (video) => toggle(c, video),
  follow: (video) => follow(c, video),
  pause: (video) => pause(c, video),
  restore: () => restore(c),
  isEnabled: () => c.cap.enabled,
});
