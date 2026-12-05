// The whole integration against the fake Gladys of the SDK, a made-up HTTP
// Companion and a Satellite connector driven by hand
// (test/helpers/companion.js): devices, presses (short, long, Gladys' own),
// texts, triggers, scene actions, the widget and its picture, surfaces,
// discovery by mDNS, a lost connection, "Test the connection".

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { validateWidgetContent, validateWidgetImage } from '@gladysassistant/integration-sdk';

import { createApp, LOST_GRACE_MS, TEXT_GAP_MS, OWN_PRESS_MS } from '../src/app.js';
import { createCompanionApi } from '../src/companion-api.js';
import { fakeCompanion, fakeSatellite, subState, bitmap } from './helpers/companion.js';

const T0 = Date.parse('2026-12-05T07:00:00Z');
const BUTTON = (id) => `ext:test-integration:button:${id}`;
const B103 = BUTTON('p1-r0-c3');
const SURFACE = 'ext:test-integration:surface:streamdeck-AL12K1A01234';
const MDNS = [
  {
    name: 'Companion (studio)',
    host: 'studio.local',
    addresses: ['fe80::2', '192.168.1.30'],
    port: 16622,
    txt: ['id=abc', 'version=5.1.3', 'protocolVersion=1.14.0'],
  },
];

async function start({
  config = { host: '192.168.1.20', buttons: '1/0/3, 1/1/0, 2/0/0', language: 'en' },
  fetch = fakeCompanion(),
  scan = MDNS,
  statePath = null,
  created = true,
  ready = true,
} = {}) {
  const clock = { now: T0 };
  const satellite = fakeSatellite();
  const gladys = createFakeGladys({ config: { ...config }, scanResults: { mdns: scan } });
  const app = createApp(gladys, {
    api: createCompanionApi({ fetch }),
    satellite,
    now: () => clock.now,
    statePath,
    tickMs: 0,
    timezone: 'Europe/Paris',
  });
  await gladys.connect();
  await app.idle();
  const link = () => satellite.last();
  const settle = async () => {
    await app.idle();
  };
  if (ready && link()) {
    link().ready();
    await settle();
  }
  if (created) {
    for (const device of gladys.fake.discoveredDevices) await gladys.fake.deviceCreated(device);
    await settle();
  }
  const send = async (location, params, advanceMs = 0) => {
    clock.now += advanceMs;
    link().state(location, params);
    await settle();
  };
  const advance = async (ms) => {
    clock.now += ms;
    await app.tick();
    await settle();
  };
  const statesOf = (feature) =>
    gladys.fake.states
      .filter((s) => s.device_feature_external_id === feature)
      .map((s) => s.text ?? s.state);
  const events = (key) => gladys.fake.sceneEvents.filter((e) => e.key === key).map((e) => e.data);
  return { gladys, app, fetch, satellite, link, clock, send, advance, statesOf, events, settle };
}

test('a typed address: one Satellite connection following the buttons, one device per button', async () => {
  const { gladys, link, app } = await start();
  assert.deepEqual(link().address, { host: '192.168.1.20', port: 16622 });
  assert.deepEqual(link().followed, ['1/0/3', '1/1/0', '2/0/0']);
  assert.deepEqual(gladys.fake.scans, [], 'no mDNS scan with an address typed');
  const devices = gladys.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((d) => [d.name, d.external_id]),
    [
      ['Button 1/0/3', B103],
      ['Button 1/1/0', BUTTON('p1-r1-c0')],
      ['Button 2/0/0', BUTTON('p2-r0-c0')],
    ],
  );
  assert.deepEqual(devices[0].params, [{ name: 'COMPANION_LOCATION', value: '1/0/3' }]);
  assert.deepEqual(gladys.fake.connectionStatus, {
    connected: true,
    message: {
      en: 'Companion 5.1.3 connected: 3 button(s) followed, 0 surface(s).',
      fr: 'Companion 5.1.3 connecté : 3 bouton(s) suivi(s), 0 surface(s).',
      de: 'Companion 5.1.3 verbunden: 3 Taste(n) verfolgt, 0 Oberfläche(n).',
      es: 'Companion 5.1.3 conectado: 3 botón(es) seguido(s), 0 superficie(s).',
    },
  });
  app.stop();
  assert.equal(link().closed, true);
});

