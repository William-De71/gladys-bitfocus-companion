// The devices Gladys receives: the rules of the core the fake Gladys does not
// check (min / max / read_only / has_feedback everywhere, known category /
// type / unit, no poll), the names, and the states.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import {
  createButton,
  applySubState,
  buildButtonDevice,
  buildTextStates,
  buildActionState,
  buttonName,
  BUTTON_STATUS,
} from '../src/buttons.js';
import { parseSurface, buildSurfaceDevice, buildSurfaceStates, pageText } from '../src/surfaces.js';
import { subState } from './helpers/companion.js';

const gladys = {
  externalIds: (type, id) => ({
    device: `ext:t:${type}:${id}`,
    feature: (key) => `ext:t:${type}:${id}:${key}`,
  }),
};
const categories = Object.values(DEVICE_FEATURE_CATEGORIES);
const types = Object.values(DEVICE_FEATURE_TYPES).flatMap((group) => Object.values(group));
const units = Object.values(DEVICE_FEATURE_UNITS);
const SURFACE = {
  id: 'streamdeck:AL12K1A01234',
  type: 'Elgato Stream Deck XL',
  name: 'Studio',
  isConnected: true,
  brightness: 60,
  page: { id: 'x', number: 2, name: 'PAGE' },
  size: { rows: 4, columns: 8 },
};

/**
 * @description The rules every feature must follow.
 * @param {object} device - A discovered device.
 */
function checkFeatures(device) {
  assert.equal(device.should_poll, false);
  assert.equal(device.poll_frequency, undefined);
  for (const feature of device.features) {
    assert.ok(categories.includes(feature.category), feature.category);
    assert.ok(types.includes(feature.type), feature.type);
    if (feature.unit) assert.ok(units.includes(feature.unit), feature.unit);
    for (const key of ['min', 'max', 'read_only', 'has_feedback'])
      assert.notEqual(feature[key], undefined, `${feature.external_id}.${key}`);
    assert.ok(feature.min <= feature.max, feature.external_id);
    assert.ok(feature.name.length <= 100);
  }
}

test('a button: press (button/push), what was seen (button/click), its text', () => {
  const button = createButton({ page: 1, row: 0, column: 3 }, 'ext:t:button:p1-r0-c3');
  const device = buildButtonDevice(gladys, button, 'fr');
  checkFeatures(device);
  assert.equal(device.external_id, 'ext:t:button:p1-r0-c3');
  assert.deepEqual(
    device.features.map((f) => [f.external_id.split(':').at(-1), f.category, f.type, f.read_only]),
    [
      ['press', 'button', 'push', false],
      ['action', 'button', 'click', true],
      ['text', 'text', 'text', true],
    ],
  );
  assert.deepEqual(
    device.features.map((f) => f.name),
    ['Bouton 1/0/3 – Appuyer', 'Bouton 1/0/3 – Appui', 'Bouton 1/0/3 – Texte'],
  );
  // The click values cover the BUTTON_STATUS values used.
  const action = device.features[1];
  for (const value of Object.values(BUTTON_STATUS)) assert.ok(value <= action.max, value);
  // Its name takes the first line of its text once known.
  applySubState(button, subState({ text: '\\n Salon \\n21.5 °C' }), 0);
  assert.equal(buttonName(button, 'en'), 'Salon (1/0/3)');
});

test('button states: the text cleaned up, nothing before the first state, click values', () => {
  const button = createButton({ page: 1, row: 0, column: 3 }, 'k');
  assert.deepEqual(buildTextStates(gladys, button), []);
  applySubState(button, subState({ text: 'Salon\\n21.5 °C\n ok' }), 0);
  assert.deepEqual(buildTextStates(gladys, button), [
    { device_feature_external_id: 'ext:t:button:p1-r0-c3:text', text: 'Salon 21.5 °C ok' },
  ]);
  const state = (event) => buildActionState(gladys, button, event).state;
  assert.deepEqual(
    [
      state({ type: 'down' }),
      state({ type: 'up', pressType: 'short' }),
      state({ type: 'up', pressType: 'long' }),
    ],
    [39, 1, 6],
  );
});

test('SUB-STATE: presses, colors and bitmaps change only when they change', () => {
  const button = createButton({ page: 1, row: 0, column: 0 }, 'k');
  let result = applySubState(button, subState({ text: 'A', color: '#ff0000' }), 0);
  assert.deepEqual(result, { events: [], textChanged: true, imageChanged: true });
  result = applySubState(button, subState({ text: 'A', color: '#ff0000' }), 10);
  assert.deepEqual(result, { events: [], textChanged: false, imageChanged: false });
  result = applySubState(button, subState({ pressed: true, text: 'A', color: '#ff0000' }), 100);
  assert.deepEqual(result.events, [{ type: 'down', own: false }]);
  // A repeated "pressed" is the same press.
  assert.deepEqual(applySubState(button, { PRESSED: '1' }, 200).events, []);
  result = applySubState(button, { PRESSED: '0' }, 700, 600);
  assert.deepEqual(result.events, [{ type: 'up', own: false, heldMs: 600, pressType: 'long' }]);
  // A data: URL bitmap (png / webp) is not raw RGB: ignored.
  result = applySubState(button, { BITMAP: 'data:image/png;base64,AAAA' }, 800);
  assert.equal(result.imageChanged, false);
  result = applySubState(button, { BITMAP: Buffer.alloc(12).toString('base64') }, 900);
  assert.equal(result.imageChanged, true);
  assert.equal(button.bitmapVersion, 1);
});

test('a surface: brightness (switch/dimmer, %) settable, page shown as text', () => {
  const surface = parseSurface(SURFACE);
  const device = buildSurfaceDevice(gladys, surface, 'en');
  checkFeatures(device);
  assert.equal(device.external_id, 'ext:t:surface:streamdeck-AL12K1A01234');
  assert.deepEqual(
    device.features.map((f) => [
      f.external_id.split(':').at(-1),
      f.category,
      f.type,
      f.unit,
      f.read_only,
    ]),
    [
      ['brightness', 'switch', 'dimmer', 'percent', false],
      ['page', 'text', 'text', undefined, true],
    ],
  );
  assert.equal(device.features[0].name, 'Studio – Brightness');
  // "PAGE" is the name of a page nobody renamed.
  assert.deepEqual(
    buildSurfaceStates(gladys, surface, 'de').map((s) => s.text ?? s.state),
    [60, 'Seite 2'],
  );
  assert.equal(pageText({ number: 3, name: 'Lights' }, 'en'), '3 – Lights');
  assert.equal(pageText({ number: null, name: 'Gone' }, 'en'), 'Gone');
  assert.equal(pageText(null, 'en'), null);
  assert.equal(parseSurface({}), null);
  const unknown = parseSurface({ id: 'emulator:x', brightness: null, page: null });
  assert.deepEqual(buildSurfaceStates(gladys, unknown), []);
  assert.equal(unknown.name, 'emulator:x');
});
