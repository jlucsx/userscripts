// Initial values of the former `ui` closure's `let`s.

import type { UiState } from '../types';

const createFirstHalf = () => ({
  els: null,
  target: null,
  shown: false,
  covered: false,
  hover: false,
  dragging: false,
  dragVideo: null,
  dragTime: 0,
  rafId: 0,
  awakeUntil: 0,
  lastSlow: 0,
  lastGeom: '',
  lastP: -1,
  toastVideo: null,
  toastGeom: '',
  helpOpen: false,
  helpShown: false,
  helpGeom: '',
  captionVideo: null,
  captionText: '',
  captionShown: false,
  captionGeom: '',
});

const createSecondHalf = () => ({
  theaterStep: -1, // index into CFG.theaterSteps; -1 = off
  theaterVideo: null,
  theaterRect: null,
  theaterGeom: '',
  paintVideo: null,
  paintReq: 0,
  lastWheelScroll: 0,
  hooks: { canvasClick: null, closed: null },
  barWidth: 0,
  lastBuf: -1,
  lastPointerX: null, // for refreshing the hover time when the video changes
  toastTimer: 0,
  tickTimer: 0,
  progressVideo: null,
  progressReq: 0,
  memo: null, // frameOf() results for one pass: each video measured once
  wheelTimer: 0,
  settleVideo: null,
  settleX: NaN,
  settledAt: 0,
});

export const createUiState = (): UiState => ({ ...createFirstHalf(), ...createSecondHalf() });