test('presses seen live: down at once, then a short or a long press, every press counted', async () => {
  const { send, statesOf, events, app } = await start();
  await send('1/0/3', subState({ text: 'Lights' }));
  await send('1/0/3', subState({ pressed: true, text: 'Lights' }), 1000);
  await send('1/0/3', subState({ text: 'Lights' }), 120);
  await send('1/0/3', subState({ pressed: true, text: 'Lights' }), 1000);
  await send('1/0/3', subState({ text: 'Lights' }), 150);
  await send('1/0/3', subState({ pressed: true, text: 'Lights' }), 1000);
  await send('1/0/3', subState({ text: 'Lights' }), 900);
  // ON_PRESS 39, CLICK 1 twice (never deduplicated), LONG_CLICK 6.
  assert.deepEqual(statesOf(`${B103}:action`), [39, 1, 39, 1, 39, 6]);
  assert.deepEqual(events('button_pressed').length, 3);
  assert.deepEqual(
    events('button_released').map((e) => [e.press_type, e.held_ms]),
    [
      ['short', 120],
      ['short', 150],
      ['long', 900],
    ],
  );
  assert.deepEqual(events('button_pressed')[0], {
    device: B103,
    location: '1/0/3',
    page: 1,
    row: 0,
    column: 3,
    text: 'Lights',
  });
  app.stop();
});

test('a button not created as a device gives neither states nor events', async () => {
  const { send, statesOf, gladys, app } = await start({ created: false });
  await send('1/0/3', subState({ pressed: true }));
  await send('1/0/3', subState(), 100);
  assert.deepEqual(statesOf(`${B103}:action`), []);
  assert.deepEqual(gladys.fake.sceneEvents, []);
  app.stop();
});

test("Gladys' own presses are not reported back: no state, no event (no loop)", async () => {
  const { gladys, fetch, send, statesOf, events, clock, app } = await start();
  const device = gladys.fake.discoveredDevices[0];
  const press = device.features.find((f) => f.external_id.endsWith(':press'));
  assert.deepEqual(await gladys.fake.setValue(device, press, 1), { success: true });
  assert.equal(fetch.calls.at(-1).path, '/api/location/1/0/3/press');
  await send('1/0/3', subState({ pressed: true }), 50);
  await send('1/0/3', subState(), 50);
  await gladys.fake.sceneAction('press_button', { location: '1/0/3', mode: 'down' });
  await send('1/0/3', subState({ pressed: true }), 50);
  // The up of a "down" made by Gladys is Gladys' own too, however late.
  await gladys.fake.sceneAction('press_button', { location: '1/0/3', mode: 'up' });
  await send('1/0/3', subState(), OWN_PRESS_MS * 2);
  assert.deepEqual(statesOf(`${B103}:action`), []);
  assert.deepEqual(events('button_pressed'), []);
  // A press on the Stream Deck once the mark is over is the user's.
  clock.now += OWN_PRESS_MS;
  await send('1/0/3', subState({ pressed: true }));
  assert.deepEqual(statesOf(`${B103}:action`), [39]);
  app.stop();
});

test('the text of a button: published at once, then at most every 10 s, the last one wins', async () => {
  const { send, statesOf, advance, app } = await start();
  await send('1/0/3', subState({ text: 'Salon\\n21.5 °C' }));
  await send('1/0/3', subState({ text: 'Salon\\n21.6 °C' }), 1000);
  await send('1/0/3', subState({ text: 'Salon\\n21.7 °C' }), 1000);
  assert.deepEqual(statesOf(`${B103}:text`), ['Salon 21.5 °C']);
  await advance(TEXT_GAP_MS);
  assert.deepEqual(statesOf(`${B103}:text`), ['Salon 21.5 °C', 'Salon 21.7 °C']);
  app.stop();
});

