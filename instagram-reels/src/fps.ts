// ───────────────────────── frame rate ─────────────────────────

import { clamp } from './util';
import type { Ctx } from './types';

// Measured from presented frames: the smallest gap between two frames is one
// frame (dropped frames only make gaps larger).
export const measureFps = (c: Ctx, v: HTMLVideoElement): void => {
  const { of: fpsOf, measuring } = c.fps;
  if (fpsOf.has(v) || measuring.has(v) || typeof v.requestVideoFrameCallback !== 'function') return;
  measuring.add(v);
  let last = -1;
  let best = Infinity;
  let samples = 0;
  const onFrame = (_now: number, meta: VideoFrameCallbackMetadata): void => {
    if (!v.isConnected) {
      measuring.delete(v);
      return;
    }
    if (last >= 0) {
      const gap = meta.mediaTime - last;
      if (gap > 0.004 && gap < best) best = gap;
      samples++;
    }
    last = meta.mediaTime;
    if (samples < 20) {
      v.requestVideoFrameCallback(onFrame);
      return;
    }
    measuring.delete(v);
    if (best < Infinity) fpsOf.set(v, clamp(Math.round(1 / best), 10, 120));
  };
  v.requestVideoFrameCallback(onFrame);
};
