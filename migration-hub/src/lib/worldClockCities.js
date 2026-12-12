/**
 * worldClockCities.js
 * -------------------
 * A copy of the curated city list from the World Clock macro
 * (../../../src/frontend/locations.js). The Migration Hub uses it to turn a
 * legacy value such as "London" or "Europe/London" into the exact value the
 * World Clock config panel saves, e.g. "city:london".
 *
 * Why a copy instead of an import? Each Forge app is bundled and deployed on
 * its own, so this app cannot import files from the World Clock app's folder.
 * If you add cities to World Clock, add them here too (only id, name and
 * timeZone are needed). Ids must match exactly, because they are what the
 * World Clock macro stores on the page.
 */
export const WORLD_CLOCK_CITIES = [
  { id: 'utc', name: 'UTC', timeZone: 'UTC' },
  { id: 'honolulu', name: 'Honolulu', timeZone: 'Pacific/Honolulu' },
  { id: 'anchorage', name: 'Anchorage', timeZone: 'America/Anchorage' },
  { id: 'los-angeles', name: 'Los Angeles', timeZone: 'America/Los_Angeles' },
  { id: 'san-francisco', name: 'San Francisco', timeZone: 'America/Los_Angeles' },
  { id: 'vancouver', name: 'Vancouver', timeZone: 'America/Vancouver' },
  { id: 'denver', name: 'Denver', timeZone: 'America/Denver' },
  { id: 'phoenix', name: 'Phoenix', timeZone: 'America/Phoenix' },
  { id: 'chicago', name: 'Chicago', timeZone: 'America/Chicago' },
  { id: 'mexico-city', name: 'Mexico City', timeZone: 'America/Mexico_City' },
  { id: 'toronto', name: 'Toronto', timeZone: 'America/Toronto' },
  { id: 'new-york', name: 'New York', timeZone: 'America/New_York' },
  { id: 'bogota', name: 'Bogotá', timeZone: 'America/Bogota' },
  { id: 'lima', name: 'Lima', timeZone: 'America/Lima' },
  { id: 'santiago', name: 'Santiago', timeZone: 'America/Santiago' },
  { id: 'buenos-aires', name: 'Buenos Aires', timeZone: 'America/Argentina/Buenos_Aires' },
  { id: 'sao-paulo', name: 'São Paulo', timeZone: 'America/Sao_Paulo' },
  { id: 'london', name: 'London', timeZone: 'Europe/London' },
  { id: 'dublin', name: 'Dublin', timeZone: 'Europe/Dublin' },
  { id: 'lisbon', name: 'Lisbon', timeZone: 'Europe/Lisbon' },
  { id: 'paris', name: 'Paris', timeZone: 'Europe/Paris' },
  { id: 'amsterdam', name: 'Amsterdam', timeZone: 'Europe/Amsterdam' },
  { id: 'berlin', name: 'Berlin', timeZone: 'Europe/Berlin' },
  { id: 'madrid', name: 'Madrid', timeZone: 'Europe/Madrid' },
  { id: 'rome', name: 'Rome', timeZone: 'Europe/Rome' },
  { id: 'zurich', name: 'Zurich', timeZone: 'Europe/Zurich' },
  { id: 'stockholm', name: 'Stockholm', timeZone: 'Europe/Stockholm' },
  { id: 'warsaw', name: 'Warsaw', timeZone: 'Europe/Warsaw' },
  { id: 'athens', name: 'Athens', timeZone: 'Europe/Athens' },
  { id: 'istanbul', name: 'Istanbul', timeZone: 'Europe/Istanbul' },
  { id: 'moscow', name: 'Moscow', timeZone: 'Europe/Moscow' },
  { id: 'cairo', name: 'Cairo', timeZone: 'Africa/Cairo' },
  { id: 'lagos', name: 'Lagos', timeZone: 'Africa/Lagos' },
  { id: 'johannesburg', name: 'Johannesburg', timeZone: 'Africa/Johannesburg' },
  { id: 'nairobi', name: 'Nairobi', timeZone: 'Africa/Nairobi' },
  { id: 'dubai', name: 'Dubai', timeZone: 'Asia/Dubai' },
  { id: 'karachi', name: 'Karachi', timeZone: 'Asia/Karachi' },
  { id: 'mumbai', name: 'Mumbai', timeZone: 'Asia/Kolkata' },
  { id: 'new-delhi', name: 'New Delhi', timeZone: 'Asia/Kolkata' },
  { id: 'bengaluru', name: 'Bengaluru', timeZone: 'Asia/Kolkata' },
  { id: 'pune', name: 'Pune', timeZone: 'Asia/Kolkata' },
  { id: 'kathmandu', name: 'Kathmandu', timeZone: 'Asia/Kathmandu' },
  { id: 'dhaka', name: 'Dhaka', timeZone: 'Asia/Dhaka' },
  { id: 'bangkok', name: 'Bangkok', timeZone: 'Asia/Bangkok' },
  { id: 'jakarta', name: 'Jakarta', timeZone: 'Asia/Jakarta' },
  { id: 'singapore', name: 'Singapore', timeZone: 'Asia/Singapore' },
  { id: 'kuala-lumpur', name: 'Kuala Lumpur', timeZone: 'Asia/Kuala_Lumpur' },
  { id: 'manila', name: 'Manila', timeZone: 'Asia/Manila' },
  { id: 'hong-kong', name: 'Hong Kong', timeZone: 'Asia/Hong_Kong' },
  { id: 'shanghai', name: 'Shanghai', timeZone: 'Asia/Shanghai' },
  { id: 'taipei', name: 'Taipei', timeZone: 'Asia/Taipei' },
  { id: 'seoul', name: 'Seoul', timeZone: 'Asia/Seoul' },
  { id: 'tokyo', name: 'Tokyo', timeZone: 'Asia/Tokyo' },
  { id: 'perth', name: 'Perth', timeZone: 'Australia/Perth' },
  { id: 'brisbane', name: 'Brisbane', timeZone: 'Australia/Brisbane' },
  { id: 'sydney', name: 'Sydney', timeZone: 'Australia/Sydney' },
  { id: 'melbourne', name: 'Melbourne', timeZone: 'Australia/Melbourne' },
  { id: 'auckland', name: 'Auckland', timeZone: 'Pacific/Auckland' },
];
