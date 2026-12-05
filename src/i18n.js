// -----------------------------------------------------------------------------
// Texts of the integration, in English, French, German and Spanish (English
// fallback).
//
// The manifest carries its own labels; these are the texts the code writes at
// runtime: device and feature names, widget contents, messages of the
// Configuration screen. Vocabulary of the Gladys interface (appareil / Gerät /
// dispositivo) and of Companion, whose interface is in English: Buttons,
// Surfaces, Settings → Satellite, Custom Variables, REST API.
// -----------------------------------------------------------------------------

const LANGUAGES = ['en', 'fr', 'de', 'es'];

const TEXTS = {
  // Device and feature names.
  buttonName: {
    en: 'Button {location}',
    fr: 'Bouton {location}',
    de: 'Taste {location}',
    es: 'Botón {location}',
  },
  feature_press: { en: 'Press', fr: 'Appuyer', de: 'Drücken', es: 'Pulsar' },
  feature_action: { en: 'Press seen', fr: 'Appui', de: 'Tastendruck', es: 'Pulsación' },
  feature_text: { en: 'Text', fr: 'Texte', de: 'Text', es: 'Texto' },
  feature_brightness: { en: 'Brightness', fr: 'Luminosité', de: 'Helligkeit', es: 'Brillo' },
  feature_page: {
    en: 'Page shown',
    fr: 'Page affichée',
    de: 'Angezeigte Seite',
    es: 'Página mostrada',
  },
  pageNumber: { en: 'Page {page}', fr: 'Page {page}', de: 'Seite {page}', es: 'Página {page}' },

  // Widget.
  rowCompanion: { en: 'Companion', fr: 'Companion', de: 'Companion', es: 'Companion' },
  value_connected: {
    en: 'Connected {version}',
    fr: 'Connecté {version}',
    de: 'Verbunden {version}',
    es: 'Conectado {version}',
  },
  value_disconnected: { en: 'Disconnected', fr: 'Déconnecté', de: 'Getrennt', es: 'Desconectado' },
  value_no_subscriptions: {
    en: 'Subscriptions off',
    fr: 'Abonnements désactivés',
    de: 'Abonnements aus',
    es: 'Suscripciones desactivadas',
  },
  value_unsupported: {
    en: 'Too old ({version})',
    fr: 'Trop ancien ({version})',
    de: 'Zu alt ({version})',
    es: 'Demasiado antiguo ({version})',
  },
  imageAlt: {
    en: 'Buttons of page {page} of Companion',
    fr: 'Boutons de la page {page} de Companion',
    de: 'Tasten der Seite {page} von Companion',
    es: 'Botones de la página {page} de Companion',
  },
  noButtonsOnPage: {
    en: 'No button of page {page} is followed. Add them to "Buttons to follow" in the configuration, for example {page}/0/0-7 for its first row.',
    fr: 'Aucun bouton de la page {page} n’est suivi. Ajoutez-les dans « Boutons à suivre » de la configuration, par exemple {page}/0/0-7 pour sa première rangée.',
    de: 'Keine Taste der Seite {page} wird verfolgt. Füge sie unter „Verfolgte Tasten“ in der Konfiguration hinzu, zum Beispiel {page}/0/0-7 für die erste Reihe.',
    es: 'No se sigue ningún botón de la página {page}. Añádalos en «Botones que seguir» de la configuración, por ejemplo {page}/0/0-7 para su primera fila.',
  },
  waitingBody: {
    en: 'Waiting for the buttons of page {page}…',
    fr: 'En attente des boutons de la page {page}…',
    de: 'Warte auf die Tasten der Seite {page}…',
    es: 'Esperando los botones de la página {page}…',
  },
  offlineBody: {
    en: 'Gladys cannot reach Companion. Is it running?',
    fr: 'Gladys n’arrive pas à joindre Companion. Est-il lancé ?',
    de: 'Gladys erreicht Companion nicht. Läuft es?',
    es: 'Gladys no logra contactar con Companion. ¿Está en marcha?',
  },
  noSubscriptionsBody: {
    en: 'Turn on Settings → Protocols → Enable Button Subscriptions API in Companion.',
    fr: 'Activez Settings → Protocols → Enable Button Subscriptions API dans Companion.',
    de: 'Aktiviere Settings → Protocols → Enable Button Subscriptions API in Companion.',
    es: 'Active Settings → Protocols → Enable Button Subscriptions API en Companion.',
  },
  unsupportedBody: {
    en: 'Following buttons needs Companion 4.1 or later.',
    fr: 'Le suivi des boutons demande Companion 4.1 ou plus récent.',
    de: 'Das Verfolgen der Tasten braucht Companion 4.1 oder neuer.',
    es: 'Seguir los botones requiere Companion 4.1 o posterior.',
  },

  // Configuration screen (setConnectionStatus, ≤ 200 characters).
  statusNoHost: {
    en: 'Companion not found: type the address of the computer running it, or check that it is on the same network.',
    fr: 'Companion introuvable : saisissez l’adresse de l’ordinateur qui le fait tourner, ou vérifiez qu’il est sur le même réseau.',
    de: 'Companion nicht gefunden: Gib die Adresse des Rechners ein, auf dem es läuft, oder prüfe, ob es im selben Netzwerk ist.',
    es: 'Companion no encontrado: escriba la dirección del ordenador que lo ejecuta o compruebe que está en la misma red.',
  },
  statusConnecting: {
    en: 'Connecting to Companion at {address}…',
    fr: 'Connexion à Companion sur {address}…',
    de: 'Verbinde mit Companion unter {address}…',
    es: 'Conectando con Companion en {address}…',
  },
  statusUnreachable: {
    en: 'Companion unreachable at {address} ({error}). Check the address and the Satellite port (16622).',
    fr: 'Companion injoignable sur {address} ({error}). Vérifiez l’adresse et le port Satellite (16622).',
    de: 'Companion unter {address} nicht erreichbar ({error}). Prüfe die Adresse und den Satellite-Port (16622).',
    es: 'Companion inaccesible en {address} ({error}). Compruebe la dirección y el puerto Satellite (16622).',
  },
  statusNoSubscriptions: {
    en: 'Companion {version} answers, but cannot report the buttons: turn on Settings → Protocols → Enable Button Subscriptions API in Companion.',
    fr: 'Companion {version} répond, mais ne peut pas signaler les boutons : activez Settings → Protocols → Enable Button Subscriptions API dans Companion.',
    de: 'Companion {version} antwortet, kann die Tasten aber nicht melden: Aktiviere Settings → Protocols → Enable Button Subscriptions API in Companion.',
    es: 'Companion {version} responde, pero no puede informar de los botones: active Settings → Protocols → Enable Button Subscriptions API en Companion.',
  },
  statusUnsupported: {
    en: 'Companion {version} is too old to report the buttons: update it to 4.1 or later. Pressing buttons and variables work.',
    fr: 'Companion {version} est trop ancien pour signaler les boutons : passez en 4.1 ou plus. L’appui et les variables fonctionnent.',
    de: 'Companion {version} ist zu alt, um die Tasten zu melden: Aktualisiere auf 4.1 oder neuer. Drücken und Variablen gehen.',
    es: 'Companion {version} es demasiado antiguo para informar de los botones: actualícelo a 4.1 o posterior. Pulsar y las variables funcionan.',
  },
  statusOk: {
    en: 'Companion {version} connected: {buttons} button(s) followed, {surfaces} surface(s).',
    fr: 'Companion {version} connecté : {buttons} bouton(s) suivi(s), {surfaces} surface(s).',
    de: 'Companion {version} verbunden: {buttons} Taste(n) verfolgt, {surfaces} Oberfläche(n).',
    es: 'Companion {version} conectado: {buttons} botón(es) seguido(s), {surfaces} superficie(s).',
  },

  // "Test the connection".
  testAddress: {
    en: 'Companion: {address} ({how})',
    fr: 'Companion : {address} ({how})',
    de: 'Companion: {address} ({how})',
    es: 'Companion: {address} ({how})',
  },
  how_typed: { en: 'typed', fr: 'saisie', de: 'eingegeben', es: 'escrita' },
  how_found: {
    en: 'found on the network',
    fr: 'trouvé sur le réseau',
    de: 'im Netzwerk gefunden',
    es: 'encontrado en la red',
  },
  testNoHost: {
    en: 'Companion not found on the network: type its address.',
    fr: 'Companion introuvable sur le réseau : saisissez son adresse.',
    de: 'Companion im Netzwerk nicht gefunden: Gib seine Adresse ein.',
    es: 'Companion no encontrado en la red: escriba su dirección.',
  },
  testHttpOk: {
    en: 'HTTP API (port {port}): OK, Companion clock {time}.',
    fr: 'API HTTP (port {port}) : OK, horloge de Companion {time}.',
    de: 'HTTP-API (Port {port}): OK, Uhr von Companion {time}.',
    es: 'API HTTP (puerto {port}): OK, reloj de Companion {time}.',
  },
  testHttpFailed: {
    en: 'HTTP API (port {port}): {error}. Pressing buttons and the variables will fail.',
    fr: 'API HTTP (port {port}) : {error}. L’appui sur les boutons et les variables échoueront.',
    de: 'HTTP-API (Port {port}): {error}. Drücken und Variablen schlagen fehl.',
    es: 'API HTTP (puerto {port}): {error}. Pulsar botones y las variables fallarán.',
  },
  testSatelliteOk: {
    en: 'Satellite API (port {port}): Companion {version}, protocol {api}.',
    fr: 'API Satellite (port {port}) : Companion {version}, protocole {api}.',
    de: 'Satellite-API (Port {port}): Companion {version}, Protokoll {api}.',
    es: 'API Satellite (puerto {port}): Companion {version}, protocolo {api}.',
  },
  testSatelliteFailed: {
    en: 'Satellite API (port {port}): not connected ({error}).',
    fr: 'API Satellite (port {port}) : non connectée ({error}).',
    de: 'Satellite-API (Port {port}): nicht verbunden ({error}).',
    es: 'API Satellite (puerto {port}): no conectada ({error}).',
  },
  testButtons: {
    en: 'Buttons followed: {count} ({seen} answered).',
    fr: 'Boutons suivis : {count} ({seen} ont répondu).',
    de: 'Verfolgte Tasten: {count} ({seen} haben geantwortet).',
    es: 'Botones seguidos: {count} ({seen} han respondido).',
  },
  testNoButtons: {
    en: 'No button followed: fill in "Buttons to follow" (for example 1/0/0-7).',
    fr: 'Aucun bouton suivi : remplissez « Boutons à suivre » (par exemple 1/0/0-7).',
    de: 'Keine Taste verfolgt: Fülle „Verfolgte Tasten“ aus (zum Beispiel 1/0/0-7).',
    es: 'Ningún botón seguido: rellene «Botones que seguir» (por ejemplo 1/0/0-7).',
  },
  testInvalid: {
    en: 'Not understood, ignored: {entries}.',
    fr: 'Non compris, ignoré : {entries}.',
    de: 'Nicht verstanden, ignoriert: {entries}.',
    es: 'No entendido, ignorado: {entries}.',
  },
  testTooMany: {
    en: 'At most {max} buttons are followed: the others are ignored.',
    fr: 'Au plus {max} boutons sont suivis : les autres sont ignorés.',
    de: 'Höchstens {max} Tasten werden verfolgt: die anderen werden ignoriert.',
    es: 'Se siguen como máximo {max} botones: los demás se ignoran.',
  },
  testSurfaces: {
    en: 'Surfaces (REST API): {list}.',
    fr: 'Surfaces (API REST) : {list}.',
    de: 'Oberflächen (REST-API): {list}.',
    es: 'Superficies (API REST): {list}.',
  },
  testNoSurface: { en: 'none', fr: 'aucune', de: 'keine', es: 'ninguna' },
  testSurfacesOff: {
    en: 'Surfaces: no API token (optional, for the brightness).',
    fr: 'Surfaces : pas de jeton d’API (facultatif, pour la luminosité).',
    de: 'Oberflächen: kein API-Token (optional, für die Helligkeit).',
    es: 'Superficies: sin token de API (opcional, para el brillo).',
  },
  surfaceOffline: { en: 'disconnected', fr: 'déconnectée', de: 'getrennt', es: 'desconectada' },
  error_token: {
    en: 'the API token is refused (it needs the "write" scope)',
    fr: 'le jeton d’API est refusé (il lui faut la portée « write »)',
    de: 'das API-Token wird abgelehnt (es braucht den Scope „write“)',
    es: 'el token de API es rechazado (necesita el alcance «write»)',
  },
  error_api_disabled: {
    en: 'the REST API is off: Settings → Protocols → REST API in Companion 5.1 or later',
    fr: 'l’API REST est désactivée : Settings → Protocols → REST API dans Companion 5.1 ou plus',
    de: 'die REST-API ist aus: Settings → Protocols → REST API in Companion 5.1 oder neuer',
    es: 'la API REST está desactivada: Settings → Protocols → REST API en Companion 5.1 o posterior',
  },
};

/**
 * @description Whether a value is one of the languages of the integration.
 * @param {unknown} language - The value.
 * @returns {boolean} A language.
 */
const isLanguage = (language) => LANGUAGES.includes(language);

/**
 * @description A text in a language (English fallback), with its
 * substitutions.
 * @param {string} key - The TEXTS key.
 * @param {string} language - The language.
 * @param {object} [values] - The substitutions.
 * @returns {string} The text.
 * @example
 * t('buttonName', 'fr', { location: '1/0/3' }); // -> 'Bouton 1/0/3'
 */
function t(key, language, values = {}) {
  const entry = TEXTS[key];
  if (!entry) return key;
  const template = entry[language] ?? entry.en;
  return template.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}

/**
 * @description The text in every language, for a multi-language message.
 * @param {string|Function} key - The TEXTS key, or `(language) => string`.
 * @param {object} [values] - The substitutions.
 * @returns {{ en: string, fr: string, de: string, es: string }} The message.
 */
function all(key, values = {}) {
  return Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      typeof key === 'function' ? key(language) : t(key, language, values),
    ]),
  );
}

export { LANGUAGES, TEXTS, isLanguage, t, all };
