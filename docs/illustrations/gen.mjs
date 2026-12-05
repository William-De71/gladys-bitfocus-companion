// Widget contents for the generated illustrations, built by the real code of
// the integration: the app itself (src/app.js) and the real HTTP client,
// wired to the fake Gladys of the SDK and the made-up Companion of the tests
// (test/helpers/companion.js). The buttons are made up; their pictures in
// test/fixtures/stream-deck-page.json were drawn by a Companion 5.1.3 for
// these made-up buttons. Never real data.
// Written as JSON for render.js: node gen.mjs <repo> <out.json>

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [repo, out] = process.argv.slice(2);
const load = (file) => import(pathToFileURL(join(repo, file)).href);
const { createApp } = await load('src/app.js');
const { createCompanionApi } = await load('src/companion-api.js');
const { LANGUAGES } = await load('src/i18n.js');
const { fakeCompanion, fakeSatellite, subState, rgbOfPng } = await load(
  'test/helpers/companion.js',
);
const { createFakeGladys } = await import(
  pathToFileURL(join(repo, 'node_modules/@gladysassistant/integration-sdk/lib/testing.js')).href
);

const manifest = JSON.parse(readFileSync(join(repo, 'gladys-assistant-integration.json'), 'utf8'));
const page = JSON.parse(readFileSync(join(repo, 'test/fixtures/stream-deck-page.json'), 'utf8'));
const WIDGET_KEYS = ['page'];
const T0 = Date.parse('2026-12-05T19:30:00Z');
const id = (location) =>
  `ext:test-integration:button:p${location.replaceAll('/', '-').replace(/^(\d+)-(\d+)-(\d+)$/, '$1-r$2-c$3')}`;

/**
 * @description One language: the page widget and its picture.
 * @param {string} language - Language.
 * @returns {Promise<object>} The widget contents and images.
 */
async function contents(language) {
  const satellite = fakeSatellite();
  const gladys = createFakeGladys({
    config: { host: '192.168.1.20', buttons: '1/0-2/0-4', language },
  });
  const app = createApp(gladys, {
    api: createCompanionApi({ fetch: fakeCompanion() }),
    satellite,
    now: () => T0,
    statePath: null,
    tickMs: 0,
    timezone: 'Europe/Paris',
  });
  await gladys.connect();
  await app.idle();
  satellite.last().ready();
  for (const [location, button] of Object.entries(page)) {
    satellite
      .last()
      .state(
        location,
        subState({ text: button.text, color: button.color, bitmap: rgbOfPng(button.png) }),
      );
  }
  await app.idle();
  const settings = {
    page: 1,
    button_1: id('1/0/1'),
    button_2: id('1/0/2'),
    button_3: id('1/0/4'),
    button_4: id('1/2/4'),
  };
  const content = (await gladys.fake.widgetGet('page', { language, settings })).data.content;
  const images = {};
  for (const component of content.components.filter((c) => c.type === 'image')) {
    const reply = await gladys.fake.widgetGetImage(component.key);
    images[component.key] = `data:image/png;base64,${reply.data.image}`;
  }
  app.stop();
  await gladys.fake.shutdown();
  return { contents: { page: content }, images };
}

const all = {};
let images = {};
for (const language of LANGUAGES) {
  const result = await contents(language);
  all[language] = result.contents;
  images = { ...images, ...result.images };
}

const card = (key) => {
  const widget = manifest.widgets.find((item) => item.key === key);
  return { icon: widget.icon, label: widget.label };
};
writeFileSync(
  out,
  JSON.stringify({
    contents: all,
    images,
    cards: Object.fromEntries(WIDGET_KEYS.map((key) => [key, card(key)])),
  }),
);
