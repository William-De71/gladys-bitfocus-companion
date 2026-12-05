import { inflateSync } from 'node:zlib';

// A made-up Companion for the tests: its HTTP API as a fetch function, and a
// Satellite connector the test drives by hand (ready, SUB-STATE, disconnect).
// The shapes follow what a real Companion 5.1.3 answered (see the comments of
// src/companion-api.js and src/satellite.js).

const ADDRESS = { host: '192.168.1.20', port: 8000 };

/**
 * @description A fetch answering like the HTTP API of Companion.
 * @param {object} [options] - Options.
 * @param {string[]} [options.buttons] - Locations with a button ("1/0/3").
 * @param {object} [options.variables] - Custom variables.
 * @param {object[]} [options.surfaces] - Surfaces of the REST API.
 * @param {string} [options.token] - The valid REST token.
 * @param {boolean} [options.restEnabled] - The REST API is on.
 * @param {boolean} [options.down] - Companion is unreachable.
 * @returns {Function} fetch, with `.calls`, `.variables`, `.surfaces`.
 */
function fakeCompanion({
  buttons = ['1/0/0', '1/0/1', '1/0/3', '1/1/0', '2/0/0'],
  variables = { living_room: '19' },
  surfaces = [
    {
      id: 'streamdeck:AL12K1A01234',
      type: 'Elgato Stream Deck MK.2',
      integrationType: 'elgato-stream-deck',
      name: 'Desk',
      displayName: 'Desk (streamdeck:AL12K1A01234)',
      isConnected: true,
      size: { rows: 3, columns: 5 },
      brightness: 80,
      page: { id: 'p1', number: 1, name: 'Home' },
      groupId: 'streamdeck:AL12K1A01234',
    },
  ],
  token = 'cpn_valid',
  restEnabled = true,
  down = false,
} = {}) {
  const calls = [];
  const state = { variables: { ...variables }, surfaces: structuredClone(surfaces), down };
  const reply = (status, body = '') => ({
    status,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const fetch = async (url, init = {}) => {
    const { pathname } = new URL(url);
    const method = init.method ?? 'GET';
    calls.push({
      method,
      path: decodeURIComponent(pathname),
      body: init.body,
      headers: init.headers,
    });
    if (state.down) {
      const error = new TypeError('fetch failed');
      error.cause = { code: 'ECONNREFUSED' };
      throw error;
    }
    let match = pathname.match(/^\/api\/location\/(\d+)\/(\d+)\/(\d+)\/(press|down|up|style)$/);
    if (match && method === 'POST') {
      const exists = buttons.includes(`${match[1]}/${match[2]}/${match[3]}`);
      if (match[4] === 'style') return exists ? reply(200, 'ok') : reply(204, '');
      return reply(200, 'ok');
    }
    match = pathname.match(/^\/api\/custom-variable\/([^/]+)\/value$/);
    if (match) {
      const name = decodeURIComponent(match[1]);
      if (!(name in state.variables)) return reply(404, 'Not found');
      if (method === 'POST') {
        state.variables[name] = init.body;
        return reply(200, 'ok');
      }
      return reply(200, state.variables[name]);
    }
    if (pathname === '/api/variable/internal/time_hms/value') return reply(200, '07:00:00');
    if (pathname.startsWith('/api/variable/')) return reply(404, 'Not found');
    if (pathname.startsWith('/api/v2/')) {
      if (!restEnabled)
        return reply(403, { error: { code: 'API_DISABLED', message: 'REST API is disabled' } });
      if (init.headers?.authorization !== `Bearer ${token}`) {
        return reply(401, { error: { code: 'UNAUTHORIZED', message: 'Invalid API token' } });
      }
      if (pathname === '/api/v2/surfaces/v1') {
        return reply(200, { data: state.surfaces, meta: { total: state.surfaces.length } });
      }
      match = pathname.match(/^\/api\/v2\/surfaces\/v1\/([^/]+)$/);
      if (match && method === 'PATCH') {
        const surface = state.surfaces.find((s) => s.id === decodeURIComponent(match[1]));
        if (!surface)
          return reply(404, { error: { code: 'NOT_FOUND', message: 'Surface not found' } });
        if (!surface.isConnected) {
          return reply(409, { error: { code: 'CONFLICT', message: 'Surface is not connected' } });
        }
        surface.brightness = JSON.parse(init.body).brightness;
        return reply(200, { data: surface });
      }
    }
    return reply(404, 'Not found');
  };
  fetch.calls = calls;
  fetch.state = state;
  return fetch;
}

/**
 * @description A Satellite connector whose connections the test drives.
 * @returns {object} `{ open, links, last() }`.
 */
function fakeSatellite() {
  const links = [];
  return {
    links,
    last: () => links.at(-1),
    open(address, handlers) {
      const link = {
        address,
        handlers,
        followed: [],
        closed: false,
        connected: false,
        data: null,
        follow(locations) {
          link.followed = locations.map((l) => `${l.page}/${l.row}/${l.column}`);
        },
        info: () => (link.connected ? { ...link.data } : null),
        isConnected: () => link.connected,
        close() {
          link.closed = true;
        },
        // Test helpers.
        ready({ version = '5.1.3', api = '1.14.0', supported = true, subscriptions = true } = {}) {
          link.connected = true;
          link.data = { companionVersion: version, apiVersion: api, supported, subscriptions };
          handlers.ready({ ...link.data });
        },
        state(location, params) {
          handlers.state(`b-${location.replaceAll('/', '-')}`, params);
        },
        refuse(message = 'Subscriptions not enabled') {
          handlers.refused(null, message);
        },
        drop(reason = 'closed') {
          const wasConnected = link.connected;
          link.connected = false;
          handlers.disconnect(reason, { wasConnected });
        },
      };
      links.push(link);
      return link;
    },
  };
}

/**
 * @description The parameters of a SUB-STATE, as Companion writes them.
 * @param {object} [options] - Options.
 * @returns {object} The parameters.
 */
function subState({ pressed = false, text = '', color = '#000000', bitmap = null } = {}) {
  return {
    PRESSED: pressed ? '1' : '0',
    TYPE: 'BUTTON',
    COLOR: color,
    TEXTCOLOR: '#ffffff',
    TEXT: Buffer.from(text).toString('base64'),
    ...(bitmap ? { BITMAP: bitmap.toString('base64') } : {}),
  };
}

/**
 * @description A 72 × 72 RGB bitmap of one color.
 * @param {number[]} rgb - [r, g, b].
 * @returns {Buffer} The bitmap.
 */
function bitmap(rgb) {
  const buffer = Buffer.alloc(72 * 72 * 3);
  for (let i = 0; i < 72 * 72; i += 1) buffer.set(rgb, i * 3);
  return buffer;
}

export { ADDRESS, fakeCompanion, fakeSatellite, subState, bitmap };

/**
 * @description The raw RGB of a PNG written by src/png.js (truecolor, filter
 * 0 on every row): enough for the fixtures, not a general PNG decoder.
 * @param {string} base64 - The PNG.
 * @returns {Buffer} width × height × 3 bytes.
 */
function rgbOfPng(base64) {
  const png = Buffer.from(base64, 'base64');
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const chunks = [];
  for (let offset = 8; offset < png.length;) {
    const length = png.readUInt32BE(offset);
    if (png.toString('latin1', offset + 4, offset + 8) === 'IDAT') {
      chunks.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(chunks));
  const stride = width * 3;
  const rgb = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    raw.copy(rgb, y * stride, y * (stride + 1) + 1, (y + 1) * (stride + 1));
  }
  return rgb;
}

export { rgbOfPng };