test('scene action: press a button by device, by location, held and released', async () => {
  const { gladys, fetch, app } = await start();
  assert.deepEqual(await gladys.fake.sceneAction('press_button', { device: B103 }), {
    success: true,
  });
  await gladys.fake.sceneAction('press_button', { location: '3/2/1', mode: 'down' });
  await gladys.fake.sceneAction('press_button', { location: '3/2/1', mode: 'up' });
  assert.deepEqual(
    fetch.calls.slice(-3).map((c) => c.path),
    ['/api/location/1/0/3/press', '/api/location/3/2/1/down', '/api/location/3/2/1/up'],
  );
  const missing = await gladys.fake.sceneAction('press_button', {});
  assert.equal(missing.success, false);
  assert.match(missing.error, /page\/row\/column/);
  const unknown = await gladys.fake.sceneAction('press_button', { device: 'ext:x:button:nope' });
  assert.match(unknown.error, /Unknown Companion button/);
  app.stop();
});

test('scene actions: set and read variables', async () => {
  const { gladys, fetch, app } = await start();
  assert.deepEqual(
    await gladys.fake.sceneAction('set_variable', { name: 'living_room', value: '21,5 °C' }),
    { success: true },
  );
  assert.equal(fetch.state.variables.living_room, '21,5 °C');
  const unknown = await gladys.fake.sceneAction('set_variable', { name: 'nope', value: 'x' });
  assert.match(unknown.error, /no custom variable "nope": create it in Variables/);
  const module = await gladys.fake.sceneAction('set_variable', {
    name: 'obs:recording',
    value: '1',
  });
  assert.match(module.error, /Only a custom variable/);
  assert.deepEqual(
    await gladys.fake.sceneAction('read_variable', { name: '$(custom:living_room)' }),
    { success: true, data: { outputs: { found: true, value: '21,5 °C' } } },
  );
  assert.deepEqual(await gladys.fake.sceneAction('read_variable', { name: 'internal:time_hms' }), {
    success: true,
    data: { outputs: { found: true, value: '07:00:00' } },
  });
  assert.deepEqual(await gladys.fake.sceneAction('read_variable', { name: 'obs:recording' }), {
    success: true,
    data: { outputs: { found: false, value: '' } },
  });
  app.stop();
});

test('scene action: change the text and colors of a button', async () => {
  const { gladys, fetch, app } = await start();
  assert.deepEqual(
    await gladys.fake.sceneAction('set_button_style', {
      device: B103,
      text: 'On',
      background: '#00FF00',
      text_color: '',
    }),
    { success: true },
  );
  assert.deepEqual(JSON.parse(fetch.calls.at(-1).body), { text: 'On', bgcolor: '#00FF00' });
  const nothing = await gladys.fake.sceneAction('set_button_style', { device: B103 });
  assert.match(nothing.error, /Nothing to change/);
  const bad = await gladys.fake.sceneAction('set_button_style', {
    device: B103,
    background: 'red',
  });
  assert.match(bad.error, /Not a color/);
  const empty = await gladys.fake.sceneAction('set_button_style', { location: '9/9/9', text: 'x' });
  assert.match(empty.error, /No button at 9\/9\/9/);
  app.stop();
});

