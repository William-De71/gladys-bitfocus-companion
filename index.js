// -----------------------------------------------------------------------------
// Entry point of the Bitfocus Companion external integration.
//
// Brings the buttons of Companion, and the Stream Deck and other surfaces it
// drives, into Gladys:
//   - devices: one per button followed (press it, what the user did on it,
//     its text) and, with a REST API token, one per surface (brightness,
//     page shown);
//   - scene triggers: a button pressed, released (short or long press),
//     Companion lost or back;
//   - scene actions: press a button, set or read a variable, change the text
//     and colors of a button;
//   - dashboard widget: the picture of a page of buttons, with buttons.
//
// This file only wires the SDK client: the handlers are in src/app.js.
//
// Environment variables provided by the Gladys supervisor:
//   GLADYS_HOST_API_URL / GLADYS_INTEGRATION_TOKEN / GLADYS_INTEGRATION_SELECTOR
// The SDK reads them automatically: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { createApp } from './src/app.js';
import { createCompanionApi } from './src/companion-api.js';
import { createSatellite } from './src/satellite.js';

const { version, homepage } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
);

const gladys = new GladysIntegration();
createApp(gladys, {
  api: createCompanionApi({ userAgent: `gladys-bitfocus-companion/${version} (+${homepage})` }),
  satellite: createSatellite({ logger }),
});

// --- Startup -----------------------------------------------------------------------
logger.info(`Starting the Bitfocus Companion integration ${version}...`);
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
