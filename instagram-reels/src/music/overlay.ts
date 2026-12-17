// The song's credit with a play/mute button, on the photo's top-left corner
// (closed shadow DOM, like the player's own UI, so Instagram's styles and
// scripts can't reach it).

import { frameOf } from './shown';
import type { MusicEls, MusicState, Song } from './state';

const STOP = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu'];

const makeHost = (): HTMLDivElement => {
  const host = document.createElement('div');
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0',
    height: '0',
    zIndex: '2147483646', // under the player's toasts
    pointerEvents: 'none',
  });
  return host;
};

const makePill = (): HTMLDivElement => {
  const pill = document.createElement('div');
  Object.assign(pill.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    display: 'none',
    alignItems: 'center',
    gap: '6px',
    maxWidth: '0px',
    padding: '5px 10px',
    borderRadius: '999px',
    background: 'rgba(0,0,0,.6)',
    color: '#fff',
    font: '600 12px/1.2 system-ui, sans-serif',
    whiteSpace: 'nowrap',
    pointerEvents: 'auto',
    cursor: 'pointer',
    userSelect: 'none',
  });
  return pill;
};

// Clicks stay ours: Instagram would like the post or open it.
const buildPill = (onClick: () => void): MusicEls => {
  const host = makeHost();
  const root = host.attachShadow({ mode: 'closed' });
  const pill = makePill();
  const icon = document.createElement('span');
  const label = document.createElement('span');
  Object.assign(label.style, { overflow: 'hidden', textOverflow: 'ellipsis' });
  pill.append(icon, label);
  root.appendChild(pill);
  pill.addEventListener('click', (e) => {
    e.stopPropagation();
    if (e.isTrusted) onClick();
  });
  for (const type of STOP) pill.addEventListener(type, (e) => e.stopPropagation());
  return { host, pill, icon, label };
};

/** ▶ while paused (or waiting for a click), otherwise the sound state. */
export const renderPill = (m: MusicState): void => {
  const a = m.audio;
  if (!m.els || !a) return;
  const icon = a.paused ? '▶' : a.muted || a.volume === 0 ? '🔇' : '🔊';
  if (m.els.icon.textContent !== icon) m.els.icon.textContent = icon;
};

export const placePill = (m: MusicState): void => {
  if (!m.els || !m.photo || m.els.pill.style.display === 'none') return;
  const r = frameOf(m.photo); // a carousel's frame: the pill stays put as slides move
  const x = Math.round(r.left + 12);
  const y = Math.round(r.top + 12);
  m.els.pill.style.maxWidth = `${Math.max(0, Math.round(r.width - 24))}px`;
  m.els.pill.style.transform = `translate(${x}px, ${y}px)`;
};

export const showPill = (m: MusicState, song: Song, onClick: () => void): void => {
  const els = (m.els ??= buildPill(onClick));
  if (!els.host.isConnected) (document.body || document.documentElement).appendChild(els.host);
  const text = song.artist ? `♫ ${song.artist} · ${song.title}` : `♫ ${song.title}`;
  if (els.label.textContent !== text) {
    els.label.textContent = text;
    els.pill.title = text;
  }
  const hidden = document.fullscreenElement || (m.code && m.hiddenPills.has(m.code));
  els.pill.style.display = hidden ? 'none' : 'flex';
  renderPill(m);
  placePill(m);
};

export const hidePill = (m: MusicState): void => {
  if (m.els) m.els.pill.style.display = 'none';
};
