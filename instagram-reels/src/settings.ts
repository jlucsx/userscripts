// ───────────────────────── settings ─────────────────────────

import { CFG, STORE_KEY } from './config';
import type { Ctx, Saved } from './types';

export const loadSettings = (): Saved => {
  const defaults: Saved = { rate: 1, volume: null, captions: false };
  if (!CFG.remember) return defaults;
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
    return {
      rate: CFG.rates.includes(raw.rate) ? raw.rate : 1,
      volume:
        typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : null,
      captions: raw.captions === true,
    };
  } catch {
    return defaults;
  }
};

export const saveSettings = (c: Ctx): void => {
  if (!CFG.remember) return;
  clearTimeout(c.state.saveTimer);
  c.state.saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(
        STORE_KEY,
        JSON.stringify({
          rate: c.state.rate,
          volume: c.state.volumeOverride,
          captions: c.captions.isEnabled(),
        })
      );
    } catch {
      /* storage blocked or full */
    }
  }, 300);
};
