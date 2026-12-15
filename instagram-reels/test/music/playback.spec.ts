// Photo posts with music (new in 2.10.0): release build only.
import type { Page } from '@playwright/test';
import { expect, test } from '../support/fixture';
import * as ig from '../support/ig';
import { MUSIC_KEY, PHOTO_URL, idOf, mockApi, music, musicSetup, playing, song, SONG_URL } from '../support/music';

test.beforeEach(musicSetup);

test('a photo post plays its clip of the song, looped, with the credit on the photo', async ({ page }) => {
  const calls = await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url()).toBe(`https://www.instagram.com/api/v1/media/${idOf('PHOTOM1')}/info/`);
  expect(calls[0]!.headers()['x-ig-app-id']).toBe('936619743392459');
  const m = await music(page);
  expect(m.audio!.src).toBe(SONG_URL);
  expect(m.pill).toEqual({ display: 'flex', text: '🔊♫ Test Artist · Test Song' });
  // The clip is 1 s → 3 s of the song: it loops back instead of playing on.
  const samples = await page.evaluate(async () => {
    const out: number[] = [];
    for (let i = 0; i < 40; i++) {
      out.push(window.__audios[0]!.currentTime);
      await new Promise((r) => setTimeout(r, 100));
    }
    return out;
  });
  expect(Math.min(...samples)).toBeGreaterThanOrEqual(0.99);
  expect(Math.max(...samples)).toBeLessThan(3.5);
  expect(samples.some((t, i) => i > 0 && t < samples[i - 1]!)).toBe(true); // looped
});

test('Space/K, M and Shift+↑/↓ control the music; Instagram does not see those keys', async ({ page }) => {
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await ig.clearKeyLog(page);
  await page.keyboard.press('Space');
  await ig.expectToast(page, '❚❚ Pause');
  expect((await music(page)).audio!.paused).toBe(true);
  await page.keyboard.press('k');
  await ig.expectToast(page, '▶ Play');
  await expect.poll(() => playing(page)).toBe(true);
  await page.keyboard.press('m');
  await ig.expectToast(page, '🔇 Muted');
  expect((await music(page)).audio!.muted).toBe(true);
  await page.keyboard.press('m');
  await ig.expectToast(page, '🔊 100%');
  await page.keyboard.press('Shift+ArrowDown');
  await ig.expectToast(page, '🔊 95%');
  expect((await music(page)).audio!.volume).toBe(0.95);
  // Consumed: not even keyup reached the page (Shift itself isn't a bound key).
  expect((await ig.keyLog(page)).filter((k) => k.key !== 'Shift')).toEqual([]);
});

test("the music's mute and volume are its own: remembered, and the videos' settings untouched", async ({ page }) => {
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('m');
  await ig.expectToast(page, '🔇 Muted');
  await expect
    .poll(() => page.evaluate((k) => localStorage.getItem(k), MUSIC_KEY))
    .toBe(JSON.stringify({ muted: true, volume: 0.95 }));
  await page.waitForTimeout(400); // the player's own settings save is debounced by 300 ms
  expect(await ig.settings(page)).toBeNull();
  await page.reload();
  await expect.poll(async () => (await music(page)).audio?.muted).toBe(true);
  expect((await music(page)).audio!.volume).toBe(0.95);
  await expect.poll(async () => (await music(page)).pill?.text).toBe('🔇♫ Test Artist · Test Song');
});

test('a pause with Space sticks while the photo stays in view', async ({ page }) => {
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await page.keyboard.press('Space');
  await page.waitForTimeout(1500); // the watcher scans every second
  expect((await music(page)).audio!.paused).toBe(true);
  expect((await music(page)).pill!.text.startsWith('▶')).toBe(true);
});

// Headless pages are never hidden: fake a tab switch the way the browser
// reports one (document.hidden + visibilitychange).
const fakeTabs = (page: Page) =>
  page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (hidden ? 'hidden' : 'visible'),
    });
    window.__setHidden = (h) => {
      hidden = h;
      document.dispatchEvent(new Event('visibilitychange'));
    };
  });

const audioTime = (page: Page) => page.evaluate(() => window.__audios[0]?.currentTime ?? -1);

test('switching tabs pauses the music where it is; coming back resumes from there', async ({ page }) => {
  await fakeTabs(page);
  await mockApi(page, { PHOTOM1: song({ overlap_duration_in_ms: 6000 }) }); // clip 1 s → 7 s
  await page.goto(PHOTO_URL);
  await expect.poll(() => audioTime(page)).toBeGreaterThan(2.5);
  await page.evaluate(() => window.__setHidden(true));
  await expect.poll(() => playing(page)).toBe(false);
  const left = await audioTime(page);
  await page.waitForTimeout(1500); // scans keep running while hidden
  expect(await audioTime(page)).toBe(left);
  await page.evaluate(() => window.__setHidden(false));
  await expect.poll(() => playing(page)).toBe(true);
  const back = await audioTime(page);
  expect(back).toBeGreaterThanOrEqual(left - 0.01); // not rewound to the clip's start (1 s)
  expect(back).toBeLessThan(left + 0.6);
});

test('music paused with Space stays paused after switching tabs', async ({ page }) => {
  await fakeTabs(page);
  await mockApi(page, { PHOTOM1: 'song' });
  await page.goto(PHOTO_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await page.keyboard.press('Space');
  await ig.expectToast(page, '❚❚ Pause');
  await page.evaluate(() => window.__setHidden(true));
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__setHidden(false));
  await page.waitForTimeout(1200);
  expect((await music(page)).audio!.paused).toBe(true);
});
