// ───────────────────────── keyboard: listeners ─────────────────────────

import { hasTextSelection } from '../actions/clipboard';
import { coveredByDialog, getActiveVideo } from '../finder';
import { isTyping } from '../util';
import { keyId } from './key-id';
import type { Action, Ctx } from '../types';

const keyOf = (e: KeyboardEvent): string => e.code || e.key;
const block = (e: Event): void => {
  e.preventDefault();
  e.stopImmediatePropagation();
};

// No video, but maybe a photo post's music: the keys that have a music
// counterpart act on it.
const runOnMusic = (c: Ctx, e: KeyboardEvent, action: Action, consumed: Set<string>): void => {
  if (action.music === null) return;
  const t = c.music.keyTarget();
  if (!t) return;
  block(e);
  consumed.add(keyOf(e));
  if (e.repeat && !action.repeat) return;
  action.music(t);
};

const onKeyDown = (c: Ctx, actions: Map<string, Action>, consumed: Set<string>, e: KeyboardEvent): void => {
  consumed.delete(keyOf(e)); // drop stale entries (e.g. keyup lost while ⌘ held)
  if (!e.isTrusted || e.isComposing) return; // ignore page-synthesised keys and IME input
  if (isTyping(e.target as Element | null) || isTyping(document.activeElement)) return;

  const id = keyId(e);
  const action = actions.get(id);
  if (!action) return;
  if (id === 'C-c' && hasTextSelection()) return; // normal copy

  const active = getActiveVideo(c);
  const video = active && !coveredByDialog(active) ? active : null;
  if (action.needsVideo && !video) return runOnMusic(c, e, action, consumed);
  if (action.when && !action.when(video)) return; // e.g. Esc with no theater open

  block(e);
  consumed.add(keyOf(e));
  if (e.repeat && !action.repeat) return;
  action.run(video!);
};

export const installKeyboard = (c: Ctx, actions: Map<string, Action>): void => {
  const consumed = new Set<string>(); // keys whose keydown we took; their keyup/keypress go too

  // Capture phase on window: runs before Instagram's own listeners.
  window.addEventListener('keydown', (e) => onKeyDown(c, actions, consumed, e), true);

  for (const type of ['keypress', 'keyup'] as const) {
    window.addEventListener(
      type,
      (e) => {
        const k = keyOf(e);
        if (!consumed.has(k)) return;
        if (type === 'keyup') consumed.delete(k);
        block(e);
      },
      true
    );
  }
  window.addEventListener('blur', () => consumed.clear());
};
