// File: marketing/site-analytics.js
//
// One GA4 event for the marketing site: start_free_click, sent when a
// visitor taps any "Start free" link or button that heads to the app.
// cta_location says which part of the page it was (hero, pricing, a
// guide's footer card...) so you can see which spots earn sign-ups.
// Page views, scrolls and outbound clicks already come from the gtag
// config in each page's <head> (GA4 enhanced measurement).
// Each <head> also switches Analytics off away from the live addresses, so
// events sent here from localhost or a preview go nowhere.
//
// No personal data: only a fixed area name and the page path.
//
// It also adds where the visitor came from (Google, a Facebook post...) to
// links into the app, so a sign-up can be traced to the post or guide that
// earned it. See /tools/lib/signupSource.js.

(() => {
  const APP = 'https://app.yourpoolmate.com.au';

  function areaFor(el) {
    if (el.dataset.cta) return el.dataset.cta;
    const box = el.closest('[data-cta-area], section, header, footer, .sticky-cta');
    if (!box) return 'page';
    return box.dataset.ctaArea || box.id || (box.className && String(box.className).split(' ')[0]) || box.tagName.toLowerCase();
  }

  // First visit wins, kept for 30 days on this browser. If any of this fails,
  // the links still work: the app just doesn't learn the source.
  let tagLink = null;
  import('/tools/lib/signupSource.js').then((m) => {
    let storage = null;
    try { storage = window.localStorage; } catch { /* blocked */ }
    const visit = m.sourceFromVisit({
      search: window.location.search,
      referrer: document.referrer,
      page: window.location.pathname,
    });
    const source = m.rememberSource(visit, storage) || visit || { source: 'website' };
    tagLink = (a) => { a.href = m.addSourceToLink(a.href, source); };
  }).catch(() => {});

  // Added as the link is used, because the dose check rewrites its own link.
  const tagOnUse = (event) => {
    const a = event.target.closest?.(`a[href^="${APP}"]`);
    if (a && tagLink) tagLink(a);
  };
  document.addEventListener('click', tagOnUse, true);
  document.addEventListener('auxclick', tagOnUse, true);
  document.addEventListener('contextmenu', tagOnUse, true);

  document.addEventListener('click', (event) => {
    const el = event.target.closest(`a[href^="${APP}"], .js-start, [data-cta]`);
    if (!el || typeof window.gtag !== 'function') return;
    window.gtag('event', 'start_free_click', {
      cta_location: String(areaFor(el)).slice(0, 40),
      page_path: window.location.pathname,
      transport_type: 'beacon',
    });
  });
})();
