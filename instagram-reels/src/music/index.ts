// Photo posts with music: finds the photo in view, looks its song up once,
// plays the post's clip of it in a loop and shows the credit. Runs on its own
// light timer (1 s when idle, faster while scrolling or waiting for a lookup)
// and never touches the video player's state.

import { togglePlay } from '../actions/playback';
import type { Ctx, MusicApi, MusicTarget } from '../types';
import { isVideo } from '../util';
import { requestSong } from './api';
import { LEFT, MIDDLE, isPhotoPress } from './click';
import { muteMusic, stepMusicVolume } from './controls';
import { hidePill, placePill, showPill } from './overlay';
import { findActivePhoto, stillInView } from './photo';
import { pillClick, playSong, startAudio, stopSong, suspendSong } from './player';
import { createMusicState, type MusicState } from './state';
import { loadPrefs } from './store';

const DWELL_MS = 300; // look a song up only once the photo stays in view
const IDLE_MS = 1000;
const WAIT_MS = 250; // while a lookup is due or running
const MOVE_MS = 150; // after scrolling, resizing, clicks

// The next scan; an earlier one already planned wins.
const schedule = (c: Ctx, m: MusicState, ms: number): void => {
  const due = performance.now() + ms;
  if (m.timer && m.due <= due) return;
  clearTimeout(m.timer);
  m.due = due;
  m.timer = window.setTimeout(() => {
    m.timer = 0;
    scan(c, m);
  }, ms);
};

const rest = (c: Ctx, m: MusicState, ms: number): void => {
  stopSong(m);
  hidePill(m);
  schedule(c, m, ms);
};

const lookUp = (c: Ctx, m: MusicState, code: string, now: number): void => {
  if (now - m.since < DWELL_MS || m.pending.has(code) || now < m.retryAt) return;
  requestSong(m, code).then(() => schedule(c, m, 0));
};

const scan = (c: Ctx, m: MusicState): void => {
  if (document.hidden) {
    suspendSong(m); // another tab: pause in place (scrolling away stops instead)
    return schedule(c, m, IDLE_MS);
  }
  const photo = findActivePhoto(c);
  if (!photo) {
    m.candidate = null;
    return rest(c, m, IDLE_MS);
  }
  const now = performance.now();
  if (photo.code !== m.candidate) {
    m.candidate = photo.code;
    m.since = now;
  }
  const song = m.songs.get(photo.code);
  if (song === undefined) {
    lookUp(c, m, photo.code, now);
    return rest(c, m, Math.max(WAIT_MS, m.retryAt - now)); // no fast polling while backing off
  }
  if (song === null) return rest(c, m, IDLE_MS);
  playSong(m, photo, song);
  showPill(m, song, () => pillClick(c, m));
  schedule(c, m, IDLE_MS);
};

const onMove = (c: Ctx, m: MusicState): void => {
  schedule(c, m, MOVE_MS);
  if (!m.code || m.raf) return;
  m.raf = requestAnimationFrame(() => {
    m.raf = 0;
    placePill(m);
  });
};

// What Space/K/M/volume and clicks on the photo act on. Right after a
// carousel moves to another photo of the same post, follow it at once.
const target = (c: Ctx, m: MusicState): MusicTarget | null => {
  if (!m.code || !m.audio || !m.photo) return null;
  if (!stillInView(c, m.photo)) {
    const photo = findActivePhoto(c);
    if (photo?.code !== m.code) return null;
    m.photo = photo.img;
  }
  return { audio: m.audio, anchor: m.photo };
};

const togglePlayback = (c: Ctx, m: MusicState, t: MusicTarget): void => {
  m.userPaused = !t.audio.paused;
  m.blocked = false;
  togglePlay(c, t.audio, t.anchor);
};

const onClick = (c: Ctx, m: MusicState, e: MouseEvent): void => {
  if (m.skipClick) {
    m.skipClick = false;
    return;
  }
  const t = target(c, m);
  if (t && isPhotoPress(e, t, LEFT)) togglePlayback(c, m, t);
};

// A middle click on the photo hides its song's pill, or brings it back: for
// that post (every slide of a carousel) until the page reloads. The music
// keeps playing. The press's own default (autoscroll, or opening a link
// around the photo in a new tab) is dropped.
const onMiddleClick = (c: Ctx, m: MusicState, e: MouseEvent): void => {
  if (e.button !== MIDDLE) return;
  const t = target(c, m);
  if (!t || !m.code || !m.song || !isPhotoPress(e, t, MIDDLE)) return;
  e.preventDefault();
  if (e.type !== 'auxclick') return;
  if (!m.hiddenPills.delete(m.code)) m.hiddenPills.add(m.code);
  showPill(m, m.song, () => pillClick(c, m));
};

// A click, tap or key may open or change a post; it also lets sound start
// (a tap grants that on click, not on pointerdown). A click on the photo
// plays or pauses the music, unless that same press is what started it.
const onGesture = (c: Ctx, m: MusicState, e: Event): void => {
  schedule(c, m, MOVE_MS);
  if (e.target === m.els?.host) return; // the pill handles its own clicks
  if (e.type === 'pointerdown') m.skipClick = false;
  if (m.blocked && m.code && m.audio) {
    m.blocked = false;
    m.skipClick = e.type === 'pointerdown';
    return startAudio(m, m.audio);
  }
  if (e.type === 'click') onClick(c, m, e as MouseEvent);
};

const install = (c: Ctx, m: MusicState): void => {
  const now = () => schedule(c, m, 0);
  const move = () => onMove(c, m);
  const gesture = (e: Event) => onGesture(c, m, e);
  const middle = (e: MouseEvent) => onMiddleClick(c, m, e);
  document.addEventListener('scroll', move, { capture: true, passive: true });
  window.addEventListener('resize', move, { passive: true });
  document.addEventListener('visibilitychange', now);
  document.addEventListener('fullscreenchange', now);
  document.addEventListener('play', (e) => isVideo(e.target) && now(), true);
  document.addEventListener('pointerdown', gesture, { capture: true, passive: true });
  document.addEventListener('click', gesture, { capture: true, passive: true });
  document.addEventListener('keydown', gesture, { capture: true, passive: true });
  document.addEventListener('mousedown', middle, true);
  document.addEventListener('auxclick', middle, true);
  schedule(c, m, 500);
};

const api = (c: Ctx, m: MusicState): MusicApi => ({
  keyTarget: () => target(c, m),
  togglePlay: (t) => togglePlayback(c, m, t),
  toggleMute: (t) => muteMusic(c, m, t),
  changeVolume: (t, dir) => stepMusicVolume(c, m, t, dir),
});

/** Sets c.music and starts watching for photo posts with music. */
export const startMusic = (c: Ctx): void => {
  const m = createMusicState(loadPrefs());
  c.music = api(c, m);
  install(c, m);
};
