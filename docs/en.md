# Bitfocus Companion

## Overview

[Bitfocus Companion](https://bitfocus.io/companion) is the free software that drives Stream Decks and other button surfaces (X-keys, Loupedeck, its own web buttons). With this integration, your Stream Deck becomes a control panel for your home: a key pressed starts a Gladys scene, a long press another one, and Gladys can show a temperature or a state on a key, or dim the Stream Deck at night.

Everything stays on your local network: Gladys talks to Companion over its Satellite protocol (port 16622) and its HTTP API (port 8000). No account, no cloud.

## Prerequisites

- Gladys Assistant 5.3.0 or later.
- Bitfocus Companion 4.1 or later, on a computer or a Raspberry Pi of the same network (5.1 or later to see the surfaces).
- In Companion, **Settings → Protocols → Satellite → Enable Button Subscriptions API** turned on. It is off by default: without it, pressing buttons from Gladys and the variables still work, but no press reaches Gladys.

## Configuration

| Field                         | Meaning                                                                                        |
| ----------------------------- | ---------------------------------------------------------------------------------------------- |
| Companion address             | IP or name of the computer running Companion. Empty: Gladys looks for it on the network.       |
| Find Companion on the network | mDNS search when the address is empty (on by default).                                         |
| Web interface port            | 8000 unless you changed it in Companion.                                                       |
| Satellite port                | 16622 (fixed in Companion).                                                                    |
| Buttons to follow             | `page/row/column`, as in Companion, separated by commas. `1/0/0-7` is the first row of page 1. |
| Long press from (ms)          | A press held at least this long is a long press (600 ms by default).                           |
| REST API key                  | Optional. Companion 5.1+: Settings → Protocols → REST API, add a key with the "write" scope.   |
| Language of the texts         | Device names and scene texts. Automatic follows the language of your dashboard.                |

Then press **Test the connection**: it checks both APIs, says how many buttons answered and lists the surfaces.

## Usage

### Devices

Open **Discover**: each followed button is a device named after its text (for example "Good night (1/0/4)"), each surface (with the REST key) one more device.

- **Press**: a button on the dashboard that presses the key in Companion.
- **Press seen**: what you did on the key: 39 when it goes down, 1 for a short press, 6 for a long one (the values of the Gladys buttons).
- **Text**: the text drawn on the key, at most every 10 seconds.
- **Brightness** and **Page shown** of a surface: dim it from a scene, see which page it shows.

Presses Gladys makes itself are never reported back: a scene can react to a key and press another one without looping.

### Dashboard widget

**Companion page** draws the buttons of a page as Companion does, live, with the state of the connection and up to four buttons to press. Settings: the page, and the four buttons.

![Generated illustration of the Companion page widget, not a screenshot](https://raw.githubusercontent.com/William-De71/gladys-bitfocus-companion/main/docs/assets/widgets.en.png)

### Scenes

Triggers: **button pressed** (at once), **short or long press** (when released, with how long it was held), **connection lost or back**. Each can be limited to one button.

Actions: **press a button** (any button, followed or not; press, hold or release), **set a variable**, **read a variable**, **change a button** (text and colors).

Examples:

- When "Good night" is pressed → turn off the lights, close the blinds, arm the alarm.
- When the living room temperature changes → set the variable `living_room` to the value; in Companion, write `$(custom:living_room)` in the text of a key. Create the variable first in Companion (Variables → Custom variables).
- At 22:00 → set the brightness of the Stream Deck to 10 %.

To change a button with **change a button**, Companion 5 needs **Allow API to modify style** in the options of that button; a variable shown in its text needs nothing.

### Transport

Local only. Gladys does the mDNS search (`_comp-sat-tcp._tcp`); the integration opens one connection to Companion and keeps it alive.

## Troubleshooting

- **"cannot report the buttons"**: turn on Settings → Protocols → Satellite → Enable Button Subscriptions API in Companion; the integration reconnects by itself.
- **No device for a button**: check "Buttons to follow" (`page/row/column`, page from 1, row and column from 0); "Test the connection" lists what it did not understand.
- **"No custom variable"**: create it in Companion first (Variables → Custom variables).
- **"change a button" does nothing**: turn on "Allow API to modify style" in the options of the button.
- **Surfaces**: "API token refused" means a key without the "write" scope; "REST API is off" means Settings → Protocols → REST API is off (Companion 5.1+).
- Report issues on [GitHub](https://github.com/William-De71/gladys-bitfocus-companion/issues) with your versions of Gladys, the integration and Companion, and the result of "Test the connection".
