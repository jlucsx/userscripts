import { expect, test } from './support/fixture';
import * as ig from './support/ig';

const V1 = '#v1';

test('speed and volume are saved and restored after a reload', async ({ page }) => {
  await ig.openReels(page);
  expect(await ig.settings(page)).toBe(null);
  await page.keyboard.press('Shift+Period');
  await page.keyboard.press('Shift+Period');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(() => ig.settings(page)).toEqual({ rate: 1.5, volume: 0.9, captions: false });

  await page.reload();
  await ig.waitPlaying(page, V1);
  const s = await ig.videoState(page, V1);
  expect([s.playbackRate, s.volume]).toEqual([1.5, 0.9]);
  // The speed steps on from the restored value.
  await page.keyboard.press('Shift+Period');
  expect(await ig.lastToast(page)).toBe('Speed 1.75×');
  await page.keyboard.press('Shift+ArrowUp');
  expect(await ig.lastToast(page)).toBe('🔊 95%');
  await expect.poll(() => ig.settings(page)).toEqual({ rate: 1.75, volume: 0.95, captions: false });
});

test('invalid saved settings fall back to the defaults', async ({ page }) => {
  await ig.openReels(page);
  await page.evaluate((k) => localStorage.setItem(k, JSON.stringify({ rate: 1.1, volume: 2, captions: 'yes' })), ig.STORE_KEY);
  await page.reload();
  await ig.waitPlaying(page, V1);
  const s = await ig.videoState(page, V1);
  expect([s.playbackRate, s.volume]).toEqual([1, 1]);
  await page.keyboard.press('Shift+Period');
  expect(await ig.lastToast(page)).toBe('Speed 1.25×');
  await expect.poll(() => ig.settings(page)).toEqual({ rate: 1.25, volume: null, captions: false });
});

test('unreadable saved settings are ignored', async ({ page }) => {
  await ig.openReels(page);
  await page.evaluate((k) => localStorage.setItem(k, '{not json'), ig.STORE_KEY);
  await page.reload();
  await ig.waitPlaying(page, V1);
  expect((await ig.videoState(page, V1)).playbackRate).toBe(1);
  await page.keyboard.press('Shift+Comma');
  expect(await ig.lastToast(page)).toBe('Speed 0.75×');
});

test("using Instagram's volume slider hands the volume back to Instagram", async ({ page }) => {
  await ig.openReels(page);
  await page.keyboard.press('Shift+ArrowDown');
  await expect.poll(() => ig.settings(page)).toEqual({ rate: 1, volume: 0.95, captions: false });
  // The slider's track (below its mute button), top right of the reel.
  await page.mouse.click(792, 150);
  expect((await ig.clicks(page)).mute).toBe(0);
  await expect.poll(() => ig.settings(page)).toEqual({ rate: 1, volume: null, captions: false });
  // Instagram's volume now sticks.
  await page.$eval(V1, (v: HTMLVideoElement) => (v.volume = 0.3));
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
  expect((await ig.videoState(page, V1)).volume).toBe(0.3);
});
