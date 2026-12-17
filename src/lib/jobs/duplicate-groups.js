// src/lib/jobs/duplicate-groups.js
// Pure logic (no I/O) that finds "location variants": the same role posted once per state / city /
// country by the same employer, where the ONLY difference is a place name in the title, e.g.
//
//   Mental Health Therapist - 1099 Contractor - Massachusetts
//   Mental Health Therapist - 1099 Contractor - Maryland
//   Mental Health Therapist - 1099 Contractor - Maine   (… one per state)
//
// Each is a separate, valid posting with its own apply link, but to a visitor they are fifty copies
// of one card, and to a search engine they are fifty near-identical pages — exactly what produces
// "Duplicate, Google chose different canonical" and a thin-content verdict on the whole site.
//
// Rule (deliberately narrow so real jobs are never hidden): jobs are grouped only when they share the
// SAME company and the SAME title once the trailing place names are stripped, AND the stripped places
// differ. A title that simply repeats ("Software Engineer" in twelve offices, no place in the title)
// is a normal multi-location posting and is NOT grouped.
//
// Within a group the OLDEST job (lowest id) is the primary: its URL never changes when new variants
// appear, which is what a search engine needs. The others stay reachable (they are real jobs with real
// apply links) but are hidden from listings, left out of the sitemap and marked noindex — see
// lib/jobs/duplicates.js.

import { extractCountry, matchSegment, normalizeKey } from '../directory/country-data.js';

// Words that describe HOW the job is worked, not WHERE.
const NOISE_ONLY = /^(?:remote|hybrid|on-?site|anywhere|worldwide|global|flexible|home[- ]?based|work from home|wfh|us remote|remote us|remote work)$/i;
// Title separators: " - ", " | ", "•", "(…)", ",", " / ".
const SPLIT_RE = /\s+[-–—|]\s+|\s*[|•·]\s*|\s*[()]\s*|\s*,\s*|\s+\/\s+/;
// Two-letter words that are also US-state codes but far more often mean something else in a title
// ("Support - IN", "Sales - OR"): never treated as a place on their own.
const AMBIGUOUS_CODES = new Set(['IN', 'OR', 'ME', 'OK', 'HI', 'ID']);
const COUNTRY_CODES_AS_PLACE = new Set(['US', 'UK', 'GB']);

export const MAX_DUP_IDS = 8000;

function isPlaceSegment(segment) {
  const compact = segment.replace(/[.\s]/g, '');
  if (/^[A-Za-z]{2}$/.test(compact)) {
    // Short codes are only trusted in upper case, and only when unambiguous: "IT", "HR", "QA", "AI"
    // are departments, not Italy / Croatia / Qatar / Anguilla.
    if (compact !== compact.toUpperCase() || AMBIGUOUS_CODES.has(compact)) return false;
    if (COUNTRY_CODES_AS_PLACE.has(compact)) return true;
    return matchSegment(segment)?.via === 'subdivision';
  }
  return Boolean(extractCountry(segment));
}

// "Mental Health Therapist - 1099 Contractor - Massachusetts" →
//   { stem: "mental health therapist | 1099 contractor", places: ["massachusetts"] }
export function titleStem(title) {
  const text = String(title ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return { stem: '', places: [] };
  const segments = text.split(SPLIT_RE).map(part => part.trim()).filter(Boolean);
  const places = [];
  while (segments.length > 1) {
    const last = segments[segments.length - 1];
    if (NOISE_ONLY.test(last)) { segments.pop(); continue; }
    if (isPlaceSegment(last)) { places.unshift(normalizeKey(last)); segments.pop(); continue; }
    break;
  }
  return { stem: normalizeKey(segments.join(' | ')), places };
}

// jobs: [{ id, title, company }] (active jobs only). Returns groups as arrays of ids, primary first
// (lowest id) then the other variants ascending. Largest groups first, capped at `maxIds` ids in
// total so the cached payload stays small.
export function computeDuplicateGroups(jobs, { maxIds = MAX_DUP_IDS } = {}) {
  const buckets = new Map();
  for (const job of jobs || []) {
    const company = normalizeKey(job?.company);
    const id = Number(job?.id);
    if (!company || !Number.isInteger(id)) continue;
    const { stem, places } = titleStem(job.title);
    // Only titles that actually carry a place, and a stem long enough to be a real role description.
    if (!places.length || stem.length < 10 || !stem.includes(' ')) continue;
    const key = `${company}|${stem}`;
    let bucket = buckets.get(key);
    if (!bucket) { bucket = { ids: [], places: new Set() }; buckets.set(key, bucket); }
    bucket.ids.push(id);
    bucket.places.add(places.join('/'));
  }
  const groups = [];
  for (const { ids, places } of buckets.values()) {
    if (ids.length < 2 || places.size < 2) continue; // same place twice = separate openings, not variants
    groups.push([...new Set(ids)].sort((a, b) => a - b));
  }
  groups.sort((a, b) => b.length - a.length || a[0] - b[0]);
  const capped = [];
  let total = 0;
  for (const group of groups) {
    if (group.length < 2) continue;
    if (total + group.length > maxIds) break;
    capped.push(group);
    total += group.length;
  }
  return capped;
}
