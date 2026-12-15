import { expect, test } from './support/fixture';
import * as ig from './support/ig';

// #v1: 360×640 at (460, 80) → the 18 px bar spans x 460–820, y 702–720.
const V1 = '#v1';
const BAR_Y = 711;
const at = (p: number) => 460 + 360 * p;

test.describe('reels', () => {
  test.beforeEach(async ({ page }) => {
    await ig.openReels(page);
  });

  test('the bar runs along the bottom of the active video', async ({ page }) => {
    const v = await ig.rectOf(page, V1);
    expect(v).toEqual({ left: 460, top: 80, width: 360, height: 640, right: 820, bottom: 720 });
    expect(await ig.barState(page)).toEqual({
      display: 'block',
      rect: { left: 460, top: 702, width: 360, height: 18, right: 820, bottom: 720 },
      tip: { text: '', display: 'none' },
    });
    // It follows the next reel.
    await ig.goToReel(page, 1);
    await expect.poll(async () => (await ig.barState(page))?.rect).toEqual({
      left: 460,
      top: 702,
      width: 360,
      height: 18,
      right: 820,
      bottom: 720,
    });
  });

  test('hovering shows the time under the pointer', async ({ page }) => {
    await ig.pauseAt(page, V1, 0);
    await page.mouse.move(at(0.5), BAR_Y);
    await expect.poll(async () => (await ig.barState(page))?.tip).toEqual({ text: '0:06', display: 'block' });
    await page.mouse.move(at(0.25), BAR_Y);
    await expect.poll(async () => (await ig.barState(page))?.tip).toEqual({ text: '0:03', display: 'block' });
    await page.mouse.move(at(0.9), BAR_Y);
    await expect.poll(async () => (await ig.barState(page))?.tip).toEqual({ text: '0:10', display: 'block' });
    await page.mouse.move(640, 300);
    await expect.poll(async () => (await ig.barState(page))?.tip?.display).toBe('none');
    expect(await ig.currentTime(page, V1)).toBe(0);
  });

  test('clicking the bar seeks', async ({ page }) => {
    await ig.pauseAt(page, V1, 0);
    await page.mouse.click(at(0.25), BAR_Y);
    await expect.poll(() => ig.currentTime(page, V1)).toBeCloseTo(0.25 * 12.008, 5);
    await page.mouse.click(at(0.5), BAR_Y);
    await expect.poll(() => ig.currentTime(page, V1)).toBeCloseTo(0.5 * 12.008, 5);
    expect((await ig.videoState(page, V1)).paused).toBe(true);
    expect(await ig.toasts(page)).toEqual([]);
  });

  test('dragging along the bar scrubs', async ({ page }) => {
    await ig.pauseAt(page, V1, 0);
    await page.mouse.move(at(0.25), BAR_Y);
    await page.mouse.down();
    await expect.poll(() => ig.currentTime(page, V1)).toBeCloseTo(0.25 * 12.008, 5);
    // Dragging keeps working above the bar (pointer capture).
    await page.mouse.move(at(0.5), 400, { steps: 4 });
    await page.mouse.move(at(0.75), 650, { steps: 4 });
    expect((await ig.barState(page))?.tip).toEqual({ text: '0:09', display: 'block' });
    await page.mouse.up();
    await expect.poll(() => ig.currentTime(page, V1)).toBeCloseTo(0.75 * 12.008, 5);
    // Released away from the bar: the tip hides.
    await expect.poll(async () => (await ig.barState(page))?.tip?.display).toBe('none');
  });

  test('the bar hides while a dialog covers the video', async ({ page }) => {
    await page.evaluate(() => window.__openDialog());
    await expect.poll(async () => (await ig.barState(page))?.display).toBe('none');
  });
});

test.describe('feed', () => {
  test.beforeEach(async ({ page }) => {
    await ig.open(page, ig.FEED_URL, '#fv');
  });

  test('the bar sits on the feed video and hides with no video in view', async ({ page }) => {
    const v = await ig.rectOf(page, '#fv');
    const bar = await ig.barState(page);
    expect(bar?.rect).toEqual({
      left: v.left,
      top: v.bottom - 18,
      width: v.width,
      height: 18,
      right: v.right,
      bottom: v.bottom,
    });
    expect(v.width).toBe(360);

    await ig.scrollFeedTo(page, '#post-photo');
    await expect.poll(async () => (await ig.barState(page))?.display).toBe('none');
  });

  test('carousel: the bar shows only on the video slide', async ({ page }) => {
    await ig.scrollFeedTo(page, '#post-carousel');
    await expect.poll(async () => (await ig.barState(page))?.display).toBe('none');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('Shift+ArrowRight');
    await ig.waitPlaying(page, '#cv');
    await ig.waitBarShown(page);
    const v = await ig.rectOf(page, '#cv');
    expect(v.width).toBe(400);
    expect((await ig.barState(page))?.rect).toEqual({
      left: v.left,
      top: v.bottom - 18,
      width: 400,
      height: 18,
      right: v.right,
      bottom: v.bottom,
    });
    await page.keyboard.press('Shift+ArrowLeft');
    await expect.poll(async () => (await ig.barState(page))?.display).toBe('none');
  });
});
