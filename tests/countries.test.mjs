// Countries test suite (v2.9.0): one definition of "what country is this location", used by the
// directory, the country pages, the /api/jobs filter, the sitemap, the flags and the location labels.
// Pure unit tests + a fake D1 for the directory layer; no network, no real database.
import assert from 'node:assert/strict';

globalThis.caches = globalThis.caches || { default: { async match() { return undefined; }, async put() {}, async delete() { return false; } } };

const data = await import('../src/lib/directory/country-data.js');
const flags = await import('../src/lib/directory/country-flags.js');
const geo = await import('../src/lib/directory/geo-data.js');
const proxy = await import('../src/lib/directory/flag-proxy.js');
const entities = await import('../src/lib/directory/entities.js');

let passed = 0;
const ok = (cond, name) => { assert.ok(cond, name); passed++; };
const eq = (actual, expected, name) => { assert.deepStrictEqual(actual, expected, `${name}: got ${JSON.stringify(actual)}`); passed++; };

// ── the dataset itself ──
{
  const isoSet = new Set(data.COUNTRY_LIST.map(c => c.iso));
  const nameSet = new Set(data.COUNTRY_LIST.map(c => c.name));
  ok(data.COUNTRY_LIST.length >= 245, `ISO list is complete (${data.COUNTRY_LIST.length} entries)`);
  ok(isoSet.size === data.COUNTRY_LIST.length, 'every ISO code is unique');
  ok(nameSet.size === data.COUNTRY_LIST.length, 'every display name is unique');
  ok(data.COUNTRY_LIST.every(c => /^[A-Z]{2}$/.test(c.iso)), 'ISO codes are two upper-case letters');
  ok(data.COUNTRY_LIST.every(c => /^[\x20-\x7e]+$/.test(c.name)), 'display names are plain ASCII, so slugs stay clean');
  ok(['US', 'GB', 'DE', 'FR', 'IN', 'JP', 'BR', 'AU', 'CA', 'XK'].every(code => data.isValidIso(code)), 'major ISO codes present');
  eq(data.normalizeKey("Côte d'Ivoire"), 'cote divoire', 'normalizeKey strips diacritics and apostrophes');
  eq(data.normalizeKey('U.S.A.'), 'usa', 'normalizeKey drops dots');
  eq(data.normalizeKey('The Netherlands'), 'netherlands', 'normalizeKey drops a leading "the"');
}

// ── which country is this job in? ──
const iso = location => data.extractCountry(location)?.iso ?? null;
{
  const cases = {
    'Austin, TX': 'US', 'austin, tx': 'US', 'U.S.': 'US', 'U.S.A.': 'US', 'USA': 'US', 'United States of America': 'US',
    'Remote - TX': 'US', 'Remote, US': 'US', 'US-Chicago': 'US', 'San Francisco, CA, us': 'US', 'Atlanta, Georgia': 'US',
    'Canada - Hybrid - Ontario': 'CA', 'Toronto, ON': 'CA',
    'Berlin, Germany': 'DE', 'Berlin, DE': 'DE', 'Munich, de': 'DE', 'Bogota, CO': 'CO',
    'Paris, FR': 'FR', 'Mumbai, in': 'IN', 'Sydney, NSW': 'AU', 'London, England': 'GB', 'Remote, United Kingdom': 'GB',
    'Tbilisi, Georgia': 'GE', 'Timor-Leste': 'TL', "Abidjan, Côte d'Ivoire": 'CI',
    // cities written without any country
    'London': 'GB', 'Berlin': 'DE', 'Toronto': 'CA',
    // not countries
    'South San Francisco HQ': null, 'Hybrid': null, 'Remote': null, 'Worldwide': null, 'EMEA': null, '': null,
  };
  for (const [location, expected] of Object.entries(cases)) eq(iso(location), expected, `extractCountry(${JSON.stringify(location)})`);
  ok(data.extractCountry(null) === null && data.extractCountry(undefined) === null, 'null / undefined are not countries');
  eq(data.extractCountry('U.S.')?.name, 'United States', '"U.S." resolves to United States (it used to become a bogus /countries/us)');
  eq(data.matchSegment('Georgia').iso, 'US', 'the bare word "Georgia" is the US state');
  eq(data.lookupCountry('Georgia').iso, 'GE', 'but the country is still reachable by name');
  eq(data.lookupCountry('Deutschland').name, 'Germany', 'aliases resolve');
  ok(data.lookupCountry('Texas') === null, 'a state is never a country by name');
}

