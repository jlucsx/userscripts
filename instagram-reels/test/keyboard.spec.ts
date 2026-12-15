import { expect, test } from './support/fixture';
import * as ig from './support/ig';

const V1 = '#v1';
const down = (key: string, code: string, extra: Partial<{ repeat: boolean }> = {}) => ({
  type: 'keydown',
  key,
  code,
  defaultPrevented: false,
  repeat: false,
  ...extra,
});
const up = (key: string, code: string) => ({ ...down(key, code), type: 'keyup' });

test.describe('reels', () => {
  test.beforeEach(async ({ page }) => {
    await ig.openReels(page);
    await ig.clearKeyLog(page);
  });

  test('keys are ignored while typing in an input', async ({ page }) => {
    await page.focus('#search');
    await page.keyboard.type('k l');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Shift+Period');
    await page.keyboard.press('?');
    // ← moved the caret instead of seeking.
    expect(await page.inputValue('#search')).toBe('k >?l');
    const s = await ig.videoState(page, V1);
    expect([s.paused, s.playbackRate]).toEqual([false, 1]);
    expect(await ig.toasts(page)).toEqual([]);
    expect((await ig.helpState(page))?.opacity ?? '0').toBe('0');
  });

  test('keys are ignored while a dialog covers the video', async ({ page }) => {
    await page.evaluate(() => window.__openDialog());
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Shift+F');
    const s = await ig.videoState(page, V1);
    expect(s.paused).toBe(false);
    expect(await ig.toasts(page)).toEqual([]);
    expect((await ig.theaterState(page))?.display ?? 'none').toBe('none');
    const log = (await ig.keyLog(page)).filter((k) => k.type === 'keydown');
    expect(log.map((k) => [k.code, k.defaultPrevented])).toEqual([
      ['Space', false],
      ['ArrowRight', false],
      ['ShiftLeft', false],
      ['KeyF', false],
    ]);
  });

  test('plain ↑/↓ are left to Instagram', async ({ page }) => {
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    expect(await ig.keyLog(page)).toEqual([
      down('ArrowDown', 'ArrowDown'),
      up('ArrowDown', 'ArrowDown'),
      down('ArrowUp', 'ArrowUp'),
      up('ArrowUp', 'ArrowUp'),
    ]);
    expect(await ig.toasts(page)).toEqual([]);
  });

  test('keydown, keypress and keyup of consumed keys never reach the page', async ({ page }) => {
    await page.keyboard.press('k');
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    expect(await ig.keyLog(page)).toEqual([]);
    // An unbound key goes through untouched, keypress included.
    await page.keyboard.press('x');
    expect(await ig.keyLog(page)).toEqual([
      down('x', 'KeyX'),
      { ...down('x', 'KeyX'), type: 'keypress' },
      up('x', 'KeyX'),
    ]);
    expect(await ig.toasts(page)).toHaveLength(3);
  });

  test('Shift+←/→ pass through when there is no previous/next button', async ({ page }) => {
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowLeft');
    const log = (await ig.keyLog(page)).filter((k) => k.type === 'keydown' && k.key.startsWith('Arrow'));
    expect(log).toEqual([down('ArrowRight', 'ArrowRight'), down('ArrowLeft', 'ArrowLeft')]);
    expect(await ig.toasts(page)).toEqual([]);
    expect(await ig.clicks(page)).toEqual({ mute: 0, next: 0, prev: 0, trayNext: 0 });
  });

  test('auto-repeat repeats seeking but not play/pause or speed', async ({ page }) => {
    await ig.pauseAt(page, V1, 1);
    await page.keyboard.down('ArrowRight');
    await page.keyboard.down('ArrowRight');
    await page.keyboard.up('ArrowRight');
    expect(await ig.currentTime(page, V1)).toBeCloseTo(11, 5);
    expect(await ig.toasts(page)).toEqual(['+5s  0:06 / 0:12', '+5s  0:11 / 0:12']);

    await page.keyboard.down('k');
    await page.keyboard.down('k');
    await page.keyboard.down('k');
    await page.keyboard.up('k');
    expect(await ig.toasts(page)).toEqual(['+5s  0:06 / 0:12', '+5s  0:11 / 0:12', '▶ Play']);
    expect((await ig.videoState(page, V1)).paused).toBe(false);

    await page.keyboard.down('Shift');
    await page.keyboard.down('Period');
    await page.keyboard.down('Period');
    await page.keyboard.up('Period');
    await page.keyboard.up('Shift');
    expect((await ig.videoState(page, V1)).playbackRate).toBe(1.25);
    expect(await ig.lastToast(page)).toBe('Speed 1.25×');

    // Repeats of consumed keys are swallowed too.
    expect((await ig.keyLog(page)).filter((k) => k.code !== 'ShiftLeft')).toEqual([]);
  });
});

