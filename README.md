# userscripts

Userscripts for [Violentmonkey](https://violentmonkey.github.io/) (Tampermonkey also works).

## Instagram Reels Arrow-Key Seek

[`instagram-reels-arrow-key-seek.user.js`](instagram-reels-arrow-key-seek.user.js) adds a custom player to Instagram reels and feed videos:

- A seek bar along the bottom of the video: hover to see the time, then click or drag to seek.
- Keyboard controls:

  | Key | Action |
  |---|---|
  | Space / K | Play or pause |
  | ← → | Seek 5s |
  | Shift+← / Shift+→ | Previous or next story or carousel slide (Instagram's own buttons) |
  | J / L | Seek 10s |
  | `,` `.` | Step one frame (uses the video's measured frame rate) |
  | 0–9 | Jump to 0–90% |
  | Home / End | Jump to start or end |
  | Shift+`,` / Shift+`.` | Slower or faster (0.25×–3×) |
  | Shift+↓ / Shift+↑ | Volume down or up |
  | M | Mute, using Instagram's own button |
  | F | Fullscreen |
  | Shift+F | Bigger: 1.35×, 1.75×, fullscreen, then back to normal |
  | Esc | Back to normal size |
  | P | Picture-in-picture |
  | Ctrl/⌘+C | Copy a clean link to the reel or post (normal copy when text is selected) |
  | C | Auto captions on or off |
  | ? | Show or hide help |
  | ↑ ↓ | Previous or next reel (Instagram's own keys, untouched) |

- Photo posts with a song attached play it, like the app does: the post's own clip of the song, looped, while the photo is in view and no video is. Switching tabs pauses it, and it resumes where it was when you come back. Instagram's website shows these posts as still images and never loads the song, so the script asks Instagram's API for it (one request per post you stop on). A small pill on the photo shows the song; click it to mute, or to start the music if the browser waited for a click. Clicking the photo plays or pauses it, like Space / K; M and Shift+↑ / Shift+↓ control it too. Middle-clicking the photo hides the pill, so it doesn't cover the picture (the music keeps playing); middle-click again to bring it back. It stays hidden for that post, on every slide and when you scroll back to it, until you reload the page. In a carousel it plays across the photos (the credit stays in the corner) and stops on a video slide, which keeps its own player. To turn it off, set `photoMusic: false` in `CFG`.
- Auto captions (C) transcribe the reel's audio with the browser's on-device speech recognition, so the audio never leaves your computer. They work on muted reels too. English only for now (Brave and Chrome ship on-device models for English); the language is `captionLang` in `CFG`. The first time you press C, the browser downloads its speech model.
- Speed, volume and captions carry over to the next reel and are remembered after a reload, and so is muting the photo-post music. To turn this off, set `remember: false` in `CFG`.
- Keys are ignored while you type, and while a share sheet or menu covers the video.
- To change a shortcut, edit `KEYS` in [`instagram-reels/src/keys.ts`](instagram-reels/src/keys.ts) and rebuild. The help screen updates to match. Settings (`CFG`) are in [`instagram-reels/src/config.ts`](instagram-reels/src/config.ts).

### Install

Open the raw `.user.js` file with Violentmonkey installed, or create a new script in Violentmonkey and paste the file's contents.

### Development

The `.user.js` file is generated: the source is TypeScript in [`instagram-reels/src/`](instagram-reels/src/) (layout and rules in [`docs/instagram-reels/architecture.md`](docs/instagram-reels/architecture.md); checks on the real site in [`real-site-checks.md`](docs/instagram-reels/real-site-checks.md)). Requires Node.js. Quick start, including trying changes live in the browser: [`instagram-reels/README.md`](instagram-reels/README.md).

```sh
npm install
npm run build     # the minified .user.js, plus a readable copy in dist-dev/
npm run check     # type check, plus max 300 lines per file and 30 per function
npm test          # release build, then the headless browser tests
npm run release   # all of the above: run before committing the .user.js
npm run watch     # readable build in dist-dev/ on every save, for trying changes
```

The release build is one minified file with no `@require`s. The tests run headless Chromium against fake Instagram pages served at `https://www.instagram.com` from `instagram-reels/test/fixtures/`, so the real site is never contacted. Every regression test runs twice: against the build, and against v2.9.0 (`instagram-reels/test/baseline/`), the last version written as a single file.
