// src/app/crawl-policy.js
// ════════════════════════════════════════════════════════════════
// Crawl policy, applied ONCE to every response (see handleFetch in
// src/index.js).
//
// WHY: /jobs, /remote-jobs, /companies, /countries/*, /skills/* and
// /categories/* accept filter / sort / pagination query parameters, and every
// internal link that carries one is a brand-new URL to a crawler. The crawlable
// URL space is therefore effectively unbounded, while each variant is a
// distinct D1 render (for /jobs a windowed json_each/LIKE scan). That is how a
// 7.5k-page site ends up with ~14k URLs known to Google and crawl effort spent
// on near-duplicates instead of the real job pages.
//
// Two layers keep these variants out of the index:
//   1. robots.txt (routes/assets.router.js) stops compliant crawlers from
//      fetching them at all — this is what protects crawl budget.
//   2. THIS header covers any variant that is still fetched (an old link,
//      another crawler, an entry that already exists): it must never be
//      indexed. Query-string URLs are never the canonical version of a page on
//      this site — every indexable page has a clean path-only URL.
// ════════════════════════════════════════════════════════════════

export const QUERY_URL_ROBOTS = 'noindex, follow';

export function applyCrawlPolicy(request, response) {
  try {
    if (request.method !== 'GET' && request.method !== 'HEAD') return response;
    if (!new URL(request.url).search) return response;
    if (!String(response.headers.get('Content-Type') || '').includes('text/html')) return response;
    if (response.headers.get('X-Robots-Tag')) return response; // a route that set its own directive wins
    const headers = new Headers(response.headers);
    headers.set('X-Robots-Tag', QUERY_URL_ROBOTS);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (e) {
    return response; // a policy header must never be able to break a page
  }
}