test('subscriptions off, or a Companion too old: said in the status, the widget and the test', async () => {
  const { gladys, link, app, settle } = await start({ ready: false });
  link().ready({ subscriptions: false });
  await settle();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /Enable Button Subscriptions API/);
  const widget = await gladys.fake.widgetGet('page', { settings: { page: 1 } });
  assert.match(widget.data.content.components[0].text, /Enable Button Subscriptions API/);
  const result = await gladys.fake.action('test_connection');
  assert.match(result.data.message.en, /Satellite API \(port 16622\): Companion 5\.1\.3/);
  link().drop();
  link().ready({ api: '1.7.0', supported: false, subscriptions: false, version: '3.4.0' });
  await settle();
  assert.match(gladys.fake.connectionStatus.message.en, /Companion 3\.4\.0 is too old/);
  app.stop();
});

test('a lost connection: reported, then a scene event after 30 s, and another when back', async () => {
  const { gladys, link, advance, events, settle, app } = await start();
  link().drop('ECONNRESET');
  await settle();
  assert.match(
    gladys.fake.connectionStatus.message.en,
    /unreachable at 192\.168\.1\.20:16622 \(ECONNRESET\)/,
  );
  await advance(LOST_GRACE_MS - 5000);
  assert.deepEqual(events('connection_changed'), []);
  await advance(5000);
  assert.deepEqual(events('connection_changed'), [
    { state: 'lost', address: '192.168.1.20:16622', version: '5.1.3', error: 'ECONNRESET' },
  ]);
  await advance(60000);
  assert.equal(events('connection_changed').length, 1, 'fired once');
  link().ready();
  await settle();
  assert.deepEqual(events('connection_changed')[1], {
    state: 'back',
    address: '192.168.1.20:16622',
    version: '5.1.3',
    error: '',
  });
  app.stop();
});

test('no address: Companion found by mDNS through Gladys, kept in /data for the next start', async () => {
  const statePath = join(mkdtempSync(join(tmpdir(), 'companion-')), 'state.json');
  const first = await start({ config: { buttons: '1/0/0' }, statePath });
  assert.deepEqual(
    first.gladys.fake.scans.map((s) => s.type),
    ['mdns'],
  );
  assert.deepEqual(first.link().address, { host: '192.168.1.30', port: 16622 });
  assert.equal(JSON.parse(readFileSync(statePath, 'utf8')).found.version, '5.1.3');
  assert.equal(statSync(statePath).mode & 0o777, 0o600);
  first.app.stop();
  // Next start: connected at once to the address kept, before any scan answers.
  const second = await start({ config: { buttons: '1/0/0' }, statePath, scan: [] });
  assert.deepEqual(second.satellite.links[0].address, { host: '192.168.1.30', port: 16622 });
  second.app.stop();
  // Nothing found, nothing kept: the status says what to do.
  const none = await start({ config: { buttons: '1/0/0' }, scan: [] });
  assert.equal(none.satellite.links.length, 0);
  assert.match(none.gladys.fake.connectionStatus.message.en, /^Companion not found/);
  assert.match((await none.gladys.fake.action('test_connection')).data.message.fr, /introuvable/);
  none.app.stop();
});

test('changing the buttons follows the new ones; changing the address moves the connection', async () => {
  const { gladys, link, satellite, app } = await start();
  await gladys.fake.configUpdated({ host: '192.168.1.20', buttons: '1/0/0-1', language: 'en' });
  await app.idle();
  assert.deepEqual(link().followed, ['1/0/0', '1/0/1']);
  assert.deepEqual(
    gladys.fake.discoveredDevices.map((d) => d.name),
    ['Button 1/0/0', 'Button 1/0/1'],
  );
  await gladys.fake.configUpdated({ host: '10.0.0.5', satellite_port: 16000, buttons: '1/0/0' });
  await app.idle();
  assert.equal(satellite.links.length, 2);
  assert.equal(satellite.links[0].closed, true);
  assert.deepEqual(link().address, { host: '10.0.0.5', port: 16000 });
  app.stop();
});

