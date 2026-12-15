// One <audio> plays the clip of the song of the photo in view. It is never
// added to the page, so the player's document-level media listeners (speed,
// volume, captions, seek bar) don't see it.

import { BACKOFF_MS } from './api';
import { muteMusic } from './controls';
import { hidePill, renderPill } from './overlay';
import type { Ctx } from '../types';
import type { MusicState, Photo, Song } from './state';
import { savePrefs } from './store';

// Loop the clip: back to its start once it has played for its length.
const keepInClip = (m: MusicState): void => {
  const a = m.audio;
  const s = m.song;
  if (a && s && a.currentTime >= s.start + s.length) a.currentTime = s.start;
};

// The song ended before the clip did: start the clip over (unless the clip
// starts past the end, which would loop forever).
const restartClip = (m: MusicState): void => {
  const a = m.audio;
  if (!a || !m.song || !m.code || m.song.start >= a.duration) return;
  a.currentTime = m.song.start;
  if (!m.userPaused) a.play().catch(() => {});
};

const onAudioChange = (m: MusicState): void => {
  const a = m.audio;
  if (a && (a.muted !== m.muted || a.volume !== m.volume)) {
    m.muted = a.muted;
    m.volume = a.volume;
    savePrefs(m);
  }
  renderPill(m);
};

// The audio URL failed (they are signed and expire): forget the song so it
// is looked up again, after a pause.
const onAudioError = (m: MusicState): void => {
  if (!m.code) return;
  m.songs.delete(m.code);
  m.retryAt = performance.now() + BACKOFF_MS;
  stopSong(m);
  hidePill(m);
};

const ensureAudio = (m: MusicState): HTMLAudioElement => {
  if (m.audio) return m.audio;
  const a = new Audio();
  a.preload = 'auto';
  a.addEventListener('timeupdate', () => keepInClip(m));
  a.addEventListener('ended', () => restartClip(m));
  a.addEventListener('error', () => onAudioError(m));
  for (const type of ['play', 'pause', 'volumechange']) {
    a.addEventListener(type, () => onAudioChange(m));
  }
  return (m.audio = a);
};

// Browsers refuse sound until the page has had a click or a key press: then
// the pill shows ▶ and the next click or key starts it.
export const startAudio = (m: MusicState, a: HTMLAudioElement): void => {
  a.play().then(
    () => {
      m.blocked = false;
      renderPill(m);
    },
    (e: unknown) => {
      if ((e as Error | null)?.name !== 'NotAllowedError') return;
      m.blocked = true;
      renderPill(m);
    }
  );
};

const load = (m: MusicState, a: HTMLAudioElement, code: string, song: Song): void => {
  m.code = code;
  m.song = song;
  m.userPaused = false;
  m.blocked = false;
  a.src = song.url;
  a.currentTime = song.start;
  a.muted = m.muted;
  a.volume = m.volume;
};

/** Plays (or keeps playing) the song of the photo in view. */
export const playSong = (m: MusicState, photo: Photo, song: Song): void => {
  const a = ensureAudio(m);
  m.photo = photo.img;
  if (m.code !== photo.code) load(m, a, photo.code, song);
  if (a.paused && !m.userPaused && !m.blocked) startAudio(m, a);
};

/** The tab is hidden: pause, but keep the song and its position, so coming
 *  back resumes where it was (unless it was paused with Space/K before). */
export const suspendSong = (m: MusicState): void => {
  if (m.code && m.audio && !m.audio.paused) m.audio.pause();
};

/** The photo left the screen: stop. Coming back starts the clip over. */
export const stopSong = (m: MusicState): void => {
  if (!m.code) return;
  m.code = null;
  m.song = null;
  m.photo = null;
  m.audio?.pause();
};

/** Pill click: ▶ starts the music, 🔊/🔇 toggles mute. */
export const pillClick = (c: Ctx, m: MusicState): void => {
  const a = m.audio;
  if (!a || !m.photo || !m.code) return;
  if (!a.paused) return muteMusic(c, m, { audio: a, anchor: m.photo });
  m.userPaused = false;
  m.blocked = false;
  startAudio(m, a);
};
