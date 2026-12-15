// Shared types. Every module function that needs shared state takes the
// context `c: Ctx` as its first parameter; nothing runs at import time.

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

/** How much of an element is on screen (visibility()). */
export interface Seen {
  area: number;
  ratio: number;
  r: DOMRect;
}

/** Where a video is drawn (frameOf()). */
export interface Frame {
  r: Box;
  watchable: boolean;
}

export interface Saved {
  rate: number;
  volume: number | null;
  captions: boolean;
}

/** Former top-level `let`s of the original script. */
export interface State {
  rate: number; // speed carried to every video
  volumeOverride: number | null; // set by the volume keys; null = Instagram decides
  current: HTMLVideoElement | null; // last video that started playing
  fsVideo: HTMLVideoElement | null; // video we put in fullscreen
  fsFit: [string, string] | null;
  lastAudible: number; // volume to come back to when unmuting from 0
  pendingCopy: string | null;
  navButton: HTMLElement | null; // found by the previous/next check, clicked by its handler
  saveTimer: number;
}

export interface Vis {
  clipRatio: WeakMap<Element, number | undefined>;
  observer: IntersectionObserver;
  onClipChange: () => void;
}

export interface FpsState {
  of: WeakMap<HTMLVideoElement, number>;
  measuring: WeakSet<HTMLVideoElement>;
}

export interface UiEls {
  host: HTMLDivElement;
  bar: HTMLDivElement;
  track: HTMLDivElement;
  buf: HTMLDivElement;
  fill: HTMLDivElement;
  knob: HTMLDivElement;
  tip: HTMLDivElement;
  toastEl: HTMLDivElement;
  helpEl: HTMLDivElement;
  captionEl: HTMLDivElement;
  theaterEl: HTMLDivElement;
  canvas: HTMLCanvasElement;
  paint2d: CanvasRenderingContext2D;
}

export interface UiHooks {
  canvasClick: ((v: HTMLVideoElement) => void) | null;
  closed: ((v: HTMLVideoElement) => void) | null;
}

/** Former `let`s of the original `ui` closure (same names). */
export interface UiState {
  els: UiEls | null; // null until build()
  target: HTMLVideoElement | null;
  shown: boolean;
  covered: boolean;
  hover: boolean;
  dragging: boolean;
  dragVideo: HTMLVideoElement | null;
  dragTime: number;
  rafId: number;
  awakeUntil: number;
  lastSlow: number;
  lastGeom: string;
  lastP: number;
  toastVideo: Element | null; // a video, or the photo of a post with music
  toastGeom: string;
  helpOpen: boolean;
  helpShown: boolean;
  helpGeom: string;
  captionVideo: HTMLVideoElement | null;
  captionText: string;
  captionShown: boolean;
  captionGeom: string;
  theaterStep: number; // index into CFG.theaterSteps; -1 = off
  theaterVideo: HTMLVideoElement | null;
  theaterRect: Box | null;
  theaterGeom: string;
  paintVideo: HTMLVideoElement | null;
  paintReq: number;
  lastWheelScroll: number;
  hooks: UiHooks;
  barWidth: number;
  lastBuf: number;
  lastPointerX: number | null;
  toastTimer: number;
  tickTimer: number;
  progressVideo: HTMLVideoElement | null;
  progressReq: number;
  memo: Map<Element, Frame> | null;
  wheelTimer: number;
  settleVideo: HTMLVideoElement | null;
  settleX: number;
  settledAt: number;
}

/** The `ui` object the rest of the script uses (same members as the original). */
export interface UiApi {
  wake(ms?: number): void;
  toast(anchor: Element, text: string, ms?: number): void;
  toggleHelp(text: string): void;
  setCaption(video: HTMLVideoElement | null, text: string): void;
  setTheater(v: HTMLVideoElement, step: number): void;
  closeTheater(): void;
  theaterOn(): boolean;
  theaterStep(): number;
  hooks: UiHooks;
}

// ── speech recognition (not in lib.dom) ──

export interface SROptions {
  langs: string[];
  processLocally: boolean;
}

export interface SRResultEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

export interface SRInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((e: SRResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(track?: MediaStreamTrack): void;
  abort(): void;
}

export interface SRCtor {
  new (): SRInstance;
  available?: (o: SROptions) => Promise<string>;
  install?: (o: SROptions) => Promise<boolean>;
}

/** Former `let`s of the original `captions` closure (same names). */
export interface CaptionsState {
  SR: SRCtor | undefined;
  enabled: boolean;
  preparing: boolean;
  rec: SRInstance | null;
  recVideo: HTMLVideoElement | null;
  stream: MediaStream | null;
  finalText: string;
  clearTimer: number;
  restartTimer: number;
  restarts: number;
}

export interface CaptionsApi {
  toggle(video: HTMLVideoElement): Promise<void>;
  follow(video: HTMLVideoElement): void;
  pause(video: HTMLVideoElement): void;
  restore(): Promise<void>;
  isEnabled(): boolean;
}

// ── music of photo posts ──

/** What a key acts on when a photo post with music is being looked at. */
export interface MusicTarget {
  audio: HTMLAudioElement;
  anchor: Element; // the photo: toasts are centred on it
}

export interface MusicApi {
  /** The music to control with the keyboard, or null when there is none (or a video is active). */
  keyTarget(): MusicTarget | null;
  togglePlay(t: MusicTarget): void;
  /** The music has its own mute and volume: these never touch the videos' settings. */
  toggleMute(t: MusicTarget): void;
  changeVolume(t: MusicTarget, dir: number): void;
}

// ── keyboard ──

export interface Action {
  run: (v: HTMLVideoElement) => void; // gets null for actions with needsVideo: false
  repeat: boolean;
  when: ((v: HTMLVideoElement | null) => boolean) | null;
  needsVideo: boolean;
  /** Runs instead of `run` when no video is active but a photo post's music is. */
  music: ((t: MusicTarget) => void) | null;
}

export interface Ctx {
  state: State;
  vis: Vis;
  carouselOf: WeakMap<HTMLVideoElement, boolean>;
  fps: FpsState;
  u: UiState;
  ui: UiApi;
  cap: CaptionsState;
  captions: CaptionsApi;
  music: MusicApi;
}
