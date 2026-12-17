// src/lib/seo/sitemap.js
// ════════════════════════════════════════════════════════════════
// Sitemap INDEX architecture — /sitemap.xml is now an index that lists
// child sitemap files (per Google's sitemap-index spec), rather than one
// giant file listing every URL directly. This replaces the old single-file
// approach, which silently capped job pages at a fixed LIMIT and was
// hiding the majority of the site's job listings from Google once job
// count grew past that cap.
//
// Structure:
//   /sitemap.xml              → the INDEX (lists every file below)
//   /sitemap-static.xml       → core pages, blog, categories (small, stable)
//   /sitemap-jobs-<n>.xml     → jobs, auto-chunked at JOBS_PER_SITEMAP each
//   /sitemap-companies.xml    → company directory pages
//   /sitemap-skills.xml       → skill directory pages
//   /sitemap-countries.xml    → country directory pages (real countries only)
//
// robots.txt and Google Search Console only ever need to reference the top
// level /sitemap.xml — Google follows the <sitemap> entries automatically.
// ════════════════════════════════════════════════════════════════

import { getSiteStats } from '../platform/site-cache.js';
import { cappedCount } from '../platform/job-window.js';
import { listCompanies, listSkills, listCountries, MIN_JOBS_FOR_INDEXING } from '../directory/entities.js';
import { isKnownCountry } from '../directory/country-flags.js';
import { hiddenJobIds } from '../jobs/duplicates.js';
import { getPages } from '../content/pages-cms.js';
import { getPosts } from '../content/blog-cms.js';
import { listPublicCompanies } from '../companies/companies.js';
import { PUBLIC_JOB_STATUS_SQL } from '../../config/constants.js';

// Google's sitemap protocol caps a single file at 50,000 URLs. 20,000 per
// job-chunk keeps meaningful headroom under that limit (a single chunk
// file could still absorb a burst of new jobs between cleanup runs without
// ever approaching the hard cap), while keeping each chunk's D1 query and
// XML payload comfortably small and fast to generate/cache.
export { JOBS_PER_SITEMAP } from '../../config/constants.js';
import { JOBS_PER_SITEMAP } from '../../config/constants.js';
import { dbDateYmd } from '../platform/db-date.js';

function xmlEscape(value) {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

function urlTag(loc, opts = {}) {
  return `<url><loc>${xmlEscape(loc)}</loc>${opts.changefreq ? `<changefreq>${xmlEscape(opts.changefreq)}</changefreq>` : ''}${opts.priority ? `<priority>${xmlEscape(opts.priority)}</priority>` : ''}${opts.lastmod ? `<lastmod>${xmlEscape(opts.lastmod)}</lastmod>` : ''}</url>`;
}

function urlsetXml(urls) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('')}
</urlset>`.trim();
}

export async function getJobCount(env) {
  try {
    const stats = await getSiteStats(env);
    if (stats) return Number(stats.totalActive || 0);
    // No precomputed stats yet: capped count (bounded read cost).
    return await cappedCount(env, 'jobs', PUBLIC_JOB_STATUS_SQL, [], 50000);
  } catch (e) { return 0; }
}

// ── /sitemap.xml — the INDEX ──────────────────────────────────────────────
// Lists every child sitemap file. Never lists page URLs directly — that's
// what makes this infinitely scalable: adding more jobs just adds more
// /sitemap-jobs-N.xml entries here, automatically, with zero code changes.
export async function buildSitemapIndexXml(env, base) {
  const jobCount = await getJobCount(env);
  const jobChunks = Math.max(1, Math.ceil(jobCount / JOBS_PER_SITEMAP));
  const today = new Date().toISOString().split('T')[0];

  const entries = [];
  const add = (loc) => entries.push(`<sitemap><loc>${xmlEscape(loc)}</loc><lastmod>${xmlEscape(today)}</lastmod></sitemap>`);

  add(`${base}/sitemap-static.xml`);
  for (let i = 1; i <= jobChunks; i++) add(`${base}/sitemap-jobs-${i}.xml`);
  add(`${base}/sitemap-companies.xml`);
  add(`${base}/sitemap-skills.xml`);
  add(`${base}/sitemap-countries.xml`);

  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join('')}
</sitemapindex>`.trim();
}

