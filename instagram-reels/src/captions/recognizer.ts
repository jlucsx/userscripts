// ───────────────────────── captions: recognizer ─────────────────────────

import { CFG } from '../config';
import { saveSettings } from '../settings';
import type { Ctx, SRInstance } from '../types';

const FATAL = new Set([
  'not-allowed',
  'service-not-allowed',
  'language-not-supported',
  'audio-capture',
  'network',
]);
const MAX_CHARS = 110; // about two lines

type Capturable = HTMLVideoElement & { captureStream(): MediaStream };

// Last ~two lines, cut at a word boundary.
export const tail = (text: string): string => {
  if (text.length <= MAX_CHARS) return text;
  const cut = text.slice(-MAX_CHARS);
  const space = cut.indexOf(' ');
  return space > 0 && space < 20 ? cut.slice(space + 1) : cut;
};

export const render = (c: Ctx, interim: string): void => {
  const cap = c.cap;
  c.ui.setCaption(cap.recVideo, tail(`${cap.finalText} ${interim}`.trim()));
  clearTimeout(cap.clearTimer);
  cap.clearTimer = setTimeout(() => {
    cap.finalText = '';
    c.ui.setCaption(cap.recVideo, '');
  }, 3500);
};

export const stopRecognizer = (c: Ctx): void => {
  const cap = c.cap;
  clearTimeout(cap.restartTimer);
  if (!cap.rec) return;
  cap.rec.onresult = cap.rec.onerror = cap.rec.onend = null;
  try {
    cap.rec.abort();
  } catch {
    /* already stopped */
  }
  cap.rec = null;
};

export const stop = (c: Ctx): void => {
  const cap = c.cap;
  stopRecognizer(c);
  clearTimeout(cap.clearTimer);
  cap.stream?.getTracks().forEach((t) => t.stop());
  cap.stream = null;
  cap.recVideo = null;
  cap.finalText = '';
  c.ui.setCaption(null, '');
};

export const disable = (c: Ctx, video?: HTMLVideoElement | null, message?: string): void => {
  c.cap.enabled = false;
  stop(c);
  saveSettings(c);
  if (message && video) c.ui.toast(video, message, 2500);
};

// Starts capturing a new video when needed; false when capture failed.
const attach = (c: Ctx, video: HTMLVideoElement): boolean => {
  const cap = c.cap;
  if (video !== cap.recVideo || !cap.stream) {
    stop(c);
    try {
      cap.stream = (video as Capturable).captureStream();
    } catch {
      disable(c, video, 'Captions unavailable for this video');
      return false;
    }
    cap.recVideo = video;
    cap.restarts = 0;
  }
  return true;
};

// The audio track appears once the player has buffered audio.
const waitForAudio = (c: Ctx, video: HTMLVideoElement): void => {
  const cap = c.cap;
  const s = cap.stream!;
  s.addEventListener(
    'addtrack',
    () => s === cap.stream && cap.enabled && cap.recVideo === video && !cap.rec && listen(c, video),
    { once: true }
  );
};

const onResult = (c: Ctx, r: SRInstance): void => {
  const cap = c.cap;
  r.onresult = (e) => {
    cap.restarts = 0;
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i]!;
      const said = res[0].transcript.trim();
      if (res.isFinal) cap.finalText = tail(`${cap.finalText} ${said}`.trim());
      else interim += ` ${said}`;
    }
    render(c, interim.trim());
  };
};

const onErrorAndEnd = (c: Ctx, r: SRInstance, video: HTMLVideoElement): void => {
  const cap = c.cap;
  r.onerror = (e) => {
    if (FATAL.has(e.error)) disable(c, cap.recVideo, `Captions stopped (${e.error})`);
  };
  // Continuous recognition still ends now and then (silence, time limits):
  // restart it while the video keeps playing.
  r.onend = () => {
    if (cap.rec !== r) return;
    cap.rec = null;
    if (cap.enabled && cap.recVideo === video && !video.paused && cap.restarts++ < 30) {
      cap.restartTimer = setTimeout(() => !cap.rec && listen(c, video), 250);
    }
  };
};

const makeRecognizer = (c: Ctx, video: HTMLVideoElement): SRInstance => {
  const r = new c.cap.SR!();
  r.lang = CFG.captionLang;
  r.continuous = true;
  r.interimResults = true;
  if ('processLocally' in r) r.processLocally = CFG.captionsOnDeviceOnly;
  onResult(c, r);
  onErrorAndEnd(c, r, video);
  return r;
};

export const listen = (c: Ctx, video: HTMLVideoElement | null): void => {
  const cap = c.cap;
  if (!cap.enabled || !video?.isConnected) return;
  if (!attach(c, video)) return;
  stopRecognizer(c);
  const audio = cap.stream!.getAudioTracks().find((t) => t.readyState === 'live');
  if (!audio) {
    waitForAudio(c, video);
    return;
  }

  const r = makeRecognizer(c, video);
  cap.rec = r;
  try {
    r.start(audio);
  } catch {
    cap.rec = null;
    disable(c, video, 'Captions unavailable in this browser');
  }
};
