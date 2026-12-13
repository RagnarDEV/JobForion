// src/lib/directory/geo-data.js
// ════════════════════════════════════════════════════════════════
// Backwards-compatible facade over country-data.js (the single source of truth for what a
// country name means). The dictionaries that used to live here — a short hand-written alias
// list and the US state table — are now derived from the full ISO 3166-1 dataset, and
// canonicalizeRegion() resolves through the same matcher as everything else.
//
// Bug fixed by the move: the old matcher stripped the trailing dot from "U.S." / "U.S.A."
// and THEN looked the result up in a table that still contained the dotted spelling, so those
// two never matched and surfaced as a separate "/countries/us" directory entry.
// ════════════════════════════════════════════════════════════════

import { COUNTRY_LIST, US_STATES as US_STATE_TABLE, matchSegment } from './country-data.js';

// lower-cased country name / alias → canonical display name.
export const COUNTRY_ALIASES = (() => {
  const map = {};
  for (const { name, aliases } of COUNTRY_LIST) {
    map[name.toLowerCase()] = name;
    for (const alias of aliases) map[alias.toLowerCase()] = name;
  }
  for (const nation of ['england', 'scotland', 'wales', 'northern ireland']) map[nation] = 'United Kingdom';
  return map;
})();

// US state code (lower-case) → full name.
export const US_STATES = US_STATE_TABLE;

// Resolves one location fragment to its canonical country name ("USA", "U.S.", "TX", "Texas"
// → "United States"; "UK", "England" → "United Kingdom"). Returns the input unchanged when it
// is not a country or a subdivision — never throws, never returns empty for non-empty input.
export function canonicalizeRegion(raw) {
  if (!raw) return raw;
  const trimmed = String(raw).trim();
  const match = matchSegment(trimmed);
  return match ? match.name : trimmed;
}
