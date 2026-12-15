# Instagram Reels Arrow-Key Seek: source

The TypeScript source of [`instagram-reels-arrow-key-seek.user.js`](../instagram-reels-arrow-key-seek.user.js). What the script does and its keys are in the [main README](../README.md). How the code is laid out, and its rules, are in [`docs/instagram-reels/architecture.md`](../docs/instagram-reels/architecture.md); what to check on the real site before a release is in [`real-site-checks.md`](../docs/instagram-reels/real-site-checks.md).

## Quick start

Requires Node.js. Run these from the repo root:

```sh
npm install        # once
npm run build      # about a second
```

The build writes two files with the same code:

| File | What it is |
|---|---|
| `instagram-reels-arrow-key-seek.user.js` (repo root) | Minified. The one to install and commit. |
| `dist-dev/instagram-reels-arrow-key-seek.user.js` | Readable, for debugging. Not committed. |

## Commands

| Command | What it does |
|---|---|
| `npm run build` | Both files above |
| `npm run watch` | Rebuilds the readable file on every save |
| `npm run check` | Type check, plus at most 300 lines per file and 30 per function |
| `npm test` | Build, then the headless browser tests |
| `npm run release` | Check, build and test: run it before committing. Same output as `build`. |

## Trying a change in the browser

- **Once:** in Violentmonkey, create a new script and paste the built file over it, or open the file in the browser to install it.
- **Live:** open the built file in the browser (`file:///…/dist-dev/instagram-reels-arrow-key-seek.user.js`). On Violentmonkey's install page, tick *Track local file before this window is closed* and keep that tab open. With `npm run watch` running, every save reloads the script; refresh Instagram to use it. In Brave or Chrome, first turn on *Allow access to file URLs* in Violentmonkey's extension details.

## Layout

```
src/            the script: main.ts starts everything; music/ is the photo-post music
src/header.txt  the ==UserScript== block (bump @version here)
test/           Playwright specs, fake Instagram pages, and the v2.9.0 baseline
../scripts/     build.mjs (esbuild) and check-size.mjs
```

The tests never contact Instagram: they serve fake pages at `https://www.instagram.com` from `test/fixtures/`. Every regression test runs against both the new build and v2.9.0, so a change in behaviour shows up as a failure.
