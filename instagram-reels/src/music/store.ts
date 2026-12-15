// The music's mute and volume are its own (the volume keys on a photo post
// never change the videos' volume) and are remembered on their own key, so the
// player's saved settings ({ rate, volume, captions }) keep their old format.

import { CFG, STORE_KEY } from '../config';

const KEY = `${STORE_KEY}.music`;

export interface MusicPrefs {
  muted: boolean;
  volume: number;
}

export const loadPrefs = (): MusicPrefs => {
  const prefs = { muted: false, volume: 1 };
  if (!CFG.remember) return prefs;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}') || {};
    if (raw.muted === true) prefs.muted = true;
    if (typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1) prefs.volume = raw.volume;
  } catch {
    /* unreadable: defaults */
  }
  return prefs;
};

export const savePrefs = (prefs: MusicPrefs): void => {
  if (!CFG.remember) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ muted: prefs.muted, volume: prefs.volume }));
  } catch {
    /* storage blocked or full */
  }
};
