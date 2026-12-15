// ───────────────────────── helpers ─────────────────────────

import type { Box } from './types';

export const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

export const isVideo = (n: unknown): n is HTMLVideoElement => n instanceof HTMLVideoElement;

export const hasDuration = (v: HTMLMediaElement): boolean =>
  Number.isFinite(v.duration) && v.duration > 0;

export const isTyping = (el: Element | null): boolean =>
  !!el &&
  ((el as HTMLElement).isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export const fmt = (s: number): string => {
  s = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

export const overlapArea = (a: Box, b: Box): number => {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return w > 0 && h > 0 ? w * h : 0;
};
