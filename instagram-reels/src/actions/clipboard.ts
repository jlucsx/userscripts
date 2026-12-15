// ───────────────────────── actions: clipboard ─────────────────────────

import { getVideoLink } from '../finder';
import type { Ctx } from '../types';

// Clipboard: async API first, then execCommand with our own copy handler.
export const installCopyHandler = (c: Ctx): void => {
  document.addEventListener(
    'copy',
    (e) => {
      if (c.state.pendingCopy === null) return;
      e.clipboardData!.setData('text/plain', c.state.pendingCopy);
      e.preventDefault();
      e.stopImmediatePropagation();
      c.state.pendingCopy = null;
    },
    true
  );
};

export const writeClipboard = async (c: Ctx, text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    c.state.pendingCopy = text;
    try {
      document.execCommand('copy');
      return c.state.pendingCopy === null;
    } finally {
      c.state.pendingCopy = null;
    }
  }
};

export const copyLink = (c: Ctx, v: HTMLVideoElement): void => {
  const link = getVideoLink(v);
  if (!link) {
    c.ui.toast(v, 'No link for this video');
    return;
  }
  writeClipboard(c, link).then((ok) => c.ui.toast(v, ok ? '🔗 Link copied' : 'Copy failed'));
};

export const hasTextSelection = (): boolean => {
  const s = getSelection();
  return !!s && !s.isCollapsed && s.toString().trim() !== '';
};