// ── consistent location labels ──
{
  const cases = {
    'Austin, TX': 'Austin, TX, United States',
    'San Francisco, CA, us': 'San Francisco, CA, United States',
    'london, uk': 'London, United Kingdom',
    'Berlin, Germany': 'Berlin, Germany',
    'Berlin, DE': 'Berlin, Germany',
    'Toronto, ON': 'Toronto, ON, Canada',
    'Remote': 'Remote',
    'Remote - US': 'Remote - US',
    'Remote, USA': 'Remote, United States',
    'New York, NY, United States': 'New York, NY, United States',
    'Berlin, Berlin, Germany': 'Berlin, Germany',
    '  Austin ,  TX ': 'Austin, TX, United States',
    '': '',
  };
  for (const [raw, expected] of Object.entries(cases)) eq(data.formatLocationDisplay(raw), expected, `formatLocationDisplay(${JSON.stringify(raw)})`);
  eq(data.formatLocationDisplay(null), '', 'null → empty');
  const once = data.formatLocationDisplay('Austin, TX');
  eq(data.formatLocationDisplay(once), once, 'formatting is idempotent');
}

// ── SQL matcher for the /jobs country filter and the live fallbacks ──
{
  const us = data.countryLocationSql(['United States']);
  ok(us.includes("location GLOB '*, TX'"), 'United States matches ", TX" case-sensitively');
  ok(us.includes("location LIKE '%, USA'") && us.includes("location LIKE '%, Texas'"), 'United States matches its aliases and state names');
  ok(!us.includes('?'), 'no bound parameters: D1 allows at most 100');
  const de = data.countryLocationSql(['Germany']);
  ok(de.includes("location GLOB '*, de'") && de.includes("location LIKE '%, Germany'"), 'Germany matches ", de" (not Delaware) and its name');
  ok(!de.includes("'%, DE'"), 'the ambiguous code is case-sensitive only');
  ok(data.countryLocationSql(['France']).includes("location LIKE '%, FR'"), 'an unambiguous ISO code matches either case');
  ok(!data.countryLocationSql(['Georgia']).includes("'%, Georgia'"), 'the country Georgia does not swallow the US state');
  eq(data.countryLocationSql("x'; DROP TABLE jobs; --"), '1 = 0', 'a hostile name produces no clause at all');
  ok(data.countryLocationSql("O'Brien Land").includes("O''Brien Land"), 'quotes are escaped');
  ok(data.countryLocationSql(['Narnia']).includes("location LIKE 'Narnia'"), 'an unknown name falls back to exact / trailing-segment match');
  eq(data.countryLocationSql([]), '1 = 0', 'no names → matches nothing');
}

// ── flags ──
{
  eq(data.isoToFlagEmoji('US'), '🇺🇸', 'ISO → flag emoji');
  eq(flags.countryFlag('Germany'), '🇩🇪', 'countryFlag by name');
  eq(flags.countryFlag('Remote'), '🌍', 'Remote is the globe, not a flag');
  eq(flags.countryIso('USA'), 'US', 'countryIso resolves aliases');
  eq(flags.flagPath('GB'), '/flags/gb.svg', 'flag image path');
  const html = flags.countryFlagHtml('Germany');
  ok(html.includes('src="/flags/de.svg"') && html.includes('width="24"') && html.includes('height="18"'), 'flag image is same-origin with 4:3 dimensions');
  ok(html.includes('alt=""') && html.includes('loading="lazy"') && html.includes('flag-emoji'), 'decorative, lazy, with an emoji fallback');
  ok(flags.countryFlagHtml('Hybrid').includes('flag-generic') && flags.countryFlagHtml('Hybrid').includes('<svg'), 'a non-country gets the Lucide globe, never a broken image');
  ok(flags.isKnownCountry('U.S.') && flags.isKnownCountry('Deutschland') && !flags.isKnownCountry('Hybrid') && !flags.isKnownCountry(''), 'isKnownCountry');
  ok(flags.US_STATE_CODES.has('TX') && flags.US_STATE_CODES.has('DC') && !flags.US_STATE_CODES.has('ZZ'), 'US_STATE_CODES still exported');
  ok(flags.COUNTRY_TO_ISO['germany'] === 'DE' && flags.COUNTRY_TO_ISO['uk'] === 'GB', 'COUNTRY_TO_ISO still exported');
}

// ── geo-data facade (old API, new engine) ──
{
  eq(geo.canonicalizeRegion('U.S.'), 'United States', 'canonicalizeRegion("U.S.")');
  eq(geo.canonicalizeRegion('TX'), 'United States', 'canonicalizeRegion(state code)');
  eq(geo.canonicalizeRegion('uk'), 'United Kingdom', 'canonicalizeRegion("uk")');
  eq(geo.canonicalizeRegion('England'), 'United Kingdom', 'canonicalizeRegion(UK nation)');
  eq(geo.canonicalizeRegion('Atlantis'), 'Atlantis', 'unknown text is returned unchanged');
  eq(geo.canonicalizeRegion(''), '', 'empty stays empty');
  eq(geo.COUNTRY_ALIASES.usa, 'United States', 'COUNTRY_ALIASES still exported');
  eq(geo.US_STATES.tx, 'Texas', 'US_STATES still exported');
}

