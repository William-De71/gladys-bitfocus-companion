# Gladys Bitfocus Companion

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-bitfocus-companion?sort=semver)](https://github.com/William-De71/gladys-bitfocus-companion/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-bitfocus-companion/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-bitfocus-companion/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Bitfocus Companion pour Gladys Assistant](cover.jpg)

Intégration externe [Gladys Assistant](https://gladysassistant.com) pour **Bitfocus Companion**, le logiciel libre qui pilote les Stream Deck et autres surfaces à boutons. Votre Stream Deck devient un tableau de commande physique pour la maison : une touche pressée lance une scène Gladys, et Gladys affiche des températures ou des états sur ses touches.

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Non affiliée à Bitfocus ni à Elgato. Écrite d’après la documentation et le code source de Companion (son API HTTP, son API REST et son protocole Satellite) et testée contre un vrai Companion 5.1.3, avec des boutons pressés par son API et une surface de test ; pas encore avec un Stream Deck physique.

## Fonctionnalités

- **Découverte** : Gladys cherche Companion sur le réseau (mDNS `_comp-sat-tcp._tcp`) ; ou saisissez son adresse.
- **Un appareil Gladys par bouton suivi** (jusqu’à 64, comme `1/0/0-7`) : l’appuyer depuis Gladys, voir chaque appui (court ou long), lire son texte.
- **En direct, sans interrogation** : une connexion Satellite (TCP 16622) suit les boutons grâce aux abonnements de boutons de Companion : chaque appui, sur n’importe quelle surface, arrive aussitôt à Gladys.
- **Gladys → Stream Deck** : définir une variable personnalisée de Companion (afficher `$(custom:salon)` sur une touche), changer le texte et les couleurs d’un bouton, l’appuyer.
- **Surfaces** (facultatif, Companion 5.1 et plus, jeton de l’API REST) : un appareil par Stream Deck, sa luminosité (tamisée la nuit) et la page affichée.
- **3 déclencheurs de scène**, **4 actions de scène**, **1 widget** (ci-dessous), un bouton **Tester la connexion**.
- Quatre langues partout : anglais, français, allemand, espagnol.

## Fonctionnement

![Architecture : Gladys cherche Companion par mDNS, le conteneur de l’intégration suit ses boutons par le protocole Satellite et le pilote par son API HTTP ; Companion pilote le Stream Deck (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[conteneur gladys-bitfocus-companion]
  I -- "appareils, états, événements de scène, widget" --> G
  G -- "mDNS _comp-sat-tcp._tcp (scanNetwork)" --> C[Bitfocus Companion]
  I -- "Satellite TCP 16622 : ADD-SUB, SUB-STATE (appuyé, texte, image)" --> C
  I -- "HTTP 8000 : press, style, custom-variable ; REST v2 : surfaces" --> C
  C -- "USB" --> D[Stream Deck]
  S[(/data/state.json)] -- "Companion trouvé" --> I
```

D’une touche pressée à une scène :

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant D as Stream Deck
  participant C as Companion
  participant I as Intégration
  participant G as Gladys
  I->>C: ADD-SUB LOCATION=1/0/4 (pour chaque bouton suivi)
  C-->>I: SUB-STATE texte « Bonne nuit », non appuyé
  I->>G: appareil découvert « Bonne nuit (1/0/4) »
  U->>G: Découverte, ajout du bouton
  U->>D: garde la touche appuyée une seconde
  C-->>I: SUB-STATE PRESSED=1, puis PRESSED=0
  I->>G: événement button_pressed, état 39
  I->>G: événement button_released (long), état 6
  G->>I: action de scène set_variable salon = 19,5 °C
  I->>C: POST /api/custom-variable/salon/value
  C->>D: la touche affiche 19,5 °C
```

### Transport

Local uniquement : Companion sur votre réseau, son port Satellite (16622) et son port web (8000). Gladys fait la recherche mDNS (le conteneur ne le peut pas). Aucune donnée ne quitte votre réseau.

## Appareils et fonctionnalités

| Appareil | Fonctionnalité | Catégorie / type    | Signification                                  |
| -------- | -------------- | ------------------- | ---------------------------------------------- |
| Bouton   | Appuyer        | `button` / `push`   | Gladys appuie sur le bouton                    |
| Bouton   | Appui          | `button` / `click`  | 39 à l’enfoncement, 1 appui court, 6 long      |
| Bouton   | Texte          | `text` / `text`     | Le texte dessiné sur le bouton                 |
| Surface  | Luminosité     | `switch` / `dimmer` | 0–100 %, lue et réglable                       |
| Surface  | Page affichée  | `text` / `text`     | « 1 – Maison » : la page que montre la surface |

Les appuis que Gladys fait elle-même (une scène, le tableau de bord, le widget) ne lui reviennent jamais comme états ni événements : une scène qui réagit à un bouton peut l’appuyer sans boucler.

## Déclencheurs, actions de scène et widgets

![Illustration générée du widget Page Companion : les boutons de la page 1 tels que Companion les dessine, la connexion, et quatre boutons à presser — pas une capture d’écran](docs/assets/widgets.fr.png)

| Type        | Clé                  | Usage                                                                  |
| ----------- | -------------------- | ---------------------------------------------------------------------- |
| Déclencheur | `button_pressed`     | Un bouton suivi est enfoncé (aussitôt)                                 |
| Déclencheur | `button_released`    | Il est relâché : appui court ou long, et sa durée                      |
| Déclencheur | `connection_changed` | Companion muet depuis 30 s (perdue) ou rétablie                        |
| Action      | `press_button`       | Appuyer et relâcher, enfoncer ou relâcher n’importe quel bouton        |
| Action      | `set_variable`       | Définir une variable personnalisée (affichée par `$(custom:nom)`)      |
| Action      | `read_variable`      | Lire une variable : `custom:nom`, `internal:time_hms`, `obs:recording` |
| Action      | `set_button_style`   | Changer le texte et les couleurs d’un bouton                           |
| Widget      | `page`               | L’image d’une page, en direct, la connexion, quatre boutons à presser  |

Exemples : quand « Bonne nuit » est pressé → éteindre les lumières et fermer les volets ; quand la température du salon change → définir la variable `salon` à sa valeur ; quand l’alarme est armée → peindre la touche « Alarme » en rouge ; à 22 h → tamiser le Stream Deck à 10 %.

## Prérequis

- Gladys Assistant **5.3.0** ou plus récent (les instances plus anciennes ne peuvent pas l’installer).
- Bitfocus Companion **4.1** ou plus récent sur le même réseau (5.1 ou plus pour les surfaces), avec **Settings → Protocols → Satellite → Enable Button Subscriptions API** activé (désactivé par défaut). L’appui sur les boutons et les variables fonctionnent aussi avec les versions plus anciennes.

## Installation

- **Depuis le store** : Intégrations → Bitfocus Companion → Installer.
- **Depuis l’URL du dépôt** : Intégrations → intégration externe → `https://github.com/William-De71/gladys-bitfocus-companion`.
- **Mode développeur** : lancez `npm start` avec les variables fournies par Gladys (voir Développement).

## Configuration

| Champ ou bouton                 | Défaut      | Signification                                                  |
| ------------------------------- | ----------- | -------------------------------------------------------------- |
| Adresse de Companion            | —           | IP ou nom de l’ordinateur qui fait tourner Companion           |
| Trouver Companion sur le réseau | oui         | mDNS `_comp-sat-tcp._tcp` si l’adresse est vide                |
| Port de l’interface web         | 8000        | L’API HTTP de Companion                                        |
| Port Satellite                  | 16622       | L’API Satellite (fixe dans Companion)                          |
| Boutons à suivre                | —           | `1/0/0-7, 1/1/0` : page/rangée/colonne, plages admises, 64 max |
| Appui long à partir de (ms)     | 600         | Seuil d’un appui long                                          |
| Clé de l’API REST (facultatif)  | —           | Companion 5.1+, portée « write » : les surfaces                |
| Langue des textes               | automatique | Noms des appareils et textes transmis aux scènes               |
| Tester la connexion             | —           | Les deux API, les boutons suivis, les surfaces                 |

## Utilisation

1. Dans Companion, activez **Settings → Protocols → Satellite → Enable Button Subscriptions API**.
2. Dans Gladys, listez les **boutons à suivre** (Intégrations → Bitfocus Companion → Configuration), puis appuyez sur **Tester la connexion**.
3. **Découverte**, puis ajoutez les boutons (et les surfaces).
4. Écrivez vos scènes, et ajoutez le widget **Page Companion** à un tableau de bord.

## Développement

```bash
npm install
npm test                       # node --test, ne touche jamais le réseau
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg depuis docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

En local, le SDK lit `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` et `GLADYS_INTEGRATION_SELECTOR` (fournis par Gladys en mode développeur), et l’intégration lit `TZ` (première estimation de la langue). `DEBUG=gladys-integration-sdk` affiche les journaux du SDK. Sans Stream Deck, Companion tourne dans Docker (`ghcr.io/bitfocus/companion/companion`, ports 8000 et 16622) : ses boutons web et son API HTTP appuient sur les boutons comme une vraie surface.

Les tests couvrent le format des lignes du protocole Satellite, le vrai client Satellite contre un serveur TCP sur 127.0.0.1 (poignée de main, abonnements, PING, reconnexion, délais, un ancien Companion, abonnements désactivés), le client HTTP (appui, style, variables, surfaces, erreurs), les emplacements saisis, l’encodeur PNG, les appareils (champs exigés par la découverte, couples catégorie / type, états), le manifeste, les quatre langues, le script de release, et toute l’intégration contre le faux Gladys du SDK (appuis courts et longs, appuis de Gladys elle-même, textes, déclencheurs, actions, le widget et son image, surfaces, mDNS, une connexion perdue). `test/structure.test.js` fige chaque clé enregistrée par les utilisateurs.

## Processus de release

![Pipeline de release (illustration)](docs/assets/release-pipeline.svg)

Chaque fusion sur `main` lance la CI, puis calcule la version depuis les [Conventional Commits](https://www.conventionalcommits.org/) depuis le dernier tag : `feat` → minor, `fix` / `perf` → patch, `!` ou `BREAKING CHANGE` → major (un minor sous 1.0.0) ; `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` seuls ne publient rien. La section du changelog est générée, le tag poussé, l’image multi-architecture construite, puis `main` reçoit le commit de release, la GitHub Release est créée et un dernier job vérifie l’image publique, le validateur du store et le topic.

- Le titre de la pull request devient le commit de squash, puis la ligne du changelog : écrivez-le en anglais, pour l’utilisateur (`pr-title.yml` le vérifie). Ne modifiez jamais `CHANGELOG.md` à la main.
- La 1.0.0 est une décision : Actions → Release → Run workflow avec `release-as: 1.0.0`. `dry-run` montre la version et les notes sans rien publier.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le mainteneur et les deploy keys passent. La release pousse avec la deploy key de l’environnement `release` (secret `RELEASE_DEPLOY_KEY`, `main` seulement) : un run lancé depuis une autre branche ne l’obtient jamais. `build.yml` et `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run workflow, avec `version` pour l’image) pour finir une release.
- Après la première release, rendez public le package `ghcr.io` (Package settings → Change visibility), sinon Gladys ne peut pas le télécharger.

## Dépannage

Voir [docs/fr.md](docs/fr.md#dépannage). Signalez les problèmes avec les versions de Gladys, de l’intégration et de Companion, le résultat de « Tester la connexion » et les journaux de l’intégration.

## Contribuer

Issues et pull requests bienvenues. Lancez `npm run format:check && npm run lint && npm test` avant d’ouvrir une pull request, et gardez inchangés chaque identifiant externe et chaque clé enregistrée (voir [CLAUDE.md](CLAUDE.md)).

## Sécurité

Voir [SECURITY.md](SECURITY.md) : signalez les vulnérabilités en privé. Les API HTTP et Satellite de Companion n’ont pas de mot de passe : n’importe qui sur votre réseau peut appuyer sur ses boutons, avec ou sans Gladys. Gardez Companion sur votre réseau local et n’ouvrez jamais ses ports sur Internet. La clé de l’API REST est stockée comme secret par Gladys et jamais journalisée.

## Captures à venir

Les images ci-dessus sont des illustrations, pas des captures d’écran. Les vraies captures iront dans `docs/assets/screenshots/` (PNG, 1280 × 800) : `configuration.png` (les boutons à suivre et « Tester la connexion »), `discovery.png` (les boutons trouvés), `device.png` (un bouton et son dernier appui), `scene.png` (une scène lancée par un appui long), et une photo d’un Stream Deck affichant une valeur de Gladys.

## Licence

[Apache License 2.0](LICENSE) — voir aussi [NOTICE](NOTICE). Les faits de protocole viennent de la documentation et du code source de Bitfocus Companion (MIT) ; aucun code n’a été copié. Bitfocus Companion appartient à Bitfocus AS, Stream Deck est une marque de Corsair (Elgato) : tous deux ne sont cités que pour dire avec quoi l’intégration fonctionne. Merci à la documentation et au SDK de Gladys.
