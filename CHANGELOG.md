# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions
follow [Semantic Versioning](https://semver.org/). This file is generated at
each release from the Conventional Commits: do not edit it by hand.

## [0.1.0] - 2026-12-05

### Added

- Bitfocus Companion on your own network: found by mDNS (`_comp-sat-tcp._tcp`, searched by Gladys) or typed in the configuration, kept in /data; a "Test the connection" button that checks both APIs, the buttons and the surfaces.
- One Gladys device per followed button (up to 64, typed as `page/row/column` with ranges): press it from Gladys, every press seen (39 when it goes down, 1 short, 6 long), its text; live over one Satellite connection and the button subscriptions of Companion.
- Presses Gladys makes itself are never reported back, so a scene can react to a button and press it without looping.
- Optional surfaces (Companion 5.1+, REST API key): one device per Stream Deck, its brightness (read and set) and the page it shows.
- Scene triggers: button pressed, short or long press (with how long it was held), connection lost or back.
- Scene actions: press, hold or release any button, set a custom variable, read a variable, change the text and colors of a button.
- Dashboard widget: the picture of a page of buttons as Companion draws it, live, the connection, and up to four buttons to press.
- English, French, German and Spanish everywhere: settings, devices, widget, scenes and documentation.

[0.1.0]: https://github.com/William-De71/gladys-bitfocus-companion/releases/tag/v0.1.0
