/**
 * transforms.js
 * -------------
 * A "transform" converts one legacy parameter value into the value the new
 * Cloud macro expects. Old DC user macros often stored free text ("London",
 * "12h", "yes"), while the replacement macro may expect a specific code
 * ("city:london", "12", "true").
 *
 * Every transform is a plain function with the same shape:
 *
 *   (rawValue: string) => { value?: string, warning?: string, note?: string }
 *
 *   - value    the converted value. Leave it out to drop the parameter.
 *   - warning  something an admin should look at before fixing the page.
 *              Pages with warnings are NOT included in "Fix all ready pages".
 *   - note     a harmless remark shown in the dry run (e.g. "matched by time zone").
 *
 * Transforms have no Forge dependencies, so they are easy to unit test.
 * To add a new one, add a function below and register it in TRANSFORMS.
 */
import { WORLD_CLOCK_CITIES } from './worldClockCities.js';

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Normalises text for loose matching: trims, lower-cases and strips accents,
 * so "São Paulo", "sao paulo" and " SAO PAULO " all compare equal.
 */
const normalise = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();

/**
 * Returns true if the JavaScript runtime knows this IANA time zone.
 * Forge functions run on Node.js with full ICU data, so the list matches what
 * browsers support. Intl throws a RangeError for unknown zones.
 */
const isValidTimeZone = (timeZone) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch (error) {
    return false;
  }
};

/**
 * Returns the zone id ICU uses internally. Different spellings of the same
 * zone ("Asia/Kolkata" and the older alias "Asia/Calcutta") give the same id,
 * which lets us compare zones safely.
 */
const internalZoneId = (timeZone) =>
  new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;

/**
 * Every zone name the runtime lists, keyed by lower case, so "europe/london"
 * can be turned back into "Europe/London".
 */
const KNOWN_ZONES = new Map(
  [
    ...(typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []),
    ...WORLD_CLOCK_CITIES.map((city) => city.timeZone),
  ].map((zone) => [zone.toLowerCase(), zone])
);

/**
 * Returns the properly spelled zone for text such as "europe/london", or
 * null if the text is not a time zone.
 */
const findTimeZone = (text) => {
  if (!text.includes('/') && !/^utc$/i.test(text)) {
    return null;
  }
  const known = KNOWN_ZONES.get(text.toLowerCase());
  if (known) return known;
  // Valid but unlisted (usually an old alias): keep it as typed.
  return isValidTimeZone(text) ? text : null;
};

// Lookup tables built once when the module loads.
const CITY_BY_ID = new Map(WORLD_CLOCK_CITIES.map((city) => [city.id, city]));
const CITY_BY_NAME = new Map(WORLD_CLOCK_CITIES.map((city) => [normalise(city.name), city]));

// A few spellings people commonly typed into old macros.
const CITY_ALIASES = {
  gmt: 'utc',
  z: 'utc',
  zulu: 'utc',
  nyc: 'new-york',
  'new york city': 'new-york',
  la: 'los-angeles',
  sf: 'san-francisco',
  delhi: 'new-delhi',
  bangalore: 'bengaluru',
  bombay: 'mumbai',
};

/* -------------------------------------------------------------------------- */
/*  Transforms                                                                */
/* -------------------------------------------------------------------------- */

/** Copies the value exactly as it was stored. */
const copy = (raw) => ({ value: raw });

/** Copies the value with surrounding spaces removed. Drops empty values. */
const trim = (raw) => {
  const value = String(raw).trim();
  return value ? { value } : {};
};

/** Lower-cases the value, e.g. "Warning" -> "warning". */
const lowercase = (raw) => {
  const value = String(raw).trim().toLowerCase();
  return value ? { value } : {};
};

/** Turns yes/no style values into "true" / "false". */
const boolean = (raw) => {
  const value = normalise(raw);
  if (['true', 'yes', 'y', 'on', '1'].includes(value)) return { value: 'true' };
  if (['false', 'no', 'n', 'off', '0'].includes(value)) return { value: 'false' };
  return { warning: `"${raw}" is not a yes/no value, so it was left out.` };
};

