import { test as base, expect, type BrowserContext, type Route } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { MEDIA_DIR, PAGES_DIR, REPO_ROOT } from './paths';

export type ScriptOptions = {
  /** Userscript under test, relative to the repo root (set per project). */
  scriptPath: string;
  /**
   * Speech recognition the script sees (a stand-in, installed before it):
   * the real one can't be used headless (chromium-headless-shell crashes on
   * SpeechRecognition.available(); full Chromium would download a model).
   * 'missing' = no SpeechRecognition at all; otherwise available() answers this.
   */
  speech: 'available' | 'unavailable' | 'downloadable' | 'missing';
};

export const ORIGIN = 'https://www.instagram.com';
export const CDN_HOST = 'instagram.ftest-1.fna.fbcdn.net';

const HERE = path.join(REPO_ROOT, 'instagram-reels/test/support');
const cache = new Map<string, Buffer>();
const load = (file: string): Buffer => {
  let buf = cache.get(file);
  if (!buf) {
    buf = readFileSync(file);
    cache.set(file, buf);
  }
  return buf;
};

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
};
const typeOf = (file: string) => TYPES[path.extname(file)] ?? 'application/octet-stream';

const notFound = (route: Route) =>
  route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' });

// Pages by URL path, like Instagram's client-side routes.
const pageFor = (pathname: string): string | null => {
  if (pathname === '/') return 'feed.html';
  if (/^\/reels?\/[\w-]+\/$/.test(pathname)) return 'reels.html';
  if (/^\/p\/PHOTOSET[\w-]*\/$/.test(pathname)) return 'photo-carousel.html'; // music tests
  if (/^\/p\/PHOTO[\w-]*\/$/.test(pathname)) return 'photo.html'; // photo post (music tests)
  if (/^\/p\/[\w-]+\/$/.test(pathname)) return 'post.html';
  if (/^\/stories\/[\w.-]+\/\d+\/$/.test(pathname)) return 'story.html';
  return null;
};

const serveInstagram = (route: Route, url: URL) => {
  const { pathname } = url;
  if (pathname.startsWith('/static/')) {
    const name = path.basename(pathname);
    const file = path.join(PAGES_DIR, 'static', name);
    if (!/^[\w.-]+\.(js|css)$/.test(name)) return notFound(route);
    return route.fulfill({ status: 200, contentType: typeOf(file), body: load(file) });
  }
  // Media info API (used for photo posts with music): no music anywhere here.
  const info = /^\/api\/v1\/media\/(\w+)\/info\/$/.exec(pathname);
  if (info) {
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [{ id: info[1], media_type: 1 }], num_results: 1, status: 'ok' }),
    });
  }
  const page = pageFor(pathname);
  if (!page) return notFound(route);
  return route.fulfill({
    status: 200,
    contentType: typeOf(page),
    body: load(path.join(PAGES_DIR, page)),
  });
};

// Media with byte ranges (206), so the browser can seek like on the real CDN.
const serveMedia = (route: Route, url: URL) => {
  const name = path.basename(url.pathname);
  if (!/^[\w-]+\.(webm|jpg)$/.test(name)) return notFound(route);
  const file = path.join(MEDIA_DIR, name);
  if (!existsSync(file)) return notFound(route); // e.g. an expired CDN link
  const body = load(file);
  const headers: Record<string, string> = {
    'content-type': typeOf(file),
    'accept-ranges': 'bytes',
    'access-control-allow-origin': '*',
    'cache-control': 'max-age=3600',
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(route.request().headers()['range'] ?? '');
  if (!range || (!range[1] && !range[2])) {
    return route.fulfill({ status: 200, headers: { ...headers, 'content-length': String(body.length) }, body });
  }
  let start: number;
  let end: number;
  if (range[1]) {
    start = Number(range[1]);
    end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
  } else {
    start = Math.max(0, body.length - Number(range[2]));
    end = body.length - 1;
  }
  if (start >= body.length || start > end) {
    return route.fulfill({ status: 416, headers: { ...headers, 'content-range': `bytes */${body.length}` } });
  }
  return route.fulfill({
    status: 206,
    headers: {
      ...headers,
      'content-range': `bytes ${start}-${end}/${body.length}`,
      'content-length': String(end - start + 1),
    },
    body: body.subarray(start, end + 1),
  });
};

const prepareContext = async (context: BrowserContext, opts: ScriptOptions) => {
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.protocol === 'https:' && url.hostname === 'www.instagram.com') return serveInstagram(route, url);
    if (url.protocol === 'https:' && url.hostname === CDN_HOST) return serveMedia(route, url);
    return route.abort('blockedbyclient'); // nothing ever reaches the network
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN });
  // Init scripts run in the order they are added.
  await context.addInitScript({ path: path.join(HERE, 'shadow-hook.js') });
  await context.addInitScript((mode) => {
    (window as unknown as { __srMode: string }).__srMode = mode;
  }, opts.speech);
  await context.addInitScript({ path: path.join(HERE, 'fake-speech.js') });
  await context.addInitScript({ path: path.resolve(REPO_ROOT, opts.scriptPath) });
};

export const test = base.extend<ScriptOptions>({
  scriptPath: ['instagram-reels/test/baseline/v2.9.0.user.js', { option: true }],
  speech: ['unavailable', { option: true }],
  context: async ({ context, scriptPath, speech }, use) => {
    await prepareContext(context, { scriptPath, speech });
    await use(context);
  },
});

export { expect };
