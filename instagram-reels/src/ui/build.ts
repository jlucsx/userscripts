// The closed shadow DOM: seek bar, panels and theater layer.

import type { Ctx, UiEls } from '../types';
import { CFG } from '../config';
import { scrollerOf } from '../finder';
import { endDrag, onWheel, scrub, setHover, showTip } from './bar';
import { closeTheater } from './theater';
import { wake } from './loop';

type Style = Partial<CSSStyleDeclaration>;

const div = (style: Style, parent: Node): HTMLDivElement => {
  const n = document.createElement('div');
  Object.assign(n.style, style);
  parent.appendChild(n);
  return n;
};

type BarEls = Pick<UiEls, 'bar' | 'track' | 'buf' | 'fill' | 'knob' | 'tip'>;
type PanelEls = Pick<UiEls, 'toastEl' | 'helpEl' | 'captionEl'>;
type TheaterEls = Pick<UiEls, 'theaterEl' | 'canvas' | 'paint2d'>;

const makeHost = (): HTMLDivElement => {
  const host = document.createElement('div');
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0',
    height: '0',
    zIndex: '2147483647',
    pointerEvents: 'none',
  });
  return host;
};

const buildTrack = (bar: HTMLDivElement): Pick<UiEls, 'track' | 'buf' | 'fill'> => {
  const track = div(
    {
      position: 'absolute',
      left: '0',
      right: '0',
      bottom: '0',
      height: '3px',
      overflow: 'hidden',
      background: 'rgba(255,255,255,.25)',
      transition: 'height .12s ease',
    },
    bar
  );
  const layer = (background: string): HTMLDivElement =>
    div({ position: 'absolute', inset: '0', background, transformOrigin: '0 0', transform: 'scaleX(0)' }, track);
  const buf = layer('rgba(255,255,255,.35)');
  const fill = layer('#fff');
  return { track, buf, fill };
};

const buildKnob = (bar: HTMLDivElement): HTMLDivElement =>
  div(
    {
      position: 'absolute',
      left: '0',
      bottom: '-3px',
      width: '12px',
      height: '12px',
      borderRadius: '50%',
      background: '#fff',
      boxShadow: '0 0 3px rgba(0,0,0,.5)',
      opacity: '0',
      transition: 'opacity .12s',
      pointerEvents: 'none',
    },
    bar
  );

const buildTip = (bar: HTMLDivElement): HTMLDivElement =>
  div(
    {
      position: 'absolute',
      left: '0',
      bottom: '14px',
      padding: '2px 6px',
      borderRadius: '4px',
      background: 'rgba(0,0,0,.8)',
      color: '#fff',
      font: '600 12px/1.2 system-ui, sans-serif',
      whiteSpace: 'nowrap',
      transform: 'translateX(-50%)',
      display: 'none',
      pointerEvents: 'none',
    },
    bar
  );

const buildBar = (root: ShadowRoot): BarEls => {
  const bar = div(
    {
      position: 'fixed',
      left: '0',
      top: '0',
      height: `${CFG.barHeight}px`,
      display: 'none',
      pointerEvents: 'auto',
      cursor: 'pointer',
      touchAction: 'none',
      willChange: 'transform',
    },
    root
  );
  const { track, buf, fill } = buildTrack(bar);
  const knob = buildKnob(bar);
  const tip = buildTip(bar);
  return { bar, track, buf, fill, knob, tip };
};

const panelBase = (padding: string, radius: string, background: string, font: string): Style => ({
  position: 'fixed',
  left: '0',
  top: '0',
  padding,
  borderRadius: radius,
  background,
  color: '#fff',
  font,
});

const buildPanels = (root: ShadowRoot): PanelEls => {
  const toastEl = div(
    {
      ...panelBase('6px 12px', '8px', 'rgba(0,0,0,.75)', '600 14px/1.35 system-ui, sans-serif'),
      whiteSpace: 'pre',
      opacity: '0',
      transition: 'opacity .2s',
      pointerEvents: 'none',
    },
    root
  );
  const helpEl = div(
    {
      ...panelBase('10px 14px', '8px', 'rgba(0,0,0,.8)', '500 12px/1.45 ui-monospace, SFMono-Regular, Consolas, monospace'),
      whiteSpace: 'pre',
      opacity: '0',
      transition: 'opacity .15s',
      pointerEvents: 'none',
    },
    root
  );
  const captionEl = buildCaption(root);
  // The toast is appended first, so move it above the help panel and captions.
  root.appendChild(toastEl);
  return { toastEl, helpEl, captionEl };
};

