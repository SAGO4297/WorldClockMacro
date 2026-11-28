/**
 * locations.js
 * ------------
 * The list of places a user can pick from in the macro's configuration panel,
 * plus helpers to turn a stored config value back into a "location" object.
 *
 * Why a curated list?
 *   Time zones are identified by IANA names such as "Asia/Kolkata". Those are
 *   precise but not friendly ("Where is Mumbai?"). So we offer a hand-picked
 *   list of well-known cities first, each mapped to its IANA zone, and then
 *   append every other IANA zone the browser knows about as a fallback so no
 *   location is ever impossible to choose.
 *
 * How values are stored:
 *   Confluence saves whatever the Select option's `value` is into the macro
 *   config. We prefix values so we can tell the two kinds apart later:
 *     - "city:<id>"  -> one of the curated cities below
 *     - "tz:<IANA>"  -> a raw IANA time zone from the fallback list
 *   Using an id (instead of the time zone itself) for curated cities lets two
 *   cities share a zone (e.g. Mumbai and New Delhi are both Asia/Kolkata)
 *   without producing duplicate Select values.
 */

// Curated cities. `id` must be unique and must never change once released,
// because it is what gets saved in existing macros on pages.
export const CITIES = [
  { id: 'utc', name: 'UTC', country: 'Coordinated Universal Time', timeZone: 'UTC' },

  // Americas
  { id: 'honolulu', name: 'Honolulu', country: 'United States', timeZone: 'Pacific/Honolulu' },
  { id: 'anchorage', name: 'Anchorage', country: 'United States', timeZone: 'America/Anchorage' },
  { id: 'los-angeles', name: 'Los Angeles', country: 'United States', timeZone: 'America/Los_Angeles' },
  { id: 'san-francisco', name: 'San Francisco', country: 'United States', timeZone: 'America/Los_Angeles' },
  { id: 'vancouver', name: 'Vancouver', country: 'Canada', timeZone: 'America/Vancouver' },
  { id: 'denver', name: 'Denver', country: 'United States', timeZone: 'America/Denver' },
  { id: 'phoenix', name: 'Phoenix', country: 'United States', timeZone: 'America/Phoenix' },
  { id: 'chicago', name: 'Chicago', country: 'United States', timeZone: 'America/Chicago' },
  { id: 'mexico-city', name: 'Mexico City', country: 'Mexico', timeZone: 'America/Mexico_City' },
  { id: 'toronto', name: 'Toronto', country: 'Canada', timeZone: 'America/Toronto' },
  { id: 'new-york', name: 'New York', country: 'United States', timeZone: 'America/New_York' },
  { id: 'bogota', name: 'Bogotá', country: 'Colombia', timeZone: 'America/Bogota' },
  { id: 'lima', name: 'Lima', country: 'Peru', timeZone: 'America/Lima' },
  { id: 'santiago', name: 'Santiago', country: 'Chile', timeZone: 'America/Santiago' },
  { id: 'buenos-aires', name: 'Buenos Aires', country: 'Argentina', timeZone: 'America/Argentina/Buenos_Aires' },
  { id: 'sao-paulo', name: 'São Paulo', country: 'Brazil', timeZone: 'America/Sao_Paulo' },

  // Europe & Africa
  { id: 'london', name: 'London', country: 'United Kingdom', timeZone: 'Europe/London' },
  { id: 'dublin', name: 'Dublin', country: 'Ireland', timeZone: 'Europe/Dublin' },
  { id: 'lisbon', name: 'Lisbon', country: 'Portugal', timeZone: 'Europe/Lisbon' },
  { id: 'paris', name: 'Paris', country: 'France', timeZone: 'Europe/Paris' },
  { id: 'amsterdam', name: 'Amsterdam', country: 'Netherlands', timeZone: 'Europe/Amsterdam' },
  { id: 'berlin', name: 'Berlin', country: 'Germany', timeZone: 'Europe/Berlin' },
  { id: 'madrid', name: 'Madrid', country: 'Spain', timeZone: 'Europe/Madrid' },
  { id: 'rome', name: 'Rome', country: 'Italy', timeZone: 'Europe/Rome' },
  { id: 'zurich', name: 'Zurich', country: 'Switzerland', timeZone: 'Europe/Zurich' },
  { id: 'stockholm', name: 'Stockholm', country: 'Sweden', timeZone: 'Europe/Stockholm' },
  { id: 'warsaw', name: 'Warsaw', country: 'Poland', timeZone: 'Europe/Warsaw' },
  { id: 'athens', name: 'Athens', country: 'Greece', timeZone: 'Europe/Athens' },
  { id: 'istanbul', name: 'Istanbul', country: 'Türkiye', timeZone: 'Europe/Istanbul' },
  { id: 'moscow', name: 'Moscow', country: 'Russia', timeZone: 'Europe/Moscow' },
  { id: 'cairo', name: 'Cairo', country: 'Egypt', timeZone: 'Africa/Cairo' },
  { id: 'lagos', name: 'Lagos', country: 'Nigeria', timeZone: 'Africa/Lagos' },
  { id: 'johannesburg', name: 'Johannesburg', country: 'South Africa', timeZone: 'Africa/Johannesburg' },
  { id: 'nairobi', name: 'Nairobi', country: 'Kenya', timeZone: 'Africa/Nairobi' },

  // Asia
  { id: 'dubai', name: 'Dubai', country: 'United Arab Emirates', timeZone: 'Asia/Dubai' },
  { id: 'karachi', name: 'Karachi', country: 'Pakistan', timeZone: 'Asia/Karachi' },
  { id: 'mumbai', name: 'Mumbai', country: 'India', timeZone: 'Asia/Kolkata' },
  { id: 'new-delhi', name: 'New Delhi', country: 'India', timeZone: 'Asia/Kolkata' },
  { id: 'bengaluru', name: 'Bengaluru', country: 'India', timeZone: 'Asia/Kolkata' },
  { id: 'pune', name: 'Pune', country: 'India', timeZone: 'Asia/Kolkata' },
  { id: 'kathmandu', name: 'Kathmandu', country: 'Nepal', timeZone: 'Asia/Kathmandu' },
  { id: 'dhaka', name: 'Dhaka', country: 'Bangladesh', timeZone: 'Asia/Dhaka' },
  { id: 'bangkok', name: 'Bangkok', country: 'Thailand', timeZone: 'Asia/Bangkok' },
  { id: 'jakarta', name: 'Jakarta', country: 'Indonesia', timeZone: 'Asia/Jakarta' },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', timeZone: 'Asia/Singapore' },
  { id: 'kuala-lumpur', name: 'Kuala Lumpur', country: 'Malaysia', timeZone: 'Asia/Kuala_Lumpur' },
  { id: 'manila', name: 'Manila', country: 'Philippines', timeZone: 'Asia/Manila' },
  { id: 'hong-kong', name: 'Hong Kong', country: 'China', timeZone: 'Asia/Hong_Kong' },
  { id: 'shanghai', name: 'Shanghai', country: 'China', timeZone: 'Asia/Shanghai' },
  { id: 'taipei', name: 'Taipei', country: 'Taiwan', timeZone: 'Asia/Taipei' },
  { id: 'seoul', name: 'Seoul', country: 'South Korea', timeZone: 'Asia/Seoul' },
  { id: 'tokyo', name: 'Tokyo', country: 'Japan', timeZone: 'Asia/Tokyo' },

  // Oceania
  { id: 'perth', name: 'Perth', country: 'Australia', timeZone: 'Australia/Perth' },
  { id: 'brisbane', name: 'Brisbane', country: 'Australia', timeZone: 'Australia/Brisbane' },
  { id: 'sydney', name: 'Sydney', country: 'Australia', timeZone: 'Australia/Sydney' },
  { id: 'melbourne', name: 'Melbourne', country: 'Australia', timeZone: 'Australia/Melbourne' },
  { id: 'auckland', name: 'Auckland', country: 'New Zealand', timeZone: 'Pacific/Auckland' },
];

