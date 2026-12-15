// ───────────────────────── state ─────────────────────────

import type { Saved, State } from './types';

export const createState = (saved: Saved): State => ({
  rate: saved.rate, // speed carried to every video
  volumeOverride: saved.volume, // set by the volume keys; null = Instagram decides
  current: null, // last video that started playing
  fsVideo: null, // video we put in fullscreen
  fsFit: null,
  lastAudible: 0.5, // volume to come back to when unmuting from 0
  pendingCopy: null,
  navButton: null, // found by the previous/next check, clicked by its handler
  saveTimer: 0,
});
