import { expect, test } from './support/fixture';
import * as ig from './support/ig';

// Reels page: #v1 (REEL1, 30 fps), #v2 (REEL2, 25 fps), #v3 (REEL3). The
// test videos are 12.008 s long (VP9 + Opus WebM from global-setup).
// Chromium keeps media time in whole microseconds, so times read back are
// compared to 5 decimals (toBeCloseTo(x, 5): |diff| < 5 µs).
const V1 = '#v1';

test.beforeEach(async ({ page }) => {
  await ig.openReels(page);
});

test('the fixture video has the expected duration', async ({ page }) => {
  expect((await ig.videoState(page, V1)).duration).toBe(12.008);
});

test('Space and K toggle play/pause with a toast that fades', async ({ page }) => {
  await page.keyboard.press('Space');
  expect((await ig.videoState(page, V1)).paused).toBe(true);
  await ig.expectToast(page, '❚❚ Pause');
  expect(await page.evaluate(() => window.__ig.toasts.at(-1)?.opacity)).toBe('1');

  await page.keyboard.press('k');
  await ig.expectToast(page, '▶ Play');
  await ig.waitPlaying(page, V1);

  await page.keyboard.press('k');
  expect((await ig.videoState(page, V1)).paused).toBe(true);
  expect(await ig.toasts(page)).toEqual(['❚❚ Pause', '▶ Play', '❚❚ Pause']);
  // The toast hides 0.7 s after the last key, keeping its text.
  await expect.poll(() => ig.toastState(page)).toEqual({ text: '❚❚ Pause', opacity: '0' });
});

test('← → J L seek by 5 s and 10 s, clamped to the video', async ({ page }) => {
  await ig.pauseAt(page, V1, 6);
  const steps: [string, number, string][] = [
    ['ArrowLeft', 1, '−5s  0:01 / 0:12'],
    ['ArrowLeft', 0, '−5s  0:00 / 0:12'],
    ['ArrowRight', 5, '+5s  0:05 / 0:12'],
    ['l', 11.958, '+10s  0:11 / 0:12'], // clamped to duration − 0.05
    ['j', 1.958, '−10s  0:01 / 0:12'],
    ['l', 11.958, '+10s  0:11 / 0:12'],
    ['ArrowRight', 11.958, '+5s  0:11 / 0:12'],
    ['j', 1.958, '−10s  0:01 / 0:12'],
    ['j', 0, '−10s  0:00 / 0:12'],
  ];
  for (const [key, t, toast] of steps) {
    await page.keyboard.press(key);
    expect(await ig.currentTime(page, V1)).toBeCloseTo(t, 5);
    expect(await ig.lastToast(page)).toBe(toast);
  }
  expect((await ig.videoState(page, V1)).paused).toBe(true);
});

test('0–9 jump to 0–90 % of the video', async ({ page }) => {
  await ig.pauseAt(page, V1, 4);
  const toasts = [
    '0%  0:00 / 0:12',
    '10%  0:01 / 0:12',
    '20%  0:02 / 0:12',
    '30%  0:03 / 0:12',
    '40%  0:04 / 0:12',
    '50%  0:06 / 0:12',
    '60%  0:07 / 0:12',
    '70%  0:08 / 0:12',
    '80%  0:09 / 0:12',
    '90%  0:10 / 0:12',
  ];
  for (const n of [5, 0, 9, 1, 2, 3, 4, 6, 7, 8]) {
    await page.keyboard.press(String(n));
    expect(await ig.currentTime(page, V1)).toBeCloseTo((12.008 * n) / 10, 5);
    expect(await ig.lastToast(page)).toBe(toasts[n]);
  }
});

test('Home and End jump to the start and the end', async ({ page }) => {
  await ig.pauseAt(page, V1, 6);
  await page.keyboard.press('End');
  expect(await ig.currentTime(page, V1)).toBeCloseTo(11.958, 5);
  expect(await ig.lastToast(page)).toBe('End  0:11 / 0:12');
  await page.keyboard.press('Home');
  expect(await ig.currentTime(page, V1)).toBe(0);
  expect(await ig.lastToast(page)).toBe('Start  0:00 / 0:12');
});

test(', and . step one frame (30 fps) and land mid-frame', async ({ page }) => {
  await ig.pauseAt(page, V1, 3);
  await page.keyboard.press('Period');
  expect(await ig.currentTime(page, V1)).toBeCloseTo(91.5 / 30, 5);
  expect(await ig.lastToast(page)).toBe('Frame ›  0:03 / 0:12');
  await page.keyboard.press('Period');
  expect(await ig.currentTime(page, V1)).toBeCloseTo(92.5 / 30, 5);
  await page.keyboard.press('Comma');
  expect(await ig.currentTime(page, V1)).toBeCloseTo(91.5 / 30, 5);
  expect(await ig.lastToast(page)).toBe('‹ Frame  0:03 / 0:12');
  await page.keyboard.press('Comma');
  await page.keyboard.press('Comma');
  expect(await ig.currentTime(page, V1)).toBeCloseTo(89.5 / 30, 5);
  expect(await ig.lastToast(page)).toBe('‹ Frame  0:02 / 0:12');
});

test('frame step pauses a playing video', async ({ page }) => {
  await page.keyboard.press('Period');
  const { paused, currentTime } = await ig.videoState(page, V1);
  expect(paused).toBe(true);
  // (frame + 0.5) / 30: always half way through a frame
  expect((currentTime * 30) % 1).toBeCloseTo(0.5, 3);
});

