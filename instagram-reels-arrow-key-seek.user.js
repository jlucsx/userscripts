// ==UserScript==
// @name         Instagram Reels Arrow-Key Seek
// @namespace    https://github.com/jlucsx/userscripts
// @version      2.9.0
// @description  Custom player for Instagram reels and videos: seek bar, keyboard controls (seek, previous/next story or slide, frame step, speed, volume, mute, fullscreen, theater, PiP) and Ctrl+C to copy the video link, C for on-device auto captions. Press ? to show or hide help.
// @match        https://www.instagram.com/*
// @run-at       document-start
// @noframes
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  // One instance per page, even if the script is installed twice.
  const INSTANCE = Symbol.for('jlucsx.instagramReelsPlayer');
  if (window[INSTANCE]) return;
  Object.defineProperty(window, INSTANCE, { value: true });

  // ───────────────────────── keys (edit here) ─────────────────────────
  //
  // Key ids: optional modifiers in this order — 'C-' (Ctrl or ⌘), 'A-' (Alt),
  // 'S-' (Shift) — then one of:
  //   a lowercase letter ('k'), a digit ('5'),
  //   ArrowLeft ArrowRight ArrowUp ArrowDown Space Home End Comma Period Escape,
  //   or any other character exactly as typed ('?'; Shift is implied).
  // Plain ↑/↓ are left to Instagram (previous/next reel). Carousel slides and
  // stories change with Shift+←/→ (Instagram's own buttons).

  const KEYS = {
    togglePlay: ['Space', 'k'],
    seekBack: ['ArrowLeft'],
    seekForward: ['ArrowRight'],
    previous: ['S-ArrowLeft'], // previous story / carousel slide (Instagram's own button)
    next: ['S-ArrowRight'], // next story / carousel slide
    seekBackLong: ['j'],
    seekForwardLong: ['l'],
    frameBack: ['Comma'],
    frameForward: ['Period'],
    slower: ['S-Comma'],
    faster: ['S-Period'],
    volumeDown: ['S-ArrowDown'],
    volumeUp: ['S-ArrowUp'],
    toStart: ['Home'],
    toEnd: ['End'],
    mute: ['m'],
    fullscreen: ['f'],
    theater: ['S-f'], // grow from normal size towards fullscreen, then back
    closeTheater: ['Escape'],
    pip: ['p'],
    copyLink: ['C-c'],
    captions: ['c'],
    help: ['?'],
    // The n-th key jumps to n × 10% of the video.
    jumpToPercent: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
  };

  // ───────────────────────── config ─────────────────────────

  const CFG = Object.freeze({
    seek: 5,
    seekLong: 10,
    fallbackFps: 30, // frame step until the real frame rate is measured
    volumeStep: 0.05,
    rates: Object.freeze([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]),
    barHeight: 18, // seek bar hit area (px); the visible line is 3px, 6px on hover
    remember: true, // keep speed, volume and captions across reloads (localStorage on instagram.com)
    // Auto captions transcribe the video's audio with the browser's speech
    // recognition. On-device only by default: audio never leaves the computer.
    // Brave and Chrome currently ship on-device models for English.
    // Shift+F sizes, from Instagram's normal player (0) to fullscreen (1): each
    // step grows the video by that fraction of the gap (1.35×, 1.75×), then
    // 1 = real fullscreen. Enlarged video is centred in the window and always
    // shown whole (letterboxed, never cropped).
    theaterSteps: Object.freeze([0.35, 0.75, 1]),
    captionLang: 'en-US',
    captionsOnDeviceOnly: true,
  });

  const STORE_KEY = 'jlucsx.instagramReelsPlayer';

  // ───────────────────────── helpers ─────────────────────────

  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const isVideo = (n) => n instanceof HTMLVideoElement;
  const hasDuration = (v) => Number.isFinite(v.duration) && v.duration > 0;
  const isTyping = (el) =>
    !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

  const fmt = (s) => {
    s = Math.max(0, Math.floor(s || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    const sec = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  };

  // Videos are also watched by an IntersectionObserver, which accounts for
  // clipping by overflow containers: a carousel slide that has slid aside is
  // still inside the viewport geometrically, but nobody can see it.
  const clipRatio = new WeakMap();
  let onClipChange = () => {};
  const clipObserver = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.target.isConnected) {
          clipObserver.unobserve(en.target);
          clipRatio.delete(en.target);
          continue;
        }
        clipRatio.set(en.target, en.isIntersecting ? en.intersectionRatio : 0);
      }
      onClipChange();
    },
    { threshold: Array.from({ length: 21 }, (_, i) => i / 20) }
  );

  // How much of an element is actually on screen.
  const visibility = (el) => {
    const r = el.getBoundingClientRect();
    const total = r.width * r.height;
    if (!total) return { area: 0, ratio: 0, r };
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    let ratio = (w * h) / total;
    if (el instanceof HTMLVideoElement) {
      if (!clipRatio.has(el)) {
        clipRatio.set(el, undefined); // until the observer's first report
        clipObserver.observe(el);
      }
      const seen = clipRatio.get(el);
      if (seen !== undefined && seen < ratio) ratio = seen;
    }
    return { area: total * ratio, ratio, r };
  };

  const overlapArea = (a, b) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h : 0;
  };

  // ───────────────────────── settings ─────────────────────────

  const loadSettings = () => {
    const defaults = { rate: 1, volume: null, captions: false };
    if (!CFG.remember) return defaults;
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
      return {
        rate: CFG.rates.includes(raw.rate) ? raw.rate : 1,
        volume:
          typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : null,
        captions: raw.captions === true,
      };
    } catch {
      return defaults;
    }
  };

  let saveTimer = 0;
  const saveSettings = () => {
    if (!CFG.remember) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(
          STORE_KEY,
          JSON.stringify({ rate, volume: volumeOverride, captions: captions.isEnabled() })
        );
      } catch {
        /* storage blocked or full */
      }
    }, 300);
  };

  // ───────────────────────── state ─────────────────────────

  const saved = loadSettings();
  let rate = saved.rate; // speed carried to every video
  let volumeOverride = saved.volume; // set by the volume keys; null = Instagram decides
  let current = null; // last video that started playing
  let fsVideo = null; // video we put in fullscreen

  // ───────────────────────── finding things ─────────────────────────

  // Clearly in view: at least half of it, or a quarter of the screen for
  // videos taller than the viewport. A sliver at the edge doesn't count.
  const isWatchable = ({ ratio, area }) => ratio >= 0.5 || area >= 0.25 * innerWidth * innerHeight;

  // The video being watched: the last one that started playing if it is in
  // view, otherwise the most visible one in view (playing ones weigh more).
  const getActiveVideo = () => {
    if (current?.isConnected && isWatchable(visibility(current))) return current;
    let best = null;
    let bestScore = 0;
    for (const v of document.getElementsByTagName('video')) {
      const vis = visibility(v);
      if (!isWatchable(vis)) continue;
      const score = vis.area * (v.paused ? 1 : 10);
      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  };

  // Largest ancestor that contains only this video: the reel or post card.
  const cardOf = (video) => {
    let el = video;
    for (let i = 0; i < 30; i++) {
      const p = el.parentElement;
      if (!p || p === document.body || p.getElementsByTagName('video').length > 1) break;
      el = p;
    }
    return el;
  };

  // A dialog (share sheet, menu, modal) drawn over at least 20% of the video.
  // Side panels such as comments or Messages don't overlap it, so keys keep working.
  const coveredByDialog = (video) => {
    const vr = video.getBoundingClientRect();
    const min = 0.2 * vr.width * vr.height;
    if (!min) return false;
    for (const d of document.querySelectorAll('[role="dialog"]')) {
      if (!d.contains(video) && overlapArea(d.getBoundingClientRect(), vr) > min) return true;
    }
    return false;
  };

  // Feed posts with several slides: Instagram uses ←/→ to change slides.
  // Cached per element: a video doesn't move between carousels.
  const carouselOf = new WeakMap();
  const inCarousel = (video) => {
    let yes = carouselOf.get(video);
    if (yes === undefined) {
      const li = video.closest('li');
      yes = !!li && li.parentElement?.tagName === 'UL' && li.parentElement.childElementCount > 1;
      carouselOf.set(video, yes);
    }
    return yes;
  };

  // Nearest scrollable ancestor (Instagram scrolls reels inside a snap container).
  const scrollerOf = (el) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const oy = getComputedStyle(e).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && e.scrollHeight > e.clientHeight) return e;
    }
    return document.scrollingElement;
  };

  // Instagram's mute button sits inside its volume slider, which works in any
  // UI language. The aria-label check is a fallback for older markup.
  const findMuteButton = (video) => {
    const card = cardOf(video);
    const inSlider = card.querySelector('[role="slider"] [role="button"]');
    if (inSlider) return inSlider;
    for (const svg of card.querySelectorAll('svg[aria-label]')) {
      if (/^(audio|o áudio|áudio|sound|som)\b/i.test(svg.getAttribute('aria-label'))) {
        const btn = svg.closest('[role="button"], button');
        if (btn && card.contains(btn)) return btn;
      }
    }
    return null;
  };

  // Clean, tracking-free link. The shortcode is validated, so nothing from the
  // page other than [A-Za-z0-9_-] can reach the clipboard.
  const POST_PATH = /\/(p|reels?|tv)\/([A-Za-z0-9_-]{5,40})\/?$/;
  const canonicalLink = (pathname) => {
    const m = POST_PATH.exec(pathname);
    if (!m || m[2] === 'audio') return null;
    return `https://www.instagram.com/${m[1] === 'p' ? 'p' : 'reel'}/${m[2]}/`;
  };

  const getVideoLink = (video) => {
    // Feed posts: the post's own permalink inside its <article>.
    const article = video.closest('article');
    if (article) {
      for (const a of article.querySelectorAll('a[href]')) {
        if (a.hostname !== location.hostname) continue;
        const link = canonicalLink(a.pathname);
        if (link) return link;
      }
    }
    // /reels/<code>/, /reel/<code>/, /p/<code>/ and post modals: Instagram
    // keeps the URL on the reel being shown.
    return canonicalLink(location.pathname);
  };

  // Instagram's own previous/next buttons (stories, carousels). Matched by
  // aria-label (English and Portuguese UI); the one nearest what you're
  // watching wins, searched inside the post when there is one so the
  // stories tray at the top of the feed is never picked by mistake.
  const NAV_LABELS = {
    [1]: /^(next|avançar|próximo|próxima|seguinte)$/i,
    [-1]: /^(previous|go back|back|voltar|anterior)$/i,
  };

  const mostVisibleArticle = () => {
    let best = null;
    let bestArea = 0;
    for (const a of document.querySelectorAll('article')) {
      const { area } = visibility(a);
      if (area > bestArea) {
        bestArea = area;
        best = a;
      }
    }
    return best;
  };

  const findNavButton = (dir, video) => {
    const re = NAV_LABELS[dir];
    const scope = video?.closest('article') || (video ? null : mostVisibleArticle()) || document;
    const ref = (video || (scope !== document ? scope : null))?.getBoundingClientRect();
    const rx = ref ? ref.left + ref.width / 2 : innerWidth / 2;
    const ry = ref ? ref.top + ref.height / 2 : innerHeight / 2;
    let best = null;
    let bestDist = Infinity;
    for (const el of scope.querySelectorAll('button, [role="button"]')) {
      const label = (
        el.getAttribute('aria-label') ||
        el.querySelector('svg[aria-label]')?.getAttribute('aria-label') ||
        ''
      ).trim();
      if (!re.test(label)) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      const dist = Math.hypot(r.left + r.width / 2 - rx, r.top + r.height / 2 - ry);
      if (dist < bestDist) {
        bestDist = dist;
        best = el;
      }
    }
    return best;
  };

  // ───────────────────────── frame rate ─────────────────────────

  // Measured from presented frames: the smallest gap between two frames is one
  // frame (dropped frames only make gaps larger).
  const fpsOf = new WeakMap();
  const measuring = new WeakSet();

  const measureFps = (v) => {
    if (fpsOf.has(v) || measuring.has(v) || typeof v.requestVideoFrameCallback !== 'function') return;
    measuring.add(v);
    let last = -1;
    let best = Infinity;
    let samples = 0;
    const onFrame = (_now, meta) => {
      if (!v.isConnected) return measuring.delete(v);
      if (last >= 0) {
        const gap = meta.mediaTime - last;
        if (gap > 0.004 && gap < best) best = gap;
        samples++;
      }
      last = meta.mediaTime;
      if (samples < 20) {
        v.requestVideoFrameCallback(onFrame);
        return;
      }
      measuring.delete(v);
      if (best < Infinity) fpsOf.set(v, clamp(Math.round(1 / best), 10, 120));
    };
    v.requestVideoFrameCallback(onFrame);
  };

  // ───────────────────────── UI (closed shadow DOM) ─────────────────────────

  const ui = (() => {
    let host, bar, track, buf, fill, knob, tip, toastEl, helpEl, captionEl;
    let theaterEl, canvas, paint2d;
    let target = null;
    let shown = false;
    let covered = false;
    let hover = false;
    let dragging = false;
    let dragVideo = null;
    let dragTime = 0;
    let rafId = 0;
    let awakeUntil = 0;
    let lastSlow = 0;
    let lastGeom = '';
    let lastP = -1;
    let toastVideo = null;
    let toastGeom = '';
    let helpOpen = false;
    let helpShown = false;
    let helpGeom = '';
    let captionVideo = null;
    let captionText = '';
    let captionShown = false;
    let captionGeom = '';
    let theaterStep = -1; // index into CFG.theaterSteps; -1 = off
    let theaterVideo = null;
    let theaterRect = null;
    let theaterGeom = '';
    let paintVideo = null;
    let paintReq = 0;
    let lastWheelScroll = 0;
    const hooks = { canvasClick: null, closed: null };
    let barWidth = 0;
    let lastBuf = -1;
    let lastPointerX = null; // for refreshing the hover time when the video changes
    let toastTimer = 0;
    let tickTimer = 0;
    let progressVideo = null;
    let progressReq = 0;
    let memo = null; // frameOf() results for one pass: each video measured once
    let wheelTimer = 0;

    const div = (style, parent) => {
      const n = document.createElement('div');
      Object.assign(n.style, style);
      parent.appendChild(n);
      return n;
    };

    const setHover = (on) => {
      hover = on;
      const big = on || dragging;
      track.style.height = big ? '6px' : '3px';
      knob.style.opacity = big ? '1' : '0';
      tip.style.display = big ? 'block' : 'none';
      if (big) lastP = -1; // redraw the knob
    };

    const pointerPos = (e) => {
      const r = bar.getBoundingClientRect();
      const x = clamp(e.clientX - r.left, 0, r.width);
      return { x, p: r.width ? x / r.width : 0 };
    };

    const showTip = (e) => {
      lastPointerX = e.clientX;
      const v = dragVideo || target;
      if (!v || !hasDuration(v)) return;
      const { x, p } = pointerPos(e);
      tip.textContent = fmt(p * v.duration);
      tip.style.left = `${x}px`;
    };

    // The video under a still pointer changed (next reel): recompute the time.
    const refreshTip = () => {
      if (hover && lastPointerX !== null && shown) showTip({ clientX: lastPointerX });
    };

    const scrub = (e) => {
      const v = dragVideo;
      if (!v || !hasDuration(v)) return;
      dragTime = clamp(pointerPos(e).p * v.duration, 0, Math.max(0, v.duration - 0.05));
      if (typeof v.fastSeek === 'function') v.fastSeek(dragTime);
      else v.currentTime = dragTime;
    };

    const endDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      if (dragVideo?.isConnected && hasDuration(dragVideo)) dragVideo.currentTime = dragTime;
      dragVideo = null;
      if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
      const r = bar.getBoundingClientRect();
      setHover(
        e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
      );
      wake();
    };

    // The bar sits on top of Instagram's scroller, so pass wheel scrolling
    // through: forward this tick, then let the next ticks reach Instagram directly.
    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      bar.style.pointerEvents = 'none';
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        bar.style.pointerEvents = 'auto';
      }, 400);
      const v = target;
      if (!v || dragging) return;
      const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1;
      scrollerOf(v).scrollBy({ top: e.deltaY * unit, left: e.deltaX * unit });
    };

    const build = () => {
      host = document.createElement('div');
      Object.assign(host.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        width: '0',
        height: '0',
        zIndex: '2147483647',
        pointerEvents: 'none',
      });
      const root = host.attachShadow({ mode: 'closed' });

      bar = div(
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
      track = div(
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
      buf = div(
        {
          position: 'absolute',
          inset: '0',
          background: 'rgba(255,255,255,.35)',
          transformOrigin: '0 0',
          transform: 'scaleX(0)',
        },
        track
      );
      fill = div(
        {
          position: 'absolute',
          inset: '0',
          background: '#fff',
          transformOrigin: '0 0',
          transform: 'scaleX(0)',
        },
        track
      );
      knob = div(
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
      tip = div(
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
      toastEl = div(
        {
          position: 'fixed',
          left: '0',
          top: '0',
          padding: '6px 12px',
          borderRadius: '8px',
          background: 'rgba(0,0,0,.75)',
          color: '#fff',
          font: '600 14px/1.35 system-ui, sans-serif',
          whiteSpace: 'pre',
          opacity: '0',
          transition: 'opacity .2s',
          pointerEvents: 'none',
        },
        root
      );
      helpEl = div(
        {
          position: 'fixed',
          left: '0',
          top: '0',
          padding: '10px 14px',
          borderRadius: '8px',
          background: 'rgba(0,0,0,.8)',
          color: '#fff',
          font: '500 12px/1.45 ui-monospace, SFMono-Regular, Consolas, monospace',
          whiteSpace: 'pre',
          opacity: '0',
          transition: 'opacity .15s',
          pointerEvents: 'none',
        },
        root
      );
      captionEl = div(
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
      // The toast is appended first, so move it above the help panel and captions.
      root.appendChild(toastEl);

      // Theater: a dimmed layer with the video painted on a canvas. Instagram's
      // <video> stays where it is (React owns it); only its frames are copied.
      theaterEl = document.createElement('div');
      Object.assign(theaterEl.style, {
        position: 'fixed',
        inset: '0',
        display: 'none',
        background: 'rgba(0,0,0,.9)',
        pointerEvents: 'auto',
        cursor: 'zoom-out',
      });
      canvas = document.createElement('canvas');
      Object.assign(canvas.style, { position: 'absolute', background: '#000', cursor: 'pointer' });
      paint2d = canvas.getContext('2d', { alpha: false });
      theaterEl.appendChild(canvas);
      root.prepend(theaterEl); // below the seek bar, captions, help and toast

      // Click the video: play/pause. Click outside it: close.
      theaterEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!e.isTrusted || !theaterVideo) return;
        if (e.target === canvas) hooks.canvasClick?.(theaterVideo);
        else {
          const v = theaterVideo;
          closeTheater();
          hooks.closed?.(v);
        }
      });
      for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu']) {
        theaterEl.addEventListener(type, (e) => e.stopPropagation());
      }
      // Wheel: one reel per gesture (the theater follows the new reel).
      theaterEl.addEventListener(
        'wheel',
        (e) => {
          e.preventDefault();
          e.stopPropagation();
          const now = performance.now();
          const gap = now - lastWheelScroll;
          if (gap < 700 || !theaterVideo || !e.deltaY) return;
          lastWheelScroll = now;
          scrollerOf(theaterVideo).scrollBy({ top: Math.sign(e.deltaY) * 100 });
        },
        { passive: false }
      );

      bar.addEventListener('pointerenter', (e) => {
        setHover(true);
        showTip(e);
        wake();
      });
      bar.addEventListener('pointerleave', () => {
        if (!dragging) setHover(false);
      });
      bar.addEventListener('pointermove', (e) => {
        showTip(e);
        if (dragging) scrub(e);
      });
      bar.addEventListener('pointerdown', (e) => {
        if (!e.isTrusted || e.button !== 0 || !target) return;
        e.preventDefault();
        e.stopPropagation();
        dragging = true;
        dragVideo = target;
        bar.setPointerCapture(e.pointerId);
        setHover(true);
        scrub(e);
        wake();
      });
      bar.addEventListener('pointerup', endDrag);
      bar.addEventListener('pointercancel', endDrag);
      bar.addEventListener('wheel', onWheel, { passive: false });
      // Keep clicks on the bar away from Instagram (it would pause or open the post).
      for (const type of ['pointerup', 'click', 'dblclick', 'mousedown', 'mouseup', 'contextmenu']) {
        bar.addEventListener(type, (e) => e.stopPropagation());
      }
    };

    const ensure = () => {
      if (!host) build();
      if (!host.isConnected) {
        const parent = document.body || document.documentElement;
        if (!parent) return false;
        parent.appendChild(host);
      }
      return true;
    };

    const hide = () => {
      if (!shown) return;
      shown = false;
      bar.style.display = 'none';
      lastGeom = '';
    };

    const drawBuffered = () => {
      const v = target;
      if (!v || !hasDuration(v)) return;
      const t = v.currentTime;
      const b = v.buffered;
      let end = 0;
      for (let i = 0; i < b.length; i++) {
        if (b.start(i) <= t + 0.5 && b.end(i) >= t) {
          end = b.end(i);
          break;
        }
      }
      const f = Math.round(clamp(end / v.duration, 0, 1) * 1000) / 1000;
      if (f === lastBuf) return;
      lastBuf = f;
      buf.style.transform = `scaleX(${f})`;
    };

    // Carousel slides animate sideways. Show the bar only once the video's slide
    // is fully in view and has stopped moving, so it never flashes or slides
    // across the post while slides change. (Vertical page scrolling doesn't count.)
    let settleVideo = null;
    let settleX = NaN;
    let settledAt = 0;
    const slideSettled = (v, r) => {
      if (!inCarousel(v)) return true;
      const seen = clipRatio.get(v);
      if (seen === undefined || seen < 0.9) {
        settleVideo = null;
        return false;
      }
      const now = performance.now();
      if (v !== settleVideo || Math.abs(r.left - settleX) > 0.5) {
        settleVideo = v;
        settleX = r.left;
        settledAt = now;
      }
      if (now - settledAt < 150) {
        wake(200); // keep checking until it settles
        return false;
      }
      return true;
    };

    const drawBar = () => {
      const v = dragVideo || target;
      if (!v || covered || document.fullscreenElement || !hasDuration(v)) return hide();
      const { r, watchable } = frameOf(v);
      if (!watchable) return hide();
      if (!dragging && !(theaterOn() && v === theaterVideo) && !slideSettled(v, r)) return hide();

      const bottom = Math.min(r.bottom, innerHeight);
      const geom = `${r.left}|${bottom}|${r.width}`;
      let moved = false;
      if (geom !== lastGeom) {
        moved = lastGeom !== '';
        lastGeom = geom;
        lastP = -1;
        barWidth = r.width;
        bar.style.width = `${r.width}px`;
        bar.style.transform = `translate(${r.left}px, ${bottom - CFG.barHeight}px)`;
      }
      if (!shown) {
        shown = true;
        bar.style.display = 'block';
      }
      drawProgress();
      return moved;
    };

    // Progress only: no layout reads. Driven by new video frames while playing.
    const drawProgress = () => {
      const v = dragVideo || target;
      if (!shown || !v || !hasDuration(v)) return;
      const p = clamp((dragging ? dragTime : v.currentTime) / v.duration, 0, 1);
      if (p === lastP) return;
      lastP = p;
      fill.style.transform = `scaleX(${p})`;
      if (hover || dragging) knob.style.transform = `translateX(${p * barWidth - 6}px)`;
    };

    // One callback per presented video frame (~30/s), instead of every display
    // frame (up to 180/s on high-refresh screens). Paused video: no callbacks.
    const followProgress = (v) => {
      if (v === progressVideo) return;
      if (progressReq && typeof progressVideo?.cancelVideoFrameCallback === 'function') {
        progressVideo.cancelVideoFrameCallback(progressReq);
      }
      progressVideo = v;
      progressReq = 0;
      if (!v || typeof v.requestVideoFrameCallback !== 'function') return;
      const onFrame = () => {
        if (progressVideo !== v) return;
        if (!rafId) drawProgress(); // the frame loop draws it when it's running
        progressReq = v.requestVideoFrameCallback(onFrame);
      };
      progressReq = v.requestVideoFrameCallback(onFrame);
    };

    // Keeps the toast centred on its video while the page scrolls.
    const placeToast = () => {
      if (!toastVideo) return;
      const { r, watchable } = frameOf(toastVideo);
      if (!watchable) {
        // e.g. its carousel slide moved away: don't follow it off the post
        toastVideo = null;
        toastEl.style.opacity = '0';
        return;
      }
      const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
      const y = Math.round((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2);
      const geom = `${x}|${y}`;
      if (geom === toastGeom) return;
      toastGeom = geom;
      toastEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    };

    // ── theater ──
    const theaterOn = () => theaterStep >= 0;

    // Where a video is drawn: the theater canvas, or the <video> itself.
    const frameOf = (v) => {
      if (theaterOn() && v === theaterVideo && theaterRect && !document.fullscreenElement) {
        return { r: theaterRect, watchable: true };
      }
      const hit = memo?.get(v);
      if (hit) return hit;
      const vis = visibility(v);
      const res = { r: vis.r, watchable: isWatchable(vis) };
      memo?.set(v, res);
      return res;
    };

    const resetGeoms = () => {
      lastGeom = '';
      helpGeom = '';
      captionGeom = '';
      toastGeom = '';
    };

    // Always the whole frame. The canvas already has the video's shape; the
    // letterbox only absorbs rounding.
    const paintTheater = () => {
      const v = theaterVideo;
      if (!v || v.readyState < 2 || !v.videoWidth) return;
      const cw = canvas.width;
      const ch = canvas.height;
      const k = Math.min(cw / v.videoWidth, ch / v.videoHeight);
      const w = v.videoWidth * k;
      const h = v.videoHeight * k;
      paint2d.fillRect(0, 0, cw, ch);
      paint2d.drawImage(v, (cw - w) / 2, (ch - h) / 2, w, h);
    };

    // The whole frame, scaled from "fits the player's box" (t = 0) to "fits the
    // window" (t = 1), centred in the window.
    const layoutTheater = () => {
      const t = CFG.theaterSteps[theaterStep];
      const v = theaterVideo;
      const n = v.getBoundingClientRect();
      const vw = v.videoWidth || n.width || 9;
      const vh = v.videoHeight || n.height || 16;
      const lerp = (a, b) => a + (b - a) * t;
      const fit = (bw, bh) => Math.min(bw / vw, bh / vh);
      const k = Math.max(fit(n.width, n.height), lerp(fit(n.width, n.height), fit(innerWidth, innerHeight)));
      const w = Math.max(1, Math.round(vw * k));
      const h = Math.max(1, Math.round(vh * k));
      const left = Math.round((innerWidth - w) / 2);
      const top = Math.round((innerHeight - h) / 2);
      const geom = `${w}|${h}|${left}|${top}`;
      if (geom === theaterGeom) return;
      theaterGeom = geom;
      theaterRect = { left, top, width: w, height: h, right: left + w, bottom: top + h };
      Object.assign(canvas.style, {
        left: `${left}px`,
        top: `${top}px`,
        width: `${w}px`,
        height: `${h}px`,
      });
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.min(4096, Math.round(w * dpr)); // resizing clears the canvas…
      canvas.height = Math.min(4096, Math.round(h * dpr));
      paintTheater(); // …so repaint right away
      resetGeoms();
    };

    // Copy each new video frame (requestVideoFrameCallback: no wasted paints).
    const stopPainting = () => {
      if (!paintReq) return;
      if (typeof paintVideo?.cancelVideoFrameCallback === 'function') {
        paintVideo.cancelVideoFrameCallback(paintReq);
      } else {
        cancelAnimationFrame(paintReq);
      }
      paintReq = 0;
      paintVideo = null;
    };

    const startPainting = () => {
      stopPainting();
      const v = theaterVideo;
      if (!v) return;
      const perFrame = typeof v.requestVideoFrameCallback === 'function';
      const next = (cb) => (perFrame ? v.requestVideoFrameCallback(cb) : requestAnimationFrame(cb));
      const onFrame = () => {
        if (theaterVideo !== v) return;
        paintTheater();
        paintReq = next(onFrame);
      };
      paintVideo = v;
      paintReq = next(onFrame);
    };

    const showTheater = (v) => {
      theaterEl.style.display = 'block';
      if (v !== theaterVideo) {
        theaterVideo = v;
        theaterGeom = '';
        startPainting();
      } else if (!paintReq) {
        startPainting();
      }
      layoutTheater();
    };

    const closeTheater = () => {
      theaterStep = -1;
      stopPainting();
      theaterVideo = null;
      theaterRect = null;
      theaterGeom = '';
      if (theaterEl) theaterEl.style.display = 'none';
      resetGeoms();
      wake();
    };

    const setTheater = (v, step) => {
      if (!ensure()) return;
      theaterStep = step;
      theaterGeom = '';
      showTheater(v);
      wake();
    };

    // The help panel stays open until toggled off and sits at the top of the
    // video being watched, following it from reel to reel.
    const placeHelp = () => {
      const v = dragVideo || target;
      const visible = helpOpen && !!v && !covered && !document.fullscreenElement;
      if (visible !== helpShown) {
        helpShown = visible;
        helpEl.style.opacity = visible ? '1' : '0';
      }
      if (!visible) return;
      const { r } = frameOf(v);
      const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
      const y = Math.round(Math.max(r.top, 0) + 16);
      const geom = `${x}|${y}`;
      if (geom === helpGeom) return;
      helpGeom = geom;
      helpEl.style.transform = `translate(${x}px, ${y}px) translateX(-50%)`;
    };

    // Captions sit near the bottom of the captioned video, above the seek bar.
    const placeCaption = () => {
      const v = captionVideo;
      const visible =
        !!captionText &&
        !!v &&
        v.isConnected &&
        !(v === target && covered) &&
        !document.fullscreenElement &&
        frameOf(v).watchable;
      if (visible !== captionShown) {
        captionShown = visible;
        captionEl.style.opacity = visible ? '1' : '0';
      }
      if (!visible) return;
      const { r } = frameOf(v);
      const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
      const y = Math.round(Math.min(r.bottom, innerHeight) - 56);
      const geom = `${x}|${y}|${r.width}`;
      if (geom === captionGeom) return;
      captionGeom = geom;
      captionEl.style.maxWidth = `${Math.round(r.width * 0.9)}px`;
      captionEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    };

    const setCaption = (video, text) => {
      if (!ensure()) return;
      if (video !== captionVideo) captionGeom = '';
      captionVideo = video;
      if (text !== captionText) {
        captionText = text;
        captionEl.textContent = text;
      }
      placeCaption();
    };

    const toggleHelp = (text) => {
      if (!ensure()) return;
      helpOpen = !helpOpen;
      if (helpOpen) {
        helpEl.textContent = text;
        helpGeom = '';
      }
      lastSlow = 0; // make sure the target is fresh before placing
      placeHelp();
      wake(0);
    };

    // Every 250ms: which video is being watched, is it covered, how much is
    // buffered. Shared by the frame loop and the idle tick.
    const slowWork = () => {
      const next = getActiveVideo();
      if (next !== target) {
        target = next;
        lastGeom = '';
        lastBuf = -1;
        if (target) measureFps(target);
        followProgress(target);
        refreshTip();
      }
      covered = !!target && coveredByDialog(target);
      drawBuffered();
    };

    // While a video plays and nothing moves, a cheap check 4×/s replaces the
    // frame loop: it re-picks the video, keeps overlays placed, and starts the
    // frame loop only if something moved (a layout shift no event told us
    // about). With nothing playing it stops; play/scroll/resize/seek restart it.
    const tick = () => {
      tickTimer = 0;
      if (document.hidden) return; // visibilitychange restarts it
      if (!rafId && ensure()) {
        memo = new Map();
        lastSlow = performance.now();
        slowWork();
        if (theaterOn()) theaterUpkeep();
        const moved = drawBar();
        if (helpOpen || helpShown) placeHelp();
        if (captionText || captionShown) placeCaption();
        memo = null;
        if (moved) wake(400);
      }
      tickTimer = rafId || (target && !target.paused) ? setTimeout(tick, 250) : 0;
    };

    const theaterUpkeep = () => {
      if (!target) closeTheater(); // left the videos (profile, explore…)
      else if (document.fullscreenElement) theaterEl.style.display = 'none';
      else {
        if (target !== theaterVideo) theaterGeom = ''; // next reel: follow it
        showTheater(target);
        if (target.paused) paintTheater(); // seeks while paused
      }
    };

    // Runs every display frame only while something moves (scroll, resize,
    // slide change, drag) and briefly after interactions. Otherwise idle.
    const frame = (now) => {
      rafId = 0;
      memo = new Map();
      if (now - lastSlow > 250) {
        lastSlow = now;
        slowWork();
      }
      if (theaterOn()) theaterUpkeep();
      drawBar();
      if (helpOpen || helpShown) placeHelp();
      if (captionText || captionShown) placeCaption();
      if (toastVideo) placeToast();
      memo = null;
      // (!rafId: something above may already have called wake() this frame)
      if (!rafId && (dragging || now < awakeUntil)) {
        rafId = requestAnimationFrame(frame);
      }
    };

    // ms = how long to keep following motion; 0 = a single redraw.
    const wake = (ms = 400) => {
      awakeUntil = Math.max(awakeUntil, performance.now() + ms);
      if (!rafId && !document.hidden && ensure()) {
        lastSlow = 0; // re-pick the target on the first frame
        rafId = requestAnimationFrame(frame);
      }
      if (!tickTimer && !document.hidden) tickTimer = setTimeout(tick, 250);
    };

    const toast = (video, text, ms = 700) => {
      if (!ensure() || document.fullscreenElement) return;
      toastEl.textContent = text;
      toastVideo = video;
      toastGeom = '';
      placeToast();
      if (toastVideo) toastEl.style.opacity = '1';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastVideo = null;
        toastEl.style.opacity = '0';
      }, ms);
    };

    return {
      wake,
      toast,
      toggleHelp,
      setCaption,
      setTheater,
      closeTheater,
      theaterOn,
      theaterStep: () => theaterStep,
      hooks,
    };
  })();

  // ───────────────────────── actions ─────────────────────────

  const seekTo = (v, t, label) => {
    if (!hasDuration(v)) return;
    v.currentTime = clamp(t, 0, Math.max(0, v.duration - 0.05));
    ui.toast(v, `${label ? `${label}  ` : ''}${fmt(v.currentTime)} / ${fmt(v.duration)}`);
    ui.wake(0);
  };

  const seekBy = (d) => (v) => seekTo(v, v.currentTime + d, `${d > 0 ? '+' : '−'}${Math.abs(d)}s`);

  // Lands in the middle of the neighbouring frame, so rounding never leaves
  // the picture on the same frame.
  const frameStep = (dir) => (v) => {
    if (!v.paused) v.pause();
    const fps = fpsOf.get(v) || CFG.fallbackFps;
    const frameNo = Math.floor(v.currentTime * fps + 1e-3);
    seekTo(v, (frameNo + dir + 0.5) / fps, dir > 0 ? 'Frame ›' : '‹ Frame');
  };

  const togglePlay = (v) => {
    if (v.paused) {
      v.play().catch(() => {});
      ui.toast(v, '▶ Play');
    } else {
      v.pause();
      ui.toast(v, '❚❚ Pause');
    }
  };

  const setMuted = (v, muted) => {
    if (v.muted === muted) return;
    findMuteButton(v)?.click(); // keeps Instagram's icon and remembered state in sync
    if (v.muted !== muted) v.muted = muted; // button missing or markup changed
  };

  const volumeLabel = (v) =>
    v.muted || v.volume === 0 ? '🔇 Muted' : `🔊 ${Math.round(v.volume * 100)}%`;

  let lastAudible = 0.5; // volume to come back to when unmuting from 0
  const toggleMute = (v) => {
    const unmuting = v.muted;
    setMuted(v, !v.muted);
    if (unmuting && v.volume === 0) {
      v.volume = lastAudible;
      if (volumeOverride !== null) {
        volumeOverride = lastAudible;
        saveSettings();
      }
    }
    ui.toast(v, volumeLabel(v));
  };

  // Steps from the real volume even while muted. Up unmutes; down keeps the
  // mute state and only mutes when it reaches 0.
  const changeVolume = (dir) => (v) => {
    const vol = clamp(Math.round((v.volume + dir * CFG.volumeStep) * 100) / 100, 0, 1);
    volumeOverride = vol;
    v.volume = vol;
    if (vol > 0) lastAudible = vol;
    if (vol === 0) setMuted(v, true);
    else if (dir > 0) setMuted(v, false);
    saveSettings();
    ui.toast(v, volumeLabel(v));
  };

  const applyRate = (v) => {
    if (v.playbackRate !== rate) v.playbackRate = rate;
    if (v.defaultPlaybackRate !== rate) v.defaultPlaybackRate = rate; // survives src reloads
  };

  const changeRate = (dir) => (v) => {
    let i = CFG.rates.findIndex((r) => r >= rate);
    if (i < 0) i = CFG.rates.length - 1;
    rate = CFG.rates[clamp(i + dir, 0, CFG.rates.length - 1)];
    applyRate(v);
    saveSettings();
    ui.toast(v, `Speed ${rate}×`);
  };

  // Instagram styles its <video> with object-fit: cover, which also crops in
  // fullscreen. Override it inline while fullscreen and restore it after.
  let fsFit = null;
  const enterFullscreen = (v) => {
    v.requestFullscreen()
      .then(() => {
        fsVideo = v;
        fsFit = [v.style.getPropertyValue('object-fit'), v.style.getPropertyPriority('object-fit')];
        v.style.setProperty('object-fit', 'contain', 'important');
        v.controls = true; // native controls while fullscreen
      })
      .catch(() => ui.toast(v, 'Fullscreen unavailable'));
  };

  const toggleFullscreen = (v) => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else enterFullscreen(v);
  };

  // Shift+F: normal (1×) → 1.35× → 1.75× → fullscreen (2×) → normal.
  const theater = (v) => {
    const back = () => {
      ui.closeTheater();
      ui.toast(v, 'Normal size');
    };
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      back();
      return;
    }
    const next = ui.theaterStep() + 1;
    if (next >= CFG.theaterSteps.length) return back();
    const t = CFG.theaterSteps[next];
    if (t >= 1) {
      ui.closeTheater();
      enterFullscreen(v);
      return;
    }
    ui.setTheater(v, next);
    ui.toast(v, `Size ${Math.round((1 + t) * 100) / 100}×`);
  };

  const closeTheater = (v) => {
    ui.closeTheater();
    ui.toast(v, 'Normal size');
  };

  const togglePip = (v) => {
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
      return;
    }
    if (!document.pictureInPictureEnabled || typeof v.requestPictureInPicture !== 'function') {
      ui.toast(v, 'Picture-in-picture unavailable');
      return;
    }
    v.disablePictureInPicture = false;
    v.requestPictureInPicture().catch(() => ui.toast(v, 'Picture-in-picture unavailable'));
  };

  // Clipboard: async API first, then execCommand with our own copy handler.
  let pendingCopy = null;
  document.addEventListener(
    'copy',
    (e) => {
      if (pendingCopy === null) return;
      e.clipboardData.setData('text/plain', pendingCopy);
      e.preventDefault();
      e.stopImmediatePropagation();
      pendingCopy = null;
    },
    true
  );

  const writeClipboard = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      pendingCopy = text;
      try {
        document.execCommand('copy');
        return pendingCopy === null;
      } finally {
        pendingCopy = null;
      }
    }
  };

  const copyLink = (v) => {
    const link = getVideoLink(v);
    if (!link) {
      ui.toast(v, 'No link for this video');
      return;
    }
    writeClipboard(link).then((ok) => ui.toast(v, ok ? '🔗 Link copied' : 'Copy failed'));
  };

  const hasTextSelection = () => {
    const s = getSelection();
    return !!s && !s.isCollapsed && s.toString().trim() !== '';
  };

  // ───────────────────────── captions ─────────────────────────
  //
  // Live captions from the video's own audio (captureStream → SpeechRecognition).
  // Captured audio doesn't depend on the player's mute or volume, so captions
  // work on muted reels too.

  const captions = (() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const FATAL = new Set([
      'not-allowed',
      'service-not-allowed',
      'language-not-supported',
      'audio-capture',
      'network',
    ]);
    const MAX_CHARS = 110; // about two lines
    let enabled = false;
    let preparing = false;
    let rec = null;
    let recVideo = null;
    let stream = null;
    let finalText = '';
    let clearTimer = 0;
    let restartTimer = 0;
    let restarts = 0;

    const options = () => ({ langs: [CFG.captionLang], processLocally: CFG.captionsOnDeviceOnly });

    // Last ~two lines, cut at a word boundary.
    const tail = (text) => {
      if (text.length <= MAX_CHARS) return text;
      const cut = text.slice(-MAX_CHARS);
      const space = cut.indexOf(' ');
      return space > 0 && space < 20 ? cut.slice(space + 1) : cut;
    };

    const render = (interim) => {
      ui.setCaption(recVideo, tail(`${finalText} ${interim}`.trim()));
      clearTimeout(clearTimer);
      clearTimer = setTimeout(() => {
        finalText = '';
        ui.setCaption(recVideo, '');
      }, 3500);
    };

    const stopRecognizer = () => {
      clearTimeout(restartTimer);
      if (!rec) return;
      rec.onresult = rec.onerror = rec.onend = null;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
      rec = null;
    };

    const stop = () => {
      stopRecognizer();
      clearTimeout(clearTimer);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      recVideo = null;
      finalText = '';
      ui.setCaption(null, '');
    };

    const disable = (video, message) => {
      enabled = false;
      stop();
      saveSettings();
      if (message && video) ui.toast(video, message, 2500);
    };

    const listen = (video) => {
      if (!enabled || !video?.isConnected) return;
      if (video !== recVideo || !stream) {
        stop();
        try {
          stream = video.captureStream();
        } catch {
          disable(video, 'Captions unavailable for this video');
          return;
        }
        recVideo = video;
        restarts = 0;
      }
      stopRecognizer();
      const audio = stream.getAudioTracks().find((t) => t.readyState === 'live');
      if (!audio) {
        // The audio track appears once the player has buffered audio.
        const s = stream;
        s.addEventListener(
          'addtrack',
          () => s === stream && enabled && recVideo === video && !rec && listen(video),
          { once: true }
        );
        return;
      }

      const r = new SR();
      r.lang = CFG.captionLang;
      r.continuous = true;
      r.interimResults = true;
      if ('processLocally' in r) r.processLocally = CFG.captionsOnDeviceOnly;
      r.onresult = (e) => {
        restarts = 0;
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const said = res[0].transcript.trim();
          if (res.isFinal) finalText = tail(`${finalText} ${said}`.trim());
          else interim += ` ${said}`;
        }
        render(interim.trim());
      };
      r.onerror = (e) => {
        if (FATAL.has(e.error)) disable(recVideo, `Captions stopped (${e.error})`);
      };
      // Continuous recognition still ends now and then (silence, time limits):
      // restart it while the video keeps playing.
      r.onend = () => {
        if (rec !== r) return;
        rec = null;
        if (enabled && recVideo === video && !video.paused && restarts++ < 30) {
          restartTimer = setTimeout(() => !rec && listen(video), 250);
        }
      };
      rec = r;
      try {
        r.start(audio);
      } catch {
        rec = null;
        disable(video, 'Captions unavailable in this browser');
      }
    };

    // Model check/download. install() needs the key press's user activation.
    const prepare = async (video) => {
      if (!CFG.captionsOnDeviceOnly) return true;
      if (typeof SR.available !== 'function') return false; // can't guarantee on-device
      const status = await SR.available(options());
      if (status === 'available') return true;
      if (status !== 'downloadable' && status !== 'downloading') return false;
      ui.toast(video, 'Downloading the speech model…', 8000);
      return SR.install(options());
    };

    const toggle = async (video) => {
      if (preparing) return;
      if (enabled) {
        disable();
        ui.toast(video, 'Captions off');
        return;
      }
      if (typeof SR !== 'function') {
        ui.toast(video, 'Captions: no speech recognition in this browser', 2500);
        return;
      }
      preparing = true;
      let ok = false;
      try {
        ok = await prepare(video);
      } catch {
        ok = false;
      }
      preparing = false;
      if (!ok) {
        ui.toast(video, `Captions: no on-device speech model for ${CFG.captionLang}`, 3000);
        return;
      }
      enabled = true;
      saveSettings();
      ui.toast(video, 'Captions on');
      listen(getActiveVideo() || video);
    };

    // Called when a video starts playing: caption whatever is being watched.
    const follow = (video) => {
      if (enabled && (video !== recVideo || !rec)) listen(video);
    };

    // Paused video: stop recognizing (nothing to hear); resumes on play.
    const pause = (video) => {
      if (video === recVideo) stopRecognizer();
    };

    // Turn captions back on after a reload if the model is already installed.
    const restore = async () => {
      if (typeof SR !== 'function') return;
      try {
        if (!CFG.captionsOnDeviceOnly || (await SR.available(options())) === 'available') {
          enabled = true;
          const v = getActiveVideo();
          if (v && !v.paused) listen(v);
        }
      } catch {
        /* leave off */
      }
    };

    return { toggle, follow, pause, restore, isEnabled: () => enabled };
  })();

  // ───────────────────────── help ─────────────────────────

  const KEY_NAMES = {
    Escape: 'Esc',
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Comma: ',',
    Period: '.',
  };
  const prettyKey = (id) => {
    const m = /^(C-)?(A-)?(S-)?(.+)$/.exec(id);
    const name = KEY_NAMES[m[4]] || (m[4].length === 1 ? m[4].toUpperCase() : m[4]);
    return (m[1] ? 'Ctrl+' : '') + (m[2] ? 'Alt+' : '') + (m[3] ? 'Shift+' : '') + name;
  };
  const keysOf = (name) => {
    const ids = KEYS[name] || [];
    if (name === 'jumpToPercent' && ids.length > 2) {
      return `${prettyKey(ids[0])}–${prettyKey(ids[ids.length - 1])}`;
    }
    return ids.map(prettyKey).join(' / ');
  };

  const buildHelp = () => {
    const rows = [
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
    ]
      .map(([names, label]) => [names.map(keysOf).filter(Boolean).join('  '), label])
      .filter(([keys]) => keys);
    rows.push(['↑  ↓', 'previous · next reel (Instagram)']);
    const width = Math.max(...rows.map(([k]) => k.length));
    return rows.map(([k, label]) => `${k.padEnd(width)}   ${label}`).join('\n');
  };

  // ───────────────────────── keyboard ─────────────────────────

  // Letters follow the layout (Dvorak, AZERTY…); digits, arrows and
  // punctuation keys follow physical position; anything else uses e.key.
  const keyId = (e) => {
    const code = e.code || '';
    const key = e.key || '';
    let name;
    let shiftCounts = true;
    if (/^[a-z]$/i.test(key)) name = key.toLowerCase();
    else if (code.startsWith('Key')) name = code.slice(3).toLowerCase();
    else if (code.startsWith('Digit')) name = code.slice(5);
    else if (/^Numpad\d$/.test(code)) name = code.slice(6);
    else if (/^(Arrow(Left|Right|Up|Down)|Space|Home|End|Comma|Period|Escape)$/.test(code)) name = code;
    else {
      name = key; // '?' etc.: Shift is already part of the character
      shiftCounts = false;
    }
    return (
      (e.ctrlKey || e.metaKey ? 'C-' : '') +
      (e.altKey ? 'A-' : '') +
      (e.shiftKey && shiftCounts ? 'S-' : '') +
      name
    );
  };

  let navButton = null; // found by the previous/next check, clicked by its handler

  // name → [handler, allow auto-repeat]
  const HANDLERS = {
    togglePlay: [togglePlay, false],
    seekBack: [seekBy(-CFG.seek), true],
    seekForward: [seekBy(CFG.seek), true],
    // Work without a video too (photo stories and carousels); only taken when
    // Instagram shows a matching button, otherwise the key passes through.
    previous: [() => navButton?.click(), true, (v) => !!(navButton = findNavButton(-1, v)), false],
    next: [() => navButton?.click(), true, (v) => !!(navButton = findNavButton(1, v)), false],
    seekBackLong: [seekBy(-CFG.seekLong), true],
    seekForwardLong: [seekBy(CFG.seekLong), true],
    frameBack: [frameStep(-1), true],
    frameForward: [frameStep(1), true],
    slower: [changeRate(-1), false],
    faster: [changeRate(1), false],
    volumeDown: [changeVolume(-1), true],
    volumeUp: [changeVolume(1), true],
    toStart: [(v) => seekTo(v, 0, 'Start'), false],
    toEnd: [(v) => seekTo(v, Infinity, 'End'), false],
    mute: [toggleMute, false],
    fullscreen: [toggleFullscreen, false],
    theater: [theater, false],
    closeTheater: [closeTheater, false, () => ui.theaterOn()], // Esc only while the theater is open
    pip: [togglePip, false],
    copyLink: [copyLink, false],
    captions: [(v) => captions.toggle(v), false],
    help: [() => ui.toggleHelp(buildHelp()), false],
  };

  onClipChange = () => ui.wake(); // a video slid in or out: re-pick and redraw
  ui.hooks.canvasClick = togglePlay;
  ui.hooks.closed = (v) => ui.toast(v, 'Normal size');

  const ACTIONS = new Map();
  // [run, allow auto-repeat, when(video) → take the key?, needs a video (default yes)]
  const bind = (id, run, repeat, name, when = null, needsVideo = true) => {
    if (ACTIONS.has(id)) console.warn(`[Instagram Reels player] "${id}" is bound twice; using ${name}`);
    ACTIONS.set(id, { run, repeat, when, needsVideo });
  };
  for (const [name, [run, repeat, when, needsVideo]] of Object.entries(HANDLERS)) {
    for (const id of KEYS[name] || []) bind(id, run, repeat, name, when, needsVideo !== false);
  }
  (KEYS.jumpToPercent || []).forEach((id, n) =>
    bind(
      id,
      (v) => {
        if (hasDuration(v)) seekTo(v, (v.duration * n) / 10, `${n * 10}%`);
      },
      false,
      'jumpToPercent'
    )
  );

  const consumed = new Set(); // keys whose keydown we took; their keyup/keypress go too
  const keyOf = (e) => e.code || e.key;
  const block = (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  // Capture phase on window: runs before Instagram's own listeners.
  window.addEventListener(
    'keydown',
    (e) => {
      consumed.delete(keyOf(e)); // drop stale entries (e.g. keyup lost while ⌘ held)
      if (!e.isTrusted || e.isComposing) return; // ignore page-synthesised keys and IME input
      if (isTyping(e.target) || isTyping(document.activeElement)) return;

      const id = keyId(e);
      const action = ACTIONS.get(id);
      if (!action) return;
      if (id === 'C-c' && hasTextSelection()) return; // normal copy

      const active = getActiveVideo();
      const video = active && !coveredByDialog(active) ? active : null;
      if (action.needsVideo && !video) return;
      if (action.when && !action.when(video)) return; // e.g. Esc with no theater open

      block(e);
      consumed.add(keyOf(e));
      if (e.repeat && !action.repeat) return;
      action.run(video);
    },
    true
  );

  for (const type of ['keypress', 'keyup']) {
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

  // ───────────────────────── media tracking ─────────────────────────

  const applyVolume = (v) => {
    if (volumeOverride !== null && v === current && Math.abs(v.volume - volumeOverride) > 0.005) {
      v.volume = volumeOverride;
    }
  };

  // Media events don't bubble, but document capture listeners still see them.
  document.addEventListener(
    'play',
    (e) => {
      if (!isVideo(e.target)) return;
      current = e.target;
      applyRate(current);
      applyVolume(current);
      measureFps(current);
      captions.follow(current);
      ui.wake(0);
    },
    true
  );
  document.addEventListener('pause', (e) => isVideo(e.target) && captions.pause(e.target), true);
  for (const type of ['pause', 'seeked', 'loadedmetadata', 'durationchange']) {
    document.addEventListener(type, (e) => isVideo(e.target) && ui.wake(0), true);
  }
  // A reused <video> with a new source may have a different frame rate.
  document.addEventListener('emptied', (e) => isVideo(e.target) && fpsOf.delete(e.target), true);
  // Instagram applies its own volume when a reel becomes active; keep ours.
  document.addEventListener(
    'volumechange',
    (e) => {
      applyVolume(e.target);
      if (e.target === current && current.volume > 0 && !current.muted) lastAudible = current.volume;
    },
    true
  );

  // Using Instagram's volume slider hands volume control back to Instagram.
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target;
      if (
        volumeOverride !== null &&
        e.isTrusted &&
        t instanceof Element &&
        t.closest('[role="slider"]') &&
        !t.closest('[role="slider"] [role="button"]')
      ) {
        volumeOverride = null;
        saveSettings();
      }
    },
    true
  );

  document.addEventListener(
    'fullscreenchange',
    () => {
      if (fsVideo && document.fullscreenElement !== fsVideo) {
        fsVideo.controls = false;
        if (fsFit?.[0]) fsVideo.style.setProperty('object-fit', fsFit[0], fsFit[1]);
        else fsVideo.style.removeProperty('object-fit');
        fsFit = null;
        fsVideo = null;
      }
      ui.wake();
    },
    true
  );

  const wakeUi = () => ui.wake();
  document.addEventListener('scroll', wakeUi, { capture: true, passive: true });
  window.addEventListener('resize', wakeUi, { passive: true });
  document.addEventListener('visibilitychange', () => ui.wake(0));

  if (saved.captions) captions.restore();
})();
