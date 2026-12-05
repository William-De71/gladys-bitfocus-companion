// -----------------------------------------------------------------------------
// A small PNG encoder (truecolor, 8 bits, no interlace) on node:zlib, and the
// picture of a page of buttons for the dashboard widget.
//
// Companion sends the bitmap of each button followed as raw RGB (3 bytes per
// pixel, rows from the top), 72 × 72 by default. The page is drawn as the
// grid of the buttons followed on it, from the first to the last row and
// column used; a cell without a followed button stays dark.
// -----------------------------------------------------------------------------

import { deflateSync, crc32 } from 'node:zlib';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BACKGROUND = [0x16, 0x18, 0x1d];
const EMPTY_CELL = [0x2a, 0x2d, 0x33];
const GAP = 8;
const MARGIN = 12;

/**
 * @description One chunk of a PNG file.
 * @param {string} type - IHDR, IDAT, IEND.
 * @param {Buffer} data - Its data.
 * @returns {Buffer} The chunk.
 */
function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'latin1');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, tail]);
}

/**
 * @description Encode raw RGB pixels as a PNG.
 * @param {number} width - Width in pixels.
 * @param {number} height - Height in pixels.
 * @param {Buffer} rgb - width × height × 3 bytes.
 * @returns {Buffer} The PNG file.
 */
function encodePng(width, height, rgb) {
  if (rgb.length !== width * height * 3) throw new Error('RGB buffer of the wrong size');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bits per channel
  header[9] = 2; // truecolor
  // compression, filter, interlace: 0
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgb.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * @description Fill a rectangle of an RGB canvas.
 * @param {Buffer} canvas - The canvas.
 * @param {number} width - Its width.
 * @param {object} rect - `{ x, y, w, h }`.
 * @param {number[]} color - [r, g, b].
 */
function fill(canvas, width, { x, y, w, h }, color) {
  for (let row = y; row < y + h; row += 1) {
    for (let col = x; col < x + w; col += 1) {
      const offset = (row * width + col) * 3;
      canvas[offset] = color[0];
      canvas[offset + 1] = color[1];
      canvas[offset + 2] = color[2];
    }
  }
}

/**
 * @description The picture of the buttons of a page.
 * @param {Array<{row: number, column: number, bitmap: Buffer|null, color?: string}>} cells -
 *   The buttons followed on the page; `bitmap` is RGB of size × size, else
 *   the cell is filled with `color` (#rrggbb) or left dark.
 * @param {number} size - The side of a button bitmap.
 * @returns {{png: Buffer, width: number, height: number}|null} The picture,
 *   null without buttons.
 */
function drawPage(cells, size) {
  if (cells.length === 0) return null;
  const rows = cells.map((cell) => cell.row);
  const columns = cells.map((cell) => cell.column);
  const minRow = Math.min(...rows);
  const minColumn = Math.min(...columns);
  const rowCount = Math.max(...rows) - minRow + 1;
  const columnCount = Math.max(...columns) - minColumn + 1;
  const width = MARGIN * 2 + columnCount * size + (columnCount - 1) * GAP;
  const height = MARGIN * 2 + rowCount * size + (rowCount - 1) * GAP;
  const canvas = Buffer.alloc(width * height * 3);
  fill(canvas, width, { x: 0, y: 0, w: width, h: height }, BACKGROUND);
  const byPlace = new Map(cells.map((cell) => [`${cell.row}/${cell.column}`, cell]));
  for (let r = 0; r < rowCount; r += 1) {
    for (let c = 0; c < columnCount; c += 1) {
      const x = MARGIN + c * (size + GAP);
      const y = MARGIN + r * (size + GAP);
      const cell = byPlace.get(`${minRow + r}/${minColumn + c}`);
      if (cell?.bitmap && cell.bitmap.length === size * size * 3) {
        for (let line = 0; line < size; line += 1) {
          cell.bitmap.copy(
            canvas,
            ((y + line) * width + x) * 3,
            line * size * 3,
            (line + 1) * size * 3,
          );
        }
      } else {
        const color = /^#[0-9a-f]{6}$/i.test(cell?.color ?? '')
          ? [1, 3, 5].map((i) => parseInt(cell.color.slice(i, i + 2), 16))
          : EMPTY_CELL;
        fill(canvas, width, { x, y, w: size, h: size }, cell ? color : EMPTY_CELL);
      }
    }
  }
  return { png: encodePng(width, height, canvas), width, height };
}

export { encodePng, drawPage };
