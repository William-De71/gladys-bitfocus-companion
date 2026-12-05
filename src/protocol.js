// -----------------------------------------------------------------------------
// The line format of the Companion Satellite protocol (TCP port 16622).
//
// One message per line: a command, an optional status (OK or ERROR), then
// KEY=VALUE parameters separated by spaces. Companion writes the strings in
// double quotes without escaping them (texts are base64), numbers and booleans
// bare (1 / 0); a key alone means "true".
//
//   BEGIN CompanionVersion="5.1.3+10036-stable-93ea3fa61c" ApiVersion="1.14.0"
//   CAPS SUBSCRIPTIONS=1 NONSQUARE=1 BITMAP_FORMATS="rgb,png,webp"
//   ADD-SUB OK SUBID="b-1-0-3"
//   ADD-SUB ERROR MESSAGE="Subscriptions not enabled"
//   SUB-STATE SUBID="b-1-0-3" PRESSED=0 TYPE="BUTTON" COLOR="#ff8800" TEXT="U2Fsb24="
//
// Facts from companion/lib/Service/Satellite/SatelliteApi.ts (sendMessage) of
// Bitfocus Companion 5.1.3; no code copied.
// -----------------------------------------------------------------------------

const STATUSES = new Set(['OK', 'ERROR']);

/**
 * @description Parse one line of the protocol.
 * @param {string} line - The line, without its line feed.
 * @returns {{command: string, status: string|null, params: Record<string, string|true>}|null}
 *   The message, null for an empty line.
 * @example
 * parseLine('ADD-SUB ERROR MESSAGE="Subscriptions not enabled"');
 * // -> { command: 'ADD-SUB', status: 'ERROR', params: { MESSAGE: 'Subscriptions not enabled' } }
 */
function parseLine(line) {
  const text = String(line ?? '').replace(/\r$/, '');
  let index = 0;
  const skipSpaces = () => {
    while (index < text.length && text[index] === ' ') index += 1;
  };
  const readWord = () => {
    const start = index;
    while (index < text.length && text[index] !== ' ' && text[index] !== '=') index += 1;
    return text.slice(start, index);
  };

  skipSpaces();
  const command = readWord();
  if (!command) return null;
  // A stray "=" right after the command: not a message of the protocol.
  if (text[index] === '=') return null;

  let status = null;
  const params = {};
  let first = true;
  while (index < text.length) {
    skipSpaces();
    if (index >= text.length) break;
    const key = readWord();
    if (!key) {
      // "=value" without a key: skip the token.
      while (index < text.length && text[index] !== ' ') index += 1;
      continue;
    }
    if (text[index] !== '=') {
      if (first && STATUSES.has(key)) status = key;
      else params[key] = true;
      first = false;
      continue;
    }
    first = false;
    index += 1; // "="
    if (text[index] === '"') {
      // Quoted: up to the next quote followed by a space or the end.
      const start = index + 1;
      let end = start;
      while (
        end < text.length &&
        !(text[end] === '"' && (end + 1 === text.length || text[end + 1] === ' '))
      ) {
        end += 1;
      }
      params[key] = text.slice(start, end);
      index = Math.min(text.length, end + 1);
    } else {
      const start = index;
      while (index < text.length && text[index] !== ' ') index += 1;
      params[key] = text.slice(start, index);
    }
  }
  return { command, status, params };
}

/**
 * @description Format one line of the protocol (without the line feed).
 * Strings go bare when they hold no space or quote, else quoted; a quote
 * inside a value cannot be sent and is refused.
 * @param {string} command - The command (ADD-SUB, PING...).
 * @param {Record<string, string|number|boolean>} [params] - Its parameters.
 * @returns {string} The line.
 * @example
 * formatLine('ADD-SUB', { SUBID: 'b-1-0-3', LOCATION: '1/0/3', TEXT: true });
 * // -> 'ADD-SUB SUBID=b-1-0-3 LOCATION=1/0/3 TEXT=1'
 */
function formatLine(command, params = {}) {
  const chunks = [command];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    let text;
    if (typeof value === 'boolean') text = value ? '1' : '0';
    else if (typeof value === 'number') text = String(value);
    else {
      text = String(value);
      if (text.includes('"') || /[\r\n]/.test(text)) {
        throw new Error(`Unsupported character in the value of ${key}`);
      }
      if (text === '' || text.includes(' ')) text = `"${text}"`;
    }
    chunks.push(`${key}=${text}`);
  }
  return chunks.join(' ');
}

/**
 * @description A parameter read as a boolean, the way Companion does
 * (0, false, no, off and the empty string are false).
 * @param {string|true|undefined} value - The parameter.
 * @returns {boolean} Its truth.
 */
function isTrue(value) {
  if (value === true) return true;
  if (value === undefined || value === null) return false;
  return !['', '0', 'false', 'no', 'off'].includes(String(value).trim().toLowerCase());
}

/**
 * @description Decode a base64 text parameter (TEXT), lenient on garbage.
 * @param {string|true|undefined} value - The parameter.
 * @returns {string} The text, '' when absent.
 */
function decodeText(value) {
  if (typeof value !== 'string' || value === '') return '';
  return Buffer.from(value, 'base64').toString('utf8');
}

export { parseLine, formatLine, isTrue, decodeText };
