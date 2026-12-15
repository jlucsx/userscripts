// ───────────────────────── keyboard: bindings ─────────────────────────

import { CFG } from '../config';
import { findNavButton } from '../finder';
import { buildHelp } from '../help';
import { KEYS } from '../keys';
import { hasDuration } from '../util';
import { copyLink } from '../actions/clipboard';
import {
  changeRate,
  changeVolume,
  frameStep,
  seekBy,
  seekTo,
  toggleMute,
  togglePlay,
} from '../actions/playback';
import { closeTheater, theater, toggleFullscreen, togglePip } from '../actions/view';
import type { Action, Ctx, MusicTarget } from '../types';

type Run = (v: HTMLVideoElement) => void;
type When = (v: HTMLVideoElement | null) => boolean;
// name → [handler, allow auto-repeat, when, needs a video]
type Handler = [Run, boolean, When?, boolean?];

const seekHandlers = (c: Ctx): Record<string, Handler> => ({
  togglePlay: [(v) => togglePlay(c, v), false],
  seekBack: [seekBy(c, -CFG.seek), true],
  seekForward: [seekBy(c, CFG.seek), true],
  // Work without a video too (photo stories and carousels); only taken when
  // Instagram shows a matching button, otherwise the key passes through.
  previous: [
    () => c.state.navButton?.click(),
    true,
    (v) => !!(c.state.navButton = findNavButton(c, -1, v)),
    false,
  ],
  next: [
    () => c.state.navButton?.click(),
    true,
    (v) => !!(c.state.navButton = findNavButton(c, 1, v)),
    false,
  ],
  seekBackLong: [seekBy(c, -CFG.seekLong), true],
  seekForwardLong: [seekBy(c, CFG.seekLong), true],
  frameBack: [frameStep(c, -1), true],
  frameForward: [frameStep(c, 1), true],
});

const otherHandlers = (c: Ctx): Record<string, Handler> => ({
  slower: [changeRate(c, -1), false],
  faster: [changeRate(c, 1), false],
  volumeDown: [(v) => changeVolume(c, -1)(v), true],
  volumeUp: [(v) => changeVolume(c, 1)(v), true],
  toStart: [(v) => seekTo(c, v, 0, 'Start'), false],
  toEnd: [(v) => seekTo(c, v, Infinity, 'End'), false],
  mute: [(v) => toggleMute(c, v), false],
  fullscreen: [(v) => toggleFullscreen(c, v), false],
  theater: [(v) => theater(c, v), false],
  closeTheater: [(v) => closeTheater(c, v), false, () => c.ui.theaterOn()], // Esc only while the theater is open
  pip: [(v) => togglePip(c, v), false],
  copyLink: [(v) => copyLink(c, v), false],
  captions: [(v) => c.captions.toggle(v), false],
  help: [() => c.ui.toggleHelp(buildHelp()), false],
});

const musicOf = (c: Ctx, name: string): ((t: MusicTarget) => void) | null => {
  if (name === 'togglePlay') return (t) => c.music.togglePlay(t);
  if (name === 'mute') return (t) => c.music.toggleMute(t);
  if (name === 'volumeDown') return (t) => c.music.changeVolume(t, -1);
  if (name === 'volumeUp') return (t) => c.music.changeVolume(t, 1);
  return null;
};

export const createActions = (c: Ctx): Map<string, Action> => {
  const HANDLERS: Record<string, Handler> = { ...seekHandlers(c), ...otherHandlers(c) };
  const ACTIONS = new Map<string, Action>();
  // [run, allow auto-repeat, when(video) → take the key?, needs a video (default yes)]
  const bind = (id: string, run: Run, repeat: boolean, name: string, when: When | null = null, needsVideo = true): void => {
    if (ACTIONS.has(id)) console.warn(`[Instagram Reels player] "${id}" is bound twice; using ${name}`);
    ACTIONS.set(id, { run, repeat, when, needsVideo, music: musicOf(c, name) });
  };
  for (const [name, [run, repeat, when, needsVideo]] of Object.entries(HANDLERS)) {
    for (const id of KEYS[name] || []) bind(id, run, repeat, name, when, needsVideo !== false);
  }
  (KEYS.jumpToPercent || []).forEach((id, n) =>
    bind(
      id,
      (v) => {
        if (hasDuration(v)) seekTo(c, v, (v.duration * n) / 10, `${n * 10}%`);
      },
      false,
      'jumpToPercent'
    )
  );
  return ACTIONS;
};
