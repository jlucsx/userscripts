# userscripts

Userscripts for [Violentmonkey](https://violentmonkey.github.io/) (Tampermonkey also works).

## Instagram Reels Arrow-Key Seek

[`instagram-reels-arrow-key-seek.user.js`](instagram-reels-arrow-key-seek.user.js) adds a custom player to Instagram reels and feed videos:

- A seek bar along the bottom of the video: hover to see the time, then click or drag to seek.
- Keyboard controls:

  | Key | Action |
  |---|---|
  | Space / K | Play or pause |
  | ← → | Seek 5s (with Shift: 1s) |
  | J / L | Seek 10s |
  | `,` `.` | Step one frame (uses the video's measured frame rate) |
  | 0–9 | Jump to 0–90% |
  | Home / End | Jump to start or end |
  | Shift+`,` / Shift+`.` | Slower or faster (0.25×–3×) |
  | Shift+↓ / Shift+↑ | Volume down or up |
  | M | Mute, using Instagram's own button |
  | F | Fullscreen |
  | P | Picture-in-picture |
  | Ctrl/⌘+C | Copy a clean link to the reel or post (normal copy when text is selected) |
  | C | Auto captions on or off |
  | ? | Show or hide help |
  | ↑ ↓ | Previous or next reel (Instagram's own keys, untouched) |

- Auto captions (C) transcribe the reel's audio with the browser's on-device speech recognition, so the audio never leaves your computer. They work on muted reels too. English only for now (Brave and Chrome ship on-device models for English); the language is `captionLang` in `CFG`. The first time you press C, the browser downloads its speech model.
- Speed, volume and captions carry over to the next reel and are remembered after a reload. To turn this off, set `remember: false` in `CFG`.
- Keys are ignored while you type, and while a share sheet or menu covers the video.
- To change a shortcut, edit the `KEYS` list at the top of the script. The help screen updates to match.

### Install

Open the raw `.user.js` file with Violentmonkey installed, or create a new script in Violentmonkey and paste the file's contents.