/**
 * World Clock location.
 *
 * Accepts any of these legacy spellings and returns the World Clock value:
 *   "London", "london", "London, UK"      -> "city:london"
 *   "Europe/London"                       -> "city:london"   (zone of a curated city)
 *   "Asia/Kolkata"                        -> "city:mumbai"   (same zone, noted in the dry run)
 *   "America/Halifax"                     -> "tz:America/Halifax"
 *   "city:tokyo" / "tz:Asia/Tokyo"        -> kept as they are (already migrated)
 */
const worldClockLocation = (raw) => {
  const text = String(raw).trim();
  if (!text) {
    return {};
  }

  // Already in World Clock format (for example, a page that was half migrated).
  if (text.startsWith('city:') && CITY_BY_ID.has(text.slice(5))) {
    return { value: text };
  }
  if (text.startsWith('tz:') && isValidTimeZone(text.slice(3))) {
    return { value: text };
  }

  // 1. A city name, optionally followed by ", Country".
  const name = normalise(text.split(',')[0]);
  const aliasId = CITY_ALIASES[name];
  const city = (aliasId && CITY_BY_ID.get(aliasId)) || CITY_BY_NAME.get(name) || CITY_BY_ID.get(name);
  if (city) {
    return { value: `city:${city.id}` };
  }

  // 2. An IANA time zone such as "Europe/London".
  const zone = findTimeZone(text);
  if (zone) {
    const zoneId = internalZoneId(zone);
    const citiesInZone = WORLD_CLOCK_CITIES.filter((c) => internalZoneId(c.timeZone) === zoneId);
    if (citiesInZone.length === 0) {
      // Not one of the curated cities: World Clock still supports any zone.
      return { value: `tz:${zone}` };
    }
    // Prefer the city the zone is named after (Europe/London -> London) so the
    // macro's config panel shows a familiar choice.
    const placeName = normalise(zone.split('/').pop().replace(/_/g, ' '));
    const namedCity = citiesInZone.find((c) => normalise(c.name) === placeName);
    if (namedCity) {
      return { value: `city:${namedCity.id}` };
    }
    return {
      value: `city:${citiesInZone[0].id}`,
      note: `"${text}" shown as ${citiesInZone[0].name} (same time zone).`,
    };
  }

  return { warning: `Couldn't match "${text}" to a World Clock city or time zone.` };
};

/**
 * World Clock time format: returns "12" or "24".
 * Understands values such as "12", "12h", "am/pm", "h:mm a", "24", "HH:mm",
 * and yes/no for a legacy "use 12-hour clock" checkbox.
 */
const worldClockHourFormat = (raw) => {
  const text = normalise(raw);
  if (!text) return {};
  if (/^(12|12h|12-hour|12 hour|am\/pm|ampm|true|yes)$/.test(text) || /\ba\b/.test(text)) {
    return { value: '12' };
  }
  if (/^(24|24h|24-hour|24 hour|false|no)$/.test(text) || /^hh[:.]mm/.test(text)) {
    return { value: '24' };
  }
  return { warning: `Unknown time format "${raw}". World Clock will use its default (24-hour).` };
};

/**
 * World Clock display name: trimmed and limited to 24 characters, which is
 * the limit of the field in the World Clock config panel.
 */
const worldClockLabel = (raw) => {
  const text = String(raw).trim();
  if (!text) return {};
  if (text.length > 24) {
    return { value: text.slice(0, 24), note: `Display name "${text}" shortened to 24 characters.` };
  }
  return { value: text };
};

/**
 * The registry the UI and the rewrite engine use. `label` is what admins see
 * in the transform dropdown.
 */
export const TRANSFORMS = {
  copy: { label: 'Copy as is', fn: copy },
  trim: { label: 'Copy, trim spaces', fn: trim },
  lowercase: { label: 'Lower-case', fn: lowercase },
  boolean: { label: 'Yes/No to true/false', fn: boolean },
  worldClockLocation: { label: 'World Clock: city or time zone', fn: worldClockLocation },
  worldClockHourFormat: { label: 'World Clock: 12/24-hour', fn: worldClockHourFormat },
  worldClockLabel: { label: 'World Clock: display name (max 24)', fn: worldClockLabel },
};

/**
 * Runs a transform by its key. Unknown keys fall back to "copy" so a typo in
 * a saved mapping never crashes a scan.
 */
export const applyTransform = (key, rawValue) => {
  const transform = TRANSFORMS[key] || TRANSFORMS.copy;
  return transform.fn(rawValue);
};
