// -----------------------------------------------------------------------------
// The Companion integration: every handler, registered on a Gladys client.
//
//   - where: the address typed, else the Companion found on the network
//     (mDNS `_comp-sat-tcp._tcp`, through Gladys) and kept in /data;
//   - live: one Satellite connection (satellite.js) following the buttons of
//     the configuration; each SUB-STATE updates the button: a press (down,
//     then up: short or long) becomes an `action` state and a scene event,
//     the text a `text` state (at most every 10 s per button), the bitmap
//     the picture of the page widget;
//   - Gladys' own presses (press feature, scene action, widget) are marked
//     for a few seconds and never reported back (no state, no event): a scene
//     reacting to a button and pressing it would loop;
//   - HTTP (companion-api.js): pressing, the style of a button, the custom
//     variables; with a token, the surfaces (REST API v2) every 30 s;
//   - the 5 s clock: due text states, a lost connection (after 30 s), the
//     surfaces, a new search of Companion every 10 min while none is known.
//
// Transport: local. index.js only creates the SDK client; the tests drive
// this module with the fake Gladys of the SDK, a fake HTTP Companion and a
// fake Satellite connector.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { logger as sdkLogger, parseMdnsTxt } from '@gladysassistant/integration-sdk';
import {
  normalizeConfig,
  readLanguage,
  guessLanguage,
  resolveTimezone,
  INTERNAL_KEYS,
  AUTO_LANGUAGE,
} from './config.js';
import { createCompanionApi, CompanionError } from './companion-api.js';
import { createSatellite, BITMAP_SIZE } from './satellite.js';
import {
  idsOf as buttonIdsOf,
  createButton,
  applySubState,
  buildButtonDevice,
  buildTextStates,
  buildActionState,
  buttonName,
} from './buttons.js';
import {
  idsOf as surfaceIdsOf,
  parseSurface,
  buildSurfaceDevice,
  buildSurfaceStates,
} from './surfaces.js';
import { TRIGGERS, SCENE_ACTIONS, PRESS_MODES, CONNECTION, buttonData, clip } from './events.js';
import { WIDGETS, BUTTON_SETTINGS, pageOf, buildPageWidget } from './widgets.js';
import { formatLocation, parseLocation, parseVariable, MAX_BUTTONS } from './locations.js';
import { drawPage } from './png.js';
import { createState, DEFAULT_PATH } from './state.js';
import { t, all, isLanguage } from './i18n.js';