// ── /sitemap-static.xml — core pages, blog, and public content ──────
// `categoryOrder` is passed in from the live category configuration; all
// other URLs below are real routes owned by the current Worker.
export async function buildStaticSitemapXml(env, base, { categoryOrder = [] } = {}) {
  const urls = [];
  urls.push(urlTag(`${base}/`, { changefreq: 'daily', priority: '1.0' }));
  urls.push(urlTag(`${base}/blog`, { changefreq: 'weekly', priority: '0.8' }));
  urls.push(urlTag(`${base}/resources`, { changefreq: 'weekly', priority: '0.7' }));
  urls.push(urlTag(`${base}/about`, { changefreq: 'monthly', priority: '0.4' }));
  urls.push(urlTag(`${base}/how-it-works`, { changefreq: 'monthly', priority: '0.4' }));
  urls.push(urlTag(`${base}/contact`, { changefreq: 'yearly', priority: '0.3' }));
  urls.push(urlTag(`${base}/companies`, { changefreq: 'daily', priority: '0.7' }));
  urls.push(urlTag(`${base}/categories`, { changefreq: 'daily', priority: '0.7' }));
  urls.push(urlTag(`${base}/skills`, { changefreq: 'daily', priority: '0.6' }));
  urls.push(urlTag(`${base}/countries`, { changefreq: 'daily', priority: '0.6' }));
  try {
    const remoteCount = await getJobCount(env);
    if (remoteCount >= MIN_JOBS_FOR_INDEXING) urls.push(urlTag(`${base}/remote-jobs`, { changefreq: 'daily', priority: '0.7' }));
  } catch (e) {}
  for (const key of categoryOrder) urls.push(urlTag(`${base}/categories/${key}`, { changefreq: 'daily', priority: '0.65' }));

  // CMS pages (Privacy/Terms/Disclaimer + anything created at
  // /admin/pages) and blog posts (lib/content/blog-cms.js) are now D1-backed —
  // pulled live here instead of the old hardcoded STATIC_PAGES/
  // BLOG_POSTS arrays, so a brand-new page or article is picked up on
  // the very next sitemap rebuild with zero code changes.
  try {
    const pages = await getPages(env);
    for (const p of pages) urls.push(urlTag(`${base}/${p.slug}`, { changefreq: 'yearly', priority: '0.3', lastmod: (p.updated_at || p.created_at || '').slice(0, 10) || undefined }));
  } catch (e) {}
  try {
    const posts = await getPosts(env, { limit: 500 });
    for (const p of posts) urls.push(urlTag(`${base}/blog/${p.slug || p.id}`, { changefreq: 'monthly', priority: '0.7', lastmod: (p.updated_at || p.published_at || '').slice(0, 10) || undefined }));
  } catch (e) {}

  return urlsetXml(urls);
}

