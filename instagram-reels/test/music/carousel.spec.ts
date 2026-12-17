// Photo posts with music (new in 2.10.0): release build only.
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixture';
import * as ig from '../support/ig';
import { mockApi, music, musicSetup, pillShown, playing } from '../support/music';

test.beforeEach(musicSetup);

const SET_URL = 'https://www.instagram.com/p/PHOTOSET1/';

const rectOf = (page: Page, selector: string) =>
  page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });

const pillCorner = (page: Page) =>
  page.evaluate(() => {
    const pill = window.__ig.roots.flatMap((r) => [...r.children]).find((e) => (e.textContent ?? '').includes('♫'))!;
    const r = pill.getBoundingClientRect();
    return { left: Math.round(r.left), top: Math.round(r.top) };
  });

// The pill sits 12px in from the top-left corner of the carousel's frame.
const expectPillInCorner = async (page: Page, frame = '[role="presentation"]') => {
  const f = await rectOf(page, frame);
  await expect.poll(() => pillCorner(page)).toEqual({ left: Math.round(f.left + 12), top: Math.round(f.top + 12) });
};

test('carousel: the pill stays in the frame corner on every photo slide, mid-slide too, and the song keeps going', async ({ page }) => {
  const calls = await mockApi(page, { PHOTOSET1: 'song' });
  await page.goto(SET_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await expectPillInCorner(page);
  await page.click('#next'); // slide 2: slide 1 sits on screen to the left, clipped by the frame
  await page.waitForTimeout(400);
  await expectPillInCorner(page);
  expect(await playing(page)).toBe(true); // the video slide next to it, clipped, doesn't stop it
  await page.$eval('[role="presentation"]', (f) => (f.scrollLeft = 240)); // mid-slide, mostly slide 1… 2
  await page.waitForTimeout(400);
  await expectPillInCorner(page);
  expect(calls.length).toBe(1);
  expect(await page.evaluate(() => window.__audios.length)).toBe(1);
});

test('carousel: a video slide stops the music and hides the pill; a photo slide brings it back', async ({ page }) => {
  await mockApi(page, { PHOTOSET1: 'song' });
  await page.goto(SET_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#next');
  await page.click('#next'); // slide 3 is a video
  await expect.poll(() => pillShown(page)).toBe(false);
  expect((await music(page)).audio!.paused).toBe(true);
  await page.click('#next'); // slide 4, a photo again
  await expect.poll(() => playing(page)).toBe(true);
  await expect.poll(() => pillShown(page)).toBe(true);
  await expectPillInCorner(page);
});

test('carousel: clicks on the slide shown play/pause; clicks where hidden slides sit do nothing', async ({ page }) => {
  await mockApi(page, { PHOTOSET1: 'song' });
  await page.goto(SET_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#next');
  await page.waitForTimeout(400);
  const f = await rectOf(page, '[role="presentation"]');
  await ig.clearToasts(page);
  await page.mouse.click(f.left - 200, f.top + f.height / 2); // where slide 1 sits, clipped away
  await page.mouse.click(f.left + f.width + 200, f.top + f.height / 2); // where the video slide sits
  await page.waitForTimeout(300);
  expect(await ig.toasts(page)).toEqual([]);
  expect((await music(page)).audio!.paused).toBe(false);
  await page.mouse.click(f.left + f.width / 2, f.top + f.height / 2);
  await ig.expectToast(page, '❚❚ Pause');
  expect((await music(page)).audio!.paused).toBe(true);
  await page.keyboard.press('Space');
  await ig.expectToast(page, '▶ Play');
  await expect.poll(() => playing(page)).toBe(true);
});

test('feed carousel: clicks play/pause on every photo slide; the video slide keeps its own controls', async ({ page }) => {
  await mockApi(page, { CAROUSEL1: 'song' });
  await ig.open(page, ig.FEED_URL, '#fv');
  await ig.scrollFeedTo(page, '#post-carousel');
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#post-carousel [data-dir="next"]'); // slide 2: slide 1 sits clipped, on screen to its left
  await page.waitForTimeout(400);
  await expectPillInCorner(page, '#post-carousel .carousel');
  const f = await rectOf(page, '#post-carousel .carousel');
  await ig.clearToasts(page);
  await page.mouse.click(f.left + f.width / 2, f.top + f.height / 2);
  await ig.expectToast(page, '❚❚ Pause');
  expect((await music(page)).audio!.paused).toBe(true);
  await page.mouse.click(f.left + f.width / 2, f.top + f.height / 2);
  await ig.expectToast(page, '▶ Play');
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#post-carousel [data-dir="next"]'); // slide 3: a video, with the video player
  await expect.poll(() => pillShown(page)).toBe(false);
  expect((await music(page)).audio!.paused).toBe(true);
  await ig.waitPlaying(page, '#cv');
  await page.keyboard.press('Space');
  await ig.expectToast(page, '❚❚ Pause');
  expect((await ig.videoState(page, '#cv')).paused).toBe(true);
  expect((await music(page)).audio!.paused).toBe(true);
});

test('feed: a middle click hides the pill for that post only, on every slide and after scrolling back', async ({ page }) => {
  await mockApi(page, { CAROUSEL1: 'song', PHOTO1: 'song' });
  await ig.open(page, ig.FEED_URL, '#fv');
  await ig.scrollFeedTo(page, '#post-carousel');
  await expect.poll(() => playing(page)).toBe(true);
  await expect.poll(() => pillShown(page)).toBe(true);
  const f = await rectOf(page, '#post-carousel .carousel');
  await page.mouse.click(f.left + f.width / 2, f.top + f.height / 2, { button: 'middle' });
  await expect.poll(() => pillShown(page)).toBe(false);
  await page.click('#post-carousel [data-dir="next"]'); // slide 2, same post
  await page.waitForTimeout(1200);
  expect(await pillShown(page)).toBe(false);
  expect(await playing(page)).toBe(true);
  await ig.scrollFeedTo(page, '#post-photo'); // another post: its pill shows
  await expect.poll(() => pillShown(page)).toBe(true);
  await ig.scrollFeedTo(page, '#post-carousel');
  await page.waitForTimeout(1200);
  expect(await playing(page)).toBe(true);
  expect(await pillShown(page)).toBe(false);
});
