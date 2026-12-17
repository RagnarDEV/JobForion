// src/lib/jobs/duplicates.js
// Reads the duplicate groups that lib/platform/site-cache.js computed during its refresh pass
// (`dir:dup_groups`) and applies them to the public surfaces: listings hide the non-primary variants,
// the primary card says "+N more", the sitemap leaves the variants out, and a variant's page is
// noindex and links to its siblings. See lib/jobs/duplicate-groups.js for the rule.
//
// Everything degrades to "no duplicates" when the cache row is missing (first run after a deploy, or
// a failed refresh): nothing is hidden, nothing breaks.

import { readSiteCache } from '../platform/site-cache.js';

export const DUP_CACHE_KEY = 'dir:dup_groups';
const MAX_HIDDEN_IN_SQL = 4000;

const EMPTY = Object.freeze({ groups: [], hidden: new Set(), extra: new Map(), groupOf: new Map() });
const derived = new WeakMap(); // parsed cache array -> derived lookups (rebuilt only when the cache row is re-read)

async function load(env) {
  let groups = null;
  try { groups = await readSiteCache(env, DUP_CACHE_KEY); } catch (e) { groups = null; }
  if (!Array.isArray(groups) || !groups.length) return EMPTY;
  let lookups = derived.get(groups);
  if (!lookups) {
    const hidden = new Set();
    const extra = new Map();
    const groupOf = new Map();
    groups.forEach((group, index) => {
      if (!Array.isArray(group) || group.length < 2) return;
      extra.set(group[0], group.length - 1);
      for (let i = 0; i < group.length; i++) {
        groupOf.set(group[i], index);
        if (i > 0) hidden.add(group[i]);
      }
    });
    lookups = { groups, hidden, extra, groupOf };
    derived.set(groups, lookups);
  }
  return lookups;
}

// Ids of the non-primary variants.
export async function hiddenJobIds(env) {
  return (await load(env)).hidden;
}

// " AND jobs.id NOT IN (…)" for the public listing queries (empty string when nothing is hidden).
// Ids are integers read from our own cache row — never request input.
export async function dupExclusionSql(env) {
  const ids = [...(await load(env)).hidden].filter(Number.isInteger).slice(0, MAX_HIDDEN_IN_SQL);
  return ids.length ? ` AND jobs.id NOT IN (${ids.join(',')})` : '';
}

// primary job id -> how many other variants it stands for.
export async function duplicateExtraCounts(env) {
  return (await load(env)).extra;
}

// Adds `also_locations` to the rows that are a group's primary (the card then reads "+N more").
export function withDuplicateLocationHint(rows, extraCounts) {
  if (!extraCounts || !extraCounts.size) return rows;
  return (rows || []).map(job => (extraCounts.has(job.id) ? { ...job, also_locations: extraCounts.get(job.id) } : job));
}

// For a job page: is this a hidden variant, and which other jobs are in its group (primary first).
export async function siblingInfo(env, jobId) {
  const { groups, hidden, groupOf } = await load(env);
  const id = Number(jobId);
  const index = groupOf.get(id);
  if (index === undefined) return { hidden: false, primary: null, siblingIds: [] };
  const group = groups[index];
  return { hidden: hidden.has(id), primary: group[0], siblingIds: group.filter(other => other !== id) };
}
