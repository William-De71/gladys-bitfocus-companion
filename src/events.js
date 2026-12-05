// -----------------------------------------------------------------------------
// Scene triggers and actions of the Companion integration.
//
// Triggers (one event per transition seen live on the Satellite connection,
// only for the buttons created as devices, never for a press Gladys made):
//   - button_pressed      a button goes down (at once, before it is released);
//   - button_released     it comes back up: a short or a long press, and how
//                         long it was held;
//   - connection_changed  Companion stops answering (lost, after a grace
//                         delay) or answers again (back).
// The text of a button is a state (the `text` feature): device-value scenes
// already react to it.
//
// Actions: press a button (or hold / release it), set a custom variable,
// read a variable, change the text and colors of a button. The keys, fields,
// options, variables and outputs are forever.
// -----------------------------------------------------------------------------

import { formatLocation } from './locations.js';
import { firstLine } from './buttons.js';

const TRIGGERS = {
  BUTTON_PRESSED: 'button_pressed',
  BUTTON_RELEASED: 'button_released',
  CONNECTION_CHANGED: 'connection_changed',
};
const SCENE_ACTIONS = {
  PRESS: 'press_button',
  SET_VARIABLE: 'set_variable',
  READ_VARIABLE: 'read_variable',
  SET_STYLE: 'set_button_style',
};
const PRESS_MODES = { PRESS: 'press', DOWN: 'down', UP: 'up' };
const CONNECTION = { LOST: 'lost', BACK: 'back' };

const clip = (value, max) => String(value ?? '').slice(0, max);

/**
 * @description The data common to the events of a button.
 * @param {object} button - The model.
 * @returns {object} Flat scalar data.
 */
function buttonData(button) {
  return {
    device: button.key,
    location: formatLocation(button.location),
    page: button.location.page,
    row: button.location.row,
    column: button.location.column,
    text: clip(firstLine(button.text), 200),
  };
}

export { TRIGGERS, SCENE_ACTIONS, PRESS_MODES, CONNECTION, buttonData, clip };
