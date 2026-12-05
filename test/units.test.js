// The building blocks: the line format of the Satellite protocol, the
// locations and variable names users type, the PNG encoder, the HTTP client
// (against the made-up Companion of test/helpers/companion.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';

import { parseLine, formatLine, isTrue, decodeText } from '../src/protocol.js';
import { parseLocations, parseLocation, parseVariable, MAX_BUTTONS } from '../src/locations.js';
import { encodePng, drawPage } from '../src/png.js';
import { createCompanionApi, CompanionError, baseUrl } from '../src/companion-api.js';
import { normalizeConfig, cleanHost } from '../src/config.js';
import { atLeast } from '../src/satellite.js';
import { ADDRESS, fakeCompanion } from './helpers/companion.js';

test('protocol: the lines Companion 5.1.3 really sent', () => {
  assert.deepEqual(
    parseLine('BEGIN CompanionVersion="5.1.3+10036-stable-93ea3fa61c" ApiVersion="1.14.0" '),
    {
      command: 'BEGIN',
      status: null,
      params: { CompanionVersion: '5.1.3+10036-stable-93ea3fa61c', ApiVersion: '1.14.0' },
    },
  );
  assert.deepEqual(
    parseLine('CAPS SUBSCRIPTIONS=0 NONSQUARE=1 BITMAP_FORMATS="rgb,png,webp" ROTARY_AMOUNT=1')
      .params,
    { SUBSCRIPTIONS: '0', NONSQUARE: '1', BITMAP_FORMATS: 'rgb,png,webp', ROTARY_AMOUNT: '1' },
  );
  assert.deepEqual(parseLine('ADD-SUB ERROR MESSAGE="Subscriptions not enabled" '), {
    command: 'ADD-SUB',
    status: 'ERROR',
    params: { MESSAGE: 'Subscriptions not enabled' },
  });
  assert.deepEqual(parseLine('ADD-SUB OK SUBID="b-1-0-3" ').status, 'OK');
  const state = parseLine(
    'SUB-STATE SUBID="salon" PRESSED=1 TYPE="BUTTON" COLOR="#ff8800" TEXTCOLOR="#000000" TEXT="U2Fsb24gMjEuNcKwQw==" ',
  );
  assert.equal(state.params.PRESSED, '1');
  assert.equal(decodeText(state.params.TEXT), 'Salon 21.5°C');
  assert.deepEqual(parseLine('PING')?.command, 'PING');
  assert.equal(parseLine(''), null);
  assert.equal(parseLine('=x'), null);
  // A bare key is true; a quoted value ends at a quote followed by a space.
  assert.deepEqual(parseLine('X FLAG A="say "hi" B=1').params, {
    FLAG: true,
    A: 'say "hi',
    B: '1',
  });
});

test('protocol: formatting and truth', () => {
  assert.equal(
    formatLine('ADD-SUB', {
      SUBID: 'b-1-0-3',
      LOCATION: '1/0/3',
      TEXT: true,
      BITMAP: 72,
      X: undefined,
    }),
    'ADD-SUB SUBID=b-1-0-3 LOCATION=1/0/3 TEXT=1 BITMAP=72',
  );
  assert.equal(formatLine('X', { A: 'two words', B: '' }), 'X A="two words" B=""');
  assert.throws(() => formatLine('X', { A: 'a"b' }), /Unsupported/);
  assert.deepEqual([true, '1', 'true', 'yes', '0', 'false', 'off', '', undefined].map(isTrue), [
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    false,
    false,
  ]);
  assert.equal(decodeText(true), '');
  assert.equal(atLeast('1.14.0', [1, 10, 0]), true);
  assert.equal(atLeast('1.10.0', [1, 10, 0]), true);
  assert.equal(atLeast('1.9.3', [1, 10, 0]), false);
  assert.equal(atLeast('2.0.0-beta', [1, 10, 0]), true);
  assert.equal(atLeast('', [1, 10, 0]), false);
});