// A quick lookup table: city id -> city object.
const CITY_BY_ID = new Map(CITIES.map((city) => [city.id, city]));

/**
 * Turns an IANA zone such as "America/Argentina/Buenos_Aires" into a readable
 * place name ("Buenos Aires") by taking the last segment and swapping
 * underscores for spaces.
 */
const zoneToPlaceName = (timeZone) => {
  const lastSegment = timeZone.split('/').pop() || timeZone;
  return lastSegment.replace(/_/g, ' ');
};

/**
 * Checks whether the current JavaScript runtime understands a time zone.
 * Intl.DateTimeFormat throws a RangeError for unknown zones.
 */
export const isValidTimeZone = (timeZone) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch (error) {
    return false;
  }
};

/**
 * Builds the option list for the location Select boxes in the config panel.
 * Curated cities come first (alphabetically, with UTC pinned to the top),
 * followed by every remaining IANA zone the browser supports.
 *
 * @returns {{ label: string, value: string }[]}
 */
export const buildLocationOptions = () => {
  const [utc, ...rest] = CITIES;
  const sortedCities = [...rest].sort((a, b) => a.name.localeCompare(b.name));

  const cityOptions = [utc, ...sortedCities].map((city) => ({
    label: city.id === 'utc' ? 'UTC' : `${city.name}, ${city.country}`,
    value: `city:${city.id}`,
  }));

  // Intl.supportedValuesOf is available in all modern browsers. If it is not
  // (very old browser), we simply offer the curated list on its own.
  let zoneOptions = [];
  if (typeof Intl.supportedValuesOf === 'function') {
    const curatedZones = new Set(CITIES.map((city) => city.timeZone));
    zoneOptions = Intl.supportedValuesOf('timeZone')
      .filter((zone) => !curatedZones.has(zone))
      .map((zone) => ({
        // Show the friendly name first so typing a city name finds it,
        // and the full IANA id in brackets for precision.
        label: `${zoneToPlaceName(zone)} (${zone})`,
        value: `tz:${zone}`,
      }));
  }

  return [...cityOptions, ...zoneOptions];
};

