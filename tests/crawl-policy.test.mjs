// Crawl / indexing policy regression tests (v2.8.3).
// Pure unit tests plus one Worker-level check; none of them need a database.
import assert from 'node:assert/strict';

// The Worker module touches the Workers Cache API only at request time, but a stub keeps
// the import safe under plain Node.
globalThis.caches = globalThis.caches || { default: { async match() { return undefined; }, async put() {}, async delete() { return false; } } };

const { applyCrawlPolicy, QUERY_URL_ROBOTS } = await import('../src/app/crawl-policy.js');
const { robotsTxt, ROBOTS_RULES } = await import('../src/routes/assets.router.js');
const { renderFallbackErrorPage } = await import('../src/app/fallback-error.js');
const { normalizeEmploymentType } = await import('../src/lib/jobs/employment-type.js');
const { isKnownCountry } = await import('../src/lib/directory/country-flags.js');
const ashby = await import('../src/providers/ashby.js');
const worker = (await import('../src/index.js')).default;

let passed = 0;
const ok = (cond, name) => { assert.ok(cond, name); passed++; };

// ── crawl policy: query-string HTML is never indexable ──
const html = (init = {}) => new Response('<html></html>', { status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8', ...init } });
{
  const filtered = applyCrawlPolicy(new Request('https://jobforion.com/jobs?country=Canada&page=3'), html());
  ok(filtered.headers.get('X-Robots-Tag') === QUERY_URL_ROBOTS, 'filtered listing gets X-Robots-Tag noindex, follow');
  ok(await filtered.text() === '<html></html>', 'body survives the header rewrite');
  ok(filtered.status === 200, 'status survives the header rewrite');

  const clean = applyCrawlPolicy(new Request('https://jobforion.com/jobs'), html());
  ok(!clean.headers.get('X-Robots-Tag'), 'clean URL is left indexable');

  const json = applyCrawlPolicy(new Request('https://jobforion.com/api/jobs?page=1'), new Response('{}', { headers: { 'Content-Type': 'application/json' } }));
  ok(!json.headers.get('X-Robots-Tag'), 'non-HTML responses are untouched');

  const own = applyCrawlPolicy(new Request('https://jobforion.com/jobs?q=x'), html({ 'X-Robots-Tag': 'none' }));
  ok(own.headers.get('X-Robots-Tag') === 'none', 'a route-set directive is never overwritten');

  const post = applyCrawlPolicy(new Request('https://jobforion.com/jobs?q=x', { method: 'POST' }), html());
  ok(!post.headers.get('X-Robots-Tag'), 'only GET/HEAD are affected');

  const logo = applyCrawlPolicy(new Request('https://jobforion.com/logo/acme.png?domain=acme.com'), new Response('x', { headers: { 'Content-Type': 'image/png' } }));
  ok(!logo.headers.get('X-Robots-Tag'), 'logo images (which use a query string) are untouched');
}

// ── robots.txt ──
{
  const txt = robotsTxt();
  for (const rule of ['Disallow: /jobs?', 'Disallow: /remote-jobs?', 'Disallow: /companies/*?', 'Disallow: /countries/*?', 'Disallow: /skills/*?', 'Disallow: /categories/*?', 'Disallow: /job/*?', 'Disallow: /admin', 'Disallow: /search/']) ok(txt.includes(rule), `robots.txt contains "${rule}"`);
  ok(txt.includes('Sitemap: https://jobforion.com/sitemap.xml'), 'robots.txt points at the canonical sitemap index');
  ok(!ROBOTS_RULES.some(r => /^Disallow:\s*\/\*\?/.test(r)), 'no blanket "/*?" rule: /logo/<slug>.png?domain=... must stay crawlable');
  ok(!ROBOTS_RULES.some(r => /^Disallow:\s*\/logo/.test(r)), 'the logo proxy path is not disallowed');
  ok(ROBOTS_RULES.includes('Allow: /'), 'the site itself stays allowed');
}

// ── fallback error: a temporary failure is a 503 with Retry-After, never a bare 500 ──
{
  const res = renderFallbackErrorPage();
  ok(res.status === 503, 'fallback error page is 503');
  ok(res.headers.get('Retry-After') === '120', 'fallback error page tells crawlers when to retry');
  ok(res.headers.get('Cache-Control') === 'no-store', 'fallback error page is never cached');
  ok(/name="robots" content="noindex, nofollow"/.test(await res.text()), 'fallback error page is noindex');
}

// ── www twin of the canonical host redirects permanently (no D1 involved) ──
{
  const res = await worker.fetch(new Request('https://www.jobforion.com/jobs?page=2'), {}, { waitUntil() {} });
  ok(res.status === 301, 'www host answers 301');
  ok(res.headers.get('Location') === 'https://jobforion.com/jobs?page=2', 'www redirect keeps path and query on the canonical host');
}

// ── employment_type normalisation ──
{
  const cases = { FullTime: 'full_time', 'Full-Time': 'full_time', 'full time': 'full_time', PartTime: 'part_time', Intern: 'internship', Internship: 'internship', Contract: 'contract', Temporary: 'temporary', Volunteer: 'volunteer', '': '', 'Weird Type': 'weird_type' };
  for (const [input, expected] of Object.entries(cases)) ok(normalizeEmploymentType(input) === expected, `normalizeEmploymentType(${JSON.stringify(input)}) === ${JSON.stringify(expected)}`);
  ok(normalizeEmploymentType(null) === '' && normalizeEmploymentType(undefined) === '', 'null / undefined → empty string');

  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ jobs: [
    { title: 'A', jobUrl: 'https://jobs.ashbyhq.com/acme/1', employmentType: 'FullTime', id: '1' },
    { title: 'B', jobUrl: 'https://jobs.ashbyhq.com/acme/2', employmentType: 'PartTime', id: '2' },
  ] }), { headers: { 'Content-Type': 'application/json' } });
  try {
    const jobs = await ashby.fetchJobs({ apiKey: 'acme' });
    ok(jobs.length === 2 && jobs[0].employment_type === 'full_time' && jobs[1].employment_type === 'part_time', 'Ashby jobs carry the canonical employment_type the filters match on');
  } finally { globalThis.fetch = realFetch; }
}

// ── country gate used by the page robots meta and by sitemap-countries.xml ──
ok(isKnownCountry('Germany'), 'Germany is a known country');
ok(!isKnownCountry('Hybrid') && !isKnownCountry('Remote - TX') && !isKnownCountry('South San Francisco HQ'), 'location fragments are not countries');

console.log(`crawl-policy tests: ${passed} assertions passed`);
