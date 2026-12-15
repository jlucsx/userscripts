// Init script, runs before the userscript. The userscript draws its UI in a
// CLOSED shadow root; record every shadow root so tests can read it, and log
// each toast the moment it is written (toasts fade out after 0.7 s).
(() => {
  const roots = [];
  const toasts = [];
  const attach = Element.prototype.attachShadow;

  // The UI's parts, told apart by their inline styles.
  const kids = () => roots.flatMap((r) => [...r.children]);
  const find = {
    theater: () => kids().find((e) => e.querySelector('canvas')) || null,
    bar: () => kids().find((e) => e.style.touchAction === 'none') || null,
    toast: () => kids().find((e) => e.style.whiteSpace === 'pre' && /\b14px\b/.test(e.style.font)) || null,
    help: () => kids().find((e) => e.style.whiteSpace === 'pre' && /monospace/.test(e.style.font)) || null,
    caption: () => kids().find((e) => e.style.whiteSpace === 'pre-wrap') || null,
  };

  Element.prototype.attachShadow = function (init) {
    const root = attach.call(this, init);
    roots.push(root);
    new MutationObserver((records) => {
      const toast = find.toast();
      if (!toast) return;
      if (records.some((r) => r.type === 'childList' && r.target === toast)) {
        toasts.push({ text: toast.textContent, opacity: toast.style.opacity });
      }
    }).observe(root, { subtree: true, childList: true });
    return root;
  };

  Object.defineProperty(window, '__ig', { value: { roots, toasts, find } });
})();