// ── flag image route ──
{
  const ctx = { waitUntil() {} };
  const flag = async path => proxy.handleFlagProxyRoute(new URL(`https://jobforion.com${path}`), ctx);
  const realFetch = globalThis.fetch;
  const calls = [];
  const stub = (body, init = { status: 200 }) => { globalThis.fetch = async url => { calls.push(String(url)); return new Response(body, init); }; };
  const CLEAN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 3"><rect width="4" height="3" fill="#b22234"/></svg>';
  try {
    stub(CLEAN);
    for (const bad of ['/flags/zz.svg', '/flags/us.png', '/flags/usa.svg', '/flags/../etc.svg', '/flags/', '/flags/US.svg']) eq((await flag(bad)).status, 404, `${bad} is a 404`);
    eq(calls.length, 0, 'invalid flag URLs never reach the upstream');

    const good = await flag('/flags/us.svg');
    eq(good.status, 200, 'a valid flag is served');
    eq(good.headers.get('Content-Type'), 'image/svg+xml', 'as an SVG');
    ok(/immutable/.test(good.headers.get('Cache-Control')), 'and cached for a long time');
    eq(good.headers.get('X-Content-Type-Options'), 'nosniff', 'with nosniff');
    eq(calls, ['https://flagcdn.com/us.svg'], 'fetched from the fixed upstream host with a validated code');

    for (const evil of [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div/></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url(https://evil.example/x.css);</style></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect fill="url(https://evil.example/p)"/></svg>',
      '<html><body>not an svg</body></html>',
    ]) { stub(evil); eq((await flag('/flags/de.svg')).status, 404, `a hostile or non-SVG upstream body is refused: ${evil.slice(0, 40)}`); }
    stub('x'.repeat(70000)); eq((await flag('/flags/fr.svg')).status, 404, 'an oversized body is refused');
    stub('nope', { status: 500 }); eq((await flag('/flags/it.svg')).status, 404, 'an upstream failure degrades to a 404 (the page falls back to the emoji)');
    globalThis.fetch = async () => { throw new Error('network down'); };
    eq((await flag('/flags/es.svg')).status, 404, 'a network error degrades to a 404, never throws');
  } finally { globalThis.fetch = realFetch; }
}

// ── directory layer on a fake D1: counts and lists come from the same precomputed rows ──
{
  const cache = {
    'dir:countries': [{ name: 'United States', iso: 'US', count: 3 }, { name: 'Germany', iso: 'DE', count: 1 }],
    'dir:country_jobs': { 'United States': [30, 20, 10], 'Germany': [5] },
  };
  const statement = sql => {
    const run = (binds = []) => ({
      async first() { if (/FROM site_cache WHERE cache_key = \?/.test(sql)) { const key = binds[0]; return key in cache ? { value: JSON.stringify(cache[key]), updated_at: 'now' } : null; } return null; },
      async all() {
        if (/FROM jobs WHERE id IN/.test(sql)) return { results: binds.map(id => ({ id })) };
        return { results: [] };
      },
      async run() { return { meta: { changes: 0 } }; },
    });
    return { bind: (...binds) => run(binds), ...run([]) };
  };
  const env = { DB: { prepare: statement, async batch() { return []; } } };

  const countries = await entities.listCountries(env);
  eq(countries.map(c => [c.name, c.slug, c.count]), [['United States', 'united-states', 3], ['Germany', 'germany', 1]], 'listCountries reads the exact precomputed counts');
  eq((await entities.findCountryBySlug(env, 'united-states'))?.name, 'United States', 'findCountryBySlug: canonical slug');
  eq((await entities.findCountryBySlug(env, 'us'))?.name, 'United States', 'findCountryBySlug: the old /countries/us alias resolves to the canonical country');
  eq((await entities.findCountryBySlug(env, 'usa'))?.slug, 'united-states', 'findCountryBySlug: /countries/usa too');
  eq(await entities.findCountryBySlug(env, 'narnia'), null, 'findCountryBySlug: unknown slug is a 404');
  eq(await entities.countJobsByRegion(env, ['United States']), 3, 'the count on the page equals the count on the card');
  eq((await entities.jobsByRegion(env, ['United States'], { limit: 2, offset: 0 })).map(j => j.id), [30, 20], 'the first page lists the newest ids from the same precomputed list');
  eq((await entities.jobsByRegion(env, ['United States'], { limit: 2, offset: 2 })).map(j => j.id), [10], 'the second page continues the same list');
  eq((await entities.jobsByRegion(env, 'Germany')).map(j => j.id), [5], 'a single name (legacy call shape) works');
}

console.log(`countries tests: ${passed} assertions passed`);
