// ==UserScript==
// @name         Instagram Reels Arrow-Key Seek
// @namespace    https://github.com/jlucsx/userscripts
// @version      2.2.0
// @description  Custom player for Instagram reels and videos: seek bar, keyboard controls (seek, frame step, speed, volume, mute, fullscreen, PiP) and Ctrl+C to copy the video link. Press ? to show or hide help.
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
  //   ArrowLeft ArrowRight ArrowUp ArrowDown Space Home End Comma Period,
  //   or any other character exactly as typed ('?'; Shift is implied).
  // Plain ↑/↓ are left to Instagram (previous/next reel). ←/→ are left to
  // Instagram inside feed carousels (previous/next slide).

  const KEYS = {
    togglePlay: ['Space', 'k'],
    seekBack: ['ArrowLeft'],
    seekForward: ['ArrowRight'],
    seekBackFine: ['S-ArrowLeft'],
    seekForwardFine: ['S-ArrowRight'],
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
    pip: ['p'],
    copyLink: ['C-c'],
    help: ['?'],
    // The n-th key jumps to n × 10% of the video.
    jumpToPercent: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
  };

  // ───────────────────────── config ─────────────────────────

  const CFG = Object.freeze({
    seek: 5,
    seekFine: 1,
    seekLong: 10,
    fallbackFps: 30, // frame step until the real frame rate is measured
    volumeStep: 0.05,
    rates: Object.freeze([0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3]),
    barHeight: 18, // seek bar hit area (px); the visible line is 3px, 6px on hover
    remember: true, // keep speed and volume across reloads (localStorage on instagram.com)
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

  // How much of an element is inside the viewport.
  const visibility = (el) => {
    const r = el.getBoundingClientRect();
    const total = r.width * r.height;
    if (!total) return { area: 0, ratio: 0, r };
    const w = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const h = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return { area: w * h, ratio: (w * h) / total, r };
  };

  const overlapArea = (a, b) => {
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return w > 0 && h > 0 ? w * h : 0;
  };

  // ───────────────────────── settings ─────────────────────────

  const loadSettings = () => {
    const defaults = { rate: 1, volume: null };
    if (!CFG.remember) return defaults;
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {};
      return {
        rate: CFG.rates.includes(raw.rate) ? raw.rate : 1,
        volume:
          typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : null,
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
        localStorage.setItem(STORE_KEY, JSON.stringify({ rate, volume: volumeOverride }));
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
  const inCarousel = (video) => {
    const li = video.closest('article li');
    return !!li && li.parentElement.childElementCount > 1;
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
    let host, bar, track, buf, fill, knob, tip, toastEl, helpEl;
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
    let toastUntil = 0;
    let toastGeom = '';
    let helpOpen = false;
    let helpShown = false;
    let helpGeom = '';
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
      const v = dragVideo || target;
      if (!v || !hasDuration(v)) return;
      const { x, p } = pointerPos(e);
      tip.textContent = fmt(p * v.duration);
      tip.style.left = `${x}px`;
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
      // The toast is appended first, so move it above the help panel.
      root.appendChild(toastEl);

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
      buf.style.transform = `scaleX(${clamp(end / v.duration, 0, 1)})`;
    };

    const drawBar = () => {
      const v = dragVideo || target;
      if (!v || covered || document.fullscreenElement || !hasDuration(v)) return hide();
      const vis = visibility(v);
      if (!isWatchable(vis)) return hide();
      const { r } = vis;

      const bottom = Math.min(r.bottom, innerHeight);
      const geom = `${r.left}|${bottom}|${r.width}`;
      if (geom !== lastGeom) {
        lastGeom = geom;
        lastP = -1;
        bar.style.width = `${r.width}px`;
        bar.style.transform = `translate(${r.left}px, ${bottom - CFG.barHeight}px)`;
      }
      if (!shown) {
        shown = true;
        bar.style.display = 'block';
      }

      const p = clamp((dragging ? dragTime : v.currentTime) / v.duration, 0, 1);
      if (p !== lastP) {
        lastP = p;
        fill.style.transform = `scaleX(${p})`;
        if (hover || dragging) knob.style.transform = `translateX(${p * r.width - 6}px)`;
      }
    };

    // Keeps the toast centred on its video while the page scrolls.
    const placeToast = () => {
      if (!toastVideo) return;
      const { r } = visibility(toastVideo);
      const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
      const y = Math.round((Math.max(r.top, 0) + Math.min(r.bottom, innerHeight)) / 2);
      const geom = `${x}|${y}`;
      if (geom === toastGeom) return;
      toastGeom = geom;
      toastEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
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
      const { r } = visibility(v);
      const x = Math.round((Math.max(r.left, 0) + Math.min(r.right, innerWidth)) / 2);
      const y = Math.round(Math.max(r.top, 0) + 16);
      const geom = `${x}|${y}`;
      if (geom === helpGeom) return;
      helpGeom = geom;
      helpEl.style.transform = `translate(${x}px, ${y}px) translateX(-50%)`;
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
      wake();
    };

    // Runs every frame only while a video plays, the user drags, a toast is
    // up, or shortly after scroll/resize/seek. Otherwise idle.
    const frame = (now) => {
      rafId = 0;
      if (now - lastSlow > 250) {
        lastSlow = now;
        const next = getActiveVideo();
        if (next !== target) {
          target = next;
          lastGeom = '';
          if (target) measureFps(target);
        }
        covered = !!target && coveredByDialog(target);
        drawBuffered();
      }
      drawBar();
      if (helpOpen || helpShown) placeHelp();
      if (now < toastUntil) placeToast();
      else if (toastVideo) {
        toastVideo = null;
        toastEl.style.opacity = '0';
      }
      if (dragging || now < awakeUntil || now < toastUntil || (target && !target.paused)) {
        rafId = requestAnimationFrame(frame);
      }
    };

    const wake = (ms = 1000) => {
      awakeUntil = Math.max(awakeUntil, performance.now() + ms);
      if (!rafId && !document.hidden && ensure()) {
        lastSlow = 0; // re-pick the target on the first frame
        rafId = requestAnimationFrame(frame);
      }
    };

    const toast = (video, text, ms = 700) => {
      if (!ensure() || document.fullscreenElement) return;
      toastEl.textContent = text;
      toastVideo = video;
      toastGeom = '';
      placeToast();
      toastEl.style.opacity = '1';
      toastUntil = performance.now() + ms;
      wake(ms);
    };

    return { wake, toast, toggleHelp };
  })();

  // ───────────────────────── actions ─────────────────────────

  const seekTo = (v, t, label) => {
    if (!hasDuration(v)) return;
    v.currentTime = clamp(t, 0, Math.max(0, v.duration - 0.05));
    ui.toast(v, `${label ? `${label}  ` : ''}${fmt(v.currentTime)} / ${fmt(v.duration)}`);
    ui.wake();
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

  const toggleMute = (v) => {
    setMuted(v, !v.muted);
    ui.toast(v, volumeLabel(v));
  };

  const changeVolume = (dir) => (v) => {
    const base = v.muted ? 0 : v.volume;
    const vol = clamp(Math.round((base + dir * CFG.volumeStep) * 100) / 100, 0, 1);
    volumeOverride = vol;
    v.volume = vol;
    setMuted(v, vol === 0);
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

  const toggleFullscreen = (v) => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
      return;
    }
    v.requestFullscreen()
      .then(() => {
        fsVideo = v;
        v.controls = true; // native controls while fullscreen
      })
      .catch(() => ui.toast(v, 'Fullscreen unavailable'));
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

  // ───────────────────────── help ─────────────────────────

  const KEY_NAMES = {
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
      [['seekBackFine', 'seekForwardFine'], `seek ${CFG.seekFine}s`],
      [['seekBackLong', 'seekForwardLong'], `seek ${CFG.seekLong}s`],
      [['frameBack', 'frameForward'], 'frame step'],
      [['jumpToPercent'], 'jump to 0–90%'],
      [['toStart', 'toEnd'], 'start · end'],
      [['slower', 'faster'], 'speed'],
      [['volumeDown', 'volumeUp'], 'volume'],
      [['mute'], 'mute'],
      [['fullscreen'], 'fullscreen'],
      [['pip'], 'picture-in-picture'],
      [['copyLink'], 'copy link'],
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
    else if (/^(Arrow(Left|Right|Up|Down)|Space|Home|End|Comma|Period)$/.test(code)) name = code;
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

  // name → [handler, allow auto-repeat]
  const HANDLERS = {
    togglePlay: [togglePlay, false],
    seekBack: [seekBy(-CFG.seek), true],
    seekForward: [seekBy(CFG.seek), true],
    seekBackFine: [seekBy(-CFG.seekFine), true],
    seekForwardFine: [seekBy(CFG.seekFine), true],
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
    pip: [togglePip, false],
    copyLink: [copyLink, false],
    help: [() => ui.toggleHelp(buildHelp()), false],
  };

  const ACTIONS = new Map();
  const bind = (id, run, repeat, name) => {
    if (ACTIONS.has(id)) console.warn(`[Instagram Reels player] "${id}" is bound twice; using ${name}`);
    ACTIONS.set(id, { run, repeat });
  };
  for (const [name, [run, repeat]] of Object.entries(HANDLERS)) {
    for (const id of KEYS[name] || []) bind(id, run, repeat, name);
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

      const video = getActiveVideo();
      if (!video || coveredByDialog(video)) return;
      if (/(^|-)Arrow(Left|Right)$/.test(id) && inCarousel(video)) return; // slide navigation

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
      ui.wake();
    },
    true
  );
  for (const type of ['pause', 'seeked', 'loadedmetadata', 'durationchange']) {
    document.addEventListener(type, (e) => isVideo(e.target) && ui.wake(), true);
  }
  // A reused <video> with a new source may have a different frame rate.
  document.addEventListener('emptied', (e) => isVideo(e.target) && fpsOf.delete(e.target), true);
  // Instagram applies its own volume when a reel becomes active; keep ours.
  document.addEventListener('volumechange', (e) => applyVolume(e.target), true);

  // Using Instagram's volume slider hands volume control back to Instagram.
  document.addEventListener(
    'pointerdown',
    (e) => {
      const t = e.target;
      if (
        e.isTrusted &&
        t instanceof Element &&
        t.closest('[role="slider"]') &&
        !t.closest('[role="slider"] [role="button"]') &&
        volumeOverride !== null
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
        fsVideo = null;
      }
      ui.wake();
    },
    true
  );

  const wakeUi = () => ui.wake();
  document.addEventListener('scroll', wakeUi, { capture: true, passive: true });
  window.addEventListener('resize', wakeUi, { passive: true });
  document.addEventListener('visibilitychange', wakeUi);
})();
