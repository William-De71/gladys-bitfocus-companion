// -----------------------------------------------------------------------------
// The buttons of Companion followed by Gladys: one device per button, its
// model fed by the SUB-STATE messages of the Satellite connection.
//
// Features (keys, categories, types and bounds are forever, see
// test/structure.test.js):
//   - press   button / push    Gladys presses the button (HTTP API): the
//                              dashboard, a scene, the widget;
//   - action  button / click   what the user did on the button, the values
//                              of the Gladys core (BUTTON_STATUS): 39 when it
//                              goes down (ON_PRESS), 1 for a short press
//                              released (CLICK), 6 for a long one
//                              (LONG_CLICK); a device-value scene reacts to it;
//   - text    text / text      the text drawn on the button.
//
// Presses Gladys made itself (press feature, scene action, widget) are not
// reported back as `action` states nor scene events: a scene reacting to a
// button and pressing it would otherwise loop.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
} from '@gladysassistant/integration-sdk';
import { formatLocation } from './locations.js';
import { subIdOf } from './satellite.js';
import { decodeText, isTrue } from './protocol.js';
import { t } from './i18n.js';

const DEVICE_TYPE = 'button';
// Values of BUTTON_STATUS in server/utils/constants.js of the Gladys core.
const BUTTON_STATUS = { CLICK: 1, LONG_CLICK: 6, ON_PRESS: 39 };
const PRESS_TYPES = { SHORT: 'short', LONG: 'long' };
const DEFAULT_LONG_PRESS_MS = 600;
const MAX_TEXT = 200;

