// Minimal stand-in for Instagram's page scripts: autoplay, mute buttons,
// carousel and story navigation, the reels URL, and counters for the tests.
(() => {
  const w = window;
  w.__clicks = { mute: 0, next: 0, prev: 0, trayNext: 0 };
  w.__keys = [];
  for (const type of ['keydown', 'keypress', 'keyup']) {
    document.addEventListener(type, (e) => {
      w.__keys.push({ type, key: e.key, code: e.code, defaultPrevented: e.defaultPrevented, repeat: e.repeat });
    });
  }

  w.__openDialog = () => {
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    d.className = 'dialog';
    d.textContent = 'Share to…';
    document.body.append(d);
  };

  // Instagram's mute button lives inside its volume slider.
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const mute = t?.closest('[role="slider"] [role="button"]');
    if (mute) {
      const v = mute.closest('.frame, article').querySelector('video');
      v.muted = !v.muted;
      w.__clicks.mute++;
      return;
    }
    const btn = t?.closest('button, [role="button"]');
    if (!btn) return;
    if (btn.id === 'tray-next') w.__clicks.trayNext++;
    else if (btn.dataset.dir === 'next') w.__clicks.next++;
    else if (btn.dataset.dir === 'prev') w.__clicks.prev++;
    else return;
    if (btn.id !== 'tray-next') w.__nav?.(btn.dataset.dir === 'next' ? 1 : -1, btn);
  });

  // Autoplay the video in view (muted, like Instagram); pause the others.
  const autoplay = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        const v = en.target;
        if (en.intersectionRatio >= 0.5) v.play().catch(() => {});
        else if (!v.paused) v.pause();
      }
    },
    { threshold: [0, 0.5, 1] }
  );
  for (const v of document.querySelectorAll('video[data-autoplay]')) autoplay.observe(v);

  // Reels: the URL follows the reel in view.
  const reels = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (en.intersectionRatio >= 0.5) history.replaceState(null, '', `/reels/${en.target.dataset.code}/`);
      }
    },
    { threshold: [0.5] }
  );
  for (const r of document.querySelectorAll('.reel[data-code]')) reels.observe(r);

  // Carousels: scroll the frame one slide, like Instagram (without the
  // animation); the arrows are hidden at either end.
  for (const c of document.querySelectorAll('.carousel')) {
    const frame = c.querySelector('[role="presentation"]');
    const n = frame.querySelector('ul').children.length;
    let i = 0;
    const show = () => {
      frame.scrollTo({ left: 400 * i, behavior: 'instant' });
      c.querySelector('[data-dir="prev"]').style.display = i > 0 ? '' : 'none';
      c.querySelector('[data-dir="next"]').style.display = i < n - 1 ? '' : 'none';
      c.dataset.index = String(i);
    };
    c.__go = (d) => {
      i = Math.min(n - 1, Math.max(0, i + d));
      show();
    };
    show();
  }

  // Stories: Next/Go back change the story id in the URL.
  w.__nav = (dir, btn) => {
    const carousel = btn.closest('.carousel');
    if (carousel) return carousel.__go(dir);
    const m = /^\/stories\/([^/]+)\/(\d+)\/$/.exec(location.pathname);
    if (m) history.replaceState(null, '', `/stories/${m[1]}/${Number(m[2]) + dir}/`);
  };
})();
