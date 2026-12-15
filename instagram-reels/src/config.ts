// ───────────────────────── config ─────────────────────────

export const CFG = Object.freeze({
  seek: 5,
  seekLong: 10,
  fallbackFps: 30, // frame step until the real frame rate is measured
  volumeStep: 0.05,
  rates: Object.freeze([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]),
  barHeight: 18, // seek bar hit area (px); the visible line is 3px, 6px on hover
  remember: true, // keep speed, volume and captions across reloads (localStorage on instagram.com)
  // Auto captions transcribe the video's audio with the browser's speech
  // recognition. On-device only by default: audio never leaves the computer.
  // Brave and Chrome currently ship on-device models for English.
  // Shift+F sizes, from Instagram's normal player (0) to fullscreen (1): each
  // step grows the video by that fraction of the gap (1.35×, 1.75×), then
  // 1 = real fullscreen. Enlarged video is centred in the window and always
  // shown whole (letterboxed, never cropped).
  theaterSteps: Object.freeze([0.35, 0.75, 1]),
  captionLang: 'en-US',
  captionsOnDeviceOnly: true,
  // Photo posts with music: play it like the app does (the post's own clip of
  // the song, looped) while the photo is in view and no video is.
  photoMusic: true,
});

export const STORE_KEY = 'jlucsx.instagramReelsPlayer';