test('locations: single buttons, ranges, separators, errors and the limit', () => {
  const { locations, invalid, truncated } = parseLocations(
    '1/0/0-2, 2/1/3\n1/0/1 3/0-1/0;x/1/2, 1/0, 0/0/0',
  );
  assert.deepEqual(
    locations.map((l) => `${l.page}/${l.row}/${l.column}`),
    ['1/0/0', '1/0/1', '1/0/2', '2/1/3', '3/0/0', '3/1/0'],
  );
  assert.deepEqual(invalid, ['x/1/2', '1/0', '0/0/0']);
  assert.equal(truncated, false);
  const many = parseLocations('1/0-9/0-9');
  assert.equal(many.locations.length, MAX_BUTTONS);
  assert.equal(many.truncated, true);
  assert.deepEqual(parseLocations('').locations, []);
  assert.deepEqual(parseLocations(undefined).invalid, []);
  assert.deepEqual(parseLocations('1/0/5-2').invalid, ['1/0/5-2']);
  assert.deepEqual(parseLocation(' 2 / 1 / 3 '), { page: 2, row: 1, column: 3 });
  assert.equal(parseLocation('1/0'), null);
  assert.equal(parseLocation('0/0/0'), null);
});

test('variables: custom, of a connection, wrapped in $( )', () => {
  assert.deepEqual(parseVariable('salon'), { connection: 'custom', name: 'salon' });
  assert.deepEqual(parseVariable('$(custom:salon)'), { connection: 'custom', name: 'salon' });
  assert.deepEqual(parseVariable(' obs:recording '), { connection: 'obs', name: 'recording' });
  assert.deepEqual(parseVariable('internal:time_hms'), {
    connection: 'internal',
    name: 'time_hms',
  });
  for (const bad of ['', '$()', 'a b', ':x', 'x:', 'a/b'])
    assert.equal(parseVariable(bad), null, bad);
});

test('config: defaults, host cleaning, bounds', () => {
  const config = normalizeConfig({});
  assert.deepEqual(
    [config.host, config.discovery, config.httpPort, config.satellitePort, config.longPressMs],
    ['', true, 8000, 16622, 600],
  );
  assert.deepEqual(config.buttons, []);
  assert.equal(cleanHost(' http://Companion.local:8000/buttons '), 'companion.local');
  assert.equal(cleanHost('[fe80::1]'), 'fe80::1');
  assert.equal(cleanHost('fe80::1'), 'fe80::1');
  const typed = normalizeConfig({
    host: '192.168.1.20',
    http_port: '8888',
    satellite_port: 99999,
    long_press_ms: 50,
    buttons: '1/0/0-1',
    api_token: ' cpn_x ',
    language: 'de',
    discovery: false,
  });
  assert.deepEqual(
    [typed.httpPort, typed.satellitePort, typed.longPressMs, typed.buttons.length, typed.apiToken],
    [8888, 16622, 600, 2, 'cpn_x'],
  );
  assert.equal(typed.language, 'de');
  assert.equal(typed.discovery, false);
});

test('png: a valid file, and the page picture keeps the grid', () => {
  const png = encodePng(2, 1, Buffer.from([255, 0, 0, 0, 0, 255]));
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), 2);
  assert.equal(png.readUInt32BE(20), 1);
  const idat = png.indexOf('IDAT');
  const length = png.readUInt32BE(idat - 4);
  assert.deepEqual(
    [...inflateSync(png.subarray(idat + 4, idat + 4 + length))],
    [0, 255, 0, 0, 0, 0, 255],
  );
  assert.throws(() => encodePng(2, 2, Buffer.alloc(3)), /wrong size/);

  const red = Buffer.alloc(4 * 4 * 3, 0);
  for (let i = 0; i < 16; i += 1) red[i * 3] = 255;
  const picture = drawPage(
    [
      { row: 1, column: 2, bitmap: red },
      { row: 2, column: 4, bitmap: null, color: '#00ff00' },
    ],
    4,
  );
  // Rows 1-2, columns 2-4: 3 × 2 cells of 4 px, gaps of 8, margins of 12.
  assert.deepEqual([picture.width, picture.height], [12 * 2 + 3 * 4 + 2 * 8, 12 * 2 + 2 * 4 + 8]);
  assert.equal(drawPage([], 72), null);
});