/**
 * Converts a value saved in the macro config back into a location object.
 *
 * Depending on the Confluence editor version, a Select value can be stored
 * either as the plain `value` string or as the whole `{ label, value }`
 * option, so we accept both shapes.
 *
 * @param {string | { value: string } | undefined | null} storedValue
 * @param {string} [customLabel] Optional name the author typed to override the city name.
 * @returns {{ name: string, timeZone: string } | null} null when empty or unrecognised.
 */
export const resolveLocation = (storedValue, customLabel) => {
  const raw = storedValue && typeof storedValue === 'object' ? storedValue.value : storedValue;
  if (!raw || typeof raw !== 'string') {
    return null;
  }

  let location = null;

  if (raw.startsWith('city:')) {
    const city = CITY_BY_ID.get(raw.slice('city:'.length));
    if (city) {
      location = { name: city.name, timeZone: city.timeZone };
    }
  } else if (raw.startsWith('tz:')) {
    const timeZone = raw.slice('tz:'.length);
    location = { name: zoneToPlaceName(timeZone), timeZone };
  }

  // Guard against stale or tampered values: never try to render a zone the
  // browser cannot format, as that would throw and blank the whole macro.
  if (!location || !isValidTimeZone(location.timeZone)) {
    return null;
  }

  const trimmedLabel = typeof customLabel === 'string' ? customLabel.trim() : '';
  if (trimmedLabel) {
    location.name = trimmedLabel;
  }

  return location;
};
