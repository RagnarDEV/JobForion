// src/lib/jobs/employment-type.js
// One canonical employment_type vocabulary for every job source.
//
// Output values are the ones the rest of the site already filters on (/jobs,
// /api/jobs, company pages) and that lib/seo/jsonld.js maps to the schema.org
// employmentType: full_time, part_time, contract, internship, temporary,
// volunteer. A value we do not recognise is kept (snake_cased) rather than
// dropped, so no information is lost.
//
// Why this exists: Ashby sends CamelCase values ("FullTime", "PartTime"). The
// old provider lower-cased them to "fulltime" / "parttime", which matched no
// filter and no JobPosting mapping, so those jobs were invisible to the
// employment-type filter and lost their structured-data employmentType.

const ALIASES = {
  fulltime: 'full_time',
  permanent: 'full_time',
  regular: 'full_time',
  parttime: 'part_time',
  contract: 'contract',
  contractor: 'contract',
  freelance: 'contract',
  fixedterm: 'contract',
  consultant: 'contract',
  intern: 'internship',
  internship: 'internship',
  apprenticeship: 'internship',
  temp: 'temporary',
  temporary: 'temporary',
  seasonal: 'temporary',
  volunteer: 'volunteer',
};

export function normalizeEmploymentType(raw) {
  const text = String(raw ?? '').trim();
  if (!text) return '';
  const key = text.toLowerCase().replace(/[^a-z]/g, '');
  if (ALIASES[key]) return ALIASES[key];
  return text.toLowerCase().replace(/[\s-]+/g, '_').slice(0, 40);
}
