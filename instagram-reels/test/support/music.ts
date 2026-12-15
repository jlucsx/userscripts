import type { Page, Request, TestInfo } from '@playwright/test';
import { CDN_HOST, test } from './fixture';
import * as ig from './ig';

declare global {
  interface Window {
    __audios: HTMLAudioElement[];
    __blockAudio: boolean;
    __setHidden: (hidden: boolean) => void;
  }
}
export const MUSIC_KEY = `${ig.STORE_KEY}.music`;
export const PHOTO_URL = 'https://www.instagram.com/p/PHOTOM1/';
export const SONG_URL = `https://${CDN_HOST}/v/music.webm?song=1`;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const idOf = (code: string) => [...code].reduce((id, ch) => id * 64n + BigInt(ALPHABET.indexOf(ch)), 0n).toString();

export type Answer = 'song' | 'none' | number | Record<string, unknown>;

export const song = (use: Record<string, unknown> = {}, asset: Record<string, unknown> = {}) => ({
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
export const mockApi = async (page: Page, answers: Record<string, Answer>) => {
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
export const recordAudio = (page: Page) =>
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

export const music = (page: Page) =>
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

export const pillShown = async (page: Page) => (await music(page)).pill?.display === 'flex';
export const playing = async (page: Page) => (await music(page)).audio?.paused === false;

export const pillCenter = (page: Page) =>
  page.evaluate(() => {
    const pill = window.__ig.roots
      .flatMap((r) => [...r.children])
      .find((e) => (e.textContent ?? '').includes('♫'))!;
    const r = pill.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
export const musicSetup = async ({ page }: { page: Page }, info: TestInfo) => {
  test.skip(info.project.name === 'baseline', 'photo-post music is new in 2.10.0');
  await recordAudio(page);
};
