// Photo posts with music (new in 2.10.0): release build only.
import type { Page, Request } from '@playwright/test';
import { CDN_HOST, expect, test } from './support/fixture';
import * as ig from './support/ig';

declare global {
  interface Window {
    __audios: HTMLAudioElement[];
    __blockAudio: boolean;
    __setHidden: (hidden: boolean) => void;
  }
}

const MUSIC_KEY = `${ig.STORE_KEY}.music`;
const PHOTO_URL = 'https://www.instagram.com/p/PHOTOM1/';
const SONG_URL = `https://${CDN_HOST}/v/music.webm?song=1`;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const idOf = (code: string) => [...code].reduce((id, ch) => id * 64n + BigInt(ALPHABET.indexOf(ch)), 0n).toString();

type Answer = 'song' | 'none' | number | Record<string, unknown>;

const song = (use: Record<string, unknown> = {}, asset: Record<string, unknown> = {}) => ({
  items: [
    {
      media_type: 1,
      music_metadata: {
        music_info: {
          music_asset_info: {
            title: 'Test Song',
            display_artist: 'Test Artist',
            progressive_download_url: SONG_URL,
            duration_in_ms: 8000,
            ...asset,
          },
          music_consumption_info: {
            audio_asset_start_time_in_ms: 1000,
            overlap_duration_in_ms: 2000,
            should_mute_audio: false,
            ...use,
          },
        },
      },
    },
  ],
  status: 'ok',
});

/** Answers the media info API per shortcode; returns the requests made. */
const mockApi = async (page: Page, answers: Record<string, Answer>) => {
  const calls: Request[] = [];
  const byId = new Map(Object.entries(answers).map(([code, a]) => [idOf(code), a]));
  await page.route('**/api/v1/media/*/info/', (route) => {
    calls.push(route.request());
    const id = /\/media\/(\d+)\/info\//.exec(route.request().url())?.[1] ?? '';
    const a = byId.get(id) ?? 'none';
    if (typeof a === 'number') return route.fulfill({ status: a, body: '{}' });
    const body = a === 'song' ? song() : a === 'none' ? { items: [{ media_type: 1 }], status: 'ok' } : a;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  return calls;
};

// Records the script's <audio> (never added to the page) and can refuse
// play() like a browser that waits for a click.
const recordAudio = (page: Page) =>
  page.addInitScript(() => {
    window.__audios = [];
    window.__blockAudio = false;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!(this instanceof HTMLAudioElement)) return play.call(this);
      if (!window.__audios.includes(this)) window.__audios.push(this);
      if (window.__blockAudio) return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      return play.call(this);
    };
  });

const music = (page: Page) =>
  page.evaluate(() => {
    const a = window.__audios[0];
    const pill = window.__ig.roots
      .flatMap((r) => [...r.children])
      .find((e) => (e.textContent ?? '').includes('♫')) as HTMLElement | undefined;
    return {
      audio: a ? { src: a.src, paused: a.paused, muted: a.muted, volume: a.volume, t: a.currentTime } : null,
      pill: pill ? { display: pill.style.display, text: pill.textContent ?? '' } : null,
    };
  });

const pillShown = async (page: Page) => (await music(page)).pill?.display === 'flex';
const playing = async (page: Page) => (await music(page)).audio?.paused === false;

const pillCenter = (page: Page) =>
  page.evaluate(() => {
    const pill = window.__ig.roots
      .flatMap((r) => [...r.children])
      .find((e) => (e.textContent ?? '').includes('♫'))!;
    const r = pill.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name === 'baseline', 'photo-post music is new in 2.10.0');
  await recordAudio(page);
});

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

const SET_URL = 'https://www.instagram.com/p/PHOTOSET1/';

const rectOf = (page: Page, selector: string) =>
  page.$eval(selector, (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  });

const pillCorner = (page: Page) =>
  page.evaluate(() => {
    const pill = window.__ig.roots.flatMap((r) => [...r.children]).find((e) => (e.textContent ?? '').includes('♫'))!;
    const r = pill.getBoundingClientRect();
    return { left: Math.round(r.left), top: Math.round(r.top) };
  });

