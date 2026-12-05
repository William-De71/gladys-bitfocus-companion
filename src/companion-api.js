// -----------------------------------------------------------------------------
// The HTTP client of Companion (same port as its web interface, 8000 by
// default):
//
//   - the remote control API (no authentication, on by default):
//       POST /api/location/<page>/<row>/<column>/press | down | up
//       POST /api/location/<page>/<row>/<column>/style   { text, bgcolor, color }
//            (204 "No control" on an empty location; on Companion 5 a
//            button only takes it when "Allow API to modify style" is on)
//       POST /api/custom-variable/<name>/value            body: the value
//       GET  /api/custom-variable/<name>/value            404 when unknown
//       GET  /api/variable/<connection>/<name>/value      module variables
//   - the REST API v2 (Companion 5.1 and later, off by default, a Bearer
//     token with the "write" scope):
//       GET   /api/v2/surfaces/v1            { data: [surface] }
//       PATCH /api/v2/surfaces/v1/<id>       { brightness }
//     401 for a bad token, 403 { error.code: API_DISABLED } when it is off,
//     409 for a surface not connected (unplugged).
//
// Facts from docs/user-guide/5_remote-control/http-remote-control.md and
// companion/lib/Service/HttpApi.ts, Surface/SurfacesRestApi.ts of Companion
// 5.1.3, checked against a real Companion 5.1.3; no code copied.
// -----------------------------------------------------------------------------

const DEFAULT_HTTP_PORT = 8000;
const TIMEOUT_MS = 8000;
const MAX_BODY = 64 * 1024;

/**
 * @description An error a user can act on: `code` says which.
 */
class CompanionError extends Error {
  /**
   * @param {string} code - unreachable, http, no_button, unknown_variable,
   *   token, api_disabled, unknown_surface, surface_offline.
   * @param {string} message - The message (English, for the logs).
   * @param {number} [status] - The HTTP status.
   */
  constructor(code, message, status) {
    super(message);
    this.name = 'CompanionError';
    this.code = code;
    this.status = status;
  }
}

/**
 * @description The base URL of an address (IPv6 in brackets).
 * @param {{host: string, port: number}} address - Companion.
 * @returns {string} http://host:port
 */
function baseUrl(address) {
  const host = String(address.host);
  const literal = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  return `http://${literal}:${address.port}`;
}

const segment = (value) => encodeURIComponent(String(value));
const locationPath = (location) =>
  `/api/location/${segment(location.page)}/${segment(location.row)}/${segment(location.column)}`;

/**
 * @description Create the client.
 * @param {object} [options] - Options.
 * @param {Function} [options.fetch] - fetch (tests).
 * @param {string} [options.userAgent] - User-Agent sent.
 * @param {number} [options.timeoutMs] - Timeout of a request.
 * @returns {object} The client.
 */
