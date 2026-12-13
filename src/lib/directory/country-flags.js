// src/lib/directory/country-flags.js
// Country → ISO code → flag. Thin layer over country-data.js (the single source of truth
// for what a country name means); this file only turns a country into something to SHOW.
//
// Two renderings:
//   countryFlag(name)      → a flag EMOJI string, for plain-text contexts (blog article text).
//   countryFlagHtml(name)  → a real same-origin flag IMAGE (see flag-proxy.js), identical on every
//                            platform. Windows has no flag emoji glyphs, so the emoji shows as the
//                            letters "US" there; the image never does. The emoji is kept as the
//                            fallback if the image cannot load, and a Lucide globe is used for
//                            anything that is not a country ("Remote", "Worldwide").

import { COUNTRY_LIST, US_STATES, lookupCountry, normalizeKey, isoToFlagEmoji } from './country-data.js';
import { iconGlobe } from '../../assets/icons.js';

// lower-cased name / alias / normalised key → ISO. Kept for the callers that index it directly.
export const COUNTRY_TO_ISO = (() => {
  const map = {};
  for (const { iso, name, aliases } of COUNTRY_LIST) {
    for (const label of [name, ...aliases]) {
      map[label.toLowerCase()] = iso;
      map[normalizeKey(label)] = iso;
    }
  }
  return map;
})();

export function countryIso(name) {
  return lookupCountry(name)?.iso || '';
}

export function countryFlag(name) {
  if (!name) return '🌍';
  const key = String(name).trim().toLowerCase();
  if (/^(remote|worldwide|anywhere|global)$/.test(key)) return '🌍';
  const iso = countryIso(name);
  return (iso && isoToFlagEmoji(iso)) || '🌍';
}

export function flagPath(iso) {
  return `/flags/${String(iso || '').toLowerCase()}.svg`;
}

// `width` in px; flags are 4:3.
export function countryFlagHtml(name, { width = 24 } = {}) {
  const iso = countryIso(name);
  const size = Math.max(12, Math.round(Number(width) || 24));
  if (!iso) return `<span class="flag-wrap flag-generic" aria-hidden="true">${iconGlobe({ size: Math.round(size * 0.85) })}</span>`;
  const height = Math.round(size * 0.75);
  const emoji = isoToFlagEmoji(iso) || '🌍';
  return `<span class="flag-wrap" aria-hidden="true"><img class="flag-img" src="${flagPath(iso)}" width="${size}" height="${height}" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.style.display='none';this.nextElementSibling.style.display='inline'"><span class="flag-emoji">${emoji}</span></span>`;
}

export const FLAG_CSS = `<style>
.flag-wrap{display:inline-flex;align-items:center;justify-content:center;line-height:1;vertical-align:middle}
.flag-img{display:block;object-fit:cover;border-radius:3px;box-shadow:0 0 0 1px rgba(18,22,43,.14),0 1px 2px rgba(18,22,43,.08)}
.flag-emoji{display:none;font-size:20px}
.flag-generic{color:var(--brand)}
.country-flag-badge{display:inline-flex;align-items:center;justify-content:center;padding:10px 12px;border:1px solid var(--border);border-radius:14px;background:var(--surface);box-shadow:var(--shadow-card)}
.country-flag-badge .flag-img{border-radius:4px}
</style>`;

// ── Reusable country-confidence helpers ──────────────────────────────────────────
// Used by lib/seo/jsonld.js to decide whether a job's free-text location is trustworthy enough
// to publish as structured data (schema.org JobPosting.jobLocation needs a real
// addressCountry) — publishing a wrong guess is worse than omitting the field, so callers
// only use these to CONFIRM, never to infer.

// Is `name` one of the countries we recognise (by name or alias)?
export function isKnownCountry(name) {
  if (!name) return false;
  return Boolean(lookupCountry(name));
}

// US state / territory postal abbreviations — the most common non-country value in the
// free-text `location` column ("Austin, TX").
export const US_STATE_CODES = new Set(Object.keys(US_STATES).map(code => code.toUpperCase()));
