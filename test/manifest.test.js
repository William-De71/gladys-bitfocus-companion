import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';

import { TRIGGERS, SCENE_ACTIONS, PRESS_MODES, CONNECTION } from '../src/events.js';
import { ACTIONS, MDNS_SERVICE } from '../src/app.js';
import { WIDGETS, BUTTON_SETTINGS } from '../src/widgets.js';
import { PRESS_TYPES } from '../src/buttons.js';
import { AUTO_LANGUAGE } from '../src/config.js';
import { LANGUAGES } from '../src/i18n.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const manifest = read('../gladys-assistant-integration.json');
const pkg = read('../package.json');
const byKey = (list) => new Map(list.map((entry) => [entry.key, entry]));
const values = (field) => field.options.map((option) => option.value);
const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const REPO = 'William-De71/gladys-bitfocus-companion';

test('a device integration, in lockstep with package.json, at 0.x until 1.0.0 is decided', () => {
  assert.equal(manifest.type, 'device');
  assert.equal(manifest.name, 'Bitfocus Companion');
  assert.equal(manifest.version, pkg.version);
  assert.match(pkg.version, /^0\./);
  assert.equal(
    manifest.docker_image,
    `ghcr.io/william-de71/gladys-bitfocus-companion:${pkg.version}`,
  );
  assert.equal(manifest.cover_image, `https://raw.githubusercontent.com/${REPO}/main/cover.jpg`);
  assert.equal(pkg.license, 'Apache-2.0');
  assert.equal(pkg.name, 'gladys-bitfocus-companion');
  // zlib.crc32 (the PNG encoder) exists from Node 22.2.
  assert.equal(pkg.engines.node, '>=22.2.0');
  assert.deepEqual(Object.keys(pkg.dependencies), ['@gladysassistant/integration-sdk']);
});

