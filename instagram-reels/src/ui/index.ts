// The `ui` object the rest of the script uses.

import type { Ctx, UiApi } from '../types';
import { wake } from './loop';
import { setCaption, toast, toggleHelp } from './overlays';
import { closeTheater, setTheater, theaterOn } from './theater';

export const createUi = (c: Ctx): UiApi => ({
  wake: (ms) => wake(c, ms),
  toast: (anchor, text, ms) => toast(c, anchor, text, ms),
  toggleHelp: (text) => toggleHelp(c, text),
  setCaption: (video, text) => setCaption(c, video, text),
  setTheater: (v, step) => setTheater(c, v, step),
  closeTheater: () => closeTheater(c),
  theaterOn: () => theaterOn(c),
  theaterStep: () => c.u.theaterStep,
  hooks: c.u.hooks,
});
