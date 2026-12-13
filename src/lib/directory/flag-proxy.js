// src/lib/directory/flag-proxy.js
// Same-origin country-flag images: GET /flags/<iso2>.svg.
//
// Why not emoji: Windows ships no flag glyphs, so "🇺🇸" renders as the letters "US" for a
// large share of desktop visitors. A real image looks identical everywhere. Like the company
// logo proxy (lib/companies/logo-proxy.js) the browser only ever talks to OUR origin; the Worker
// fetches the flag once from flagcdn.com and keeps it in the edge cache for a year, so each
// flag costs a single upstream request per data centre, then nothing.
//
// Hardening: the ISO code is validated against the country table (nothing user-supplied reaches
// the upstream URL), the body must be a small, clean SVG (no scripts, event handlers, external
// references or embedded documents) and is served with nosniff and a locked-down CSP.

import { isValidIso } from './country-data.js';

export const FLAG_PROXY_PREFIX = '/flags/';

const UPSTREAM = 'https://flagcdn.com/';
const MAX_SVG_CHARS = 60000;
const SVG_START = /^\s*(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg[\s>]/i;
const FORBIDDEN = /<script|<foreignObject|<iframe|<embed|<object|<image|\bon[a-z]+\s*=|javascript:|data:text\/html|@import|url\(\s*['"]?(?:https?:)?\/\//i;

function notFound() {
  return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'public, max-age=300' } });
}

// Always answers (404 for anything under /flags/ that is not a valid flag), so the caller can
// return it directly without falling through to the database-backed routers.
export async function handleFlagProxyRoute(url, ctx) {
  const match = url.pathname.match(/^\/flags\/([a-z]{2})\.svg$/);
  if (!match || !isValidIso(match[1])) return notFound();
  const iso = match[1];

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const cacheKey = new Request(`${url.origin}${FLAG_PROXY_PREFIX}${iso}.svg`, { method: 'GET' });
  try {
    const cached = cache ? await cache.match(cacheKey) : null;
    if (cached) return cached;
  } catch (e) { /* cache unavailable: fall through to the upstream fetch */ }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const upstream = await fetch(`${UPSTREAM}${iso}.svg`, { signal: controller.signal, headers: { Accept: 'image/svg+xml' } });
    if (!upstream.ok) return notFound();
    const svg = await upstream.text();
    if (!svg || svg.length > MAX_SVG_CHARS || !SVG_START.test(svg) || FORBIDDEN.test(svg)) return notFound();
    const response = new Response(svg, {
      headers: {
        'Content-Type': 'image/svg+xml',
        'Cache-Control': 'public, max-age=2592000, s-maxage=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      },
    });
    if (cache && ctx?.waitUntil) ctx.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}));
    return response;
  } catch (e) {
    return notFound();
  } finally {
    clearTimeout(timer);
  }
}