test('local transport; the only permission is the mDNS browse of the Companion satellite service', () => {
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.network_discovery, [{ type: 'mdns', service: MDNS_SERVICE }]);
  assert.equal(MDNS_SERVICE, '_comp-sat-tcp._tcp');
  for (const key of ['location', 'network_wake', 'containers', 'webhooks', 'countries'])
    assert.equal(manifest[key], undefined, key);
  assert.match(source('../src/app.js'), /scanNetwork\('mdns'/);
  assert.doesNotMatch(source('../src/app.js'), /publishTransports|GLADYS_PREFER_LOCAL/);
  // Only the HTTP client talks HTTP, only satellite.js opens sockets.
  for (const file of [
    'app',
    'buttons',
    'surfaces',
    'events',
    'widgets',
    'png',
    'state',
    'config',
    'i18n',
    'locations',
    'protocol',
  ]) {
    assert.doesNotMatch(source(`../src/${file}.js`), /fetch\(|node:https?|node:net/, file);
  }
});

test('Gladys 5.3.0, two shelves, keywords', () => {
  assert.equal(manifest.gladys_version, '>=5.3.0');
  assert.deepEqual(manifest.categories, ['protocols', 'multimedia']);
  const keywords = manifest.keywords.map((keyword) => keyword.trim().toLowerCase());
  assert.ok(keywords.length >= 1 && keywords.length <= 10);
  keywords.forEach((keyword) => assert.ok(keyword.length >= 2 && keyword.length <= 30, keyword));
  assert.equal(new Set(keywords).size, keywords.length);
  assert.ok(keywords.includes('stream deck'));
});

test('the setting Companion needs is said where the user configures', () => {
  const config = byKey(manifest.config_schema);
  assert.match(config.get('intro').description.en, /Enable Button Subscriptions API/);
  assert.match(config.get('surfaces_section').description.en, /REST API.*"write" scope/);
  assert.equal(config.get('api_token').type, 'secret');
  assert.match(
    byKey(manifest.scene_actions).get('set_button_style').description.en,
    /Allow API to modify style/,
  );
});

test('declares exactly the scene triggers, actions and widgets the code handles', () => {
  const app = source('../src/app.js');
  assert.deepEqual(
    manifest.scene_triggers.map((t) => t.key),
    Object.values(TRIGGERS),
  );
  assert.deepEqual(
    manifest.scene_actions.map((a) => a.key),
    Object.values(SCENE_ACTIONS),
  );
  assert.deepEqual(
    manifest.widgets.map((w) => w.key),
    Object.values(WIDGETS),
  );
  for (const key of Object.keys(WIDGETS))
    assert.match(app, new RegExp(`onWidgetGet\\(WIDGETS\\.${key}`), key);
  for (const key of Object.keys(SCENE_ACTIONS))
    assert.match(app, new RegExp(`onSceneAction\\(SCENE_ACTIONS\\.${key}`), key);
  assert.deepEqual(
    manifest.actions.map((a) => a.key),
    Object.values(ACTIONS),
  );
  for (const key of Object.keys(ACTIONS))
    assert.match(app, new RegExp(`onAction\\(ACTIONS\\.${key}`), key);
  const triggers = byKey(manifest.scene_triggers);
  for (const key of ['button_pressed', 'button_released']) {
    const trigger = triggers.get(key);
    const variables = trigger.variables.map((v) => v.key);
    assert.deepEqual(variables.slice(0, 6), [
      'device',
      'location',
      'page',
      'row',
      'column',
      'text',
    ]);
    for (const field of trigger.fields) {
      assert.ok(variables.includes(field.key), `${key}.${field.key}`);
      assert.ok(!field.required, `${key}: empty = every one`);
    }
    assert.equal(trigger.fields[0].source, 'devices');
  }
  assert.deepEqual(
    values(byKey(triggers.get('button_released').fields).get('press_type')),
    Object.values(PRESS_TYPES),
  );
  assert.deepEqual(
    values(byKey(triggers.get('connection_changed').fields).get('state')),
    Object.values(CONNECTION),
  );
});

test('the scene actions, the widget and the configuration mirror the code', () => {
  const actions = byKey(manifest.scene_actions);
  assert.deepEqual(
    values(byKey(actions.get('press_button').fields).get('mode')),
    Object.values(PRESS_MODES),
  );
  for (const key of ['press_button', 'set_button_style']) {
    assert.deepEqual(
      actions
        .get(key)
        .fields.slice(0, 2)
        .map((f) => [f.key, f.source, f.required]),
      [
        ['device', 'devices', false],
        ['location', undefined, false],
      ],
    );
  }
  assert.deepEqual(
    actions.get('read_variable').outputs.map((o) => [o.key, o.type]),
    [
      ['found', 'boolean'],
      ['value', 'string'],
    ],
  );
  for (const action of manifest.scene_actions) {
    for (const field of action.fields)
      assert.ok(!field.required || field.key === 'name', `${action.key}.${field.key}`);
  }
  const [widget] = manifest.widgets;
  assert.deepEqual(
    widget.settings.map((s) => [s.key, s.type, s.source]),
    [['page', 'number', undefined], ...BUTTON_SETTINGS.map((key) => [key, 'select', 'devices'])],
  );
  const config = byKey(manifest.config_schema);
  assert.deepEqual(
    [
      'host',
      'discovery',
      'http_port',
      'satellite_port',
      'buttons',
      'long_press_ms',
      'api_token',
    ].map((key) => [config.get(key).type, config.get(key).default]),
    [
      ['string', undefined],
      ['boolean', true],
      ['number', 8000],
      ['number', 16622],
      ['string', undefined],
      ['number', 600],
      ['secret', undefined],
    ],
  );
  assert.deepEqual(values(config.get('language')), [AUTO_LANGUAGE, ...LANGUAGES]);
  assert.ok(config.get('intro').links.every((link) => link.url.startsWith('https://')));
});

test('limits of the store: counts, timeouts, sizes', () => {
  assert.ok(manifest.widgets.length >= 1 && manifest.widgets.length <= 5);
  for (const trigger of manifest.scene_triggers) {
    assert.ok((trigger.fields ?? []).length <= 10 && trigger.variables.length <= 20, trigger.key);
  }
  for (const action of [...manifest.scene_actions, ...manifest.actions]) {
    assert.ok(action.timeout_seconds >= 5 && action.timeout_seconds <= 120, action.key);
  }
  for (const widget of manifest.widgets) {
    assert.ok(widget.action_timeout_seconds <= 120);
    assert.ok(widget.settings.length <= 10);
  }
  const size = statSync(new URL('../gladys-assistant-integration.json', import.meta.url)).size;
  assert.ok(size < 100 * 1024, `${size} bytes`);
  const cover = readFileSync(new URL('../cover.jpg', import.meta.url));
  assert.ok(cover.length < 150 * 1024, `cover.jpg: ${cover.length} bytes`);
  assert.equal(cover.readUInt16BE(0), 0xffd8, 'cover.jpg is a JPEG');
});
