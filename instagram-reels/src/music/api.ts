// Asks Instagram's own API which song a post has. The web app never requests
// it for photo posts, so the page doesn't have it.

import type { MusicState, Song } from './state';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const FALLBACK_APP_ID = '936619743392459'; // Instagram web's public app id
const APP_ID_IN_PAGE = /"X-IG-App-ID"\s*:\s*"(\d{6,20})"/;
const AUDIO_HOST = /(^|\.)(fbcdn\.net|cdninstagram\.com)$/;
export const BACKOFF_MS = 60_000; // after a rate limit, a network error or a dead audio URL
const SIGNED_OUT_MS = 300_000; // 401/403: logged out or checkpoint; don't cache "no music"
const TIMEOUT_MS = 10_000;

// Only what the script reads; everything is checked before use.
interface AssetInfo {
  progressive_download_url?: unknown;
  fast_start_progressive_download_url?: unknown;
  title?: unknown;
  display_artist?: unknown;
  duration_in_ms?: unknown;
}

interface UseInfo {
  audio_asset_start_time_in_ms?: unknown;
  overlap_duration_in_ms?: unknown;
  should_mute_audio?: unknown;
}

const VIDEO = 2; // media_type: 1 photo, 2 video or reel, 8 carousel

interface MediaInfo {
  items?: {
    media_type?: unknown;
    music_metadata?: {
      music_info?: { music_asset_info?: AssetInfo; music_consumption_info?: UseInfo } | null;
    } | null;
  }[];
}

// Shortcode → numeric media id: base 64, from the first 11 characters.
export const shortcodeToId = (code: string): string => {
  let id = 0n;
  for (const ch of code.slice(0, 11)) id = id * 64n + BigInt(ALPHABET.indexOf(ch));
  return id.toString();
};

const readAppId = (m: MusicState): string => {
  if (m.appId) return m.appId;
  for (const s of document.querySelectorAll('script:not([src])')) {
    const hit = APP_ID_IN_PAGE.exec(s.textContent || '');
    if (hit) return (m.appId = hit[1]!);
  }
  return (m.appId = FALLBACK_APP_ID);
};

// Only Instagram's own media hosts, over https.
const audioUrl = (a: AssetInfo): string | null => {
  const raw = text(a.progressive_download_url) || text(a.fast_start_progressive_download_url);
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && AUDIO_HOST.test(u.hostname) ? u.href : null;
  } catch {
    return null;
  }
};

const num = (n: unknown, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? n : fallback;
const text = (s: unknown): string => (typeof s === 'string' ? s : '');

// The clip the app plays: from audio_asset_start_time_in_ms, for
// overlap_duration_in_ms. should_mute_audio (e.g. not licensed here) = none.
// A video already has its song in its own sound: never for one.
export const parseSong = (json: MediaInfo): Song | null => {
  const item = json.items?.[0];
  if (item?.media_type === VIDEO) return null;
  const info = item?.music_metadata?.music_info;
  const asset = info?.music_asset_info;
  const use = info?.music_consumption_info;
  if (!asset || use?.should_mute_audio) return null;
  const url = audioUrl(asset);
  const start = num(use?.audio_asset_start_time_in_ms, 0) / 1000;
  const length = num(use?.overlap_duration_in_ms, num(asset.duration_in_ms, 30_000)) / 1000;
  const total = num(asset.duration_in_ms, Infinity) / 1000;
  if (!url || start < 0 || length <= 0 || start >= total) return null;
  return { url, start, length, title: text(asset.title), artist: text(asset.display_artist) };
};

const fetchInfo = (m: MusicState, code: string): Promise<Response> =>
  fetch(`/api/v1/media/${shortcodeToId(code)}/info/`, {
    headers: { 'X-IG-App-ID': readAppId(m) },
    credentials: 'same-origin',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });

// One request per post. Answers are cached, "no music" included; rate limits,
// errors, timeouts and signed-out answers pause all lookups instead.
export const requestSong = async (m: MusicState, code: string): Promise<void> => {
  m.pending.add(code);
  try {
    const res = await fetchInfo(m, code);
    if (res.status === 401 || res.status === 403) m.retryAt = performance.now() + SIGNED_OUT_MS;
    else if (res.status === 429 || res.status >= 500) m.retryAt = performance.now() + BACKOFF_MS;
    else m.songs.set(code, res.ok ? parseSong((await res.json()) as MediaInfo) : null);
  } catch {
    m.retryAt = performance.now() + BACKOFF_MS;
  } finally {
    m.pending.delete(code);
  }
};
