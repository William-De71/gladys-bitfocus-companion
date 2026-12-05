// -----------------------------------------------------------------------------
// Button locations and variable names, as users type them.
//
// A button is `page/row/column`, the notation of Companion (the page from 1,
// the row and the column from 0, as the HTTP API and the grid of the Buttons
// page show them). The configuration lists the buttons to follow, separated
// by commas, spaces or new lines; a range of rows or columns covers several:
//
//   1/0/0, 1/0/1          two buttons
//   1/0/0-7               the first row of page 1 (8 buttons)
//   2/0-3/0-7             the whole page 2 of a Stream Deck XL (32 buttons)
//
// A variable is written as in Companion, with or without $( ): `custom:name`
// (or just `name`) for a custom variable, `<connection>:<name>` for the
// variable of a connection (`internal:time_hms`, `obs:recording`).
// -----------------------------------------------------------------------------

const MAX_BUTTONS = 64;
const MAX_PAGE = 999;
const MAX_INDEX = 99;

/**
 * @description A location as a string.
 * @param {{page: number, row: number, column: number}} location - The button.
 * @returns {string} "1/0/3".
 */
const formatLocation = (location) => `${location.page}/${location.row}/${location.column}`;

/**
 * @description Parse one location ("1/0/3", spaces tolerated).
 * @param {string} text - The text.
 * @returns {{page: number, row: number, column: number}|null} The location.
 */
function parseLocation(text) {
  const match = String(text ?? '')
    .trim()
    .match(/^(\d{1,3})\s*\/\s*(\d{1,2})\s*\/\s*(\d{1,2})$/);
  if (!match) return null;
  const [page, row, column] = match.slice(1).map(Number);
  if (page < 1 || page > MAX_PAGE || row > MAX_INDEX || column > MAX_INDEX) return null;
  return { page, row, column };
}

/**
 * @description Parse the list of buttons to follow.
 * @param {string} text - "1/0/0-7, 2/1/3".
 * @returns {{locations: Array<{page: number, row: number, column: number}>,
 *   invalid: string[], truncated: boolean}} The buttons (sorted, unique, at
 *   most MAX_BUTTONS), the entries not understood, whether some were left out.
 */
function parseLocations(text) {
  const found = new Map();
  const invalid = [];
  const range = (value) => {
    const match = value.trim().match(/^(\d{1,2})(?:\s*-\s*(\d{1,2}))?$/);
    if (!match) return null;
    const from = Number(match[1]);
    const to = match[2] === undefined ? from : Number(match[2]);
    if (to < from || to > MAX_INDEX) return null;
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  };
  // Entries: separated by commas, semicolons, new lines or spaces between
  // two complete entries ("1/0/0 1/0/1").
  const entries = String(text ?? '')
    .split(/[,;\n]+|\s+(?=\d+\s*\/)/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of entries) {
    const parts = entry.split('/');
    const page = Number(parts[0]?.trim());
    const rows = parts.length === 3 ? range(parts[1]) : null;
    const columns = parts.length === 3 ? range(parts[2]) : null;
    if (
      !/^\d{1,3}$/.test(parts[0]?.trim() ?? '') ||
      page < 1 ||
      page > MAX_PAGE ||
      !rows ||
      !columns
    ) {
      invalid.push(entry.slice(0, 40));
      continue;
    }
    for (const row of rows) {
      for (const column of columns) {
        const location = { page, row, column };
        found.set(formatLocation(location), location);
      }
    }
  }
  const sorted = [...found.values()].sort(
    (a, b) => a.page - b.page || a.row - b.row || a.column - b.column,
  );
  return {
    locations: sorted.slice(0, MAX_BUTTONS),
    invalid,
    truncated: sorted.length > MAX_BUTTONS,
  };
}

/**
 * @description Parse a variable name.
 * @param {string} text - "custom:salon", "$(obs:recording)", "salon".
 * @returns {{connection: string, name: string}|null} The variable.
 */
function parseVariable(text) {
  let value = String(text ?? '').trim();
  const wrapped = value.match(/^\$\((.*)\)$/s);
  if (wrapped) value = wrapped[1].trim();
  if (!value) return null;
  const colon = value.indexOf(':');
  const connection = colon === -1 ? 'custom' : value.slice(0, colon).trim();
  const name = colon === -1 ? value : value.slice(colon + 1).trim();
  if (!connection || !name || !/^[\w.-]+$/.test(connection) || !/^[\w.:-]+$/.test(name)) {
    return null;
  }
  return { connection, name };
}

export { MAX_BUTTONS, formatLocation, parseLocation, parseLocations, parseVariable };
