# Bitfocus Companion

## Überblick

[Bitfocus Companion](https://bitfocus.io/companion) ist die freie Software, die Stream Decks und andere Tastenoberflächen steuert (X-keys, Loupedeck, seine eigenen Web-Tasten). Mit dieser Integration wird dein Stream Deck zum Bedienfeld für dein Zuhause: Ein Tastendruck startet eine Gladys-Szene, ein langer Druck eine andere, und Gladys kann eine Temperatur oder einen Zustand auf einer Taste anzeigen oder das Stream Deck nachts dimmen.

Alles bleibt in deinem lokalen Netzwerk: Gladys spricht mit Companion über sein Satellite-Protokoll (Port 16622) und seine HTTP-API (Port 8000). Kein Konto, keine Cloud.

## Voraussetzungen

- Gladys Assistant 5.3.0 oder neuer.
- Bitfocus Companion 4.1 oder neuer, auf einem Rechner oder Raspberry Pi im selben Netzwerk (5.1 oder neuer für die Oberflächen).
- In Companion **Settings → Protocols → Satellite → Enable Button Subscriptions API** aktiviert. Standardmäßig ist es aus: Ohne es funktionieren das Drücken von Tasten aus Gladys und die Variablen, aber kein Tastendruck erreicht Gladys.

## Konfiguration

| Feld                         | Bedeutung                                                                                                 |
| ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| Adresse von Companion        | IP oder Name des Rechners, auf dem Companion läuft. Leer: Gladys sucht es im Netzwerk.                    |
| Companion im Netzwerk finden | mDNS-Suche, wenn die Adresse leer ist (standardmäßig an).                                                 |
| Port der Weboberfläche       | 8000, außer du hast ihn in Companion geändert.                                                            |
| Satellite-Port               | 16622 (in Companion fest).                                                                                |
| Verfolgte Tasten             | `Seite/Reihe/Spalte`, wie in Companion, durch Kommas getrennt. `1/0/0-7` ist die erste Reihe von Seite 1. |
| Langer Druck ab (ms)         | Ein mindestens so lange gehaltener Druck ist ein langer Druck (standardmäßig 600 ms).                     |
| REST-API-Schlüssel           | Optional. Companion 5.1+: Settings → Protocols → REST API, einen Schlüssel mit Scope „write“ anlegen.     |
| Sprache der Texte            | Gerätenamen und Szenentexte. Automatisch folgt der Sprache deines Dashboards.                             |

Drücke dann **Verbindung testen**: Es prüft beide APIs, sagt, wie viele Tasten geantwortet haben, und listet die Oberflächen auf.

## Verwendung

### Geräte

Öffne die **Gerätesuche**: Jede verfolgte Taste ist ein Gerät, benannt nach ihrem Text (zum Beispiel „Gute Nacht (1/0/4)“), jede Oberfläche (mit REST-Schlüssel) ein weiteres Gerät.

- **Drücken**: ein Knopf im Dashboard, der die Taste in Companion drückt.
- **Tastendruck**: was du auf der Taste getan hast: 39 beim Drücken, 1 für einen kurzen Druck, 6 für einen langen (die Werte der Gladys-Tasten).
- **Text**: der auf der Taste gezeichnete Text, höchstens alle 10 Sekunden.
- **Helligkeit** und **Angezeigte Seite** einer Oberfläche: aus einer Szene dimmen, sehen, welche Seite sie zeigt.

Tastendrücke, die Gladys selbst ausführt, werden nie zurückgemeldet: Eine Szene kann auf eine Taste reagieren und eine andere drücken, ohne Schleife.

### Dashboard-Widget

**Companion-Seite** zeichnet die Tasten einer Seite wie Companion, live, mit dem Zustand der Verbindung und bis zu vier Knöpfen zum Drücken. Einstellungen: die Seite und die vier Knöpfe.

![Generierte Illustration des Widgets Companion-Seite, kein Screenshot](https://raw.githubusercontent.com/William-De71/gladys-bitfocus-companion/main/docs/assets/widgets.de.png)

### Szenen

Auslöser: **Taste gedrückt** (sofort), **kurzer oder langer Druck** (beim Loslassen, mit der Haltedauer), **Verbindung verloren oder zurück**. Jeder lässt sich auf eine Taste begrenzen.

Aktionen: **Taste drücken** (jede Taste, verfolgt oder nicht; drücken, halten oder loslassen), **Variable setzen**, **Variable lesen**, **Taste ändern** (Text und Farben).

Beispiele:

- Wird „Gute Nacht“ gedrückt → Lichter aus, Rollläden zu, Alarmanlage scharf.
- Ändert sich die Wohnzimmertemperatur → die Variable `wohnzimmer` auf den Wert setzen; schreibe in Companion `$(custom:wohnzimmer)` in den Text einer Taste. Lege die Variable zuerst in Companion an (Variables → Custom variables).
- Um 22 Uhr → die Helligkeit des Stream Decks auf 10 % setzen.

Um eine Taste mit **Taste ändern** zu ändern, braucht Companion 5 **Allow API to modify style** in den Optionen dieser Taste; eine Variable im Text braucht nichts.

### Transport

Nur lokal. Gladys übernimmt die mDNS-Suche (`_comp-sat-tcp._tcp`); die Integration öffnet eine Verbindung zu Companion und hält sie aufrecht.

## Fehlerbehebung

- **„kann die Tasten nicht melden“**: Aktiviere Settings → Protocols → Satellite → Enable Button Subscriptions API in Companion; die Integration verbindet sich von selbst neu.
- **Kein Gerät für eine Taste**: Prüfe „Verfolgte Tasten“ (`Seite/Reihe/Spalte`, die Seite ab 1, Reihe und Spalte ab 0); „Verbindung testen“ listet auf, was nicht verstanden wurde.
- **„No custom variable“**: Lege sie zuerst in Companion an (Variables → Custom variables).
- **„Taste ändern“ bewirkt nichts**: Aktiviere „Allow API to modify style“ in den Optionen der Taste.
- **Oberflächen**: „API-Token wird abgelehnt“ bedeutet einen Schlüssel ohne Scope „write“; „REST-API ist aus“ bedeutet, dass Settings → Protocols → REST API aus ist (Companion 5.1+).
- Melde Probleme auf [GitHub](https://github.com/William-De71/gladys-bitfocus-companion/issues) mit deinen Versionen von Gladys, der Integration und Companion und dem Ergebnis von „Verbindung testen“.