test('the page widget: the picture of the page, the connection, the buttons to press', async () => {
  const { gladys, send, app } = await start();
  const settings = { page: 1, button_1: B103, button_2: BUTTON('nope') };
  let widget = (await gladys.fake.widgetGet('page', { settings, language: 'fr' })).data.content;
  assert.deepEqual(validateWidgetContent(widget), []);
  assert.equal(widget.components[0].text, 'En attente des boutons de la page 1…');

  await send(
    '1/0/3',
    subState({ text: 'Lumières', color: '#ff8800', bitmap: bitmap([255, 136, 0]) }),
  );
  await send('1/1/0', subState({ bitmap: bitmap([0, 0, 0]) }));
  assert.ok(gladys.fake.widgetRefreshes.includes('page'));
  widget = (await gladys.fake.widgetGet('page', { settings, language: 'fr' })).data.content;
  assert.deepEqual(validateWidgetContent(widget), []);
  const [image, status, button] = widget.components;
  assert.match(image.key, /^page-1-[0-9a-f]{16}$/);
  assert.equal(image.alt, 'Boutons de la page 1 de Companion');
  assert.deepEqual(status.items[0], {
    label: 'Companion',
    value: 'Connecté 5.1.3',
    color: 'success',
  });
  assert.deepEqual(button, {
    type: 'button',
    label: 'Lumières',
    icon: 'square',
    style: 'secondary',
    device_feature: `${B103}:press`,
    value: 1,
  });
  assert.equal(widget.components.length, 3, 'an unknown button setting is left out');
  const reply = await gladys.fake.widgetGetImage(image.key);
  const png = Buffer.from(reply.data.image, 'base64');
  assert.deepEqual(validateWidgetImage(reply.data.image), []);
  // Rows 0-1, columns 0-3 of page 1: 4 × 2 buttons of 72 px.
  assert.deepEqual(
    [png.readUInt32BE(16), png.readUInt32BE(20)],
    [24 + 4 * 72 + 3 * 8, 24 + 2 * 72 + 8],
  );
  // The same bitmaps: the same key (cached); a new bitmap: a new key.
  await send(
    '1/0/3',
    subState({ text: 'Lumières', color: '#ff8800', bitmap: bitmap([255, 136, 0]) }),
  );
  const same = (await gladys.fake.widgetGet('page', { settings, language: 'fr' })).data.content;
  assert.equal(same.components[0].key, image.key);
  await send(
    '1/0/3',
    subState({ text: 'Lumières', color: '#00ff00', bitmap: bitmap([0, 255, 0]) }),
  );
  const changed = (await gladys.fake.widgetGet('page', { settings, language: 'fr' })).data.content;
  assert.notEqual(changed.components[0].key, image.key);

  const empty = (await gladys.fake.widgetGet('page', { settings: { page: 7 } })).data.content;
  assert.match(empty.components[0].text, /No button of page 7 is followed/);
  const missing = await gladys.fake.widgetGetImage('page-1-0000000000000000');
  assert.equal(missing.success, false);
  app.stop();
});

test('the widget when Companion is unreachable', async () => {
  const { gladys, link, settle, app } = await start();
  link().drop();
  await settle();
  const widget = (await gladys.fake.widgetGet('page', { settings: { page: 1 } })).data.content;
  assert.deepEqual(validateWidgetContent(widget), []);
  assert.match(widget.components[0].text, /cannot reach Companion/);
  assert.deepEqual(widget.components.at(-1).items[0].value, 'Disconnected');
  app.stop();
});

