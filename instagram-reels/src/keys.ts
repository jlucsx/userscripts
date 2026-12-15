// ───────────────────────── keys (edit here) ─────────────────────────
//
// Key ids: optional modifiers in this order — 'C-' (Ctrl or ⌘), 'A-' (Alt),
// 'S-' (Shift) — then one of:
//   a lowercase letter ('k'), a digit ('5'),
//   ArrowLeft ArrowRight ArrowUp ArrowDown Space Home End Comma Period Escape,
//   or any other character exactly as typed ('?'; Shift is implied).
// Plain ↑/↓ are left to Instagram (previous/next reel). Carousel slides and
// stories change with Shift+←/→ (Instagram's own buttons).
// On a photo post with music, play/pause, mute and volume control the music.

export const KEYS: Record<string, string[]> = {
  togglePlay: ['Space', 'k'],
  seekBack: ['ArrowLeft'],
  seekForward: ['ArrowRight'],
  previous: ['S-ArrowLeft'], // previous story / carousel slide (Instagram's own button)
  next: ['S-ArrowRight'], // next story / carousel slide
  seekBackLong: ['j'],
  seekForwardLong: ['l'],
  frameBack: ['Comma'],
  frameForward: ['Period'],
  slower: ['S-Comma'],
  faster: ['S-Period'],
  volumeDown: ['S-ArrowDown'],
  volumeUp: ['S-ArrowUp'],
  toStart: ['Home'],
  toEnd: ['End'],
  mute: ['m'],
  fullscreen: ['f'],
  theater: ['S-f'], // grow from normal size towards fullscreen, then back
  closeTheater: ['Escape'],
  pip: ['p'],
  copyLink: ['C-c'],
  captions: ['c'],
  help: ['?'],
  // The n-th key jumps to n × 10% of the video.
  jumpToPercent: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
};
