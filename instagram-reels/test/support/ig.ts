import type { Page } from '@playwright/test';
import { expect } from './fixture';

type Part = 'theater' | 'bar' | 'toast' | 'help' | 'caption';
type KeyLog = { type: string; key: string; code: string; defaultPrevented: boolean; repeat: boolean };

declare global {
  interface Window {
    __ig: {
      roots: ShadowRoot[];
      toasts: { text: string; opacity: string }[];
      find: Record<Part, () => HTMLElement | null>;
    };
    __clicks: { mute: number; next: number; prev: number; trayNext: number };
    __keys: KeyLog[];
    __openDialog: () => void;
    __sr?: {
      started: { kind: string | null; lang: string; processLocally: boolean }[];
      aborted: number;
      active: unknown;
      availableCalls: unknown[];
      installCalls: number;
      emit: (text: string, isFinal: boolean) => boolean;
    };
  }
}

export const STORE_KEY = 'jlucsx.instagramReelsPlayer';

// ── navigation ──

export const REELS_URL = 'https://www.instagram.com/reels/REEL1/';
export const FEED_URL = 'https://www.instagram.com/';
export const POST_URL = 'https://www.instagram.com/p/POST1/';
export const STORY_URL = 'https://www.instagram.com/stories/someone/123/';

/** A CSS selector for a <video> on the page. */
export type VideoSel = string;

export const waitPlaying = async (page: Page, sel: VideoSel) => {
  await expect
    .poll(() => page.$eval(sel, (v: HTMLVideoElement) => !v.paused && v.readyState >= 3 && v.currentTime > 0))
    .toBe(true);
};

/** Open a page and wait for the video in view to play (and the script's UI). */
export const open = async (page: Page, url: string, playing?: VideoSel) => {
  await page.goto(url);
  if (playing) {
    await waitPlaying(page, playing);
    await waitBarShown(page);
  }
};

export const openReels = (page: Page) => open(page, REELS_URL, '#v1');

/** Pause and seek a video; resolves once the seek is done. */
export const pauseAt = (page: Page, sel: VideoSel, t: number) =>
  page.$eval(
    sel,
    (v: HTMLVideoElement, t) =>
      new Promise<void>((resolve) => {
        v.pause();
        if (v.currentTime === t && !v.seeking) return resolve();
        v.addEventListener('seeked', () => resolve(), { once: true });
        v.currentTime = t;
      }),
    t
  );

export const videoState = (page: Page, sel: VideoSel) =>
  page.$eval(sel, (v: HTMLVideoElement) => ({
    currentTime: v.currentTime,
    duration: v.duration,
    paused: v.paused,
    muted: v.muted,
    volume: v.volume,
    playbackRate: v.playbackRate,
  }));

export const currentTime = (page: Page, sel: VideoSel) =>
  page.$eval(sel, (v: HTMLVideoElement) => v.currentTime);

/** Scroll the reels scroller to reel n (0-based) and wait for it to play. */
export const goToReel = async (page: Page, n: number) => {
  await page.$eval('#scroller', (s, n) => s.scrollTo({ top: n * innerHeight, behavior: 'instant' }), n);
  await waitPlaying(page, `#v${n + 1}`);
};

/** Scroll the feed so the given element sits just below the top bar. */
export const scrollFeedTo = async (page: Page, sel: string) => {
  await page.$eval(sel, (el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 60, behavior: 'instant' }));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};

// ── the script's UI (closed shadow root) ──

export const toasts = (page: Page) => page.evaluate(() => window.__ig.toasts.map((t) => t.text));
export const clearToasts = (page: Page) => page.evaluate(() => void (window.__ig.toasts.length = 0));
export const lastToast = (page: Page) => page.evaluate(() => window.__ig.toasts.at(-1)?.text ?? null);

/** Waits until the latest toast has exactly this text. */
export const expectToast = (page: Page, text: string) => expect.poll(() => lastToast(page)).toBe(text);

export const toastState = (page: Page) =>
  page.evaluate(() => {
    const t = window.__ig.find.toast();
    return t ? { text: t.textContent, opacity: t.style.opacity } : null;
  });

export const helpState = (page: Page) =>
  page.evaluate(() => {
    const h = window.__ig.find.help();
    return h ? { text: h.textContent, opacity: h.style.opacity } : null;
  });

export const captionState = (page: Page) =>
  page.evaluate(() => {
    const c = window.__ig.find.caption();
    return c ? { text: c.textContent, opacity: c.style.opacity } : null;
  });

type Box = { left: number; top: number; width: number; height: number; right: number; bottom: number };
const box = (r: DOMRect): Box => ({
  left: r.left,
  top: r.top,
  width: r.width,
  height: r.height,
  right: r.right,
  bottom: r.bottom,
});

export const barState = (page: Page) =>
  page.evaluate(() => {
    const bar = window.__ig.find.bar();
    if (!bar) return null;
    const r = bar.getBoundingClientRect();
    const tip = [...bar.children].find((e) => (e as HTMLElement).style.whiteSpace === 'nowrap') as HTMLElement;
    return {
      display: bar.style.display,
      rect: { left: r.left, top: r.top, width: r.width, height: r.height, right: r.right, bottom: r.bottom },
      tip: tip ? { text: tip.textContent, display: tip.style.display } : null,
    };
  });

export const waitBarShown = (page: Page) =>
  expect.poll(async () => (await barState(page))?.display ?? 'none').toBe('block');

export const rectOf = async (page: Page, sel: string): Promise<Box> =>
  box(await page.$eval(sel, (e) => e.getBoundingClientRect().toJSON() as DOMRect));

export const theaterState = (page: Page) =>
  page.evaluate(() => {
    const t = window.__ig.find.theater();
    const c = t?.querySelector('canvas');
    if (!t || !c) return null;
    const r = c.getBoundingClientRect();
    return {
      display: t.style.display,
      canvas: { left: r.left, top: r.top, width: r.width, height: r.height },
    };
  });

// ── page-side logs ──

export const clicks = (page: Page) => page.evaluate(() => ({ ...window.__clicks }));
export const keyLog = (page: Page) => page.evaluate(() => window.__keys.slice());
export const clearKeyLog = (page: Page) => page.evaluate(() => void (window.__keys.length = 0));
export const settings = (page: Page) =>
  page.evaluate((k) => localStorage.getItem(k), STORE_KEY).then((s) => (s === null ? null : JSON.parse(s)));
