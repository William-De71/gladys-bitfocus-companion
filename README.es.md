# Gladys Bitfocus Companion

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-bitfocus-companion?sort=semver)](https://github.com/William-De71/gladys-bitfocus-companion/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-bitfocus-companion/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-bitfocus-companion/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Bitfocus Companion para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para **Bitfocus Companion**, el software libre que controla los Stream Deck y otras superficies de botones. Su Stream Deck se convierte en un panel de control físico para la casa: una tecla pulsada lanza una escena de Gladys, y Gladys muestra temperaturas o estados en sus teclas.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Sin relación con Bitfocus ni con Elgato. Escrita a partir de la documentación y el código fuente de Companion (su API HTTP, su API REST y su protocolo Satellite) y probada contra un Companion 5.1.3 real, con botones pulsados mediante su API y una superficie de prueba; todavía no con un Stream Deck físico.

## Funciones

- **Búsqueda**: Gladys busca Companion en la red (mDNS `_comp-sat-tcp._tcp`); o escriba su dirección.
- **Un dispositivo de Gladys por botón seguido** (hasta 64, como `1/0/0-7`): pulsarlo desde Gladys, ver cada pulsación (corta o larga), leer su texto.
- **En directo, sin sondeo**: una conexión Satellite (TCP 16622) sigue los botones mediante las suscripciones de botones de Companion: cada pulsación, en cualquier superficie, llega al instante a Gladys.
- **Gladys → Stream Deck**: definir una variable personalizada de Companion (mostrar `$(custom:salon)` en una tecla), cambiar el texto y los colores de un botón, pulsarlo.
- **Superficies** (opcional, Companion 5.1 y posterior, token de la API REST): un dispositivo por Stream Deck, su brillo (atenuarlo de noche) y la página mostrada.
- **3 disparadores de escena**, **4 acciones de escena**, **1 widget** (abajo), un botón **Probar la conexión**.
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.

## Funcionamiento

![Arquitectura: Gladys busca Companion por mDNS, el contenedor de la integración sigue sus botones por el protocolo Satellite y lo controla por su API HTTP; Companion controla el Stream Deck (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[contenedor gladys-bitfocus-companion]
  I -- "dispositivos, estados, eventos de escena, widget" --> G
  G -- "mDNS _comp-sat-tcp._tcp (scanNetwork)" --> C[Bitfocus Companion]
  I -- "Satellite TCP 16622: ADD-SUB, SUB-STATE (pulsado, texto, imagen)" --> C
  I -- "HTTP 8000: press, style, custom-variable; REST v2: superficies" --> C
  C -- "USB" --> D[Stream Deck]
  S[(/data/state.json)] -- "Companion encontrado" --> I
```

De una tecla pulsada a una escena:

```mermaid
sequenceDiagram
  participant U as Usuario
  participant D as Stream Deck
  participant C as Companion
  participant I as Integración
  participant G as Gladys
  I->>C: ADD-SUB LOCATION=1/0/4 (por cada botón seguido)
  C-->>I: SUB-STATE texto «Buenas noches», sin pulsar
  I->>G: dispositivo encontrado «Buenas noches (1/0/4)»
  U->>G: Búsqueda, añadir el botón
  U->>D: mantiene la tecla un segundo
  C-->>I: SUB-STATE PRESSED=1, luego PRESSED=0
  I->>G: evento button_pressed, estado 39
  I->>G: evento button_released (larga), estado 6
  G->>I: acción de escena set_variable salon = 19,5 °C
  I->>C: POST /api/custom-variable/salon/value
  C->>D: la tecla muestra 19,5 °C
```

### Transporte

Solo local: Companion en su red, su puerto Satellite (16622) y su puerto web (8000). Gladys hace la búsqueda mDNS (el contenedor no puede). Ningún dato sale de su red.

## Dispositivos y funciones

| Dispositivo | Función         | Categoría / tipo    | Significado                                     |
| ----------- | --------------- | ------------------- | ----------------------------------------------- |
| Botón       | Pulsar          | `button` / `push`   | Gladys pulsa el botón                           |
| Botón       | Pulsación       | `button` / `click`  | 39 al pulsarlo, 1 pulsación corta, 6 larga      |
| Botón       | Texto           | `text` / `text`     | El texto dibujado en el botón                   |
| Superficie  | Brillo          | `switch` / `dimmer` | 0–100 %, leído y ajustable                      |
| Superficie  | Página mostrada | `text` / `text`     | «1 – Casa»: la página que muestra la superficie |

Las pulsaciones que hace la propia Gladys (una escena, el panel, el widget) nunca le vuelven como estados ni eventos: una escena que reacciona a un botón puede pulsarlo sin bucle.

## Disparadores, acciones de escena y widgets

![Ilustración generada del widget Página Companion: los botones de la página 1 tal como los dibuja Companion, la conexión y cuatro botones para pulsar — no es una captura de pantalla](docs/assets/widgets.es.png)

| Tipo       | Clave                | Uso                                                                      |
| ---------- | -------------------- | ------------------------------------------------------------------------ |
| Disparador | `button_pressed`     | Un botón seguido se pulsa (al instante)                                  |
| Disparador | `button_released`    | Se suelta: pulsación corta o larga, y cuánto tiempo se mantuvo           |
| Disparador | `connection_changed` | Companion sin respuesta 30 s (perdida) o recuperada                      |
| Acción     | `press_button`       | Pulsar y soltar, mantener o soltar cualquier botón                       |
| Acción     | `set_variable`       | Definir una variable personalizada (mostrada con `$(custom:nombre)`)     |
| Acción     | `read_variable`      | Leer una variable: `custom:nombre`, `internal:time_hms`, `obs:recording` |
| Acción     | `set_button_style`   | Cambiar el texto y los colores de un botón                               |
| Widget     | `page`               | La imagen de una página, en directo, la conexión, cuatro botones         |

Ejemplos: al pulsar «Buenas noches» → apagar las luces y cerrar las persianas; cuando cambia la temperatura del salón → definir la variable `salon` con su valor; cuando la alarma se arma → pintar la tecla «Alarma» de rojo; a las 22:00 → atenuar el Stream Deck al 10 %.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (las instancias más antiguas no pueden instalarla).
- Bitfocus Companion **4.1** o posterior en la misma red (5.1 o posterior para las superficies), con **Settings → Protocols → Satellite → Enable Button Subscriptions API** activado (desactivado por defecto). Pulsar botones y las variables funcionan también con versiones más antiguas.

## Instalación

- **Desde la tienda**: Integraciones → Bitfocus Companion → Instalar.
- **Desde la URL del repositorio**: Integraciones → integración externa → `https://github.com/William-De71/gladys-bitfocus-companion`.
- **Modo desarrollador**: ejecute `npm start` con las variables que da Gladys (ver Desarrollo).

## Configuración

| Campo o botón                   | Por defecto | Significado                                                      |
| ------------------------------- | ----------- | ---------------------------------------------------------------- |
| Dirección de Companion          | —           | IP o nombre del ordenador que ejecuta Companion                  |
| Buscar Companion en la red      | sí          | mDNS `_comp-sat-tcp._tcp` si la dirección está vacía             |
| Puerto de la interfaz web       | 8000        | La API HTTP de Companion                                         |
| Puerto Satellite                | 16622       | La API Satellite (fijo en Companion)                             |
| Botones que seguir              | —           | `1/0/0-7, 1/1/0`: página/fila/columna, rangos admitidos, máx. 64 |
| Pulsación larga desde (ms)      | 600         | Umbral de una pulsación larga                                    |
| Clave de la API REST (opcional) | —           | Companion 5.1+, alcance «write»: las superficies                 |
| Idioma de los textos            | automático  | Nombres de los dispositivos y textos pasados a las escenas       |
| Probar la conexión              | —           | Las dos API, los botones seguidos, las superficies               |

## Uso

1. En Companion, active **Settings → Protocols → Satellite → Enable Button Subscriptions API**.
2. En Gladys, indique los **botones que seguir** (Integraciones → Bitfocus Companion → Configuración) y pulse **Probar la conexión**.
3. **Búsqueda**, luego añada los botones (y las superficies).
4. Escriba sus escenas y añada el widget **Página Companion** a un panel.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg desde docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR` (dados por Gladys en modo desarrollador), y la integración lee `TZ` (primera estimación del idioma). `DEBUG=gladys-integration-sdk` muestra los registros del SDK. Sin Stream Deck, Companion funciona en Docker (`ghcr.io/bitfocus/companion/companion`, puertos 8000 y 16622): sus botones web y su API HTTP pulsan botones como una superficie real.

Las pruebas cubren el formato de las líneas del protocolo Satellite, el cliente Satellite real contra un servidor TCP en 127.0.0.1 (saludo, suscripciones, PING, reconexión, tiempos de espera, un Companion antiguo, suscripciones desactivadas), el cliente HTTP (pulsar, estilo, variables, superficies, errores), las ubicaciones escritas, el codificador PNG, los dispositivos (campos que exige la búsqueda, pares categoría / tipo, estados), el manifiesto, los cuatro idiomas, el script de release y toda la integración contra el Gladys falso del SDK (pulsaciones cortas y largas, pulsaciones de la propia Gladys, textos, disparadores, acciones, el widget y su imagen, superficies, mDNS, una conexión perdida). `test/structure.test.js` congela cada clave que guardan los usuarios.

## Proceso de release

![Pipeline de release (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y luego calcula la versión a partir de los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → minor, `fix` / `perf` → patch, `!` o `BREAKING CHANGE` → major (un minor por debajo de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de release, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título de la pull request se convierte en el commit de squash y luego en la línea del changelog: escríbalo en inglés, para el usuario (`pr-title.yml` lo comprueba). Nunca edite `CHANGELOG.md` a mano.
- 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar.
- **Rama protegida**: unos rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La release sube con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la release los llama, o lánselos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una release.
- Tras la primera release, haga público el paquete de `ghcr.io` (Package settings → Change visibility), o Gladys no podrá descargarlo.

## Solución de problemas

Ver [docs/es.md](docs/es.md#solución-de-problemas). Informe de los problemas con las versiones de Gladys, de la integración y de Companion, el resultado de «Probar la conexión» y los registros de la integración.

## Contribuir

Las issues y pull requests son bienvenidas. Ejecute `npm run format:check && npm run lint && npm test` antes de abrir una pull request y mantenga sin cambios cada identificador externo y cada clave guardada (ver [CLAUDE.md](CLAUDE.md)).

## Seguridad

Ver [SECURITY.md](SECURITY.md): informe de las vulnerabilidades en privado. Las API HTTP y Satellite de Companion no tienen contraseña: cualquiera en su red puede pulsar sus botones, con o sin Gladys. Mantenga Companion en su red local y nunca abra sus puertos a Internet. Gladys guarda la clave de la API REST como secreto y nunca la registra.

## Capturas por venir

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png` (los botones que seguir y «Probar la conexión»), `discovery.png` (los botones encontrados), `device.png` (un botón y su última pulsación), `scene.png` (una escena lanzada por una pulsación larga) y una foto de un Stream Deck mostrando un valor de Gladys.

## Licencia

[Apache License 2.0](LICENSE) — ver también [NOTICE](NOTICE). Los datos del protocolo vienen de la documentación y del código fuente de Bitfocus Companion (MIT); no se ha copiado código. Bitfocus Companion pertenece a Bitfocus AS, Stream Deck es una marca de Corsair (Elgato): ambos se citan solo para decir con qué funciona la integración. Gracias a la documentación y al SDK de Gladys.
