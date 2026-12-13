// src/lib/directory/country-data.js
// ════════════════════════════════════════════════════════════════
// THE single source of truth for countries on JobForion.
//
// `jobs.location` is free text written by nine different job-board APIs
// ("Austin, TX", "San Francisco, CA, us", "Remote - TX", "U.S.", "Canada - Hybrid
// - Ontario", "Berlin"). Every place that shows, groups, filters or flags a
// country must agree on what a location string MEANS, so all of that logic lives
// here, as pure functions with no I/O:
//
//   extractCountry(location)        -> { iso, name } | null   (which country is this job in?)
//   matchSegment(segment, opts)     -> { iso, name, via } | null (what is this one fragment?)
//   lookupCountry(nameOrAlias)      -> { iso, name } | null
//   formatLocationDisplay(raw)      -> a clean, consistent label ("Austin, TX, United States")
//   countryLocationSql(names)       -> a SQL condition matching every raw spelling of a country
//
// Data: the full ISO 3166-1 list (ASCII display names, so slugs stay clean) plus
// the common aliases and the subdivisions (US states, Canadian provinces,
// Australian states, UK nations) that job boards write instead of a country.
// ════════════════════════════════════════════════════════════════

// Lower-cases, strips diacritics / dots / apostrophes, turns hyphens and slashes into
// spaces, "&" into "and" and drops a leading "the". "U.S.A." -> "usa",
// "Côte d'Ivoire" -> "cote divoire", "Timor-Leste" -> "timor leste".
export function normalizeKey(value) {
  return String(value ?? '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`.]/g, '')
    .replace(/[-–—_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^the /, '');
}

// ISO 3166-1 alpha-2 | display name | aliases (";"-separated)
const COUNTRY_TABLE = `
AD|Andorra
AE|United Arab Emirates|UAE;U.A.E.
AF|Afghanistan
AG|Antigua and Barbuda|Antigua & Barbuda
AI|Anguilla
AL|Albania
AM|Armenia
AO|Angola
AQ|Antarctica
AR|Argentina
AS|American Samoa
AT|Austria|Osterreich
AU|Australia
AW|Aruba
AX|Aland Islands|Åland Islands
AZ|Azerbaijan
BA|Bosnia and Herzegovina|Bosnia;Bosnia & Herzegovina
BB|Barbados
BD|Bangladesh
BE|Belgium|Belgie;Belgique
BF|Burkina Faso
BG|Bulgaria
BH|Bahrain
BI|Burundi
BJ|Benin
BL|Saint Barthelemy
BM|Bermuda
BN|Brunei|Brunei Darussalam
BO|Bolivia|Plurinational State of Bolivia
BQ|Caribbean Netherlands
BR|Brazil|Brasil
BS|Bahamas|The Bahamas
BT|Bhutan
BV|Bouvet Island
BW|Botswana
BY|Belarus
BZ|Belize
CA|Canada
CC|Cocos Islands
CD|Democratic Republic of the Congo|DR Congo;DRC;Congo-Kinshasa;Democratic Republic of Congo;Congo (DRC)
CF|Central African Republic
CG|Republic of the Congo|Congo;Congo-Brazzaville;Republic of Congo
CH|Switzerland|Schweiz;Suisse;Svizzera
CI|Ivory Coast|Cote d'Ivoire;Côte d'Ivoire
CK|Cook Islands
CL|Chile
CM|Cameroon
CN|China|PRC;Mainland China;People's Republic of China
CO|Colombia
CR|Costa Rica
CU|Cuba
CV|Cape Verde|Cabo Verde
CW|Curacao|Curaçao
CX|Christmas Island
CY|Cyprus
CZ|Czech Republic|Czechia
DE|Germany|Deutschland
DJ|Djibouti
DK|Denmark|Danmark
DM|Dominica
DO|Dominican Republic
DZ|Algeria
EC|Ecuador
EE|Estonia
EG|Egypt
EH|Western Sahara
ER|Eritrea
ES|Spain|Espana;España
ET|Ethiopia
FI|Finland|Suomi
FJ|Fiji
FK|Falkland Islands
FM|Micronesia|Federated States of Micronesia
FO|Faroe Islands
FR|France
GA|Gabon
GB|United Kingdom|UK;U.K.;Great Britain;Britain;United Kingdom of Great Britain and Northern Ireland
GD|Grenada
GE|Georgia|Republic of Georgia
GF|French Guiana
GG|Guernsey
GH|Ghana
GI|Gibraltar
GL|Greenland
GM|Gambia|The Gambia
GN|Guinea
GP|Guadeloupe
GQ|Equatorial Guinea
GR|Greece
GS|South Georgia and the South Sandwich Islands
GT|Guatemala
GU|Guam
GW|Guinea-Bissau
GY|Guyana
HK|Hong Kong|Hong Kong SAR
HM|Heard Island and McDonald Islands
HN|Honduras
HR|Croatia
HT|Haiti
HU|Hungary
ID|Indonesia
IE|Ireland|Republic of Ireland
IL|Israel
IM|Isle of Man
IN|India
IO|British Indian Ocean Territory
IQ|Iraq
IR|Iran|Islamic Republic of Iran
IS|Iceland
IT|Italy|Italia
JE|Jersey
JM|Jamaica
JO|Jordan
JP|Japan
KE|Kenya
KG|Kyrgyzstan
KH|Cambodia
KI|Kiribati
KM|Comoros
KN|Saint Kitts and Nevis|St Kitts and Nevis
KP|North Korea
KR|South Korea|Korea;Republic of Korea;Korea (South)
KW|Kuwait
KY|Cayman Islands
KZ|Kazakhstan
LA|Laos|Lao PDR
LB|Lebanon
LC|Saint Lucia|St Lucia
LI|Liechtenstein
LK|Sri Lanka
LR|Liberia
LS|Lesotho
LT|Lithuania
LU|Luxembourg
LV|Latvia
LY|Libya
MA|Morocco
MC|Monaco
MD|Moldova|Republic of Moldova
ME|Montenegro
MF|Saint Martin
MG|Madagascar
MH|Marshall Islands
MK|North Macedonia|Macedonia;Republic of North Macedonia
ML|Mali
MM|Myanmar|Burma
MN|Mongolia
MO|Macau|Macao;Macau SAR
MP|Northern Mariana Islands
MQ|Martinique
MR|Mauritania
MS|Montserrat
MT|Malta
MU|Mauritius
MV|Maldives
MW|Malawi
MX|Mexico|México
MY|Malaysia
MZ|Mozambique
NA|Namibia
NC|New Caledonia
NE|Niger
NF|Norfolk Island
NG|Nigeria
NI|Nicaragua
NL|Netherlands|The Netherlands;Holland;Nederland
NO|Norway|Norge
NP|Nepal
NR|Nauru
NU|Niue
NZ|New Zealand
OM|Oman
PA|Panama
PE|Peru
PF|French Polynesia
PG|Papua New Guinea
PH|Philippines|The Philippines
PK|Pakistan
PL|Poland|Polska
PM|Saint Pierre and Miquelon
PN|Pitcairn Islands
PR|Puerto Rico
PS|Palestine|Palestinian Territories;State of Palestine;West Bank;Gaza
PT|Portugal
PW|Palau
PY|Paraguay
QA|Qatar
RE|Reunion|Réunion
RO|Romania
RS|Serbia
RU|Russia|Russian Federation
RW|Rwanda
SA|Saudi Arabia|KSA
SB|Solomon Islands
SC|Seychelles
SD|Sudan
SE|Sweden|Sverige
SG|Singapore
SH|Saint Helena
SI|Slovenia
SJ|Svalbard and Jan Mayen
SK|Slovakia|Slovak Republic
SL|Sierra Leone
SM|San Marino
SN|Senegal
SO|Somalia
SR|Suriname
SS|South Sudan
ST|Sao Tome and Principe|Sao Tome & Principe
SV|El Salvador
SX|Sint Maarten
SY|Syria|Syrian Arab Republic
SZ|Eswatini|Swaziland
TC|Turks and Caicos Islands
TD|Chad
TF|French Southern Territories
TG|Togo
TH|Thailand
TJ|Tajikistan
TK|Tokelau
TL|Timor-Leste|East Timor
TM|Turkmenistan
TN|Tunisia
TO|Tonga
TR|Turkey|Türkiye;Turkiye
TT|Trinidad and Tobago|Trinidad;Trinidad & Tobago
TV|Tuvalu
TW|Taiwan|Republic of China
TZ|Tanzania|United Republic of Tanzania
UA|Ukraine
UG|Uganda
UM|United States Minor Outlying Islands
US|United States|USA;U.S.;U.S.A.;United States of America
UY|Uruguay
UZ|Uzbekistan
VA|Vatican City|Holy See
VC|Saint Vincent and the Grenadines|St Vincent and the Grenadines
VE|Venezuela|Bolivarian Republic of Venezuela
VG|British Virgin Islands
VI|US Virgin Islands|U.S. Virgin Islands
VN|Vietnam|Viet Nam
VU|Vanuatu
WF|Wallis and Futuna
WS|Samoa
XK|Kosovo
YE|Yemen
YT|Mayotte
ZA|South Africa
ZM|Zambia
ZW|Zimbabwe
`;

export const COUNTRY_LIST = [];
const COUNTRY_BY_ISO = new Map();
const NAME_INDEX = new Map(); // normalized name / alias -> ISO
for (const line of COUNTRY_TABLE.split('\n')) {
  const text = line.trim();
  if (!text) continue;
  const [iso, name, aliasText = ''] = text.split('|');
  const entry = { iso, name, aliases: aliasText ? aliasText.split(';').map(alias => alias.trim()).filter(Boolean) : [] };
  COUNTRY_LIST.push(entry);
  COUNTRY_BY_ISO.set(iso, entry);
  for (const label of [name, ...entry.aliases]) {
    const key = normalizeKey(label);
    if (key && !NAME_INDEX.has(key)) NAME_INDEX.set(key, iso);
  }
}

// ── Subdivisions job boards write INSTEAD of a country ───────────────────────────────────────────────────
// US state code (lower-case) -> full name. Shape kept from the original geo-data.js.
export const US_STATES = {
  al: 'Alabama', ak: 'Alaska', az: 'Arizona', ar: 'Arkansas', ca: 'California',
  co: 'Colorado', ct: 'Connecticut', de: 'Delaware', fl: 'Florida', ga: 'Georgia',
  hi: 'Hawaii', id: 'Idaho', il: 'Illinois', in: 'Indiana', ia: 'Iowa',
  ks: 'Kansas', ky: 'Kentucky', la: 'Louisiana', me: 'Maine', md: 'Maryland',
  ma: 'Massachusetts', mi: 'Michigan', mn: 'Minnesota', ms: 'Mississippi', mo: 'Missouri',
  mt: 'Montana', ne: 'Nebraska', nv: 'Nevada', nh: 'New Hampshire', nj: 'New Jersey',
  nm: 'New Mexico', ny: 'New York', nc: 'North Carolina', nd: 'North Dakota', oh: 'Ohio',
  ok: 'Oklahoma', or: 'Oregon', pa: 'Pennsylvania', ri: 'Rhode Island', sc: 'South Carolina',
  sd: 'South Dakota', tn: 'Tennessee', tx: 'Texas', ut: 'Utah', vt: 'Vermont',
  va: 'Virginia', wa: 'Washington', wv: 'West Virginia', wi: 'Wisconsin', wy: 'Wyoming',
  dc: 'District of Columbia',
};
const US_STATE_CODES = new Set(Object.keys(US_STATES).map(code => code.toUpperCase()));
const US_STATE_NAME_KEYS = new Set(Object.values(US_STATES).map(normalizeKey));

// Canadian provinces. NL / PE / SK are deliberately NOT usable as bare codes: they are
// ISO codes of the Netherlands / Peru / Slovakia, which job boards write far more often.
const CA_PROVINCE_NAMES = ['Ontario', 'British Columbia', 'Quebec', 'Alberta', 'Manitoba', 'New Brunswick', 'Newfoundland and Labrador', 'Nova Scotia', 'Prince Edward Island', 'Saskatchewan', 'Northwest Territories', 'Nunavut', 'Yukon'];
const CA_NAME_KEYS = new Set(CA_PROVINCE_NAMES.map(normalizeKey));
const CA_CODES_USABLE = new Set(['ON', 'BC', 'QC', 'AB', 'MB', 'NB', 'NS', 'NU', 'YT']);

// Australian states ("Victoria" omitted: it is far more often a city; "WA"/"SA"/"NT" omitted: ambiguous).
const AU_STATE_NAMES = ['New South Wales', 'Queensland', 'South Australia', 'Western Australia', 'Tasmania', 'Australian Capital Territory', 'Northern Territory'];
const AU_CODES = ['NSW', 'QLD', 'TAS', 'ACT', 'VIC'];
const AU_KEYS = new Set([...AU_STATE_NAMES.map(normalizeKey), ...AU_CODES.map(code => code.toLowerCase())]);

const UK_NATION_NAMES = ['England', 'Scotland', 'Wales', 'Northern Ireland'];
const UK_NATION_KEYS = new Set(UK_NATION_NAMES.map(normalizeKey));

// Cities written WITHOUT any country or state ("London", "Berlin"). Only well-known
// tech hubs whose name points overwhelmingly to one country.
const CITY_TABLE = `
US: new york, new york city, nyc, san francisco, san jose, los angeles, seattle, austin, boston, chicago, denver, atlanta, dallas, houston, miami, portland, san diego, philadelphia, phoenix, washington dc, minneapolis, pittsburgh, raleigh, salt lake city, nashville, brooklyn, palo alto, mountain view, sunnyvale, menlo park, redwood city, cupertino, santa clara, oakland, boulder, detroit, orlando, tampa, charlotte, columbus, indianapolis, kansas city, st louis, sacramento, las vegas, baltimore
CA: toronto, vancouver, montreal, ottawa, calgary, edmonton, waterloo, winnipeg, halifax, quebec city, mississauga
GB: london, manchester, edinburgh, glasgow, bristol, leeds, cardiff, belfast, liverpool, nottingham, sheffield
DE: berlin, munich, hamburg, frankfurt, cologne, stuttgart, dusseldorf, leipzig
FR: paris, lyon, marseille, toulouse, nantes, bordeaux, lille
NL: amsterdam, rotterdam, utrecht, eindhoven, the hague
ES: madrid, barcelona, seville, malaga, bilbao
PT: lisbon, porto
IT: milan, rome, turin, florence, bologna
CH: zurich, geneva, basel, lausanne, bern
AT: vienna
BE: brussels, antwerp
IE: dublin, cork, galway
SE: stockholm, gothenburg, malmo
NO: oslo, bergen
DK: copenhagen, aarhus
FI: helsinki, tampere
PL: warsaw, krakow, wroclaw, gdansk, poznan
CZ: prague, brno
HU: budapest
RO: bucharest, cluj napoca, cluj
GR: athens, thessaloniki
BG: sofia
HR: zagreb
RS: belgrade
UA: kyiv, kiev, lviv, kharkiv
EE: tallinn
LV: riga
LT: vilnius
TR: istanbul, ankara
IL: tel aviv, jerusalem, haifa
AE: dubai, abu dhabi
SA: riyadh, jeddah
QA: doha
EG: cairo
NG: lagos, abuja
KE: nairobi
ZA: cape town, johannesburg, pretoria, durban
GH: accra
MA: casablanca
IN: bangalore, bengaluru, mumbai, delhi, new delhi, hyderabad, pune, chennai, gurgaon, gurugram, noida, kolkata, ahmedabad
PK: karachi, lahore, islamabad
BD: dhaka
LK: colombo
MY: kuala lumpur
TH: bangkok
VN: hanoi, ho chi minh city, saigon
ID: jakarta
PH: manila, cebu
JP: tokyo, osaka, kyoto
KR: seoul, busan
CN: beijing, shanghai, shenzhen, guangzhou, hangzhou
TW: taipei
AU: sydney, melbourne, brisbane, perth, canberra, adelaide
NZ: auckland, wellington, christchurch
BR: sao paulo, rio de janeiro, brasilia, curitiba
AR: buenos aires
CL: santiago
CO: bogota, medellin
PE: lima
MX: mexico city, guadalajara, monterrey
UY: montevideo
GE: tbilisi, batumi, kutaisi
`;
const CITY_INDEX = new Map();
for (const line of CITY_TABLE.split('\n')) {
  const text = line.trim();
  if (!text) continue;
  const [iso, list] = text.split(':');
  for (const city of list.split(',')) {
    const key = normalizeKey(city);
    if (key && !CITY_INDEX.has(key)) CITY_INDEX.set(key, iso.trim());
  }
}
// Cities that settle an ambiguous neighbouring word ("Tbilisi, Georgia" is the country).
const DISAMBIGUATING_CITIES = new Set(['tbilisi', 'batumi', 'kutaisi']);

// ── Lookups ────────────────────────────────────────────────────────────────────────────────────
function hit(iso, via) {
  const entry = COUNTRY_BY_ISO.get(iso);
  return entry ? { iso, name: entry.name, via } : null;
}

export function isValidIso(iso) {
  return COUNTRY_BY_ISO.has(String(iso || '').toUpperCase());
}

export function countryNameForIso(iso) {
  return COUNTRY_BY_ISO.get(String(iso || '').toUpperCase())?.name || '';
}

// A country by its display name or any alias ("USA", "u.s.", "Deutschland"). Never
// matches subdivisions.
export function lookupCountry(nameOrAlias) {
  const key = normalizeKey(nameOrAlias);
  if (!key) return null;
  const iso = NAME_INDEX.get(key);
  return iso ? { iso, name: COUNTRY_BY_ISO.get(iso).name } : null;
}

// What is this ONE fragment of a location string?
//   via 'country'     -> a country name or alias ("Germany", "UK")
//   via 'iso'         -> a two-letter ISO code ("FR", or "us" when lowerIso)
//   via 'subdivision' -> a US state / Canadian province / Australian state
//   via 'subnational' -> England / Scotland / Wales / Northern Ireland
// Two-letter codes follow one rule: an UPPER-case code is a US state first ("TX", "CA",
// "DE" = Delaware), then a Canadian province, then an ISO country. A lower-case code is an
// ISO country (SmartRecruiters sends "us", "gb", "de") — but only when `lowerIso` is set,
// which the caller does for the LAST fragment of a mixed-case location.
export function matchSegment(segment, { lowerIso = false } = {}) {
  const seg = String(segment ?? '').trim();
  if (!seg || seg.length > 80) return null;
  const compact = seg.replace(/[.\s]/g, '');
  if (/^[A-Za-z]{2}$/.test(compact)) {
    const up = compact.toUpperCase();
    if (compact === compact.toLowerCase() && lowerIso) {
      if (COUNTRY_BY_ISO.has(up)) return hit(up, 'iso');
    } else {
      if (US_STATE_CODES.has(up)) return hit('US', 'subdivision');
      if (CA_CODES_USABLE.has(up)) return hit('CA', 'subdivision');
      if (COUNTRY_BY_ISO.has(up)) return hit(up, 'iso');
    }
  }
  const key = normalizeKey(seg);
  if (!key) return null;
  if (US_STATE_NAME_KEYS.has(key)) return hit('US', 'subdivision');
  if (CA_NAME_KEYS.has(key)) return hit('CA', 'subdivision');
  if (AU_KEYS.has(key)) return hit('AU', 'subdivision');
  if (UK_NATION_KEYS.has(key)) return hit('GB', 'subnational');
  const iso = NAME_INDEX.get(key);
  return iso ? hit(iso, 'country') : null;
}

// "Berlin, DE": DE is also Delaware, but when the city belongs to the country whose ISO code
// the fragment IS, the city wins ("Bogota, CO" is Colombia). "London, ON" stays Ontario.
function reconcileWithCity(match, fragment, parts) {
  if (!match || match.via !== 'subdivision' || parts.length < 2) return match;
  const code = String(fragment).replace(/[.\s]/g, '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return match;
  const cityIso = CITY_INDEX.get(normalizeKey(parts[0]));
  return cityIso && cityIso === code && COUNTRY_BY_ISO.has(cityIso) ? hit(cityIso, 'iso') : match;
}

// ── Which country is this job in? ────────────────────────────────────────────────────────────────
// Words that describe HOW the job is worked, not WHERE.
const NOISE_RE = /\b(?:remote|hybrid|on-?site|in-?office|hq|headquarters?|offices?|based|only|nationwide|anywhere|flexible|wfh)\b/gi;
const EDGE_PUNCT_RE = /^[\s\-–—|/;:()]+|[\s\-–—|/;:()]+$/g;

function cleanSegment(text) {
  return String(text).replace(NOISE_RE, ' ').replace(/\(\s*\)/g, ' ').replace(EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
}
function splitPieces(text) {
  return String(text).split(/[-–—|/;()]/).map(piece => piece.trim()).filter(Boolean);
}

function computeCountry(raw) {
  const parts = raw.split(',').map(part => part.trim()).filter(Boolean);
  if (!parts.length) return null;
  const lowerIsoAllowed = /[A-Z]/.test(raw);

  for (const part of parts) {
    if (DISAMBIGUATING_CITIES.has(normalizeKey(part))) return hit(CITY_INDEX.get(normalizeKey(part)), 'country');
  }

  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i];
    const isLast = i === parts.length - 1;
    const candidates = [part];
    const cleaned = cleanSegment(part);
    if (cleaned && cleaned !== part) candidates.push(cleaned);
    for (const candidate of candidates) {
      const match = matchSegment(candidate, { lowerIso: lowerIsoAllowed && isLast });
      if (match) return reconcileWithCity(match, candidate, parts);
    }
    const pieces = splitPieces(part);
    if (pieces.length > 1) {
      for (let j = pieces.length - 1; j >= 0; j--) {
        const piece = cleanSegment(pieces[j]);
        if (!piece) continue;
        const match = matchSegment(piece, { lowerIso: false });
        if (match) return match;
      }
    }
  }

  for (const part of [...parts, raw]) {
    const key = normalizeKey(cleanSegment(part) || part);
    const iso = CITY_INDEX.get(key);
    if (iso) return hit(iso, 'country');
  }
  return null;
}

const EXTRACT_CACHE = new Map();

// The country a job location belongs to, or null when the text names no country ("Hybrid",
// "Remote", "EMEA", an unknown city). Memoised: the same raw strings repeat thousands of times.
export function extractCountry(location) {
  const raw = String(location ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  if (EXTRACT_CACHE.has(raw)) return EXTRACT_CACHE.get(raw);
  const match = computeCountry(raw);
  const result = match ? { iso: match.iso, name: match.name } : null;
  if (EXTRACT_CACHE.size > 20000) EXTRACT_CACHE.clear();
  EXTRACT_CACHE.set(raw, result);
  return result;
}

// ── Display formatting ──────────────────────────────────────────────────────────────────────────
const LOWER_WORDS = new Set(['de', 'da', 'do', 'di', 'du', 'la', 'le', 'el', 'of', 'the', 'and', 'van', 'von', 'der', 'den']);
function titleCase(text) {
  return text.split(' ').map((word, index) => {
    if (!word) return word;
    if (index > 0 && LOWER_WORDS.has(word)) return word;
    if (word.length <= 2) return word.toUpperCase();
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}

// A consistent label for a raw location string. Deliberately conservative: it only (1)
// collapses whitespace and repeated fragments, (2) spells the trailing country out in full
// ("us" / "USA" / "uk" -> "United States" / "United Kingdom"), (3) appends the country when the
// text ends in a state or province ("Austin, TX" -> "Austin, TX, United States") and (4)
// title-cases text that arrived all lower-case. Anything it does not understand is returned
// untouched, and a leading "Remote" is always preserved.
export function formatLocationDisplay(raw) {
  const original = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!original) return '';
  const hasUpper = /[A-Z]/.test(original);
  let parts = original.split(',').map(part => part.trim()).filter(Boolean);
  parts = parts.filter((part, index) => index === 0 || part.toLowerCase() !== parts[index - 1].toLowerCase());
  if (!parts.length) return '';

  const lastIndex = parts.length - 1;
  const match = reconcileWithCity(matchSegment(parts[lastIndex], { lowerIso: hasUpper }), parts[lastIndex], parts);
  if (match) {
    if (match.via === 'country' || match.via === 'iso') parts[lastIndex] = match.name;
    else if (parts[lastIndex].toLowerCase() !== match.name.toLowerCase()) parts.push(match.name);
  }
  if (!hasUpper) parts = parts.map((part, index) => (index === parts.length - 1 && match ? part : titleCase(part)));
  return parts.join(', ');
}

// ── Flags ───────────────────────────────────────────────────────────────────────────────────────
export function isoToFlagEmoji(iso) {
  const code = String(iso || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return String.fromCodePoint(...[...code].map(char => 127397 + char.charCodeAt(0)));
}

// ── SQL: every raw spelling of a country ────────────────────────────────────────────────────
const SQL_SAFE = /^[\p{L}\p{N} .'&()\-]+$/u;
function sqlLiteral(token) {
  const text = String(token ?? '').trim();
  if (!text || text.length > 80 || !SQL_SAFE.test(text)) return '';
  return text.replace(/'/g, "''");
}

// Two-letter codes shared between an ISO country and a state/province: matched case-SENSITIVELY
// (GLOB) so "Berlin, de" is Germany while "Dover, DE" stays Delaware.
const AMBIGUOUS_ISO2 = new Set([...US_STATE_CODES, ...CA_CODES_USABLE]);

// A SQL condition on `location` that is true for every job whose location ends with (or
// equals) any spelling of the given countries — the country name, its aliases, its ISO code
// and the states/provinces that imply it. Tokens come from this file's static tables
// (validated + quote-escaped), never from a request, so it is safe to inline: no bound
// parameters are used, which keeps D1's 100-parameter ceiling out of the picture even for the
// United States (about 160 spellings). Names this file does not know fall back to the old
// exact / trailing-segment match. Wrap the result in parentheses when AND-ing it.
export function countryLocationSql(names) {
  const list = (Array.isArray(names) ? names : [names]).map(name => String(name ?? '').trim()).filter(Boolean);
  if (!list.length) return '1 = 0';
  const clauses = [];
  const seen = new Set();
  const push = (key, clause) => { if (!seen.has(key)) { seen.add(key); clauses.push(clause); } };
  const addLike = token => {
    const literal = sqlLiteral(token);
    if (literal) push(`L:${literal.toLowerCase()}`, `(location LIKE '${literal}' OR location LIKE '%, ${literal}')`);
  };
  const addGlob = token => {
    const literal = sqlLiteral(token);
    if (literal) push(`G:${literal}`, `location GLOB '*, ${literal}'`);
  };

  for (const name of list) {
    const country = lookupCountry(name);
    if (!country) { addLike(name); continue; }
    const entry = COUNTRY_BY_ISO.get(country.iso);
    for (const label of [entry.name, ...entry.aliases]) {
      // "Georgia" the country must not swallow Georgia the US state.
      if (entry.iso !== 'US' && US_STATE_NAME_KEYS.has(normalizeKey(label))) continue;
      addLike(label);
    }
    if (AMBIGUOUS_ISO2.has(entry.iso)) addGlob(entry.iso.toLowerCase());
    else addLike(entry.iso);
    if (entry.iso === 'US') {
      for (const code of US_STATE_CODES) addGlob(code);
      for (const state of Object.values(US_STATES)) addLike(state);
    } else if (entry.iso === 'CA') {
      for (const code of CA_CODES_USABLE) addGlob(code);
      for (const province of CA_PROVINCE_NAMES) addLike(province);
    } else if (entry.iso === 'AU') {
      for (const code of AU_CODES) addGlob(code);
      for (const state of AU_STATE_NAMES) addLike(state);
    } else if (entry.iso === 'GB') {
      for (const nation of UK_NATION_NAMES) addLike(nation);
    }
  }
  return clauses.length ? clauses.join(' OR ') : '1 = 0';
}
