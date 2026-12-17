// A click on the photo plays or pauses its music, like Space; a middle click
// hides or shows the song's pill. Instagram lays a transparent layer over post
// photos (for double-click to like), so clicks are matched by position;
// controls drawn on the photo (carousel arrows, the tags button, links) keep
// their own clicks.

import type { MusicTarget } from '../types';
import { frameOf } from './shown';

const CONTROL = 'a[href], button, input, textarea, select, [role="button"], [role="link"], [role="slider"]';

// A control on top of the photo, as opposed to a wrapper around it.
const onControl = (target: EventTarget | null, photo: Element): boolean => {
  const ctl = target instanceof Element ? target.closest(CONTROL) : null;
  return !!ctl && !ctl.contains(photo);
};

const inside = (r: DOMRect, x: number, y: number): boolean =>
  x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;

export const LEFT = 0;
export const MIDDLE = 1;

/** A plain press of that mouse button on t's photo (no modifier keys, not on a control). */
export const isPhotoPress = (e: MouseEvent, t: MusicTarget, button: number): boolean =>
  e.isTrusted &&
  e.button === button &&
  !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) &&
  inside(frameOf(t.anchor), e.clientX, e.clientY) &&
  !onControl(e.target, t.anchor);