// ── /sitemap-jobs-:n.xml — one page of job URLs, newest-first ──────
// page is 1-indexed to match the URLs the index builder generates above.
export async function buildJobsSitemapXml(env, base, page) {
  const offset = Math.max(0, (page - 1)) * JOBS_PER_SITEMAP;
  const urls = [];
  try {
    // ROW-READ BUDGET: OFFSET pagination re-reads every skipped row (chunk N reads
    // N x JOBS_PER_SITEMAP rows). The refresh stores the id that starts each chunk,
    // so a chunk is a plain id-range read of exactly JOBS_PER_SITEMAP rows.
    const stats = await getSiteStats(env);
    const bound = stats?.sitemapBounds?.[Math.max(0, page - 1)];
    const { results } = bound
      ? await env.DB.prepare(`SELECT id, created_at FROM jobs WHERE ${PUBLIC_JOB_STATUS_SQL} AND id <= ? ORDER BY id DESC LIMIT ?`).bind(bound, JOBS_PER_SITEMAP).all()
      : await env.DB.prepare(`SELECT id, created_at FROM jobs WHERE ${PUBLIC_JOB_STATUS_SQL} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(JOBS_PER_SITEMAP, offset).all();
    // Location variants ("same role, one posting per state") are not submitted: only the primary of
    // each group is, which is the one page that stays indexable (see lib/jobs/duplicates.js).
    // Filtering here, not in SQL, keeps the id-range chunking above exact.
    const hidden = await hiddenJobIds(env);
    for (const j of results || []) {
      if (hidden.has(j.id)) continue;
      urls.push(urlTag(`${base}/job/${j.id}`, {
        changefreq: 'weekly', priority: '0.6',
        lastmod: dbDateYmd(j.created_at),
      }));
    }
  } catch (e) {}
  return urlsetXml(urls);
}

// ── /sitemap-companies.xml ──────────────────────────────────────────────────────────
// THIN CONTENT: companies with < MIN_JOBS_FOR_INDEXING jobs are excluded
// here entirely — their pages are also noindexed (see
// pages/seo-pages.js), so submitting them to Google would just spend
// crawl budget on URLs Google is going to leave unindexed anyway. This is
// what actually stops the "thousands of thin pages discovered at once"
// problem at the source, rather than only fixing it after the fact.
export async function buildCompaniesSitemapXml(env, base) {
  const urls = [];
  const realSlugs = new Set();
  try {
    // Real, account-owning companies (Stage 3) get first claim on their
    // slug — same rationale as pages/seo-pages.js's renderCompaniesIndex:
    // a real profile and a legacy text-directory entry can share the same
    // slugify()'d name, and the real profile is what actually renders at
    // that URL (see renderCompanyDetail), so only IT should be submitted
    // to Google for that slug.
    const realCompanies = await listPublicCompanies(env, { limit: 5000 });
    for (const c of realCompanies) {
      realSlugs.add(c.slug);
      if ((c.job_count || 0) < MIN_JOBS_FOR_INDEXING) continue;
      urls.push(urlTag(`${base}/companies/${c.slug}`, { changefreq: 'weekly', priority: c.verified ? '0.65' : '0.55', lastmod: (c.updated_at || '').slice(0, 10) || undefined }));
    }
  } catch (e) {}
  try {
    const companies = await listCompanies(env, { limit: 5000 });
    for (const c of companies) {
      if (realSlugs.has(c.slug)) continue;
      if (c.count < MIN_JOBS_FOR_INDEXING) continue;
      urls.push(urlTag(`${base}/companies/${c.slug}`, { changefreq: 'weekly', priority: '0.55' }));
    }
  } catch (e) {}
  return urlsetXml(urls);
}

// ── /sitemap-skills.xml ──────────────────────────────────────────────────────────────
export async function buildSkillsSitemapXml(env, base) {
  const urls = [];
  try {
    const skills = await listSkills(env, { limit: 3000 });
    for (const s of skills) {
      if (s.count < MIN_JOBS_FOR_INDEXING) continue;
      urls.push(urlTag(`${base}/skills/${s.slug}`, { changefreq: 'weekly', priority: '0.5' }));
    }
  } catch (e) {}
  return urlsetXml(urls);
}

// ── /sitemap-countries.xml ───────────────────────────────────────────────────────────
// Only REAL countries are submitted. The directory derives its entries from the
// free-text jobs.location column, so it also contains non-countries such as
// "Hybrid", "HQ" or "Remote - TX". Those pages are noindexed (pages/seo/countries.js)
// and must not be submitted either — submitting pages we noindex is a quality
// signal against the whole sitemap.
export async function buildCountriesSitemapXml(env, base) {
  const urls = [];
  try {
    const countries = await listCountries(env, { limit: 1000 });
    for (const c of countries) {
      if (c.count < MIN_JOBS_FOR_INDEXING) continue;
      if (!isKnownCountry(c.name)) continue;
      urls.push(urlTag(`${base}/countries/${c.slug}`, { changefreq: 'weekly', priority: '0.5' }));
    }
  } catch (e) {}
  return urlsetXml(urls);
}
