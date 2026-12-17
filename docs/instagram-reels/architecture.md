# Instagram Reels player: source layout

Paths in this document are relative to [`instagram-reels/`](../../instagram-reels/),
except `scripts/`, which is at the repo root. How to build and try changes:
[`instagram-reels/README.md`](../../instagram-reels/README.md). Checks to run
on the real site: [`real-site-checks.md`](real-site-checks.md).

The userscript is written as TypeScript modules in `src/` and bundled by
`scripts/build.mjs` (esbuild) into one minified IIFE at the repo root,
`instagram-reels-arrow-key-seek.user.js`, which is the file Violentmonkey
installs and updates from. Never edit that file by hand.

```
npm run check     # tsc (strict) + size limits: 300 lines/file, 30 lines/function
npm run build     # release build (minified) → ../instagram-reels-arrow-key-seek.user.js
npm run watch     # readable build in dist-dev/ on every save
npm test          # build, then headless Chromium tests (baseline v2.9.0 and the build)
npm run release   # check + test + version check: run before committing the .user.js
```

The tests build the script themselves (in Playwright's global setup), so
`npx playwright test` never runs an old build either.

## Releasing

Violentmonkey updates installed copies from the raw file on `main`
(`@updateURL` / `@downloadURL` in `src/header.txt`), and only when
`@version` is higher than the installed one. So any change to the built
file needs a version bump in `src/header.txt`: `npm run release` fails
(`scripts/check-version.mjs`) when the build differs from the published
copy (`origin/main`, or the last commit without a remote) but the version
isn't higher. Commits that only touch tests or docs build the same file and
need no bump.

## Rules

- **No side effects at import time.** Modules export constants, types and
  functions only. Everything that creates objects, reads storage or adds
  listeners runs from `main.ts`, after the one-instance guard, in the same
  order as the original script (see "Start-up order").
- **Shared state lives in the context** `c: Ctx` (`types.ts`). A function
  that needs shared state or another stateful part takes `c` as its first
  parameter. Pure helpers (`clamp`, `fmt`, `cardOf`, …) take no context.
- The former closure `let`s keep their names as fields:
  `c.state.*` (script top level), `c.u.*` (the `ui` closure),
  `c.cap.*` (the `captions` closure). `c.u.els` holds the DOM nodes made by
  `build()`; it is `null` until then, exactly like the original's
  `host`/`bar`/… variables were `undefined`.
- Public surfaces keep the original names: `c.ui` (`UiApi`), `c.captions`
  (`CaptionsApi`).
- Max 300 lines per file, 30 lines per function (`npm run check:size`).
  Split long functions into named helpers; keep comments from the original
  next to the code they describe.
- Behaviour is frozen: v2.9.0 (`test/baseline/v2.9.0.user.js`) is the
  reference, and the test suite runs against both it and the build.

## Modules (line numbers refer to `test/baseline/v2.9.0.user.js`)

| Module | From | Exports |
|---|---|---|
| `keys.ts` | 20–56 | `KEYS` (edit shortcuts here) |
| `config.ts` | 58–80 | `CFG`, `STORE_KEY` |
| `util.ts` | 82–96, 137–141 | `clamp`, `isVideo`, `hasDuration`, `isTyping`, `fmt`, `overlapArea` |
| `visibility.ts` | 98–135, 187–189 | `createVisibility()`, `visibility(c, el)`, `isWatchable(seen)` |
| `settings.ts` | 143–175 | `loadSettings(): Saved`, `saveSettings(c)` |
| `state.ts` | 177–183 | `createState(saved): State` |
| `finder.ts` | 185–339 | `getActiveVideo(c)`, `cardOf(video)`, `coveredByDialog(video)`, `inCarousel(c, video)`, `scrollerOf(el)`, `findMuteButton(video)`, `POST_PATH`, `canonicalLink(path)`, `getVideoLink(video)`, `mostVisibleArticle(c)`, `findNavButton(c, dir, video)` |
| `fps.ts` | 341–370 | `measureFps(c, v)` |
| `ui/state.ts` | 375–414, 755–757 | `createUiState(): UiState` |
| `ui/build.ts` | 416–421, 489–725 | `ensure(c)` (+ internal builders) |
| `ui/bar.ts` | 423–487, 727–831 | seek bar: hover, tip, drag, wheel, buffered, progress |
| `ui/theater.ts` | 851–976, 1082–1090 | `frameOf`, theater layout/painting |
| `ui/overlays.ts` | 833–849, 978–1043, 1123–1135 | toast, help, captions placement |
| `ui/loop.ts` | 1045–1121 | `slowWork`, `tick`, `frame`, `wake` |
| `ui/index.ts` | 1137–1147 | `createUi(c): UiApi` |
| `actions/playback.ts` | 1150–1228 | seek, frame step, play, mute, volume, speed |
| `actions/view.ts` | 1230–1288 | fullscreen, theater, picture-in-picture |
| `actions/clipboard.ts` | 1290–1331 | `installCopyHandler(c)`, `copyLink(c, v)`, `hasTextSelection()` |
| `captions/*.ts` | 1333–1535 | `createCaptions(c): CaptionsApi` |
| `help.ts` | 1537–1591 | `buildHelp()` |
| `keyboard/key-id.ts` | 1595–1617 | `keyId(e)` |
| `keyboard/bindings.ts` | 1619–1672 | `createActions(c): Map<string, Action>` |
| `keyboard/listeners.ts` | 1674–1719 | `installKeyboard(c, actions)` |
| `media-events.ts` | 1721–1796 | `installMediaEvents(c)` |
| `music/*.ts` | new | photo posts with music (see below) |
| `main.ts` | 13–18, 1650–1652, 1798 | guard, context, start-up |

## Start-up order (as in the original)

1. one-instance guard (`Symbol.for('jlucsx.instagramReelsPlayer')`)
2. `createVisibility()` (IntersectionObserver), `loadSettings()`, state
3. `createUi(c)` (no DOM yet), `installCopyHandler(c)`, `createCaptions(c)`
4. `c.vis.onClipChange = () => c.ui.wake()`, `ui.hooks.canvasClick = togglePlay`,
   `ui.hooks.closed = (v) => ui.toast(v, 'Normal size')`
5. `createActions(c)`, `installKeyboard(c, actions)`
6. `installMediaEvents(c)` (media, pointerdown, fullscreenchange, scroll,
   resize, visibilitychange listeners)
7. `if (saved.captions) c.captions.restore()`
8. new: the photo-music watcher

## Photo posts with music (new in 2.10.0)

Instagram's web app shows photo posts that have a song attached as a still
image: it doesn't even request the song. For the photo being looked at, the
script asks Instagram's own API (`/api/v1/media/<id>/info/`, once per post)
and, if the post has `music_metadata`, plays the post's clip of the song
(`audio_asset_start_time_in_ms` for `overlap_duration_in_ms`, looped) like
the app, with a small credit/mute pill on the photo.

- Only when no video is active (in view and not under a dialog, or in
  picture-in-picture): videos keep every key and behaviour as before.
- Space/K, M and Shift+↑/↓ act on the music while it is the active media,
  and a plain click on the photo plays/pauses it (matched by position:
  Instagram puts a transparent layer over photos; controls on top keep
  their clicks). A middle click on the photo hides the pill, or brings it
  back, for that post until the page reloads (`hiddenPills`), and drops the
  press's default (autoscroll, or opening a link around the photo).
- Carousels: Instagram keeps the slides beside the one shown in the page,
  side by side and on screen; only the carousel's frame (a scrolling,
  clipping box) hides them. `music/shown.ts` cuts a photo's box by every
  clipping ancestor, so those slides don't count as in view (nor does a
  clipped video slide stop the music). The pill and clicks use the frame,
  so the pill stays in its corner while slides move. A video slide stops
  the music and keeps the video player; video posts never get music (their
  song is already in their sound).
- Another tab: the music pauses in place and resumes from there; scrolling
  away from the photo stops it, and coming back starts the clip over (app).
- The music has its own mute and volume (`jlucsx.instagramReelsPlayer.music`
  in localStorage); the videos' settings are never touched.
- `should_mute_audio` from Instagram is obeyed; audio URLs must be https on
  fbcdn.net / cdninstagram.com; numbers from the API are checked.
- Lookups wait until a photo has stayed in view for 300 ms, time out after
  10 s, and back off on 429/5xx/network errors (1 min) and 401/403 (5 min).
  An audio URL that fails (they expire) is dropped and looked up again later.
- Tests: `test/music/*.spec.ts` (release build only).
