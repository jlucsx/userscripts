import type { Page } from '@playwright/test';
import { expect, test } from './support/fixture';
import * as ig from './support/ig';

// Headless Chromium has its own in-memory clipboard (never the desktop's).
const readClipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const seedClipboard = (page: Page) => page.evaluate(() => navigator.clipboard.writeText('(before)'));

test('Ctrl+C copies the clean link of the reel in view', async ({ page }) => {
  await ig.openReels(page);
  await seedClipboard(page);
  await ig.clearKeyLog(page);
  await page.keyboard.press('Control+c');
  await ig.expectToast(page, '🔗 Link copied');
  expect(await readClipboard(page)).toBe('https://www.instagram.com/reel/REEL1/');
  expect((await ig.keyLog(page)).filter((k) => k.code === 'KeyC')).toEqual([]);

  // The URL follows the reel being watched.
  await ig.goToReel(page, 1);
  expect(page.url()).toBe('https://www.instagram.com/reels/REEL2/');
  await page.keyboard.press('Control+c');
  await expect.poll(() => readClipboard(page)).toBe('https://www.instagram.com/reel/REEL2/');
  expect(await ig.toasts(page)).toEqual(['🔗 Link copied', '🔗 Link copied']);
});

test("Ctrl+C on a feed video copies its post's link, without tracking", async ({ page }) => {
  await ig.open(page, ig.FEED_URL, '#fv');
  await seedClipboard(page);
  await page.keyboard.press('Control+c');
  await ig.expectToast(page, '🔗 Link copied');
  expect(await readClipboard(page)).toBe('https://www.instagram.com/p/FEEDVID1/');
});

test('Ctrl+C on a carousel video copies the carousel post link', async ({ page }) => {
  await ig.open(page, ig.FEED_URL, '#fv');
  await ig.scrollFeedTo(page, '#post-carousel');
  await page.$eval('.carousel', (c) => (c as HTMLElement & { __go: (d: number) => void }).__go(2));
  await ig.waitPlaying(page, '#cv');
  await ig.waitBarShown(page);
  await seedClipboard(page);
  await page.keyboard.press('Control+c');
  await ig.expectToast(page, '🔗 Link copied');
  expect(await readClipboard(page)).toBe('https://www.instagram.com/p/CAROUSEL1/');
});

test('Ctrl+C on a post page copies the post link', async ({ page }) => {
  await ig.open(page, ig.POST_URL, '#pv');
  await seedClipboard(page);
  await page.keyboard.press('Control+c');
  await ig.expectToast(page, '🔗 Link copied');
  expect(await readClipboard(page)).toBe('https://www.instagram.com/p/POST1/');
});

test('Ctrl+C with no post in the URL says there is no link', async ({ page }) => {
  await ig.openReels(page);
  await page.evaluate(() => history.replaceState(null, '', '/explore/'));
  await seedClipboard(page);
  await page.keyboard.press('Control+c');
  expect(await ig.toasts(page)).toEqual(['No link for this video']);
  expect(await readClipboard(page)).toBe('(before)');
});

test('Ctrl+C with text selected is a normal copy', async ({ page }) => {
  await ig.openReels(page);
  await seedClipboard(page);
  await page.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.querySelector('#selectable')!);
    getSelection()!.removeAllRanges();
    getSelection()!.addRange(r);
  });
  await ig.clearKeyLog(page);
  await page.keyboard.press('Control+c');
  await expect.poll(() => readClipboard(page)).toBe('Original audio · someone');
  expect((await ig.keyLog(page)).filter((k) => k.type === 'keydown' && k.code === 'KeyC')).toEqual([
    { type: 'keydown', key: 'c', code: 'KeyC', defaultPrevented: false, repeat: false },
  ]);
  expect(await ig.toasts(page)).toEqual([]);
});
