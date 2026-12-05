// -----------------------------------------------------------------------------
// Configuration of the Companion integration.
//
// Fields of the config_schema:
//   - `host`            address of the computer running Companion (IP or
//                       name); empty: found on the network (mDNS
//                       `_comp-sat-tcp._tcp`, through Gladys) when `discovery`
//                       is on;
//   - `discovery`       look for Companion on the network when `host` is empty;
//   - `http_port`       port of its web interface and HTTP API (8000);
//   - `satellite_port`  port of its Satellite API (16622);
//   - `buttons`         the buttons to follow ("1/0/0-7, 2/1/3");
//   - `long_press_ms`   a press held at least this long is a long press;
//   - `api_token`       token of the REST API v2 (scope "write"), optional:
//                       the surfaces (brightness, page) only appear with it;
//   - `language`        language of the texts Gladys does not ask for in a
//                       language (device names, scene texts): `auto` follows
//                       the last widget request, guessed from the timezone
//                       first.
//
// Internal key, outside the config_schema (stored with setConfig):
//   - `last_language`   language of the last widget request.
// -----------------------------------------------------------------------------

import { isLanguage } from './i18n.js';
import { parseLocations } from './locations.js';
import { DEFAULT_HTTP_PORT } from './companion-api.js';
import { DEFAULT_SATELLITE_PORT } from './satellite.js';
import { DEFAULT_LONG_PRESS_MS } from './buttons.js';

const AUTO_LANGUAGE = 'auto';
const INTERNAL_KEYS = { language: 'last_language' };

/**
 * @description A port number, else the default.
 * @param {unknown} value - The raw value.
 * @param {number} fallback - The default.
 * @returns {number} The port.
 */
function port(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number >= 1 && number <= 65535 ? number : fallback;
}

/**
 * @description The host typed: trimmed, without scheme, path or port.
 * @param {unknown} value - The raw value.
 * @returns {string} The host, '' when empty.
 */
function cleanHost(value) {
  let host = String(value ?? '').trim();
  host = host.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
  // "192.168.1.20:8000" -> host only (the ports have their own fields).
  if (/^[^:]+:\d+$/.test(host)) host = host.split(':')[0];
  return host.replace(/^\[(.*)\]$/, '$1').toLowerCase();
}

/**
 * @description Normalize the raw config object from the host API.
 * @param {object} [rawConfig] - The raw config values.
 * @returns {object} The config.
 */
function normalizeConfig(rawConfig = {}) {
  const config = rawConfig ?? {};
  const parsed = parseLocations(config.buttons);
  const longPress = Number(config.long_press_ms);
  return {
    host: cleanHost(config.host),
    discovery: config.discovery !== false,
    httpPort: port(config.http_port, DEFAULT_HTTP_PORT),
    satellitePort: port(config.satellite_port, DEFAULT_SATELLITE_PORT),
    buttons: parsed.locations,
    invalidButtons: parsed.invalid,
    tooManyButtons: parsed.truncated,
    longPressMs:
      Number.isFinite(longPress) && longPress >= 200 && longPress <= 10000
        ? Math.round(longPress)
        : DEFAULT_LONG_PRESS_MS,
    apiToken: String(config.api_token ?? '').trim(),
    language: isLanguage(config.language) ? config.language : AUTO_LANGUAGE,
  };
}

// Timezones of the countries speaking one of the languages of the
// integration; any other one is English. A guess for the first devices only:
// the first widget shown gives the real language.
const TIMEZONE_LANGUAGES = {
  fr: [
    'Europe/Paris',
    'Europe/Monaco',
    'Europe/Brussels',
    'Europe/Luxembourg',
    'Indian/Reunion',
    'Indian/Mayotte',
    'America/Guadeloupe',
    'America/Martinique',
    'America/Cayenne',
    'America/Miquelon',
    'Pacific/Noumea',
    'Pacific/Tahiti',
    'America/Montreal',
    'Africa/Abidjan',
    'Africa/Dakar',
    'Africa/Casablanca',
    'Africa/Algiers',
    'Africa/Tunis',
  ],
  de: ['Europe/Berlin', 'Europe/Busingen', 'Europe/Vienna', 'Europe/Zurich', 'Europe/Vaduz'],
  es: [
    'Europe/Madrid',
    'Atlantic/Canary',
    'Africa/Ceuta',
    'America/Mexico_City',
    'America/Bogota',
    'America/Lima',
    'America/Santiago',
    'America/Caracas',
    'America/Montevideo',
    'America/Asuncion',
    'America/La_Paz',
    'America/Guayaquil',
    'America/Havana',
    'America/Panama',
    'America/Costa_Rica',
    'America/Guatemala',
    'America/Santo_Domingo',
    'America/Puerto_Rico',
  ],
};

/**
 * @description The language guessed from a timezone, before any widget.
 * @param {string} timezone - IANA timezone of Gladys.
 * @returns {string} en, fr, de or es.
 * @example
 * guessLanguage('Europe/Paris'); // -> 'fr'
 */
function guessLanguage(timezone) {
  const zone = String(timezone ?? '');
  if (zone.startsWith('America/Argentina/')) return 'es';
  const found = Object.entries(TIMEZONE_LANGUAGES).find(([, zones]) => zones.includes(zone));
  return found ? found[0] : 'en';
}

/**
 * @description The stored language of the last widget request.
 * @param {object} [rawConfig] - The raw config values.
 * @param {string|null} fallback - The language when nothing valid is stored.
 * @returns {string|null} The language.
 */
function readLanguage(rawConfig, fallback) {
  const language = (rawConfig ?? {})[INTERNAL_KEYS.language];
  return isLanguage(language) ? language : fallback;
}

/**
 * @description The timezone of Gladys (TZ, set by the supervisor).
 * @returns {string} IANA timezone.
 */
function resolveTimezone() {
  return process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export {
  AUTO_LANGUAGE,
  INTERNAL_KEYS,
  normalizeConfig,
  cleanHost,
  guessLanguage,
  readLanguage,
  resolveTimezone,
};