const ACTIONS = { TEST: 'test_connection' };
const MDNS_SERVICE = '_comp-sat-tcp._tcp';
const TICK_MS = 5000;
// Companion silent this long is "lost" (a restart of Companion takes ~10 s).
const LOST_GRACE_MS = 30 * 1000;
// While no Companion is known, look for it again this often.
const REDISCOVERY_MS = 10 * 60 * 1000;
const SURFACES_MS = 30 * 1000;
// The text of a button at most this often (a clock redraws every second).
const TEXT_GAP_MS = 10 * 1000;
// A press Gladys made is its own for this long (the up of a "down" included).
const OWN_PRESS_MS = 3000;
// Press states: at most this many per minute (Gladys takes 300 states/min).
const ACTION_STATES_PER_MINUTE = 120;
const SCAN_SECONDS = 5;
const WIDGET_REFRESH_GAP_MS = 10 * 1000;
const HEARTBEAT_MS = 30 * 60 * 1000;
const IMAGE_CACHE = 16;
const COLOR = /^(#[0-9a-f]{6}|#[0-9a-f]{3}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;

const paramOf = (device, name) => (device?.params ?? []).find((p) => p.name === name)?.value;

/**
 * @description Register every handler of the integration on a Gladys client.
 * @param {object} gladys - A GladysIntegration (or the fake Gladys of the SDK).
 * @param {object} [options] - Options.
 * @param {object} [options.api] - The HTTP client (tests).
 * @param {object} [options.satellite] - The Satellite connector (tests).
 * @param {Function} [options.now] - `() => ms` (tests).
 * @param {string|null} [options.statePath] - File of the state (null: memory).
 * @param {number} [options.tickMs] - Clock period, 0 for none (tests).
 * @param {string} [options.timezone] - IANA timezone (language guess).
 * @param {object} [options.logger] - Logger.
 * @returns {object} Handles for the tests.
 */
function createApp(
  gladys,
  {
    api = createCompanionApi(),
    satellite = createSatellite(),
    now = () => Date.now(),
    statePath = DEFAULT_PATH,
    tickMs = TICK_MS,
    timezone = resolveTimezone(),
    logger = sdkLogger,
  } = {},
) {
  const state = createState({ path: statePath, logger });
  let config = normalizeConfig({});
  let language = null;
  // device external id -> button model; subId -> button model.
  const buttons = new Map();
  const bySubId = new Map();
  // device external id -> surface.
  const surfaces = new Map();
  let surfacesError = null;
  let surfacesReadAt = -Infinity;
  let link = null; // { key, handle }
  const connection = {
    state: 'disconnected',
    version: null,
    api: null,
    error: null,
    everConnected: false,
    disconnectedAt: null,
    lostFired: false,
  };
  let lastDiscovery = null;
  let lastStatus = null;
  let lastDiscoveryRunAt = -Infinity;
  let discovering = null;
  let timer = null;
  const pending = new Set();
  const widgetRefreshedAt = new Map();
  const widgetRefreshTimers = new Map();
  const watchedPages = new Set();
  const images = new Map(); // image key -> base64
  const actionStatesAt = [];

  const textLanguage = () =>
    config.language !== AUTO_LANGUAGE ? config.language : (language ?? guessLanguage(timezone));
  const createdIds = () => new Set((gladys.devices ?? []).map((device) => device.external_id));

  /**
   * @description Keep a promise for `idle()` (tests), and log its failure.
   * @param {Promise<unknown>} promise - The work.
   * @param {string} what - What it does.
   */
  function track(promise, what) {
    const tracked = Promise.resolve(promise)
      .catch((err) => logger.warn(`${what} failed: ${err?.message ?? err}`))
      .finally(() => pending.delete(tracked));
    pending.add(tracked);
  }

  // --- Where Companion is ---------------------------------------------------------

  /** @returns {{host: string, satellitePort: number, how: string}|null} Companion. */
  function target() {
    if (config.host) {
      return { host: config.host, satellitePort: config.satellitePort, how: 'typed' };
    }
    const found = config.discovery ? state.found() : null;
    if (!found) return null;
    // A port typed in the configuration wins over the one announced.
    const satellitePort =
      config.satellitePort !== 16622 ? config.satellitePort : Number(found.satellitePort) || 16622;
    return { host: found.host, satellitePort, how: 'found' };
  }

  /** @returns {{host: string, port: number}|null} The HTTP address. */
  function httpAddress() {
    const where = target();
    return where ? { host: where.host, port: config.httpPort } : null;
  }

  const requireHttp = () => {
    const address = httpAddress();
    if (!address) throw new Error('Companion not found: type its address in the configuration');
    return address;
  };

  /**
   * @description Ask Gladys to look for Companion on the network.
   * @returns {Promise<void>} Done.
   */
  function discover() {
    if (discovering) return discovering;
    discovering = (async () => {
      lastDiscoveryRunAt = now();
      try {
        const services = await gladys.scanNetwork('mdns', { timeoutSeconds: SCAN_SECONDS });
        const found = (services ?? [])
          .map((service) => {
            const addresses = (service.addresses ?? []).filter(Boolean);
            const host = addresses.find((a) => !a.includes(':')) ?? addresses[0] ?? service.host;
            const txt = parseMdnsTxt(service.txt);
            return {
              host: String(host ?? '').toLowerCase(),
              satellitePort: Number(service.port) || 16622,
              name: clip(service.name, 100),
              version: clip(txt.version, 40),
            };
          })
          .filter((entry) => entry.host);
        logger.info(`mDNS discovery: ${found.length} Companion`);
        if (found.length > 0) {
          const kept = state.found();
          const same = found.find((entry) => entry.host === kept?.host) ?? found[0];
          state.setFound({ ...same, seenAt: now() });
          state.save();
        }
      } catch (err) {
        logger.warn(`mDNS discovery failed: ${err.message}`);
      }
      connect();
      await reportStatus();
    })().finally(() => {
      discovering = null;
    });
    return discovering;
  }

  // --- Publishing ---------------------------------------------------------------

  /**
   * @description Offer every button and surface on the Discovery screen.
   * @param {object} [options] - Options.
   * @param {boolean} [options.force] - Even when nothing changed.
   */
  async function publishDiscovery({ force = false } = {}) {
    if (!gladys.connected) return;
    const lang = textLanguage();
    const devices = [
      ...[...buttons.values()].map((button) => buildButtonDevice(gladys, button, lang)),
      ...[...surfaces.values()].map((surface) => buildSurfaceDevice(gladys, surface, lang)),
    ];
    // The names follow the texts of the buttons: compare the ids only, so a
    // clock on a button does not republish the discovery every second.
    const signature = JSON.stringify(devices.map((device) => device.external_id));
    if (!force && signature === lastDiscovery) return;
    try {
      await gladys.publishDiscoveredDevices(devices);
      lastDiscovery = signature;
    } catch (err) {
      logger.error('Unable to publish the discovered devices', err);
    }
  }

  /**
   * @description Publish the text of a created button.
   * @param {object} button - The model.
   */
  async function publishText(button) {
    // Before its first state, a button has no text yet: nothing published,
    // and the 10 s gap does not start (the first text goes at once).
    if (!button.seen) return;
    button.textDue = false;
    button.textPublishedAt = now();
    if (!gladys.connected || !createdIds().has(button.key)) return;
    const states = buildTextStates(gladys, button);
    try {
      await gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
    } catch (err) {
      logger.error('Unable to publish the text of a button', err);
    }
  }

  /**
   * @description Publish a press of a created button (every press counts:
   * two clicks in a row are two states, never deduplicated).
   * @param {object} button - The model.
   * @param {object} event - The press event.
   */
  async function publishPress(button, event) {
    if (!gladys.connected || !createdIds().has(button.key)) return;
    const minuteAgo = now() - 60 * 1000;
    while (actionStatesAt.length > 0 && actionStatesAt[0] < minuteAgo) actionStatesAt.shift();
    if (actionStatesAt.length >= ACTION_STATES_PER_MINUTE) {
      logger.warn(`Too many presses this minute: ${formatLocation(button.location)} not sent`);
      return;
    }
    actionStatesAt.push(now());
    try {
      await gladys.publishStates([buildActionState(gladys, button, event)]);
    } catch (err) {
      logger.warn(`Press of ${formatLocation(button.location)} refused: ${err.message}`);
    }
  }

  /**
   * @description Publish the states of a created surface.
   * @param {object} surface - The surface.
   */
  async function publishSurface(surface) {
    if (!gladys.connected || !createdIds().has(surfaceIdsOf(gladys, surface.id).device)) return;
    try {
      await gladys.publishChangedStates(buildSurfaceStates(gladys, surface, textLanguage()), {
        heartbeat: HEARTBEAT_MS,
      });
    } catch (err) {
      logger.error('Unable to publish the states of a surface', err);
    }
  }

  /**
   * @description Ask Gladys to fetch a widget again: at once when allowed,
   * else once the 10 s gap is over (the last change wins).
   * @param {string} key - The widget.
   */
  function refreshWidget(key) {
    if (!gladys.connected || widgetRefreshTimers.has(key)) return;
    const wait = (widgetRefreshedAt.get(key) ?? -Infinity) + WIDGET_REFRESH_GAP_MS - now();
    const send = () => {
      widgetRefreshTimers.delete(key);
      widgetRefreshedAt.set(key, now());
      try {
        gladys.requestWidgetRefresh(key);
      } catch (err) {
        logger.warn(`Unable to refresh the widget ${key}: ${err.message}`);
      }
    };
    if (wait <= 0) {
      send();
      return;
    }
    const handle = setTimeout(send, wait);
    handle.unref?.();
    widgetRefreshTimers.set(key, handle);
  }

  /** @description The connection as the widget and the status show it. */
  const connectionView = () => ({ state: connection.state, version: connection.version });

  /** @description Show the state in the Configuration screen. */
  async function reportStatus() {
    const where = target();
    let status;
    if (!where) {
      status = { connected: false, message: all('statusNoHost') };
    } else if (connection.state === 'connected') {
      status = {
        connected: true,
        message: all('statusOk', {
          version: connection.version ?? '',
          buttons: buttons.size,
          surfaces: surfaces.size,
        }),
      };
    } else if (connection.state === 'no_subscriptions') {
      status = {
        connected: false,
        message: all('statusNoSubscriptions', { version: connection.version ?? '' }),
      };
    } else if (connection.state === 'unsupported') {
      status = {
        connected: false,
        message: all('statusUnsupported', { version: connection.version ?? '' }),
      };
    } else {
      const address = `${where.host}:${where.satellitePort}`;
      status = connection.error
        ? {
            connected: false,
            message: all('statusUnreachable', { address, error: clip(connection.error, 40) }),
          }
        : { connected: false, message: all('statusConnecting', { address }) };
    }
    const signature = JSON.stringify(status);
    if (!gladys.connected || signature === lastStatus) return;
    lastStatus = signature;
    try {
      await gladys.setConnectionStatus(status.connected, status.message);
    } catch (err) {
      lastStatus = null;
      logger.error('Unable to report the status', err);
    }
  }

  /**
   * @description Fire a scene event; a refusal is logged.
   * @param {string} key - The trigger.
   * @param {object} data - Its data.
   */
  async function fire(key, data) {
    if (!gladys.connected) return;
    try {
      await gladys.publishSceneEvent(key, data);
    } catch (err) {
      logger.warn(`Scene event ${key} refused: ${err.message}`);
    }
  }

  // --- Live ---------------------------------------------------------------------

  /**
   * @description A SUB-STATE of a followed button.
   * @param {string} subId - The subscription.
   * @param {object} params - The message.
   */
  function onButtonState(subId, params) {
    const button = bySubId.get(subId);
    if (!button) return;
    const { events, textChanged, imageChanged } = applySubState(
      button,
      params,
      now(),
      config.longPressMs,
    );
    const created = createdIds().has(button.key);
    for (const event of events) {
      if (event.own) continue;
      track(publishPress(button, event), 'Press state');
      if (!created) continue;
      if (event.type === 'down') {
        track(fire(TRIGGERS.BUTTON_PRESSED, buttonData(button)), 'Event');
      } else {
        track(
          fire(TRIGGERS.BUTTON_RELEASED, {
            ...buttonData(button),
            press_type: event.pressType,
            held_ms: event.heldMs,
          }),
          'Event',
        );
      }
    }
    if (textChanged || button.textPublishedAt === undefined) {
      button.textDue = true;
      if (now() - (button.textPublishedAt ?? -Infinity) >= TEXT_GAP_MS) {
        track(publishText(button), 'Text');
      }
    }
    if (imageChanged && watchedPages.has(button.location.page)) refreshWidget(WIDGETS.PAGE);
  }

  /** @description The handlers of the Satellite connection. */
  const satelliteHandlers = {
    ready(info) {
      const wasLost = connection.lostFired;
      connection.version = info.companionVersion || null;
      connection.api = info.apiVersion || null;
      connection.error = null;
      connection.state = !info.supported
        ? 'unsupported'
        : info.subscriptions
          ? 'connected'
          : 'no_subscriptions';
      connection.everConnected = true;
      connection.disconnectedAt = null;
      connection.lostFired = false;
      logger.info(`Companion ${connection.version} (API ${connection.api}): ${connection.state}`);
      if (wasLost) {
        track(fire(TRIGGERS.CONNECTION_CHANGED, connectionData(CONNECTION.BACK)), 'Event');
      }
      refreshWidget(WIDGETS.PAGE);
      track(reportStatus(), 'Status');
    },
    state: onButtonState,
    refused(subId, message) {
      logger.warn(`Companion refused to follow ${subId ?? 'a button'}: ${message}`);
      if (/not enabled/i.test(message)) {
        connection.state = 'no_subscriptions';
        track(reportStatus(), 'Status');
      }
    },
    disconnect(reason, { wasConnected } = {}) {
      if (wasConnected || connection.disconnectedAt === null) connection.disconnectedAt = now();
      connection.state = 'disconnected';
      connection.error = reason;
      // A button held when the connection dropped is not held any more.
      for (const button of buttons.values()) button.pressed = false;
      if (wasConnected) {
        logger.info(`Disconnected from Companion: ${reason}`);
        refreshWidget(WIDGETS.PAGE);
      }
      track(reportStatus(), 'Status');
    },
  };

  /**
   * @description The data of a connection event.
   * @param {string} change - lost or back.
   * @returns {object} The data.
   */
  function connectionData(change) {
    const where = target();
    return {
      state: change,
      address: where ? `${where.host}:${where.satellitePort}` : '',
      version: clip(connection.version, 40),
      error: change === CONNECTION.LOST ? clip(connection.error, 300) : '',
    };
  }

  /** @description Open (or move) the Satellite connection. */
  function connect() {
    const where = target();
    const key = where ? `${where.host}:${where.satellitePort}` : null;
    if (link && link.key === key) return;
    if (link) {
      link.handle.close();
      link = null;
      connection.state = 'disconnected';
      connection.error = null;
    }
    if (!where) return;
    logger.info(`Connecting to Companion at ${key}`);
    const handle = satellite.open(
      { host: where.host, port: where.satellitePort },
      satelliteHandlers,
    );
    handle.follow([...buttons.values()].map((button) => button.location));
    link = { key, handle };
  }

  /** @description Rebuild the buttons from the configuration. */
  function syncButtons() {
    const wanted = new Map(
      config.buttons.map((location) => [buttonIdsOf(gladys, location).device, location]),
    );
    for (const key of [...buttons.keys()]) {
      if (!wanted.has(key)) {
        bySubId.delete(buttons.get(key).subId);
        buttons.delete(key);
      }
    }
    for (const [key, location] of wanted) {
      if (!buttons.has(key)) {
        const button = createButton(location, key);
        buttons.set(key, button);
        bySubId.set(button.subId, button);
      }
    }
    link?.handle.follow([...buttons.values()].map((button) => button.location));
  }

  // --- Surfaces (REST API v2) -------------------------------------------------------

  /** @description Read the surfaces, when a token is set. */
  async function readSurfaces() {
    surfacesReadAt = now();
    const address = httpAddress();
    if (!config.apiToken || !address) {
      surfacesError = null;
      return;
    }
    try {
      const list = (await api.surfaces(address, config.apiToken)).map(parseSurface).filter(Boolean);
      surfacesError = null;
      for (const surface of list) {
        surfaces.set(surfaceIdsOf(gladys, surface.id).device, surface);
      }
      // A surface no longer listed keeps its device, shown as disconnected.
      const listed = new Set(list.map((surface) => surface.id));
      for (const surface of surfaces.values()) {
        if (!listed.has(surface.id)) surface.connected = false;
      }
      await publishDiscovery();
      for (const surface of surfaces.values()) await publishSurface(surface);
    } catch (err) {
      surfacesError = err;
      logger.warn(`Surfaces: ${err.message}`);
    }
  }

  // --- The clock ----------------------------------------------------------------

  /** @description Due texts, a lost connection, the surfaces, rediscovery. */
  async function tick() {
    for (const button of buttons.values()) {
      if (button.textDue && now() - (button.textPublishedAt ?? -Infinity) >= TEXT_GAP_MS) {
        await publishText(button);
      }
    }
    if (
      connection.state === 'disconnected' &&
      connection.everConnected &&
      !connection.lostFired &&
      connection.disconnectedAt !== null &&
      now() - connection.disconnectedAt >= LOST_GRACE_MS
    ) {
      connection.lostFired = true;
      await fire(TRIGGERS.CONNECTION_CHANGED, connectionData(CONNECTION.LOST));
    }
    if (config.apiToken && now() - surfacesReadAt >= SURFACES_MS) await readSurfaces();
    if (!config.host && config.discovery && connection.state === 'disconnected') {
      if (now() - lastDiscoveryRunAt >= REDISCOVERY_MS) await discover();
    }
  }

  // --- Commands -----------------------------------------------------------------

  /**
   * @description The location of a scene action: its device, else its text.
   * @param {object} fields - `{ device, location }`.
   * @returns {{page: number, row: number, column: number}} The button.
   */
  function locationOf(fields = {}) {
    if (fields.device) {
      const button = buttons.get(String(fields.device));
      if (button) return button.location;
      const device = (gladys.devices ?? []).find((d) => d.external_id === fields.device);
      const location = parseLocation(paramOf(device, 'COMPANION_LOCATION'));
      if (location) return location;
      throw new Error(`Unknown Companion button: ${fields.device}`);
    }
    const location = parseLocation(fields.location);
    if (!location) {
      throw new Error(`Choose a button, or type its location as page/row/column (like 1/0/3)`);
    }
    return location;
  }

  /**
   * @description Press, hold or release a button from Gladys.
   * @param {{page: number, row: number, column: number}} location - The button.
   * @param {string} [mode] - press, down or up.
   */
  async function press(location, mode = PRESS_MODES.PRESS) {
    const address = requireHttp();
    const button = bySubId.get(`b-${location.page}-${location.row}-${location.column}`);
    if (button && mode !== PRESS_MODES.UP) button.ownUntil = now() + OWN_PRESS_MS;
    logger.info(`${mode} ${formatLocation(location)}`);
    try {
      await api.press(address, location, mode);
    } catch (err) {
      if (err instanceof CompanionError && err.code === 'no_button') {
        throw new Error(`No button at ${formatLocation(location)} in Companion`, { cause: err });
      }
      throw err;
    }
  }

  // --- Scene actions ------------------------------------------------------------

  gladys.onSceneAction(SCENE_ACTIONS.PRESS, async (fields = {}) => {
    const mode = Object.values(PRESS_MODES).includes(fields.mode) ? fields.mode : PRESS_MODES.PRESS;
    await press(locationOf(fields), mode);
  });

  gladys.onSceneAction(SCENE_ACTIONS.SET_VARIABLE, async (fields = {}) => {
    const variable = parseVariable(fields.name);
    if (!variable || variable.connection !== 'custom') {
      throw new Error(
        `Only a custom variable can be set (custom:name), not "${clip(fields.name, 60)}"`,
      );
    }
    try {
      await api.setCustomVariable(requireHttp(), variable.name, clip(fields.value, 10000));
    } catch (err) {
      if (err instanceof CompanionError && err.code === 'unknown_variable') {
        throw new Error(
          `Companion has no custom variable "${variable.name}": create it in Variables → Custom variables`,
          { cause: err },
        );
      }
      throw err;
    }
  });

  gladys.onSceneAction(SCENE_ACTIONS.READ_VARIABLE, async (fields = {}) => {
    const variable = parseVariable(fields.name);
    if (!variable) throw new Error(`Unreadable variable name "${clip(fields.name, 60)}"`);
    const value = await api.getVariable(requireHttp(), variable);
    return { found: value !== null, value: clip(value ?? '', 10000) };
  });

  gladys.onSceneAction(SCENE_ACTIONS.SET_STYLE, async (fields = {}) => {
    const location = locationOf(fields);
    const style = {};
    if (fields.text !== undefined && fields.text !== null && fields.text !== '') {
      style.text = clip(fields.text, 500);
    }
    for (const [field, key] of [
      ['background', 'bgcolor'],
      ['text_color', 'color'],
    ]) {
      const value = String(fields[field] ?? '').trim();
      if (!value) continue;
      if (!COLOR.test(value)) throw new Error(`Not a color: "${clip(value, 30)}" (use #rrggbb)`);
      style[key] = value;
    }
    if (Object.keys(style).length === 0)
      throw new Error('Nothing to change: give a text or a color');
    try {
      await api.style(requireHttp(), location, style);
    } catch (err) {
      if (err instanceof CompanionError && err.code === 'no_button') {
        throw new Error(`No button at ${formatLocation(location)} in Companion`, { cause: err });
      }
      throw err;
    }
  });

  // --- Configuration button -----------------------------------------------------

  gladys.onAction(ACTIONS.TEST, async () => {
    if (!config.host && config.discovery) await discover();
    const where = target();
    if (!where) return all('testNoHost');
    const lines = [];
    lines.push((lang) =>
      t('testAddress', lang, { address: where.host, how: t(`how_${where.how}`, lang) }),
    );
    const httpError = await api.probe({ host: where.host, port: config.httpPort }).then(
      (time) => ({ time }),
      (err) => ({ error: err.message }),
    );
    lines.push((lang) =>
      httpError.error
        ? t('testHttpFailed', lang, { port: config.httpPort, error: clip(httpError.error, 80) })
        : t('testHttpOk', lang, { port: config.httpPort, time: clip(httpError.time, 20) }),
    );
    const info = link?.handle.info();
    lines.push((lang) =>
      info
        ? t('testSatelliteOk', lang, {
            port: where.satellitePort,
            version: info.companionVersion,
            api: info.apiVersion,
          })
        : t('testSatelliteFailed', lang, {
            port: where.satellitePort,
            error: clip(connection.error ?? '…', 60),
          }),
    );
    if (connection.state === 'no_subscriptions') {
      lines.push((lang) => t('noSubscriptionsBody', lang));
    } else if (connection.state === 'unsupported') {
      lines.push((lang) => t('unsupportedBody', lang));
    }
    const seen = [...buttons.values()].filter((button) => button.seen).length;
    lines.push((lang) =>
      buttons.size === 0
        ? t('testNoButtons', lang)
        : t('testButtons', lang, { count: buttons.size, seen }),
    );
    if (config.invalidButtons.length > 0) {
      lines.push((lang) =>
        t('testInvalid', lang, { entries: config.invalidButtons.slice(0, 5).join(', ') }),
      );
    }
    if (config.tooManyButtons) lines.push((lang) => t('testTooMany', lang, { max: MAX_BUTTONS }));
    if (config.apiToken) {
      await readSurfaces();
      lines.push((lang) => {
        if (surfacesError) {
          const known = ['token', 'api_disabled'].includes(surfacesError.code);
          return t('testSurfaces', lang, {
            list: known ? t(`error_${surfacesError.code}`, lang) : clip(surfacesError.message, 80),
          });
        }
        const list = [...surfaces.values()]
          .map((s) => (s.connected ? s.name : `${s.name} (${t('surfaceOffline', lang)})`))
          .join(', ');
        return t('testSurfaces', lang, { list: list || t('testNoSurface', lang) });
      });
    } else {
      lines.push((lang) => t('testSurfacesOff', lang));
    }
    await reportStatus();
    return all((lang) => lines.map((line) => line(lang)).join('\n'));
  });

  // --- Widget -------------------------------------------------------------------

  /**
   * @description Remember the language of a widget request.
   * @param {string} lang - The language.
   */
  function rememberLanguage(lang) {
    if (!isLanguage(lang) || lang === language) return;
    const before = textLanguage();
    language = lang;
    gladys
      .setConfig({ [INTERNAL_KEYS.language]: lang })
      .catch((err) => logger.warn(`Unable to store the language: ${err.message}`));
    if (textLanguage() !== before) {
      track(publishDiscovery({ force: true }), 'Discovery');
      for (const surface of surfaces.values()) track(publishSurface(surface), 'States');
    }
  }

  /**
   * @description The picture of a page: its key, cached for onWidgetGetImage.
   * @param {object[]} onPage - The buttons of the page.
   * @param {number} page - The page.
   * @returns {string|null} The image key, null before any bitmap.
   */
  function pageImage(onPage, page) {
    if (!onPage.some((button) => button.bitmap)) return null;
    const signature = onPage
      .map((b) => `${formatLocation(b.location)}:${b.bitmapVersion}:${b.color}`)
      .join('|');
    const key = `page-${page}-${createHash('sha1').update(signature).digest('hex').slice(0, 16)}`;
    if (!images.has(key)) {
      const picture = drawPage(
        onPage.map((b) => ({
          row: b.location.row,
          column: b.location.column,
          bitmap: b.bitmap,
          color: b.color,
        })),
        BITMAP_SIZE,
      );
      images.set(key, picture.png.toString('base64'));
      while (images.size > IMAGE_CACHE) images.delete(images.keys().next().value);
    }
    return key;
  }

  gladys.onWidgetGet(WIDGETS.PAGE, async ({ language: lang, settings } = {}) => {
    rememberLanguage(lang);
    const page = pageOf(settings);
    watchedPages.add(page);
    const onPage = [...buttons.values()].filter((button) => button.location.page === page);
    const pressable = BUTTON_SETTINGS.map((key) =>
      buttons.get(String(settings?.[key] ?? '')),
    ).filter(Boolean);
    return buildPageWidget({
      page,
      buttons: onPage,
      pressable,
      gladys,
      connection: connectionView(),
      imageKey: pageImage(onPage, page),
      language: isLanguage(lang) ? lang : textLanguage(),
    });
  });

  gladys.onWidgetGetImage(async (key) => {
    const image = images.get(key);
    if (!image) throw new Error(`Unknown image ${key}`);
    return image;
  });

  // --- Devices and configuration --------------------------------------------------

  gladys.onSetValue(async (device, feature, value) => {
    const id = String(feature?.external_id ?? '');
    if (id.endsWith(':press')) {
      const button = buttons.get(device.external_id);
      const location = button?.location ?? parseLocation(paramOf(device, 'COMPANION_LOCATION'));
      if (!location) throw new Error(`Unknown Companion button: ${device.external_id}`);
      await press(location, PRESS_MODES.PRESS);
      return;
    }
    if (id.endsWith(':brightness')) {
      const surface = surfaces.get(device.external_id);
      const surfaceId = surface?.id ?? paramOf(device, 'COMPANION_SURFACE_ID');
      if (!surfaceId) throw new Error(`Unknown Companion surface: ${device.external_id}`);
      if (!config.apiToken) throw new Error('No REST API token in the configuration');
      const brightness = Math.max(0, Math.min(100, Math.round(Number(value))));
      try {
        await api.setBrightness(requireHttp(), config.apiToken, surfaceId, brightness);
      } catch (err) {
        if (err instanceof CompanionError && err.code === 'surface_offline') {
          throw new Error('This surface is not connected to Companion', { cause: err });
        }
        throw err;
      }
      if (surface) {
        surface.brightness = brightness;
        await publishSurface(surface);
      }
      return;
    }
    throw new Error(`Read-only feature: ${id}`);
  });

  gladys.onScanRequest(async () => {
    if (!config.host && config.discovery) await discover();
    await readSurfaces();
    await publishDiscovery({ force: true });
  });

  gladys.onDeviceCreated(async (device) => {
    const button = buttons.get(device.external_id);
    if (button) {
      // States sent before the device existed were dropped by Gladys.
      await publishText(button);
      refreshWidget(WIDGETS.PAGE);
      return;
    }
    const surface = surfaces.get(device.external_id);
    if (surface) await publishSurface(surface);
  });

  gladys.onDeviceUpdated(async (device) => {
    const button = buttons.get(device.external_id);
    if (button) await publishText(button);
    const surface = surfaces.get(device.external_id);
    if (surface) await publishSurface(surface);
  });

  /**
   * @description Apply a configuration (start-up and changes).
   * @param {object} raw - The raw configuration.
   * @param {boolean} startup - At start-up.
   */
  async function applyConfig(raw, startup) {
    const previous = { ...config, language: textLanguage() };
    config = normalizeConfig(raw);
    language = readLanguage(raw, language);
    if (config.invalidButtons.length > 0) {
      logger.warn(`Buttons not understood: ${config.invalidButtons.join(', ')}`);
    }
    syncButtons();
    if (!config.apiToken) {
      surfaces.clear();
      surfacesError = null;
    }
    const moved =
      previous.host !== config.host ||
      previous.satellitePort !== config.satellitePort ||
      previous.discovery !== config.discovery;
    if (startup || moved) {
      if (!config.host && config.discovery) {
        // The address kept in /data first; the scan may find a new one.
        connect();
        track(discover(), 'Discovery');
      } else {
        connect();
      }
    }
    if (config.apiToken && (startup || config.apiToken !== previous.apiToken || moved)) {
      track(readSurfaces(), 'Surfaces');
    }
    await publishDiscovery({ force: startup || textLanguage() !== previous.language });
    if (textLanguage() !== previous.language) {
      for (const surface of surfaces.values()) await publishSurface(surface);
    }
    refreshWidget(WIDGETS.PAGE);
    await reportStatus();
  }

  gladys.onConfigUpdated(async (raw) => {
    await applyConfig(raw, false);
  });

  gladys.on('connected', async () => {
    lastStatus = null;
    lastDiscovery = null;
    await applyConfig(gladys.config ?? {}, true);
    if (tickMs > 0 && timer === null) {
      timer = setInterval(() => track(tick(), 'Tick'), tickMs);
      timer.unref?.();
    }
  });

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    for (const handle of widgetRefreshTimers.values()) clearTimeout(handle);
    widgetRefreshTimers.clear();
    link?.handle.close();
    link = null;
  };

  gladys.handleShutdown(async (signal) => {
    logger.info(`Received ${signal} -> graceful shutdown`);
    stop();
    state.save();
  });

  return {
    tick,
    stop,
    state,
    discover,
    connection: () => ({ ...connection }),
    buttons: () => [...buttons.values()],
    button: (key) => buttons.get(key) ?? null,
    surfaces: () => [...surfaces.values()],
    image: (key) => images.get(key) ?? null,
    name: (button) => buttonName(button, textLanguage()),
    idle: async () => {
      while (pending.size > 0 || discovering) {
        await Promise.all([...pending, discovering]);
      }
    },
  };
}

export {
  ACTIONS,
  MDNS_SERVICE,
  TICK_MS,
  LOST_GRACE_MS,
  REDISCOVERY_MS,
  SURFACES_MS,
  TEXT_GAP_MS,
  OWN_PRESS_MS,
  ACTION_STATES_PER_MINUTE,
  TRIGGERS,
  createApp,
};