function createCompanionApi({
  fetch: fetchImpl = globalThis.fetch,
  userAgent = 'gladys-bitfocus-companion',
  timeoutMs = TIMEOUT_MS,
} = {}) {
  /**
   * @description One request; resolves with `{ status, text }`.
   * @param {{host: string, port: number}} address - Companion.
   * @param {string} path - The path.
   * @param {object} [init] - method, body, headers.
   * @returns {Promise<{status: number, text: string}>} The answer.
   */
  async function request(address, path, { method = 'GET', body, headers = {} } = {}) {
    let response;
    try {
      response = await fetchImpl(`${baseUrl(address)}${path}`, {
        method,
        body,
        headers: { 'user-agent': userAgent, ...headers },
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const reason =
        err?.name === 'TimeoutError' ? 'timeout' : (err?.cause?.code ?? err?.message ?? 'error');
      throw new CompanionError('unreachable', `Companion unreachable (${reason})`);
    }
    const text = (await response.text().catch(() => '')).slice(0, MAX_BODY);
    return { status: response.status, text };
  }

  const fail = (status, text) =>
    new CompanionError('http', `HTTP ${status}: ${String(text).slice(0, 120)}`, status);

  /**
   * @description Press a button (down + up), hold it (down) or release it (up).
   * @param {{host: string, port: number}} address - Companion.
   * @param {{page: number, row: number, column: number}} location - The button.
   * @param {string} [mode] - press, down or up.
   */
  async function press(address, location, mode = 'press') {
    if (!['press', 'down', 'up'].includes(mode)) throw new Error(`Unknown press mode ${mode}`);
    const { status, text } = await request(address, `${locationPath(location)}/${mode}`, {
      method: 'POST',
    });
    if (status === 204) throw new CompanionError('no_button', 'No button there', status);
    if (status !== 200) throw fail(status, text);
  }

  /**
   * @description Change the text and colors of a button.
   * @param {{host: string, port: number}} address - Companion.
   * @param {{page: number, row: number, column: number}} location - The button.
   * @param {{text?: string, bgcolor?: string, color?: string}} style - What changes.
   */
  async function style(address, location, fields) {
    const body = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== undefined && value !== null),
    );
    const { status, text } = await request(address, `${locationPath(location)}/style`, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    });
    if (status === 204) throw new CompanionError('no_button', 'No button there', status);
    if (status !== 200) throw fail(status, text);
  }

  /**
   * @description Set a custom variable (it must exist in Companion).
   * @param {{host: string, port: number}} address - Companion.
   * @param {string} name - Its name, without "custom:".
   * @param {string} value - The value.
   */
  async function setCustomVariable(address, name, value) {
    const { status, text } = await request(address, `/api/custom-variable/${segment(name)}/value`, {
      method: 'POST',
      body: String(value),
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
    if (status === 404) {
      throw new CompanionError('unknown_variable', `No custom variable "${name}"`, status);
    }
    if (status !== 200) throw fail(status, text);
  }

  /**
   * @description Read a variable: custom (connection "custom") or of a
   * connection (its label, or "internal").
   * @param {{host: string, port: number}} address - Companion.
   * @param {{connection: string, name: string}} variable - The variable.
   * @returns {Promise<string|null>} Its value, null when unknown.
   */
  async function getVariable(address, { connection, name }) {
    const path =
      connection === 'custom'
        ? `/api/custom-variable/${segment(name)}/value`
        : `/api/variable/${segment(connection)}/${segment(name)}/value`;
    const { status, text } = await request(address, path);
    if (status === 404) return null;
    if (status !== 200) throw fail(status, text);
    return text;
  }

  /**
   * @description Check that the HTTP API answers (the clock of Companion).
   * @param {{host: string, port: number}} address - Companion.
   * @returns {Promise<string>} The time Companion gives.
   */
  async function probe(address) {
    const value = await getVariable(address, { connection: 'internal', name: 'time_hms' });
    if (value === null) throw new CompanionError('http', 'Not a Companion HTTP API', 404);
    return value;
  }

  const restError = (status, text) => {
    let code = null;
    try {
      code = JSON.parse(text)?.error?.code ?? null;
    } catch {
      // not JSON
    }
    if (status === 401) return new CompanionError('token', 'Invalid API token', status);
    if (status === 403 && code === 'API_DISABLED') {
      return new CompanionError('api_disabled', 'The REST API is disabled', status);
    }
    if (status === 403) return new CompanionError('token', 'Token without this scope', status);
    if (status === 409) {
      return new CompanionError('surface_offline', 'The surface is not connected', status);
    }
    if (status === 404 && code !== null) {
      return new CompanionError('unknown_surface', 'Unknown surface', status);
    }
    if (status === 404)
      return new CompanionError('api_disabled', 'No REST API (Companion < 5.1)', status);
    return fail(status, text);
  };

  /**
   * @description The surfaces Companion knows (REST API v2).
   * @param {{host: string, port: number}} address - Companion.
   * @param {string} token - The API token.
   * @returns {Promise<object[]>} The surfaces.
   */
  async function surfaces(address, token) {
    const { status, text } = await request(address, '/api/v2/surfaces/v1', {
      headers: { authorization: `Bearer ${token}`, accept: 'application/json' },
    });
    if (status !== 200) throw restError(status, text);
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      throw new CompanionError('http', 'Unreadable list of surfaces', status);
    }
    return Array.isArray(body?.data) ? body.data : [];
  }

  /**
   * @description Set the brightness of a surface.
   * @param {{host: string, port: number}} address - Companion.
   * @param {string} token - The API token (scope "write").
   * @param {string} id - The surface id.
   * @param {number} brightness - 0 to 100.
   */
  async function setBrightness(address, token, id, brightness) {
    const value = Math.max(0, Math.min(100, Math.round(Number(brightness))));
    if (!Number.isFinite(value)) throw new Error('Invalid brightness');
    const { status, text } = await request(address, `/api/v2/surfaces/v1/${segment(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ brightness: value }),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json',
      },
    });
    if (status !== 200) throw restError(status, text);
  }

  return { press, style, setCustomVariable, getVariable, probe, surfaces, setBrightness };
}

export { DEFAULT_HTTP_PORT, CompanionError, createCompanionApi, baseUrl };