const buildCaption = (root: ShadowRoot): HTMLDivElement =>
  div(
    {
      position: 'fixed',
      left: '0',
      top: '0',
      maxWidth: '0px',
      padding: '4px 10px',
      borderRadius: '6px',
      background: 'rgba(0,0,0,.78)',
      color: '#fff',
      font: '600 15px/1.4 system-ui, sans-serif',
      textAlign: 'center',
      whiteSpace: 'pre-wrap',
      overflowWrap: 'anywhere',
      opacity: '0',
      transition: 'opacity .15s',
      pointerEvents: 'none',
    },
    root
  );

// Theater: a dimmed layer with the video painted on a canvas. Instagram's
// <video> stays where it is (React owns it); only its frames are copied.
const buildTheater = (root: ShadowRoot): TheaterEls => {
  const theaterEl = document.createElement('div');
  Object.assign(theaterEl.style, {
    position: 'fixed',
    inset: '0',
    display: 'none',
    background: 'rgba(0,0,0,.9)',
    pointerEvents: 'auto',
    cursor: 'zoom-out',
  });
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'absolute', background: '#000', cursor: 'pointer' });
  const paint2d = canvas.getContext('2d', { alpha: false })!;
  theaterEl.appendChild(canvas);
  root.prepend(theaterEl); // below the seek bar, captions, help and toast
  return { theaterEl, canvas, paint2d };
};

const wireTheater = (c: Ctx, theaterEl: HTMLDivElement, canvas: HTMLCanvasElement): void => {
  const u = c.u;
  // Click the video: play/pause. Click outside it: close.
  theaterEl.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!e.isTrusted || !u.theaterVideo) return;
    if (e.target === canvas) u.hooks.canvasClick?.(u.theaterVideo);
    else {
      const v = u.theaterVideo;
      closeTheater(c);
      u.hooks.closed?.(v);
    }
  });
  for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu']) {
    theaterEl.addEventListener(type, (e) => e.stopPropagation());
  }
  // Wheel: one reel per gesture (the theater follows the new reel).
  theaterEl.addEventListener('wheel', (e) => onTheaterWheel(c, e), { passive: false });
};

const onTheaterWheel = (c: Ctx, e: WheelEvent): void => {
  const u = c.u;
  e.preventDefault();
  e.stopPropagation();
  const now = performance.now();
  const gap = now - u.lastWheelScroll;
  if (gap < 700 || !u.theaterVideo || !e.deltaY) return;
  u.lastWheelScroll = now;
  scrollerOf(u.theaterVideo).scrollBy({ top: Math.sign(e.deltaY) * 100 });
};

const onBarDown = (c: Ctx, bar: HTMLDivElement, e: PointerEvent): void => {
  const u = c.u;
  if (!e.isTrusted || e.button !== 0 || !u.target) return;
  e.preventDefault();
  e.stopPropagation();
  u.dragging = true;
  u.dragVideo = u.target;
  bar.setPointerCapture(e.pointerId);
  setHover(c, true);
  scrub(c, e);
  wake(c);
};

const wireBar = (c: Ctx, bar: HTMLDivElement): void => {
  bar.addEventListener('pointerenter', (e) => {
    setHover(c, true);
    showTip(c, e);
    wake(c);
  });
  bar.addEventListener('pointerleave', () => {
    if (!c.u.dragging) setHover(c, false);
  });
  bar.addEventListener('pointermove', (e) => {
    showTip(c, e);
    if (c.u.dragging) scrub(c, e);
  });
  bar.addEventListener('pointerdown', (e) => onBarDown(c, bar, e));
  bar.addEventListener('pointerup', (e) => endDrag(c, e));
  bar.addEventListener('pointercancel', (e) => endDrag(c, e));
  bar.addEventListener('wheel', (e) => onWheel(c, e), { passive: false });
  // Keep clicks on the bar away from Instagram (it would pause or open the post).
  for (const type of ['pointerup', 'click', 'dblclick', 'mousedown', 'mouseup', 'contextmenu']) {
    bar.addEventListener(type, (e) => e.stopPropagation());
  }
};

const build = (c: Ctx): void => {
  const host = makeHost();
  const root = host.attachShadow({ mode: 'closed' });
  const barEls = buildBar(root);
  const panels = buildPanels(root);
  const theater = buildTheater(root);
  c.u.els = { host, ...barEls, ...panels, ...theater };
  wireTheater(c, theater.theaterEl, theater.canvas);
  wireBar(c, barEls.bar);
};

export const ensure = (c: Ctx): boolean => {
  if (!c.u.els) build(c);
  const host = c.u.els!.host;
  if (!host.isConnected) {
    const parent = document.body || document.documentElement;
    if (!parent) return false;
    parent.appendChild(host);
  }
  return true;
};
