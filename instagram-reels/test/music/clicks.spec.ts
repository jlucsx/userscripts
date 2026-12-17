// Photo posts with music (new in 2.10.0): release build only.
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixture';
import * as ig from '../support/ig';
import { PHOTO_URL, mockApi, music, musicSetup, pillCenter, pillShown, playing } from '../support/music';

declare global {
  interface Window {
    __auxPrevented: boolean[];
  }
}

test.beforeEach(musicSetup);

test('when the browser waits for a click, the pill shows ▶ and a click starts the music', async ({ page }) => {
  await page.addInitScript(() => (window.__blockAudio = true));
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(async () => (await music(page)).pill?.text).toBe('▶♫ Test Artist · Test Song');
  await page.evaluate(() => (window.__blockAudio = false));
  const { x, y } = await pillCenter(page);
  await page.mouse.click(x, y);
  await expect.poll(() => playing(page)).toBe(true);
  expect((await music(page)).pill!.text.startsWith('🔊')).toBe(true);
  await page.mouse.click(x, y); // playing: the pill mutes
  await ig.expectToast(page, '🔇 Muted');
});

const photoPoint = (page: Page, fx: number, fy: number) =>
  page.$eval('img.photo', (img, [fx, fy]) => {
    const r = img.getBoundingClientRect();
    return { x: r.left + r.width * fx!, y: r.top + r.height * fy! };
  }, [fx, fy]);

test('a click on the photo plays or pauses the music, like Space', async ({ page }) => {
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  const { x, y } = await photoPoint(page, 0.5, 0.5); // lands on the overlay, not the <img>
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.className, [x, y])).toBe('overlay');
  await page.mouse.click(x, y);
  await ig.expectToast(page, '❚❚ Pause');
  expect((await music(page)).audio!.paused).toBe(true);
  await page.waitForTimeout(1200); // a click pause sticks like a Space pause
  expect((await music(page)).audio!.paused).toBe(true);
  await page.mouse.click(x, y);
  await ig.expectToast(page, '▶ Play');
  await expect.poll(() => playing(page)).toBe(true);
});

test('clicks on controls over the photo, with modifier keys, or on the pill leave playback alone', async ({ page }) => {
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await ig.clearToasts(page);
  await page.click('#tags');
  const mid = await photoPoint(page, 0.5, 0.5);
  await page.keyboard.down('Control');
  await page.mouse.click(mid.x, mid.y);
  await page.keyboard.up('Control');
  await page.mouse.click(mid.x, mid.y, { button: 'right' });
  await page.waitForTimeout(300);
  expect((await music(page)).audio!.paused).toBe(false);
  expect(await ig.toasts(page)).toEqual([]);
  const { x, y } = await pillCenter(page); // the pill mutes; it doesn't pause
  await page.mouse.click(x, y);
  await ig.expectToast(page, '🔇 Muted');
  expect((await music(page)).audio!.paused).toBe(false);
});

test('a middle click on the photo hides the pill, another brings it back; the music plays on', async ({ page }) => {
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await expect.poll(() => pillShown(page)).toBe(true);
  await page.evaluate(() => {
    window.__auxPrevented = [];
    window.addEventListener('auxclick', (e) => window.__auxPrevented.push(e.defaultPrevented));
  });
  await ig.clearToasts(page);
  const { x, y } = await photoPoint(page, 0.5, 0.5);
  await page.mouse.click(x, y, { button: 'middle' });
  await expect.poll(() => pillShown(page)).toBe(false);
  await page.waitForTimeout(1200); // the next scans keep it hidden
  expect(await pillShown(page)).toBe(false);
  expect((await music(page)).audio!.paused).toBe(false);
  expect(await ig.toasts(page)).toEqual([]);
  await page.click('#tags', { button: 'middle' }); // a control over the photo keeps its middle click
  await page.waitForTimeout(300);
  expect(await pillShown(page)).toBe(false);
  expect(await page.evaluate(() => window.__auxPrevented)).toEqual([true, false]);
  await page.mouse.click(x, y, { button: 'middle' });
  await expect.poll(() => pillShown(page)).toBe(true);
  expect((await music(page)).audio!.paused).toBe(false);
});

test('a photo without music ignores clicks', async ({ page }) => {
  const calls = await mockApi(page, { PHOTOM1: 'none' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => calls.length).toBe(1);
  await page.waitForTimeout(400);
  const { x, y } = await photoPoint(page, 0.5, 0.5);
  await page.mouse.click(x, y);
  await page.waitForTimeout(300);
  expect(await ig.toasts(page)).toEqual([]);
  expect(await music(page)).toEqual({ audio: null, pill: null });
});

test('when the browser waits for a click, a click on the photo starts the music (and does not pause it again)', async ({ page }) => {
  await page.addInitScript(() => (window.__blockAudio = true));
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(async () => (await music(page)).pill?.text.startsWith('▶')).toBe(true);
  await page.evaluate(() => (window.__blockAudio = false));
  const { x, y } = await photoPoint(page, 0.5, 0.5);
  await page.mouse.click(x, y);
  await expect.poll(() => playing(page)).toBe(true);
  await page.waitForTimeout(400);
  expect((await music(page)).audio!.paused).toBe(false);
});

test('when the browser waits for a click, any key press also starts the music', async ({ page }) => {
  await page.addInitScript(() => (window.__blockAudio = true));
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(async () => (await music(page)).pill?.text.startsWith('▶')).toBe(true);
  await page.evaluate(() => (window.__blockAudio = false));
  await page.keyboard.press('x');
  await expect.poll(() => playing(page)).toBe(true);
});
