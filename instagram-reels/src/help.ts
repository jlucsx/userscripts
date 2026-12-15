// ───────────────────────── help ─────────────────────────

import { CFG } from './config';
import { KEYS } from './keys';

export const KEY_NAMES: Record<string, string> = {
  Escape: 'Esc',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Comma: ',',
  Period: '.',
};
export const prettyKey = (id: string): string => {
  const m = /^(C-)?(A-)?(S-)?(.+)$/.exec(id)!;
  const key = m[4]!;
  const name = KEY_NAMES[key] || (key.length === 1 ? key.toUpperCase() : key);
  return (m[1] ? 'Ctrl+' : '') + (m[2] ? 'Alt+' : '') + (m[3] ? 'Shift+' : '') + name;
};
export const keysOf = (name: string): string => {
  const ids = KEYS[name] || [];
  if (name === 'jumpToPercent' && ids.length > 2) {
    return `${prettyKey(ids[0]!)}–${prettyKey(ids[ids.length - 1]!)}`;
  }
  return ids.map(prettyKey).join(' / ');
};

type Row = [string[], string];

const playbackRows = (): Row[] => [
  [['togglePlay'], 'play · pause'],
  [['seekBack', 'seekForward'], `seek ${CFG.seek}s`],
  [['previous', 'next'], 'previous · next story / slide'],
  [['seekBackLong', 'seekForwardLong'], `seek ${CFG.seekLong}s`],
  [['frameBack', 'frameForward'], 'frame step'],
  [['jumpToPercent'], 'jump to 0–90%'],
  [['toStart', 'toEnd'], 'start · end'],
  [['slower', 'faster'], 'speed'],
  [['volumeDown', 'volumeUp'], 'volume'],
  [['mute'], 'mute'],
];

const viewRows = (): Row[] => [
  [['fullscreen'], 'fullscreen'],
  [
    ['theater'],
    `bigger: ${CFG.theaterSteps
      .map((x) => (x >= 1 ? 'fullscreen' : `${Math.round((1 + x) * 100) / 100}×`))
      .join(' → ')} → normal`,
  ],
  [['closeTheater'], 'back to normal size'],
  [['pip'], 'picture-in-picture'],
  [['copyLink'], 'copy link'],
  [['captions'], 'auto captions (on-device)'],
  [['help'], 'show · hide this help'],
];

export const buildHelp = (): string => {
  const rows: [string, string][] = [...playbackRows(), ...viewRows()]
    .map(([names, label]): [string, string] => [names.map(keysOf).filter(Boolean).join('  '), label])
    .filter(([keys]) => keys);
  rows.push(['↑  ↓', 'previous · next reel (Instagram)']);
  const width = Math.max(...rows.map(([k]) => k.length));
  return rows.map(([k, label]) => `${k.padEnd(width)}   ${label}`).join('\n');
};