const FEATURES = [
  {
    key: 'press',
    category: CATEGORIES.BUTTON,
    type: TYPES.BUTTON.PUSH,
    min: 0,
    max: 1,
    read_only: false,
    has_feedback: false,
  },
  {
    key: 'action',
    category: CATEGORIES.BUTTON,
    type: TYPES.BUTTON.CLICK,
    min: 0,
    max: 50,
    read_only: true,
    has_feedback: false,
  },
  {
    key: 'text',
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
 * @description The platform id of a button: "p1-r0-c3".
 * @param {{page: number, row: number, column: number}} location - The button.
 * @returns {string} The id.
 */
const platformIdOf = (location) => `p${location.page}-r${location.row}-c${location.column}`;

/**
 * @description The external ids of a button.
 * @param {object} gladys - The SDK client (externalIds).
 * @param {{page: number, row: number, column: number}} location - The button.
 * @returns {{device: string, feature: Function}} The ids.
 */
const idsOf = (gladys, location) => gladys.externalIds(DEVICE_TYPE, platformIdOf(location));

/**
 * @description A new button model.
 * @param {{page: number, row: number, column: number}} location - The button.
 * @param {string} key - The device external id.
 * @returns {object} The model.
 */
function createButton(location, key) {
  return {
    location,
    key,
    subId: subIdOf(location),
    seen: false,
    type: 'BUTTON',
    text: '',
    color: null,
    textColor: null,
    pressed: false,
    pressedAt: null,
    bitmap: null,
    bitmapVersion: 0,
    // Until this time, a press is Gladys' own (no state, no event).
    ownUntil: 0,
    own: false,
  };
}

/**
 * @description The first line of the text of a button, cleaned up.
 * @param {string} text - The text.
 * @returns {string} The line.
 */
const firstLine = (text) =>
  String(text ?? '')
    .split(/\\n|\n/)
    .map((line) => line.trim())
    .find(Boolean) ?? '';

/**
 * @description The whole text of a button on one line ("Good night").
 * @param {string} text - The text, with \\n or real line breaks.
 * @returns {string} The line.
 */
const oneLine = (text) =>
  String(text ?? '')
    .replace(/\\n|\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @description The name of a button as Gladys shows it.
 * @param {object} button - The model.
 * @param {string} language - The language.
 * @returns {string} "Living room (1/0/3)" or "Button 1/0/3".
 */
function buttonName(button, language = 'en') {
  const where = formatLocation(button.location);
  const line = firstLine(button.text).slice(0, 60);
  return line ? `${line} (${where})` : t('buttonName', language, { location: where });
}

/**
 * @description Apply a SUB-STATE to a button.
 * @param {object} button - The model.
 * @param {object} params - The parameters of the message.
 * @param {number} now - Now, in ms.
 * @param {number} [longPressMs] - Threshold of a long press.
 * @returns {{events: object[], textChanged: boolean, imageChanged: boolean}}
 *   `events`: `{ type: 'down' }` and `{ type: 'up', heldMs, pressType }`,
 *   with `own: true` when Gladys pressed it.
 */
function applySubState(button, params, now, longPressMs = DEFAULT_LONG_PRESS_MS) {
  const events = [];
  const previousText = button.text;
  let imageChanged = false;
  button.seen = true;
  if (typeof params.TYPE === 'string') button.type = params.TYPE;
  if (params.TEXT !== undefined) button.text = decodeText(params.TEXT).slice(0, 1000);
  for (const [param, field] of [
    ['COLOR', 'color'],
    ['TEXTCOLOR', 'textColor'],
  ]) {
    if (typeof params[param] === 'string' && params[param] !== button[field]) {
      button[field] = params[param];
      imageChanged = true;
    }
  }
  if (typeof params.BITMAP === 'string' && !params.BITMAP.startsWith('data:')) {
    const bitmap = Buffer.from(params.BITMAP, 'base64');
    if (!button.bitmap || !bitmap.equals(button.bitmap)) {
      button.bitmap = bitmap;
      button.bitmapVersion += 1;
      imageChanged = true;
    }
  }
  const pressed = params.PRESSED !== undefined ? isTrue(params.PRESSED) : button.pressed;
  if (pressed && !button.pressed) {
    button.pressed = true;
    button.pressedAt = now;
    button.own = now <= button.ownUntil;
    events.push({ type: 'down', own: button.own });
  } else if (!pressed && button.pressed) {
    button.pressed = false;
    const heldMs = Math.max(0, now - (button.pressedAt ?? now));
    events.push({
      type: 'up',
      own: button.own,
      heldMs,
      pressType: heldMs >= longPressMs ? PRESS_TYPES.LONG : PRESS_TYPES.SHORT,
    });
    button.own = false;
    button.pressedAt = null;
  }
  return { events, textChanged: button.text !== previousText, imageChanged };
}

/**
 * @description The device offered on the Discovery screen.
 * @param {object} gladys - The SDK client.
 * @param {object} button - The model.
 * @param {string} [language] - The language of the names.
 * @returns {object} The device.
 */
function buildButtonDevice(gladys, button, language = 'en') {
  const ids = idsOf(gladys, button.location);
  const name = buttonName(button, language);
  return {
    name: name.slice(0, 100),
    external_id: ids.device,
    model: 'Companion button',
    should_poll: false,
    params: [{ name: 'COMPANION_LOCATION', value: formatLocation(button.location) }],
    features: FEATURES.map(({ key, ...fields }) => ({
      ...fields,
      name: `${name} – ${t(`feature_${key}`, language)}`.slice(0, 100),
      external_id: ids.feature(key),
    })),
  };
}

/**
 * @description The text state of a button (unknown before its first state).
 * @param {object} gladys - The SDK client.
 * @param {object} button - The model.
 * @returns {object[]} The states.
 */
function buildTextStates(gladys, button) {
  if (!button.seen) return [];
  return [
    {
      device_feature_external_id: idsOf(gladys, button.location).feature('text'),
      text: oneLine(button.text).slice(0, MAX_TEXT),
    },
  ];
}

/**
 * @description The action state of a press event.
 * @param {object} gladys - The SDK client.
 * @param {object} button - The model.
 * @param {object} event - `{ type, pressType }`.
 * @returns {object} The state.
 */
function buildActionState(gladys, button, event) {
  let state = BUTTON_STATUS.ON_PRESS;
  if (event.type === 'up') {
    state = event.pressType === PRESS_TYPES.LONG ? BUTTON_STATUS.LONG_CLICK : BUTTON_STATUS.CLICK;
  }
  return { device_feature_external_id: idsOf(gladys, button.location).feature('action'), state };
}

export {
  DEVICE_TYPE,
  BUTTON_STATUS,
  PRESS_TYPES,
  DEFAULT_LONG_PRESS_MS,
  FEATURES,
  FEATURE_KEYS,
  platformIdOf,
  idsOf,
  createButton,
  buttonName,
  firstLine,
  oneLine,
  applySubState,
  buildButtonDevice,
  buildTextStates,
  buildActionState,
};
