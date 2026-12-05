// -----------------------------------------------------------------------------
// The dashboard widget, built from what the integration already knows (no
// request to Companion while building):
//
//   - page: the picture of a page of buttons, as Companion draws them (the
//           buttons followed on that page, live), the state of the
//           connection, and up to four buttons that press a followed button
//           (bound to its `press` feature: the core calls onSetValue).
//
// Settings (forever): `page` (number, 1 by default) and `button_1` to
// `button_4` (a button device each). The content stays within the budget of
// the core (8 components, 1 focal, 1 status, 4 buttons) and every text exists
// in the four languages.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { idsOf, oneLine } from './buttons.js';
import { formatLocation } from './locations.js';
import { t } from './i18n.js';

const WIDGETS = { PAGE: 'page' };
const BUTTON_SETTINGS = ['button_1', 'button_2', 'button_3', 'button_4'];
const TTL = 60;
const MAX_PAGE = 999;

/**
 * @description The page a widget shows (its setting, 1 by default).
 * @param {object} [settings] - The widget settings.
 * @returns {number} The page.
 */
function pageOf(settings) {
  const page = Number(settings?.page);
  return Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : 1;
}

/**
 * @description The connection row.
 * @param {object} connection - `{ state, version }`: state is connected,
 *   disconnected, no_subscriptions or unsupported.
 * @param {string} language - The language.
 * @returns {object} The status component.
 */
function connectionStatus(connection, language) {
  const colors = {
    connected: WIDGET_COLORS.SUCCESS,
    disconnected: WIDGET_COLORS.DANGER,
    no_subscriptions: WIDGET_COLORS.WARNING,
    unsupported: WIDGET_COLORS.WARNING,
  };
  return {
    type: 'status',
    items: [
      {
        label: t('rowCompanion', language),
        value: t(`value_${connection.state}`, language, { version: connection.version ?? '' })
          .trim()
          .slice(0, 40),
        color: colors[connection.state] ?? WIDGET_COLORS.NEUTRAL,
      },
    ],
  };
}

/**
 * @description The page widget.
 * @param {object} options - Options.
 * @param {number} options.page - The page shown.
 * @param {object[]} options.buttons - The buttons followed on that page.
 * @param {object[]} options.pressable - The buttons of the settings, in order.
 * @param {object} options.gladys - The SDK client (external ids).
 * @param {object} options.connection - `{ state, version }`.
 * @param {string|null} options.imageKey - The key of the picture, null when
 *   no button of the page has been drawn yet.
 * @param {string} options.language - The language.
 * @returns {object} The content.
 */
function buildPageWidget({ page, buttons, pressable, gladys, connection, imageKey, language }) {
  const components = [];
  if (connection.state === 'disconnected') {
    components.push({ type: 'text', variant: 'body', text: t('offlineBody', language) });
  } else if (connection.state === 'no_subscriptions') {
    components.push({ type: 'text', variant: 'body', text: t('noSubscriptionsBody', language) });
  } else if (connection.state === 'unsupported') {
    components.push({ type: 'text', variant: 'body', text: t('unsupportedBody', language) });
  } else if (buttons.length === 0) {
    components.push({
      type: 'text',
      variant: 'body',
      text: t('noButtonsOnPage', language, { page }),
    });
  } else if (!imageKey) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: t('waitingBody', language, { page }),
    });
  }
  if (imageKey) {
    components.push({
      type: 'image',
      key: imageKey,
      alt: t('imageAlt', language, { page }),
      fit: 'contain',
    });
  }
  components.push(connectionStatus(connection, language));
  for (const button of pressable.slice(0, BUTTON_SETTINGS.length)) {
    const label = oneLine(button.text) || formatLocation(button.location);
    components.push({
      type: 'button',
      label: label.slice(0, 24),
      icon: 'square',
      style: 'secondary',
      device_feature: idsOf(gladys, button.location).feature('press'),
      value: 1,
    });
  }
  return { ttl_seconds: TTL, components };
}

export { WIDGETS, BUTTON_SETTINGS, TTL, pageOf, buildPageWidget };
