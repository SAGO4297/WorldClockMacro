/**
 * time.js
 * -------
 * Pure helper functions that format a moment in time for a given time zone.
 *
 * Everything here uses the browser's built-in Intl API, so no date library
 * (and no network call) is needed. With `render: native`, UI Kit code runs in
 * the viewer's browser, which is why the Intl API is available to us.
 *
 * These functions have no React or Forge dependencies, which keeps them easy
 * to reason about and easy to test with plain Node.js.
 */

/**
 * Reads individual parts (hour, minute, weekday, ...) of a formatted date.
 * Intl.DateTimeFormat#formatToParts returns an array like
 * [{ type: 'hour', value: '14' }, { type: 'literal', value: ':' }, ...]
 * and this turns it into a simple { hour: '14', ... } object.
 */
const getParts = (date, options) => {
  const parts = new Intl.DateTimeFormat('en-US', options).formatToParts(date);
  return parts.reduce((acc, part) => {
    acc[part.type] = part.value;
    return acc;
  }, {});
};

/**
 * Formats the clock face, e.g. "14:05" (24-hour) or "2:05 PM" (12-hour).
 *
 * @param {Date} date
 * @param {string} timeZone IANA zone, e.g. "Europe/London"
 * @param {boolean} use12Hour
 * @returns {string}
 */
export const formatTime = (date, timeZone, use12Hour) => {
  const { hour, minute, dayPeriod } = getParts(date, {
    timeZone,
    hour: use12Hour ? 'numeric' : '2-digit',
    minute: '2-digit',
    // hourCycle 'h23' guarantees 00-23 (some locales would otherwise show 24:00).
    hourCycle: use12Hour ? 'h12' : 'h23',
  });
  return use12Hour ? `${hour}:${minute} ${dayPeriod}` : `${hour}:${minute}`;
};

/**
 * Formats the date line, e.g. "Sat, 28 Nov".
 *
 * @param {Date} date
 * @param {string} timeZone
 * @returns {string}
 */
export const formatDate = (date, timeZone) => {
  const { weekday, day, month } = getParts(date, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${weekday}, ${day} ${month}`;
};

/**
 * Returns the UTC offset label, e.g. "GMT+5:30", "GMT-5" or "GMT".
 * Daylight saving time is handled automatically by Intl.
 *
 * @param {Date} date
 * @param {string} timeZone
 * @returns {string}
 */
export const formatOffset = (date, timeZone) => {
  try {
    const { timeZoneName } = getParts(date, { timeZone, timeZoneName: 'shortOffset' });
    // Some runtimes print "GMT+0" for UTC-aligned zones; tidy that to "GMT".
    return (timeZoneName || '').replace(/^GMT[+-]0$/, 'GMT');
  } catch (error) {
    // 'shortOffset' is supported by all current browsers; if an old one does
    // not, we just omit the offset rather than break the clock.
    return '';
  }
};

/**
 * True between 06:00 and 17:59 local time at the location. Used to choose a
 * small sun or moon marker so readers can tell at a glance whether colleagues
 * there are likely to be online.
 *
 * @param {Date} date
 * @param {string} timeZone
 * @returns {boolean}
 */
export const isDaytime = (date, timeZone) => {
  const { hour } = getParts(date, { timeZone, hour: '2-digit', hourCycle: 'h23' });
  const hourNumber = Number(hour);
  return hourNumber >= 6 && hourNumber < 18;
};

/**
 * The viewer's own time zone according to their browser, e.g. "Asia/Kolkata".
 *
 * @returns {string}
 */
export const getViewerTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