test('http client: press, style, variables, probe, errors', async () => {
  const fetch = fakeCompanion();
  const api = createCompanionApi({ fetch, userAgent: 'test' });
  await api.press(ADDRESS, { page: 1, row: 0, column: 3 });
  await api.press(ADDRESS, { page: 1, row: 0, column: 3 }, 'down');
  await assert.rejects(
    api.press(ADDRESS, { page: 1, row: 0, column: 3 }, 'twice'),
    /Unknown press mode/,
  );
  await api.style(
    ADDRESS,
    { page: 1, row: 0, column: 0 },
    { text: 'Hi', bgcolor: '#ff0000', color: undefined },
  );
  await assert.rejects(
    api.style(ADDRESS, { page: 9, row: 0, column: 0 }, { text: 'Hi' }),
    (err) => err instanceof CompanionError && err.code === 'no_button',
  );
  await api.setCustomVariable(ADDRESS, 'living_room', '21 °C');
  assert.equal(fetch.state.variables.living_room, '21 °C');
  await assert.rejects(
    api.setCustomVariable(ADDRESS, 'nope', 'x'),
    (err) => err.code === 'unknown_variable',
  );
  assert.equal(
    await api.getVariable(ADDRESS, { connection: 'custom', name: 'living_room' }),
    '21 °C',
  );
  assert.equal(await api.getVariable(ADDRESS, { connection: 'obs', name: 'recording' }), null);
  assert.equal(await api.probe(ADDRESS), '07:00:00');
  assert.deepEqual(
    fetch.calls.slice(0, 4).map((c) => `${c.method} ${c.path}`),
    [
      'POST /api/location/1/0/3/press',
      'POST /api/location/1/0/3/down',
      'POST /api/location/1/0/0/style',
      'POST /api/location/9/0/0/style',
    ],
  );
  assert.deepEqual(JSON.parse(fetch.calls[2].body), { text: 'Hi', bgcolor: '#ff0000' });
  assert.equal(fetch.calls[0].headers['user-agent'], 'test');
  assert.equal(baseUrl({ host: 'fe80::1', port: 8000 }), 'http://[fe80::1]:8000');

  fetch.state.down = true;
  await assert.rejects(
    api.probe(ADDRESS),
    (err) => err.code === 'unreachable' && /ECONNREFUSED/.test(err.message),
  );
});

test('http client: the surfaces of the REST API v2 and their errors', async () => {
  const fetch = fakeCompanion();
  const api = createCompanionApi({ fetch });
  const [surface] = await api.surfaces(ADDRESS, 'cpn_valid');
  assert.equal(surface.id, 'streamdeck:AL12K1A01234');
  await api.setBrightness(ADDRESS, 'cpn_valid', surface.id, 33.6);
  assert.equal(fetch.state.surfaces[0].brightness, 34);
  assert.equal(fetch.calls.at(-1).path, '/api/v2/surfaces/v1/streamdeck:AL12K1A01234');
  await assert.rejects(api.surfaces(ADDRESS, 'bad'), (err) => err.code === 'token');
  await assert.rejects(
    api.setBrightness(ADDRESS, 'cpn_valid', 'nope', 10),
    (err) => err.code === 'unknown_surface',
  );
  fetch.state.surfaces[0].isConnected = false;
  await assert.rejects(
    api.setBrightness(ADDRESS, 'cpn_valid', surface.id, 10),
    (err) => err.code === 'surface_offline',
  );
  const off = createCompanionApi({ fetch: fakeCompanion({ restEnabled: false }) });
  await assert.rejects(off.surfaces(ADDRESS, 'cpn_valid'), (err) => err.code === 'api_disabled');
});