test('surfaces with a REST token: one device each, brightness read and set, page shown', async () => {
  const fetch = fakeCompanion();
  const { gladys, statesOf, app, advance } = await start({
    config: { host: '192.168.1.20', buttons: '1/0/3', api_token: 'cpn_valid', language: 'fr' },
    fetch,
  });
  const surface = gladys.fake.discoveredDevices.find((d) => d.external_id === SURFACE);
  assert.equal(surface.name, 'Desk');
  assert.equal(surface.model, 'Elgato Stream Deck MK.2');
  assert.deepEqual(surface.params, [
    { name: 'COMPANION_SURFACE_ID', value: 'streamdeck:AL12K1A01234' },
  ]);
  assert.deepEqual(statesOf(`${SURFACE}:brightness`), [80]);
  assert.deepEqual(statesOf(`${SURFACE}:page`), ['1 – Home']);
  const brightness = surface.features.find((f) => f.external_id.endsWith(':brightness'));
  assert.deepEqual(await gladys.fake.setValue(surface, brightness, 20), { success: true });
  assert.equal(fetch.state.surfaces[0].brightness, 20);
  assert.deepEqual(statesOf(`${SURFACE}:brightness`), [80, 20]);
  // Unplugged: refused with a clear message, kept as a device.
  fetch.state.surfaces[0].isConnected = false;
  const refused = await gladys.fake.setValue(surface, brightness, 50);
  assert.match(refused.error, /not connected to Companion/);
  fetch.state.surfaces = [];
  await advance(30000);
  assert.ok(gladys.fake.discoveredDevices.some((d) => d.external_id === SURFACE));
  const result = await gladys.fake.action('test_connection');
  assert.match(result.data.message.fr, /Surfaces \(API REST\) : Desk \(déconnectée\)/);
  app.stop();
});

test('surfaces: a refused token and a REST API turned off are explained', async () => {
  const bad = await start({
    config: { host: '192.168.1.20', buttons: '1/0/3', api_token: 'cpn_wrong' },
  });
  assert.equal(bad.gladys.fake.discoveredDevices.length, 1);
  assert.match(
    (await bad.gladys.fake.action('test_connection')).data.message.en,
    /the API token is refused \(it needs the "write" scope\)/,
  );
  bad.app.stop();
  const off = await start({
    config: { host: '192.168.1.20', buttons: '1/0/3', api_token: 'cpn_valid' },
    fetch: fakeCompanion({ restEnabled: false }),
  });
  assert.match(
    (await off.gladys.fake.action('test_connection')).data.message.de,
    /die REST-API ist aus: Settings → Protocols → REST API/,
  );
  off.app.stop();
});

test('"Test the connection": both APIs, the buttons, what was not understood', async () => {
  const fetch = fakeCompanion();
  const { gladys, send, app } = await start({
    config: { host: '192.168.1.20', buttons: '1/0/3, 1/1/0, x/y, 1/9' },
    fetch,
  });
  await send('1/0/3', subState());
  const { message } = (await gladys.fake.action('test_connection')).data;
  assert.equal(
    message.en,
    [
      'Companion: 192.168.1.20 (typed)',
      'HTTP API (port 8000): OK, Companion clock 07:00:00.',
      'Satellite API (port 16622): Companion 5.1.3, protocol 1.14.0.',
      'Buttons followed: 2 (1 answered).',
      'Not understood, ignored: x/y, 1/9.',
      'Surfaces: no API token (optional, for the brightness).',
    ].join('\n'),
  );
  fetch.state.down = true;
  const down = (await gladys.fake.action('test_connection')).data.message.en;
  assert.match(down, /HTTP API \(port 8000\): Companion unreachable \(ECONNREFUSED\)/);
  app.stop();
});

test('the language of the names follows the widgets when automatic', async () => {
  const { gladys, app } = await start({ config: { host: '192.168.1.20', buttons: '1/0/3' } });
  // Europe/Paris before any widget.
  assert.equal(gladys.fake.discoveredDevices[0].name, 'Bouton 1/0/3');
  await gladys.fake.widgetGet('page', { settings: { page: 1 }, language: 'de' });
  await app.idle();
  assert.equal(gladys.fake.discoveredDevices[0].name, 'Taste 1/0/3');
  assert.equal(gladys.fake.discoveredDevices[0].features[0].name, 'Taste 1/0/3 – Drücken');
  app.stop();
});
