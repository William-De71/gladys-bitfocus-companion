# Gladys Bitfocus Companion

**English** · [Français](README.fr.md) · [Deutsch](README.de.md) · [Español](README.es.md)

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/William-De71/gladys-bitfocus-companion?sort=semver)](https://github.com/William-De71/gladys-bitfocus-companion/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-bitfocus-companion/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-bitfocus-companion/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Bitfocus Companion for Gladys Assistant](cover.jpg)

[Gladys Assistant](https://gladysassistant.com) external integration for **Bitfocus Companion**, the free software that drives Stream Decks and other button surfaces. Your Stream Deck becomes a physical control panel for your home: a key pressed on it starts a Gladys scene, and Gladys shows temperatures or states on its keys.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Not affiliated with Bitfocus nor Elgato. Written after the documentation and the source code of Companion (its HTTP API, its REST API and its Satellite protocol) and tested against a real Companion 5.1.3, with buttons pressed through its API and a test surface; not yet with a physical Stream Deck.

## Features

- **Discovery**: Gladys browses the network for Companion (mDNS `_comp-sat-tcp._tcp`); or type its address.
- **One Gladys device per button followed** (up to 64, like `1/0/0-7`): press it from Gladys, see each press (short or long), read its text.
- **Live, without polling**: one Satellite connection (TCP 16622) follows the buttons through the button subscriptions of Companion: every press on any surface reaches Gladys at once.
- **Gladys → Stream Deck**: set a custom variable of Companion (show `$(custom:living_room)` on a key), change the text and colors of a button, press it.
- **Surfaces** (optional, Companion 5.1 and later, REST API token): one device per Stream Deck, its brightness (dim it at night) and the page shown.
- **3 scene triggers**, **4 scene actions**, **1 dashboard widget** (below), a **Test the connection** button.
- Four languages everywhere: English, French, German, Spanish.

## How it works

![Architecture: Gladys browses mDNS, the integration container follows the buttons of Companion over its Satellite protocol and drives it over its HTTP API; Companion drives the Stream Deck (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[gladys-bitfocus-companion container]
  I -- "devices, states, scene events, widget" --> G
  G -- "mDNS _comp-sat-tcp._tcp (scanNetwork)" --> C[Bitfocus Companion]
  I -- "Satellite TCP 16622: ADD-SUB, SUB-STATE (pressed, text, bitmap)" --> C
  I -- "HTTP 8000: press, style, custom-variable; REST v2: surfaces" --> C
  C -- "USB" --> D[Stream Deck]
  S[(/data/state.json)] -- "Companion found" --> I
```

From a key pressed to a scene:

```mermaid
sequenceDiagram
  participant U as User
  participant D as Stream Deck
  participant C as Companion
  participant I as Integration
  participant G as Gladys
  I->>C: ADD-SUB LOCATION=1/0/4 (for each button followed)
  C-->>I: SUB-STATE text "Good night", not pressed
  I->>G: discovered device "Good night (1/0/4)"
  U->>G: Discover, add the button
  U->>D: holds the key for one second
  C-->>I: SUB-STATE PRESSED=1, then PRESSED=0
  I->>G: event button_pressed, state 39
  I->>G: event button_released (long), state 6
  G->>I: scene action set_variable living_room = 19.5 °C
  I->>C: POST /api/custom-variable/living_room/value
  C->>D: the key shows 19.5 °C
```

### Transport

Local only: Companion on your network, its Satellite port (16622) and its web port (8000). Gladys does the mDNS search (the container cannot). No data leaves your network.

## Devices and features

| Device  | Feature    | Category / type     | Meaning                                     |
| ------- | ---------- | ------------------- | ------------------------------------------- |
| Button  | Press      | `button` / `push`   | Gladys presses the button                   |
| Button  | Press seen | `button` / `click`  | 39 when it goes down, 1 short press, 6 long |
| Button  | Text       | `text` / `text`     | The text drawn on the button                |
| Surface | Brightness | `switch` / `dimmer` | 0–100 %, read and set                       |
| Surface | Page shown | `text` / `text`     | "1 – Home": the page the surface shows      |

Presses Gladys makes itself (a scene, the dashboard, the widget) are never reported back as states or events, so a scene reacting to a button can press it without looping.

## Scene triggers, actions and widgets

![Generated illustration of the Companion page widget: the buttons of page 1 as Companion draws them, the connection, and four buttons to press — not a screenshot](docs/assets/widgets.en.png)

| Kind    | Key                  | Use                                                                  |
| ------- | -------------------- | -------------------------------------------------------------------- |
| Trigger | `button_pressed`     | A followed button goes down (at once)                                |
| Trigger | `button_released`    | It is released: short or long press, held for how long               |
| Trigger | `connection_changed` | Companion silent for 30 s (lost) or back                             |
| Action  | `press_button`       | Press and release, hold or release any button                        |
| Action  | `set_variable`       | Set a custom variable (shown on keys as `$(custom:name)`)            |
| Action  | `read_variable`      | Read a variable: `custom:name`, `internal:time_hms`, `obs:recording` |
| Action  | `set_button_style`   | Change the text and colors of a button                               |
| Widget  | `page`               | The picture of a page, live, the connection, four buttons to press   |

Examples: when "Good night" is pressed → turn off the lights and close the blinds; when the living room temperature changes → set the variable `living_room` to its value; when the alarm is armed → paint the "Alarm" key red; at 22:00 → dim the Stream Deck to 10 %.

## Requirements

- Gladys Assistant **5.3.0** or later (older instances cannot install it).
- Bitfocus Companion **4.1** or later on the same network (5.1 or later for the surfaces), with **Settings → Protocols → Satellite → Enable Button Subscriptions API** turned on (off by default). Pressing buttons and the variables work with older versions too.

## Installation

- **From the store**: Integrations → Bitfocus Companion → Install.
- **From the repository URL**: Integrations → external integration → `https://github.com/William-De71/gladys-bitfocus-companion`.
- **Developer mode**: run `npm start` with the variables given by Gladys (see Development).

## Configuration

| Field or button               | Default   | Meaning                                                   |
| ----------------------------- | --------- | --------------------------------------------------------- |
| Companion address             | —         | IP or name of the computer running Companion              |
| Find Companion on the network | yes       | mDNS `_comp-sat-tcp._tcp` when the address is empty       |
| Web interface port            | 8000      | The HTTP API of Companion                                 |
| Satellite port                | 16622     | The Satellite API (fixed in Companion)                    |
| Buttons to follow             | —         | `1/0/0-7, 1/1/0`: page/row/column, ranges allowed, 64 max |
| Long press from (ms)          | 600       | Threshold of a long press                                 |
| REST API key (optional)       | —         | Companion 5.1+, scope "write": the surfaces               |
| Language of the texts         | automatic | Device names and the texts given to scenes                |
| Test the connection           | —         | Both APIs, the buttons followed, the surfaces             |

## Usage

1. In Companion, turn on **Settings → Protocols → Satellite → Enable Button Subscriptions API**.
2. In Gladys, list the **buttons to follow** (Integrations → Bitfocus Companion → Configuration), then press **Test the connection**.
3. **Discover**, then add the buttons (and the surfaces).
4. Write your scenes, and add the **Companion page** widget to a dashboard.

## Development

```bash
npm install
npm test                       # node --test, never touches the network
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg from docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

Locally, the SDK reads `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` and `GLADYS_INTEGRATION_SELECTOR` (given by Gladys in developer mode), and the integration reads `TZ` (first guess of the language). `DEBUG=gladys-integration-sdk` shows the SDK logs. Without a Stream Deck, Companion runs in Docker (`ghcr.io/bitfocus/companion/companion`, ports 8000 and 16622): its web buttons and its HTTP API press buttons like a real surface.

The tests cover the line format of the Satellite protocol, the real Satellite client against a TCP server on 127.0.0.1 (handshake, subscriptions, PING, reconnection, timeouts, an old Companion, subscriptions off), the HTTP client (press, style, variables, surfaces, errors), the locations typed, the PNG encoder, the devices (fields Discovery requires, category / type pairs, states), the manifest, the four languages, the release script, and the whole integration against the fake Gladys of the SDK (presses short and long, Gladys' own presses, texts, triggers, actions, the widget and its picture, surfaces, mDNS, a lost connection). `test/structure.test.js` freezes every key users store.

## Release process

![Release pipeline (illustration)](docs/assets/release-pipeline.svg)

Every merge on `main` runs the CI, then computes the version from the [Conventional Commits](https://www.conventionalcommits.org/) since the last tag: `feat` → minor, `fix` / `perf` → patch, `!` or `BREAKING CHANGE` → major (a minor below 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` alone publish nothing. The changelog section is generated, the tag pushed, the multi-architecture image built, then `main` receives the release commit, the GitHub Release is created and a last job checks the public image, the store validator and the topic.

- The pull request title becomes the squash commit, then the changelog line: write it in English, for the user (`pr-title.yml` checks it). Never edit `CHANGELOG.md` by hand.
- 1.0.0 is a decision: Actions → Release → Run workflow with `release-as: 1.0.0`. `dry-run` shows the version and the notes without publishing.
- **Protected branch**: rulesets require a pull request on `main` and lock the `v*` tags; only the maintainer and deploy keys get through. The release pushes with the deploy key of the `release` environment (secret `RELEASE_DEPLOY_KEY`, `main` only): a run from another branch never gets it. `build.yml` and `github-release.yml` do not start on a tag: the release calls them, or run them by hand (Actions → Run workflow, with `version` for the image) to finish a release.
- After the first release, make the `ghcr.io` package public (Package settings → Change visibility), or Gladys cannot pull it.

## Troubleshooting

See [docs/en.md](docs/en.md#troubleshooting). Report issues with the versions of Gladys, of the integration and of Companion, the result of "Test the connection" and the logs of the integration.

## Contributing

Issues and pull requests are welcome. Run `npm run format:check && npm run lint && npm test` before opening a pull request, and keep every external id and stored key unchanged (see [CLAUDE.md](CLAUDE.md)).

## Security

See [SECURITY.md](SECURITY.md): report vulnerabilities privately. The HTTP and Satellite APIs of Companion have no password: anyone on your network can press its buttons, with or without Gladys. Keep Companion on your local network and never open its ports to the Internet. The REST API key is stored as a secret by Gladys and never logged.

## Screenshots to come

The images above are illustrations, not screenshots. Real screenshots will go in `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (the buttons to follow and "Test the connection"), `discovery.png` (the buttons found), `device.png` (a button and its last press), `scene.png` (a scene started by a long press), and a photo of a Stream Deck showing a Gladys value.

## License

[Apache License 2.0](LICENSE) — see also [NOTICE](NOTICE). The protocol facts come from the documentation and the source code of Bitfocus Companion (MIT); no code was copied. Bitfocus Companion belongs to Bitfocus AS, Stream Deck is a trademark of Corsair (Elgato): both are named here only to say what the integration works with. Thanks to the Gladys documentation and SDK.
