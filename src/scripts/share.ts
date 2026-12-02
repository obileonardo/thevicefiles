// Share buttons on the vehicle and weapon pages (Chime, 2 Dec 2026: "you should be able to share ... an individual
// weapon, an individual feat, an individual vehicle"), the same behaviour as the find page's: the system share sheet
// where there is one (phones), otherwise the link is copied and the button's label reads "Link copied" for 1.6 s.
// Readers hear "Link copied" once. The shared link's preview is the page's photo card (src/lib/og.ts).
export function initShare() {
  const status = document.querySelector<HTMLElement>('[data-share-status]');
  const timers = new WeakMap<HTMLElement, number>();
  document.querySelectorAll<HTMLElement>('[data-share]').forEach((el) => {
    const label = el.querySelector<HTMLElement>('[data-share-label]');
    const idle = label?.textContent ?? '';
    el.addEventListener('click', async () => {
      const data = { title: document.title, url: location.href.split('#')[0] };
      try {
        if (navigator.share) { await navigator.share(data); return; }
        await navigator.clipboard.writeText(data.url);
        if (!el.hasAttribute('data-copied') && status) { status.textContent = ''; requestAnimationFrame(() => { status.textContent = 'Link copied'; }); }
        el.setAttribute('data-copied', '');
        if (label) label.textContent = 'Link copied';
        clearTimeout(timers.get(el));
        timers.set(el, window.setTimeout(() => { el.removeAttribute('data-copied'); if (label) label.textContent = idle; }, 1600));
      } catch { /* the visitor closed the share sheet */ }
    });
  });
}
