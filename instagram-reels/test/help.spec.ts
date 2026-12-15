import { expect, test } from './support/fixture';
import * as ig from './support/ig';

const HELP = [
  'Space / K          play · pause',
  '←  →               seek 5s',
  'Shift+←  Shift+→   previous · next story / slide',
  'J  L               seek 10s',
  ',  .               frame step',
  '0–9                jump to 0–90%',
  'Home  End          start · end',
  'Shift+,  Shift+.   speed',
  'Shift+↓  Shift+↑   volume',
  'M                  mute',
  'F                  fullscreen',
  'Shift+F            bigger: 1.35× → 1.75× → fullscreen → normal',
  'Esc                back to normal size',
  'P                  picture-in-picture',
  'Ctrl+C             copy link',
  'C                  auto captions (on-device)',
  '?                  show · hide this help',
  '↑  ↓               previous · next reel (Instagram)',
].join('\n');

test('? shows and hides the help panel', async ({ page }) => {
  await ig.openReels(page);
  await ig.clearKeyLog(page);
  await page.keyboard.press('?');
  expect(await ig.helpState(page)).toEqual({ text: HELP, opacity: '1' });
  // It stays open (no timeout) and follows the video being watched.
  await ig.goToReel(page, 1);
  expect((await ig.helpState(page))?.opacity).toBe('1');
  await page.keyboard.press('?');
  expect(await ig.helpState(page)).toEqual({ text: HELP, opacity: '0' });
  expect((await ig.keyLog(page)).filter((k) => k.key === '?')).toEqual([]);
  expect(await ig.toasts(page)).toEqual([]);
});

test('the help panel hides while a dialog covers the video', async ({ page }) => {
  await ig.openReels(page);
  await page.keyboard.press('?');
  expect((await ig.helpState(page))?.opacity).toBe('1');
  await page.evaluate(() => window.__openDialog());
  await expect.poll(async () => (await ig.helpState(page))?.opacity).toBe('0');
});
