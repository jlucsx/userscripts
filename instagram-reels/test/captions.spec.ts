import { expect, test } from './support/fixture';
import * as ig from './support/ig';

// The browser's real on-device recognizer can't run headless (see the
// `speech` option in support/fixture.ts); a stand-in answers available().

test.describe('no on-device model (default stand-in)', () => {
  test('C says there is no on-device model', async ({ page }) => {
    await ig.openReels(page);
    await page.keyboard.press('c');
    await ig.expectToast(page, 'Captions: no on-device speech model for en-US');
    expect(await page.evaluate(() => window.__sr!.availableCalls)).toEqual([
      { langs: ['en-US'], processLocally: true },
    ]);
    expect(await page.evaluate(() => window.__sr!.started)).toEqual([]);
  });
});

test.describe('no speech recognition', () => {
  test.use({ speech: 'missing' });
  test('C says the browser has no speech recognition', async ({ page }) => {
    await ig.openReels(page);
    await page.keyboard.press('c');
    expect(await ig.toasts(page)).toEqual(['Captions: no speech recognition in this browser']);
  });
});

test.describe('model to download', () => {
  test.use({ speech: 'downloadable' });
  test('C installs the model, then turns captions on', async ({ page }) => {
    await ig.openReels(page);
    await page.keyboard.press('c');
    await expect.poll(() => ig.toasts(page)).toEqual(['Downloading the speech model…', 'Captions on']);
    expect(await page.evaluate(() => window.__sr!.installCalls)).toBe(1);
  });
});

test.describe('model available', () => {
  test.use({ speech: 'available' });

  test('C turns captions on and off; recognized speech is shown on the video', async ({ page }) => {
    await ig.openReels(page);
    await page.keyboard.press('c');
    await ig.expectToast(page, 'Captions on');
    await expect
      .poll(() => page.evaluate(() => window.__sr!.started))
      .toEqual([{ kind: 'audio', lang: 'en-US', processLocally: true }]);
    await expect.poll(() => ig.settings(page)).toEqual({ rate: 1, volume: null, captions: true });

    expect(await page.evaluate(() => window.__sr!.emit('hello', false))).toBe(true);
    expect(await ig.captionState(page)).toEqual({ text: 'hello', opacity: '1' });
    await page.evaluate(() => window.__sr!.emit('hello world', true));
    await page.evaluate(() => window.__sr!.emit('again', false));
    expect(await ig.captionState(page)).toEqual({ text: 'hello world again', opacity: '1' });

    await page.keyboard.press('c');
    await ig.expectToast(page, 'Captions off');
    expect(await ig.captionState(page)).toEqual({ text: '', opacity: '0' });
    expect(await page.evaluate(() => window.__sr!.active)).toBe(null);
    await expect.poll(() => ig.settings(page)).toEqual({ rate: 1, volume: null, captions: false });
  });

  test('captions stay on after a reload', async ({ page }) => {
    await ig.openReels(page);
    await page.keyboard.press('c');
    await ig.expectToast(page, 'Captions on');
    await expect.poll(() => ig.settings(page)).toEqual({ rate: 1, volume: null, captions: true });

    await page.reload();
    await ig.waitPlaying(page, '#v1');
    await expect.poll(() => page.evaluate(() => window.__sr!.started.length)).toBe(1);
    await page.evaluate(() => window.__sr!.emit('restored', false));
    expect(await ig.captionState(page)).toEqual({ text: 'restored', opacity: '1' });
    await page.keyboard.press('c');
    await ig.expectToast(page, 'Captions off');
  });
});
