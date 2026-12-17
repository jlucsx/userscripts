// State of the photo-post music player (one <audio> for the whole page).

/** The post's clip of the song, as the app plays it. Times in seconds. */
export interface Song {
  url: string;
  start: number;
  length: number;
  title: string;
  artist: string;
}

/** A photo post being looked at. */
export interface Photo {
  img: HTMLImageElement;
  code: string; // the post's shortcode
}

export interface MusicEls {
  host: HTMLDivElement;
  pill: HTMLDivElement;
  icon: HTMLSpanElement;
  label: HTMLSpanElement;
}

export interface MusicState {
  audio: HTMLAudioElement | null; // created on first use
  els: MusicEls | null; // the credit/mute pill, built on first use
  songs: Map<string, Song | null>; // shortcode → song (null: no music)
  hiddenPills: Set<string>; // shortcodes whose pill a middle click hid (until a reload)
  pending: Set<string>; // shortcodes being looked up
  retryAt: number; // after a failed lookup, wait until then
  appId: string | null;
  candidate: string | null; // shortcode of the photo in view…
  since: number; // …and since when (lookups wait until it stays)
  photo: HTMLImageElement | null; // photo whose song is loaded
  code: string | null; // shortcode of the loaded song; null = nothing playing
  song: Song | null;
  userPaused: boolean; // paused with Space/K or the pill: don't resume by itself
  blocked: boolean; // the browser refused to start sound before a click or key
  skipClick: boolean; // this pointer press started the sound: its click must not pause it
  muted: boolean; // the music's own mute and volume, remembered across reloads
  volume: number;
  lastAudible: number; // volume to come back to when unmuting from 0
  timer: number;
  due: number; // when the planned scan runs (performance.now() time)
  raf: number;
}

export const createMusicState = (prefs: { muted: boolean; volume: number }): MusicState => ({
  audio: null,
  els: null,
  songs: new Map(),
  hiddenPills: new Set(),
  pending: new Set(),
  retryAt: 0,
  appId: null,
  candidate: null,
  since: 0,
  photo: null,
  code: null,
  song: null,
  userPaused: false,
  blocked: false,
  skipClick: false,
  muted: prefs.muted,
  volume: prefs.volume,
  lastAudible: prefs.volume > 0 ? prefs.volume : 0.5,
  timer: 0,
  due: 0,
  raf: 0,
});
