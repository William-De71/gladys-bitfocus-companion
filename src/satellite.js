// -----------------------------------------------------------------------------
// The Satellite client: one TCP connection to Companion (port 16622), opened
// by the integration (Gladys publishes no port, so Companion never calls in).
//
// It uses the button subscriptions of the protocol (API 1.10, Companion 4.1
// and later): for each button followed, `ADD-SUB SUBID=… LOCATION=p/r/c`,
// after which Companion sends a `SUB-STATE` every time the button is drawn:
// PRESSED (the button is held, from any surface: a Stream Deck, the web
// buttons, the HTTP API), its TEXT (base64), COLOR / TEXTCOLOR and, when
// asked, its BITMAP (raw RGB here). The subscriptions are off by default in
// Companion (Settings → Protocols → Satellite → "Enable Button
// Subscriptions API"): CAPS SUBSCRIPTIONS=0
// says so, and toggling the setting closes every connection, so the client
// simply reconnects and reads CAPS again.
//
// Keep-alive: Companion drops a connection idle for 5 s (socket.setTimeout in
// companion/lib/Service/SatelliteTcp.ts), so a PING goes every 2 s, answered
// by PONG; a connection silent for longer than the timeout is closed and
// opened again, with a backoff.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { parseLine, formatLine, isTrue } from './protocol.js';

const DEFAULT_SATELLITE_PORT = 16622;
const PING_MS = 2000;
const TIMEOUT_MS = 10000;
const CONNECT_TIMEOUT_MS = 10000;
const BACKOFF_MS = [2000, 5000, 10000, 30000];
// Companion drops a client whose line exceeds 2 MB; the same bound here.
const MAX_LINE = 2 * 1024 * 1024;
// API version of the button subscriptions.
const SUBSCRIPTIONS_SINCE = [1, 10, 0];
const BITMAP_SIZE = 72;

/**
 * @description Compare an API version to a minimum.
 * @param {string} version - "1.14.0".
 * @param {number[]} minimum - [1, 10, 0].
 * @returns {boolean} At least the minimum.
 */
function atLeast(version, minimum) {
  const parts = String(version ?? '')
    .split(/[.+-]/)
    .slice(0, 3)
    .map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) return false;
  for (let i = 0; i < 3; i += 1) {
    if (parts[i] !== minimum[i]) return parts[i] > minimum[i];
  }
  return true;
}

/**
 * @description The subscription id of a location ("1/0/3" -> "b-1-0-3").
 * @param {{page: number, row: number, column: number}} location - The button.
 * @returns {string} The SUBID.
 */
const subIdOf = (location) => `b-${location.page}-${location.row}-${location.column}`;

/**
 * @description Create the connector.
 * @param {object} [options] - Options (tests).
 * @param {Function} [options.connect] - `(port, host) => net.Socket`.
 * @param {number} [options.pingMs] - Keep-alive period.
 * @param {number} [options.timeoutMs] - Silence before reconnecting.
 * @param {number[]} [options.backoffMs] - Delays between attempts.
 * @param {number} [options.bitmapSize] - Bitmap side asked, 0 for none.
 * @param {object} [options.logger] - Logger.
 * @returns {{open: Function}} The connector.
 */