test('frame step uses the measured frame rate (25 fps reel)', async ({ page }) => {
  await ig.goToReel(page, 1);
  // The rate is measured from ~20 presented frames once the reel plays.
  await expect.poll(() => ig.currentTime(page, '#v2')).toBeGreaterThan(1.5);
  await ig.pauseAt(page, '#v2', 2);
  await page.keyboard.press('Period');
  expect(await ig.currentTime(page, '#v2')).toBeCloseTo(51.5 / 25, 5);
  expect(await ig.lastToast(page)).toBe('Frame ›  0:02 / 0:12');
  await page.keyboard.press('Comma');
  await page.keyboard.press('Comma');
  expect(await ig.currentTime(page, '#v2')).toBeCloseTo(49.5 / 25, 5);
  expect(await ig.lastToast(page)).toBe('‹ Frame  0:01 / 0:12');
});

test('Shift+, and Shift+. change speed within 0.25×–3×', async ({ page }) => {
  await page.keyboard.press('Shift+Period');
  let s = await ig.videoState(page, V1);
  expect(s.playbackRate).toBe(1.25);
  expect(await page.$eval(V1, (v: HTMLVideoElement) => v.defaultPlaybackRate)).toBe(1.25);
  expect(await ig.lastToast(page)).toBe('Speed 1.25×');

  const up = ['Speed 1.5×', 'Speed 1.75×', 'Speed 2×', 'Speed 2.5×', 'Speed 3×', 'Speed 3×'];
  for (const t of up) {
    await page.keyboard.press('Shift+Period');
    expect(await ig.lastToast(page)).toBe(t);
  }
  expect((await ig.videoState(page, V1)).playbackRate).toBe(3);

  const down = ['2.5', '2', '1.75', '1.5', '1.25', '1', '0.75', '0.5', '0.25', '0.25'];
  for (const t of down) {
    await page.keyboard.press('Shift+Comma');
    expect(await ig.lastToast(page)).toBe(`Speed ${t}×`);
  }
  s = await ig.videoState(page, V1);
  expect(s.playbackRate).toBe(0.25);
});

test('the speed carries over to the next reel', async ({ page }) => {
  await page.keyboard.press('Shift+Period');
  await page.keyboard.press('Shift+Period');
  expect(await ig.lastToast(page)).toBe('Speed 1.5×');
  expect((await ig.videoState(page, '#v2')).playbackRate).toBe(1);
  await ig.goToReel(page, 1);
  expect((await ig.videoState(page, '#v2')).playbackRate).toBe(1.5);
  expect(await page.$eval('#v2', (v: HTMLVideoElement) => v.defaultPlaybackRate)).toBe(1.5);
});

test('Shift+↓/↑ step the volume; up unmutes, 0 mutes, M restores the last level', async ({ page }) => {
  let s = await ig.videoState(page, V1);
  expect([s.muted, s.volume]).toEqual([true, 1]);

  // Down keeps the reel muted.
  await page.keyboard.press('Shift+ArrowDown');
  s = await ig.videoState(page, V1);
  expect([s.muted, s.volume]).toEqual([true, 0.95]);
  expect(await ig.lastToast(page)).toBe('🔇 Muted');
  expect((await ig.clicks(page)).mute).toBe(0);

  // Up unmutes through Instagram's own button.
  await page.keyboard.press('Shift+ArrowUp');
  s = await ig.videoState(page, V1);
  expect([s.muted, s.volume]).toEqual([false, 1]);
  expect(await ig.lastToast(page)).toBe('🔊 100%');
  expect((await ig.clicks(page)).mute).toBe(1);

  await page.keyboard.press('Shift+ArrowUp');
  expect((await ig.videoState(page, V1)).volume).toBe(1);
  expect(await ig.lastToast(page)).toBe('🔊 100%');

  for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowDown');
  expect((await ig.videoState(page, V1)).volume).toBe(0.85);
  expect(await ig.lastToast(page)).toBe('🔊 85%');

  // Instagram setting its own volume is overridden by ours.
  await page.$eval(V1, (v: HTMLVideoElement) => (v.volume = 0.3));
  await expect.poll(async () => (await ig.videoState(page, V1)).volume).toBe(0.85);

  for (let i = 0; i < 17; i++) await page.keyboard.press('Shift+ArrowDown');
  s = await ig.videoState(page, V1);
  expect([s.muted, s.volume]).toEqual([true, 0]);
  expect(await ig.lastToast(page)).toBe('🔇 Muted');
  expect((await ig.clicks(page)).mute).toBe(2);

  // M from volume 0 comes back at the last audible level.
  await page.keyboard.press('m');
  s = await ig.videoState(page, V1);
  expect([s.muted, s.volume]).toEqual([false, 0.05]);
  expect(await ig.lastToast(page)).toBe('🔊 5%');
  expect((await ig.clicks(page)).mute).toBe(3);
});

test("M clicks Instagram's mute button", async ({ page }) => {
  await page.keyboard.press('m');
  expect((await ig.videoState(page, V1)).muted).toBe(false);
  expect((await ig.clicks(page)).mute).toBe(1);
  expect(await ig.lastToast(page)).toBe('🔊 100%');
  await page.keyboard.press('m');
  expect((await ig.videoState(page, V1)).muted).toBe(true);
  expect((await ig.clicks(page)).mute).toBe(2);
  expect(await ig.lastToast(page)).toBe('🔇 Muted');
});

test('M mutes the video directly when there is no mute button', async ({ page }) => {
  await page.evaluate(() => document.querySelectorAll('[role="slider"]').forEach((e) => e.remove()));
  await page.keyboard.press('m');
  expect((await ig.videoState(page, V1)).muted).toBe(false);
  expect(await ig.lastToast(page)).toBe('🔊 100%');
  await page.keyboard.press('m');
  expect((await ig.videoState(page, V1)).muted).toBe(true);
  expect(await ig.lastToast(page)).toBe('🔇 Muted');
  expect((await ig.clicks(page)).mute).toBe(0);
});
