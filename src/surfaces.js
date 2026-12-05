// -----------------------------------------------------------------------------
// The surfaces of Companion (Stream Deck, X-keys, Loupedeck, the emulator,
// satellites…), read with the REST API v2 when the user gave a token: one
// device per surface, read every 30 s.
//
// Features (forever, see test/structure.test.js):
//   - brightness  switch / dimmer, %, 0-100   read and set (PATCH);
//   - page        text / text                 the page shown ("1 – Main").
// A surface Companion lost (unplugged) keeps its device; the widget and the
// "Test the connection" button say it is disconnected.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';
import { t } from './i18n.js';

const DEVICE_TYPE = 'surface';

const FEATURES = [
  {
    key: 'brightness',
    category: CATEGORIES.SWITCH,
    type: TYPES.SWITCH.DIMMER,
    unit: UNITS.PERCENT,
    min: 0,
    max: 100,
    read_only: false,
    has_feedback: true,
  },
  {
    key: 'page',
    category: CATEGORIES.TEXT,
    type: TYPES.TEXT.TEXT,
    min: 0,
    max: 0,
    read_only: true,
    has_feedback: false,
  },
];
const FEATURE_KEYS = FEATURES.map((feature) => feature.key);

/**
 * @description The platform id of a surface: its Companion id, with the
 * characters an external id should not hold replaced.
 * @param {string} id - "streamdeck:AL12K1A01234".
 * @returns {string} "streamdeck-AL12K1A01234".
 */
const platformIdOf = (id) =>
  String(id)
    .replace(/[^\w.-]/g, '-')
    .slice(0, 120);

/**
 * @description The external ids of a surface.
 * @param {object} gladys - The SDK client.
 * @param {string} id - The Companion id.
 * @returns {{device: string, feature: Function}} The ids.
 */
const idsOf = (gladys, id) => gladys.externalIds(DEVICE_TYPE, platformIdOf(id));

/**
 * @description The surface as kept by the integration, from the REST API.
 * @param {object} raw - A surface of GET /api/v2/surfaces/v1.
 * @returns {object|null} `{ id, name, model, connected, brightness, page }`.
 */
function parseSurface(raw) {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const page = raw.page && typeof raw.page === 'object' ? raw.page : null;
  return {
    id: raw.id,
    name: String(raw.name || raw.type || raw.id).slice(0, 80),
    model: String(raw.type || raw.integrationType || '').slice(0, 80),
    connected: raw.isConnected === true,
    brightness: Number.isFinite(raw.brightness) ? raw.brightness : null,
    page: page
      ? { number: Number.isFinite(page.number) ? page.number : null, name: page.name ?? null }
      : null,
    rows: Number.isFinite(raw.size?.rows) ? raw.size.rows : null,
    columns: Number.isFinite(raw.size?.columns) ? raw.size.columns : null,
  };
}

/**
 * @description The text of the page a surface shows.
 * @param {object|null} page - `{ number, name }`.
 * @param {string} language - The language.
 * @returns {string|null} "1 – Main", "2", null when unknown.
 */
function pageText(page, language = 'en') {
  if (!page) return null;
  if (page.number === null) return page.name ? String(page.name).slice(0, 60) : null;
  // "PAGE" is the name Companion gives a page nobody renamed.
  const raw = page.name ? String(page.name).trim() : '';
  const name = raw.toUpperCase() === 'PAGE' ? '' : raw;
  return name && name !== String(page.number)
    ? `${page.number} – ${name.slice(0, 60)}`
    : t('pageNumber', language, { page: page.number });
}

/**
 * @description The device offered on the Discovery screen.
 * @param {object} gladys - The SDK client.
 * @param {object} surface - The parsed surface.
 * @param {string} [language] - The language of the names.
 * @returns {object} The device.
 */
function buildSurfaceDevice(gladys, surface, language = 'en') {
  const ids = idsOf(gladys, surface.id);
  return {
    name: surface.name,
    external_id: ids.device,
    model: surface.model || 'Companion surface',
    should_poll: false,
    params: [{ name: 'COMPANION_SURFACE_ID', value: surface.id }],
    features: FEATURES.map(({ key, ...fields }) => ({
      ...fields,
      name: `${surface.name} – ${t(`feature_${key}`, language)}`.slice(0, 100),
      external_id: ids.feature(key),
    })),
  };
}

/**
 * @description The states of a surface (unknown values left out).
 * @param {object} gladys - The SDK client.
 * @param {object} surface - The parsed surface.
 * @param {string} [language] - The language.
 * @returns {object[]} The states.
 */
function buildSurfaceStates(gladys, surface, language = 'en') {
  const ids = idsOf(gladys, surface.id);
  const states = [];
  if (surface.brightness !== null) {
    states.push({
      device_feature_external_id: ids.feature('brightness'),
      state: surface.brightness,
    });
  }
  const page = pageText(surface.page, language);
  if (page) states.push({ device_feature_external_id: ids.feature('page'), text: page });
  return states;
}

export {
  DEVICE_TYPE,
  FEATURES,
  FEATURE_KEYS,
  platformIdOf,
  idsOf,
  parseSurface,
  pageText,
  buildSurfaceDevice,
  buildSurfaceStates,
};