function createSatellite({
  connect = (port, host) => net.connect({ port, host }),
  pingMs = PING_MS,
  timeoutMs = TIMEOUT_MS,
  connectTimeoutMs = CONNECT_TIMEOUT_MS,
  backoffMs = BACKOFF_MS,
  bitmapSize = BITMAP_SIZE,
  logger = null,
} = {}) {
  /**
   * @description Open the connection; it lives until close().
   * @param {{host: string, port: number}} address - Companion.
   * @param {object} handlers - `{ ready(info), state(subId, params),
   *   refused(subId, message), disconnect(reason) }`.
   * @returns {object} The handle.
   */
  function open(address, handlers) {
    let socket = null;
    let buffer = '';
    let closed = false;
    let attempt = 0;
    let retryTimer = null;
    let pingTimer = null;
    let lastData = 0;
    let connected = false;
    let info = null;
    // subId -> location wanted; subIds sent to the current connection.
    const wanted = new Map();
    const sent = new Set();

    const send = (command, params) => {
      if (!socket || socket.destroyed) return;
      socket.write(`${formatLine(command, params)}\n`);
    };

    const subscribe = (subId, location) => {
      send('ADD-SUB', {
        SUBID: subId,
        LOCATION: `${location.page}/${location.row}/${location.column}`,
        TEXT: true,
        COLORS: 'hex',
        ...(bitmapSize > 0 ? { BITMAP: bitmapSize } : {}),
      });
      sent.add(subId);
    };

    const syncSubscriptions = () => {
      if (!connected || !info?.subscriptions) return;
      for (const subId of [...sent]) {
        if (!wanted.has(subId)) {
          send('REMOVE-SUB', { SUBID: subId });
          sent.delete(subId);
        }
      }
      for (const [subId, location] of wanted) {
        if (!sent.has(subId)) subscribe(subId, location);
      }
    };

    const stopTimers = () => {
      clearInterval(pingTimer);
      pingTimer = null;
    };

    const scheduleRetry = () => {
      if (closed || retryTimer) return;
      const delay = backoffMs[Math.min(attempt, backoffMs.length - 1)];
      attempt += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        start();
      }, delay);
      retryTimer.unref?.();
    };

    const drop = (reason) => {
      const wasUp = socket !== null;
      stopTimers();
      if (socket) {
        socket.removeAllListeners();
        socket.on('error', () => {});
        socket.destroy();
        socket = null;
      }
      const wasConnected = connected;
      connected = false;
      sent.clear();
      buffer = '';
      if (wasUp) handlers.disconnect?.(reason, { wasConnected });
      scheduleRetry();
    };

    const announceReady = () => {
      connected = true;
      attempt = 0;
      handlers.ready?.({ ...info });
      syncSubscriptions();
    };

    const handleLine = (line) => {
      const message = parseLine(line);
      if (!message) return;
      const { command, status, params } = message;
      switch (command) {
        case 'BEGIN': {
          const apiVersion = String(params.ApiVersion ?? '');
          info = {
            companionVersion: String(params.CompanionVersion ?? '').split('+')[0],
            apiVersion,
            supported: atLeast(apiVersion, SUBSCRIPTIONS_SINCE),
            subscriptions: false,
          };
          // Before API 1.10 there is no CAPS and no subscription.
          if (!info.supported) announceReady();
          break;
        }
        case 'CAPS':
          if (!info) break;
          info.subscriptions = info.supported && isTrue(params.SUBSCRIPTIONS);
          announceReady();
          break;
        case 'SUB-STATE':
          if (typeof params.SUBID === 'string' && wanted.has(params.SUBID)) {
            handlers.state?.(params.SUBID, params);
          }
          break;
        case 'ADD-SUB':
          if (status === 'ERROR') {
            const subId = typeof params.SUBID === 'string' ? params.SUBID : null;
            if (subId) sent.delete(subId);
            handlers.refused?.(subId, String(params.MESSAGE ?? 'refused'));
          }
          break;
        case 'PING':
          send(`PONG ${line.slice(5)}`.trim());
          break;
        case 'ERROR':
          logger?.warn?.(`Companion: ${params.MESSAGE ?? line}`);
          break;
        default:
          // PONG, REMOVE-SUB OK, and messages of surfaces we never register.
          break;
      }
    };

    function start() {
      if (closed) return;
      buffer = '';
      info = null;
      lastData = Date.now();
      try {
        socket = connect(address.port, address.host);
      } catch (err) {
        socket = null;
        handlers.disconnect?.(err.message, { wasConnected: false });
        scheduleRetry();
        return;
      }
      socket.setEncoding?.('utf8');
      socket.setNoDelay?.(true);
      const connectTimer = setTimeout(() => drop('connection timeout'), connectTimeoutMs);
      connectTimer.unref?.();
      socket.on('connect', () => {
        clearTimeout(connectTimer);
        lastData = Date.now();
        pingTimer = setInterval(() => {
          if (Date.now() - lastData > timeoutMs) {
            drop('no answer');
            return;
          }
          send('PING', {});
        }, pingMs);
        pingTimer.unref?.();
      });
      socket.on('data', (chunk) => {
        lastData = Date.now();
        buffer += chunk;
        if (buffer.length > MAX_LINE && !buffer.includes('\n')) {
          drop('line too long');
          return;
        }
        let index = buffer.indexOf('\n');
        while (index !== -1) {
          const line = buffer.slice(0, index);
          buffer = buffer.slice(index + 1);
          try {
            handleLine(line);
          } catch (err) {
            logger?.warn?.(`Satellite line ignored: ${err.message}`);
          }
          if (!socket) return;
          index = buffer.indexOf('\n');
        }
      });
      socket.on('error', (err) => {
        clearTimeout(connectTimer);
        drop(err.code || err.message);
      });
      socket.on('close', () => {
        clearTimeout(connectTimer);
        drop('closed');
      });
    }

    start();

    return {
      /**
       * @description The buttons to follow (replaces the previous list).
       * @param {Array<{page: number, row: number, column: number}>} locations - Buttons.
       */
      follow(locations) {
        wanted.clear();
        for (const location of locations) wanted.set(subIdOf(location), location);
        syncSubscriptions();
      },
      /** @returns {object|null} BEGIN / CAPS of the current connection. */
      info: () => (connected && info ? { ...info } : null),
      isConnected: () => connected,
      close() {
        closed = true;
        clearTimeout(retryTimer);
        retryTimer = null;
        stopTimers();
        if (socket) {
          socket.removeAllListeners();
          socket.on('error', () => {});
          socket.end?.();
          socket.destroy();
          socket = null;
        }
        connected = false;
      },
    };
  }

  return { open };
}

export {
  DEFAULT_SATELLITE_PORT,
  BITMAP_SIZE,
  PING_MS,
  TIMEOUT_MS,
  BACKOFF_MS,
  createSatellite,
  subIdOf,
  atLeast,
};
