// Mute and volume for the music, with the same steps and toasts as for
// videos, but on the music's own settings: the videos' volume is untouched.

import { volumeLabel } from '../actions/playback';
import { CFG } from '../config';
import type { Ctx, MusicTarget } from '../types';
import { clamp } from '../util';
import type { MusicState } from './state';

export const muteMusic = (c: Ctx, m: MusicState, t: MusicTarget): void => {
  const a = t.audio;
  a.muted = !a.muted;
  if (!a.muted && a.volume === 0) a.volume = m.lastAudible;
  c.ui.toast(t.anchor, volumeLabel(a));
};

// Up unmutes; down keeps the mute state and only mutes when it reaches 0.
export const stepMusicVolume = (c: Ctx, m: MusicState, t: MusicTarget, dir: number): void => {
  const a = t.audio;
  const vol = clamp(Math.round((a.volume + dir * CFG.volumeStep) * 100) / 100, 0, 1);
  a.volume = vol;
  if (vol > 0) m.lastAudible = vol;
  if (vol === 0) a.muted = true;
  else if (dir > 0) a.muted = false;
  c.ui.toast(t.anchor, volumeLabel(a));
};