// The pill sits 12px in from the top-left corner of the carousel's frame.
const expectPillInCorner = async (page: Page, frame = '[role="presentation"]') => {
  const f = await rectOf(page, frame);
  await expect.poll(() => pillCorner(page)).toEqual({ left: Math.round(f.left + 12), top: Math.round(f.top + 12) });
};

test('carousel: the pill stays in the frame corner on every photo slide, mid-slide too, and the song keeps going', async ({ page }) => {
  const calls = await mockApi(page, { PHOTOSET1: 'song' });
  await page.goto(SET_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await expectPillInCorner(page);
  await page.click('#next'); // slide 2: slide 1 sits on screen to the left, clipped by the frame
  await page.waitForTimeout(400);
  await expectPillInCorner(page);
  expect(await playing(page)).toBe(true); // the video slide next to it, clipped, doesn't stop it
  await page.$eval('[role="presentation"]', (f) => (f.scrollLeft = 240)); // mid-slide, mostly slide 1… 2
  await page.waitForTimeout(400);
  await expectPillInCorner(page);
  expect(calls.length).toBe(1);
  expect(await page.evaluate(() => window.__audios.length)).toBe(1);
});

test('carousel: a video slide stops the music and hides the pill; a photo slide brings it back', async ({ page }) => {
  await mockApi(page, { PHOTOSET1: 'song' });
  await page.goto(SET_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#next');
  await page.click('#next'); // slide 3 is a video
  await expect.poll(() => pillShown(page)).toBe(false);
  expect((await music(page)).audio!.paused).toBe(true);
  await page.click('#next'); // slide 4, a photo again
  await expect.poll(() => playing(page)).toBe(true);
  await expect.poll(() => pillShown(page)).toBe(true);
  await expectPillInCorner(page);
});

test('carousel: clicks on the slide shown play/pause; clicks where hidden slides sit do nothing', async ({ page }) => {
  await mockApi(page, { PHOTOSET1: 'song' });
  await page.goto(SET_URL);
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#next');
  await page.waitForTimeout(400);
  const f = await rectOf(page, '[role="presentation"]');
  await ig.clearToasts(page);
  await page.mouse.click(f.left - 200, f.top + f.height / 2); // where slide 1 sits, clipped away
  await page.mouse.click(f.left + f.width + 200, f.top + f.height / 2); // where the video slide sits
  await page.waitForTimeout(300);
  expect(await ig.toasts(page)).toEqual([]);
  expect((await music(page)).audio!.paused).toBe(false);
  await page.mouse.click(f.left + f.width / 2, f.top + f.height / 2);
  await ig.expectToast(page, '❚❚ Pause');
  expect((await music(page)).audio!.paused).toBe(true);
  await page.keyboard.press('Space');
  await ig.expectToast(page, '▶ Play');
  await expect.poll(() => playing(page)).toBe(true);
});

test('feed carousel: clicks play/pause on every photo slide; the video slide keeps its own controls', async ({ page }) => {
  await mockApi(page, { CAROUSEL1: 'song' });
  await ig.open(page, ig.FEED_URL, '#fv');
  await ig.scrollFeedTo(page, '#post-carousel');
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#post-carousel [data-dir="next"]'); // slide 2: slide 1 sits clipped, on screen to its left
  await page.waitForTimeout(400);
  await expectPillInCorner(page, '#post-carousel .carousel');
  const f = await rectOf(page, '#post-carousel .carousel');
  await ig.clearToasts(page);
  await page.mouse.click(f.left + f.width / 2, f.top + f.height / 2);
  await ig.expectToast(page, '❚❚ Pause');
  expect((await music(page)).audio!.paused).toBe(true);
  await page.mouse.click(f.left + f.width / 2, f.top + f.height / 2);
  await ig.expectToast(page, '▶ Play');
  await expect.poll(() => playing(page)).toBe(true);
  await page.click('#post-carousel [data-dir="next"]'); // slide 3: a video, with the video player
  await expect.poll(() => pillShown(page)).toBe(false);
  expect((await music(page)).audio!.paused).toBe(true);
  await ig.waitPlaying(page, '#cv');
  await page.keyboard.press('Space');
  await ig.expectToast(page, '❚❚ Pause');
  expect((await ig.videoState(page, '#cv')).paused).toBe(true);
  expect((await music(page)).audio!.paused).toBe(true);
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
