// Entry point: one instance per page, then the same start-up order as the
// original single-file script (see docs/instagram-reels/architecture.md).

import { installCopyHandler } from './actions/clipboard';
import { togglePlay } from './actions/playback';
import { createCaptions, createCaptionsState } from './captions/index';
import { CFG } from './config';
import { createActions } from './keyboard/bindings';
import { installKeyboard } from './keyboard/listeners';
import { installMediaEvents } from './media-events';
import { startMusic } from './music/index';
import { loadSettings } from './settings';
import { createState } from './state';
import type { CaptionsApi, CaptionsState, Ctx, MusicApi, Saved, UiApi, Vis } from './types';
import { createUi } from './ui/index';
import { createUiState } from './ui/state';
import { createVisibility } from './visibility';

const INSTANCE = Symbol.for('jlucsx.instagramReelsPlayer');

// One instance per page, even if the script is installed twice.
const claimPage = (): boolean => {
  if ((window as unknown as Record<symbol, unknown>)[INSTANCE]) return false;
  Object.defineProperty(window, INSTANCE, { value: true });
  return true;
};

const noMusic: MusicApi = {
  keyTarget: () => null,
  togglePlay: () => {},
  toggleMute: () => {},
  changeVolume: () => {},
};

// ui, cap and captions are filled in by start(), in the original order.
const createContext = (vis: Vis, saved: Saved): Ctx => ({
  state: createState(saved),
  vis,
  carouselOf: new WeakMap(),
  fps: { of: new WeakMap(), measuring: new WeakSet() },
  u: createUiState(),
  ui: null as unknown as UiApi,
  cap: null as unknown as CaptionsState,
  captions: null as unknown as CaptionsApi,
  music: noMusic,
});

const start = (): void => {
  const vis = createVisibility();
  const saved = loadSettings();
  const c = createContext(vis, saved);
  c.ui = createUi(c);
  installCopyHandler(c);
  c.cap = createCaptionsState();
  c.captions = createCaptions(c);
  c.vis.onClipChange = () => c.ui.wake(); // a video slid in or out: re-pick and redraw
  c.ui.hooks.canvasClick = (v) => togglePlay(c, v);
  c.ui.hooks.closed = (v) => c.ui.toast(v, 'Normal size');
  installKeyboard(c, createActions(c));
  installMediaEvents(c);
  if (saved.captions) void c.captions.restore();
  if (CFG.photoMusic) startMusic(c);
};

if (claimPage()) start();
