// ───────────────────────── actions: playback ─────────────────────────

import { CFG } from '../config';
import { findMuteButton } from '../finder';
import { saveSettings } from '../settings';
import { clamp, fmt, hasDuration } from '../util';
import type { Ctx } from '../types';

export const seekTo = (c: Ctx, v: HTMLMediaElement, t: number, label?: string): void => {
  if (!hasDuration(v)) return;
  v.currentTime = clamp(t, 0, Math.max(0, v.duration - 0.05));
  c.ui.toast(v, `${label ? `${label}  ` : ''}${fmt(v.currentTime)} / ${fmt(v.duration)}`);
  c.ui.wake(0);
};

export const seekBy =
  (c: Ctx, d: number) =>
  (v: HTMLMediaElement): void =>
    seekTo(c, v, v.currentTime + d, `${d > 0 ? '+' : '−'}${Math.abs(d)}s`);

// Lands in the middle of the neighbouring frame, so rounding never leaves
// the picture on the same frame.
export const frameStep =
  (c: Ctx, dir: number) =>
  (v: HTMLVideoElement): void => {
    if (!v.paused) v.pause();
    const fps = c.fps.of.get(v) || CFG.fallbackFps;
    const frameNo = Math.floor(v.currentTime * fps + 1e-3);
    seekTo(c, v, (frameNo + dir + 0.5) / fps, dir > 0 ? 'Frame ›' : '‹ Frame');
  };

export const togglePlay = (c: Ctx, v: HTMLMediaElement, anchor: Element = v): void => {
  if (v.paused) {
    v.play().catch(() => {});
    c.ui.toast(anchor, '▶ Play');
  } else {
    v.pause();
    c.ui.toast(anchor, '❚❚ Pause');
  }
};

export const setMuted = (v: HTMLMediaElement, muted: boolean): void => {
  if (v.muted === muted) return;
  findMuteButton(v)?.click(); // keeps Instagram's icon and remembered state in sync
  if (v.muted !== muted) v.muted = muted; // button missing or markup changed
};

export const volumeLabel = (v: HTMLMediaElement): string =>
  v.muted || v.volume === 0 ? '🔇 Muted' : `🔊 ${Math.round(v.volume * 100)}%`;

export const toggleMute = (c: Ctx, v: HTMLMediaElement, anchor: Element = v): void => {
  const unmuting = v.muted;
  setMuted(v, !v.muted);
  if (unmuting && v.volume === 0) {
    v.volume = c.state.lastAudible;
    if (c.state.volumeOverride !== null) {
      c.state.volumeOverride = c.state.lastAudible;
      saveSettings(c);
    }
  }
  c.ui.toast(anchor, volumeLabel(v));
};

// Steps from the real volume even while muted. Up unmutes; down keeps the
// mute state and only mutes when it reaches 0.
export const changeVolume =
  (c: Ctx, dir: number) =>
  (v: HTMLMediaElement, anchor: Element = v): void => {
    const vol = clamp(Math.round((v.volume + dir * CFG.volumeStep) * 100) / 100, 0, 1);
    c.state.volumeOverride = vol;
    v.volume = vol;
    if (vol > 0) c.state.lastAudible = vol;
    if (vol === 0) setMuted(v, true);
    else if (dir > 0) setMuted(v, false);
    saveSettings(c);
    c.ui.toast(anchor, volumeLabel(v));
  };

export const applyRate = (c: Ctx, v: HTMLMediaElement): void => {
  const rate = c.state.rate;
  if (v.playbackRate !== rate) v.playbackRate = rate;
  if (v.defaultPlaybackRate !== rate) v.defaultPlaybackRate = rate; // survives src reloads
};

export const changeRate =
  (c: Ctx, dir: number) =>
  (v: HTMLMediaElement): void => {
    let i = CFG.rates.findIndex((r) => r >= c.state.rate);
    if (i < 0) i = CFG.rates.length - 1;
    c.state.rate = CFG.rates[clamp(i + dir, 0, CFG.rates.length - 1)]!;
    applyRate(c, v);
    saveSettings(c);
    c.ui.toast(v, `Speed ${c.state.rate}×`);
  };
