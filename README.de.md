# Gladys Bitfocus Companion

[English](README.md) · [Français](README.fr.md) · **Deutsch** · [Español](README.es.md)

[![Lizenz: Apache-2.0](https://img.shields.io/badge/Lizenz-Apache--2.0-blue.svg)](LICENSE)
[![Neueste Version](https://img.shields.io/github/v/release/William-De71/gladys-bitfocus-companion?sort=semver)](https://github.com/William-De71/gladys-bitfocus-companion/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-bitfocus-companion/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-bitfocus-companion/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Bitfocus Companion für Gladys Assistant](cover.jpg)

Externe Integration für [Gladys Assistant](https://gladysassistant.com) zu **Bitfocus Companion**, der freien Software, die Stream Decks und andere Tastenoberflächen steuert. Dein Stream Deck wird zum physischen Bedienfeld für dein Zuhause: Ein Tastendruck startet eine Gladys-Szene, und Gladys zeigt Temperaturen oder Zustände auf den Tasten an.

Benutzerdokumentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Nicht mit Bitfocus oder Elgato verbunden. Geschrieben nach der Dokumentation und dem Quellcode von Companion (HTTP-API, REST-API und Satellite-Protokoll) und getestet gegen ein echtes Companion 5.1.3, mit über die API gedrückten Tasten und einer Testoberfläche; noch nicht mit einem physischen Stream Deck.

## Funktionen

- **Suche**: Gladys sucht Companion im Netzwerk (mDNS `_comp-sat-tcp._tcp`); oder gib seine Adresse ein.
- **Ein Gladys-Gerät pro verfolgter Taste** (bis zu 64, etwa `1/0/0-7`): aus Gladys drücken, jeden Druck sehen (kurz oder lang), ihren Text lesen.
- **Live, ohne Abfragen**: Eine Satellite-Verbindung (TCP 16622) verfolgt die Tasten über die Tasten-Abonnements von Companion: Jeder Druck auf einer beliebigen Oberfläche erreicht Gladys sofort.
- **Gladys → Stream Deck**: eine benutzerdefinierte Variable von Companion setzen (`$(custom:wohnzimmer)` auf einer Taste anzeigen), Text und Farben einer Taste ändern, sie drücken.
- **Oberflächen** (optional, Companion 5.1 und neuer, REST-API-Token): ein Gerät pro Stream Deck, seine Helligkeit (nachts dimmen) und die angezeigte Seite.
- **3 Szenen-Auslöser**, **4 Szenen-Aktionen**, **1 Dashboard-Widget** (unten), eine Schaltfläche **Verbindung testen**.
- Überall vier Sprachen: Englisch, Französisch, Deutsch, Spanisch.

## Funktionsweise

![Architektur: Gladys sucht Companion per mDNS, der Container der Integration verfolgt seine Tasten über das Satellite-Protokoll und steuert es über seine HTTP-API; Companion steuert das Stream Deck (Illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[Container gladys-bitfocus-companion]
  I -- "Geräte, Zustände, Szenen-Ereignisse, Widget" --> G
  G -- "mDNS _comp-sat-tcp._tcp (scanNetwork)" --> C[Bitfocus Companion]
  I -- "Satellite TCP 16622: ADD-SUB, SUB-STATE (gedrückt, Text, Bild)" --> C
  I -- "HTTP 8000: press, style, custom-variable; REST v2: Oberflächen" --> C
  C -- "USB" --> D[Stream Deck]
  S[(/data/state.json)] -- "gefundenes Companion" --> I
```

Von einem Tastendruck zu einer Szene:

```mermaid
sequenceDiagram
  participant U as Benutzer
  participant D as Stream Deck
  participant C as Companion
  participant I as Integration
  participant G as Gladys
  I->>C: ADD-SUB LOCATION=1/0/4 (für jede verfolgte Taste)
  C-->>I: SUB-STATE Text „Gute Nacht“, nicht gedrückt
  I->>G: gefundenes Gerät „Gute Nacht (1/0/4)“
  U->>G: Gerätesuche, Taste hinzufügen
  U->>D: hält die Taste eine Sekunde
  C-->>I: SUB-STATE PRESSED=1, dann PRESSED=0
  I->>G: Ereignis button_pressed, Zustand 39
  I->>G: Ereignis button_released (lang), Zustand 6
  G->>I: Szenen-Aktion set_variable wohnzimmer = 19,5 °C
  I->>C: POST /api/custom-variable/wohnzimmer/value
  C->>D: die Taste zeigt 19,5 °C
```

### Transport

Nur lokal: Companion in deinem Netzwerk, sein Satellite-Port (16622) und sein Web-Port (8000). Gladys übernimmt die mDNS-Suche (der Container kann es nicht). Keine Daten verlassen dein Netzwerk.

## Geräte und Funktionen

| Gerät      | Funktion         | Kategorie / Typ     | Bedeutung                                 |
| ---------- | ---------------- | ------------------- | ----------------------------------------- |
| Taste      | Drücken          | `button` / `push`   | Gladys drückt die Taste                   |
| Taste      | Tastendruck      | `button` / `click`  | 39 beim Drücken, 1 kurzer Druck, 6 langer |
| Taste      | Text             | `text` / `text`     | Der auf der Taste gezeichnete Text        |
| Oberfläche | Helligkeit       | `switch` / `dimmer` | 0–100 %, lesen und setzen                 |
| Oberfläche | Angezeigte Seite | `text` / `text`     | „1 – Zuhause“: die Seite, die sie zeigt   |

Tastendrücke, die Gladys selbst ausführt (eine Szene, das Dashboard, das Widget), werden nie als Zustände oder Ereignisse zurückgemeldet: Eine Szene, die auf eine Taste reagiert, kann sie ohne Schleife drücken.

## Szenen-Auslöser, Aktionen und Widgets

![Generierte Illustration des Widgets Companion-Seite: die Tasten von Seite 1, wie Companion sie zeichnet, die Verbindung und vier Knöpfe zum Drücken — kein Screenshot](docs/assets/widgets.de.png)

| Art      | Schlüssel            | Verwendung                                                               |
| -------- | -------------------- | ------------------------------------------------------------------------ |
| Auslöser | `button_pressed`     | Eine verfolgte Taste wird gedrückt (sofort)                              |
| Auslöser | `button_released`    | Sie wird losgelassen: kurzer oder langer Druck, wie lange gehalten       |
| Auslöser | `connection_changed` | Companion seit 30 s still (verloren) oder zurück                         |
| Aktion   | `press_button`       | Eine beliebige Taste drücken und loslassen, halten oder loslassen        |
| Aktion   | `set_variable`       | Eine benutzerdefinierte Variable setzen (`$(custom:name)` auf Tasten)    |
| Aktion   | `read_variable`      | Eine Variable lesen: `custom:name`, `internal:time_hms`, `obs:recording` |
| Aktion   | `set_button_style`   | Text und Farben einer Taste ändern                                       |
| Widget   | `page`               | Das Bild einer Seite, live, die Verbindung, vier Knöpfe zum Drücken      |

Beispiele: Wird „Gute Nacht“ gedrückt → Lichter aus und Rollläden zu; ändert sich die Wohnzimmertemperatur → die Variable `wohnzimmer` auf ihren Wert setzen; ist die Alarmanlage scharf → die Taste „Alarm“ rot färben; um 22 Uhr → das Stream Deck auf 10 % dimmen.

## Voraussetzungen

- Gladys Assistant **5.3.0** oder neuer (ältere Instanzen können sie nicht installieren).
- Bitfocus Companion **4.1** oder neuer im selben Netzwerk (5.1 oder neuer für die Oberflächen), mit aktiviertem **Settings → Protocols → Satellite → Enable Button Subscriptions API** (standardmäßig aus). Tasten drücken und Variablen funktionieren auch mit älteren Versionen.

## Installation

- **Aus dem Store**: Integrationen → Bitfocus Companion → Installieren.
- **Über die URL des Repositorys**: Integrationen → externe Integration → `https://github.com/William-De71/gladys-bitfocus-companion`.
- **Entwicklermodus**: `npm start` mit den von Gladys gelieferten Variablen starten (siehe Entwicklung).

## Konfiguration

| Feld oder Schaltfläche        | Standard    | Bedeutung                                                       |
| ----------------------------- | ----------- | --------------------------------------------------------------- |
| Adresse von Companion         | —           | IP oder Name des Rechners, auf dem Companion läuft              |
| Companion im Netzwerk finden  | ja          | mDNS `_comp-sat-tcp._tcp`, wenn die Adresse leer ist            |
| Port der Weboberfläche        | 8000        | Die HTTP-API von Companion                                      |
| Satellite-Port                | 16622       | Die Satellite-API (in Companion fest)                           |
| Verfolgte Tasten              | —           | `1/0/0-7, 1/1/0`: Seite/Reihe/Spalte, Bereiche erlaubt, max. 64 |
| Langer Druck ab (ms)          | 600         | Schwelle eines langen Drucks                                    |
| REST-API-Schlüssel (optional) | —           | Companion 5.1+, Scope „write“: die Oberflächen                  |
| Sprache der Texte             | automatisch | Gerätenamen und an Szenen übergebene Texte                      |
| Verbindung testen             | —           | Beide APIs, die verfolgten Tasten, die Oberflächen              |

## Verwendung

1. Aktiviere in Companion **Settings → Protocols → Satellite → Enable Button Subscriptions API**.
2. Trage in Gladys die **verfolgten Tasten** ein (Integrationen → Bitfocus Companion → Konfiguration) und drücke **Verbindung testen**.
3. **Gerätesuche**, dann die Tasten (und die Oberflächen) hinzufügen.
4. Schreibe deine Szenen und füge das Widget **Companion-Seite** einem Dashboard hinzu.

## Entwicklung

```bash
npm install
npm test                       # node --test, nie im Netzwerk
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg aus docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

Lokal liest das SDK `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` und `GLADYS_INTEGRATION_SELECTOR` (von Gladys im Entwicklermodus geliefert), und die Integration liest `TZ` (erste Schätzung der Sprache). `DEBUG=gladys-integration-sdk` zeigt die Protokolle des SDK. Ohne Stream Deck läuft Companion in Docker (`ghcr.io/bitfocus/companion/companion`, Ports 8000 und 16622): Seine Web-Tasten und seine HTTP-API drücken Tasten wie eine echte Oberfläche.

Die Tests decken das Zeilenformat des Satellite-Protokolls ab, den echten Satellite-Client gegen einen TCP-Server auf 127.0.0.1 (Handshake, Abonnements, PING, Wiederverbindung, Timeouts, ein altes Companion, Abonnements aus), den HTTP-Client (Drücken, Stil, Variablen, Oberflächen, Fehler), die eingegebenen Positionen, den PNG-Encoder, die Geräte (von der Gerätesuche verlangte Felder, Kategorie-/Typ-Paare, Zustände), das Manifest, die vier Sprachen, das Release-Skript und die ganze Integration gegen das gefälschte Gladys des SDK (kurze und lange Drücke, eigene Drücke von Gladys, Texte, Auslöser, Aktionen, das Widget und sein Bild, Oberflächen, mDNS, eine verlorene Verbindung). `test/structure.test.js` friert jeden von Benutzern gespeicherten Schlüssel ein.

## Release-Prozess

![Release-Pipeline (Illustration)](docs/assets/release-pipeline.svg)

Jeder Merge auf `main` startet die CI und berechnet dann die Version aus den [Conventional Commits](https://www.conventionalcommits.org/) seit dem letzten Tag: `feat` → Minor, `fix` / `perf` → Patch, `!` oder `BREAKING CHANGE` → Major (ein Minor unter 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` allein veröffentlichen nichts. Der Changelog-Abschnitt wird erzeugt, der Tag gepusht, das Multi-Architektur-Image gebaut, dann erhält `main` den Release-Commit, das GitHub-Release wird erstellt und ein letzter Job prüft das öffentliche Image, den Validator des Stores und das Topic.

- Der Titel des Pull Requests wird zum Squash-Commit und dann zur Changelog-Zeile: schreibe ihn auf Englisch, für den Benutzer (`pr-title.yml` prüft ihn). Bearbeite `CHANGELOG.md` nie von Hand.
- 1.0.0 ist eine Entscheidung: Actions → Release → Run workflow mit `release-as: 1.0.0`. `dry-run` zeigt Version und Notizen, ohne zu veröffentlichen.
- **Geschützter Branch**: Rulesets verlangen einen Pull Request auf `main` und sperren die Tags `v*`; nur der Maintainer und Deploy Keys kommen durch. Das Release pusht mit dem Deploy Key der Umgebung `release` (Secret `RELEASE_DEPLOY_KEY`, nur `main`): Ein Lauf aus einem anderen Branch erhält ihn nie. `build.yml` und `github-release.yml` starten nicht bei einem Tag: Das Release ruft sie auf, oder starte sie von Hand (Actions → Run workflow, mit `version` für das Image), um ein Release abzuschließen.
- Mache nach dem ersten Release das Paket auf `ghcr.io` öffentlich (Package settings → Change visibility), sonst kann Gladys es nicht laden.

## Fehlerbehebung

Siehe [docs/de.md](docs/de.md#fehlerbehebung). Melde Probleme mit den Versionen von Gladys, der Integration und Companion, dem Ergebnis von „Verbindung testen“ und den Protokollen der Integration.

## Mitwirken

Issues und Pull Requests sind willkommen. Führe `npm run format:check && npm run lint && npm test` vor einem Pull Request aus und lass jede externe ID und jeden gespeicherten Schlüssel unverändert (siehe [CLAUDE.md](CLAUDE.md)).

## Sicherheit

Siehe [SECURITY.md](SECURITY.md): Melde Schwachstellen vertraulich. Die HTTP- und Satellite-APIs von Companion haben kein Passwort: Jeder in deinem Netzwerk kann seine Tasten drücken, mit oder ohne Gladys. Behalte Companion in deinem lokalen Netzwerk und öffne seine Ports nie zum Internet. Der REST-API-Schlüssel wird von Gladys als Geheimnis gespeichert und nie protokolliert.

## Kommende Screenshots

Die Bilder oben sind Illustrationen, keine Screenshots. Echte Screenshots kommen nach `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (die verfolgten Tasten und „Verbindung testen“), `discovery.png` (die gefundenen Tasten), `device.png` (eine Taste und ihr letzter Druck), `scene.png` (eine durch langen Druck gestartete Szene) und ein Foto eines Stream Decks mit einem Wert aus Gladys.

## Lizenz

[Apache License 2.0](LICENSE) — siehe auch [NOTICE](NOTICE). Die Protokollfakten stammen aus der Dokumentation und dem Quellcode von Bitfocus Companion (MIT); es wurde kein Code kopiert. Bitfocus Companion gehört Bitfocus AS, Stream Deck ist eine Marke von Corsair (Elgato): Beide werden nur genannt, um zu sagen, womit die Integration funktioniert. Danke an die Dokumentation und das SDK von Gladys.
