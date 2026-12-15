// Photo posts with music (new in 2.10.0): release build only.
import { CDN_HOST, expect, test } from '../support/fixture';
import * as ig from '../support/ig';
import type { Answer } from '../support/music';
import { PHOTO_URL, idOf, mockApi, music, musicSetup, pillShown, playing, song } from '../support/music';

test.beforeEach(musicSetup);

const videoPost = () => {
  const v = song();
  v.items[0]!.media_type = 2; // a video or reel: its song is already in its sound
  return v;
};

test('no music, a video post, muted by Instagram, or an untrusted audio host: nothing plays and keys pass through', async ({ page }) => {
  const answers = [
    'none',
    videoPost(),
    song({ should_mute_audio: true }),
    song({}, { progressive_download_url: 'https://evil.example/x.mp3' }),
  ];
  for (const answer of answers) {
    await page.unrouteAll();
    const calls = await mockApi(page, { PHOTOM1: answer as Answer });
    await page.goto(PHOTO_URL);
    await expect.poll(() => calls.length).toBe(1);
    await page.waitForTimeout(600);
    expect(await music(page)).toEqual({ audio: null, pill: null });
    await ig.clearKeyLog(page);
    await page.keyboard.press('k');
    expect((await ig.keyLog(page)).map((k) => k.defaultPrevented)).toEqual([false, false, false]);
  }
});

test('bad numbers from the API are ignored', async ({ page }) => {
  const calls = await mockApi(page, {
    PHOTOM1: song({ audio_asset_start_time_in_ms: 'soon' as unknown as number, overlap_duration_in_ms: -5 }),
  });
  await page.goto(PHOTO_URL);
  await expect.poll(() => calls.length).toBe(1);
  await page.waitForTimeout(600);
  expect(await music(page)).toEqual({ audio: null, pill: null });
});

test('feed: music only while the photo post is in view, one lookup per post', async ({ page }) => {
  const calls = await mockApi(page, { PHOTO1: 'song' });
  await ig.open(page, ig.FEED_URL, '#fv');
  await page.waitForTimeout(800);
  expect(calls).toHaveLength(0); // a video is being watched: photos aren't even looked up
  await ig.scrollFeedTo(page, '#post-photo');
  await expect.poll(() => playing(page)).toBe(true);
  expect(calls.map((r) => r.url())).toEqual([`https://www.instagram.com/api/v1/media/${idOf('PHOTO1')}/info/`]);
  await ig.scrollFeedTo(page, '#post-video');
  await expect.poll(() => playing(page)).toBe(false);
  expect(await pillShown(page)).toBe(false);
  // The video keeps its keys.
  await ig.waitPlaying(page, '#fv');
  await page.keyboard.press('Space');
  await ig.expectToast(page, '❚❚ Pause');
  expect((await ig.videoState(page, '#fv')).paused).toBe(true);
  await ig.scrollFeedTo(page, '#post-photo');
  await expect.poll(() => playing(page)).toBe(true);
  expect((await music(page)).audio!.t).toBeLessThan(2); // the clip starts over
  expect(calls).toHaveLength(1);
});

test('rate limits and signed-out answers pause lookups instead of caching "no music"', async ({ page }) => {
  for (const status of [429, 403]) {
    await page.unrouteAll();
    const calls = await mockApi(page, { PHOTOM1: status });
    await page.goto(PHOTO_URL);
    await expect.poll(() => calls.length).toBe(1);
    await page.waitForTimeout(1500);
    expect(calls).toHaveLength(1);
    expect(await music(page)).toEqual({ audio: null, pill: null });
  }
});

test('a dead audio URL is dropped and looked up again later', async ({ page }) => {
  const calls = await mockApi(page, { PHOTOM1: song({}, { progressive_download_url: `https://${CDN_HOST}/v/gone.webm` }) });
  await page.goto(PHOTO_URL);
  await expect.poll(() => page.evaluate(() => window.__audios.length)).toBe(1);
  await expect.poll(async () => (await music(page)).pill?.display ?? 'none').toBe('none');
  await page.waitForTimeout(1200);
  expect(calls).toHaveLength(1); // looked up again only after the back-off, not in a loop
  expect((await music(page)).pill?.display).toBe('none');
});

test('stories and pages without photos never look anything up', async ({ page }) => {
  const calls = await mockApi(page, {});
  await page.goto(ig.STORY_URL);
  await page.waitForTimeout(1200);
  await ig.openReels(page);
  await page.waitForTimeout(1200);
  expect(calls).toHaveLength(0);
});