test.describe('feed', () => {
  test.beforeEach(async ({ page }) => {
    await ig.open(page, ig.FEED_URL, '#fv');
  });

  test('with no video in view, Space/K/M/← are not intercepted', async ({ page }) => {
    await ig.scrollFeedTo(page, '#post-photo');
    await expect.poll(async () => (await ig.barState(page))?.display).toBe('none');
    await ig.clearKeyLog(page);
    const y0 = await page.evaluate(() => scrollY);
    await page.keyboard.press('k');
    await page.keyboard.press('m');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('Space');
    const log = (await ig.keyLog(page)).filter((k) => k.type === 'keydown');
    expect(log).toEqual([down('k', 'KeyK'), down('m', 'KeyM'), down('ArrowLeft', 'ArrowLeft'), down(' ', 'Space')]);
    // The browser's own Space scrolling still happens.
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y0);
    expect(await ig.toasts(page)).toEqual([]);
    expect((await ig.clicks(page)).mute).toBe(0);
  });

  test("Shift+←/→ click the carousel's Next/Go back buttons", async ({ page }) => {
    await ig.scrollFeedTo(page, '#post-carousel');
    const index = () => page.$eval('.carousel', (c) => (c as HTMLElement).dataset.index);
    await ig.clearKeyLog(page);

    // Photo slides: no video in view, the buttons still work.
    await page.keyboard.press('Shift+ArrowRight');
    expect(await index()).toBe('1');
    await page.keyboard.press('Shift+ArrowRight');
    expect(await index()).toBe('2');
    expect(await ig.clicks(page)).toEqual({ mute: 0, next: 2, prev: 0, trayNext: 0 });

    // The video slide plays; Shift+← from it goes back.
    await ig.waitPlaying(page, '#cv');
    await page.keyboard.press('Shift+ArrowLeft');
    expect(await index()).toBe('1');
    await page.keyboard.press('Shift+ArrowLeft');
    expect(await index()).toBe('0');
    expect(await ig.clicks(page)).toEqual({ mute: 0, next: 2, prev: 2, trayNext: 0 });
    expect((await ig.keyLog(page)).filter((k) => k.code !== 'ShiftLeft')).toEqual([]);

    // First slide: no Go back button, so the key passes through.
    await page.keyboard.press('Shift+ArrowLeft');
    expect(await index()).toBe('0');
    expect((await ig.keyLog(page)).filter((k) => k.code === 'ArrowLeft')).toEqual([
      down('ArrowLeft', 'ArrowLeft'),
      up('ArrowLeft', 'ArrowLeft'),
    ]);
    expect(await ig.clicks(page)).toEqual({ mute: 0, next: 2, prev: 2, trayNext: 0 });
  });

  test("Shift+→ on a post without slides passes through (never the stories tray's Next)", async ({ page }) => {
    await ig.scrollFeedTo(page, '#post-photo');
    await ig.clearKeyLog(page);
    await page.keyboard.press('Shift+ArrowRight');
    expect((await ig.keyLog(page)).filter((k) => k.code === 'ArrowRight')).toEqual([
      down('ArrowRight', 'ArrowRight'),
      up('ArrowRight', 'ArrowRight'),
    ]);
    expect(await ig.clicks(page)).toEqual({ mute: 0, next: 0, prev: 0, trayNext: 0 });
  });
});

test('photo story: Shift+←/→ click Instagram\'s Next/Go back', async ({ page }) => {
  await ig.open(page, ig.STORY_URL);
  await ig.clearKeyLog(page);
  await page.keyboard.press('Shift+ArrowRight');
  expect(page.url()).toBe('https://www.instagram.com/stories/someone/124/');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowLeft');
  expect(page.url()).toBe('https://www.instagram.com/stories/someone/124/');
  expect(await ig.clicks(page)).toEqual({ mute: 0, next: 2, prev: 1, trayNext: 0 });
  expect((await ig.keyLog(page)).filter((k) => k.code !== 'ShiftLeft')).toEqual([]);
  // Other keys need a video: none here.
  await page.keyboard.press('k');
  expect((await ig.keyLog(page)).filter((k) => k.type === 'keydown' && k.code === 'KeyK')).toEqual([down('k', 'KeyK')]);
  expect(await ig.toasts(page)).toEqual([]);
});
