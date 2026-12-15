import { expect, test } from './support/fixture';
import * as ig from './support/ig';

// Reels page, viewport 1280×800, #v1 is a 360×640 video at (460, 80).
const V1 = '#v1';

const fsState = (page: import('@playwright/test').Page) =>
  page.$eval(V1, (v: HTMLVideoElement) => ({
    fullscreen: document.fullscreenElement?.id ?? null,
    style: v.getAttribute('style'),
    controls: v.controls,
  }));

test.beforeEach(async ({ page }) => {
  await ig.openReels(page);
});

test('F toggles fullscreen with object-fit: contain and controls, restored on exit', async ({ page }) => {
  expect(await fsState(page)).toEqual({ fullscreen: null, style: 'object-fit: cover', controls: false });
  await page.keyboard.press('f');
  await expect
    .poll(() => fsState(page))
    .toEqual({ fullscreen: 'v1', style: 'object-fit: contain !important;', controls: true });
  // No seek bar and no toasts over fullscreen video.
  await expect.poll(async () => (await ig.barState(page))?.display).toBe('none');
  await page.keyboard.press('Space');
  expect((await ig.videoState(page, V1)).paused).toBe(true);
  expect(await ig.toasts(page)).toEqual([]);

  await page.keyboard.press('f');
  await expect.poll(() => fsState(page)).toEqual({ fullscreen: null, style: 'object-fit: cover;', controls: false });
  await ig.waitBarShown(page);
  expect(await ig.toasts(page)).toEqual([]);
});

test('F shows a toast when fullscreen is refused', async ({ page }) => {
  await page.$eval(V1, (v: HTMLVideoElement) => {
    v.requestFullscreen = () => Promise.reject(new TypeError('denied'));
  });
  await page.keyboard.press('f');
  await ig.expectToast(page, 'Fullscreen unavailable');
  expect(await fsState(page)).toEqual({ fullscreen: null, style: 'object-fit: cover', controls: false });
});

test('Shift+F steps 1.35× → 1.75× → fullscreen → normal', async ({ page }) => {
  await page.keyboard.press('Shift+F');
  expect(await ig.toasts(page)).toEqual(['Size 1.35×']);
  await expect
    .poll(() => ig.theaterState(page))
    .toEqual({ display: 'block', canvas: { left: 445, top: 52, width: 391, height: 696 } });
  // The seek bar follows the enlarged picture.
  await expect
    .poll(async () => (await ig.barState(page))?.rect)
    .toEqual({ left: 445, top: 730, width: 391, height: 18, right: 836, bottom: 748 });

  await page.keyboard.press('Shift+F');
  expect(await ig.toasts(page)).toEqual(['Size 1.35×', 'Size 1.75×']);
  await expect
    .poll(() => ig.theaterState(page))
    .toEqual({ display: 'block', canvas: { left: 426, top: 20, width: 428, height: 760 } });

  await page.keyboard.press('Shift+F');
  await expect
    .poll(() => fsState(page))
    .toEqual({ fullscreen: 'v1', style: 'object-fit: contain !important;', controls: true });
  expect((await ig.theaterState(page))?.display).toBe('none');

  // Back to normal. The "Normal size" toast is not shown here: the page is
  // still fullscreen at that moment and toasts are never drawn over fullscreen.
  await page.keyboard.press('Shift+F');
  await expect.poll(() => fsState(page)).toEqual({ fullscreen: null, style: 'object-fit: cover;', controls: false });
  expect((await ig.theaterState(page))?.display).toBe('none');

  // And round again.
  await page.keyboard.press('Shift+F');
  expect(await ig.toasts(page)).toEqual(['Size 1.35×', 'Size 1.75×', 'Size 1.35×']);
  expect((await ig.theaterState(page))?.display).toBe('block');
});

test('Esc closes the theater, and passes through when none is open', async ({ page }) => {
  await page.keyboard.press('Shift+F');
  await page.keyboard.press('Shift+F');
  await ig.clearKeyLog(page);
  await page.keyboard.press('Escape');
  expect(await ig.toasts(page)).toEqual(['Size 1.35×', 'Size 1.75×', 'Normal size']);
  expect((await ig.theaterState(page))?.display).toBe('none');
  expect(await ig.keyLog(page)).toEqual([]);

  await page.keyboard.press('Escape');
  expect(await ig.keyLog(page)).toEqual([
    { type: 'keydown', key: 'Escape', code: 'Escape', defaultPrevented: false, repeat: false },
    { type: 'keyup', key: 'Escape', code: 'Escape', defaultPrevented: false, repeat: false },
  ]);
  expect((await ig.toasts(page)).length).toBe(3);

  // After closing, Shift+F starts over.
  await page.keyboard.press('Shift+F');
  expect(await ig.lastToast(page)).toBe('Size 1.35×');
});

test('theater: clicking the picture toggles play, clicking outside closes it', async ({ page }) => {
  await page.keyboard.press('Shift+F');
  await expect.poll(async () => (await ig.theaterState(page))?.display).toBe('block');
  await page.mouse.click(640, 400);
  expect((await ig.videoState(page, V1)).paused).toBe(true);
  expect(await ig.lastToast(page)).toBe('❚❚ Pause');
  await page.mouse.click(640, 400);
  await ig.waitPlaying(page, V1);
  expect(await ig.lastToast(page)).toBe('▶ Play');

  await page.mouse.click(100, 400);
  expect(await ig.lastToast(page)).toBe('Normal size');
  expect((await ig.theaterState(page))?.display).toBe('none');
  expect(await ig.toasts(page)).toEqual(['Size 1.35×', '❚❚ Pause', '▶ Play', 'Normal size']);
});

test('P toggles picture-in-picture', async ({ page }) => {
  await page.keyboard.press('p');
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement?.id ?? null)).toBe('v1');
  await page.keyboard.press('p');
  await expect.poll(() => page.evaluate(() => document.pictureInPictureElement?.id ?? null)).toBe(null);
  expect(await ig.toasts(page)).toEqual([]);
});

test('P shows a toast when picture-in-picture is unavailable', async ({ page }) => {
  await page.evaluate(() => Object.defineProperty(document, 'pictureInPictureEnabled', { value: false }));
  await page.keyboard.press('p');
  expect(await ig.toasts(page)).toEqual(['Picture-in-picture unavailable']);
  expect(await page.evaluate(() => document.pictureInPictureElement)).toBe(null);
});

test('P shows a toast when the browser refuses picture-in-picture', async ({ page }) => {
  await page.$eval(V1, (v: HTMLVideoElement) => {
    v.requestPictureInPicture = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await page.keyboard.press('p');
  await ig.expectToast(page, 'Picture-in-picture unavailable');
});
