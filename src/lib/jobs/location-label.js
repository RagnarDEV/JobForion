// src/lib/jobs/location-label.js
// Short form of a location label for tight spaces (job cards): the long trailing country names are
// what overflowed the card ("Massachusetts, United Stat…"), so they are abbreviated. Pure function.
const SHORT = [
  [/, United States$/, ', US'],
  [/, United Kingdom$/, ', UK'],
  [/, United Arab Emirates$/, ', UAE'],
];

export function compactLocationLabel(label) {
  let value = String(label ?? '');
  for (const [pattern, replacement] of SHORT) value = value.replace(pattern, replacement);
  return value;
}
