# CLAUDE.md

Project rules for coding assistants (Claude Code reads this file) and for human
contributors.

## What this is

A Gladys Assistant **external integration** for **Bitfocus Companion** (and
the Stream Decks and other surfaces it drives): a Node.js service (Node 22.2+,
ESM, no build step) that runs in its own sandboxed Docker container and talks
to Gladys through
[`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js),
its only runtime dependency. It follows the buttons of Companion over the
**Satellite protocol** (TCP 16622, button subscriptions: API 1.10+, Companion
4.1+, off by default in Companion: Settings → Protocols → Satellite → "Enable
Button Subscriptions API") and drives Companion over its **HTTP API** (port
8000: press, style, custom variables) and, with a token, its **REST API v2**
(Companion 5.1+: surfaces, brightness). Facts from the docs and source of
[bitfocus/companion](https://github.com/bitfocus/companion) (MIT: protocol
facts only, never its code), checked against a real Companion 5.1.3.
Transport: local. Discovery: mDNS `_comp-sat-tcp._tcp`, browsed by Gladys
(`scanNetwork('mdns')`).

## Commands

```bash
npm install
npm test                                  # node --test, the built-in runner
node --test test/app.test.js              # one file
DEBUG=gladys-integration-sdk npm test     # with the SDK debug logs
npm run coverage                          # tests with the coverage of node --test
npm run lint                              # ESLint
npm run format:check                      # Prettier, as the CI runs it
npm run format                            # Prettier, fix in place
npx github:GladysAssistant/integration-store . --skip-image-check   # store checks
scripts/build-cover.sh                    # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh              # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next     # the version the next release would get
```

Without a Stream Deck: `docker run -p 8000:8000 -p 16622:16622
ghcr.io/bitfocus/companion/companion:v5.1.3`, create buttons in its web
interface (or its tRPC websocket), turn on the subscriptions, and press
buttons with `POST /api/location/<p>/<r>/<c>/press`.

## Architecture

```
index.js                SDK wiring only (new GladysIntegration + createApp)
src/app.js              every handler, registered before connect(); where
                        Companion is (typed, /data, mDNS), the Satellite
                        connection, presses → action states + scene events,
                        texts (10 s gap), Gladys' own presses (no echo),
                        scene actions, the page widget and its picture,
                        surfaces (REST, 30 s), the 5 s clock
src/satellite.js        the Satellite client: BEGIN / CAPS, ADD-SUB /
                        REMOVE-SUB, SUB-STATE, PING every 2 s (Companion drops
                        a connection idle for 5 s), reconnection with backoff
src/protocol.js         the line format of the Satellite protocol
src/companion-api.js    the HTTP client: press / down / up, style, custom and
                        module variables, probe, REST surfaces, brightness
src/buttons.js          the model of a followed button (SUB-STATE → press
                        events, text, colors, bitmap), its device and states
src/surfaces.js         one device per surface (brightness, page shown)
src/locations.js        page/row/column, ranges, variable names
src/png.js              PNG encoder (node:zlib) and the page picture
src/events.js           scene trigger and action keys, event data
src/widgets.js          the page widget
src/state.js            /data/state.json: the Companion found
src/config.js           configuration (address, ports, buttons, token, language)
src/i18n.js             runtime texts, en / fr / de / es
gladys-assistant-integration.json   manifest
docs/{en,fr,de,es}.md   user documentation, re-hosted by the store
docs/illustrations/     generated widget images (render.sh, gen.mjs, render.js)
test/helpers/companion.js  a made-up HTTP Companion and Satellite connector
test/satellite.test.js  the real Satellite client against a TCP server on 127.0.0.1
test/fixtures/stream-deck-page.json  pictures of made-up buttons, drawn by a
                        Companion 5.1.3 (illustrations)
.github/scripts/release.mjs   version, changelog, bump (tested in test/)
```

## Rules

- **No echo.** A press Gladys makes (press feature, scene action, widget) marks
  the button for 3 s (`OWN_PRESS_MS`, the up of a "down" included): its
  SUB-STATE then gives neither an `action` state nor a scene event. Never
  remove this: a scene reacting to a button and pressing it would loop.
- **Every press counts.** The `action` states go through `publishStates`
  (never `publishChangedStates`: two clicks in a row are two states), capped
  at 120 per minute. Values are the core's BUTTON_STATUS: 39 ON_PRESS, 1
  CLICK, 6 LONG_CLICK.
- **External ids are forever**, and so is every key users store: the devices
  `ext:<selector>:button:p<page>-r<row>-c<column>` and
  `ext:<selector>:surface:<Companion id, [^\w.-] → ->`, the feature keys
  (`press`, `action`, `text`; `brightness`, `page`), feature `category` /
  `type` / `unit` / `min` / `max` / `step`, the keys of `config_schema`, the
  select values, `actions`, the widget and its settings (`page`, `button_1`…
  `button_4`), the scene triggers (fields, options, variables) and scene
  actions (fields, outputs). `test/structure.test.js` compares them to
  `test/fixtures/discovery.baseline.json`: never update the baseline to make a
  test pass without a documented migration.
- **`should_poll` stays false**: Companion pushes the button states; texts at
  most every 10 s per button (a clock redraws every second); surfaces read
  every 30 s by the integration's own clock.
- **Keep-alive**: Companion closes a Satellite connection silent for 5 s:
  `PING_MS` stays well under it.
- **Gladys does not pass DEBUG / LOG_LEVEL to the container**: never tell a
  store user to set them; "Test the connection" is the diagnostic button.
- **The container rootfs is read-only.** Write only under `/data`.
- **Four languages.** Every user-facing text (manifest, runtime messages in
  `src/i18n.js`, `docs/*.md`, README) exists in English, French, German and
  Spanish. `test/i18n.test.js` checks it. Companion's own labels (Settings →
  Protocols → …, "Enable Button Subscriptions API", "Allow API to modify
  style") stay in English: its interface is in English.
- **Widget budget**: 8 components, 1 image, 4 buttons.
- **Widget images.** After any change to the content of the widget, run
  `docs/illustrations/render.sh` again and look at the four PNG files.
- **No copied code.** The protocol facts come from Companion's docs and source.
- **Versions belong to the Release workflow**: never edit `version` in
  `package.json`, the lockfile or the manifest, nor the `docker_image` tag.
  The version stays below 1.0.0 until the maintainer runs the Release workflow
  with `release-as: 1.0.0`.
- **Changelog.** Never edit CHANGELOG.md by hand, it is generated at the
  release. Write the PR title as the line the user will read.
- **Commits and PR titles** follow Conventional Commits, in English: `feat` ->
  minor, `fix` / `perf` -> patch, `!` or `BREAKING CHANGE:` -> major (minor
  below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build`
  release nothing.
- **Manifest.** Texts are objects `{ "en", "fr", "de", "es" }`; the catalog
  `description` holds 10 to 100 characters per language; the file stays under
  100 KB. `>=5.3.0`; no `countries`; the only permission is
  `network_discovery` `mdns` `_comp-sat-tcp._tcp`. Transport: `["local"]`.
- **CI smoke test.** `ci.yml` counts the features of a button (3) and of a
  surface (2) in the Docker image: update it with the features.
- **Forum drafts** (`.github/forum-*.md`) are never committed.
- **Style.** Prettier formats, ESLint catches mistakes. Comments explain why,
  in English. Tests never touch the network (satellite.test.js stays on
  127.0.0.1).
