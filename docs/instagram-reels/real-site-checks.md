# Instagram Reels player: checks on the real site

The test suite runs against fake Instagram pages (`instagram-reels/test/fixtures/`), so it can only catch what those pages reproduce. Twice, the real site differed in ways the fixtures didn't show until a real page was inspected:

- **Post photos are covered by a transparent layer** (for double-click to like). A click lands on that layer, not on the `<img>`, so clicks on a photo are matched by position.
- **Carousels keep the neighbouring slides on screen**, side by side, hidden only by the scrolling frame (`div[role="presentation"]`, `overflow-x: auto`). Anything that measures a slide with `getBoundingClientRect` alone sees three visible slides.

So before a release that touches how the script finds or measures things, try it on the real site in a visible browser tab, with the new build installed.

## Which build is running

Violentmonkey runs whatever copy it has stored, which may not be the one you just built.

- The version: Violentmonkey's dashboard, or `@version` in the installed script.
- A stale copy shows up as old behaviour. For example, an old build reloads the music and jumps back to the start of the clip when you return to the tab; the current one resumes where it paused.

## Pages to try

| What | Where |
|---|---|
| Photo post with music | a post page such as `/p/Dg6JQX6PcpZ/` (one photo, with a song) |
| Carousel with music and a video slide | `/p/Dg8ol3jF82G/` (photos, then a video) |
| Feed carousel | any carousel post on the home feed, after pressing Next |
| Reels | `/reels/` |
| Stories | any story |

Links to posts can go dead; any post of the same kind works.

## Checks

**Photo music**
- The pill appears 12 px in from the photo's top-left corner, with the song's credit, and the clip loops.
- Clicking the photo plays and pauses (toast "❚❚ Pause" / "▶ Play"). Clicking the pill mutes.
- Middle-clicking the photo hides the pill and the music keeps playing; a second middle click brings it back. Nothing opens in a new tab.
- Space/K, M and Shift+Up/Down act on the music.
- Switching to another tab and back resumes where it was.
- In a carousel: the pill stays in the frame's corner on every photo slide, clicks work on every photo, and a video slide stops the music and shows the video player instead.

**Videos (regressions)**
- Reels: the seek bar, arrow keys, Space, M, F / Shift+F, captions (C) and `?` help.
- Feed: the bar sits on the video in view, and only on the video slide of a carousel.
- Stories: Shift+Left/Right go to the previous and next story.

## Inspecting the page

The script's UI is in closed shadow roots, so the elements inspector can't see into them. To check what is under a point, run in the page's console:

```js
document.elementFromPoint(x, y)
```

To see how a carousel is built, look for `div[role="presentation"]` and compare its slides' `getBoundingClientRect()` with the frame's.
